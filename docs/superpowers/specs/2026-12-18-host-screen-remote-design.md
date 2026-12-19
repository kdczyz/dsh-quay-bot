# 物理主屏幕远程控制与 public-bot 边桌模式接入设计方案

> 日期：2026-12-18  
> 适用仓库：`dsh-quay-bot`（Host 采集编码端 + 远程网关 + Web 端）与 `public-bot`（Android 客户端）

---

## 1. 意图与背景

当前 `dsh-quay-bot` 已具备 BotScreen 虚拟桌面（面向隔离多 Bot 的 `Xvfb` + `32×32` 脏块 WebP/JPEG `DSH1` 推流），但尚无对**宿主机物理主屏幕**（以及无显卡 Linux 服务器 X11 屏幕）的低占用、高质量实时视频流远程显示与接管能力。

本方案旨在建立一条独立于 BotScreen 虚拟屏的**主屏幕远程链路**：
- **画质优先、适当压低资源**：保持原生分辨率，静止零编码，硬件编码优先；
- **四编码与熔断降级**：支持 `H.265`、`H.264`、`VP9`、`VP8`，支持端到端能力协商与异常/卡顿自动降级及冷却探测回升；
- **鼠标指针本地绘制**：视频流不合成系统光标，由观看端独立渲染光标图形与位置，支持**触控**与**虚拟指针**双操作模式；
- **远程网关透传**：复用 `dsh-remote`（`WS_BIN` 高优通道与 `/__dsh/ws` 端到端加密通道）与 `/botmode/api/*` 鉴权体系，支持浏览器 `WebCodecs` 与 Android `public-bot` `MediaCodec`；
- **`public-bot` 边桌模式接入**：在 `ChatMode.HARNESS`（边桌模式）右侧边栏顶部（`主机信息`卡片上方）接入主屏幕显示、横屏与接管功能（不含访达）。

---

## 2. 目标、非目标与反目标

### 目标（Goals）
1. **三平台原生采集编码守护进程（`dsh-hostscreen`，方案 A）**：
   - **macOS**：物理主显示器（`ScreenCaptureKit` + `VideoToolbox`）。
   - **Windows**：物理主显示器（`DXGI Desktop Duplication` + `NVENC/QSV/AMF/MediaFoundation`）。
   - **Linux 服务器**：X11 显示屏（`XShm + XDamage + XFixes`，适配物理 X11 `:0` 或无头 `Xvfb`/虚拟 X 显示，优先 `VAAPI`，无显卡时使用轻量软编）。
2. **四编码熔断降级**：根据「采集端可编 ∩ 观看端可解」自动选择最优编码，发生初始化失败、单帧超时、解码报错或连续丢帧时自动熔断降至下一档，并支持指数退避冷却探测恢复。
3. **分离式本地指针 + 双模式交互**：采集端剥离光标并下发形状与坐标增量；观看端本地绘制光标与点击反馈，支持触控（Touch）和虚拟指针（Virtual Pointer）模式切换。
4. **低资源、不降画质策略**：画面静止时不编码；拥塞时优先调低码率/帧率并跳过非关键帧，不主动缩放分辨率（除非用户手动选择低画质档）。
5. **`public-bot` 边桌模式集成**：在 `ReplicaRightSidebar` 顶部（`GatewayHostSystemCard`「主机信息」正上方）提供物理主屏幕实时显示、一键横屏全屏与接管控制（含触控/虚拟指针与键盘输入）。

### 非目标（Non-Goals）
- 不包含访达（`GatewayHomeFilesPage` / `/botmode/api/home-files/*`）接入（已由用户确认不在本次范围内）。
- 暂不包含音频采集/回传与麦克风透传。
- 首版仅支持主显示器（或指定的单个 X11 `DISPLAY`），不做多显示器切换器与多屏拼流。
- 不使用 WebRTC UDP（因 Cloudflare Tunnel 仅支持 HTTP/WebSocket TCP）。
- 不替换现有 BotScreen 虚拟屏的 `DSH1` 脏块管线，两条链路并行共存。

### 反目标（Anti-Goals）
- 禁止无变化桌面按固定 FPS 持续盲采盲编。
- 禁止将鼠标光栅化进视频帧（会导致光标移动触发整片视频重编码和双光标重影）。
- 禁止未经显式「接管」授权即允许远端注入键鼠事件，或绕过 `dsh-remote` 的 host fence / E2EE 鉴权。

---

## 3. 约束条件

1. **网络传输约束**：`dsh-remote` 的 Cloudflare Tunnel 仅转发 TCP/HTTP/WS，抗抖动必须通过应用层码率控制（ABR）、有界队列丢帧与 IDR 重同步实现。
2. **解码兼容性约束**：
   - Web 观看端使用 `WebCodecs VideoDecoder`（Firefox 及部分浏览器缺少 HEVC 硬件解码，必须依赖能力协商跳过不兼容编码）。
   - Android `public-bot` 使用 `android.media.MediaCodec`（`video/hevc`、`video/avc`、`video/x-vnd.on2.vp9`、`video/x-vnd.on2.vp8`）。
3. **Linux 无显卡场景约束**：服务器无独立显卡时软编 CPU 成本差异显著（`x264 ultrafast` / `libvpx vp8` 远低于 `x265` / `vp9`），必须依赖 `XDamage` 事件驱动与合理的软编顺序控制。
4. **工具链与构建约束 `[默认决定]`**：当前 Linux 开发机已具备 `gcc/g++/cmake/pkg-config`，未预装 Rust/Swift；原生守护进程采用 **C++20 + CMake（Linux / Windows）+ Swift（macOS，复用仓库已有 `Package.swift` 模式）**，通过统一的本地协议与 Node 桥接层通信，避免强制引入跨平台 Rust 工具链。

---

## 4. 备选方案对比与选型

| 维度 | 方案 A：原生采集编码守护进程（**已选定**） | 方案 B：Node 调度 FFmpeg 子进程 | 方案 C：扩展 Python BotScreen + PyAV |
|---|---|---|---|
| **静止零编码** | 原生支持（SCK/DXGI/XDamage 脏区事件） | 差（固定帧率持续抓帧编码） | 仅 Linux 现成，Win/Mac 缺 |
| **指针分离绘制** | 原生直接拿到独立光标形状与坐标 | 难以拿到系统光标位图与热点 | 需额外三端原生扩展 |
| **编解码切换速度** | 毫秒级同进程热切换，不断流 | 需重启子进程，黑屏 0.3~1s | 取决于 FFmpeg 封装 |
| **资源占用与体积** | 极低（二进制数 MB，硬件零拷贝） | 需随包携带数十 MB FFmpeg | 需在 Win/Mac 打包 Python 环境 |
| **工程代价** | 较高（需维护三端采集/编码实现） | 低 | 中 |

---

## 5. 架构总览

```
┌────────────────────────────────────────────────────────────────────────────┐
│ 被控端宿主机                                                                │
│  ┌────────────────────────────────────┐   本地 Unix Socket / Loopback WS   │
│  │ dsh-hostscreen (原生进程，按需唤醒)  │◄──────────────────────────────┐    │
│  │  · macOS: SCStream + VideoToolbox   │                               │    │
│  │  · Win:   DXGI Dupl + MFT/NVENC/SW  │                               │    │
│  │  · Linux: XShm+XDamage+XFixes+VA/SW │                               │    │
│  └────────────────────────────────────┘                               ▼    │
│                                                  dsh-quay-bot Host Bridge   │
│                                                  (/botmode/api/host-screen) │
│                                                              │              │
│                                                              ▼              │
│                                                  dsh-remote Edge Proxy      │
│                                                  (WS_BIN / /__dsh/ws E2EE)  │
└──────────────────────────────────────────────────────────────┬──────────────┘
                                                               │ WSS (高优实时流)
                                                               ▼
┌────────────────────────────────────────────────────────────────────────────┐
│ 观看端                                                                      │
│  · Web (dsh-quay-bot UI): WebCodecs VideoDecoder + Canvas + 本地指针层      │
│  · Android (public-bot):  MediaCodec(Surface/TextureView) + 本地指针层      │
│    └─ 边桌模式 (ChatMode.HARNESS) 右侧栏顶部（主机信息上方）:                │
│       [ 物理主屏实时显示卡片 ] + [ 横屏全屏 ] + [ 接管 / 双指针模式 ]        │
└────────────────────────────────────────────────────────────────────────────┘
```

---

## 6. 核心模块详细设计

### 6.1 原生采集与编码层（`dsh-hostscreen`）

模块路径：`modules/host-screen/native/`（独立于 `modules/virtual-screen`），由 Node 控制面 `modules/host-screen/host/bridge.js` 按需拉起与守护。

1. **按需生命周期与隐私开关 `[默认决定]`**：
   - **本机显式启用**：物理主屏共享默认关闭，需在宿主机本机配置（`system.config` `hostScreen.enabled = true` / 本机设置或环境变量 `BOTSCREEN_HOST_SCREEN=1`）显式开启，不允许未在本机启用时由远端直接打开物理桌面；
   - **按需唤醒与休眠**：无观看者连接时 `dsh-hostscreen` 不运行（CPU = 0%）；首个合法观看者连入时由 `bridge.js` 拉起，最后一个观看者断开 10 秒后自动停止进程；
   - **默认只读观摩**：远端连入默认仅接收视频与光标渲染流，只有主动获取「接管」写锁后才放行键鼠输入注入。

2. **三平台采集与编码后端**：
   - **macOS (`Swift / ScreenCaptureKit + VideoToolbox`)**：
     - 采集：`SCShareableContent` 选取主显示器 `SCDisplay`，`SCStreamConfiguration` 设 `showsCursor = false`、原生宽高、`pixelFormat = kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange`（NV12）；利用 `SCStreamFrameInfo.dirtyRects` 与内容变化状态跳过静止帧。
     - 编码：`VTCompressionSession` 硬编 H.265 / H.264（`kVTCompressionPropertyKey_RealTime = true`、`AllowFrameReordering = false` 零 B 帧低延迟）；VP8/VP9 作为软编备选（集成 `libvpx` 或仅在硬编熔断时启用）。
     - 光标与输入：通过 `NSCursor` / CoreGraphics 获取当前光标位图、hotspot 与坐标；输入通过 `CGEventCreateMouseEvent` / `CGEventCreateKeyboardEvent`（未授予 macOS 辅助功能/屏幕录制权限时返回明确的权限状态码与引导提示）。
   - **Windows (`C++20 / DXGI + MediaFoundation / SW`)**：
     - 采集：`IDXGIOutputDuplication::AcquireNextFrame` 直接读取主显示器的脏矩形（`GetFrameDirtyRects`）、移动矩形及独立指针形状（`GetFramePointerShape`）和指针位置（`FrameInfo.PointerPosition`）。`AccumulatedFrames == 0` 且指针未变时零编码。
     - 编码：优先硬件 Media Foundation Transform（`MFT_ENUM_FLAG_HARDWARE`，覆盖 NVENC / Intel QSV / AMD AMF 的 H.265、H.264、VP9）；软编兜底采用 `OpenH264`（H.264）与 `libvpx`（VP8/VP9）。
     - 输入：`SendInput`（支持绝对坐标映射至主显示器虚拟桌面空间，区分左/中/右键、滚轮与键盘扫描码）。
   - **Linux 服务器 (`C++20 / X11 + XShm + XDamage + XFixes`)**：
     - 目标显示：读取 `BOTSCREEN_HOST_DISPLAY` 或 `DISPLAY`（默认 `:0`，服务器无物理屏时指向配置好的 X11/Xvfb display）。
     - 采集与静止零开销：订阅 `XDamage` 事件；仅当收到 Damage 通知时调用 `XShmGetImage` 抓取帧数据，无 Damage 通知时事件阻塞等待，**静止 CPU 接近 0%**。
     - 光标：`XFixesSelectCursorInput` 监听光标形状变化，通过 `XFixesGetCursorImage` 读取 ARGB 光标图与 hotspot；`XQueryPointer` 读取坐标。
     - 编码顺序：若存在 `/dev/dri/renderD*` 且 `VAAPI` 可用，优先 VAAPI H.265/H.264/VP9；无硬件加速时采用轻量软编：`libx264`（`preset=ultrafast, tune=zerolatency`）/ `OpenH264`、VP8（`libvpx deadline=realtime, cpu-used=8`），VP9/H.265 软编仅作为低优先备选。

### 6.2 四编码能力协商、多端共享与熔断降级

1. **能力协商（Handshake）与多端共享 `[默认决定]`**：
   - 客户端在 WS 建连首帧发送 `hello`：声明支持的解码器列表及硬解标记，例如 `["h265_hw", "h264_hw", "vp9_hw", "vp8_hw", "h264_sw", "vp8_sw"]`（Web 端用 `VideoDecoder.isConfigSupported()` 动态探测；Android 端用 `MediaCodecList` 动态探测）。
   - **单编码器共享扇出**：为坚守低资源占用原则，同一宿主机只运行**一套主编码器管线**向所有在线观看者扇出；取当前所有在线观看者的解码能力交集，按优先级排序：
     `h265_hw > h264_hw > vp9_hw > h264_sw > vp8_sw > vp9_sw > h265_sw`。
   - 当新观看者加入导致当前编码不在新交集内（如 Android 正看 H.265 时，不支持 HEVC 的 Firefox 加入），服务端自动触发平滑 `codec_switch` 切换至交集最优编码（如 `h264_hw`）；该观看者离开后可由冷却探测回升至 H.265。
   - `[默认决定]` 在无硬件加速的 Linux 服务器上，默认将 `h265_sw` / `vp9_sw` 排在末尾（并可配置关闭），优先保 `h264_sw` 与 `vp8_sw` 的低 CPU 占用与低延迟。

2. **熔断器状态机（Per-Codec Circuit Breaker）**：
   每个编码档位独立维护状态：`CLOSED`（可用）→ `OPEN`（熔断冷却）→ `HALF_OPEN`（试探恢复）。

   - **触发熔断（`CLOSED` → `OPEN`）条件**（满足任一即降级至下一档）：
     1. **初始化/运行错误**：编码器初始化失败或连续 3 次编码报错；
     2. **编码超时（算力过载）**：单帧编码耗时连续 10 帧超过帧预算的 `1.8×`（如 30fps 下 > 60ms），且下调码率后仍无法缓解；
     3. **观看端解码失败**：收到客户端 `decode_error` 上报；
     4. **链路/关键帧恢复失败**：发送队列满连续丢帧超过阈值（如 2 秒内丢帧 > 40%），或连续 3 次 IDR 请求仍未恢复。
   - **降级动作**：
     - 服务端销毁/挂起当前编码器实例，切换下一档编码器；
     - 下发控制帧 `codec_switch { codec, width, height, fps, colorSpace, configData }`；
     - 紧接发送新编码器的首个 IDR 关键帧，客户端就地重置 `VideoDecoder` / `MediaCodec`，不断开 WS 连接。
   - **冷却与试探回升（`OPEN` → `HALF_OPEN` → `CLOSED`）**：
     - 冷却时长采用指数退避：`15s → 30s → 60s → 120s → 300s`（上限 5 分钟）。
     - 冷却到期且画面存在动态更新、且当前全部观看者均支持该高优编码时，进入 `HALF_OPEN` 试探切回；连续稳定输出 5 秒无超时、无丢帧、无客户端报错后复位为 `CLOSED`。

3. **画质优先的码率自适应（ABR）**：
   - 保持采集与编码**原生分辨率不缩放**。
   - 依据发送队列积压深度与客户端 `ack_stats`（RTT / 解码延迟），动态调节目标码率（如 1080p@30fps 区间 `1.5 Mbps ~ 12 Mbps`）和采样帧率上限（静止 0fps → 动态 30/60fps，拥塞先降码率，再适当降帧率至 15fps），保障文字与 UI 边缘清晰度。

### 6.3 指针本地绘制与双交互模式

1. **协议分离**：
   - `cursor_shape`：`{ cursorId: uint64, width, height, hotspotX, hotspotY, format: "rgba8", data: bytes }`。客户端按 `cursorId`（内容哈希）缓存常用光标位图，仅在形状变化时下发一次。
   - `cursor_pos`：`{ x: float32, y: float32, visible: bool, seq: uint32 }`（归一化 `[0..1]` 坐标，仅变化时下发）。
2. **双操作模式**：
   - **触控模式（`TOUCH`）**：
     - 点击直接映射到目标屏对应坐标执行左键点击；单指拖拽触发鼠标按住拖拽；长按触发右键；双指上下滑动触发滚轮；双指捏合缩放本地视口（缩放后按视口变换矩阵反算精确坐标）。
     - 本地绘制触点涟漪/准星反馈，并叠加远端最新光标形态。
   - **虚拟指针模式（`POINTER`）**：
     - 屏幕作为相对触控板：单指滑动按灵敏度系数（默认 `0.5×`）实时驱动**客户端本地光标坐标**并立即重绘（0 延迟跟手），同时按 ≤60Hz 节流发送绝对坐标 `move` 到宿主机；
     - 单击 = 指针位置左键；长按 = 右键；长按后滑动 = 拖拽；双指 = 滚轮与画面缩放。

### 6.4 传输协议与远程网关路由

1. **单一 WebSocket 二进制分帧协议（`DSHV`）**：
   定长 16 字节帧头 `[4B "DSHV"][1B version=1][1B msgType][2B flags][4B seq][4B payloadLen]`：
   - `0x01 VIDEO_FRAME`：8 字节子头 `[1B codecId (1=H264,2=H265,3=VP8,4=VP9)][1B frameFlags (bit0=keyframe, bit1=hasConfig)][2B reserved][4B ptsMs]` + 裸码流负载（Annex-B / VP8/VP9 frame）。
   - `0x02 CURSOR_SHAPE`：JSON 元信息（`cursorId,w,h,hx,hy`）+ zlib 压缩 RGBA。
   - `0x03 CURSOR_POS`：定长 16B（`float32 x, float32 y, uint32 seq, uint8 visible`）。
   - `0x10 CTRL_JSON`：UTF-8 JSON 控制面（`hello` / `hello_ack` / `codec_switch` / `stats` / `takeover_state` / `input` / `decode_error` / `request_keyframe`）。

2. **网关路由与接管锁语义 `[默认决定]`**：
   - **统一路由路径**：全部宿主屏路由挂载在 DSH 主插件 `/botmode/api/host-screen/*` 下（`WS /botmode/api/host-screen/ws`、`GET /botmode/api/host-screen/state`、`GET /botmode/api/host-screen/preview`、`POST /botmode/api/host-screen/takeover|release`），直接复用 DSH `connection.requestRejection` 鉴权与 `dsh-remote` 的高优先级 `WS_BIN` / `/__dsh/ws` 端到端加密通道，不新增单独的 `/gw/*` 独立监听端口（避免多端口发现与双套鉴权维护）。
   - **接管写锁冲突语义**：同一时刻只允许一个 `clientId` 持有写锁租约；新客户端请求接管若已有他人持有，默认返回 `409 Conflict`（返回当前持有者标签与持锁时间），前端提供「强制接管」按钮可传 `{ force: true }` 显式抢占并通知原持有者降回只读；持锁客户端断连或超时无操作自动释放写锁。

### 6.5 Web 端与 `public-bot` 边桌模式接入

1. **Web 端（`dsh-quay-bot/modules/ui/src/`）`[默认决定]`**：
   - 在 `sidebar.footer.action` 槽位注册「主屏幕」按钮（边桌/Bot 模式均可见），点击打开全屏模态查看/接管弹窗；并在「远程」设置面板展示本机主屏共享状态与当前编码/熔断状态。
   - 解码与渲染：使用 `WebCodecs VideoDecoder` 解码并绘制至主 `<canvas>`，上层透明 `<canvas>` 绘制本地光标与触控反馈。

2. **`public-bot` 边桌模式右侧侧边栏接入**：
   在 `public-bot` 中，`ChatMode.HARNESS`（边桌模式）的右侧侧边栏由 `RightSidebar.kt` 的 `ReplicaRightSidebar` 渲染（由 `GatewayApp.kt` 挂载），其中「性能用量」页签（`PerformanceUsageTab`）第一张卡片为 `GatewayHostSystemCard`（`主机信息`）。
   - **接入位置**：在 `PerformanceUsageTab` 的 `Column` 最顶部、`GatewayHostSystemCard`（「主机信息」）**正上方**插入 `HostScreenSidebarCard`（物理主屏幕卡片）。
   - **卡片能力**：
     1. **屏幕显示**：16:9 实时视频预览（`TextureView` + `MediaCodec` 硬解渲染至 `Surface`，支持 Compose 圆角裁剪与侧栏滑动动画，不出现 `SurfaceView` Z-order 穿透），上层叠加本地指针 `Canvas`；顶部右侧展示当前编码与熔断状态胶囊（如 `H.265 HW` / `H.264 SW` / `未启用`）。仅当 `sidebarPresence.rightVisible && !sidebarMotion.moving && selectedTab == "usage"` 时保持流连接，收起或滑出即停流省电。
     2. **横屏**：卡片操作栏提供「横屏」按钮，一键以横屏全屏模式直接打开 `HostScreenFullscreenDialog`（`ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE`，复用 `BotScreenFullscreenDialog` 的前置挖孔避让左侧工具轨）；同时支持点击画面常规进入全屏后在工具轨内横竖屏切换。
     3. **接管**：卡片操作栏与全屏工具轨均提供「接管 / 交还」按钮（状态实时同步 `takeover_state`，冲突时提示是否强制接管）；接管后可在卡片或全屏内操作，全屏支持 **触控 / 虚拟指针（0.5× 精细模式）** 切换（按主机持久化）及直连软键盘输入（复用 `ImeAnchorEditText`）。
   - **独立性**：完全不接入「访达」（无 `GatewayHomeFilesPage` / `home-files` 依赖）。

---

## 7. 我做的默认决定清单（请审阅核对）

为减少来回确认，以下 5 处细节我在文档里按工程最优做了默认定案，若与你设想不符请直接指出：
1. **原生开发语言**：Windows/Linux 用 `C++20 + CMake`，macOS 用 `Swift`（与仓库已有 `mac-vm` 一致），不引入 Rust 工具链。
2. **网关走现有 `/botmode/api/host-screen/*`**：直接走 `dsh-remote` 的高优 `WS_BIN` 和 `/__dsh/ws` E2EE 通道，不再另开一套 `/gw/*` 独立端口；仅在后续需要 SSH 直连绕过 3080 时再补 loopback 端口。
3. **本机显式开启共享**：物理主屏涉及本机隐私，默认关闭且仅在宿主机本机配置/界面中显式开启，不允许远端盲开。
4. **多观看者共享单编码器 + 接管锁 `409` 防误抢**：多人同时看时取解码交集跑同一条编码流（省资源），有人已接管时后入者需确认强制抢占（`force=true`）。
5. **Web 端入口放在左侧栏底部**：在 `sidebar.footer.action` 新增「主屏幕」按钮点开全屏弹窗，并在「远程」弹窗里展示开关与状态。

---

## 8. 实施阶段工作切分预览

1. **阶段 1（协议与原生端）**：定义 `DSHV` 二进制协议与熔断状态机；实现 `dsh-hostscreen`（Linux X11 `XShm+XDamage+XFixes` 首通，同步交付 Win DXGI 与 macOS ScreenCaptureKit 工程与编译脚本）。
2. **阶段 2（服务端与网关桥接）**：实现 `modules/host-screen/host/bridge.js`、`/botmode/api/host-screen/*` 路由与接管锁，验证经 `dsh-remote`（含 E2EE）稳定透传。
3. **阶段 3（Web 观看与控制端）**：在 `modules/ui/src/` 实现 `WebCodecs` 解码、本地光标渲染、触控/虚拟指针切换及左侧栏底部入口。
4. **阶段 4（`public-bot` 边桌模式接入）**：在 `public-bot` 实现 `HostScreenWsStream`、`HostScreenDecoder`（`MediaCodec` + `TextureView`）、`HostScreenSidebarCard` 与 `HostScreenFullscreenDialog`，并接入 `RightSidebar.kt`（`主机信息`上方）与 `GatewayApp.kt`。
