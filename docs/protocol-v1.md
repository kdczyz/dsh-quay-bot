# QuayRemote 传输与安全协议规范 v1

本文定义 QuayRemote（`dsh-quay-bot` + `dsh-gateway-hub` + Android / Web / iOS / HarmonyOS / 浏览器扩展）的统一连接、加密、身份固定（Pinning）、多域名容灾与四级选路规范。

---

## 1. 三个网络平面

| 平面 | 协议 | 职责 |
| :--- | :--- | :--- |
| **REST 控制面** | HTTPS（或经 `httpServerAllowlist` 放行的 HTTP） | 账号认证、设备列表、一次性票据签发、动态网关发现、TURN 短期凭证下发 |
| **信令与复用控制面** | WSS (`rt` / `media` / `bulk` 三通道) | Host 反向连接、WebRTC `offer/answer/ice` 信令透传、E2EE 业务代理 |
| **数据面** | LAN HTTP/WS · WebRTC DataChannel · TURN · 3-lane WS Relay | 全程仅搬运 E2EE 密文帧，中继与 TURN 禁止解析或落盘明文 |

---

## 2. 四级连接优先级与降级策略

```text
LAN 直连  →  P2P (WebRTC DataChannel)  →  TURN 中继  →  3-lane WebSocket Relay
```

1. **LAN（局域网直连）**：
   - 宿主机通过带鉴权的 `POST /api/account/host/link` 上报 RFC1918 / ULA 地址；
   - 客户端仅在处于 Wi-Fi/以太网时探测 `/__dsh/health`，校验 `hostId` 与 `fingerprint`；
   - **断流熔断**：`45s` 内重连 `≥ 2` 次或健康探测失败，自动冷却 `120s` 并降级至后续层级；
   - 默认模式可在客户端显式选择 `auto` / `relay`（稳定默认）/ `lan`。
2. **P2P（WebRTC DataChannel）**：
   - 经 `POST /api/v1/webrtc/signal`（或控制 WS）交换 `offer` / `answer` / `ice`；
   - `ordered: true` 二进制 DataChannel（标签 `dsh`），承载与 Relay 完全一致的 E2EE 帧。
3. **TURN（coturn REST 短期凭证）**：
   - 由 `GET /api/v1/turn/credentials` 仅向同一已认证账号下的连接参与者签发；
   - 遵循 coturn REST API：`username = <expiryUnixSec>:<deviceId>`，`credential = base64(HMAC-SHA1(secret, username))`，默认 TTL `300s`（范围 `60~3600s`）。
4. **Relay（3 通道反向 WebSocket 中转）**：
   - `rt`（实时控制/聊天/信令）、`media`（主屏幕/虚拟屏流）、`bulk`（大文件/ZIP 分片）；
   - 帧头：`[0x44][type][u16BE metaLen][metaJSON][rawPayload]`，64KB 小分片交错发送，防止队头阻塞。

---

## 3. 多域名容灾与动态网关发现

### 3.1 内置域名池
- 主域名：`https://quaybot.cc.cd`
- 备用域名池（按探测 RTT 竞速故障转移）：
  - `https://quay.us.ci`
  - `https://quay.bot.cd`
  - `https://quay.new.tg`
  - `https://quay.ccwu.cc`
  - `https://quay.kz.ci`
  - `https://quay.xyz.ci`
  - `https://quay.pc.ci`
  - `https://quay.nl0.net`

### 3.2 动态路由发现接口
`GET /api/v1/routing/hosts/:hostId`
```json
{
  "ok": true,
  "hostId": "h0123456789abcdef",
  "gatewayId": "self",
  "apiUrl": "https://quaybot.cc.cd",
  "wsUrl": "wss://quaybot.cc.cd/ws/v1/connect",
  "fallbacks": ["https://quay.us.ci", "https://quay.bot.cd"],
  "turnAvailable": false,
  "ttlMs": 300000
}
```
- 客户端缓存 `5 分钟`（命中不续期）；
- 收到 WS 关闭码 `1013` 或建连失败时立即清除缓存并重新发现。

---

## 4. 代理与内网 HTTP 白名单（P0）

- **代理环境变量**（大小写兼容）：
  - `HTTPS_PROXY` / `https_proxy`（用于 `https://` 与 `wss://`）
  - `HTTP_PROXY` / `http_proxy`（用于 `http://` 与 `ws://`）
  - `ALL_PROXY` / `all_proxy`（兜底）
  - `NO_PROXY` / `no_proxy`（支持 `*`、域名后缀、`.domain`、IPv4/IPv6 CIDR、`:port`）
- **HTTP 明文来源白名单**：
  - 环境变量：`DSH_REMOTE_HTTP_SERVER_ALLOWLIST`（逗号分隔 IPv4/IPv6 CIDR、单 IP、精确主机名）
  - 默认仅允许 `https:` / `wss:` 与本机回环（`localhost` / `127.0.0.0/8` / `::1`）；
  - 例如接入 Tailscale 内网 HTTP 入口时配置：`100.64.0.0/10`。

---

## 5. 端到端加密（E2EE v2 / v3）

- **密钥协商**：`ECDH P-256`（`prime256v1`）+ `HKDF-SHA256`
- **对称加密**：`AES-256-GCM`，单向密钥 `c2s` / `s2c`
- **Nonce**：12 字节 = `4 字节 0x00` + `8 字节大端单调递增序号`
- **AAD**：绑定协议版本、帧类型与会话 `sid`，防跨会话重放
- **口令派生**：`PBKDF2-HMAC-SHA256`，100,000 次迭代，盐值 `dsh-e2e-pw:<tunnelId>`（或 v2 随机盐）
- **v3 设备凭证签名原文**（0x00 分隔）：
  ```text
  "dsh-remote/v3/auth" || 0x00 || nonceBytes || 0x00 || tunnelId || 0x00 || ts || 0x00 || cpk || 0x00 || spk
  ```
- **跨实现黄金矢量**：见 `fixtures/crypto/v3-golden-vectors.json`（所有端单测必须逐字节一致）。

---

## 6. 设备身份固定（Pinning）与撤销墓碑

- 客户端与宿主机按 `deviceId / hostId` 持久化固定远端 `fingerprint` 与 `spk`；
- 首次通过账号 membership 校验后自动固定；
- 已知设备若 `fingerprint` 或 `spk` 发生变化，必须返回 `PEER_IDENTITY_MISMATCH` 并拒绝建连（fail closed）；
- 已撤销设备写入永久墓碑（`revoked: true`），后续任何重连返回 `DEVICE_REVOKED`。

---

## 7. 多端实现矩阵

| 端 | 目录 / 仓库 | 协议对齐状态 |
| :--- | :--- | :--- |
| DSH 插件 / Node Host | `modules/remote/` | 完整（P0 代理/白名单、P1 9 域名/Pinning、E2EE v2/v3、信令客户端） |
| 中转服务端 | `quayremote`（ARM `161.33.207.91`） | 3-lane Relay + 动态路由发现 + TURN 短期凭证 + WebRTC 信令转发 |
| Android 原生 | `dsh-quaybot`（Kotlin/Compose） | 完整（P1 9 域名/Pinning、4 级路径、10Mbps 硬解投屏） |
| 浏览器扩展（Chrome/Edge） | `apps/browser/` | MV3 最小可用版（多域名探测、账号设备面板、一键直达） |
| Web / iOS / HarmonyOS | `docs/multi-client-roadmap.md` | 统一契约与黄金矢量已就绪，待对应平台工具链构建 |
