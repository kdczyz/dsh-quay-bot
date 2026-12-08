# Bot 模式的提示词工程

> 目标读者：想调 Bot 的行为、又不想凭感觉改字符串的人。
> 代码入口：`modules/bot-core/persona/prompt-structure.js`（结构层）+ `modules/bot-core/persona/persona.js`（装配层）。
> 方法论基线：开源提示词库 [prompts.chat](https://github.com/f/prompts.chat)（原 Awesome ChatGPT Prompts）的
> 「有效提示词六要素」「系统提示词五段位」「持久 Bot / 团队交接」三章，以及它的 `variables` / `quality` 两个包。

---

## 1. 为什么不是「一段大字符串」

早先 Bot 会话只拿到一坨拼起来的文本：SOUL.md + 名册 + 协议 + 记忆。它能让 Bot 跑起来，但没有正面回答四个问题：

| 问题 | 缺失的后果 |
|---|---|
| 它扮演谁、服务谁？ | 模型只能从名字猜，人格随上下文漂移 |
| 它在这台机器上到底能调什么？ | 明明被 deny 的工具还会尝试，浪费一整轮 |
| 什么时候必须停下来问人？ | 无人值守的例程替用户做决定 |
| 什么样的回复算「做完了」？ | 同一件事每轮格式都不一样，无法验收 |

现在的装配是**分层**的：DSH 负责工具骨架，Bot Mode 负责身份、边界、交接与验收（详见 [`personaBlock`](../modules/bot-core/persona/persona.js)）。

---

## 2. 装配顺序（prompt-cache 友好）

`personaBlock()` 每次按同一顺序输出，静态段在前、动态段在后，前缀稳定可缓存：

| # | 段 | 来源 | 变不变 |
|---|---|---|---|
| 1 | SOUL.md | 用户手写 / 创建时写入 | 手改才变 |
| 2 | `## Team Roster` | 其他 Bot 的 name / role / handoff（每人 `[id: …]` 只出现一次） | 名册变才变 |
| 3 | `## Identity Sheet` | `role` / `audience` / `escalation` / 工具清单 / 技能清单 | 设置变才变 |
| 4 | `## Working Context` | 工作目录、会话类型（1:1 / 群房 / 例程）、模型 | 每会话 |
| 5 | `## Execution Protocol, Skills & Memory Contract` | 固化规则（技能优先、记忆卫生、接管边界、密码箱） | 不变 |
| 6 | `## Session Rules` | 1:1 与群房两套规则 | 会话类型变才变 |
| 7 | `## Output Contract` | `outputContract` + 通用验收格式 | 设置变才变 |
| 8 | Response Format 协议、MCP 索引、Memory Hub 块 | 设置 / MCP / 记忆提供方 | 按开关 |
| 9 | MEMORY.md | Bot 自己的运维记忆 | 每轮可能变 |

`botmode:persona:<botId>` 这一整块由 `index.js` 的 `configureAgentOnce()` 以 `order: 500` 挂进系统提示词；
Bot 之外的项目级注入（`dsh_boost`、第三方 persona、deliverable 引用等）在
`isolation.js` 的白名单里被整段剥掉——Bot 会话看到的不是「DSH 提示词 + 插件提示词」，而是
**被裁剪后的工具骨架 + 这里的结构层**。

---

## 3. 六要素：每个 Bot 具体落在哪

prompts.chat 的六要素在此项目的落点：

| 要素 | 落点 | 空着会怎样 |
|---|---|---|
| Role | `bot.role` + `## Identity Sheet` 的 `acts as` | 审计报 `missing_role`；只写头衔会报 `title_only_role` |
| Context | 自动：工作目录、会话类型、模型、工具、技能 | 不需要手填 |
| Task | `bot.instructions`（常驻指令） | 审计报 `empty_persona` |
| Constraints | `bot.escalation` + `approvalPolicy` + `tools.deny` | 审计报 `missing_escalation` |
| Format | `bot.outputContract` + Response Format 协议 | 审计报 `missing_output_contract` |
| Examples | 指令里的示例 / 代码块 | 建议项，不阻塞 |

对应字段都可在「新建 / 编辑 Bot → 提示词契约（可选）」里填，也可直接走 Host API：

```jsonc
// bot.save
{
  "botId": "bot_x",
  "draft": {
    "role": "读支持工单队列，把三条最集中的抱怨连链接交给写手",
    "audience": "Product 团队",
    "outputContract": "三条抱怨 + 每条来源链接 + 下一步",
    "escalation": "联系客户、提交工单、删除记录",
    "handoff": "每条结论都带链接的调研简报"
  }
}
```

`handoff` 是「队友交给它什么」。填了才会出现在名册里：
`- **Writer** — Turns briefs into drafts [id: bot_x] · hand over: 每条结论都带链接的调研简报`。
没填就只显示名字与职责——**不会**把职责原样复读成「hand over」，因为那对发送方没有任何信息量。
角色因此是「收到什么 / 交出什么」，而不是一个头衔，这是 prompts.chat 关于团队交接的核心要求。

---

## 4. 审计：不调模型的确定性质量门

两个审计函数，都返回 `{ score, verdict, issues, stats }`，`verdict` 取 `ready | thin | vague`：

- `auditBotPrompt(spec)` —— 六要素覆盖率加权（role .30 / task .20 / context .15 / constraints .15 / format .10 / examples .10），硬错误直接压低。
- `auditRoutinePrompt(routine)` —— 例程专项：问句、跨会话指代、缺产出、缺止损线、无默认值变量。

可用命令：

```bash
# 按草稿实时审计（Bot 详情页的体检卡片走的就是这条）
curl -s -X POST http://127.0.0.1:3080/botmode/api/command \
  -H 'content-type: application/json' \
  -d '{"type":"prompt.audit","botId":"bot_x","draft":{"role":"…","escalation":"…"}}'

# 预览「这个 Bot 真正会收到的整段提示词」+ 审计结果（只读）
curl -s -X POST http://127.0.0.1:3080/botmode/api/command \
  -H 'content-type: application/json' \
  -d '{"type":"prompt.preview","botId":"bot_x"}'

# 审计一条例程
curl -s -X POST http://127.0.0.1:3080/botmode/api/command \
  -H 'content-type: application/json' \
  -d '{"type":"routine.audit","routineId":"rt_x"}'
```

常见 issue code（稳定，可在 UI / 测试里依赖）：

| code | 级别 | 含义 |
|---|---|---|
| `empty_persona` | error | 既没 role 也没 instructions |
| `missing_role` / `title_only_role` | warn / suggest | 缺角色 / 只写了头衔 |
| `missing_escalation` | warn | 没写「什么时候必须问人」 |
| `missing_output_contract` | suggest | 没写验收格式 |
| `unfilled_variable` | warn | `${slot}` 没有默认值，会原样进模型 |
| `contradiction_ask` | warn | 「从不要问 / 总是要问」自相矛盾 |
| `asks_a_question`（例程） | warn | 无人值守却写了问句 |
| `not_self_contained`（例程） | warn | 「像上次那样」——每次运行都是新会话 |
| `missing_output` / `missing_stop_line`（例程） | warn | 缺产出 / 缺止损线 |

`checkPromptQuality(text)` 是与 prompts.chat `quality.check` 同形的单条文本打分（含 gibberish、过短、过长、六要素统计）。

---

## 5. 变量槽：`${name:default}`

例程与提示词支持三种写法（前两种会被当成同义写法编译，便于从别的提示词库直接粘贴）：

```
${source}                必填槽
${source:the Q4 sheet}   带默认值的槽
{{source}} [[source:…]]  兼容 prompts.chat 检测到的旧写法
```

- `extractVariables(text)` → 去重后的槽清单；
- `compileVariables(text, values)` → `{ text, filled, missing }`：有值用值，无值用默认，都没有就**保留原样**并进 `missing`。

例程运行时（`buildRunPrompt`）会把 `routine.vars` 填进指令；填不上的槽会多出一行
`[Unfilled slots: …。Treat them as unknown…]`，让无人值守的运行**报告未知，而不是编一个值**。

---

## 6. 例程 = 岗位说明，不是一句祈使句

例程在没人看着的时候跑，每个留白都会变成一个它自己的决定。所以例程多了一层可选契约
（`routine.contract`，五项都可空）：

```jsonc
{
  "name": "每周账号健康报告",
  "prompt": "读 ${source:Accounts 表} 与支持队列最近 7 天，产出周报。",
  "contract": {
    "inputs": "Accounts 表、支持队列最近 7 天",
    "output": "带来源链接的周报，发到本会话",
    "allowed": "只读源数据、写草稿、更新报告文件",
    "approval": "联系任何客户或修改记录",
    "failure": "说明哪个源失败并停止，不复用旧数据"
  }
}
```

运行时会把契约渲染成 `### Routine contract`：**读什么 / 产出什么 / 能自己做什么 / 必须问谁 / 源坏了怎么办**。
`routineTemplate()` 提供同一套结构的填空模板。

---

## 7. 在界面上看得见

- **Bot 详情页**：`提示词体检` 卡片（verdict、六要素芯片、前 4 条问题），数据来自 `prompt.audit`；
- **新建 / 编辑 Bot**：`提示词契约（可选）` 折叠区，四个字段直接落库；
- **例程对话框**：`运行契约（可选）` 折叠区，五项契约字段随 `routine.save` 一起提交；
- 中英文案在 `modules/ui/src/02-i18n.js` 同步维护，缺一个语言会直接显示 key。

## 8. 扩展点

| 想改什么 | 改哪里 |
|---|---|
| 新增/调整一个段 | `personaBlock()` 的返回数组（保持顺序稳定） |
| 新增一个审计项 | `auditBotPrompt()` 的 issues 列表（加稳定 code） |
| 改工具清单的取法 | `index.js` `configureAgentOnce()` 里的 `toolNames` |
| 改例程契约字段 | `modules/scheduler/model.js` `normalizeContract()` + `renderRoutineContract()` |
| 面板展示 | `modules/ui/src/07-bot-manage.js`（表单/详情）+ `02-i18n.js`（en/zh 同步加 key） |

---

## 9. 验证

```bash
node test/prompt-structure.test.mjs   # 结构层：spec / 五段位 / 变量 / 审计 / 例程 / 装配顺序
node test/isolation.test.mjs          # 隔离：白名单、名册不重复、技能优先级
node test/routines.test.mjs           # 例程：契约与变量不破坏既有生命周期
npm test                              # 全量
```

新增断言时优先用稳定 code 和显式字段，不要断言整段文案——文案会随版本调整，code 不会。
