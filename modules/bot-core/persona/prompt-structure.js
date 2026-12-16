/**
 * Prompt engineering layer for Bot Mode.
 *
 * Bot Mode used to hand the model one long persona string: SOUL.md, a roster and a
 * wall of protocol rules. That is enough to make a Bot work, but it gives no answer
 * to the questions a good system prompt must answer explicitly: who is this actor,
 * what may it do, where must it stop, what does a finished answer look like, and what
 * does a teammate hand over?
 *
 * This module adds the missing structure, in the vocabulary of prompts.chat
 * (`f/prompts.chat`, f.k.a. Awesome ChatGPT Prompts):
 *
 *   - the six components of an effective prompt (role · context · task · constraints ·
 *     format · examples) — book chapter 02 "Anatomy of an Effective Prompt";
 *   - the five-part identity sheet (identity · capabilities · limits · behaviour ·
 *     format) — book chapter 10 "System Prompts & Personas";
 *   - role-as-job-description and labelled handoffs for teams — book chapter 28
 *     "Persistent Bots" and 24a "From Prompt to Team";
 *   - `${name:default}` variable slots plus a deterministic quality audit — the
 *     `variables` and `quality` packages of the same repository.
 *
 * Everything here is deterministic and side-effect free: it renders text and returns
 * verdicts so the persona block, the Settings UI and the tests all agree.
 */

/** The six components of an effective prompt, in prompts.chat order. */
export const PROMPT_COMPONENTS = Object.freeze([
  'role',
  'context',
  'task',
  'constraints',
  'format',
  'examples',
])

/** Used when a Bot declares no audience of its own. */
export const DEFAULT_AUDIENCE = 'the user who owns this Bot'

const text = (value) => (typeof value === 'string' ? value : '')
const oneLine = (value) => text(value).replace(/\s+/g, ' ').trim()
const trimmed = (value) => text(value).trim()
const list = (value) => (Array.isArray(value) ? value.filter(item => typeof item === 'string' && item.trim() !== '') : [])

const sentence = (value) => {
  const clean = oneLine(value)
  if (clean === '') return ''
  return /[.!?。！？]$/.test(clean) ? clean : `${clean}.`
}

/**
 * The first sentence of a longer instruction block, used as a short role clause.
 * Bounded so a 40-line instruction block never lands on one line of a prompt.
 */
export const firstSentence = (value, max = 180) => {
  const clean = text(value).replace(/\s+/g, ' ').trim()
  if (clean === '') return ''
  const cut = clean.split(/(?<=[.!?。！？])\s/)[0] || clean
  return cut.length <= max ? cut : `${cut.slice(0, max - 1).trimEnd()}…`
}

const stripTrailingPeriod = (value) => oneLine(value).replace(/[.!?。！？]+$/, '')

/**
 * Build the structured prompt spec of one Bot.
 *
 * The spec is derived from stored Bot fields plus the turn context (which session
 * kind this is, which workspace it runs in). Nothing is invented: a field that the
 * user never filled stays empty and shows up as a gap in `auditBotPrompt`.
 *
 * @param {object} bot - Stored Bot record (name, role, instructions, audience, outputContract, escalation, tools, …).
 * @param {object} [options]
 * @param {'primary'|'room'|'routine'} [options.kind] - Session kind the spec is rendered for.
 * @param {string} [options.workspace] - Effective working directory.
 * @param {string} [options.roomId] - Group Room id when `kind === 'room'`.
 * @param {string[]} [options.tools] - Tools the Bot can actually call in this session.
 * @param {string[]} [options.deniedTools] - Tools explicitly removed for this Bot.
 * @param {{provider?: string, model?: string}} [options.model] - Bound model, if known.
 */
export function botPromptSpec(bot, options = {}) {
  const record = bot && typeof bot === 'object' ? bot : {}
  const kind = options.kind === 'room' ? 'room' : (options.kind === 'routine' ? 'routine' : 'primary')
  const role = oneLine(record.role)
  const instructions = trimmed(record.instructions)
  const audience = oneLine(record.audience) || DEFAULT_AUDIENCE
  const outputContract = trimmed(record.outputContract)
  const escalation = trimmed(record.escalation)
  const tools = list(options.tools)
  const deny = list(record.tools?.deny)
  const skills = list(record.skills)
  const disabledSkills = list(record.disabledSkills)
  const model = options.model && typeof options.model === 'object' ? options.model : {}
  const modelLabel = (() => {
    const provider = oneLine(model.provider)
    const id = oneLine(model.model)
    if (provider !== '' && id !== '') return `${provider}/${id}`
    return 'the DSH default model'
  })()

  return {
    id: oneLine(record.id),
    name: oneLine(record.name) || 'this Bot',
    role,
    instructions,
    audience,
    outputContract,
    escalation,
    handoff: oneLine(record.handoff),
    kind,
    roomId: oneLine(options.roomId),
    workspace: oneLine(options.workspace) || oneLine(record.dir),
    model: modelLabel,
    tools,
    deniedTools: deny,
    skills,
    disabledSkills,
    androidMobile: options.androidMobile === true,
    approvalPolicy: record.approvalPolicy === 'always' || record.approvalPolicy === 'never' ? record.approvalPolicy : 'ask',
  }
}

/** True for a spec whose role is only a title (`Senior Strategist`) and nothing else. */
export const isTitleOnlyRole = (spec) => {
  const role = oneLine(spec?.role)
  if (role === '') return false
  if (role.split(/\s+/).length > 6) return false
  return !/[,:;·—]|\b(reads?|writes?|owns?|hands?|produces?|maintains?|reviews?|runs?|checks?)\b/i.test(role)
}

/**
 * `## Identity Sheet` — the five-part character sheet from the book's system-prompt
 * checklist. SOUL.md stays the authored persona; this sheet only states the operating
 * envelope, and says so, so the two never read as competing identities.
 */
export function renderIdentitySheet(spec) {
  const lines = [
    '## Identity Sheet',
    '',
    '> SOUL.md above is your authored persona. This sheet states the operating envelope derived from your settings; when the two disagree, SOUL.md wins on tone and this sheet wins on scope.',
    '',
    '**Identity**',
    `- You are \`${spec.name}\`.`,
  ]
  if (spec.role !== '') lines.push(`- Your role: **${stripTrailingPeriod(spec.role)}**.`)
  lines.push(`- You serve ${oneLine(spec.audience) || DEFAULT_AUDIENCE}.`)
  if (spec.handoff !== '') lines.push(`- Teammates hand you: ${stripTrailingPeriod(spec.handoff)}.`)
  lines.push('')

  lines.push('**Capabilities** —')
  if (spec.tools.length > 0) {
    const shown = spec.tools.slice(0, 24)
    lines.push(`- Callable tools in this session: ${shown.map(name => `\`${name}\``).join(', ')}${spec.tools.length > shown.length ? ` (+${spec.tools.length - shown.length} more)` : ''}.`)
  } else {
    lines.push('- Callable tools are listed in the tool definitions of this session; prefer the ones named there over inventing commands.')
  }
  if (spec.skills.length > 0) lines.push(`- Registered Bot skills: ${spec.skills.slice(0, 24).map(name => `\`${name}\``).join(', ')} — load one with \`skill\` before improvising a procedure.`)
  if (spec.disabledSkills.length > 0) lines.push(`- Skills turned off for you: ${spec.disabledSkills.slice(0, 24).map(name => `\`${name}\``).join(', ')}. Do not attempt to load them.`)
  lines.push('')

  lines.push('**Limits** —')
  if (spec.deniedTools.length > 0) lines.push(`- Tools removed from you: ${spec.deniedTools.slice(0, 24).map(name => `\`${name}\``).join(', ')}. There is no override path; report the need instead.`)
  lines.push(`- Approval policy: ${
    spec.approvalPolicy === 'never'
      ? 'non-interactive — actions run without an approval prompt, so you carry the judgement.'
      : (spec.approvalPolicy === 'always'
        ? 'every mutating action waits for a human approval.'
        : 'ask before anything that leaves this machine, spends money, or cannot be undone.')
  }`)
  if (spec.escalation !== '') lines.push(`- Stop and ask when: ${stripTrailingPeriod(spec.escalation)}.`)
  else lines.push('- Never fabricate a tool result or a teammate\'s work; when you cannot verify something, say what you could not verify.')
  lines.push('')

  lines.push('**Behaviour** —',
    '- One task, one primary action: finish the step you were given before opening another.',
    '- Read before you write; reuse an existing file or record instead of creating a near-duplicate.',
    '- Report the outcome, the evidence (path, record id, URL) and the next concrete move.')
  return lines
}

/** `## Working Context` — what the model needs to know about this exact session. */
export function renderWorkingContext(spec) {
  const lines = [
    '## Working Context',
    '',
    `- Workspace: \`${spec.workspace || '(unassigned)'}\``,
    `- Session: ${
      spec.kind === 'room'
        ? `isolated Group Room session${spec.roomId !== '' ? ` (\`${spec.roomId}\`)` : ''}`
        : (spec.kind === 'routine'
          ? 'unattended Routine run in its own background session'
          : 'permanent 1:1 chat')
    }`,
    `- Model: ${spec.model}`,
    `- Current time: read it from the runtime context when a task depends on it; never assume the date.`,
  ]
  if (spec.androidMobile) {
    lines.push(
      `- Runtime: QuayBot Android on-device DSH (built-in Chromium browser + Android Device MCP; no X11/Xvfb desktop, no \`/usr/bin/google-chrome\`, no Playwright/agent-browser).`,
      `- Browser Bot ID: \`${spec.id || '(current-bot)'}\` (always pass this exact \`bot_id\` to \`mcp__browser__*\` tools).`,
    )
  }
  if (spec.kind === 'routine') {
    lines.push('- Nobody is watching this run: do not ask questions, do not wait for approval, and do not request human takeover.')
  }
  return lines
}

/**
 * `## Output Contract` — what a finished reply contains. A persistent Bot answers
 * hundreds of turns; without a shape, quality drifts between them.
 */
export function renderOutputContract(spec) {
  const lines = ['## Output Contract', '']
  if (spec.outputContract !== '') {
    lines.push(`- A finished reply contains: ${stripTrailingPeriod(spec.outputContract)}.`)
  }
  lines.push(
    '- Lead with the result, then the evidence (a path, a record id, a URL), then the one concrete next move.',
    '- Never dump raw tool logs, stack traces or hidden reasoning into the reply; fold long evidence into a short appendix or a file and link it.',
  )
  if (spec.kind === 'room') {
    lines.push('- In a Group Room every reply is published verbatim: add something new, or answer with `(pass)` — never quote a private 1:1 chat.')
  }
  if (spec.kind === 'routine') {
    lines.push('- An unattended run ends with a self-contained result the user can check without asking you a follow-up question.')
  }
  return lines
}

/**
 * One roster line per teammate: name, role, and — the prompts.chat handoff idea —
 * what that teammate expects to receive. `[id: …]` appears exactly once so a Bot can
 * address `message_agent` by a stable value.
 */
export function renderTeammateLine(member) {
  const name = oneLine(member?.name) || 'teammate'
  const role = oneLine(member?.role)
  const handoff = oneLine(member?.handoff)
  const parts = [`- **${name}**`]
  if (role !== '') parts.push(`— ${role}`)
  parts.push(`[id: ${oneLine(member?.id) || '?'}]`)
  // Only a declared handoff is advertised: echoing the role back as "hand over: <role>"
  // tells the sender nothing about what to pass along.
  if (handoff !== '') parts.push(`· hand over: ${stripTrailingPeriod(handoff)}`)
  return parts.join(' ')
}

/* ==========================================================================
 * Variable slots — `${name}` / `${name:default}`, plus the legacy shapes
 * prompts.chat detects and converts (`{{name}}`, `[[name]]`).
 * ========================================================================== */

const VAR_PATTERNS = [
  { shape: 'dollar', regex: /\$\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?::([^}]*))?\}/g },
  { shape: 'curly', regex: /\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?::([^}]*))?\s*\}\}/g },
  { shape: 'bracket', regex: /\[\[\s*([A-Za-z_][A-Za-z0-9_]*)\s*(?::([^\]]*))?\s*\]\]/g },
]

/**
 * Every variable slot in a prompt, de-duplicated by name in first-appearance order.
 * @returns {Array<{name: string, defaultValue: string, shape: string, raw: string}>}
 */
export function extractVariables(prompt) {
  const source = text(prompt)
  const found = []
  const seen = new Set()
  for (const { shape, regex } of VAR_PATTERNS) {
    regex.lastIndex = 0
    let match
    while ((match = regex.exec(source)) !== null) {
      const name = match[1]
      if (seen.has(name)) continue
      seen.add(name)
      found.push({
        name,
        defaultValue: typeof match[2] === 'string' ? match[2].trim() : '',
        shape,
        raw: match[0],
      })
    }
  }
  return found
}

/**
 * Fill variable slots. Missing values fall back to the slot default; with neither,
 * the slot is reported in `missing` and left verbatim so the text stays honest.
 *
 * @returns {{text: string, filled: string[], missing: string[]}}
 */
export function compileVariables(prompt, values = {}) {
  const source = text(prompt)
  const provided = values && typeof values === 'object' ? values : {}
  const filled = []
  const missing = []
  let output = source
  for (const { shape, regex } of VAR_PATTERNS) {
    output = output.replace(regex, (raw, name, defaultValue) => {
      const value = provided[name]
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        if (!filled.includes(name)) filled.push(name)
        return String(value)
      }
      const fallback = typeof defaultValue === 'string' ? defaultValue.trim() : ''
      if (fallback !== '') {
        if (!filled.includes(name)) filled.push(name)
        return fallback
      }
      if (!missing.includes(name)) missing.push(name)
      return raw
    })
  }
  return { text: output, filled, missing }
}

/* ==========================================================================
 * Quality audit — the deterministic check from prompts.chat's `quality` package,
 * extended with the Bot-specific components this project cares about.
 * ========================================================================== */

const isGibberish = (prompt) => {
  if (/(.)\1{4,}/.test(prompt)) return true
  // A short chunk repeated three or more times in a row (keyboard mashing, pasted noise).
  if (/(.{2,8})\1{2,}/.test(prompt)) return true
  const lower = prompt.toLowerCase()
  if (['qwerty', 'asdfgh', 'zxcvbn'].some(pattern => lower.includes(pattern))) return true
  const vowels = (prompt.match(/[aeiouAEIOU]/g) || []).length
  const consonants = (prompt.match(/[bcdfghjklmnpqrstvwxyzBCDFGHJKLMNPQRSTVWXYZ]/g) || []).length
  return consonants > 4 && vowels / consonants < 0.1
}

const detectPromptPatterns = (prompt) => ({
  role: /\b(act as|you are|imagine you|pretend to be|role:|persona:)\b/i.test(prompt) || /你是|你的角色|扮演/.test(prompt),
  task: /\b(your task|you (will|should|must)|please|help me|i need|i want you to)\b/i.test(prompt) || /请|需要|负责|任务/.test(prompt),
  constraints: /\b(do not|don't|never|always|must|should not|avoid|only|limit)\b/i.test(prompt) || /不要|禁止|必须|只能|仅限于|不得/.test(prompt),
  format: /\b(format|return|output|respond with|structure|table|json|markdown)\b/i.test(prompt) || /格式|输出|回复|表格|列表/.test(prompt),
  examples: /\b(example|for instance|such as|e\.g\.|like this)\b/i.test(prompt) || /例如|示例|比如/.test(prompt) || /```[\s\S]*```/.test(prompt),
})

/**
 * Local prompt-quality check (no model call). Mirrors prompts.chat `quality.check`:
 * `{ valid, score, issues, stats }`, with issue levels `error | warning | suggestion`.
 */
export function checkPromptQuality(prompt) {
  const source = trimmed(prompt)
  const issues = []
  const words = source.split(/\s+/).filter(Boolean)
  const wordCount = words.length
  const variables = extractVariables(source)
  const patterns = detectPromptPatterns(source)

  if (wordCount === 0) {
    issues.push({ level: 'error', code: 'empty', message: 'The prompt is empty.' })
  } else if (wordCount < 5 || source.length < 20) {
    issues.push({ level: 'error', code: 'too_short', message: 'The prompt is too short to carry an instruction.' })
  }
  if (isGibberish(source)) {
    issues.push({ level: 'error', code: 'gibberish', message: 'The prompt looks like noise rather than an instruction.' })
  }
  if (wordCount > 2000) {
    issues.push({ level: 'warning', code: 'too_long', message: `The prompt is long (${wordCount} words); a persistent Bot reads it on every turn. Move procedures into a skill.` })
  }
  if (!patterns.role) issues.push({ level: 'warning', code: 'missing_role', message: 'No role or persona is stated, so the model has no expertise to answer from.' })
  if (!patterns.task) issues.push({ level: 'warning', code: 'missing_task', message: 'No task verb is stated; say what the Bot must do, not only what it is.' })
  if (!patterns.constraints) issues.push({ level: 'suggestion', code: 'missing_constraints', message: 'No explicit limit is stated. Add what it must not do.' })
  if (!patterns.format) issues.push({ level: 'suggestion', code: 'missing_format', message: 'No output format is stated, so replies will drift between turns.' })
  if (variables.length > 0) {
    issues.push({ level: 'suggestion', code: 'has_variables', message: `Uses ${variables.length} variable slot(s): ${variables.map(item => item.name).join(', ')}.` })
  }

  // Coverage-first scoring: a prompt that states no component scores near zero even when
  // it is long; each stated component adds weight, each hard error subtracts more.
  const errors = issues.filter(issue => issue.level === 'error').length
  const warnings = issues.filter(issue => issue.level === 'warning').length
  let score = 0.2
  if (patterns.role) score += 0.2
  if (patterns.task) score += 0.2
  if (patterns.constraints) score += 0.15
  if (patterns.format) score += 0.15
  if (patterns.examples) score += 0.1
  if (variables.length > 0) score += 0.05
  score -= errors * 0.3
  score -= warnings * 0.05

  return {
    valid: !issues.some(issue => issue.level === 'error'),
    score: Math.max(0, Math.min(1, Number(score.toFixed(2)))),
    issues,
    stats: {
      characterCount: source.length,
      wordCount,
      sentenceCount: (source.match(/[.!?。！？]+/g) || []).length || 1,
      variableCount: variables.length,
      hasRole: patterns.role,
      hasTask: patterns.task,
      hasConstraints: patterns.constraints,
      hasFormat: patterns.format,
      hasExamples: patterns.examples,
    },
  }
}

/**
 * Audit one Bot's prompt stack: the component coverage of the six elements plus the
 * specific gaps that make a persistent Bot wander (no audience, no stop line, no
 * answer shape, variables nobody fills, two settings fighting each other).
 *
 * @returns {{score: number, verdict: 'ready'|'thin'|'vague', components: object, issues: object[], stats: object}}
 */
export function auditBotPrompt(spec) {
  const issues = []
  const roleText = oneLine(spec?.role)
  const instructions = trimmed(spec?.instructions)
  const escalation = trimmed(spec?.escalation)
  const outputContract = trimmed(spec?.outputContract)
  // The instruction block is judged as an instruction, not as a persona: a role line is
  // already stated separately, so `checkPromptQuality` must not demand "you are" twice.
  const instructionQuality = checkPromptQuality(instructions === '' ? roleText : instructions)

  const components = {
    role: roleText !== '',
    context: instructions !== '' || oneLine(spec?.workspace) !== '',
    task: instructions !== '',
    constraints: escalation !== '' || instructionQuality.stats.hasConstraints,
    format: outputContract !== '' || instructionQuality.stats.hasFormat,
    examples: instructionQuality.stats.hasExamples,
  }

  if (roleText === '') {
    issues.push({ level: 'warning', code: 'missing_role', message: 'Give the Bot a role: a role is defined by what it receives and produces, not by a title.' })
  } else if (isTitleOnlyRole(spec)) {
    issues.push({ level: 'suggestion', code: 'title_only_role', message: `The role "${roleText}" reads as a title. Say what it reads, produces, and hands on.` })
  }
  if (trimmed(spec?.audience) === '') {
    issues.push({ level: 'suggestion', code: 'default_audience', message: 'No explicit audience: the sheet falls back to "the user who owns this Bot".' })
  }
  if (escalation === '') {
    issues.push({ level: 'warning', code: 'missing_escalation', message: 'No stop line: say what the Bot must ask a human about before doing it.' })
  }
  if (outputContract === '') {
    issues.push({ level: 'suggestion', code: 'missing_output_contract', message: 'No answer shape: state what a finished reply contains (result, evidence, next move).' })
  }
  if (instructions === '' && roleText === '') {
    issues.push({ level: 'error', code: 'empty_persona', message: 'The Bot has neither a role nor standing instructions, so its persona is only its name.' })
  }
  const unfilled = extractVariables([roleText, instructions].join('\n')).filter(item => item.defaultValue === '')
  if (unfilled.length > 0) {
    issues.push({ level: 'warning', code: 'unfilled_variable', message: `Variable slots without a default: ${unfilled.map(item => item.name).join(', ')}. They will reach the model verbatim.` })
  }
  const contradictions = [
    { test: /\bnever\s+ask\b/i, counter: /\balways\s+ask\b/i, code: 'contradiction_ask' },
    { test: /\bdo not\s+write\b/i, counter: /\balways\s+write\b/i, code: 'contradiction_write' },
  ]
  for (const rule of contradictions) {
    if (rule.test.test(instructions) && rule.counter.test(instructions)) {
      issues.push({ level: 'warning', code: rule.code, message: 'The instructions both forbid and require the same action; resolve it so the Bot does not have to guess.' })
    }
  }
  issues.push(...instructionQuality.issues.filter((issue) => {
    if (issues.some(existing => existing.code === issue.code)) return false
    if (issue.code === 'missing_role' && roleText !== '') return false
    if (issue.code === 'missing_task' && instructions !== '') return false
    if (issue.code === 'missing_constraints' && escalation !== '') return false
    if (issue.code === 'missing_format' && outputContract !== '') return false
    return true
  }))

  // Weighted coverage: the six components decide the verdict, hard errors then trim it.
  const weights = { role: 0.3, context: 0.15, task: 0.2, constraints: 0.15, format: 0.1, examples: 0.1 }
  const coverage = Object.entries(weights).reduce((sum, [key, weight]) => sum + (components[key] ? weight : 0), 0)
  const errorCount = issues.filter(issue => issue.level === 'error').length
  const warningCount = issues.filter(issue => issue.level === 'warning').length
  const score = Math.max(0, Math.min(1, Number((coverage - errorCount * 0.2 - warningCount * 0.03).toFixed(2))))
  const verdict = errorCount > 0 || score < 0.5 ? 'vague' : (warningCount > 0 || score < 0.8 ? 'thin' : 'ready')

  return { score, verdict, components, issues, stats: instructionQuality.stats }
}

/* ==========================================================================
 * Routine prompts — a routine is a job description: it runs while nobody watches,
 * so every gap becomes a decision the Bot makes alone (book chapter 28).
 * ========================================================================== */

export const ROUTINE_CONTRACT_FIELDS = Object.freeze(['inputs', 'output', 'allowed', 'approval', 'failure'])

/** Render the standing-order block appended to an unattended run. */
export function renderRoutineContract(routine) {
  const contract = routine?.contract && typeof routine.contract === 'object' ? routine.contract : {}
  const rows = []
  if (oneLine(contract.inputs) !== '') rows.push(`- **Reads**: ${stripTrailingPeriod(contract.inputs)}.`)
  if (oneLine(contract.output) !== '') rows.push(`- **Produces**: ${stripTrailingPeriod(contract.output)}.`)
  if (oneLine(contract.allowed) !== '') rows.push(`- **May do without asking**: ${stripTrailingPeriod(contract.allowed)}.`)
  if (oneLine(contract.approval) !== '') rows.push(`- **Ask the user before**: ${stripTrailingPeriod(contract.approval)}.`)
  if (oneLine(contract.failure) !== '') rows.push(`- **If a source is missing or stale**: ${stripTrailingPeriod(contract.failure)}.`)
  if (rows.length === 0) return []
  return ['### Routine contract', '', ...rows]
}

const ROUTINE_QUESTION_RE = /(\?\s*$)|(\bask me\b)|(\btell me\b)|(告诉我)|(请确认)|(是否需要)/i
const ROUTINE_BACKREFERENCE_RE = /\b(as we discussed|as before|like last time|earlier today|previous run|last week's plan)\b|(上面说过)|(之前聊过)|(刚才)|(像上次)/i
const ROUTINE_OUTPUT_RE = /(report|summary|post|write|file|save|send|deliver|update|记录|报告|汇总|写入|保存|发送|更新|发到)/i
const ROUTINE_STOP_RE = /(stop|abort|do not continue|otherwise stop|失败|停止|不要继续|就停下|报错就停)/i

/**
 * Deterministic audit of one routine: is the instruction self-contained, does it say
 * what it produces, where it must stop, and does it avoid asking questions nobody will
 * answer? Issue codes are stable so the UI and tests can rely on them.
 */
export function auditRoutinePrompt(routine) {
  const prompt = trimmed(routine?.prompt)
  const contract = routine?.contract && typeof routine.contract === 'object' ? routine.contract : {}
  const issues = []
  if (prompt === '') {
    issues.push({ level: 'error', code: 'empty_prompt', message: 'The routine has no instruction.' })
    return { score: 0, verdict: 'vague', issues, stats: { wordCount: 0, variableCount: 0 } }
  }
  const words = prompt.split(/\s+/).filter(Boolean).length
  const variables = extractVariables(prompt)

  if (ROUTINE_QUESTION_RE.test(prompt)) {
    issues.push({ level: 'warning', code: 'asks_a_question', message: 'The instruction asks a question; an unattended run has nobody to answer it. Decide the default or stop with a report.' })
  }
  if (ROUTINE_BACKREFERENCE_RE.test(prompt)) {
    issues.push({ level: 'warning', code: 'not_self_contained', message: 'The instruction points at an earlier conversation. Each run starts in a fresh session, so restate the context.' })
  }
  if (!ROUTINE_OUTPUT_RE.test(prompt) && oneLine(contract.output) === '') {
    issues.push({ level: 'warning', code: 'missing_output', message: 'Nothing says what the run produces or where it goes.' })
  }
  if (!ROUTINE_STOP_RE.test(prompt) && oneLine(contract.approval) === '' && oneLine(contract.failure) === '') {
    issues.push({ level: 'warning', code: 'missing_stop_line', message: 'No stop line: say what it may do alone and what must wait for the user.' })
  }
  const unresolved = variables.filter(item => item.defaultValue === '')
  if (unresolved.length > 0) {
    issues.push({ level: 'warning', code: 'unfilled_variable', message: `Slots with no default will reach the model verbatim: ${unresolved.map(item => item.name).join(', ')}.` })
  }
  if (words > 600) {
    issues.push({ level: 'suggestion', code: 'long_prompt', message: 'The instruction is long for a single run; save the method as a skill and point at it.' })
  }
  if (words < 12) {
    issues.push({ level: 'suggestion', code: 'thin_prompt', message: 'The instruction is very short; state the source, the output and the stop line.' })
  }

  const errorCount = issues.filter(issue => issue.level === 'error').length
  const warningCount = issues.filter(issue => issue.level === 'warning').length
  // Three independent gaps (asks a question, no output, no stop line) means the run will
  // wander, so warnings weigh more here than in the persona audit.
  const score = Math.max(0, Math.min(1, Number((1 - errorCount * 0.35 - warningCount * 0.18).toFixed(2))))
  const verdict = errorCount > 0 || score < 0.5 ? 'vague' : (warningCount > 0 ? 'thin' : 'ready')
  return { score, verdict, issues, stats: { wordCount: words, variableCount: variables.length } }
}

/**
 * A routine written as the book's template, for the Settings UI "insert template"
 * action. Values the user typed are kept; the rest stay as visible slots.
 */
export const routineTemplate = ({ schedule = 'every weekday at 08:00', tz = 'UTC', prompt = '', contract = {} } = {}) => [
  `Every ${schedule} (${tz}), ${prompt || 'use ${inputs:the sources this task needs} to produce ${output:a short report}'}`,
  'You may ${allowed:read sources and write drafts} on your own, but ask me before you ${approval:contacting anyone or changing a record}.',
  'If a source is missing or out of date, ${failure:tell me which one failed and stop; do not reuse old data}.',
  '',
  `Contract: reads ${contract.inputs || '…'}; produces ${contract.output || '…'}.`,
].join('\n')
