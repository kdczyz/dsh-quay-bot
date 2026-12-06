# DSH Gateway — WebSocket 反向连接方案（PoC 验证）

这是免自有域名、用 Cloudflare 免费 `workers.dev` 实现永久固定地址 + 多主机路由的方案。
**当前状态：PoC，核心链路需在干净 Cloudflare 账号验证。**

## 为什么用这个方案

Cloudflare 的两条限制让常规 Worker 代理走不通：
- Worker `fetch("https://<tunnel-id>.cfargotunnel.com")` 不通（私有端点）
- Worker 连自己的 workers.dev 地址 → TCP Loop detected

绕开办法：**反过来连**。本机 DSH 主动连 Worker 的 WebSocket，浏览器请求经 Worker 通过这个 WS 转发到本机——Worker 从不主动 fetch 本机。这是 ngrok/vless 类工具的标准做法。

## 架构

```
浏览器 → https://<worker>.<账号>.workers.dev/<hostId>/...
       → Worker (Durable Object 枢纽，按 hostId 路由)
       → WebSocket → 本机 gateway-agent.mjs
       → http://127.0.0.1:44691 (DSH relay)
```

- 一个账号一个 Worker（workers.dev 地址固定、复用）
- 每台 DSH 主机一个 `hostId`，各自连同一个 Worker → 按 hostId 隔离路由
- 加机 = 新 hostId 连上；换机 = 新机用同 hostId 连、旧机断开；退出 = 断开 hostId

## 免费额度够不够（Cloudflare 官方数据）

| 资源 | 免费版 | 说明 |
|---|---|---|
| Worker 请求 | 100,000/天 | 足够个人或小团队远程控制 |
| DO 请求 | 100,000/天 | WebSocket 消息计入 |
| DO duration | 13,000 GB-s/天 | 用 Hibernation API，空闲连接不计费 |
| Worker CPU | 10ms/请求 | 纯转发不耗 CPU |
| 请求体 | 100MB | 足够 |
| HTTP 时长 | 无限制 | 长连接 OK |

结论：**个人/小团队完全够用**。

## 部署验证（约 10 分钟）

### 1. 部署 Worker

```bash
cd <插件目录>/modules/remote/src
# 改 wrangler.toml.example 里的 name 为全局唯一名，另存为 wrangler.toml
npx wrangler login            # 登录你的 Cloudflare 账号（workers.dev 正常的那个）
npx wrangler deploy           # 部署，输出 https://dsh-gateway.<你的子域>.workers.dev
```

验证：`curl https://dsh-gateway.<你的子域>.workers.dev/ping` 应返回 `ok`。

### 2. 本机启动 agent

```bash
node gateway-agent.mjs wss://dsh-gateway.<你的子域>.workers.dev/agent/myhost myhost 44691
```

应输出 `[agent] connected`。

### 3. 测试端到端

```bash
curl https://dsh-gateway.<你的子域>.workers.dev/myhost/__dsh/health
```

期望：返回 DSH relay 的 health 响应（200）。

如果通了 —— 核心链路验证成功，我再把它接进插件 UI（自动部署 Worker、自动起 agent、多主机管理）。
如果 530/失败 —— 把错误发我，我调整实现。

## 隐私与流量

- **你的 OAuth client**：用户授权时授予它 DNS/Tunnel/Workers 写权限；PKCE 下 token 在用户本机换，不经你
- **日常流量**：用户 → 用户自己的 workers.dev → 用户账号的 Worker → WS → 跑 DSH 的机器。不经你的域名
- **多主机**：hostId 隔离，各主机数据独立
- **你（OAuth client 所有者）**：只能看到 client 授权记录；看不到 token、看不到用户流量

## 待验证风险

1. DO WebSocket Hibernation 下 `getWebSockets(tag)` 是否稳定（代码用了 Hibernation API）
2. 大响应/流式响应（当前实现简单 buffer，未做分片流式）
3. 免费账号 workers.dev 被风控的情况（换个干净账号即可）

这些都可以验证后再优化。
