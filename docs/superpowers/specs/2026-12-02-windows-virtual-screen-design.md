# Windows 系统 Bot 虚拟屏（BotScreen）实现方案（Track W1）

- **状态**：已定稿，v1 实现中
- **决策确认**：
  1. 主技术路线：**Track W1（托管独立 WSL2 私有发行版 `dsh-botscreen`）+ 远程 Linux 网关兜底**；
  2. 数据分层：**热运行数据（Chromium Profile / `Xauthority` / 文件锁）留在 WSL2 内部 ext4，用户可见资产（`downloads/` / `artifacts/` / `audit/`）直通 Windows `%USERPROFILE%\.dsh\botmode\screens`**；
  3. 镜像发布标签：**独立新标签 `wsl-v1`**（`botscreen-wsl-linux-{amd64,arm64}.tar.gz` + `manifest.json`，与 macOS `vm-v1` 解耦）。

## 1. 架构要点

- **独立托管发行版**：通过 `wsl.exe --import dsh-botscreen <dir> <rootfs.tar.gz> --version 2` 在用户态导入独立实例，不影响用户自有 Ubuntu/Debian 发行版。
- **代码零重下镜像热升级**：启动前计算 `modules/virtual-screen/botscreen/` 树指纹（`.sync-meta.json`），通过 `tar` 管道秒级同步到 WSL2 ext4 `/opt/dsh-botscreen`（同步时自动清理 `.sh` 的 `\r`）。
- **端口可达双保险**：优先使用 WSL2 `localhostForwarding` 直连 `127.0.0.1:6200`；若探测不通自动读取 WSL `eth0` IP 并在 Host 侧起轻量 TCP 桥接（`127.0.0.1:<port> -> <wslIp>:6200`）。
- **两阶段空闲回收**：
  - 阶段 1（全屏停止 ≥ 15s）：`sync && echo 3 > /proc/sys/vm/drop_caches` 归还页缓存；
  - 阶段 2（全屏停止 ≥ 5min）：优雅停网关并 `wsl.exe --terminate dsh-botscreen`，内存归零（0 MB / 0% CPU）。
- **全功能对齐**：
  - 真机监控：`os.cpus()` + `os.totalmem()/freemem()` + `statfsSync(SystemDrive + '\\')`；
  - 密码箱 Vault：Windows 自动改用 Named Pipe（`\\.\pipe\dsh-botmode-vault-<hash>`）；
  - 远程连接：`dsh-remote` + `cloudflared.exe` + `/gw/*` 开箱打通；
  - 全部后台调用强制 `windowsHide: true`（零黑框闪烁）与 `WSL_UTF8=1` + UTF-16LE 兼容解码。
