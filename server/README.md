# DSH 自托管中继服务（自带账号登录页）

插件「公网访问 → 持久连接」原本依赖中继侧提供一个 `/auth` 账号门户。仓库里发布的官方中继有时并没有
挂上这个页面，于是插件里的登录框只能拿到 `{"error":"missing_host"}`，表现为**白色空白 + 登不进去**。
本目录就是补上这块缺口的服务端实现：**零依赖 Node 程序**，自带

- `GET /auth` 账号门户（登录 / 注册 / 多设备签发），可被插件 iframe 内嵌；
- `POST /api/auth/*` 账号 API（邮箱 + scrypt 口令，Bearer Token，30 天）；
- `GET|POST /api/devices*` 设备（hostId + 反向 Agent 密钥）签发、轮换、注销；
- `GET /agent/<hostId>` 反向 Agent 通道（`X-Agent-Secret` 鉴权、rt/bulk 双泳道、心跳与顶替）；
- `ANY /<hostId>/...` 公网入口，把 HTTP 与 WebSocket **原样透传**给该主机上的本机 relay；
- `GET /healthz` 健康检查。

业务流量（Bot API、虚拟屏、E2EE 帧）由主机侧本机 relay 做端到端加密，本服务只搬字节，
不持有连接密码，也不解密任何内容。

---

## 1. 五分钟跑起来

```bash
# 需要 Node >= 18，无需 npm install
PORT=8787 \
PUBLIC_ORIGIN=https://relay.example.com \
DATA_DIR=/var/lib/dsh-relay \
node server/index.mjs
```

- 打开 `http://<host>:8787/auth` 就是登录 / 注册页；
- 注册后页面会给这台机器签发一个 `hostId` 与 `secret`；
- 在插件里把「自建中转地址」填成这个服务的地址，登录页会内嵌回来，登录成功后自动写入凭据并拉起反向 Agent。

环境变量：

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `PORT` | `8787` | 监听端口 |
| `HOST` | `0.0.0.0` | 监听地址 |
| `DATA_DIR` | `server/data` | 账号库（`relay-accounts.json`，0600） |
| `PUBLIC_ORIGIN` | 取自请求头 | 生成的固定地址前缀，**放到反向代理后面时务必显式设置** |
| `ALLOW_REGISTER` | `1` | 设为 `0` 关闭自助注册（只允许已有账号登录） |

## 2. 反向代理 + TLS（nginx）

```nginx
server {
  listen 443 ssl http2;
  server_name relay.example.com;

  ssl_certificate     /etc/letsencrypt/live/relay.example.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/relay.example.com/privkey.pem;

  client_max_body_size 64m;
  proxy_read_timeout   300s;
  proxy_send_timeout   300s;

  location / {
    proxy_pass http://127.0.0.1:8787;
    proxy_http_version 1.1;
    proxy_set_header Host              $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Host  $host;
    # WebSocket（/agent/<hostId> 与虚拟屏 / 远程会话）
    proxy_set_header Upgrade    $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_buffering off;
  }
}
```

> 反向 Agent 用的是 WebSocket，Gzip 由主机侧完成，中继不解压；`proxy_buffering off` 能让首屏更快。

## 3. systemd

```ini
# /etc/systemd/system/dsh-relay.service
[Unit]
Description=DSH self-hosted relay (account portal + reverse agent tunnel)
After=network.target

[Service]
Type=simple
User=relay
WorkingDirectory=/opt/dsh-relay
Environment=PORT=8787
Environment=PUBLIC_ORIGIN=https://relay.example.com
Environment=DATA_DIR=/var/lib/dsh-relay
ExecStart=/usr/bin/node /opt/dsh-relay/server/index.mjs
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=full
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now dsh-relay
curl -s https://relay.example.com/healthz
```

## 4. 客户端怎么接

1. 插件 →「公网访问」→「持久连接」；
2. 展开「自建中转地址」，填 `https://relay.example.com`，点「切换」；
3. 登录框内嵌 `https://relay.example.com/auth`，注册或登录；
4. 页面把 `hostId` / `secret` 交回插件，插件写入 `~/.dsh-remote/state/hub-account.json`（0600）并拉起反向 Agent；
5. 固定地址即 `https://relay.example.com/<hostId>`，手机扫码或浏览器打开后输入本机连接密码即可。

也可以用环境变量在中继缺少 `/auth` 时改指向已有门户：`DSH_RELAY_AUTH_URL=https://relay.example.com/auth`。

## 5. 账号 / 设备 API

```bash
BASE=https://relay.example.com

# 注册（返回 token + 默认设备凭据）
curl -sX POST $BASE/api/auth/register \
  -H 'content-type: application/json' \
  -d '{"email":"me@example.com","password":"Passw0rd123","label":"mac-air"}'

# 登录
TOKEN=$(curl -sX POST $BASE/api/auth/login \
  -H 'content-type: application/json' \
  -d '{"email":"me@example.com","password":"Passw0rd123"}' | jq -r .token)

# 账号信息 / 设备列表
curl -s -H "authorization: Bearer $TOKEN" $BASE/api/auth/me
curl -s -H "authorization: Bearer $TOKEN" $BASE/api/devices

# 再签一台机器
curl -sX POST -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"label":"ubuntu-vps"}' $BASE/api/devices

# 取某台设备的凭据（hostId + secret + publicUrl）
curl -s -H "authorization: Bearer $TOKEN" $BASE/api/devices/<hostId>/credential

# 轮换密钥（旧 Agent 会被立即踢掉）
curl -sX POST -H "authorization: Bearer $TOKEN" $BASE/api/devices/<hostId>/rotate

# 注销设备
curl -sX DELETE -H "authorization: Bearer $TOKEN" $BASE/api/devices/<hostId>
```

## 6. 安全说明

- 密码用 `scrypt` 加盐哈希存储，登录令牌是 32 字节随机值，30 天过期；
- 反向 Agent 只认 `hostId + secret`，鉴权失败返回 `403 account_required` / `bad_secret`，不会泄露账号存在性；
- 同一 `hostId + lane` 的新连接会以 `4000 replaced` 顶替旧连接，避免多实例互踢出现“幽灵在线”；
- 中继只做字节搬运：Bot 业务、虚拟屏、连接密码全部在主机侧本机 relay 完成 E2EE；
- 账号库按 0600 落盘，建议再配合 `DATA_DIR` 的目录权限与定期备份。

## 7. 自检

```bash
curl -s http://127.0.0.1:8787/healthz
# {"ok":true,"accounts":1,"hosts":1,"requests":12,"wsOpen":2,"errors":0}

# 端到端（注册 → 设备 → 用凭据连 Agent）可参考仓库里的手动验证步骤：
#   1) 插件切到该地址并登录；
#   2) curl -s https://relay.example.com/<hostId>/healthz?  走本机 relay 的健康检查；
#   3) 浏览器打开 https://relay.example.com/<hostId> 输入连接密码。
```
