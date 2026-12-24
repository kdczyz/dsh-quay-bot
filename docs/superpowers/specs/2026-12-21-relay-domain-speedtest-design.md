# 中继域名测速与可达绑定设计

> 日期：2026-12-21
> 适用仓库：`dsh-quay-bot`

## 意图

在「公网访问 / 中继账号登录」面板中增加域名测速能力，解决默认单一中继域名不可达时账号门户显示超时、用户无法快速改用备用域名的问题。

## 已确认范围

- 用户选择方案 A：探测 + 可达绑定。
- 支持手动指定域名。
- 支持自动选择延迟最低的可达域名。
- 自动或手动选定后写回插件配置，成为后续账号操作与 Gateway Agent 的默认网关。
- 内置 9 个域名视为同一 QuayRemote 服务池，切换后复用同一账号/设备流程；自定义域名作为独立 Server，手动指定后绑定。

## 目标

1. 后端提供域名探测命令，并发测试内置域名池及当前配置域名。
2. 探测结果包含 URL、延迟、HTTP 状态、是否可用、是否当前绑定。
3. 前端新增测速卡片：显示当前域名、延迟列表、自动选择按钮、手动指定输入框和绑定按钮。
4. 自动选择时选择最低延迟且确认为有效 `/auth` 页面的域名。
5. 绑定域名时调用现有 `remote.gatewaySetUrl`，写回配置并重启 Gateway Agent。
6. 登录/注册/找回继续使用当前绑定的 `gatewayUrl`，流程内不切换域名。

## 非目标

- 不做账号请求中途 failover。
- 不做验证码跨域名迁移。
- 不修改备用域名池内容。
- 不改变 Gateway Agent 的协议或泳道逻辑。
- 不实现 DNS/Anycast 层切换。

## 约束

- 探测必须复用现有 `fetchWithProxy`、`isHttpOriginAllowed` 和 `probeHubAuthUrl`，遵守代理与 HTTP 白名单策略。
- 探测结果不应缓存太久，默认 60 秒，与现有 hub auth probe 一致。
- 自定义域名输入只接受 `http:` / `https:`，默认补全 `https://`。
- 绑定自定义域名属于配置变更，但不是删除/覆盖用户文件，调用现有原子写入路径。
- 前端源码在 `modules/ui/src/15-remote-and-entry.js` 和 `modules/ui/src/04-styles.js`，需要执行 `node modules/ui/build.mjs` 重建 `client.js`。

## 实现方案

### 后端

在 `modules/remote/host.js`：

- 新增内部方法 `#probeCandidateGatewayUrls({ customUrl, candidates })`：
  - 候选 URL：当前配置网关、内置 9 域名、可选 custom URL；
  - 对每个候选构造 `${base}/auth`；
  - 使用 `probeHubAuthUrl` 判断是否是真实登录页；
  - 记录 `rttMs`、`status`、`ok`、`url`、`gatewayUrl`、`error`、`hint`；
  - 并发执行，超时 2500ms；
  - 结果按 `ok` 优先、`rttMs` 升序排序。
- 新增 `probeGatewayDomains({ customUrl })`：
  - 返回 `{ ok, currentGatewayUrl, bestGatewayUrl, results }`。
- 新增 `bindGatewayDomain({ gatewayUrl, auto })`：
  - 对非当前域名执行可达性预检；
  - 调用 `gatewaySetUrl({ gatewayUrl })` 写回配置并重建 Agent；
  - 返回 status。

在 `modules/api/index.js`：

- `remote.probeGatewayDomains`
- `remote.bindGatewayDomain`

### 前端

在 `modules/ui/src/15-remote-and-entry.js` 的 `RemoteDialog`：

- 新增 state：
  - `gatewayProbe`
  - `gatewayProbeBusy`
  - `customGatewayUrl`
- 进入面板或刷新 status 后，若 `needsHubLogin`，自动触发一次探测。
- 在 `hubAuthPane` 顶部新增测速卡片：
  - 当前绑定域名 + 延迟；
  - 推荐域名 + 延迟；
  - 域名列表（最多显示 9+ 项，带状态与延迟）；
  - 「自动选择最低延迟」按钮；
  - 手动域名输入框 + 「测速并绑定」按钮；
  - 「重新测速」按钮。
- 自动选择调用 `remote.bindGatewayDomain({ gatewayUrl: best, auto: true })`。
- 手动绑定调用 `remote.bindGatewayDomain({ gatewayUrl: custom, auto: false })`。
- 绑定成功后刷新 `remote.status`，清除门户不可达错误。

在 `modules/ui/src/04-styles.js`：

- 增加 `.bm-remote-gateway-*` 样式，保持现有 restrained 卡片风格。

### 验证

1. `node modules/ui/build.mjs --check` 必须通过。
2. 连接相关测试必须通过到当前基线：此前 121 项中 120 通过、1 项因三泳道竞态失败；本次不得新增失败。
3. 用 Node 直接调用 `probeGatewayDomains` 可返回内置域名池结果。

## 风险

- 探测所有内置域名会增加少量网络请求，但只在远程面板打开/手动刷新时触发，结果缓存 60 秒。
- 绑定域名可能重启 Gateway Agent，短暂影响持久连接；绑定操作在 UI 中有明确按钮与 busy 状态。
- 自定义域名若与内置域名不是同一账号体系，用户需自行确认账号可用；探测仅验证 `/auth` 页面可达。
