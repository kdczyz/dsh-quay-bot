# Bot 模块网关接口对接说明（头像 + 名称显示）

面向「远程网关项目」对接：拉取群聊消息，按发送者渲染头像与 Bot 名称。
所有接口的前缀均为 `/botmode/api/`（下文记作 `PREFIX`）。返回体统一为 JSON。

---

## 0. 鉴权（先解决这个，否则全是 401）

Bot 模块本身**没有独立的 API Key**，它复用 `dsh web` 的浏览器会话鉴权。
`host/api.js` 里每个请求都先过 `ctx.connection.requestRejection(req)`，未登录直接 401。

机制（`dsh-client-connection/browser-auth.ts`）：

1. `dsh web` 启动时打印一个带一次性 launch token 的 URL，形如：
   `http://HOST:PORT/?token=<LAUNCH_TOKEN>`
2. 用该 URL 请求根路径：`GET /?token=<LAUNCH_TOKEN>`
   → 返回 `303`，并 `Set-Cookie: dsh-auth-<base64url(sha256(host))>=v1.<payload>.<sig>`
   （`HttpOnly; SameSite=Strict; Path=/`；TLS 时带 `Secure`）
3. 后续所有 `/botmode/api/*` 请求**带上这个 Cookie** 即可通过。

要点：
- token 只在 `GET /` 上被接受，且 `pathname === '/'`、`method === 'GET'`、token 恰好一个。
- Cookie 名绑定 authority（host），换 host/port 会失效。
- launch token 是进程级的：进程重启后旧 token 作废，需要重新拿启动时打印的 URL。
- `Authorization: Bearer`、`?token=`、`X-DSH-Token` 对 `/botmode/api/*` **无效**（实测 401），只有「根路径换 Cookie」这一条路。

远程网关对接的两种姿势：
- **A（推荐）**：网关作为浏览器代理，转发时保留/注入该 Cookie。
- **B**：给网关一个可配置的 `LAUNCH_TOKEN`，启动时自动 `GET /?token=...` 换 Cookie 并维护（token 失效时重新换）。

免鉴权入口只有一个（用于入站唤醒，不用于读消息）：
`POST /botmode/api/webhook/<webhookId>`，用 webhook secret 鉴权（`Authorization: Bearer <secret>` 或 HMAC `X-Hub-Signature-256`）。

---

## 1. 核心数据流：一条群聊消息 → 头像 + 名称

群聊消息本身**只带 `from`（botId）和 `name`**，不带头像。头像要通过 `from` 去 Bot 花名册映射。

```
GET /botmode/api/state
  └─ state.rooms[i].transcript[]      每条消息
       ├─ from  → botId  ─┐
       ├─ name  → 名称    ├─ state.bots[] 里 id === from 的 bot
       └─ text             └─ bot.avatar → 渲染头像
                              bot.name   → 兜底名称
```

即：**① 拉 state → ② 用 `msg.from` 在 `state.bots` 里 find → ③ 拿 `bot.avatar` + `msg.name||bot.name` 渲染。**

---

## 2. `GET state`（主接口，一次拿全）

```
GET /botmode/api/state
```
返回 `{ ok: true, state: {...} }`。与头像/名称相关的字段：

```jsonc
{
  "ok": true,
  "state": {
    "bots": [ /* Bot 花名册，见 §2.1 */ ],
    "rooms": [ /* 群聊房间，见 §2.2 */ ],
    "settings": { "groupChat": { ... } },
    "runtime": { "root": "...", "botsRoot": "..." }
  }
}
```

### 2.1 `state.bots[]` — Bot 花名册（头像 + 名称来源）

真实样例字段（省略无关项）：

```jsonc
{
  "id": "bot_e12d6ddc14",
  "name": "GitHub 管理员",          // ← 名称（规范名）
  "role": "仓库治理与发布",
  "color": "#ec4899",               // ← 兜底色（头像没加载出来时用）
  "avatar": {                        // ← 头像定义（见 §4）
    "avatarId": "shape-sphere",
    "customJson": "",
    "color": "#ec4899",
    "eyeColor": "#fafaff",
    "material": "flat",
    "clay": true,
    "yaw": 0,
    "pitch": 0,
    "orbit": false,
    "badge": false,
    "depth": 6,
    "followPointer": true
  },
  "sessionId": "...",
  "running": false,
  "inRoom": true,
  "activeRoomId": "room_xxx"
}
```

### 2.2 `state.rooms[]` — 群聊房间

```jsonc
{
  "id": "room_xxx",
  "name": "圆桌",
  "memberIds": ["bot_251c53ceb3", "bot_e12d6ddc14"],
  "transcript": [ /* 消息列表，见 §2.3 */ ],
  "members": [ /* 精简成员信息，专门给渲染用，见 §2.4 */ ],
  "actors": [ /* 运行时状态，见 §2.5 */ ],
  "status": "settled",
  "currentSpeakerId": "...",
  "speakingBotIds": []
}
```

### 2.3 `room.transcript[]` — 消息（**每条话的来源**）

真实样例：

```jsonc
{
  "seq": 6,
  "id": "msg_56ca2b4f64",
  "from": "bot_e12d6ddc14",   // ★ 发送者 botId；人类为 "user"，系统为 "system"
  "name": "GitHub 管理员",     // ★ 显示名称（优先用它，缺失则回退 bot.name）
  "text": "先说结论：...",      // 消息正文（Markdown）
  "kind": "message",           // message | system | error | completion
  "mentions": [],              // 被 @ 的 botId 列表
  "epoch": 1,
  "round": 1,
  "at": "2026-11-28T13:00:00.000Z"
}
```

`kind` 分支：
- `message`：普通发言，`from` 是 botId 或 `user`。
- `completion`：任务收口横幅，`from` 是 botId，另有 `deliverables`。
- `system`：系统提示，`from` 为 `system`，`name` 为 `System`，无头像。
- `error`：错误行，`from` 是 botId，`name` 形如 `"XXX (error)"`。

判定是否有头像：`msg.from !== 'user' && msg.from !== 'system'` 且在 `botById` 里能找到。

### 2.4 `room.members[]` — 渲染专用精简成员（**最省事的映射源**）

Host 已经把头像/名称拼好，直接用它建映射即可，无需遍历全部 bots：

```jsonc
[
  {
    "id": "bot_251c53ceb3",
    "name": "1",
    "role": "视觉设计",
    "color": "#4d6bfe",
    "avatar": { "avatarId": "...", "color": "...", "eyeColor": "...", "...": "..." }
  }
]
```

### 2.5 `room.actors[]` — 谁在说话（可选，用于「正在输入」态）

```jsonc
[
  {
    "botId": "bot_e12d6ddc14",
    "botName": "GitHub 管理员",
    "role": "仓库治理与发布",
    "color": "#ec4899",
    "state": "running",   // idle | running | waiting_approval | waiting_question | paused_error
    "sessionId": "...",
    "watermark": 7
  }
]
```

---

## 3. 头像专用接口

### 3.1 `GET avatar` — 单个或全部头像

```
GET /botmode/api/avatar?botId=<BOT_ID>     # 单个
GET /botmode/api/avatar                     # 全部 → { ok:true, avatars: { botId: avatarObj } }
```
单个返回：
```json
{ "ok": true, "botId": "bot_e12d6ddc14", "name": "GitHub 管理员", "avatar": { /* avatar 对象 */ } }
```

### 3.2 `GET avatar/catalog` — 内置形象库与配色

```
GET /botmode/api/avatar/catalog
```
返回 `{ ok:true, catalog }`，`catalog` 结构：
```jsonc
{
  "version": 1,
  "defaultAvatarId": "mochi",
  "defaultColor": "#ff8a1f",
  "defaultEyeColor": "#1b1b1b",
  "items": [ { "version":1, "id":"droid", "name":"Droid", "body": {"path":"..."}, "eyes":{"x":50,"y":34,"spacing":17,"scale":1.08} } ],
  "palettes": [ { "id":"...", "base":"#...", "eye":"#..." } ]
}
```

### 3.3 `GET avatar/bundle.js` — 头像渲染引擎（**远程网关渲染头像的关键**）

```
GET /botmode/api/avatar/bundle.js
```
零依赖浏览器脚本，`content-type: application/javascript`。加载后提供两样东西：

- 全局对象 `window.__DSH_AVATAR_ENGINE__`
- 自定义元素 `<grok-bot>`

引擎常用方法：
```js
const eng = window.__DSH_AVATAR_ENGINE__
// 静态 SVG（推荐：远程网关直接 innerHTML，零运行时）
const svg = eng.renderAvatarSvg(avatar, { size: 18, reducedMotion: true })
// 动态挂载（会动、可交互）
const inst = eng.mountBotAvatar(el, avatar, { size: 36, state: 'idle', mood: 'auto' })
```

`<grok-bot>` 属性（observedAttributes）：
`shape` `palette` `color` `eye-color` `state` `mood` `size` `depth` `clay` `orbit` `badge` `follow` `sleep-idle` `reduced-motion`

> 头像不是图片 URL，而是一份「形象定义」。远程网关要么加载这个 bundle 用引擎渲染，要么自己按 catalog 里的 `body.path` + `eyes` + `color` 画 SVG。

---

## 4. 头像对象（avatar）字段说明

```jsonc
{
  "avatarId": "shape-sphere",  // 内置形象 id；customJson 非空时以自定义为准
  "customJson": "",            // 自定义 version:1 定义字符串（含 body.path + eyes），优先级最高
  "color": "#ec4899",          // 主体色
  "eyeColor": "#fafaff",       // 眼睛色
  "material": "flat",          // flat | fluffy
  "clay": true,                // 橡皮泥质感
  "yaw": 0,                    // 水平旋转
  "pitch": 0,                  // 俯仰
  "orbit": false,              // 轨道粒子
  "badge": false,              // 通知角标
  "depth": 6,                  // 体积深度
  "followPointer": true        // 视线跟随鼠标
}
```

`customJson` 格式为 `version: 1` 的定义：
```json
{ "version": 1, "body": { "path": "<SVG path>" }, "eyes": { "x": 50, "y": 34, "spacing": 17, "scale": 1.08 } }
```

---

## 5. 对接代码骨架（可直接改造）

```js
const PREFIX = '/botmode/api/'
const API = 'http://HOST:PORT' + PREFIX

// 鉴权：Cookie 由网关在登录阶段注入（见 §0）
const headers = { /* 'cookie': 'dsh-auth-...=v1...' */ }

async function getState() {
  const r = await fetch(API + 'state', { headers, credentials: 'include' })
  if (!r.ok) throw new Error('HTTP ' + r.status + '（多半是 Cookie 失效，重新用 launch token 换）')
  return (await r.json()).state
}

function renderGroup(room, bots) {
  // 用 room.members（精简）优先，回退 state.bots
  const botById = new Map(
    (room.members?.length ? room.members : bots).map(b => [b.id, b])
  )
  return room.transcript.map(msg => {
    // 系统/人类消息：无头像
    if (msg.from === 'user' || msg.from === 'system') {
      return { name: msg.name, avatar: null, text: msg.text, kind: msg.kind }
    }
    const bot = botById.get(msg.from)
    return {
      botId: msg.from,
      name: msg.name || bot?.name || msg.from,   // 名称：消息自带 > 花名册 > id
      avatar: bot?.avatar || null,                // 头像
      color: bot?.color || '#4d6bfe',
      text: msg.text,
      kind: msg.kind,
    }
  })
}

// 渲染头像（方案 A：静态 SVG，远程网关最省事）
async function loadAvatarEngine() {
  await loadScript(API + 'avatar/bundle.js')   // 暴露 window.__DSH_AVATAR_ENGINE__
  return window.__DSH_AVATAR_ENGINE__
}
function avatarSvg(engine, avatar, size = 18) {
  return avatar ? engine.renderAvatarSvg(avatar, { size, reducedMotion: true }) : ''
}

// 主流程
const eng = await loadAvatarEngine()
setInterval(async () => {                       // 客户端就是 3s 轮询 state
  const state = await getState()
  const room = state.rooms.find(r => r.id === CURRENT_ROOM_ID)
  const messages = renderGroup(room, state.bots)
  mount(messages.map(m => ({
    ...m,
    avatarHtml: m.avatar ? avatarSvg(eng, m.avatar, 18) : '',
  })))
}, 3000)
```

---

## 6. 其他相关接口（备查）

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/botmode/api/state` | 全量状态（bots/rooms/transcript/members/actors） |
| GET | `/botmode/api/avatar?botId=` | 单个头像+名称 |
| GET | `/botmode/api/avatar` | 所有头像 map |
| GET | `/botmode/api/avatar/catalog` | 形象库与配色 |
| GET | `/botmode/api/avatar/bundle.js` | 头像渲染引擎 |
| GET | `/botmode/api/transcript?botId=&roomId=&after=&limit=` | 折叠会话日志（单个 Bot 会话，非群聊总线） |
| POST | `/botmode/api/command` | 动作：`{ "type":"room.send","roomId":"...","text":"..." }` 等 |
| POST | `/botmode/api/webhook/<id>` | 入站唤醒（webhook secret 鉴权，免 Cookie） |

`command` 常用 type：`room.send` / `room.control` / `room.save` / `bot.dispatch` / `bot.avatar.save` / `bot.avatar.randomize` 等（完整清单见 `host/api.js` 的 `command()` 方法）。

> 注意：`GET transcript` 拉的是**单个 Bot 的隐藏会话日志**（含 reasoning/工具调用），不是群聊共享 transcript。群聊消息请从 `state.rooms[].transcript` 取。

---

## 7. 客户端现状参考（行为对齐）

当前 Web 客户端的做法（`client.js`）：
- `groupStore.getSnapshot()` 从 `state.rooms` 派生视图，`messages = room.transcript`，`at` 转成时间戳。
- 头像映射 `memberMap = new Map(props.bots.map(b => [b.id, b]))`。
- 每条 bot 消息渲染 `BotAvatarBadge`（`size: 'xs'` = 18px）+ `message.name`。
- Bot 会话页空闲每 12s、运行每 3s 按 `after=<seq>` 增量拉 transcript。
- 群聊页靠 `refreshHost()` 每 3s 全量刷新 state。

远程网关照此对齐即可获得一致的头像 + 名称显示效果。
