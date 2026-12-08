# 网关连接接口声明（供 public-bot 对接）

> 本文只描述 dsh-quay-bot 已有的**网关连接事实**，供另一个客户端（public-bot）对接。
> 占位符：`HOST` = DSH Web 主机（含端口，如 `127.0.0.1:3080`），`TOKEN` = 启动/配对令牌，`APP_TOKEN` = App 专用令牌，`TUNNEL` = Cloudflare 隧道域名。

## 0. 结论先行

- 对外的**公网网关**是 `dsh-remote`（Cloudflare 隧道代理），**不是** botmode 插件本身。
- botmode 插件提供的是**本地同源 Host API**：`/botmode/api/*`，由 DSH Web 的登录 cookie 鉴权。
- public-bot 对接的内核路径只有三条腿：**`GET /?token=` 换 cookie → WS `/api/remote.mux` → `/botmode/api/*` REST**。
- 认证铁律：`/botmode/api/*` 只认 `dsh-auth-*` cookie；`Authorization: Bearer`、`?token=`、`X-DSH-Token` 对业务 API 一律 401。唯一例外是 webhook（用 webhook secret）。

---

## 1. 控制面：拿到连接凭证（本机 DSH Web，需已登录）

```http
GET http://HOST/botmode/api/remote?qr=0
Cookie: dsh-auth-<hash>=v1.<payload>.<sig>
```

响应关键字段（来自 `RemoteGateway.status`）：

```json
{
  "ok": true,
  "running": true,
  "healthy": true,
  "publicUrl": "https://TUNNEL",
  "link": "https://TUNNEL/#k=PSK",
  "appLink": "https://TUNNEL/?token=APP_TOKEN",
  "token": "APP_TOKEN",
  "keyKind": "psk",
  "pskKid": "...",
  "port": 44691
}
```

自托管模式额外返回（设置连接密码后）：

```json
{
  "connectEnabled": true,
  "connectLink": null,
  "qrUrl": "https://TUNNEL/__dsh/connect",
  "connectQrDataUrl": "data:image/svg+xml;base64,...",
  "connectSvg": "<svg .../>"
}
```

- **深链不再携带密码**：口令改为零知识校验后，`connectLink` 恒为 `null`，对外只给无密码的
  `https://TUNNEL/__dsh/connect`（`qrUrl` / 二维码）。手机端扫码后本地完成 PBKDF2-SHA256 派生，
  再用零知识证明（v2 `/__dsh/bind`、v3 `/__dsh/v3/pair`）登录，明文密码永不上网、永不落盘。
- 连接密码通过远程模块设置：`remote.setPassword { "password": "..." }`，或 CLI `dsh-remote password set --value ...`，或配置 `proxy.connectPassword` / 环境变量 `DSH_REMOTE_CONNECT_PASSWORD`。
  落盘文件 `connect-password.json`（0600）只保存 `{ version: 2, kdf, iterations, salt, verifier }`，
  历史版本残留的明文 `value` 会在加载时原位迁移并擦除。
- **网关重启后 launch token 会变，但连接密码不变**：relay 收到密码后会用当前的实时 launch token 换会话，手机端完全无感。这是自托管模式的核心。

- `link` 的 `#k=` 是 **E2E PSK，只给浏览器**；App 不要当 launch token 用。
- `appLink` 的 `?token=` 是 **App 专用令牌**，给 public-bot 用。
- 也可用命令式：`POST /botmode/api/command` `{ "type":"remote.status" | "remote.up" | "remote.rotateApp" | "remote.down" }`。

本地网关监听 `127.0.0.1:44691`，对外由 Cloudflare 隧道发布 HTTPS 公网域名。

---

## 1.5 自托管连接：密码换会话（推荐，网关重启无感）

```http
GET https://TUNNEL/__dsh/connect?password=CONNECT_PASSWORD&format=json
```

- 也可以用 `POST /__dsh/connect`，body `{"password":"..."}`（密码不进 URL，更安全）。
- 成功：`200 {"ok":true}`（带 `format=json`）或 `303` 跳转到 SPA，均下发 `Set-Cookie: dsh-auth-relay=<sid>`。
- 错误密码：`401 {"error":"bad_connect_password"}`；未设置密码：`503 {"error":"connect_password_not_set"}`；上游暂不可用：`502 {"error":"upstream_unavailable"}`。
- 关键行为：relay 每次都先 `upstream.ensure({force:true})`，用**当前实时 launch token** 换取会话 cookie。DSH 网关重启导致 launch token 变化后，用户只需用同一个连接密码重新连接，即可成功；token 从不出现在手机端。
- 拿到 `dsh-auth-relay` cookie 后，第 3、4 节的数据面与业务 API 完全不变。

> 与第 2 节的 `?token=APP_TOKEN` 相比：appLink 的 token 长期有效但走 URL query（Cloudflare 可见），且轮换后需重扫码；connectLink 只暴露用户自设密码，token 全程留在服务端，是服务器自托管的推荐路径。

---

## 2. 凭证兑换：`?token=` → cookie（对公网网关地址）

```http
GET https://TUNNEL/?token=APP_TOKEN
Host: TUNNEL
```

- `Host` 头必须是真实的 authority，否则 403（host fence）。
- 成功返回 `303` + `Set-Cookie: dsh-auth-relay=<sid>; Path=/; HttpOnly; SameSite=Lax; Max-Age=<ttl>`。
- App 的 CookieJar 只需持久化 `dsh-auth-` 前缀的 cookie。
- `APP_TOKEN` 有效期约 30 天；可用 `remote.rotateApp` 轮换并吊销旧会话。

---

## 3. 数据面：多路复用 WebSocket

```http
WSS://TUNNEL/api/remote.mux
Cookie: dsh-auth-relay=<sid>
Origin: https://TUNNEL
Host: TUNNEL
```

帧为文本 JSON（stream 多路复用）：

```jsonc
// 客户端 → 服务端：开流
{ "type": "open", "streamId": "<uuid>", "endpoint": "$events", "payload": { "args": {} } }
// 服务端 → 客户端：首帧 ready
{ "type": "item", "streamId": "<uuid>", "value": { "type": "ready", "clientId": "...", "host": {} } }
// 双向：item / end / cancel
{ "type": "item", "streamId": "<uuid>", "value": ... }
{ "type": "end" | "cancel", "streamId": "<uuid>" }
// 服务端错误
{ "type": "error", "streamId": "<uuid>", "error": { "code": "...", "message": "..." } }
```

先 `open` `$events` 拿 ready，再开业务流。

---

## 4. 业务 API：botmode REST（同源，cookie 鉴权）

```http
GET  http://HOST/botmode/api/state
POST http://HOST/botmode/api/command
     { "type": "bot.dispatch", "botId": "BOT", "text": "..." }
```

`command` 统一返回：

```json
{ "ok": true, "state": { ... }, "result": { ... } }
```

### 4.1 本次新增：会话归档 / 删除 / 子会话接口

聊天内容（transcript）与记忆（MEMORY.md / Memory Hub）**完全分离**：归档或删除聊天记录不会动记忆。

**读会话与子会话**

```http
GET /botmode/api/chats?botId=BOT
→ { "ok":true, "botId":"BOT", "chats":[ {id,kind,title,sessionId,archived}, ... ], "archives":[ ... ] }

GET /botmode/api/transcript?botId=BOT&chatId=primary&limit=200
GET /botmode/api/events?botId=BOT&chatId=<childId>&limit=1400
GET /botmode/api/live?botId=BOT&chatId=<childId>     # SSE
```

- `chatId` 省略或 `primary` 表示 Bot 的主会话；子会话传 `chat.create` 返回的 `chatId`。
- `transcript/events/live` 三处都支持 `chatId`，语义一致。

**写操作（POST /botmode/api/command）**

```jsonc
// 新建该 Bot 的子会话（Session 在首次发消息时惰性创建）
{ "type": "chat.create", "botId": "BOT", "title": "研究" }
→ { "chatId": "chat_xxx", "chat": { ... } }

// 给子会话改名（主会话不支持）
{ "type": "chat.rename", "botId": "BOT", "chatId": "chat_xxx", "title": "新标题" }

// 归档聊天内容：把日志复制到 archives/，再把该槽位的 sessionId 置空
// 下次发消息自动换一个全新空 Session；记忆保留。
{ "type": "chat.archive", "botId": "BOT", "chatId": "primary" }
→ { "ok":true, "mode":"archive", "clearedSessionId":"session-...", "archivedCount":N }

// 删除聊天内容：直接删除物理日志，留一条审计 manifest；记忆保留。
{ "type": "chat.delete", "botId": "BOT", "chatId": "chat_xxx" }
→ { "ok":true, "mode":"delete", "clearedSessionId":"session-..." }

// 删除一条归档记录（之后不可恢复）
{ "type": "chat.archive.delete", "botId": "BOT", "chatId": "primary", "stamp": "<目录名>" }

// 向指定子会话发消息
{ "type": "bot.dispatch", "botId": "BOT", "chatId": "chat_xxx", "text": "..." }
```

**归档存储位置**：`$DSH_HOME/botmode/archives/<botId>/<chatId>/<时间戳-短uuid>/`，每个记录含 `manifest.json`（`kind: archive|delete`、原 sessionId、标题、时间、文件清单）+ 原日志副本（归档时）。删除操作只留 manifest，不留日志。

### 4.2 其他常用路由（既有）

```
GET  /botmode/api/avatar?botId=BOT
GET  /botmode/api/transcript?botId=BOT&after=SEQ
GET  /botmode/api/live?botId=BOT                 # SSE
GET  /botmode/api/screen/preview?botId=BOT&cached=1
WS   /botmode/api/screen/ws?botId=BOT
POST /botmode/api/webhook/<id>                   # 免 cookie，webhook secret
```

---

## 5. 免鉴权入站：webhook

```http
POST https://HOST/botmode/api/webhook/<id>
Authorization: Bearer <WEBHOOK_SECRET>
```

也支持 `X-Botmode-Secret` / `X-Hub-Signature-256` HMAC。

---

## 6. public-bot 对接清单（Checklist）

**自托管（推荐）**
1. 从 `remote.status` 拿 `qrUrl` / `connectQrDataUrl`，二维码只含隧道地址；密码由用户在客户端输入（本地派生，不上网）。
2. `GET|POST /__dsh/connect` 提交密码换 `dsh-auth-relay` cookie，CookieJar 持久化 `dsh-auth-*`。
3. 网关重启后 launch token 变化无需任何操作，用同一密码重连即可。
4. 数据面与业务 API 同下方第 5-8 条。

**App 直连（兼容）**
1. 从 `remote.status` 拿 `appLink`（`?token=`），**不要**用 `#k=` 链接。
2. `GET ?token=APP_TOKEN` 换 `dsh-auth-relay` cookie，CookieJar 持久化 `dsh-auth-*` 前缀。
3. 所有 `Host` 头带真实 authority（host fence）。
4. WS `/api/remote.mux`：先 `open $events` ready，再走业务流。
5. 业务读写全部走 `/botmode/api/*` + cookie；命令统一 `POST /command {type,...}`。
6. 会话归档/删除用上文 `chat.*` 命令；聊天记录与记忆分离，可安全清空聊天而不丢记忆。

> 参考实现：`public-bot` 的 `gateway/BotModeClient.kt`、`net/DshRpc.kt`、`net/DshMux.kt`、`gateway/ConnectionTester.kt` 已完整实现上述三腿对接，可作为 SDK 级范例。
