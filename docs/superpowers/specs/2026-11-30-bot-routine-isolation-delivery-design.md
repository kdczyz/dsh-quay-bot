# Bot 定时任务隔离与完成消息设计

日期：2026-11-30

## 目标

- 每个 Bot 的 `scheduled_tasks` 只能管理属于当前 Bot 的任务；其他 Bot 的任务统一表现为 `not_found`，列表和历史也只返回自己的数据。
- 默认后台任务在独立 Session 执行，完成后将真实结果发送到该 Bot 与用户的私聊，并向已配置的外部通知通道发送完成事件。
- 保留 RunLog 与 routineNotices，消息发送失败不改变任务本身的执行结果。

## 已确认选择

用户选择“私聊 + 外部通知”。直接投递已产生的真实结果，不再调用一次模型生成通知。

## 方案比较

- **复用执行结果并投递（采用）**：Deliverer 将 fresh/named 任务结果追加到所属 Bot 的 primary Session，同时调用 NotificationHub。无额外模型费用，结果与 RunLog 一致。
- **再次调用 Bot 生成汇报**：会新增模型调用、延迟和副作用，且可能产生与执行记录不一致的文本，不采用。
- **只增加通知中心卡片**：无法形成所属 Bot 的持久私聊消息，不符合已选择的投递目标。

## 实现范围

1. **隔离验证与补齐**
   - 保留 TaskService 以 caller.bot.id 为唯一 Bot 身份的机制，禁止参数覆盖。
   - 用公共 `scheduled_tasks` 入口覆盖 list/get/create/update/pause/resume/run/remove/history 的跨 Bot 用例。
   - 人类通过 UI 管理指定 Bot 的现有能力保持不变。

2. **私聊完成消息**
   - Dispatcher 增加写入所属 Bot primary Session 的结果消息方法，并刷新持久化与 Bot 预览。
   - fresh/named 任务完成后写入 primary；本来就使用 primary 的任务不重复追加同一结果。
   - routineNotices 继续记录，私聊写入失败时仍保留后台记录并记录日志。

3. **外部完成通知**
   - Deliverer 调用现有 NotificationHub，事件类型为 `routine_complete`，携带任务、Bot、Run、结果摘要。
   - 仅在启用外部通知且配置 Webhook 时实际发送；发送失败不影响 Run 状态。
   - 设置中增加“定时任务完成”开关，默认开启。

4. **静默与空结果**
   - 默认执行提示要求返回简短结果；只有原任务明确要求静默时才使用 `[SILENT]`。
   - 显式 `[SILENT]` 和 `deliver:none` 保持静默；显式房间投递保持原目标。
   - 成功但没有文本时发送标准完成提示，保证默认完成可见。

5. **同步与验证**
   - 同步修改 `packages/dsh-botmode` 和 `packages/dsh-quay-bot`。
   - 先新增失败测试，再实现；运行 routines、isolation、governance-channels、host 测试及包级测试。
   - 通过插件管理流程更新当前 profile，并验证实际安装副本。

## 非目标

- 本轮不改变 cron 定点、时区、misfire、overlap、预算或重试策略。
- 不引入额外的模型汇报调用，不改变 Group Room 的消息协议。

## 用户修订单：后台指令与完成结果分离

- 所有 Routine（包括 UI 创建、legacy 和旧 `primary` 记录）统一在 fresh/named 后台 Session 执行。
- 系统自动注入的任务指令不进入用户与 Bot 的主会话。
- 完成结果仍按已批准的“私聊 + 外部通知”投递；主会话只出现完成结果，不出现执行指令。
