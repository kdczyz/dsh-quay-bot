/**
 * Verification suite for the Bot Mode prompt-engineering layer
 * (`modules/bot-core/persona/prompt-structure.js`) and the persona assembly built on it.
 *
 * Covered: structured prompt spec, identity sheet, working context, teammate handoff
 * lines, variable slots, prompt quality/audits, routine contract + run prompt, and the
 * final persona block that a live Agent receives.
 */
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BotStore } from '../modules/settings/store.js'
import { personaBlock, personaPreview } from '../modules/bot-core/persona/persona.js'
import {
  DEFAULT_AUDIENCE,
  auditBotPrompt,
  auditRoutinePrompt,
  botPromptSpec,
  checkPromptQuality,
  compileVariables,
  extractVariables,
  isTitleOnlyRole,
  renderIdentitySheet,
  renderOutputContract,
  renderRoutineContract,
  renderTeammateLine,
  renderWorkingContext,
  routineTemplate,
} from '../modules/bot-core/persona/prompt-structure.js'
import { buildRunPrompt } from '../modules/scheduler/executor.js'

const root = await mkdtemp(join(tmpdir(), 'botmode-prompt-test-'))
const logger = { info() {}, warn() {}, error() {} }

// --- 1. Structured prompt spec --------------------------------------------------------------
{
  const bot = {
    id: 'bot_a',
    name: 'Researcher',
    role: 'Reads the support queue and hands the Product Writer a brief with one link per claim',
    instructions: 'Read the queue. Never invent a ticket.',
    audience: 'the Product team',
    outputContract: 'the three most common complaints with links, plus the next step',
    escalation: 'contacting a customer or filing a ticket',
    handoff: 'a research brief with one link per claim',
    tools: { allow: [], deny: ['purge_apply'] },
    skills: ['team-collaboration'],
    disabledSkills: ['agent-browser'],
    approvalPolicy: 'ask',
    dir: '/tmp/bots/researcher',
  }
  const spec = botPromptSpec(bot, { kind: 'room', roomId: 'room_1', tools: ['bash', 'read'], model: { provider: 'p', model: 'm' } })
  assert.equal(spec.name, 'Researcher')
  assert.equal(spec.kind, 'room')
  assert.equal(spec.roomId, 'room_1')
  assert.equal(spec.audience, 'the Product team')
  assert.equal(spec.outputContract, 'the three most common complaints with links, plus the next step')
  assert.equal(spec.escalation, 'contacting a customer or filing a ticket')
  assert.deepEqual(spec.tools, ['bash', 'read'])
  assert.deepEqual(spec.deniedTools, ['purge_apply'])
  assert.equal(spec.model, 'p/m')

  // Defaults are explicit, never invented silently.
  const bare = botPromptSpec({ id: 'bot_b', name: 'Bare' })
  assert.equal(bare.audience, DEFAULT_AUDIENCE)
  assert.equal(bare.model, 'the DSH default model')
  assert.equal(bare.kind, 'primary')

  assert.equal(isTitleOnlyRole({ role: 'Senior Strategist' }), true)
  assert.equal(isTitleOnlyRole({ role: 'Reads the queue and hands a brief to the writer' }), false)
  assert.equal(isTitleOnlyRole({ role: 'QA' }), true)
}

// --- 2. Identity sheet / working context / handoff ------------------------------------------
{
  const spec = botPromptSpec({
    id: 'bot_a', name: 'Researcher', role: 'Reads the support queue', audience: 'the Product team',
    escalation: 'contacting a customer', approvalPolicy: 'ask', tools: { allow: [], deny: ['purge_apply'] },
    skills: ['team-collaboration'], disabledSkills: ['agent-browser'],
  }, { workspace: '/srv/bots/researcher', tools: ['bash', 'read', 'grep'], model: { provider: 'deepseek', model: 'v4' } })

  const sheet = renderIdentitySheet(spec)
  const text = sheet.join('\n')
  assert.ok(text.startsWith('## Identity Sheet'), 'identity sheet heading')
  assert.ok(text.includes('Your role: **Reads the support queue**'))
  assert.ok(text.includes('You serve the Product team'))
  assert.ok(text.includes('Reads the support queue') || text.includes('researcher'))
  assert.ok(text.includes('`bash`') && text.includes('`grep`'), 'capability inventory lists callable tools')
  assert.ok(text.includes('`purge_apply`'), 'denied tools are stated')
  assert.ok(text.includes('`agent-browser`'), 'disabled skills are stated')
  assert.ok(text.includes('Stop and ask when: contacting a customer'))
  // Deterministic: the same spec renders byte-identical text (prompt-cache friendly).
  assert.equal(renderIdentitySheet(spec).join('\n'), text)

  const contextBlock = renderWorkingContext(spec).join('\n')
  assert.ok(contextBlock.includes('## Working Context'))
  assert.ok(contextBlock.includes('/srv/bots/researcher'))
  assert.ok(contextBlock.includes('permanent 1:1 chat'))

  const roomSpec = botPromptSpec({ id: 'bot_a', name: 'A' }, { kind: 'room', roomId: 'room_9', workspace: '/w' })
  assert.ok(renderWorkingContext(roomSpec).join('\n').includes('Group Room'))
  const routineSpec = botPromptSpec({ id: 'bot_a', name: 'A' }, { kind: 'routine', workspace: '/w' })
  assert.ok(renderWorkingContext(routineSpec).join('\n').includes('Nobody is watching'))

  const outputRoom = renderOutputContract(roomSpec).join('\n')
  assert.ok(outputRoom.includes('(pass)'), 'room output contract explains silence')
  assert.ok(renderOutputContract(routineSpec).join('\n').includes('self-contained'))

  const line = renderTeammateLine({ id: 'bot_b', name: 'Writer', role: 'Turns briefs into drafts' })
  assert.equal((line.match(/bot_b/g) || []).length, 1, 'tool id appears exactly once')
  assert.ok(line.includes('**Writer**'))
  assert.ok(!line.includes('hand over:'), 'an undeclared handoff is not advertised by echoing the role')
  const explicit = renderTeammateLine({ id: 'bot_c', name: 'Editor', role: 'Checks drafts', handoff: 'a draft and a list of open questions' })
  assert.ok(explicit.includes('hand over: a draft and a list of open questions'))
}

// --- 3. Variable slots ----------------------------------------------------------------------
{
  const prompt = 'Read ${source:the Accounts sheet} for ${week} and cite {{format:markdown}}; also [[team:sales]].'
  const vars = extractVariables(prompt)
  assert.deepEqual(vars.map(item => item.name), ['source', 'week', 'format', 'team'])
  assert.equal(vars.find(item => item.name === 'week').defaultValue, '')
  assert.equal(vars.find(item => item.name === 'team').defaultValue, 'sales')

  const filled = compileVariables(prompt, { week: 'last week' })
  assert.equal(filled.missing.length, 0)
  assert.ok(filled.text.includes('Read the Accounts sheet for last week'))
  assert.ok(filled.text.includes('markdown') && filled.text.includes('sales'))
  assert.deepEqual(filled.filled.sort(), ['format', 'source', 'team', 'week'])

  const partial = compileVariables('Send ${report} now.', {})
  assert.deepEqual(partial.missing, ['report'])
  assert.ok(partial.text.includes('${report}'), 'an unfilled slot stays visible instead of becoming empty text')
  assert.deepEqual(extractVariables('no slots here'), [])
}

// --- 4. Prompt quality audit ----------------------------------------------------------------
{
  const thin = checkPromptQuality('do it')
  assert.equal(thin.valid, false)
  assert.ok(thin.score <= 0.5)
  assert.ok(thin.issues.some(issue => issue.code === 'too_short'))

  const rich = checkPromptQuality(
    'You are a support triage analyst. Your task: read the last 24h of tickets and return a table '
    + 'of the three most common complaints with a link each. Never include customer names. '
    + 'Format: markdown table with columns complaint, count, link. Example: | login | 4 | https://x/1 |',
  )
  assert.equal(rich.valid, true)
  assert.ok(rich.score >= 0.9, `rich prompt scored ${rich.score}`)
  assert.equal(rich.stats.hasRole, true)
  assert.equal(rich.stats.hasConstraints, true)
  assert.equal(rich.stats.hasFormat, true)

  const noisy = checkPromptQuality('asdfasdfasdfasdf')
  assert.ok(noisy.issues.some(issue => issue.code === 'gibberish'))

  const long = checkPromptQuality(`You are a helper. ${'fill the procedure. '.repeat(700)}`)
  assert.ok(long.issues.some(issue => issue.code === 'too_long'))
}

// --- 5. Bot prompt audit --------------------------------------------------------------------
{
  const vague = auditBotPrompt(botPromptSpec({ id: 'b', name: 'Helper' }))
  assert.equal(vague.verdict, 'vague')
  assert.ok(vague.issues.some(issue => issue.code === 'empty_persona'))
  assert.equal(vague.components.role, false)
  assert.ok(vague.score < 0.5)

  const ready = auditBotPrompt(botPromptSpec({
    id: 'b',
    name: 'Researcher',
    role: 'Reads the support queue and hands the writer a brief with one link per claim',
    instructions: 'Read the queue, group the complaints, never invent a ticket.',
    audience: 'the Product team',
    outputContract: 'three complaints with links and the next step',
    escalation: 'contacting a customer',
  }))
  assert.equal(ready.verdict, 'ready', JSON.stringify(ready.issues))
  assert.deepEqual(ready.components, { role: true, context: true, task: true, constraints: true, format: true, examples: false })
  assert.ok(ready.score >= 0.8)

  const titleOnly = auditBotPrompt(botPromptSpec({ id: 'b', name: 'X', role: 'Senior Strategist', escalation: 'shipping', outputContract: 'a memo' }))
  assert.ok(titleOnly.issues.some(issue => issue.code === 'title_only_role'))

  const slots = auditBotPrompt(botPromptSpec({ id: 'b', name: 'X', role: 'Analyst', instructions: 'Report for ${client}.' }))
  assert.ok(slots.issues.some(issue => issue.code === 'unfilled_variable'))

  const contradictory = auditBotPrompt(botPromptSpec({ id: 'b', name: 'X', role: 'Writer', instructions: 'Never ask. Always ask before publishing.' }))
  assert.ok(contradictory.issues.some(issue => issue.code === 'contradiction_ask'))
}

// --- 6. Routine prompts ---------------------------------------------------------------------
{
  const wandering = auditRoutinePrompt({ prompt: 'Every morning, check my inbox and take care of anything important. Should I reply to the client?' })
  assert.equal(wandering.verdict, 'vague')
  const codes = wandering.issues.map(issue => issue.code)
  assert.ok(codes.includes('asks_a_question'))
  assert.ok(codes.includes('missing_output'))
  assert.ok(codes.includes('missing_stop_line'))

  const bounded = auditRoutinePrompt({
    prompt: 'Every weekday at 08:00 America/Chicago, read unread client mail from the last 24 hours and write a summary with sender, request and deadline. Draft replies but never send them. If the mailbox is unreachable, say so and stop.',
    contract: { output: 'a summary posted in this chat', approval: 'sending any reply', failure: 'report the failure and stop' },
  })
  assert.equal(bounded.verdict, 'ready', JSON.stringify(bounded.issues))

  const backref = auditRoutinePrompt({ prompt: 'As we discussed, produce the report again.' })
  assert.ok(backref.issues.some(issue => issue.code === 'not_self_contained'))

  const contract = renderRoutineContract({
    contract: { inputs: 'the Accounts sheet', output: 'a weekly report', allowed: 'reading sources', approval: 'contacting a customer', failure: 'name the source and stop' },
  })
  const contractText = contract.join('\n')
  assert.ok(contractText.includes('### Routine contract'))
  assert.ok(contractText.includes('**Reads**: the Accounts sheet'))
  assert.ok(contractText.includes('**Ask the user before**: contacting a customer'))
  assert.ok(contractText.includes('**If a source is missing or stale**'))
  assert.deepEqual(renderRoutineContract({ contract: {} }), [])

  const template = routineTemplate({ schedule: 'Monday 09:00', tz: 'Europe/Istanbul' })
  assert.ok(template.includes('Every Monday 09:00'))
  assert.ok(extractVariables(template).length >= 3, 'the template ships visible slots')
}

// --- 7. Routine run prompt ------------------------------------------------------------------
{
  const prompt = buildRunPrompt({
    name: 'Weekly report',
    prompt: 'Read ${source:the Accounts sheet} and report.',
    vars: { source: 'Q4 sheet' },
    contract: { output: 'a report posted in this chat', approval: 'contacting a customer' },
  }, { trigger: 'manual', runId: 'run_1' })

  assert.ok(prompt.includes('[Scheduled task: Weekly report]'))
  assert.ok(prompt.includes('### Routine contract'))
  assert.ok(prompt.includes('**Produces**: a report posted in this chat'))
  assert.ok(prompt.includes('Read Q4 sheet and report.'), 'stored variables are compiled into the instruction')
  assert.ok(!prompt.includes('Unfilled slots'))

  const missing = buildRunPrompt({
    name: 'Loose', prompt: 'Read ${source} and report.', contract: {},
  }, { trigger: 'schedule', runId: 'run_2' })
  assert.ok(missing.includes('[Unfilled slots: source.'), 'unfilled slots are called out instead of silently blanked')
  assert.ok(!missing.includes('### Routine contract'))
}

// --- 8. Persona assembly --------------------------------------------------------------------
{
  const store = new BotStore(join(root, 'prompt-persona'))
  await store.load()
  const alpha = {
    id: 'bot_alpha',
    name: 'Alpha',
    role: 'Reads the queue and hands the writer a brief',
    instructions: 'Find sources. Never invent a ticket.',
    audience: 'the Product team',
    outputContract: 'complaints with links and the next step',
    escalation: 'contacting a customer',
    handoff: 'a research brief with one link per claim',
    sectionId: 'general',
    dir: '',
    sessionId: 's_alpha',
    model: { provider: '', model: '', reasoningEffort: '' },
    tools: { allow: [], deny: [] },
    skills: [],
    approvalPolicy: 'ask',
    createdAt: new Date().toISOString(),
  }
  const beta = {
    id: 'bot_beta', name: 'Writer', role: 'Turns briefs into drafts',
    sectionId: 'general', dir: '', sessionId: 's_beta',
    tools: { allow: [], deny: [] }, skills: [],
  }
  await store.mutate((state) => {
    state.bots.push(alpha, beta)
    state.rooms.push({ id: 'room_1', name: 'Newsroom', memberIds: ['bot_alpha', 'bot_beta'], memberSessions: {} })
  })
  await store.ensureBotDir(store.bot('bot_alpha'))

  const preview = await personaPreview(store, store.bot('bot_alpha'), store.state, {
    toolNames: ['bash', 'read', 'grep'],
    model: { provider: 'deepseek', model: 'v4' },
  })
  const persona = preview.persona
  assert.ok(persona.includes('## Identity Sheet'))
  assert.ok(persona.includes('## Working Context'))
  assert.ok(persona.includes('## Output Contract'))
  assert.ok(persona.includes('## Team Roster'))
  assert.ok(persona.includes('Execution Protocol, Skills & Memory Contract'))
  assert.ok(persona.includes('the Product team'))
  assert.ok(persona.includes('complaints with links and the next step'))
  assert.ok(persona.includes('Stop and ask when: contacting a customer'))
  assert.ok(persona.includes('**Writer**'), 'roster lists the teammate')
  assert.ok(persona.includes('Teammates hand you: a research brief with one link per claim'), 'declared handoff reaches the sheet')
  assert.equal((persona.match(/bot_beta/g) || []).length, 1, 'teammate id appears exactly once')

  // Section order: roster before the sheets, memory last (stable prefix for prompt caching).
  const order = ['## Team Roster', '## Identity Sheet', '## Working Context', 'Execution Protocol', '## Session Rules', '## Output Contract']
    .map(heading => persona.indexOf(heading))
  assert.ok(order.every(index => index >= 0), 'all sections present')
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'sections keep their written order')

  // The audit rides along with the preview, so the Settings panel needs no second call.
  assert.equal(preview.audit.verdict, 'ready', JSON.stringify(preview.audit.issues))
  assert.equal(preview.kind, 'primary')

  // A room session gets the room variant of the output contract, and still one teammate id.
  const roomPersona = await personaBlock(store, store.bot('bot_alpha'), store.state, { kind: 'room', roomId: 'room_1' })
  assert.ok(roomPersona.includes('isolated Group Room session'))
  assert.ok(roomPersona.includes('(pass)'))
  assert.equal((roomPersona.match(/bot_beta/g) || []).length, 1)
}

await rm(root, { recursive: true, force: true })
console.log('✓ prompt-structure.test.mjs all assertions passed')
