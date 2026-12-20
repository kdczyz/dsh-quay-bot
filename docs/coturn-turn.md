# coturn（TURN/STUN）部署配置指南

为实现跨公网四级传输 `LAN → P2P (WebRTC) → TURN → Relay`，在 ARM 服务器 `161.33.207.91` 上按以下步骤启用 `coturn`。

## 1. 安装与配置

```bash
sudo apt-get update && sudo apt-get install -y coturn
```

`/etc/turnserver.conf`：

```ini
listening-port=3478
tls-listening-port=5349
external-ip=161.33.207.91
realm=quaybot.cc.cd
fingerprint
lt-cred-mech
use-auth-secret
static-auth-secret=<替换为强随机 32 字节密钥>
min-port=49152
max-port=65535
no-loopback-peers
no-multicast-peers
no-cli
```

## 2. 防火墙与云安全组（必须放行）

- `3478/udp` 与 `3478/tcp`（STUN/TURN）
- `5349/tcp`（TURNS，可选）
- `49152-65535/udp`（TURN 媒体/DataChannel 中继端口段）

## 3. 中继网关 `hub.env` 配置

```env
DSH_STUN_URLS=stun:161.33.207.91:3478
DSH_TURN_URLS=turn:161.33.207.91:3478?transport=udp,turn:161.33.207.91:3478?transport=tcp
DSH_TURN_SECRET=<与 /etc/turnserver.conf 相同的密钥>
DSH_TURN_TTL_SECONDS=300
```

配置后重启 `coturn` 与 `dsh-gateway-hub.service`，`GET /api/v1/turn/credentials` 会自动按 coturn REST API 规范向同账号设备签发短期凭证（`300s` TTL）。
