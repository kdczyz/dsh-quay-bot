# 密码箱（Password Vault）

bot 发卡片、用户只填账号密码、密文存储、bot 只能"填入"不能"读取"。

## 为什么是独立进程

master key 只存在于 `vault.service` 一个进程里。Bot 网关（dsh-web，跑 agent/LLM）通过 0700 的 unix socket 跟它通信，能调用的只有四个动作：建卡、存入、填充、查询存在性。**没有任何接口把已存的密码交回调用方** —— 这不是靠提示词约束，而是接口层面不存在。

```
App ──HTTPS(cookie)──> dsh-web ──unix socket──> vault.service ──XTest──> 目标窗口
                          │                        │
                     LLM 上下文                  master key + 明文
                     （看不到密码）              （只在内存里出现一次）
```

## 数据流

### 1. 存一次

```
用户: "记住 github 的密码"
bot : vault_card_create({ origin: "https://github.com/login", originKind: "web", title: "GitHub 登录" })
        → vault 生成一次性 RSA-3072 密钥对（私钥只在 vault 内存，10 分钟）
        → 返回 { cardId, marker: "[vault-card:vc_xxx]", expiresInSeconds }
bot : 把 marker 原样写进回复
App : 正则识别 marker → GET /botmode/api/vault/card?cardId=vc_xxx
        → 拿到 origin/title/公钥（不经过 LLM）
用户: 点"填写账号密码" → FLAG_SECURE 窗口里只填两个框
App : AES-256-GCM 加密 {username,password} + RSA-OAEP 封装会话密钥
        → POST /botmode/api/vault/entry
vault: 解封 → 用 master key 重加密 → 入库 → 销毁一次性私钥
```

### 2. 用一次

```
bot : vault_fill({ origin: "https://github.com/login" })
        → vault 解密（进程内）→ POST 127.0.0.1:6200/api/screens/{bot}/human_input
          { kind: "secret_type", text: "<密码>" }
        → botscreen 用 XTest 合成按键打入焦点窗口（绝不使用剪贴板）
bot : 只收到 { ok, entryId, fingerprint }
```

`secret_type` 是独立通道：`type_text` 对长文本/非 ASCII 会退回 xclip，剪贴板历史、输入法、其它应用都能读到，所以密码这条路径禁用了剪贴板分支，审计也只记事件名不记内容。

## 加密

| 环节 | 算法 | 说明 |
|---|---|---|
| App → vault | RSA-3072 OAEP(SHA-256) 封装 32B AES key；AES-256-GCM(AAD=cardId) | 每张卡片一次性密钥，用完即弃 |
| 静态存储 | AES-256-GCM，master key 32B | AAD 绑定 `entryId\|originHash\|v1` |
| 索引 | `originHash = HMAC-SHA256(master, origin)[:32]` | 库被拖走也看不出存了哪些站点 |
| 长度 | payload 填充到 64 字节整数倍 + `\0` 终止 | 密文长度不泄漏密码长度 |

为什么不是 X25519：App minSdk 26，只有 RSA-OAEP 是系统原生可用，不引第三方库。

## 文件与接口

| 路径 | 作用 |
|---|---|
| `~/.vault/master.key` | 32 字节 master key，0600。**不进任何备份**，丢了所有条目作废 |
| `~/.vault/state.json` | 密文库 + 审计，0600 |
| `~/.vault/vault.sock` | RPC socket，0600 |
| `~/.config/systemd/user/vault.service` | 常驻单元（`ProtectHome=read-only` + 只放开 `.vault` 可写） |

### vault 内部接口（仅 socket）

| 方法 | 路径 | 调用方 | 返回 |
|---|---|---|---|
| POST | `/card` | bot tool / App 补卡 | `cardId, publicKey, expiresAt`；可带 `targetEntryId` 钉住一条记录 |
| GET | `/card?cardId=` | App | 卡片元数据 + 公钥 |
| POST | `/entry` | App | `entryId, fingerprint, username`；`mode:'new'` 或卡片带 `targetEntryId` 时不动旧条目 |
| POST | `/fill` | bot tool / App | `{ok, entryId, fingerprint}`，**无明文**；可带 `entryId` 指定同源多账号中的哪一个 |
| GET | `/status?origin=` | bot tool | `{present, username}` |
| GET | `/list` | App 管理页 | 条目元数据（无密文、无密码）；同一 origin 可存多条账号 |
| POST | `/update` | App | 只改 `username` 明文元数据；密码不参与，返回 `{ok, fingerprint}` |
| GET | `/audit?entryId=` | App 管理页 | 该条目的调用轨迹（事件名/时间/actor，最多 200 条，**无内容**） |
| POST | `/delete` | App | `{ok}` |
| GET | `/health` | 监控 | 条目数、卡片数 |

### 网关接口（App 走这条，需登录）

`/botmode/api/vault/{card(GET 拉卡 / POST 补卡),entry,status,fill,list,update,audit,revoke}`，全部透传到 vault；同样没有读密码的路由。

### bot 可用工具

`vault_card_create` / `vault_fill` / `vault_status`，注册在 `host/vault-card.js`。没有第四个。

## 安全边界

| 项 | 处理 |
|---|---|
| 密码进 LLM 上下文 | 不可能：卡片走 marker + App 直连拉取，密码只从 App 提交到 vault |
| 密码进日志 | vault 日志只打 originHash / entryId；botscreen 审计只记 `human_secret_type` |
| 密码进剪贴板 | `secret_type` 通道禁用 xclip 分支 |
| 截图/录屏 | 录入弹窗期间窗口加 `FLAG_SECURE` |
| 伪造卡片钓鱼 | 卡片只能由 vault 签发，App 按 cardId 向网关拉取；无效/过期直接显示"卡片已过期" |
| 重放 | 卡片单次使用，提交成功即销毁；10 分钟过期 |
| 库泄漏 | origin 只存 HMAC，密码是 AES-GCM 密文，master key 不在库文件里 |
| 长度侧信道 | 密文填充定长块 |

已知限制（诚实说明）：

- master key 与 state.json 在同一台机器上，**本机 root 可解密**。防御的是"LLM 看到密码"“日志泄漏”“库文件被拷走”，不是"机器被拿下"。
- App 侧密码在输入时以 Kotlin `String` 存在过（TextField 要求），提交后 `CharArray` 清零，但 `String` 无法显式擦除 —— JVM 上不可完全避免。已保证它不进日志、不落盘、不进崩溃报告。
- 填充依赖 botscreen 的 `secret_type`；若 botscreen 未更新，`fill` 返回 `inject_rejected`，不会静默失败。
- 目前按 origin 精确匹配（含路径）。站点登录页路径变化时需要重新存或用 `window://` 形式。

## 运维

```bash
# 状态
systemctl --user status vault.service
curl -s --unix-socket ~/.vault/vault.sock http://vault/health

# 重启（改 server.mjs 后）
systemctl --user restart vault.service

# 备份（只备份密文库，master key 自己保管；两者同时丢失=不可恢复）
cp ~/.vault/state.json ~/vault-backup-$(date +%F).json
```

清空重建：`systemctl --user stop vault.service && rm -rf ~/.vault && systemctl --user start vault.service`（所有已存条目作废）。