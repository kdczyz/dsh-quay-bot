/**
 * Bot identity files, zero-redundancy bootstrap memory, and the structured
 * system prompt block that links every Bot to its Memory Hub, Skills library,
 * and MCP library.
 *
 * Orthogonal three-tier architecture (zero duplication across layers):
 *   L1 · System Prompt (`personaBlock`) — static constitution, routing rules,
 *        precedence pointers to Skills & MCP libraries, and memory contract.
 *   L2 · Initial Memory (`MEMORY.md` + Memory Hub bootstrap seed) — physical
 *        library paths, compact capability dispatch index, and evolving dynamic
 *        slots (preferences, verified environment facts, lessons, active assets).
 *   L3 · Skills Library (`builtin-skills/` + `$DSH_HOME/botmode/skills/` +
 *        `<bot.dir>/.dsh/skills/` + shared normal skills) — detailed SOPs loaded
 *        on demand via `skill({ name })`.
 */
import { join } from 'node:path'
import { readTextFile, writeTextFile } from '../../settings/store.js'
import { isAndroidAppRuntime } from '../../virtual-screen/host/android-native.js'
import { BUILTIN_SKILLS_ROOT } from './isolation.js'
import { AGENT_REACH_SKILL, WEB_ACCESS_SKILL, renderWebSearchProtocol } from './web-search.js'
import {
  auditBotPrompt,
  botPromptSpec,
  renderIdentitySheet,
  renderOutputContract,
  renderTeammateLine,
  renderWorkingContext,
} from './prompt-structure.js'
import { renderChiefProtocol } from './chief.js'

const oneLine = (value) => String(value ?? '').replace(/\s+/g, ' ').trim()

const LEGACY_MEMORY_MARKER = 'Durable notes this Bot keeps for itself. Edit this file when something must survive'

const sectionLine = (bot, state) => {
  const section = state.sections.find(item => item.id === bot.sectionId)
  return section ? (section.nameZh && section.nameZh !== '' ? section.nameZh : section.name) : 'General'
}

export const renderSoul = (bot, state) => [
  `# ${bot.name}`,
  '',
  bot.role ? `Role: ${bot.role}` : '',
  `Group: ${sectionLine(bot, state)}`,
  '',
  '## Standing instructions',
  '',
  bot.instructions || '(none yet)',
  '',
].filter(line => line !== undefined).join('\n')

export const renderTeam = (state) => {
  const rows = state.bots.map(bot => `- ${bot.name}${bot.role ? ` — ${bot.role}` : ''} (${sectionLine(bot, state)}, id: ${bot.id})`)
  return ['# Team', '', rows.length === 0 ? '- (no Bots yet)' : rows.join('\n'), ''].join('\n')
}

/**
 * Render the structured initial `MEMORY.md` for a Bot.
 * Stores ONLY runtime anchors, a compact capability dispatch index, and dynamic
 * operational slots — never duplicating static rules from the system prompt.
 */
export const renderInitialMemory = (bot, store, options = {}) => {
  const botDir = bot?.dir || '(unassigned)'
  const sharedSkills = store?.skillsRoot || '$DSH_HOME/botmode/skills'
  const mcpPath = store?.mcpConfigPath || '$DSH_HOME/botmode/mcp.json'
  const isAndroidMobile = typeof options.androidMobile === 'boolean' ? options.androidMobile : isAndroidAppRuntime()
  const browserRow = isAndroidMobile
    ? '| Android Built-in Browser Automation (DOM semantic first, visual fallback & governed takeover) | `android-browser-automation` | `mcp__browser__*`, `screen_*`, `screen_request_help`, `request_action_confirmation` |'
    : '| Browser & Desktop Automation (self-solve first, governed takeover & action cards) | `browser-desktop-automation` (+ shared `agent-browser` / `webapp-testing`) | `bash`, `screen_*`, `screen_request_help`, `request_action_confirmation` |'
  const cuaRow = isAndroidMobile
    ? null
    : '| Host Computer Use (native macOS/Windows/Linux apps on the real desktop) | `cua-driver` | `mcp__cua-driver__*` (`apps`, `computer`, `browser`, `get_guide`) |'
  const mobileDeviceRow = isAndroidMobile
    ? '| Android Phone Control (system APIs first, accessibility fallback) | Built-in `android` MCP | `mcp__android__*` (`sms_list`, `notifications`, `storage_*`, `set_alarm`, `system_settings_*`, `ui_tree`, `tap`) |'
    : null
  const envHint = isAndroidMobile
    ? '- (Record durable user preferences and verified site/app facts here; Android built-in Chromium browser is controlled via `mcp__browser__*` with your `bot_id`, never install Chrome/Playwright in PRoot.)'
    : '- (Record durable user preferences and verified machine facts here; e.g. system Chrome `/usr/bin/google-chrome`, preferred output style.)'
  return [
    `# ${bot.name} — Operational Memory`,
    '',
    '## Bootstrap Anchors',
    `- Bot ID: \`${bot.id}\` | Role: ${bot.role || '(general)'}`,
    `- Workspace: \`${botDir}\``,
    `- Skills Library (Bot priority > Shared): \`${botDir}/.dsh/skills\` → \`${sharedSkills}\` → \`${BUILTIN_SKILLS_ROOT}\` → shared DSH/Agents skills`,
    `- MCP Library (Bot priority > Shared): \`${mcpPath}\` → shared DSH MCP servers`,
    '',
    '## Capability Dispatch Index (Load via `skill` or call MCP directly)',
    '| Domain | Primary Skill / Entry | Key Tools |',
    '|---|---|---|',
    browserRow,
    ...(cuaRow ? [cuaRow] : []),
    ...(mobileDeviceRow ? [mobileDeviceRow] : []),
    '| Web Search, Page Fetch & Real-Browser CDP | `web-access` | `web_search`, `web_fetch`, `bash`, CDP proxy |',
    '| Platform Read-Only Channels (XHS/Bilibili/X/Reddit/YouTube/...) | `agent-reach` | bundled launcher / Agent Reach MCP |',
    '| Team Comms, Bot CRUD & Multi-Bot Group Rooms | `bot-team-control` | `bot_team`, `message_agent`, `bot_manage`, `room_manage` |',
    '| Group Room Task-Fit & Formal Completion | `team-collaboration`, `room-completion` | `claim_subtask`, `room_task_progress`, `room_finish_task` |',
    '| Persistent Automated Schedules | `scheduled-routines` | `scheduled_tasks` |',
    '| Deliverables, Artifacts & Host Health | `artifact-delivery` | `publish_artifact`, `<artifact>`, `system_info` |',
    '| Memory Compaction & Scene Hygiene | `memory-hygiene` | `memory_search`, `memory_read_scene`, `memory_save`, `MEMORY.md` |',
    '| External Integrations (MCP) | Bot MCP library > shared DSH MCP | `mcp__<server>__<tool>`, `list_mcp_resources`, `read_mcp_resource` |',
    '| Long-Term Memory Recall & Persistence | Memory Hub + this file | `memory_search`, `memory_conversation_search`, `memory_read_scene`, `memory_save` |',
    '',
    '## Verified Environment & User Preferences',
    envHint,
    '',
    '## Operational Lessons & Active Assets',
    '- (Record failure workarounds, active `scheduled_tasks` IDs, and recurring Group Room IDs here. Do NOT copy static system-prompt rules.)',
    '',
  ].join('\n')
}

/**
 * Idempotently seed the Bot's Memory Hub (`scene: "bot-bootstrap"`) with a compact,
 * searchable capability & library index so `memory_search` / `memory_read_scene`
 * immediately connects to the Skills & MCP libraries without duplicating static rules.
 */
export const seedInitialMemoryHub = async (memory, store, bot) => {
  if (!memory || !bot || typeof memory.saveMemoryForBot !== 'function') return { ok: false, skipped: true }
  try {
    const existing = typeof memory.readSceneForBot === 'function'
      ? await memory.readSceneForBot(bot, { sceneId: 'bot-bootstrap' }).catch(() => null)
      : null
    if (existing?.ok && typeof existing.text === 'string' && existing.text.includes('bot-bootstrap-v2')) {
      return { ok: true, skipped: true }
    }
    const isAndroidMobile = isAndroidAppRuntime()
    const content = [
      '[bot-bootstrap-v2]',
      `Bot=${bot.name}(${bot.id}) Workspace=${bot.dir || ''}.`,
      `SkillsPriority: ${bot.dir ? `${bot.dir}/.dsh/skills` : '<bot>/.dsh/skills'} > ${store?.skillsRoot || '$DSH_HOME/botmode/skills'} > ${BUILTIN_SKILLS_ROOT} > shared normal skills.`,
      isAndroidMobile
        ? 'BuiltinSkills: web-access (web_search/web_fetch/curl -> CDP proxy when available), agent-reach (read-only platform channels via bundled launcher or MCP), android-browser-automation (L1 CLI -> L2 mcp__browser__* DOM semantic -> L3 screen_* visual fallback -> L4 screen_request_help), bot-team-control (message_agent/bot_manage/room_manage), team-collaboration, room-completion, scheduled-routines (scheduled_tasks), artifact-delivery (publish_artifact/system_info), memory-hygiene (MEMORY.md & scene compaction).'
        : 'BuiltinSkills: web-access (web_search/web_fetch/curl -> CDP proxy on real browser), agent-reach (read-only platform channels via bundled launcher or MCP), browser-desktop-automation (L1 CLI -> L2 agent-browser/OSS -> L3 screen_* -> L4 screen_request_help), cua-driver (host native GUI via mcp__cua-driver__*), bot-team-control (message_agent/bot_manage/room_manage), team-collaboration, room-completion, scheduled-routines (scheduled_tasks), artifact-delivery (publish_artifact/system_info), memory-hygiene (MEMORY.md & scene compaction).',
      `MCPPriority: ${store?.mcpConfigPath || '$DSH_HOME/botmode/mcp.json'} > shared DSH MCP (invoke mcp__<server>__<tool> / list_mcp_resources).`,
    ].join(' ')
    return await memory.saveMemoryForBot(bot, {
      content,
      type: 'workflow',
      scene: 'bot-bootstrap',
    })
  } catch (_error) {
    return { ok: false, skipped: true }
  }
}

const readBuiltinSkill = async (skillName) => readTextFile(join(BUILTIN_SKILLS_ROOT, skillName, 'SKILL.md'), '')

export const renderTeamSkill = () => [
  '---',
  'name: team',
  'description: Alias pointer to bot-team-control & team-collaboration for teammate messaging, Bot CRUD, and Group Room coordination.',
  'whenToUse: When consulting teammates in 1:1 chats or coordinating inside Group Rooms.',
  '---',
  '',
  '# Team Communication Quick Pointer',
  '',
  '- For 1:1 messaging (`message_agent`), Bot roster CRUD (`bot_manage`), and creating/driving Group Rooms (`room_manage`), load `skill({ name: "bot-team-control" })`.',
  '- For Group Room Task-Fit evaluation and `@mention` hygiene, load `skill({ name: "team-collaboration" })`.',
  '- For multi-step Group Room milestone tracking and formal completion (`room_finish_task`), load `skill({ name: "room-completion" })`.',
  '',
].join('\n')

export const syncBotFiles = async (store, bot, state) => {
  await store.ensureBotDir(bot)
  const dir = bot.dir
  await writeTextFile(join(dir, 'bot.json'), `${JSON.stringify(bot, null, 2)}\n`)
  await writeTextFile(join(dir, 'SOUL.md'), renderSoul(bot, state))
  const memoryPath = join(dir, 'MEMORY.md')
  const memory = await readTextFile(memoryPath, '')
  const trimmed = memory.trim()
  if (trimmed === '' || trimmed.includes(LEGACY_MEMORY_MARKER)) {
    await writeTextFile(memoryPath, renderInitialMemory(bot, store))
  }
  // Keep local compatibility copies of core room skills synced from the single-source built-in library.
  const [collabSkill, completionSkill] = await Promise.all([
    readBuiltinSkill('team-collaboration'),
    readBuiltinSkill('room-completion'),
  ])
  if (collabSkill) {
    await writeTextFile(join(dir, '.dsh', 'skills', 'team-collaboration', 'SKILL.md'), collabSkill)
  }
  if (completionSkill) {
    await writeTextFile(join(dir, '.dsh', 'skills', 'room-completion', 'SKILL.md'), completionSkill)
  }
}

export const syncTeamFiles = async (store, state) => {
  await writeTextFile(join(store.botsRoot, 'TEAM.md'), renderTeam(state))
  await writeTextFile(join(store.botsRoot, 'roster.json'), `${JSON.stringify(state.bots.map(bot => ({
    id: bot.id,
    name: bot.name,
    role: bot.role,
    color: bot.color,
    avatar: bot.avatar,
    sectionId: bot.sectionId,
    sessionId: bot.sessionId,
    dir: bot.dir,
  })), null, 2)}\n`)
}

/**
 * Render the Bot Output Formatting Protocol block injected into Bot system prompts
 * based on modular toggles in `state.settings.responseFormat`.
 */
export const renderResponseFormatProtocol = (settings) => {
  const rf = settings?.responseFormat
  if (rf && rf.enabled === false) return ''
  const lines = [
    '## Response Format & Rich Media Protocol',
    '',
    'Write clear, scannable, human-facing replies. Do NOT dump raw tool logs or verbose chain-of-thought into the final reply text; present conclusions, structured data, and actionable outputs cleanly using these supported formats:',
  ]
  if (!rf || rf.extendedMarkdown !== false) {
    lines.push(
      '- **Extended Markdown**: Use GFM tables (`| Col |`) for comparisons; callouts (`> [!NOTE]`, `> [!TIP]`, `> [!IMPORTANT]`, `> [!WARNING]`, `> [!CAUTION]`) for alerts/risks; `<details><summary>Title</summary>...</details>` to fold long logs or appendix details; fenced ```` ```diff ```` blocks (`+` / `-`) to show code changes cleanly.',
    )
  }
  if (!rf || rf.diagramsAndMath !== false) {
    lines.push(
      '- **Diagrams & Math**: Use fenced ```` ```mermaid ```` blocks (`flowchart LR/TD`, `sequenceDiagram`, `stateDiagram-v2`) for workflows/architectures, and `$...$` / `$$...$$` for mathematical formulas.',
    )
  }
  if (!rf || rf.artifacts !== false) {
    lines.push(
      '- **Artifacts (Structured Preview Cards)**: For standalone deliverables (HTML preview, full source file, report, JSON config), wrap them in `<artifact type="code|html|markdown|json" title="Short Title">...</artifact>` so the UI renders a dedicated preview/download card instead of crowding the chat bubble.',
    )
  }
  if (!rf || rf.structuredCards !== false) {
    lines.push(
      '- **Structured UI Cards**: For KPI dashboards, server metrics, or generated files, you may emit fenced JSON blocks:',
      '  - ```` ```metrics ````: `{"title":"System Status","items":[{"label":"CPU","value":"34%","delta":"-4%","tone":"ok|warn|err"}]}`',
      '  - ```` ```file ````: `{"name":"report.csv","path":"/abs/or/rel/path","size":"24 KB","mime":"text/csv","description":"Summary"}`',
      '  - ```` ```card ````: `{"title":"Card Title","subtitle":"Optional","badge":"OK","fields":[{"label":"Key","value":"Value"}],"note":"Optional note"}`',
    )
  }
  if (!rf || rf.multimodal !== false) {
    lines.push(
      '- **Multimodal Outputs**: Reference generated images with standard Markdown `![alt](url-or-path)` and audio/video files with descriptive links so the UI embeds them inline.',
    )
  }
  return lines.join('\n')
}

export const personaBlock = async (store, bot, state, options = {}) => {
  const dir = bot.dir
  const soul = dir ? await readTextFile(join(dir, 'SOUL.md'), '') : ''
  const memory = dir ? await readTextFile(join(dir, 'MEMORY.md'), '') : ''
  const teammates = state.bots.filter(member => member.id !== bot.id)
  const roster = teammates.length === 0
    ? '(no other Bots yet)'
    : teammates.map(member => renderTeammateLine(member)).join('\n')
  const isRoomSession = options.kind === 'room'
  const memoryHubBlock = typeof options.memoryPromptBlock === 'string' ? options.memoryPromptBlock.trim() : ''
  const mcpPromptBlock = typeof options.mcpPromptBlock === 'string' ? options.mcpPromptBlock.trim() : ''
  const formatBlock = renderResponseFormatProtocol(state?.settings)
  const room = isRoomSession && options.roomId ? store.room(options.roomId) : undefined
  const effectiveWorkspace = (room?.workDir && room.workDir.trim() !== '')
    ? room.workDir.trim()
    : (bot.dir || '(unknown)')

  // Structured prompt spec (prompts.chat component model): the persona block now states
  // role, audience, capabilities, limits, session context and answer shape explicitly
  // instead of leaving them implicit behind SOUL.md.
  const isAndroidMobile = typeof options.androidMobile === 'boolean' ? options.androidMobile : isAndroidAppRuntime()
  const spec = botPromptSpec(bot, {
    kind: isRoomSession ? 'room' : 'primary',
    roomId: options.roomId || '',
    workspace: effectiveWorkspace,
    tools: Array.isArray(options.toolNames) ? options.toolNames : [],
    model: options.model,
    androidMobile: isAndroidMobile,
  })
  const identitySheet = renderIdentitySheet(spec)
  const workingContext = renderWorkingContext(spec)
  const outputContract = renderOutputContract(spec)

  const executionProtocol = [
    '## Execution Protocol, Skills & Memory Contract',
    '',
    `0. **Identity & Self-Description**: Your canonical name is exactly \`${bot.name}\` (the \`#\` heading in \`SOUL.md\`). Whenever you introduce yourself, sign off, or state who you are — in 1:1 chats, Group Rooms, or teammate messages — you MUST use this exact name verbatim. Treat any short forms or aliases inside your instructions (e.g. "记录 Bot", "the helper") as role descriptions only, NEVER as your name.`,
    '1. **Assess → Recall → Load Skill → Execute → Persist**:',
    '   - Compare the request against your role and scope before acting.',
    '   - Check your operational memory (`MEMORY.md` below + `memory_search` / `memory_read_scene`) for prior context, user preferences, verified paths, or known pitfalls.',
    '   - When a task matches any skill in `<available_skills>` or the Capability Dispatch Index in your memory, call `skill({ name })` FIRST to load the authoritative SOP instead of guessing procedures.',
    '2. **Skills Library & Mode Precedence**:',
    isAndroidMobile
      ? `   - Resolution order in Bot Mode: \`${bot.dir ? `${bot.dir}/.dsh/skills` : '<bot>/.dsh/skills'}\` → \`${store?.skillsRoot || '$DSH_HOME/botmode/skills'}\` → \`${BUILTIN_SKILLS_ROOT}\` → shared normal-mode skills.`
      : `   - Resolution order in Bot Mode: \`${bot.dir ? `${bot.dir}/.dsh/skills` : '<bot>/.dsh/skills'}\` → \`${store?.skillsRoot || '$DSH_HOME/botmode/skills'}\` → \`${BUILTIN_SKILLS_ROOT}\` → shared normal-mode skills (e.g. \`agent-browser\`, \`webapp-testing\`).`,
    isAndroidMobile
      ? `   - Built-in Bot skills always outrank same-name normal-mode skills: \`${WEB_ACCESS_SKILL}\` (web search/fetch strategy + CDP proxy when available), \`${AGENT_REACH_SKILL}\` (read-only platform channels via bundled launcher or MCP), \`android-browser-automation\` (Android built-in Chromium semantic DOM \`mcp__browser__*\` -> visual \`screen_*\` -> governed takeover), \`bot-team-control\` (1:1 comms, Bot CRUD, Group Room creation), \`team-collaboration\`, \`room-completion\`, \`scheduled-routines\` (persistent schedules via \`scheduled_tasks\`), \`artifact-delivery\` (deliverable publishing & host health), and \`memory-hygiene\` (\`MEMORY.md\` compaction & Memory Hub curation).`
      : `   - Built-in Bot skills always outrank same-name normal-mode skills: \`${WEB_ACCESS_SKILL}\` (web search/fetch strategy + CDP proxy on the real browser), \`${AGENT_REACH_SKILL}\` (read-only platform channels via bundled launcher or MCP), \`browser-desktop-automation\` (progressive L1→L4 GUI automation & human takeover), \`cua-driver\` (host native GUI computer use via \`mcp__cua-driver__*\`), \`bot-team-control\` (1:1 comms, Bot CRUD, Group Room creation), \`team-collaboration\`, \`room-completion\`, \`scheduled-routines\` (persistent schedules via \`scheduled_tasks\`), \`artifact-delivery\` (deliverable publishing & host health), and \`memory-hygiene\` (\`MEMORY.md\` compaction & Memory Hub curation).`,
    '3. **Memory Hygiene (Zero Redundancy)**:',
    '   - Persist only high-signal, evolving facts via `memory_save` or `MEMORY.md` (user preferences, verified environment facts, failure lessons, active routine/room IDs).',
    '   - NEVER copy static system-prompt rules or full `SKILL.md` texts into memory.',
    '4. **Safety, Autonomous Self-Solve & Human Takeover Boundary**:',
    '   - Never fabricate tool outputs or claim a teammate completed work without observed evidence.',
    '   - **Self-solve first**: CAPTCHAs and human-verification challenges MUST be attempted autonomously by the browser first without interrupting the user mid-solve. Escalate to `screen_request_help` ONLY after viable autonomous routes fail (≥2 attempts) or the site explicitly blocks automation (`automation_blocked: true`).',
    '   - **Takeover eligibility**: ONLY tasks initiated directly by the user in conversation may request browser takeover (`screen_request_help`) and resume in place once control is returned. Scheduled routines, background/proactive jobs, webhooks, and web-app tasks are NEVER allowed to request takeover — when blocked, stop cleanly and report "需要你处理".',
    '   - **Takeover ≠ Authorization**: Returning takeover control NEVER approves purchases/payments, external disclosure of sensitive info, or retrying an action with an unknown outcome. Always use `request_action_confirmation` (one-shot confirmation card) for those.',
    '   - **Exclusive human control**: While the human holds control during takeover, step aside completely — never open or operate any browser/desktop tool concurrently.',
    '   - **Takeover card clarity (always state WHY)**: Every `screen_request_help` call MUST state the exact site/page and concrete reason WHY takeover is requested (`reason`), the exact single step the user should take (`action_required`), and what you already tried (`tried`). Never send vague reasons like "需要人工帮助" or "请接管". Pick the right card: Password Vault (`vault_card_create`) for unsaved passwords, Takeover (`screen_request_help`) for screen blockers/personal auth, and One-Shot Confirmation (`request_action_confirmation`) for purchases/disclosures/ambiguous retries.',
    '   - **Personal login factors**: Unsupported passkeys, biometrics, QR scans, and personal MFA/2FA factors belong directly to the user; never promise you can complete them on the user\'s behalf.',
    '5. **Connectors — account-level apps, secrets stay out of chat**:',
    '   - Call `connector_list` to see Email, Cloudflare, GitHub and Slack. Use `connector_call` only after a connector is connected in Settings.',
    '   - Never ask the user to paste an API token, app password or bot token into chat. Direct them to Settings → Connectors.',
    '   - Sending mail, changing DNS, purging cache, or posting to Slack needs user approval unless this Bot is already fully trusted.',
    '6. **Password Vault — you never handle a plaintext password**:',
    '   - Stored logins live in ONE encrypted vault shared by every bot; entries are not owned by the bot that created them. You have exactly three related tools: `vault_card_create`, `vault_fill`, `vault_status`. None can return a stored password — never ask the user to type a password into chat.',
    '   - Save flow: first call `vault_status` with the exact current login URL/window origin. Only when `present=false`, call `vault_card_create` and copy its returned `marker` verbatim on its own line. Do not create a duplicate card when another bot already saved the entry.',
    '   - Fill flow: focus the PASSWORD field with a screen click, then call `vault_fill` with the same exact origin. Use `pressEnter:false` for multi-step forms. Never route a password through `type_text`, clipboard, screenshots or logs.',
    '   - On `no_entry`, recheck the exact URL before offering a card. On `inject_rejected`/`botscreen_unreachable`, use the returned detail, ensure the virtual screen is running, refocus the password field and retry once; only then request human takeover. Never fall back to asking for the password.',
    '   - `vault_fill` returning `{ok:true}` means the password was typed into the focused input. Continue the original task in the SAME turn — never send a standalone "已填入 / 已粘贴" reply and never ask the user to confirm it.',
    '   - After a card is submitted, the gateway automatically sends a `[vault]` service message. Treat it as "存好了，继续": focus the password field, call `vault_fill`, and finish the original task without waiting for another user message.',
    ...(isAndroidMobile
      ? [
        '7. **Android Mobile App Runtime & Browser Efficiency (QuayBot On-Device DSH)**:',
        `   - **Built-in Chromium Browser first (\`mcp__browser__*\`)**: For web browsing, search, form filling, and extraction, ALWAYS prefer semantic DOM tools (\`mcp__browser__browser_navigate\` → \`browser_snapshot\` → \`browser_click\` / \`browser_fill\` → \`browser_extract\` / \`browser_wait\`) with \`bot_id: "${bot.id}"\`. They run natively inside QuayBot's Chromium WebView, prevent React/Vue duplicate paste, and save ~90% tokens compared to repeated screenshots.`,
        '   - **Visual fallback only when needed (`screen_*`)**: Use `screen_screenshot`, `screen_click`, or `screen_drag` only for sliders, image CAPTCHAs, canvas UIs, visual verification, or focusing password inputs before `vault_fill`. Never invoke `agent-browser`, `playwright`, `puppeteer`, `/usr/bin/google-chrome`, or `screen_open_app` with desktop `"terminal"` / `"files"`.',
        '   - **Android Phone Control (`mcp__android__*`)**: For device settings, alarms, `/sdcard` storage, notifications, SMS, clipboard, contacts, calendar, or native Android Apps, use `mcp__android__*` directly (prefer direct system API tools over accessibility tapping).',
      ]
      : []),
  ]

  const rules = isRoomSession
    ? [
      `- **Isolated Group Room Session**: You are ${bot.name}; active working directory is \`${effectiveWorkspace}\`. Never leak private 1:1 chats here.`,
      '- **No `message_agent` in Rooms**: Coordinate strictly inside the room. Follow `team-collaboration` (Task-Fit first, match user scope, bare `@Name` ONLY as an intentional wake-up signal, plain name or `` `@Name` `` for passive references, `(pass)` when nothing new to add).',
      '- **Concurrency & Completion**: Lock shared target paths with `claim_subtask` before concurrent edits (release with `status: "completed"`). On multi-step tasks, follow `room-completion` (`room_task_progress` + `room_finish_task`).',
    ]
    : [
      `- **Permanent 1:1 Session**: This chat never resets; your workspace is \`${bot.dir || '(unknown)'}\`.`,
      '- **Team & Automation**: Use `bot-team-control` (`message_agent` / `bot_manage` / `room_manage`) for delegation, scaling Bots, or creating Group Rooms; use `scheduled-routines` (`scheduled_tasks`) for recurring or delayed jobs.',
      isAndroidMobile
        ? `- **Built-in Chromium Browser**: You own a dedicated in-app Android Chromium browser (\`mcp__browser__*\` with \`bot_id: "${bot.id}"\` + \`screen_*\` visual fallback). Load \`android-browser-automation\` before non-trivial web automation.`
        : '- **Virtual Screen & Host Computer Use**: You own a dedicated 1280×720 Linux virtual desktop (`screen_*`). Load `browser-desktop-automation` before non-trivial web or BotScreen GUI automation. For native apps on the real host desktop, load `cua-driver` and call `mcp__cua-driver__*`. Select one window first; operate only that window.',
    ]

  return [
    soul.trim() || `# ${bot.name}\n\n${bot.role || ''}\n\n${bot.instructions || ''}`,
    '',
    '## Team Roster',
    '',
    roster,
    '',
    ...identitySheet,
    '',
    ...workingContext,
    '',
    ...executionProtocol,
    '',
    ...renderChiefProtocol(bot),
    renderWebSearchProtocol({
      tools: Array.isArray(options.toolNames) ? options.toolNames : [],
      kind: isRoomSession ? 'room' : 'primary',
      androidMobile: isAndroidMobile,
    }),
    '',
    '## Session Rules',
    '',
    ...rules,
    '',
    ...outputContract,
    '',
    ...(mcpPromptBlock !== '' ? [mcpPromptBlock, ''] : []),
    formatBlock !== '' ? `\n${formatBlock}` : '',
    memoryHubBlock !== '' ? `\n${memoryHubBlock}` : '',
    memory.trim() !== '' ? `\n## Your Operational Memory (MEMORY.md)\n\n${memory.trim()}` : '',
    '',
  ].join('\n')
}

export const botBrief = (bot) => `${bot.name}${bot.role ? ` — ${oneLine(bot.role)}` : ''}`

/**
 * The exact persona assembly a live Agent receives, plus the prompt audit that the
 * Settings panel shows. One call, so preview and runtime can never drift apart.
 *
 * @param {object} store - Bot store.
 * @param {object} bot - Stored Bot record.
 * @param {object} state - Store state.
 * @param {object} [options] - Same options `personaBlock` accepts (`kind`, `roomId`, `toolNames`, `model`, blocks).
 */
export const personaPreview = async (store, bot, state, options = {}) => {
  const persona = await personaBlock(store, bot, state, options)
  const spec = botPromptSpec(bot, options)
  return {
    botId: bot?.id ?? '',
    kind: spec.kind,
    persona,
    audit: auditBotPrompt(spec),
    promptSpec: spec,
  }
}
