# QuayRemote 多端生态与对齐说明

所有端均遵循 [protocol-v1.md](./protocol-v1.md) 并通过 [v3-golden-vectors.json](../fixtures/crypto/v3-golden-vectors.json) 逐字节密码学验证。

| 平台 | 当前状态 | 路径 / 依赖 | 后续动作 |
| :--- | :--- | :--- | :--- |
| **DSH 插件 (Node)** | **已就绪** | `modules/remote/` | 含 P0 代理/白名单、P1 9 域名/Pinning、E2EE v2/v3、TURN 凭证与信令模块 |
| **Android 原生** | **已就绪** | `dsh-quaybot`（Kotlin + Compose） | 含 9 域名回退、身份 Pinning、4 级选路规划、10Mbps 硬解投屏；接入实时 WebRTC DataChannel 可选引入 `io.getstream:stream-webrtc-android` |
| **浏览器扩展 (MV3)** | **已交付** | `apps/browser/`（Chrome / Edge） | 开发者模式直接「加载已解压的扩展程序」即可并发探测 9 个中继域名并一键直达最优控制台 |
| **Web 门户** | **已有服务端入口** | `quayremote` `/auth` 与 `/app` | 可进一步扩展独立 Web E2EE SPA（直接复用浏览器原生 `SubtleCrypto` 实现 `protocol-v1`） |
| **iOS (SwiftUI)** | **待工具链构建** | 需 macOS Xcode + Apple Developer 签名 | 复用 `CryptoKit`（P-256 / HKDF-SHA256 / AES-GCM）对接 `v3-golden-vectors.json` |
| **HarmonyOS (ArkTS)** | **待工具链构建** | 需 DevEco Studio + OHOS SDK | 复用 `@ohos.security.cryptoFramework` 对接 `v3-golden-vectors.json` |
