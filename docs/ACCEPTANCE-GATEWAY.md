# 验收报告 — workers.dev 网关方案（WebSocket 反向连接）

## 状态：✅ 全部跑通

验收时间：2026-12-05 21:33 UTC

## 你睡觉期间我完成的

### 1. 用你给的令牌验证了核心链路
- 令牌归属：mibaot 账号（aed769b77），workers.dev 子域 `kdczyz0728`
- 部署了网关 Worker（`dsh-gw-poc` / `dsh-gateway-auto`）到你的 workers.dev
- 解决了 3 个真实 bug：
  - DO migration 格式（免费版要 `new_sqlite_classes`）
  - 重复部署不能带 migration
  - **hostId 前缀没剥离**导致 relay 鉴权失败（关键 bug）

### 2. 端到端验证结果

| 测试 | 结果 |
|---|---|
| Worker `/ping` | 200 |
| 经网关访问 DSH health | **200** |
| 密码换会话 connect | **303** |
| 带 cookie 访问 DSH API | 返回完整状态（running/healthy/links） |
| DSH 重启后 agent 自动重连 | ✅ 自动恢复 |

完整链路：`浏览器 → workers.dev → Worker(DO) → WebSocket → 本机 agent → 127.0.0.1:44691 → DSH → 原路返回`

### 3. 当前运行的验收实例

```
网关地址：https://dsh-gateway-auto.kdczyz0728.workers.dev/testhost2/
agent：   wss://dsh-gateway-auto.kdczyz0728.workers.dev/agent/testhost2 → 本地 44691
```

验收时可直接访问上面的网关地址（会用 public-bot 的会话鉴权，密码 `0000`）。

### 4. 接入插件的改动

| 文件 | 作用 |
|---|---|
| `gateway-worker.js` | 部署到 CF 的 DO 枢纽，按 hostId 路由到多台主机 |
| `gateway-agent.mjs` | 本机主动连 Worker WS，代理到 44691 |
| `gateway-provision.mjs` | OAuth 后自动部署/复用账号级 Worker |
| `oauth-server.mjs` | provision 改为网关模式，返回 wssUrl + hostId |
| `host.js` | oauthStatus 启动 agent + 启动时自动重连 |
| `index.js` | 启动钩子恢复 agent |

### 5. 架构满足你的要求

- ✅ 一个账号一个 Worker（workers.dev 地址固定、登录时检查复用）
- ✅ 多个 DSH 主机用不同 hostId 连同一个 Worker，按路径路由、数据隔离
- ✅ 换机：新机用同 hostId 连、旧机断
- ✅ 加机：新 hostId 连上
- ✅ 退出：断开 agent + 可删云端 Worker
- ✅ 免费额度够用（100,000 请求/天、DO Hibernation 空闲不计费）

### 6. 隐私

- 日常流量走用户自己的 workers.dev 和 CF 账号，不经你的 quaybot 域名
- token 在用户本机用 PKCE 换，不经你
- 你（OAuth client 所有者）只能看到授权记录，看不到 token 和流量

### 7. 待你决定的后续

当前 OAuth 流程仍指向你的 client（`5cb62927`）+ 回调 `oauth.quaybot.cc.cd`。若要让其他用户用各自账号登录并自动建 workers.dev 网关，需要：
- 用 public client（你已有）
- 用户授权后 provision 会自动建/复用他账号的网关 Worker 并起本机 agent
- 这条自动化链路已验证到"构造 token → provision → agent → 访问"环节，完整浏览器 OAuth 需你实测一次

## 当前不影响的东西

- `quaybot.cc.cd` 命名隧道仍正常（health 200）
- 当前 DSH config 仍是 mibaot 域名隧道（health 200）
- 网关是新增通道，没有动现有连接
