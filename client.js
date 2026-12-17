window.__ModuleLoader__.load({
  id: 'dsh-quay-bot',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement
    const { useState, useMemo, useEffect, useRef, useCallback, useSyncExternalStore } = React

    const PANEL_ID = 'botmode'
    const HOME_FILES_PANEL_ID = 'botmode-home-files'
    /* A 方案：直连 botscreen 网关的 WS —— 画面下行与键鼠上行复用同一条连接。
       经 Cloudflare 隧道时只有 WS 是逐帧透传，二进制 HTTP 流会被中间层缓冲住。 */
    const gatewaySocket = { current: null, botId: '', frames: 0 }
    const NS = 'botmode'
    const ROSTER_KEY = 'dsh.botmode.roster.v1'
    /* Team roster written on the Host inside the team workspace, so a Bot can
       add teammates that every browser picks up on its next load. */
    const HOST_ROSTER_FILE = 'bot-team.json'

    const COLORS = ['#4d6bfe', '#2f9e6e', '#d97706', '#c2410c', '#7c3aed', '#0e7490', '#be185d', '#4b5563']

    const DICT = {
      en: {
        'meta.title': 'Bot mode',
        'mode.label': 'Work mode',
        'mode.harness': 'Harness',
        'mode.bot': 'Bot',
        'mode.toBots': 'Switch to Bot mode',
        'mode.toHarness': 'Switch to Harness mode',
        'mode.currentBots': 'Current mode: Bot',
        'mode.currentHarness': 'Current mode: Harness',
        'page.eyebrow': 'Bot mode',
        'page.title': 'Bots',
        'host.loading': 'Loading the Bot roster from the Host…',
        'host.error': 'The Host did not answer',
        'host.retry': 'Retry',
        'page.subtitle': 'Named, long-lived assistants. Each Bot owns a folder, a persona, a memory and one permanent chat; the Host keeps the roster, Group Rooms and Routines.',
        'page.new': 'New bot',
        'page.empty.title': 'No Bots yet',
        'page.empty.body': 'Creating a Bot writes its folder, SOUL.md and MEMORY.md, opens its permanent chat, and registers it on the team roster so the other Bots can message it.',
        'page.empty.cta': 'Create the first Bot',
        'pane.general': 'General',
        'pane.bots': 'Bots',
        'pane.groups': 'Groups',
        'pane.newGroup': 'New',
        'card.noPreview': 'No messages yet',
        'group.createTitle': 'New group chat',
        'group.editTitle': 'Group settings',
        'group.hint': 'Every member answers in the group; each reply is posted in the shared transcript.',
        'group.name': 'Name',
        'group.namePlaceholder': 'e.g. Research desk',
        'group.mode': 'Routing',
        'group.modeAuto': 'Smart multi-round (auto)',
        'group.modeEveryone': 'Everyone round-robin',
        'group.modeLead': 'Lead first, then @mentions',
        'group.lead': 'Lead Bot',
        'group.leadAuto': 'First member',
        'group.purpose': 'Room purpose',
        'group.purposePlaceholder': 'Optional shared goal for this room (injected into room turns only)',
        'group.notes': 'Shared notes',
        'group.notesPlaceholder': 'Optional standing facts or constraints shared by all members',
        'group.maxRounds': 'Max rounds',
        'group.maxMessages': 'Max messages',
        'group.members': 'Members',
        'group.create': 'Create group',
        'group.delete': 'Delete group',
        'group.empty': 'No messages in the group yet.',
        'group.emptyPreview': 'No messages yet',
        'group.none': 'No group chat yet',
        'group.placeholder': 'Message the group…',
        'group.send': 'Send',
        'group.you': 'You',
        'group.membersCount': '{n} Bots',
        'group.noMembers': 'Add at least two Bots first.',
        'group.needName': 'Name the group first.',
        'group.needMembers': 'Pick at least two Bots.',
        'chat.reasoning': 'Reasoning',
        'chat.thinking': 'Thinking',
        'chat.runningFor': 'Working, {time} elapsed',
        'chat.feedRetry': 'Live updates paused — reconnecting automatically.',
        'chat.toolTitle.bash': 'Run command',
        'chat.toolTitle.read': 'Read',
        'chat.toolTitle.write': 'Write',
        'chat.toolTitle.edit': 'Edit',
        'chat.toolTitle.readImage': 'Read image',
        'chat.toolTitle.grep': 'Search files',
        'chat.toolTitle.glob': 'Find files',
        'chat.toolTitle.webSearch': 'Web search',
        'chat.toolTitle.webFetch': 'Web fetch',
        'chat.toolTitle.skill': 'Skill',
        'chat.toolTitle.message': 'Message',
        'chat.toolTitle.botTeam': 'Bot team',
        'chat.toolTitle.generic': 'Tool call',
        'chat.card.approval': 'Approval needed',
        'chat.card.question': 'A Bot asked you a question',
        'chat.card.screenHelp': 'Screen takeover requested',
        'chat.card.vaultTitle': 'Save login to password vault',
        'chat.card.vaultDesc': 'Enter the account and password below. The password is encrypted in your browser and never enters the chat or the model.',
        'chat.card.vaultOrigin': 'Site / app',
        'chat.card.vaultUsername': 'Account',
        'chat.card.vaultPassword': 'Password',
        'chat.card.vaultUsernamePlaceholder': 'Account / email',
        'chat.card.vaultPasswordPlaceholder': 'Password',
        'chat.card.vaultSave': 'Save to vault',
        'chat.card.vaultSaved': 'Saved. Your Bot has been resumed automatically.',
        'chat.card.vaultMode': 'Save mode',
        'chat.card.vaultModeUpdate': 'Update this account',
        'chat.card.vaultModeNew': 'Add another account',
        'chat.card.vaultExpired': 'This card has expired. Ask the Bot to send a new one.',
        'chat.card.vaultError': 'Could not load the card.',
        'chat.card.vaultEncryptFail': 'Your browser could not encrypt the password (secure context required).',
        'chat.card.vaultOriginHint': 'Save the exact login address so the Bot can fill it later.',
        'chat.toolArgs': 'Arguments',
        'chat.toolOutput': 'Output',
        'chat.toolRunning': 'running',
        'chat.toolDone': 'done',
        'chat.toolError': 'failed',
        'chat.emptyTool': '(no output)',
        'chat.copy': 'Copy',
        'chat.copied': 'Copied',
        'chat.stopped': 'Stopped',
        'chat.tail': 'Thinking…',
        'chat.working': 'Working',
        'chat.idle': 'Idle',
        'chat.tab': 'Chat',
        'chat.detail': 'Details',
        'chat.empty': 'Say something to {name}.',
        'chat.placeholder': 'Message {name}…',
        'chat.send': 'Send',
        'chat.queue': 'Queue',
        'chat.steer': 'Steer',
        'chat.queueHint': 'Queue after the current turn finishes',
        'chat.steerHint': 'Steer the Bot immediately at the next step',
        'chat.stop': 'Stop',
        'chat.older': 'Load older messages',
        'chat.attach': 'Image',
        'chat.attachAdd': 'Attach an image',
        'chat.attachVisionOnly': 'This Bot uses a text-only model; pin a vision model to send images.',
        'chat.attachType': 'Only PNG, JPEG, WebP or GIF images are accepted.',
        'chat.attachSize': 'Each image must be 12 MB or smaller.',
        'chat.attachLimit': 'At most 6 images per message.',
        'chat.attachRemove': 'Remove',
        'chat.attachOpen': 'Open preview',
        'chat.attachClear': 'Clear all',
        'chat.attachDrop': 'Drop images to attach',
        'chat.historyRefresh': 'Refresh history',
        'chat.liveRetry': 'Live stream reconnecting…',
        'chat.imageCount': '{count} image(s)',
        'chat.hostReply': 'Latest reply from Host',
        'chat.imageOnly': 'Image only',
        'detail.model': 'Model',
        'model.default': 'DSH default',
        'model.custom': 'Pinned',
        'model.unknown': 'not in the current catalog',
        'model.select': 'Select model',
        'model.search': 'Search models…',
        'model.searchEmpty': 'No matching models.',
        'model.followDefault': 'Follow DSH default',
        'model.followDefaultSub': 'Follows DSH default ({model})',
        'model.effort': 'Effort',
        'model.effortDefault': 'Default',
        'model.createDefaultNote': 'Every new Bot starts with the DSH default model. You can switch models anytime from the chat input box.',
        'model.searchPlaceholder': 'Search models by name, ID, description or provider…',
        'model.searchClear': 'Clear search',
        'model.allProviders': 'All providers',
        'model.resultCount': '{n} of {total} models',
        'model.searchEmpty': 'No models match your search.',
        'model.vision': 'Vision',
        'model.reasoning': 'Reasoning',
        'perm.label': 'Permission',
        'perm.readOnly': 'Read Only',
        'perm.readOnlyDesc': 'Inspect only; deny actions that require approval.',
        'perm.workspaceWrite': 'Workspace Write',
        'perm.workspaceWriteDesc': 'Write in workspace; ask approval for sensitive actions.',
        'perm.fullAccess': 'Full access',
        'perm.fullAccessDesc': 'Full access without approval prompts.',
        'pane.title': 'Bots',
        'pane.search': 'Search Bots',
        'pane.empty': 'No matching Bot',
        'pane.collapse': 'Collapse bot list',
        'pane.expand': 'Expand bot list',
        'detail.workspace': 'Workspace',
        'detail.instructions': 'Standing instructions',
        'detail.audience': 'Serves',
        'detail.outputContract': 'A finished answer contains',
        'detail.escalation': 'Stop and ask me before',
        'detail.handoff': 'Teammates hand it',
        'prompt.title': 'Prompt check',
        'prompt.ready': 'Ready',
        'prompt.thin': 'Thin',
        'prompt.vague': 'Vague',
        'prompt.ok': 'No gaps found: role, boundaries and answer shape are stated.',
        'prompt.component.role': 'Role',
        'prompt.component.context': 'Context',
        'prompt.component.task': 'Task',
        'prompt.component.constraints': 'Limits',
        'prompt.component.format': 'Format',
        'prompt.component.examples': 'Examples',
        'detail.sessions': 'Sessions in this workspace',
        'detail.noSessions': 'No session yet',
        'chat.new': 'New chat',
        'chat.archive': 'Archive',
        'chat.delete': 'Delete chat',
        'chat.archived': 'Archived',
        'chat.deleted': 'Deleted',
        'chat.archives': 'Archived chats',
        'chat.archiveConfirm': 'Archive this chat? Its history is saved; progress keeps its memory.',
        'chat.deleteConfirm': 'Delete this chat history permanently? Memory is kept.',
        'chat.keepMemory': 'Archiving or clearing a chat keeps this Bot’s memory and skills intact.',
        'chat.removeArchive': 'Remove archive record',
        'card.open': 'Open chat',
        'card.edit': 'Edit',
        'card.delete': 'Delete',
        'card.confirm': 'Delete this Bot? Its chat stays in Harness mode.',
        'card.cancel': 'Cancel',
        'card.ready': 'Chat ready',
        'card.working': 'Working',
        'card.missing': 'Chat missing',
        'card.workspace': 'Workspace',
        'card.migrate': 'Create workspace',
        'card.migrating': 'Creating…',
        'form.createTitle': 'New Bot',
        'form.editTitle': 'Edit Bot',
        'form.name': 'Name',
        'form.namePlaceholder': 'e.g. Researcher',
        'form.role': 'Role',
        'form.rolePlaceholder': 'e.g. Research and sources',
        'form.instructions': 'Standing instructions',
        'form.instructionsPlaceholder': 'What this Bot owns, how it should work, what it must not do.',
        'form.promptAdvanced': 'Prompt contract (optional)',
        'form.promptAdvancedHint': 'Explicit boundaries beat implicit expectations: who the Bot serves, what a finished answer contains, where it must stop and ask, and what a teammate hands over. Empty fields fall back to safe defaults.',
        'form.audience': 'Serves',
        'form.audiencePlaceholder': 'e.g. the Platform team in #platform',
        'form.outputContract': 'A finished answer contains',
        'form.outputContractPlaceholder': 'e.g. the result, the source link, the one next step',
        'form.escalation': 'Stop and ask me before',
        'form.escalationPlaceholder': 'e.g. contacting a customer, deleting a record, spending money',
        'form.handoff': 'Teammates hand it',
        'form.handoffPlaceholder': 'e.g. a research brief with one link per claim',
        'form.color': 'Colour',
        'form.avatar': 'Bot Avatar (optional)',
        'avatar.modeRandom': 'Random (default)',
        'avatar.modeCustom': 'Customize',
        'avatar.randomHint': 'A unique avatar & clay colour palette will be randomly assigned on creation. You can customize it anytime later.',
        'avatar.loading': 'Loading avatar engine…',
        'avatar.poke': 'Poke',
        'avatar.randomize': 'Randomize',
        'avatar.resetView': 'Reset view',
        'avatar.dragHint': 'Drag to rotate 3D · Click to poke',
        'avatar.gallery': 'Built-in avatars (7)',
        'avatar.bodyColor': 'Body colour',
        'avatar.eyeColor': 'Eye colour',
        'avatar.material': 'Material',
        'avatar.materialClay': 'Clay',
        'avatar.materialPlush': 'Plush',
        'avatar.materialFlat': 'Flat',
        'avatar.materialFluffy': 'Plush',
        'avatar.clay': 'Clay shading',
        'avatar.depth': 'Depth',
        'avatar.follow': 'Follow pointer',
        'avatar.orbit': 'Orbit particles',
        'avatar.badge': 'Notification badge',
        'avatar.customJsonToggle': 'Import custom JSON (version: 1)',
        'avatar.customJsonHint': 'Paste an Image-bot / Avatar Forge version:1 JSON definition (body.path + eyes).',
        'avatar.customJsonApply': 'Apply JSON',
        'avatar.customJsonClear': 'Clear custom JSON',
        'avatar.customJsonApplied': 'Using custom JSON definition',
        'avatar.customJsonInvalid': 'Invalid avatar JSON: {msg}',
        'form.hint': 'Creating a Bot gives it its own workspace folder named after it. Its persona and standing instructions are written into AGENTS.md, SOUL.md and .dsh/skills/team/SKILL.md there.',
        'form.cancel': 'Cancel',
        'form.create': 'Create Bot',
        'form.save': 'Save',
        'form.busy': 'Working…',
        'brief.title': 'Brief the team',
        'brief.body': 'Send one message to several Bots at once. Each answer arrives in that Bot’s own chat.',
        'brief.placeholder': 'What should the team look at?',
        'brief.send': 'Send brief',
        'brief.sent': 'Sent to {n} Bot(s). Their answers arrive in their chats.',
        'brief.pick': 'Pick at least one Bot.',
        'brief.needText': 'Write the brief first.',
        'foot.hint': 'Harness mode is the normal session list and conversation. Opening a Bot chat takes you there; the Bots row brings you back.',
        'foot.back': 'Back to Harness',
        'err.create': 'Could not create the Bot: {msg}',
        'err.update': 'Could not update the Bot: {msg}',
        'err.brief': 'Could not send the brief: {msg}',
        'err.session': 'This Bot has no chat session any more.',
        'form.section': 'Section',
        'form.provider': 'Model provider',
        'form.providerPlaceholder': 'leave empty for the default',
        'form.model': 'Model',
        'form.modelPlaceholder': 'leave empty for the default',
        'form.modelMode': 'Model source',
        'form.modelDefault': 'DSH default',
        'form.modelCustom': 'Pin a model',
        'form.modelDefaultHint': 'Follow the DSH default model. A later default change reaches this Bot on its next turn.',
        'form.modelDefaultNow': 'Current default: {model}',
        'form.modelLoading': 'Reading the DSH model catalog…',
        'form.modelError': 'The model catalog is unavailable: {msg}. You can still type a provider and model.',
        'form.modelProvider': 'Provider',
        'form.modelPick': 'Model',
        'form.modelPickPlaceholder': 'Choose a model',
        'form.reasoning': 'Thinking level',
        'form.reasoningDefault': 'Model default',
        'form.reasoningNone': 'This model exposes no thinking levels.',
        'form.vision': 'Vision',
        'form.visionYes': 'Image input',
        'form.visionNo': 'Text only',
        'form.visionUnknown': 'Not declared',
        'form.modelManual': 'Manual provider / model',
        'form.modelRefresh': 'Refresh catalog',
        'form.modelNeed': 'Choose both a provider and a model, or switch back to the DSH default.',
        'form.approval': 'Approval policy',
        'approval.ask': 'Ask me',
        'approval.allowAlways': 'Always allow',
        'approval.denyAlways': 'Always deny',
        'approval.once': 'Allow once',
        'approval.session': 'Allow this session',
        'approval.always': 'Always allow',
        'approval.deny': 'Deny',
        'form.tools': 'Allowed tools',
        'form.toolsPlaceholder': 'comma separated; empty means every tool',
        'section.new': 'Section',
        'section.namePrompt': 'Name the new Section',
        'detail.routines': 'Routines',
        'routine.new': 'New routine',
        'routine.none': 'No routines yet. A routine wakes this Bot on a cron schedule even when its chat is cold.',
        'routine.next': 'next',
        'routine.run': 'Run now',
        'routine.pause': 'Pause',
        'routine.resume': 'Resume',
        'routine.name': 'Name',
        'routine.namePlaceholder': 'e.g. Daily 14:10 screenshot',
        'routine.runsPlaceholder': 'unlimited',
        'routine.cron': 'Cron (5 fields)',
        'routine.prompt': 'Instruction',
        'routine.promptLabel': 'What it should do',
        'routine.promptPlaceholder': 'What should this Bot do when the routine fires?',
        'routine.contract': 'Run contract (optional)',
        'routine.contractHint': 'A routine runs while nobody watches, so every gap becomes a decision it makes alone. Say what it reads, produces, may do by itself, must ask about, and what to do when a source fails.',
        'routine.contractInputs': 'Reads',
        'routine.contractInputsPlaceholder': 'e.g. the Accounts sheet and the support queue for the last 7 days',
        'routine.contractOutput': 'Produces',
        'routine.contractOutputPlaceholder': 'e.g. a report with source links, posted in this chat',
        'routine.contractAllowed': 'May do without asking',
        'routine.contractAllowedPlaceholder': 'e.g. read sources, write drafts, update the report file',
        'routine.contractApproval': 'Ask the user before',
        'routine.contractApprovalPlaceholder': 'e.g. contacting a customer or changing a record',
        'routine.contractFailure': 'If a source is missing or stale',
        'routine.contractFailurePlaceholder': 'e.g. name the failed source and stop; do not reuse old data',
        'routine.hint': 'The Host evaluates this cron itself and wakes the Bot even after a restart. Example: 0 9 * * 1-5.',
        'routine.create': 'Create routine',
        'routine.delete': 'Delete',
        'routine.deleteConfirm': 'Confirm delete',
        'routine.createBtn': 'Create & enable',
        'routine.creating': 'Creating…',
        'routine.badgeActive': 'Active',
        'routine.badgePaused': 'Paused',
        'routine.badgeDone': 'Finished',
        'routine.schedule': 'Schedule',
        'routine.repeat': 'Repeat',
        'routine.freqDaily': 'Every day',
        'routine.freqWeekly': 'Weekly',
        'routine.freqOnce': 'One date',
        'routine.freqCron': 'Cron',
        'routine.date': 'Date',
        'routine.time': 'Run at',
        'routine.weekdays': 'Weekdays',
        'routine.runs': 'Runs',
        'routine.runsHint': 'blank = unlimited',
        'routine.runsUsed': '{n} runs so far',
        'routine.runsOf': '{n}/{max} runs',
        'routine.previewNext': 'Next',
        'routine.previewNone': 'No upcoming run',
        'routine.summaryDaily': 'Every day {time}',
        'routine.summaryWeekly': 'Weekly {days} {time}',
        'routine.summaryMonthly': 'Day {dom} of each month {time}',
        'routine.once': 'Once',
        'routine.everyMinutes': 'Every {n} min',
        'routine.everyHours': 'Every {n} h',
        'routine.everyDays': 'Every {n} d',
        'routine.errName': 'Give the task a name.',
        'routine.errPrompt': 'Describe what the Bot should do.',
        'routine.errDays': 'Pick at least one weekday.',
        'routine.errTime': 'Pick a run time (hour:minute).',
        'routine.errDate': 'Pick a valid date.',
        'routine.errPast': 'That time has already passed — pick one in the future.',
        'routine.errRuns': 'Runs must be a whole number above 0, or blank for unlimited.',
        'routine.errCron': 'Cron needs five fields, e.g. 0 9 * * 1-5.',
        'routine.wd0': 'Sun',
        'routine.wd1': 'Mon',
        'routine.wd2': 'Tue',
        'routine.wd3': 'Wed',
        'routine.wd4': 'Thu',
        'routine.wd5': 'Fri',
        'routine.wd6': 'Sat',
        'routine.wds0': 'S',
        'routine.wds1': 'M',
        'routine.wds2': 'T',
        'routine.wds3': 'W',
        'routine.wds4': 'T',
        'routine.wds5': 'F',
        'routine.wds6': 'S',
        'group.running': 'Routing…',
        'group.speaking': '{name} speaking…',
        'group.speakingMulti': '{n} Bots working in parallel…',
        'group.completed': 'Completed',
        'group.settled': 'Settled',
        'group.stalled': 'Soft-paused',
        'group.waitingUser': 'Waiting on you',
        'group.capped': 'Capped',
        'group.needsYou': 'needs you',
        'group.budget': '{r}/{mr} rounds · {m}/{mm} msgs',
        'group.metricsUnlimited': 'Epoch {e} · {m} msgs · {tk}k tok',
        'group.continue': 'Continue',
        'group.stop': 'Stop',
        'group.workDir': 'Shared project directory (optional)',
        'group.workDirPlaceholder': 'e.g. /path/to/repo (empty uses each Bot\'s isolated folder)',
        'group.tokenLimit': 'Soft token checkpoint (0 = off)',
        'group.idleRoundLimit': 'Idle spin limit (pure-text rounds)',
        'group.maxRoundsHint': 'Max rounds (0 = until finished)',
        'group.maxMessagesHint': 'Max messages (0 = until finished)',
        'group.interjectPlaceholder': 'Soft steer: idle Bots respond immediately, busy Bots pick this up right after their current step (/stop to abort)…',
        'group.pausedBudget': 'The optional round/message cap was reached. Continue with a fresh window, or stop.',
        'group.pausedTokenBudget': 'Soft token budget checkpoint reached (all sessions & watermarks preserved). Click Continue to extend budget.',
        'group.pausedIdleSpin': 'Detected consecutive pure-text rounds with zero tool calls, file edits, or task claims (idle spin). Continue or stop?',
        'group.pausedBotError': 'One or more Bots paused locally after repeated identical errors. Review the log or click Continue to retry.',
        'group.pausedTurnError': 'Bots failed to execute this round due to a model/provider error. Check model settings or click Continue to retry.',
        'group.pausedApproval': 'A Bot is waiting on tool approval above; other parallel Bots remain unblocked.',
        'group.pausedQuestion': 'A Bot asked an interactive question above; answer it to resume that branch.',
        'group.pausedMention': 'A Bot asked for a human decision (@user). Reply below or click Continue.',
        'group.liveZone': 'Live parallel tracks ({n})',
        'group.actorRunning': 'Working',
        'group.actorApproval': 'Waiting approval',
        'group.actorQuestion': 'Waiting answer',
        'group.actorPausedError': 'Fault paused',
        'group.resumeBot': 'Resume Bot',
        'group.taskBoard': 'Shared task board & file soft-locks',
        'group.completedBanner': 'Task completed by @{name}',
        'group.deliverables': 'Deliverables',
        'group.actPassed': '{name} passed (silent)',
        'group.actCompleted': '{name} finished the task',
        'group.actSettled': 'Discussion settled naturally ({reason})',
        'group.actStalled': 'Soft-paused by probe ({reason})',
        'group.actCapped': 'Reached cap ({reason})',
        'group.actCancelled': 'Stopped ({reason})',
        'group.actSoftSteer': 'Soft-steered into new epoch',
        'group.actContinued': 'Resumed by user',
        'group.actEscalation': '{name} asked for human input',
        'group.actBotError': '{name} paused after 3 identical errors',
        'group.actSubtaskClaim': '{name} claimed {taskId}',
        'group.actSubtaskDone': '{name} completed {taskId}',
        'group.mentionAll': 'Everyone',
        'group.mentionAllSub': 'Notify all Bots in this room',
        'group.mentionPickTitle': 'Mention a Bot',
        'group.mentionBtnTitle': 'Insert @ mention',
        'group.mentionHint': '↑↓ select · Enter insert · Esc close',
        'question.customPlaceholder': 'Optional custom note or write-in answer…',
        'question.submit': 'Submit answer',
        'question.dismiss': 'Dismiss',
        'pane.memory': 'Memory Hub',
        'pane.settings': 'Settings',
        'settings.title': 'Bot Settings',
        'settings.currentBot': 'Current Bot',
        'settings.hint': 'All settings below apply only to this Bot.',
        'settings.back': 'Overview',
        'settings.groupWork': 'Work',
        'settings.groupAgent': 'Agent',
        'settings.groupAdvanced': 'Advanced',
        'settings.model': 'Model',
        'settings.skills': 'Skills',
        'settings.tools': 'Toolset',
        'settings.workspace': 'Workspace',
        'settings.routines': 'Routines',
        'settings.artifacts': 'Artifacts',
        'settings.homeFiles': 'Local Files',
        'settings.rooms': 'Group Chat',
        'settings.soul': 'Soul',
        'settings.memory': 'Memory',
        'settings.format': 'Response Format',
        'settings.usage': 'Usage',
        'usage.todayTokens': 'Today Tokens',
        'usage.chartTitle': 'Daily token usage (stacked by Bot)',
        'usage.chartEmpty': 'No usage data yet. Daily totals appear here after Bots run.',
        'usage.chartAria': 'Stacked area chart of daily token usage per Bot',
        'usage.modelDefault': 'Default model',
        'settings.approval': 'Approval & Governance',
        'settings.mcp': 'MCP Servers',
        'settings.channels': 'Webhooks & Alerts',
        'settings.integrations': 'Plugins & Tools',
        'settings.logs': 'Logs',
        'settings.vault': 'Password Vault',
        'vault.subtitle': 'One encrypted vault shared by every Bot. Review stored logins, audit their usage, edit or delete them, and save a new one here — the password is encrypted in your browser and never enters the chat or any model.',
        'vault.entries': 'entries',
        'vault.refresh': 'Refresh',
        'vault.empty': 'No logins saved yet. Add one below, or ask a Bot to request a vault card in chat.',
        'vault.origin': 'Site / app',
        'vault.account': 'Account',
        'vault.uses': 'Uses',
        'vault.created': 'Created',
        'vault.lastUsed': 'Last used',
        'vault.actions': 'Actions',
        'vault.audit': 'Usage trail',
        'vault.hideAudit': 'Hide trail',
        'vault.auditEmpty': 'No usage events recorded yet.',
        'vault.time': 'Time',
        'vault.event': 'Event',
        'vault.actor': 'Actor',
        'vault.bot': 'Bot',
        'vault.editAccount': 'Edit account',
        'vault.delete': 'Delete',
        'vault.confirmDelete': 'Confirm delete',
        'vault.cancel': 'Cancel',
        'vault.updated': 'Account updated.',
        'vault.removed': 'Entry removed.',
        'vault.saved': 'Saved to the vault.',
        'vault.addTitle': 'Save a new login',
        'vault.addHint': 'The origin must match the exact login URL the Bot will fill. Passwords are encrypted in your browser before leaving it.',
        'vault.kind': 'Type',
        'vault.kindWeb': 'Web',
        'vault.kindApp': 'App',
        'vault.kindDesktop': 'Desktop',
        'vault.title': 'Label',
        'vault.titlePlaceholder': 'Optional short label',
        'vault.originPlaceholder': 'https://example.com/login',
        'vault.password': 'Password',
        'vault.needOrigin': 'Enter the site / app first.',
        'vault.needPassword': 'Enter a password.',
        'vault.needUsername': 'Enter an account name.',
        'vault.saving': 'Saving…',
        'vault.save': 'Save to vault',
        'vault.addEntry': 'Add login',
        'vault.accountCount': '{n} account(s)',
        'memory.graph': 'Memory Map',
        'memory.graphHint': 'Visual map of this Bot\'s long-term notes. Click a node to read it, toggle to edit the raw Markdown.',
        'memory.editRaw': 'Edit raw notes',
        'memory.viewGraph': 'View map',
        'memory.graphEmpty': 'No notes yet — switch to raw editing to add the first section.',
        'memory.nodeCount': '{n} notes',
        'memory.section': 'Section',
        'settings.mcpDesc': 'Shared with normal mode with reversed precedence: Bot Mode uses Bot MCP > Normal MCP; Normal Mode uses Normal MCP > Bot MCP.',
        'settings.mcpAdd': 'Add / Edit Bot MCP Server',
        'settings.mcpTest': 'Test',
        'settings.mcpOverride': 'Overrides normal MCP in Bot Mode',
        'settings.skillsAdd': 'New / Edit Custom Skill',
        'settings.skillsScopeShared': 'Bot Shared Library (all Bots)',
        'settings.skillsScopeBot': 'This Bot Only (.dsh/skills)',
        'settings.channelsDesc': 'Receive external Webhook events to wake Bots/Rooms 24×7, and push approvals, takeovers, completions or budget alerts to IM & desktop.',
        'settings.notifyTitle': 'Outbound Alerts & Desktop Notifications',
        'settings.notifyTest': 'Send Test Alert',
        'settings.webhookTitle': 'Inbound Webhook Triggers',
        'settings.webhookAdd': 'Create Inbound Webhook',
        'settings.webhookTest': 'Trigger Test',
        'settings.govTitle': 'Global Security & Governance',
        'settings.govBotCrud': 'Require human approval for worker Bots calling bot_manage(create/delete) or room_manage(delete)',
        'settings.govExtWrite': 'Block non-admin Bots from writing files outside their own workspace directory',
        'settings.govDefaultBudget': 'Default daily Token limit per Bot (0 = unlimited)',
        'settings.botRole': 'Permission Role',
        'settings.botRoleWorker': 'Worker (standard; governed by approvals & workspace rules)',
        'settings.botRoleAdmin': 'Admin (orchestrator; bypasses Bot CRUD approval gate)',
        'settings.botDailyLimit': 'Daily Token Budget for this Bot (0 = inherit global)',
        'settings.save': 'Save changes',
        'settings.saved': 'Saved.',
        'settings.noBot': 'Create a Bot first to edit Bot-level settings.',
        'settings.allTools': 'All tools',
        'settings.formatDesc': 'Modularly control the modern rich-media output protocol injected into Bots and rendered in chat.',
        'settings.fmtEnable': 'Inject Response Format Protocol into Bot prompts',
        'settings.fmtExtMd': 'Extended Markdown (GFM tables, Callouts, Diff, collapsible <details>)',
        'settings.fmtDiagrams': 'Diagrams & Math (Mermaid visual flowcards & LaTeX math)',
        'settings.fmtArtifacts': 'Structured Artifacts (<artifact> preview & HTML sandbox cards)',
        'settings.fmtCards': 'Structured UI Cards (```metrics, ```card, ```file JSON blocks)',
        'settings.fmtMultimodal': 'Multimodal Outputs (inline images, audio & file attachment cards)',
        'settings.fmtPreview': 'Live format preview',
        'settings.gcTokenLimit': 'Default soft Token checkpoint (0 = off)',
        'settings.gcIdleLimit': 'Default idle spin limit (pure-text rounds)',
        'settings.gcSoftLock': 'Enable silent file-write soft-lock guard in Group Rooms',
        'settings.gcErrorProbe': 'Enable per-Bot repeated error pause probe (3x identical error)',
        'settings.gcAutoReview': 'Auto progress review & completion skill (Lead checks progress and calls room_finish_task)',
        'settings.gcActivityStrip': 'Show compact activity chips below Group Chat',
        'settings.soulHint': 'Edit this Bot\'s identity, standing instructions and SOUL.md file directly.',
        'settings.memoryMdTitle': 'Long-term notes (MEMORY.md)',
        'settings.artifactsEmpty': 'No deliverables or <artifact> outputs recorded yet.',
        'homeFiles.hint': 'Browse folders in this machine\'s user home directory and download a file or a whole folder (as a ZIP) through the gateway.',
        'homeFiles.root': 'Home root',
        'homeFiles.path': 'Current folder',
        'homeFiles.up': 'Up',
        'homeFiles.forward': 'Forward',
        'homeFiles.refresh': 'Refresh',
        'homeFiles.name': 'Name',
        'homeFiles.type': 'Type',
        'homeFiles.size': 'Size',
        'homeFiles.folder': 'Folder',
        'homeFiles.file': 'File',
        'homeFiles.download': 'Download',
        'homeFiles.downloadFolder': 'Download folder (ZIP)',
        'homeFiles.empty': 'This folder is empty.',
        'homeFiles.loading': 'Loading…',
        'homeFiles.search': 'Filter by name…',
        'homeFiles.filterInfo': 'Showing {shown} of {total} items — filter: "{query}"',
        'homeFiles.clearFilter': 'Clear filter',
        'homeFiles.sort': 'Sort by',
        'homeFiles.sortName': 'Name',
        'homeFiles.sortSize': 'Size',
        'homeFiles.sortDate': 'Date modified',
        'homeFiles.sortType': 'Kind',
        'homeFiles.asc': 'Ascending',
        'homeFiles.desc': 'Descending',
        'homeFiles.showHidden': 'Show hidden files (.prefix)',
        'homeFiles.viewPrefs': 'Finder preferences',
        'homeFiles.searchPath': 'Search matches file name and full path',
        'homeFiles.access': 'Access control',
        'homeFiles.accessHint': 'Control which folders under the user home this gateway feature may browse and download.',
        'homeFiles.enabled': 'Enable local file access',
        'homeFiles.allowRoot': 'Allow the home root itself',
        'homeFiles.allowedPaths': 'Allowed folders (one relative path per line, blank = whole home)',
        'homeFiles.saveAccess': 'Save access settings',
        'homeFiles.accessDenied': 'Access denied',
        'homeFiles.saved': 'Saved',
        'settings.logsEmpty': 'No activity logs yet.',
        'settings.logsRefresh': 'Refresh logs',
        'rich.preview': 'Preview',
        'rich.source': 'Source',
        'rich.download': 'Download',
        'rich.diagram': 'Diagram',
        'rich.copyPath': 'Copy path',
        'memory.title': 'Team Memory Hub',
        'memory.subtitle': 'One pluggable memory provider shared across all Bots, isolated per Bot by agent_id. Switch built-in providers or download new ones.',
        'memory.subtitleShort': 'Memories are saved and recalled automatically, isolated per Bot. Switch providers and view diagnostics under Advanced.',
        'memory.statusOkHint': 'Memory is healthy — saving and recalling automatically.',
        'memory.statusFallbackHint': 'Memory is healthy · Running in local mode; memories are saved as usual.',
        'memory.statusOffHint': 'Memory is temporarily unavailable — check the connection.',
        'memory.modeFallbackShort': 'Local mode',
        'memory.prefetchShort': 'Recall before turns',
        'memory.syncShort': 'Save after turns',
        'memory.autoReflectionShort': 'Auto-organize notes',
        'memory.advanced': 'Advanced settings',
        'memory.advancedHint': 'Providers · Diagnostics · Install',
        'memory.identity': 'Identity',
        'memory.diagnostics': 'Connection diagnostics',
        'memory.installHintShort': 'Enter an npm package, Git URL or local plugin folder to install and activate.',
        'memory.test': 'Test health',
        'memory.testing': 'Testing…',
        'memory.modeGateway': 'Gateway online',
        'memory.modeFallback': 'Local SQLite fallback',
        'memory.modeLocal': 'Local SQLite',
        'memory.modeBuiltin': 'MEMORY.md only',
        'memory.modeOffline': 'Offline',
        'memory.globalSettings': 'Shared memory settings',
        'memory.teamId': 'Team ID',
        'memory.userId': 'User ID',
        'memory.prefetch': 'Auto prefetch before turns',
        'memory.sync': 'Auto sync completed turns',
        'memory.syncRooms': 'Sync Group Room replies',
        'memory.autoReflection': 'Auto-organize memories and learn lessons in the background',
        'memory.reflectionOnTurnEnd': 'Reflect after every completed conversation turn',
        'memory.reflectionThreshold': 'Context checkpoint threshold (tokens, 0 = off)',
        'memory.reflectionRooms': 'Also reflect on Group Room turns',
        'memory.reflectionHint': 'One-shot background curation never appears in chat. Only durable preferences, decisions, workflows and verified lessons are saved; failed runs retry with the next turn.',
        'memory.saveSettings': 'Save settings',
        'memory.saved': 'Saved.',
        'memory.providers': 'Installed memory providers',
        'memory.use': 'Activate',
        'memory.inUse': 'Active',
        'memory.bundled': 'Built-in',
        'memory.downloaded': 'Downloaded',
        'memory.uninstall': 'Uninstall',
        'memory.config': 'Configure',
        'memory.hideConfig': 'Close config',
        'memory.saveConfig': 'Save & reload',
        'memory.installTitle': 'Download / install another memory provider',
        'memory.installHint': 'Install from curated templates, npm package (npm:<pkg>), Git repo URL, .tgz archive URL, or a local plugin folder containing plugin.json.',
        'memory.installPlaceholder': 'e.g. npm:@scope/dsh-memory-xxx, https://github.com/..., or /path/to/plugin',
        'memory.installBtn': 'Download & activate',
        'memory.catalogTitle': 'Available catalog providers',
        'memory.catalogInstall': 'Install & activate',
        'memory.installed': 'Installed',
        'memory.searchTitle': 'Test per-Bot memory recall',
        'memory.searchPlaceholder': 'Query memories for the selected Bot…',
        'memory.searchBtn': 'Search',
        'memory.searchEmpty': 'No matching memories.',
        'screen.title': 'Screen',
        'screen.stopped': 'Off · RAM/CPU released',
        'screen.stoppedSaved': 'Off · Desktop saved',
        'screen.offline': 'Gateway offline (click Take over to auto-launch)',
        'screen.starting': 'Starting screen gateway…',
        'screen.hostOutdated': 'Restart dsh web to load updated Host plugin',
        'screen.active': 'Running',
        'screen.frozen': 'Off · RAM/CPU released',
        'screen.needHuman': 'Needs human help',
        'screen.takeoverState': 'Human in control',
        'screen.start': 'Start',
        'screen.stop': 'Shut down',
        'screen.thaw': 'Wake →',
        'screen.freeze': 'Freeze',
        'screen.takeover': 'Take over',
        'screen.takeoverOpening': 'Opening the takeover window for',
        'screen.takeoverOpenedExternal': 'Opened the takeover screen in a separate window (your system browser). Closing that window automatically hands control back to the Bot (within a few seconds).',
        'screen.takeoverFailed': 'Takeover failed',
        'screen.takeoverExternalBlocked': 'Could not auto-open a separate window. Open it with the link below.',
        'screen.takeoverExternalUnavailable': 'The VNC address is not reachable from this page, so a separate window cannot be opened.',
        'screen.openInNewWindow': 'Open in new window',
        'screen.copyLink': 'Copy link',
        'screen.copied': 'Link copied',
        'tabs.new': 'New tab',
        'layout.resize': 'Drag to resize',
        'empty.selectBot': 'Choose a Bot conversation',
        'empty.selectBotSub': 'Choose a conversation from the sidebar or jump back into one of your recent Bots.',
        'empty.eyebrow': 'BOT WORKSPACE',
        'empty.welcomeTitle': 'Pick up where you left off',
        'empty.welcomeBody': 'Choose a Bot conversation from the sidebar, or create a new Bot for a different task.',
        'empty.recentBots': 'Recent Bots',
        'empty.morph': 'Morph',
        'empty.morphPoke': 'Poke me',
        'empty.morphHint': 'My eyes follow your cursor · click me to poke',
        'screen.tabLabel': 'Screen',
        'screen.popout': 'Pop out',
        'screen.tabCloseRelease': 'Hand back & close',
        'screen.tabHint': 'Click, drag, scroll or type directly on the screen. Closing this tab hands control back to the Bot.',
        'screen.shrinkRelease': 'Shrink & hand back',
        'screen.release': 'Hand back',
        'screen.brake': 'Brake',
        'screen.browser': 'Browser',
        'screen.terminal': 'Terminal',
        'screen.filesApp': 'Files',
        'screen.files': 'Screen files',
        'screen.filesEmpty': 'No files in screen downloads.',
        'settings.system': 'System & Gateway',
        'system.title': 'Host System Info & Gateway Interface',
        'system.hint': 'Collects host disk, memory, CPU usage and uptime, transmitted via the BotScreen gateway.',
        'system.refresh': 'Refresh',
        'system.liveOn': 'Live stream: ON',
        'system.liveOff': 'Live stream: OFF',
        'system.cpu': 'CPU Usage',
        'system.memory': 'Memory Usage',
        'system.disk': 'Disk Usage',
        'system.uptime': 'System Uptime',
        'system.cores': 'Cores',
        'system.load': 'Load Avg',
        'system.bootTime': 'Boot Time',
        'system.available': 'Available',
        'system.free': 'Free',
        'system.gatewayStatus': 'Gateway',
        'system.online': 'Connected',
        'system.offline': 'Disconnected',
        'system.configTitle': 'Gateway & Interface Configuration',
        'system.gatewayUrl': 'Gateway URL',
        'system.gatewayUrlPlaceholder': 'Default: http://127.0.0.1:6200',
        'system.adminToken': 'Gateway Admin Token',
        'system.adminTokenPlaceholder': 'Optional (leave empty to use BOTSCREEN_ADMIN_TOKEN)',
        'system.diskPaths': 'Disk Mount Paths',
        'system.diskPathsPlaceholder': 'Comma-separated, e.g. /, /data',
        'system.refreshInterval': 'Refresh Interval (sec)',
        'system.frameRate': 'Virtual screen FPS cap',
        'system.frameRateHint': '60 / 30 / 15 fps. 60 for smooth scrolling and drag motion, 30 for everyday desktop work, 15 to save bandwidth. Default 30. Still screens send no frames; the cap only applies while the picture changes. Applies live.',
        'system.quality': 'Virtual screen quality',
        'system.qualityHint': 'high = sharpest text (default); balanced = ~20% less traffic, small text still readable; low = ~28% less traffic, text edges may smear. Applies from the next frame.',
        'system.qualityHigh': 'High (sharp)',
        'system.qualityBalanced': 'Balanced',
        'system.qualityLow': 'Low (data saver)',
        'system.pushUrl': 'Outbound Push URL (optional)',
        'system.pushUrlPlaceholder': 'e.g. http://127.0.0.1:9000/metrics',
        'system.pushInterval': 'Auto Push Interval (sec, 0=off)',
        'system.pushToken': 'Push Auth Token (optional)',
        'system.saveConfig': 'Save & Sync Gateway',
        'system.testPush': 'Push Now',
        'system.pushOk': 'Pushed via gateway',
        'system.endpointsTitle': 'Configured API Endpoints',
        'system.mountsTitle': 'Disk Mounts',
        'system.hostPanelTitle': 'Host & Performance',
        'system.hostname': 'Host',
        'system.cgroupOff': 'Host metrics (no cgroup)',
        'system.fallbackMode': 'Host fallback',
        'system.openDetails': 'Details',
        'system.waitingGateway': 'Pending',
        'screen.upload': 'Upload',
        'screen.panelToggle': 'Screen & Routines',
        'screen.helpTitle': 'Human takeover needed',
        'screen.helpReasonPrefix': 'Reason',
        'screen.helpReasonLabel': 'Why',
        'screen.helpActionLabel': 'Action',
        'screen.helpTriedLabel': 'Tried',
        'screen.helpOpen': 'Take over screen',
        'screen.helpRelease': 'Shrink & hand back',
        'screen.helpCancel': 'Cancel',
        'screen.helpNotePlaceholder': 'Optional note for the Bot (e.g. Logged in, continue)…',
        'screen.helpBoundaryHint': 'Bot steps aside completely while you take over. Handing back control only resumes the task and never approves purchases, disclosures, or ambiguous retries.',
        'screen.modalHint': 'Expanded takeover mode: click, drag, scroll, or type directly. Shrinking immediately hands control back to the Bot.',
        'screen.hudFps': 'FPS',
        'screen.hudLatency': 'Latency',
        'screen.hudTarget': 'to gateway',
        'screen.typePlaceholder': 'Type text / password to send to screen…',
        'screen.typeSend': 'Send',
        'screen.typeLivePlaceholder': 'Tap here to type live on the screen…',
        'screen.typeKeyboard': 'Keyboard',
        'screen.openVnc': 'Open VNC window',
        'screen.routinesEmptyTitle': 'No scheduled tasks',
        'screen.routinesEmptyDesc': 'Schedule a prompt by cron expression. This Bot will run it in its workspace & screen and report here.',
        'screen.routinesNew': 'New scheduled task',
        'profile.title': 'Profile',
        'profile.computer': '{name}\'s computer',
        'profile.takeoverBtn': 'Open virtual screen',
        'profile.takeoverStartBtn': 'Start & open virtual screen',
        'profile.terminalBtn': 'Terminal',
        'profile.terminalStart': 'Start terminal',
        'profile.terminalStop': 'Stop terminal',
        'profile.terminalRunning': 'Running',
        'profile.terminalOff': 'Stopped',
        'profile.terminalTab': 'Terminal',
        'profile.terminalHint': 'Open the workspace terminal',
        'profile.terminalStarted': 'Terminal started',
        'profile.terminalStopped': 'Terminal stopped',
        'profile.terminalConnectFail': 'Cannot connect to the terminal. Start it first.',
        'profile.terminalDisconnected': 'Terminal disconnected',
        'profile.terminalPlaceholder': 'Click to focus, then type to run commands in this Bot workspace…',
        'terminal.copyAll': 'Copy all output',
        'terminal.copy': 'Copy',
        'terminal.paste': 'Paste',
        'terminal.selectAll': 'Select all',
        'terminal.find': 'Find',
        'terminal.findPlaceholder': 'Search in terminal…',
        'terminal.clear': 'Clear',
        'terminal.restart': 'Restart shell',
        'terminal.connecting': 'Connecting…',
        'terminal.exited': 'Exited',
        'terminal.loadingEngine': 'Loading terminal engine…',
        'profile.assets': 'Assets & Host',
        'profile.config': 'Configuration',
        'profile.hostMetrics': 'Host performance',
        'profile.screenFiles': 'Screen files',
        'profile.remote': 'Remote access',
        'profile.vault': 'Password vault',
        'profile.skillsMcp': 'Skills & MCP',
        'profile.memory': 'Memory hub',
        'profile.sessions': 'Sessions & details',
        'profile.add': 'Add',
        'profile.manage': 'Manage',
        'profile.editBot': 'Edit Bot',
        'profile.settings': 'Bot settings',
        'profile.moreActions': 'More actions',
        'profile.collapseRail': 'Collapse sidebar',
        'profile.expandRail': 'Show profile panel',
        'profile.backToChat': 'Back to chat',
        'profile.newChat': 'New sub-chat',
        'profile.screenActions': 'Screen actions',
        'profile.statusRunning': 'Running',
        'profile.statusSaved': 'Saved',
        'profile.statusOff': 'Off',
        'profile.statusTakeover': 'Takeover',
        'profile.statusNeedHuman': 'Needs help',
        'profile.statusOffline': 'Offline',
        'profile.statusStarting': 'Starting',
        'profile.yesterday': 'Yesterday',
        'profile.filesCount': '{n} files',
        'profile.sessionsCount': '{n} chats',
        'profile.itemsCount': '{n} active',
        'profile.connected': 'Connected',
        'profile.viewFiles': 'Transfer',
        'profile.newGroup': 'New group chat',
        'profile.toggleList': 'Expand / collapse list',
        'remote.button': 'Remote',
        'remote.title': 'Remote access',
        'remote.subtitle': 'Choose between a temporary Cloudflare quick tunnel or a persistent self-hosted relay.',
        'remote.appSubtitle': 'Two modes: Temporary (Cloudflare quick tunnel) or Persistent (self-hosted relay).',
        'remote.starting': 'Starting the gateway…',
        'remote.tunnelStarting': 'Connecting remote tunnel…',
        'remote.modeTitle': 'Connection mode',
        'remote.modeQuick': 'Temporary (Quick Tunnel)',
        'remote.modeQuickDesc': 'Uses Cloudflare temporary tunnel (trycloudflare.com). Ready to use; address changes after restart or sleep.',
        'remote.modeWorker': 'Persistent (Self-Hosted Relay)',
        'remote.modeWorkerDesc': 'Uses the self-hosted direct relay (quaybot.cc.cd). No cloudflared needed; the relay address stays fixed.',
        'remote.modeActive': 'In use',
        'remote.modeSwitchingQuick': 'Switching to Temporary mode (Cloudflare quick tunnel)…',
        'remote.modeSwitchingWorker': 'Switching to Persistent mode (self-hosted relay)…',
        'remote.modeSwitchedQuick': 'Switched to Temporary mode (Cloudflare quick tunnel)',
        'remote.modeSwitchedWorker': 'Switched to Persistent mode (self-hosted relay)',
        'remote.setupTitle': 'Download cloudflared (required for Temporary mode)',
        'remote.setupDesc': 'cloudflared was not found on this machine (~15 MB, one-time download). Choose a download source to continue:',
        'remote.sourceMirror': 'China Mirror',
        'remote.sourceMirrorDesc': 'cdn.gh-proxy.com / hk.gh-proxy.com / ghfast.top (recommended in Mainland China)',
        'remote.sourceOfficial': 'GitHub Official',
        'remote.sourceOfficialDesc': 'github.com/cloudflare/cloudflared (recommended overseas or with proxy)',
        'remote.downloadAndStart': 'Download & Start',
        'remote.downloadingMirror': 'Downloading cloudflared from China mirror and starting tunnel…',
        'remote.downloadingOfficial': 'Downloading cloudflared from GitHub official and starting tunnel…',
        'remote.gatewaySection': 'Persistent · Self-Hosted Relay',
        'remote.gatewayHint': 'Every host gets an isolated Durable Object subdomain with a dedicated secret. Address stays fixed across restarts.',
        'remote.gatewayUrlPlaceholder': 'Relay URL (leave empty for default)',
        'remote.gatewaySaveBtn': 'Save relay URL',
        'remote.gatewaySaved': 'Relay URL updated and reconnected',
        'remote.gatewayResetBtn': 'Reset host address',
        'remote.gatewayResetting': 'Resetting host address…',
        'remote.gatewayResetDone': 'Assigned a new fixed host address; old address is now invalid',
        'remote.gatewayState.connected': 'Connected',
        'remote.gatewayState.connecting': 'Connecting…',
        'remote.gatewayState.reconnecting': 'Reconnecting…',
        'remote.gatewayState.disconnected': 'Disconnected',
        'remote.gatewayState.stopped': 'Stopped',
        'remote.e2eSection': 'End-to-End Encryption & Tunnel Isolation',
        'remote.e2eBadge': 'E2EE v2',
        'remote.e2eStrictBadge': 'Strict Zero-Knowledge',
        'remote.e2eFingerprint': 'Tunnel FP',
        'remote.e2eStrictTitle': 'Strict Zero-Knowledge Mode',
        'remote.e2eStrictDesc': 'Reject all plaintext /__dsh/connect, ?token= and unencrypted API/WS requests at both local relay and Worker edge. Requires E2EE-enabled browser or upgraded public-bot.',
        'remote.e2eStrictOn': 'Strict ON',
        'remote.e2eStrictOff': 'Compat (E2EE preferred)',
        'remote.e2eStrictSaving': 'Updating E2EE policy…',
        'remote.e2eStrictEnabledToast': 'Strict zero-knowledge mode enabled',
        'remote.e2eStrictDisabledToast': 'Strict mode disabled (E2EE still preferred)',
        'remote.copyE2eLink': 'Copy E2EE link (#k=)',
        'remote.rotateE2e': 'Rotate E2EE key',
        'remote.rotatedE2e': 'E2EE key rotated',
        'remote.followSwitch': 'Follow DSH gateway',
        'remote.followOnHint': 'Auto-starts and stops with DSH gateway',
        'remote.followOffHint': 'Manually closed — will not auto-start with DSH',
        'remote.modeQuickShort': 'Temporary',
        'remote.modeWorkerShort': 'Persistent',
        'remote.modeQuickExplain': 'Self-hosted Cloudflare temporary tunnel. Server restarts, DSH gateway restarts, or Cloudflare network jitters may drop the temporary tunnel and require reconnecting.',
        'remote.modeWorkerExplain': 'End-to-end encrypted (E2EE v3) relay connection over the self-hosted direct server (quaybot.cc.cd). The tunnel address stays fixed and tokens/passwords are never leaked or forwarded; stays connected as long as DSH is online.',
        'remote.hubLoginRequired': 'Account login required for the relay connection',
        'remote.hubLoginSyncing': 'Signing in and enabling the relay connection…',
        'remote.hubLoginSuccess': 'Signed in — connection password synced to your account password',
        'remote.hubLoggedOut': 'Signed out of the relay account',
        'remote.hubLogout': 'Sign out',
        'remote.hubAccountBadge': 'Signed in',
        'remote.hubPwSyncedHint': 'Connection password automatically equals your account login password (no separate password needed).',
        'remote.hubOpenStandalone': 'Open auth page in new tab',
        'remote.pwGateTitle': 'Create a remote access password first',
        'remote.pwGateDesc': 'A connection password is required before using remote tunnels. Tokens are never displayed or distributed; clients connect using the tunnel address and your password (3 consecutive failures trigger a 30s cooldown each time).',
        'remote.pwCreatePlaceholder': 'Enter a connection password (min 4 chars)',
        'remote.pwCreateBtn': 'Create password & continue',
        'remote.pwChangeTitle': 'Change connection password',
        'remote.pwChangePlaceholder': 'Enter new password directly (no old password required)',
        'remote.pwChangeBtn': 'Update password',
        'remote.pwUpdated': 'Connection password updated',
        'remote.qrPrompt': 'Scan QR code or copy tunnel address, then enter your password to connect (30s cooldown after 3 wrong attempts).',
        'remote.copyAddr': 'Copy tunnel address',
        'remote.restartTunnel': 'Restart tunnel',
        'remote.closeTunnel': 'Close tunnel',
        'remote.closedNotice': 'Tunnel is manually closed and will not auto-start with DSH. Toggle the switch above to enable again.',
        'remote.hostId': 'Host ID',
        'remote.rotating': 'Rotating the access key…',
        'remote.running': 'Online',
        'remote.stopped': 'Offline',
        'remote.healthy': 'Healthy',
        'remote.unhealthy': 'Unhealthy',
        'remote.tab.qr': 'QR code',
        'remote.tab.input': 'Enter link',
        'remote.tab.app': 'Android app',
        'remote.appLabel': 'Plain-token link for the Android app',
        'remote.appHint': 'Scan in public-bot › Add host › QR link. This channel is not end-to-end encrypted: Cloudflare can see the token, so rotate it if it leaks.',
        'remote.appDisabled': 'The app channel is off. Set proxy.appBridge=true in dsh-remote config, then reopen this dialog.',
        'remote.copyApp': 'Copy app link',
        'remote.rotateApp': 'Rotate app token',
        'remote.rotatedApp': 'App token rotated; devices must rescan',
        'remote.selfHosted': 'Self-hosted password (recommended)',
        'remote.selfHostedHint': 'Scan this QR with public-bot: the tunnel address and password are filled in automatically. The gateway launch token stays on the server and keeps working after a gateway restart.',
        'remote.passwordUnset': 'No connection password set. Set one below, then scan the QR.',
        'remote.passwordSet': 'Connection password is set',
        'remote.passwordPlaceholder': 'Enter a connection password',
        'remote.passwordSetBtn': 'Set password',
        'remote.passwordClearBtn': 'Clear password',
        'remote.passwordSaved': 'Password saved; QR updated',
        'remote.passwordCleared': 'Password cleared',
        'remote.passwordNeedInput': 'Password hidden. Set or copy a QR to connect.',
        'remote.revealLink': 'Show QR code',
        'remote.hideLink': 'Hide QR code',
        'remote.linkLabel': 'Full access link (contains the key)',
        'remote.inputPlaceholder': 'Paste a full access link, e.g. https://xxx.trycloudflare.com/#k=…',
        'remote.inputHint': 'Scan the QR with the phone app, or paste the whole link here to validate and open it.',
        'remote.qrHint': 'Scan with public-bot, or copy the link. The key lives in the URL fragment and never reaches Cloudflare.',
        'remote.check': 'Validate',
        'remote.copied': 'Copied',
        'remote.copyFailed': 'Copy failed',
        'remote.copy': 'Copy link',
        'remote.open': 'Open in browser',
        'remote.refresh': 'Refresh',
        'remote.rotate': 'Rotate key',
        'remote.rotated': 'Key rotated, old link expires after the grace window',
        'remote.stop': 'Stop mapping',
        'remote.start': 'Start mapping',
        'remote.restart': 'Restart mapping',
        'remote.restarting': 'Restarting gateway and tunnel…',
        'remote.tunnelNotReady': 'Cloudflare tunnel is not connected yet. Click "Restart mapping" or check VPN/proxy settings.',
        'remote.close': 'Close',
        'remote.notRunning': 'The gateway is not running yet.',
        'remote.failed': 'Gateway command failed',
        'remote.valid': 'Link looks valid',
        'remote.invalid': 'Not a recognised gateway or SSH link',
        'remote.token': 'Key',
        'remote.tunnel': 'Tunnel',
        'remote.psk': 'Key id',
        'remote.pid': 'PID',
        'remote.copyLegacy': 'This link uses the legacy plaintext token channel.',
        'remote.emptyState': 'Start the gateway to get a QR code and a full access link.',
        'remote.stoppedToast': 'Gateway stopped',
        'remote.needBin': 'dsh-remote CLI not found. Set DSH_REMOTE_BIN to bin/dsh-remote.mjs.',
      },
      zh: {
        'meta.title': 'Bot 模式',
        'mode.label': '工作模式',
        'mode.harness': 'Harness',
        'mode.bot': 'Bot',
        'mode.toBots': '切换到 Bot 模式',
        'mode.toHarness': '切换到 Harness 模式',
        'mode.currentBots': '当前模式：Bot',
        'mode.currentHarness': '当前模式：Harness',
        'page.eyebrow': 'Bot 模式',
        'page.title': 'Bot 团队',
        'host.loading': '正在从 Host 读取 Bot 名册…',
        'host.error': 'Host 没有响应',
        'host.retry': '重试',
        'page.subtitle': '有名字、长期在线的助手。每个 Bot 拥有自己的目录、人格、记忆和一个永久会话；名册、群聊与例程都由 Host 维护。',
        'page.new': '新建 Bot',
        'page.empty.title': '还没有 Bot',
        'page.empty.body': '创建 Bot 会生成它的目录、SOUL.md 和 MEMORY.md，打开永久会话，并登记到团队名册，其他 Bot 才能给它发消息。',
        'page.empty.cta': '创建第一个 Bot',
        'pane.general': '常规',
        'pane.bots': 'Bot',
        'pane.groups': '群组',
        'pane.newGroup': '新建',
        'card.noPreview': '还没有消息',
        'group.createTitle': '新建群聊',
        'group.editTitle': '群聊设置',
        'group.hint': '每位成员都会在群里回复，所有消息落在同一个群记录里。',
        'group.name': '群名称',
        'group.namePlaceholder': '例如：调研小组',
        'group.mode': '路由方式',
        'group.modeAuto': '智能多轮（全员 / @ 接力）',
        'group.modeEveryone': '全员顺位轮转',
        'group.modeLead': 'Lead 统筹，再按 @ 接力',
        'group.lead': 'Lead Bot',
        'group.leadAuto': '默认第一个成员',
        'group.purpose': '群聊目标',
        'group.purposePlaceholder': '可选：本群共同目标（仅随群消息注入，不污染 Bot 人格）',
        'group.notes': '共享笔记',
        'group.notesPlaceholder': '可选：全体成员共享的事实、约定或约束',
        'group.maxRounds': '轮次上限',
        'group.maxMessages': '消息上限',
        'group.members': '成员',
        'group.create': '创建群聊',
        'group.delete': '删除群聊',
        'group.empty': '群里还没有消息。',
        'group.emptyPreview': '还没有消息',
        'group.none': '还没有群聊',
        'group.placeholder': '发到群里…',
        'group.send': '发送',
        'group.you': '你',
        'group.membersCount': '{n} 个 Bot',
        'group.noMembers': '先至少加两个 Bot。',
        'group.needName': '先给群起个名字。',
        'group.needMembers': '至少选两个 Bot。',
        'chat.reasoning': '思考过程',
        'chat.thinking': '思考',
        'chat.runningFor': '正在生成，用时 {time}',
        'chat.feedRetry': '实时更新中断，正在自动重连…',
        'chat.toolTitle.bash': '运行命令',
        'chat.toolTitle.read': '读取',
        'chat.toolTitle.write': '写入',
        'chat.toolTitle.edit': '编辑',
        'chat.toolTitle.readImage': '读取图片',
        'chat.toolTitle.grep': '搜索文件内容',
        'chat.toolTitle.glob': '查找文件',
        'chat.toolTitle.webSearch': '网页搜索',
        'chat.toolTitle.webFetch': '网页获取',
        'chat.toolTitle.skill': '技能',
        'chat.toolTitle.message': '消息',
        'chat.toolTitle.botTeam': 'Bot 团队',
        'chat.toolTitle.generic': '工具调用',
        'chat.card.approval': '需要工具审批',
        'chat.card.question': 'Bot 向你提了一个问题',
        'chat.card.screenHelp': '请求人工接管屏幕',
        'chat.card.vaultTitle': '保存登录到密码箱',
        'chat.card.vaultDesc': '在下方填写账号和密码。密码会在浏览器内加密，绝不进入对话或模型上下文。',
        'chat.card.vaultOrigin': '站点 / 应用',
        'chat.card.vaultUsername': '账号',
        'chat.card.vaultPassword': '密码',
        'chat.card.vaultUsernamePlaceholder': '账号 / 邮箱',
        'chat.card.vaultPasswordPlaceholder': '密码',
        'chat.card.vaultSave': '保存到密码箱',
        'chat.card.vaultSaved': '已保存，你的 Bot 已自动继续运行。',
        'chat.card.vaultMode': '保存方式',
        'chat.card.vaultModeUpdate': '更新此账号',
        'chat.card.vaultModeNew': '新增另一个账号',
        'chat.card.vaultExpired': '该卡片已过期，请让 Bot 重新发送。',
        'chat.card.vaultError': '卡片加载失败。',
        'chat.card.vaultEncryptFail': '浏览器无法加密密码（需要 HTTPS 安全上下文）。',
        'chat.card.vaultOriginHint': '保存准确的登录地址，便于 Bot 之后自动填入。',
        'chat.toolArgs': '参数',
        'chat.toolOutput': '输出',
        'chat.toolRunning': '运行中',
        'chat.toolDone': '完成',
        'chat.toolError': '失败',
        'chat.emptyTool': '（无输出）',
        'chat.copy': '复制',
        'chat.copied': '已复制',
        'chat.stopped': '已停止',
        'chat.tail': '正在思考…',
        'chat.working': '工作中',
        'chat.idle': '空闲',
        'chat.tab': '对话',
        'chat.detail': '详情',
        'chat.empty': '跟 {name} 说点什么。',
        'chat.placeholder': '发消息给 {name}…',
        'chat.send': '发送',
        'chat.queue': '排队',
        'chat.steer': '插话',
        'chat.queueHint': '排入等待队列，当前回合结束后继续执行',
        'chat.steerHint': '立即插话，在下一步注入指令并调整当前任务',
        'chat.stop': '停止',
        'chat.older': '加载更早的消息',
        'chat.attach': '图片',
        'chat.attachAdd': '附加一张图片',
        'chat.attachVisionOnly': '这个 Bot 当前是纯文本模型；指定一个视觉模型后才能发图。',
        'chat.attachType': '只支持 PNG、JPEG、WebP、GIF 图片。',
        'chat.attachSize': '每张图片不超过 12 MB。',
        'chat.attachLimit': '每条消息最多 6 张图片。',
        'chat.attachRemove': '移除',
        'chat.attachOpen': '查看大图',
        'chat.attachClear': '全部清除',
        'chat.attachDrop': '松开即可添加图片',
        'chat.historyRefresh': '刷新历史',
        'chat.liveRetry': '实时流正在重连…',
        'chat.imageCount': '{count} 张图片',
        'chat.hostReply': 'Host 最新回复',
        'chat.imageOnly': '仅图片',
        'detail.model': '模型',
        'model.default': 'DSH 默认',
        'model.custom': '单独指定',
        'model.unknown': '不在当前模型目录里',
        'model.select': '选择模型',
        'model.search': '搜索模型…',
        'model.searchEmpty': '没有匹配的模型',
        'model.followDefault': '跟随 DSH 默认模型',
        'model.followDefaultSub': '当前默认：{model}',
        'model.effort': '推理等级',
        'model.effortDefault': '默认',
        'model.createDefaultNote': '所有新建 Bot 默认使用 DSH 默认模型，创建后可在聊天输入框随时切换指定模型。',
        'model.searchPlaceholder': '按名称、ID、描述或供应商搜索模型…',
        'model.searchClear': '清空搜索',
        'model.allProviders': '全部供应商',
        'model.resultCount': '{n} / {total} 个模型',
        'model.searchEmpty': '没有匹配的模型。',
        'model.vision': '视觉',
        'model.reasoning': '推理',
        'perm.label': '权限',
        'perm.readOnly': '仅可查看',
        'perm.readOnlyDesc': '仅允许查看，拒绝需要审批的操作',
        'perm.workspaceWrite': '工作区内修改',
        'perm.workspaceWriteDesc': '在工作区内修改，敏感操作需审批确认',
        'perm.fullAccess': '完全权限',
        'perm.fullAccessDesc': '完全访问权限，自动执行操作且无需审批提示',
        'pane.title': 'Bot 会话',
        'pane.search': '搜索 Bot',
        'pane.empty': '没有匹配的 Bot',
        'pane.collapse': '收起机器人侧栏',
        'pane.expand': '展开机器人侧栏',
        'detail.workspace': '工作区',
        'detail.instructions': '常驻指令',
        'detail.audience': '服务对象',
        'detail.outputContract': '完成标志',
        'detail.escalation': '必须先问我',
        'detail.handoff': '队友交给它的活',
        'prompt.title': '提示词体检',
        'prompt.ready': '可用',
        'prompt.thin': '偏薄',
        'prompt.vague': '含混',
        'prompt.ok': '没有发现缺口：角色、边界与验收格式都写了。',
        'prompt.component.role': '角色',
        'prompt.component.context': '上下文',
        'prompt.component.task': '任务',
        'prompt.component.constraints': '边界',
        'prompt.component.format': '格式',
        'prompt.component.examples': '示例',
        'detail.sessions': '这个工作区的会话',
        'detail.noSessions': '还没有会话',
        'chat.new': '新建会话',
        'chat.archive': '归档',
        'chat.delete': '删除对话',
        'chat.archived': '已归档',
        'chat.deleted': '已删除',
        'chat.archives': '归档记录',
        'chat.archiveConfirm': '归档这个会话？历史会被保存，进度记忆保留。',
        'chat.deleteConfirm': '永久删除这个会话的聊天记录？记忆会保留。',
        'chat.keepMemory': '归档或清空会话不会删除这个 Bot 的记忆和技能。',
        'chat.removeArchive': '删除归档记录',
        'card.open': '打开对话',
        'card.edit': '编辑',
        'card.delete': '删除',
        'card.confirm': '删除这个 Bot？它的对话会留在 Harness 模式里。',
        'card.cancel': '取消',
        'card.ready': '对话就绪',
        'card.working': '工作中',
        'card.missing': '对话已丢失',
        'card.workspace': '工作区',
        'card.migrate': '建立独立工作区',
        'card.migrating': '建立中…',
        'form.createTitle': '新建 Bot',
        'form.editTitle': '编辑 Bot',
        'form.name': '名字',
        'form.namePlaceholder': '例如：研究员',
        'form.role': '职责',
        'form.rolePlaceholder': '例如：调研与查资料',
        'form.instructions': '常驻指令',
        'form.instructionsPlaceholder': '这个 Bot 负责什么、怎么工作、不能做什么。',
        'form.promptAdvanced': '提示词契约（可选）',
        'form.promptAdvancedHint': '写清楚的边界比默认期待好用：它服务谁、什么样的回复算完成、什么情况必须停下来问人、队友交给它什么。留空会回落到安全默认值。',
        'form.audience': '服务对象',
        'form.audiencePlaceholder': '例：#platform 的团队',
        'form.outputContract': '完成标志',
        'form.outputContractPlaceholder': '例：结论 + 来源链接 + 下一步',
        'form.escalation': '必须先问我',
        'form.escalationPlaceholder': '例：联系客户、删除记录、花钱',
        'form.handoff': '队友交给它的活',
        'form.handoffPlaceholder': '例：每条结论都带链接的调研简报',
        'form.color': '颜色',
        'form.avatar': 'Bot 形象（可选）',
        'avatar.modeRandom': '随机生成（默认）',
        'avatar.modeCustom': '自定义形象',
        'avatar.randomHint': '未自定义形象时，创建后将自动随机分配一套形象与黏土配色；随时可在编辑或设置中调整。',
        'avatar.loading': '正在加载形象引擎…',
        'avatar.poke': '逗一下',
        'avatar.randomize': '随机一套',
        'avatar.resetView': '重置视角',
        'avatar.dragHint': '拖动可 3D 旋转 · 轻点逗一下',
        'avatar.gallery': '内置形象库（7 款）',
        'avatar.bodyColor': '主体配色',
        'avatar.eyeColor': '眼睛配色',
        'avatar.material': '材质',
        'avatar.materialClay': '黏土',
        'avatar.materialPlush': '毛绒',
        'avatar.materialFlat': '扁平',
        'avatar.materialFluffy': '毛绒',
        'avatar.clay': '黏土质感',
        'avatar.depth': '体积深度',
        'avatar.follow': '跟随视线',
        'avatar.orbit': '轨道粒子',
        'avatar.badge': '通知角标',
        'avatar.customJsonToggle': '导入自定义形象 JSON（version: 1）',
        'avatar.customJsonHint': '粘贴 Image-bot / Avatar Forge 的 version:1 定义（含 body.path 与 eyes），应用后优先生效。',
        'avatar.customJsonApply': '应用 JSON',
        'avatar.customJsonClear': '取消自定义 JSON',
        'avatar.customJsonApplied': '当前使用自定义 JSON 形象',
        'avatar.customJsonInvalid': '形象 JSON 校验失败：{msg}',
        'form.hint': '创建后会为它建立一个同名的工作区文件夹；人格、职责与常驻指令会写进里面的 AGENTS.md、SOUL.md 和 .dsh/skills/team/SKILL.md。',
        'form.cancel': '取消',
        'form.create': '创建 Bot',
        'form.save': '保存',
        'form.busy': '处理中…',
        'brief.title': '给团队派活',
        'brief.body': '把一条消息同时发给多个 Bot。每只 Bot 的答复会出现在它自己的对话里。',
        'brief.placeholder': '团队要一起看什么？',
        'brief.send': '发送',
        'brief.sent': '已发给 {n} 个 Bot，答复会出现在各自的对话里。',
        'brief.pick': '至少选择一个 Bot。',
        'brief.needText': '先写内容。',
        'foot.hint': 'Harness 模式就是普通的会话列表与对话。打开某个 Bot 的对话会回到那里；点侧栏的 Bots 行就能回来。',
        'foot.back': '回到 Harness',
        'err.create': '创建 Bot 失败：{msg}',
        'err.update': '更新 Bot 失败：{msg}',
        'err.brief': '发送失败：{msg}',
        'err.session': '这个 Bot 已经没有对应的会话了。',
        'form.section': '分组',
        'form.provider': '模型提供方',
        'form.providerPlaceholder': '留空使用默认',
        'form.model': '模型',
        'form.modelPlaceholder': '留空使用默认',
        'form.modelMode': '模型来源',
        'form.modelDefault': 'DSH 默认',
        'form.modelCustom': '单独指定',
        'form.modelDefaultHint': '跟随 DSH 的默认模型；以后改默认模型，这个 Bot 下一轮就会用上。',
        'form.modelDefaultNow': '当前默认：{model}',
        'form.modelLoading': '正在读取 DSH 模型目录…',
        'form.modelError': '模型目录不可用：{msg}。仍可手动填写提供方与模型。',
        'form.modelProvider': '提供方',
        'form.modelPick': '模型',
        'form.modelPickPlaceholder': '选择一个模型',
        'form.reasoning': '思考档位',
        'form.reasoningDefault': '模型默认',
        'form.reasoningNone': '这个模型没有可调的思考档位。',
        'form.vision': '视觉',
        'form.visionYes': '支持图片输入',
        'form.visionNo': '仅文本',
        'form.visionUnknown': '未声明',
        'form.modelManual': '手动填写提供方 / 模型',
        'form.modelRefresh': '刷新目录',
        'form.modelNeed': '提供方和模型要一起选；否则切回 DSH 默认。',
        'form.approval': '审批策略',
        'approval.ask': '每次询问我',
        'approval.allowAlways': '总是允许',
        'approval.denyAlways': '总是拒绝',
        'approval.once': '允许一次',
        'approval.session': '本会话允许',
        'approval.always': '总是允许',
        'approval.deny': '拒绝',
        'form.tools': '允许的工具',
        'form.toolsPlaceholder': '用逗号分隔；留空表示全部工具',
        'section.new': '新建分组',
        'section.namePrompt': '给新分组起个名字',
        'detail.routines': '定时例程',
        'routine.new': '新建例程',
        'routine.none': '还没有例程。例程按 cron 在 Host 侧唤醒这个 Bot，即使对话已经冷却。',
        'routine.next': '下次',
        'routine.run': '立即运行',
        'routine.pause': '暂停',
        'routine.resume': '恢复',
        'routine.name': '名称',
        'routine.namePlaceholder': '例如：每日 14:10 截图',
        'routine.runsPlaceholder': '不限',
        'routine.cron': 'Cron（5 段）',
        'routine.prompt': '指令',
        'routine.promptLabel': '任务要求 / 指令',
        'routine.promptPlaceholder': '例程触发时这个 Bot 要做什么？',
        'routine.contract': '运行契约（可选）',
        'routine.contractHint': '例程在没人看着的时候跑，每个留白都会变成它自己的决定。写清楚读什么、产出什么、能自己做什么、必须问谁、源出问题怎么办。',
        'routine.contractInputs': '读什么',
        'routine.contractInputsPlaceholder': '例：Accounts 表与支持队列最近 7 天',
        'routine.contractOutput': '产出什么',
        'routine.contractOutputPlaceholder': '例：带来源链接的周报，发到本会话',
        'routine.contractAllowed': '可以自己做的',
        'routine.contractAllowedPlaceholder': '例：读源数据、写草稿、更新报告文件',
        'routine.contractApproval': '必须先问我',
        'routine.contractApprovalPlaceholder': '例：联系客户或修改记录',
        'routine.contractFailure': '源缺失或过期时',
        'routine.contractFailurePlaceholder': '例：说明哪个源失败并停止，不要复用旧数据',
        'routine.hint': 'Host 自己计算 cron，重启后也会唤醒 Bot。例如：0 9 * * 1-5。',
        'routine.create': '创建例程',
        'routine.delete': '删除',
        'routine.deleteConfirm': '确认删除',
        'routine.createBtn': '创建并启用',
        'routine.creating': '创建中…',
        'routine.badgeActive': '启用中',
        'routine.badgePaused': '已暂停',
        'routine.badgeDone': '已完成',
        'routine.schedule': '执行时间',
        'routine.repeat': '重复方式',
        'routine.freqDaily': '每天',
        'routine.freqWeekly': '每周',
        'routine.freqOnce': '指定日期',
        'routine.freqCron': 'Cron',
        'routine.date': '日期',
        'routine.time': '执行时间',
        'routine.weekdays': '星期',
        'routine.runs': '运行次数',
        'routine.runsHint': '留空 = 不限次数',
        'routine.runsUsed': '已运行 {n} 次',
        'routine.runsOf': '已运行 {n}/{max} 次',
        'routine.previewNext': '下次',
        'routine.previewNone': '没有可计算的下次运行',
        'routine.summaryDaily': '每天 {time}',
        'routine.summaryWeekly': '每周 {days} {time}',
        'routine.summaryMonthly': '每月 {dom} 日 {time}',
        'routine.once': '单次',
        'routine.everyMinutes': '每 {n} 分钟',
        'routine.everyHours': '每 {n} 小时',
        'routine.everyDays': '每 {n} 天',
        'routine.errName': '请填写任务名称。',
        'routine.errPrompt': '请填写任务要求或指令。',
        'routine.errDays': '请至少选择一天。',
        'routine.errTime': '请选择执行时间（时:分）。',
        'routine.errDate': '请选择有效日期。',
        'routine.errPast': '这个时间已经过去了，请选择将来的时间。',
        'routine.errRuns': '运行次数需为大于 0 的整数，留空表示不限次数。',
        'routine.errCron': 'Cron 需要 5 段，例如 0 9 * * 1-5。',
        'routine.wd0': '周日',
        'routine.wd1': '周一',
        'routine.wd2': '周二',
        'routine.wd3': '周三',
        'routine.wd4': '周四',
        'routine.wd5': '周五',
        'routine.wd6': '周六',
        'routine.wds0': '日',
        'routine.wds1': '一',
        'routine.wds2': '二',
        'routine.wds3': '三',
        'routine.wds4': '四',
        'routine.wds5': '五',
        'routine.wds6': '六',
        'group.running': '并行调度中…',
        'group.speaking': '{name} 执行中…',
        'group.speakingMulti': '{n} 个 Bot 并行协作中…',
        'group.completed': '任务已完成',
        'group.settled': '已静默收敛',
        'group.stalled': '异常软暂停',
        'group.waitingUser': '等待你确认',
        'group.capped': '已达上限',
        'group.needsYou': '需要你',
        'group.budget': '{r}/{mr} 轮 · {m}/{mm} 条',
        'group.metricsUnlimited': '纪元 {e} · {m} 条发言 · {tk}k Token',
        'group.continue': '继续执行',
        'group.stop': '停止',
        'group.workDir': '共享工程目录（可选，用于多 Bot 协同改代码）',
        'group.workDirPlaceholder': '例如：/path/to/project（留空则使用各 Bot 独立目录）',
        'group.tokenLimit': '软 Token 安全阀检查点（0 为关闭）',
        'group.idleRoundLimit': '连续纯文本空转阈值（轮）',
        'group.maxRoundsHint': '轮次上限（0 = 直到任务完成）',
        'group.maxMessagesHint': '消息上限（0 = 直到任务完成）',
        'group.interjectPlaceholder': '软插话补充要求：空闲 Bot 立即并行响应，忙碌 Bot 跑完当前工具步后自动吸纳（发 /stop 全局强杀）…',
        'group.pausedBudget': '已达到可选轮次/消息上限（capped）。点击「继续执行」追加窗口，或停止。',
        'group.pausedTokenBudget': '已触发软预算检查点（全部会话与水位线完好保留）。点击「继续执行」自动追加预算无损续跑。',
        'group.pausedIdleSpin': '连续空转探针触发：连续多轮全员仅纯文本回复，零工具调用、零文件变更、零任务认领。是否继续？',
        'group.pausedBotError': '重复报错探针触发：有成员连续 3 次返回相同错误已局部暂停。请查看排障提示或点击「继续执行」恢复。',
        'group.pausedTurnError': '本轮模型/提供方调用全部出错，未产生有效回复（不会伪装为已收敛）。请检查模型配置或点击「继续执行」重试。',
        'group.pausedApproval': '有成员正在等待上方工具审批（局部挂起，不阻塞其他并行成员）。',
        'group.pausedQuestion': '有成员正在等待你回答上方的提问（ask_user_question）。',
        'group.pausedMention': '有 Bot 显式 @user 请求人类决策，请直接回复或点击「继续执行」。',
        'group.liveZone': '正在并行执行 / 输入区（{n} 轨）',
        'group.actorRunning': '执行中',
        'group.actorApproval': '等待审批',
        'group.actorQuestion': '等待回答',
        'group.actorPausedError': '重复报错已暂停',
        'group.resumeBot': '恢复该成员',
        'group.taskBoard': '共享任务板与文件写入租约',
        'group.completedBanner': '任务已由 @{name} 验收完成',
        'group.deliverables': '交付物',
        'group.actPassed': '{name} 已确认无补充 (pass)',
        'group.actCompleted': '{name} 已调用 room_finish_task 完成任务',
        'group.actSettled': '全员静默自然收敛（{reason}）',
        'group.actStalled': '异常探针软暂停（{reason}）',
        'group.actCapped': '达到可选上限（{reason}）',
        'group.actCancelled': '已停止（{reason}）',
        'group.actSoftSteer': '人类软插话开启新纪元',
        'group.actContinued': '用户已恢复继续运行',
        'group.actEscalation': '{name} @user 请求人类决策',
        'group.actBotError': '{name} 连续 3 次相同报错已局部暂停',
        'group.actSubtaskClaim': '{name} 认领了子任务 {taskId}',
        'group.actSubtaskDone': '{name} 完成了子任务 {taskId}',
        'group.mentionAll': '所有人',
        'group.mentionAllSub': '通知群内全部 Bot 协作响应',
        'group.mentionPickTitle': '选择要 @ 的 Bot',
        'group.mentionBtnTitle': '选择并 @ 成员',
        'group.mentionHint': '↑↓ 切换 · Enter 填充 · Esc 关闭',
        'question.customPlaceholder': '补充说明或自定义回答（可选）…',
        'question.submit': '提交回答',
        'question.dismiss': '取消提问',
        'pane.memory': '记忆库',
        'pane.settings': '设置',
        'settings.title': 'Bot 设置',
        'settings.currentBot': '当前 Bot',
        'settings.hint': '以下所有设置仅针对当前 Bot 生效。',
        'settings.back': '返回概览',
        'settings.groupWork': '工作',
        'settings.groupAgent': '智能体',
        'settings.groupAdvanced': '高级',
        'settings.model': '模型',
        'settings.skills': '技能',
        'settings.tools': '工具集',
        'settings.workspace': '项目与工作区',
        'settings.routines': '例程',
        'settings.artifacts': '产物',
        'settings.homeFiles': '本机文件',
        'settings.rooms': '群聊策略',
        'settings.soul': 'Soul',
        'settings.memory': '记忆',
        'settings.format': '回复格式',
        'settings.usage': '用量',
        'usage.todayTokens': '今日 Tokens',
        'usage.chartTitle': '每日 Token 用量（按 Bot 堆叠）',
        'usage.chartEmpty': '暂无用量数据。Bot 产生对话后会按天记录在这里。',
        'usage.chartAria': '按天堆叠的各 Bot Token 用量面积图',
        'usage.modelDefault': '默认模型',
        'settings.approval': '审批与治理',
        'settings.mcp': 'MCP 服务',
        'settings.channels': 'Webhook 与通知',
        'settings.integrations': '插件与集成',
        'settings.logs': '日志',
        'settings.vault': '密码箱',
        'vault.subtitle': '所有 Bot 共用一套加密密码箱。在这里查看已存登录、审计使用记录、修改账号或删除，也可直接新增保存——密码在浏览器内加密，绝不进入聊天或任何模型。',
        'vault.entries': '条记录',
        'vault.refresh': '刷新',
        'vault.empty': '暂无已保存的登录。可在下方新增，或让 Bot 在聊天中发送密码箱卡片。',
        'vault.origin': '站点 / 应用',
        'vault.account': '账号',
        'vault.uses': '使用次数',
        'vault.created': '创建时间',
        'vault.lastUsed': '最近使用',
        'vault.actions': '操作',
        'vault.audit': '使用记录',
        'vault.hideAudit': '收起记录',
        'vault.auditEmpty': '暂无使用记录。',
        'vault.time': '时间',
        'vault.event': '事件',
        'vault.actor': '操作者',
        'vault.bot': 'Bot',
        'vault.editAccount': '修改账号',
        'vault.delete': '删除',
        'vault.confirmDelete': '确认删除',
        'vault.cancel': '取消',
        'vault.updated': '账号已更新。',
        'vault.removed': '记录已删除。',
        'vault.saved': '已保存到密码箱。',
        'vault.addTitle': '新增登录',
        'vault.addHint': '站点地址必须与 Bot 自动填入时的登录地址完全一致。密码在浏览器内加密后才离开本机。',
        'vault.kind': '类型',
        'vault.kindWeb': '网页',
        'vault.kindApp': '应用',
        'vault.kindDesktop': '桌面',
        'vault.title': '名称',
        'vault.titlePlaceholder': '可选简短名称',
        'vault.originPlaceholder': 'https://example.com/login',
        'vault.password': '密码',
        'vault.needOrigin': '请先填写站点 / 应用。',
        'vault.needPassword': '请输入密码。',
        'vault.needUsername': '请输入账号。',
        'vault.saving': '保存中…',
        'vault.save': '保存到密码箱',
        'vault.addEntry': '新增登录',
        'vault.accountCount': '{n} 个账号',
        'memory.graph': '记忆图谱',
        'memory.graphHint': '该 Bot 长期记忆的可视化地图。点击节点查看内容，切换可编辑原始 Markdown。',
        'memory.editRaw': '编辑原文',
        'memory.viewGraph': '查看图谱',
        'memory.graphEmpty': '暂无记忆——切换到编辑原文添加第一个章节。',
        'memory.nodeCount': '{n} 条记忆',
        'memory.section': '章节',
        'settings.mcpDesc': '与普通模式互通但优先级相反：Bot 模式下 Bot MCP 优先于普通 MCP（同名自动独立覆写）；普通模式下普通 MCP 优先。',
        'settings.mcpAdd': '新增 / 编辑 Bot MCP 服务',
        'settings.mcpTest': '测试连接',
        'settings.mcpOverride': 'Bot 模式下优先覆写同名普通 MCP',
        'settings.skillsAdd': '新建 / 编辑自定义技能',
        'settings.skillsScopeShared': 'Bot 公共技能库（全部 Bot 可见）',
        'settings.skillsScopeBot': '仅当前 Bot 目录（.dsh/skills）',
        'settings.channelsDesc': '通过 Inbound Webhook 接收外部事件 7×24 唤醒 Bot/群聊，并将审批、屏幕接管、任务完成和预算告警主动推送到飞书/企微/钉钉/Slack 或桌面。',
        'settings.notifyTitle': '主动消息推送与桌面提醒',
        'settings.notifyTest': '发送测试通知',
        'settings.webhookTitle': '外部事件触发器（Inbound Webhook）',
        'settings.webhookAdd': '新建 Webhook 触发器',
        'settings.webhookTest': '触发测试',
        'settings.govTitle': '全局安全治理与预算护栏',
        'settings.govBotCrud': '普通成员 Bot 调用 bot_manage(增删) 或 room_manage(删群) 时强制人工审批',
        'settings.govExtWrite': '禁止非管理员 Bot 在单聊中向自身工作目录外写入文件',
        'settings.govDefaultBudget': '全局默认单 Bot 每日 Token 熔断上限（0 为不限）',
        'settings.botRole': '权限角色',
        'settings.botRoleWorker': '普通成员（worker · 受审批与目录写保护约束）',
        'settings.botRoleAdmin': '管理员（admin · 可直接编排增删 Bot/群聊）',
        'settings.botDailyLimit': '当前 Bot 每日 Token 熔断上限（0 = 继承全局）',
        'settings.save': '保存配置',
        'settings.saved': '已保存。',
        'settings.noBot': '请先新建至少一个 Bot，即可编辑 Bot 级配置。',
        'settings.allTools': '全部工具',
        'settings.formatDesc': '按模块配置注入到 Bot 的现代富媒体回复格式协议与前端渲染能力。',
        'settings.fmtEnable': '向 Bot 系统提示词注入回复格式规范',
        'settings.fmtExtMd': '基础扩展 Markdown（GFM 表格、Callouts 提示框、Diff 对比、可折叠 <details>）',
        'settings.fmtDiagrams': '图表与公式（Mermaid 流程图卡片与数学公式排版）',
        'settings.fmtArtifacts': '结构化语义标签（<artifact> 独立预览卡与 HTML 沙盒预览）',
        'settings.fmtCards': '结构化 UI 卡片（```metrics 指标卡、```card 信息卡、```file 产物卡）',
        'settings.fmtMultimodal': '多模态原生输出（内联图片、音频播放器与文件下载卡）',
        'settings.fmtPreview': '富媒体渲染效果预览',
        'settings.gcTokenLimit': '新群默认软 Token 安全阀（0 为不限）',
        'settings.gcIdleLimit': '新群默认连续纯文本空转阈值（轮）',
        'settings.gcSoftLock': '启用群聊底层文件写入路径软锁（静默防撞车）',
        'settings.gcErrorProbe': '启用单 Bot 连续 3 次重复报错局部暂停探针',
        'settings.gcAutoReview': '启用全自动进度复核与收口 Skill（协作收尾时自动检查进度并调用 room_finish_task 结束）',
        'settings.gcActivityStrip': '在群聊底部显示状态活动标签条',
        'settings.soulHint': '直接配置该 Bot 的基础身份、常驻指令及磁盘 SOUL.md 人格档案。',
        'settings.memoryMdTitle': '长期记忆笔记（MEMORY.md）',
        'settings.artifactsEmpty': '还没有记录到群聊交付物或 <artifact> 产物。',
        'homeFiles.hint': '浏览本机用户目录下的文件夹，并通过网关下载单个文件或整个文件夹（ZIP）。',
        'homeFiles.root': '用户主目录',
        'homeFiles.path': '当前文件夹',
        'homeFiles.up': '返回上级',
        'homeFiles.forward': '前进',
        'homeFiles.refresh': '刷新',
        'homeFiles.name': '名称',
        'homeFiles.type': '类型',
        'homeFiles.size': '大小',
        'homeFiles.folder': '文件夹',
        'homeFiles.file': '文件',
        'homeFiles.download': '下载',
        'homeFiles.downloadFolder': '下载文件夹 (ZIP)',
        'homeFiles.empty': '此文件夹为空。',
        'homeFiles.loading': '加载中…',
        'homeFiles.search': '按名称筛选…',
        'homeFiles.filterInfo': '显示 {shown} / {total} 项 — 筛选词："{query}"',
        'homeFiles.clearFilter': '清除筛选',
        'homeFiles.sort': '排序方式',
        'homeFiles.sortName': '名称',
        'homeFiles.sortSize': '大小',
        'homeFiles.sortDate': '修改日期',
        'homeFiles.sortType': '种类',
        'homeFiles.asc': '升序',
        'homeFiles.desc': '降序',
        'homeFiles.showHidden': '显示隐藏文件（. 前缀）',
        'homeFiles.viewPrefs': '访达设置',
        'homeFiles.searchPath': '搜索匹配文件名和完整路径',
        'homeFiles.access': '访问权限',
        'homeFiles.accessHint': '控制本网关功能可浏览和下载用户主目录下哪些文件夹。',
        'homeFiles.enabled': '启用本机文件访问',
        'homeFiles.allowRoot': '允许访问主目录本身',
        'homeFiles.allowedPaths': '允许的文件夹（每行一个相对路径，留空=整个主目录）',
        'homeFiles.saveAccess': '保存访问权限',
        'homeFiles.accessDenied': '访问被拒绝',
        'homeFiles.saved': '已保存',
        'settings.logsEmpty': '暂无运行日志。',
        'settings.logsRefresh': '刷新日志',
        'rich.preview': '预览',
        'rich.source': '源码',
        'rich.download': '下载',
        'rich.diagram': '图表',
        'rich.copyPath': '复制路径',
        'memory.title': '团队记忆库（Memory Hub）',
        'memory.subtitle': '所有 Bot 共用一套可插拔记忆库插件，按 agent_id 为每个 Bot 隔离记忆。默认内置 Memory_tencentdb，支持下载与随时切换其他记忆库。',
        'memory.subtitleShort': '记忆自动保存、自动召回，各 Bot 独立隔离。高级设置里可切换插件和查看连接诊断。',
        'memory.statusOkHint': '记忆服务正常，正在自动保存与召回。',
        'memory.statusFallbackHint': '记忆服务正常 · 当前使用本地模式，记忆照常保存，不影响使用。',
        'memory.statusOffHint': '记忆服务暂时不可用，请检查连接。',
        'memory.modeFallbackShort': '本地模式',
        'memory.prefetchShort': '发言前自动回忆',
        'memory.syncShort': '结束后自动保存',
        'memory.autoReflectionShort': '自动整理经验',
        'memory.advanced': '高级设置',
        'memory.advancedHint': '插件切换 · 连接诊断 · 下载安装',
        'memory.identity': '身份标识',
        'memory.diagnostics': '连接诊断',
        'memory.installHintShort': '填写 npm 包、Git 地址或本地插件目录，一键安装并启用。',
        'memory.test': '检测连接',
        'memory.testing': '检测中…',
        'memory.modeGateway': 'Gateway 在线',
        'memory.modeFallback': '本地 SQLite 兜底中',
        'memory.modeLocal': '本地 SQLite',
        'memory.modeBuiltin': '仅 MEMORY.md',
        'memory.modeOffline': '离线',
        'memory.globalSettings': '全局记忆策略',
        'memory.teamId': '团队 ID (team_id)',
        'memory.userId': '用户 ID (user_id)',
        'memory.prefetch': '发言前自动召回记忆 (prefetch)',
        'memory.sync': '回合结束后自动写入记忆 (syncTurn)',
        'memory.syncRooms': '同步群聊有效发言到记忆库',
        'memory.autoReflection': '后台自动整理记忆、总结经验并自我优化',
        'memory.reflectionOnTurnEnd': '每次对话轮次结束后自动复盘',
        'memory.reflectionThreshold': '上下文复盘阈值（tokens，0 = 关闭）',
        'memory.reflectionRooms': '同时复盘群聊轮次',
        'memory.reflectionHint': '一次性后台复盘不会出现在聊天记录中；仅沉淀长期偏好、决策、工作流和已验证经验，失败后会随下一轮自动重试。',
        'memory.saveSettings': '保存策略',
        'memory.saved': '已保存。',
        'memory.providers': '已安装的记忆库插件',
        'memory.use': '切换启用',
        'memory.inUse': '当前使用',
        'memory.bundled': '内置',
        'memory.downloaded': '已下载',
        'memory.uninstall': '卸载',
        'memory.config': '配置',
        'memory.hideConfig': '收起配置',
        'memory.saveConfig': '保存并重载',
        'memory.installTitle': '下载 / 安装其他记忆库插件',
        'memory.installHint': '支持一键安装目录模板，或填写 npm 包（npm:<包名>）、Git 仓库地址、.tgz 链接或包含 plugin.json 的本地目录路径。',
        'memory.installPlaceholder': '例如：npm:@scope/dsh-memory-xxx、https://github.com/... 或 /path/to/plugin',
        'memory.installBtn': '下载并启用',
        'memory.catalogTitle': '可一键安装的记忆库目录',
        'memory.catalogInstall': '安装并启用',
        'memory.installed': '已安装',
        'memory.searchTitle': '按 Bot 测试记忆召回',
        'memory.searchPlaceholder': '输入关键词，测试该 Bot 独立空间的记忆检索…',
        'memory.searchBtn': '检索',
        'memory.searchEmpty': '未检索到匹配记忆。',
        'screen.title': '屏幕',
        'screen.stopped': '已关闭 · 释放内存与 CPU',
        'screen.stoppedSaved': '已关闭 · 桌面状态已保存',
        'screen.offline': '虚拟屏服务未启动（点接管将自动拉起）',
        'screen.starting': '正在启动虚拟屏服务…',
        'screen.hostOutdated': 'Host 插件未重载（请重启当前 dsh web）',
        'screen.active': '运行中',
        'screen.frozen': '已关闭 · 释放内存与 CPU',
        'screen.needHuman': '等待人工接管',
        'screen.takeoverState': '人工接管中',
        'screen.start': '启动',
        'screen.stop': '关闭释放',
        'screen.thaw': '唤醒 →',
        'screen.freeze': '冻结',
        'screen.takeover': '接管',
        'screen.takeoverOpening': '正在打开接管窗口：',
        'screen.takeoverOpenedExternal': '已在独立新窗口（系统浏览器）打开接管屏，关闭该窗口后会自动归还控制权给 Bot（数秒内）。',
        'screen.takeoverFailed': '接管失败',
        'screen.takeoverExternalBlocked': '无法自动打开独立窗口，请点下方链接在新窗口打开。',
        'screen.takeoverExternalUnavailable': '当前页面无法直连 VNC 地址，无法打开独立窗口。',
        'screen.openInNewWindow': '在新窗口打开',
        'screen.copyLink': '复制链接',
        'screen.copied': '链接已复制',
        'tabs.new': '新建标签页',
        'layout.resize': '拖拽调整宽度',
        'empty.selectBot': '选择一个 Bot 会话吧',
        'empty.selectBotSub': '从侧栏选择会话，或从最近使用中快速继续。',
        'empty.eyebrow': 'BOT 工作台',
        'empty.welcomeTitle': '从上次的进度继续',
        'empty.welcomeBody': '从侧栏打开一个 Bot 会话，或创建新的 Bot 来处理不同任务。',
        'empty.recentBots': '最近使用',
        'empty.morph': '换一个形象',
        'empty.morphPoke': '逗一下',
        'empty.morphHint': '眼睛会跟着你的鼠标转 · 点我逗一下',
        'screen.tabLabel': '屏幕',
        'screen.popout': '弹出独立窗口',
        'screen.tabCloseRelease': '归还并关闭',
        'screen.tabHint': '可直接点击、拖拽、滚轮或键入操作虚拟屏；关闭此标签页即归还控制权给 Bot。',
        'screen.shrinkRelease': '缩小归还',
        'screen.release': '交还',
        'screen.brake': '制动',
        'screen.browser': '浏览器',
        'screen.terminal': '终端',
        'screen.filesApp': '文件',
        'screen.files': '屏内文件中转',
        'screen.filesEmpty': '虚拟屏 downloads 目录暂无文件。',
        'settings.system': '系统监控与网关',
        'system.title': '宿主机系统信息与网关传输配置',
        'system.hint': '实时采集磁盘占用、内存占用、CPU 占用与开机时长，通过 BotScreen 网关传输并支持配置接口与主动上报。',
        'system.refresh': '立即刷新',
        'system.liveOn': '实时流：已开启',
        'system.liveOff': '实时流：已关闭',
        'system.cpu': 'CPU 占用',
        'system.memory': '内存占用',
        'system.disk': '磁盘占用',
        'system.uptime': '开机时长',
        'system.cores': '核心数',
        'system.load': '平均负载',
        'system.bootTime': '开机时间',
        'system.available': '可用',
        'system.free': '剩余',
        'system.gatewayStatus': '网关状态',
        'system.online': '已连接',
        'system.offline': '未连接',
        'system.configTitle': '网关与采集接口配置',
        'system.gatewayUrl': '网关地址 (Gateway URL)',
        'system.gatewayUrlPlaceholder': '留空默认 http://127.0.0.1:6200',
        'system.adminToken': '网关管理 Token',
        'system.adminTokenPlaceholder': '可选（留空沿用环境变量 BOTSCREEN_ADMIN_TOKEN）',
        'system.diskPaths': '磁盘挂载点路径',
        'system.diskPathsPlaceholder': '逗号分隔，如 /, /data',
        'system.refreshInterval': '刷新间隔（秒）',
        'system.frameRate': '虚拟屏帧率上限',
        'system.frameRateHint': '60 / 30 / 15 帧，默认 30 帧（上限）。60 帧适合滚动、拖窗等连续运动，30 帧适合日常桌面操作，15 帧最省流量。画面不动不发帧，只有变化时才跑满上限；修改后实时生效。',
        'system.quality': '虚拟屏画质',
        'system.qualityHint': '高清=最清晰（默认）；均衡=流量约省 20%，小字仍可读；省流=流量约省 28%，文字边缘会轻微涂抹。下一帧起生效。',
        'system.qualityHigh': '高清',
        'system.qualityBalanced': '均衡',
        'system.qualityLow': '省流',
        'system.pushUrl': '网关主动上报目标接口（可选）',
        'system.pushUrlPlaceholder': '例如 http://127.0.0.1:9000/metrics',
        'system.pushInterval': '定时上报周期（秒，0 表示关闭）',
        'system.pushToken': '上报鉴权 Token（可选）',
        'system.saveConfig': '保存并同步到网关',
        'system.testPush': '立即推送一次',
        'system.pushOk': '已通过网关成功推送',
        'system.endpointsTitle': '已配置的接口地址',
        'system.mountsTitle': '磁盘挂载点明细',
        'system.hostPanelTitle': '性能用量 · 主机信息',
        'system.hostname': '主机',
        'system.cgroupOff': '整机指标（无 cgroup）',
        'system.fallbackMode': '本机降级采集',
        'system.openDetails': '详情',
        'system.waitingGateway': '待连接',
        'screen.upload': '上传文件',
        'screen.panelToggle': '屏幕与任务栏',
        'screen.helpTitle': '请求人工接管',
        'screen.helpReasonPrefix': '接管原因',
        'screen.helpReasonLabel': '请求原因',
        'screen.helpActionLabel': '需要你',
        'screen.helpTriedLabel': '已尝试',
        'screen.helpOpen': '接管屏幕处理',
        'screen.helpRelease': '缩小归还 Bot',
        'screen.helpCancel': '取消',
        'screen.helpNotePlaceholder': '可选备注（如：已完成验证码/登录，请继续）…',
        'screen.helpBoundaryHint': '接管期间 Bot 完全让开；交回控制权仅继续原任务，不代表批准购买、披露信息或重试结果未知的操作。',
        'screen.modalHint': '已放大进入人工接管：可直接点击、拖拽、滚轮或输入；点击「缩小归还」或收起窗口即刻归还给 Bot。',
        'screen.hudFps': '帧率',
        'screen.hudLatency': '延迟',
        'screen.hudTarget': '到网关',
        'screen.typePlaceholder': '输入要发送到屏幕的文本或密码…',
        'screen.typeSend': '发送',
        'screen.typeLivePlaceholder': '点这里弹出键盘，边打边实时上屏…',
        'screen.typeKeyboard': '键盘',
        'screen.openVnc': '新窗口 VNC',
        'screen.routinesEmptyTitle': '暂无排程任务',
        'screen.routinesEmptyDesc': '按 cron 表达式排程一个提示词。Bot 会自动在工作区与虚拟屏中运行并汇报结果。',
        'screen.routinesNew': '新建定时任务',
        'profile.title': '个人资料',
        'profile.computer': '{name}的电脑',
        'profile.takeoverBtn': '接管并查看虚拟屏',
        'profile.takeoverStartBtn': '启动并接管虚拟屏',
        'profile.terminalBtn': '终端',
        'profile.terminalStart': '启动终端',
        'profile.terminalStop': '停止终端',
        'profile.terminalRunning': '运行中',
        'profile.terminalOff': '已停止',
        'profile.terminalTab': '终端',
        'profile.terminalHint': '打开工作区终端',
        'profile.terminalStarted': '终端已启动',
        'profile.terminalStopped': '终端已停止',
        'profile.terminalConnectFail': '无法连接终端，请先启动终端。',
        'profile.terminalDisconnected': '终端连接已断开',
        'profile.terminalPlaceholder': '点击聚焦后输入命令，即可在此 Bot 工作区中执行…',
        'terminal.copyAll': '复制全部输出',
        'terminal.copy': '复制',
        'terminal.paste': '粘贴',
        'terminal.selectAll': '全选',
        'terminal.find': '查找',
        'terminal.findPlaceholder': '在终端中查找…',
        'terminal.clear': '清屏',
        'terminal.restart': '重启终端',
        'terminal.connecting': '连接中…',
        'terminal.exited': '已退出',
        'terminal.loadingEngine': '正在加载终端引擎…',
        'profile.assets': '资产',
        'profile.config': '配置',
        'profile.hostMetrics': '主机性能',
        'profile.screenFiles': '屏内文件',
        'profile.remote': '远程访问',
        'profile.vault': '密码箱',
        'profile.skillsMcp': '技能与 MCP',
        'profile.memory': '记忆库',
        'profile.sessions': '会话与详情',
        'profile.add': '添加',
        'profile.manage': '管理',
        'profile.editBot': '编辑 Bot',
        'profile.settings': 'Bot 设置',
        'profile.moreActions': '更多操作',
        'profile.collapseRail': '收起右侧栏',
        'profile.expandRail': '展开个人资料',
        'profile.backToChat': '返回对话',
        'profile.newChat': '新建子会话',
        'profile.screenActions': '虚拟屏操作',
        'profile.statusRunning': '运行中',
        'profile.statusSaved': '已保存',
        'profile.statusOff': '已关闭',
        'profile.statusTakeover': '接管中',
        'profile.statusNeedHuman': '待接管',
        'profile.statusOffline': '未启动',
        'profile.statusStarting': '启动中',
        'profile.yesterday': '昨天',
        'profile.filesCount': '{n} 个文件',
        'profile.sessionsCount': '{n} 个会话',
        'profile.itemsCount': '{n} 项',
        'profile.connected': '已连接',
        'profile.viewFiles': '文件中转',
        'profile.newGroup': '新建群聊',
        'profile.toggleList': '展开 / 收起列表',
        'remote.button': '远程',
        'remote.title': '公网访问',
        'remote.subtitle': '支持两种独立模式：临时使用（Cloudflare 临时隧道）与持久连接（自建直连中继）。',
        'remote.appSubtitle': '可自由切换「临时使用（Cloudflare 临时隧道）」或「持久连接（自建直连中继）」。',
        'remote.starting': '正在启动网关…',
        'remote.tunnelStarting': '正在建立远程连接…',
        'remote.modeTitle': '连接模式',
        'remote.modeQuick': '临时使用',
        'remote.modeQuickDesc': '使用 Cloudflare 临时隧道（trycloudflare.com），即开即用，重启或休眠后地址会变化。',
        'remote.modeWorker': '持久连接',
        'remote.modeWorkerDesc': '使用自建直连中继（quaybot.cc.cd），免安装 cloudflared，中继隧道地址长期固定。',
        'remote.modeActive': '当前使用',
        'remote.modeSwitchingQuick': '正在切换到临时使用模式（Cloudflare 临时隧道）…',
        'remote.modeSwitchingWorker': '正在切换到持久连接（自建直连中继）…',
        'remote.modeSwitchedQuick': '已切换到临时使用模式（Cloudflare 临时隧道）',
        'remote.modeSwitchedWorker': '已切换到持久连接（自建直连中继）',
        'remote.setupTitle': '临时使用模式需下载 cloudflared 组件',
        'remote.setupDesc': '本机尚未安装 cloudflared（约 15 MB，仅首次需要下载）。请选择下载源：',
        'remote.sourceMirror': '中国大陆镜像源',
        'remote.sourceMirrorDesc': 'cdn.gh-proxy.com / hk.gh-proxy.com / ghfast.top（国内网络推荐）',
        'remote.sourceOfficial': 'GitHub 官方源',
        'remote.sourceOfficialDesc': 'github.com/cloudflare/cloudflared（海外网络或已开代理推荐）',
        'remote.downloadAndStart': '下载并启动',
        'remote.downloadingMirror': '正在从中国大陆镜像源下载 cloudflared 并启动临时隧道…',
        'remote.downloadingOfficial': '正在从 GitHub 官方源下载 cloudflared 并启动临时隧道…',
        'remote.gatewaySection': '持久连接 · 自建直连中继',
        'remote.gatewayHint': '每台主机自动分配独立专属子域与鉴权密钥，在独立 Durable Object 中隔离运行，重启地址不变。',
        'remote.gatewayUrlPlaceholder': '自定义中转地址（留空使用默认中心网关）',
        'remote.gatewaySaveBtn': '保存中转地址',
        'remote.gatewaySaved': '中转地址已更新并重连',
        'remote.gatewayResetBtn': '重置专属地址',
        'remote.gatewayResetting': '正在重置本机专属地址…',
        'remote.gatewayResetDone': '已分配全新专属固定地址，旧地址已失效',
        'remote.gatewayState.connected': '已连接',
        'remote.gatewayState.connecting': '连接中…',
        'remote.gatewayState.reconnecting': '重连中…',
        'remote.gatewayState.disconnected': '已断开',
        'remote.gatewayState.stopped': '已停止',
        'remote.e2eSection': '端到端加密与隧道强隔离',
        'remote.e2eBadge': 'E2EE v2 端到端加密',
        'remote.e2eStrictBadge': '严格零知识模式',
        'remote.e2eFingerprint': '隧道指纹',
        'remote.e2eStrictTitle': '严格零知识模式',
        'remote.e2eStrictDesc': '开启后本机中继与中心 Worker 边缘均拒绝明文密码/token 及非加密业务流量，中转节点仅见密文且按隧道 ID 隔离密钥（需使用浏览器或新版 public-bot）。',
        'remote.e2eStrictOn': '已开启严格模式',
        'remote.e2eStrictOff': '默认兼容（优先 E2EE）',
        'remote.e2eStrictSaving': '正在切换加密策略…',
        'remote.e2eStrictEnabledToast': '已开启严格零知识模式（旧明文会话已吊销）',
        'remote.e2eStrictDisabledToast': '已切换为兼容模式（仍默认优先 E2EE）',
        'remote.copyE2eLink': '复制加密链接 (#k=)',
        'remote.rotateE2e': '轮换 E2E 密钥',
        'remote.rotatedE2e': 'E2E 加密密钥已轮换',
        'remote.followSwitch': '跟随网关启停',
        'remote.followOnHint': '随 DSH 网关自动启动、重启与关闭',
        'remote.followOffHint': '已手动关闭，不再跟随 DSH 网关自启',
        'remote.modeQuickShort': '临时连接',
        'remote.modeWorkerShort': '持久连接',
        'remote.modeQuickExplain': '自建 Cloudflare 临时隧道。当服务器重启、DSH 网关重启或 Cloudflare 临时线路发生网络抖动时，临时隧道与地址均可能丢失，需要重新扫码连接；适合临时演示或短期使用。',
        'remote.modeWorkerExplain': '全程端到端加密（E2EE v3），固定隧道地址不变，Token 与明文密码永不泄露或转发。走本机服务器 quaybot.cc.cd 的自建直连中转，线路独立更稳定；只要 DSH 网关在线，中继隧道即持续在线。',
        'remote.hubLoginRequired': '中继连接需完成账号登录后方可使用',
        'remote.hubLoginSyncing': '正在同步账号并启用中继连接…',
        'remote.hubLoginSuccess': '登录成功，连接密码已自动同步为账号登录密码',
        'remote.hubLoggedOut': '已退出中继连接账号',
        'remote.hubLogout': '退出账号',
        'remote.hubAccountBadge': '已登录',
        'remote.hubPwSyncedHint': '连接密码已默认同步为当前账号登录密码，后期无需再单独设置连接密码。',
        'remote.hubOpenStandalone': '在浏览器新窗口打开登录/注册页',
        'remote.pwGateTitle': '请先创建远程连接密码',
        'remote.pwGateDesc': '启用远程模块前必须先设定连接密码。远程隧道不再展示或分发任何 Token，客户端通过隧道地址并输入你设定的密码即可连接（密码连续错误 3 次及以上，每次触发 30 秒冷却）。',
        'remote.pwCreatePlaceholder': '输入远程连接密码（建议至少 4 位）',
        'remote.pwCreateBtn': '创建密码并进入',
        'remote.pwChangeTitle': '修改连接密码（两模式共用）',
        'remote.pwChangePlaceholder': '输入新密码，无需校验旧密码可直接修改',
        'remote.pwChangeBtn': '修改密码',
        'remote.pwUpdated': '连接密码已更新，旧密码会话已自动失效',
        'remote.qrPrompt': '扫码或复制隧道地址后，输入你设定的密码即可连接（不含 Token，连续输错 3 次每次冷却 30 秒）。',
        'remote.copyAddr': '复制隧道地址',
        'remote.restartTunnel': '重启隧道',
        'remote.closeTunnel': '关闭隧道',
        'remote.closedNotice': '远程隧道已手动关闭，不再跟随 DSH 网关启停。打开顶部滑动开关即可重新启用。',
        'remote.hostId': '主机 ID',
        'remote.rotating': '正在轮换访问密钥…',
        'remote.running': '在线',
        'remote.stopped': '未启动',
        'remote.healthy': '健康',
        'remote.unhealthy': '异常',
        'remote.tab.qr': '二维码',
        'remote.tab.input': '输入链接',
        'remote.tab.app': '安卓 App',
        'remote.appLabel': 'Android App 用的明文 token 链接',
        'remote.appHint': '在 public-bot › 添加主机 › 扫码链接 里扫描。此通道不是端到端加密：Cloudflare 能看到 token，泄漏时请点「轮换 App 令牌」。',
        'remote.appDisabled': 'App 直连通道未启用：在 dsh-remote 配置里打开 proxy.appBridge=true 后重开本弹窗。',
        'remote.copyApp': '复制 App 链接',
        'remote.rotateApp': '轮换 App 令牌',
        'remote.rotatedApp': 'App 令牌已轮换，旧链接失效，需要重新扫码',
        'remote.selfHosted': '自托管连接密码（推荐）',
        'remote.selfHostedHint': '用 public-bot 扫下方二维码：隧道地址和密码会自动填好。网关启动 token 只留在服务端，网关重启后照样能连。',
        'remote.passwordUnset': '尚未设置连接密码。请在下方设置后再扫码。',
        'remote.passwordSet': '连接密码已设置',
        'remote.passwordPlaceholder': '输入连接密码',
        'remote.passwordSetBtn': '设置密码',
        'remote.passwordClearBtn': '清除密码',
        'remote.passwordSaved': '密码已保存，二维码已更新',
        'remote.passwordCleared': '密码已清除',
        'remote.passwordNeedInput': '链接已隐藏。请设置密码或复制二维码连接。',
        'remote.revealLink': '显示二维码',
        'remote.hideLink': '隐藏二维码',
        'remote.linkLabel': '完整访问链接（含访问密钥）',
        'remote.inputPlaceholder': '粘贴完整访问链接，例如 https://xxx.trycloudflare.com/#k=…',
        'remote.inputHint': '用手机 App 扫左侧二维码，或在这里粘贴整条链接校验后直接打开。',
        'remote.qrHint': '用 public-bot 扫码，或复制链接。密钥在 URL 的 # 片段里，不会经过 Cloudflare。',
        'remote.check': '校验',
        'remote.copied': '已复制',
        'remote.copyFailed': '复制失败',
        'remote.copy': '复制链接',
        'remote.open': '在浏览器打开',
        'remote.refresh': '刷新',
        'remote.rotate': '轮换密钥',
        'remote.rotated': '密钥已轮换，旧链接在宽限期后失效',
        'remote.stop': '停止映射',
        'remote.start': '启动映射',
        'remote.restart': '重启映射',
        'remote.restarting': '正在重启网关与隧道…',
        'remote.tunnelNotReady': 'Cloudflare 隧道尚未连通，请点击「重启映射」或检查 VPN / 代理设置。',
        'remote.close': '关闭',
        'remote.notRunning': '网关尚未启动。',
        'remote.failed': '网关命令失败',
        'remote.valid': '链接有效',
        'remote.invalid': '无法识别的网关链接或 SSH 串',
        'remote.token': '密钥',
        'remote.tunnel': '隧道',
        'remote.psk': '密钥 ID',
        'remote.pid': '进程',
        'remote.copyLegacy': '该链接走的是旧版明文 token 通道。',
        'remote.emptyState': '启动网关后这里会显示二维码与完整访问链接。',
        'remote.stoppedToast': '网关已停止',
        'remote.needBin': '找不到 dsh-remote CLI，请用 DSH_REMOTE_BIN 指向 bin/dsh-remote.mjs。',
      },
    }

    function pickDict(lang) {
      const id = String(lang || '').toLowerCase()
      return id.startsWith('zh') ? DICT.zh : DICT.en
    }

    function interpolate(text, vars) {
      return String(text).replace(/\{(\w+)\}/g, (all, key) => (vars && key in vars ? String(vars[key]) : all))
    }

    function createStore(initial) {
      let value = initial
      const listeners = new Set()
      return {
        getSnapshot: () => value,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        set(next) {
          value = next
          for (const listener of [...listeners]) listener()
        },
      }
    }

    function readRoster() {
      try {
        const raw = window.localStorage.getItem(ROSTER_KEY)
        const parsed = raw ? JSON.parse(raw) : []
        if (!Array.isArray(parsed)) return []
        return parsed.filter(bot => bot && typeof bot.id === 'string' && typeof bot.name === 'string'
          && typeof bot.sessionId === 'string')
      } catch (_error) {
        return []
      }
    }

    function writeRoster(list) {
      try {
        window.localStorage.setItem(ROSTER_KEY, JSON.stringify(list))
      } catch (_error) {
        /* storage full or unavailable: the in-memory roster still works this session */
      }
    }

    function newId() {
      const cryptoObj = window.crypto
      if (cryptoObj && typeof cryptoObj.randomUUID === 'function') return cryptoObj.randomUUID()
      return `bot-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    }

    function initialOf(name) {
      const text = String(name || '').trim()
      return text === '' ? '?' : Array.from(text)[0].toUpperCase()
    }

    /* One catalog lookup shared by the Bot form, its detail page and the chat. */
    const EMPTY_MODEL = { provider: '', model: '', reasoningEffort: '' }

    function modelEntryOf(catalog, selection) {
      if (!catalog || !selection || !selection.provider || !selection.model) return undefined
      const group = (catalog.groups || []).find(item => item.id === selection.provider)
      return group ? (group.models || []).find(item => item.id === selection.model) : undefined
    }

    function effectiveModelOf(catalog, model) {
      if (model && model.provider && model.model) {
        return { provider: model.provider, model: model.model, ...(model.reasoningEffort ? { reasoningEffort: model.reasoningEffort } : {}) }
      }
      return catalog && catalog.default ? catalog.default : undefined
    }

    function modelLabelOf(catalog, selection) {
      if (!selection || !selection.provider || !selection.model) return ''
      const entry = modelEntryOf(catalog, selection)
      return entry ? entry.name : `${selection.provider}/${selection.model}`
    }

    function reasoningNameOf(catalog, selection) {
      if (!selection || !selection.reasoningEffort) return ''
      const entry = modelEntryOf(catalog, selection)
      const effort = entry && entry.reasoning ? entry.reasoning.efforts.find(item => item.id === selection.reasoningEffort) : undefined
      const raw = effort ? effort.name : selection.reasoningEffort
      if (/^[a-z][a-z0-9_-]*$/.test(raw)) return raw.charAt(0).toUpperCase() + raw.slice(1)
      return raw
    }

    function permissionPresetOf(approvalPolicy) {
      if (approvalPolicy === 'always') return 'danger-full-access'
      if (approvalPolicy === 'never') return 'read-only'
      return 'workspace-write'
    }

    function modelVisionOf(catalog, selection) {
      const entry = modelEntryOf(catalog, selection)
      return entry ? entry.vision : undefined
    }

    function describeModel(t, catalog, model, options = {}) {
      const selection = effectiveModelOf(catalog, model)
      if (!selection) return model && model.provider && model.model ? t('model.unknown') : t('model.default')
      if (options.optional && !catalog) return ''
      const label = modelLabelOf(catalog, selection)
      const source = model && model.provider && model.model ? t('model.custom') : t('model.default')
      const parts = [`${source} · ${selection.provider}/${selection.model}`]
      if (label && label !== selection.model) parts.push(label)
      const effort = reasoningNameOf(catalog, selection)
      if (effort) parts.push(effort)
      const vision = modelVisionOf(catalog, selection)
      if (vision === true) parts.push(t('form.visionYes'))
      else if (vision === false) parts.push(t('form.visionNo'))
      return parts.join(' · ')
    }

    function setupInChat(draft, team, lang, update = false) {
      const zh = String(lang || '').toLowerCase().startsWith('zh')
      const roster = team.length > 0 ? team.map(member => `- ${member.name}${member.role ? ` — ${member.role}` : ''}`).join('\n') : (zh ? '- （暂无其他 Bot）' : '- (no other Bots yet)')
      const audience = String(draft.audience || '').trim()
      const outputContract = String(draft.outputContract || '').trim()
      const escalation = String(draft.escalation || '').trim()
      const handoff = String(draft.handoff || '').trim()
      const sheetZh = [
        audience ? `服务对象：${audience}` : '',
        outputContract ? `完成标志：${outputContract}` : '',
        escalation ? `必须停下来问人：${escalation}` : '',
        handoff ? `队友交给你的活：${handoff}` : '',
      ].filter(Boolean)
      const sheetEn = [
        audience ? `Audience: ${audience}` : '',
        outputContract ? `A finished answer contains: ${outputContract}` : '',
        escalation ? `Stop and ask the user before: ${escalation}` : '',
        handoff ? `Teammates hand you: ${handoff}` : '',
      ].filter(Boolean)
      if (zh) {
        return `[Bot 初始化] 你是 ${draft.name}${draft.role ? `，职责：${draft.role}` : ''}。\n\n常驻指令：\n${draft.instructions || '（暂无）'}${sheetZh.length > 0 ? `\n\n工作边界：\n${sheetZh.map(line => `- ${line}`).join('\n')}` : ''}\n\n团队：\n${roster}\n\n请先做一件事：在**当前工作区**里建立你自己的设定文件（不存在才写，已存在就更新）：\n1. AGENTS.md：人格 + 职责 + 常驻指令 + 工作边界 + 团队规则\n2. SOUL.md：与 AGENTS.md 相同的人格内容\n3. TEAM.md：团队成员名单\n4. .dsh/skills/team/SKILL.md：说明用团队留言板与队友沟通（读留言、发留言）\n\n然后用一句短话介绍自己，等指令。${update ? '（这是一次档案更新，不要重复自我介绍。）' : ''}`
      }
      return `[Bot setup] You are ${draft.name}${draft.role ? `, role: ${draft.role}` : ''}.\n\nStanding instructions:\n${draft.instructions || '(none)'}${sheetEn.length > 0 ? `\n\nWorking boundaries:\n${sheetEn.map(line => `- ${line}`).join('\n')}` : ''}\n\nTeam:\n${roster}\n\nFirst, write your own setup files in **this workspace** (create them if missing, update them if present):\n1. AGENTS.md: persona + role + standing instructions + working boundaries + team rules\n2. SOUL.md: the same persona\n3. TEAM.md: the team roster\n4. .dsh/skills/team/SKILL.md: how to talk to teammates on the team board\n\nThen introduce yourself in one short sentence and wait.${update ? ' (This is a profile update; skip the introduction.)' : ''}`
    }

    function kickoff(name, lang) {
      const zh = String(lang || '').toLowerCase().startsWith('zh')
      return zh
        ? `[Bot 初始化] 你是 ${name}。你的职责、常驻指令和团队规则都写在当前工作区的 AGENTS.md 与 .dsh/skills/team/SKILL.md 里。先用一句短话介绍自己，然后等指令。`
        : `[Bot setup] You are ${name}. Your role, standing instructions and the team rules are in AGENTS.md and .dsh/skills/team/SKILL.md in this workspace. Introduce yourself in one short sentence, then wait.`
    }

    function profileUpdate(name, role, instructions, lang) {
      const zh = String(lang || '').toLowerCase().startsWith('zh')
      return zh
        ? `[你的档案已更新] 你现在是 ${name}。AGENTS.md 已写成最新版本，从现在起按它工作；如果这次改动对外有影响，用一句话说明。`
        : `[Your profile was updated] You are now ${name}. AGENTS.md holds the latest version; work from it from now on. If the change matters to the user, say so in one line.`
    }

    const REMOTE_CSS = `
.bm-remote-backdrop { position: fixed; inset: 0; z-index: 100000; display: flex; align-items: center;
  justify-content: center; padding: 16px; background: rgba(6, 10, 16, 0.78); backdrop-filter: blur(5px); }
.bm-remote-dialog { width: min(620px, 94vw); max-height: 90vh; display: flex; flex-direction: column;
  background: var(--dsw-alias-card-fill, #17171c); border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31); border-radius: 14px;
  overflow: hidden; box-shadow: 0 24px 64px rgba(0,0,0,0.5); }
.bm-remote-head { display: flex; align-items: flex-start; gap: 10px; padding: 14px 16px 10px; }
.bm-remote-title { font-size: 15px; font-weight: 650; color: var(--dsw-alias-label-primary, #e8e8ec); }
.bm-remote-sub { margin-top: 3px; font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-secondary, #9b9ba4); }
.bm-remote-x { margin-left: auto; appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-secondary, #9b9ba4);
  font-size: 20px; line-height: 1; cursor: pointer; padding: 2px 6px; border-radius: 8px; }
.bm-remote-x:hover { background: var(--dsw-alias-interactive-bg-hover, #26262f); color: var(--dsw-alias-label-primary, #e8e8ec); }
.bm-remote-body { padding: 0 16px 10px; display: flex; flex-direction: column; gap: 8px; overflow: auto; }
.bm-remote-meta { display: flex; flex-wrap: wrap; gap: 6px; }
.bm-remote-chip { font-size: 11px; padding: 2px 8px; border-radius: 999px; border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31);
  color: var(--dsw-alias-label-secondary, #9b9ba4); background: var(--dsw-alias-bg-layer-1, #1d1d24); }
.bm-remote-chip[data-ok='true'] { color: #16a34a; border-color: color-mix(in srgb, #16a34a 40%, transparent); }
.bm-remote-chip[data-ok='false'] { color: #d97706; }
.bm-remote-tabs { display: inline-flex; gap: 3px; padding: 3px; border-radius: 10px; background: var(--dsw-alias-bg-layer-1, #1d1d24);
  border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31); align-self: flex-start; }
.bm-remote-tab { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-secondary, #9b9ba4);
  font-size: 12.5px; padding: 5px 12px; border-radius: 8px; cursor: pointer; }
.bm-remote-tab[data-active='true'] { background: var(--dsw-alias-interactive-bg-hover, #26262f); color: var(--dsw-alias-label-primary, #e8e8ec); font-weight: 600; }
.bm-remote-pane { display: flex; flex-direction: column; gap: 10px; }
.bm-remote-qr-wrap { align-self: center; padding: 8px; border-radius: 14px; background: #fff; border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31); }
.bm-remote-qr { width: 168px; height: 168px; display: block; image-rendering: pixelated; }
.bm-remote-link { font-size: 11.5px; line-height: 16px; word-break: break-all; padding: 8px 10px; border-radius: 10px;
  background: var(--dsw-alias-bg-layer-1, #1d1d24); border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31);
  color: var(--dsw-alias-label-primary, #e8e8ec); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.bm-remote-hint { font-size: 11.5px; line-height: 16px; color: var(--dsw-alias-label-secondary, #9b9ba4); }
.bm-remote-input { width: 100%; min-height: 74px; resize: vertical; box-sizing: border-box; font: inherit; font-size: 12.5px;
  padding: 9px 10px; border-radius: 10px; border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31);
  background: var(--dsw-alias-bg-layer-1, #1d1d24); color: var(--dsw-alias-label-primary, #e8e8ec); }
.bm-remote-password-box { display: flex; flex-direction: column; gap: 7px; padding: 10px 12px; border-radius: 12px;
  border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31); background: var(--dsw-alias-bg-layer-1, #1d1d24); }
.bm-remote-password-input { min-height: auto; height: 34px; }
.bm-remote-password-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.bm-remote-result { font-size: 12px; color: var(--dsw-alias-label-secondary, #9b9ba4); }
.bm-remote-error { font-size: 12px; color: #dc2626; line-height: 17px; white-space: pre-wrap; }
.bm-remote-busy { font-size: 12px; color: var(--dsw-alias-brand-primary, #4d6bfe); }
.bm-remote-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 16px 14px;
  border-top: 0.5px solid var(--dsw-alias-border-l2, #2a2a31); background: var(--dsw-alias-bg-layer-1, #1d1d24); }
.bm-remote-btn { appearance: none; border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31); background: var(--dsw-alias-card-fill, #17171c);
  color: var(--dsw-alias-label-primary, #e8e8ec); font-size: 12.5px; padding: 6px 12px; border-radius: 9px; cursor: pointer; }
.bm-remote-btn:hover { background: var(--dsw-alias-interactive-bg-hover, #26262f); }
.bm-remote-btn[data-primary='true'] { background: #4d6bfe; border-color: transparent; color: #fff; font-weight: 600; }
.bm-remote-btn[data-danger='true'] { color: #dc2626; }
.bm-remote-btn:disabled { opacity: 0.5; cursor: default; }
.bm-remote-toast { font-size: 11.5px; color: #16a34a; margin-left: auto; }
.bm-remote-empty { padding: 24px 8px; text-align: center; font-size: 12.5px; color: var(--dsw-alias-label-secondary, #9b9ba4); }
.bm-remote-setup { display: flex; flex-direction: column; gap: 12px; padding: 4px 0; }
.bm-remote-setup-title { font-size: 13.5px; font-weight: 600; color: var(--dsw-alias-label-primary, #e8e8ec); }
.bm-remote-setup-desc { font-size: 12px; line-height: 17px; color: var(--dsw-alias-label-secondary, #9b9ba4); }
.bm-remote-source-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.bm-remote-source-card { appearance: none; text-align: left; display: flex; flex-direction: column; gap: 4px; padding: 11px 12px;
  border-radius: 10px; border: 1px solid var(--dsw-alias-border-l2, #2a2a31); background: var(--dsw-alias-bg-layer-1, #1d1d24);
  cursor: pointer; color: var(--dsw-alias-label-primary, #e8e8ec); transition: border-color .15s, background .15s; }
.bm-remote-source-card:hover { background: var(--dsw-alias-interactive-bg-hover, #26262f); }
.bm-remote-source-card[data-selected='true'] { border-color: #4d6bfe; box-shadow: inset 0 0 0 1px #4d6bfe; }
.bm-remote-source-name { font-size: 13px; font-weight: 600; }
.bm-remote-source-sub { font-size: 11px; line-height: 15px; color: var(--dsw-alias-label-secondary, #9b9ba4); word-break: break-word; }
.bm-remote-setup-actions { display: flex; align-items: center; gap: 8px; margin-top: 2px; }
 .bm-remote-mode-wrap { display: flex; flex-direction: column; gap: 9px; }
 .bm-remote-mode-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
 .bm-remote-mode-card { appearance: none; text-align: left; display: flex; flex-direction: column; gap: 5px; padding: 12px 13px;
   border-radius: 11px; border: 1px solid var(--dsw-alias-border-l2, #2a2a31); background: var(--dsw-alias-bg-layer-1, #1d1d24);
   color: var(--dsw-alias-label-primary, #e8e8ec); cursor: pointer; transition: border-color .15s, background .15s; }
 .bm-remote-mode-card:hover { background: var(--dsw-alias-interactive-bg-hover, #26262f); }
 .bm-remote-mode-card[data-selected='true'] { border-color: #4d6bfe; box-shadow: inset 0 0 0 1px #4d6bfe; }
 .bm-remote-mode-card:disabled { opacity: 0.55; cursor: default; }
 .bm-remote-mode-head { display: flex; align-items: center; gap: 7px; }
 .bm-remote-mode-name { font-size: 13px; font-weight: 650; }
 .bm-remote-mode-badge { font-size: 10px; padding: 1px 7px; border-radius: 999px; background: #16a34a; color: #fff; }
 .bm-remote-mode-desc { font-size: 11px; line-height: 15px; color: var(--dsw-alias-label-secondary, #9b9ba4); }
 .bm-remote-e2e-box { display: flex; flex-direction: column; gap: 9px; padding: 11px 13px; border-radius: 12px;
   border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31); background: var(--dsw-alias-bg-layer-1, #1d1d24); }
 .bm-remote-e2e-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
 .bm-remote-e2e-toggle { appearance: none; display: inline-flex; align-items: center; gap: 6px; padding: 5px 11px;
   border-radius: 999px; border: 1px solid var(--dsw-alias-border-l2, #343440); background: transparent;
   color: var(--dsw-alias-label-primary, #e8e8ec); font-size: 11.5px; font-weight: 600; cursor: pointer; }
 .bm-remote-e2e-toggle[data-strict='true'] { border-color: #16a34a; background: rgba(22, 163, 74, 0.16); color: #22c55e; }
 .bm-remote-e2e-toggle:disabled { opacity: 0.55; cursor: default; }
 .bm-remote-e2e-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
 .bm-remote-head-right { display: flex; align-items: center; gap: 10px; }
 .bm-remote-switch-wrap { display: inline-flex; align-items: center; gap: 7px; font-size: 12px; color: var(--dsw-alias-label-secondary, #9b9ba4); user-select: none; }
 .bm-remote-switch { position: relative; width: 38px; height: 22px; border-radius: 999px; border: 0; padding: 0; cursor: pointer;
   background: var(--dsw-alias-border-l2, #32323d); transition: background .18s ease; flex: 0 0 auto; }
 .bm-remote-switch[data-checked='true'] { background: #22c55e; }
 .bm-remote-switch:disabled { opacity: 0.5; cursor: default; }
 .bm-remote-switch-thumb { position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%;
   background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.35); transition: transform .18s ease; }
 .bm-remote-switch[data-checked='true'] .bm-remote-switch-thumb { transform: translateX(16px); }
 .bm-remote-tabs { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; padding: 4px; border-radius: 12px;
   background: var(--dsw-alias-bg-layer-1, #191920); border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31); }
 .bm-remote-tab { appearance: none; border: 0; border-radius: 9px; padding: 8px 12px; font-size: 13px; font-weight: 600;
   background: transparent; color: var(--dsw-alias-label-secondary, #9b9ba4); cursor: pointer; transition: background .15s, color .15s; }
 .bm-remote-tab[data-active='true'] { background: #4d6bfe; color: #fff; }
 .bm-remote-tab:disabled { opacity: 0.55; cursor: default; }
 .bm-remote-explain { font-size: 12px; line-height: 1.65; color: var(--dsw-alias-label-secondary, #a2a2ad);
   padding: 10px 12px; border-radius: 10px; background: var(--dsw-alias-bg-layer-1, #191920);
   border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31); }
 .bm-remote-hub-bar { display: flex; align-items: center; justify-content: space-between; gap: 10px;
   padding: 10px 12px; border-radius: 10px; border: 1px solid rgba(34,197,94,.32);
   background: rgba(34,197,94,.08); }
 .bm-remote-hub-meta { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
 .bm-remote-hub-email { font-size: 12.5px; font-weight: 600; color: var(--dsw-alias-label-primary, #e7e7ea); word-break: break-all; }
 .bm-remote-hub-sub { font-size: 11.5px; color: var(--dsw-alias-label-secondary, #9b9ba4); line-height: 1.45; }
 .bm-remote-auth-wrap { display: flex; flex-direction: column; gap: 8px; }
 .bm-remote-auth-foot { display: flex; justify-content: flex-end; font-size: 11.5px; }
 .bm-remote-auth-foot a { color: #60a5fa; text-decoration: none; }
 .bm-remote-auth-foot a:hover { text-decoration: underline; }
 .bm-remote-status-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; background: #6b7280; }
 .bm-remote-status-dot[data-state='online'] { background: #22c55e; box-shadow: 0 0 0 3px rgba(34,197,94,.18); }
 .bm-remote-status-dot[data-state='starting'] { background: #f59e0b; }
 .bm-remote-addr-row { display: flex; align-items: center; gap: 8px; width: 100%; }
 .bm-remote-addr-row .bm-remote-link { flex: 1; min-width: 0; }
 .bm-remote-pw-inline { display: flex; gap: 8px; align-items: center; }
 .bm-remote-pw-inline .bm-remote-input { flex: 1; min-width: 0; }
 .bm-remote-actions-bar { display: flex; align-items: center; justify-content: flex-end; gap: 8px; width: 100%; }
 .bm-remote-named-box { display: flex; flex-direction: column; gap: 8px; padding: 11px 12px; border-radius: 12px;
   border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31); background: var(--dsw-alias-bg-layer-1, #1d1d24); }
 .bm-remote-named-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
 .bm-remote-named-input { width: 100%; flex: 0 0 auto; min-width: 0; min-height: 34px; height: 34px; resize: none; }
 .bm-remote-login-state { font-size: 11.5px; }
 .bm-remote-login-state[data-ok='true'] { color: #16a34a; }
 .bm-remote-login-state[data-ok='false'] { color: #d97706; }
 .bm-remote-cf-section { display: flex; flex-direction: column; gap: 8px; }
 .bm-remote-local-login { margin-top: 6px; padding-top: 10px; border-top: 0.5px dashed var(--dsw-alias-border-l2, #2a2a31); }
 .bm-remote-local-auth { padding-bottom: 10px; border-bottom: 1px solid var(--dsw-alias-border-l2, #2a2a31); }
 .bm-remote-login-url { font-size: 11.5px; line-height: 16px; word-break: break-all; padding: 8px 10px; border-radius: 10px;
   background: var(--dsw-alias-bg-layer-1, #1d1d24); border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31);
   color: var(--dsw-alias-label-primary, #e8e8ec); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; max-height: 90px; overflow: auto; }
    `

    const CSS = `
      .bm-switch { display: inline-flex; align-items: center; gap: 2px; padding: 2px; box-sizing: border-box;
        height: 38px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md);
        background: var(--dsw-alias-bg-layer-1); flex: none; }
      .bm-switch button { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-secondary);
        font: inherit; font-size: 12px; line-height: 16px; padding: 0 8px; height: 30px; border-radius: 6px; cursor: pointer;
        white-space: nowrap; }
      .bm-switch button[data-active='true'] { background: var(--dsw-alias-button-ghost-active-fill); color: var(--dsw-alias-label-primary);
        box-shadow: inset 0 0 0 0.5px var(--dsw-alias-button-ghost-active-border); }
      .bm-switch button:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-switch button[data-active='true']:hover { background: var(--dsw-alias-button-ghost-active-hover); }
      .bm-rail { appearance: none; width: 36px; height: 36px; padding: 0; display: inline-flex; align-items: center;
        justify-content: center; border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md);
        background: var(--dsw-alias-button-elevated-fill); color: var(--dsw-alias-label-primary); cursor: pointer; }
      .bm-rail:hover { background: var(--dsw-alias-button-floating-hover); }
      .bm-page { box-sizing: border-box; height: 100%; overflow: auto; padding: 40px 32px 64px;
        background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; }
      .bm-inner { max-width: 880px; margin: 0 auto; display: flex; flex-direction: column; gap: 22px; }
      .bm-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
      .bm-eyebrow { font-size: 12px; line-height: 16px; letter-spacing: 0.04em; text-transform: uppercase;
        color: var(--dsw-alias-label-tertiary); margin-bottom: 6px; }
      .bm-title { margin: 0; font-size: 26px; line-height: 34px; font-weight: 600; }
      .bm-sub { margin: 6px 0 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); max-width: 560px; }
      .bm-btn { appearance: none; font: inherit; font-size: 13px; line-height: 18px; height: 34px; padding: 0 14px;
        border-radius: var(--dsw-radius-md); border: 0.5px solid var(--dsw-alias-border-l3); cursor: pointer;
        background: var(--dsw-alias-button-elevated-fill); color: var(--dsw-alias-label-primary); }
      .bm-btn:hover { background: var(--dsw-alias-button-floating-hover); }
      .bm-btn.primary { background: var(--dsw-alias-button-primary-fill); color: var(--dsw-alias-label-primary-inverted); border-color: transparent; }
      .bm-btn.primary:hover { background: var(--dsw-alias-button-primary-hover); color: var(--dsw-alias-label-primary-inverted); }
      .bm-btn.danger { color: var(--dsw-alias-label-error); }
      .bm-btn:disabled { opacity: 0.55; cursor: default; }
      .bm-btn.small { height: 28px; padding: 0 10px; font-size: 12px; }
      .bm-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
      .bm-card { display: flex; flex-direction: column; gap: 10px; padding: 14px; box-sizing: border-box;
        border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg);
        background: var(--dsw-alias-card-fill); }
      .bm-card-top { display: flex; align-items: center; gap: 10px; }
      .bm-avatar { width: 36px; height: 36px; border-radius: 12px; display: inline-flex; align-items: center;
        justify-content: center; color: #fff; font-weight: 600; font-size: 15px; flex: none; }
      .bm-name { font-size: 14px; line-height: 20px; font-weight: 600; }
      .bm-role { font-size: 12px; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
      .bm-chip { margin-left: auto; font-size: 11px; line-height: 16px; padding: 1px 8px; border-radius: 999px;
        color: var(--dsw-alias-label-secondary); border: 0.5px solid var(--dsw-alias-border-l3); white-space: nowrap; }
      .bm-form-hint { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); }
      .bm-audit-verdict { margin-left: auto; font-size: 11px; line-height: 16px; padding: 1px 8px;
        border-radius: 999px; border: 0.5px solid var(--dsw-alias-border-l3);
        color: var(--dsw-alias-label-secondary); }
      .bm-audit-verdict[data-verdict='ready'] { color: var(--dsw-alias-state-success, #1a7f37);
        border-color: currentColor; }
      .bm-audit-verdict[data-verdict='thin'] { color: var(--dsw-alias-state-warning, #9a6700);
        border-color: currentColor; }
      .bm-audit-verdict[data-verdict='vague'] { color: var(--dsw-alias-state-error, #cf222e);
        border-color: currentColor; }
      .bm-audit-parts { display: flex; flex-wrap: wrap; gap: 4px; margin: 4px 0 8px; }
      .bm-audit-issues { margin: 0; padding-left: 18px; font-size: 12px; line-height: 18px;
        color: var(--dsw-alias-label-secondary); }
      .bm-audit-issues li[data-level='error'] { color: var(--dsw-alias-state-error, #cf222e); }
      .bm-audit-issues li[data-level='warning'] { color: var(--dsw-alias-state-warning, #9a6700); }
      .bm-advanced { border: 0.5px solid var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-md);
        padding: 8px 10px; display: flex; flex-direction: column; gap: 8px; }
      .bm-advanced > summary { cursor: pointer; font-size: 12px; line-height: 18px; font-weight: 600;
        color: var(--dsw-alias-label-secondary); }
      .bm-advanced[open] > summary { margin-bottom: 2px; }
      .bm-dir { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-desc { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary);
        display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; min-height: 18px; }
      .bm-card-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: auto; }
      .bm-empty { border: 0.5px dashed var(--dsw-alias-border-l3); border-radius: var(--dsw-radius-lg);
        padding: 28px 20px; text-align: center; background: var(--dsw-alias-bg-layer-1); }
      .bm-empty h2 { margin: 0 0 6px; font-size: 16px; line-height: 24px; }
      .bm-empty p { margin: 0 auto 14px; font-size: 13px; line-height: 20px; max-width: 480px;
        color: var(--dsw-alias-label-secondary); }
      .bm-form { border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg);
        background: var(--dsw-alias-card-fill); padding: 18px; display: flex; flex-direction: column; gap: 14px; }
      .bm-form h2 { margin: 0; font-size: 16px; line-height: 24px; }
      .bm-label { display: flex; flex-direction: column; gap: 6px; font-size: 12px; line-height: 16px;
        color: var(--dsw-alias-label-secondary); }
      .bm-input, .bm-area { font: inherit; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-primary);
        background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l3);
        border-radius: var(--dsw-radius-md); padding: 8px 10px; box-sizing: border-box; width: 100%; }
      .bm-input:focus, .bm-area:focus { outline: none; border-color: var(--dsw-alias-border-selected); }
      .bm-area { resize: vertical; min-height: 84px; }
      .bm-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
      .bm-swatches { display: flex; gap: 8px; flex-wrap: wrap; }
      .bm-swatch { width: 24px; height: 24px; border-radius: 8px; border: 2px solid transparent; cursor: pointer; padding: 0; }
      .bm-swatch[data-active='true'] { border-color: var(--dsw-alias-label-primary); }
      .bm-form-actions { display: flex; justify-content: flex-end; gap: 8px; }
      .bm-model-box { display: flex; flex-direction: column; gap: 10px; padding: 12px; border-radius: var(--dsw-radius-md);
        border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); }
      .bm-model-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
      .bm-model-title { font-size: 12px; line-height: 16px; color: var(--dsw-alias-label-secondary); }
      .bm-seg { display: inline-flex; gap: 2px; padding: 2px; border-radius: 7px; background: var(--dsw-alias-bg-layer-2);
        border: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-seg button { appearance: none; border: 0; background: transparent; font: inherit; font-size: 11px; line-height: 16px;
        padding: 2px 9px; border-radius: 5px; color: var(--dsw-alias-label-secondary); cursor: pointer; }
      .bm-seg button[data-active='true'] { background: var(--dsw-alias-button-ghost-active-fill); color: var(--dsw-alias-label-primary); }
      .bm-model-head .bm-btn { margin-left: auto; }
      .bm-model-hint { font-size: 11px; line-height: 17px; color: var(--dsw-alias-label-tertiary); }
      .bm-model-now { font-size: 11px; line-height: 17px; color: var(--dsw-alias-label-secondary); }
      .bm-model-empty { font-size: 12px; line-height: 20px; color: var(--dsw-alias-label-tertiary); }
      .bm-model-caps { display: flex; gap: 6px; flex-wrap: wrap; }
      .bm-cap { font-size: 10.5px; line-height: 16px; padding: 1px 7px; border-radius: 999px;
        border: 0.5px solid var(--dsw-alias-border-l3); color: var(--dsw-alias-label-tertiary); white-space: nowrap; }
      .bm-cap[data-state='yes'] { color: var(--dsw-alias-label-success, #2f9e6e); border-color: color-mix(in srgb, #2f9e6e 45%, transparent); }
      .bm-cap[data-state='no'] { color: var(--dsw-alias-label-tertiary); }
      .bm-model-pill { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        font-size: 10.5px; line-height: 16px; padding: 1px 8px; border-radius: 999px;
        color: var(--dsw-alias-label-tertiary); border: 0.5px solid var(--dsw-alias-border-l3); }
      .bm-error { font-size: 12px; line-height: 18px; padding: 8px 10px; border-radius: var(--dsw-radius-md);
        color: var(--dsw-alias-label-error); background: var(--dsw-alias-bg-layer-1);
        border: 0.5px solid var(--dsw-alias-border-l3); }
      .bm-ok { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
      .bm-brief { border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg);
        background: var(--dsw-alias-bg-layer-1); padding: 16px; display: flex; flex-direction: column; gap: 10px; }
      .bm-brief h2 { margin: 0; font-size: 14px; line-height: 20px; }
      .bm-brief p { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
      .bm-picks { display: flex; flex-wrap: wrap; gap: 8px; }
      .bm-pick { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; line-height: 16px;
        padding: 4px 10px; border-radius: 999px; border: 0.5px solid var(--dsw-alias-border-l3);
        color: var(--dsw-alias-label-secondary); cursor: pointer; user-select: none; }
      .bm-pick[data-on='true'] { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-selected);
        background: var(--dsw-alias-button-ghost-active-fill); }


      .bm-section { display: flex; align-items: center; justify-content: space-between; gap: 6px;
        padding: 10px 6px 4px; font-size: 10px; line-height: 14px; letter-spacing: 0.04em;
        text-transform: uppercase; color: var(--dsw-alias-label-tertiary); }
      .bm-section-add { appearance: none; border: 0; background: transparent; font: inherit; font-size: 10px;
        color: var(--dsw-alias-label-tertiary); cursor: pointer; padding: 0 4px; }
      .bm-section-add:hover { color: var(--dsw-alias-label-primary); }
      .bm-frow { appearance: none; border: 0; background: transparent; font: inherit; width: 100%; box-sizing: border-box;
        display: flex; align-items: center; gap: 9px; padding: 7px 6px; border-radius: var(--dsw-radius-md);
        color: var(--dsw-alias-label-primary); cursor: pointer; text-align: left; }
      .bm-frow:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-frow[data-active='true'] { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-frow-text { display: flex; flex-direction: column; gap: 1px; min-width: 0; flex: 1; }
      .bm-frow-top { display: flex; align-items: baseline; gap: 6px; min-width: 0; }
      .bm-frow-name { font-size: 12px; line-height: 16px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-frow-time { margin-left: auto; font-size: 10px; line-height: 14px; color: var(--dsw-alias-label-tertiary); }
      .bm-frow-preview { font-size: 11px; line-height: 15px; color: var(--dsw-alias-label-tertiary);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-unread { width: 6px; height: 6px; border-radius: 50%; flex: none; background: var(--dsw-alias-brand-primary); }
      .bm-msg-name { font-size: 10px; line-height: 14px; font-weight: 600; color: var(--dsw-alias-label-tertiary); margin-bottom: 3px; }
      .bm-page-split { display: flex; height: 100%; padding: 0; overflow: hidden; }
      /* 中/右两栏顶到窗口最上方（不再整体下移），窗口顶部留白只在左栏内部消化，
         并让左栏从最顶部就铺满侧栏底色，消除顶部与左侧分区块的色差。 */
      .bm-page-split > .bm-pane { padding-top: calc(var(--dsh-frame-top-clearance, 0px) + 10px); }
      .bm-pane { width: 296px; flex: none; box-sizing: border-box; display: flex; flex-direction: column;
        border-right: 0.5px solid var(--dsw-alias-border-l2); padding: 12px 8px; gap: 6px; overflow: hidden; }
      .bm-pane-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 4px 6px 6px; }
      .bm-pane-title { font-size: 13px; line-height: 18px; font-weight: 600; }
      .bm-search { font: inherit; font-size: 12px; line-height: 18px; box-sizing: border-box; width: 100%;
        padding: 6px 9px; color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1);
        border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-md); }
      .bm-search:focus { outline: none; border-color: var(--dsw-alias-border-selected); }
      .bm-groups { flex: 1; overflow: auto; display: flex; flex-direction: column; gap: 1px; }
      .bm-group { display: flex; flex-direction: column; }
      .bm-grow { appearance: none; border: 0; background: transparent; font: inherit; width: 100%; box-sizing: border-box;
        display: flex; align-items: center; gap: 8px; height: 34px; padding: 0 6px; border-radius: var(--dsw-radius-md);
        color: var(--dsw-alias-label-primary); cursor: pointer; text-align: left; }
      .bm-grow:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-grow[data-active='true'] { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-avatar-sm { width: 22px; height: 22px; border-radius: 7px; font-size: 10px; }
      .bm-group-avatar { position: relative; display: inline-block; flex: none; vertical-align: middle; }
      .bm-group-avatar-item { position: absolute; display: block; line-height: 0; overflow: hidden; box-sizing: border-box;
        background: transparent; }
      .bm-group-avatar-item-av { border-radius: inherit !important; }
      .bm-avatar-lg { width: 40px; height: 40px; border-radius: 13px; font-size: 16px; }
      .bm-grow-text { display: flex; flex-direction: column; min-width: 0; flex: 1; }
      .bm-grow-name { font-size: 12px; line-height: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-grow-role { font-size: 11px; line-height: 14px; color: var(--dsw-alias-label-tertiary);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-grow-count { margin-left: auto; font-size: 10px; line-height: 16px; min-width: 18px; text-align: center;
        border-radius: 999px; color: var(--dsw-alias-label-tertiary); background: var(--dsw-alias-bg-layer-1); }
      .bm-gsessions { display: flex; flex-direction: column; gap: 1px; padding: 1px 0 4px 28px; }
      .bm-srow { appearance: none; border: 0; background: transparent; font: inherit; display: flex; align-items: center;
        gap: 7px; height: 28px; padding: 0 6px; width: 100%; border-radius: var(--dsw-radius-md); cursor: pointer;
        color: var(--dsw-alias-label-secondary); text-align: left; }
      .bm-srow:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .bm-srow[data-primary='true'] { color: var(--dsw-alias-label-primary); }
      .bm-srow-dot { width: 5px; height: 5px; border-radius: 50%; flex: none; background: var(--dsw-alias-label-tertiary); opacity: 0.5; }
      .bm-srow-dot[data-running='true'] { background: var(--dsw-alias-brand-primary); opacity: 1; }
      .bm-srow-title { font-size: 12px; line-height: 16px; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-srow-time { font-size: 10px; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
      .bm-srow-wrap { position: relative; }
      .bm-srow-wrap[data-active='true'] .bm-srow { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-srow-tag { font-size: 9px; line-height: 14px; padding: 0 4px; border-radius: 999px;
        color: var(--dsw-alias-label-tertiary); background: var(--dsw-alias-bg-layer-1); flex: none; }
      .bm-srow-ops { display: none; position: absolute; right: 4px; top: 0; height: 28px; align-items: center; gap: 2px;
        padding-left: 12px; background: linear-gradient(90deg, transparent, var(--dsw-alias-bg-layer-0) 30%); }
      .bm-srow-wrap:hover .bm-srow-ops, .bm-srow-wrap[data-active='true'] .bm-srow-ops { display: flex; }
      .bm-srow-op { appearance: none; border: 0; background: transparent; font: inherit; font-size: 10px; line-height: 16px;
        padding: 0 5px; height: 18px; border-radius: var(--dsw-radius-sm); cursor: pointer;
        color: var(--dsw-alias-label-tertiary); }
      .bm-srow-op:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .bm-srow-op.danger:hover { color: var(--dsw-alias-danger, #e5484d); }
      .bm-srow-confirm { display: flex; align-items: center; gap: 4px; padding: 2px 4px; font-size: 10px;
        color: var(--dsw-alias-label-secondary); flex-wrap: wrap; }
      .bm-block-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .bm-chat-hint { font-size: 11px; margin: 2px 0 6px; }
      .bm-archives { margin-top: 10px; }
      .bm-archives h4 { margin: 0 0 4px; font-size: 11px; color: var(--dsw-alias-label-tertiary); font-weight: 500; }
      .bm-archive-row { cursor: default; opacity: 0.8; }
      .bm-pane-foot { border-top: 0.5px solid var(--dsw-alias-border-l2); padding-top: 8px; display: flex; }
      .bm-pane-empty { padding: 12px 8px; }
      /* Bot sidebar collapse: a 56px rail keeps every Bot one click away. */
      .bm-pane { transition: width 180ms var(--ds-ease-in-out, ease), padding 180ms var(--ds-ease-in-out, ease); }
      .bm-pane[data-collapsed='true'] { width: 56px; padding: 10px 6px; gap: 8px; align-items: center; }
      .bm-pane[data-collapsed='true'] .bm-pane-head { justify-content: center; width: 100%; padding: 2px 0; }
      .bm-pane-actions { display: flex; align-items: center; gap: 4px; flex: none; }
      .bm-pane-collapse { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-tertiary);
        width: 24px; height: 24px; padding: 0; display: inline-flex; align-items: center; justify-content: center;
        border-radius: var(--dsw-radius-sm, 6px); cursor: pointer; flex: none; }
      .bm-pane-collapse:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .bm-pane-rail { flex: 1; min-height: 0; width: 100%; display: flex; flex-direction: column; align-items: center;
        gap: 4px; overflow-y: auto; overflow-x: hidden; padding: 2px 0; scrollbar-width: none; }
      .bm-pane-rail::-webkit-scrollbar { width: 0; }
      .bm-pane-rail-btn { appearance: none; border: 0; background: transparent; padding: 3px; width: 38px; height: 38px;
        display: inline-flex; align-items: center; justify-content: center; border-radius: 10px; cursor: pointer;
        color: var(--dsw-alias-label-secondary); position: relative; flex: none; }
      .bm-pane-rail-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .bm-pane-rail-btn[data-active='true'] { background: var(--dsw-alias-button-ghost-active-fill); }
      .bm-pane-rail-btn[data-active='true']::after { content: ''; position: absolute; left: -3px; top: 10px; bottom: 10px;
        width: 2px; border-radius: 2px; background: var(--dsw-alias-brand-primary); }
      .bm-pane-rail-dot { position: absolute; right: 3px; bottom: 3px; width: 7px; height: 7px; border-radius: 50%;
        background: var(--dsw-alias-brand-primary); border: 1.5px solid var(--dsw-alias-bg-base); }
      .bm-pane-rail-sep { width: 24px; height: 1px; background: var(--dsw-alias-border-l2); margin: 2px 0; flex: none; }
      .bm-pane-rail-foot { width: 100%; display: flex; flex-direction: column; align-items: center; gap: 2px;
        border-top: 0.5px solid var(--dsw-alias-border-l2); padding-top: 6px; flex: none; }
      .bm-pane-rail-empty { font-size: 11px; color: var(--dsw-alias-label-tertiary); padding: 4px 0; }
      /* Standalone page: no shell chrome. The narrow-screen drawer keeps its own
         overlay so it can never strand an inert page behind a hidden column. */
      html[data-bm-page='standalone'] [data-shell-leading] { display: none !important; }
      html[data-bm-page='standalone'] [data-slot='root'] > div:not([data-sidebar-drawer]) > [class*='sidebarCol'],
      html[data-bm-page='standalone'] [data-slot='root'] > div:not([data-sidebar-drawer]) > [class*='handle'][data-side='sidebar'] { display: none !important; }
      html[data-bm-page='standalone'] [data-slot='root'] > div:not([data-sidebar-drawer]):has(> [class*='sidebarCol']) {
        grid-template-columns: 0 minmax(0px, 1fr) minmax(0px, 0px) !important; }
      /* The drawer band exists only for the opener this page hides. */
      html[data-bm-page='standalone'] [data-slot='root'] > div[data-sidebar-drawer] [data-global-panel] { padding-top: 0 !important; }
      .bm-detail-col { flex: 1; min-width: 0; overflow: auto; padding: 28px 32px 48px; }
      .bm-detail { max-width: 720px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px; }
      .bm-dhead { display: flex; align-items: center; gap: 12px; }
      .bm-dhead-text { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
      .bm-name-lg { font-size: 18px; line-height: 24px; }
      .bm-dactions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
      .bm-confirm { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
      .bm-block { display: flex; flex-direction: column; gap: 6px; border-top: 0.5px solid var(--dsw-alias-border-l2); padding-top: 14px; }
      .bm-block h3 { margin: 0; font-size: 12px; line-height: 16px; font-weight: 600; color: var(--dsw-alias-label-tertiary);
        text-transform: uppercase; letter-spacing: 0.03em; }
      .bm-block p { margin: 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-secondary); }
      .bm-slist { display: flex; flex-direction: column; gap: 2px; }
      .bm-muted { color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; }
      .bm-detail-empty { max-width: 520px; margin: 48px auto; }

      .bm-chat { flex: 1; min-width: 0; display: flex; flex-direction: column; height: 100%; }
      .bm-chat-head { display: flex; align-items: center; gap: 10px; padding: 10px 16px;
        border-bottom: 0.5px solid var(--dsw-alias-border-l2); flex: none; }
      .bm-chat-title { display: flex; flex-direction: column; min-width: 0; }
      .bm-chat-title .bm-name { font-size: 13px; line-height: 18px; }
      .bm-chat-title .bm-role { font-size: 11px; line-height: 15px; }
      .bm-chat-status { margin-left: auto; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
      .bm-chat-status[data-running='true'] { color: var(--dsw-alias-brand-primary); }
      .bm-log { flex: 1; overflow: auto; padding: 16px 18px; display: flex; flex-direction: column; gap: 10px; }
      .bm-msg { max-width: 78%; font-size: 13px; line-height: 20px; white-space: pre-wrap; word-break: break-word;
        padding: 8px 11px; border-radius: var(--dsw-radius-md); }
      .bm-msg-user { align-self: flex-end; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
        border: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-msg-bot { align-self: flex-start; background: var(--dsw-alias-card-fill); color: var(--dsw-alias-label-primary);
        border: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-msg-live { opacity: 0.85; }
      .bm-toolrow { align-self: flex-start; font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary);
        padding: 2px 6px; border-radius: 6px; background: var(--dsw-alias-bg-layer-1); }
      .bm-toolrow[data-error='true'] { color: var(--dsw-alias-label-error); }
      .bm-live-dot { display: inline-block; width: 6px; height: 6px; border-radius: 50%; margin-right: 6px;
        background: var(--dsw-alias-brand-primary); animation: bm-pulse 1.2s ease-in-out infinite; }
      @keyframes bm-pulse { 0%,100% { opacity: 0.25 } 50% { opacity: 1 } }
      .bm-log { gap: 18px; padding: 18px 22px 28px; }
      .bm-msg { max-width: 74%; font-size: 13.5px; line-height: 21px; white-space: pre-wrap; word-break: break-word;
        padding: 9px 12px; border-radius: 10px; }
      .bm-msg-user { align-self: flex-end; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
        border: 0.5px solid var(--dsw-alias-border-l2); border-bottom-right-radius: 4px; }
      .bm-turn { display: flex; flex-direction: column; gap: 6px; max-width: 880px; width: 100%; align-self: flex-start; }
      .bm-turn-who { display: flex; align-items: center; gap: 7px; }
      .bm-turn-name { font-size: 11.5px; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
      .bm-avatar-xs { width: 18px; height: 18px; font-size: 9px; border-radius: 5px; }
      .bm-turn-body { display: flex; flex-direction: column; gap: 8px; min-width: 0; }
      .bm-assistant-text { font-size: 13.5px; line-height: 22px; color: var(--dsw-alias-label-primary); word-break: break-word; }
      .bm-md { min-width: 0; }
      .bm-md-p { margin: 0 0 9px; white-space: pre-wrap; }
      .bm-md > :last-child { margin-bottom: 0; }
      .bm-md-heading { margin: 14px 0 6px; font-size: 14px; line-height: 20px; font-weight: 600; }
      .bm-md-list { margin: 0 0 9px; padding-left: 20px; }
      .bm-md-list li { margin: 2px 0; }
      .bm-md-quote { margin: 0 0 9px; padding: 2px 0 2px 10px; border-left: 2px solid var(--dsw-alias-border-l2);
        color: var(--dsw-alias-label-secondary); white-space: pre-wrap; }
      .bm-md a { color: var(--dsw-alias-brand-primary); text-decoration: none; }
      .bm-md a:hover { text-decoration: underline; }
      .bm-inline-code { font-family: var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace); font-size: 12px;
        padding: 1px 5px; border-radius: 5px; background: var(--dsw-alias-bg-layer-1);
        border: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-code { margin: 8px 0; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 8px; overflow: hidden;
        background: var(--dsw-alias-bg-layer-1); }
      .bm-code-head { display: flex; align-items: center; justify-content: space-between; padding: 4px 10px;
        border-bottom: 0.5px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-tertiary); font-size: 10.5px; }
      .bm-code-lang { text-transform: lowercase; letter-spacing: 0.02em; }
      .bm-code-copy { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-tertiary);
        font: inherit; cursor: pointer; padding: 1px 4px; border-radius: 4px; }
      .bm-code-copy:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); }
      .bm-code pre { margin: 0; padding: 10px 12px; overflow: auto; max-height: 420px; }
      .bm-code code { font-family: var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
        font-size: 12px; line-height: 18px; white-space: pre; color: var(--dsw-alias-label-primary); }
      .bm-cursor { display: inline-block; width: 7px; height: 15px; margin-left: 2px; vertical-align: -2px;
        border-radius: 1px; background: var(--dsw-alias-label-secondary); animation: bm-blink 1s step-end infinite; }
      @keyframes bm-blink { 0%,100% { opacity: 1 } 50% { opacity: 0 } }
      .bm-reason { border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 8px; overflow: hidden;
        background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 55%, transparent); max-width: 880px; }
      .bm-reason-head { display: flex; align-items: center; gap: 7px; width: 100%; padding: 5px 9px; border: 0;
        background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11.5px;
        line-height: 17px; cursor: pointer; text-align: left; }
      .bm-reason-icon { display: inline-flex; color: var(--dsw-alias-label-tertiary); flex: none; }
      .bm-reason-icon[data-running='true'] { color: var(--dsw-alias-brand-primary); animation: bm-pulse 1.2s ease-in-out infinite; }
      .bm-reason-title { flex: none; color: var(--dsw-alias-label-secondary); }
      .bm-reason-summary { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        color: var(--dsw-alias-label-tertiary); }
      .bm-reason-summary[data-shimmer='true'] { background: linear-gradient(90deg,
        var(--dsw-alias-label-tertiary) 0%, var(--dsw-alias-label-primary) 40%, var(--dsw-alias-label-tertiary) 80%);
        background-size: 220% 100%; -webkit-background-clip: text; background-clip: text; color: transparent;
        animation: bm-shimmer 1.8s linear infinite; }
      @keyframes bm-shimmer { from { background-position: 120% 0 } to { background-position: -120% 0 } }
      .bm-reason-body { border-top: 0.5px solid var(--dsw-alias-border-l1); padding: 9px 12px;
        color: var(--dsw-alias-label-secondary); font-size: 12.5px; line-height: 20px; max-height: 320px; overflow: auto; }
      .bm-reason-body .bm-md-p { white-space: pre-wrap; }
      .bm-tool { border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 8px; overflow: hidden;
        background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 45%, transparent); max-width: 880px; }
      .bm-tool-head { display: flex; align-items: center; gap: 8px; width: 100%; padding: 5px 9px; border: 0;
        background: transparent; color: var(--dsw-alias-label-secondary); font: inherit; font-size: 11.5px;
        line-height: 17px; text-align: left; cursor: default; }
      .bm-tool-head[aria-expanded] { cursor: pointer; }
      .bm-tool-icon { display: inline-flex; color: var(--dsw-alias-label-tertiary); flex: none; }
      .bm-tool-name { flex: none; font-family: var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
        font-size: 11px; color: var(--dsw-alias-label-primary); }
      .bm-tool-summary { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
        color: var(--dsw-alias-label-tertiary); font-family: var(--dsw-font-mono, ui-monospace, monospace);
        font-size: 10.5px; }
      .bm-tool-state { flex: none; font-size: 10px; color: var(--dsw-alias-label-tertiary); }
      .bm-tool[data-state='error'] { border-color: color-mix(in srgb, var(--dsw-alias-label-error) 35%, transparent); }
      .bm-tool[data-state='error'] .bm-tool-state { color: var(--dsw-alias-label-error); }
      .bm-tool[data-state='running'] .bm-tool-icon { color: var(--dsw-alias-brand-primary); }
      .bm-tool-chevron { flex: none; display: inline-block; transform: rotate(0deg); transition: transform .14s ease;
        opacity: 0.55; font-size: 13px; line-height: 1; }
      .bm-tool-chevron[data-open='true'] { transform: rotate(90deg); }
      .bm-tool-body { border-top: 0.5px solid var(--dsw-alias-border-l1); padding: 8px 10px;
        display: flex; flex-direction: column; gap: 8px; background: var(--dsw-alias-bg-layer-1); }
      .bm-tool-label { font-size: 9.5px; line-height: 14px; letter-spacing: 0.04em; text-transform: uppercase;
        color: var(--dsw-alias-label-tertiary); margin-bottom: 3px; }
      .bm-tool-body pre { margin: 0; font-family: var(--dsw-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
        font-size: 11px; line-height: 17px; white-space: pre-wrap; word-break: break-word; max-height: 300px;
        overflow: auto; color: var(--dsw-alias-label-secondary); }
      .bm-tool-empty { font-size: 11px; color: var(--dsw-alias-label-tertiary); }
      .bm-spin { display: inline-block; width: 11px; height: 11px; border-radius: 50%; flex: none;
        border: 1.5px solid color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, transparent);
        border-top-color: var(--dsw-alias-brand-primary); animation: bm-spin .7s linear infinite; }
      @keyframes bm-spin { to { transform: rotate(360deg) } }
      .bm-tail { display: flex; align-items: center; gap: 8px; font-size: 12px; line-height: 18px;
        color: var(--dsw-alias-label-tertiary); padding: 2px 1px; }
      .bm-tail-text { animation: bm-pulse 1.6s ease-in-out infinite; }
      .bm-turn-error { max-width: 880px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-error);
        border: 0.5px solid color-mix(in srgb, var(--dsw-alias-label-error) 35%, transparent);
        background: color-mix(in srgb, var(--dsw-alias-label-error) 8%, transparent);
        border-radius: 8px; padding: 8px 10px; white-space: pre-wrap; }
      .bm-turn-notice { font-size: 11.5px; color: var(--dsw-alias-label-tertiary); }
      /* ---- Composer: official DSH card-style input (rounded, elevated) ---- */
      .bm-compose { flex: none; padding: 8px 12px 12px; display: flex; flex-direction: column; gap: 12px;
        background: var(--dsw-specific-input-major, var(--dsw-alias-bg-layer-1));
        border-radius: var(--dsw-radius-panel, 16px);
        box-shadow: var(--dsw-elevation-soft, 0 1px 3px rgba(0,0,0,0.06));
        border: 0.5px solid var(--dsw-alias-border-l2); position: relative; margin: 0 12px 12px; }
      .bm-compose-row { display: flex; gap: 12px; align-items: center; justify-content: space-between; width: 100%; }
      .bm-compose-left { display: flex; align-items: center; gap: 12px; }
      .bm-compose-right { display: flex; align-items: center; gap: 12px; margin-left: auto; }
      .bm-compose textarea { width: 100%; flex: 1 1 auto; resize: none; min-height: 24px; max-height: 120px;
        font: inherit; font-size: 14px;
        line-height: 24px; padding: 0; margin: 0; box-sizing: border-box; color: var(--dsw-alias-label-primary);
        background: transparent; border: none; outline: none; display: block;
        caret-color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary));
        overflow-y: auto; }
      .bm-compose textarea::placeholder { color: var(--dsw-alias-label-caption); }
      .bm-compose textarea:focus { outline: none; border: none; }
      .bm-compose-scroll { display: block; width: 100%; min-width: 0; }
      /* Clicking anywhere in the text row focuses the draft, like the official card. */
      .bm-compose-scroll, .bm-compose-card { cursor: text; }
      .bm-compose-card { display: flex; flex-direction: column; gap: 12px; }
      .bm-compose-row, .bm-compose-row * { cursor: default; }
      .bm-attach-btn { flex: none; width: 28px; height: 28px; padding: 0; border: none;
        border-radius: 999px; background: var(--dsw-specific-selector, var(--dsw-alias-bg-layer-2));
        color: var(--dsw-alias-label-primary); display: grid; place-items: center; cursor: pointer;
        font-size: 18px; line-height: 1; }
      .bm-attach-btn:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover-solid, var(--dsw-alias-bg-layer-3)); }
      .bm-attach-btn:disabled { opacity: 0.5; cursor: default; }
      .bm-send-btn { flex: none; width: 34px; height: 34px; padding: 0; border: none;
        border-radius: 999px; background: var(--dsw-alias-button-info-fill, #3964FE);
        color: var(--dsw-alias-label-on-color, #fff); display: grid; place-items: center; cursor: pointer;
        transition: background-color 100ms ease; transform: translateY(-2px); }
      .bm-send-btn:hover:not(:disabled) { background: var(--dsw-alias-button-info-hover, #5178FF); }
      .bm-send-btn:disabled { opacity: 0.4; cursor: default; }
      .bm-send-btn svg { width: 16px; height: 16px; }
      .bm-stop-btn { flex: none; width: 34px; height: 34px; padding: 0; border: none;
        border-radius: 999px; background: var(--dsw-alias-button-elevated-fill, var(--dsw-alias-bg-layer-2));
        color: var(--dsw-alias-label-primary); display: grid; place-items: center; cursor: pointer;
        font-size: 16px; line-height: 1; transform: translateY(-2px); }
      .bm-stop-btn:hover { background: var(--dsw-alias-button-floating-hover, var(--dsw-alias-bg-layer-3)); }
      .bm-mention-btn { flex: none; width: 28px; height: 28px; padding: 0; border: none;
        border-radius: 999px; background: var(--dsw-specific-selector, var(--dsw-alias-bg-layer-2));
        color: var(--dsw-alias-label-primary); display: grid; place-items: center; cursor: pointer;
        font-weight: 700; font-size: 14px; line-height: 1; }
      .bm-mention-btn:hover { background: var(--dsw-alias-interactive-bg-hover-solid, var(--dsw-alias-bg-layer-3)); }
      .bm-attach-list { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
      .bm-attach-item { display: flex; align-items: center; gap: 7px; max-width: 240px; padding: 4px 6px 4px 4px;
        border-radius: 9px; background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-attach-thumb { appearance: none; border: 0; padding: 0; width: 34px; height: 34px; flex: none;
        border-radius: 6px; overflow: hidden; background: var(--dsw-alias-bg-layer-2); cursor: zoom-in; }
      .bm-attach-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
      .bm-attach-meta { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
      .bm-attach-name { font-size: 11px; line-height: 15px; color: var(--dsw-alias-label-secondary);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 132px; }
      .bm-attach-size { font-size: 10px; line-height: 13px; color: var(--dsw-alias-label-tertiary);
        font-variant-numeric: tabular-nums; }
      .bm-attach-remove { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-tertiary);
        font: inherit; font-size: 14px; line-height: 16px; cursor: pointer; padding: 0 2px; flex: none; }
      .bm-attach-remove:hover { color: var(--dsw-alias-label-error); }
      .bm-attach-tools { display: inline-flex; align-items: center; gap: 8px; }
      .bm-attach-count { font-size: 10.5px; line-height: 14px; color: var(--dsw-alias-label-tertiary);
        font-variant-numeric: tabular-nums; }
      .bm-compose[data-drag='true'] { outline: 1px dashed var(--dsw-alias-border-selected); outline-offset: 3px;
        border-radius: var(--dsw-radius-lg); }
      .bm-drop-hint { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
        font-size: 12px; color: var(--dsw-alias-brand-primary); pointer-events: none;
        background: color-mix(in srgb, var(--dsw-alias-bg-base) 72%, transparent); border-radius: inherit; }
      .bm-tool-chips { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 6px; }
      .bm-tool-chip { display: inline-flex; align-items: center; gap: 4px; padding: 1px 7px;
        font-size: 10.5px; line-height: 16px; color: var(--dsw-alias-label-secondary);
        border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 999px;
        background: var(--dsw-alias-bg-layer-1); }
      .bm-msg-badge { margin-left: 6px; font-size: 10.5px; opacity: 0.7; }

      .bm-chat-empty { margin: auto; text-align: center; color: var(--dsw-alias-label-tertiary); font-size: 12px; line-height: 18px; }
      .bm-chat-error { margin: 0 16px 8px; }
      .bm-chat-tabs { display: inline-flex; gap: 2px; padding: 2px; border-radius: var(--dsw-radius-md);
        background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-chat-tabs button { appearance: none; border: 0; background: transparent; font: inherit; font-size: 11px;
        line-height: 16px; padding: 2px 8px; border-radius: 5px; color: var(--dsw-alias-label-secondary); cursor: pointer; }
      .bm-chat-tabs button[data-active='true'] { background: var(--dsw-alias-button-ghost-active-fill); color: var(--dsw-alias-label-primary); }
      .bm-foot { border-top: 0.5px solid var(--dsw-alias-border-l2); padding-top: 14px; display: flex;
        align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
      .bm-foot span { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); max-width: 620px; }
      .bm-approvals { display: flex; flex-direction: column; gap: 6px; padding: 10px 16px 0; }
      .bm-approval { display: flex; gap: 10px; align-items: center; padding: 8px 10px; border-radius: var(--dsw-radius-md);
        border: 0.5px solid var(--dsw-alias-border-selected); background: var(--dsw-alias-bg-layer-1); }
      .bm-approval-text { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; font-size: 12px; }
      .bm-approval-name { font-weight: 600; }
      .bm-approval-tool { font-family: var(--dsw-alias-font-mono, monospace); font-size: 11px;
        padding: 0 5px; border-radius: 4px; background: var(--dsw-alias-bg-layer-2); }
      .bm-approval-reason { color: var(--dsw-alias-label-tertiary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 380px; }
      .bm-approval-actions { display: flex; gap: 4px; flex-wrap: wrap; justify-content: flex-end; }
      /* In-conversation human-interaction cards (approval / question / screen help) */
      .bm-interaction-cards { display: flex; flex-direction: column; gap: 8px; margin: 8px 0 4px; }
      .bm-interaction-item { border: 0.5px solid var(--dsw-alias-border-selected);
        border-radius: 10px; padding: 9px 11px; background: var(--dsw-alias-bg-layer-1);
        box-shadow: 0 2px 12px rgba(0,0,0,.1); }
      .bm-interaction-kind { font-size: 10px; line-height: 14px; font-weight: 600; letter-spacing: .04em;
        text-transform: uppercase; color: var(--dsw-alias-brand-primary); margin-bottom: 6px; }
      .bm-inline-approval { border: 0; background: transparent; padding: 0; box-shadow: none; }
      .bm-interaction-item .bm-qcard, .bm-interaction-item .bm-help-card { border: 0; padding: 0; box-shadow: none; }
      /* Password-vault card embedded in assistant text */
      .bm-vault-adjacent .bm-md { display: contents; }
      .bm-vault-card { border: 0.5px solid var(--dsw-alias-border-selected); border-radius: 10px;
        padding: 11px 13px; margin: 8px 0; background: var(--dsw-alias-bg-layer-1);
        box-shadow: 0 2px 14px rgba(0,0,0,.12); max-width: 440px; }
      .bm-vault-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
      .bm-vault-icon { font-size: 16px; line-height: 1; }
      .bm-vault-title { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); }
      .bm-vault-badge { margin-left: auto; font-size: 10px; line-height: 15px; padding: 1px 7px;
        border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-tertiary); }
      .bm-vault-body { display: flex; flex-direction: column; gap: 8px; }
      .bm-vault-desc { font-size: 11.5px; line-height: 17px; color: var(--dsw-alias-label-secondary); }
      .bm-vault-origin { display: flex; flex-direction: column; gap: 3px; }
      .bm-vault-origin code { font-family: var(--dsw-alias-font-mono, monospace); font-size: 11px;
        padding: 5px 7px; border-radius: 5px; background: var(--dsw-alias-bg-layer-2);
        color: var(--dsw-alias-label-primary); word-break: break-all; }
      .bm-vault-field { display: flex; flex-direction: column; gap: 3px; }
      .bm-vault-label { font-size: 10.5px; line-height: 14px; font-weight: 600;
        color: var(--dsw-alias-label-secondary); }
      .bm-vault-hint { font-size: 10px; line-height: 14px; color: var(--dsw-alias-label-tertiary); }
      .bm-vault-actions { display: flex; justify-content: flex-end; gap: 6px; margin-top: 2px; }
      .bm-vault-note { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
      .bm-vault-saved { font-size: 12px; line-height: 18px; color: #16a34a; font-weight: 600; }
      .bm-vault-card[data-state='saved'] { border-color: color-mix(in srgb, #16a34a 50%, transparent); }
      .bm-bot-group { display: flex; flex-direction: column; gap: 1px; padding-bottom: 4px; }
      .bm-group-title { font-size: 10px; line-height: 14px; font-weight: 600; letter-spacing: 0.04em; text-transform: uppercase;
        color: var(--dsw-alias-label-tertiary); padding: 6px 8px 2px; }
      .bm-block-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .bm-routine-list { display: flex; flex-direction: column; gap: 6px; }
      .bm-routine { display: flex; gap: 8px; align-items: flex-start; padding: 8px 10px; border-radius: var(--dsw-radius-md);
        border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); }
      .bm-routine-text { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2px; }
      .bm-routine-name { font-size: 12px; line-height: 16px; font-weight: 600;
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-routine-meta { font-size: 10px; line-height: 14px; color: var(--dsw-alias-label-tertiary); }
      .bm-routine-prompt { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary);
        overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
      .bm-routine-actions { display: flex; gap: 4px; flex-wrap: wrap; justify-content: flex-end; }
      .bm-routine-form { display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: var(--dsw-radius-md);
        border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); }
      .bm-room-alert { flex: none; display: flex; align-items: center; gap: 8px; margin: 10px 16px 0; padding: 8px 10px;
        border-radius: var(--dsw-radius-md); border: 0.5px solid var(--dsw-alias-border-selected);
        background: var(--dsw-alias-bg-layer-1); font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
      .bm-room-alert span { flex: 1; }
      .bm-needs-you { font-size: 10px; line-height: 16px; padding: 1px 7px; border-radius: 999px;
        background: var(--dsw-alias-label-error); color: #fff; }
      .bm-status-pill { font-size: 10.5px; line-height: 16px; padding: 1px 8px; border-radius: 999px;
        border: 0.5px solid var(--dsw-alias-border-l3); color: var(--dsw-alias-label-secondary); white-space: nowrap; }
      .bm-status-pill[data-kind='completed'] { color: #16a34a; border-color: color-mix(in srgb, #16a34a 50%, transparent); background: color-mix(in srgb, #16a34a 10%, transparent); font-weight: 600; }
      .bm-status-pill[data-kind='settled'] { color: #2f9e6e; border-color: color-mix(in srgb, #2f9e6e 45%, transparent); }
      .bm-status-pill[data-kind='stalled'], .bm-status-pill[data-kind='capped'] { color: #d97706; border-color: color-mix(in srgb, #d97706 45%, transparent); }
      .bm-status-pill[data-kind='waiting_user'] { color: #ea580c; border-color: color-mix(in srgb, #ea580c 45%, transparent); }
      .bm-status-pill[data-kind='running'] { color: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-border-selected); }
      .bm-taskboard { flex: none; display: flex; flex-direction: column; gap: 6px; padding: 8px 16px;
        border-bottom: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); }
      .bm-taskboard-title { font-size: 10.5px; line-height: 14px; font-weight: 600; color: var(--dsw-alias-label-tertiary);
        letter-spacing: 0.03em; text-transform: uppercase; }
      .bm-taskboard-list { display: flex; flex-wrap: wrap; gap: 6px; }
      .bm-task-chip { display: inline-flex; align-items: center; gap: 6px; font-size: 11px; line-height: 16px;
        padding: 2px 8px; border-radius: 6px; border: 0.5px solid var(--dsw-alias-border-l3); background: var(--dsw-alias-card-fill); }
      .bm-task-chip[data-status='in_progress'] { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 45%, transparent); }
      .bm-task-chip[data-status='completed'] { opacity: 0.72; border-color: color-mix(in srgb, #2f9e6e 40%, transparent); }
      .bm-task-paths { font-family: var(--dsw-font-mono, ui-monospace, monospace); font-size: 10px; color: var(--dsw-alias-label-tertiary); }
      .bm-msg-completion { align-self: stretch; max-width: 880px; border-radius: 10px; padding: 12px 14px;
        border: 1px solid color-mix(in srgb, #16a34a 45%, transparent);
        background: color-mix(in srgb, #16a34a 8%, var(--dsw-alias-card-fill)); display: flex; flex-direction: column; gap: 6px; }
      .bm-msg-completion-head { font-size: 12px; font-weight: 600; color: #16a34a; display: flex; align-items: center; gap: 6px; }
      .bm-msg-deliverables { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
      .bm-msg-system { align-self: stretch; max-width: 880px; border-radius: 8px; padding: 8px 12px; font-size: 12px; line-height: 18px;
        border: 0.5px solid color-mix(in srgb, #d97706 45%, transparent);
        background: color-mix(in srgb, #d97706 8%, var(--dsw-alias-bg-layer-1)); color: var(--dsw-alias-label-secondary); }
      .bm-ephemeral-zone { flex: none; display: flex; flex-direction: column; gap: 8px; padding: 10px 16px;
        border-top: 0.5px solid var(--dsw-alias-border-l2); background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 75%, transparent);
        max-height: 260px; overflow: auto; }
      .bm-ephemeral-title { font-size: 10.5px; line-height: 14px; font-weight: 600; letter-spacing: 0.03em;
        text-transform: uppercase; color: var(--dsw-alias-label-tertiary); display: flex; align-items: center; gap: 6px; }
      .bm-ephemeral-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 8px; }
      .bm-ephemeral-card { border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 9px; padding: 9px 11px;
        background: var(--dsw-alias-card-fill); display: flex; flex-direction: column; gap: 6px; min-width: 0; }
      .bm-ephemeral-card[data-state='waiting_approval'], .bm-ephemeral-card[data-state='waiting_question'] {
        border-color: color-mix(in srgb, #d97706 55%, transparent); }
      .bm-ephemeral-card[data-state='paused_error'] { border-color: color-mix(in srgb, var(--dsw-alias-label-error) 55%, transparent); }
      .bm-ephemeral-head { display: flex; align-items: center; gap: 7px; font-size: 12px; }
      .bm-ephemeral-badge { margin-left: auto; font-size: 10px; line-height: 15px; padding: 1px 6px; border-radius: 999px;
        background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); white-space: nowrap; }
      .bm-qcard { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; border-radius: var(--dsw-radius-md);
        border: 0.5px solid var(--dsw-alias-border-selected); background: var(--dsw-alias-bg-layer-1); }
      .bm-qitem { display: flex; flex-direction: column; gap: 5px; }
      .bm-qtitle { font-size: 12.5px; font-weight: 600; color: var(--dsw-alias-label-primary); }
      /* Rich Media Output Styles (Tables, Callouts, Details, Diff, Mermaid, Math, Artifacts, Cards) */
      .bm-table-wrap { overflow-x: auto; margin: 8px 0; border-radius: 8px; border: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-table { width: 100%; border-collapse: collapse; font-size: 12.5px; line-height: 18px; }
      .bm-table th, .bm-table td { padding: 7px 10px; border-bottom: 0.5px solid var(--dsw-alias-border-l2); text-align: left; }
      .bm-table th { background: var(--dsw-alias-bg-layer-1); font-weight: 600; color: var(--dsw-alias-label-primary); }
      .bm-table tr:last-child td { border-bottom: 0; }
      .bm-table tr:hover td { background: color-mix(in srgb, var(--dsw-alias-interactive-bg-hover) 55%, transparent); }
      .bm-callout { margin: 8px 0; padding: 9px 12px; border-radius: 8px; border-left: 3px solid var(--dsw-alias-brand-primary);
        background: color-mix(in srgb, var(--dsw-alias-brand-primary) 7%, var(--dsw-alias-bg-layer-1)); display: flex; flex-direction: column; gap: 4px; }
      .bm-callout[data-tone='tip'] { border-left-color: #16a34a; background: color-mix(in srgb, #16a34a 8%, var(--dsw-alias-bg-layer-1)); }
      .bm-callout[data-tone='important'] { border-left-color: #7c3aed; background: color-mix(in srgb, #7c3aed 8%, var(--dsw-alias-bg-layer-1)); }
      .bm-callout[data-tone='warning'] { border-left-color: #d97706; background: color-mix(in srgb, #d97706 9%, var(--dsw-alias-bg-layer-1)); }
      .bm-callout[data-tone='caution'] { border-left-color: #dc2626; background: color-mix(in srgb, #dc2626 9%, var(--dsw-alias-bg-layer-1)); }
      .bm-callout-head { font-size: 11px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: var(--dsw-alias-label-primary); }
      .bm-details { margin: 8px 0; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); overflow: hidden; }
      .bm-details > summary { padding: 7px 11px; cursor: pointer; font-size: 12.5px; font-weight: 600; color: var(--dsw-alias-label-secondary); user-select: none; }
      .bm-details > summary:hover { color: var(--dsw-alias-label-primary); }
      .bm-details-body { padding: 8px 12px 10px; border-top: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-diff-line { display: block; padding: 0 6px; margin: 0 -6px; }
      .bm-diff-line[data-diff='add'] { background: color-mix(in srgb, #16a34a 18%, transparent); color: #15803d; }
      .bm-diff-line[data-diff='del'] { background: color-mix(in srgb, #dc2626 18%, transparent); color: #b91c1c; }
      .bm-diff-line[data-diff='hunk'] { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent); color: var(--dsw-alias-brand-primary); }
      .bm-math-block { margin: 8px 0; padding: 10px 14px; border-radius: 8px; background: var(--dsw-alias-bg-layer-1);
        border: 0.5px solid var(--dsw-alias-border-l2); font-family: Georgia, Cambria, 'Times New Roman', serif;
        font-size: 14px; text-align: center; overflow-x: auto; color: var(--dsw-alias-label-primary); }
      .bm-math-inline { font-family: Georgia, Cambria, 'Times New Roman', serif; font-style: italic;
        padding: 0 4px; border-radius: 4px; background: color-mix(in srgb, var(--dsw-alias-bg-layer-1) 80%, transparent); }
      .bm-artifact { margin: 10px 0; border: 0.5px solid var(--dsw-alias-border-selected); border-radius: 10px;
        overflow: hidden; background: var(--dsw-alias-card-fill); }
      .bm-artifact-head { display: flex; align-items: center; gap: 8px; padding: 8px 12px;
        background: var(--dsw-alias-bg-layer-1); border-bottom: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-artifact-type { font-size: 10px; font-weight: 700; text-transform: uppercase; padding: 1px 6px; border-radius: 5px;
        background: color-mix(in srgb, var(--dsw-alias-brand-primary) 16%, transparent); color: var(--dsw-alias-brand-primary); }
      .bm-artifact-title { font-size: 12.5px; font-weight: 600; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-artifact-body { padding: 10px 12px; max-height: 420px; overflow: auto; }
      .bm-artifact-iframe { width: 100%; height: 280px; border: 0; border-radius: 6px; background: #fff; }
      .bm-mermaid-viz { padding: 12px; overflow-x: auto; display: flex; flex-direction: column; gap: 8px; }
      .bm-mermaid-edge { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; font-size: 12px; }
      .bm-mermaid-node { padding: 4px 10px; border-radius: 7px; border: 0.5px solid var(--dsw-alias-border-selected);
        background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, var(--dsw-alias-card-fill)); font-weight: 500; }
      .bm-mermaid-arrow { font-size: 11px; color: var(--dsw-alias-label-tertiary); display: inline-flex; align-items: center; gap: 4px; }
      .bm-metrics-card, .bm-struct-card, .bm-file-card { margin: 8px 0; padding: 11px 13px; border-radius: 10px;
        border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); display: flex; flex-direction: column; gap: 8px; }
      .bm-metrics-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; }
      .bm-metric-tile { padding: 8px 10px; border-radius: 8px; border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-card-fill); }
      .bm-metric-label { font-size: 11px; color: var(--dsw-alias-label-tertiary); }
      .bm-metric-val { font-size: 18px; font-weight: 700; line-height: 24px; color: var(--dsw-alias-label-primary); margin-top: 2px; }
      .bm-metric-delta { font-size: 11px; color: var(--dsw-alias-label-secondary); }
      .bm-metric-tile[data-tone='ok'] .bm-metric-delta { color: #16a34a; }
      .bm-metric-tile[data-tone='warn'] .bm-metric-delta { color: #d97706; }
      .bm-metric-tile[data-tone='err'] .bm-metric-delta { color: var(--dsw-alias-label-error); }
      .bm-file-row { display: flex; align-items: center; gap: 10px; }
      .bm-file-icon { width: 32px; height: 32px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center;
        background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent); color: var(--dsw-alias-brand-primary); font-weight: 700; font-size: 11px; flex: none; }
      .bm-inline-img { max-width: 100%; max-height: 320px; border-radius: 8px; border: 0.5px solid var(--dsw-alias-border-l2); margin: 4px 0; display: block; }
      .bm-inline-media-link { display: inline-block; max-width: 100%; line-height: 0; margin: 4px 0; border-radius: 8px;
        text-decoration: none; }
      .bm-inline-media-link .bm-inline-img { margin: 0; }
      .bm-inline-media-link:hover .bm-inline-img { border-color: var(--dsw-alias-border-selected); }
      .bm-inline-video { max-width: 100%; max-height: 320px; border-radius: 8px; border: 0.5px solid var(--dsw-alias-border-l2); margin: 4px 0; display: block; }
      .bm-inline-audio { display: block; margin: 4px 0; max-width: 100%; }
      .bm-inline-file { display: inline-flex; align-items: center; gap: 8px; margin: 4px 0; padding: 6px 10px; max-width: 100%;
        border-radius: 8px; border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-card-fill);
        color: var(--dsw-alias-label-primary); font-size: 12.5px; text-decoration: none; }
      .bm-inline-file:hover { border-color: var(--dsw-alias-border-selected); }
      .bm-inline-file-badge { flex: none; padding: 1px 6px; border-radius: 5px; font-size: 10px; font-weight: 700; line-height: 16px;
        background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, transparent); color: var(--dsw-alias-brand-primary); }
      .bm-inline-file-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-inline-link { color: var(--dsw-alias-brand-primary); text-decoration: underline; text-underline-offset: 2px; word-break: break-all; }
      .bm-inline-link-file { color: var(--dsw-alias-label-primary); }
      .bm-inline-code-link { text-decoration: none; cursor: pointer;
        border-bottom: 1px dashed color-mix(in srgb, var(--dsw-alias-brand-primary) 55%, transparent); }
      .bm-inline-code-link:hover { color: var(--dsw-alias-brand-primary); }
      .bm-msg-streaming { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 45%, var(--dsw-alias-border-l2)); }
      /* Colored @mention pill cards & upward @ Bot picker */
      .bm-mention-pill { --bm-mc: var(--dsw-alias-brand-primary); display: inline-flex; align-items: center; gap: 4px;
        padding: 0 7px; margin: 0 2px; border-radius: 6px; font-size: 0.92em; line-height: 1.55; font-weight: 600;
        vertical-align: baseline; white-space: nowrap;
        color: var(--bm-mc);
        border: 1px solid color-mix(in srgb, var(--bm-mc) 48%, transparent);
        background: color-mix(in srgb, var(--bm-mc) 13%, var(--dsw-alias-card-fill));
        box-shadow: 0 1px 2px color-mix(in srgb, var(--bm-mc) 12%, transparent); }
      .bm-mention-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--bm-mc); flex: none; }
      .bm-mention-rm { appearance: none; border: 0; background: transparent; color: inherit; opacity: 0.7;
        font: inherit; font-size: 13px; line-height: 1; padding: 0 0 0 2px; cursor: pointer; }
      .bm-mention-rm:hover { opacity: 1; }
      .bm-compose-wrap { position: relative; flex: none; }
      .bm-compose-mentions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 0 12px; }
      .bm-mention-pop { position: absolute; bottom: calc(100% + 6px); left: 12px; width: min(340px, calc(100% - 24px));
        max-height: 260px; overflow: auto; z-index: 45; border-radius: 11px; padding: 5px;
        border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-card-fill);
        box-shadow: 0 10px 28px rgba(0, 0, 0, 0.22); display: flex; flex-direction: column; gap: 2px; }
      .bm-mention-pop-head { display: flex; align-items: center; justify-content: space-between; gap: 8px;
        padding: 4px 8px 5px; font-size: 10.5px; color: var(--dsw-alias-label-tertiary);
        border-bottom: 0.5px solid var(--dsw-alias-border-l2); margin-bottom: 2px; }
      .bm-mention-opt { appearance: none; border: 0; background: transparent; font: inherit; width: 100%;
        display: flex; align-items: center; gap: 9px; padding: 7px 8px; border-radius: 8px; cursor: pointer;
        text-align: left; color: var(--dsw-alias-label-primary); }
      .bm-mention-opt:hover, .bm-mention-opt[data-active='true'] { background: var(--dsw-alias-button-ghost-active-fill); }
      .bm-mention-opt-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
      .bm-mention-opt-name { font-size: 12.5px; font-weight: 600; line-height: 17px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-mention-opt-role { font-size: 11px; line-height: 15px; color: var(--dsw-alias-label-tertiary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-mention-opt-tag { font-size: 10px; line-height: 14px; padding: 1px 6px; border-radius: 5px; flex: none; font-weight: 600;
        color: var(--bm-mc, var(--dsw-alias-brand-primary));
        border: 1px solid color-mix(in srgb, var(--bm-mc, var(--dsw-alias-brand-primary)) 40%, transparent);
        background: color-mix(in srgb, var(--bm-mc, var(--dsw-alias-brand-primary)) 11%, transparent); }
      /* Modular Settings Center (inspired by grouped mobile/desktop card navigation) */
      .bm-settings { display: flex; height: 100%; min-height: 0; overflow: hidden; }
      .bm-set-nav { width: 310px; flex: none; overflow: auto; padding: 18px 16px 32px;
        border-right: 0.5px solid var(--dsw-alias-border-l2); display: flex; flex-direction: column; gap: 14px; }
      /* Flex-column children default to flex-shrink:1; combined with the cards'
         overflow:hidden that squashes rows (labels clipped) instead of scrolling. */
      .bm-set-nav > * { flex: 0 0 auto; min-height: 0; }
      .bm-set-hero { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 8px 4px 4px; }
      .bm-set-hero-top { display: flex; align-items: center; justify-content: space-between; width: 100%; }
      .bm-set-scope { margin-top: 2px; font-size: 11px; font-weight: 600; letter-spacing: 0.02em;
        color: var(--dsw-alias-brand-primary, var(--bm-mc, #e04a4a));
        padding: 3px 9px; border-radius: 999px;
        background: color-mix(in srgb, var(--dsw-alias-brand-primary, var(--bm-mc, #e04a4a)) 12%, transparent); }
      .bm-set-scope-hint { margin: 0; text-align: center; font-size: 11px; line-height: 1.5;
        color: var(--dsw-alias-label-tertiary); }
      .bm-set-botpills { display: flex; gap: 6px; flex-wrap: wrap; justify-content: center; }
      .bm-set-group-label { font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-tertiary);
        padding: 4px 6px 0; letter-spacing: 0.03em; }
      .bm-set-card { border-radius: 14px; border: 0.5px solid var(--dsw-alias-border-l2);
        background: var(--dsw-alias-card-fill); overflow: hidden; display: flex; flex-direction: column; }
      .bm-set-card > * { flex: 0 0 auto; }
      .bm-set-row { appearance: none; border: 0; background: transparent; font: inherit; width: 100%; box-sizing: border-box;
        display: flex; align-items: center; gap: 11px; padding: 11px 14px; color: var(--dsw-alias-label-primary);
        cursor: pointer; text-align: left; border-bottom: 0.5px solid var(--dsw-alias-border-l1, var(--dsw-alias-border-l2)); }
      .bm-set-row:last-child { border-bottom: 0; }
      .bm-set-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-set-row[data-active='true'] { background: var(--dsw-alias-button-ghost-active-fill); }
      .bm-set-icon { width: 20px; height: 20px; display: inline-flex; align-items: center; justify-content: center;
        color: var(--dsw-alias-label-secondary); flex: none; }
      .bm-set-row-label { font-size: 13px; font-weight: 500; flex: 1; min-width: 0; }
      .bm-set-row-val { font-size: 12px; color: var(--dsw-alias-label-tertiary); max-width: 130px;
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-set-chev { font-size: 14px; color: var(--dsw-alias-label-tertiary); opacity: 0.7; }
      .bm-set-body { flex: 1; min-width: 0; overflow: auto; padding: 24px 28px 48px; }
      .bm-set-panel { max-width: 780px; margin: 0 auto; display: flex; flex-direction: column; gap: 16px; }
      /* Password vault: site groups -> accounts */
      .bm-vault-add { border-radius: 12px; border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); padding: 14px 16px; }
      .bm-vault-group { border-radius: 12px; border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-card-fill); overflow: hidden; margin-top: 10px; }
      .bm-vault-group-head { appearance: none; border: 0; background: transparent; width: 100%; box-sizing: border-box;
        display: flex; align-items: center; gap: 10px; padding: 12px 14px; cursor: pointer; font: inherit;
        color: var(--dsw-alias-label-primary); text-align: left; }
      .bm-vault-group-head:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-vault-caret { font-size: 15px; color: var(--dsw-alias-label-tertiary); width: 12px; flex: none; }
      .bm-vault-site { font-size: 13px; font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-vault-kind, .bm-vault-count { font-size: 11px; color: var(--dsw-alias-label-tertiary); flex: none;
        padding: 2px 8px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); }
      .bm-vault-count { margin-left: auto; }
      .bm-vault-accounts { border-top: 0.5px solid var(--dsw-alias-border-l1, var(--dsw-alias-border-l2)); padding: 6px 14px 10px; }
      .bm-vault-account { padding: 10px 0; border-bottom: 0.5px solid var(--dsw-alias-border-l1, var(--dsw-alias-border-l2)); }
      .bm-vault-account:last-child { border-bottom: 0; }
      .bm-vault-account-row { display: flex; flex-direction: column; gap: 2px; }
      .bm-vault-audit .bm-table { font-size: 11px; }
      /* Memory map visualisation */
      .bm-mgraph { border-radius: 12px; border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-card-fill); padding: 14px 16px; }
      .bm-mgraph-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
      .bm-mgraph-head h2 { margin: 0 0 4px; font-size: 14px; }
      .bm-mgraph-stage { margin-top: 12px; border-radius: 10px; background: var(--dsw-alias-bg-layer-2); overflow: hidden; }
      .bm-mgraph-node { cursor: pointer; }
      .bm-mgraph-label { font-size: 10.5px; font-weight: 600; fill: var(--dsw-alias-label-secondary); pointer-events: none; }
      .bm-mgraph-detail { margin-top: 12px; padding: 10px 12px; border-radius: 8px; background: var(--dsw-alias-bg-layer-2);
        display: flex; gap: 10px; align-items: flex-start; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-primary); }
      .bm-sys-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
      .bm-sys-card { border-radius: 12px; border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2);
        padding: 12px 14px; display: flex; flex-direction: column; gap: 6px; }
      .bm-sys-card-label { font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-tertiary); text-transform: uppercase; letter-spacing: 0.02em; }
      .bm-sys-card-val { font-size: 20px; font-weight: 650; color: var(--dsw-alias-label-primary); line-height: 1.2; }
      .bm-sys-card-sub { font-size: 11.5px; color: var(--dsw-alias-label-secondary); line-height: 1.35; }
      .bm-sys-bar { height: 6px; border-radius: 99px; background: var(--dsw-alias-border-l2); overflow: hidden; margin-top: 2px; }
      .bm-sys-bar-fill { height: 100%; border-radius: 99px; background: #4d6bfe; transition: width 0.25s ease; }
      .bm-sys-bar-fill[data-warn='true'] { background: #f59e0b; }
      .bm-sys-bar-fill[data-crit='true'] { background: #ef4444; }
      .bm-host-mini { margin-top: 8px; border-radius: 10px; border: 0.5px solid var(--dsw-alias-border-l2);
        background: var(--dsw-alias-bg-layer-2); padding: 9px 10px; display: flex; flex-direction: column; gap: 7px; }
      .bm-host-mini-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-width: 0; }
      .bm-host-mini-title { font-size: 11px; font-weight: 600; color: var(--dsw-alias-label-secondary);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .bm-host-mini-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 10.5px; color: var(--dsw-alias-label-tertiary); }
      .bm-host-mini-rows { display: flex; flex-direction: column; gap: 5px; }
      .bm-host-mini-row { display: flex; flex-direction: column; gap: 2px; }
      .bm-host-mini-row-top { display: flex; align-items: center; justify-content: space-between; font-size: 10.5px; color: var(--dsw-alias-label-secondary); }
      .bm-host-mini-row-top strong { font-weight: 600; color: var(--dsw-alias-label-primary); font-variant-numeric: tabular-nums; }
      .bm-host-mini .bm-sys-bar { height: 4px; margin-top: 0; }
      .bm-toggle-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 12px;
        border-radius: 9px; border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); cursor: pointer; }
      .bm-toggle-row span { font-size: 12.5px; line-height: 18px; color: var(--dsw-alias-label-primary); }
      .bm-pane-foot { border-top: 0.5px solid var(--dsw-alias-border-l2); padding-top: 8px; display: flex; gap: 6px; align-items: center; }
      .bm-room-activity { flex: none; display: flex; flex-wrap: wrap; gap: 6px; padding: 6px 16px;
        border-top: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); }
      .bm-act-chip { font-size: 11px; line-height: 16px; padding: 1px 8px; border-radius: 999px;
        background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-tertiary); }
      .bm-mem-panel { max-width: 820px; margin: 0 auto; display: flex; flex-direction: column; gap: 18px; }
      .bm-mem-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
      .bm-mem-grid { display: flex; flex-direction: column; gap: 10px; }
      .bm-mem-card { border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg);
        background: var(--dsw-alias-card-fill); padding: 14px; display: flex; flex-direction: column; gap: 10px; }
      .bm-mem-card[data-active='true'] { border-color: var(--dsw-alias-border-selected); }
      .bm-mem-card-top { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .bm-mem-badge { font-size: 10.5px; line-height: 16px; padding: 1px 7px; border-radius: 999px;
        border: 0.5px solid var(--dsw-alias-border-l3); color: var(--dsw-alias-label-tertiary); }
      .bm-mem-badge[data-state='ok'] { color: #2f9e6e; border-color: color-mix(in srgb, #2f9e6e 45%, transparent); }
      .bm-mem-badge[data-state='warn'] { color: #d97706; border-color: color-mix(in srgb, #d97706 45%, transparent); }
      .bm-mem-badge[data-state='err'] { color: var(--dsw-alias-label-error); }
      .bm-mem-checks { display: flex; flex-wrap: wrap; gap: 14px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
      .bm-mem-checks label { display: inline-flex; align-items: center; gap: 6px; cursor: pointer; }
      .bm-mem-cfg { display: flex; flex-direction: column; gap: 10px; padding-top: 10px;
        border-top: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-mem-results { display: flex; flex-direction: column; gap: 6px; font-size: 12px; line-height: 18px;
        padding: 10px; border-radius: var(--dsw-radius-md); background: var(--dsw-alias-bg-layer-1);
        border: 0.5px solid var(--dsw-alias-border-l2); white-space: pre-wrap; }
      /* Memory Hub — compact layout: one-line status + collapsible advanced area. */
      .bm-mem-status-hint { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
      .bm-mem-status-hint[data-state='ok'] { color: #2f9e6e; }
      .bm-mem-status-hint[data-state='warn'] { color: #b06a00; }
      .bm-mem-status-hint[data-state='err'] { color: var(--dsw-alias-label-error); }
      .bm-mem-main { gap: 12px; }
      .bm-mem-disclosure { appearance: none; border: 0; border-top: 0.5px solid var(--dsw-alias-border-l2);
        background: transparent; color: var(--dsw-alias-label-primary); font: inherit;
        display: flex; align-items: center; gap: 8px; width: 100%; padding: 12px 2px 2px; cursor: pointer; text-align: left; }
      .bm-mem-disclosure:hover { color: var(--dsw-alias-brand-primary); }
      .bm-mem-disclosure .bm-routine-meta { margin-left: auto; font-size: 11px; }
      .bm-mem-caret { display: inline-block; width: 12px; color: var(--dsw-alias-label-tertiary); font-size: 15px; }
      .bm-mem-advanced { display: flex; flex-direction: column; gap: 16px; padding-top: 12px; }
      .bm-mem-advanced-block { display: flex; flex-direction: column; gap: 8px; }
      .bm-mem-advanced-block h3 { margin: 0; font-size: 12px; line-height: 16px; font-weight: 600;
        color: var(--dsw-alias-label-tertiary); }
      .bm-mem-catalog { display: flex; flex-direction: column; gap: 8px; }
      @media (max-width: 560px) {
        .bm-mem-panel .bm-row { grid-template-columns: 1fr; }
        .bm-mem-card-top { gap: 6px; }
        .bm-mem-disclosure .bm-routine-meta { display: none; }
      }
      /* Token usage — stacked daily area chart */
      .bm-usage-chart { display: flex; flex-direction: column; gap: 10px;
        border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg);
        background: var(--dsw-alias-card-fill); padding: 16px; }
      .bm-usage-chart-title { font-size: 13px; line-height: 18px; font-weight: 600; color: var(--dsw-alias-label-primary); }
      .bm-usage-axis { font-size: 10px; fill: var(--dsw-alias-label-tertiary); }
      .bm-usage-legend { display: flex; flex-wrap: wrap; gap: 12px; }
      .bm-usage-legend-item { display: inline-flex; align-items: center; gap: 6px;
        font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary); }
      .bm-usage-legend-item i { width: 10px; height: 10px; border-radius: 3px; display: inline-block; }
      .bm-usage-legend-item em { font-style: normal; color: var(--dsw-alias-label-tertiary); font-size: 10px; }
      .bm-usage-chart-stage { position: relative; }
      .bm-usage-tooltip { position: absolute; top: 6px; transform: translateX(-50%);
        min-width: 220px; max-width: 300px; z-index: 5; pointer-events: none;
        background: var(--dsw-alias-bg-layer-1); border: 0.5px solid var(--dsw-alias-border-l2);
        border-radius: var(--dsw-radius-md); padding: 10px 12px;
        box-shadow: 0 6px 20px rgba(0,0,0,0.12); display: flex; flex-direction: column; gap: 6px; }
      .bm-usage-tip-head { display: flex; justify-content: space-between; gap: 12px;
        font-size: 12px; color: var(--dsw-alias-label-primary); padding-bottom: 6px;
        border-bottom: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-usage-tip-head span { color: var(--dsw-alias-label-secondary); }
      .bm-usage-tip-row { display: flex; align-items: center; gap: 6px; font-size: 11px; }
      .bm-usage-tip-row i { width: 8px; height: 8px; border-radius: 2px; flex: none; }
      .bm-usage-tip-name { color: var(--dsw-alias-label-primary); font-weight: 500; white-space: nowrap; }
      .bm-usage-tip-model { color: var(--dsw-alias-label-tertiary); font-size: 10px;
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-usage-tip-row strong { margin-left: auto; font-variant-numeric: tabular-nums;
        color: var(--dsw-alias-label-primary); white-space: nowrap; }
      .bm-foot-toggle:not([data-wide='true']) span { display: none; }
      .bm-foot-toggle { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-secondary);
        font: inherit; font-size: 12px; line-height: 16px; display: inline-flex; align-items: center; gap: 6px;
        padding: 5px 8px; border-radius: var(--dsw-radius-md); cursor: pointer; width: 100%; text-align: left; }
      .bm-foot-toggle:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .bm-foot-toggle[data-active='true'] { color: var(--dsw-alias-brand-primary); }

      /* ---- 3-column workspace + Right Rail (Profile & Virtual Screen) ---- */
      .bm-workspace { flex: 1; min-height: 0; display: flex; overflow: hidden; }
      .bm-right-rail { width: 296px; flex: none; border-left: 0.5px solid var(--dsw-alias-border-l2);
        background: var(--dsw-alias-bg-layer-0, var(--dsw-alias-card-fill)); display: flex; flex-direction: column; overflow-y: auto; }
      @media (max-width: 1020px) { .bm-right-rail { width: 256px; } }
      @media (max-width: 820px) { .bm-right-rail { display: none; } }
      .bm-rail-tabs { display: flex; align-items: center; gap: 14px; padding: 0 14px; height: 40px; flex: none;
        border-bottom: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-rail-tab { appearance: none; border: 0; background: transparent; font: inherit; font-size: 12.5px; font-weight: 500;
        color: var(--dsw-alias-label-tertiary); padding: 10px 2px; cursor: pointer; position: relative; }
      .bm-rail-tab[data-active='true'] { color: var(--dsw-alias-label-primary); font-weight: 600; }
      .bm-rail-tab[data-active='true']::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 2px;
        border-radius: 2px; background: var(--dsw-alias-brand-primary, #1677ff); }
      .bm-rail-body { padding: 12px; display: flex; flex-direction: column; gap: 14px; flex: 1; min-height: 0; }
      .bm-screen-card { position: relative; aspect-ratio: 16 / 9; border-radius: 10px; overflow: hidden;
        background: #07090c; border: 1px solid var(--dsw-alias-border-l2); display: flex; align-items: center; justify-content: center; }
      .bm-screen-card[data-state='AGENT_ACTIVE'] { border-color: color-mix(in srgb, #2f9e6e 48%, transparent); }
      .bm-screen-card[data-state='FROZEN'] { border-color: color-mix(in srgb, #3b82f6 42%, transparent); }
      .bm-screen-card[data-state='NEED_HUMAN'], .bm-screen-card[data-state='HUMAN_TAKEOVER'] {
        border-color: #f59e0b; box-shadow: 0 0 0 2px color-mix(in srgb, #f59e0b 24%, transparent); }
      .bm-screen-img { width: 100%; height: 100%; object-fit: cover; display: block; cursor: default; }
      .bm-screen-img[data-frozen='true'], .bm-screen-img[data-stopped='true'] { opacity: 0.42; filter: grayscale(35%); }
      .bm-screen-placeholder { display: flex; flex-direction: column; align-items: center; justify-content: center;
        color: rgba(255,255,255,0.32); padding-bottom: 24px; }
      .bm-screen-overlay-badge { position: absolute; top: 8px; right: 8px; font-size: 10px; line-height: 14px;
        padding: 2px 7px; border-radius: 999px; background: rgba(15, 23, 42, 0.78); color: #e2e8f0;
        border: 0.5px solid rgba(255,255,255,0.16); backdrop-filter: blur(4px); }
      .bm-screen-footer { position: absolute; left: 0; right: 0; bottom: 0; display: flex; align-items: center; gap: 8px;
        padding: 20px 10px 9px; background: linear-gradient(transparent, rgba(0, 0, 0, 0.86) 45%); color: #f8fafc; }
      .bm-screen-dot { width: 7px; height: 7px; border-radius: 50%; flex: none; background: #64748b; }
      .bm-screen-dot[data-state='AGENT_ACTIVE'] { background: #22c55e; box-shadow: 0 0 6px #22c55e; }
      .bm-screen-dot[data-state='FROZEN'] { background: #60a5fa; }
      .bm-screen-dot[data-state='NEED_HUMAN'], .bm-screen-dot[data-state='HUMAN_TAKEOVER'] {
        background: #f59e0b; box-shadow: 0 0 6px #f59e0b; animation: bm-pulse 1.2s ease-in-out infinite; }
      .bm-screen-ftext { flex: 1; min-width: 0; display: flex; flex-direction: column; }
      .bm-screen-ftitle { font-size: 12px; line-height: 15px; font-weight: 600; color: #f8fafc; }
      .bm-screen-fsub { font-size: 10.5px; line-height: 14px; color: rgba(226, 232, 240, 0.72);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-screen-cta { appearance: none; border: 0.5px solid rgba(255,255,255,0.22); background: rgba(255,255,255,0.12);
        color: #fff; font: inherit; font-size: 11px; font-weight: 500; padding: 4px 10px; border-radius: 6px;
        cursor: pointer; white-space: nowrap; backdrop-filter: blur(4px); }
      .bm-screen-cta:hover:not(:disabled) { background: rgba(255,255,255,0.22); }
      .bm-screen-cta:disabled { opacity: 0.45; cursor: not-allowed; }
      .bm-screen-cta[data-tone='warn'] { background: #d97706; border-color: #f59e0b; }
      .bm-screen-toolbar { display: flex; align-items: center; gap: 5px; flex-wrap: wrap; margin-top: 7px; }
      .bm-screen-toolbar .bm-btn.xs { font-size: 10.5px; padding: 2px 7px; line-height: 16px; }
      .bm-screen-meta { font-size: 10.5px; color: var(--dsw-alias-label-tertiary); margin-left: auto;
        font-family: var(--dsw-font-mono, monospace); }

      .bm-rail-bothead { display: flex; align-items: center; gap: 8px; padding: 8px 0;
        border-bottom: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-rail-botmeta { flex: 1; min-width: 0; display: flex; flex-direction: column; }
      .bm-rail-botname { font-size: 12.5px; font-weight: 600; color: var(--dsw-alias-label-primary);
        display: flex; align-items: center; gap: 5px; }
      .bm-rail-botrole { font-size: 11px; color: var(--dsw-alias-label-tertiary); font-weight: 400;
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-rail-sub { font-size: 10.5px; color: var(--dsw-alias-label-tertiary); }
      .bm-rail-plus { appearance: none; border: 0; background: transparent; color: var(--dsw-alias-label-secondary);
        font-size: 18px; line-height: 20px; width: 26px; height: 26px; border-radius: 6px; cursor: pointer;
        display: inline-flex; align-items: center; justify-content: center; }
      .bm-rail-plus:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .bm-rail-empty { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
        text-align: center; padding: 24px 12px; gap: 8px; }
      .bm-rail-empty-title { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); margin-top: 4px; }
      .bm-rail-empty-desc { font-size: 11.5px; line-height: 17px; color: var(--dsw-alias-label-tertiary); max-width: 220px; }

      /* ---- Rail routine cards: stacked, never a squeezed text column ---- */
      .bm-right-rail .bm-routine-list { flex: 0 0 auto; min-width: 0; min-height: 0; padding-right: 2px; }
      .bm-rcard { display: flex; flex-direction: column; gap: 3px; padding: 8px 10px; border-radius: var(--dsw-radius-md);
        border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); min-width: 0; }
      .bm-rcard[data-off='true'] { opacity: 0.74; }
      .bm-rcard-head { display: flex; align-items: center; gap: 6px; min-width: 0; }
      .bm-rcard-name { flex: 1 1 auto; min-width: 0; font-size: 12px; line-height: 16px; font-weight: 600;
        color: var(--dsw-alias-label-primary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-rcard-badge { flex: none; font-size: 9.5px; line-height: 14px; padding: 0 6px; border-radius: 999px;
        border: 0.5px solid var(--dsw-alias-border-l3); color: var(--dsw-alias-label-tertiary); white-space: nowrap; }
      .bm-rcard-badge[data-state='active'] { color: #16a34a;
        border-color: color-mix(in srgb, #16a34a 45%, transparent); background: color-mix(in srgb, #16a34a 10%, transparent); }
      .bm-rcard-badge[data-state='paused'] { color: #d97706;
        border-color: color-mix(in srgb, #d97706 45%, transparent); background: color-mix(in srgb, #d97706 10%, transparent); }
      .bm-rcard-when { font-size: 11px; line-height: 16px; font-weight: 500; color: var(--dsw-alias-label-secondary);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-rcard-extra { color: var(--dsw-alias-label-tertiary); font-weight: 400; }
      .bm-rcard-prompt { font-size: 11px; line-height: 15px; color: var(--dsw-alias-label-tertiary);
        display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word; }
      .bm-rcard-acts { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 3px; }
      .bm-rcard-acts .bm-btn { flex: none; }

      /* ---- Routine composer (name / instruction / schedule / run count) ---- */
      .bm-rc-form { display: flex; flex-direction: column; gap: 8px; padding: 10px; border-radius: var(--dsw-radius-md);
        border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); min-width: 0; }
      .bm-rc-form .bm-label { gap: 3px; font-size: 10.5px; line-height: 15px; color: var(--dsw-alias-label-tertiary); }
      .bm-rc-form .bm-input { font-size: 12px; line-height: 18px; padding: 5px 8px; }
      .bm-rc-row { display: flex; gap: 6px; flex-wrap: wrap; }
      .bm-rc-row > .bm-label { flex: 1 1 96px; min-width: 0; }
      .bm-rc-seg { display: flex; flex-wrap: wrap; gap: 2px; padding: 2px; }
      .bm-rc-seg button { flex: 1 1 auto; max-width: 120px; }
      .bm-rc-wds { display: flex; gap: 3px; flex-wrap: wrap; }
      .bm-rc-wd { appearance: none; border: 0.5px solid var(--dsw-alias-border-l2); background: transparent;
        font: inherit; font-size: 10.5px; line-height: 15px; padding: 2px 0; width: 26px; border-radius: 5px;
        color: var(--dsw-alias-label-secondary); cursor: pointer; }
      .bm-rc-wd[data-active='true'] { background: var(--dsw-alias-button-ghost-active-fill);
        border-color: var(--dsw-alias-border-selected); color: var(--dsw-alias-label-primary); }
      .bm-rc-preview { font-size: 10.5px; line-height: 15px; color: var(--dsw-alias-label-tertiary); }
      .bm-rc-preview[data-tone='bad'] { color: var(--dsw-alias-label-error); }
      .bm-rc-actions { display: flex; justify-content: flex-end; gap: 6px; }
      .bm-rc-actions .bm-btn { flex: none; }

      /* ---- Human Takeover Card & Modal ---- */
      .bm-help-card { display: flex; gap: 12px; align-items: flex-start; padding: 10px 12px; border-radius: 10px;
        border: 1px solid color-mix(in srgb, #f59e0b 65%, transparent);
        background: color-mix(in srgb, #f59e0b 8%, var(--dsw-alias-card-fill)); }
      .bm-help-thumb { width: 124px; aspect-ratio: 16 / 9; border-radius: 6px; object-fit: cover; flex: none;
        background: #090c10; border: 0.5px solid var(--dsw-alias-border-l2); cursor: pointer; }
      .bm-help-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
      .bm-help-head { display: flex; align-items: center; gap: 7px; flex-wrap: wrap; font-size: 12px; }
      .bm-help-badge { font-size: 10.5px; font-weight: 600; padding: 2px 7px; border-radius: 999px;
        background: color-mix(in srgb, #f59e0b 20%, transparent); color: #b45309; }
      .bm-help-details { display: flex; flex-direction: column; gap: 4px; }
      .bm-help-row { display: flex; align-items: baseline; gap: 6px; font-size: 12.5px; line-height: 18px; }
      .bm-help-row-label { flex: none; font-size: 11px; font-weight: 600; color: #b45309;
        background: color-mix(in srgb, #f59e0b 12%, transparent); padding: 0 5px; border-radius: 4px; }
      .bm-help-row-muted { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
      .bm-help-reason { font-size: 12.5px; line-height: 18px; color: var(--dsw-alias-label-primary); white-space: pre-line; }
      .bm-help-controls { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .bm-help-note { flex: 1; min-width: 180px; font: inherit; font-size: 11.5px; padding: 4px 8px; border-radius: 6px;
        border: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }

      .bm-modal-backdrop { position: fixed; inset: 0; z-index: 9999; background: rgba(6, 10, 16, 0.78);
        display: flex; align-items: center; justify-content: center; padding: 16px; backdrop-filter: blur(5px); }
      .bm-modal { width: min(1240px, 95vw); max-height: 94vh; background: var(--dsw-alias-card-fill);
        border: 0.5px solid var(--dsw-alias-border-l2); border-radius: 12px; overflow: hidden;
        display: flex; flex-direction: column; box-shadow: 0 24px 64px rgba(0,0,0,0.52); }
      .bm-modal-head { display: flex; align-items: center; gap: 10px; padding: 10px 14px;
        border-bottom: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); }
      .bm-modal-stage { position: relative; background: #05070a; display: flex; align-items: center; justify-content: center;
        overflow: auto; max-height: 74vh; }
      .bm-modal-canvas { display: block; margin: auto;
        cursor: default; touch-action: none; user-select: none; outline: none;
        /* 尺寸由 applySurfaceSize() 按容器宽度×设备像素比写死成 px，
           绝不能再让浏览器对 canvas 做缩小合成——Android Chrome 会拿低质量栅格缓存
           去合成静止区块，看起来就是“局部糊，点一下/拖一下才变清晰”。 */ }
      .bm-screen-hud { position: absolute; top: 8px; right: 8px; display: flex; gap: 6px;
        pointer-events: none; z-index: 2; }
      .bm-screen-hud-chip { display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px;
        border-radius: 6px; background: rgba(2, 6, 23, 0.72); color: #e2e8f0;
        font-size: 11px; font-variant-numeric: tabular-nums; line-height: 1.4;
        border: 0.5px solid rgba(148, 163, 184, 0.28); backdrop-filter: blur(4px); }
      .bm-screen-hud-chip strong { color: #38bdf8; font-weight: 600; }
      .bm-screen-hud-chip[data-warn='1'] strong { color: #f59e0b; }
      .bm-modal-bar { display: flex; align-items: center; gap: 6px; padding: 8px 14px; flex-wrap: wrap;
        border-top: 0.5px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); }
      .bm-modal-foot { display: flex; align-items: center; gap: 8px; padding: 10px 14px; flex-wrap: wrap;
        border-top: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-bot-screen-dot { width: 6px; height: 6px; border-radius: 50%; flex: none; margin-left: 2px; }
      .bm-bot-screen-dot[data-state='AGENT_ACTIVE'] { background: #22c55e; }
      .bm-bot-screen-dot[data-state='FROZEN'] { background: #60a5fa; }
      .bm-bot-screen-dot[data-state='NEED_HUMAN'], .bm-bot-screen-dot[data-state='HUMAN_TAKEOVER'] {
        background: #f59e0b; animation: bm-pulse 1.1s ease-in-out infinite; }
      .bm-avatar-rendered { background: transparent !important; overflow: visible; padding: 0; }
      .bm-avatar-rendered svg { width: 100%; height: 100%; display: block; overflow: visible; }
      .bm-avatar-live { display: inline-flex; align-items: center; justify-content: center; flex: none;
        overflow: visible; cursor: pointer; }
      .bm-avatar-box { border: 0.5px solid var(--dsw-alias-border-l3); border-radius: 10px; padding: 12px;
        background: var(--dsw-alias-bg-layer-1); display: flex; flex-direction: column; gap: 10px; }
      .bm-avatar-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .bm-avatar-stage-wrap { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
      .bm-avatar-stage { width: 132px; height: 132px; border-radius: 14px; flex: none;
        border: 0.5px solid var(--dsw-alias-border-l3); background: var(--dsw-alias-bg-base);
        display: flex; align-items: center; justify-content: center; cursor: grab; user-select: none; position: relative; }
      .bm-avatar-stage:active { cursor: grabbing; }
      .bm-avatar-stage-side { display: flex; flex-direction: column; gap: 8px; flex: 1; min-width: 180px; }
      .bm-avatar-stage-btns { display: flex; gap: 6px; flex-wrap: wrap; }
      .bm-avatar-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(58px, 1fr)); gap: 6px;
        max-height: 196px; overflow-y: auto; padding: 2px; }
      .bm-avatar-item { appearance: none; border: 1px solid var(--dsw-alias-border-l3); border-radius: 10px;
        background: var(--dsw-alias-bg-base); padding: 4px 2px; display: flex; flex-direction: column;
        align-items: center; gap: 2px; cursor: pointer; color: var(--dsw-alias-label-secondary); font-size: 10px; }
      .bm-avatar-item:hover { border-color: var(--dsw-alias-border-selected); }
      .bm-avatar-item[data-active='true'] { border-color: var(--dsw-alias-border-selected);
        background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); font-weight: 600; }
      .bm-avatar-item-thumb { width: 38px; height: 38px; display: flex; align-items: center; justify-content: center; }
      .bm-avatar-item-thumb svg { width: 38px; height: 38px; display: block; }
      .bm-avatar-item-name { width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; }
      .bm-avatar-color-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .bm-avatar-color-picker { width: 26px; height: 26px; padding: 0; border: 1px solid var(--dsw-alias-border-l2);
        border-radius: 50%; background: transparent; cursor: pointer; overflow: hidden; }
      .bm-avatar-toggles { display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: center; }
      .bm-avatar-toggle { display: inline-flex; align-items: center; gap: 5px; font-size: 12px;
        color: var(--dsw-alias-label-secondary); cursor: pointer; user-select: none; }
      .bm-avatar-depth { display: inline-flex; align-items: center; gap: 8px; font-size: 12px;
        color: var(--dsw-alias-label-secondary); }
      .bm-avatar-depth input[type='range'] { width: 110px; }
      .bm-avatar-json-box { border-top: 0.5px solid var(--dsw-alias-border-l3); padding-top: 8px;
        display: flex; flex-direction: column; gap: 6px; }

      /* DM transcript: the DSH chat flow — one 748px column, flat process rows,
         no per-turn avatar or card chrome, and a single blue running line. */
      .bm-chat-dm .bm-log { padding: 16px 20px 24px; gap: 0; }
      .bm-chat-dm .bm-flow { width: 100%; max-width: 748px; margin: 0 auto; display: flex;
        flex-direction: column; min-width: 0; }
      .bm-chat-dm .bm-flow > * + * { margin-top: 4px; }
      .bm-chat-dm .bm-flow > .bm-msg + .bm-turn,
      .bm-chat-dm .bm-flow > .bm-turn + .bm-msg,
      .bm-chat-dm .bm-flow > .bm-turn + .bm-turn { margin-top: 12px; }
      .bm-chat-dm .bm-msg { max-width: min(82%, 560px); align-self: flex-end; font-size: var(--dsh-content-font-size, 14px);
        line-height: calc(23px + var(--dsh-content-font-delta, 0px)); padding: 10px 16px; border: 0;
        border-radius: 20px; border-bottom-right-radius: 20px; background: var(--dsw-specific-bubble);
        color: var(--dsw-alias-label-primary); white-space: pre-wrap; word-break: break-word; }
      .bm-chat-dm .bm-msg-badge { margin-left: 8px; font-size: 11px; color: var(--dsw-alias-label-tertiary); }
      .bm-chat-dm .bm-turn { display: flex; flex-direction: column; gap: 4px; max-width: none; width: 100%; }
      .bm-chat-dm .bm-assistant-text { font-size: var(--dsh-content-font-size, 14px);
        line-height: calc(24px + var(--dsh-content-font-delta, 0px)); color: var(--dsw-alias-label-primary); }
      .bm-chat-dm .bm-assistant-text + .bm-assistant-text { margin-top: 8px; }
      .bm-chat-dm .bm-row + .bm-assistant-text,
      .bm-chat-dm .bm-assistant-text + .bm-row { margin-top: 8px; }
      .bm-chat-dm .bm-md-p { white-space: pre-wrap; }

      .bm-chat-dm .bm-row { display: flex; flex-direction: column; min-width: 0; }
      .bm-chat-dm .bm-row-head { display: flex; align-items: center; gap: 6px; width: 100%; min-width: 0;
        padding: 0; border: 0; background: none; font: inherit; font-size: var(--dsh-content-font-size-secondary, 13px);
        line-height: calc(24px + var(--dsh-content-font-delta, 0px)); color: var(--dsw-alias-label-tertiary);
        text-align: left; cursor: pointer; transition: color .1s ease; }
      .bm-chat-dm .bm-row-head:hover { color: var(--dsw-alias-label-secondary); }
      .bm-chat-dm .bm-row-icon { flex: none; width: calc(16px + var(--dsh-content-font-delta, 0px));
        height: calc(16px + var(--dsh-content-font-delta, 0px)); display: inline-flex;
        align-items: center; justify-content: center; color: inherit; }
      .bm-chat-dm .bm-row-icon svg { width: 14px; height: 14px; }
      .bm-chat-dm .bm-row-icon .bm-spin { width: 12px; height: 12px; }
      .bm-chat-dm .bm-row-title { flex: none; }
      .bm-chat-dm .bm-row-sep { flex: none; width: 2px; height: 2px; margin: 0 8px; border-radius: 1px;
        background: var(--dsw-alias-label-caption); }
      .bm-chat-dm .bm-row-summary { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis;
        white-space: nowrap; font-size: var(--dsh-content-font-size-secondary, 13px);
        line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px)); }
      .bm-chat-dm .bm-row-summary[data-path='true'] { text-decoration: underline dotted;
        text-decoration-color: var(--dsw-alias-label-caption); text-underline-offset: 3px; }
      .bm-chat-dm .bm-row-summary[data-streaming='true'] { mask-image: linear-gradient(to right, #000 calc(100% - 48px), transparent); }
      .bm-chat-dm .bm-row-summary[data-streaming='true'] {
        background-image: linear-gradient(90deg, var(--dsw-alias-label-tertiary) 0%,
          var(--dsw-alias-label-primary) 40%, var(--dsw-alias-label-tertiary) 80%);
        background-size: 220% 100%; -webkit-background-clip: text; background-clip: text;
        color: transparent; -webkit-text-fill-color: transparent;
        animation: bm-shimmer 1.8s linear infinite; }
      .bm-chat-dm .bm-row-chevron { flex: none; margin-left: 6px; font-size: 14px; line-height: 1; opacity: 0;
        transition: opacity .12s ease, transform .12s ease; }
      .bm-chat-dm .bm-row-head:hover .bm-row-chevron,
      .bm-chat-dm .bm-row-chevron[data-open='true'] { opacity: .6; }
      .bm-chat-dm .bm-row-chevron[data-open='true'] { transform: rotate(90deg); }
      .bm-chat-dm .bm-row[data-state='error'] .bm-row-head { color: var(--dsw-alias-state-error-primary); }
      .bm-chat-dm .bm-row[data-running='true'] .bm-row-icon { color: var(--dsw-alias-label-secondary);
        animation: bm-pulse 1.4s ease-in-out infinite; }
      .bm-chat-dm .bm-think-body { padding: 2px 0 4px calc(22px + var(--dsh-content-font-delta, 0px));
        color: var(--dsw-alias-label-secondary); font-size: var(--dsh-content-font-size-secondary, 13px);
        line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px)); min-width: 0; }
      .bm-chat-dm .bm-think-body .bm-md-p { white-space: pre-wrap; }
      .bm-chat-dm .bm-tool-body { margin: 4px 0 6px 4px; padding: 10px 12px;
        border: 0.5px solid var(--dsw-alias-border-l1); border-radius: var(--dsw-radius-lg);
        background: var(--dsw-alias-markdown-code-block); color: var(--dsw-alias-label-primary);
        max-height: 280px; overflow: auto; display: flex; flex-direction: column; gap: 8px; }
      .bm-chat-dm .bm-tool-label { font-size: 10px; line-height: 14px; letter-spacing: .04em;
        text-transform: uppercase; color: var(--dsw-alias-label-tertiary); margin-bottom: 4px; }
      .bm-chat-dm .bm-tool-block pre { margin: 0; font-family: var(--ds-font-family-code, ui-monospace, SFMono-Regular, Menlo, monospace);
        font-size: 12px; line-height: 18px; white-space: pre-wrap; word-break: break-word; }
      .bm-chat-dm .bm-tool-empty { font-size: 11px; color: var(--dsw-alias-label-tertiary); }
      .bm-chat-dm .bm-run { display: flex; align-items: center; gap: 6px;
        height: calc(28px + var(--dsh-content-font-delta, 0px)); margin-top: 4px;
        color: var(--dsw-alias-label-deep-diving);
        font-size: calc(var(--dsh-content-font-size, 14px) - 2px);
        line-height: calc(22px + var(--dsh-content-font-delta, 0px)); }
      .bm-chat-dm .bm-run-icon { flex: none; display: inline-flex; width: 14px; height: 14px; }
      .bm-chat-dm .bm-run-text { font-variant-numeric: tabular-nums; min-width: 0; }
      .bm-chat-dm .bm-run-dots { letter-spacing: 2px; animation: bm-pulse 1.6s ease-in-out infinite; }
      .bm-chat-dm .bm-feed-note { font-size: 11.5px; line-height: 17px; color: var(--dsw-alias-label-tertiary); }
      .bm-chat-dm .bm-chat-empty { margin: 40px auto; }
      .bm-chat-dm .bm-turn-error { max-width: none; }
      .bm-chat-dm .bm-turn-notice { font-size: 11.5px; color: var(--dsw-alias-label-tertiary); }

      /* ---- DSH Full Visual Parity Overrides (Sidebar, Header, Chat Flow, Composer, Pickers, Right Rail) ---- */
      .bm-page-split { background: var(--dsw-alias-bg-base); }
      .bm-pane { width: 260px; background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1));
        border-right: 0.5px solid var(--dsw-alias-border-l3, var(--dsw-alias-border-l2));
        padding: 10px 8px 8px; gap: 6px; }
      .bm-pane-head { padding: 2px 6px 4px; min-height: 30px; }
      .bm-pane-title { font-size: 14px; line-height: 20px; font-weight: 600; color: var(--dsw-alias-label-primary);
        display: inline-flex; align-items: center; gap: 7px; }
      .bm-new-bot-btn { appearance: none; width: 100%; height: 36px; padding: 0 12px; box-sizing: border-box;
        display: inline-flex; align-items: center; justify-content: center; gap: 6px;
        border-radius: var(--dsw-radius-lg, 10px); border: 0.5px solid var(--dsw-alias-border-l2);
        background: var(--dsw-alias-bg-base, #fff); color: var(--dsw-alias-label-primary);
        box-shadow: 0 1px 2px rgba(0, 0, 0, 0.03); font: inherit; font-size: 13px; font-weight: 500;
        cursor: pointer; transition: background-color 120ms ease, border-color 120ms ease; flex: none; }
      .bm-new-bot-btn:hover { background: var(--dsw-alias-interactive-bg-hover-solid, var(--dsw-alias-bg-layer-2)); }
      .bm-new-bot-btn svg { width: 15px; height: 15px; color: var(--dsw-alias-label-secondary); flex: none; }
      .bm-pane .bm-search { background: transparent; border: 0.5px solid transparent; padding: 6px 10px;
        font-size: 13px; border-radius: var(--dsw-radius-md, 8px);
        transition: background-color 120ms ease, border-color 120ms ease; }
      .bm-pane .bm-search:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-pane .bm-search:focus { background: var(--dsw-alias-bg-base, #fff); border-color: var(--dsw-alias-border-l3, var(--dsw-alias-border-l2)); }
      .bm-pane .bm-section { font-size: 12px; line-height: 16px; font-weight: 400; text-transform: none;
        letter-spacing: 0; color: var(--dsw-alias-label-tertiary); padding: 10px 8px 4px; }
      .bm-pane .bm-section-add { font-size: 12px; border-radius: var(--dsw-radius-sm, 6px); padding: 2px 6px; }
      .bm-pane .bm-section-add:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-pane .bm-frow { padding: 7px 10px; border-radius: var(--dsw-radius-md, 8px); gap: 9px;
        transition: background-color 100ms ease; }
      .bm-pane .bm-frow[data-active='true'] { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-pane .bm-frow-name { font-size: 13px; line-height: 18px; font-weight: 500; }
      .bm-pane .bm-frow-preview { font-size: 11.5px; line-height: 16px; color: var(--dsw-alias-label-tertiary); }
      .bm-pane .bm-pane-foot { border-top: 0.5px solid var(--dsw-alias-border-l3, var(--dsw-alias-border-l2));
        padding: 6px 2px 0; display: flex; gap: 4px; align-items: center; }
      .bm-pane-foot-btn { appearance: none; border: 0; background: transparent; font: inherit;
        font-size: 13px; line-height: 18px; height: 32px; padding: 0 10px; border-radius: var(--dsw-radius-md, 8px);
        color: var(--dsw-alias-label-secondary); display: inline-flex; align-items: center; justify-content: center;
        gap: 6px; cursor: pointer; flex: 1; white-space: nowrap; transition: background-color 100ms ease, color 100ms ease; }
      .bm-pane-foot-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .bm-pane-foot-btn[data-active='true'] { background: var(--dsw-alias-interactive-bg-hover);
        color: var(--dsw-alias-label-primary); font-weight: 500; }
      .bm-pane-collapse { width: 28px; height: 28px; border-radius: var(--dsw-radius-sm, 6px);
        color: var(--dsw-alias-label-secondary); }

      /* Center conversation column: DSH ConversationRoot parity */
      .bm-chat-dm { background: var(--dsw-alias-bg-base);
        --dsh-chat-content-width: var(--dsh-chat-user-width, clamp(680px, 64%, 920px));
        --dsh-composer-card-max-width: calc(var(--dsh-chat-content-width) + 32px); }
      .bm-chat-dm .bm-chat-head { min-height: 48px; padding: 8px 20px; gap: 10px; box-sizing: border-box;
        border-bottom: 0.5px solid var(--dsw-alias-border-l3, var(--dsw-alias-border-l2));
        background: var(--dsw-alias-bg-base); }
      .bm-chat-dm .bm-chat-title { flex-direction: row; align-items: baseline; gap: 8px; flex: 1; min-width: 0; }
      .bm-chat-dm .bm-chat-title .bm-name { font-size: 14px; line-height: 20px; font-weight: 500;
        color: var(--dsw-alias-label-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .bm-chat-dm .bm-chat-title .bm-role { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary);
        white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .bm-chat-dm .bm-chat-status { margin-left: 0; font-size: 12px; display: inline-flex; align-items: center; gap: 5px; }
      .bm-chat-dm .bm-chat-tabs { background: transparent; border: 0; padding: 0; gap: 4px; }
      .bm-chat-dm .bm-chat-tabs button { font-size: 13px; line-height: 20px; padding: 4px 10px;
        border-radius: var(--dsw-radius-sm, 6px); color: var(--dsw-alias-label-tertiary); font-weight: 400; }
      .bm-chat-dm .bm-chat-tabs button:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-secondary); }
      .bm-chat-dm .bm-chat-tabs button[data-active='true'] { background: var(--dsw-alias-interactive-bg-hover);
        color: var(--dsw-alias-label-primary); font-weight: 500; }
      .bm-icon-btn { appearance: none; border: 0; background: transparent; width: 28px; height: 28px; padding: 0;
        border-radius: var(--dsw-radius-sm, 6px); color: var(--dsw-alias-label-secondary);
        display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex: none;
        transition: background-color 100ms ease, color 100ms ease; }
      .bm-icon-btn:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .bm-icon-btn[data-active='true'] { color: var(--dsw-alias-label-primary); }

      /* Messages feed + DSH empty Hero */
      .bm-chat-dm .bm-log { padding: 20px 24px 28px; scrollbar-gutter: stable; }
      .bm-chat-dm .bm-flow { width: 100%; max-width: var(--dsh-chat-content-width, 748px); margin: 0 auto; }
      .bm-chat-hero { margin: auto; padding: 56px 16px 32px; display: flex; flex-direction: column;
        align-items: center; text-align: center; gap: 10px; max-width: 480px; }
      .bm-chat-hero-title { margin: 0; font-size: 22px; line-height: 30px; font-weight: 600;
        color: var(--dsw-alias-label-primary); display: inline-flex; align-items: center; gap: 10px; }
      .bm-chat-hero-sub { margin: 0; font-size: 13px; line-height: 20px; color: var(--dsw-alias-label-tertiary); }

      /* Sticky DSH Composer Seat & Card (InputBar.module.css parity) */
      .bm-compose-seat { flex: none; padding: 4px 16px 14px; position: relative; z-index: 10;
        background: linear-gradient(180deg, color-mix(in srgb, var(--dsw-alias-bg-base) 0%, transparent) 0px, var(--dsw-alias-bg-base) 20px); }
      .bm-compose-seat .bm-compose,
      .bm-compose-wrap .bm-compose { width: 100%; max-width: var(--dsh-composer-card-max-width, 780px);
        margin: 0 auto; box-sizing: border-box; padding: 10px 8px 6px; gap: 10px; overflow: visible;
        border-radius: var(--dsw-radius-panel, 16px);
        background: var(--dsw-specific-input-major, var(--dsw-alias-bg-base));
        box-shadow: var(--dsw-elevation-soft, 0 2px 12px rgba(0, 0, 0, 0.06));
        border: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-compose-wrap { padding: 4px 16px 14px; }
      .bm-compose-wrap .bm-compose-mentions { max-width: var(--dsh-composer-card-max-width, 780px); margin: 0 auto 6px; padding: 0 4px; }
      .bm-compose-seat .bm-compose-scroll,
      .bm-compose-wrap .bm-compose-scroll { display: block; width: 100%; min-width: 0; padding: 2px 6px 0; box-sizing: border-box; }
      .bm-compose-seat .bm-compose textarea,
      .bm-compose-wrap .bm-compose textarea { width: 100%; min-height: 28px; max-height: 120px;
        font-size: var(--dsh-content-font-size, 14px); line-height: calc(24px + var(--dsh-content-font-delta, 0px)); }
      .bm-compose-seat .bm-compose-row,
      .bm-compose-wrap .bm-compose-row { padding: 2px 2px 2px 4px; gap: 8px; align-items: center; }
      .bm-compose-seat .bm-compose-left { gap: 6px; min-width: 0; }
      .bm-compose-seat .bm-compose-right { gap: 8px; min-width: 0; margin-left: auto; }
      .bm-attach-btn svg { width: 16px; height: 16px; }

      /* Composer Permission & Model Pickers (PermissionSelect + ModelSelect parity) */
      .bm-picker-anchor { position: relative; min-width: 0; display: inline-flex; align-items: center; }
      .bm-perm-trigger, .bm-model-trigger { appearance: none; border: 0; background: transparent; outline: none;
        border-radius: var(--dsw-radius-sm, 6px); height: 28px; min-width: 0; cursor: pointer;
        color: var(--dsw-alias-label-secondary); font: inherit; font-size: 13px; line-height: 20px;
        display: inline-flex; align-items: center; gap: 4px; padding: 0 5px 0 8px;
        transition: background-color 100ms ease, color 100ms ease; }
      .bm-perm-trigger { max-width: 210px; font-weight: 500; }
      .bm-model-trigger { max-width: 340px; font-weight: 400; }
      .bm-perm-trigger:hover:not(:disabled), .bm-model-trigger:hover:not(:disabled),
      .bm-perm-trigger[aria-expanded='true'], .bm-model-trigger[aria-expanded='true'] {
        background: var(--dsw-alias-interactive-bg-hover); }
      .bm-perm-trigger:disabled, .bm-model-trigger:disabled { color: var(--dsw-alias-label-dimmed, var(--dsw-alias-label-tertiary)); cursor: default; opacity: 0.65; }
      .bm-perm-icon { flex: none; display: inline-flex; align-items: center; justify-content: center; }
      .bm-perm-icon svg { width: 14px; height: 14px; }
      .bm-picker-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
      .bm-picker-effort { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0;
        color: var(--dsw-alias-label-caption, var(--dsw-alias-label-tertiary)); flex-shrink: 1000; }
      .bm-picker-chev { flex: none; display: inline-flex; color: var(--dsw-alias-label-caption, var(--dsw-alias-label-tertiary));
        transition: transform 120ms ease; }
      .bm-picker-chev[data-open='true'] { transform: rotate(180deg); }

      .bm-pop-menu { position: absolute; bottom: calc(100% + 8px); z-index: 120; box-sizing: border-box;
        background: var(--dsw-specific-menu, var(--dsw-alias-bg-base));
        backdrop-filter: var(--dsw-menu-backdrop-filter, blur(16px));
        border: 0.5px solid var(--dsw-alias-border-l2);
        border-radius: var(--dsw-radius-lg, 12px);
        box-shadow: var(--dsw-elevation-prominent, 0 12px 32px rgba(0, 0, 0, 0.14));
        color: var(--dsw-alias-label-primary); padding: 4px; display: flex; flex-direction: column; overflow: hidden; }
      .bm-perm-menu { left: 0; width: min(296px, calc(100vw - 32px)); }
      .bm-model-menu { right: 0; width: min(356px, calc(100vw - 32px)); max-height: min(400px, 64vh); }
      .bm-pop-opt { appearance: none; border: 0; background: transparent; font: inherit; width: 100%; box-sizing: border-box;
        border-radius: var(--dsw-radius-md, 8px); min-height: 34px; padding: 6px 8px; text-align: left;
        color: var(--dsw-alias-label-primary); cursor: pointer; display: flex; align-items: center; gap: 8px; }
      .bm-pop-opt:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-pop-opt:disabled { opacity: 0.55; cursor: default; }
      .bm-pop-opt-icon { flex: none; display: inline-flex; color: var(--dsw-alias-label-secondary); }
      .bm-pop-opt-icon svg { width: 15px; height: 15px; }
      .bm-pop-opt-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
      .bm-pop-opt-title { font-size: 13px; line-height: 18px; font-weight: 400; color: var(--dsw-alias-label-primary);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-pop-opt[data-selected='true'] .bm-pop-opt-title { font-weight: 500; }
      .bm-pop-opt-desc { font-size: 11px; line-height: 15px; color: var(--dsw-alias-label-tertiary);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-pop-opt-check { flex: 0 0 14px; display: inline-flex; align-items: center; justify-content: center;
        color: var(--dsw-alias-label-primary); }
      .bm-pop-opt-check svg { width: 14px; height: 14px; }

      .bm-model-search-row { flex: none; display: flex; align-items: center; gap: 4px; padding: 2px 2px 4px;
        border-bottom: 0.5px solid var(--dsw-alias-border-l1, var(--dsw-alias-border-l2)); margin-bottom: 3px; }
      .bm-model-search { flex: 1; min-width: 0; appearance: none; border: 0; outline: none; background: transparent;
        font: inherit; font-size: 12.5px; line-height: 18px; padding: 5px 8px; color: var(--dsw-alias-label-primary); }
      .bm-model-search::placeholder { color: var(--dsw-alias-label-caption, var(--dsw-alias-label-tertiary)); }
      .bm-model-list { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 1px; padding: 2px 0; }
      .bm-model-group-label { font-size: 11px; line-height: 16px; font-weight: 500; color: var(--dsw-alias-label-tertiary);
        padding: 6px 8px 2px; }
      .bm-model-sep { height: 0.5px; background: var(--dsw-alias-border-l1, var(--dsw-alias-border-l2)); margin: 4px 6px; flex: none; }
      .bm-model-effort-bar { flex: none; border-top: 0.5px solid var(--dsw-alias-border-l1, var(--dsw-alias-border-l2));
        padding: 6px 8px 4px; margin-top: 3px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
      .bm-model-effort-label { font-size: 11.5px; color: var(--dsw-alias-label-tertiary); flex: none; }
      .bm-model-effort-pills { display: flex; align-items: center; gap: 3px; flex-wrap: wrap; margin-left: auto; }
      .bm-effort-pill { appearance: none; border: 0; background: transparent; font: inherit; font-size: 11.5px;
        line-height: 18px; padding: 2px 7px; border-radius: var(--dsw-radius-sm, 6px); cursor: pointer;
        color: var(--dsw-alias-label-secondary); }
      .bm-effort-pill:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .bm-effort-pill[data-active='true'] { background: var(--dsw-alias-interactive-bg-hover);
        color: var(--dsw-alias-state-business-primary, var(--dsw-alias-brand-primary)); font-weight: 500; }
      .bm-pop-status { font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-tertiary); padding: 8px; text-align: center; }

      /* Right Rail DSH parity */
      .bm-right-rail { background: var(--dsw-alias-bg-base);
        border-left: 0.5px solid var(--dsw-alias-border-l3, var(--dsw-alias-border-l2)); }
      .bm-rail-tabs { height: 48px; border-bottom: 0.5px solid var(--dsw-alias-border-l3, var(--dsw-alias-border-l2)); }
      .bm-rail-tab[data-active='true'] { color: var(--dsw-alias-state-business-primary, var(--dsw-alias-label-primary)); }
      .bm-rail-tab[data-active='true']::after { background: var(--dsw-alias-state-business-primary, #3964FE); }

      /* 浏览器式多标签（Hermes 风格） */
      .bm-tabbar { display: flex; align-items: center; padding: 6px 8px 0; flex: 0 0 auto; position: relative;
        border-bottom: 0.5px solid var(--dsw-alias-border-l3, var(--dsw-alias-border-l2, #2a2a31));
        background: var(--dsw-alias-bg-base, #131317); }
      .bm-tabbar-strip { display: flex; align-items: flex-end; gap: 4px; overflow-x: auto; flex: 1 1 auto; scrollbar-width: thin; }
      .bm-tab { display: flex; align-items: center; gap: 6px; height: 32px; padding: 0 8px 0 10px; border-radius: 8px 8px 0 0;
        border: 0.5px solid transparent; border-bottom: none; color: var(--dsw-alias-label-secondary); cursor: pointer;
        font-size: 12.5px; max-width: 220px; user-select: none; }
      .bm-tab:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-tab[data-active='true'] { background: var(--dsw-alias-bg-raised, var(--dsw-alias-bg-base));
        color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l2, #2a2a31); }
      .bm-tab-ic { width: 10px; height: 10px; border-radius: 3px; background: var(--dsw-alias-state-business-primary, #3964FE); flex: 0 0 auto; }
      .bm-tab-ic[data-kind='screen'] { background: #22c55e; }
      .bm-tab-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-tab-close { border: none; background: transparent; color: inherit; opacity: .55; cursor: pointer; font-size: 14px;
        line-height: 1; padding: 0 2px; border-radius: 4px; }
      .bm-tab-close:hover { opacity: 1; background: rgba(127,127,127,.22); }
      .bm-tabbar-tail { position: relative; display: flex; align-items: center; padding: 0 4px; }
      .bm-tab-add { width: 28px; height: 28px; border-radius: 7px; border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31);
        background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 17px; line-height: 1; }
      .bm-tab-add:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .bm-tab-picker { position: absolute; top: 34px; right: 0; z-index: 50; min-width: 180px; max-height: 320px; overflow: auto;
        background: var(--dsw-alias-card-fill, #17171c); border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31);
        border-radius: 10px; padding: 6px; box-shadow: 0 12px 32px rgba(0,0,0,.45); display: flex; flex-direction: column; gap: 2px; }
      .bm-tab-pick { text-align: left; border: none; background: transparent; color: var(--dsw-alias-label-primary);
        padding: 8px 10px; border-radius: 7px; cursor: pointer; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .bm-tab-pick:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .bm-screen-tab-inline .bm-modal-head { border-radius: 0; }
      .bm-screen-tab-inline .bm-modal-stage { max-height: none; flex: 1 1 auto; min-height: 0; }

      /* 分栏拖拽调整大小（参考 DSH 三栏） */
      .bm-col-resizer { flex: 0 0 6px; align-self: stretch; cursor: col-resize; position: relative; z-index: 5;
        background: transparent; -webkit-app-region: no-drag; }
      .bm-col-resizer::after { content: ''; position: absolute; top: 0; bottom: 0; left: 2px; width: 2px;
        background: transparent; transition: background .12s ease; }
      .bm-col-resizer:hover::after, .bm-col-resizer:active::after { background: var(--dsw-alias-state-business-primary, #3964FE); }

      /* 顶部可拖拽移动窗口：只在“非交互区”生效，标签/按钮/输入永远可点击。
         不要再给整条 tabbar / 右栏 tab 设 drag —— 它们会吞掉点击、只触发拖窗。 */
      .bm-ds-brand, .bm-pane-head { -webkit-app-region: drag; }
      .bm-pane { position: relative; }
      .bm-pane::before { content: ''; position: absolute; top: 0; left: 0; right: 0;
        height: var(--dsh-frame-top-clearance, 0px); -webkit-app-region: drag; }
      .bm-tab, .bm-tab-close, .bm-tab-add, .bm-tab-picker, .bm-tab-pick,
      .bm-pane-head button, .bm-pane-head input, .bm-pane-collapse,
      .bm-rail-tab, .bm-rail-tabs button { -webkit-app-region: no-drag; }

      /* 空状态：随机形象 + 艺术标题 */
      .bm-empty-companion-host { flex: 1; min-height: 0; display: flex; }
      .bm-empty-companion { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
        gap: 8px; padding: 28px 24px; text-align: center; overflow: auto; }
      .bm-empty-title { font-family: "Snell Roundhand","Segoe Script","Brush Script MT","Kaiti SC","STKaiti","KaiTi","楷体",cursive,serif;
        font-style: italic; font-weight: 700; font-size: clamp(24px, 3vw, 38px); letter-spacing: .05em; line-height: 1.25;
        color: #111418; }
      body[data-ds-dark-theme] .bm-empty-title { color: #9aa3b2; }
      .bm-empty-sub { font-size: 13px; color: var(--dsw-alias-label-tertiary); }
      .bm-companion-stage { margin: 6px 0 0; cursor: pointer; user-select: none; outline: none;
        display: flex; align-items: center; justify-content: center;
        animation: bm-bot-float 4.2s ease-in-out infinite; will-change: transform; }
      .bm-companion-avatar { display: inline-flex; }
      .bm-companion-actions { display: flex; gap: 8px; justify-content: center; margin-top: 4px; }
      .bm-companion-stage:focus-visible { filter: drop-shadow(0 0 10px rgba(122,162,255,.7)); }
      .bm-companion-stage[data-pop='true'] { animation: bm-bot-pop .44s cubic-bezier(.34,1.56,.64,1); }
      .bm-companion-hint { font-size: 12px; color: var(--dsw-alias-label-tertiary); }
      .bm-companion-bots { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin-top: 8px; max-width: 460px; }
      .bm-companion-bot { appearance: none; border: 0.5px solid var(--dsw-alias-border-l2, #2a2a31);
        background: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.08)); color: var(--dsw-alias-label-primary);
        font-size: 12.5px; padding: 7px 14px; border-radius: 999px; cursor: pointer;
        transition: transform .12s ease, background .12s ease; }
      .bm-companion-bot:hover { background: var(--dsw-alias-interactive-bg-hover); transform: translateY(-1px); }
      @keyframes bm-bot-float { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-10px) } }
      @keyframes bm-bot-pop { 0% { transform: scale(1) } 40% { transform: scale(1.14) rotate(-3deg) } 70% { transform: scale(.97) rotate(2deg) } 100% { transform: scale(1) } }
      @media (prefers-reduced-motion: reduce) { .bm-companion-stage { animation: none; } }
      /* Bot model picker — full-width searchable card grid */
      .bm-model-page { display: flex; flex-direction: column; gap: 16px; min-height: 100%; box-sizing: border-box; }
      .bm-model-top { display: flex; flex-direction: column; gap: 12px;
        border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg);
        background: var(--dsw-alias-card-fill); padding: 20px 22px; }
      .bm-model-headline h2 { margin: 0 0 4px; font-size: 18px; line-height: 26px; }
      .bm-model-mode { align-self: flex-start; }
      .bm-model-mode button { font-size: 12px; padding: 6px 16px; }
      .bm-model-toolbar { display: flex; gap: 10px; align-items: center; }
      .bm-model-search { position: relative; flex: 1; display: flex; align-items: center; }
      .bm-model-search-icon { position: absolute; left: 12px; font-size: 17px; color: var(--dsw-alias-label-tertiary); pointer-events: none; }
      .bm-model-search .bm-input { padding-left: 34px; padding-right: 32px; font-size: 14px; height: 40px; }
      .bm-model-search-clear { position: absolute; right: 8px; appearance: none; border: 0; background: transparent;
        color: var(--dsw-alias-label-tertiary); font-size: 18px; line-height: 1; cursor: pointer; padding: 4px 8px; }
      .bm-model-search-clear:hover { color: var(--dsw-alias-label-primary); }
      .bm-model-provider-select { width: 220px; flex: none; height: 40px; }
      .bm-model-meta { display: flex; align-items: center; justify-content: space-between; gap: 12px;
        font-size: 12px; color: var(--dsw-alias-label-tertiary); }
      .bm-model-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
        gap: 14px; align-content: start; flex: 1; }
      .bm-model-card { appearance: none; text-align: left; cursor: pointer; box-sizing: border-box;
        display: flex; flex-direction: column; gap: 8px; min-height: 148px; padding: 18px;
        border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg);
        background: var(--dsw-alias-card-fill); color: var(--dsw-alias-label-primary);
        transition: border-color .12s ease, transform .12s ease, box-shadow .12s ease; }
      .bm-model-card:hover { border-color: var(--dsw-alias-border-selected); transform: translateY(-2px);
        box-shadow: 0 6px 18px rgba(0,0,0,0.08); }
      .bm-model-card[data-active='true'] { border-color: var(--dsw-alias-brand-primary);
        box-shadow: inset 0 0 0 0.5px var(--dsw-alias-brand-primary); }
      .bm-model-card-top { display: flex; align-items: center; gap: 8px; }
      .bm-model-card-name { font-size: 15px; line-height: 22px; font-weight: 600; }
      .bm-model-card-badge { font-size: 10px; line-height: 16px; padding: 1px 7px; border-radius: 999px;
        background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); }
      .bm-model-card-check { margin-left: auto; width: 20px; height: 20px; border-radius: 50%;
        background: var(--dsw-alias-brand-primary); color: #fff; font-size: 12px;
        display: inline-flex; align-items: center; justify-content: center; }
      .bm-model-card-id { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-tertiary);
        font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
      .bm-model-card-desc { margin: 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary);
        display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
      .bm-model-card-tags { display: flex; gap: 6px; flex-wrap: wrap; margin-top: auto; }
      .bm-model-tag { font-size: 10px; line-height: 16px; padding: 1px 7px; border-radius: 5px;
        background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); }
      .bm-model-effort { margin-top: 6px; padding-top: 10px; border-top: 0.5px solid var(--dsw-alias-border-l2); }
      .bm-model-empty { grid-column: 1 / -1; text-align: center; padding: 48px 20px; }
      .bm-model-savebar { position: sticky; bottom: 0; display: flex; align-items: center; justify-content: space-between; gap: 12px;
        padding: 14px 22px; border: 0.5px solid var(--dsw-alias-border-l2); border-radius: var(--dsw-radius-lg);
        background: var(--dsw-alias-card-fill); }
      .bm-model-selection { font-size: 13px; color: var(--dsw-alias-label-secondary); }
      @media (max-width: 680px) {
        .bm-model-toolbar { flex-direction: column; align-items: stretch; }
        .bm-model-provider-select { width: 100%; }
        .bm-model-grid { grid-template-columns: 1fr; }
      }
      ${REMOTE_CSS}
    `

const DS_THEME_CSS = `
      /* ================= Bot Mode: Cue-inspired Messenger Layout (light + dark) =================
         All colors go through --bm-* tokens. Light is the default; DSH dark theme
         (body[data-ds-dark-theme]) swaps the token set, so layout rules stay theme-agnostic. */
      .bm-page-split {
        /* ---- Light tokens (default) ---- */
        --bm-bg: #ffffff;
        --bm-rail-bg: #f4f4f6;
        --bm-tabbar-bg: #f7f7f9;
        --bm-surface: #f7f7f9;
        --bm-surface-2: #f3f3f6;
        --bm-surface-3: #e9e9ee;
        --bm-input-bg: #ffffff;
        --bm-composer-bg: #ffffff;
        --bm-menu-bg: #ffffff;
        --bm-card-bg: #f7f7f9;
        --bm-cta-bg: #f7f7f9;
        --bm-cta-hover: #efeff3;
        --bm-active: #e4e4ea;
        --bm-active-tile: #ffffff;
        --bm-active-tile-shadow: 0 1px 3px rgba(15, 23, 42, 0.08), inset 0 0 0 1px rgba(0, 0, 0, 0.06);
        --bm-border: rgba(0, 0, 0, 0.07);
        --bm-border-strong: rgba(0, 0, 0, 0.12);
        --bm-border-hover: rgba(0, 0, 0, 0.2);
        --bm-hover: rgba(0, 0, 0, 0.045);
        --bm-hover-strong: rgba(0, 0, 0, 0.07);
        --bm-text: #18181b;
        --bm-text-2: #3f3f46;
        --bm-text-3: #71717a;
        --bm-text-4: #a1a1aa;
        --bm-icon: #71717a;
        --bm-bubble-user: #e8edf8;
        --bm-bubble-user-text: #18181b;
        --bm-bubble-bot: #f2f2f5;
        --bm-bubble-bot-text: #1f1f23;
        --bm-bubble-ring: rgba(0, 0, 0, 0.035);
        --bm-code-bg: #f7f7f9;
        --bm-inline-code-bg: rgba(0, 0, 0, 0.055);
        --bm-link: #2563eb;
        --bm-primary-bg: #18181b;
        --bm-primary-fg: #ffffff;
        --bm-primary-hover: #000000;
        --bm-send-off-bg: #e7e7ec;
        --bm-send-off-fg: #a1a1aa;
        --bm-stop-bg: #e7e7ec;
        --bm-harness-bg: #ffffff;
        --bm-harness-hover: #ececf0;
        --bm-shadow-composer: 0 2px 14px rgba(15, 23, 42, 0.07);
        --bm-shadow-menu: 0 12px 32px rgba(15, 23, 42, 0.14);
        --bm-shadow-screen: 0 4px 14px rgba(15, 23, 42, 0.12);
        --bm-accent: #2563eb;
        --bm-accent-bg: rgba(37, 99, 235, 0.1);
        --bm-accent-border: rgba(37, 99, 235, 0.25);
        --bm-ok: #15803d;
        --bm-ok-bg: rgba(22, 163, 74, 0.12);
        --bm-ok-dot: #22c55e;
        --bm-warn: #b45309;
        --bm-warn-bg: rgba(245, 158, 11, 0.15);
        --bm-warn-border: rgba(217, 119, 6, 0.4);
        --bm-danger: #dc2626;
        --bm-danger-bg: rgba(220, 38, 38, 0.08);
        --bm-danger-border: rgba(220, 38, 38, 0.25);
        --bm-muted-bg: rgba(0, 0, 0, 0.06);
        --bm-sky: #0284c7;
        --bm-sky-bg: rgba(14, 165, 233, 0.12);
        --bm-teal: #0d9488;
        --bm-teal-bg: rgba(20, 184, 166, 0.12);
        --bm-hero-bg: linear-gradient(125deg, #f8f9fc 0%, #ffffff 100%);
        --bm-avatar-card-bg: #f4f4f7;

        /* Map DSH design tokens onto the Bot palette so legacy rules follow the theme. */
        --dsw-alias-bg-base: var(--bm-bg);
        --dsw-alias-bg-layer-0: var(--bm-bg);
        --dsw-alias-bg-layer-1: var(--bm-surface);
        --dsw-alias-bg-layer-2: var(--bm-surface-2);
        --dsw-alias-bg-layer-3: var(--bm-surface-3);
        --dsw-alias-card-fill: var(--bm-bg);
        --dsw-alias-border-l1: var(--bm-border);
        --dsw-alias-border-l2: var(--bm-border);
        --dsw-alias-border-l3: var(--bm-border-strong);
        --dsw-alias-border-selected: var(--bm-border-hover);
        --dsw-alias-label-primary: var(--bm-text);
        --dsw-alias-label-secondary: var(--bm-text-2);
        --dsw-alias-label-tertiary: var(--bm-text-3);
        --dsw-alias-label-caption: var(--bm-text-4);
        --dsw-alias-interactive-bg-hover: var(--bm-hover);
        --dsw-alias-interactive-bg-hover-solid: var(--bm-surface-3);
        --dsw-alias-button-elevated-fill: var(--bm-surface-2);
        --dsw-alias-button-floating-hover: var(--bm-surface-3);
        --dsw-alias-button-ghost-active-fill: var(--bm-active);
        --dsw-alias-button-ghost-active-border: var(--bm-border-strong);
        --dsw-alias-button-primary-fill: var(--bm-primary-bg);
        --dsw-alias-button-primary-hover: var(--bm-primary-hover);
        --dsw-alias-label-primary-inverted: var(--bm-primary-fg);
        --dsw-specific-sidebar-fill: var(--bm-rail-bg);
        --dsw-specific-input-major: var(--bm-composer-bg);
        --dsw-specific-menu: var(--bm-menu-bg);
        --dsw-specific-bubble: var(--bm-bubble-user);
        --dsw-specific-selector: var(--bm-hover-strong);
        --dsw-alias-markdown-code-block: var(--bm-code-bg);

        background: var(--bm-bg);
        color: var(--bm-text);
        font-size: 13.5px;
        color-scheme: light;
      }

      /* ---- Dark tokens (DSH dark theme or detected host dark mode) ---- */
      body[data-ds-dark-theme]:not([data-ds-dark-theme='false']):not([data-ds-dark-theme='light']) .bm-page-split:not([data-bm-theme='light']),
      html[data-ds-dark-theme]:not([data-ds-dark-theme='false']):not([data-ds-dark-theme='light']) .bm-page-split:not([data-bm-theme='light']),
      body[data-theme='dark'] .bm-page-split:not([data-bm-theme='light']),
      html[data-theme='dark'] .bm-page-split:not([data-bm-theme='light']),
      body.dark .bm-page-split:not([data-bm-theme='light']),
      html.dark .bm-page-split:not([data-bm-theme='light']),
      .bm-page-split[data-bm-theme='dark'] {
        --bm-bg: #131314;
        --bm-rail-bg: #1c1c1e;
        --bm-tabbar-bg: #171719;
        --bm-surface: #1a1a1d;
        --bm-surface-2: #222225;
        --bm-surface-3: #2a2a2f;
        --bm-input-bg: #141416;
        --bm-composer-bg: #1c1c1f;
        --bm-menu-bg: #1f1f24;
        --bm-card-bg: #1a1a1d;
        --bm-cta-bg: #18181b;
        --bm-cta-hover: #202024;
        --bm-active: #2c2c30;
        --bm-active-tile: #2c2c30;
        --bm-active-tile-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.07);
        --bm-border: rgba(255, 255, 255, 0.075);
        --bm-border-strong: rgba(255, 255, 255, 0.13);
        --bm-border-hover: rgba(255, 255, 255, 0.2);
        --bm-hover: rgba(255, 255, 255, 0.065);
        --bm-hover-strong: rgba(255, 255, 255, 0.09);
        --bm-text: #f3f3f5;
        --bm-text-2: #c4c4cc;
        --bm-text-3: #8c8c96;
        --bm-text-4: #6e6e76;
        --bm-icon: #9a9aa4;
        --bm-bubble-user: #2b2d36;
        --bm-bubble-user-text: #f5f5f7;
        --bm-bubble-bot: #222225;
        --bm-bubble-bot-text: #ececef;
        --bm-bubble-ring: rgba(255, 255, 255, 0.045);
        --bm-code-bg: #161619;
        --bm-inline-code-bg: rgba(255, 255, 255, 0.08);
        --bm-link: #7cb4ff;
        --bm-primary-bg: #f3f3f5;
        --bm-primary-fg: #131314;
        --bm-primary-hover: #ffffff;
        --bm-send-off-bg: #2b2b30;
        --bm-send-off-fg: #6e6e77;
        --bm-stop-bg: #2f2f35;
        --bm-harness-bg: #26262b;
        --bm-harness-hover: #323238;
        --bm-shadow-composer: 0 2px 14px rgba(0, 0, 0, 0.28);
        --bm-shadow-menu: 0 12px 32px rgba(0, 0, 0, 0.56);
        --bm-shadow-screen: 0 4px 16px rgba(0, 0, 0, 0.25);
        --bm-accent: #60a5fa;
        --bm-accent-bg: rgba(59, 130, 246, 0.16);
        --bm-accent-border: rgba(59, 130, 246, 0.3);
        --bm-ok: #4ade80;
        --bm-ok-bg: rgba(34, 197, 94, 0.16);
        --bm-ok-dot: #22c55e;
        --bm-warn: #fbbf24;
        --bm-warn-bg: rgba(245, 158, 11, 0.16);
        --bm-warn-border: rgba(245, 158, 11, 0.45);
        --bm-danger: #f87171;
        --bm-danger-bg: rgba(248, 113, 113, 0.12);
        --bm-danger-border: rgba(248, 113, 113, 0.28);
        --bm-muted-bg: rgba(255, 255, 255, 0.08);
        --bm-sky: #38bdf8;
        --bm-sky-bg: rgba(14, 165, 233, 0.16);
        --bm-teal: #2dd4bf;
        --bm-teal-bg: rgba(20, 184, 166, 0.16);
        --bm-hero-bg: linear-gradient(125deg, #1b1b20 0%, #17171a 100%);
        --bm-avatar-card-bg: #131315;
        color-scheme: dark;
      }

      /* Global button scale inside Bot Mode (matching reference proportions) ---------- */
      .bm-page-split .bm-btn {
        height: 32px; padding: 0 12px; font-size: 13px; line-height: 18px;
        border-radius: 8px; border: 1px solid var(--bm-border-strong);
        background: var(--bm-surface-2); color: var(--bm-text);
        display: inline-flex; align-items: center; justify-content: center; gap: 6px;
        transition: background 110ms ease, border-color 110ms ease, color 110ms ease;
      }
      .bm-page-split .bm-btn:hover:not(:disabled) { background: var(--bm-surface-3); border-color: var(--bm-border-hover); }
      .bm-page-split .bm-btn.primary { background: var(--bm-primary-bg); color: var(--bm-primary-fg); border-color: transparent; font-weight: 500; }
      .bm-page-split .bm-btn.primary:hover:not(:disabled) { background: var(--bm-primary-hover); color: var(--bm-primary-fg); }
      .bm-page-split .bm-btn.danger { color: var(--bm-danger); border-color: var(--bm-danger-border); }
      .bm-page-split .bm-btn.danger:hover:not(:disabled) { background: var(--bm-danger-bg); }
      .bm-page-split .bm-btn.small { height: 28px; padding: 0 10px; font-size: 12px; border-radius: 7px; }
      .bm-page-split .bm-btn.xs { height: 24px; padding: 0 8px; font-size: 11.5px; line-height: 16px; border-radius: 6px; }
      .bm-page-split .bm-input, .bm-page-split .bm-area { background: var(--bm-input-bg); border-color: var(--bm-border-strong); color: var(--bm-text); }

      /* Brand header (expanded sidebar) ----------------------------------------------- */
      .bm-ds-brand { display: flex; align-items: center; gap: 8px; min-height: 34px;
        padding: 2px 6px 4px; color: var(--bm-text); user-select: none; }
      .bm-ds-brand-name { display: inline-flex; align-items: center; gap: 6px; min-width: 0; }
      .bm-ds-brand-word { font-size: 16px; line-height: 20px; font-weight: 700; letter-spacing: -0.02em; }
      .bm-ds-brand-tag { font-size: 9.5px; line-height: 15px; font-weight: 700; letter-spacing: .07em;
        padding: 0 6px; border-radius: 5px; color: var(--bm-accent);
        background: var(--bm-accent-bg); border: 1px solid var(--bm-accent-border); }

      /* Left Navigation Rail & Expanded Sidebar --------------------------------------- */
      .bm-page-split > .bm-pane {
        width: 256px;
        background: var(--bm-rail-bg);
        border-right: 1px solid var(--bm-border);
        padding: calc(var(--dsh-frame-top-clearance, 0px) + 10px) 10px 12px;
        gap: 8px;
        transition: width 180ms ease, padding 180ms ease;
      }
      .bm-page-split > .bm-pane[data-collapsed='true'] {
        width: 64px;
        flex: 0 0 64px;
        padding: calc(var(--dsh-frame-top-clearance, 0px) + 10px) 8px 12px;
        gap: 10px;
        align-items: center;
      }
      .bm-pane .bm-pane-head { min-height: 34px; padding: 0 4px; }
      .bm-pane[data-collapsed='true'] .bm-pane-head-rail {
        width: 100%; min-height: 36px; padding: 0;
        display: flex; align-items: center; justify-content: center;
      }
      .bm-pane-rail { gap: 8px; padding: 2px 0; }
      .bm-pane[data-collapsed='true'] .bm-rail-plus-btn {
        width: 36px; height: 36px; border-radius: 10px; padding: 0;
        color: var(--bm-icon); background: transparent;
      }
      .bm-pane[data-collapsed='true'] .bm-rail-plus-btn:hover { background: var(--bm-hover-strong); color: var(--bm-text); }
      .bm-pane[data-collapsed='true'] .bm-rail-avatar-tile {
        width: 46px; height: 46px; border-radius: 13px; padding: 0;
        background: transparent; color: var(--bm-text);
        transition: background 120ms ease, transform 120ms ease;
      }
      .bm-pane[data-collapsed='true'] .bm-rail-avatar-tile:hover { background: var(--bm-hover); }
      .bm-pane[data-collapsed='true'] .bm-rail-avatar-tile[data-active='true'] {
        background: var(--bm-active-tile);
        box-shadow: var(--bm-active-tile-shadow);
      }
      .bm-pane[data-collapsed='true'] .bm-pane-rail-btn[data-active='true']::after { content: none; }
      .bm-rail-group-av { width: 34px; height: 34px; border-radius: 11px; font-size: 14px; font-weight: 600; }
      .bm-pane-rail-dot {
        right: 4px; bottom: 4px; width: 8px; height: 8px;
        background: var(--bm-ok-dot); border: 2px solid var(--bm-rail-bg);
      }
      .bm-pane-rail-sep { width: 26px; height: 1px; background: var(--bm-border-strong); margin: 4px 0; }
      .bm-pane[data-collapsed='true'] .bm-pane-rail-foot { border-top: 0; padding-top: 6px; gap: 6px; }
      .bm-pane[data-collapsed='true'] .bm-rail-tool-btn {
        width: 38px; height: 38px; border-radius: 10px; padding: 0;
        color: var(--bm-icon); background: transparent;
      }
      .bm-pane[data-collapsed='true'] .bm-rail-tool-btn:hover { background: var(--bm-hover-strong); color: var(--bm-text); }
      .bm-pane[data-collapsed='true'] .bm-rail-tool-btn[data-active='true'] { background: var(--bm-active); color: var(--bm-text); }
      .bm-pane[data-collapsed='true'] .bm-rail-harness-btn {
        width: 36px; height: 36px; border-radius: 999px; margin-top: 2px;
        background: var(--bm-harness-bg); border: 1px solid var(--bm-border-strong); color: var(--bm-text-2);
      }
      .bm-pane[data-collapsed='true'] .bm-rail-harness-btn:hover { background: var(--bm-harness-hover); color: var(--bm-text); }

      /* Expanded sidebar internals */
      .bm-new-bot-btn { height: 36px; border-radius: 10px; font-size: 13px; font-weight: 500;
        background: var(--bm-bg); border: 1px solid var(--bm-border-strong); color: var(--bm-text); box-shadow: none; }
      .bm-new-bot-btn:hover { background: var(--bm-surface-3); }
      .bm-pane .bm-search { border-radius: 9px; background: var(--bm-input-bg); border: 1px solid var(--bm-border);
        color: var(--bm-text); font-size: 12.5px; padding: 6px 10px; }
      .bm-pane .bm-search:hover { background: var(--bm-input-bg); }
      .bm-pane .bm-search:focus { background: var(--bm-input-bg); border-color: var(--bm-border-hover); }
      .bm-pane .bm-section { font-size: 11.5px; font-weight: 500; color: var(--bm-text-3); padding: 12px 8px 4px; }
      .bm-pane .bm-frow { min-height: 46px; padding: 7px 9px; border-radius: 10px; }
      .bm-pane .bm-frow:hover { background: var(--bm-hover); }
      .bm-pane .bm-frow[data-active='true'] { background: var(--bm-active); box-shadow: none; }
      .bm-pane .bm-frow-name { font-size: 13px; font-weight: 500; color: var(--bm-text); }
      .bm-pane .bm-frow-preview { font-size: 11.5px; color: var(--bm-text-3); }
      .bm-pane .bm-pane-foot { border-top: 1px solid var(--bm-border); padding-top: 8px; }
      .bm-pane-foot-btn { font-size: 12.5px; height: 32px; border-radius: 8px; color: var(--bm-text-2); }
      .bm-pane-foot-btn:hover, .bm-pane-foot-btn[data-active='true'] { background: var(--bm-hover-strong); color: var(--bm-text); }

      /* Compact Multi-tab Bar (only shown when >1 tabs / screen / settings / form) ---- */
      .bm-page-split .bm-detail-col { background: var(--bm-bg); }
      .bm-page-split .bm-tabbar {
        min-height: 40px; padding: 6px 12px 0;
        background: var(--bm-tabbar-bg); border-bottom: 1px solid var(--bm-border);
      }
      .bm-page-split .bm-tab {
        height: 32px; padding: 0 10px 0 12px; border-radius: 9px 9px 0 0;
        font-size: 12.5px; color: var(--bm-text-3); border: 1px solid transparent; border-bottom: 0;
      }
      .bm-page-split .bm-tab:hover { background: var(--bm-hover); }
      .bm-page-split .bm-tab[data-active='true'] { background: var(--bm-bg); color: var(--bm-text); border-color: var(--bm-border); }
      .bm-page-split .bm-tab-add {
        width: 28px; height: 28px; border-radius: 8px; font-size: 16px;
        border: 1px solid var(--bm-border); color: var(--bm-icon);
      }
      .bm-page-split .bm-tab-add:hover { background: var(--bm-hover-strong); color: var(--bm-text); }
      .bm-page-split .bm-tab-picker { background: var(--bm-menu-bg); border-color: var(--bm-border-strong); box-shadow: var(--bm-shadow-menu); }
      .bm-page-split .bm-tab-pick { font-size: 12.5px; color: var(--bm-text); }
      .bm-page-split .bm-tab-pick:hover { background: var(--bm-hover-strong); }

      /* Center Conversation Column ------------------------------------------------------ */
      .bm-chat-dm {
        background: var(--bm-bg);
        --dsh-chat-content-width: 720px;
        --dsh-composer-card-max-width: 720px;
      }
      .bm-chat .bm-chat-head,
      .bm-chat-dm .bm-chat-head {
        height: 48px; min-height: 48px; padding: 0 16px; gap: 9px;
        background: var(--bm-bg); border-bottom: 1px solid var(--bm-border);
        -webkit-app-region: drag;
      }
      .bm-chat .bm-chat-head button,
      .bm-chat-dm .bm-chat-head button,
      .bm-prof-head button { -webkit-app-region: no-drag; }
      .bm-chat .bm-msg-bot {
        background: var(--bm-bubble-bot); border: 0; border-radius: 16px; padding: 11px 15px;
        font-size: 13.5px; line-height: 1.62; color: var(--bm-bubble-bot-text);
        box-shadow: inset 0 0 0 0.5px var(--bm-bubble-ring);
      }
      .bm-chat .bm-msg-user {
        background: var(--bm-bubble-user); border: 0; border-radius: 16px; padding: 10px 15px;
        font-size: 13.5px; line-height: 1.6; color: var(--bm-bubble-user-text);
      }
      .bm-compose-wrap .bm-send-btn {
        width: 30px; height: 30px; border-radius: 50%; transform: none;
        background: var(--bm-primary-bg); color: var(--bm-primary-fg);
      }
      .bm-compose-wrap .bm-send-btn:disabled { background: var(--bm-send-off-bg); color: var(--bm-send-off-fg); opacity: 1; }
      .bm-compose-wrap .bm-compose-row { padding: 2px 2px 0; }
      .bm-chat-dm .bm-chat-title {
        display: flex; flex-direction: row; align-items: center; gap: 8px; flex: 1; min-width: 0;
      }
      .bm-chat-dm .bm-chat-title .bm-name {
        font-size: 14px; line-height: 20px; font-weight: 600; color: var(--bm-text); letter-spacing: -0.01em;
      }
      .bm-chat-dm .bm-chat-status { font-size: 12px; color: var(--bm-accent); }
      .bm-head-pill-btn {
        appearance: none; height: 28px; padding: 0 11px; border-radius: 999px;
        border: 1px solid var(--bm-border-strong); background: var(--bm-hover);
        color: var(--bm-text); font: inherit; font-size: 12px; font-weight: 500; cursor: pointer;
        transition: background 110ms ease, border-color 110ms ease;
      }
      .bm-head-pill-btn:hover { background: var(--bm-hover-strong); border-color: var(--bm-border-hover); }
      .bm-head-card-btn {
        width: 30px; height: 30px; border-radius: 8px;
        border: 1px solid var(--bm-border-strong);
        background: transparent; color: var(--bm-icon);
      }
      .bm-head-card-btn:hover { background: var(--bm-hover-strong); color: var(--bm-text); border-color: var(--bm-border-hover); }
      .bm-head-card-btn[data-active='true'] { background: var(--bm-hover); color: var(--bm-text); border-color: var(--bm-border-hover); }

      /* Messages feed & bubbles */
      .bm-chat-dm .bm-log { padding: 16px 20px 24px; }
      .bm-chat-dm .bm-flow { width: 100%; max-width: 720px; margin: 0 auto; gap: 0; }
      .bm-chat-dm .bm-flow > * + * { margin-top: 6px; }
      .bm-chat-dm .bm-flow > .bm-msg + .bm-turn,
      .bm-chat-dm .bm-flow > .bm-turn + .bm-msg,
      .bm-chat-dm .bm-flow > .bm-turn + .bm-turn { margin-top: 12px; }
      .bm-time-sep {
        align-self: center;
        font-size: 11.5px; line-height: 16px; font-weight: 400;
        color: var(--bm-text-4);
        margin: 16px 0 10px !important;
        user-select: none;
      }
      .bm-chat-dm .bm-flow > .bm-time-sep:first-child { margin-top: 4px !important; }

      .bm-chat-dm .bm-msg-user {
        align-self: flex-end;
        max-width: min(80%, 520px);
        background: var(--bm-bubble-user);
        color: var(--bm-bubble-user-text);
        border: 0;
        border-radius: 16px;
        padding: 10px 15px;
        font-size: 13.5px;
        line-height: 1.6;
      }
      .bm-chat-dm .bm-turn { display: flex; flex-direction: column; gap: 6px; width: 100%; }
      .bm-bubble-row { display: flex; align-items: center; gap: 8px; max-width: 100%; }
      .bm-chat-dm .bm-assistant-bubble {
        background: var(--bm-bubble-bot);
        color: var(--bm-bubble-bot-text);
        border-radius: 16px;
        padding: 11px 15px;
        max-width: min(85%, 560px);
        font-size: 13.5px;
        line-height: 1.62;
        box-shadow: inset 0 0 0 0.5px var(--bm-bubble-ring);
      }
      .bm-chat-dm .bm-assistant-bubble:has(.bm-code, .bm-table-wrap, .bm-artifact, .bm-metrics-card, .bm-vault-card) {
        max-width: min(94%, 670px);
      }
      .bm-chat-dm .bm-md-p { margin: 0 0 8px; }
      .bm-chat-dm .bm-md-heading { font-size: 14.5px; font-weight: 600; margin: 12px 0 6px; }
      .bm-chat-dm .bm-code { border-radius: 10px; background: var(--bm-code-bg); border-color: var(--bm-border-strong); }
      .bm-chat-dm .bm-code pre { line-height: 19px; }
      .bm-chat-dm .bm-inline-code { background: var(--bm-inline-code-bg); border-color: var(--bm-border); font-size: 12px; }
      .bm-chat-dm .bm-md a { color: var(--bm-link); text-decoration: underline; text-underline-offset: 2px; }
      .bm-bubble-actions {
        opacity: 0; display: inline-flex; align-items: center; gap: 3px; flex: none;
        transition: opacity 120ms ease;
      }
      .bm-bubble-row:hover .bm-bubble-actions,
      .bm-bubble-actions:focus-within { opacity: 1; }
      .bm-bubble-act {
        appearance: none; border: 0; background: transparent;
        width: 26px; height: 26px; border-radius: 7px; padding: 0;
        color: var(--bm-text-3); cursor: pointer;
        display: inline-flex; align-items: center; justify-content: center;
      }
      .bm-bubble-act:hover { background: var(--bm-hover-strong); color: var(--bm-text); }

      .bm-chat-hero { padding: 64px 16px 32px; gap: 10px; }
      .bm-chat-hero-title { font-size: 20px; line-height: 26px; font-weight: 600; color: var(--bm-text); }
      .bm-chat-hero-sub { font-size: 13px; color: var(--bm-text-3); }

      /* Bottom Pill Composer ---------------------------------------------------------- */
      .bm-compose-seat {
        padding: 4px 20px 16px;
        background: linear-gradient(180deg, transparent 0%, var(--bm-bg) 24%);
      }
      .bm-compose-seat .bm-compose,
      .bm-compose-wrap .bm-compose {
        max-width: 720px; margin: 0 auto;
        border-radius: 22px;
        background: var(--bm-composer-bg);
        border: 1px solid var(--bm-border-strong);
        padding: 7px 10px 7px 10px;
        gap: 4px;
        box-shadow: var(--bm-shadow-composer);
        transition: border-color 140ms ease;
      }
      .bm-compose-seat .bm-compose:focus-within,
      .bm-compose-wrap .bm-compose:focus-within { border-color: var(--bm-border-hover); }
      .bm-compose-main { display: flex; align-items: flex-end; gap: 8px; width: 100%; }
      .bm-compose-seat .bm-compose-scroll { flex: 1; min-width: 0; padding: 2px 2px; }
      .bm-compose-seat .bm-compose textarea,
      .bm-compose-wrap .bm-compose textarea {
        font-size: 13.5px; line-height: 22px; min-height: 24px; max-height: 120px;
        padding: 2px 0; color: var(--bm-text);
      }
      .bm-compose-seat .bm-compose textarea::placeholder,
      .bm-compose-wrap .bm-compose textarea::placeholder { color: var(--bm-text-4); }
      .bm-compose-seat .bm-attach-btn {
        width: 30px; height: 30px; border-radius: 50%; margin-bottom: 1px;
        background: transparent; color: var(--bm-icon);
      }
      .bm-compose-seat .bm-attach-btn:hover:not(:disabled) { background: var(--bm-hover-strong); color: var(--bm-text); }
      .bm-compose-seat .bm-send-btn {
        width: 30px; height: 30px; border-radius: 50%; transform: none; margin-bottom: 1px;
        background: var(--bm-primary-bg); color: var(--bm-primary-fg);
      }
      .bm-compose-seat .bm-send-btn:hover:not(:disabled) { background: var(--bm-primary-hover); }
      .bm-compose-seat .bm-send-btn:disabled { background: var(--bm-send-off-bg); color: var(--bm-send-off-fg); opacity: 1; }
      .bm-compose-seat .bm-stop-btn {
        width: 30px; height: 30px; border-radius: 50%; transform: none; margin-bottom: 1px;
        background: var(--bm-stop-bg); color: var(--bm-text); font-size: 12px;
      }
      .bm-compose-seat .bm-compose-row { padding: 2px 2px 0 34px; gap: 8px; min-height: 24px; }
      .bm-compose-seat .bm-perm-trigger,
      .bm-compose-seat .bm-model-trigger {
        height: 24px; font-size: 12px; line-height: 18px; color: var(--bm-text-3);
        padding: 0 6px; border-radius: 6px;
      }
      .bm-compose-seat .bm-perm-trigger:hover:not(:disabled),
      .bm-compose-seat .bm-model-trigger:hover:not(:disabled) { background: var(--bm-hover); color: var(--bm-text); }
      .bm-pop-menu {
        background: var(--bm-menu-bg); border: 1px solid var(--bm-border-strong);
        box-shadow: var(--bm-shadow-menu);
      }

      /* Right Profile / Inspector Drawer ---------------------------------------------- */
      .bm-prof-rail {
        width: 328px;
        background: var(--bm-bg);
        border-left: 1px solid var(--bm-border);
        display: flex; flex-direction: column;
        overflow: hidden;
        animation: bm-rail-slide 200ms ease;
      }
      @keyframes bm-rail-slide { from { opacity: 0; transform: translateX(14px); } }
      @media (max-width: 1020px) { .bm-prof-rail { width: 280px; } }
      @media (max-width: 820px) { .bm-prof-rail { display: none; } }

      .bm-prof-head {
        height: 48px; min-height: 48px; padding: 0 12px 0 18px;
        display: flex; align-items: center; justify-content: space-between; gap: 8px;
        border-bottom: 1px solid var(--bm-border); flex: none;
        -webkit-app-region: drag;
      }
      .bm-prof-head-title { font-size: 14.5px; line-height: 20px; font-weight: 600; color: var(--bm-text); }
      .bm-prof-head-acts { display: flex; align-items: center; gap: 2px; }
      .bm-prof-hbtn {
        appearance: none; border: 0; background: transparent;
        width: 28px; height: 28px; border-radius: 7px; padding: 0;
        color: var(--bm-icon); cursor: pointer;
        display: inline-flex; align-items: center; justify-content: center;
        transition: background 110ms ease, color 110ms ease;
      }
      .bm-prof-hbtn:hover { background: var(--bm-hover-strong); color: var(--bm-text); }

      .bm-prof-body {
        flex: 1; min-height: 0; overflow-y: auto;
        padding: 18px 18px 28px;
        display: flex; flex-direction: column;
      }
      .bm-prof-hero { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 6px 0 18px; }
      .bm-prof-hero-name { margin-top: 10px; font-size: 15px; line-height: 21px; font-weight: 600; color: var(--bm-text); }
      .bm-prof-hero-role { margin-top: 2px; font-size: 12px; line-height: 17px; color: var(--bm-text-3); }

      /* Computer / Virtual Screen section */
      .bm-prof-comp { display: flex; flex-direction: column; }
      .bm-prof-comp-head { display: flex; align-items: center; gap: 8px; margin-bottom: 10px; }
      .bm-prof-comp-title {
        font-size: 13px; line-height: 18px; font-weight: 500; color: var(--bm-text);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      .bm-prof-badge { font-size: 11px; line-height: 16px; font-weight: 500; padding: 1px 7px; border-radius: 6px; white-space: nowrap; flex: none; }
      .bm-prof-badge[data-tone='info'] { background: var(--bm-accent-bg); color: var(--bm-accent); }
      .bm-prof-badge[data-tone='ok'] { background: var(--bm-ok-bg); color: var(--bm-ok); }
      .bm-prof-badge[data-tone='warn'] { background: var(--bm-warn-bg); color: var(--bm-warn); }
      .bm-prof-badge[data-tone='muted'] { background: var(--bm-muted-bg); color: var(--bm-text-3); }
      .bm-prof-comp-more { margin-left: auto; }

      /* The preview frame itself stays dark in both themes: it shows a real desktop. */
      .bm-prof-screen-card {
        aspect-ratio: 16 / 10;
        border-radius: 14px;
        border: 1px solid var(--bm-border-strong);
        background: radial-gradient(circle at 25% 25%, #1b6f8c 0%, #0f5068 52%, #0a3446 100%);
        cursor: pointer;
        position: relative;
        overflow: hidden;
        box-shadow: var(--bm-shadow-screen);
        transition: border-color 140ms ease, transform 140ms ease;
      }
      .bm-prof-screen-card:hover { border-color: var(--bm-border-hover); }
      .bm-prof-screen-card .bm-screen-img[data-stopped='true'] { opacity: 0.72; filter: none; }
      .bm-prof-screen-empty {
        display: flex; flex-direction: column; align-items: center; justify-content: center;
        gap: 6px; color: rgba(226, 242, 248, 0.78); font-size: 12px;
      }
      .bm-prof-screen-hover {
        position: absolute; right: 10px; bottom: 10px;
        padding: 4px 10px; border-radius: 999px;
        background: rgba(15, 18, 24, 0.78); backdrop-filter: blur(8px);
        border: 1px solid rgba(255, 255, 255, 0.16);
        color: #f3f3f5; font-size: 11.5px; font-weight: 500;
        opacity: 0; transform: translateY(2px);
        transition: opacity 130ms ease, transform 130ms ease;
        pointer-events: none;
      }
      .bm-prof-screen-card:hover .bm-prof-screen-hover { opacity: 1; transform: translateY(0); }

      .bm-prof-comp-cta {
        margin-top: 10px;
        width: 100%; height: 44px; padding: 0 14px;
        border-radius: 12px;
        border: 1px solid var(--bm-border-strong);
        background: var(--bm-cta-bg);
        color: var(--bm-text);
        font: inherit; font-size: 13px; font-weight: 500;
        display: flex; align-items: center; gap: 10px;
        cursor: pointer; text-align: left;
        transition: background 120ms ease, border-color 120ms ease;
      }
      .bm-prof-comp-cta:hover:not(:disabled) { background: var(--bm-cta-hover); border-color: var(--bm-border-hover); }
      .bm-prof-comp-cta:disabled { opacity: 0.5; cursor: not-allowed; }
      .bm-prof-comp-cta[data-tone='warn'] { border-color: var(--bm-warn-border); background: var(--bm-warn-bg); color: var(--bm-warn); }
      .bm-prof-comp-cta-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

      /* Terminal + start/stop action group */
      .bm-prof-comp-actions { display: flex; align-items: stretch; gap: 8px; margin-top: 10px; }
      .bm-prof-comp-actions .bm-prof-comp-cta { margin-top: 0; height: 44px; }
      .bm-prof-comp-toggle {
        flex: none; width: 44px; height: 44px; border-radius: 12px;
        border: 1px solid var(--bm-border-strong); background: var(--bm-cta-bg);
        color: var(--bm-text); cursor: pointer;
        display: flex; align-items: center; justify-content: center;
        transition: background 120ms ease, border-color 120ms ease, color 120ms ease;
      }
      .bm-prof-comp-toggle:hover:not(:disabled) { background: var(--bm-cta-hover); border-color: var(--bm-border-hover); }
      .bm-prof-comp-toggle:disabled { opacity: 0.5; cursor: not-allowed; }
      .bm-prof-comp-toggle[data-running='true'] { color: #dc2626; border-color: color-mix(in srgb, #dc2626 40%, var(--bm-border-strong)); }
      body[data-ds-dark-theme] .bm-prof-comp-toggle[data-running='true'] { color: #ff7b72; }

      /* Assets & Configuration lists */
      .bm-prof-section { margin-top: 20px; display: flex; flex-direction: column; }
      .bm-prof-section-label { font-size: 12px; line-height: 16px; font-weight: 500; color: var(--bm-text-3); margin-bottom: 4px; padding: 0 2px; }
      .bm-prof-list { display: flex; flex-direction: column; }
      .bm-prof-item-wrap { border-bottom: 1px solid var(--bm-border); }
      .bm-prof-item-wrap:last-child { border-bottom: 0; }
      .bm-prof-row {
        appearance: none; border: 0; background: transparent;
        width: 100%; min-height: 46px; padding: 7px 4px; box-sizing: border-box;
        display: flex; align-items: center; gap: 11px;
        color: var(--bm-text); font: inherit; font-size: 13.5px; text-align: left;
        cursor: pointer; border-radius: 8px;
        transition: background 100ms ease;
      }
      .bm-prof-row:hover { background: var(--bm-hover); }
      .bm-prof-row-static { cursor: default; }
      .bm-prof-row-static:hover { background: transparent; }
      .bm-prof-row-main {
        appearance: none; border: 0; background: transparent;
        flex: 1; min-width: 0; display: flex; align-items: center; gap: 11px;
        padding: 4px 0; color: inherit; font: inherit; text-align: left; cursor: pointer;
      }
      .bm-prof-ricon { width: 24px; height: 24px; border-radius: 7px; flex: none; display: inline-flex; align-items: center; justify-content: center; }
      .bm-prof-ricon[data-tone='blue'] { background: var(--bm-accent-bg); color: var(--bm-accent); }
      .bm-prof-ricon[data-tone='sky'] { background: var(--bm-sky-bg); color: var(--bm-sky); }
      .bm-prof-ricon[data-tone='teal'] { background: var(--bm-teal-bg); color: var(--bm-teal); }
      .bm-prof-ricon[data-tone='amber'] { background: var(--bm-warn-bg); color: var(--bm-warn); }
      .bm-prof-ricon[data-tone='neutral'] { background: transparent; color: var(--bm-text-2); }
      .bm-prof-row-label {
        flex: 1; min-width: 0; font-size: 13.5px; line-height: 20px; font-weight: 400; color: var(--bm-text);
        overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      .bm-prof-row-val {
        font-size: 12.5px; line-height: 18px; color: var(--bm-text-3); flex: none;
        max-width: 145px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
      }
      .bm-prof-count-pill { font-size: 11px; line-height: 16px; padding: 0 6px; border-radius: 999px; background: var(--bm-muted-bg); color: var(--bm-text-2); flex: none; }
      .bm-prof-chev { font-size: 16px; line-height: 1; color: var(--bm-text-4); flex: none; transition: transform 140ms ease; }
      .bm-prof-chev[data-open='true'] { transform: rotate(90deg); }
      .bm-prof-add-btn {
        appearance: none;
        height: 28px; padding: 0 12px; border-radius: 999px;
        border: 1px solid var(--bm-border-strong);
        background: transparent; color: var(--bm-text);
        font: inherit; font-size: 12px; line-height: 16px; font-weight: 500;
        cursor: pointer; white-space: nowrap; flex: none;
        transition: background 110ms ease, border-color 110ms ease;
      }
      .bm-prof-add-btn:hover { background: var(--bm-hover-strong); border-color: var(--bm-border-hover); }
      .bm-prof-drawer { padding: 4px 2px 12px; display: flex; flex-direction: column; gap: 8px; }
      .bm-prof-files-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .bm-prof-files-list { display: flex; flex-direction: column; gap: 6px; }

      /* Dropdown menus in Profile header & Computer section */
      .bm-prof-menu-wrap { position: relative; }
      .bm-prof-menu {
        position: absolute; top: calc(100% + 4px); right: 0; min-width: 158px; z-index: 70;
        padding: 4px; border-radius: 11px;
        background: var(--bm-menu-bg); border: 1px solid var(--bm-border-strong);
        box-shadow: var(--bm-shadow-menu);
        display: flex; flex-direction: column; gap: 2px;
      }
      .bm-prof-menu-item {
        appearance: none; border: 0; background: transparent;
        width: 100%; box-sizing: border-box;
        padding: 7px 10px; border-radius: 7px;
        color: var(--bm-text); font: inherit; font-size: 12.5px; line-height: 18px;
        text-align: left; cursor: pointer; white-space: nowrap;
      }
      .bm-prof-menu-item:hover:not(:disabled) { background: var(--bm-hover-strong); }
      .bm-prof-menu-item:disabled { opacity: 0.48; cursor: default; }
      .bm-prof-menu-item.danger { color: var(--bm-danger); }
      .bm-prof-menu-item.danger:hover:not(:disabled) { background: var(--bm-danger-bg); }

      /* Host mini card & Routine cards inside Profile drawers */
      .bm-prof-rail .bm-host-mini { background: var(--bm-card-bg); border: 1px solid var(--bm-border); border-radius: 10px; padding: 10px 11px; }
      .bm-prof-rail .bm-rcard { background: var(--bm-card-bg); border: 1px solid var(--bm-border); border-radius: 10px; padding: 9px 10px; gap: 4px; }
      .bm-prof-rail .bm-rc-form { background: var(--bm-card-bg); border: 1px solid var(--bm-border-strong); border-radius: 10px; }
      .bm-prof-rail .bm-routine { background: var(--bm-card-bg); border-color: var(--bm-border); }
      .bm-prof-rail .bm-act-chip { background: var(--bm-muted-bg); color: var(--bm-text-2); }
      .bm-prof-rail .bm-sys-bar { background: var(--bm-muted-bg); }
      .bm-prof-notice { margin-top: 8px; padding: 7px 10px; border-radius: 8px; font-size: 12px; line-height: 1.45;
        background: var(--bm-ok-bg); color: var(--bm-ok); }

      /* Empty state companion -------------------------------------------------------- */
      .bm-empty-companion { justify-content: flex-start; padding: clamp(28px, 6vh, 68px) 28px 40px; }
      .bm-empty-welcome { width: min(740px, 100%); margin: 0 auto; text-align: left; }
      .bm-empty-eyebrow { color: var(--bm-accent); font-size: 11px; line-height: 16px; font-weight: 600; letter-spacing: .1em; margin-bottom: 7px; }
      .bm-page-split .bm-empty-welcome .bm-empty-title { font-family: inherit; font-style: normal; font-weight: 650; font-size: clamp(22px, 2.4vw, 28px);
        letter-spacing: -.03em; line-height: 1.25; color: var(--bm-text); }
      .bm-page-split .bm-empty-sub { margin: 7px 0 0; font-size: 13px; line-height: 20px; color: var(--bm-text-3); }
      .bm-empty-hero { display: flex; align-items: center; gap: clamp(18px, 4vw, 36px); margin-top: 24px;
        padding: 22px 26px; border-radius: 16px; text-align: left; border: 1px solid var(--bm-border);
        background: var(--bm-hero-bg); }
      .bm-empty-avatar-card { flex: 0 0 180px; min-height: 168px; border-radius: 13px; display: flex; flex-direction: column;
        align-items: center; justify-content: center; background: var(--bm-avatar-card-bg); border: 1px solid var(--bm-border); }
      .bm-empty-avatar-card .bm-companion-stage { margin: 0; }
      .bm-empty-avatar-card .bm-companion-hint { font-size: 11px; line-height: 16px; color: var(--bm-text-3); }
      .bm-empty-hero-copy { min-width: 0; flex: 1; }
      .bm-empty-hero-copy h2 { margin: 0; font-size: 16px; line-height: 23px; font-weight: 600; color: var(--bm-text); }
      .bm-empty-hero-copy p { max-width: 400px; margin: 7px 0 16px; color: var(--bm-text-3); font-size: 13px; line-height: 20px; }
      .bm-empty-recent { margin-top: 22px; }
      .bm-empty-recent-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;
        color: var(--bm-text-2); font-size: 12px; font-weight: 500; }
      .bm-empty-recent-head span:last-child { color: var(--bm-text-4); font-size: 11px; font-weight: 400; }
      .bm-empty-bot-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
      .bm-empty-bot { appearance: none; min-width: 0; display: flex; align-items: center; gap: 10px; padding: 10px 12px;
        color: var(--bm-text); font: inherit; font-size: 13px; text-align: left; cursor: pointer;
        border: 1px solid var(--bm-border); border-radius: 11px; background: var(--bm-card-bg);
        transition: border-color 120ms ease, transform 120ms ease, background 120ms ease; }
      .bm-empty-bot:hover { border-color: var(--bm-border-hover); background: var(--bm-surface-3); transform: translateY(-1px); }
      .bm-empty-bot > span:nth-child(2) { min-width: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .bm-empty-bot-arrow { color: var(--bm-text-4); font-size: 14px; }
      @media (max-width: 760px) {
        .bm-empty-hero { padding: 16px; gap: 14px; }
        .bm-empty-avatar-card { flex-basis: 130px; min-height: 150px; }
        .bm-empty-avatar-card .bm-companion-stage { transform: scale(.82); }
      }
      @media (max-width: 520px) {
        .bm-empty-companion { padding: 24px 16px; }
        .bm-empty-hero { flex-direction: column; align-items: stretch; }
        .bm-empty-avatar-card { min-height: 125px; flex-basis: auto; }
        .bm-empty-bot-list { grid-template-columns: 1fr; }
      }
    `
    return {
      inject: ['slots', 'layout', 'locale', 'sessions', 'uiWorkspace'],
      apply(ctx) {
        const resolveBotmodeBase = () => {
          try {
            if (typeof document !== 'undefined') {
              const pluginScript = document.querySelector('script[src*="plugins/??"], link[href*="plugins/??"]')
              const rawUrl = pluginScript && (pluginScript.src || pluginScript.href)
              if (rawUrl) {
                const parsed = new URL(rawUrl, document.baseURI)
                const idx = parsed.pathname.indexOf('/plugins/')
                if (idx >= 0) return parsed.pathname.slice(0, idx).replace(/\/+$/, '')
              }
              const assetScript = document.querySelector('script[src*="/assets/index-"]')
              if (assetScript && assetScript.src) {
                const parsed = new URL(assetScript.src, document.baseURI)
                const idx = parsed.pathname.indexOf('/assets/')
                if (idx >= 0) return parsed.pathname.slice(0, idx).replace(/\/+$/, '')
              }
              if (document.baseURI) {
                return new URL('./', document.baseURI).pathname.replace(/\/+$/, '')
              }
            }
          } catch {}
          return ''
        }
        const BOTMODE_BASE = resolveBotmodeBase()
        const botmodeApi = (subPath) => `${BOTMODE_BASE}/botmode/api/${String(subPath || '').replace(/^\/+/, '')}`
        const sessions = ctx.get('sessions')
        let workspaceStore
        try { workspaceStore = ctx.get('workspaces') } catch (_error) { workspaceStore = undefined }
        const locale = ctx.get('locale')
        const hostStore = createStore({ state: null, status: 'loading', error: '' })
        const modelStore = createStore({ status: 'idle', catalog: null, error: '' })
        const avatarEngineStore = createStore({
          status: window.__DSH_AVATAR_ENGINE__ ? 'ready' : 'idle',
          engine: window.__DSH_AVATAR_ENGINE__ || null,
        })
        const xtermStore = createStore({
          status: window.__DSH_XTERM__ ? 'ready' : 'idle',
          xterm: window.__DSH_XTERM__ || null,
        })
        let xtermPromise = null
        const ensureXtermBundle = () => {
          if (window.__DSH_XTERM__) {
            if (xtermStore.getSnapshot().status !== 'ready') {
              xtermStore.set({ status: 'ready', xterm: window.__DSH_XTERM__ })
            }
            return Promise.resolve(window.__DSH_XTERM__)
          }
          if (xtermPromise) return xtermPromise
          xtermStore.set({ status: 'loading', xterm: null })
          xtermPromise = new Promise((resolve) => {
            const script = document.createElement('script')
            script.src = botmodeApi('terminal/xterm.js')
            script.async = true
            script.onload = () => {
              const xt = window.__DSH_XTERM__ || null
              xtermStore.set({ status: xt ? 'ready' : 'error', xterm: xt })
              resolve(xt)
            }
            script.onerror = () => {
              xtermPromise = null
              xtermStore.set({ status: 'error', xterm: null })
              resolve(null)
            }
            document.head.appendChild(script)
          })
          return xtermPromise
        }
        const useXtermBundle = () => {
          const snap = useSyncExternalStore(
            listener => xtermStore.subscribe(listener),
            () => xtermStore.getSnapshot(),
          )
          useEffect(() => {
            if (snap.status === 'idle') void ensureXtermBundle()
          }, [snap.status])
          return snap
        }
        let avatarEnginePromise = null
        const ensureAvatarEngine = () => {
          if (window.__DSH_AVATAR_ENGINE__) {
            if (avatarEngineStore.getSnapshot().status !== 'ready') {
              avatarEngineStore.set({ status: 'ready', engine: window.__DSH_AVATAR_ENGINE__ })
            }
            return Promise.resolve(window.__DSH_AVATAR_ENGINE__)
          }
          if (avatarEnginePromise) return avatarEnginePromise
          avatarEngineStore.set({ status: 'loading', engine: null })
          avatarEnginePromise = new Promise((resolve) => {
            const script = document.createElement('script')
            script.src = botmodeApi('avatar/bundle.js')
            script.async = true
            script.onload = () => {
              const eng = window.__DSH_AVATAR_ENGINE__ || null
              avatarEngineStore.set({ status: eng ? 'ready' : 'error', engine: eng })
              resolve(eng)
            }
            script.onerror = () => {
              avatarEnginePromise = null
              avatarEngineStore.set({ status: 'error', engine: null })
              resolve(null)
            }
            document.head.appendChild(script)
          })
          return avatarEnginePromise
        }
        const resolveClientMaterial = (avatar) => {
          if (!avatar) return 'plush'
          const raw = typeof avatar.material === 'string' ? avatar.material.trim().toLowerCase() : ''
          if (raw === 'plush' || raw === 'fluffy') return 'plush'
          if (raw === 'clay') return 'clay'
          if (raw === 'flat') return avatar.clay === true ? 'plush' : 'flat'
          if (avatar.clay === false) return 'flat'
          return 'plush'
        }
        const avatarSvgCache = new Map()
        const renderAvatarSvgCached = (engine, avatar, px) => {
          if (!engine || !avatar) return ''
          const mat = resolveClientMaterial(avatar)
          const key = JSON.stringify([
            avatar.avatarId || 'shape-sphere',
            avatar.customJson || '',
            avatar.color || '#ff6a1a',
            avatar.eyeColor || '',
            mat,
            Number(avatar.depth ?? 6),
            Number(avatar.yaw ?? 0),
            Number(avatar.pitch ?? 0),
            Boolean(avatar.orbit),
            Boolean(avatar.badge),
            px,
          ])
          if (avatarSvgCache.has(key)) return avatarSvgCache.get(key)
          try {
            const svg = engine.renderAvatarSvg(avatar, { size: px, reducedMotion: true })
            if (avatarSvgCache.size >= 256) {
              const firstKey = avatarSvgCache.keys().next().value
              if (firstKey !== undefined) avatarSvgCache.delete(firstKey)
            }
            avatarSvgCache.set(key, svg)
            return svg
          } catch (_err) {
            return ''
          }
        }
        const useAvatarEngine = () => {
          const snap = useSyncExternalStore(
            listener => avatarEngineStore.subscribe(listener),
            () => avatarEngineStore.getSnapshot(),
          )
          useEffect(() => {
            if (snap.status === 'idle') void ensureAvatarEngine()
          }, [snap.status])
          return snap
        }
        const AVATAR_EYE_SWATCHES = ['#141622', '#1b1b1b', '#ffffff', '#0a7cff', '#e11d48']
        const defaultClientAvatar = (fallbackColor) => ({
          avatarId: 'shape-sphere',
          customJson: '',
          color: fallbackColor || '#ff6a1a',
          eyeColor: '#141622',
          material: 'plush',
          clay: true,
          yaw: 0,
          pitch: 0,
          orbit: false,
          badge: false,
          depth: 6,
          followPointer: true,
        })
        const pickRandomClientAvatar = (engine, prevId) => {
          const items = (engine && engine.ALL_AVATARS) || []
          const pals = ((engine && engine.PALETTES) || []).filter(p => p && p.id !== 'obsidian' && p.id !== 'pearl')
          const pool = items.length > 1 ? items.filter(it => it.id !== prevId) : items
          const item = pool.length > 0 ? pool[Math.floor(Math.random() * pool.length)] : { id: 'shape-sphere' }
          const pal = pals.length > 0 ? pals[Math.floor(Math.random() * pals.length)] : { base: '#ff6a1a', eye: '#141622' }
          return {
            avatarId: item.id,
            customJson: '',
            color: pal.base,
            eyeColor: pal.eye || '#141622',
            material: 'plush',
            clay: true,
            yaw: 0,
            pitch: 0,
            orbit: false,
            badge: false,
            depth: 6,
            followPointer: true,
          }
        }
        const hostRequest = async (path, init) => {
          const response = await fetch(botmodeApi(path), {
            credentials: 'include', cache: 'no-store', ...init,
          })
          let payload
          try { payload = await response.json() } catch (_failure) { payload = null }
          if (!payload || payload.ok !== true) {
            throw new Error((payload && payload.error) || `Bot mode API answered ${response.status}`)
          }
          return payload
        }
        const refreshHost = async () => {
          try {
            const payload = await hostRequest('state')
            hostStore.set({ state: payload.state, status: 'ready', error: '' })
          } catch (error) {
            hostStore.set({
              state: hostStore.getSnapshot().state,
              status: 'error',
              error: error && error.message ? error.message : String(error),
            })
          }
        }
        const hostCommand = async (type, payload = {}) => {
          const response = await hostRequest('command', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ type, ...payload }),
          })
          hostStore.set({ state: response.state, status: 'ready', error: '' })
          return response.result
        }
        const sendScreenInput = async (botId, input) => {
          // A 方案：直连网关 WS 时，输入走同一条已建立的连接（省一跳、省一次握手）
          const sock = gatewaySocket.current
          if (sock && sock.readyState === 1 && gatewaySocket.botId === botId) {
            sock.send(JSON.stringify(input))
            return { ok: true, transport: 'ws' }
          }
          const response = await fetch(botmodeApi('screen/input'), {
            method: 'POST',
            credentials: 'include',
            cache: 'no-store',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ botId, input }),
          })
          if (response.status === 404) {
            return hostCommand('screen.human_input', { botId, input })
          }
          let payload
          try { payload = await response.json() } catch (_failure) { payload = null }
          if (!response.ok || !payload || payload.ok !== true) {
            throw new Error((payload && payload.error) || `Bot mode API answered ${response.status}`)
          }
          return payload.result
        }
        let modelLoad = null
        const loadModels = async (force = false) => {
          if (modelLoad) return modelLoad
          modelStore.set({ ...modelStore.getSnapshot(), status: 'loading', error: '' })
          modelLoad = hostRequest(`models${force ? '?force=1' : ''}`)
            .then((payload) => {
              modelStore.set({ status: 'ready', catalog: payload.catalog, error: '' })
              return payload.catalog
            })
            .catch((error) => {
              modelStore.set({
                status: 'error',
                catalog: modelStore.getSnapshot().catalog,
                error: error && error.message ? error.message : String(error),
              })
              return undefined
            })
            .finally(() => { modelLoad = null })
          return modelLoad
        }
        // Components keep their old roster/groups props; both now read the Host
        // snapshot, so every browser and cold Bot sees the same data.
        // getSnapshot must return the SAME reference until the Host state object
        // changes; a fresh [] or a fresh map on every read makes React re-render
        // until it gives up ("Maximum update depth exceeded") and blanks the panel.
        const EMPTY_BOTS = []
        const roster = {
          getSnapshot: () => {
            const state = hostStore.getSnapshot().state
            return state && Array.isArray(state.bots) ? state.bots : EMPTY_BOTS
          },
          subscribe: listener => hostStore.subscribe(listener),
        }
        let groupCache = { state: undefined, value: EMPTY_BOTS }
        const groupStore = {
          getSnapshot: () => {
            const state = hostStore.getSnapshot().state
            if (!state || !Array.isArray(state.rooms)) return EMPTY_BOTS
            if (groupCache.state === state) return groupCache.value
            groupCache = {
              state,
              value: state.rooms.map(room => ({
                ...room,
                members: room.memberIds || [],
                messages: (room.transcript || []).map(item => ({
                  ...item,
                  at: Number.isFinite(Date.parse(item.at)) ? Date.parse(item.at) : Date.now(),
                })),
              })),
            }
            return groupCache.value
          },
          subscribe: listener => hostStore.subscribe(listener),
        }
        const writeRoster = () => {}
        const saveGroups = () => {}
        const appendGroupMessage = () => {}
        const markGroupSeen = () => {}
        ctx.effect(() => {
          void refreshHost()
          const onBotPage = () => document.documentElement.getAttribute('data-bm-page') === 'standalone'
          const timer = window.setInterval(() => {
            if (document.visibilityState === 'hidden') return
            const panel = ctx.layout.panelInfo.getSnapshot()
            if ((panel && panel.activeId === PANEL_ID) || onBotPage()) void refreshHost()
          }, 3000)
          const unsubPanel = ctx.layout.panelInfo.subscribe(() => {
            const panel = ctx.layout.panelInfo.getSnapshot()
            if (panel && panel.activeId === PANEL_ID) void refreshHost()
          })
          return () => {
            window.clearInterval(timer)
            unsubPanel?.()
          }
        }, 'botmode: host state polling')
        // Strict sidebar isolation: Bot sessions (1:1 primary chats, hidden Group Room
        // sessions, and any legacy Bot directories) NEVER appear in the normal DSH
        // sidebar or normal workspace lists — regardless of which panel is active.
        const workspaceSvc = ctx.get('workspaces')
        const rawSessionSnapshot = sessions.list.getSnapshot.bind(sessions.list)
        const rawWorkspaceSnapshot = workspaceSvc.list.getSnapshot.bind(workspaceSvc.list)
        const normalizePath = (value) => (typeof value === 'string' ? value.trim().replaceAll('\\', '/').replace(/\/+$/, '') : '')
        const sameOrUnder = (parent, target) => {
          const p = normalizePath(parent)
          const t = normalizePath(target)
          if (!p || !t) return false
          return t === p || t.startsWith(`${p}/`)
        }
        const botDirs = () => {
          const dirs = roster.getSnapshot().map(bot => bot.dir).filter(dir => typeof dir === 'string' && dir !== '')
          const rt = hostStore.getSnapshot().state && hostStore.getSnapshot().state.runtime
          if (rt && typeof rt.root === 'string' && rt.root !== '') dirs.push(rt.root)
          if (rt && typeof rt.botsRoot === 'string' && rt.botsRoot !== '') dirs.push(rt.botsRoot)
          return dirs
        }
        const botSessionIds = () => {
          const ids = new Set(roster.getSnapshot().map(bot => bot.sessionId).filter(Boolean))
          for (const group of groupStore.getSnapshot()) {
            const memberSessions = group && group.memberSessions
            if (memberSessions && typeof memberSessions === 'object') {
              for (const sid of Object.values(memberSessions)) {
                if (typeof sid === 'string' && sid !== '') ids.add(sid)
              }
            }
          }
          return ids
        }
        const hiddenRoomSessionIds = () => {
          const ids = new Set()
          for (const group of groupStore.getSnapshot()) {
            const memberSessions = group && group.memberSessions
            if (memberSessions && typeof memberSessions === 'object') {
              for (const sid of Object.values(memberSessions)) {
                if (typeof sid === 'string' && sid !== '') ids.add(sid)
              }
            }
          }
          return ids
        }
        const underBotDir = (path) => {
          const norm = normalizePath(path)
          if (norm === '') return false
          if (/\/\.dsh\/botmode(\/|$)/.test(norm) || /\/\.dsh\/bot\/DSH-Bots(\/|$)/.test(norm)) return true
          return botDirs().some(dir => sameOrUnder(dir, norm))
        }
        const isBotEntry = (id, cwd, botIds) => {
          if (id && botIds.has(id)) return true
          if (cwd && underBotDir(cwd)) return true
          return false
        }
        let filterVersion = 0
        let sessionCache = { source: null, version: -1, value: null }
        let workspaceCache = { source: null, version: -1, value: null }
        const filteredSessionSnapshot = () => {
          const state = rawSessionSnapshot()
          if (sessionCache.source === state && sessionCache.version === filterVersion) return sessionCache.value
          const botIds = botSessionIds()
          const ids = (state.ids || []).filter(id => !isBotEntry(id, state.byId && state.byId[id] && state.byId[id].cwd, botIds))
          let value = state
          if (ids.length !== (state.ids || []).length) {
            const byId = {}
            for (const id of ids) byId[id] = state.byId[id]
            value = { ...state, ids, byId }
          }
          sessionCache = { source: state, version: filterVersion, value }
          return value
        }
        const filteredWorkspaceSnapshot = () => {
          const state = rawWorkspaceSnapshot()
          if (workspaceCache.source === state && workspaceCache.version === filterVersion) return workspaceCache.value
          const botIds = botSessionIds()
          let changed = false
          const items = []
          for (const row of (state.items || [])) {
            if (underBotDir(row && row.path)) {
              changed = true
              continue
            }
            if (Array.isArray(row && row.sessionIds) && row.sessionIds.some(sid => botIds.has(sid))) {
              changed = true
              items.push({ ...row, sessionIds: row.sessionIds.filter(sid => !botIds.has(sid)) })
            } else {
              items.push(row)
            }
          }
          let archivedSessionIds = state.archivedSessionIds
          if (Array.isArray(archivedSessionIds) && archivedSessionIds.some(sid => botIds.has(sid))) {
            changed = true
            archivedSessionIds = archivedSessionIds.filter(sid => !botIds.has(sid))
          }
          let pinnedSessionIds = state.pinnedSessionIds
          if (Array.isArray(pinnedSessionIds) && pinnedSessionIds.some(sid => botIds.has(sid))) {
            changed = true
            pinnedSessionIds = pinnedSessionIds.filter(sid => !botIds.has(sid))
          }
          const value = changed ? { ...state, items, archivedSessionIds, pinnedSessionIds } : state
          workspaceCache = { source: state, version: filterVersion, value }
          return value
        }
        const sessionListeners = new Set()
        const workspaceListeners = new Set()
        const rawSessionSubscribe = sessions.list.subscribe.bind(sessions.list)
        const rawWorkspaceSubscribe = workspaceSvc.list.subscribe.bind(workspaceSvc.list)
        sessions.list.getSnapshot = filteredSessionSnapshot
        workspaceSvc.list.getSnapshot = filteredWorkspaceSnapshot
        sessions.list.subscribe = (listener) => {
          sessionListeners.add(listener)
          const off = rawSessionSubscribe(listener)
          return () => {
            sessionListeners.delete(listener)
            off()
          }
        }
        workspaceSvc.list.subscribe = (listener) => {
          workspaceListeners.add(listener)
          const off = rawWorkspaceSubscribe(listener)
          return () => {
            workspaceListeners.delete(listener)
            off()
          }
        }
        const invalidateAndRefresh = () => {
          filterVersion += 1
          sessionCache = { source: null, version: -1, value: null }
          workspaceCache = { source: null, version: -1, value: null }
          for (const listener of [...sessionListeners]) {
            try { listener() } catch (_error) { /* one consumer's failure must not stop the rest */ }
          }
          for (const listener of [...workspaceListeners]) {
            try { listener() } catch (_error) { /* as above */ }
          }
        }
        ctx.effect(() => {
          invalidateAndRefresh()
          const offRoster = roster.subscribe(invalidateAndRefresh)
          const offGroups = groupStore.subscribe(invalidateAndRefresh)
          const offHost = hostStore.subscribe(invalidateAndRefresh)
          return () => {
            offRoster?.()
            offGroups?.()
            offHost?.()
          }
        }, 'botmode: sidebar isolation filter')
        ctx.effect(() => () => {
          sessions.list.getSnapshot = rawSessionSnapshot
          sessions.list.subscribe = rawSessionSubscribe
          workspaceSvc.list.getSnapshot = rawWorkspaceSnapshot
          workspaceSvc.list.subscribe = rawWorkspaceSubscribe
          sessionListeners.clear()
          workspaceListeners.clear()
        }, 'botmode: space filter restore')

        const registerLocales = () => {
          const disposeEn = locale.register(NS, { en: {
            'mode.label': 'Work mode',
            'mode.harness': 'Harness',
            'mode.bot': 'Bot',
          } })
          const disposeZh = locale.register(NS, { zh: {
            'mode.label': '工作模式',
            'mode.harness': 'Harness',
            'mode.bot': 'Bot',
          } })
          return () => { disposeEn(); disposeZh() }
        }
        ctx.effect(registerLocales, 'botmode: dictionaries')

        const useLang = () => useSyncExternalStore(
          listener => locale.subscribe(listener),
          () => locale.getLocale(),
        )

        const useT = () => {
          const snapshot = useLang()
          const dict = useMemo(() => pickDict(snapshot && snapshot.active), [snapshot && snapshot.active])
          return useMemo(() => (key, vars) => interpolate(dict[key] ?? DICT.en[key] ?? key, vars), [dict])
        }

        const useMainPanel = () => useSyncExternalStore(
          listener => ctx.layout.panelInfo.subscribe(listener),
          () => ctx.layout.panelInfo.getSnapshot(),
        )

        const openBot = (bot) => {
          if (!bot.sessionId) return
          ctx.layout.selectPanel(PANEL_ID)
        }

        // Narrow frames open the shell sidebar as a drawer; selecting the Bot
        // page leaves the centre inert until that drawer closes, so close it here.
        const closeSidebarDrawer = () => {
          if (typeof document === 'undefined') return
          const frame = document.querySelector('[data-slot="root"] > div')
          if (!frame || !frame.hasAttribute('data-sidebar-drawer')) return
          if (!frame.querySelector('[class*="centerCol"][inert]')) return
          ctx.layout.toggleSidebar()
        }

        const toBots = () => ctx.layout.selectPanel(PANEL_ID)
        const toHarness = () => ctx.layout.selectPanel(null)

        const promptBot = async (sessionId, text) => {
          const result = await sessions.using(sessionId, { source: 'botmode' }, (reference) => (
            reference.binding.session.prompt([{ type: 'text', text }], 'queue')
          ))
          return result
        }

        const uiWorkspace = ctx.get('uiWorkspace')
        const workspaces = ctx.get('workspaces')
        const ROOT_KEY = 'dsh.botmode.root.v1'

        const dirnameOf = (value) => String(value).replace(/\\/g, '/').replace(/\/+$/, '').split('/').slice(0, -1).join('/')
        const safeDirName = (name) => {
          const cleaned = String(name || '').replace(/[\\/:*?"<>|]/g, '-').replace(/^\.+/, '').trim()
          return cleaned === '' ? `bot-${Date.now().toString(36)}` : cleaned.slice(0, 60)
        }
        const ensureRoot = async () => {
          const saved = window.localStorage.getItem(ROOT_KEY)
          if (saved) return saved
          let root = ''
          try {
            const picked = await uiWorkspace.pickDirectory()
            if (picked) root = picked
          } catch (_error) { /* no native picker: derive below */ }
          if (root === '') {
            const items = rawWorkspaceSnapshot().items || []
            const plain = items.find(row => row && typeof row.path === 'string'
              && !row.path.includes('/DSH-Bots/') && !underBotDir(row.path))
            const base = plain ? dirnameOf(plain.path) : ''
            root = base === '' ? '' : `${base}/DSH-Bots`
          }
          root = root.replace(/\/(DSH-Bots)\/\1$/, '/$1')
          if (root === '') throw new Error('Choose a folder for the Bots first.')
          window.localStorage.setItem(ROOT_KEY, root)
          return root
        }
        const ensureRootDir = async (root) => {
          const parent = dirnameOf(root)
          const name = root.split('/').filter(Boolean).pop()
          if (parent === '' || name === undefined) return root
          try {
            await uiWorkspace.createDirectory(parent, name)
          } catch (error) {
            if (!/exist|EEXIST|already/i.test(String(error && error.message))) throw error
          }
          return root
        }
        const ensureDir = async (parent, name, full) => {
          try {
            return await uiWorkspace.createDirectory(parent, name)
          } catch (error) {
            if (/exist|EEXIST|already/i.test(String(error && error.message))) return full
            throw error
          }
        }
        const scaffold = async (sessionId, payload) => {
          try {
            const result = await sessions.using(sessionId, { source: 'botmode' }, (reference) => (
              reference.binding.session.command(`/botmode scaffold ${JSON.stringify(payload)}`)
            ))
            return Boolean(result && result.ok && result.value && result.value.matched === true)
          } catch (_error) {
            return false
          }
        }
        const teamList = () => roster.getSnapshot().map(bot => ({ name: bot.name, role: bot.role || '' }))

        // Roster mutations go to the Host, which owns the Bot directory, the
        // canonical Session and the identity files. The Client only renders.
        const createBot = async (draft) => {
          const result = await hostCommand('bot.save', { draft })
          return result.bot
        }

        const updateBot = async (bot, draft) => {
          const result = await hostCommand('bot.save', { botId: bot.id, draft })
          return result.bot
        }

        const deleteBot = async (bot) => {
          await hostCommand('bot.delete', { botId: bot.id })
        }

        const migrateBot = async (bot) => {
          await hostCommand('bot.save', { botId: bot.id, draft: { ...bot } })
        }

        const sessionOf = (state, bot) => (state && state.byId ? state.byId[bot.sessionId] : undefined)

        const AVATAR_SIZE_PX = { xs: 18, sm: 22, md: 36, lg: 44, xl: 64 }
        const AVATAR_SIZE_CLS = { xs: 'bm-avatar bm-avatar-xs', sm: 'bm-avatar bm-avatar-sm', md: 'bm-avatar', lg: 'bm-avatar bm-avatar-lg' }

        // ---- Home Files panel: Finder-style icon grid, gateway transfer ----
        const HMF_CSS = `
.hmf-root{--hmf-bg:#fff;--hmf-bar:#f4f5f7;--hmf-border:#e2e4e8;--hmf-text:#1d1d1f;--hmf-sub:#86868b;--hmf-hover:#e9f3fc;--hmf-sel:#d6e9fa;--hmf-accent:#2b8fd4;
  height:100%;min-height:0;display:flex;flex-direction:column;background:var(--hmf-bg);color:var(--hmf-text);font-size:13px;overflow:hidden;border-radius:10px;border:0.5px solid var(--hmf-border)}
@media (prefers-color-scheme:dark){.hmf-root{--hmf-bg:#1c1d21;--hmf-bar:#24262b;--hmf-border:#34363d;--hmf-text:#e8e8ed;--hmf-sub:#9b9ba4;--hmf-hover:#2c3945;--hmf-sel:#24445e;--hmf-accent:#5ab0ef}}
.hmf-bar{height:52px;flex:0 0 52px;display:flex;align-items:center;gap:6px;padding:0 12px;background:var(--hmf-bar);border-bottom:0.5px solid var(--hmf-border)}
.hmf-nav{display:flex;align-items:center;gap:2px}
.hmf-ib{appearance:none;border:0;background:transparent;color:var(--hmf-sub);width:30px;height:30px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0;flex:0 0 auto}
.hmf-ib:hover:not(:disabled){background:rgba(127,127,127,.14);color:var(--hmf-text)}
.hmf-ib:disabled{opacity:.32;cursor:default}
.hmf-ib.on{background:var(--hmf-sel);color:var(--hmf-accent)}
.hmf-title{font-size:15px;font-weight:650;margin-left:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:42%}
.hmf-spacer{flex:1}
.hmf-search{display:flex;align-items:center;gap:4px;height:28px;padding:0 8px;border-radius:8px;background:rgba(127,127,127,.1);border:0.5px solid transparent}
.hmf-search:focus-within{border-color:var(--hmf-accent);background:var(--hmf-bg)}
.hmf-search input{appearance:none;border:0;outline:0;background:transparent;color:var(--hmf-text);font-size:12px;width:130px}
.hmf-search input::placeholder{color:var(--hmf-sub)}
.hmf-body{position:relative;flex:1;min-height:0;overflow:auto}
.hmf-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:16px 6px;padding:18px 10px;align-content:start}
.hmf-item{appearance:none;border:0;background:transparent;color:var(--hmf-text);cursor:pointer;padding:8px 4px 10px;border-radius:10px;display:flex;flex-direction:column;align-items:center;gap:8px;text-decoration:none;min-width:0;transition:background .12s}
.hmf-item:hover{background:var(--hmf-hover)}
.hmf-item:active{background:var(--hmf-sel)}
.hmf-icon{width:60px;height:54px;display:flex;align-items:center;justify-content:center;flex:0 0 auto}
.hmf-icon svg{width:100%;height:100%;filter:drop-shadow(0 1px 1px rgba(0,0,0,.12))}
.hmf-name{font-size:12px;line-height:1.35;text-align:center;word-break:break-all;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;max-width:96px}
.hmf-list{padding:6px 4px}
.hmf-row{display:flex;align-items:center;gap:10px;padding:7px 12px;border-radius:8px;cursor:pointer;text-decoration:none;color:var(--hmf-text)}
.hmf-row:hover{background:var(--hmf-hover)}
.hmf-row .hmf-icon{width:30px;height:28px}
.hmf-row-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hmf-row-size{color:var(--hmf-sub);font-size:11px}
.hmf-head{display:flex;padding:6px 12px;color:var(--hmf-sub);font-size:11px;border-bottom:0.5px solid var(--hmf-border)}
.hmf-head .hmf-row-name{flex:1}
.hmf-state{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--hmf-sub);font-size:13px;pointer-events:none}
.hmf-err{margin:10px 12px;padding:8px 12px;border-radius:8px;background:rgba(231,76,60,.12);color:#c0392b;font-size:12px}
.hmf-path{color:var(--hmf-sub);font-size:11px;margin-left:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hmf-svg-btn{width:16px;height:16px;display:block}
.hmf-access{margin:10px 12px 0;padding:14px 16px;border-radius:10px;background:var(--hmf-bar);border:0.5px solid var(--hmf-border);display:flex;flex-direction:column;gap:10px}
.hmf-access-title{font-weight:650;font-size:14px}
.hmf-access-hint{color:var(--hmf-sub);font-size:11px;line-height:1.5}
.hmf-check{display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12px}
.hmf-check input{accent-color:var(--hmf-accent);width:15px;height:15px}
.hmf-access-label{font-size:11px;color:var(--hmf-sub);margin-top:2px}
.hmf-access-area{width:100%;box-sizing:border-box;resize:vertical;padding:8px 10px;border-radius:8px;border:0.5px solid var(--hmf-border);background:var(--hmf-bg);color:var(--hmf-text);font:12px/1.5 ui-monospace,monospace;outline:none}
.hmf-access-area:focus{border-color:var(--hmf-accent)}
.hmf-access-actions{display:flex;align-items:center;gap:12px}
.hmf-access-notice{font-size:11px;color:var(--hmf-accent)}
.hmf-filterbar{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:12px;padding:8px 14px;background:var(--hmf-bar);border-bottom:0.5px solid var(--hmf-border);font-size:12px;color:var(--hmf-sub)}
.hmf-filter-clear{margin-left:auto;appearance:none;border:0.5px solid var(--hmf-border);background:var(--hmf-bg);color:var(--hmf-accent);border-radius:7px;padding:3px 10px;font-size:11px;cursor:pointer}
.hmf-filter-clear:hover{background:var(--hmf-hover)}
.hmf-menu{position:fixed;z-index:50;min-width:168px;padding:5px;border-radius:9px;background:var(--hmf-bg);border:0.5px solid var(--hmf-border);box-shadow:0 8px 28px rgba(0,0,0,.22);display:flex;flex-direction:column;gap:1px}
.hmf-menu-title{padding:5px 9px 4px;font-size:10px;color:var(--hmf-sub);text-transform:uppercase;letter-spacing:.04em}
.hmf-menu-item{appearance:none;border:0;background:transparent;color:var(--hmf-text);display:flex;align-items:center;gap:8px;padding:6px 9px;border-radius:6px;font-size:12px;cursor:pointer;text-align:left;width:100%}
.hmf-menu-item:hover{background:var(--hmf-sel)}
.hmf-menu-item .hmf-checkmark{width:14px;color:var(--hmf-accent)}
.hmf-menu-sep{height:1px;background:var(--hmf-border);margin:4px 3px}
.hmf-sort-ind{font-size:10px;color:var(--hmf-accent);margin-left:3px}
.hmf-head-cell{cursor:pointer;user-select:none}
.hmf-head-cell:hover{color:var(--hmf-text)}
`

        function HmfFolderIcon() {
          return h('svg', { viewBox: '0 0 64 54', 'aria-hidden': true },
            h('defs', null,
              h('linearGradient', { id: 'hmf-folder-g', x1: '0', y1: '0', x2: '0', y2: '1' },
                h('stop', { offset: '0', 'stop-color': '#6cc0f5' }),
                h('stop', { offset: '1', 'stop-color': '#2b8fd4' }))),
            h('path', { d: 'M4 12a5 5 0 0 1 5-5h13l5 6h28a5 5 0 0 1 5 5v26a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5Z', fill: 'url(#hmf-folder-g)' }),
            h('path', { d: 'M4 20h56v4H4z', fill: '#bfe4ff', opacity: '.45' }))
        }

        function HmfFileIcon({ mime = '', name = '' }) {
          const isImage = /^image\//.test(mime)
          const ext = String(name).split('.').pop().toLowerCase()
          const docColor = ext === 'pdf' ? '#e5484d' : (ext === 'docx' || ext === 'doc') ? '#2b6cb0'
            : (ext === 'xlsx' || ext === 'xls' || ext === 'csv') ? '#2f9e6e'
              : (ext === 'zip' || ext === 'gz' || ext === 'tar') ? '#8b5cf6' : '#8e8e93'
          const tag = ext && ext.length <= 4 ? ext.toUpperCase() : ''
          if (isImage) {
            return h('svg', { viewBox: '0 0 64 54', 'aria-hidden': true },
              h('rect', { x: '8', y: '7', width: '48', height: '40', rx: '4', fill: '#fff', stroke: '#c7c9cf', 'stroke-width': '1.5' }),
              h('rect', { x: '11', y: '10', width: '42', height: '34', rx: '2', fill: '#eef4fb' }),
              h('circle', { cx: '24', cy: '21', r: '4', fill: '#f5c451' }),
              h('path', { d: 'M13 42l12-13 8 9 6-6 12 10z', fill: '#7fb2e5' }))
          }
          return h('svg', { viewBox: '0 0 64 54', 'aria-hidden': true },
            h('path', { d: 'M15 5h25l11 11v33a3 3 0 0 1-3 3H15a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z', fill: '#fff', stroke: '#c7c9cf', 'stroke-width': '1.5' }),
            h('path', { d: 'M40 5v11h11z', fill: '#e6e8ec' }),
            h('rect', { x: '19', y: '27', width: '26', height: '16', rx: '2', fill: docColor }),
            tag ? h('text', { x: '32', y: '38', 'text-anchor': 'middle', fill: '#fff', 'font-size': '9', 'font-family': 'sans-serif', 'font-weight': '700' }, tag) : null)
        }

        function HomeFilesPanel() {
          const t = useT()
          const [current, setCurrent] = useState('')
          const [root, setRoot] = useState('')
          const [items, setItems] = useState([])
          const [loading, setLoading] = useState(false)
          const [error, setError] = useState('')
          const [filter, setFilter] = useState('')
          const [view, setView] = useState('grid')
          const [past, setPast] = useState([])
          const [future, setFuture] = useState([])
          const [showAccess, setShowAccess] = useState(false)
          const [accessCfg, setAccessCfg] = useState({ enabled: true, allowRoot: true, allowedPaths: [] })
          const [accessDraft, setAccessDraft] = useState('')
          const [savingAccess, setSavingAccess] = useState(false)
          const [accessNotice, setAccessNotice] = useState('')
          const [sortBy, setSortBy] = useState(() => { try { return localStorage.getItem('hmf.sortBy') || 'name' } catch (_e) { return 'name' } })
          const [sortAsc, setSortAsc] = useState(() => { try { return localStorage.getItem('hmf.sortAsc') !== '0' } catch (_e) { return true } })
          const [dirsFirst, setDirsFirst] = useState(() => { try { return localStorage.getItem('hmf.dirsFirst') !== '0' } catch (_e) { return true } })
          const [showHidden, setShowHidden] = useState(() => { try { return localStorage.getItem('hmf.showHidden') === '1' } catch (_e) { return false } })
          const [menu, setMenu] = useState(null) // { x, y }

          useEffect(() => {
            try {
              localStorage.setItem('hmf.sortBy', sortBy)
              localStorage.setItem('hmf.sortAsc', sortAsc ? '1' : '0')
              localStorage.setItem('hmf.dirsFirst', dirsFirst ? '1' : '0')
              localStorage.setItem('hmf.showHidden', showHidden ? '1' : '0')
            } catch (_e) { /* storage unavailable */ }
          }, [sortBy, sortAsc, dirsFirst, showHidden])

          useEffect(() => {
            if (!menu) return undefined
            const close = () => setMenu(null)
            window.addEventListener('click', close)
            window.addEventListener('contextmenu', close)
            return () => { window.removeEventListener('click', close); window.removeEventListener('contextmenu', close) }
          }, [menu])

          const fetchList = useCallback(async (path) => {
            setLoading(true)
            setError('')
            try {
              const res = await fetch(botmodeApi(`home-files/list?path=${encodeURIComponent(path || '')}`), { credentials: 'include', cache: 'no-store' })
              const data = await res.json().catch(() => ({}))
              if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`)
              setRoot(data.root || '')
              setCurrent(data.path || '')
              setItems(Array.isArray(data.items) ? data.items : [])
            } catch (e) {
              setError(e && e.message ? e.message : String(e))
              setItems([])
            } finally {
              setLoading(false)
            }
          }, [])

          const loadAccess = useCallback(async () => {
            try {
              const res = await fetch(botmodeApi('home-files/config'), { credentials: 'include', cache: 'no-store' })
              const data = await res.json().catch(() => ({}))
              if (res.ok && data.ok) {
                setAccessCfg(data)
                setAccessDraft((data.allowedPaths || []).join('\n'))
              }
            } catch (_e) { /* keep defaults */ }
          }, [])

          useEffect(() => { fetchList(''); loadAccess() }, [fetchList, loadAccess])

          const saveAccess = async () => {
            setSavingAccess(true)
            setAccessNotice('')
            try {
              const res = await fetch(botmodeApi('home-files/config'), {
                method: 'PUT', credentials: 'include',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                  enabled: accessCfg.enabled,
                  allowRoot: accessCfg.allowRoot,
                  allowedPaths: accessDraft.split('\n').map(s => s.trim()).filter(Boolean),
                }),
              })
              const data = await res.json().catch(() => ({}))
              if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`)
              setAccessCfg(data)
              setAccessDraft((data.allowedPaths || []).join('\n'))
              setAccessNotice(t('homeFiles.saved'))
              fetchList('')
            } catch (e) {
              setAccessNotice(e && e.message ? e.message : String(e))
            } finally {
              setSavingAccess(false)
            }
          }

          const navigate = (path) => {
            if (path === current) { fetchList(path); return }
            setPast(p => [...p, current])
            setFuture([])
            fetchList(path)
          }
          const goBack = () => {
            if (!past.length) return
            const prev = past[past.length - 1]
            setPast(p => p.slice(0, -1))
            setFuture(f => [current, ...f])
            fetchList(prev)
          }
          const goForward = () => {
            if (!future.length) return
            const next = future[0]
            setFuture(f => f.slice(1))
            setPast(p => [...p, current])
            fetchList(next)
          }

          const downloadUrl = (path, inline = false) => botmodeApi(
            `home-files/download?path=${encodeURIComponent(path)}${inline ? '&inline=1' : ''}`,
          )
          const fmtSize = (n) => {
            const v = Number(n) || 0
            if (v < 1024) return `${v} B`
            if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB`
            if (v < 1024 * 1024 * 1024) return `${(v / (1024 * 1024)).toFixed(1)} MB`
            return `${(v / (1024 * 1024 * 1024)).toFixed(2)} GB`
          }

          // Finder-style: hide dotfiles by default; search matches name OR full relative path.
          const baseItems = showHidden ? items : items.filter(item => !String(item.name).startsWith('.'))
          const query = filter.trim().toLowerCase()
          const matched = query
            ? baseItems.filter(item => String(item.name).toLowerCase().includes(query)
                || String(item.path || item.name).toLowerCase().includes(query))
            : baseItems
          const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
          const valOf = (item) => {
            if (sortBy === 'size') return item.kind === 'dir' ? -1 : (Number(item.size) || 0)
            if (sortBy === 'date') return Number(item.mtimeMs) || 0
            if (sortBy === 'type') return String(item.mimeType || (item.kind === 'dir' ? 'dir' : ''))
            return String(item.name)
          }
          const shown = matched.slice().sort((a, b) => {
            if (dirsFirst && a.kind !== b.kind) return a.kind === 'dir' ? -1 : 1
            let cmp
            if (typeof valOf(a) === 'number' && typeof valOf(b) === 'number') cmp = valOf(a) - valOf(b)
            else cmp = collator.compare(String(valOf(a)), String(valOf(b)))
            return sortAsc ? cmp : -cmp
          })
          const shownFrom = baseItems.length
          const sortLabel = { name: t('homeFiles.sortName'), size: t('homeFiles.sortSize'), date: t('homeFiles.sortDate'), type: t('homeFiles.sortType') }[sortBy] || t('homeFiles.sortName')
          const setSort = (key) => {
            if (key === sortBy) setSortAsc(v => !v)
            else { setSortBy(key); setSortAsc(true) }
            setMenu(null)
          }
          const title = current ? String(current).split('/').filter(Boolean).pop() : (root ? root.split('/').filter(Boolean).pop() : t('homeFiles.root'))

          const itemIcon = (item) => item.kind === 'dir'
            ? h(HmfFolderIcon)
            : h(HmfFileIcon, { mime: item.mimeType || '', name: item.name })

          const openMenu = (e) => {
            e.preventDefault()
            e.stopPropagation()
            setMenu({ x: Math.min(e.clientX, window.innerWidth - 180), y: Math.min(e.clientY, window.innerHeight - 220) })
          }

          const renderSortMenu = () => menu
            ? h('div', { className: 'hmf-menu', style: { left: menu.x, top: menu.y }, onClick: e => e.stopPropagation() },
              h('div', { className: 'hmf-menu-title' }, t('homeFiles.sort')),
              ['name', 'size', 'date', 'type'].map(key => h('button', {
                key, type: 'button', className: 'hmf-menu-item', onClick: () => setSort(key),
              },
                h('span', { className: 'hmf-checkmark' }, sortBy === key ? (sortAsc ? '↑' : '↓') : ''),
                t(`homeFiles.sort${key[0].toUpperCase()}${key.slice(1)}`))),
              h('div', { className: 'hmf-menu-sep' }),
              h('button', { type: 'button', className: 'hmf-menu-item', onClick: () => { setDirsFirst(v => !v); setMenu(null) } },
                h('span', { className: 'hmf-checkmark' }, dirsFirst ? '✓' : ''), '文件夹优先'),
              h('button', { type: 'button', className: 'hmf-menu-item', onClick: () => { setShowHidden(v => !v); setMenu(null) } },
                h('span', { className: 'hmf-checkmark' }, showHidden ? '✓' : ''), t('homeFiles.showHidden')))
            : null

          const renderItem = (item) => {
            const props = {
              key: item.path,
              className: 'hmf-item',
              title: item.kind === 'dir' ? item.name : `${item.name} · ${fmtSize(item.size)}`,
              onContextMenu: openMenu,
            }
            if (item.kind === 'dir') {
              props.onClick = () => navigate(item.path)
            } else {
              props.href = downloadUrl(item.path)
              props.download = ''
            }
            return h(item.kind === 'dir' ? 'button' : 'a', props,
              h('span', { className: 'hmf-icon' }, itemIcon(item)),
              h('span', { className: 'hmf-name' }, item.name))
          }

          return h('div', { className: 'hmf-root', onContextMenu: openMenu },
            h('style', null, HMF_CSS),
            h('div', { className: 'hmf-bar' },
              h('div', { className: 'hmf-nav' },
                h('button', { type: 'button', className: 'hmf-ib', title: t('homeFiles.up'), disabled: loading || !past.length, onClick: goBack },
                  h('svg', { className: 'hmf-svg-btn', viewBox: '0 0 24 24', fill: 'none' },
                    h('path', { d: 'M15 5l-7 7 7 7', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }))),
                h('button', { type: 'button', className: 'hmf-ib', title: t('homeFiles.forward') || '前进', disabled: loading || !future.length, onClick: goForward },
                  h('svg', { className: 'hmf-svg-btn', viewBox: '0 0 24 24', fill: 'none' },
                    h('path', { d: 'M9 5l7 7-7 7', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })))),
              h('span', { className: 'hmf-title' }, title),
              h('span', { className: 'hmf-path' }, current || '~'),
              h('span', { className: 'hmf-spacer' }),
              h('button', { type: 'button', className: `hmf-ib ${view === 'grid' ? 'on' : ''}`, title: '图标视图', onClick: () => setView('grid') },
                h('svg', { className: 'hmf-svg-btn', viewBox: '0 0 24 24', fill: 'none' },
                  h('rect', { x: '3', y: '3', width: '7', height: '7', rx: '1.5', stroke: 'currentColor', 'stroke-width': '1.7' }),
                  h('rect', { x: '14', y: '3', width: '7', height: '7', rx: '1.5', stroke: 'currentColor', 'stroke-width': '1.7' }),
                  h('rect', { x: '3', y: '14', width: '7', height: '7', rx: '1.5', stroke: 'currentColor', 'stroke-width': '1.7' }),
                  h('rect', { x: '14', y: '14', width: '7', height: '7', rx: '1.5', stroke: 'currentColor', 'stroke-width': '1.7' }))),
              h('button', { type: 'button', className: `hmf-ib ${view === 'list' ? 'on' : ''}`, title: '列表视图', onClick: () => setView('list') },
                h('svg', { className: 'hmf-svg-btn', viewBox: '0 0 24 24', fill: 'none' },
                  h('path', { d: 'M4 6h16M4 12h16M4 18h16', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round' }))),
              current
                ? h('a', { className: 'hmf-ib', title: t('homeFiles.downloadFolder'), href: downloadUrl(current), download: '' },
                  h('svg', { className: 'hmf-svg-btn', viewBox: '0 0 24 24', fill: 'none' },
                    h('path', { d: 'M12 3v12m0 0l-4-4m4 4l4-4M4 19h16', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })))
                : null,
              h('div', { className: 'hmf-search' },
                h('svg', { className: 'hmf-svg-btn', viewBox: '0 0 24 24', fill: 'none', style: { color: 'var(--hmf-sub)', flex: '0 0 auto' } },
                  h('circle', { cx: '11', cy: '11', r: '6.5', stroke: 'currentColor', 'stroke-width': '1.8' }),
                  h('path', { d: 'M16 16l4 4', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round' })),
                h('input', { value: filter, placeholder: `${t('homeFiles.search')} · ${t('homeFiles.searchPath')}`, onChange: e => setFilter(e.target.value) })),
              h('button', { type: 'button', className: `hmf-ib ${showAccess ? 'on' : ''}`, title: t('homeFiles.access'), onClick: () => { setShowAccess(v => !v); if (!showAccess) loadAccess() } },
                h('svg', { className: 'hmf-svg-btn', viewBox: '0 0 24 24', fill: 'none' },
                  h('circle', { cx: '12', cy: '12', r: '3', stroke: 'currentColor', 'stroke-width': '1.7' }),
                  h('path', { d: 'M12 2a2 2 0 0 1 2 2v.2a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.88-.34l.14-.14a2 2 0 1 1 2.83 2.83l-.14.14a1.7 1.7 0 0 0-.34 1.88A1.7 1.7 0 0 0 20 12h.2a2 2 0 1 1 0 4H20a1.7 1.7 0 0 0-1.56 1.03 1.7 1.7 0 0 0 .34 1.88l.14.14a2 2 0 1 1-2.83 2.83l-.14-.14a1.7 1.7 0 0 0-1.88-.34A1.7 1.7 0 0 0 14 22v.2a2 2 0 1 1-4 0V22a1.7 1.7 0 0 0-1.03-1.56 1.7 1.7 0 0 0-1.88.34l-.14.14a2 2 0 1 1-2.83-2.83l.14-.14a1.7 1.7 0 0 0 .34-1.88A1.7 1.7 0 0 0 4 16h-.2a2 2 0 1 1 0-4H4a1.7 1.7 0 0 0 1.56-1.03 1.7 1.7 0 0 0-.34-1.88l-.14-.14a2 2 0 1 1 2.83-2.83l.14.14a1.7 1.7 0 0 0 1.88.34A1.7 1.7 0 0 0 10 4V2a2 2 0 0 1 2-2z', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linejoin': 'round' })))),
            error ? h('div', { className: 'hmf-err' }, error) : null,
            showAccess ? h('div', { className: 'hmf-access' },
              h('div', { className: 'hmf-access-title' }, t('homeFiles.access')),
              h('div', { className: 'hmf-access-hint' }, t('homeFiles.accessHint')),
              h('label', { className: 'hmf-check' },
                h('input', { type: 'checkbox', checked: accessCfg.enabled !== false, onChange: e => setAccessCfg(c => ({ ...c, enabled: e.target.checked })) }),
                t('homeFiles.enabled')),
              h('label', { className: 'hmf-check' },
                h('input', { type: 'checkbox', checked: accessCfg.allowRoot !== false, onChange: e => setAccessCfg(c => ({ ...c, allowRoot: e.target.checked })) }),
                t('homeFiles.allowRoot')),
              h('div', { className: 'hmf-access-label' }, t('homeFiles.allowedPaths')),
              h('textarea', { className: 'hmf-access-area', rows: 5, value: accessDraft, placeholder: 'Documents\nDownloads', onChange: e => setAccessDraft(e.target.value) }),
              h('div', { className: 'hmf-access-actions' },
                h('button', { type: 'button', className: 'bm-btn primary small', disabled: savingAccess, onClick: saveAccess }, t('homeFiles.saveAccess')),
                accessNotice ? h('span', { className: 'hmf-access-notice' }, accessNotice) : null)) : null,
            h('div', { className: 'hmf-body' },
              filter.trim() && !loading
                ? h('div', { className: 'hmf-filterbar' },
                  h('span', null, t('homeFiles.filterInfo', { shown: shown.length, total: shownFrom, query: filter.trim() })),
                  h('button', { type: 'button', className: 'hmf-filter-clear', onClick: () => setFilter('') }, t('homeFiles.clearFilter')))
                : null,
              loading
                ? h('div', { className: 'hmf-state' }, t('homeFiles.loading'))
                : shown.length === 0
                  ? h('div', { className: 'hmf-state' }, t('homeFiles.empty'))
                  : view === 'grid'
                    ? h('div', { className: 'hmf-grid' }, shown.map(renderItem))
                    : h('div', { className: 'hmf-list' },
                      h('div', { className: 'hmf-head' },
                        h('span', { className: 'hmf-row-name hmf-head-cell', onClick: () => setSort('name') },
                          t('homeFiles.name'), sortBy === 'name' ? h('span', { className: 'hmf-sort-ind' }, sortAsc ? ' ↑' : ' ↓') : null),
                        h('span', { className: 'hmf-head-cell', style: { width: '64px', textAlign: 'right' }, onClick: () => setSort('size') },
                          t('homeFiles.size'), sortBy === 'size' ? h('span', { className: 'hmf-sort-ind' }, sortAsc ? ' ↑' : ' ↓') : null)),
                      shown.map(item => {
                        const props = { key: item.path, className: 'hmf-row', onContextMenu: openMenu }
                        if (item.kind === 'dir') props.onClick = () => navigate(item.path)
                        else { props.href = downloadUrl(item.path); props.download = '' }
                        return h(item.kind === 'dir' ? 'div' : 'a', props,
                          h('span', { className: 'hmf-icon' }, itemIcon(item)),
                          h('span', { className: 'hmf-row-name' }, item.name),
                          h('span', { className: 'hmf-row-size' }, item.kind === 'file' ? fmtSize(item.size) : ''))
                      })))
            , renderSortMenu())
        }
        function BotAvatarBadge(props) {
          const { engine } = useAvatarEngine()
          const bot = props.bot || null
          const avatar = props.avatar || (bot && bot.avatar) || null
          const sizeKey = props.size || 'md'
          const px = typeof props.px === 'number' ? props.px : (AVATAR_SIZE_PX[sizeKey] || 36)
          const baseCls = AVATAR_SIZE_CLS[sizeKey] || 'bm-avatar'
          const color = (avatar && avatar.color) || (bot && bot.color) || props.color || COLORS[0]
          const label = (bot && bot.name) || props.name || ''
          const animated = props.animated === true && px >= 32
          const runtimeState = props.state || (bot && bot.running ? 'working' : 'idle')
          const mountRef = useRef(null)
          const instanceRef = useRef(null)

          useEffect(() => {
            if (!animated || !engine || !avatar || !mountRef.current) return undefined
            const el = mountRef.current
            el.replaceChildren()
            let inst = null
            try {
              inst = engine.mountBotAvatar(el, avatar, {
                size: px,
                state: runtimeState,
                mood: 'auto',
                interactive: true,
                sleepWhenIdle: true,
              })
              instanceRef.current = inst
            } catch (_err) {
              instanceRef.current = null
            }
            return () => {
              if (inst) inst.destroy()
              instanceRef.current = null
              el.replaceChildren()
            }
          }, [
            animated,
            engine,
            px,
            avatar && avatar.avatarId,
            avatar && avatar.customJson,
            avatar && avatar.color,
            avatar && avatar.eyeColor,
            avatar && avatar.material,
            avatar && avatar.clay,
            avatar && avatar.depth,
            avatar && avatar.yaw,
            avatar && avatar.pitch,
            avatar && avatar.orbit,
            avatar && avatar.badge,
            avatar && avatar.followPointer,
          ])

          useEffect(() => {
            if (instanceRef.current && runtimeState) {
              try { instanceRef.current.setState(runtimeState) } catch (_err) { /* ignore */ }
            }
          }, [runtimeState])

          if (animated && engine && avatar) {
            return h('span', {
              ref: mountRef,
              className: `bm-avatar-live ${props.className || ''}`.trim(),
              style: { width: `${px}px`, height: `${px}px` },
              title: label,
            })
          }

          const svg = engine && avatar ? renderAvatarSvgCached(engine, avatar, px) : ''
          if (svg) {
            return h('span', {
              className: `${baseCls} bm-avatar-rendered ${props.className || ''}`.trim(),
              style: { width: `${px}px`, height: `${px}px` },
              title: label,
              dangerouslySetInnerHTML: { __html: svg },
            })
          }

          return h('span', {
            className: `${baseCls} ${props.className || ''}`.trim(),
            style: { width: `${px}px`, height: `${px}px`, background: color },
            title: label,
          }, initialOf(label))
        }

        function GroupAvatar(props) {
          const group = props.group || {}
          const bots = Array.isArray(props.bots) ? props.bots : []
          const px = Number(props.px) > 0 ? Number(props.px) : 30
          const memberIds = Array.isArray(group.members)
            ? group.members
            : (Array.isArray(group.memberIds) ? group.memberIds : [])
          const byId = new Map(bots.map(bot => [bot.id, bot]))
          const members = []
          for (const id of memberIds) {
            const bot = byId.get(id)
            if (!bot || members.some(member => member.id === bot.id)) continue
            members.push(bot)
            if (members.length === 4) break
          }
          if (members.length === 0) {
            return h('span', {
              className: `bm-avatar bm-avatar-sm ${props.className || ''}`.trim(),
              style: { width: `${px}px`, height: `${px}px`, background: group.color || COLORS[3] },
              title: group.name || '',
            }, initialOf(group.name))
          }
          const count = members.length
          const childPx = Math.max(14, Math.round(px * (count === 2 ? 0.62 : 0.56)))
          const radius = Math.max(4, Math.round(childPx * 0.32))
          const slotOf = (index) => {
            if (count === 1) return { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }
            if (count === 2) return index === 0 ? { left: 0, top: 0 } : { right: 0, bottom: 0 }
            if (count === 3) return [
              { left: 0, top: 0 },
              { right: 0, top: 0 },
              { left: '50%', bottom: 0, transform: 'translateX(-50%)' },
            ][index]
            return [
              { left: 0, top: 0 },
              { right: 0, top: 0 },
              { left: 0, bottom: 0 },
              { right: 0, bottom: 0 },
            ][index]
          }
          return h('span', {
            className: `bm-group-avatar ${props.className || ''}`.trim(),
            style: { width: `${px}px`, height: `${px}px` },
            title: members.map(bot => bot.name).join(' · '),
            'data-count': count,
          }, members.map((bot, index) => h('span', {
            key: bot.id,
            className: 'bm-group-avatar-item',
            style: {
              ...slotOf(index),
              width: `${childPx}px`,
              height: `${childPx}px`,
              borderRadius: `${radius}px`,
              zIndex: index + 1,
            },
          }, h(BotAvatarBadge, { bot, px: childPx, size: childPx >= 20 ? 'sm' : 'xs', className: 'bm-group-avatar-item-av' }))))
        }

        function BotAvatarEditor(props) {
          const t = useT()
          const { status, engine } = useAvatarEngine()
          const isCreate = props.mode === 'create'
          const useCustom = isCreate ? Boolean(props.useCustom) : true
          const value = props.value || defaultClientAvatar(props.fallbackColor)
          const stageRef = useRef(null)
          const botRef = useRef(null)
          const dragRef = useRef(null)
          const [jsonOpen, setJsonOpen] = useState(Boolean(value.customJson))
          const [jsonText, setJsonText] = useState(value.customJson || '')
          const [jsonErr, setJsonErr] = useState('')

          useEffect(() => {
            setJsonText(value.customJson || '')
          }, [value.customJson])

          const patch = (partial) => {
            if (typeof props.onChange === 'function') {
              props.onChange({ ...value, ...partial })
            }
          }

          useEffect(() => {
            if (!useCustom || !engine || !stageRef.current) return undefined
            const hostEl = stageRef.current
            hostEl.replaceChildren()
            let inst = null
            try {
              inst = engine.mountBotAvatar(hostEl, value, {
                size: 118,
                state: 'idle',
                mood: 'auto',
                interactive: false,
                sleepWhenIdle: false,
              })
              botRef.current = inst
            } catch (_err) {
              botRef.current = null
            }
            return () => {
              if (inst) inst.destroy()
              botRef.current = null
              hostEl.replaceChildren()
            }
          }, [useCustom, engine])

          useEffect(() => {
            const inst = botRef.current
            if (!inst || !engine) return
            try {
              const mat = resolveClientMaterial(value)
              inst.setShape(engine.resolveDefinition(value))
              inst.setPalette(value.color || '#ff6a1a')
              inst.setEyeColor(value.eyeColor || undefined)
              inst.setDepth(Number(value.depth ?? 6))
              if (typeof inst.setMaterial === 'function') inst.setMaterial(mat)
              else inst.setClay(mat !== 'flat')
              inst.setOrbit(Boolean(value.orbit))
              inst.setBadge(engine.normalizeBadge(value.badge))
              inst.setFollowPointer(value.followPointer !== false)
              inst.setView(Number(value.yaw ?? 0), Number(value.pitch ?? 0), true)
            } catch (_err) { /* ignore transient invalid value */ }
          }, [
            engine,
            value.avatarId,
            value.customJson,
            value.color,
            value.eyeColor,
            value.material,
            value.depth,
            value.clay,
            value.orbit,
            value.badge,
            value.followPointer,
            value.yaw,
            value.pitch,
          ])

          const onStagePointerDown = (e) => {
            e.currentTarget.setPointerCapture?.(e.pointerId)
            dragRef.current = {
              x: e.clientX,
              y: e.clientY,
              yaw: Number(value.yaw ?? 0),
              pitch: Number(value.pitch ?? 0),
              moved: false,
            }
          }
          const onStagePointerMove = (e) => {
            const d = dragRef.current
            if (!d) return
            const dx = e.clientX - d.x
            const dy = e.clientY - d.y
            if (Math.hypot(dx, dy) > 4) d.moved = true
            if (!d.moved) return
            const nextYaw = Math.max(-0.9, Math.min(0.9, Number((d.yaw + dx / 180).toFixed(3))))
            const nextPitch = Math.max(-0.6, Math.min(0.6, Number((d.pitch - dy / 220).toFixed(3))))
            patch({ yaw: nextYaw, pitch: nextPitch })
          }
          const onStagePointerUp = (e) => {
            const d = dragRef.current
            dragRef.current = null
            e.currentTarget.releasePointerCapture?.(e.pointerId)
            if (d && !d.moved && botRef.current) {
              try { botRef.current.poke() } catch (_err) { /* ignore */ }
            }
          }

          const applyCustomJson = () => {
            const raw = String(jsonText || '').trim()
            if (raw === '') {
              setJsonErr('')
              patch({ customJson: '' })
              return
            }
            try {
              const parsed = JSON.parse(raw)
              if (engine && typeof engine.validateAvatar === 'function') {
                const res = engine.validateAvatar(parsed)
                if (!res.ok) {
                  setJsonErr(interpolate(t('avatar.customJsonInvalid'), { msg: (res.errors || []).join('; ') }))
                  return
                }
                setJsonErr('')
                patch({ customJson: JSON.stringify(res.value) })
                return
              }
              if (parsed.version !== 1 || !parsed.body || !parsed.body.path || !parsed.eyes) {
                setJsonErr(interpolate(t('avatar.customJsonInvalid'), { msg: 'version:1 + body.path + eyes required' }))
                return
              }
              setJsonErr('')
              patch({ customJson: JSON.stringify(parsed) })
            } catch (err) {
              setJsonErr(interpolate(t('avatar.customJsonInvalid'), { msg: err && err.message ? err.message : String(err) }))
            }
          }

          const allAvatars = (engine && engine.ALL_AVATARS) || []
          const palettes = (engine && engine.PALETTES) || COLORS.map(c => ({ id: c, name: c, base: c, eye: '#141622' }))
          const activeMaterial = resolveClientMaterial(value)

          return h('div', { className: 'bm-avatar-box' },
            h('div', { className: 'bm-avatar-head' },
              h('span', { className: 'bm-model-title' }, t('form.avatar')),
              isCreate
                ? h('div', { className: 'bm-seg' },
                  h('button', {
                    type: 'button', 'data-active': !useCustom,
                    onClick: () => props.onModeChange && props.onModeChange(false),
                  }, t('avatar.modeRandom')),
                  h('button', {
                    type: 'button', 'data-active': useCustom,
                    onClick: () => props.onModeChange && props.onModeChange(true),
                  }, t('avatar.modeCustom')))
                : null),
            !useCustom
              ? h('div', { className: 'bm-model-hint' }, t('avatar.randomHint'))
              : !engine
                ? h('div', { className: 'bm-model-hint' }, status === 'error' ? 'Avatar engine unavailable' : t('avatar.loading'))
                : h(React.Fragment, null,
                  h('div', { className: 'bm-avatar-stage-wrap' },
                    h('div', {
                      ref: stageRef,
                      className: 'bm-avatar-stage',
                      onPointerDown: onStagePointerDown,
                      onPointerMove: onStagePointerMove,
                      onPointerUp: onStagePointerUp,
                      onPointerCancel: onStagePointerUp,
                    }),
                    h('div', { className: 'bm-avatar-stage-side' },
                      h('div', { className: 'bm-model-hint' }, t('avatar.dragHint')),
                      value.customJson
                        ? h('div', { className: 'bm-model-now' }, t('avatar.customJsonApplied'))
                        : null,
                      h('div', { className: 'bm-avatar-stage-btns' },
                        h('button', {
                          type: 'button', className: 'bm-btn small',
                          onClick: () => { if (botRef.current) botRef.current.poke() },
                        }, t('avatar.poke')),
                        h('button', {
                          type: 'button', className: 'bm-btn small',
                          onClick: () => {
                            const next = pickRandomClientAvatar(engine, value.avatarId)
                            props.onChange && props.onChange(next)
                          },
                        }, t('avatar.randomize')),
                        (Number(value.yaw || 0) !== 0 || Number(value.pitch || 0) !== 0)
                          ? h('button', {
                            type: 'button', className: 'bm-btn small',
                            onClick: () => patch({ yaw: 0, pitch: 0 }),
                          }, t('avatar.resetView'))
                          : null),
                      h('div', { className: 'bm-avatar-toggles' },
                        h('div', { className: 'bm-seg' },
                          h('button', {
                            type: 'button', 'data-active': activeMaterial === 'clay',
                            onClick: () => patch({ material: 'clay', clay: true }),
                          }, t('avatar.materialClay')),
                          h('button', {
                            type: 'button', 'data-active': activeMaterial === 'plush',
                            onClick: () => patch({ material: 'plush', clay: true }),
                          }, t('avatar.materialPlush')),
                          h('button', {
                            type: 'button', 'data-active': activeMaterial === 'flat',
                            onClick: () => patch({ material: 'flat', clay: false }),
                          }, t('avatar.materialFlat'))),
                        h('label', { className: 'bm-avatar-depth' },
                          h('span', null, `${t('avatar.depth')} ${Math.round(Number(value.depth ?? 6))}`),
                          h('input', {
                            type: 'range', min: 0, max: 14, step: 1,
                            value: Number(value.depth ?? 6),
                            onChange: (e) => patch({ depth: Number(e.target.value) }),
                          }))))),
                  h('div', { className: 'bm-label' }, t('avatar.gallery'),
                    h('div', { className: 'bm-avatar-grid' }, allAvatars.map(item => {
                      const thumbSvg = renderAvatarSvgCached(engine, {
                        ...value,
                        avatarId: item.id,
                        customJson: '',
                        material: activeMaterial,
                        clay: activeMaterial !== 'flat',
                        yaw: 0,
                        pitch: 0,
                        orbit: false,
                        badge: false,
                      }, 38)
                      const active = !value.customJson && value.avatarId === item.id
                      return h('button', {
                        key: item.id,
                        type: 'button',
                        className: 'bm-avatar-item',
                        'data-active': active,
                        title: item.name,
                        onClick: () => patch({ avatarId: item.id, customJson: '' }),
                      },
                        h('span', { className: 'bm-avatar-item-thumb', dangerouslySetInnerHTML: { __html: thumbSvg } }),
                        h('span', { className: 'bm-avatar-item-name' }, item.name))
                    }))),
                  h('div', { className: 'bm-label' }, t('avatar.bodyColor'),
                    h('div', { className: 'bm-avatar-color-row' },
                      palettes.map(pal => h('button', {
                        key: pal.id,
                        type: 'button',
                        className: 'bm-swatch',
                        title: `${pal.name} (${pal.base})`,
                        style: { background: pal.base },
                        'data-active': String(value.color || '').toLowerCase() === String(pal.base).toLowerCase(),
                        onClick: () => patch({ color: pal.base, eyeColor: pal.eye || value.eyeColor }),
                      })),
                      h('input', {
                        type: 'color',
                        className: 'bm-avatar-color-picker',
                        value: /^#[0-9a-f]{6}$/i.test(value.color || '') ? value.color : '#ff8a1f',
                        title: t('avatar.bodyColor'),
                        onChange: (e) => patch({ color: e.target.value }),
                      }))),
                  h('div', { className: 'bm-label' }, t('avatar.eyeColor'),
                    h('div', { className: 'bm-avatar-color-row' },
                      AVATAR_EYE_SWATCHES.map(hex => h('button', {
                        key: hex,
                        type: 'button',
                        className: 'bm-swatch',
                        title: hex,
                        style: { background: hex },
                        'data-active': String(value.eyeColor || '').toLowerCase() === hex,
                        onClick: () => patch({ eyeColor: hex }),
                      })),
                      h('input', {
                        type: 'color',
                        className: 'bm-avatar-color-picker',
                        value: /^#[0-9a-f]{6}$/i.test(value.eyeColor || '') ? value.eyeColor : '#1b1b1b',
                        title: t('avatar.eyeColor'),
                        onChange: (e) => patch({ eyeColor: e.target.value }),
                      }))),
                  h('div', { className: 'bm-avatar-toggles' },
                    h('label', { className: 'bm-avatar-toggle' },
                      h('input', {
                        type: 'checkbox', checked: value.followPointer !== false,
                        onChange: (e) => patch({ followPointer: e.target.checked }),
                      }), t('avatar.follow')),
                    h('label', { className: 'bm-avatar-toggle' },
                      h('input', {
                        type: 'checkbox', checked: Boolean(value.orbit),
                        onChange: (e) => patch({ orbit: e.target.checked }),
                      }), t('avatar.orbit')),
                    h('label', { className: 'bm-avatar-toggle' },
                      h('input', {
                        type: 'checkbox', checked: Boolean(value.badge),
                        onChange: (e) => patch({ badge: e.target.checked }),
                      }), t('avatar.badge'))),
                  h('div', { className: 'bm-avatar-json-box' },
                    h('div', { className: 'bm-avatar-stage-btns' },
                      h('button', {
                        type: 'button', className: 'bm-btn small',
                        onClick: () => setJsonOpen(v => !v),
                      }, t('avatar.customJsonToggle')),
                      value.customJson
                        ? h('button', {
                          type: 'button', className: 'bm-btn small',
                          onClick: () => { setJsonText(''); setJsonErr(''); patch({ customJson: '' }) },
                        }, t('avatar.customJsonClear'))
                        : null),
                    jsonOpen
                      ? h(React.Fragment, null,
                        h('div', { className: 'bm-model-hint' }, t('avatar.customJsonHint')),
                        h('textarea', {
                          className: 'bm-area',
                          rows: 4,
                          value: jsonText,
                          placeholder: '{"version":1,"id":"custom","name":"Custom","body":{"path":"M...Z"},"eyes":{"x":50,"y":48,"spacing":18,"scale":1.1}}',
                          onChange: (e) => { setJsonText(e.target.value); setJsonErr('') },
                        }),
                        jsonErr ? h('div', { className: 'bm-error' }, jsonErr) : null,
                        h('div', { className: 'bm-avatar-stage-btns' },
                          h('button', { type: 'button', className: 'bm-btn small primary', onClick: applyCustomJson }, t('avatar.customJsonApply'))))
                      : null)))
        }

        /** Six prompt components shown as coverage chips in the Bot detail audit card. */
        const PROMPT_COMPONENT_KEYS = ['role', 'context', 'task', 'constraints', 'format', 'examples']

        function BotForm(props) {
          const t = useT()
          const [draft, setDraft] = useState(props.initial)
          const [avatarCustom, setAvatarCustom] = useState(props.mode !== 'create')
          const [busy, setBusy] = useState(false)
          const [error, setError] = useState('')
          const models = props.models || { status: 'idle', catalog: null, error: '' }
          const catalog = models.catalog
          const groups = (catalog && Array.isArray(catalog.groups)) ? catalog.groups : []
          const current = draft.model || EMPTY_MODEL
          const mode = current.provider && current.model ? 'custom' : 'default'
          const group = groups.find(item => item.id === current.provider)
          const entry = group ? (group.models || []).find(item => item.id === current.model) : undefined
          const efforts = (entry && entry.reasoning && Array.isArray(entry.reasoning.efforts)) ? entry.reasoning.efforts : []
          const setModel = (patch) => setDraft({ ...draft, model: { ...EMPTY_MODEL, ...(draft.model || {}), ...patch } })
          const chooseMode = (next) => {
            if (next === 'default') {
              setModel({ provider: '', model: '', reasoningEffort: '' })
              return
            }
            const preferred = catalog && catalog.default && groups.some(item => item.id === catalog.default.provider)
              ? catalog.default
              : groups[0] ? { provider: groups[0].id, model: (groups[0].models[0] || {}).id } : undefined
            setModel({
              provider: preferred ? preferred.provider : '',
              model: preferred && preferred.model ? preferred.model : '',
              reasoningEffort: preferred && preferred.reasoningEffort ? preferred.reasoningEffort : '',
            })
          }
          const changeProvider = (providerId) => {
            const next = groups.find(item => item.id === providerId)
            setModel({ provider: providerId, model: next && next.models[0] ? next.models[0].id : '', reasoningEffort: '' })
          }
          const changeModel = (modelId) => setModel({ provider: current.provider, model: modelId, reasoningEffort: '' })
          const catalogReady = groups.length > 0
          const defaultSelection = catalog && catalog.default ? catalog.default : undefined
          const containerLabel = (item) => {
            const marker = item.vision === true ? ` · ${t('form.visionYes')}` : item.vision === false ? ` · ${t('form.visionNo')}` : ''
            return `${item.name}${marker}`
          }
          const modelFields = mode === 'default'
            ? h('div', { className: 'bm-model-default' },
              h('div', { className: 'bm-model-hint' }, t('form.modelDefaultHint')),
              defaultSelection
                ? h('div', { className: 'bm-model-now' }, t('form.modelDefaultNow', {
                  model: `${defaultSelection.provider}/${defaultSelection.model}${reasoningNameOf(catalog, defaultSelection) ? ` · ${reasoningNameOf(catalog, defaultSelection)}` : ''}`,
                }))
                : null,
              models.status === 'loading' ? h('div', { className: 'bm-model-hint' }, t('form.modelLoading')) : null,
              models.status === 'error'
                ? h('div', { className: 'bm-error' }, t('form.modelError', { msg: models.error || '' }))
                : null)
            : catalogReady
              ? h('div', { className: 'bm-model-custom' },
                h('div', { className: 'bm-row' },
                  h('label', { className: 'bm-label' }, t('form.modelProvider'),
                    h('select', {
                      className: 'bm-input', value: current.provider,
                      onChange: event => changeProvider(event.target.value),
                    },
                      groups.map(item => h('option', { key: item.id, value: item.id }, item.name)),
                      current.provider && !groups.some(item => item.id === current.provider)
                        ? h('option', { value: current.provider }, `${current.provider} (${t('model.unknown')})`)
                        : null)),
                  h('label', { className: 'bm-label' }, t('form.modelPick'),
                    h('select', {
                      className: 'bm-input', value: current.model,
                      onChange: event => changeModel(event.target.value),
                    },
                      h('option', { value: '' }, t('form.modelPickPlaceholder')),
                      (group ? group.models : []).map(item => h('option', { key: item.id, value: item.id }, containerLabel(item))),
                      current.model && (!group || !group.models.some(item => item.id === current.model))
                        ? h('option', { value: current.model }, `${current.model} (${t('model.unknown')})`)
                        : null))),
                h('div', { className: 'bm-row' },
                  h('label', { className: 'bm-label' }, t('form.reasoning'),
                    efforts.length === 0
                      ? h('div', { className: 'bm-model-empty' }, t('form.reasoningNone'))
                      : h('select', {
                        className: 'bm-input',
                        value: current.reasoningEffort || '',
                        onChange: event => setModel({ reasoningEffort: event.target.value }),
                      },
                        h('option', { value: '' }, t('form.reasoningDefault')),
                        efforts.map(effort => h('option', { key: effort.id, value: effort.id }, effort.name)),
                        current.reasoningEffort && !efforts.some(effort => effort.id === current.reasoningEffort)
                          ? h('option', { value: current.reasoningEffort }, current.reasoningEffort)
                          : null)),
                  h('div', { className: 'bm-label' }, t('form.vision'),
                    h('div', { className: 'bm-model-caps' },
                      h('span', {
                        className: 'bm-cap',
                        'data-state': entry && entry.vision === true ? 'yes' : entry && entry.vision === false ? 'no' : 'unknown',
                      }, entry && entry.vision === true
                        ? t('form.visionYes')
                        : entry && entry.vision === false ? t('form.visionNo') : t('form.visionUnknown'))))))
              : h('div', { className: 'bm-model-manual' },
                models.status === 'loading' ? h('div', { className: 'bm-model-hint' }, t('form.modelLoading')) : null,
                models.status === 'error'
                  ? h('div', { className: 'bm-error' }, t('form.modelError', { msg: models.error || '' }))
                  : null,
                h('div', { className: 'bm-model-hint' }, t('form.modelManual')),
                h('div', { className: 'bm-row' },
                  h('label', { className: 'bm-label' }, t('form.provider'),
                    h('input', {
                      className: 'bm-input', value: current.provider,
                      placeholder: t('form.providerPlaceholder'),
                      onChange: event => setModel({ provider: event.target.value }),
                    })),
                  h('label', { className: 'bm-label' }, t('form.model'),
                    h('input', {
                      className: 'bm-input', value: current.model,
                      placeholder: t('form.modelPlaceholder'),
                      onChange: event => setModel({ model: event.target.value }),
                    })),
                  h('label', { className: 'bm-label' }, t('form.reasoning'),
                    h('input', {
                      className: 'bm-input', value: current.reasoningEffort || '',
                      placeholder: t('form.reasoningDefault'),
                      onChange: event => setModel({ reasoningEffort: event.target.value }),
                    }))))
          const modelBox = props.mode === 'create'
            ? h('div', { className: 'bm-model-box' },
              h('div', { className: 'bm-model-head' },
                h('span', { className: 'bm-model-title' }, t('form.model'))),
              h('div', { className: 'bm-model-default' },
                h('div', { className: 'bm-model-hint' }, t('model.createDefaultNote')),
                defaultSelection
                  ? h('div', { className: 'bm-model-now' }, t('form.modelDefaultNow', {
                    model: `${modelLabelOf(catalog, defaultSelection) || `${defaultSelection.provider}/${defaultSelection.model}`}${reasoningNameOf(catalog, defaultSelection) ? ` · ${reasoningNameOf(catalog, defaultSelection)}` : ''}`,
                  }))
                  : null))
            : h('div', { className: 'bm-model-box' },
              h('div', { className: 'bm-model-head' },
                h('span', { className: 'bm-model-title' }, t('form.modelMode')),
                h('div', { className: 'bm-seg' },
                  h('button', {
                    type: 'button', 'data-active': mode === 'default',
                    onClick: () => chooseMode('default'),
                  }, t('form.modelDefault')),
                  h('button', {
                    type: 'button', 'data-active': mode === 'custom',
                    onClick: () => chooseMode('custom'),
                  }, t('form.modelCustom'))),
                props.onReloadModels && (models.status === 'error' || catalogReady)
                  ? h('button', {
                    type: 'button', className: 'bm-btn small',
                    onClick: () => props.onReloadModels(true),
                  }, t('form.modelRefresh'))
                  : null),
              modelFields,
              catalog && Array.isArray(catalog.failures) && catalog.failures.length > 0
                ? h('div', { className: 'bm-model-hint' }, catalog.failures.map(failure => `${failure.name}: ${failure.message}`).join(' · '))
                : null)
          const submit = async (event) => {
            event.preventDefault()
            if (busy) return
            const name = String(draft.name || '').trim()
            if (name === '') return
            const model = props.mode === 'create' ? { ...EMPTY_MODEL } : (draft.model || EMPTY_MODEL)
            if (props.mode !== 'create' && (model.provider === '') !== (model.model === '')) {
              setError(t('form.modelNeed'))
              return
            }
            setBusy(true)
            setError('')
            try {
              const useCustomAvatar = props.mode !== 'create' || avatarCustom
              const value = {
                ...draft,
                name,
                model,
                ...(useCustomAvatar
                  ? {
                    color: (draft.avatar && draft.avatar.color) || draft.color,
                    avatar: draft.avatar || defaultClientAvatar(draft.color),
                    avatarRandom: false,
                  }
                  : {
                    color: '',
                    avatar: undefined,
                    avatarRandom: true,
                  }),
              }
              if (props.mode === 'create') await createBot(value, props.lang)
              else await updateBot(props.bot, value, props.lang)
              props.onDone()
            } catch (failure) {
              setError(interpolate(t(props.mode === 'create' ? 'err.create' : 'err.update'), {
                msg: failure && failure.message ? failure.message : String(failure),
              }))
            } finally {
              setBusy(false)
            }
          }
          return h('form', { className: 'bm-form', onSubmit: submit },
            h('h2', null, t(props.mode === 'create' ? 'form.createTitle' : 'form.editTitle')),
            props.mode === 'create' ? h('p', { className: 'bm-form-hint' }, t('form.hint')) : null,
            h('div', { className: 'bm-row' },
              h('label', { className: 'bm-label' }, t('form.name'),
                h('input', {
                  className: 'bm-input', value: draft.name, autoFocus: true,
                  placeholder: t('form.namePlaceholder'),
                  onChange: event => setDraft({ ...draft, name: event.target.value }),
                })),
              h('label', { className: 'bm-label' }, t('form.role'),
                h('input', {
                  className: 'bm-input', value: draft.role,
                  placeholder: t('form.rolePlaceholder'),
                  onChange: event => setDraft({ ...draft, role: event.target.value }),
                }))),
            h('label', { className: 'bm-label' }, t('form.instructions'),
              h('textarea', {
                className: 'bm-area', value: draft.instructions, rows: 4,
                placeholder: t('form.instructionsPlaceholder'),
                onChange: event => setDraft({ ...draft, instructions: event.target.value }),
              })),
            h('details', { className: 'bm-advanced' },
              h('summary', null, t('form.promptAdvanced')),
              h('p', { className: 'bm-form-hint' }, t('form.promptAdvancedHint')),
              h('label', { className: 'bm-label' }, t('form.audience'),
                h('input', {
                  className: 'bm-input', value: draft.audience || '',
                  placeholder: t('form.audiencePlaceholder'),
                  onChange: event => setDraft({ ...draft, audience: event.target.value }),
                })),
              h('label', { className: 'bm-label' }, t('form.outputContract'),
                h('textarea', {
                  className: 'bm-area', value: draft.outputContract || '', rows: 2,
                  placeholder: t('form.outputContractPlaceholder'),
                  onChange: event => setDraft({ ...draft, outputContract: event.target.value }),
                })),
              h('label', { className: 'bm-label' }, t('form.escalation'),
                h('textarea', {
                  className: 'bm-area', value: draft.escalation || '', rows: 2,
                  placeholder: t('form.escalationPlaceholder'),
                  onChange: event => setDraft({ ...draft, escalation: event.target.value }),
                })),
              h('label', { className: 'bm-label' }, t('form.handoff'),
                h('input', {
                  className: 'bm-input', value: draft.handoff || '',
                  placeholder: t('form.handoffPlaceholder'),
                  onChange: event => setDraft({ ...draft, handoff: event.target.value }),
                }))),
            h(BotAvatarEditor, {
              mode: props.mode,
              useCustom: avatarCustom,
              onModeChange: (next) => {
                setAvatarCustom(next)
                if (next && !draft.avatar) {
                  const initialAv = pickRandomClientAvatar(avatarEngineStore.getSnapshot().engine)
                  setDraft({ ...draft, avatar: initialAv, color: initialAv.color })
                }
              },
              value: draft.avatar || defaultClientAvatar(draft.color),
              fallbackColor: draft.color,
              onChange: (nextAvatar) => setDraft({
                ...draft,
                avatar: nextAvatar,
                color: nextAvatar.color || draft.color,
              }),
            }),
            modelBox,
            h('label', { className: 'bm-label' }, t('perm.label'),
              h('select', {
                className: 'bm-input',
                value: draft.approvalPolicy || 'ask',
                onChange: event => setDraft({ ...draft, approvalPolicy: event.target.value }),
              },
                h('option', { value: 'never' }, t('perm.readOnly')),
                h('option', { value: 'ask' }, t('perm.workspaceWrite')),
                h('option', { value: 'always' }, t('perm.fullAccess')))),
            h('label', { className: 'bm-label' }, t('form.tools'),
              h('input', {
                className: 'bm-input',
                value: ((draft.tools && draft.tools.allow) || []).join(', '),
                placeholder: t('form.toolsPlaceholder'),
                onChange: event => setDraft({
                  ...draft,
                  tools: {
                    ...(draft.tools || {}),
                    allow: event.target.value.split(',').map(item => item.trim()).filter(Boolean),
                  },
                }),
              })),
            error ? h('div', { className: 'bm-error' }, error) : null,
            h('div', { className: 'bm-form-actions' },
              h('button', { type: 'button', className: 'bm-btn', onClick: props.onCancel }, t('form.cancel')),
              h('button', { type: 'submit', className: 'bm-btn primary', disabled: busy || String(draft.name).trim() === '' },
                busy ? t('form.busy') : t(props.mode === 'create' ? 'form.create' : 'form.save'))),
          )
        }

        function BriefBox(props) {
          const t = useT()
          const [text, setText] = useState('')
          const [picked, setPicked] = useState([])
          const [busy, setBusy] = useState(false)
          const [notice, setNotice] = useState('')
          const toggle = (id) => setPicked(current => (current.includes(id) ? current.filter(item => item !== id) : [...current, id]))
          const send = async () => {
            if (busy) return
            if (String(text).trim() === '') { setNotice(t('brief.needText')); return }
            const targets = props.bots.filter(bot => picked.includes(bot.id) && bot.sessionId)
            if (targets.length === 0) { setNotice(t('brief.pick')); return }
            setBusy(true)
            setNotice('')
            try {
              for (const bot of targets) {
                await props.onCommand('bot.dispatch', { botId: bot.id, text: `[Team brief from the user] ${String(text).trim()}`, source: 'chat' })
              }
              setText('')
              setNotice(t('brief.sent', { n: targets.length }))
            } catch (failure) {
              setNotice(interpolate(t('err.brief'), { msg: failure && failure.message ? failure.message : String(failure) }))
            } finally {
              setBusy(false)
            }
          }
          return h('section', { className: 'bm-brief' },
            h('h2', null, t('brief.title')),
            h('p', null, t('brief.body')),
            h('div', { className: 'bm-picks' }, props.bots.map(bot => h('label', {
              key: bot.id, className: 'bm-pick', 'data-on': picked.includes(bot.id),
            },
              h('input', {
                type: 'checkbox', checked: picked.includes(bot.id),
                onChange: () => toggle(bot.id),
              }),
              bot.name))),
            h('textarea', {
              className: 'bm-area', rows: 3, value: text, placeholder: t('brief.placeholder'),
              onChange: event => setText(event.target.value),
            }),
            h('div', { className: 'bm-form-actions' },
              notice ? h('span', { className: 'bm-ok', style: { marginRight: 'auto' } }, notice) : null,
              h('button', { type: 'button', className: 'bm-btn primary', disabled: busy, onClick: send },
                busy ? t('form.busy') : t('brief.send'))),
          )
        }

        function BotCard(props) {
          const t = useT()
          const [confirming, setConfirming] = useState(false)
          const [migrating, setMigrating] = useState(false)
          const bot = props.bot
          const migrate = async () => {
            if (migrating) return
            setMigrating(true)
            try {
              await props.onMigrate(bot)
            } catch (_error) { /* the card keeps its old record on failure */ } finally {
              setMigrating(false)
            }
          }
          const summary = props.summary
          return h('article', { className: 'bm-card' },
            h('div', { className: 'bm-card-top' },
              h(BotAvatarBadge, { bot, size: 'md' }),
              h('div', null,
                h('div', { className: 'bm-name' }, bot.name),
                h('div', { className: 'bm-role' }, bot.role || '—')),
              h('span', { className: 'bm-chip' },
                !summary ? t('card.missing') : summary.running ? t('card.working') : t('card.ready'))),
            h('p', { className: 'bm-desc' }, bot.instructions || t('form.instructionsPlaceholder')),
            bot.dir
              ? h('div', { className: 'bm-dir', title: bot.dir }, `${t('card.workspace')} · ${bot.dir}`)
              : null,
            confirming
              ? h('div', { className: 'bm-card-actions' },
                h('span', { className: 'bm-ok', style: { width: '100%' } }, t('card.confirm')),
                h('button', { className: 'bm-btn small', onClick: () => setConfirming(false) }, t('card.cancel')),
                h('button', { className: 'bm-btn small danger', onClick: () => { props.onDelete(bot); setConfirming(false) } }, t('card.delete')))
              : h('div', { className: 'bm-card-actions' },
                !bot.dir
                  ? h('button', { className: 'bm-btn small', disabled: migrating, onClick: migrate },
                    migrating ? t('card.migrating') : t('card.migrate'))
                  : null,
                h('button', {
                  className: 'bm-btn small primary', disabled: !summary,
                  onClick: () => { if (summary) props.onOpen(bot) },
                }, t('card.open')),
                h('button', { className: 'bm-btn small', onClick: () => props.onEdit(bot) }, t('card.edit')),
                h('button', { className: 'bm-btn small danger', onClick: () => setConfirming(true) }, t('card.delete'))),
          )
        }

        function SessionRow(props) {
          const t = useT()
          const [confirming, setConfirming] = useState('')
          const summary = props.summary
          const time = summary && typeof summary.updatedAt === 'number'
            ? new Date(summary.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : ''
          const act = (kind) => {
            const action = kind
            setConfirming('')
            Promise.resolve(props.onManage(props.chat, action)).catch(() => undefined)
          }
          return h('div', {
            className: 'bm-srow-wrap',
            'data-active': props.active === true ? 'true' : undefined,
          },
            h('button', {
              type: 'button',
              className: 'bm-srow',
              'data-primary': props.primary === true,
              onClick: props.onOpen,
            },
              h('span', { className: 'bm-srow-dot', 'data-running': Boolean(summary && summary.running) }),
              h('span', { className: 'bm-srow-title' }, props.title),
              props.archived ? h('span', { className: 'bm-srow-tag' }, t('chat.archived')) : null,
              time ? h('span', { className: 'bm-srow-time' }, time) : null),
            confirming === ''
              ? h('span', { className: 'bm-srow-ops' },
                h('button', {
                  type: 'button', className: 'bm-srow-op', title: t('chat.archive'),
                  onClick: (e) => { e.stopPropagation(); setConfirming('archive') },
                }, t('chat.archive')),
                h('button', {
                  type: 'button', className: 'bm-srow-op danger', title: t('chat.delete'),
                  onClick: (e) => { e.stopPropagation(); setConfirming('delete') },
                }, t('chat.delete')))
              : h('span', { className: 'bm-srow-confirm' },
                h('span', null, confirming === 'archive' ? t('chat.archiveConfirm') : t('chat.deleteConfirm')),
                h('button', { type: 'button', className: 'bm-btn small', onClick: () => setConfirming('') }, t('card.cancel')),
                h('button', {
                  type: 'button', className: 'bm-btn small danger',
                  onClick: () => act(confirming),
                }, t('card.delete'))))
        }

        function RoutineSection(props) {
          const t = useT()
          const [open, setOpen] = useState(false)
          const [error, setError] = useState('')
          const [busy, setBusy] = useState(false)
          const routines = props.routines || []
          const act = (command, payload) => {
            setBusy(true)
            setError('')
            props.onCommand(command, payload)
              .catch((failure) => setError(failure && failure.message ? failure.message : String(failure)))
              .finally(() => setBusy(false))
          }
          const create = async (draft) => {
            setError('')
            await props.onCommand('routine.save', {
              botId: props.bot.id,
              name: draft.name,
              prompt: draft.prompt,
              contract: draft.contract,
              schedule: draft.schedule,
              tz: draft.tz,
              policy: { repeat: draft.repeat },
              enabled: true,
            })
            setOpen(false)
          }
          const preview = async (schedule) => props.onCommand('routine.preview', { schedule, tz: routineZone })
          const row = (routine) => h('div', { key: routine.id, className: 'bm-routine' },
            h('div', { className: 'bm-routine-text' },
              h('div', { className: 'bm-routine-name' },
                `${routine.origin?.kind === 'bot' ? '🤖 ' : ''}${routine.name}`),
              h('div', { className: 'bm-routine-meta' },
                `${routineSummary(routine, t)}${routine.lastStatus ? ` · ${routine.lastStatus}` : ''}${routine.nextAt ? ` · ${t('routine.next')} ${routineStamp(routine.nextAt)}` : ''}${routine.pausedReason ? ` · ${routine.pausedReason}` : ''}`),
              h('div', { className: 'bm-routine-prompt' }, routine.prompt)),
            h('div', { className: 'bm-routine-actions' },
              h('button', {
                className: 'bm-btn small', disabled: busy,
                onClick: () => act('routine.run', { routineId: routine.id }),
              }, t('routine.run')),
              h('button', {
                className: 'bm-btn small', disabled: busy,
                onClick: () => act('routine.toggle', { routineId: routine.id, enabled: !routine.enabled }),
              }, routine.enabled ? t('routine.pause') : t('routine.resume')),
              h('button', {
                className: 'bm-btn small danger', disabled: busy,
                onClick: () => act('routine.delete', { routineId: routine.id }),
              }, t('routine.delete'))))
          const form = open
            ? h(RoutineComposer, {
              bot: props.bot,
              autoFocus: true,
              onSubmit: create,
              onPreview: preview,
              onCancel: () => setOpen(false),
            })
            : null
          return h('section', { className: 'bm-block' },
            h('div', { className: 'bm-block-head' },
              h('h3', null, t('detail.routines')),
              h('button', { className: 'bm-section-add', onClick: () => setOpen(value => !value) }, t('routine.new'))),
            error ? h('div', { className: 'bm-error' }, error) : null,
            routines.length === 0 ? h('p', { className: 'bm-muted' }, t('routine.none')) : null,
            routines.length > 0 ? h('div', { className: 'bm-routine-list' }, routines.map(row)) : null,
            form)
        }

        function BotDetail(props) {
          const t = useT()
          const [confirming, setConfirming] = useState(false)
          const [migrating, setMigrating] = useState(false)
          const [audit, setAudit] = useState(null)
          const bot = props.bot
          const auditKey = `${bot.id}:${bot.updatedAt || ''}:${bot.role || ''}:${bot.instructions || ''}:${bot.audience || ''}:${bot.outputContract || ''}:${bot.escalation || ''}`
          useEffect(() => {
            if (typeof props.onCommand !== 'function' || !bot.id) return undefined
            let alive = true
            props.onCommand('prompt.audit', { botId: bot.id })
              .then((result) => { if (alive) setAudit(result && result.audit ? result.audit : null) })
              .catch(() => { if (alive) setAudit(null) })
            return () => { alive = false }
          }, [auditKey])
          const summary = props.summary
          const catalog = props.models && props.models.catalog
          const modelSelection = effectiveModelOf(catalog, bot.model)
          const vision = modelVisionOf(catalog, modelSelection)
          const migrate = async () => {
            if (migrating) return
            setMigrating(true)
            try { await props.onMigrate(bot) } catch (_error) { /* keep the record */ } finally { setMigrating(false) }
          }
          return h('div', { className: 'bm-detail' },
            h('header', { className: 'bm-dhead' },
              h(BotAvatarBadge, { bot, size: 'lg', animated: true }),
              h('div', { className: 'bm-dhead-text' },
                h('div', { className: 'bm-name bm-name-lg' }, bot.name),
                h('div', { className: 'bm-role' }, bot.role || '—'),
                bot.dir ? h('div', { className: 'bm-dir', title: bot.dir }, `${t('detail.workspace')} · ${bot.dir}`) : null)),
            h('div', { className: 'bm-dactions' },
              h('button', { className: 'bm-btn primary', disabled: !bot.sessionId, onClick: () => bot.sessionId && props.onOpen(bot) }, t('card.open')),
              !bot.dir
                ? h('button', { className: 'bm-btn', disabled: migrating, onClick: migrate },
                  migrating ? t('card.migrating') : t('card.migrate'))
                : null,
              h('button', { className: 'bm-btn', onClick: () => props.onEdit(bot) }, t('card.edit')),
              confirming
                ? h('span', { className: 'bm-confirm' },
                  h('span', null, t('card.confirm')),
                  h('button', { className: 'bm-btn small', onClick: () => setConfirming(false) }, t('card.cancel')),
                  h('button', { className: 'bm-btn small danger', onClick: () => { props.onDelete(bot); setConfirming(false) } }, t('card.delete')))
                : h('button', { className: 'bm-btn danger', onClick: () => setConfirming(true) }, t('card.delete'))),
            h('section', { className: 'bm-block' },
              h('h3', null, t('detail.instructions')),
              h('p', null, bot.instructions || t('form.instructionsPlaceholder'))),
            bot.audience
              ? h('section', { className: 'bm-block' }, h('h3', null, t('detail.audience')), h('p', null, bot.audience))
              : null,
            bot.outputContract
              ? h('section', { className: 'bm-block' }, h('h3', null, t('detail.outputContract')), h('p', null, bot.outputContract))
              : null,
            bot.escalation
              ? h('section', { className: 'bm-block' }, h('h3', null, t('detail.escalation')), h('p', null, bot.escalation))
              : null,
            bot.handoff
              ? h('section', { className: 'bm-block' }, h('h3', null, t('detail.handoff')), h('p', null, bot.handoff))
              : null,
            audit
              ? h('section', { className: 'bm-block bm-audit' },
                h('div', { className: 'bm-block-head' },
                  h('h3', null, t('prompt.title')),
                  h('span', { className: 'bm-audit-verdict', 'data-verdict': audit.verdict },
                    `${t(`prompt.${audit.verdict}`)} · ${Math.round((audit.score || 0) * 100)}%`)),
                h('div', { className: 'bm-audit-parts' },
                  PROMPT_COMPONENT_KEYS.map((key) => h('span', {
                    key, className: 'bm-cap', 'data-state': audit.components && audit.components[key] ? 'yes' : 'no',
                  }, t(`prompt.component.${key}`)))),
                audit.issues && audit.issues.length > 0
                  ? h('ul', { className: 'bm-audit-issues' },
                    audit.issues.slice(0, 4).map((issue, index) => h('li', {
                      key: `${issue.code}-${index}`, 'data-level': issue.level,
                    }, issue.message)))
                  : h('p', { className: 'bm-muted' }, t('prompt.ok')))
              : null,
            h('section', { className: 'bm-block' },
              h('h3', null, t('detail.model')),
              h('p', null, describeModel(t, catalog, bot.model)),
              h('div', { className: 'bm-model-caps' },
                h('span', {
                  className: 'bm-cap',
                  'data-state': vision === true ? 'yes' : vision === false ? 'no' : 'unknown',
                }, vision === true ? t('form.visionYes') : vision === false ? t('form.visionNo') : t('form.visionUnknown')))),
            h('section', { className: 'bm-block' },
              h('div', { className: 'bm-block-head' },
                h('h3', null, t('detail.sessions')),
                h('button', {
                  type: 'button', className: 'bm-btn small', title: t('chat.new'),
                  disabled: props.chatBusy === true,
                  onClick: () => props.onNewChat && props.onNewChat(),
                }, `+ ${t('chat.new')}`)),
              h('p', { className: 'bm-muted bm-chat-hint' }, t('chat.keepMemory')),
              props.sessions.length === 0
                ? h('p', { className: 'bm-muted' }, t('detail.noSessions'))
                : h('div', { className: 'bm-slist' }, props.sessions.map(row => h(SessionRow, {
                  key: row.id,
                  chat: row,
                  title: row.title,
                  summary: row.summary,
                  primary: row.primary,
                  active: row.active,
                  archived: row.archived,
                  onOpen: () => props.onOpenSession(row.id),
                  onManage: props.onManageChat,
                }))),
              props.archives && props.archives.length > 0
                ? h('div', { className: 'bm-archives' },
                  h('h4', null, t('chat.archives')),
                  h('div', { className: 'bm-slist' }, props.archives.map(row => h('div', {
                    key: `${row.chatId}:${row.archivedAt || row.deletedAt}`,
                    className: 'bm-srow bm-archive-row',
                  },
                    h('span', { className: 'bm-srow-dot' }),
                    h('span', { className: 'bm-srow-title' },
                      `${row.kind === 'delete' ? t('chat.deleted') : t('chat.archived')} · ${row.title || row.sessionId || ''}`),
                    h('button', {
                      type: 'button', className: 'bm-srow-op', title: t('chat.removeArchive'),
                      onClick: () => props.onRemoveArchive && props.onRemoveArchive(row),
                    }, '×')))))
                : null),
            h(RoutineSection, {
              bot,
              routines: props.routines,
              onCommand: props.onCommand,
            }),
            props.brief ? props.brief : null,
          )
        }

        // Host-injected context (memory recall, scene navigation, runtime reminders)
        // is part of the prompt, not part of the conversation the user typed.
        const INJECTED_CONTEXT_TAGS = [
          'relevant-memories', 'scene-navigation', 'system-reminder', 'runtime-context',
          'skill-catalog', 'time-context', 'memory-context', 'workspace-context',
          'sibling-conversations', 'bot-context', 'user-core',
        ]

        const stripContextTagBlocks = (chunk) => {
          let out = chunk
          for (const tag of INJECTED_CONTEXT_TAGS) {
            out = out.replace(new RegExp(`<${tag}(?:\\s[^>]*)?>[\\s\\S]*?<\\/${tag}>`, 'gi'), '')
            out = out.replace(new RegExp(`<${tag}(?:\\s[^>]*)?>[\\s\\S]*$`, 'i'), '')
            out = out.replace(new RegExp(`<\\/${tag}>`, 'gi'), '')
          }
          return out
        }

        /** Hide prompt-injected context blocks; text inside fenced code is untouched. */
        function stripInjectedContext(text) {
          const value = String(text ?? '')
          if (value === '' || value.indexOf('<') === -1) return value
          const segments = value.split(/(```[\s\S]*?```)/g)
          return segments
            .map((segment, index) => (index % 2 === 1 ? segment : stripContextTagBlocks(segment)))
            .join('')
            .replace(/[ \t]+\n/g, '\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim()
        }

        function blocksText(blocks) {
          const parts = []
          for (const block of blocks || []) {
            if (!block || typeof block !== 'object') continue
            if (block.type === 'text' && typeof block.text === 'string') parts.push(block.text)
            else if (block.type === 'tool-call') parts.push(`→ ${block.name || 'tool'}`)
            else if (block.type === 'image') parts.push('[image]')
            else if (block.type === 'file') parts.push(`[file${block.attachment && block.attachment.name ? `: ${block.attachment.name}` : ''}]`)
          }
          return parts.join('\n')
        }

        function normalizeAssistantBlocks(content) {
          const blocks = []
          for (const block of content || []) {
            if (!block || typeof block !== 'object') continue
            if (block.type === 'reasoning' && typeof block.text === 'string') {
              const text = stripInjectedContext(block.text)
              if (text !== '') blocks.push({ kind: 'reasoning', text })
            } else if (block.type === 'text' && typeof block.text === 'string') {
              const text = stripInjectedContext(block.text)
              if (text !== '') blocks.push({ kind: 'text', text })
            } else if (block.type === 'tool-call') {
              blocks.push({
                kind: 'tool',
                callId: block.id || block.callId || '',
                name: block.name || 'tool',
                arguments: typeof block.arguments === 'string' ? block.arguments : JSON.stringify(block.arguments || {}),
              })
            }
          }
          return blocks
        }

        function buildTranscript(entries) {
          const turns = []
          const calls = new Map()
          const live = { blocks: [], active: false, finished: false }
          const ensureLive = (index, type) => {
            if (!live.blocks[index] || live.blocks[index].kind !== type) {
              live.blocks[index] = type === 'tool'
                ? { kind: 'tool', callId: '', name: '', arguments: '', streaming: true }
                : { kind: type, text: '', streaming: true }
            }
            live.active = true
            return live.blocks[index]
          }
          const resetLive = () => {
            live.blocks = []
            live.active = false
            live.finished = false
          }
          const flushLive = () => {
            const blocks = live.blocks.filter(block => block && (block.kind === 'tool' || (block.text && block.text !== '')))
            if (blocks.length > 0) {
              turns.push({ kind: 'assistant', key: 'live', blocks, streaming: !live.finished })
            }
            live.blocks = []
            live.active = false
            live.finished = false
          }
          for (const entry of entries || []) {
            if (!entry || typeof entry !== 'object') continue
            if (entry.type === 'transient') {
              const chunk = entry.event && entry.event.data && entry.event.data.chunk
              if (!chunk) continue
              const index = Number.isFinite(chunk.index) ? chunk.index : 0
              if (chunk.type === 'block-start') {
                const blockType = chunk.blockType === 'reasoning' ? 'reasoning'
                  : chunk.blockType === 'tool-call' ? 'tool' : 'text'
                live.blocks[index] = blockType === 'tool'
                  ? { kind: 'tool', callId: '', name: '', arguments: '', streaming: true }
                  : { kind: blockType, text: '', streaming: true }
                live.active = true
              } else if (chunk.type === 'text-delta' && typeof chunk.text === 'string') {
                ensureLive(index, 'text').text += chunk.text
              } else if (chunk.type === 'reasoning-delta' && typeof chunk.text === 'string') {
                ensureLive(index, 'reasoning').text += chunk.text
              } else if (chunk.type === 'tool-call-delta') {
                const block = ensureLive(index, 'tool')
                if (typeof chunk.id === 'string') block.callId = chunk.id
                if (typeof chunk.name === 'string' && chunk.name !== '') block.name = chunk.name
                if (typeof chunk.argumentsDelta === 'string') block.arguments += chunk.argumentsDelta
              } else if (chunk.type === 'block-end' && chunk.block) {
                const block = chunk.block
                if (block.type === 'reasoning' || block.type === 'text') {
                  live.blocks[index] = { kind: block.type, text: block.text || '', streaming: true }
                } else if (block.type === 'tool-call') {
                  live.blocks[index] = {
                    kind: 'tool',
                    callId: block.id || block.callId || '',
                    name: block.name || 'tool',
                    arguments: typeof block.arguments === 'string' ? block.arguments : JSON.stringify(block.arguments || {}),
                    streaming: true,
                  }
                }
                live.active = true
              } else if (chunk.type === 'finish') {
                live.finished = true
              }
              continue
            }
            const event = entry.event
            if (!event || typeof event !== 'object') continue
            const data = event.data || {}
            if (event.type === 'user/message') {
              if (!data.source || data.source.kind !== 'user') continue
              const parts = Array.isArray(data.content) ? data.content : []
              const images = parts.filter(part => part && part.type === 'image').length
              const text = stripInjectedContext(blocksText(parts.filter(part => !part || part.type !== 'image')))
              const stamp = typeof event.time === 'number' ? event.time : (event.time ? Date.parse(event.time) || 0 : 0)
              if (text !== '' || images > 0) turns.push({ kind: 'user', key: `u${event.seq}`, text, images, time: stamp })
            } else if (event.type === 'assistant/message') {
              resetLive()
              const blocks = normalizeAssistantBlocks((data.message || {}).content)
              const stamp = typeof event.time === 'number' ? event.time : (event.time ? Date.parse(event.time) || 0 : 0)
              if (blocks.length > 0) turns.push({ kind: 'assistant', key: `a${event.seq}`, blocks, streaming: false, time: stamp })
            } else if (event.type === 'tool/call') {
              const callId = data.callId || ''
              if (callId !== '') {
                calls.set(callId, {
                  callId,
                  name: data.name || 'tool',
                  arguments: typeof data.arguments === 'string' ? data.arguments : JSON.stringify(data.arguments || {}),
                  status: 'running',
                  output: '',
                  isError: false,
                })
              }
            } else if (event.type === 'tool/result') {
              const message = data.message || {}
              const callId = message.toolCallId || (message.source && message.source.callId) || ''
              if (callId !== '') {
                const existing = calls.get(callId) || { callId, name: message.name || 'tool', arguments: '', status: 'done', output: '', isError: false }
                existing.status = message.isError === true ? 'error' : 'done'
                existing.isError = message.isError === true
                existing.output = blocksText(message.content)
                calls.set(callId, existing)
              }
            } else if (event.type === 'turn/end') {
              flushLive()
              const reason = data.reason || {}
              if (reason.kind === 'error') {
                const text = reason.error && reason.error.message ? reason.error.message : 'The turn failed.'
                turns.push({ kind: 'error', key: `e${event.seq}`, text })
              } else if (reason.kind === 'aborted') {
                turns.push({ kind: 'notice', key: `n${event.seq}`, text: 'stopped' })
              }
            }
          }
          flushLive()
          const referenced = new Set()
          for (const turn of turns) {
            if (turn.kind !== 'assistant') continue
            turn.blocks = turn.blocks.map((block) => {
              if (block.kind !== 'tool') return block
              const call = calls.get(block.callId) || {
                callId: block.callId,
                name: block.name || 'tool',
                arguments: block.arguments || '',
                status: 'preparing',
                output: '',
                isError: false,
              }
              if (call.callId) referenced.add(call.callId)
              return { ...block, name: call.name || block.name, call }
            })
          }
          const extra = [...calls.values()].filter(call => !referenced.has(call.callId))
          if (extra.length > 0) {
            turns.push({
              kind: 'assistant',
              key: 'extra-tools',
              blocks: extra.map(call => ({ kind: 'tool', callId: call.callId, name: call.name, call })),
              streaming: false,
            })
          }
          return turns
        }

        function safeLinkHref(value) {
          const trimmed = String(value || '').trim()
          return /^(https?:\/\/|\/(?!\/))/i.test(trimmed) ? trimmed : undefined
        }

        function safeImageSrc(value) {
          const trimmed = String(value || '').trim()
          return /^(https?:\/\/|\/(?!\/)|data:image\/(png|jpeg|webp|gif|avif);base64,)/i.test(trimmed) ? trimmed : undefined
        }

        /* ---- Local file paths → servable URLs -------------------------------
           Agents quote real disk paths (`/home/<user>/.dsh/…`, `file://…`,
           `~/shots/a.png`). Browsers cannot fetch those, so every embedded
           screenshot rendered as a broken icon and every path was dead text.
           The Host serves the same paths through `/botmode/api/files`, confined
           to the Bot folders / room work dirs / DSH attachment store. */
        const LOCAL_FILES_ROUTE = '/botmode/api/files'
        const WEB_ROUTE_PREFIX_RE = /^\/(botmode|api|assets|static|_next|icons|favicon|node_modules)(\/|$)/i
        const LOCAL_PATH_HINT_RE = /\/(?:\.dsh|attachments|objects|shots|screenshots|frames|media|outputs|exports|downloads|workspace|home|root|tmp|var|opt|srv|mnt|data)\//i
        const FILE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|svg|mp4|webm|mov|m4v|mp3|wav|ogg|m4a|flac|pdf|md|markdown|txt|log|csv|tsv|json|ya?ml|zip|tar|gz|docx?|xlsx?|pptx?|py|js|mjs|ts|sh|html?|sql|xml)$/i
        const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i
        const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v)$/i
        const AUDIO_EXT_RE = /\.(mp3|wav|ogg|m4a|flac)$/i

        function stripFileScheme(value) {
          return String(value || '').trim().replace(/^file:\/\/(?:localhost)?/i, '')
        }

        function looksLikeLocalPath(value) {
          const raw = stripFileScheme(value)
          if (!raw || /\s/.test(raw)) return false
          if (/^(https?:)?\/\//i.test(raw)) return false
          if (raw.startsWith('~/')) return true
          if (!raw.startsWith('/')) return false
          if (/[?#]/.test(raw)) return false
          if (WEB_ROUTE_PREFIX_RE.test(raw)) return false
          if (FILE_EXT_RE.test(raw) || LOCAL_PATH_HINT_RE.test(raw)) return true
          const segments = raw.split('/').filter(Boolean)
          return segments.length >= 3 && /^[A-Za-z0-9._-]+$/.test(segments[segments.length - 1] || '')
        }

        function localFileHref(value, opts = {}) {
          const raw = stripFileScheme(value)
          if (!raw) return ''
          const params = new URLSearchParams()
          params.set('path', raw)
          if (opts.botId) params.set('botId', opts.botId)
          if (opts.inline === false) params.set('inline', '0')
          return `${LOCAL_FILES_ROUTE}?${params.toString()}`
        }

        function fileBasename(value) {
          const raw = stripFileScheme(value).replace(/\/+$/, '')
          const parts = raw.split('/')
          return parts[parts.length - 1] || raw
        }

        /* Images: inline local files, keep genuine same-origin app URLs. */
        function resolveImageSrc(value) {
          const trimmed = String(value || '').trim()
          if (looksLikeLocalPath(trimmed)) return localFileHref(trimmed)
          return safeImageSrc(trimmed)
        }

        /* Links: a local path becomes a download; media keeps inline preview. */
        function fileHrefWithMode(value) {
          const trimmed = String(value || '').trim()
          if (!looksLikeLocalPath(trimmed)) return safeLinkHref(trimmed)
          const previewable = IMAGE_EXT_RE.test(trimmed) || VIDEO_EXT_RE.test(trimmed)
            || AUDIO_EXT_RE.test(trimmed) || /\.pdf$/i.test(trimmed)
          return localFileHref(trimmed, { inline: previewable })
        }

        /* A code span that is really an address or a path must stay clickable. */
        function resolveCodeHref(value) {
          const raw = String(value || '').trim().replace(/[，。；、）)\]】]+$/, '')
          if (!raw || /\s/.test(raw)) return undefined
          if (/^https?:\/\/\S+$/i.test(raw)) return raw
          if (looksLikeLocalPath(raw)) return fileHrefWithMode(raw)
          if (/^\/(?!\/)\S*$/.test(raw) && (FILE_EXT_RE.test(raw) || /^\/(botmode|api)\//i.test(raw))) return raw
          return undefined
        }

        const HTML_ARTIFACT_CSP = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:;">'
        function wrapHtmlArtifactCsp(html) {
          const raw = String(html || '')
          if (/<head[\s>]/i.test(raw)) return raw.replace(/<head([\s>])/i, `<head$1${HTML_ARTIFACT_CSP}`)
          return `<!doctype html><html><head>${HTML_ARTIFACT_CSP}</head><body>${raw}</body></html>`
        }

        function currentFormatSettings() {
          const st = hostStore.getSnapshot().state
          const rf = st && st.settings && st.settings.responseFormat
          return {
            enabled: !rf || rf.enabled !== false,
            extendedMarkdown: !rf || rf.extendedMarkdown !== false,
            diagramsAndMath: !rf || rf.diagramsAndMath !== false,
            artifacts: !rf || rf.artifacts !== false,
            structuredCards: !rf || rf.structuredCards !== false,
            multimodal: !rf || rf.multimodal !== false,
          }
        }

        const MENTION_BEFORE_DISALLOW_RE = /[A-Za-z0-9._+-]/
        const MENTION_IDENT_RE = /[\p{L}\p{N}_]/u
        const MENTION_ASCII_IDENT_RE = /[A-Za-z0-9_]/
        const MENTION_ENDS_CJK_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]$/u

        function escapeRegExp(value) {
          return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        }

        function buildMentionTokens(mentionMembers) {
          const tokens = []
          const list = Array.isArray(mentionMembers) ? mentionMembers : []
          for (const bot of list) {
            if (!bot || typeof bot.id !== 'string') continue
            const color = bot.color || COLORS[0]
            const name = typeof bot.name === 'string' ? bot.name.trim() : ''
            if (name !== '') {
              tokens.push({ id: bot.id, token: name, label: name, color, kind: 'bot' })
            }
            if (bot.id && bot.id !== name) {
              tokens.push({ id: bot.id, token: bot.id, label: name || bot.id, color, kind: 'bot' })
            }
          }
          for (const word of ['所有人', '全员', 'everyone', 'all']) {
            tokens.push({ id: '__all__', token: word, label: word, color: '#4d6bfe', kind: 'all' })
          }
          for (const word of ['user', 'human', '你']) {
            tokens.push({ id: '__user__', token: word, label: word, color: '#ea580c', kind: 'user' })
          }
          tokens.sort((a, b) => b.token.length - a.token.length)
          return tokens
        }

        function findMentionSpans(rawText, mentionMembers) {
          const text = String(rawText || '')
          if (!text || (!text.includes('@') && !text.includes('＠'))) return []
          if (!Array.isArray(mentionMembers) || mentionMembers.length === 0) return []
          const tokens = buildMentionTokens(mentionMembers)
          const consumed = new Uint8Array(text.length)
          const spans = []
          for (const entry of tokens) {
            const regex = new RegExp(`[@＠][ \\t]?${escapeRegExp(entry.token)}`, 'giu')
            for (const match of text.matchAll(regex)) {
              const start = match.index ?? 0
              const end = start + match[0].length
              let overlap = false
              for (let i = start; i < end; i += 1) {
                if (consumed[i] === 1) { overlap = true; break }
              }
              if (overlap) continue
              const prev = start > 0 ? text[start - 1] : ''
              const next = end < text.length ? text[end] : ''
              if (prev !== '' && MENTION_BEFORE_DISALLOW_RE.test(prev)) continue
              const allowCjkAfter = entry.kind !== 'user' && MENTION_ENDS_CJK_RE.test(entry.token)
              if (next !== '' && (allowCjkAfter ? MENTION_ASCII_IDENT_RE.test(next) : MENTION_IDENT_RE.test(next))) continue
              for (let i = start; i < end; i += 1) consumed[i] = 1
              spans.push({
                start,
                end,
                raw: match[0],
                id: entry.id,
                label: entry.label,
                color: entry.color,
                kind: entry.kind,
              })
            }
          }
          spans.sort((a, b) => a.start - b.start)
          return spans
        }

        function renderTextWithMentions(rawText, keyPrefix, mentionMembers) {
          const text = String(rawText || '')
          const spans = findMentionSpans(text, mentionMembers)
          if (spans.length === 0) return [text]
          const out = []
          let cursor = 0
          spans.forEach((span, idx) => {
            if (span.start > cursor) out.push(text.slice(cursor, span.start))
            out.push(h('span', {
              key: `${keyPrefix}-m${idx}`,
              className: 'bm-mention-pill',
              style: { '--bm-mc': span.color },
            },
            h('span', { className: 'bm-mention-dot', 'aria-hidden': 'true' }),
            `@${span.label}`))
            cursor = span.end
          })
          if (cursor < text.length) out.push(text.slice(cursor))
          return out
        }

        const PLAIN_LINK_RE = /https?:\/\/[^\s<>"'`）)】\]，。；、]+|(?:~\/|\/)[A-Za-z0-9._\-\/]{2,}\.(?:png|jpe?g|webp|gif|bmp|avif|svg|mp4|webm|mov|mp3|wav|m4a|ogg|pdf|md|txt|csv|json|ya?ml|zip|docx?|xlsx?|pptx?|log|py|js|ts|sh|html?)/gi

        /* Bare addresses and bare disk paths in prose stay clickable too. */
        function renderAutolinks(text, keyPrefix) {
          const source = String(text || '')
          const nodes = []
          let cursor = 0
          let index = 0
          for (const match of source.matchAll(PLAIN_LINK_RE)) {
            const raw = match[0]
            const start = match.index ?? 0
            if (start > cursor) nodes.push(source.slice(cursor, start))
            const href = /^https?:\/\//i.test(raw) ? raw : fileHrefWithMode(raw)
            nodes.push(href
              ? h('a', {
                key: `${keyPrefix}-al${index++}`,
                className: 'bm-inline-link',
                href,
                target: '_blank',
                rel: 'noreferrer noopener',
                title: raw,
              }, raw)
              : raw)
            cursor = start + raw.length
          }
          if (cursor < source.length) nodes.push(source.slice(cursor))
          return nodes
        }

        function MediaThumb(props) {
          const [failed, setFailed] = useState(false)
          const alt = props.alt || props.label || 'image'
          const ext = (FILE_EXT_RE.exec(props.path || '') || [])[0] || ''
          const badge = (ext ? ext.slice(1) : 'img').slice(0, 4).toUpperCase()
          const href = props.href || props.src
          if (failed) {
            return h('a', {
              className: 'bm-inline-file',
              href,
              target: '_blank',
              rel: 'noreferrer noopener',
              title: props.path || href,
            },
            h('span', { className: 'bm-inline-file-badge' }, badge),
            h('span', { className: 'bm-inline-file-name' }, alt))
          }
          return h('a', {
            className: 'bm-inline-media-link',
            href,
            target: '_blank',
            rel: 'noreferrer noopener',
            title: props.path || alt,
          },
          h('img', {
            src: props.src,
            alt,
            className: 'bm-inline-img',
            loading: 'lazy',
            onError: () => setFailed(true),
          }))
        }

        function inlineMarkdown(text, keyPrefix, fmt = currentFormatSettings(), mentionMembers = null) {
          const nodes = []
          const pattern = /(!\[[^\]]*\]\([^)]+\)|\*\*[^*]+\*\*|`[^`]+`|\$[^$\n]+\$|\[[^\]]+\]\([^)]+\))/g
          let cursor = 0
          let index = 0
          const pushPlain = (slice, subKey) => {
            if (!slice) return
            const pieces = mentionMembers && mentionMembers.length > 0
              ? renderTextWithMentions(slice, subKey, mentionMembers)
              : [slice]
            pieces.forEach((piece, pieceIndex) => {
              if (typeof piece === 'string') nodes.push(...renderAutolinks(piece, `${subKey}-l${pieceIndex}`))
              else nodes.push(piece)
            })
          }
          for (const match of String(text || '').matchAll(pattern)) {
            if (match.index > cursor) pushPlain(text.slice(cursor, match.index), `${keyPrefix}-p${index}`)
            const token = match[0]
            const key = `${keyPrefix}-i${index++}`
            if (token.startsWith('![')) {
              const img = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(token)
              const rawSrc = img ? img[2].trim() : ''
              const src = img ? resolveImageSrc(rawSrc) : undefined
              if (src && fmt.multimodal) {
                const local = looksLikeLocalPath(rawSrc)
                nodes.push(h(MediaThumb, {
                  key,
                  src,
                  href: local ? fileHrefWithMode(rawSrc) : src,
                  alt: (img[1] || '').trim() || (local ? fileBasename(rawSrc) : 'image'),
                  label: local ? fileBasename(rawSrc) : '',
                  path: rawSrc,
                }))
              } else {
                nodes.push(token)
              }
            } else if (token.startsWith('**')) {
              const inner = token.slice(2, -2)
              nodes.push(h('strong', { key },
                mentionMembers && mentionMembers.length > 0
                  ? renderTextWithMentions(inner, `${key}-b`, mentionMembers)
                  : inner))
            } else if (token.startsWith('`')) {
              const inner = token.slice(1, -1)
              const codeHref = resolveCodeHref(inner)
              nodes.push(codeHref
                ? h('a', {
                  key,
                  className: 'bm-inline-code bm-inline-code-link',
                  href: codeHref,
                  target: '_blank',
                  rel: 'noreferrer noopener',
                  title: inner,
                }, inner)
                : h('code', { key, className: 'bm-inline-code' }, inner))
            } else if (token.startsWith('$') && token.endsWith('$') && fmt.diagramsAndMath) {
              nodes.push(h('span', { key, className: 'bm-math-inline' }, token.slice(1, -1)))
            } else {
              const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token)
              const rawHref = link === null ? '' : link[2].trim()
              const href = link === null ? undefined : fileHrefWithMode(rawHref)
              const local = looksLikeLocalPath(rawHref)
              if (href && fmt.multimodal && (AUDIO_EXT_RE.test(rawHref) || AUDIO_EXT_RE.test(href))) {
                nodes.push(h('audio', { key, controls: true, src: href, className: 'bm-inline-audio' }))
              } else if (href && fmt.multimodal && (VIDEO_EXT_RE.test(rawHref) || VIDEO_EXT_RE.test(href))) {
                nodes.push(h('video', { key, controls: true, src: href, className: 'bm-inline-video', preload: 'metadata' }))
              } else {
                nodes.push(href
                  ? h('a', {
                    key,
                    className: local ? 'bm-inline-link bm-inline-link-file' : 'bm-inline-link',
                    href,
                    target: '_blank',
                    rel: 'noreferrer noopener',
                    title: local ? rawHref : undefined,
                  }, link[1])
                  : token)
              }
            }
            cursor = match.index + token.length
          }
          if (cursor < text.length) pushPlain(text.slice(cursor), `${keyPrefix}-tail`)
          return nodes
        }

        function ArtifactCard(props) {
          const t = useT()
          // Never auto-execute untrusted HTML scripts on render; require explicit Preview click + strict no-network CSP.
          const [mode, setMode] = useState(props.type === 'markdown' ? 'preview' : 'source')
          const [copied, setCopied] = useState(false)
          const copy = async () => {
            try {
              await navigator.clipboard.writeText(props.content)
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1600)
            } catch (_error) { /* clipboard unavailable */ }
          }
          const download = () => {
            try {
              const ext = props.type === 'html' ? 'html' : props.type === 'json' ? 'json' : props.type === 'markdown' ? 'md' : 'txt'
              const blob = new Blob([props.content], { type: 'text/plain;charset=utf-8' })
              const url = URL.createObjectURL(blob)
              const a = document.createElement('a')
              a.href = url
              a.download = `${String(props.title || 'artifact').replace(/[^\w\u4e00-\u9fa5.-]+/g, '_')}.${ext}`
              a.click()
              window.setTimeout(() => URL.revokeObjectURL(url), 1000)
            } catch (_error) { /* download unavailable */ }
          }
          return h('div', { className: 'bm-artifact' },
            h('div', { className: 'bm-artifact-head' },
              h('span', { className: 'bm-artifact-type' }, props.type || 'artifact'),
              h('span', { className: 'bm-artifact-title' }, props.title || 'Artifact'),
              (props.type === 'html' || props.type === 'markdown')
                ? h('button', {
                  type: 'button', className: 'bm-code-copy',
                  onClick: () => setMode(m => (m === 'preview' ? 'source' : 'preview')),
                }, t(mode === 'preview' ? 'rich.source' : 'rich.preview'))
                : null,
              h('button', { type: 'button', className: 'bm-code-copy', onClick: copy }, t(copied ? 'chat.copied' : 'chat.copy')),
              h('button', { type: 'button', className: 'bm-code-copy', onClick: download }, t('rich.download'))),
            h('div', { className: 'bm-artifact-body' },
              mode === 'preview' && props.type === 'html'
                ? h('iframe', { className: 'bm-artifact-iframe', sandbox: 'allow-scripts', srcDoc: wrapHtmlArtifactCsp(props.content), title: props.title })
                : mode === 'preview' && props.type === 'markdown'
                  ? h(MarkdownText, { text: props.content })
                  : h('pre', { style: { margin: 0, overflow: 'auto' } }, h('code', null, props.content))))
        }

        function DiffBlock(props) {
          const [copied, setCopied] = useState(false)
          const copy = async () => {
            try {
              await navigator.clipboard.writeText(props.code)
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1600)
            } catch (_error) { /* clipboard unavailable */ }
          }
          const lines = String(props.code || '').split('\n')
          return h('div', { className: 'bm-code' },
            h('div', { className: 'bm-code-head' },
              h('span', { className: 'bm-code-lang' }, 'diff'),
              h('button', { type: 'button', className: 'bm-code-copy', onClick: copy }, props.t(copied ? 'chat.copied' : 'chat.copy'))),
            h('pre', null, h('code', null, lines.map((line, i) => {
              const kind = line.startsWith('+') && !line.startsWith('+++')
                ? 'add'
                : line.startsWith('-') && !line.startsWith('---')
                  ? 'del'
                  : line.startsWith('@@')
                    ? 'hunk'
                    : 'ctx'
              return h('span', { key: `d${i}`, className: 'bm-diff-line', 'data-diff': kind }, line || ' ')
            }))))
        }

        function parseMermaidEdges(code) {
          const edges = []
          for (const rawLine of String(code || '').split('\n')) {
            const line = rawLine.trim()
            if (!line || /^(graph|flowchart|sequenceDiagram|stateDiagram|classDiagram|erDiagram|subgraph|end|%%)/i.test(line)) continue
            const seq = /^([^\s:>-]+)\s*(--?>>?|->>|-->>)\s*([^\s:]+)\s*:\s*(.+)$/.exec(line)
            if (seq) {
              edges.push({ from: seq[1], to: seq[3], label: seq[4].trim() })
              continue
            }
            const flow = /^([A-Za-z0-9_]+)(?:\[([^\]]+)\]|\(([^)]+)\)|\{([^}]+)\})?\s*(?:--?>|==>|-\.->)(?:\|([^|]+)\|)?\s*([A-Za-z0-9_]+)(?:\[([^\]]+)\]|\(([^)]+)\)|\{([^}]+)\})?/.exec(line)
            if (flow) {
              edges.push({
                from: (flow[2] || flow[3] || flow[4] || flow[1]).replace(/^["']|["']$/g, ''),
                label: (flow[5] || '').trim(),
                to: (flow[7] || flow[8] || flow[9] || flow[6]).replace(/^["']|["']$/g, ''),
              })
            }
          }
          return edges
        }

        function MermaidCard(props) {
          const [view, setView] = useState('diagram')
          const [copied, setCopied] = useState(false)
          const edges = useMemo(() => parseMermaidEdges(props.code), [props.code])
          const copy = async () => {
            try {
              await navigator.clipboard.writeText(props.code)
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1600)
            } catch (_error) { /* clipboard unavailable */ }
          }
          return h('div', { className: 'bm-code' },
            h('div', { className: 'bm-code-head' },
              h('span', { className: 'bm-code-lang' }, 'mermaid'),
              h('div', { style: { display: 'flex', gap: '8px' } },
                edges.length > 0
                  ? h('button', {
                    type: 'button', className: 'bm-code-copy',
                    onClick: () => setView(v => (v === 'diagram' ? 'source' : 'diagram')),
                  }, props.t(view === 'diagram' ? 'rich.source' : 'rich.diagram'))
                  : null,
                h('button', { type: 'button', className: 'bm-code-copy', onClick: copy }, props.t(copied ? 'chat.copied' : 'chat.copy')))),
            view === 'diagram' && edges.length > 0
              ? h('div', { className: 'bm-mermaid-viz' }, edges.map((edge, i) => h('div', { key: `me${i}`, className: 'bm-mermaid-edge' },
                h('span', { className: 'bm-mermaid-node' }, edge.from),
                h('span', { className: 'bm-mermaid-arrow' }, edge.label ? `── ${edge.label} →` : '──→'),
                h('span', { className: 'bm-mermaid-node' }, edge.to))))
              : h('pre', null, h('code', null, props.code)))
        }

        function MetricsCard(props) {
          const data = props.data || {}
          const items = Array.isArray(data) ? data : (Array.isArray(data.items) ? data.items : [])
          return h('div', { className: 'bm-metrics-card' },
            data.title ? h('strong', { style: { fontSize: '12.5px' } }, String(data.title)) : null,
            h('div', { className: 'bm-metrics-grid' }, items.map((item, idx) => h('div', {
              key: `mt${idx}`,
              className: 'bm-metric-tile',
              'data-tone': item.tone || 'neutral',
            },
              h('div', { className: 'bm-metric-label' }, String(item.label || '')),
              h('div', { className: 'bm-metric-val' }, String(item.value ?? '')),
              item.delta ? h('div', { className: 'bm-metric-delta' }, String(item.delta)) : null))))
        }

        function FileCard(props) {
          const t = useT()
          const data = props.data || {}
          const [copied, setCopied] = useState(false)
          const name = String(data.name || data.path || 'file')
          const ext = (name.includes('.') ? name.split('.').pop() : 'FILE').slice(0, 4).toUpperCase()
          const copyPath = async () => {
            try {
              await navigator.clipboard.writeText(String(data.path || data.url || name))
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1600)
            } catch (_error) { /* clipboard unavailable */ }
          }
          return h('div', { className: 'bm-file-card' },
            h('div', { className: 'bm-file-row' },
              h('span', { className: 'bm-file-icon' }, ext),
              h('div', { style: { flex: 1, minWidth: 0 } },
                h('div', { style: { fontWeight: 600, fontSize: '12.5px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, name),
                h('div', { className: 'bm-muted' }, [data.size, data.mime, data.path].filter(Boolean).join(' · '))),
              h('button', { type: 'button', className: 'bm-btn small', onClick: copyPath }, t(copied ? 'chat.copied' : 'rich.copyPath'))),
            data.description ? h('div', { className: 'bm-muted' }, String(data.description)) : null)
        }

        function StructCard(props) {
          const data = props.data || {}
          const fields = Array.isArray(data.fields) ? data.fields : []
          return h('div', { className: 'bm-struct-card' },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
              h('strong', { style: { fontSize: '13px', flex: 1 } }, String(data.title || 'Card')),
              data.badge ? h('span', { className: 'bm-status-pill' }, String(data.badge)) : null),
            data.subtitle ? h('div', { className: 'bm-muted' }, String(data.subtitle)) : null,
            fields.length > 0
              ? h('div', { className: 'bm-table-wrap', style: { margin: 0 } },
                h('table', { className: 'bm-table' },
                  h('tbody', null, fields.map((f, idx) => h('tr', { key: `sf${idx}` },
                    h('th', { style: { width: '34%' } }, String(f.label || '')),
                    h('td', null, String(f.value ?? '')))))))
              : null,
            data.note ? h('div', { className: 'bm-muted' }, String(data.note)) : null)
        }

        function parseMarkdownTable(lines) {
          if (lines.length < 2) return null
          const rowRe = /^\s*\|(.+)\|\s*$/
          const sepRe = /^\s*\|(?:\s*:?-{2,}:?\s*\|)+\s*$/
          if (!rowRe.test(lines[0]) || !sepRe.test(lines[1])) return null
          const splitRow = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim())
          const headers = splitRow(lines[0])
          const rows = lines.slice(2).filter(l => l.trim().includes('|')).map(splitRow)
          return { headers, rows }
        }

        function MarkdownText(props) {
          const t = useT()
          const fmt = props.formatOptions || currentFormatSettings()
          const mentionMembers = props.mentionMembers || null
          const nodes = []
          const source = String(props.text || '')

          // Password-vault markers render as an inline card instead of raw text.
          // Split on VAULT_CARD_MARKER_RE so the rest keeps its normal markdown flow.
          if (source.indexOf('[vault-card:') !== -1) {
            const segments = source.split(VAULT_CARD_MARKER_RE)
            for (let si = 0; si < segments.length; si += 1) {
              if (si % 2 === 1) {
                nodes.push(h(VaultCard, { key: `vault-${si}-${segments[si]}`, cardId: segments[si] }))
              } else if (segments[si].trim() !== '') {
                nodes.push(h('div', { key: `vault-text-${si}`, className: 'bm-vault-adjacent' },
                  h(MarkdownText, { text: segments[si], formatOptions: fmt, mentionMembers })))
              }
            }
            return h('div', { className: 'bm-md' }, nodes)
          }
          let index = 0

          const renderFencedOrPlain = (segment) => {
            const fence = /```([^\n`]*)\n([\s\S]*?)```|\$\$([\s\S]+?)\$\$/g
            let cursor = 0
            const pushProse = (prose) => {
              const paragraphs = prose.split(/\n{2,}/)
              for (const paragraph of paragraphs) {
                if (paragraph.trim() === '') continue
                const lines = paragraph.split('\n')
                if (fmt.extendedMarkdown) {
                  const tbl = parseMarkdownTable(lines)
                  if (tbl) {
                    nodes.push(h('div', { key: `md-tbl${index++}`, className: 'bm-table-wrap' },
                      h('table', { className: 'bm-table' },
                        h('thead', null, h('tr', null, tbl.headers.map((col, ci) => h('th', { key: `th${ci}` }, inlineMarkdown(col, `th${index}-${ci}`, fmt, mentionMembers))))),
                        h('tbody', null, tbl.rows.map((row, ri) => h('tr', { key: `tr${ri}` },
                          tbl.headers.map((_, ci) => h('td', { key: `td${ci}` }, inlineMarkdown(row[ci] || '', `td${index}-${ri}-${ci}`, fmt, mentionMembers)))))))))
                    continue
                  }
                }
                if (/^#{1,4}\s/.test(lines[0])) {
                  const level = Math.min(4, (lines[0].match(/^#+/) || ['#'])[0].length)
                  nodes.push(h(`h${level + 2}`, { key: `md-h${index++}`, className: 'bm-md-heading' },
                    inlineMarkdown(lines[0].replace(/^#{1,4}\s/, ''), `h${index}`, fmt, mentionMembers)))
                  if (lines.length > 1) pushProse(lines.slice(1).join('\n'))
                  continue
                }
                if (lines.every(line => /^\s*[-*]\s+/.test(line))) {
                  nodes.push(h('ul', { key: `md-ul${index++}`, className: 'bm-md-list' },
                    lines.map((line, lineIndex) => h('li', { key: `li${lineIndex}` },
                      inlineMarkdown(line.replace(/^\s*[-*]\s+/, ''), `li${index}-${lineIndex}`, fmt, mentionMembers)))))
                  continue
                }
                if (lines.every(line => /^\s*\d+[.)]\s+/.test(line))) {
                  nodes.push(h('ol', { key: `md-ol${index++}`, className: 'bm-md-list' },
                    lines.map((line, lineIndex) => h('li', { key: `li${lineIndex}` },
                      inlineMarkdown(line.replace(/^\s*\d+[.)]\s+/, ''), `li${index}-${lineIndex}`, fmt, mentionMembers)))))
                  continue
                }
                if (lines.every(line => /^>\s?/.test(line))) {
                  const stripped = lines.map(line => line.replace(/^>\s?/, ''))
                  const calloutMatch = fmt.extendedMarkdown ? /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i.exec(stripped[0] || '') : null
                  if (calloutMatch) {
                    const tone = calloutMatch[1].toLowerCase()
                    const rest = [calloutMatch[2], ...stripped.slice(1)].filter(Boolean).join('\n')
                    nodes.push(h('div', { key: `md-co${index++}`, className: 'bm-callout', 'data-tone': tone },
                      h('div', { className: 'bm-callout-head' }, calloutMatch[1].toUpperCase()),
                      rest ? h('div', null, inlineMarkdown(rest, `co${index}`, fmt, mentionMembers)) : null))
                    continue
                  }
                  nodes.push(h('blockquote', { key: `md-bq${index++}`, className: 'bm-md-quote' },
                    inlineMarkdown(stripped.join('\n'), `bq${index}`, fmt, mentionMembers)))
                  continue
                }
                const children = []
                lines.forEach((line, lineIndex) => {
                  if (lineIndex > 0) children.push(h('br', { key: `br${lineIndex}` }))
                  children.push(...inlineMarkdown(line, `p${index}-${lineIndex}`, fmt, mentionMembers))
                })
                nodes.push(h('p', { key: `md-p${index++}`, className: 'bm-md-p' }, children))
              }
            }
            for (const match of segment.matchAll(fence)) {
              if (match.index > cursor) pushProse(segment.slice(cursor, match.index))
              if (match[3] !== undefined) {
                if (fmt.diagramsAndMath) {
                  nodes.push(h('div', { key: `md-math${index++}`, className: 'bm-math-block' }, match[3].trim()))
                } else {
                  pushProse(match[0])
                }
              } else {
                const language = (match[1] || '').trim().toLowerCase()
                const code = match[2] || ''
                if (language === 'diff' && fmt.extendedMarkdown) {
                  nodes.push(h(DiffBlock, { key: `md-diff${index++}`, code, t }))
                } else if (language === 'mermaid' && fmt.diagramsAndMath) {
                  nodes.push(h(MermaidCard, { key: `md-merm${index++}`, code, t }))
                } else if ((language === 'metrics' || language === 'card' || language === 'file') && fmt.structuredCards) {
                  let parsed = null
                  try { parsed = JSON.parse(code) } catch (_err) { parsed = null }
                  if (parsed && typeof parsed === 'object') {
                    if (language === 'metrics') nodes.push(h(MetricsCard, { key: `md-met${index++}`, data: parsed }))
                    else if (language === 'file') nodes.push(h(FileCard, { key: `md-file${index++}`, data: parsed }))
                    else nodes.push(h(StructCard, { key: `md-card${index++}`, data: parsed }))
                  } else {
                    nodes.push(h(CodeBlock, { key: `md-code${index++}`, language, code, t }))
                  }
                } else {
                  nodes.push(h(CodeBlock, { key: `md-code${index++}`, language, code, t }))
                }
              }
              cursor = match.index + match[0].length
            }
            if (cursor < segment.length) pushProse(segment.slice(cursor))
          }

          // Top-level structured XML tags: <artifact ...>...</artifact> & <details><summary>...</summary>...</details>
          const xmlPattern = /<artifact\b([^>]*)>([\s\S]*?)<\/artifact>|<details\b[^>]*>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/gi
          let topCursor = 0
          for (const match of source.matchAll(xmlPattern)) {
            if (match.index > topCursor) renderFencedOrPlain(source.slice(topCursor, match.index))
            if (match[1] !== undefined && match[2] !== undefined && fmt.artifacts) {
              const attrs = match[1] || ''
              const title = (/title="([^"]+)"/i.exec(attrs)?.[1] ?? /title='([^']+)'/i.exec(attrs)?.[1] ?? 'Artifact').trim()
              const type = (/type="([^"]+)"/i.exec(attrs)?.[1] ?? /type='([^']+)'/i.exec(attrs)?.[1] ?? 'code').trim().toLowerCase()
              nodes.push(h(ArtifactCard, { key: `md-art${index++}`, type, title, content: match[2].trim() }))
            } else if (match[3] !== undefined && match[4] !== undefined && fmt.extendedMarkdown) {
              nodes.push(h('details', { key: `md-det${index++}`, className: 'bm-details' },
                h('summary', null, match[3].trim()),
                h('div', { className: 'bm-details-body' }, h(MarkdownText, { text: match[4].trim(), formatOptions: fmt, mentionMembers }))))
            } else {
              renderFencedOrPlain(match[0])
            }
            topCursor = match.index + match[0].length
          }
          if (topCursor < source.length) renderFencedOrPlain(source.slice(topCursor))

          return h('div', { className: 'bm-md' }, nodes)
        }

        function CodeBlock(props) {
          const [copied, setCopied] = useState(false)
          const copy = async () => {
            try {
              await navigator.clipboard.writeText(props.code)
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1600)
            } catch (_error) { /* clipboard unavailable */ }
          }
          return h('div', { className: 'bm-code' },
            h('div', { className: 'bm-code-head' },
              h('span', { className: 'bm-code-lang' }, props.language || 'text'),
              h('button', { type: 'button', className: 'bm-code-copy', onClick: copy },
                props.t(copied ? 'chat.copied' : 'chat.copy'))),
            h('pre', null, h('code', null, props.code)))
        }

        function ToolGlyph(props) {
          const name = String(props.name || '').toLowerCase()
          const common = { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, 'aria-hidden': true }
          if (name === 'bash' || name === 'shell') {
            return h('svg', common, h('rect', { x: 1.5, y: 2.5, width: 13, height: 11, rx: 2 }), h('path', { d: 'M4 6l2 2-2 2M8.5 10h3.5' }))
          }
          if (name === 'read' || name === 'write' || name === 'edit') {
            return h('svg', common, h('path', { d: 'M3 2h7l3 3v9H3z' }), h('path', { d: 'M9.5 2v3.5H13' }))
          }
          if (name === 'grep' || name === 'glob' || name === 'web_search') {
            return h('svg', common, h('circle', { cx: 7, cy: 7, r: 4.2 }), h('path', { d: 'M10.2 10.2L14 14' }))
          }
          if (name === 'web_fetch') {
            return h('svg', common, h('circle', { cx: 8, cy: 8, r: 5.8 }), h('path', { d: 'M2.4 8h11.2M8 2.2c2.8 3.4 2.8 8.2 0 11.6M8 2.2c-2.8 3.4-2.8 8.2 0 11.6' }))
          }
          if (name === 'reasoning' || name === 'think') {
            return h('svg', common,
              h('circle', { cx: 8, cy: 8, r: 5.6 }),
              h('path', { d: 'M8 4.6v6.8M4.6 8h6.8M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8' }))
          }
          if (name === 'skill' || name === 'bot_team' || name === 'message_agent') {
            return h('svg', common, h('path', { d: 'M8 1.8l1.7 3.6 3.9.5-2.9 2.7.8 3.9L8 10.6l-3.5 1.9.8-3.9L2.4 5.9l3.9-.5z' }))
          }
          return h('svg', common, h('circle', { cx: 8, cy: 8, r: 5.6 }), h('path', { d: 'M8 5.2v3.2l2.2 1.4' }))
        }

        function toolSummary(call) {
          const raw = String((call && call.arguments) || '').trim()
          if (raw === '') return ''
          try {
            const parsed = JSON.parse(raw)
            if (parsed && typeof parsed === 'object') {
              for (const key of ['description', 'command', 'path', 'query', 'name', 'target', 'url']) {
                if (typeof parsed[key] === 'string' && parsed[key] !== '') return parsed[key]
              }
              const first = Object.values(parsed).find(value => typeof value === 'string')
              if (typeof first === 'string') return first
            }
          } catch (_error) { /* show raw below */ }
          return raw
        }

        const TOOL_TITLE_KEYS = {
          bash: 'bash', sh: 'bash', shell: 'bash', zsh: 'bash', run: 'bash', exec: 'bash', pwsh: 'bash', powershell: 'bash',
          read: 'read', readfile: 'read', read_file: 'read',
          write: 'write', writefile: 'write', write_file: 'write',
          edit: 'edit', apply_patch: 'edit', applypatch: 'edit', patch: 'edit',
          read_image: 'readImage', readimage: 'readImage', view_image: 'readImage',
          grep: 'grep', search: 'grep', ripgrep: 'grep',
          glob: 'glob', find: 'glob', ls: 'glob',
          web_search: 'webSearch', websearch: 'webSearch',
          web_fetch: 'webFetch', webfetch: 'webFetch',
          skill: 'skill',
          message_agent: 'message', send_message: 'message',
          bot_team: 'botTeam', room_finish_task: 'botTeam',
        }

        /** The row title DSH shows for a tool: a Chinese/English verb, never the raw id. */
        function toolTitle(t, name) {
          const key = TOOL_TITLE_KEYS[String(name || '').toLowerCase()] || 'generic'
          return t(`chat.toolTitle.${key}`)
        }

        const looksLikePath = (value) => /^(?:~\/|\/|\.{1,2}\/|[A-Za-z]:[\\/])/.test(String(value || '').trim())

        /** First meaningful line of a reasoning block, without Markdown emphasis. */
        function reasoningSummary(text) {
          const line = String(text || '').split(/\r?\n/).map(part => part.trim()).find(part => part !== '') || ''
          return line.replaceAll('**', '').replace(/^[-*>#\s]+/, '').slice(0, 200)
        }

        /* ---- Password-vault card ------------------------------------------------
           A Bot emits `[vault-card:vc_xxx]` verbatim in its reply. The App swaps
           that marker for this form, fetches the one-shot card (origin + RSA
           public key) straight from the gateway, and encrypts the account +
           password entirely in the browser. The plaintext never reaches the
           chat, the model, or any log. */
        const VAULT_CARD_MARKER_RE = /\[vault-card:(vc_[a-z0-9]+)\]/g
        const vaultBytesToB64 = (bytes) => {
          let binary = ''
          const chunk = 0x8000
          for (let i = 0; i < bytes.length; i += chunk) {
            binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk))
          }
          return window.btoa(binary)
        }
        const vaultB64ToBytes = (b64) => {
          const binary = window.atob(String(b64 || '').replace(/\s/g, ''))
          const out = new Uint8Array(binary.length)
          for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i)
          return out
        }
        const vaultImportPublicKey = (pem) => {
          const body = String(pem || '')
            .replace(/-----BEGIN PUBLIC KEY-----/g, '')
            .replace(/-----END PUBLIC KEY-----/g, '')
            .replace(/\s/g, '')
          return window.crypto.subtle.importKey(
            'spki',
            vaultB64ToBytes(body),
            { name: 'RSA-OAEP', hash: 'SHA-256' },
            false,
            ['encrypt'],
          )
        }

        function VaultCard(props) {
          const t = useT()
          const cardId = props.cardId
          const [card, setCard] = useState(null)
          const [state, setState] = useState('loading') // loading | ready | expired | error | saved
          const [error, setError] = useState('')
          const [username, setUsername] = useState('')
          const [password, setPassword] = useState('')
          const [mode, setMode] = useState('update')
          const [busy, setBusy] = useState(false)
          useEffect(() => {
            let cancelled = false
            setState('loading')
            fetch(botmodeApi(`vault/card?cardId=${encodeURIComponent(cardId)}`), {
              credentials: 'include', cache: 'no-store',
            })
              .then(async (response) => {
                let payload = null
                try { payload = await response.json() } catch (_e) { payload = null }
                if (cancelled) return
                if (!response.ok || !payload || payload.ok !== true) {
                  setState(response.status === 404 ? 'expired' : 'error')
                  return
                }
                setCard(payload)
                setUsername(String(payload.usernamePrefill || ''))
                setMode(payload.targetEntryId ? 'update' : 'new')
                setState('ready')
              })
              .catch(() => { if (!cancelled) setState('error') })
            return () => { cancelled = true }
          }, [cardId])
          const submit = async (event) => {
            if (event && typeof event.preventDefault === 'function') event.preventDefault()
            if (busy || !card || !card.publicKey) return
            if (String(password).length === 0) { setError(t('chat.card.vaultPassword')); return }
            setBusy(true)
            setError('')
            try {
              if (!window.crypto || !window.crypto.subtle) throw new Error(t('chat.card.vaultEncryptFail'))
              const aesKey = await window.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt'])
              const rawKey = await window.crypto.subtle.exportKey('raw', aesKey)
              const iv = window.crypto.getRandomValues(new Uint8Array(12))
              const payloadBytes = new TextEncoder().encode(JSON.stringify({
                username: String(username || '').slice(0, 200),
                password: String(password),
              }))
              // The vault sets AAD = cardId; WebCrypto must use the same AAD or
              // GCM authentication fails on the server side.
              const aad = new TextEncoder().encode(cardId)
              const ciphertext = new Uint8Array(await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, aesKey, payloadBytes))
              // WebCrypto appends the 16-byte GCM auth tag to the ciphertext;
              // the vault expects ct and tag as separate fields.
              const tagBytes = ciphertext.slice(ciphertext.length - 16)
              const ctBytes = ciphertext.slice(0, ciphertext.length - 16)
              const publicKey = await vaultImportPublicKey(card.publicKey)
              const wrappedKey = await window.crypto.subtle.encrypt(
                { name: 'RSA-OAEP' }, publicKey, rawKey,
              )
              const response = await fetch(botmodeApi('vault/entry'), {
                method: 'POST',
                credentials: 'include',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                  cardId,
                  wrappedKey: vaultBytesToB64(new Uint8Array(wrappedKey)),
                  iv: vaultBytesToB64(iv),
                  ct: vaultBytesToB64(ctBytes),
                  tag: vaultBytesToB64(tagBytes),
                  ...(mode === 'new' ? { mode: 'new' } : {}),
                }),
              })
              let saved = null
              try { saved = await response.json() } catch (_e) { saved = null }
              if (!response.ok || !saved || saved.ok !== true) throw new Error((saved && saved.error) || `Vault answered ${response.status}`)
              setPassword('')
              setState('saved')
            } catch (failure) {
              setError((failure && failure.message) || t('chat.card.vaultError'))
              setBusy(false)
            }
          }
          const title = (card && card.title) || t('chat.card.vaultTitle')
          const origin = (card && card.origin) || ''
          return h('div', { className: 'bm-vault-card', 'data-state': state },
            h('div', { className: 'bm-vault-head' },
              h('span', { className: 'bm-vault-icon' }, '🔐'),
              h('span', { className: 'bm-vault-title' }, title),
              h('span', { className: 'bm-vault-badge' }, 'vault')),
            state === 'loading'
              ? h('div', { className: 'bm-vault-body bm-muted' }, '…')
              : state === 'expired'
                ? h('div', { className: 'bm-vault-body bm-vault-note' }, t('chat.card.vaultExpired'))
                : state === 'error'
                  ? h('div', { className: 'bm-vault-body bm-vault-note' }, t('chat.card.vaultError'))
                  : state === 'saved'
                    ? h('div', { className: 'bm-vault-body bm-vault-saved' }, '✓ ', t('chat.card.vaultSaved'))
                    : h('form', { className: 'bm-vault-body', onSubmit: submit },
                      h('div', { className: 'bm-vault-desc' }, t('chat.card.vaultDesc')),
                      origin !== ''
                        ? h('div', { className: 'bm-vault-origin' },
                          h('span', { className: 'bm-vault-label' }, t('chat.card.vaultOrigin')),
                          h('code', null, origin))
                        : null,
                      h('label', { className: 'bm-vault-field' },
                        h('span', { className: 'bm-vault-label' }, t('chat.card.vaultUsername')),
                        h('input', {
                          className: 'bm-input', value: username, autoComplete: 'username',
                          placeholder: t('chat.card.vaultUsernamePlaceholder'),
                          onChange: e => setUsername(e.target.value),
                        })),
                      h('label', { className: 'bm-vault-field' },
                        h('span', { className: 'bm-vault-label' }, t('chat.card.vaultPassword')),
                        h('input', {
                          className: 'bm-input', type: 'password', value: password, autoComplete: 'current-password',
                          placeholder: t('chat.card.vaultPasswordPlaceholder'),
                          onChange: e => setPassword(e.target.value),
                        })),
                      h('div', { className: 'bm-vault-hint' }, t('chat.card.vaultOriginHint')),
                      error !== '' ? h('div', { className: 'bm-error' }, error) : null,
                      h('div', { className: 'bm-vault-actions' },
                        h('button', { type: 'submit', className: 'bm-btn small primary', disabled: busy }, t('chat.card.vaultSave')))))
        }

        /** A tool-approval card rendered inline in the conversation. */
        function ApprovalCard(props) {
          const t = useT()
          const approval = props.entry
          const decide = (decision) => {
            props.onCommand('approval.decide', { approvalId: approval.id, decision }).catch(() => {})
          }
          return h('div', { className: 'bm-approval bm-inline-approval' },
            h('div', { className: 'bm-approval-text' },
              h('span', { className: 'bm-approval-name' }, approval.botName || 'Bot'),
              h('span', { className: 'bm-approval-tool' }, approval.toolName),
              approval.reason ? h('span', { className: 'bm-approval-reason' }, approval.reason) : null),
            h('div', { className: 'bm-approval-actions' },
              h('button', { type: 'button', className: 'bm-btn small primary', onClick: () => decide('once') }, t('approval.once')),
              !approval.roomId && !approval.onceOnly
                ? h('button', { type: 'button', className: 'bm-btn small', onClick: () => decide('session') }, t('approval.session'))
                : null,
              !approval.roomId && !approval.onceOnly
                ? h('button', { type: 'button', className: 'bm-btn small', onClick: () => decide('always') }, t('approval.always'))
                : null,
              h('button', { type: 'button', className: 'bm-btn small danger', onClick: () => decide('deny') }, t('approval.deny'))))
        }

        /**
         * Pending human-interaction cards (tool approval / ask_user_question /
         * screen takeover) rendered IN the conversation instead of a top banner.
         * The caller pre-filters entries to the current Bot or Group Room.
         */
        function InteractionCards(props) {
          const t = useT()
          const approvals = props.approvals || []
          const questions = props.questions || []
          const helps = props.screenHelps || []
          const total = approvals.length + questions.length + helps.length
          if (total === 0) return null
          return h('div', { className: 'bm-interaction-cards' },
            approvals.map(approval => h('div', { key: `apr-${approval.id}`, className: 'bm-interaction-item' },
              h('div', { className: 'bm-interaction-kind' }, t('chat.card.approval')),
              h(ApprovalCard, { entry: approval, onCommand: props.onCommand }))),
            questions.map(question => h('div', { key: `q-${question.id}`, className: 'bm-interaction-item' },
              h('div', { className: 'bm-interaction-kind' }, t('chat.card.question')),
              h(QuestionCard, { entry: question }))),
            helps.map(help => h('div', { key: `help-${help.id}`, className: 'bm-interaction-item' },
              h('div', { className: 'bm-interaction-kind' }, t('chat.card.screenHelp')),
              h(ScreenHelpCard, {
                entry: help,
                onCommand: props.onCommand,
                onTakeover: props.onTakeover,
              }))))
        }

        function ToolCallRow(props) {
          const t = useT()
          const call = props.call || {}
          const [open, setOpen] = useState(false)
          const status = call.status || 'preparing'
          const name = call.name || props.name || 'tool'
          const summary = toolSummary(call)
          const output = String(call.output || '')
          const busy = status === 'running' || status === 'preparing'
          const expandable = status !== 'preparing' && (String(call.arguments || '') !== '' || output !== '')
          return h('div', { className: 'bm-row bm-row-tool', 'data-state': status },
            h('button', {
              type: 'button', className: 'bm-row-head', onClick: () => expandable && setOpen(value => !value),
              'aria-expanded': expandable ? open : undefined,
            },
              h('span', { className: 'bm-row-icon' }, busy ? h('span', { className: 'bm-spin' }) : h(ToolGlyph, { name })),
              h('span', { className: 'bm-row-title' }, toolTitle(t, name)),
              summary !== ''
                ? h('span', { className: 'bm-row-sep', 'aria-hidden': true })
                : null,
              summary !== ''
                ? h('span', {
                  className: 'bm-row-summary',
                  'data-path': looksLikePath(summary) ? 'true' : undefined,
                }, summary)
                : null,
              expandable ? h('span', { className: 'bm-row-chevron', 'data-open': open, 'aria-hidden': true }, '›') : null),
            open && expandable
              ? h('div', { className: 'bm-tool-body' },
                String(call.arguments || '') !== ''
                  ? h('div', { className: 'bm-tool-block' },
                    h('div', { className: 'bm-tool-label' }, t('chat.toolArgs')),
                    h('pre', null, String(call.arguments)))
                  : null,
                h('div', { className: 'bm-tool-block' },
                  h('div', { className: 'bm-tool-label' }, t('chat.toolOutput')),
                  output === '' ? h('div', { className: 'bm-tool-empty' }, t('chat.emptyTool')) : h('pre', null, output)))
              : null)
        }

        function ReasoningRow(props) {
          const t = useT()
          const [open, setOpen] = useState(false)
          const text = stripInjectedContext(String(props.text || ''))
          const summary = reasoningSummary(text)
          return h('div', { className: 'bm-row bm-row-think', 'data-running': props.running === true ? 'true' : undefined },
            h('button', {
              type: 'button', className: 'bm-row-head', onClick: () => setOpen(value => !value),
              'aria-expanded': open ? true : undefined,
            },
              h('span', { className: 'bm-row-icon' }, h(ToolGlyph, { name: 'reasoning' })),
              h('span', { className: 'bm-row-title' }, t('chat.thinking')),
              summary !== '' && !open
                ? h('span', { className: 'bm-row-sep', 'aria-hidden': true })
                : null,
              summary !== '' && !open
                ? h('span', { className: 'bm-row-summary', 'data-streaming': props.running === true ? 'true' : undefined }, summary)
                : null,
              h('span', { className: 'bm-row-chevron', 'data-open': open, 'aria-hidden': true }, '›')),
            open ? h('div', { className: 'bm-think-body' }, h(MarkdownText, { text })) : null)
        }

        function AssistantBubbleText(props) {
          const t = useT()
          const [copied, setCopied] = useState(false)
          const cleanText = stripInjectedContext(props.text)
          const copyText = async () => {
            try {
              await navigator.clipboard.writeText(cleanText)
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1500)
            } catch (_err) { /* clipboard unavailable */ }
          }
          return h('div', { className: 'bm-bubble-row' },
            h('div', { className: 'bm-assistant-text bm-assistant-bubble' },
              h(MarkdownText, { text: cleanText })),
            !props.streaming
              ? h('div', { className: 'bm-bubble-actions' },
                h('button', {
                  type: 'button',
                  className: 'bm-bubble-act',
                  title: t(copied ? 'chat.copied' : 'chat.copy'),
                  'aria-label': t(copied ? 'chat.copied' : 'chat.copy'),
                  onClick: copyText,
                }, copied
                  ? h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
                    h('path', { d: 'M3.2 8.4L6.4 11.4L12.8 4.8', stroke: 'currentColor', strokeWidth: '1.5', strokeLinecap: 'round', strokeLinejoin: 'round' }))
                  : h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
                    h('rect', { x: 5.2, y: 5.2, width: 7.8, height: 7.8, rx: 1.6, stroke: 'currentColor', strokeWidth: '1.3' }),
                    h('path', { d: 'M3.4 10.6V4.2A1.2 1.2 0 0 1 4.6 3H11', stroke: 'currentColor', strokeWidth: '1.3', strokeLinecap: 'round' }))))
              : null)
        }

        function AssistantTurn(props) {
          return h('div', { className: 'bm-turn', 'data-streaming': props.turn.streaming === true ? 'true' : undefined },
            props.turn.blocks.map((block, index) => block.kind === 'reasoning'
              ? h(ReasoningRow, { key: `r${index}`, text: block.text, running: props.turn.streaming === true && index === props.turn.blocks.length - 1 })
              : block.kind === 'tool'
                ? h(ToolCallRow, { key: `t${index}`, call: block.call, name: block.name })
                : h(AssistantBubbleText, { key: `x${index}`, text: block.text, streaming: props.turn.streaming === true })))
        }

        function ChevronDownIcon({ size = 12 }) {
          return h('svg', {
            width: size, height: size, viewBox: '0 0 12 12', fill: 'none', 'aria-hidden': true,
          }, h('path', {
            d: 'M3 4.5L6 7.5L9 4.5',
            stroke: 'currentColor', strokeWidth: '1.5', strokeLinecap: 'round', strokeLinejoin: 'round',
          }))
        }

        function CheckIcon({ size = 14 }) {
          return h('svg', {
            width: size, height: size, viewBox: '0 0 14 14', fill: 'none', 'aria-hidden': true,
          }, h('path', {
            d: 'M2.75 7.25L5.75 10.25L11.25 4.25',
            stroke: 'currentColor', strokeWidth: '1.5', strokeLinecap: 'round', strokeLinejoin: 'round',
          }))
        }

        function PermissionShieldIcon({ preset, size = 14 }) {
          const outline = 'M6.59624 2.14853C7.50155 1.80917 8.49914 1.80919 9.40444 2.14859L13.9245 3.84317V7.11961C13.9245 11.6089 10.5565 13.5975 8.00035 14.5779C5.44423 13.5975 2.07544 11.6089 2.07544 7.11961V3.84317L6.59624 2.14853Z'
          if (preset === 'danger-full-access') {
            return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
              h('path', { d: outline, stroke: 'currentColor', strokeWidth: '1.15', strokeLinejoin: 'round' }),
              h('path', { d: 'M8 4.4V9.6', stroke: 'currentColor', strokeWidth: '1.2', strokeLinecap: 'round' }),
              h('path', { d: 'M8 10.9V11.8', stroke: 'currentColor', strokeWidth: '1.3', strokeLinecap: 'round' }))
          }
          if (preset === 'read-only') {
            return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
              h('path', { d: outline, stroke: 'currentColor', strokeWidth: '1.15', strokeLinejoin: 'round' }),
              h('path', { d: 'M5.1 8.15L7.15 10.2C7.24 10.29 7.38 10.28 7.46 10.19L11.4 5.7', stroke: 'currentColor', strokeWidth: '1.15', strokeLinecap: 'round', strokeLinejoin: 'round' }))
          }
          return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
            h('path', { d: outline, stroke: 'currentColor', strokeWidth: '1.15', strokeLinejoin: 'round' }),
            h('path', { d: 'M5.6 10.2L6.3 7.9L9.65 4.55L11.15 6.05L7.8 9.4L5.6 10.2Z', stroke: 'currentColor', strokeWidth: '1.05', strokeLinejoin: 'round' }))
        }

        function RailToggleIcon({ size = 16 }) {
          return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
            h('rect', { x: 2, y: 2.5, width: 12, height: 11, rx: 2.2, stroke: 'currentColor', strokeWidth: '1.25' }),
            h('circle', { cx: 8, cy: 6.7, r: 1.7, stroke: 'currentColor', strokeWidth: '1.2' }),
            h('path', { d: 'M5.2 11.4c.55-1.35 1.55-2 2.8-2s2.25.65 2.8 2', stroke: 'currentColor', strokeWidth: '1.2', strokeLinecap: 'round' }))
        }

        function SidebarToggleIcon({ size = 16 }) {
          return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
            h('rect', { x: 2, y: 2.5, width: 12, height: 11, rx: 2, stroke: 'currentColor', strokeWidth: '1.25' }),
            h('path', { d: 'M5.75 2.5V13.5', stroke: 'currentColor', strokeWidth: '1.25' }))
        }

        function PlusCircleIcon({ size = 15 }) {
          return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
            h('circle', { cx: 8, cy: 8, r: 6.25, stroke: 'currentColor', strokeWidth: '1.25' }),
            h('path', { d: 'M8 5.25V10.75M5.25 8H10.75', stroke: 'currentColor', strokeWidth: '1.25', strokeLinecap: 'round' }))
        }

        function PermissionPicker(props) {
          const t = useT()
          const [open, setOpen] = useState(false)
          const [saving, setSaving] = useState(false)
          const rootRef = useRef(null)
          const currentPreset = permissionPresetOf(props.bot && props.bot.approvalPolicy)
          const options = [
            { id: 'read-only', label: t('perm.readOnly'), desc: t('perm.readOnlyDesc') },
            { id: 'workspace-write', label: t('perm.workspaceWrite'), desc: t('perm.workspaceWriteDesc') },
            { id: 'danger-full-access', label: t('perm.fullAccess'), desc: t('perm.fullAccessDesc') },
          ]
          const current = options.find(opt => opt.id === currentPreset) || options[1]
          useEffect(() => {
            if (!open) return
            const onDown = (event) => {
              if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false)
            }
            const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
            document.addEventListener('mousedown', onDown)
            document.addEventListener('keydown', onKey)
            return () => {
              document.removeEventListener('mousedown', onDown)
              document.removeEventListener('keydown', onKey)
            }
          }, [open])
          const choose = async (presetId) => {
            setOpen(false)
            if (!props.bot || presetId === currentPreset || saving) return
            setSaving(true)
            try {
              await hostCommand('bot.permission.set', { botId: props.bot.id, permissionPreset: presetId })
              if (props.onError) props.onError('')
            } catch (failure) {
              if (props.onError) props.onError(failure && failure.message ? failure.message : String(failure))
            } finally {
              setSaving(false)
            }
          }
          return h('div', { className: 'bm-picker-anchor', ref: rootRef, 'data-bm-popover': 'true' },
            h('button', {
              type: 'button',
              className: 'bm-perm-trigger',
              'aria-haspopup': 'menu',
              'aria-expanded': open ? 'true' : 'false',
              'aria-label': `${t('perm.label')}: ${current.label}`,
              title: current.desc,
              disabled: saving,
              onClick: () => setOpen(v => !v),
            },
              h('span', { className: 'bm-perm-icon' }, h(PermissionShieldIcon, { preset: current.id, size: 14 })),
              h('span', { className: 'bm-picker-label' }, current.label),
              h('span', { className: 'bm-picker-chev', 'data-open': open ? 'true' : undefined }, h(ChevronDownIcon, { size: 12 }))),
            open
              ? h('div', { className: 'bm-pop-menu bm-perm-menu', role: 'menu', 'aria-label': t('perm.label') },
                options.map(opt => h('button', {
                  key: opt.id,
                  type: 'button',
                  role: 'menuitemradio',
                  'aria-checked': opt.id === currentPreset ? 'true' : 'false',
                  className: 'bm-pop-opt',
                  'data-selected': opt.id === currentPreset ? 'true' : undefined,
                  disabled: saving,
                  onClick: () => { void choose(opt.id) },
                },
                  h('span', { className: 'bm-pop-opt-icon' }, h(PermissionShieldIcon, { preset: opt.id, size: 15 })),
                  h('span', { className: 'bm-pop-opt-body' },
                    h('span', { className: 'bm-pop-opt-title' }, opt.label),
                    h('span', { className: 'bm-pop-opt-desc' }, opt.desc)),
                  h('span', { className: 'bm-pop-opt-check' },
                    opt.id === currentPreset ? h(CheckIcon, { size: 14 }) : null))))
              : null)
        }

        function ModelPicker(props) {
          const t = useT()
          const [open, setOpen] = useState(false)
          const [query, setQuery] = useState('')
          const [saving, setSaving] = useState(false)
          const rootRef = useRef(null)
          const searchRef = useRef(null)
          const models = props.models || { status: 'idle', catalog: null, error: '' }
          const catalog = models.catalog
          const groups = (catalog && Array.isArray(catalog.groups)) ? catalog.groups : []
          const botModel = (props.bot && props.bot.model) || EMPTY_MODEL
          const isPinned = Boolean(botModel.provider && botModel.model)
          const effective = effectiveModelOf(catalog, botModel)
          const effectiveEntry = modelEntryOf(catalog, effective)
          const efforts = (effectiveEntry && effectiveEntry.reasoning && Array.isArray(effectiveEntry.reasoning.efforts))
            ? effectiveEntry.reasoning.efforts
            : []
          const triggerLabel = modelLabelOf(catalog, effective)
            || (isPinned ? botModel.model : t('model.default'))
          const triggerEffort = reasoningNameOf(catalog, effective)
          const defaultSel = catalog && catalog.default ? catalog.default : undefined
          const defaultName = defaultSel
            ? `${modelLabelOf(catalog, defaultSel) || defaultSel.model}${reasoningNameOf(catalog, defaultSel) ? ` · ${reasoningNameOf(catalog, defaultSel)}` : ''}`
            : t('model.default')

          useEffect(() => {
            if (!open) return
            if (models.status === 'idle' || models.status === 'error') {
              if (props.onReloadModels) props.onReloadModels(false)
            }
            const timer = window.setTimeout(() => { if (searchRef.current) searchRef.current.focus() }, 20)
            const onDown = (event) => {
              if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false)
            }
            const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
            document.addEventListener('mousedown', onDown)
            document.addEventListener('keydown', onKey)
            return () => {
              window.clearTimeout(timer)
              document.removeEventListener('mousedown', onDown)
              document.removeEventListener('keydown', onKey)
            }
          }, [open])

          const applyModel = async (nextModel, closeMenu = true) => {
            if (!props.bot || saving) return
            if (closeMenu) setOpen(false)
            setSaving(true)
            try {
              await hostCommand('bot.model.set', { botId: props.bot.id, model: nextModel })
              if (props.onError) props.onError('')
            } catch (failure) {
              if (props.onError) props.onError(failure && failure.message ? failure.message : String(failure))
            } finally {
              setSaving(false)
            }
          }

          const pickDefault = () => {
            void applyModel({ provider: '', model: '', reasoningEffort: '' }, true)
          }

          const pickModel = (providerId, item) => {
            const curEffort = effective && effective.reasoningEffort ? effective.reasoningEffort : ''
            const itemEfforts = (item && item.reasoning && Array.isArray(item.reasoning.efforts)) ? item.reasoning.efforts : []
            const keepEffort = curEffort && itemEfforts.some(e => e.id === curEffort)
              ? curEffort
              : (item && item.reasoning && item.reasoning.defaultEffort ? item.reasoning.defaultEffort : '')
            void applyModel({ provider: providerId, model: item.id, reasoningEffort: keepEffort }, true)
          }

          const pickEffort = (effortId) => {
            if (!effective || !effective.provider || !effective.model) return
            void applyModel({
              provider: effective.provider,
              model: effective.model,
              reasoningEffort: effortId,
            }, false)
          }

          const needle = query.trim().toLowerCase()
          const filteredGroups = groups.map(group => {
            const matched = (group.models || []).filter(item => {
              if (!needle) return true
              const hay = `${group.name || ''} ${group.id || ''} ${item.name || ''} ${item.id || ''}`.toLowerCase()
              return hay.includes(needle)
            })
            return { ...group, models: matched }
          }).filter(group => group.models.length > 0)
          const showDefaultRow = !needle || `${t('model.followDefault')} ${defaultName} default`.toLowerCase().includes(needle)

          return h('div', { className: 'bm-picker-anchor', ref: rootRef, 'data-bm-popover': 'true' },
            h('button', {
              type: 'button',
              className: 'bm-model-trigger',
              'aria-haspopup': 'menu',
              'aria-expanded': open ? 'true' : 'false',
              'aria-label': `${t('model.select')}: ${triggerLabel}${triggerEffort ? ` ${triggerEffort}` : ''}`,
              title: describeModel(t, catalog, botModel, { optional: true }) || triggerLabel,
              disabled: saving,
              onClick: () => { setQuery(''); setOpen(v => !v) },
            },
              h('span', { className: 'bm-picker-label' }, triggerLabel),
              triggerEffort ? h('span', { className: 'bm-picker-effort' }, triggerEffort) : null,
              h('span', { className: 'bm-picker-chev', 'data-open': open ? 'true' : undefined }, h(ChevronDownIcon, { size: 12 }))),
            open
              ? h('div', { className: 'bm-pop-menu bm-model-menu', role: 'menu', 'aria-label': t('model.select') },
                h('div', { className: 'bm-model-search-row' },
                  h('input', {
                    ref: searchRef,
                    type: 'text',
                    className: 'bm-model-search',
                    value: query,
                    placeholder: t('model.search'),
                    onChange: event => setQuery(event.target.value),
                  }),
                  query
                    ? h('button', {
                      type: 'button',
                      className: 'bm-icon-btn',
                      title: t('card.cancel'),
                      onClick: () => { setQuery(''); if (searchRef.current) searchRef.current.focus() },
                    }, '×')
                    : null,
                  props.onReloadModels
                    ? h('button', {
                      type: 'button',
                      className: 'bm-icon-btn',
                      title: t('form.modelRefresh'),
                      onClick: () => props.onReloadModels(true),
                    }, h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
                      h('path', {
                        d: 'M13.2 8A5.2 5.2 0 1 1 11.7 4.3M13.2 2.8V5.2H10.8',
                        stroke: 'currentColor', strokeWidth: '1.35', strokeLinecap: 'round', strokeLinejoin: 'round',
                      })))
                    : null),
                h('div', { className: 'bm-model-list' },
                  showDefaultRow
                    ? h(React.Fragment, null,
                      h('button', {
                        type: 'button',
                        role: 'menuitemradio',
                        'aria-checked': !isPinned ? 'true' : 'false',
                        className: 'bm-pop-opt',
                        'data-selected': !isPinned ? 'true' : undefined,
                        disabled: saving,
                        onClick: pickDefault,
                      },
                        h('span', { className: 'bm-pop-opt-body' },
                          h('span', { className: 'bm-pop-opt-title' }, t('model.followDefault')),
                          h('span', { className: 'bm-pop-opt-desc' }, t('model.followDefaultSub', { model: defaultName }))),
                        h('span', { className: 'bm-pop-opt-check' }, !isPinned ? h(CheckIcon, { size: 14 }) : null)),
                      filteredGroups.length > 0 ? h('div', { className: 'bm-model-sep' }) : null)
                    : null,
                  models.status === 'loading' && groups.length === 0
                    ? h('div', { className: 'bm-pop-status' }, t('form.modelLoading'))
                    : null,
                  models.status === 'error' && groups.length === 0
                    ? h('div', { className: 'bm-pop-status' }, t('form.modelError', { msg: models.error || '' }))
                    : null,
                  filteredGroups.length === 0 && !showDefaultRow
                    ? h('div', { className: 'bm-pop-status' }, t('model.searchEmpty'))
                    : filteredGroups.map(group => h(React.Fragment, { key: group.id },
                      h('div', { className: 'bm-model-group-label' }, group.name),
                      group.models.map(item => {
                        const selected = isPinned && botModel.provider === group.id && botModel.model === item.id
                        return h('button', {
                          key: `${group.id}:${item.id}`,
                          type: 'button',
                          role: 'menuitemradio',
                          'aria-checked': selected ? 'true' : 'false',
                          className: 'bm-pop-opt',
                          'data-selected': selected ? 'true' : undefined,
                          disabled: saving,
                          onClick: () => pickModel(group.id, item),
                        },
                          h('span', { className: 'bm-pop-opt-body' },
                            h('span', { className: 'bm-pop-opt-title' }, item.name || item.id),
                            item.vision === false
                              ? h('span', { className: 'bm-pop-opt-desc' }, t('form.visionNo'))
                              : null),
                          h('span', { className: 'bm-pop-opt-check' }, selected ? h(CheckIcon, { size: 14 }) : null))
                      })))),
                efforts.length > 0 && effective
                  ? h('div', { className: 'bm-model-effort-bar' },
                    h('span', { className: 'bm-model-effort-label' }, t('model.effort')),
                    h('div', { className: 'bm-model-effort-pills' },
                      h('button', {
                        type: 'button',
                        className: 'bm-effort-pill',
                        'data-active': !(effective.reasoningEffort) ? 'true' : undefined,
                        disabled: saving,
                        onClick: () => pickEffort(''),
                      }, t('model.effortDefault')),
                      efforts.map(ef => {
                        const label = /^[a-z][a-z0-9_-]*$/.test(ef.name || ef.id)
                          ? (ef.name || ef.id).charAt(0).toUpperCase() + (ef.name || ef.id).slice(1)
                          : (ef.name || ef.id)
                        return h('button', {
                          key: ef.id,
                          type: 'button',
                          className: 'bm-effort-pill',
                          'data-active': effective.reasoningEffort === ef.id ? 'true' : undefined,
                          disabled: saving,
                          onClick: () => pickEffort(ef.id),
                        }, label)
                      })))
                  : null)
              : null)
        }

        function formatChatTimeLabel(ts, t) {
          if (!ts || !Number.isFinite(ts) || ts <= 0) return ''
          const d = new Date(ts)
          if (!Number.isFinite(d.getTime())) return ''
          const now = new Date()
          const hh = String(d.getHours())
          const mm = String(d.getMinutes()).padStart(2, '0')
          const clock = `${hh}:${mm}`
          const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
          const yestStart = todayStart - 86_400_000
          if (ts >= todayStart) return clock
          if (ts >= yestStart) return `${t('profile.yesterday')} ${clock}`
          return `${d.getMonth() + 1}/${d.getDate()} ${clock}`
        }

        function ChatPane(props) {
          const t = useT()
          const chatId = String(props.chatId || 'primary')
          const chatQuery = chatId === 'primary' ? '' : `&chatId=${encodeURIComponent(chatId)}`
          const [localTab, setLocalTab] = useState('chat')
          const tab = props.viewTab !== undefined ? props.viewTab : localTab
          const setTab = (next) => {
            if (typeof props.onViewTabChange === 'function') props.onViewTabChange(next)
            else setLocalTab(next)
          }
          const [text, setText] = useState('')
          const [error, setError] = useState('')
          const [busy, setBusy] = useState(false)
          const [images, setImages] = useState([])
          const [dragOver, setDragOver] = useState(false)
          const [echoed, setEchoed] = useState([])
          const [feed, setFeed] = useState([])
          const [snapshotTurns, setSnapshotTurns] = useState([])
          const [feedReady, setFeedReady] = useState(false)
          const [feedError, setFeedError] = useState('')
          const [elapsed, setElapsed] = useState(0)
          const imagesRef = useRef([])
          imagesRef.current = images
          const attachRef = useRef(null)
          const inputRef = useRef(null)
          const composingRef = useRef(false)
          const composingDoneAt = useRef(0)
          const catalog = props.models && props.models.catalog
          const vision = modelVisionOf(catalog, effectiveModelOf(catalog, props.bot.model))
          const ATTACH_LIMIT = 6
          const ATTACH_MAX_BYTES = 12 * 1024 * 1024
          const formatBytes = (bytes) => (bytes >= 1024 * 1024
            ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
            : `${Math.max(1, Math.round(bytes / 1024))} KB`)
          const releaseImages = (list) => {
            for (const item of list) {
              try { URL.revokeObjectURL(item.url) } catch (_error) { /* the browser may already have released it */ }
            }
          }
          useEffect(() => () => releaseImages(imagesRef.current), [])
          useEffect(() => {
            const node = inputRef.current
            if (!node) return
            node.style.height = 'auto'
            node.style.height = `${Math.min(120, node.scrollHeight)}px`
          }, [text])
          const dragCarriesFiles = (transfer) => {
            if (!transfer) return false
            const types = Array.from(transfer.types || [])
            if (types.includes('Files')) return true
            return Array.from(transfer.items || []).some(item => item.kind === 'file')
          }
          // One entry point for picker, drop and paste: every rejection is reported,
          // accepted files respect the per-message limit, and the model's vision
          // capability gates the whole path.
          const addFiles = (fileList) => {
            const incoming = Array.from(fileList || [])
            if (incoming.length === 0) return
            if (vision === false) { setError(t('chat.attachVisionOnly')); return }
            const notes = []
            const accepted = []
            for (const file of incoming) {
              /* Some pickers hand over a file with an empty MIME (extensionless
                 or custom builds); fall back to the filename before rejecting. */
              const fileType = String(file.type || '').toLowerCase()
              const typeOk = /^image\/(png|jpeg|jpg|webp|gif)$/.test(fileType)
                || (fileType === '' && /\.(png|jpe?g|webp|gif)$/i.test(String(file.name || '')))
              if (!typeOk) { notes.push(t('chat.attachType')); continue }
              if (file.size > ATTACH_MAX_BYTES) { notes.push(t('chat.attachSize')); continue }
              accepted.push({ id: newId(), file, url: URL.createObjectURL(file), name: file.name || 'image' })
            }
            const room = Math.max(0, ATTACH_LIMIT - imagesRef.current.length)
            if (accepted.length > room) notes.push(t('chat.attachLimit'))
            if (accepted.length > 0) setImages(current => [...current, ...accepted.slice(0, room)])
            setError(Array.from(new Set(notes)).join(' '))
          }
          const removeImage = (id) => {
            setImages((current) => {
              const item = current.find(image => image.id === id)
              if (item) releaseImages([item])
              return current.filter(image => image.id !== id)
            })
          }
          const clearImages = () => {
            setImages((current) => {
              releaseImages(current)
              return []
            })
            setError('')
          }
          const uploadImage = async (file) => {
            const response = await fetch(botmodeApi('image'), {
              method: 'POST',
              credentials: 'include',
              headers: {
                'content-type': file.type,
                'x-botmode-image-name': encodeURIComponent(file.name || 'image'),
              },
              body: await file.arrayBuffer(),
            })
            let payload
            try { payload = await response.json() } catch (_error) { payload = null }
            if (!payload || payload.ok !== true) {
              throw new Error((payload && payload.error) || `Image upload answered ${response.status}`)
            }
            return payload.attachment
          }
          const logRef = useRef(null)
          const stickRef = useRef(true)
          const liveRef = useRef({ source: null, cursor: -1, last: 0, chunks: [], chunksTotal: 0, focusAt: 0 })
          useEffect(() => {
            const node = logRef.current
            if (!node) return
            node.scrollTop = node.scrollHeight
          }, [])
          const running = Boolean(props.bot.running)
          // The Host owns this Bot Session, so the pane reads a Host-relayed event
          // log instead of the Client Session service: one HTTP snapshot on mount,
          // then the SSE feed for durable events and streamed chunks.
          const applyFeed = useCallback((list, cursor) => {
            liveRef.current.last = Date.now()
            if (Number.isInteger(cursor)) liveRef.current.cursor = cursor
            setFeed(list)
            setFeedReady(true)
            setFeedError('')
          }, [])
          const appendFeed = useCallback((entry) => {
            liveRef.current.last = Date.now()
            const seq = entry && entry.event && Number.isInteger(entry.event.seq) ? entry.event.seq : -1
            if (seq >= 0) {
              if (seq <= liveRef.current.cursor) return
              liveRef.current.cursor = seq
            }
            setFeed(current => (current.length > 4000 ? current.slice(-3000).concat(entry) : current.concat(entry)))
          }, [])
          const refreshTranscript = useCallback(async () => {
            const response = await fetch(botmodeApi(`transcript?botId=${encodeURIComponent(props.bot.id)}&limit=200${chatQuery}`), {
              credentials: 'include',
              cache: 'no-store',
            })
            let payload = null
            try { payload = await response.json() } catch (_error) { payload = null }
            if (!response.ok || !payload || payload.ok !== true) return false
            if (!Array.isArray(payload.turns)) return false
            setSnapshotTurns(payload.turns)
            setFeedReady(true)
            return true
          }, [props.bot.id, chatQuery])
          const refreshFeed = useCallback(async (silent) => {
            try {
              const response = await fetch(botmodeApi(`events?botId=${encodeURIComponent(props.bot.id)}&limit=1400${chatQuery}`), {
                credentials: 'include',
                cache: 'no-store',
              })
              let payload = null
              try { payload = await response.json() } catch (_error) { payload = null }
              if (!response.ok || !payload || payload.ok !== true || !Array.isArray(payload.entries)) {
                // Older Hosts have no event endpoint yet; the folded transcript is
                // still enough to show history while the stream catches up.
                if (await refreshTranscript()) { liveRef.current.last = Date.now(); setFeedError(''); return }
                throw new Error((payload && payload.error) || `History answered ${response.status}`)
              }
              if (payload.sessionId === '') {
                // First-mount race: the Bot is visible in state, but the Host
                // store has not attached its Session id yet. Do NOT mark ready
                // here — that would stop the periodic retry in `tick` and leave
                // the pane stuck on the empty placeholder until a manual refresh.
                liveRef.current.last = Date.now()
                return
              }
              applyFeed(payload.entries, payload.cursor)
            } catch (failure) {
              liveRef.current.last = Date.now()
              if (!silent) setFeedError((failure && failure.message) || String(failure))
            }
          }, [props.bot.id, chatQuery, applyFeed, refreshTranscript])
          const tRef = useRef(t)
          tRef.current = t
          const connectLive = useCallback(() => {
            const current = liveRef.current.source
            if (current) {
              try { current.close() } catch (_error) { /* already closed */ }
              liveRef.current.source = null
            }
            liveRef.current.chunks = []
            if (typeof window.EventSource !== 'function') return
            let source
            try {
              source = new window.EventSource(botmodeApi(`live?botId=${encodeURIComponent(props.bot.id)}${chatQuery}`))
            } catch (_error) {
              return
            }
            liveRef.current.source = source
            const touch = () => { liveRef.current.last = Date.now() }
            const readFrame = (message) => {
              try { return JSON.parse(message.data) } catch (_error) { return null }
            }
            source.addEventListener('hello', () => {
              touch()
              setFeedError('')
            })
            source.addEventListener('ping', touch)
            source.addEventListener('snapshot-begin', () => {
              touch()
              liveRef.current.chunks = []
              liveRef.current.chunksTotal = 0
            })
            source.addEventListener('snapshot-chunk', (message) => {
              touch()
              const payload = readFrame(message)
              if (!payload || !Array.isArray(payload.entries)) return
              for (const entry of payload.entries) liveRef.current.chunks.push(entry)
              if (Number.isInteger(payload.total)) liveRef.current.chunksTotal = payload.total
            })
            source.addEventListener('snapshot-end', (message) => {
              touch()
              const payload = readFrame(message)
              const list = liveRef.current.chunks.slice()
              liveRef.current.chunks = []
              const cursor = payload && Number.isInteger(payload.cursor) ? payload.cursor : -1
              // A stream opened before the Session existed answers with an empty
              // snapshot; keep whatever the HTTP snapshot already showed instead
              // of blanking the transcript for that moment.
              if (list.length === 0 && cursor < 0) return
              applyFeed(list, cursor)
            })
            // Older Hosts send the whole log in one frame; accept both.
            source.addEventListener('snapshot', (message) => {
              touch()
              const payload = readFrame(message)
              if (!payload || !Array.isArray(payload.entries)) return
              if (payload.entries.length === 0 && !Number.isInteger(payload.cursor)) return
              applyFeed(payload.entries, payload.cursor)
            })
            const append = (message) => {
              const entry = readFrame(message)
              if (!entry || !entry.event) return
              appendFeed(entry)
            }
            source.addEventListener('durable', append)
            source.addEventListener('frame', append)
            source.addEventListener('feed-error', (message) => {
              touch()
              const payload = readFrame(message)
              setFeedError((payload && payload.error) || tRef.current('chat.liveRetry'))
            })
            source.addEventListener('error', () => {
              if (liveRef.current.source !== source) return
              setFeedError(tRef.current('chat.liveRetry'))
            })
          }, [props.bot.id, chatQuery, applyFeed, appendFeed])
          useEffect(() => {
            setFeed([])
            setSnapshotTurns([])
            setFeedReady(false)
            setFeedError('')
            liveRef.current = { source: null, cursor: -1, last: 0, chunks: [], chunksTotal: 0, focusAt: 0 }
            void refreshFeed(true)
            connectLive()
            return () => {
              const source = liveRef.current.source
              if (source) {
                try { source.close() } catch (_error) { /* already closed */ }
                liveRef.current.source = null
              }
            }
          }, [refreshFeed, connectLive])
          // Keep the transcript honest without any manual refresh: reconnect a
          // dead stream, poll the snapshot while tokens arrive, and re-read when
          // the tab is looked at again.
          useEffect(() => {
            const tick = () => {
              if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
              const source = liveRef.current.source
              const now = Date.now()
              if (!source || source.readyState === 2) {
                connectLive()
                void refreshFeed(true)
                return
              }
              if (!feedReady || (running && now - liveRef.current.last > 3000)) void refreshFeed(true)
            }
            const id = window.setInterval(tick, 2000)
            const onVisible = () => {
              if (document.visibilityState !== 'visible') return
              const source = liveRef.current.source
              if (!source || source.readyState === 2) connectLive()
              void refreshFeed(true)
            }
            const onFocus = () => {
              if (Date.now() - liveRef.current.focusAt < 4000) return
              liveRef.current.focusAt = Date.now()
              void refreshFeed(true)
            }
            document.addEventListener('visibilitychange', onVisible)
            window.addEventListener('focus', onFocus)
            return () => {
              window.clearInterval(id)
              document.removeEventListener('visibilitychange', onVisible)
              window.removeEventListener('focus', onFocus)
            }
          }, [running, feedReady, connectLive, refreshFeed])
          // The Bot page already polls its state; a changed reply or turn stamp is
          // the cheapest possible "something settled" signal for the transcript.
          useEffect(() => {
            if (!feedReady) return
            void refreshFeed(true)
          }, [props.bot.lastTurnAt, props.bot.lastReply])
          const wasRunning = useRef(running)
          const runStartedRef = useRef(0)
          useEffect(() => {
            if (wasRunning.current === running) return
            wasRunning.current = running
            runStartedRef.current = running ? Date.now() : 0
            void refreshFeed(true)
            if (!running) {
              const id = window.setTimeout(() => { void refreshFeed(true) }, 500)
              return () => window.clearTimeout(id)
            }
          }, [running, refreshFeed])
          useEffect(() => {
            if (!running) { setElapsed(0); return }
            if (runStartedRef.current === 0) runStartedRef.current = Date.now()
            const update = () => setElapsed(Math.max(0, Math.floor((Date.now() - runStartedRef.current) / 1000)))
            update()
            const id = window.setInterval(update, 1000)
            return () => window.clearInterval(id)
          }, [running])
          const turns = useMemo(() => (feed.length > 0 ? buildTranscript(feed) : snapshotTurns), [feed, snapshotTurns])
          useEffect(() => {
            const node = logRef.current
            if (node && stickRef.current) node.scrollTop = node.scrollHeight
          }, [feed, snapshotTurns, running])
          useEffect(() => {
            if (props.onSeen) props.onSeen()
          }, [props.sessionId])
          useEffect(() => {
            if (!props.onActivity) return
            const last = [...turns].reverse().find(turn => turn.kind === 'assistant')
            if (!last) return
            const text = last.blocks.filter(block => block.kind === 'text').map(block => block.text).join('\n')
            if (text !== '') props.onActivity(text)
          }, [feed])
          // The log already holds what was just echoed; drop those repeats.
          useEffect(() => {
            if (turns.length === 0) return
            const recent = new Set(turns.filter(turn => turn.kind === 'user').slice(-16).map(turn => turn.text))
            setEchoed(current => (current.length === 0 ? current : current.filter(item => !recent.has(item.text))))
          }, [turns])
          const [busyMode, setBusyMode] = useState('queue')
          const send = async (event, modeOverride = '') => {
            if (event && typeof event.preventDefault === 'function') event.preventDefault()
            const value = text.trim()
            if (busy) return
            if (value === '' && images.length === 0) return
            const mode = modeOverride === 'steer' || modeOverride === 'queue' ? modeOverride : busyMode
            setBusy(true)
            setError('')
            try {
              const attachments = []
              for (const image of images) attachments.push(await uploadImage(image.file))
              // Every Bot turn goes through the Host dispatcher; while running,
              // `steer` injects directly into DSH `agent.steer` (next-step) and
              // `queue` injects into DSH `agent.followup` (next-turn native inbox).
              await hostCommand('bot.dispatch', {
                botId: props.bot.id,
                text: value,
                chatId,
                mode,
                source: 'chat',
                ...attachments.length > 0 ? { images: attachments } : {},
              })
              releaseImages(images)
              setImages([])
              setText('')
              if (value !== '' && !running) setEchoed(current => [...current, { id: newId(), text: value, at: Date.now() }])
              if (inputRef.current) inputRef.current.focus()
              void refreshFeed(true)
              window.setTimeout(() => { void refreshFeed(true) }, 900)
            } catch (failure) {
              setError(failure && failure.message ? failure.message : String(failure))
            } finally {
              setBusy(false)
            }
          }
          const stop = async () => {
            try { await hostCommand('bot.stop', { botId: props.bot.id }) } catch (_failure) { /* the turn may already be settling */ }
          }
          const elapsedText = elapsed < 60
            ? `${elapsed}s`
            : `${Math.floor(elapsed / 60)}分${String(elapsed % 60).padStart(2, '0')}秒`
          const head = h('header', { className: 'bm-chat-head' },
            h(BotAvatarBadge, { bot: props.bot, px: 22 }),
            h('div', { className: 'bm-chat-title' },
              h('span', { className: 'bm-name' }, props.bot.name),
              running
                ? h('span', { className: 'bm-chat-status', 'data-running': true },
                  h('span', { className: 'bm-live-dot' }),
                  t('chat.working'))
                : null),
            tab === 'detail'
              ? h('button', {
                type: 'button',
                className: 'bm-head-pill-btn',
                onClick: () => setTab('chat'),
              }, `← ${t('profile.backToChat')}`)
              : null,
            props.onToggleRail
              ? h('button', {
                type: 'button',
                className: 'bm-icon-btn bm-head-card-btn',
                'data-active': props.railOpen ? 'true' : undefined,
                title: t(props.railOpen ? 'profile.collapseRail' : 'profile.expandRail'),
                'aria-label': t(props.railOpen ? 'profile.collapseRail' : 'profile.expandRail'),
                onClick: props.onToggleRail,
              }, h(RailToggleIcon, { size: 15 }))
              : null)
          if (tab === 'detail') {
            return h('div', { className: 'bm-chat bm-chat-dm' }, head, h('div', { className: 'bm-detail-col' }, props.detail))
          }
          let prevStamp = 0
          return h('div', { className: 'bm-chat bm-chat-dm' },
            head,
            h('div', {
              className: 'bm-log', ref: logRef,
              onScroll: (event) => {
                const node = event.currentTarget
                stickRef.current = node.scrollHeight - node.scrollTop - node.clientHeight < 48
              },
            },
              h('div', { className: 'bm-flow' },
                turns.length === 0 && echoed.length === 0 && !running && feedReady
                  ? h('div', { className: 'bm-chat-hero' },
                    h(BotAvatarBadge, { bot: props.bot, px: 56, animated: true }),
                    h('h2', { className: 'bm-chat-hero-title' }, props.bot.name),
                    h('p', { className: 'bm-chat-hero-sub' }, props.bot.role || t('chat.empty', { name: props.bot.name })))
                  : null,
                turns.map((turn) => {
                  const stamp = turn.time || 0
                  const showStamp = stamp > 0 && (prevStamp === 0 || stamp - prevStamp >= 300_000)
                  if (stamp > 0) prevStamp = stamp
                  const stampLabel = showStamp ? formatChatTimeLabel(stamp, t) : ''
                  const itemNode = turn.kind === 'user'
                    ? h('div', { className: 'bm-msg bm-msg-user' }, stripInjectedContext(turn.text),
                      turn.images > 0 ? h('span', { className: 'bm-msg-badge' }, t('chat.imageCount', { count: turn.images })) : null)
                    : turn.kind === 'error'
                      ? h('div', { className: 'bm-turn-error' }, turn.text)
                      : turn.kind === 'notice'
                        ? h('div', { className: 'bm-turn-notice' }, t('chat.stopped'))
                        : h(AssistantTurn, { turn, bot: props.bot })
                  if (!stampLabel) return h(React.Fragment, { key: turn.key }, itemNode)
                  return h(React.Fragment, { key: turn.key },
                    h('div', { className: 'bm-time-sep' }, stampLabel),
                    itemNode)
                }),
                echoed.filter(item => !turns.some(turn => turn.kind === 'user' && turn.text === item.text))
                  .map(item => h('div', { key: item.id, className: 'bm-msg bm-msg-user' }, item.text)),
                running
                  ? h('div', { className: 'bm-run', role: 'status' },
                    h('span', { className: 'bm-run-icon' }, h('span', { className: 'bm-spin' })),
                    h('span', { className: 'bm-run-text' }, t('chat.runningFor', { time: elapsedText })),
                    h('span', { className: 'bm-run-dots', 'aria-hidden': true }, '···'))
                  : null,
                props.interactions
                  ? h(InteractionCards, {
                    approvals: props.interactions.approvals,
                    questions: props.interactions.questions,
                    screenHelps: props.interactions.screenHelps,
                    onCommand: props.interactions.onCommand,
                    onTakeover: props.interactions.onTakeover,
                  })
                  : null,
                feedError !== '' && !running
                  ? h('div', { className: 'bm-feed-note' }, feedError)
                  : null))
            ,
            error ? h('div', { className: 'bm-error bm-chat-error' }, error) : null,
            h('div', { className: 'bm-compose-seat' },
              h('form', {
                className: 'bm-compose bm-compose-card',
                onSubmit: send,
                'data-drag': dragOver ? 'true' : undefined,
                onClick: (event) => {
                  const el = event.target
                  if (el && el.closest && el.closest('button, input, textarea, a, select, [data-bm-popover]')) return
                  if (inputRef.current) inputRef.current.focus()
                },
                onDragOver: (event) => {
                  if (!dragCarriesFiles(event.dataTransfer)) return
                  event.preventDefault()
                  if (!dragOver) setDragOver(true)
                },
                onDragLeave: (event) => {
                  if (event.currentTarget.contains(event.relatedTarget)) return
                  setDragOver(false)
                },
                onDrop: (event) => {
                  if (!dragCarriesFiles(event.dataTransfer)) return
                  event.preventDefault()
                  setDragOver(false)
                  addFiles(event.dataTransfer && event.dataTransfer.files)
                },
              },
                dragOver ? h('div', { className: 'bm-drop-hint' }, t('chat.attachDrop')) : null,
                images.length > 0
                  ? h('div', { className: 'bm-attach-list' },
                    images.map(image => h('div', { key: image.id, className: 'bm-attach-item' },
                      h('button', {
                        type: 'button',
                        className: 'bm-attach-thumb',
                        title: t('chat.attachOpen'),
                        onClick: () => { try { window.open(image.url, '_blank', 'noopener') } catch (_error) { /* popup blocked */ } },
                      }, h('img', { src: image.url, alt: image.name })),
                      h('span', { className: 'bm-attach-meta' },
                        h('span', { className: 'bm-attach-name', title: image.name }, image.name),
                        h('span', { className: 'bm-attach-size' }, formatBytes(image.file.size))),
                      h('button', {
                        type: 'button', className: 'bm-attach-remove', title: t('chat.attachRemove'),
                        'aria-label': `${t('chat.attachRemove')}: ${image.name}`,
                        onClick: () => removeImage(image.id),
                      }, '×'))),
                    h('div', { className: 'bm-attach-tools' },
                      h('span', { className: 'bm-attach-count' }, `${images.length}/${ATTACH_LIMIT}`),
                      images.length > 1
                        ? h('button', { type: 'button', className: 'bm-btn small', onClick: clearImages }, t('chat.attachClear'))
                        : null))
                  : null,
                /* Main pill input row: + attach left, textarea center, send/stop right */
                h('div', { className: 'bm-compose-main' },
                  h('button', {
                    type: 'button',
                    className: 'bm-attach-btn',
                    disabled: vision === false || busy || images.length >= ATTACH_LIMIT,
                    title: vision === false
                      ? t('chat.attachVisionOnly')
                      : images.length >= ATTACH_LIMIT ? t('chat.attachLimit') : t('chat.attachAdd'),
                    onClick: () => { if (attachRef.current) attachRef.current.click() },
                  }, h('svg', { viewBox: '0 0 20 20', fill: 'none', xmlns: 'http://www.w3.org/2000/svg' },
                    h('path', { d: 'M10 4.5v11M4.5 10h11', stroke: 'currentColor', strokeWidth: '1.6', strokeLinecap: 'round' }))),
                  h('input', {
                    ref: attachRef, type: 'file', hidden: true, multiple: true,
                    accept: 'image/png,image/jpeg,image/webp,image/gif',
                    onChange: (event) => { addFiles(event.target.files); event.target.value = '' },
                  }),
                  h('div', { className: 'bm-compose-scroll' },
                    h('textarea', {
                      ref: inputRef,
                      value: text, rows: 1, placeholder: t('chat.placeholder', { name: props.bot.name }),
                      onChange: event => setText(event.target.value),
                      onPaste: (event) => {
                        const files = []
                        const items = event.clipboardData && event.clipboardData.items
                        if (items) {
                          for (const item of items) {
                            if (item.kind !== 'file') continue
                            const file = item.getAsFile()
                            if (file) files.push(file)
                          }
                        }
                        if (files.length === 0) return
                        event.preventDefault()
                        addFiles(files)
                      },
                      onCompositionStart: () => { composingRef.current = true },
                      onCompositionEnd: () => {
                        composingRef.current = false
                        composingDoneAt.current = Date.now()
                      },
                      onKeyDown: (event) => {
                        const native = event.nativeEvent || event
                        if (native.isComposing || composingRef.current || event.keyCode === 229) return
                        if (Date.now() - composingDoneAt.current < 60) return
                        if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(event) }
                      },
                    })),
                  running
                    ? h('button', { type: 'button', className: 'bm-stop-btn', onClick: stop, title: t('chat.stop') }, '■')
                    : h('button', { type: 'submit', className: 'bm-send-btn', disabled: busy || (text.trim() === '' && images.length === 0), title: t('chat.send') },
                      h('svg', { viewBox: '0 0 20 20', fill: 'none', xmlns: 'http://www.w3.org/2000/svg' },
                        h('path', { d: 'M10 15.5V4.5M5 9.5l5-5 5 5', stroke: 'currentColor', strokeWidth: '1.7', strokeLinecap: 'round', strokeLinejoin: 'round' })))),
                /* Compact subtle footer toolbar: permission left, model & queue/steer right */
                h('div', { className: 'bm-compose-row' },
                  h('div', { className: 'bm-compose-left' },
                    h(PermissionPicker, { bot: props.bot, onError: setError })),
                  h('div', { className: 'bm-compose-right' },
                    h(ModelPicker, {
                      bot: props.bot,
                      models: props.models,
                      onReloadModels: props.onReloadModels,
                      onError: setError,
                    }),
                    running
                      ? ((text.trim() !== '' || images.length > 0)
                        ? h(React.Fragment, null,
                          h('button', {
                            type: 'button',
                            className: 'bm-btn small',
                            disabled: busy,
                            title: t('chat.queueHint'),
                            onClick: (e) => { void send(e, 'queue') },
                          }, t('chat.queue')),
                          h('button', {
                            type: 'button',
                            className: 'bm-btn small primary',
                            disabled: busy,
                            title: t('chat.steerHint'),
                            onClick: (e) => { void send(e, 'steer') },
                          }, t('chat.steer')))
                        : h('button', {
                          type: 'button',
                          className: 'bm-btn small',
                          disabled: busy,
                          title: busyMode === 'steer' ? t('chat.steerHint') : t('chat.queueHint'),
                          onClick: () => setBusyMode(m => (m === 'steer' ? 'queue' : 'steer')),
                        }, busyMode === 'steer' ? t('chat.steer') : t('chat.queue')))
                      : null)))))
        }


        const IDLE_SESSION_SNAP = Object.freeze({ running: false, openState: 'idle', hasMore: false })
        const ERROR_SESSION_SNAP = Object.freeze({ running: false, openState: 'error', hasMore: false })
        const EMPTY_EVENT_SNAP = Object.freeze({ entries: Object.freeze([]), hasMore: false, revision: 0 })

        function isClientPassToken(raw) {
          let v = String(raw || '').trim()
          if (v === '') return true
          v = v.replace(/^[`*_~\s]+|[`*_~\s]+$/g, '').replace(/[.。!！?？;；,，\s]+$/g, '').trim()
          const wrapped = /^(\(|（|\[|【|<)(.*)(\)|）|\]|】|>)$/.exec(v)
          if (wrapped) v = wrapped[2].trim()
          const token = v.replace(/[\s_-]+/g, '').toLowerCase()
          return token === '' || token === 'pass' || token === 'noreply' || token === 'silent' || token === 'skip'
        }

        function GroupForm(props) {
          const t = useT()
          const g = props.group
          const b = (g && g.budget) || {}
          const [name, setName] = useState(g ? g.name : '')
          const [members, setMembers] = useState(g ? [...g.members] : [])
          const [mode, setMode] = useState(g && g.mode ? g.mode : 'auto')
          const [leadBotId, setLeadBotId] = useState(g && g.leadBotId ? g.leadBotId : '')
          const [workDir, setWorkDir] = useState(g && g.workDir ? g.workDir : '')
          const [purpose, setPurpose] = useState(g && g.purpose ? g.purpose : '')
          const [notes, setNotes] = useState(g && g.notes ? g.notes : '')
          const [tokenLimit, setTokenLimit] = useState(b.tokenLimit !== undefined ? b.tokenLimit : 0)
          const [idleRoundLimit, setIdleRoundLimit] = useState(b.idleRoundLimit || 5)
          const [maxRounds, setMaxRounds] = useState(b.maxRounds !== undefined ? b.maxRounds : 0)
          const [maxMessages, setMaxMessages] = useState(b.maxMessages !== undefined ? b.maxMessages : 0)
          const [error, setError] = useState('')
          const toggle = (id) => setMembers(current => (current.includes(id) ? current.filter(item => item !== id) : [...current, id]))
          const submit = (event) => {
            event.preventDefault()
            const value = name.trim()
            if (value === '') { setError(t('group.needName')); return }
            if (members.length < 2) { setError(t('group.needMembers')); return }
            const parsedMaxRounds = Math.max(0, Math.min(10000, Math.trunc(Number(maxRounds) || 0)))
            const parsedMaxMessages = Math.max(0, Math.min(100000, Math.trunc(Number(maxMessages) || 0)))
            const parsedTokenLimit = Math.max(0, Math.min(1000000000, Math.trunc(Number(tokenLimit) || 0)))
            const parsedIdleLimit = Math.max(1, Math.min(100, Math.trunc(Number(idleRoundLimit) || 5)))
            props.onSave({
              name: value,
              members,
              mode,
              leadBotId: members.includes(leadBotId) ? leadBotId : '',
              workDir: workDir.trim(),
              purpose: purpose.trim(),
              notes: notes.trim(),
              tokenLimit: parsedTokenLimit,
              idleRoundLimit: parsedIdleLimit,
              maxRounds: parsedMaxRounds,
              maxMessages: parsedMaxMessages,
            })
          }
          return h('form', { className: 'bm-form', onSubmit: submit },
            h('h2', null, t(g ? 'group.editTitle' : 'group.createTitle')),
            h('p', { className: 'bm-form-hint' }, t('group.hint')),
            h('label', { className: 'bm-label' }, t('group.name'),
              h('input', {
                className: 'bm-input', value: name, autoFocus: true, placeholder: t('group.namePlaceholder'),
                onChange: event => setName(event.target.value),
              })),
            h('div', { className: 'bm-row' },
              h('label', { className: 'bm-label' }, t('group.mode'),
                h('select', {
                  className: 'bm-input', value: mode,
                  onChange: event => setMode(event.target.value),
                },
                  h('option', { value: 'auto' }, t('group.modeAuto')),
                  h('option', { value: 'everyone' }, t('group.modeEveryone')),
                  h('option', { value: 'lead' }, t('group.modeLead')))),
              h('label', { className: 'bm-label' }, t('group.lead'),
                h('select', {
                  className: 'bm-input', value: leadBotId,
                  onChange: event => setLeadBotId(event.target.value),
                },
                  h('option', { value: '' }, t('group.leadAuto')),
                  props.bots.filter(bot => members.includes(bot.id)).map(bot => h('option', { key: bot.id, value: bot.id }, bot.name))))),
            h('label', { className: 'bm-label' }, t('group.workDir'),
              h('input', {
                className: 'bm-input', value: workDir, placeholder: t('group.workDirPlaceholder'),
                onChange: event => setWorkDir(event.target.value),
              })),
            h('div', { className: 'bm-row' },
              h('label', { className: 'bm-label' }, t('group.tokenLimit'),
                h('input', {
                  type: 'number', min: 0, step: 50000, className: 'bm-input', value: tokenLimit,
                  onChange: event => setTokenLimit(event.target.value),
                })),
              h('label', { className: 'bm-label' }, t('group.idleRoundLimit'),
                h('input', {
                  type: 'number', min: 1, max: 100, className: 'bm-input', value: idleRoundLimit,
                  onChange: event => setIdleRoundLimit(event.target.value),
                }))),
            h('div', { className: 'bm-row' },
              h('label', { className: 'bm-label' }, t('group.maxRoundsHint'),
                h('input', {
                  type: 'number', min: 0, max: 10000, className: 'bm-input', value: maxRounds,
                  onChange: event => setMaxRounds(event.target.value),
                })),
              h('label', { className: 'bm-label' }, t('group.maxMessagesHint'),
                h('input', {
                  type: 'number', min: 0, max: 100000, className: 'bm-input', value: maxMessages,
                  onChange: event => setMaxMessages(event.target.value),
                }))),
            h('label', { className: 'bm-label' }, t('group.purpose'),
              h('input', {
                className: 'bm-input', value: purpose, placeholder: t('group.purposePlaceholder'),
                onChange: event => setPurpose(event.target.value),
              })),
            h('label', { className: 'bm-label' }, t('group.notes'),
              h('textarea', {
                className: 'bm-area', rows: 2, value: notes, placeholder: t('group.notesPlaceholder'),
                onChange: event => setNotes(event.target.value),
              })),
            h('div', { className: 'bm-label' }, t('group.members'),
              h('div', { className: 'bm-picks' }, props.bots.map(bot => h('label', {
                key: bot.id, className: 'bm-pick', 'data-on': members.includes(bot.id),
              },
                h('input', { type: 'checkbox', checked: members.includes(bot.id), onChange: () => toggle(bot.id) }),
                bot.name)))),
            error ? h('div', { className: 'bm-error' }, error) : null,
            h('div', { className: 'bm-form-actions' },
              g ? h('button', { type: 'button', className: 'bm-btn danger', onClick: props.onDelete }, t('group.delete')) : null,
              h('button', { type: 'button', className: 'bm-btn', onClick: props.onCancel }, t('form.cancel')),
              h('button', { type: 'submit', className: 'bm-btn primary', disabled: members.length < 2 || name.trim() === '' },
                t(g ? 'form.save' : 'group.create'))))
        }

        function formatActivityLabel(t, item) {
          if (!item || !item.kind) return ''
          if (item.kind === 'passed') return t('group.actPassed', { name: item.botName || 'Bot' })
          if (item.kind === 'completed') return t('group.actCompleted', { name: item.botName || 'Bot' })
          if (item.kind === 'settled') return t('group.actSettled', { reason: item.reason || 'done' })
          if (item.kind === 'stalled') return t('group.actStalled', { reason: item.reason || 'probe' })
          if (item.kind === 'capped') return t('group.actCapped', { reason: item.reason || 'budget' })
          if (item.kind === 'cancelled') return t('group.actCancelled', { reason: item.reason || 'stop' })
          if (item.kind === 'soft_steer') return t('group.actSoftSteer')
          if (item.kind === 'continued') return t('group.actContinued')
          if (item.kind === 'escalation') return t('group.actEscalation', { name: item.botName || 'Bot' })
          if (item.kind === 'bot_paused_error') return t('group.actBotError', { name: item.botName || 'Bot' })
          if (item.kind === 'subtask_claimed') return t('group.actSubtaskClaim', { name: item.botName || 'Bot', taskId: item.taskId || '' })
          if (item.kind === 'subtask_completed') return t('group.actSubtaskDone', { name: item.botName || 'Bot', taskId: item.taskId || '' })
          return ''
        }

        function QuestionCard(props) {
          const t = useT()
          const entry = props.entry
          const [draft, setDraft] = useState({})
          const [busy, setBusy] = useState(false)
          const toggleOption = (q, label) => {
            setDraft((prev) => {
              const cur = prev[q.id] || { selected: [], custom: '' }
              const nextSelected = q.multiSelect
                ? (cur.selected.includes(label) ? cur.selected.filter(item => item !== label) : [...cur.selected, label])
                : [label]
              return { ...prev, [q.id]: { ...cur, selected: nextSelected } }
            })
          }
          const setCustom = (qid, value) => {
            setDraft((prev) => {
              const cur = prev[qid] || { selected: [], custom: '' }
              return { ...prev, [qid]: { ...cur, custom: value } }
            })
          }
          const submit = async () => {
            setBusy(true)
            try {
              const answers = (entry.questions || []).map((q) => {
                const cur = draft[q.id] || { selected: [], custom: '' }
                return {
                  id: q.id,
                  selected: cur.selected,
                  ...(cur.custom.trim() !== '' ? { custom: cur.custom.trim() } : {}),
                }
              })
              await hostCommand('question.decide', { questionId: entry.id, answers })
            } catch (_error) { /* settled */ } finally {
              setBusy(false)
            }
          }
          const dismiss = async () => {
            setBusy(true)
            try {
              await hostCommand('question.decide', { questionId: entry.id, answers: 'cancel' })
            } catch (_error) { /* settled */ } finally {
              setBusy(false)
            }
          }
          return h('div', { className: 'bm-qcard' },
            h('div', { className: 'bm-approval-text' },
              h('span', { className: 'bm-approval-name' }, `@${entry.botName}`),
              h('span', { className: 'bm-approval-tool' }, 'ask_user_question')),
            (entry.questions || []).map(q => h('div', { key: q.id, className: 'bm-qitem' },
              h('div', { className: 'bm-qtitle' }, q.question),
              q.detail ? h('div', { className: 'bm-muted' }, q.detail) : null,
              (q.options || []).length > 0
                ? h('div', { className: 'bm-picks' }, q.options.map(opt => h('button', {
                  key: opt.label,
                  type: 'button',
                  className: 'bm-pick',
                  'data-on': Boolean(draft[q.id] && draft[q.id].selected.includes(opt.label)),
                  title: opt.description || opt.label,
                  onClick: () => toggleOption(q, opt.label),
                }, opt.label)))
                : null,
              h('input', {
                className: 'bm-input',
                placeholder: t('question.customPlaceholder'),
                value: (draft[q.id] && draft[q.id].custom) || '',
                onChange: e => setCustom(q.id, e.target.value),
              }))),
            h('div', { className: 'bm-approval-actions' },
              h('button', { type: 'button', className: 'bm-btn small primary', disabled: busy, onClick: submit }, t('question.submit')),
              h('button', { type: 'button', className: 'bm-btn small danger', disabled: busy, onClick: dismiss }, t('question.dismiss'))))
        }

        /**
         * Inline real-time main reply bubble rendered directly inside GroupChat's `.bm-log`.
         *
         * Subscribes to `room.memberSessions[botId]` and renders ONLY the Bot's main reply text
         * stream (never showing tool calls, reasoning blocks, or `(pass)` silence tokens), so
         * multiple Bots stream cleanly inline inside the group conversation without a separate
         * bottom panel.
         */
        function RoomInlineStreamMessage(props) {
          const bot = props.bot
          const actor = props.actor
          const sessionId = props.sessionId || (actor && actor.sessionId) || ''
          const reference = useMemo(() => {
            if (!sessionId) return null
            try {
              return sessions.retain(sessionId, { source: 'botmode.room.stream' })
            } catch (_failure) {
              return null
            }
          }, [sessionId])
          useEffect(() => () => { if (reference) reference.release() }, [reference])
          const binding = reference ? reference.binding : null
          const session = binding ? binding.session : null
          const snapshot = useSyncExternalStore(
            listener => (session ? session.subscribe(listener) : () => {}),
            () => (session ? session.getSnapshot() : IDLE_SESSION_SNAP),
          )
          const events = useSyncExternalStore(
            listener => (binding ? binding.eventSource.subscribe(listener) : () => {}),
            () => (binding ? binding.eventSource.getSnapshot() : EMPTY_EVENT_SNAP),
          )

          const wasRunningRef = useRef(false)
          useEffect(() => {
            const isNowRunning = Boolean(snapshot.running)
            if (wasRunningRef.current && !isNowRunning) {
              void refreshHost()
            }
            wasRunningRef.current = isNowRunning
          }, [snapshot.running])

          const actorState = (actor && actor.state) || (snapshot.running ? 'running' : 'idle')
          const isStreamingNow = Boolean(snapshot.running) || actorState === 'running'

          const liveText = useMemo(() => {
            if (!isStreamingNow) return ''
            const turns = buildTranscript(events.entries || [])
            let lastUserIdx = -1
            for (let i = turns.length - 1; i >= 0; i -= 1) {
              if (turns[i].kind === 'user') { lastUserIdx = i; break }
            }
            const activeSlice = lastUserIdx >= 0 ? turns.slice(lastUserIdx + 1) : turns.slice(-2)
            const parts = []
            for (const item of activeSlice) {
              if (item.kind !== 'assistant') continue
              for (const block of item.blocks || []) {
                if (block.kind !== 'text') continue
                const val = String(block.text || '').trim()
                if (val === '' || isClientPassToken(val)) continue
                parts.push(val)
              }
            }
            return parts.length > 0 ? parts[parts.length - 1] : ''
          }, [isStreamingNow, events])

          useEffect(() => {
            if (liveText && props.onStreamTick) props.onStreamTick()
          }, [liveText])

          if (!isStreamingNow || liveText === '') return null
          if (props.lastCommittedText && liveText === props.lastCommittedText.trim()) return null

          return h('div', { className: 'bm-msg bm-msg-bot bm-msg-streaming' },
            h('div', { className: 'bm-msg-name', style: { display: 'flex', alignItems: 'center', gap: '6px' } },
              h(BotAvatarBadge, { bot, size: 'xs' }),
              h('span', null, bot.name),
              h('span', { className: 'bm-spin', style: { marginLeft: 'auto' } })),
            h('div', { className: 'bm-assistant-text' },
              h(MarkdownText, { text: stripInjectedContext(liveText), mentionMembers: props.mentionMembers }),
              h('span', { className: 'bm-cursor' })))
        }

        function detectMentionTrigger(value, cursorPos) {
          const text = String(value || '')
          const pos = typeof cursorPos === 'number' && cursorPos >= 0 ? cursorPos : text.length
          const before = text.slice(0, pos)
          const match = /(?:^|[\s，。！？、,;；:：(\[（【])([@＠]([^\s@＠]*))$/.exec(before)
          if (!match) return null
          const fullToken = match[1] // `@...`
          const query = match[2] || ''
          const start = pos - fullToken.length
          return { start, end: pos, query }
        }

        function GroupChat(props) {
          const t = useT()
          const [text, setText] = useState('')
          const [busy, setBusy] = useState(false)
          const [error, setError] = useState('')
          const [mentionQuery, setMentionQuery] = useState(null)
          const [mentionIdx, setMentionIdx] = useState(0)
          const composingRef = useRef(false)
          const composingDoneAt = useRef(0)
          const logRef = useRef(null)
          const inputRef = useRef(null)
          const stickRef = useRef(true)
          const group = props.group
          /* Auto-resize textarea: 1 line floor, 5 lines cap, scroll past that */
          useEffect(() => {
            const node = inputRef.current
            if (!node) return
            node.style.height = 'auto'
            node.style.height = `${Math.min(120, node.scrollHeight)}px`
          }, [text])
          const settings = props.settings || {}
          const showActivityStrip = Boolean(settings.groupChat && settings.groupChat.showActivityStrip)
          const members = props.bots.filter(bot => (group.members || []).includes(bot.id))
          const memberMap = useMemo(() => new Map(props.bots.map(b => [b.id, b])), [props.bots])
          const messages = group.messages || []
          const actors = group.actors || []
          const actorByBotId = useMemo(() => new Map(actors.map(a => [a.botId, a])), [actors])
          const speakingIds = group.speakingBotIds || []
          const running = group.status === 'running' || group.running === true
          const completed = group.status === 'completed'
          const settled = group.status === 'settled'
          const stalled = group.status === 'stalled'
          const capped = group.status === 'capped'
          const waitingUser = group.status === 'waiting_user' || group.status === 'paused'
          const paused = waitingUser || stalled || capped || group.needsYou === true
          const budget = group.budget || { rounds: 0, messages: 0, maxRounds: 0, maxMessages: 0, tokensUsed: 0 }
          const currentSpeaker = group.currentSpeakerId
            ? members.find(bot => bot.id === group.currentSpeakerId)
            : undefined
          const recentActivity = (group.activity || []).slice(-6).map(item => ({
            id: item.id || `${item.kind}-${item.at}`,
            label: formatActivityLabel(t, item),
          })).filter(item => item.label !== '')

          const mentionCandidates = useMemo(() => {
            if (!mentionQuery) return []
            const q = mentionQuery.query.trim().toLowerCase()
            const allOption = {
              id: '__all__',
              name: t('group.mentionAll'),
              role: t('group.mentionAllSub'),
              color: '#4d6bfe',
              isAll: true,
              searchKey: 'all everyone 所有人 全员',
            }
            const botOptions = members.map(bot => ({
              id: bot.id,
              name: bot.name,
              role: bot.role || '',
              color: bot.color || COLORS[0],
              avatar: bot.avatar || null,
              isAll: false,
              searchKey: `${bot.name} ${bot.role || ''} ${bot.id}`.toLowerCase(),
            }))
            const pool = [...botOptions, allOption]
            if (!q) return pool
            return pool.filter(opt => opt.searchKey.includes(q))
          }, [mentionQuery, members, t])

          useEffect(() => {
            setMentionQuery(null)
            setMentionIdx(0)
          }, [group.id])

          useEffect(() => {
            setMentionIdx(prev => (mentionCandidates.length === 0 ? 0 : Math.min(prev, mentionCandidates.length - 1)))
          }, [mentionCandidates.length])

          // Live colored mention cards extracted from the composer draft
          const draftMentions = useMemo(() => {
            const spans = findMentionSpans(text, members)
            const seen = new Set()
            const chips = []
            for (const span of spans) {
              const key = `${span.kind}:${span.id}`
              if (seen.has(key)) continue
              seen.add(key)
              chips.push(span)
            }
            return chips
          }, [text, members])

          const syncMentionFromTarget = (el, nextVal) => {
            const val = typeof nextVal === 'string' ? nextVal : (el ? el.value : text)
            const pos = el && typeof el.selectionStart === 'number' ? el.selectionStart : val.length
            const detected = detectMentionTrigger(val, pos)
            setMentionQuery(detected)
            if (detected) setMentionIdx(0)
          }

          const insertMention = (candidate) => {
            if (!candidate) return
            const el = inputRef.current
            const insertion = `@${candidate.name} `
            let nextText = text
            let nextCursor = text.length
            if (mentionQuery) {
              nextText = `${text.slice(0, mentionQuery.start)}${insertion}${text.slice(mentionQuery.end)}`
              nextCursor = mentionQuery.start + insertion.length
            } else {
              const pos = el && typeof el.selectionStart === 'number' ? el.selectionStart : text.length
              const before = text.slice(0, pos)
              const needSpace = before.length > 0 && !/[\s(（【]$/.test(before)
              const prefix = needSpace ? ' ' : ''
              nextText = `${before}${prefix}${insertion}${text.slice(pos)}`
              nextCursor = pos + prefix.length + insertion.length
            }
            setText(nextText)
            setMentionQuery(null)
            setMentionIdx(0)
            window.requestAnimationFrame(() => {
              const node = inputRef.current
              if (!node) return
              node.focus()
              try { node.setSelectionRange(nextCursor, nextCursor) } catch (_err) { /* ignore */ }
            })
          }

          const removeDraftMention = (span) => {
            const spans = findMentionSpans(text, members).filter(s => s.kind === span.kind && s.id === span.id)
            if (spans.length === 0) return
            // Remove all occurrences of that mention cleanly from right to left
            let next = text
            for (let i = spans.length - 1; i >= 0; i -= 1) {
              const s = spans[i]
              const afterChar = next[s.end] === ' ' ? 1 : 0
              next = next.slice(0, s.start) + next.slice(s.end + afterChar)
            }
            setText(next)
            setMentionQuery(null)
            window.requestAnimationFrame(() => { if (inputRef.current) inputRef.current.focus() })
          }

          const toggleMentionButton = () => {
            if (mentionQuery) {
              setMentionQuery(null)
              return
            }
            const el = inputRef.current
            const pos = el && typeof el.selectionStart === 'number' ? el.selectionStart : text.length
            const existing = detectMentionTrigger(text, pos)
            if (existing) {
              setMentionQuery(existing)
              setMentionIdx(0)
              if (el) el.focus()
              return
            }
            const before = text.slice(0, pos)
            const needSpace = before.length > 0 && !/[\s，。！？、,;；:：(\[（【]$/.test(before)
            const prefix = needSpace ? ' @' : '@'
            const nextText = `${before}${prefix}${text.slice(pos)}`
            const nextPos = pos + prefix.length
            setText(nextText)
            setMentionQuery({ start: nextPos - 1, end: nextPos, query: '' })
            setMentionIdx(0)
            window.requestAnimationFrame(() => {
              const node = inputRef.current
              if (!node) return
              node.focus()
              try { node.setSelectionRange(nextPos, nextPos) } catch (_err) { /* ignore */ }
            })
          }

          const lastCommittedByBot = useMemo(() => {
            const map = new Map()
            const currentEpoch = group.epoch || 0
            for (const msg of messages) {
              if (msg.from && msg.from !== 'user' && (msg.epoch || 0) === currentEpoch && typeof msg.text === 'string') {
                map.set(msg.from, msg.text)
              }
            }
            return map
          }, [messages, group.epoch])

          const scrollToBottomIfStuck = () => {
            const node = logRef.current
            if (node && stickRef.current) node.scrollTop = node.scrollHeight
          }

          // Fast polling while group actors are actively executing in parallel
          useEffect(() => {
            if (!running && speakingIds.length === 0) return undefined
            const fast = window.setInterval(() => {
              if (document.visibilityState !== 'hidden') void refreshHost()
            }, 1000)
            return () => window.clearInterval(fast)
          }, [running, speakingIds.length])

          useEffect(() => {
            scrollToBottomIfStuck()
          }, [messages.length, group.status, speakingIds.length])

          const send = async (event) => {
            event.preventDefault()
            const value = text.trim()
            if (value === '' || busy) return
            if (members.length < 2) { setError(t('group.noMembers')); return }
            setMentionQuery(null)
            setBusy(true)
            setError('')
            try {
              await hostCommand('room.send', { roomId: group.id, text: value, source: 'room' })
              setText('')
            } catch (failure) {
              setError(failure && failure.message ? failure.message : String(failure))
            } finally {
              setBusy(false)
            }
          }
          const control = async (action, extra = {}) => {
            setBusy(true)
            setError('')
            try { await hostCommand('room.control', { roomId: group.id, action, ...extra }) } catch (failure) {
              setError(failure && failure.message ? failure.message : String(failure))
            } finally { setBusy(false) }
          }

          let pauseMessage = t('group.pausedMention')
          if (group.pausedReason === 'token_budget') pauseMessage = t('group.pausedTokenBudget')
          else if (group.pausedReason === 'idle_spin') pauseMessage = t('group.pausedIdleSpin')
          else if (group.pausedReason === 'bot_error') pauseMessage = t('group.pausedBotError')
          else if (group.pausedReason === 'turn_error') pauseMessage = t('group.pausedTurnError')
          else if (group.pausedReason === 'approval') pauseMessage = t('group.pausedApproval')
          else if (group.pausedReason === 'question') pauseMessage = t('group.pausedQuestion')
          else if (capped || group.pausedReason === 'budget') pauseMessage = t('group.pausedBudget')

          const hasHardBudget = (budget.maxRounds || 0) > 0 || (budget.maxMessages || 0) > 0
          const metricsSubtitle = hasHardBudget
            ? `${t('group.membersCount', { n: members.length })} · ${t('group.budget', {
              r: budget.rounds || 0,
              mr: budget.maxRounds || '∞',
              m: budget.messages || 0,
              mm: budget.maxMessages || '∞',
            })}`
            : `${t('group.membersCount', { n: members.length })} · ${t('group.metricsUnlimited', {
              e: group.epoch || 0,
              m: budget.messages || 0,
              tk: Math.round((budget.tokensUsed || 0) / 100) / 10,
            })}`

          return h('div', { className: 'bm-chat' },
            h('header', { className: 'bm-chat-head' },
              h(GroupAvatar, { group, bots: props.bots, px: 30 }),
              h('div', { className: 'bm-chat-title' },
                h('span', { className: 'bm-name' }, group.name),
                h('span', { className: 'bm-role' },
                  group.workDir ? `${metricsSubtitle} · ${group.workDir}` : metricsSubtitle)),
              running
                ? h('span', { className: 'bm-status-pill', 'data-kind': 'running' },
                  speakingIds.length > 1
                    ? t('group.speakingMulti', { n: speakingIds.length })
                    : currentSpeaker
                      ? t('group.speaking', { name: currentSpeaker.name })
                      : t('group.running'))
                : completed
                  ? h('span', { className: 'bm-status-pill', 'data-kind': 'completed' }, t('group.completed'))
                  : settled
                    ? h('span', { className: 'bm-status-pill', 'data-kind': 'settled' }, t('group.settled'))
                    : stalled
                      ? h('span', { className: 'bm-status-pill', 'data-kind': 'stalled' }, t('group.stalled'))
                      : waitingUser
                        ? h('span', { className: 'bm-status-pill', 'data-kind': 'waiting_user' }, t('group.waitingUser'))
                        : capped
                          ? h('span', { className: 'bm-status-pill', 'data-kind': 'capped' }, t('group.capped'))
                          : null,
              running
                ? h('button', { type: 'button', className: 'bm-btn small', disabled: busy, onClick: () => control('stop') }, t('group.stop'))
                : null,
              paused && !capped && !running ? h('span', { className: 'bm-needs-you' }, t('group.needsYou')) : null,
              h('div', { className: 'bm-chat-tabs' },
                h('button', { type: 'button', 'data-active': true }, t('chat.tab')),
                h('button', { type: 'button', onClick: props.onEdit }, t('chat.detail')))),
            paused && !running ? h('div', { className: 'bm-room-alert' },
              h('span', null, pauseMessage),
              group.pausedReason === 'approval' || group.pausedReason === 'question'
                ? null
                : h('button', { type: 'button', className: 'bm-btn small primary', disabled: busy, onClick: () => control('continue') }, t('group.continue')),
              h('button', { type: 'button', className: 'bm-btn small', disabled: busy, onClick: () => control('stop') }, t('group.stop'))) : null,
            (() => {
              const pausedActors = (group.actors || []).filter(a => a && a.state === 'paused_error')
              if (pausedActors.length === 0) return null
              return h('div', { className: 'bm-room-alert' },
                pausedActors.map(actor => h('div', { key: `pe-${actor.botId}`, style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', width: '100%' } },
                  h('span', null, `${actor.botName || actor.botId}: ${actor.pausedError || t('group.actorPausedError')}`),
                  h('button', {
                    type: 'button',
                    className: 'bm-btn small primary',
                    disabled: busy,
                    onClick: () => control('resume_bot', { botId: actor.botId }),
                  }, t('group.resumeBot')))))
            })(),
            (() => {
              const subtasks = Array.isArray(group.subtasks) ? group.subtasks.filter(s => s.status === 'in_progress' || s.status === 'completed') : []
              const progressItems = Array.isArray(group.progress && group.progress.items) ? group.progress.items : []
              if (subtasks.length === 0 && progressItems.length === 0) return null
              const doneCount = progressItems.filter(i => i.done).length
              return h('div', { className: 'bm-taskboard' },
                h('div', { className: 'bm-taskboard-title' },
                  h('span', null, t('group.taskBoard')),
                  progressItems.length > 0
                    ? h('span', { className: 'bm-muted', style: { marginLeft: 'auto' } }, `${doneCount}/${progressItems.length}`)
                    : null),
                h('div', { className: 'bm-taskboard-list' },
                  subtasks.map(task => h('span', { key: `st-${task.taskId}`, className: 'bm-task-chip', 'data-status': task.status },
                    h('strong', null, task.status === 'completed' ? '✓ ' : '🔒 '),
                    h('span', null, task.title || task.taskId),
                    task.ownerName ? h('span', { className: 'bm-muted' }, ` @${task.ownerName}`) : null,
                    Array.isArray(task.paths) && task.paths.length > 0
                      ? h('span', { className: 'bm-task-paths' }, ` (${task.paths.length})`)
                      : null)),
                  progressItems.map(item => h('span', { key: `pg-${item.id}`, className: 'bm-task-chip', 'data-status': item.done ? 'completed' : 'in_progress' },
                    h('strong', null, item.done ? '☑ ' : '☐ '),
                    h('span', null, item.title),
                    item.owner ? h('span', { className: 'bm-muted' }, ` @${item.owner}`) : null))))
            })(),
            h('div', {
              className: 'bm-log',
              ref: logRef,
              onScroll: (event) => {
                const node = event.currentTarget
                stickRef.current = node.scrollHeight - node.scrollTop - node.clientHeight < 56
              },
            },
              messages.length === 0 && !running ? h('div', { className: 'bm-chat-empty' }, t('group.empty')) : null,
              messages.map((message) => {
                if (message.kind === 'completion') {
                  return h('div', { key: message.id, className: 'bm-msg-completion' },
                    h('div', { className: 'bm-msg-completion-head' },
                      '✓ ',
                      t('group.completedBanner', { name: message.name || 'Bot' }),
                      message.seq ? h('span', { className: 'bm-muted', style: { marginLeft: 'auto' } }, `#${message.seq}`) : null),
                    h(MarkdownText, { text: message.text, mentionMembers: members }),
                    Array.isArray(message.deliverables) && message.deliverables.length > 0
                      ? h('div', { className: 'bm-msg-deliverables' },
                        message.deliverables.map((d, idx) => h('code', { key: `deliv-${idx}`, className: 'bm-inline-code' }, d)))
                      : null)
                }
                if (message.kind === 'system') {
                  return h('div', { key: message.id, className: 'bm-msg-system' }, renderTextWithMentions(message.text, message.id, members))
                }
                if (message.kind === 'error') {
                  return h('div', { key: message.id, className: 'bm-turn-error' }, `${message.name}: ${message.text}`)
                }
                if (message.from === 'user') {
                  return h('div', { key: message.id, className: 'bm-msg bm-msg-user' },
                    renderTextWithMentions(stripInjectedContext(message.text), message.id, members))
                }
                const authorBot = memberMap.get(message.from)
                return h('div', { key: message.id, className: 'bm-msg bm-msg-bot' },
                  h('div', { className: 'bm-msg-name', style: { display: 'flex', alignItems: 'center', gap: '6px' } },
                    authorBot
                      ? h(BotAvatarBadge, { bot: authorBot, size: 'xs' })
                      : null,
                    h('span', null, message.name),
                    message.seq ? h('span', { className: 'bm-muted', style: { marginLeft: 'auto', fontWeight: 400 } }, `#${message.seq}`) : null),
                  h(MarkdownText, { text: stripInjectedContext(message.text), mentionMembers: members }))
              }),
              props.interactions
                ? h(InteractionCards, {
                  approvals: props.interactions.approvals,
                  questions: props.interactions.questions,
                  screenHelps: props.interactions.screenHelps,
                  onCommand: props.interactions.onCommand,
                  onTakeover: props.interactions.onTakeover,
                })
                : null,
              // Real-time main reply streams rendered directly inline in `.bm-log` (zero tool calls, zero separate bottom cards)
              members.map(bot => h(RoomInlineStreamMessage, {
                key: `live-${bot.id}`,
                bot,
                actor: actorByBotId.get(bot.id),
                sessionId: group.memberSessions && group.memberSessions[bot.id],
                lastCommittedText: lastCommittedByBot.get(bot.id) || '',
                mentionMembers: members,
                onStreamTick: scrollToBottomIfStuck,
              }))),
            showActivityStrip && recentActivity.length > 0
              ? h('div', { className: 'bm-room-activity' },
                recentActivity.map(item => h('span', { key: item.id, className: 'bm-act-chip' }, item.label)))
              : null,
            error ? h('div', { className: 'bm-error bm-chat-error' }, error) : null,
            h('div', { className: 'bm-compose-wrap' },
              mentionQuery && mentionCandidates.length > 0
                ? h('div', { className: 'bm-mention-pop', role: 'listbox', 'aria-label': t('group.mentionPickTitle') },
                  h('div', { className: 'bm-mention-pop-head' },
                    h('span', null, t('group.mentionPickTitle')),
                    h('span', null, t('group.mentionHint'))),
                  mentionCandidates.map((cand, idx) => h('button', {
                    key: `mo-${cand.id}`,
                    type: 'button',
                    role: 'option',
                    'aria-selected': idx === mentionIdx,
                    className: 'bm-mention-opt',
                    'data-active': idx === mentionIdx,
                    onMouseEnter: () => setMentionIdx(idx),
                    onMouseDown: (e) => { e.preventDefault(); insertMention(cand) },
                  },
                  cand.isAll
                    ? h('span', { className: 'bm-avatar bm-avatar-xs', style: { background: cand.color } }, '@')
                    : h(BotAvatarBadge, { bot: cand, size: 'xs' }),
                  h('span', { className: 'bm-mention-opt-body' },
                    h('span', { className: 'bm-mention-opt-name' }, cand.name),
                    cand.role ? h('span', { className: 'bm-mention-opt-role' }, cand.role) : null),
                  h('span', { className: 'bm-mention-opt-tag', style: { '--bm-mc': cand.color } }, `@${cand.name}`))))
                : null,
              draftMentions.length > 0
                ? h('div', { className: 'bm-compose-mentions' },
                  draftMentions.map((span, idx) => h('span', {
                    key: `dm-${span.kind}-${span.id}-${idx}`,
                    className: 'bm-mention-pill',
                    style: { '--bm-mc': span.color },
                  },
                  h('span', { className: 'bm-mention-dot', 'aria-hidden': 'true' }),
                  `@${span.label}`,
                  h('button', {
                    type: 'button',
                    className: 'bm-mention-rm',
                    'aria-label': `remove @${span.label}`,
                    onMouseDown: (e) => { e.preventDefault(); removeDraftMention(span) },
                  }, '×'))))
                : null,
              h('form', { className: 'bm-compose bm-compose-card', onSubmit: send,
                onClick: (event) => {
                  const el = event.target
                  if (el && el.closest && el.closest('button, input, textarea, a, select')) return
                  if (inputRef.current) inputRef.current.focus()
                } },
                h('div', { className: 'bm-compose-scroll' },
                  h('textarea', {
                    ref: inputRef,
                    value: text, rows: 1,
                    placeholder: running ? t('group.interjectPlaceholder') : t('group.placeholder'),
                    onChange: (event) => {
                      const nextVal = event.target.value
                      setText(nextVal)
                      syncMentionFromTarget(event.target, nextVal)
                    },
                    onClick: (event) => syncMentionFromTarget(event.target),
                    onKeyUp: (event) => {
                      if (event.key === 'ArrowUp' || event.key === 'ArrowDown' || event.key === 'Enter' || event.key === 'Tab' || event.key === 'Escape') return
                      syncMentionFromTarget(event.target)
                    },
                    onBlur: () => { setMentionQuery(null) },
                    onCompositionStart: () => { composingRef.current = true },
                    onCompositionEnd: () => {
                      composingRef.current = false
                      composingDoneAt.current = Date.now()
                    },
                    onKeyDown: (event) => {
                      const native = event.nativeEvent || event
                      if (native.isComposing || composingRef.current || event.keyCode === 229) return
                      if (Date.now() - composingDoneAt.current < 60) return
                      if (mentionQuery && mentionCandidates.length > 0) {
                        if (event.key === 'ArrowDown') {
                          event.preventDefault()
                          setMentionIdx(i => (i + 1) % mentionCandidates.length)
                          return
                        }
                        if (event.key === 'ArrowUp') {
                          event.preventDefault()
                          setMentionIdx(i => (i - 1 + mentionCandidates.length) % mentionCandidates.length)
                          return
                        }
                        if ((event.key === 'Enter' && !event.shiftKey) || event.key === 'Tab') {
                          event.preventDefault()
                          insertMention(mentionCandidates[mentionIdx] || mentionCandidates[0])
                          return
                        }
                        if (event.key === 'Escape') {
                          event.preventDefault()
                          setMentionQuery(null)
                          return
                        }
                      }
                      if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(event) }
                    },
                  })),
                h('div', { className: 'bm-compose-row' },
                  h('div', { className: 'bm-compose-left' },
                    h('button', {
                      type: 'button',
                      className: 'bm-mention-btn',
                      title: t('group.mentionBtnTitle'),
                      onMouseDown: (e) => { e.preventDefault(); toggleMentionButton() },
                    }, '@')),
                  h('div', { className: 'bm-compose-right' },
                    h('button', { type: 'submit', className: 'bm-send-btn', disabled: text.trim() === '' || busy, title: t('group.send') },
                      h('svg', { viewBox: '0 0 20 20', fill: 'none', xmlns: 'http://www.w3.org/2000/svg' },
                        h('path', { d: 'M10 16V4M4 10l6-6 6 6', stroke: 'currentColor', 'stroke-width': '1.5', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }))))))))
        }

        /**
         * Stacked area chart of daily token usage, one smooth (curved) series
         * per Bot. Hovering a day shows a tooltip with each Bot's model + tokens.
         */
        function TokenUsageChart(props) {
          const t = useT()
          const [hover, setHover] = useState(-1)
          const rows = Array.isArray(props.rows) ? props.rows : []
          const bots = Array.isArray(props.bots) ? props.bots : []
          const W = 720
          const H = 280
          const PAD = { l: 44, r: 12, t: 16, b: 30 }
          const plotW = W - PAD.l - PAD.r
          const plotH = H - PAD.t - PAD.b
          const palette = COLORS

          const catalog = props.catalog
          const modelLabel = (m) => {
            const effective = effectiveModelOf(catalog, m)
            return modelLabelOf(catalog, effective) || t('usage.modelDefault')
          }
          const series = bots.map((bot, i) => ({
            id: bot.id,
            name: bot.name || bot.id,
            color: bot.color && /^#[0-9a-fA-F]{6}$/.test(bot.color) ? bot.color : palette[i % palette.length],
            model: modelLabel(bot.model),
          }))
          const maxTotal = rows.reduce((m, row) => {
            const total = series.reduce((s, b) => s + (Number(row[b.id]) || 0), 0)
            return Math.max(m, total)
          }, 0)
          const niceMax = maxTotal <= 0 ? 1 : Math.ceil(maxTotal / 1000) * 1000 || 1000
          const n = rows.length
          const xAt = (i) => PAD.l + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW)
          const yAt = (v) => PAD.t + plotH - (v / niceMax) * plotH

          // Build cumulative stacks: for each series keep {lower, upper} per day.
          const stacks = []
          const running = new Array(n).fill(0)
          for (const bot of series) {
            const upper = rows.map((row, i) => {
              const v = Number(row[bot.id]) || 0
              running[i] += v
              return running[i]
            })
            const lower = rows.map((_row, i) => running[i] - (Number(rows[i][bot.id]) || 0))
            stacks.push({ bot, lower, upper })
          }
          // Smooth curve through points using Catmull-Rom → cubic Bézier.
          const smoothLine = (pts) => {
            if (pts.length === 0) return ''
            if (pts.length === 1) return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`
            let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`
            for (let i = 0; i < pts.length - 1; i++) {
              const p0 = pts[i - 1] || pts[i]
              const p1 = pts[i]
              const p2 = pts[i + 1]
              const p3 = pts[i + 2] || p2
              const c1x = p1.x + (p2.x - p0.x) / 6
              const c1y = p1.y + (p2.y - p0.y) / 6
              const c2x = p2.x - (p3.x - p1.x) / 6
              const c2y = p2.y - (p3.y - p1.y) / 6
              d += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`
            }
            return d
          }
          const areaPath = (s) => {
            if (n === 0) return ''
            // 单个数据点时画成居中的柱，避免面积图退化成看不见的竖线。
            if (n === 1) {
              const cx = PAD.l + plotW / 2
              const bw = Math.min(64, plotW / 4)
              const top = yAt(s.upper[0])
              const bottom = yAt(s.lower[0])
              return `M ${(cx - bw / 2).toFixed(1)} ${bottom.toFixed(1)} L ${(cx - bw / 2).toFixed(1)} ${top.toFixed(1)} L ${(cx + bw / 2).toFixed(1)} ${top.toFixed(1)} L ${(cx + bw / 2).toFixed(1)} ${bottom.toFixed(1)} Z`
            }
            const topPts = s.upper.map((v, i) => ({ x: xAt(i), y: yAt(v) }))
            const bottomPts = s.lower.map((v, i) => ({ x: xAt(i), y: yAt(v) })).reverse()
            // 去掉闭合段里的闭合指令，用 L 连接保证填充闭合。
            const top = smoothLine(topPts)
            const bottom = smoothLine(bottomPts).replace(/^M/, 'L')
            return `${top} ${bottom} Z`
          }
          // 每个 Bot 的上边界折线（弧线），与面积填充叠加，让曲线更清晰。
          const linePath = (s) => smoothLine(s.upper.map((v, i) => ({ x: xAt(i), y: yAt(v) })))
          const hoverIdx = hover >= 0 && hover < n ? hover : -1
          const hoverRow = hoverIdx >= 0 ? rows[hoverIdx] : null
          const hoverTotal = hoverRow ? series.reduce((s, b) => s + (Number(hoverRow[b.id]) || 0), 0) : 0
          const fmtK = (v) => v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(Math.round(v))
          const labelStep = Math.max(1, Math.ceil(n / 6))
          const fmtFull = (v) => Math.round(v || 0).toLocaleString()
          const tooltipPct = n <= 1 ? 50 : (hoverIdx / (n - 1)) * 100

          if (n === 0) {
            return h('p', { className: 'bm-form-hint' }, t('usage.chartEmpty'))
          }
          return h('div', { className: 'bm-usage-chart' },
            h('div', { className: 'bm-usage-chart-title' }, t('usage.chartTitle')),
            h('div', { className: 'bm-usage-chart-stage' },
              h('svg', {
                viewBox: `0 0 ${W} ${H}`, width: '100%',
                style: { display: 'block', maxHeight: '300px' }, role: 'img',
                'aria-label': t('usage.chartAria'),
                onMouseLeave: () => setHover(-1),
              },
                // grid + y-axis labels
                [0, 0.25, 0.5, 0.75, 1].map(frac => {
                  const y = PAD.t + plotH * (1 - frac)
                  const val = Math.round(niceMax * frac)
                  return h('g', { key: `g${frac}` },
                    h('line', {
                      x1: PAD.l, x2: W - PAD.r, y1: y, y2: y,
                      stroke: 'var(--dsw-alias-border-l2)', 'stroke-width': 0.5,
                    }),
                    h('text', {
                      x: PAD.l - 6, y: y + 4, 'text-anchor': 'end',
                      className: 'bm-usage-axis',
                    }, fmtK(val)))
                }),
                // 平滑弧线面积 + 上边界描边
                stacks.map(s => h('g', { key: s.bot.id },
                  h('path', {
                    d: areaPath(s),
                    fill: s.bot.color, 'fill-opacity': 0.42,
                  }),
                  n > 1 ? h('path', {
                    d: linePath(s), fill: 'none',
                    stroke: s.bot.color, 'stroke-width': 2, 'stroke-opacity': 0.95,
                    'stroke-linecap': 'round',
                  }) : null)),
                // hover 竖线 + 各层圆点
                hoverIdx >= 0 ? h('g', null,
                  h('line', {
                    x1: xAt(hoverIdx), x2: xAt(hoverIdx), y1: PAD.t, y2: PAD.t + plotH,
                    stroke: 'var(--dsw-alias-label-tertiary)', 'stroke-width': 1,
                    'stroke-dasharray': '3 3',
                  }),
                  stacks.map(s => h('circle', {
                    key: s.bot.id, cx: xAt(hoverIdx), cy: yAt(s.upper[hoverIdx]),
                    r: 3.5, fill: s.bot.color, stroke: '#fff', 'stroke-width': 1.2,
                  }))) : null,
                // x-axis day labels (thinned)
                rows.map((row, i) => (i % labelStep === 0 || i === n - 1)
                  ? h('text', {
                    key: `x${i}`, x: xAt(i), y: H - 8, 'text-anchor': 'middle',
                    className: 'bm-usage-axis',
                  }, String(row.day).slice(5))
                  : null),
                // invisible per-day hit strips for hover
                rows.map((row, i) => {
                  const step = plotW / Math.max(1, n - 1)
                  const hx = n <= 1 ? PAD.l : xAt(i) - step / 2
                  const hw = n <= 1 ? plotW : step
                  return h('rect', {
                    key: `hit${i}`, x: hx, y: PAD.t, width: hw, height: plotH,
                    fill: 'transparent', style: { cursor: 'crosshair' },
                    onMouseEnter: () => setHover(i),
                    onMouseMove: () => setHover(i),
                  })
                }),
              ),
              // HTML tooltip anchored above the hovered day
              hoverRow ? h('div', {
                className: 'bm-usage-tooltip',
                style: { left: `${Math.max(12, Math.min(88, tooltipPct))}%` },
              },
                h('div', { className: 'bm-usage-tip-head' },
                  h('strong', null, hoverRow.day),
                  h('span', null, `${fmtFull(hoverTotal)} tokens`)),
                series.slice().sort((a, b) => (Number(hoverRow[b.id]) || 0) - (Number(hoverRow[a.id]) || 0)).map(b =>
                  h('div', { key: b.id, className: 'bm-usage-tip-row' },
                    h('i', { style: { background: b.color } }),
                    h('span', { className: 'bm-usage-tip-name' }, b.name),
                    h('span', { className: 'bm-usage-tip-model' }, b.model),
                    h('strong', null, fmtFull(hoverRow[b.id]))))) : null,
            ),
            h('div', { className: 'bm-usage-legend' }, series.map(b =>
              h('span', { key: b.id, className: 'bm-usage-legend-item' },
                h('i', { style: { background: b.color } }), b.name,
                h('em', null, b.model))))
          )
        }

        function MemoryHubPanel(props) {
          const t = useT()
          const memory = props.memory || {
            provider: 'memory_tencentdb',
            teamId: 'dsh-botmode',
            userId: 'default',
            prefetchEnabled: true,
            syncEnabled: true,
            syncGroupRooms: true,
            autoReflectionEnabled: true,
            reflectionOnTurnEnd: true,
            reflectionContextTokenThreshold: 120000,
            reflectionGroupRooms: false,
            health: null,
            providers: [],
            catalog: [],
          }
          const [teamId, setTeamId] = useState(memory.teamId || 'dsh-botmode')
          const [userId, setUserId] = useState(memory.userId || 'default')
          const [prefetchEnabled, setPrefetchEnabled] = useState(memory.prefetchEnabled !== false)
          const [syncEnabled, setSyncEnabled] = useState(memory.syncEnabled !== false)
          const [autoReflectionEnabled, setAutoReflectionEnabled] = useState(memory.autoReflectionEnabled !== false)
          const [showAdvanced, setShowAdvanced] = useState(false)
          const [showSearch, setShowSearch] = useState(false)
          const [expandedId, setExpandedId] = useState('')
          const [cfgDrafts, setCfgDrafts] = useState({})
          const [installSource, setInstallSource] = useState('')
          const [searchBotId, setSearchBotId] = useState((props.bots[0] && props.bots[0].id) || '')
          const [searchQuery, setSearchQuery] = useState('')
          const [searchOut, setSearchOut] = useState('')
          const [busy, setBusy] = useState(false)
          const [notice, setNotice] = useState('')
          const [error, setError] = useState('')

          useEffect(() => {
            setTeamId(memory.teamId || 'dsh-botmode')
            setUserId(memory.userId || 'default')
            setPrefetchEnabled(memory.prefetchEnabled !== false)
            setSyncEnabled(memory.syncEnabled !== false)
            setAutoReflectionEnabled(memory.autoReflectionEnabled !== false)
          }, [memory.teamId, memory.userId, memory.prefetchEnabled, memory.syncEnabled, memory.autoReflectionEnabled])

          const runAction = async (fn, successMsg = '') => {
            setBusy(true)
            setError('')
            setNotice('')
            try {
              const out = await fn()
              if (successMsg) setNotice(successMsg)
              return out
            } catch (failure) {
              setError(failure && failure.message ? failure.message : String(failure))
              return undefined
            } finally {
              setBusy(false)
            }
          }

          const health = memory.health
          // 状态只分三档：正常 / 兜底中 / 离线，避免英文堆栈直接吓到新手。
          const healthState = !health ? 'warn'
            : health.ok && health.mode === 'fallback-local' ? 'warn'
              : health.ok ? 'ok' : 'err'
          const modeLabel = !health ? t('memory.modeOffline')
            : health.mode === 'gateway' ? t('memory.modeGateway')
              : health.mode === 'fallback-local' ? t('memory.modeFallbackShort')
                : health.mode === 'local-sqlite' ? t('memory.modeLocal')
                  : health.mode === 'builtin' ? t('memory.modeBuiltin')
                    : (health.ok ? health.mode : t('memory.modeOffline'))
          // 兜底状态下用一句中文解释，detail 原文收纳进「高级 · 连接诊断」。
          const statusHint = healthState === 'ok' ? t('memory.statusOkHint')
            : healthState === 'warn' ? t('memory.statusFallbackHint')
              : t('memory.statusOffHint')

          const openConfig = (provider) => {
            if (expandedId === provider.id) { setExpandedId(''); return }
            setCfgDrafts(prev => ({ ...prev, [provider.id]: { ...(provider.config || {}) } }))
            setExpandedId(provider.id)
          }

          const updateDraftField = (providerId, key, value) => {
            setCfgDrafts(prev => ({
              ...prev,
              [providerId]: { ...(prev[providerId] || {}), [key]: value },
            }))
          }

          const saveProviderConfig = async (provider) => {
            const draft = cfgDrafts[provider.id] || {}
            const coerced = {}
            for (const field of provider.configSchema || []) {
              const val = draft[field.key]
              if (field.type === 'integer' || field.type === 'number') coerced[field.key] = Number(val)
              else if (field.type === 'boolean') coerced[field.key] = Boolean(val)
              else coerced[field.key] = String(val ?? '')
            }
            await runAction(() => props.onCommand('memory.configure', {
              providerId: provider.id,
              config: coerced,
            }), t('memory.saved'))
          }

          // 保存时把已收起的复盘参数按原值回传，避免折叠=丢失配置。
          const saveSettings = () => runAction(() => props.onCommand('memory.configure', {
            teamId: teamId.trim(),
            userId: userId.trim(),
            prefetchEnabled,
            syncEnabled,
            autoReflectionEnabled,
            reflectionOnTurnEnd: memory.reflectionOnTurnEnd !== false,
            reflectionContextTokenThreshold: Number(memory.reflectionContextTokenThreshold ?? 120000),
            reflectionGroupRooms: memory.reflectionGroupRooms === true,
          }), t('memory.saved'))

          const doSearch = async (event) => {
            event.preventDefault()
            if (!searchQuery.trim()) return
            const botId = searchBotId || (props.bots[0] && props.bots[0].id) || ''
            const res = await runAction(() => props.onCommand('memory.search', {
              botId,
              query: searchQuery.trim(),
            }))
            if (res) setSearchOut(res.text || t('memory.searchEmpty'))
          }

          return h('div', { className: 'bm-mem-panel' },
            h('header', { className: 'bm-mem-head' },
              h('div', null,
                h('div', { className: 'bm-eyebrow' }, t('pane.memory')),
                h('h2', { className: 'bm-title' }, t('memory.title')),
                h('p', { className: 'bm-sub' }, t('memory.subtitleShort'))),
              h('span', { className: 'bm-mem-badge', 'data-state': healthState }, modeLabel)),
            h('p', { className: 'bm-mem-status-hint', 'data-state': healthState }, statusHint),
            error ? h('div', { className: 'bm-error', role: 'alert', 'aria-live': 'assertive' }, error) : null,
            notice ? h('div', { className: 'bm-ok', role: 'status', 'aria-live': 'polite' }, notice) : null,

            h('section', { className: 'bm-form bm-mem-main' },
              h('h2', null, t('memory.globalSettings')),
              h('div', { className: 'bm-mem-checks' },
                h('label', null,
                  h('input', { type: 'checkbox', checked: prefetchEnabled, onChange: e => setPrefetchEnabled(e.target.checked) }),
                  t('memory.prefetchShort')),
                h('label', null,
                  h('input', { type: 'checkbox', checked: syncEnabled, onChange: e => setSyncEnabled(e.target.checked) }),
                  t('memory.syncShort')),
                h('label', null,
                  h('input', { type: 'checkbox', checked: autoReflectionEnabled, onChange: e => setAutoReflectionEnabled(e.target.checked) }),
                  t('memory.autoReflectionShort'))),
              h('div', { className: 'bm-form-actions' },
                h('button', {
                  type: 'button', className: 'bm-btn primary small', disabled: busy,
                  onClick: saveSettings,
                }, t('memory.saveSettings'))),

              // 高级设置默认折叠：诊断信息 / 插件管理 / 安装 / 记忆测试都收纳于此。
              h('button', {
                type: 'button', className: 'bm-mem-disclosure',
                'aria-expanded': showAdvanced ? 'true' : 'false',
                onClick: () => setShowAdvanced(v => !v),
              },
                h('span', { className: 'bm-mem-caret' }, showAdvanced ? '⌄' : '›'),
                h('span', null, t('memory.advanced')),
                h('span', { className: 'bm-routine-meta' }, t('memory.advancedHint'))),
              showAdvanced ? h('div', { className: 'bm-mem-advanced' },
                h('div', { className: 'bm-mem-advanced-block' },
                  h('h3', null, t('memory.identity')),
                  h('div', { className: 'bm-row' },
                    h('label', { className: 'bm-label' }, t('memory.teamId'),
                      h('input', { className: 'bm-input', value: teamId, onChange: e => setTeamId(e.target.value) })),
                    h('label', { className: 'bm-label' }, t('memory.userId'),
                      h('input', { className: 'bm-input', value: userId, onChange: e => setUserId(e.target.value) })))),
                h('div', { className: 'bm-mem-advanced-block' },
                  h('h3', null, t('memory.diagnostics')),
                  health && health.detail ? h('p', { className: 'bm-muted' }, health.detail) : null,
                  h('button', {
                    type: 'button', className: 'bm-btn small', disabled: busy,
                    onClick: () => runAction(() => props.onCommand('memory.test', { providerId: memory.provider }), ''),
                  }, busy ? t('memory.testing') : t('memory.test'))),

                h('div', { className: 'bm-mem-advanced-block' },
                  h('h3', null, t('memory.providers')),
                  h('div', { className: 'bm-mem-grid' }, (memory.providers || []).map(provider => {
                    const isExpanded = expandedId === provider.id
                    const draft = cfgDrafts[provider.id] || provider.config || {}
                    return h('div', { key: provider.id, className: 'bm-mem-card', 'data-active': provider.active === true },
                      h('div', { className: 'bm-mem-card-top' },
                        h('strong', { className: 'bm-name' }, provider.displayName),
                        provider.active
                          ? h('span', { className: 'bm-mem-badge', 'data-state': 'ok' }, t('memory.inUse'))
                          : null,
                        h('div', { style: { marginLeft: 'auto', display: 'flex', gap: '6px' } },
                          (provider.configSchema || []).length > 0
                            ? h('button', { type: 'button', className: 'bm-btn small', onClick: () => openConfig(provider) },
                              isExpanded ? t('memory.hideConfig') : t('memory.config'))
                            : null,
                          !provider.active
                            ? h('button', {
                              type: 'button', className: 'bm-btn small primary', disabled: busy,
                              onClick: () => runAction(() => props.onCommand('memory.select', { providerId: provider.id }), ''),
                            }, t('memory.use'))
                            : null,
                          !provider.bundled
                            ? h('button', {
                              type: 'button', className: 'bm-btn small danger', disabled: busy,
                              onClick: () => runAction(() => props.onCommand('memory.uninstall', { providerId: provider.id }), ''),
                            }, t('memory.uninstall'))
                            : null)),
                      isExpanded
                        ? h('div', { className: 'bm-mem-cfg' },
                          (provider.configSchema || []).map(field => {
                            const val = draft[field.key] ?? field.default ?? ''
                            if (field.type === 'boolean') {
                              return h('label', { key: field.key, style: { display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '12px' } },
                                h('input', {
                                  type: 'checkbox', checked: Boolean(val),
                                  onChange: e => updateDraftField(provider.id, field.key, e.target.checked),
                                }),
                                field.label || field.key)
                            }
                            return h('label', { key: field.key, className: 'bm-label' },
                              field.label || field.key,
                              h('input', {
                                className: 'bm-input',
                                type: field.secret ? 'password' : (field.type === 'integer' || field.type === 'number' ? 'number' : 'text'),
                                value: String(val),
                                placeholder: field.description || '',
                                onChange: e => updateDraftField(provider.id, field.key, e.target.value),
                              }))
                          }),
                          h('div', { className: 'bm-form-actions' },
                            h('button', {
                              type: 'button', className: 'bm-btn small primary', disabled: busy,
                              onClick: () => saveProviderConfig(provider),
                            }, t('memory.saveConfig'))))
                        : null)
                    }))),

                h('div', { className: 'bm-mem-advanced-block' },
                  h('h3', null, t('memory.installTitle')),
                  h('p', { className: 'bm-form-hint' }, t('memory.installHintShort')),
                  h('div', { className: 'bm-compose-row' },
                    h('input', {
                      className: 'bm-input', value: installSource, placeholder: t('memory.installPlaceholder'),
                      onChange: e => setInstallSource(e.target.value),
                    }),
                    h('button', {
                      type: 'button', className: 'bm-btn primary', disabled: busy || installSource.trim() === '',
                      onClick: async () => {
                        const ok = await runAction(() => props.onCommand('memory.install', {
                          source: installSource.trim(),
                          activate: true,
                          overwrite: true,
                        }), t('memory.saved'))
                        if (ok) setInstallSource('')
                      },
                    }, t('memory.installBtn'))),
                  (memory.catalog || []).length > 0
                    ? h('div', { className: 'bm-mem-catalog' },
                      h('div', { className: 'bm-muted' }, t('memory.catalogTitle')),
                      (memory.catalog || []).map(item => h('div', { key: item.id, className: 'bm-mem-card' },
                        h('div', { className: 'bm-mem-card-top' },
                          h('strong', { className: 'bm-name' }, item.displayName),
                          h('button', {
                            type: 'button', className: 'bm-btn small', style: { marginLeft: 'auto' },
                            disabled: busy || item.installed,
                            onClick: () => runAction(() => props.onCommand('memory.install', {
                              source: item.installSource,
                              activate: true,
                              overwrite: true,
                            }), t('memory.saved')),
                          }, item.installed ? t('memory.installed') : t('memory.catalogInstall'))),
                        h('p', { className: 'bm-muted', style: { margin: 0 } }, item.description))))
                    : null),
              ) : null),

            // 记忆搜索测试：独立折叠，默认收起，不占用主视图。
            props.bots.length > 0 ? h('button', {
              type: 'button', className: 'bm-mem-disclosure',
              onClick: () => setShowSearch(v => !v),
              'aria-expanded': showSearch ? 'true' : 'false',
            },
              h('span', { className: 'bm-mem-caret' }, showSearch ? '⌄' : '›'),
              h('span', null, t('memory.searchTitle')))
              : null,
            props.bots.length > 0 && showSearch ? h('form', { className: 'bm-form', onSubmit: doSearch },
              h('div', { className: 'bm-row' },
                h('select', {
                  className: 'bm-input', value: searchBotId || props.bots[0].id,
                  onChange: e => setSearchBotId(e.target.value),
                }, props.bots.map(bot => h('option', { key: bot.id, value: bot.id }, bot.name))),
                h('div', { className: 'bm-compose-row' },
                  h('input', {
                    className: 'bm-input', value: searchQuery, placeholder: t('memory.searchPlaceholder'),
                    onChange: e => setSearchQuery(e.target.value),
                  }),
                  h('button', { type: 'submit', className: 'bm-btn primary', disabled: busy || searchQuery.trim() === '' }, t('memory.searchBtn')))),
              searchOut !== '' ? h('div', { className: 'bm-mem-results' }, searchOut) : null)
              : null
          )
        }

        /* Parse MEMORY.md headings and bullets into a radial memory map.
           Deterministic layout: no d3 dependency, stable positions per content. */
        function parseMemoryMap(text, rootLabel) {
          const nodes = []
          const links = []
          const lines = String(text || '').split(/\r?\n/)
          const root = { id: 'root', label: rootLabel || 'MEMORY.md', kind: 'root', preview: rootLabel || 'MEMORY.md', line: -1 }
          nodes.push(root)
          const stack = [{ level: 0, id: 'root' }]
          let sectionCount = 0
          let noteCount = 0
          lines.forEach((raw, index) => {
            const line = raw.replace(/\s+$/, '')
            const heading = /^(#{1,6})\s+(.+)$/.exec(line)
            if (heading) {
              const level = heading[1].length
              const label = heading[2].trim().slice(0, 60)
              const id = `h${index}`
              nodes.push({ id, label, kind: 'section', preview: label, line: index })
              while (stack.length && stack[stack.length - 1].level >= level) stack.pop()
              const parent = stack.length ? stack[stack.length - 1].id : 'root'
              links.push({ source: parent, target: id })
              stack.push({ level, id })
              sectionCount += 1
              return
            }
            const bullet = /^\s*(?:[-*+]|\d+[.)])\s+(.+)$/.exec(line)
            if (bullet) {
              const body = bullet[1]
                .replace(/`([^`]+)`/g, '$1')
                .replace(/\*\*([^*]+)\*\*/g, '$1')
                .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
                .trim()
              if (body === '') return
              const id = `n${index}`
              const label = body.slice(0, 28)
              nodes.push({ id, label, kind: 'note', preview: body.slice(0, 160), line: index })
              const parent = stack.length ? stack[stack.length - 1].id : 'root'
              links.push({ source: parent, target: id })
              noteCount += 1
            }
          })
          return { nodes, links, sectionCount, noteCount }
        }

        function MemoryGraph(props) {
          const t = useT()
          const text = props.text || ''
          const parsed = useMemo(() => parseMemoryMap(text, props.label), [text, props.label])
          const [selected, setSelected] = useState('root')
          const [width, setWidth] = useState(760)
          const ref = useRef(null)
          useEffect(() => {
            const el = ref.current
            if (!el || typeof ResizeObserver === 'undefined') return undefined
            const ro = new ResizeObserver(entries => {
              const w = entries && entries[0] && entries[0].contentRect && entries[0].contentRect.width
              if (w) setWidth(Math.max(320, Math.floor(w)))
            })
            ro.observe(el)
            return () => ro.disconnect()
          }, [])

          const height = 460
          const cx = width / 2
          const cy = height / 2
          const layout = useMemo(() => {
            const pos = new Map()
            pos.set('root', { x: cx, y: cy })
            const children = new Map()
            for (const link of parsed.links) {
              if (!children.has(link.source)) children.set(link.source, [])
              children.get(link.source).push(link.target)
            }
            const place = (id, angleStart, angleEnd, depth) => {
              const kids = children.get(id) || []
              if (kids.length === 0) return
              const radius = depth === 1 ? Math.min(width, height) * 0.34 : Math.min(width, height) * 0.42
              kids.forEach((kid, i) => {
                const angle = angleStart + (angleEnd - angleStart) * ((i + 0.5) / kids.length)
                const jitter = ((kid.length % 5) - 2) * 4
                pos.set(kid, {
                  x: cx + Math.cos(angle) * (radius + jitter),
                  y: cy + Math.sin(angle) * (radius + jitter),
                })
                place(kid, angle - Math.PI / kids.length, angle + Math.PI / kids.length, depth + 1)
              })
            }
            place('root', -Math.PI / 2, Math.PI * 1.5, 1)
            // Nodes without a computed position (deep chains) get a ring fallback.
            parsed.nodes.forEach((node, i) => {
              if (!pos.has(node.id)) {
                const angle = (i / parsed.nodes.length) * Math.PI * 2
                pos.set(node.id, { x: cx + Math.cos(angle) * Math.min(width, height) * 0.3, y: cy + Math.sin(angle) * Math.min(width, height) * 0.3 })
              }
            })
            return pos
          }, [parsed, cx, cy, width, height])

          const selectedNode = parsed.nodes.find(n => n.id === selected) || parsed.nodes[0]
          const colorOf = (kind) => kind === 'root' ? '#4d6bfe' : kind === 'section' ? '#7c3aed' : '#2f9e6e'

          return h('div', { className: 'bm-mgraph', ref },
            h('div', { className: 'bm-mgraph-head' },
              h('div', null,
                h('h2', null, t('memory.graph')),
                h('p', { className: 'bm-form-hint' }, t('memory.graphHint'))),
              h('span', { className: 'bm-vault-count' }, t('memory.nodeCount', { n: parsed.noteCount }))),
            parsed.noteCount === 0
              ? h('p', { className: 'bm-muted' }, t('memory.graphEmpty'))
              : h('div', { className: 'bm-mgraph-stage' },
                h('svg', { viewBox: `0 0 ${width} ${height}`, width: '100%', height, role: 'img' },
                  h('defs', null,
                    h('radialGradient', { id: 'bm-mgraph-glow', cx: '50%', cy: '50%', r: '50%' },
                      h('stop', { offset: '0%', 'stop-color': '#7c3aed', 'stop-opacity': 0.08 }),
                      h('stop', { offset: '100%', 'stop-color': '#7c3aed', 'stop-opacity': 0 }))),
                  h('circle', { cx, cy, r: Math.min(width, height) * 0.44, fill: 'url(#bm-mgraph-glow)' }),
                  parsed.links.map((link, i) => {
                    const a = layout.get(link.source)
                    const b = layout.get(link.target)
                    if (!a || !b) return null
                    const active = selected === link.source || selected === link.target
                    return h('line', {
                      key: `l${i}`, x1: a.x, y1: a.y, x2: b.x, y2: b.y,
                      stroke: active ? '#4d6bfe' : '#c7c9f7',
                      'stroke-width': active ? 2.2 : 1,
                      'stroke-opacity': active ? 0.9 : 0.55,
                    })
                  }),
                  parsed.nodes.map(node => {
                    const p = layout.get(node.id)
                    if (!p) return null
                    const isRoot = node.kind === 'root'
                    const isSelected = selected === node.id
                    const r = isRoot ? 16 : node.kind === 'section' ? 11 : 8
                    return h('g', {
                      key: node.id,
                      className: 'bm-mgraph-node',
                      onClick: () => setSelected(node.id),
                    },
                      h('circle', {
                        cx: p.x, cy: p.y, r: r + (isSelected ? 6 : 3),
                        fill: colorOf(node.kind), 'fill-opacity': isSelected ? 0.16 : 0.08,
                      }),
                      h('circle', {
                        cx: p.x, cy: p.y, r,
                        fill: colorOf(node.kind),
                        stroke: isSelected ? '#fff' : 'transparent',
                        'stroke-width': isSelected ? 2 : 0,
                      }),
                      node.kind !== 'note'
                        ? h('text', {
                          x: p.x, y: p.y - r - 6, 'text-anchor': 'middle',
                          className: 'bm-mgraph-label',
                        }, node.label)
                        : null)
                  })),
                selectedNode
                  ? h('div', { className: 'bm-mgraph-detail' },
                    h('span', { className: 'bm-vault-kind' }, selectedNode.kind === 'section' ? t('memory.section') : selectedNode.kind === 'root' ? 'MEMORY.md' : t('memory.nodeCount', { n: 1 })),
                    h('span', null, selectedNode.preview))
                  : null)
          )
        }

        function VaultPanel(props) {
          const t = useT()
          const [entries, setEntries] = useState([])
          const [scope, setScope] = useState('')
          const [loading, setLoading] = useState(false)
          const [saving, setSaving] = useState(false)
          const [error, setError] = useState('')
          const [notice, setNotice] = useState('')
          const [auditFor, setAuditFor] = useState('')
          const [auditRows, setAuditRows] = useState([])
          const [editFor, setEditFor] = useState('')
          const [editUsername, setEditUsername] = useState('')
          const [confirmFor, setConfirmFor] = useState('')
          const [openOrigins, setOpenOrigins] = useState({})
          const [addOpen, setAddOpen] = useState(false)
          const [form, setForm] = useState({ origin: '', originKind: 'web', title: '', username: '', password: '' })
          const originKey = (value) => String(value || '').trim().toLowerCase().replace(/\/+$/, '')

          const api = async (path, options) => {
            const response = await fetch(botmodeApi(`vault/${path}`), {
              credentials: 'include', cache: 'no-store', ...(options || {}),
            })
            let payload = null
            try { payload = await response.json() } catch (_e) { payload = null }
            if (!response.ok || !payload || payload.ok !== true) {
              throw new Error((payload && payload.error) || `Vault answered ${response.status}`)
            }
            return payload
          }
          const postJson = (path, body) => api(path, {
            method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
          })
          const flash = (msg) => {
            setNotice(msg)
            window.setTimeout(() => setNotice(''), 2500)
          }
          const stamp = (value) => {
            if (!value) return '—'
            const date = new Date(value)
            return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString()
          }

          const load = useCallback(async () => {
            setLoading(true)
            setError('')
            try {
              const list = await api('list')
              setEntries(Array.isArray(list.entries) ? list.entries : [])
              setScope(list.scope || '')
            } catch (failure) {
              setError(failure && failure.message ? failure.message : String(failure))
            } finally {
              setLoading(false)
            }
          }, [])

          useEffect(() => { void load() }, [load])

          const toggleAudit = async (entryId) => {
            if (auditFor === entryId) { setAuditFor(''); setAuditRows([]); return }
            setAuditFor(entryId)
            setAuditRows([])
            setError('')
            try {
              const res = await api(`audit?entryId=${encodeURIComponent(entryId)}`)
              setAuditRows(Array.isArray(res.records) ? res.records : [])
            } catch (failure) {
              setError(failure && failure.message ? failure.message : String(failure))
            }
          }

          const saveAccount = async (entry) => {
            if (editUsername.trim() === '') return
            setSaving(true)
            setError('')
            try {
              await postJson('update', { entryId: entry.entryId, username: editUsername.trim(), actor: 'app' })
              setEditFor('')
              flash(t('vault.updated'))
              await load()
            } catch (failure) {
              setError(failure && failure.message ? failure.message : String(failure))
            } finally {
              setSaving(false)
            }
          }

          const removeEntry = async (entry) => {
            setSaving(true)
            setError('')
            try {
              await postJson('revoke', { entryId: entry.entryId })
              setConfirmFor('')
              if (auditFor === entry.entryId) { setAuditFor(''); setAuditRows([]) }
              flash(t('vault.removed'))
              await load()
            } catch (failure) {
              setError(failure && failure.message ? failure.message : String(failure))
            } finally {
              setSaving(false)
            }
          }

          const saveNew = async (event) => {
            if (event && typeof event.preventDefault === 'function') event.preventDefault()
            if (form.origin.trim() === '') { setError(t('vault.needOrigin')); return }
            if (form.username.trim() === '') { setError(t('vault.needUsername')); return }
            if (form.password === '') { setError(t('vault.needPassword')); return }
            setSaving(true)
            setError('')
            try {
              if (!window.crypto || !window.crypto.subtle) throw new Error(t('chat.card.vaultEncryptFail'))
              const card = await postJson('card', {
                origin: form.origin.trim(),
                originKind: form.originKind,
                title: form.title.trim() || form.origin.trim(),
                usernamePrefill: form.username.trim(),
              })
              if (!card.publicKey) throw new Error(t('chat.card.vaultEncryptFail'))
              const aesKey = await window.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt'])
              const rawKey = await window.crypto.subtle.exportKey('raw', aesKey)
              const iv = window.crypto.getRandomValues(new Uint8Array(12))
              const payloadBytes = new TextEncoder().encode(JSON.stringify({
                username: form.username.trim(), password: form.password,
              }))
              const aad = new TextEncoder().encode(card.cardId)
              const cipher = new Uint8Array(await window.crypto.subtle.encrypt(
                { name: 'AES-GCM', iv, additionalData: aad }, aesKey, payloadBytes,
              ))
              const tagBytes = cipher.slice(cipher.length - 16)
              const ctBytes = cipher.slice(0, cipher.length - 16)
              const publicKey = await vaultImportPublicKey(card.publicKey)
              const wrappedKey = await window.crypto.subtle.encrypt({ name: 'RSA-OAEP' }, publicKey, rawKey)
              await postJson('entry', {
                cardId: card.cardId,
                wrappedKey: vaultBytesToB64(new Uint8Array(wrappedKey)),
                iv: vaultBytesToB64(iv),
                ct: vaultBytesToB64(ctBytes),
                tag: vaultBytesToB64(tagBytes),
                mode: 'new',
              })
              setForm({ origin: '', originKind: 'web', title: '', username: '', password: '' })
              flash(t('vault.saved'))
              await load()
            } catch (failure) {
              setError(failure && failure.message ? failure.message : String(failure))
            } finally {
              setSaving(false)
            }
          }

          // Group entries by site/origin so one website can hold several accounts.
          const grouped = []
          const groupIndex = new Map()
          for (const entry of entries) {
            const key = originKey(entry.origin) || entry.entryId
            let group = groupIndex.get(key)
            if (!group) {
              group = { key, origin: entry.origin || key, kind: entry.originKind || 'web', title: entry.title || '', entries: [] }
              groupIndex.set(key, group)
              grouped.push(group)
            }
            group.entries.push(entry)
          }
          const toggleOrigin = (key) => setOpenOrigins(prev => ({ ...prev, [key]: !prev[key] }))

          return h('div', { className: 'bm-set-panel' },
            h('section', { className: 'bm-form' },
              h('header', { className: 'bm-mem-head' },
                h('div', null,
                  h('div', { className: 'bm-eyebrow' }, t('settings.groupAdvanced')),
                  h('h2', { className: 'bm-title' }, `${t('settings.vault')} (${grouped.length} ${t('vault.entries')})`),
                  h('p', { className: 'bm-sub' }, t('vault.subtitle'))),
                h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
                  h('button', {
                    type: 'button', className: 'bm-btn small primary', disabled: saving || loading,
                    onClick: () => setAddOpen(v => !v),
                  }, addOpen ? t('vault.cancel') : `+ ${t('vault.addEntry')}`),
                  h('button', {
                    type: 'button', className: 'bm-btn small', disabled: loading || saving,
                    onClick: () => void load(),
                  }, loading ? '…' : t('vault.refresh')))),
              scope ? h('p', { className: 'bm-muted' }, `scope: ${scope}`) : null,
              error ? h('div', { className: 'bm-error' }, error) : null,
              notice ? h('div', { className: 'bm-ok' }, notice) : null,
              addOpen
                ? h('div', { className: 'bm-vault-add', style: { marginTop: '12px' } },
                  h('h2', null, t('vault.addTitle')),
                  h('p', { className: 'bm-form-hint' }, t('vault.addHint')),
                  h('form', { onSubmit: saveNew },
                    h('div', { className: 'bm-row' },
                      h('label', { className: 'bm-label' }, t('vault.origin'),
                        h('input', {
                          className: 'bm-input', value: form.origin,
                          placeholder: t('vault.originPlaceholder'),
                          onChange: e => setForm({ ...form, origin: e.target.value }),
                        })),
                      h('label', { className: 'bm-label' }, t('vault.kind'),
                        h('select', {
                          className: 'bm-input', value: form.originKind,
                          onChange: e => setForm({ ...form, originKind: e.target.value }),
                        },
                          h('option', { value: 'web' }, t('vault.kindWeb')),
                          h('option', { value: 'app' }, t('vault.kindApp')),
                          h('option', { value: 'desktop' }, t('vault.kindDesktop')))),
                      h('label', { className: 'bm-label' }, t('vault.title'),
                        h('input', {
                          className: 'bm-input', value: form.title,
                          placeholder: t('vault.titlePlaceholder'),
                          onChange: e => setForm({ ...form, title: e.target.value }),
                        }))),
                    h('div', { className: 'bm-row' },
                      h('label', { className: 'bm-label' }, t('vault.account'),
                        h('input', {
                          className: 'bm-input', value: form.username, autoComplete: 'username',
                          onChange: e => setForm({ ...form, username: e.target.value }),
                        })),
                      h('label', { className: 'bm-label' }, t('vault.password'),
                        h('input', {
                          className: 'bm-input', type: 'password', value: form.password,
                          autoComplete: 'new-password',
                          onChange: e => setForm({ ...form, password: e.target.value }),
                        }))),
                    h('div', { className: 'bm-form-actions' },
                      h('button', {
                        type: 'submit', className: 'bm-btn primary', disabled: saving || loading,
                      }, saving ? t('vault.saving') : t('vault.save')))))
                : null,
              grouped.length === 0
                ? h('p', { className: 'bm-muted' }, t('vault.empty'))
                : grouped.map(group => {
                  const isOpen = openOrigins[group.key] === true
                  return h('div', { key: group.key, className: 'bm-vault-group' },
                    h('div', {
                      className: 'bm-vault-group-head',
                      role: 'button', tabIndex: 0,
                      onClick: () => toggleOrigin(group.key),
                      onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') toggleOrigin(group.key) },
                    },
                      h('span', { className: 'bm-vault-caret' }, isOpen ? '⌄' : '›'),
                      h('span', { className: 'bm-vault-site' }, group.origin),
                      group.title && group.title !== group.origin
                        ? h('span', { className: 'bm-routine-meta' }, group.title)
                        : null,
                      h('span', { className: 'bm-vault-kind' }, group.kind),
                      h('span', { className: 'bm-vault-count' }, t('vault.accountCount', { n: group.entries.length })),
                      h('button', {
                        type: 'button', className: 'bm-btn small', disabled: saving || loading,
                        onClick: (e) => { e.stopPropagation(); setForm(f => ({ ...f, origin: group.origin, originKind: group.kind })); setAddOpen(true) },
                      }, `+ ${t('vault.addEntry')}`)),
                    isOpen
                      ? h('div', { className: 'bm-vault-accounts' }, group.entries.map(entry =>
                        h('div', { key: entry.entryId, className: 'bm-vault-account' },
                          h('div', { className: 'bm-vault-account-row' },
                            h('div', null,
                              h('strong', null, entry.username || '—'),
                              h('div', { className: 'bm-routine-meta' }, `${entry.entryId}${entry.originAvailable ? '' : ' · ⚠'}`)),
                            h('div', { className: 'bm-routine-meta' },
                              `${t('vault.created')}: ${stamp(entry.createdAt)} · ${t('vault.lastUsed')}: ${stamp(entry.lastUsedAt)} · ${t('vault.uses')}: ${entry.useCount || 0}`),
                            h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' } },
                              auditFor === entry.entryId
                                ? h('button', {
                                  type: 'button', className: 'bm-btn small', disabled: saving,
                                  onClick: () => void toggleAudit(entry.entryId),
                                }, t('vault.hideAudit'))
                                : h('button', {
                                  type: 'button', className: 'bm-btn small', disabled: saving,
                                  onClick: () => void toggleAudit(entry.entryId),
                                }, t('vault.audit')),
                              h('button', {
                                type: 'button', className: 'bm-btn small', disabled: saving,
                                onClick: () => { setEditFor(entry.entryId); setEditUsername(entry.username || ''); setConfirmFor('') },
                              }, t('vault.editAccount')),
                              confirmFor === entry.entryId
                                ? h('button', {
                                  type: 'button', className: 'bm-btn small', disabled: saving,
                                  onClick: () => void removeEntry(entry),
                                }, t('vault.confirmDelete'))
                                : h('button', {
                                  type: 'button', className: 'bm-btn small', disabled: saving,
                                  onClick: () => setConfirmFor(entry.entryId),
                                }, t('vault.delete')),
                              confirmFor === entry.entryId
                                ? h('button', {
                                  type: 'button', className: 'bm-btn small', disabled: saving,
                                  onClick: () => setConfirmFor(''),
                                }, t('vault.cancel'))
                                : null)),
                          editFor === entry.entryId
                            ? h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', marginTop: '8px' } },
                              h('input', {
                                className: 'bm-input', value: editUsername,
                                onChange: e => setEditUsername(e.target.value),
                              }),
                              h('button', {
                                type: 'button', className: 'bm-btn small primary', disabled: saving,
                                onClick: () => void saveAccount(entry),
                              }, t('settings.save')),
                              h('button', {
                                type: 'button', className: 'bm-btn small', disabled: saving,
                                onClick: () => setEditFor(''),
                              }, t('vault.cancel')))
                            : null,
                          auditFor === entry.entryId
                            ? h('div', { className: 'bm-vault-audit', style: { marginTop: '8px' } },
                              h('div', { className: 'bm-routine-meta' }, t('vault.audit')),
                              auditRows.length === 0
                                ? h('p', { className: 'bm-muted' }, t('vault.auditEmpty'))
                                : h('div', { className: 'bm-table-wrap' },
                                  h('table', { className: 'bm-table' },
                                    h('thead', null,
                                      h('tr', null,
                                        h('th', null, t('vault.time')),
                                        h('th', null, t('vault.event')),
                                        h('th', null, t('vault.actor')),
                                        h('th', null, t('vault.bot')))),
                                    h('tbody', null, auditRows.map((row, index) => h('tr', { key: `${row.ts || ''}-${index}` },
                                      h('td', null, stamp(row.ts)),
                                      h('td', null, row.action || '—'),
                                      h('td', null, row.actor || '—'),
                                      h('td', null, row.botId || '—')))))))
                            : null)))
                      : null)
                  })
          ))
        }

        function SettingsIcon(props) {
          const kind = props.kind || 'gear'
          const common = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
          if (kind === 'model') {
            return h('svg', common, h('rect', { x: 6, y: 6, width: 12, height: 12, rx: 2 }), h('path', { d: 'M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4' }))
          }
          if (kind === 'skills') {
            return h('svg', common, h('path', { d: 'M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z' }), h('path', { d: 'M12 12l8-4.5M12 12v9M12 12L4 7.5' }))
          }
          if (kind === 'tools') {
            return h('svg', common, h('path', { d: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.2 2.2-2.2-2.2 1.4-3z' }))
          }
          if (kind === 'workspace') {
            return h('svg', common, h('path', { d: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z' }))
          }
          if (kind === 'routines') {
            return h('svg', common, h('circle', { cx: 12, cy: 12, r: 9 }), h('path', { d: 'M12 7v5l3 2' }))
          }
          if (kind === 'artifacts') {
            return h('svg', common, h('rect', { x: 3, y: 4, width: 18, height: 4, rx: 1 }), h('path', { d: 'M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4' }))
          }
          if (kind === 'rooms') {
            return h('svg', common, h('rect', { x: 3, y: 4, width: 18, height: 16, rx: 2 }), h('path', { d: 'M9 4v16M15 4v16' }))
          }
          if (kind === 'soul') {
            return h('svg', common, h('path', { d: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z' }))
          }
          if (kind === 'memory') {
            return h('svg', common, h('path', { d: 'M9 4a5 5 0 0 0-4 8 4 4 0 0 0 2 7h3V4H9zM15 4a5 5 0 0 1 4 8 4 4 0 0 1-2 7h-3V4h1z' }))
          }
          if (kind === 'format') {
            return h('svg', common, h('path', { d: 'M4 6h16M4 12h10M4 18h14' }))
          }
          if (kind === 'usage') {
            return h('svg', common, h('rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }), h('path', { d: 'M8 16v-5M12 16V8M16 16v-3' }))
          }
          if (kind === 'approval') {
            return h('svg', common, h('path', { d: 'M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z' }), h('path', { d: 'M9.5 12l2 2 3.5-4' }))
          }
          if (kind === 'integrations') {
            return h('svg', common, h('path', { d: 'M12 2v5M7 7h10v4a5 5 0 0 1-10 0V7zM12 16v6' }))
          }
          if (kind === 'logs') {
            return h('svg', common, h('path', { d: 'M6 3h9l4 4v14H6z' }), h('path', { d: 'M9 11h6M9 15h6' }))
          }
          if (kind === 'vault') {
            return h('svg', common,
              h('rect', { x: 4, y: 3, width: 16, height: 18, rx: 2 }),
              h('circle', { cx: 12, cy: 12, r: 3.4 }),
              h('path', { d: 'M12 8.6V6.5M12 15.5v2.1M8.6 12H6.5M15.4 12h2.1' }))
          }
          if (kind === 'system') {
            return h('svg', common,
              h('rect', { x: 3, y: 4, width: 18, height: 12, rx: 2 }),
              h('path', { d: 'M7 20h10M12 16v4M7 10h2l1.5-3 2.5 6 1.5-3H17' }))
          }
          return h('svg', common,
            h('circle', { cx: 12, cy: 12, r: 3 }),
            h('path', { d: 'M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 .9-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5.9H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z' }))
        }

        const FORMAT_PREVIEW_SAMPLE = [
          '> [!TIP] 现代 Agent 富媒体回复规范已生效，支持表格、提示框、Diff、折叠面板、图表与结构化卡片。',
          '',
          '| 模块 | 状态 | 说明 |',
          '| --- | --- | --- |',
          '| 扩展 Markdown | 已启用 | 表格 / Callouts / Diff / 折叠面板 |',
          '| 结构化卡片 | 已启用 | Metrics / Card / File / Artifact |',
          '',
          '```metrics',
          '{"title":"实时指标示例","items":[{"label":"吞吐","value":"128 req/s","delta":"+12%","tone":"ok"},{"label":"P95 延迟","value":"42ms","delta":"-8ms","tone":"ok"},{"label":"错误率","value":"0.02%","delta":"稳定","tone":"neutral"}]}',
          '```',
          '',
          '```diff',
          '- maxRounds = 16',
          '+ terminalState = "room_finish_task"',
          '```',
          '',
          '```mermaid',
          'flowchart LR',
          '  A[用户指令] --> B[多 Bot 并行处理]',
          '  B --> C[room_finish_task 验收完成]',
          '```',
          '',
          '<details><summary>展开查看折叠详情</summary>冗长的诊断日志或背景信息可收纳在折叠面板里，不干扰主回复阅读。</details>',
          '',
          '<artifact type="html" title="独立 HTML 预览卡"><div style="font-family:sans-serif;padding:12px;color:#0f172a"><strong>Artifact 预览</strong><p style="margin:4px 0 0;color:#475569">复杂代码、报告或 HTML 片段自动分流到独立卡片中。</p></div></artifact>',
        ].join('\n')

        function SystemMonitorPanel(props) {
          const t = useT()
          const initialCfg = (props.settings && props.settings.system) || {}
          const initialInfo = props.initialSystem || (props.screenGateway && props.screenGateway.host) || null
          const [info, setInfo] = useState(initialInfo)
          const [endpoints, setEndpoints] = useState(null)
          const [live, setLive] = useState(true)
          const [busy, setBusy] = useState(false)
          const [notice, setNotice] = useState('')
          const [error, setError] = useState('')

          const [gatewayUrl, setGatewayUrl] = useState(initialCfg.gatewayUrl || '')
          const [adminToken, setAdminToken] = useState(initialCfg.adminToken || '')
          const [diskPaths, setDiskPaths] = useState(Array.isArray(initialCfg.diskPaths) ? initialCfg.diskPaths.join(', ') : '/')
          const [refreshIntervalSec, setRefreshIntervalSec] = useState(String(initialCfg.refreshIntervalSec ?? 5))
          const [frameRate, setFrameRate] = useState(String([60, 30, 15].includes(Number(initialCfg.frameRate)) ? Number(initialCfg.frameRate) : 30))
          const [qualityMode, setQualityMode] = useState(['high', 'balanced', 'low'].includes(initialCfg.qualityMode) ? initialCfg.qualityMode : 'high')
          const [pushUrl, setPushUrl] = useState(initialCfg.pushUrl || '')
          const [pushIntervalSec, setPushIntervalSec] = useState(String(initialCfg.pushIntervalSec ?? 0))
          const [pushToken, setPushToken] = useState(initialCfg.pushToken || '')

          const fetchNow = async () => {
            setError('')
            try {
              const res = await props.onCommand('system.info', {})
              if (res && res.system) setInfo(res.system)
              if (res && res.config && res.config.endpoints) setEndpoints(res.config.endpoints)
            } catch (err) {
              setError(err && err.message ? err.message : String(err))
            }
          }

          useEffect(() => {
            void fetchNow()
            void props.onCommand('system.config.get', {})
              .then((res) => {
                const cfg = res && res.config
                if (cfg) {
                  setGatewayUrl(cfg.gatewayUrl || '')
                  setAdminToken(cfg.adminToken || '')
                  setDiskPaths(Array.isArray(cfg.diskPaths) ? cfg.diskPaths.join(', ') : '/')
                  setRefreshIntervalSec(String(cfg.refreshIntervalSec ?? 5))
                  setFrameRate(String([60, 30, 15].includes(Number(cfg.frameRate)) ? Number(cfg.frameRate) : 30))
                  setQualityMode(['high', 'balanced', 'low'].includes(cfg.qualityMode) ? cfg.qualityMode : 'high')
                  setPushUrl(cfg.pushUrl || '')
                  setPushIntervalSec(String(cfg.pushIntervalSec ?? 0))
                  setPushToken(cfg.pushToken || '')
                  if (cfg.endpoints) setEndpoints(cfg.endpoints)
                }
              })
              .catch(() => {})
          }, [])

          useEffect(() => {
            if (!live) return undefined
            const sec = Math.max(1, Math.min(60, Number(refreshIntervalSec) || 5))
            let cancelled = false
            let es = null
            let pollTimer = null
            let watchdog = null
            let receivedAny = false

            const startPolling = () => {
              if (cancelled || pollTimer) return
              if (es) {
                try { es.close() } catch (_e) { /* ignore */ }
                es = null
              }
              if (watchdog) {
                window.clearTimeout(watchdog)
                watchdog = null
              }
              void fetchNow()
              pollTimer = window.setInterval(() => { void fetchNow() }, sec * 1000)
            }

            if (typeof window.EventSource === 'function') {
              es = new window.EventSource(botmodeApi(`system/stream?interval=${encodeURIComponent(String(sec))}`), { withCredentials: true })
              watchdog = window.setTimeout(() => {
                if (!cancelled && !receivedAny) startPolling()
              }, Math.max(4000, sec * 1000 + 2500))
              es.onmessage = (ev) => {
                if (cancelled || !ev.data) return
                try {
                  const pkt = JSON.parse(ev.data)
                  if (pkt && (pkt.cpu || pkt.memory || pkt.disk || pkt.uptime)) {
                    receivedAny = true
                    if (watchdog) {
                      window.clearTimeout(watchdog)
                      watchdog = null
                    }
                    setInfo(prev => ({ ...(prev || {}), ...pkt, available: true }))
                  }
                } catch (_e) { /* ignore */ }
              }
              es.onerror = () => {
                if (!cancelled) startPolling()
              }
            } else {
              startPolling()
            }

            return () => {
              cancelled = true
              if (es) {
                try { es.close() } catch (_e) { /* ignore */ }
                es = null
              }
              if (watchdog) {
                window.clearTimeout(watchdog)
                watchdog = null
              }
              if (pollTimer) {
                window.clearInterval(pollTimer)
                pollTimer = null
              }
            }
          }, [live, refreshIntervalSec])

          const saveConfig = async () => {
            setBusy(true)
            setError('')
            setNotice('')
            try {
              const res = await props.onCommand('system.config.save', {
                config: {
                  gatewayUrl: gatewayUrl.trim(),
                  adminToken: adminToken.trim(),
                  diskPaths: diskPaths.split(/[,\n]/).map(s => s.trim()).filter(Boolean),
                  refreshIntervalSec: Number(refreshIntervalSec) || 5,
                  frameRate: Number(frameRate) || 30,
                  qualityMode,
                  pushUrl: pushUrl.trim(),
                  pushIntervalSec: Number(pushIntervalSec) || 0,
                  pushToken: pushToken.trim(),
                },
              })
              if (res && res.config && res.config.endpoints) setEndpoints(res.config.endpoints)
              setNotice(res && res.gatewaySynced
                ? t('settings.saved')
                : `${t('settings.saved')}${res && res.gatewayError ? ` (${res.gatewayError})` : ''}`)
              await fetchNow()
            } catch (err) {
              setError(err && err.message ? err.message : String(err))
            } finally {
              setBusy(false)
            }
          }

          const triggerPush = async () => {
            setBusy(true)
            setError('')
            setNotice('')
            try {
              const res = await props.onCommand('system.push', {
                url: pushUrl.trim() || undefined,
                token: pushToken.trim() || undefined,
              })
              if (res && res.ok) {
                setNotice(`${t('system.pushOk')} (HTTP ${res.status_code}, ${res.latency_ms}ms)`)
              } else {
                setError((res && res.error) || 'Push failed')
              }
            } catch (err) {
              setError(err && err.message ? err.message : String(err))
            } finally {
              setBusy(false)
            }
          }

          const cpu = info && info.cpu
          const mem = info && info.memory
          const disk = info && info.disk
          const up = info && info.uptime
          const fallbackMemTotal = mem && mem.total_mb != null ? mem.total_mb : (info && info.limit_mb != null ? info.limit_mb : null)
          const fallbackMemAvail = mem && mem.available_mb != null ? mem.available_mb : (info && info.available_mb != null ? info.available_mb : null)
          const fallbackMemUsed = mem && mem.used_mb != null
            ? mem.used_mb
            : (fallbackMemTotal != null && fallbackMemAvail != null ? Math.max(0, fallbackMemTotal - fallbackMemAvail) : null)
          const memPct = mem && mem.usage_percent != null
            ? mem.usage_percent
            : (fallbackMemTotal != null && fallbackMemTotal > 0 && fallbackMemUsed != null
              ? Math.round((fallbackMemUsed / fallbackMemTotal) * 1000) / 10
              : null)
          const gwOnline = Boolean(info && info.available !== false && info.gatewayAvailable !== false && (cpu || mem || disk || up || fallbackMemAvail != null))
          const isFallback = Boolean(info && (info.degraded || info.source === 'host-fallback'))
          const cgroupDisabled = info && info.cgroup === false

          const metricBar = (pct) => {
            const num = Number(pct)
            if (!Number.isFinite(num)) return null
            const clamped = Math.max(0, Math.min(100, num))
            return h('div', { className: 'bm-sys-bar' },
              h('div', {
                className: 'bm-sys-bar-fill',
                'data-warn': clamped >= 75 && clamped < 90,
                'data-crit': clamped >= 90,
                style: { width: `${clamped}%` },
              }))
          }

          return h('div', { className: 'bm-set-panel' },
            error ? h('div', { className: 'bm-error' }, error) : null,
            notice ? h('div', { className: 'bm-ok' }, notice) : null,
            h('section', { className: 'bm-form' },
              h('div', { className: 'bm-block-head' },
                h('h2', null, t('system.title')),
                h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
                  h('span', { className: 'bm-act-chip' }, `${t('system.gatewayStatus')}: ${gwOnline ? t('system.online') : (isFallback ? t('system.fallbackMode') : t('system.offline'))}`),
                  cgroupDisabled ? h('span', { className: 'bm-act-chip' }, t('system.cgroupOff')) : null,
                  h('button', {
                    type: 'button', className: 'bm-btn small',
                    onClick: () => setLive(v => !v),
                  }, live ? t('system.liveOn') : t('system.liveOff')),
                  h('button', {
                    type: 'button', className: 'bm-btn small',
                    onClick: () => { void fetchNow() },
                  }, t('system.refresh')))),
              h('p', { className: 'bm-form-hint' }, t('system.hint')),
              info && (info.hostname || info.platform || info.gatewayError)
                ? h('div', { className: 'bm-host-mini-meta', style: { marginBottom: '2px' } },
                  info.hostname ? h('span', { className: 'bm-act-chip' }, `${t('system.hostname')}: ${info.hostname}`) : null,
                  info.os && info.arch ? h('span', { className: 'bm-act-chip' }, `${info.os} ${info.arch}${info.kernel ? ` (${info.kernel})` : ''}`) : (info.platform ? h('span', { className: 'bm-act-chip' }, info.platform) : null),
                  info.gatewayError ? h('span', { className: 'bm-act-chip', style: { color: '#f59e0b' } }, info.gatewayError) : null)
                : null,
              h('div', { className: 'bm-sys-grid' },
                h('div', { className: 'bm-sys-card' },
                  h('span', { className: 'bm-sys-card-label' }, t('system.cpu')),
                  h('strong', { className: 'bm-sys-card-val' }, cpu && cpu.usage_percent != null ? `${cpu.usage_percent}%` : '—'),
                  metricBar(cpu && cpu.usage_percent),
                  h('span', { className: 'bm-sys-card-sub' }, cpu
                    ? `${t('system.cores')}: ${cpu.cores}${cpu.load_avg ? ` · ${t('system.load')}: ${cpu.load_avg['1m']} / ${cpu.load_avg['5m']} / ${cpu.load_avg['15m']}` : ''}`
                    : '—')),
                h('div', { className: 'bm-sys-card' },
                  h('span', { className: 'bm-sys-card-label' }, t('system.memory')),
                  h('strong', { className: 'bm-sys-card-val' }, memPct != null ? `${memPct}%` : '—'),
                  metricBar(memPct),
                  h('span', { className: 'bm-sys-card-sub' }, fallbackMemTotal != null
                    ? `${fallbackMemUsed ?? '—'} / ${fallbackMemTotal} MB (${t('system.available')} ${fallbackMemAvail ?? '—'} MB)`
                    : (fallbackMemAvail != null ? `${t('system.available')} ${fallbackMemAvail} MB` : '—'))),
                h('div', { className: 'bm-sys-card' },
                  h('span', { className: 'bm-sys-card-label' }, `${t('system.disk')}${disk && disk.path ? ` (${disk.path})` : ''}`),
                  h('strong', { className: 'bm-sys-card-val' }, disk && disk.usage_percent != null ? `${disk.usage_percent}%` : '—'),
                  metricBar(disk && disk.usage_percent),
                  h('span', { className: 'bm-sys-card-sub' }, disk && disk.total_gb != null
                    ? `${disk.used_gb} / ${disk.total_gb} GB (${t('system.free')} ${disk.free_gb} GB)`
                    : '—')),
                h('div', { className: 'bm-sys-card' },
                  h('span', { className: 'bm-sys-card-label' }, t('system.uptime')),
                  h('strong', { className: 'bm-sys-card-val', style: { fontSize: '16px' } }, up && up.formatted ? up.formatted : '—'),
                  h('span', { className: 'bm-sys-card-sub' }, up && up.boot_time
                    ? `${t('system.bootTime')}: ${up.boot_time.replace('T', ' ').slice(0, 19)} UTC`
                    : (info && info.hostname ? info.hostname : '—')))),
              disk && Array.isArray(disk.mounts) && disk.mounts.length > 1
                ? h('div', { className: 'bm-table-wrap', style: { margin: '8px 0 0' } },
                  h('table', { className: 'bm-table' },
                    h('thead', null, h('tr', null,
                      h('th', null, t('system.mountsTitle')),
                      h('th', null, 'Used / Total'),
                      h('th', null, 'Free'),
                      h('th', null, '%'))),
                    h('tbody', null, disk.mounts.map(m => h('tr', { key: m.path },
                      h('td', null, m.path),
                      h('td', null, m.ok ? `${m.used_gb} / ${m.total_gb} GB` : (m.error || 'N/A')),
                      h('td', null, m.ok ? `${m.free_gb} GB` : '—'),
                      h('td', null, m.ok ? `${m.usage_percent}%` : '—'))))))
                : null),
            h('section', { className: 'bm-form' },
              h('h2', null, t('system.configTitle')),
              h('div', { className: 'bm-row' },
                h('label', { className: 'bm-label' }, t('system.gatewayUrl'),
                  h('input', {
                    className: 'bm-input', value: gatewayUrl,
                    placeholder: t('system.gatewayUrlPlaceholder'),
                    onChange: e => setGatewayUrl(e.target.value),
                  })),
                h('label', { className: 'bm-label' }, t('system.adminToken'),
                  h('input', {
                    className: 'bm-input', type: 'password', value: adminToken,
                    placeholder: t('system.adminTokenPlaceholder'),
                    onChange: e => setAdminToken(e.target.value),
                  }))),
              h('div', { className: 'bm-row' },
                h('label', { className: 'bm-label' }, t('system.diskPaths'),
                  h('input', {
                    className: 'bm-input', value: diskPaths,
                    placeholder: t('system.diskPathsPlaceholder'),
                    onChange: e => setDiskPaths(e.target.value),
                  })),
                h('label', { className: 'bm-label' }, t('system.refreshInterval'),
                  h('input', {
                    className: 'bm-input', type: 'number', min: 1, max: 60, value: refreshIntervalSec,
                    onChange: e => setRefreshIntervalSec(e.target.value),
                  })),
                h('label', { className: 'bm-label' }, t('system.frameRate'),
                  h('select', {
                    className: 'bm-input', value: frameRate,
                    onChange: e => setFrameRate(e.target.value),
                  }, [60, 30, 15].map(fps => h('option', { key: fps, value: String(fps) }, `${fps} fps`))),
                  h('span', { className: 'bm-form-hint', style: { display: 'block', marginTop: '2px' } }, t('system.frameRateHint'))),
                h('label', { className: 'bm-label' }, t('system.quality'),
                  h('select', {
                    className: 'bm-input', value: qualityMode,
                    onChange: e => setQualityMode(e.target.value),
                  }, [
                    ['high', t('system.qualityHigh')],
                    ['balanced', t('system.qualityBalanced')],
                    ['low', t('system.qualityLow')],
                  ].map(([value, label]) => h('option', { key: value, value }, label))),
                  h('span', { className: 'bm-form-hint', style: { display: 'block', marginTop: '2px' } }, t('system.qualityHint')))),
              h('div', { className: 'bm-row' },
                h('label', { className: 'bm-label' }, t('system.pushUrl'),
                  h('input', {
                    className: 'bm-input', value: pushUrl,
                    placeholder: t('system.pushUrlPlaceholder'),
                    onChange: e => setPushUrl(e.target.value),
                  })),
                h('label', { className: 'bm-label' }, t('system.pushInterval'),
                  h('input', {
                    className: 'bm-input', type: 'number', min: 0, max: 86400, value: pushIntervalSec,
                    onChange: e => setPushIntervalSec(e.target.value),
                  }))),
              h('label', { className: 'bm-label' }, t('system.pushToken'),
                h('input', {
                  className: 'bm-input', type: 'password', value: pushToken,
                  onChange: e => setPushToken(e.target.value),
                })),
              h('div', { className: 'bm-form-actions' },
                h('button', {
                  type: 'button', className: 'bm-btn primary', disabled: busy,
                  onClick: () => { void saveConfig() },
                }, t('system.saveConfig')),
                h('button', {
                  type: 'button', className: 'bm-btn', disabled: busy || !pushUrl.trim(),
                  onClick: () => { void triggerPush() },
                }, t('system.testPush')))),
            endpoints
              ? h('section', { className: 'bm-form' },
                h('h2', null, t('system.endpointsTitle')),
                h('div', { className: 'bm-table-wrap', style: { margin: 0 } },
                  h('table', { className: 'bm-table' },
                    h('tbody', null,
                      h('tr', null, h('th', null, 'Plugin Info (GET)'), h('td', null, h('code', null, endpoints.hostInfo))),
                      endpoints.hostAlias ? h('tr', null, h('th', null, 'Plugin Host Alias (GET)'), h('td', null, h('code', null, endpoints.hostAlias))) : null,
                      h('tr', null, h('th', null, 'Plugin Config (GET/PUT)'), h('td', null, h('code', null, endpoints.hostConfig))),
                      h('tr', null, h('th', null, 'Plugin SSE Stream (GET)'), h('td', null, h('code', null, endpoints.hostStream))),
                      h('tr', null, h('th', null, 'Plugin Push (POST)'), h('td', null, h('code', null, endpoints.hostPush))),
                      h('tr', null, h('th', null, 'Gateway Info (GET)'), h('td', null, h('code', null, endpoints.gatewayInfo))),
                      endpoints.gatewayAlias ? h('tr', null, h('th', null, 'Gateway Host Alias (GET)'), h('td', null, h('code', null, endpoints.gatewayAlias))) : null,
                      h('tr', null, h('th', null, 'Gateway Config (GET/PUT)'), h('td', null, h('code', null, endpoints.gatewayConfig))),
                      h('tr', null, h('th', null, 'Gateway Stream (GET)'), h('td', null, h('code', null, endpoints.gatewayStream)))))))
              : null)
        }

        function SettingsView(props) {
          const t = useT()
          const bots = props.bots || []
          const rooms = props.rooms || []
          const routines = props.routines || []
          const sections = props.sections || []
          const allTools = props.tools || []
          const artifacts = props.artifacts || []
          const mcpInfo = props.mcp || { configPath: '', servers: [], botServers: [], normalServers: [] }
          const webhooksList = props.webhooks || []
          const notificationLogs = props.notificationLogs || []
          const usage = props.usage || { totalTokens: 0, totalRoomMessages: 0, byRoom: [] }
          const runtimeInfo = props.runtime || {}
          const appSettings = props.settings || {
            responseFormat: { enabled: true, extendedMarkdown: true, diagramsAndMath: true, artifacts: true, structuredCards: true, multimodal: true },
            groupChat: { defaultTokenLimit: 0, defaultIdleRoundLimit: 5, enableSoftLock: true, enableErrorProbe: true, autoProgressReview: true, showActivityStrip: false },
            governance: { requireApprovalForBotCrud: true, defaultDailyTokenLimit: 0, protectExternalWrites: false },
            notifications: { enabled: false, desktopNotifications: true, webhookUrl: '', format: 'generic', secret: '', onApproval: true, onScreenHelp: true, onRoomComplete: true, onBudgetExceeded: true, onRoutineError: true, onRoutineComplete: true },
          }

          const [botId, setBotId] = useState(props.initialBotId || (bots[0] && bots[0].id) || '')
          const [moduleKey, setModuleKey] = useState(props.initialModule || 'soul')
          const [advOpen, setAdvOpen] = useState(true)
          const [busy, setBusy] = useState(false)
          const [notice, setNotice] = useState('')
          const [error, setError] = useState('')

          const bot = bots.find(item => item.id === botId) || bots[0] || null

          // Bot-level editable state
          const [botName, setBotName] = useState(bot ? bot.name : '')
          const [botRole, setBotRole] = useState(bot ? (bot.role || '') : '')
          const [botInstructions, setBotInstructions] = useState(bot ? (bot.instructions || '') : '')
          const [botColor, setBotColor] = useState(bot ? (bot.color || COLORS[0]) : COLORS[0])
          const [botAvatar, setBotAvatar] = useState(bot && bot.avatar ? { ...bot.avatar } : defaultClientAvatar(bot ? bot.color : COLORS[0]))
          const [botSectionId, setBotSectionId] = useState(bot ? (bot.sectionId || 'general') : 'general')
          const [botApproval, setBotApproval] = useState(bot ? (bot.approvalPolicy || 'ask') : 'ask')
          const [botPermRole, setBotPermRole] = useState(bot ? (bot.permissionRole || 'worker') : 'worker')
          const [botDailyLimit, setBotDailyLimit] = useState(bot ? (Number(bot.dailyTokenLimit) || 0) : 0)
          const [botToolsAllow, setBotToolsAllow] = useState(bot && bot.tools ? (bot.tools.allow || []).join(', ') : '')
          const [botToolsDeny, setBotToolsDeny] = useState(bot && bot.tools ? (bot.tools.deny || []).join(', ') : '')
          const [botModel, setBotModel] = useState(bot && bot.model ? { ...bot.model } : { ...EMPTY_MODEL })
          const [modelQuery, setModelQuery] = useState('')
          const [modelProviderFilter, setModelProviderFilter] = useState('')
          const [soulMd, setSoulMd] = useState('')
          const [memoryMd, setMemoryMd] = useState('')
          const [rawMemory, setRawMemory] = useState(false)
          const [logs, setLogs] = useState([])

          // Modular Global Settings state
          const [rf, setRf] = useState(appSettings.responseFormat)
          const [gc, setGc] = useState(appSettings.groupChat)
          const [gov, setGov] = useState(appSettings.governance || { requireApprovalForBotCrud: true, defaultDailyTokenLimit: 0, protectExternalWrites: false })
          const [notif, setNotif] = useState(appSettings.notifications || { enabled: false, desktopNotifications: true, webhookUrl: '', format: 'generic', secret: '', onApproval: true, onScreenHelp: true, onRoomComplete: true, onBudgetExceeded: true, onRoutineError: true, onRoutineComplete: true })

          // MCP form state
          const [mcpForm, setMcpForm] = useState({ name: '', transport: 'stdio', command: '', argsText: '', url: '', envText: '', disabled: false })
          const [mcpProbe, setMcpProbe] = useState('')

          // Custom Skill editor state
          const [skillForm, setSkillForm] = useState({
            name: '',
            scope: 'shared',
            content: '---\nname: my-custom-skill\ndescription: Concise summary of when and how to use this skill.\n---\n\n# My Custom Skill\n\n1. Step one...\n',
          })

          // Inbound Webhook form state
          const [hookForm, setHookForm] = useState({
            name: '',
            targetKind: 'bot',
            targetId: (bots[0] && bots[0].id) || '',
            promptTemplate: '[Webhook {{name}} · {{event}}]\n{{payload}}',
          })

          useEffect(() => {
            // 设置始终聚焦当前 Bot：外部（标签/折叠栏）切换 Bot 时同步内部选中项。
            if (props.initialBotId && props.initialBotId !== botId) setBotId(props.initialBotId)
          }, [props.initialBotId])

          useEffect(() => {
            if (!bot) return
            setBotName(bot.name || '')
            setBotRole(bot.role || '')
            setBotInstructions(bot.instructions || '')
            setBotColor(bot.color || COLORS[0])
            setBotAvatar(bot.avatar ? { ...bot.avatar } : defaultClientAvatar(bot.color || COLORS[0]))
            setBotSectionId(bot.sectionId || 'general')
            setBotApproval(bot.approvalPolicy || 'ask')
            setBotPermRole(bot.permissionRole || 'worker')
            setBotDailyLimit(Number(bot.dailyTokenLimit) || 0)
            setBotToolsAllow((bot.tools && bot.tools.allow ? bot.tools.allow : []).join(', '))
            setBotToolsDeny((bot.tools && bot.tools.deny ? bot.tools.deny : []).join(', '))
            setBotModel(bot.model ? { ...bot.model } : { ...EMPTY_MODEL })
            void props.onCommand('bot.files.read', { botId: bot.id })
              .then((res) => {
                if (res) {
                  setSoulMd(res.soul || '')
                  setMemoryMd(res.memoryMd || '')
                }
              })
              .catch(() => {})
          }, [bot && bot.id])

          useEffect(() => {
            setRf(appSettings.responseFormat)
            setGc(appSettings.groupChat)
            if (appSettings.governance) setGov(appSettings.governance)
            if (appSettings.notifications) setNotif(appSettings.notifications)
          }, [appSettings])

          const loadLogs = async () => {
            try {
              const res = await props.onCommand('logs.read', { limit: 80 })
              setLogs((res && res.entries) || [])
            } catch (_err) { /* ignore */ }
          }

          useEffect(() => {
            if (moduleKey === 'logs') void loadLogs()
          }, [moduleKey])

          const runSave = async (fn) => {
            setBusy(true)
            setError('')
            setNotice('')
            try {
              await fn()
              setNotice(t('settings.saved'))
              window.setTimeout(() => setNotice(''), 2000)
            } catch (failure) {
              setError(failure && failure.message ? failure.message : String(failure))
            } finally {
              setBusy(false)
            }
          }

          const saveBotPatch = async (extraDraft = {}, filesPatch = null) => {
            if (!bot) return
            const splitList = (raw) => String(raw || '').split(/[,\n]/).map(s => s.trim()).filter(Boolean)
            await props.onCommand('bot.save', {
              botId: bot.id,
              draft: {
                name: botName.trim() || bot.name,
                role: botRole.trim(),
                instructions: botInstructions,
                color: (botAvatar && botAvatar.color) || botColor,
                avatar: botAvatar,
                sectionId: botSectionId,
                approvalPolicy: botApproval,
                permissionRole: botPermRole,
                dailyTokenLimit: Number(botDailyLimit) || 0,
                model: botModel,
                tools: { allow: splitList(botToolsAllow), deny: splitList(botToolsDeny) },
                ...extraDraft,
              },
            })
            if (filesPatch) {
              await props.onCommand('bot.files.save', { botId: bot.id, ...filesPatch })
            }
          }

          const catalog = props.models && props.models.catalog
          const activeModelLabel = bot
            ? (modelLabelOf(catalog, effectiveModelOf(catalog, bot.model))
              || (bot.model && bot.model.model)
              || t('model.default'))
            : '—'
          const botRoutines = bot ? routines.filter(r => r.botId === bot.id) : []
          const toolCountLabel = bot && bot.tools && bot.tools.allow && bot.tools.allow.length > 0
            ? String(bot.tools.allow.length)
            : (allTools.length > 0 ? String(allTools.length) : t('settings.allTools'))
          const memLabel = props.memory ? props.memory.provider : 'memory_tencentdb'

          const navRow = (key, icon, label, valueText) => h('button', {
            key,
            type: 'button',
            className: 'bm-set-row',
            'data-active': moduleKey === key,
            onClick: () => { setModuleKey(key); setError(''); setNotice('') },
          },
            h('span', { className: 'bm-set-icon' }, h(SettingsIcon, { kind: icon })),
            h('span', { className: 'bm-set-row-label' }, label),
            valueText !== undefined && valueText !== '' ? h('span', { className: 'bm-set-row-val' }, valueText) : null,
            h('span', { className: 'bm-set-chev' }, '›'))

          const providers = (catalog && catalog.groups) || []
          const selectedProvider = providers.find(g => g.id === botModel.provider)
          const selectedModelEntry = modelEntryOf(catalog, botModel)

          const renderModuleBody = () => {
            if (moduleKey === 'homeFiles') {
              return h('div', { className: 'bm-set-panel' }, h(HomeFilesPanel))
            }
            if (moduleKey === 'memory') {
              return h('div', { className: 'bm-set-panel' },
                h(MemoryHubPanel, { memory: props.memory, bots, onCommand: props.onCommand }),
                bot
                  ? h('section', { className: 'bm-form' },
                    h('header', { className: 'bm-mem-head' },
                      h('div', null,
                        h('div', { className: 'bm-eyebrow' }, t('settings.groupAgent')),
                        h('h2', null, `${bot.name} · ${t('settings.memoryMdTitle')}`)),
                      h('button', {
                        type: 'button', className: 'bm-btn small',
                        onClick: () => setRawMemory(v => !v),
                      }, rawMemory ? t('memory.viewGraph') : t('memory.editRaw'))),
                    rawMemory
                      ? h('div', null,
                        h('textarea', {
                          className: 'bm-area', rows: 16, value: memoryMd,
                          onChange: e => setMemoryMd(e.target.value),
                        }),
                        h('div', { className: 'bm-form-actions' },
                          h('button', {
                            type: 'button', className: 'bm-btn primary', disabled: busy,
                            onClick: () => runSave(() => props.onCommand('bot.files.save', { botId: bot.id, memoryMd })),
                          }, t('settings.save'))))
                      : h(MemoryGraph, { text: memoryMd, label: bot.name }))
                  : null)
            }

            if (moduleKey === 'format') {
              const toggleRf = (key) => {
                const next = { ...rf, [key]: !rf[key] }
                setRf(next)
                void runSave(() => props.onCommand('settings.save', { responseFormat: next }))
              }
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, t('settings.format')),
                  h('p', { className: 'bm-form-hint' }, t('settings.formatDesc')),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.fmtEnable')),
                    h('input', { type: 'checkbox', checked: rf.enabled !== false, onChange: () => toggleRf('enabled') })),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.fmtExtMd')),
                    h('input', { type: 'checkbox', checked: rf.extendedMarkdown !== false, onChange: () => toggleRf('extendedMarkdown') })),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.fmtDiagrams')),
                    h('input', { type: 'checkbox', checked: rf.diagramsAndMath !== false, onChange: () => toggleRf('diagramsAndMath') })),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.fmtArtifacts')),
                    h('input', { type: 'checkbox', checked: rf.artifacts !== false, onChange: () => toggleRf('artifacts') })),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.fmtCards')),
                    h('input', { type: 'checkbox', checked: rf.structuredCards !== false, onChange: () => toggleRf('structuredCards') })),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.fmtMultimodal')),
                    h('input', { type: 'checkbox', checked: rf.multimodal !== false, onChange: () => toggleRf('multimodal') }))),
                h('section', { className: 'bm-form' },
                  h('h2', null, t('settings.fmtPreview')),
                  h(MarkdownText, { text: FORMAT_PREVIEW_SAMPLE, formatOptions: rf })))
            }

            if (moduleKey === 'rooms') {
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, t('settings.rooms')),
                  h('div', { className: 'bm-row' },
                    h('label', { className: 'bm-label' }, t('settings.gcTokenLimit'),
                      h('input', {
                        type: 'number', min: 0, step: 50000, className: 'bm-input',
                        value: gc.defaultTokenLimit ?? 0,
                        onChange: e => setGc({ ...gc, defaultTokenLimit: Number(e.target.value) || 0 }),
                      })),
                    h('label', { className: 'bm-label' }, t('settings.gcIdleLimit'),
                      h('input', {
                        type: 'number', min: 1, max: 100, className: 'bm-input',
                        value: gc.defaultIdleRoundLimit ?? 5,
                        onChange: e => setGc({ ...gc, defaultIdleRoundLimit: Number(e.target.value) || 5 }),
                      }))),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.gcSoftLock')),
                    h('input', { type: 'checkbox', checked: gc.enableSoftLock !== false, onChange: e => setGc({ ...gc, enableSoftLock: e.target.checked }) })),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.gcErrorProbe')),
                    h('input', { type: 'checkbox', checked: gc.enableErrorProbe !== false, onChange: e => setGc({ ...gc, enableErrorProbe: e.target.checked }) })),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.gcAutoReview')),
                    h('input', { type: 'checkbox', checked: gc.autoProgressReview !== false, onChange: e => setGc({ ...gc, autoProgressReview: e.target.checked }) })),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.gcActivityStrip')),
                    h('input', { type: 'checkbox', checked: gc.showActivityStrip === true, onChange: e => setGc({ ...gc, showActivityStrip: e.target.checked }) })),
                  h('div', { className: 'bm-form-actions' },
                    h('button', {
                      type: 'button', className: 'bm-btn primary', disabled: busy,
                      onClick: () => runSave(() => props.onCommand('settings.save', { groupChat: gc })),
                    }, t('settings.save')))),
                rooms.length > 0
                  ? h('section', { className: 'bm-form' },
                    h('h2', null, `${t('pane.groups')} (${rooms.length})`),
                    rooms.map(r => h('div', { key: r.id, className: 'bm-routine' },
                      h('div', { className: 'bm-routine-text' },
                        h('span', { className: 'bm-routine-name' }, r.name),
                        h('span', { className: 'bm-routine-meta' }, `${r.mode} · ${r.status}${r.workDir ? ` · ${r.workDir}` : ''}`)),
                      h('button', { type: 'button', className: 'bm-btn small', onClick: () => props.onEditGroup(r) }, t('card.edit')))))
                  : null)
            }

            if (moduleKey === 'artifacts') {
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, `${t('settings.artifacts')} (${artifacts.length})`),
                  artifacts.length === 0
                    ? h('p', { className: 'bm-muted' }, t('settings.artifactsEmpty'))
                    : artifacts.map(item => {
                      const dlUrl = item.downloadUrl
                        || botmodeApi(`artifacts/download?id=${encodeURIComponent(item.artifactId || item.id)}${item.botId ? `&botId=${encodeURIComponent(item.botId)}` : ''}`)
                      return h('div', { key: item.id, className: 'bm-routine' },
                        h('div', { className: 'bm-routine-text' },
                          h('span', { className: 'bm-routine-name' }, `${item.title} [${item.type}]`),
                          h('span', { className: 'bm-routine-meta' }, `${item.roomName || ''}${item.botName ? ` · @${item.botName}` : ''}${item.filename ? ` · ${item.filename}` : ''}`),
                          item.preview ? h('span', { className: 'bm-routine-prompt' }, item.preview) : null),
                        h('a', {
                          className: 'bm-btn small',
                          href: dlUrl,
                          download: item.filename || '',
                          style: { textDecoration: 'none', flex: 'none' },
                        }, t('rich.download')))
                    })))
            }

            if (moduleKey === 'usage') {
              // 优先使用 Host 提供的按天历史（byBotDaily）；若 Host 尚未重载，
              // 则用 bots[].tokenUsage 里的当天快照在本地兜底，刷新即可见。
              // 图表数据优先用 Host 的按天历史，Bot 元信息（名称/颜色/模型）以
              // 完整 bots prop 为准——旧 Host 的 usage.bots 不带 model。
              const modelOf = (b) => ({ id: b.id, name: b.name || b.id, color: b.color || '', model: b.model || null })
              const chartBots = bots.length
                ? bots.map(modelOf)
                : (usage.bots || []).map(modelOf)
              const chartRows = (() => {
                const fromHost = usage.byBotDaily
                if (Array.isArray(fromHost) && fromHost.length) {
                  if (Array.isArray(usage.bots) && usage.bots.length) return fromHost
                }
                const merged = new Map()
                for (const b of bots) {
                  const u = b.tokenUsage
                  const entries = (Array.isArray(u?.history) && u.history.length)
                    ? u.history
                    : (u && u.day ? [{ day: u.day, tokens: Number(u.tokens) || 0 }] : [])
                  for (const row of entries) {
                    if (!row || typeof row.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.day)) continue
                    let entry = merged.get(row.day)
                    if (!entry) { entry = { day: row.day }; merged.set(row.day, entry) }
                    entry[b.id] = (entry[b.id] || 0) + (Number(row.tokens) || 0)
                  }
                }
                return [...merged.values()].sort((a, b) => a.day.localeCompare(b.day)).slice(-30)
              })()
              const todayKey = (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })()
              const todayTotal = (typeof usage.todayTokens === 'number')
                ? usage.todayTokens
                : bots.reduce((s, b) => s + (b.tokenUsage && b.tokenUsage.day === todayKey ? (Number(b.tokenUsage.tokens) || 0) : 0), 0)
              return h('div', { className: 'bm-set-panel' },
                h(MetricsCard, {
                  data: {
                    title: t('settings.usage'),
                    items: [
                      { label: t('usage.todayTokens'), value: `${Math.round(todayTotal / 100) / 10}k`, tone: 'ok' },
                      { label: t('pane.bots'), value: String(usage.botCount ?? bots.length) },
                      { label: t('pane.groups'), value: String(usage.roomCount ?? rooms.length) },
                      { label: t('settings.routines'), value: String(usage.routineCount ?? routines.length) },
                    ],
                  },
                }),
                h(TokenUsageChart, { rows: chartRows, bots: chartBots, catalog: props.models && props.models.catalog }),
                (usage.byRoom || []).length > 0
                  ? h('section', { className: 'bm-form' },
                    h('h2', null, t('pane.groups')),
                    h('div', { className: 'bm-table-wrap', style: { margin: 0 } },
                      h('table', { className: 'bm-table' },
                        h('thead', null, h('tr', null,
                          h('th', null, t('group.name')),
                          h('th', null, 'Status'),
                          h('th', null, 'Msgs'),
                          h('th', null, 'Tokens'))),
                        h('tbody', null, usage.byRoom.map(r => h('tr', { key: r.roomId },
                          h('td', null, r.name),
                          h('td', null, r.status),
                          h('td', null, String(r.messages)),
                          h('td', null, `${Math.round((r.tokensUsed || 0) / 100) / 10}k${r.tokenLimit > 0 ? ` / ${Math.round(r.tokenLimit / 1000)}k` : ''}`)))))))
                  : null)
            }

            if (moduleKey === 'system') {
              return h(SystemMonitorPanel, {
                settings: appSettings,
                screenGateway: props.screenGateway,
                initialSystem: props.systemInfo,
                onCommand: props.onCommand,
              })
            }

            if (moduleKey === 'vault') {
              return h(VaultPanel, {})
            }

            if (moduleKey === 'mcp') {
              const botServers = Array.isArray(mcpInfo.botServers) ? mcpInfo.botServers : []
              const normalServers = Array.isArray(mcpInfo.normalServers) ? mcpInfo.normalServers : []
              const saveMcp = () => runSave(async () => {
                const name = String(mcpForm.name || '').trim()
                if (!name) throw new Error('MCP server name is required.')
                const cfg = { disabled: mcpForm.disabled === true }
                if (mcpForm.transport === 'streamable-http') {
                  cfg.type = 'streamable-http'
                  cfg.url = String(mcpForm.url || '').trim()
                } else {
                  cfg.command = String(mcpForm.command || '').trim()
                  cfg.args = String(mcpForm.argsText || '').trim()
                    ? String(mcpForm.argsText).trim().split(/\s+/)
                    : []
                  const envObj = {}
                  for (const line of String(mcpForm.envText || '').split('\n')) {
                    const idx = line.indexOf('=')
                    if (idx > 0) envObj[line.slice(0, idx).trim()] = line.slice(idx + 1).trim()
                  }
                  if (Object.keys(envObj).length > 0) cfg.env = envObj
                }
                await props.onCommand('mcp.save', { name, config: cfg })
                setMcpForm({ name: '', transport: 'stdio', command: '', argsText: '', url: '', envText: '', disabled: false })
              })
              const testMcp = async (srvName) => {
                setMcpProbe('')
                try {
                  const res = await props.onCommand('mcp.test', { name: srvName })
                  setMcpProbe(res && res.ok ? `✓ ${srvName}: ${res.detail || 'OK'}` : `✗ ${srvName}: ${(res && res.detail) || 'Failed'}`)
                } catch (err) {
                  setMcpProbe(`✗ ${srvName}: ${err && err.message ? err.message : String(err)}`)
                }
              }
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, `${t('settings.mcp')} (${botServers.length} Bot / ${normalServers.length} Shared)`),
                  h('p', { className: 'bm-form-hint' }, `${t('settings.mcpDesc')}${mcpInfo.configPath ? ` · ${mcpInfo.configPath}` : ''}`),
                  mcpProbe ? h('div', { className: mcpProbe.startsWith('✓') ? 'bm-ok' : 'bm-error' }, mcpProbe) : null,
                  botServers.length === 0
                    ? h('p', { className: 'bm-muted' }, 'No Bot-priority MCP servers configured yet.')
                    : botServers.map(srv => h('div', { key: srv.name, className: 'bm-routine' },
                      h('div', { className: 'bm-routine-text' },
                        h('span', { className: 'bm-routine-name' },
                          `${srv.name} [${srv.transport}]${srv.disabled ? ' (disabled)' : ''}${srv.overridesNormal ? ` · ★ ${t('settings.mcpOverride')}` : ''}`),
                        h('span', { className: 'bm-routine-meta' },
                          srv.url ? srv.url : `${srv.command} ${(srv.args || []).join(' ')}`)),
                      h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
                        h('button', { type: 'button', className: 'bm-btn small', disabled: busy, onClick: () => { void testMcp(srv.name) } }, t('settings.mcpTest')),
                        h('button', {
                          type: 'button', className: 'bm-btn small', disabled: busy,
                          onClick: () => runSave(() => props.onCommand('mcp.toggle', { name: srv.name, disabled: !srv.disabled })),
                        }, srv.disabled ? 'Enable' : 'Disable'),
                        h('button', {
                          type: 'button', className: 'bm-btn small',
                          onClick: () => setMcpForm({
                            name: srv.name,
                            transport: srv.transport === 'streamable-http' ? 'streamable-http' : 'stdio',
                            command: srv.command || '',
                            argsText: Array.isArray(srv.args) ? srv.args.join(' ') : '',
                            url: srv.url || '',
                            envText: '',
                            disabled: srv.disabled === true,
                          }),
                        }, t('card.edit')),
                        h('button', {
                          type: 'button', className: 'bm-btn small danger', disabled: busy,
                          onClick: () => runSave(() => props.onCommand('mcp.delete', { name: srv.name })),
                        }, '×')))),
                  normalServers.length > 0
                    ? h('div', { style: { marginTop: '10px' } },
                      h('p', { className: 'bm-form-hint' }, `Shared Normal-Mode MCP (${normalServers.length}):`),
                      h('div', { className: 'bm-picks' }, normalServers.map(s => h('span', { key: s.name, className: 'bm-act-chip' }, `${s.name} [shared · ${s.transport}]`))))
                    : null),
                h('section', { className: 'bm-form' },
                  h('h2', null, t('settings.mcpAdd')),
                  h('div', { className: 'bm-row' },
                    h('label', { className: 'bm-label' }, 'Name',
                      h('input', {
                        className: 'bm-input', placeholder: 'github / postgres / playwright',
                        value: mcpForm.name, onChange: e => setMcpForm({ ...mcpForm, name: e.target.value }),
                      })),
                    h('label', { className: 'bm-label' }, 'Transport',
                      h('select', {
                        className: 'bm-input', value: mcpForm.transport,
                        onChange: e => setMcpForm({ ...mcpForm, transport: e.target.value }),
                      },
                        h('option', { value: 'stdio' }, 'stdio (local command)'),
                        h('option', { value: 'streamable-http' }, 'streamable-http (remote URL)')))),
                  mcpForm.transport === 'streamable-http'
                    ? h('label', { className: 'bm-label' }, 'Endpoint URL',
                      h('input', {
                        className: 'bm-input', placeholder: 'https://mcp.example.com/sse',
                        value: mcpForm.url, onChange: e => setMcpForm({ ...mcpForm, url: e.target.value }),
                      }))
                    : h('div', null,
                      h('div', { className: 'bm-row' },
                        h('label', { className: 'bm-label' }, 'Command',
                          h('input', {
                            className: 'bm-input', placeholder: 'npx / uvx / node',
                            value: mcpForm.command, onChange: e => setMcpForm({ ...mcpForm, command: e.target.value }),
                          })),
                        h('label', { className: 'bm-label' }, 'Args (space separated)',
                          h('input', {
                            className: 'bm-input', placeholder: '-y @modelcontextprotocol/server-filesystem /path',
                            value: mcpForm.argsText, onChange: e => setMcpForm({ ...mcpForm, argsText: e.target.value }),
                          }))),
                      h('label', { className: 'bm-label' }, 'Env (KEY=VALUE per line, optional)',
                        h('textarea', {
                          className: 'bm-area', rows: 2, placeholder: 'GITHUB_TOKEN=ghp_xxx',
                          value: mcpForm.envText, onChange: e => setMcpForm({ ...mcpForm, envText: e.target.value }),
                        }))),
                  h('div', { className: 'bm-form-actions' },
                    h('button', { type: 'button', className: 'bm-btn primary', disabled: busy, onClick: saveMcp }, t('settings.save')))))
            }

            if (moduleKey === 'channels') {
              const origin = typeof window !== 'undefined' && window.location ? window.location.origin : ''
              const reqDesktopPerm = () => {
                if (typeof window !== 'undefined' && 'Notification' in window && window.Notification.requestPermission) {
                  void window.Notification.requestPermission()
                }
              }
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, t('settings.notifyTitle')),
                  h('p', { className: 'bm-form-hint' }, t('settings.channelsDesc')),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, 'Browser Desktop Notifications (approvals & screen takeover)'),
                    h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
                      h('button', { type: 'button', className: 'bm-btn small', onClick: reqDesktopPerm }, 'Allow'),
                      h('input', { type: 'checkbox', checked: notif.desktopNotifications !== false, onChange: e => setNotif({ ...notif, desktopNotifications: e.target.checked }) }))),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, 'Enable Outbound IM / Webhook Push'),
                    h('input', { type: 'checkbox', checked: notif.enabled === true, onChange: e => setNotif({ ...notif, enabled: e.target.checked }) })),
                  h('div', { className: 'bm-row' },
                    h('label', { className: 'bm-label' }, 'Format',
                      h('select', {
                        className: 'bm-input', value: notif.webhookFormat || notif.format || 'generic',
                        onChange: e => setNotif({ ...notif, webhookFormat: e.target.value }),
                      },
                        h('option', { value: 'generic' }, 'Generic JSON'),
                        h('option', { value: 'feishu' }, 'Feishu / Lark (飞书)'),
                        h('option', { value: 'wecom' }, 'WeCom (企业微信)'),
                        h('option', { value: 'dingtalk' }, 'DingTalk (钉钉)'),
                        h('option', { value: 'slack' }, 'Slack'))),
                    h('label', { className: 'bm-label' }, 'Secret (optional HMAC/token)',
                      h('input', {
                        className: 'bm-input', type: 'password', value: notif.webhookSecret || notif.secret || '',
                        onChange: e => setNotif({ ...notif, webhookSecret: e.target.value }),
                      }))),
                  h('label', { className: 'bm-label' }, 'Outbound Webhook URL',
                    h('input', {
                      className: 'bm-input', placeholder: 'https://open.feishu.cn/open-apis/bot/v2/hook/...',
                      value: notif.webhookUrl || '', onChange: e => setNotif({ ...notif, webhookUrl: e.target.value }),
                    })),
                  h('div', { className: 'bm-picks', style: { marginTop: '6px' } },
                    [
                      ['onApproval', 'Approvals'],
                      ['onScreenHelp', 'Screen Takeover'],
                      ['onRoomComplete', 'Room Complete'],
                      ['onBudgetExceeded', 'Budget Exceeded'],
                      ['onRoutineError', 'Routine Error'],
                      ['onRoutineComplete', 'Routine Completion'],
                    ].map(([k, lbl]) => h('button', {
                      key: k, type: 'button', className: 'bm-pick', 'data-on': notif[k] !== false,
                      onClick: () => setNotif({ ...notif, [k]: notif[k] === false }),
                    }, lbl))),
                  h('div', { className: 'bm-form-actions' },
                    h('button', {
                      type: 'button', className: 'bm-btn', disabled: busy,
                      onClick: () => runSave(async () => {
                        const res = await props.onCommand('notifications.test', { override: notif })
                        if (res && res.ok === false) throw new Error(res.error || 'Test failed')
                      }),
                    }, t('settings.notifyTest')),
                    h('button', {
                      type: 'button', className: 'bm-btn primary', disabled: busy,
                      onClick: () => runSave(() => props.onCommand('settings.save', { notifications: notif })),
                    }, t('settings.save'))),
                  notificationLogs.length > 0
                    ? h('div', { style: { marginTop: '10px' } },
                      notificationLogs.slice(0, 6).map((lg, i) => h('div', { key: `${lg.at}-${i}`, className: 'bm-routine' },
                        h('div', { className: 'bm-routine-text' },
                          h('span', { className: 'bm-routine-name' }, `${lg.ok ? '✓' : '✗'} [${lg.kind}] ${lg.title}`),
                          h('span', { className: 'bm-routine-meta' }, `${lg.at || ''}${lg.error ? ` · ${lg.error}` : ''}`)))))
                    : null),
                h('section', { className: 'bm-form' },
                  h('h2', null, `${t('settings.webhookTitle')} (${webhooksList.length})`),
                  webhooksList.length === 0
                    ? h('p', { className: 'bm-muted' }, 'No Inbound Webhooks yet.')
                    : webhooksList.map(wh => h('div', { key: wh.id, className: 'bm-routine' },
                      h('div', { className: 'bm-routine-text' },
                        h('span', { className: 'bm-routine-name' }, `${wh.name} → ${wh.targetKind}:${wh.targetId} (${wh.triggerCount || 0}×)`),
                        h('span', { className: 'bm-routine-meta' }, `POST ${origin}/botmode/api/webhook/${wh.id}`),
                        h('span', { className: 'bm-routine-prompt' }, `Secret: ${wh.secret}`)),
                      h('div', { style: { display: 'flex', gap: '6px' } },
                        h('button', {
                          type: 'button', className: 'bm-btn small', disabled: busy,
                          onClick: () => runSave(() => props.onCommand('webhook.test', { webhookId: wh.id })),
                        }, t('settings.webhookTest')),
                        h('button', {
                          type: 'button', className: 'bm-btn small danger', disabled: busy,
                          onClick: () => runSave(() => props.onCommand('webhook.delete', { webhookId: wh.id })),
                        }, '×')))),
                  h('h2', { style: { marginTop: '12px' } }, t('settings.webhookAdd')),
                  h('div', { className: 'bm-row' },
                    h('label', { className: 'bm-label' }, 'Name',
                      h('input', {
                        className: 'bm-input', placeholder: 'GitHub PR Alert / Sentry Hook',
                        value: hookForm.name, onChange: e => setHookForm({ ...hookForm, name: e.target.value }),
                      })),
                    h('label', { className: 'bm-label' }, 'Target Type',
                      h('select', {
                        className: 'bm-input', value: hookForm.targetKind,
                        onChange: e => {
                          const k = e.target.value
                          const firstId = k === 'room' ? ((rooms[0] && rooms[0].id) || '') : ((bots[0] && bots[0].id) || '')
                          setHookForm({ ...hookForm, targetKind: k, targetId: firstId })
                        },
                      },
                        h('option', { value: 'bot' }, 'Bot (1:1)'),
                        h('option', { value: 'room' }, 'Group Room')))),
                  h('label', { className: 'bm-label' }, 'Target',
                    h('select', {
                      className: 'bm-input', value: hookForm.targetId,
                      onChange: e => setHookForm({ ...hookForm, targetId: e.target.value }),
                    },
                      (hookForm.targetKind === 'room' ? rooms : bots).map(item => h('option', { key: item.id, value: item.id }, item.name)))),
                  h('label', { className: 'bm-label' }, 'Prompt Template ({{name}}, {{event}}, {{payload}})',
                    h('textarea', {
                      className: 'bm-area', rows: 2, value: hookForm.promptTemplate,
                      onChange: e => setHookForm({ ...hookForm, promptTemplate: e.target.value }),
                    })),
                  h('div', { className: 'bm-form-actions' },
                    h('button', {
                      type: 'button', className: 'bm-btn primary', disabled: busy,
                      onClick: () => runSave(async () => {
                        await props.onCommand('webhook.save', { draft: hookForm })
                        setHookForm({ ...hookForm, name: '' })
                      }),
                    }, t('settings.webhookAdd')))))
            }

            if (moduleKey === 'integrations') {
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, t('settings.integrations')),
                  h('div', { className: 'bm-table-wrap', style: { margin: 0 } },
                    h('table', { className: 'bm-table' },
                      h('tbody', null,
                        h('tr', null, h('th', null, 'State Root'), h('td', null, runtimeInfo.root || '—')),
                        h('tr', null, h('th', null, 'Host PID'), h('td', null, String(runtimeInfo.pid || '—'))),
                        h('tr', null, h('th', null, 'Memory Provider'), h('td', null, memLabel)),
                        h('tr', null, h('th', null, 'Registered Tools'), h('td', null, String(allTools.length)))))),
                  allTools.length > 0
                    ? h('div', { className: 'bm-picks' }, allTools.map(tn => h('span', { key: tn, className: 'bm-act-chip' }, tn)))
                    : null))
            }

            if (moduleKey === 'logs') {
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('div', { className: 'bm-block-head' },
                    h('h2', null, t('settings.logs')),
                    h('button', { type: 'button', className: 'bm-btn small', onClick: () => { void loadLogs() } }, t('settings.logsRefresh'))),
                  logs.length === 0
                    ? h('p', { className: 'bm-muted' }, t('settings.logsEmpty'))
                    : logs.map((entry, idx) => h('div', { key: entry.id || `lg${idx}`, className: 'bm-routine' },
                      h('div', { className: 'bm-routine-text' },
                        h('span', { className: 'bm-routine-name' }, `[${entry.roomName || entry.roomId}] ${entry.kind}${entry.botName ? ` · ${entry.botName}` : ''}`),
                        h('span', { className: 'bm-routine-meta' }, `${entry.at || ''}${entry.reason ? ` · ${entry.reason}` : ''}`))))))
            }

            // Bot-scoped settings modules
            if (!bot) {
              return h('div', { className: 'bm-set-panel' },
                h('div', { className: 'bm-empty' },
                  h('p', null, t('settings.noBot')),
                  h('button', { type: 'button', className: 'bm-btn primary', onClick: props.onNewBot }, t('page.new'))))
            }

            if (moduleKey === 'model') {
              const useCustom = Boolean(botModel.provider && botModel.model)
              // 扁平化所有 provider 的模型，供搜索与卡片网格使用。
              const allModels = []
              for (const g of providers) {
                for (const m of (g.models || [])) allModels.push({ ...m, providerId: g.id, providerName: g.name || g.id })
              }
              const q = modelQuery.trim().toLowerCase()
              const filtered = allModels.filter(m => {
                if (modelProviderFilter && m.providerId !== modelProviderFilter) return false
                if (!q) return true
                return [m.name, m.id, m.description, m.providerName, m.providerId]
                  .some(v => String(v || '').toLowerCase().includes(q))
              })
              const isSelected = (m) => botModel.provider === m.providerId && botModel.model === m.id
              const pickModel = (m) => {
                setBotModel({ provider: m.providerId, model: m.id, reasoningEffort: '' })
              }
              return h('div', { className: 'bm-model-page' },
                // 顶部模式切换 + 搜索
                h('section', { className: 'bm-model-top' },
                  h('div', { className: 'bm-model-headline' },
                    h('h2', null, `${bot.name} · ${t('settings.model')}`),
                    h('p', { className: 'bm-form-hint' }, t('model.createDefaultNote'))),
                  h('div', { className: 'bm-seg bm-model-mode' },
                    h('button', {
                      type: 'button', 'data-active': !useCustom,
                      onClick: () => setBotModel({ ...EMPTY_MODEL }),
                    }, t('form.modelDefault')),
                    h('button', {
                      type: 'button', 'data-active': useCustom,
                      onClick: () => {
                        const first = filtered[0] || allModels[0]
                        if (first) pickModel(first)
                        else setBotModel({ provider: '', model: '', reasoningEffort: '' })
                      },
                    }, t('form.modelCustom'))),
                  !useCustom
                    ? h('p', { className: 'bm-form-hint' }, t('form.modelDefaultHint'))
                    : null,
                  h('div', { className: 'bm-model-toolbar' },
                    h('div', { className: 'bm-model-search' },
                      h('span', { className: 'bm-model-search-icon' }, '⌕'),
                      h('input', {
                        className: 'bm-input', value: modelQuery,
                        placeholder: t('model.searchPlaceholder'),
                        onChange: e => setModelQuery(e.target.value),
                      }),
                      modelQuery ? h('button', {
                        type: 'button', className: 'bm-model-search-clear',
                        onClick: () => setModelQuery(''), 'aria-label': t('model.searchClear'),
                      }, '×') : null),
                    h('select', {
                      className: 'bm-input bm-model-provider-select', value: modelProviderFilter,
                      onChange: e => setModelProviderFilter(e.target.value),
                    },
                      h('option', { value: '' }, t('model.allProviders')),
                      providers.map(g => h('option', { key: g.id, value: g.id }, g.name || g.id)))),
                  h('div', { className: 'bm-model-meta' },
                    h('span', null, t('model.resultCount', { n: filtered.length, total: allModels.length })),
                    h('button', {
                      type: 'button', className: 'bm-btn small',
                      onClick: () => props.onReloadModels(true),
                    }, t('form.modelRefresh')))),

                // 模型卡片网格（填充整个页面）
                h('section', { className: 'bm-model-grid' },
                  filtered.length === 0
                    ? h('p', { className: 'bm-muted bm-model-empty' }, t('model.searchEmpty'))
                    : filtered.map(m => {
                      const active = isSelected(m)
                      return h('button', {
                        key: `${m.providerId}:${m.id}`,
                        type: 'button',
                        className: 'bm-model-card', 'data-active': active ? 'true' : 'false',
                        onClick: () => pickModel(m),
                      },
                        h('div', { className: 'bm-model-card-top' },
                          h('span', { className: 'bm-model-card-name' }, m.name || m.id),
                          (m.badge && (typeof m.badge === 'string' ? m.badge : m.badge.text))
                            ? h('span', { className: 'bm-model-card-badge' }, (typeof m.badge === 'string' ? m.badge : m.badge.text))
                            : null,
                          active ? h('span', { className: 'bm-model-card-check' }, '✓') : null),
                        h('div', { className: 'bm-model-card-id' }, `${m.providerId} / ${m.id}`),
                        m.description ? h('p', { className: 'bm-model-card-desc' }, m.description) : null,
                        h('div', { className: 'bm-model-card-tags' },
                          m.vision ? h('span', { className: 'bm-model-tag' }, t('model.vision')) : null,
                          m.reasoning && m.reasoning.efforts && m.reasoning.efforts.length > 0
                            ? h('span', { className: 'bm-model-tag' }, t('model.reasoning'))
                            : null),
                        active && m.reasoning && m.reasoning.efforts && m.reasoning.efforts.length > 0
                          ? h('div', { className: 'bm-model-effort', onClick: e => e.stopPropagation() },
                            h('label', { className: 'bm-label' }, t('form.reasoning'),
                              h('select', {
                                className: 'bm-input', value: botModel.reasoningEffort || '',
                                onChange: e => setBotModel({ ...botModel, reasoningEffort: e.target.value }),
                              },
                                h('option', { value: '' }, t('form.reasoningDefault')),
                                m.reasoning.efforts.map(ef => h('option', { key: ef.id, value: ef.id }, ef.name || ef.id)))))
                          : null)
                    })),
                // 底部保存栏
                h('div', { className: 'bm-model-savebar' },
                  h('span', { className: 'bm-model-selection' },
                    useCustom
                      ? `${t('form.modelCustom')}: ${botModel.provider} / ${botModel.model}`
                      : t('form.modelDefault')),
                  h('button', {
                    type: 'button', className: 'bm-btn primary', disabled: busy,
                    onClick: () => runSave(() => saveBotPatch({ model: botModel })),
                  }, t('settings.save')))
              )
            }

            if (moduleKey === 'tools') {
              const allowSet = new Set(String(botToolsAllow || '').split(/[,\n]/).map(s => s.trim()).filter(Boolean))
              const toggleTool = (name) => {
                const next = new Set(allowSet)
                if (next.has(name)) next.delete(name)
                else next.add(name)
                setBotToolsAllow([...next].join(', '))
              }
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, `${bot.name} · ${t('settings.tools')}`),
                  h('label', { className: 'bm-label' }, t('form.tools'),
                    h('input', {
                      className: 'bm-input', value: botToolsAllow, placeholder: t('form.toolsPlaceholder'),
                      onChange: e => setBotToolsAllow(e.target.value),
                    })),
                  allTools.length > 0
                    ? h('div', { className: 'bm-picks' }, allTools.map(tn => h('button', {
                      key: tn, type: 'button', className: 'bm-pick', 'data-on': allowSet.has(tn),
                      onClick: () => toggleTool(tn),
                    }, tn)))
                    : null,
                  h('div', { className: 'bm-form-actions' },
                    h('button', {
                      type: 'button', className: 'bm-btn primary', disabled: busy,
                      onClick: () => runSave(() => saveBotPatch()),
                    }, t('settings.save')))))
            }

            if (moduleKey === 'skills') {
              const discovered = Array.isArray(bot.discoveredSkills) ? bot.discoveredSkills : []
              const sharedDir = runtimeInfo && runtimeInfo.skillsRoot ? runtimeInfo.skillsRoot : ''
              const loadSkillForEdit = async (sk) => {
                try {
                  const res = await props.onCommand('skills.read', { botId: bot.id, name: sk.name })
                  if (res && res.skill) {
                    setSkillForm({
                      name: res.skill.name,
                      scope: res.skill.source === 'bot-local' ? 'bot' : 'shared',
                      content: res.skill.raw || '',
                    })
                  }
                } catch (err) {
                  setError(err && err.message ? err.message : String(err))
                }
              }
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, `${bot.name} · ${t('settings.skills')} (${discovered.filter(s => s.enabled !== false).length}/${discovered.length})`),
                  h('p', { className: 'bm-form-hint' }, [
                    'Priority: Bot local > Bot shared > Bot built-in > Shared normal skills',
                    bot.dir ? ` · ${bot.dir}/.dsh/skills/` : '',
                    sharedDir ? ` · ${sharedDir}` : '',
                  ].filter(Boolean).join('')),
                  discovered.length === 0
                    ? h('p', { className: 'bm-muted' }, 'No skills discovered yet.')
                    : discovered.map(sk => h('div', { key: sk.name, className: 'bm-routine' },
                      h('div', { className: 'bm-routine-text' },
                        h('span', { className: 'bm-routine-name' },
                          `${sk.name} [${sk.tier === 'bot' ? 'Bot 优先' : '共享'} · ${sk.source || 'bot'}]`),
                        h('span', { className: 'bm-routine-meta' }, sk.description || sk.path || '')),
                      h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
                        h('input', {
                          type: 'checkbox',
                          title: 'Enable/disable for this Bot',
                          checked: sk.enabled !== false,
                          onChange: e => runSave(() => props.onCommand('skills.toggle', { botId: bot.id, name: sk.name, enabled: e.target.checked })),
                        }),
                        h('button', { type: 'button', className: 'bm-btn small', onClick: () => { void loadSkillForEdit(sk) } }, t('card.edit')),
                        sk.editable === true
                          ? h('button', {
                            type: 'button', className: 'bm-btn small danger', disabled: busy,
                            onClick: () => runSave(() => props.onCommand('skills.delete', {
                              botId: bot.id,
                              scope: sk.source === 'bot-local' ? 'bot' : 'shared',
                              name: sk.name,
                            })),
                          }, '×')
                          : null)))),
                h('section', { className: 'bm-form' },
                  h('h2', null, t('settings.skillsAdd')),
                  h('div', { className: 'bm-row' },
                    h('label', { className: 'bm-label' }, 'Skill Name (kebab-case)',
                      h('input', {
                        className: 'bm-input', placeholder: 'my-custom-skill',
                        value: skillForm.name, onChange: e => setSkillForm({ ...skillForm, name: e.target.value }),
                      })),
                    h('label', { className: 'bm-label' }, 'Target Library',
                      h('select', {
                        className: 'bm-input', value: skillForm.scope,
                        onChange: e => setSkillForm({ ...skillForm, scope: e.target.value }),
                      },
                        h('option', { value: 'shared' }, t('settings.skillsScopeShared')),
                        h('option', { value: 'bot' }, t('settings.skillsScopeBot'))))),
                  h('label', { className: 'bm-label' }, 'SKILL.md',
                    h('textarea', {
                      className: 'bm-area', rows: 10, value: skillForm.content,
                      onChange: e => setSkillForm({ ...skillForm, content: e.target.value }),
                    })),
                  h('div', { className: 'bm-form-actions' },
                    h('button', {
                      type: 'button', className: 'bm-btn primary', disabled: busy,
                      onClick: () => runSave(() => props.onCommand('skills.save', {
                        botId: bot.id,
                        scope: skillForm.scope,
                        name: skillForm.name,
                        content: skillForm.content,
                      })),
                    }, t('settings.save')))))
            }

            if (moduleKey === 'workspace') {
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, `${bot.name} · ${t('settings.workspace')}`),
                  h('div', { className: 'bm-table-wrap', style: { margin: 0 } },
                    h('table', { className: 'bm-table' },
                      h('tbody', null,
                        h('tr', null, h('th', null, 'Bot Directory'), h('td', null, bot.dir || '—')),
                        h('tr', null, h('th', null, 'Primary Session'), h('td', null, bot.sessionId || '—')))))))
            }

            if (moduleKey === 'routines') {
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, `${bot.name} · ${t('settings.routines')}`),
                  h(RoutineSection, { bot, routines: botRoutines, onCommand: props.onCommand })))
            }

            if (moduleKey === 'approval') {
              const todayTokens = (bot.tokenUsage && bot.tokenUsage.tokens) ? bot.tokenUsage.tokens : 0
              const todayDay = (bot.tokenUsage && bot.tokenUsage.day) ? bot.tokenUsage.day : ''
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, `${bot.name} · ${t('settings.approval')}`),
                  h('label', { className: 'bm-label' }, t('form.approval'),
                    h('select', {
                      className: 'bm-input', value: botApproval,
                      onChange: e => setBotApproval(e.target.value),
                    },
                      h('option', { value: 'ask' }, t('approval.ask')),
                      h('option', { value: 'always' }, t('approval.allowAlways')),
                      h('option', { value: 'never' }, t('approval.denyAlways')))),
                  h('div', { className: 'bm-row' },
                    h('label', { className: 'bm-label' }, t('settings.botRole'),
                      h('select', {
                        className: 'bm-input', value: botPermRole,
                        onChange: e => setBotPermRole(e.target.value),
                      },
                        h('option', { value: 'worker' }, t('settings.botRoleWorker')),
                        h('option', { value: 'admin' }, t('settings.botRoleAdmin')))),
                    h('label', { className: 'bm-label' }, t('settings.botDailyLimit'),
                      h('input', {
                        type: 'number', min: 0, step: 10000, className: 'bm-input',
                        value: botDailyLimit,
                        onChange: e => setBotDailyLimit(Number(e.target.value) || 0),
                      }))),
                  h('p', { className: 'bm-form-hint' }, `Today usage${todayDay ? ` (${todayDay})` : ''}: ${todayTokens.toLocaleString()} tokens`),
                  h('div', { className: 'bm-form-actions' },
                    h('button', {
                      type: 'button', className: 'bm-btn primary', disabled: busy,
                      onClick: () => runSave(() => saveBotPatch({
                        approvalPolicy: botApproval,
                        permissionRole: botPermRole,
                        dailyTokenLimit: Number(botDailyLimit) || 0,
                      })),
                    }, t('settings.save')))),
                h('section', { className: 'bm-form' },
                  h('h2', null, t('settings.govTitle')),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.govBotCrud')),
                    h('input', {
                      type: 'checkbox', checked: gov.requireApprovalForBotCrud !== false,
                      onChange: e => setGov({ ...gov, requireApprovalForBotCrud: e.target.checked }),
                    })),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.govExtWrite')),
                    h('input', {
                      type: 'checkbox', checked: gov.protectExternalWrites === true,
                      onChange: e => setGov({ ...gov, protectExternalWrites: e.target.checked }),
                    })),
                  h('label', { className: 'bm-label' }, t('settings.govDefaultBudget'),
                    h('input', {
                      type: 'number', min: 0, step: 50000, className: 'bm-input',
                      value: gov.defaultDailyTokenLimit ?? 0,
                      onChange: e => setGov({ ...gov, defaultDailyTokenLimit: Number(e.target.value) || 0 }),
                    })),
                  h('div', { className: 'bm-form-actions' },
                    h('button', {
                      type: 'button', className: 'bm-btn primary', disabled: busy,
                      onClick: () => runSave(() => props.onCommand('settings.save', { governance: gov })),
                    }, t('settings.save')))))
            }

            // Default: `soul`
            return h('div', { className: 'bm-set-panel' },
              h('section', { className: 'bm-form' },
                h('h2', null, `${bot.name} · ${t('settings.soul')}`),
                h('p', { className: 'bm-form-hint' }, t('settings.soulHint')),
                h('div', { className: 'bm-row' },
                  h('label', { className: 'bm-label' }, t('form.name'),
                    h('input', { className: 'bm-input', value: botName, onChange: e => setBotName(e.target.value) })),
                  h('label', { className: 'bm-label' }, t('form.role'),
                    h('input', { className: 'bm-input', value: botRole, onChange: e => setBotRole(e.target.value) }))),
                h(BotAvatarEditor, {
                  mode: 'edit',
                  useCustom: true,
                  value: botAvatar,
                  fallbackColor: botColor,
                  onChange: (nextAv) => {
                    setBotAvatar(nextAv)
                    if (nextAv && nextAv.color) setBotColor(nextAv.color)
                  },
                }),
                h('label', { className: 'bm-label' }, t('form.instructions'),
                  h('textarea', { className: 'bm-area', rows: 4, value: botInstructions, onChange: e => setBotInstructions(e.target.value) })),
                h('label', { className: 'bm-label' }, 'SOUL.md',
                  h('textarea', { className: 'bm-area', rows: 6, value: soulMd, onChange: e => setSoulMd(e.target.value) })),
                h('div', { className: 'bm-form-actions' },
                  h('button', {
                    type: 'button', className: 'bm-btn primary', disabled: busy,
                    onClick: () => runSave(() => saveBotPatch({}, { soul: soulMd })),
                  }, t('settings.save')))))
          }

          return h('div', { className: 'bm-settings' },
            h('nav', { className: 'bm-set-nav' },
              h('div', { className: 'bm-set-hero' },
                h('div', { className: 'bm-set-hero-top' },
                  h('strong', { style: { fontSize: '14px' } }, t('settings.title')),
                  h('button', { type: 'button', className: 'bm-btn small', onClick: props.onNewBot }, `+ ${t('page.new')}`)),
                bot
                  ? h(BotAvatarBadge, { bot, avatar: botAvatar, size: 'lg', animated: true })
                  : null,
                bot ? h('strong', { style: { fontSize: '15px' } }, bot.name) : null,
                h('span', { className: 'bm-set-scope' }, t('settings.currentBot')),
                h('p', { className: 'bm-set-scope-hint' }, t('settings.hint'))),
              h('div', { className: 'bm-set-card' },
                navRow('model', 'model', t('settings.model'), activeModelLabel),
                navRow('skills', 'skills', t('settings.skills'), String(
                  bot && Array.isArray(bot.discoveredSkills) && bot.discoveredSkills.length > 0
                    ? bot.discoveredSkills.filter(s => s.enabled !== false).length
                    : ((bot && bot.skills ? bot.skills.length : 0) + 5),
                )),
                navRow('mcp', 'integrations', t('settings.mcp'), String((mcpInfo.botServers || []).length)),
                navRow('tools', 'tools', t('settings.tools'), toolCountLabel)),
              h('div', { className: 'bm-set-group-label' }, t('settings.groupWork')),
              h('div', { className: 'bm-set-card' },
                navRow('workspace', 'workspace', t('settings.workspace'), ''),
                navRow('homeFiles', 'workspace', t('settings.homeFiles'), ''),
                navRow('routines', 'routines', t('settings.routines'), String(botRoutines.length)),
                navRow('artifacts', 'artifacts', t('settings.artifacts'), String(artifacts.length)),
                navRow('rooms', 'rooms', t('settings.rooms'), String(rooms.length))),
              h('div', { className: 'bm-set-group-label' }, t('settings.groupAgent')),
              h('div', { className: 'bm-set-card' },
                navRow('soul', 'soul', t('settings.soul'), ''),
                navRow('memory', 'memory', t('settings.memory'), memLabel),
                navRow('format', 'format', t('settings.format'), rf.enabled !== false ? 'ON' : 'OFF'),
                navRow('usage', 'usage', t('settings.usage'), `${Math.round((usage.todayTokens || 0) / 100) / 10}k`)),
              h('div', { className: 'bm-set-card' },
                h('button', {
                  type: 'button', className: 'bm-set-row',
                  onClick: () => setAdvOpen(v => !v),
                },
                  h('span', { className: 'bm-set-icon' }, h(SettingsIcon, { kind: 'gear' })),
                  h('span', { className: 'bm-set-row-label' }, t('settings.groupAdvanced')),
                  h('span', { className: 'bm-set-chev' }, advOpen ? '⌄' : '›')),
                advOpen ? navRow('vault', 'vault', t('settings.vault'), '') : null,
                advOpen ? navRow('approval', 'approval', t('settings.approval'), bot ? `${bot.permissionRole || 'worker'} · ${bot.approvalPolicy}` : '') : null,
                advOpen ? navRow('channels', 'routines', t('settings.channels'), String(webhooksList.length)) : null,
                advOpen ? navRow('system', 'system', t('settings.system'), props.screenGateway && props.screenGateway.available ? 'ON' : '') : null,
                advOpen ? navRow('integrations', 'integrations', t('settings.integrations'), String(allTools.length)) : null,
                advOpen ? navRow('logs', 'logs', t('settings.logs'), '') : null)),
            h('div', { className: 'bm-set-body' },
              error ? h('div', { className: 'bm-error', style: { maxWidth: '780px', margin: '0 auto 12px' } }, error) : null,
              notice ? h('div', { className: 'bm-ok', style: { maxWidth: '780px', margin: '0 auto 12px' } }, notice) : null,
              renderModuleBody()))
        }

        function MonitorGlyph(props) {
          const size = props.size || 24
          return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, 'aria-hidden': true },
            h('rect', { x: 2.5, y: 4, width: 19, height: 13, rx: 2.2 }),
            h('path', { d: 'M8.5 20h7M12 17v3', strokeLinecap: 'round' }))
        }

        function TerminalGlyph(props) {
          const size = props.size || 24
          return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, 'aria-hidden': true },
            h('rect', { x: 2.5, y: 4, width: 19, height: 16, rx: 2.4 }),
            h('path', { d: 'M6.5 9l3 3-3 3M12.5 15h5', strokeLinecap: 'round', strokeLinejoin: 'round' }))
        }

        function PlayGlyph(props) {
          const size = props.size || 16
          return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': true },
            h('path', { d: 'M8 5.5v13l11-6.5z' }))
        }

        function StopGlyph(props) {
          const size = props.size || 16
          return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'currentColor', 'aria-hidden': true },
            h('rect', { x: 6, y: 6, width: 12, height: 12, rx: 1.6 }))
        }

        function ClockGlyph(props) {
          const size = props.size || 26
          return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, 'aria-hidden': true },
            h('rect', { x: 7.5, y: 2.5, width: 9, height: 3, rx: 1 }),
            h('rect', { x: 7.5, y: 18.5, width: 9, height: 3, rx: 1 }),
            h('circle', { cx: 12, cy: 12, r: 6.2 }))
        }

        function fmtScreenBytes(bytes) {
          if (!bytes) return '0 MB'
          const mb = bytes / (1024 * 1024)
          return mb >= 10 ? `${Math.round(mb)} MB` : `${mb.toFixed(1)} MB`
        }

        // 「没有任何标签页」时的中央占位：用内置 Bot 形象引擎随机一个形象，
        // 眼睛跟随鼠标，点击可「逗一下」，点按钮可换一个随机形象。
        function EmptyBotCompanion(props) {
          const t = useT()
          const { engine } = useAvatarEngine()
          const bots = Array.isArray(props.bots) ? props.bots : []
          const COMPANION_PX = 136
          const [avatar, setAvatar] = useState(() => pickRandomClientAvatar(null))
          const [pop, setPop] = useState(false)
          const mountRef = useRef(null)
          const instRef = useRef(null)

          // 引擎就绪后随机换成内置 19 款形象之一（含随机配色）。
          useEffect(() => {
            if (!engine) return
            setAvatar(pickRandomClientAvatar(engine))
          }, [engine])

          // 挂载内置形象实例：followPointer=true（视线跟随）+ interactive=true（可逗）。
          useEffect(() => {
            const el = mountRef.current
            if (!engine || !el || !avatar) return undefined
            el.replaceChildren()
            let inst = null
            try {
              inst = engine.mountBotAvatar(el, avatar, {
                size: COMPANION_PX,
                state: 'idle',
                mood: 'auto',
                interactive: true,
                sleepWhenIdle: false,
              })
              try { inst.setFollowPointer(true) } catch (_e) { /* ignore */ }
              instRef.current = inst
            } catch (_e) { instRef.current = null }
            return () => {
              try { if (inst) inst.destroy() } catch (_e) { /* ignore */ }
              instRef.current = null
              el.replaceChildren()
            }
          }, [engine, avatar && avatar.avatarId, avatar && avatar.color, avatar && avatar.eyeColor, avatar && avatar.material, avatar && avatar.customJson])

          const poke = () => {
            try { if (instRef.current && instRef.current.poke) instRef.current.poke() } catch (_e) { /* ignore */ }
            setPop(true)
            window.setTimeout(() => setPop(false), 460)
          }

          const recentBots = [...bots]
            .sort((a, b) => (Date.parse(b.lastTurnAt || '') || 0) - (Date.parse(a.lastTurnAt || '') || 0))
            .slice(0, 4)
          return h('div', { className: 'bm-empty-companion' },
            h('div', { className: 'bm-empty-welcome' },
              h('div', { className: 'bm-empty-eyebrow' }, t('empty.eyebrow')),
              h('div', { className: 'bm-empty-title' }, t('empty.selectBot')),
              h('p', { className: 'bm-empty-sub' }, t('empty.selectBotSub')),
              h('div', { className: 'bm-empty-hero' },
                h('div', { className: 'bm-empty-avatar-card' },
                  h('div', {
                    className: 'bm-companion-stage',
                    'data-pop': pop ? 'true' : undefined,
                    role: 'button',
                    tabIndex: 0,
                    'aria-label': t('empty.morphPoke'),
                    onClick: poke,
                    onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); poke() } },
                    style: { width: `${COMPANION_PX}px`, height: `${COMPANION_PX + 8}px` },
                  }, h('span', {
                    ref: mountRef,
                    className: 'bm-avatar-live bm-companion-avatar',
                    style: { width: `${COMPANION_PX}px`, height: `${COMPANION_PX}px` },
                  })),
                  h('span', { className: 'bm-companion-hint' }, t('empty.morphHint'))),
                h('div', { className: 'bm-empty-hero-copy' },
                  h('h2', null, t('empty.welcomeTitle')),
                  h('p', null, t('empty.welcomeBody')),
                  h('button', { className: 'bm-btn primary', onClick: () => props.onCreate && props.onCreate() },
                    h(PlusCircleIcon, { size: 15 }), t('page.new')))),
              recentBots.length
                ? h('div', { className: 'bm-empty-recent' },
                  h('div', { className: 'bm-empty-recent-head' },
                    h('span', null, t('empty.recentBots')),
                    h('span', null, `${bots.length}`)),
                  h('div', { className: 'bm-empty-bot-list' }, recentBots.map(bot => h('button', {
                    key: bot.id,
                    className: 'bm-empty-bot',
                    onClick: () => props.onPick && props.onPick(bot),
                  }, h(BotAvatarBadge, { bot, size: 'sm' }),
                  h('span', null, bot.name),
                  h('span', { className: 'bm-empty-bot-arrow' }, '→')))))
                : null))
        }

        const HELP_CATEGORY_LABELS = {
          passkey: 'Passkey / 本机密钥验证',
          hardware_key: '硬件安全密钥验证',
          mfa: '二次验证 (MFA / 2FA)',
          sms_otp: '短信 / 手机验证码',
          biometric: '生物识别验证',
          qr_login: '扫码登录',
          automation_blocked: '网站拦截自动化',
          captcha: '验证码自解未通过',
          challenge: '人机挑战自解未通过',
          login: '登录验证受阻',
          manual: '页面交互受阻',
          human_takeover: '屏幕正由你接管中',
        }

        function resolveHelpReasonLabel(item) {
          if (!item) return HELP_CATEGORY_LABELS.manual
          if (item.reasonLabel && String(item.reasonLabel).trim() !== '') return String(item.reasonLabel).trim()
          const cat = String(item.category || 'manual').trim().toLowerCase()
          return HELP_CATEGORY_LABELS[cat] || item.category || HELP_CATEGORY_LABELS.manual
        }

        function ScreenHelpCard(props) {
          const t = useT()
          const item = props.entry
          const [note, setNote] = useState('')
          const [busy, setBusy] = useState(false)
          const previewUrl = item.previewDataUrl || botmodeApi(`screen/preview?botId=${encodeURIComponent(item.botId)}&cached=1`)
          const reasonLabel = resolveHelpReasonLabel(item)
          const reasonSummary = (item.reasonSummary && String(item.reasonSummary).trim()) || ''
          const actionRequired = (item.actionRequired && String(item.actionRequired).trim()) || ''
          const triedText = (item.tried && String(item.tried).trim()) || ''
          const hasStructured = Boolean(reasonSummary || actionRequired || triedText)
          const decide = async (decision) => {
            setBusy(true)
            try {
              await props.onCommand('screen.help.decide', { helpId: item.id, decision, note })
            } catch (_e) { /* handled */ } finally {
              setBusy(false)
            }
          }
          return h('div', { className: 'bm-help-card' },
            h('img', {
              className: 'bm-help-thumb',
              src: previewUrl,
              alt: item.botName,
              onClick: () => props.onTakeover(item),
              onError: (e) => { e.currentTarget.style.display = 'none' },
            }),
            h('div', { className: 'bm-help-body' },
              h('div', { className: 'bm-help-head' },
                h('span', { className: 'bm-approval-name' }, item.botName || item.botId),
                h('span', { className: 'bm-help-badge', title: item.category || 'manual' }, `${t('screen.helpReasonPrefix')} · ${reasonLabel}`),
                h('span', { className: 'bm-muted' }, t('screen.helpTitle'))),
              hasStructured
                ? h('div', { className: 'bm-help-details' },
                  reasonSummary
                    ? h('div', { className: 'bm-help-row' },
                      h('span', { className: 'bm-help-row-label' }, t('screen.helpReasonLabel')),
                      h('span', { className: 'bm-help-reason' }, reasonSummary))
                    : null,
                  actionRequired
                    ? h('div', { className: 'bm-help-row' },
                      h('span', { className: 'bm-help-row-label' }, t('screen.helpActionLabel')),
                      h('span', { className: 'bm-help-reason' }, actionRequired))
                    : null,
                  triedText
                    ? h('div', { className: 'bm-help-row bm-help-row-muted' },
                      h('span', { className: 'bm-help-row-label' }, t('screen.helpTriedLabel')),
                      h('span', null, triedText))
                    : null)
                : h('div', { className: 'bm-help-reason' }, item.reason),
              h('div', { className: 'bm-muted', style: { fontSize: '11.5px', marginTop: '2px' } }, t('screen.helpBoundaryHint')),
              h('div', { className: 'bm-help-controls' },
                h('button', {
                  type: 'button', className: 'bm-btn small primary', disabled: busy,
                  onClick: () => props.onTakeover(item),
                }, t('screen.helpOpen')),
                h('input', {
                  className: 'bm-help-note',
                  value: note,
                  placeholder: t('screen.helpNotePlaceholder'),
                  onChange: e => setNote(e.target.value),
                }),
                h('button', {
                  type: 'button', className: 'bm-btn small', disabled: busy,
                  onClick: () => decide('release'),
                }, t('screen.helpRelease')),
                h('button', {
                  type: 'button', className: 'bm-btn small danger', disabled: busy,
                  onClick: () => decide('cancel'),
                }, t('screen.helpCancel')))))
        }

        function ScreenTakeoverModal(props) {
          const t = useT()
          const { modal, screen, onCommand, onScreenInput, onClose } = props
          const inline = props.inline === true
          const popoutUrl = props.popoutUrl || ''
          const onPopout = props.onPopout
          const [textInput, setTextInput] = useState('')
          // 实时键盘：输入框不做受控状态（每次按键都重渲染 canvas 太贵），
          // 用 ref 读值 + 增量差分直接上屏，不需要“发送”这一步。
          const keyboardRef = useRef(null)
          const composingRef = useRef(false)
          const syncedTextRef = useRef('')
          // 缩放：手机竖屏塞 1280 宽桌面时字只有 3-4px，必须能放大看细节
          const zoomRef = useRef(1)
          const [note, setNote] = useState('')
          const [busy, setBusy] = useState(false)
          const [err, setErr] = useState('')
          const [hud, setHud] = useState({ fps: 0, latency: 0 })
          const [fpsCap, setFpsCap] = useState(0)
          const canvasRef = useRef(null)
          const screenSizeRef = useRef({ w: 1280, h: 720 })
          const dragRef = useRef({ active: false, pointerId: null, button: 1, lastRatio: null, pendingMoves: [] })
          // 覆盖式单飞输入与悬停节流状态必须常驻 ref，不能放在组件体里（否则每 500ms HUD 刷新会重建并打爆 HTTP 连接池）
          const inputPumpRef = useRef({ inFlight: false, move: null, events: [] })
          const hoverStateRef = useRef({ lastAt: 0, timer: null, pending: null })
          const nudgePollRef = useRef(null)
          const paintQueueRef = useRef(Promise.resolve())
          const moveFlushTimerRef = useRef(null)
          const hudRef = useRef({ frames: 0, lastAt: 0, lastPublish: 0, latencySum: 0, latencyCount: 0 })
          const fallbackPollRef = useRef(null)
          const legacyModeRef = useRef(false)

          // 画布表面：backing 尺寸按 CSS 尺寸 × DPR 计算，但不超过源屏幕分辨率（避免 2× Retina 把 720p 无意义放大到 1080p 徒增 2.25× 像素重采样开销）；
          // 通过 __surfKey 缓存避免每帧读 clientWidth / innerHeight 触发强制同步布局回流。
          const applySurfaceSize = (node, srcW, srcH, force = false) => {
            if (!node || !(srcW > 0) || !(srcH > 0)) return
            const zoom = zoomRef.current || 1
            const surfKey = `${srcW}x${srcH}@${zoom}`
            if (!force && node.__surfKey === surfKey && node.__sx > 0 && node.__sy > 0) return
            const stage = node.parentElement
            const availW = Math.max(160, (stage && stage.clientWidth) || window.innerWidth || srcW)
            // 内嵌到标签页时按舞台容器高度自适应；弹窗模式保留原来的 74% 视口高度。
            const availH = Math.max(120, Math.round(inline ? ((stage && stage.clientHeight) || window.innerHeight * 0.7) : window.innerHeight * 0.74))
            const cssW = Math.max(160, Math.min(availW, availH * (srcW / srcH)) * zoom)
            const cssH = cssW * (srcH / srcW)
            const dpr = Math.min(3, Math.max(1, window.devicePixelRatio || 1))
            const maxW = zoom > 1 ? Math.min(1920, Math.round(srcW * zoom)) : srcW
            const maxH = zoom > 1 ? Math.min(1080, Math.round(srcH * zoom)) : srcH
            const bw = Math.max(1, Math.min(maxW, Math.round(cssW * dpr)))
            const bh = Math.max(1, Math.min(maxH, Math.round(cssH * dpr)))
            const wpx = `${Math.round(cssW)}px`
            if (node.style.width !== wpx) node.style.width = wpx
            const hpx = `${Math.round(cssH)}px`
            if (node.style.height !== hpx) node.style.height = hpx
            node.__srcW = srcW
            node.__srcH = srcH
            if (node.width !== bw || node.height !== bh) {
              let keep = null
              if (node.width > 1 && node.height > 1) {
                try {
                  const tmp = document.createElement('canvas')
                  tmp.width = node.width
                  tmp.height = node.height
                  tmp.getContext('2d').drawImage(node, 0, 0)
                  keep = tmp
                } catch (_e) { keep = null }
              }
              node.width = bw
              node.height = bh
              const ctx = node.getContext('2d')
              if (ctx) {
                const oneToOne = bw === srcW && bh === srcH
                ctx.imageSmoothingEnabled = !oneToOne
                if (!oneToOne) ctx.imageSmoothingQuality = 'medium'
                if (keep) ctx.drawImage(keep, 0, 0, bw, bh)
              }
            }
            node.__sx = bw / srcW
            node.__sy = bh / srcH
            node.__surfKey = surfKey
          }

          useEffect(() => {
            if (!modal) return undefined
            let cancelled = false
            legacyModeRef.current = false
            hudRef.current = { frames: 0, lastAt: 0, lastPublish: 0, latencySum: 0, latencyCount: 0 }
            setHud({ fps: 0, latency: 0 })
            let es = null
            let sseFrameSeen = false
            let fallbackActive = false
            let pullInFlight = false
            let pendingNudge = false
            let lastPreviewEtag = ''
            let failStreak = 0
            let earlyPreviewTimer = null
            let streamWatchdogTimer = null
            let errorFallbackTimer = null
            let followUpPollTimer = null
            let pollAbort = null

            const canvas = canvasRef.current
            let noticeTimer = null
            // 冷启动（接管/展开大屏）要重启显示会话，几秒内没帧是常态：画一个带秒数的提示，
            // 至少让用户看到“在动”，而不是对着一块黑屏猜死活。
            const drawNotice = (text, sub) => {
              const node = canvasRef.current
              if (!node) return
              const ctx = node.getContext('2d')
              if (!ctx) return
              const cw = node.width || 1280
              const ch = node.height || 720
              ctx.fillStyle = '#05070a'
              ctx.fillRect(0, 0, cw, ch)
              ctx.fillStyle = 'rgba(226, 232, 240, 0.72)'
              ctx.font = '16px sans-serif'
              ctx.textAlign = 'center'
              ctx.fillText(text, cw / 2, ch / 2)
              if (sub) {
                ctx.fillStyle = 'rgba(148, 163, 184, 0.7)'
                ctx.font = '13px sans-serif'
                ctx.fillText(sub, cw / 2, ch / 2 + 26)
              }
            }
            if (canvas) {
              drawNotice('正在连接画面…', '等待首帧')
              const noticeStartedAt = Date.now()
              noticeTimer = window.setInterval(() => {
                if (cancelled) return
                const secs = Math.round((Date.now() - noticeStartedAt) / 1000)
                drawNotice('正在接管大屏…', `已等待 ${secs}s（冷启动会重启显示会话）`)
              }, 1000)
            }

            const closeEventSource = () => {
              if (es) {
                try { es.close() } catch (_e) { /* ignore */ }
                es = null
              }
            }

            const clearTimer = (id) => {
              if (id) window.clearTimeout(id)
              return null
            }

            const decodeBase64Tile = async (b64, mime) => {
              if (typeof window.createImageBitmap === 'function') {
                const bin = window.atob(b64)
                const bytes = new Uint8Array(bin.length)
                for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i)
                const blob = new Blob([bytes], { type: mime || 'image/jpeg' })
                return window.createImageBitmap(blob)
              }
              return new Promise((resolve, reject) => {
                const img = new Image()
                img.onload = () => resolve(img)
                img.onerror = reject
                img.src = `data:${mime || 'image/jpeg'};base64,${b64}`
              })
            }

            const decodeImageBlob = async (blob) => {
              if (typeof window.createImageBitmap === 'function') {
                try {
                  return await window.createImageBitmap(blob)
                } catch (_e) { /* fallback to Image */ }
              }
              return new Promise((resolve, reject) => {
                const objUrl = URL.createObjectURL(blob)
                const img = new Image()
                img.onload = () => {
                  URL.revokeObjectURL(objUrl)
                  resolve(img)
                }
                img.onerror = (ev) => {
                  URL.revokeObjectURL(objUrl)
                  reject(ev)
                }
                img.src = objUrl
              })
            }

            // 统计实际帧率与到网关单程延迟：帧携带网关 ts，客户端用收到时刻 - ts 估算
            const noteFrame = (pkt) => {
              if (cancelled) return
              // 有画面了：停掉“接管中”提示，避免它继续盖画面
              if (noticeTimer) noticeTimer = clearTimer(noticeTimer)
              const now = Date.now()
              const stat = hudRef.current
              stat.frames += 1
              if (pkt && typeof pkt.ts === 'number' && pkt.ts > 0) {
                const lat = now - pkt.ts
                if (lat >= 0 && lat < 60000) {
                  stat.latencySum += lat
                  stat.latencyCount += 1
                }
              }
              if (!stat.lastAt) stat.lastAt = now
              if (now - stat.lastPublish >= 500) {
                const secs = (now - stat.lastAt) / 1000
                const fps = secs > 0 ? Math.round(stat.frames / secs) : 0
                const latency = stat.latencyCount > 0 ? Math.round(stat.latencySum / stat.latencyCount) : 0
                setHud({ fps, latency })
                stat.frames = 0
                stat.latencySum = 0
                stat.latencyCount = 0
                stat.lastAt = now
                stat.lastPublish = now
              }
            }

            // 屏幕旋转 / 窗口尺寸变化时静态画面不会有新帧，必须主动强制重算表面尺寸
            if (typeof window !== 'undefined') {
              if (typeof window.__dshSurfaceCleanup === 'function') {
                try { window.__dshSurfaceCleanup() } catch (_e) { /* ignore */ }
              }
              const onViewportChange = () => {
                const node = canvasRef.current
                const size = screenSizeRef.current
                if (node && size.w > 0 && size.h > 0) applySurfaceSize(node, size.w, size.h, true)
              }
              window.addEventListener('resize', onViewportChange)
              window.addEventListener('orientationchange', onViewportChange)
              window.__dshSurfaceCleanup = () => {
                window.removeEventListener('resize', onViewportChange)
                window.removeEventListener('orientationchange', onViewportChange)
                window.__dshSurfaceCleanup = null
              }
            }

            let paintGen = 0
            const closeBitmaps = (items) => {
              if (!Array.isArray(items)) return
              for (const item of items) {
                if (item && item.bmp && typeof item.bmp.close === 'function') {
                  try { item.bmp.close() } catch (_e) { /* ignore */ }
                }
              }
            }

            const paintFullImage = (img) => {
              const myGen = paintGen
              const task = async () => {
                if (cancelled || myGen !== paintGen) {
                  if (img && typeof img.close === 'function') img.close()
                  return
                }
                noteFrame(null)
                const node = canvasRef.current
                if (!node) {
                  if (img && typeof img.close === 'function') img.close()
                  return
                }
                const w = img.naturalWidth || img.width || 0
                const h = img.naturalHeight || img.height || 0
                // 预览图只是占位帧：几何尺寸一律以服务端屏幕为准（screenSizeRef / 流帧 w·h），
                // 绝不回写 canvas 与 screenSizeRef —— 否则流帧(1280x720)和预览(可能被缩放过)
                // 互相顶尺寸：画面外框来回跳、脏块画到错的表面、比例坐标映射也跟着错位。
                const baseW = screenSizeRef.current.w > 0 ? screenSizeRef.current.w : w
                const baseH = screenSizeRef.current.h > 0 ? screenSizeRef.current.h : h
                if (baseW > 0 && baseH > 0) applySurfaceSize(node, baseW, baseH, false)
                const ctx = node.getContext('2d')
                if (ctx) {
                  ctx.imageSmoothingEnabled = true
                  ctx.imageSmoothingQuality = 'medium'
                  ctx.drawImage(img, 0, 0, node.width, node.height)
                }
                if (img && typeof img.close === 'function') img.close()
              }
              paintQueueRef.current = paintQueueRef.current.then(task, () => undefined)
            }

            const applyFramePacket = (pkt) => {
              if (cancelled) return
              const tiles = Array.isArray(pkt.tiles) ? pkt.tiles : []
              if (tiles.length === 0) return
              // 收到新的整屏关键帧时立即推进代次，跳过所有尚在排队等待绘制的旧帧，彻底避免积压拖慢
              if (pkt.full) paintGen += 1
              const myGen = paintGen
              // 立即并发启动 off-main-thread 图像解码（createImageBitmap），不再等上一帧画完才开始解码
              const decodePromise = Promise.all(
                tiles.map(tile => (tile.blob
                  ? decodeImageBlob(new Blob([tile.blob], { type: pkt.mime || 'image/webp' }))
                  : decodeBase64Tile(tile.d, pkt.mime)
                ).then(bmp => ({ tile, bmp }))),
              ).catch(() => null)
              const task = async () => {
                const decoded = await decodePromise
                if (!decoded) return
                if (cancelled || myGen !== paintGen) {
                  closeBitmaps(decoded)
                  return
                }
                noteFrame(pkt)
                const node = canvasRef.current
                if (!node) {
                  closeBitmaps(decoded)
                  return
                }
                if (pkt.w > 0 && pkt.h > 0) {
                  const size = screenSizeRef.current
                  if (size.w !== pkt.w || size.h !== pkt.h) screenSizeRef.current = { w: pkt.w, h: pkt.h }
                  applySurfaceSize(node, pkt.w, pkt.h, false)
                }
                const ctx = node.getContext('2d')
                if (ctx) {
                  const sx = node.__sx || 1
                  const sy = node.__sy || 1
                  const oneToOne = Math.abs(sx - 1) < 1e-4 && Math.abs(sy - 1) < 1e-4
                  ctx.imageSmoothingEnabled = !oneToOne
                  if (!oneToOne) ctx.imageSmoothingQuality = 'medium'
                  for (const { tile, bmp } of decoded) {
                    if (oneToOne) {
                      ctx.drawImage(bmp, tile.x, tile.y, tile.w, tile.h)
                    } else {
                      ctx.drawImage(
                        bmp,
                        Math.round(tile.x * sx), Math.round(tile.y * sy),
                        Math.max(1, Math.round(tile.w * sx)), Math.max(1, Math.round(tile.h * sy)),
                      )
                    }
                    if (bmp && typeof bmp.close === 'function') bmp.close()
                  }
                } else {
                  closeBitmaps(decoded)
                }
              }
              paintQueueRef.current = paintQueueRef.current.then(task, () => undefined)
            }

            const pullPreviewOnce = async ({ ignoreEtag = false } = {}) => {
              if (cancelled || pullInFlight) return false
              pullInFlight = true
              const ac = typeof window.AbortController === 'function' ? new window.AbortController() : null
              pollAbort = ac
              try {
                const headers = (!ignoreEtag && lastPreviewEtag) ? { 'If-None-Match': lastPreviewEtag } : undefined
                const res = await fetch(
                  botmodeApi(`screen/preview?botId=${encodeURIComponent(modal.botId)}&cached=1&t=${Date.now()}`),
                  { credentials: 'include', cache: 'no-store', headers, signal: ac ? ac.signal : undefined },
                )
                if (cancelled) return false
                if (res.status === 304) {
                  failStreak = 0
                  return true
                }
                if (res.ok) {
                  const etag = res.headers.get('etag') || ''
                  if (etag) lastPreviewEtag = etag
                  const blob = await res.blob()
                  if (cancelled) return false
                  const img = await decodeImageBlob(blob)
                  if (cancelled) {
                    if (img && typeof img.close === 'function') img.close()
                    return false
                  }
                  paintFullImage(img)
                  failStreak = 0
                  setErr('')
                  return true
                }
                failStreak += 1
                if (failStreak >= 3) {
                  setErr(`画面刷新失败 (HTTP ${res.status})`)
                }
                return false
              } catch (e) {
                if (!cancelled && (!e || e.name !== 'AbortError')) {
                  failStreak += 1
                  if (failStreak >= 3) {
                    setErr(e && e.message ? e.message : '画面拉取失败，正在重试…')
                  }
                }
                return false
              } finally {
                if (pollAbort === ac) pollAbort = null
                pullInFlight = false
              }
            }

            const scheduleNextPoll = (delayMs) => {
              if (cancelled || !fallbackActive) return
              fallbackPollRef.current = clearTimer(fallbackPollRef.current)
              fallbackPollRef.current = window.setTimeout(() => {
                fallbackPollRef.current = null
                void pollLoop()
              }, delayMs)
            }

            const pollLoop = async () => {
              if (cancelled || !fallbackActive) return
              const ok = await pullPreviewOnce({ ignoreEtag: false })
              if (cancelled || !fallbackActive) return
              if (pendingNudge) {
                pendingNudge = false
                scheduleNextPoll(60)
                return
              }
              const nextDelay = ok ? 280 : Math.min(1500, 350 * Math.max(1, failStreak))
              scheduleNextPoll(nextDelay)
            }

            const startFallbackPolling = () => {
              if (cancelled || fallbackActive) return
              fallbackActive = true
              // 主动关闭被代理缓冲/假活的 SSE 连接，防止服务端持续抓屏与连接泄漏
              closeEventSource()
              earlyPreviewTimer = clearTimer(earlyPreviewTimer)
              streamWatchdogTimer = clearTimer(streamWatchdogTimer)
              errorFallbackTimer = clearTimer(errorFallbackTimer)
              nudgePollRef.current = () => {
                if (cancelled || !fallbackActive) return
                followUpPollTimer = clearTimer(followUpPollTimer)
              sseRetryTimer = clearTimer(sseRetryTimer)
                if (pullInFlight) {
                  pendingNudge = true
                } else {
                  scheduleNextPoll(60)
                }
                followUpPollTimer = window.setTimeout(() => {
                  followUpPollTimer = null
                  if (cancelled || !fallbackActive) return
                  if (pullInFlight) pendingNudge = true
                  else scheduleNextPoll(0)
                }, 220)
              }
              scheduleNextPoll(20)
              // 降级不是终点：每 12s 重试一次 SSE，收到 meta 就自动切回增量流
              sseRetryTimer = window.setTimeout(() => {
                sseRetryTimer = null
                if (cancelled) return
                openSse()
              }, 12_000)
            }

            // ── 主通道：二进制长连接（Hermes 式）───────────────────────────────────────
            // 一条 fetch 流跑到黑，DSH1 组帧、tile 原始字节直出，不 base64 不 JSON；
            // 读取循环里 await reader.read() 就是反压：客户端读得慢，TCP 窗口自然压住服务端，
            // 服务端再丢旧帧记脏区，不会排队也不会整屏重传。
            const binUrl = botmodeApi(`screen/stream?botId=${encodeURIComponent(modal.botId)}&fmt=webp&bin=1`)
            let binCtrl = null
            let binFailStreak = 0
            const binRetryTimer = { current: null }
            const textDecoder = new window.TextDecoder()

            const makeFrameParser = () => {
              let buf = new Uint8Array(0)
              return (chunk, onFrame) => {
                if (buf.length) {
                  const merged = new Uint8Array(buf.length + chunk.length)
                  merged.set(buf)
                  merged.set(chunk, buf.length)
                  buf = merged
                } else {
                  buf = chunk
                }
                for (;;) {
                  if (buf.length < 8) return
                  // 'D' 'S' 'H' 'K'：服务端空闲心跳，无负载直接跳过
                  if (buf[0] === 0x44 && buf[1] === 0x53 && buf[2] === 0x48 && buf[3] === 0x4b) {
                    const klen = buf[4] | (buf[5] << 8) | (buf[6] << 16) | (buf[7] << 24)
                    if (klen < 0 || klen > 1 << 20) { buf = new Uint8Array(0); return }
                    if (buf.length < 8 + klen) return
                    buf = buf.subarray(8 + klen)
                    continue
                  }
                  // 'D' 'S' 'H' '1'
                  if (buf[0] !== 0x44 || buf[1] !== 0x53 || buf[2] !== 0x48 || buf[3] !== 0x31) {
                    buf = new Uint8Array(0)
                    return
                  }
                  const hlen = buf[4] | (buf[5] << 8) | (buf[6] << 16) | (buf[7] << 24)
                  if (hlen <= 0 || hlen > 1 << 20) { buf = new Uint8Array(0); return }
                  if (buf.length < 8 + hlen) return
                  let header
                  try {
                    header = JSON.parse(textDecoder.decode(buf.subarray(8, 8 + hlen)))
                  } catch (_e) {
                    buf = new Uint8Array(0)
                    return
                  }
                  const base = 8 + hlen
                  const metas = Array.isArray(header.tiles) ? header.tiles : []
                  let need = base
                  for (const t of metas) need = Math.max(need, base + t.o + t.l)
                  if (buf.length < need) return
                  const tiles = metas.map(t => ({
                    x: t.x, y: t.y, w: t.w, h: t.h,
                    blob: buf.subarray(base + t.o, base + t.o + t.l),
                  }))
                  onFrame({
                    type: 'frame', seq: header.seq, full: !!header.full,
                    w: header.w, h: header.h, mime: header.mime || 'image/webp',
                    ts: header.ts, tiles,
                  })
                  buf = buf.subarray(need)
                }
              }
            }

            const openBinaryStream = async () => {
              if (cancelled || binCtrl) return
              binRetryTimer.current = clearTimer(binRetryTimer.current)
              const ctrl = typeof window.AbortController === 'function' ? new window.AbortController() : null
              binCtrl = ctrl
              const parse = makeFrameParser()
              let delivered = 0
              let timedOut = false
              // 中间代理（Cloudflare 隧道/反代）会把 application/octet-stream 缓冲起来不吐，
              // 请求既不报错也不出帧 —— 没有这个超时，客户端就永远停在 Connecting stream。
              let stallTimer = null
              const armStall = (idleMs) => {
                stallTimer = clearTimer(stallTimer)
                stallTimer = window.setTimeout(() => {
                  if (cancelled) return
                  timedOut = true
                  try { ctrl && ctrl.abort() } catch (_e) {}
                }, idleMs)
              }
              armStall(2500)
              try {
                const res = await fetch(binUrl, {
                  credentials: 'include',
                  cache: 'no-store',
                  signal: ctrl ? ctrl.signal : undefined,
                })
                if (!res.ok || !res.body || typeof res.body.getReader !== 'function') {
                  throw new Error(`stream ${res.status}`)
                }
                // 二进制流拿到即为主通道：停 SSE、停轮询、清看门狗
                if (es) closeEventSource()
                if (fallbackActive) {
                  fallbackActive = false
                  fallbackPollRef.current = clearTimer(fallbackPollRef.current)
                  followUpPollTimer = clearTimer(followUpPollTimer)
                }
                streamWatchdogTimer = clearTimer(streamWatchdogTimer)
                errorFallbackTimer = clearTimer(errorFallbackTimer)
                sseRetryTimer = clearTimer(sseRetryTimer)
                const reader = res.body.getReader()
                for (;;) {
                  const { done, value } = await reader.read()
                  if (cancelled || done) break
                  if (!value || value.length === 0) continue
                  armStall(delivered ? 15_000 : 2500)
                  parse(value, (pkt) => {
                    delivered += 1
                    binFailStreak = 0
                    sseFrameSeen = true
                    setErr('')
                    applyFramePacket(pkt)
                  })
                }
                if (!cancelled) throw new Error('stream ended')
              } catch (e) {
                if (cancelled) return
                if (e && e.name === 'AbortError' && !timedOut) return
                if (delivered === 0) {
                  binFailStreak += 1
                  if (binFailStreak === 2 && typeof window.EventSource === 'function') {
                    // 二进制通道拿不到帧：先用 SSE 顶住（老网关/反代剥流场景），SSE 再失败才轮询
                    openSse()
                    return
                  }
                  if (binFailStreak >= 3) {
                    // 三条路都不通才降到 HTTP 条件轮询（保留老路径兜底）
                    startFallbackPolling()
                    return
                  }
                  binRetryTimer.current = window.setTimeout(() => {
                    binRetryTimer.current = null
                    void openBinaryStream()
                  }, 400 * binFailStreak)
                  return
                }
                setErr(e && e.message ? e.message : '画面流断开，正在重连…')
                binRetryTimer.current = window.setTimeout(() => {
                  binRetryTimer.current = null
                  void openBinaryStream()
                }, 500)
                return
              } finally {
                stallTimer = clearTimer(stallTimer)
                if (binCtrl === ctrl) binCtrl = null
              }
            }

            // 按需接入增量帧 SSE 流（老网关/二进制通道不可用时的第二选择）；
            // 若经 Cloudflare/反代缓冲导致假活无首帧，才降级为 HTTP 条件轮询
            const streamUrl = botmodeApi(`screen/stream?botId=${encodeURIComponent(modal.botId)}&fmt=webp`)
            let sseMetaSeen = false
            let sseRetryTimer = null

            const handleSseMessage = (ev) => {
              if (cancelled || !ev.data) return
              let pkt
              try { pkt = JSON.parse(ev.data) } catch (_e) { return }
              if (fallbackActive) {
                // SSE 恢复：立刻停掉轮询，把画面交回增量流
                fallbackActive = false
                fallbackPollRef.current = clearTimer(fallbackPollRef.current)
                followUpPollTimer = clearTimer(followUpPollTimer)
              }
              if (pkt.type === 'meta') {
                sseMetaSeen = true
                streamWatchdogTimer = clearTimer(streamWatchdogTimer)
                if (Number(pkt.fps) > 0) setFpsCap(Number(pkt.fps))
                if (pkt.w > 0 && pkt.h > 0) {
                  screenSizeRef.current = { w: pkt.w, h: pkt.h }
                  const node = canvasRef.current
                  if (node) applySurfaceSize(node, pkt.w, pkt.h)
                }
                return
              }
              if (pkt.type === 'frame') {
                sseFrameSeen = true
                earlyPreviewTimer = clearTimer(earlyPreviewTimer)
                streamWatchdogTimer = clearTimer(streamWatchdogTimer)
                errorFallbackTimer = clearTimer(errorFallbackTimer)
                applyFramePacket(pkt)
              }
            }

            const openSse = () => {
              if (cancelled) return
              closeEventSource()
              sseMetaSeen = false
              sseFrameSeen = false
              es = new window.EventSource(streamUrl, { withCredentials: true })
              es.onmessage = handleSseMessage
              es.onerror = () => {
                if (cancelled) return
                if (!sseMetaSeen || (es && es.readyState === window.EventSource.CLOSED)) {
                  startFallbackPolling()
                  return
                }
                if (!errorFallbackTimer) {
                  errorFallbackTimer = window.setTimeout(() => {
                    errorFallbackTimer = null
                    if (!cancelled && !fallbackActive) startFallbackPolling()
                  }, 4000)
                }
              }
              earlyPreviewTimer = window.setTimeout(() => {
                earlyPreviewTimer = null
                if (!cancelled && !sseFrameSeen) void pullPreviewOnce({ ignoreEtag: true })
              }, 500)
              // 冷启动可能 3-5s：只有连 meta 都拿不到才判定 SSE 假活，且不再永久降级
              streamWatchdogTimer = window.setTimeout(() => {
                streamWatchdogTimer = null
                if (!cancelled && !sseMetaSeen && !fallbackActive) startFallbackPolling()
              }, 10_000)
            }

            // ── A 方案：直连网关 WS（画面下行 + 输入上行同一条连接）──
            // 1) 本机回环页（http://127.0.0.1 / localhost）优先直连网关 ws://127.0.0.1:6200/ws/screens/...，零中转零 base64；
            // 2) 公网隧道 / 反向代理页走同源 /gw/* 直通网关；
            // 3) 全部 WS 不可达时（如局域网直连 DSH 3080），非隧道场景优先回退到二进制流 openBinaryStream()，绝不跳过直接落入慢速 SSE！
            const isLoopbackHost = (h) => h === '127.0.0.1' || h === 'localhost' || h === '[::1]' || h === '::1'
            const tunnelledHost = /(^|\.)(trycloudflare\.com|ngrok\.io|ngrok-free\.app|ngrok\.app)$/.test(location.hostname)
            const gwCandidates = (() => {
              const wsRaw = modal.gatewayWsUrl || ''
              const raw = wsRaw || modal.gatewayStreamUrl || ''
              if (!raw) return []
              try {
                const u = new URL(raw)
                const token = u.searchParams.get('token')
                if (!token) return []
                let path = `${u.pathname}${u.search}`
                if (!wsRaw) {
                  const hit = u.pathname.match(/^\/api\/screens\/([^/]+)\/stream$/)
                  if (hit) path = `/ws/screens/${hit[1]}/stream?token=${encodeURIComponent(token)}`
                }
                const sep = path.includes('?') ? '&' : '?'
                const suffix = `${sep}fmt=webp&bin=1`
                const proto = location.protocol === 'https:' ? 'wss' : 'ws'
                const list = []
                const directProto = u.protocol === 'https:' || u.protocol === 'wss:' ? 'wss' : 'ws'
                const sameOriginProxyUrl = `${proto}://${location.host}/gw${path}${suffix}`
                const directUrl = `${directProto}://${u.host}${path}${suffix}`
                const pageIsLoopback = isLoopbackHost(location.hostname)
                  // DSH 桌面壳（dsh-app://）本身跑在网关同机，可直连回环 ws，无需 /gw。
                  || location.protocol === 'dsh-app:'
                  || Boolean(typeof window !== 'undefined' && window.dshDesktop && window.dshDesktop.fileActions)
                const targetIsLoopback = isLoopbackHost(u.hostname)
                // 本机回环页 / DSH 桌面壳访问本机回环网关：优先零跳直连 ws://127.0.0.1:6200
                if (pageIsLoopback && targetIsLoopback
                  && (location.protocol === 'http:' || location.protocol === 'dsh-app:' || location.protocol === 'file:' || directProto === 'wss')) {
                  list.push(directUrl)
                }
                // 隧道/反代或非回环场景尝试同源 /gw 转发
                if (!list.includes(sameOriginProxyUrl)) {
                  list.push(sameOriginProxyUrl)
                }
                return list
              } catch (_e) { return [] }
            })()
            let gwWs = null
            let gwFrameSeen = false
            let gwReconnectTimer = null
            let gwActiveUrl = ''
            let fallbackStarted = false
            const stopOtherTransports = () => {
              if (es) { try { es.close() } catch (_e) {} }
              if (binCtrl) { try { binCtrl.abort() } catch (_e) {} }
              binRetryTimer.current = clearTimer(binRetryTimer.current)
              errorFallbackTimer = clearTimer(errorFallbackTimer)
              streamWatchdogTimer = clearTimer(streamWatchdogTimer)
            }
            const startHttpFallback = () => {
              if (cancelled || fallbackStarted || gwFrameSeen) return
              fallbackStarted = true
              const canBinary = !tunnelledHost && typeof window.fetch === 'function' && Boolean(window.ReadableStream)
              if (canBinary) {
                void openBinaryStream()
                return
              }
              if (typeof window.EventSource === 'function') {
                openSse()
              } else {
                startFallbackPolling()
              }
            }
            const openGatewayWs = (candidateIdx = 0) => {
              if (cancelled || gwCandidates.length === 0) return false
              const url = gwActiveUrl || gwCandidates[candidateIdx]
              if (!url) return false
              let ws
              try { ws = new window.WebSocket(url) } catch (_e) {
                if (!gwActiveUrl && candidateIdx + 1 < gwCandidates.length) return openGatewayWs(candidateIdx + 1)
                return false
              }
              ws.binaryType = 'arraybuffer'
              gwWs = ws
              gatewaySocket.current = ws
              gatewaySocket.botId = modal.botId
              const parse = makeFrameParser()
              const onPacket = (pkt) => {
                gwFrameSeen = true
                gwActiveUrl = url
                gatewaySocket.frames += 1
                earlyPreviewTimer = clearTimer(earlyPreviewTimer)
                setErr('')
                if (Number.isFinite(pkt.w) && Number.isFinite(pkt.h) && pkt.w > 0 && pkt.h > 0) {
                  const size = screenSizeRef.current
                  if (size.w !== pkt.w || size.h !== pkt.h) screenSizeRef.current = { w: pkt.w, h: pkt.h }
                }
                stopOtherTransports()
                applyFramePacket(pkt)
              }
              let firstFrameTimer = window.setTimeout(() => {
                firstFrameTimer = null
                if (cancelled || gwFrameSeen) return
                // WS 握手成了但超时没帧：关闭当前候选并切下一候选或二进制流兜底
                try { ws.close() } catch (_e) {}
              }, 3000)
              // 冷启动先拿一帧缓存预览垫上：真实全帧要等显示会话起来，别让用户干看黑屏
              if (!earlyPreviewTimer) {
                earlyPreviewTimer = window.setTimeout(() => {
                  earlyPreviewTimer = null
                  if (!cancelled && !gwFrameSeen) void pullPreviewOnce({ ignoreEtag: true })
                }, 400)
              }
              ws.onmessage = (ev) => {
                if (cancelled) return
                const data = ev.data
                if (typeof data === 'string') {
                  let pkt = null
                  try { pkt = JSON.parse(data) } catch (_e) { return }
                  if (pkt && pkt.type === 'meta') {
                    gwActiveUrl = url
                    firstFrameTimer = clearTimer(firstFrameTimer)
                    if (Number(pkt.fps) > 0) setFpsCap(Number(pkt.fps))
                    if (pkt.w > 0 && pkt.h > 0) screenSizeRef.current = { w: pkt.w, h: pkt.h }
                  }
                  return
                }
                if (!(data instanceof ArrayBuffer)) return
                firstFrameTimer = clearTimer(firstFrameTimer)
                parse(new Uint8Array(data), onPacket)
              }
              ws.onerror = () => {
                if (gwFrameSeen) setErr('画面通道（WS）连接中断，正在重连…')
              }
              ws.onclose = () => {
                firstFrameTimer = clearTimer(firstFrameTimer)
                if (gatewaySocket.current === ws) gatewaySocket.current = null
                if (cancelled) return
                if (!gwFrameSeen) {
                  if (!gwActiveUrl && candidateIdx + 1 < gwCandidates.length) {
                    openGatewayWs(candidateIdx + 1)
                    return
                  }
                  startHttpFallback()
                  return
                }
                gwReconnectTimer = window.setTimeout(() => {
                  gwReconnectTimer = null
                  if (!cancelled) openGatewayWs(0)
                }, 600)
              }
              return true
            }

            // 启动顺序：直连网关 WS / 同源 /gw WS → 二进制长连接 → SSE → 条件轮询
            const wsStarted = openGatewayWs(0)
            if (!wsStarted) {
              startHttpFallback()
            }

            return () => {
              cancelled = true
              paintGen += 1
              nudgePollRef.current = null
              // A 方案：拆掉网关 WS，不留悬挂连接（否则重开又叠一条）
              if (gwReconnectTimer) clearTimer(gwReconnectTimer)
              gwReconnectTimer = null
              if (gwWs) {
                try { gwWs.close(1000, 'modal closed') } catch (_e) { /* ignore */ }
                gwWs = null
              }
              if (gatewaySocket.current && gatewaySocket.botId === modal.botId) {
                gatewaySocket.current = null
                gatewaySocket.botId = ''
              }
              closeEventSource()
              binRetryTimer.current = clearTimer(binRetryTimer.current)
              if (binCtrl) {
                try { binCtrl.abort() } catch (_e) { /* ignore */ }
                binCtrl = null
              }
              if (pollAbort) {
                try { pollAbort.abort() } catch (_e) { /* ignore */ }
                pollAbort = null
              }
              earlyPreviewTimer = clearTimer(earlyPreviewTimer)
              noticeTimer = clearTimer(noticeTimer)
              streamWatchdogTimer = clearTimer(streamWatchdogTimer)
              errorFallbackTimer = clearTimer(errorFallbackTimer)
              followUpPollTimer = clearTimer(followUpPollTimer)
              fallbackPollRef.current = clearTimer(fallbackPollRef.current)
              moveFlushTimerRef.current = clearTimer(moveFlushTimerRef.current)
              if (hoverStateRef.current.timer) {
                window.clearTimeout(hoverStateRef.current.timer)
                hoverStateRef.current.timer = null
              }
              hoverStateRef.current.pending = null
              inputPumpRef.current.move = null
              inputPumpRef.current.events = []
              inputPumpRef.current.inFlight = false
            }
          }, [modal && modal.botId])

          if (!modal) return null

          const dispatchInput = async (input) => {
            if (onScreenInput) return onScreenInput(modal.botId, input)
            return onCommand('screen.human_input', { botId: modal.botId, input })
          }

          // —— 覆盖式单飞输入（反压式，对标 Hermes 单链路 await）——
          // 在途请求永远只有 1 个；指针位移只保留最新状态（中间帧直接丢），离散事件（按下/抬起/
          // 按键/滚轮）走小 FIFO 保证顺序。慢链路下的延迟上限 = 1×RTT，不会像串行队列那样越拖越远。
          const inputPump = inputPumpRef.current

          const pumpInput = async () => {
            if (inputPump.inFlight) return
            let next = inputPump.events.shift() || null
            if (!next && inputPump.move) {
              next = inputPump.move
              inputPump.move = null
            }
            if (!next) return
            inputPump.inFlight = true
            setErr('')
            try {
              if (legacyModeRef.current && (next.kind === 'mousedown' || next.kind === 'move' || next.kind === 'move_batch')) {
                // 老网关只认 click：拖动退化成抬起时补一次 click
              } else if (legacyModeRef.current && next.kind === 'mouseup') {
                await dispatchInput({ kind: 'click', x: next.x, y: next.y, rx: next.rx, ry: next.ry, button: next.button || 1 })
              } else {
                await dispatchInput(next)
              }
            } catch (e) {
              const msg = e && e.message ? e.message : String(e)
              if (msg.includes('unknown human_input kind') && (next.kind === 'mousedown' || next.kind === 'mouseup' || next.kind === 'move' || next.kind === 'move_batch')) {
                legacyModeRef.current = true
                if (next.kind === 'mouseup') {
                  await dispatchInput({ kind: 'click', x: next.x, y: next.y, button: next.button || 1 }).catch(() => undefined)
                }
              } else {
                setErr(msg)
              }
            } finally {
              inputPump.inFlight = false
            }
            // 有积压就立刻续发；空闲时不补 nudge（画面靠流自己推）
            if (inputPump.move || inputPump.events.length > 0) void pumpInput()
          }

          const sendInput = (input) => {
            if (inputPump.events.length > 24) inputPump.events.shift() // 离散事件也不允许无限堆积
            if (input.kind === 'move' || input.kind === 'move_batch') {
              // 覆盖：只保留最新指针状态，中间位移丢掉（服务端要的是终点，不是轨迹）
              inputPump.move = input
            } else {
              inputPump.events.push(input)
            }
            void pumpInput()
          }

          // 零开销系统光标 + 归一化比例坐标映射 (rx = x / canvasWidth, ry = y / canvasHeight)
          const mapRatio = (event) => {
            const node = canvasRef.current
            if (!node) return null
            const rect = node.getBoundingClientRect()
            if (rect.width <= 0 || rect.height <= 0) return null
            const sw = screenSizeRef.current.w || 1280
            const sh = screenSizeRef.current.h || 720
            const scale = Math.min(rect.width / sw, rect.height / sh)
            const drawW = sw * scale
            const drawH = sh * scale
            const offX = rect.left + (rect.width - drawW) / 2
            const offY = rect.top + (rect.height - drawH) / 2
            const rx = Math.max(0, Math.min(1, Number(((event.clientX - offX) / drawW).toFixed(5))))
            const ry = Math.max(0, Math.min(1, Number(((event.clientY - offY) / drawH).toFixed(5))))
            const x = Math.round(rx * (sw - 1))
            const y = Math.round(ry * (sh - 1))
            return { rx, ry, x, y }
          }

          const flushPendingMoves = () => {
            if (moveFlushTimerRef.current) {
              window.clearTimeout(moveFlushTimerRef.current)
              moveFlushTimerRef.current = null
            }
            const pending = dragRef.current.pendingMoves
            if (!pending || pending.length === 0) return
            dragRef.current.pendingMoves = []
            void sendInput({ kind: 'move_batch', normalized: true, points: pending })
          }

          const handlePointerDown = (event) => {
            if (event.button > 2 && event.pointerType === 'mouse') return
            event.preventDefault()
            const node = canvasRef.current
            if (node) {
              try { node.focus({ preventScroll: true }) } catch (_e) { /* ignore */ }
              try { node.setPointerCapture(event.pointerId) } catch (_e) { /* ignore */ }
            }
            const pos = mapRatio(event)
            if (!pos) return
            const button = event.button === 2 ? 3 : event.button === 1 ? 2 : 1
            dragRef.current = {
              active: true,
              pointerId: event.pointerId,
              button,
              lastRatio: pos,
              pendingMoves: [],
            }
            void sendInput({ kind: 'mousedown', rx: pos.rx, ry: pos.ry, x: pos.x, y: pos.y, button })
          }

          // 悬停也同步远端光标（WS 直连 24ms / HTTP 单飞 40ms 节流 + 走覆盖式 sendInput）：
          // 绝不绕过单飞泵并发打 POST /screen/input，避免占满浏览器 HTTP/1.1 连接池饿死画面流。
          const hoverRef = hoverStateRef.current
          const sendMoveNow = (payload) => {
            sendInput(payload)
            // nudgePollRef 只在 HTTP 轮询兜底模式下非空：走流时不会触发，也就不抢带宽
            if (fallbackPollRef.current && nudgePollRef.current) nudgePollRef.current()
          }
          const queueHoverMove = (pos) => {
            const now = (typeof performance !== 'undefined' ? performance.now() : Date.now())
            const wsOpen = Boolean(gatewaySocket.current && gatewaySocket.current.readyState === 1 && gatewaySocket.botId === modal.botId)
            const intervalMs = wsOpen ? 24 : 40
            const payload = { kind: 'move', rx: pos.rx, ry: pos.ry, x: pos.x, y: pos.y }
            if (now - hoverRef.lastAt >= intervalMs) {
              hoverRef.lastAt = now
              hoverRef.pending = null
              if (hoverRef.timer) { window.clearTimeout(hoverRef.timer); hoverRef.timer = null }
              sendMoveNow(payload)
              return
            }
            hoverRef.pending = payload
            if (!hoverRef.timer) {
              hoverRef.timer = window.setTimeout(() => {
                hoverRef.timer = null
                const pending = hoverRef.pending
                hoverRef.pending = null
                if (pending) {
                  hoverRef.lastAt = (typeof performance !== 'undefined' ? performance.now() : Date.now())
                  sendMoveNow(pending)
                }
              }, intervalMs)
            }
          }

          const handlePointerMove = (event) => {
            const pos0 = mapRatio(event)
            if (!pos0) return
            if (!dragRef.current.active || dragRef.current.pointerId !== event.pointerId) {
              queueHoverMove(pos0)
              return
            }
            const pos = pos0
            const prev = dragRef.current.lastRatio
            if (!prev || prev.x !== pos.x || prev.y !== pos.y) {
              dragRef.current.lastRatio = pos
              dragRef.current.pendingMoves.push([pos.rx, pos.ry])
              if (!moveFlushTimerRef.current) {
                moveFlushTimerRef.current = window.setTimeout(flushPendingMoves, 16)
              }
            }
          }

          const finishPointer = (event) => {
            if (!dragRef.current.active || dragRef.current.pointerId !== event.pointerId) return
            const node = canvasRef.current
            if (node) {
              try {
                if (node.hasPointerCapture && node.hasPointerCapture(event.pointerId)) {
                  node.releasePointerCapture(event.pointerId)
                }
              } catch (_e) { /* ignore */ }
            }
            flushPendingMoves()
            const pos = mapRatio(event) || dragRef.current.lastRatio
            const button = dragRef.current.button
            dragRef.current = { active: false, pointerId: null, button: 1, lastRatio: null, pendingMoves: [] }
            if (pos) {
              void sendInput({ kind: 'mouseup', rx: pos.rx, ry: pos.ry, x: pos.x, y: pos.y, button })
            }
          }

          const handleKeyDown = (event) => {
            if (event.target !== canvasRef.current) return
            if (event.key === 'Shift' || event.key === 'Control' || event.key === 'Alt' || event.key === 'Meta') return
            const SPECIAL_KEYS = {
              Enter: 'Return',
              Backspace: 'BackSpace',
              Escape: 'Escape',
              Tab: 'Tab',
              Delete: 'Delete',
              ArrowUp: 'Up',
              ArrowDown: 'Down',
              ArrowLeft: 'Left',
              ArrowRight: 'Right',
              Home: 'Home',
              End: 'End',
              PageUp: 'Prior',
              PageDown: 'Next',
              ' ': 'space',
            }
            const mapped = SPECIAL_KEYS[event.key]
            if (event.ctrlKey || event.altKey) {
              const base = mapped || (event.key.length === 1 ? event.key.toLowerCase() : '')
              if (!base) return
              event.preventDefault()
              const combo = `${event.ctrlKey ? 'ctrl+' : ''}${event.altKey ? 'alt+' : ''}${base}`
              void sendInput({ kind: 'key', combo })
              return
            }
            if (mapped) {
              event.preventDefault()
              void sendInput({ kind: 'key', combo: mapped })
              return
            }
            if (event.key.length === 1 && !event.metaKey) {
              event.preventDefault()
              void sendInput({ kind: 'type', text: event.key, press_enter: false })
            }
          }

          // 缩小/收起虚拟屏即属于归还状态：立即释放控制权并交还给 Bot
          const shrinkAndRelease = async () => {
            if (busy) return
            setBusy(true)
            setErr('')
            try {
              if (modal.helpId) {
                await onCommand('screen.help.decide', { helpId: modal.helpId, decision: 'release', note })
              } else {
                await onCommand('screen.release', { botId: modal.botId })
              }
              onClose()
            } catch (e) {
              setErr(e && e.message ? e.message : String(e))
            } finally {
              setBusy(false)
            }
          }

          const sendText = async (event) => {
            event.preventDefault()
          }

          // 逐字符实时上屏：找出新旧文本的最长公共前缀，删掉的字符发 BackSpace，
          // 新增的字符一次性发 type。中文输入法组合期间不发，compositionend 再补发。
          const flushTypedText = async (nextValue) => {
            const value = typeof nextValue === 'string' ? nextValue : ''
            const prev = syncedTextRef.current || ''
            if (value === prev) return
            let i = 0
            const max = Math.min(prev.length, value.length)
            while (i < max && prev[i] === value[i]) i += 1
            const removed = prev.length - i
            const added = value.slice(i)
            syncedTextRef.current = value
            if (removed > 0) {
              for (let k = 0; k < Math.min(removed, 32); k += 1) {
                void sendInput({ kind: 'key', combo: 'BackSpace' })
              }
            }
            if (added) void sendInput({ kind: 'type', text: added, press_enter: false })
          }

          const focusKeyboard = () => {
            const el = keyboardRef.current
            if (!el) return
            el.focus()
            const len = el.value ? el.value.length : 0
            try { el.setSelectionRange(len, len) } catch (_e) { /* ignore */ }
          }

          const pressEnterAndClear = () => {
            void sendInput({ kind: 'key', combo: 'Return' })
            const el = keyboardRef.current
            if (el) el.value = ''
            syncedTextRef.current = ''
          }

          const applyZoom = (next) => {
            const value = Math.max(1, Math.min(4, Math.round(next * 100) / 100))
            zoomRef.current = value
            const node = canvasRef.current
            const size = screenSizeRef.current
            if (node && size.w > 0) applySurfaceSize(node, size.w, size.h, true)
          }

          const canvasEl = h('canvas', {
            ref: canvasRef,
            className: 'bm-modal-canvas',
            width: screenSizeRef.current.w,
            height: screenSizeRef.current.h,
            tabIndex: 0,
            'aria-label': modal.botId,
            onPointerDown: handlePointerDown,
            onPointerMove: handlePointerMove,
            onPointerUp: finishPointer,
            onPointerCancel: finishPointer,
            onLostPointerCapture: finishPointer,
            onContextMenu: (e) => { e.preventDefault() },
            onWheel: (e) => {
              e.preventDefault()
              const pos = mapRatio(e)
              if (!pos) return
              const clicks = e.deltaY > 0 ? 3 : -3
              void sendInput({ kind: 'scroll', rx: pos.rx, ry: pos.ry, x: pos.x, y: pos.y, clicks })
            },
            onKeyDown: handleKeyDown,
          })
          const hudEl = h('div', { className: 'bm-screen-hud' },
            h('span', { className: 'bm-screen-hud-chip' },
              `${t('screen.hudFps')} `, h('strong', null, `${hud.fps || '—'}${fpsCap ? ` / ${fpsCap}` : ''}`)),
            h('span', { className: 'bm-screen-hud-chip', 'data-warn': hud.latency > 600 ? '1' : '0' },
              `${t('screen.hudLatency')} `, h('strong', null, hud.latency ? `${hud.latency}ms` : '—'), ` ${t('screen.hudTarget')}`))
          const barEl = h('form', { className: 'bm-modal-bar', onSubmit: (e) => { e.preventDefault() } },
            h('input', {
              className: 'bm-help-note',
              ref: keyboardRef,
              placeholder: t('screen.typeLivePlaceholder'),
              autocomplete: 'off',
              autocapitalize: 'off',
              spellCheck: false,
              enterKeyHint: 'send',
              onInput: (e) => { if (!composingRef.current) void flushTypedText(e.target.value) },
              onCompositionStart: () => { composingRef.current = true },
              onCompositionEnd: (e) => { composingRef.current = false; void flushTypedText(e.target.value) },
              onKeyDown: (e) => {
                if (e.key === 'Enter' || e.keyCode === 13) { e.preventDefault(); pressEnterAndClear() }
              },
            }),
            h('button', { type: 'button', className: 'bm-btn small primary', onClick: focusKeyboard }, t('screen.typeKeyboard')),
            h('button', { type: 'button', className: 'bm-btn small', onClick: pressEnterAndClear }, 'Enter'),
            h('button', { type: 'button', className: 'bm-btn small', onClick: () => applyZoom((zoomRef.current || 1) - 0.5) }, '−'),
            h('button', { type: 'button', className: 'bm-btn small', onClick: () => applyZoom((zoomRef.current || 1) + 0.5) }, '＋'),
            h('button', { type: 'button', className: 'bm-btn small', onClick: () => applyZoom(1) }, '适应'),
            ['Return', 'Tab', 'Escape', 'BackSpace', 'ctrl+l', 'ctrl+r'].map(combo => h('button', {
              key: combo,
              type: 'button',
              className: 'bm-btn small',
              onClick: () => void sendInput({ kind: 'key', combo }),
            }, combo)),
            h('button', { type: 'button', className: 'bm-btn small', onClick: () => void sendInput({ kind: 'open_app', app: 'chrome' }) }, t('screen.browser')),
            h('button', { type: 'button', className: 'bm-btn small', onClick: () => void sendInput({ kind: 'open_app', app: 'terminal' }) }, t('screen.terminal')),
            h('button', { type: 'button', className: 'bm-btn small', onClick: () => void sendInput({ kind: 'open_app', app: 'files' }) }, t('screen.filesApp')))
          const errEl = err ? h('div', { className: 'bm-error', style: { margin: '0 14px 8px' } }, err) : null

          const modalReasonLabel = modal.reasonLabel || (modal.category ? resolveHelpReasonLabel(modal) : '')
          const modalReasonText = modal.reasonSummary || modal.reason || ''
          const modalHeadReason = modalReasonLabel || modalReasonText
            ? h('div', { className: 'bm-help-head', style: { flex: 1, minWidth: 0, overflow: 'hidden' } },
              modalReasonLabel
                ? h('span', { className: 'bm-help-badge' }, `${t('screen.helpReasonPrefix')} · ${modalReasonLabel}`)
                : null,
              modalReasonText
                ? h('span', { className: 'bm-muted', style: { flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title: modalReasonText }, modalReasonText)
                : null)
            : h('span', { style: { flex: 1 } })

          if (inline) {
            // 内嵌到“屏幕”标签页：不再用遮罩弹层，直接铺满标签内容区。
            return h('div', {
              className: 'bm-screen-tab-inline',
              style: { display: 'flex', flexDirection: 'column', flex: '1 1 auto', minHeight: 0, height: '100%' },
            },
            h('div', { className: 'bm-modal-head' },
              h('span', { className: 'bm-screen-dot', 'data-state': (screen && screen.state) || 'HUMAN_TAKEOVER' }),
              h('strong', { style: { fontSize: '13px' } }, `${modal.botName || modal.botId} · ${t('screen.takeoverState')}`),
              modalHeadReason,
              popoutUrl
                ? h('button', { type: 'button', className: 'bm-btn small', onClick: () => { try { if (onPopout) onPopout(popoutUrl) } catch (_e) { /* ignore */ } } }, t('screen.popout'))
                : null,
              h('button', { type: 'button', className: 'bm-btn small primary', onClick: () => { try { if (onClose) onClose() } catch (_e) { /* ignore */ } } }, t('screen.tabCloseRelease'))),
            h('div', { className: 'bm-modal-stage', style: { flex: '1 1 auto', minHeight: 0 } }, canvasEl, hudEl),
            barEl,
            errEl,
            h('div', { className: 'bm-modal-foot' },
              h('span', { className: 'bm-muted', style: { marginRight: 'auto' } }, t('screen.tabHint'))))
          }

          return h('div', { className: 'bm-modal-backdrop', onClick: (e) => { if (e.target === e.currentTarget) void shrinkAndRelease() } },
            h('div', { className: 'bm-modal' },
              h('div', { className: 'bm-modal-head' },
                h('span', { className: 'bm-screen-dot', 'data-state': (screen && screen.state) || 'HUMAN_TAKEOVER' }),
                h('strong', { style: { fontSize: '13px' } }, `${modal.botName || modal.botId} · ${t('screen.takeoverState')}`),
                modalHeadReason,
                (() => {
                  const raw = modal.gatewayStreamUrl
                  if (!raw) return null
                  try {
                    const u = new URL(raw, window.location.href)
                    const isLoopbackTarget = u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '[::1]'
                    const isLoopbackPage = window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost' || window.location.hostname === '[::1]'
                    if (isLoopbackTarget && !isLoopbackPage) return null
                  } catch (_e) { /* keep */ }
                  return h('a', {
                    className: 'bm-btn small',
                    href: raw,
                    target: '_blank',
                    rel: 'noreferrer',
                    style: { textDecoration: 'none' },
                  }, t('screen.openVnc'))
                })(),
                h('button', { type: 'button', className: 'bm-btn small primary', disabled: busy, onClick: () => void shrinkAndRelease() }, `⤡ ${t('screen.shrinkRelease')}`)),
              h('div', { className: 'bm-modal-stage' }, canvasEl, hudEl),
              barEl,
              errEl,
              h('div', { className: 'bm-modal-foot' },
                h('span', { className: 'bm-muted', style: { marginRight: 'auto' } }, t('screen.modalHint')),
                h('input', {
                  className: 'bm-help-note',
                  style: { maxWidth: '280px' },
                  value: note,
                  placeholder: t('screen.helpNotePlaceholder'),
                  onChange: e => setNote(e.target.value),
                }),
                h('button', { type: 'button', className: 'bm-btn primary', disabled: busy, onClick: () => void shrinkAndRelease() }, t('screen.helpRelease')))))
        }

        /* ---- Routine schedule helpers -------------------------------------------------------
           The rail card and the create form share these so nobody has to type cron by hand:
           the form speaks "every day / weekly / one date / run count" and these turn that into
           the Host's schedule object, a readable summary, and a next-run preview. */
        const routinePad2 = (value) => String(value).padStart(2, '0')

        const routineZone = (() => {
          try {
            return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai'
          } catch (_error) {
            return 'Asia/Shanghai'
          }
        })()

        const routineStamp = (value) => {
          const date = value instanceof Date ? value : new Date(value)
          if (!Number.isFinite(date.getTime())) return ''
          const now = new Date()
          const clock = `${routinePad2(date.getHours())}:${routinePad2(date.getMinutes())}`
          const day = `${routinePad2(date.getMonth() + 1)}-${routinePad2(date.getDate())}`
          return date.getFullYear() === now.getFullYear() ? `${day} ${clock}` : `${date.getFullYear()}-${day} ${clock}`
        }

        const routineCronFields = (cron) => {
          const fields = String(cron || '').trim().split(/\s+/)
          return fields.length === 5 ? fields : null
        }

        const routineClockOf = (cron) => {
          const fields = routineCronFields(cron)
          if (!fields) return ''
          const [minute, hour] = fields
          if (!/^\d{1,2}$/.test(minute) || !/^\d{1,2}$/.test(hour)) return ''
          return `${routinePad2(Number(hour))}:${routinePad2(Number(minute))}`
        }

        const routineWeekdayList = (field) => {
          const list = []
          for (const chunk of String(field || '').split(',')) {
            const range = /^(\d)-(\d)$/.exec(chunk.trim())
            if (range) {
              for (let day = Number(range[1]); day <= Number(range[2]); day += 1) list.push(day)
              continue
            }
            if (/^\d$/.test(chunk.trim())) list.push(Number(chunk))
          }
          return [...new Set(list)].sort((left, right) => left - right)
        }

        const routineWeekdayText = (field, t) => routineWeekdayList(field)
          .map(day => t(`routine.wd${day}`))
          .join(' ')

        /** Readable summary of a stored routine: "每天 14:10", "每周 周一 周三 09:00", "单次 12-01 14:10". */
        const routineSummary = (routine, t) => {
          const schedule = routine && routine.schedule && typeof routine.schedule === 'object' ? routine.schedule : {}
          const kind = schedule.kind || (routine && routine.cron ? 'cron' : '')
          if (kind === 'at' && schedule.at) return `${t('routine.once')} · ${routineStamp(schedule.at)}`
          if (kind === 'every' && Number(schedule.everyMs) > 0) {
            const minutes = Math.max(1, Math.round(Number(schedule.everyMs) / 60_000))
            if (minutes % 1440 === 0) return t('routine.everyDays', { n: minutes / 1440 })
            if (minutes % 60 === 0) return t('routine.everyHours', { n: minutes / 60 })
            return t('routine.everyMinutes', { n: minutes })
          }
          const cron = (kind === 'cron' ? schedule.cron : '') || (routine && routine.cron) || ''
          const fields = routineCronFields(cron)
          const clock = routineClockOf(cron)
          if (!fields || clock === '') return cron || '—'
          const [, , dom, , dow] = fields
          if (dom === '*' && dow === '*') return t('routine.summaryDaily', { time: clock })
          if (dom === '*' && dow !== '*') return t('routine.summaryWeekly', { days: routineWeekdayText(dow, t), time: clock })
          if (dom !== '*' && dow === '*') return t('routine.summaryMonthly', { dom, time: clock })
          return cron
        }

        const routineBadge = (routine, t) => {
          if (routine.enabled) return { state: 'active', label: t('routine.badgeActive') }
          if (routine.pausedReason === 'completed') return { state: 'done', label: t('routine.badgeDone') }
          return { state: 'paused', label: t('routine.badgePaused') }
        }

        const routineTodayISO = () => {
          const now = new Date()
          return `${now.getFullYear()}-${routinePad2(now.getMonth() + 1)}-${routinePad2(now.getDate())}`
        }

        /**
         * The manual routine form: name, instruction, schedule (每天 / 每周 / 指定日期 / cron) and an
         * optional run count (blank = unlimited). `onSubmit` receives the exact Host payload —
         * { name, prompt, schedule, tz, repeat } — and `onPreview` the next-run preview.
         */
        /** Routine contract fields (prompts.chat: what a routine must specify when nobody is watching). */
        const EMPTY_ROUTINE_CONTRACT = { inputs: '', output: '', allowed: '', approval: '', failure: '' }
        const ROUTINE_CONTRACT_FIELDS = [
          ['inputs', 'routine.contractInputs', 'routine.contractInputsPlaceholder'],
          ['output', 'routine.contractOutput', 'routine.contractOutputPlaceholder'],
          ['allowed', 'routine.contractAllowed', 'routine.contractAllowedPlaceholder'],
          ['approval', 'routine.contractApproval', 'routine.contractApprovalPlaceholder'],
          ['failure', 'routine.contractFailure', 'routine.contractFailurePlaceholder'],
        ]

        function RoutineComposer(props) {
          const t = useT()
          const initial = props.initial || null
          const [name, setName] = useState(initial ? initial.name : '')
          const [prompt, setPrompt] = useState(initial ? initial.prompt : '')
          const [freq, setFreq] = useState('daily')
          const [days, setDays] = useState([new Date().getDay()])
          const [date, setDate] = useState(routineTodayISO())
          const [time, setTime] = useState('09:00')
          const [cronText, setCronText] = useState('0 9 * * 1-5')
          const [runs, setRuns] = useState('')
          const [contract, setContract] = useState(() => ({ ...EMPTY_ROUTINE_CONTRACT, ...(initial && initial.contract ? initial.contract : {}) }))
          const setContractField = (key, value) => setContract(prev => ({ ...prev, [key]: value }))
          const [preview, setPreview] = useState(null)
          const [error, setError] = useState('')
          const [busy, setBusy] = useState(false)

          const draft = useMemo(() => {
            const clock = /^(\d{1,2}):(\d{2})$/.exec(time)
            const hour = clock ? Number(clock[1]) : NaN
            const minute = clock ? Number(clock[2]) : NaN
            const clockOk = Number.isFinite(hour) && Number.isFinite(minute) && hour <= 23 && minute <= 59
            let schedule = null
            let problem = ''
            if (freq === 'cron') {
              if (!routineCronFields(cronText)) problem = t('routine.errCron')
              else schedule = { kind: 'cron', cron: String(cronText).trim().replace(/\s+/g, ' '), tz: routineZone }
            } else if (freq === 'once') {
              const when = new Date(`${date}T${routinePad2(hour)}:${routinePad2(minute)}:00`)
              if (!clockOk) problem = t('routine.errTime')
              else if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(when.getTime())) problem = t('routine.errDate')
              else if (when.getTime() <= Date.now()) problem = t('routine.errPast')
              else schedule = { kind: 'at', at: `${date} ${routinePad2(hour)}:${routinePad2(minute)}`, tz: routineZone }
            } else if (!clockOk) {
              problem = t('routine.errTime')
            } else if (freq === 'weekly' && days.length === 0) {
              problem = t('routine.errDays')
            } else {
              const sorted = [...days].sort((left, right) => left - right)
              schedule = {
                kind: 'cron',
                cron: freq === 'weekly' ? `${minute} ${hour} * * ${sorted.join(',')}` : `${minute} ${hour} * * *`,
                tz: routineZone,
              }
            }
            const trimmed = String(runs).trim()
            const count = trimmed === '' ? null : Number(trimmed)
            const countOk = count === null || (Number.isFinite(count) && count >= 1 && Math.trunc(count) === count)
            if (!countOk) problem = problem || t('routine.errRuns')
            return {
              schedule: problem === '' ? schedule : null,
              problem,
              repeat: freq === 'once' ? null : (countOk ? count : null),
            }
          }, [freq, days, date, time, cronText, runs, t])

          const previewKey = draft.schedule ? JSON.stringify(draft.schedule) : ''
          useEffect(() => {
            if (!previewKey || typeof props.onPreview !== 'function') {
              setPreview(null)
              return undefined
            }
            let alive = true
            const timer = window.setTimeout(() => {
              Promise.resolve()
                .then(() => props.onPreview(JSON.parse(previewKey)))
                .then((result) => { if (alive) setPreview(result || null) })
                .catch(() => { if (alive) setPreview(null) })
            }, 250)
            return () => {
              alive = false
              window.clearTimeout(timer)
            }
          }, [previewKey])

          const submit = async (event) => {
            event.preventDefault()
            if (busy) return
            if (!name.trim()) { setError(t('routine.errName')); return }
            if (!prompt.trim()) { setError(t('routine.errPrompt')); return }
            if (draft.problem) { setError(draft.problem); return }
            setBusy(true)
            setError('')
            try {
              await props.onSubmit({
                name: name.trim(),
                prompt: prompt.trim(),
                contract,
                schedule: draft.schedule,
                tz: routineZone,
                repeat: draft.repeat,
              })
              setName('')
              setPrompt('')
              setRuns('')
              setContract({ ...EMPTY_ROUTINE_CONTRACT })
            } catch (failure) {
              setError(failure && failure.message ? failure.message : String(failure))
            } finally {
              setBusy(false)
            }
          }

          const freqOptions = [
            ['daily', t('routine.freqDaily')],
            ['weekly', t('routine.freqWeekly')],
            ['once', t('routine.freqOnce')],
            ['cron', t('routine.freqCron')],
          ]
          const nextRuns = preview && Array.isArray(preview.nextRuns)
            ? preview.nextRuns.slice(0, 2).map(routineStamp).filter(Boolean)
            : []
          const note = draft.problem !== ''
            ? draft.problem
            : (nextRuns.length > 0 ? `${t('routine.previewNext')} ${nextRuns.join(' · ')}` : t('routine.previewNone'))
          return h('form', { className: 'bm-rc-form', onSubmit: submit },
            h('label', { className: 'bm-label' }, t('routine.name'),
              h('input', {
                className: 'bm-input', value: name, autoFocus: props.autoFocus === true,
                placeholder: t('routine.namePlaceholder'), onChange: event => setName(event.target.value),
              })),
            h('label', { className: 'bm-label' }, t('routine.promptLabel'),
              h('textarea', {
                className: 'bm-input', rows: 3, value: prompt,
                placeholder: t('routine.promptPlaceholder'), onChange: event => setPrompt(event.target.value),
              })),
            h('details', { className: 'bm-advanced' },
              h('summary', null, t('routine.contract')),
              h('p', { className: 'bm-form-hint' }, t('routine.contractHint')),
              ROUTINE_CONTRACT_FIELDS.map(([key, labelKey, placeholderKey]) => h('label', { key, className: 'bm-label' }, t(labelKey),
                h('input', {
                  className: 'bm-input', value: contract[key] || '',
                  placeholder: t(placeholderKey),
                  onChange: event => setContractField(key, event.target.value),
                })))),
            h('div', { className: 'bm-label' }, t('routine.repeat'),
              h('div', { className: 'bm-seg bm-rc-seg' },
                freqOptions.map(([value, label]) => h('button', {
                  key: value, type: 'button', 'data-active': freq === value, onClick: () => setFreq(value),
                }, label)))),
            freq === 'weekly'
              ? h('div', { className: 'bm-rc-wds' },
                [1, 2, 3, 4, 5, 6, 0].map(day => h('button', {
                  key: day,
                  type: 'button',
                  className: 'bm-rc-wd',
                  'data-active': days.includes(day),
                  title: t(`routine.wd${day}`),
                  onClick: () => setDays(list => (list.includes(day)
                    ? list.filter(item => item !== day)
                    : [...list, day].sort((left, right) => left - right))),
                }, t(`routine.wds${day}`))))
              : null,
            freq === 'cron'
              ? h('label', { className: 'bm-label' }, t('routine.cron'),
                h('input', {
                  className: 'bm-input', value: cronText, placeholder: '0 9 * * 1-5',
                  onChange: event => setCronText(event.target.value),
                }))
              : h('div', { className: 'bm-rc-row' },
                freq === 'once'
                  ? h('label', { className: 'bm-label' }, t('routine.date'),
                    h('input', {
                      className: 'bm-input', type: 'date', value: date, min: routineTodayISO(),
                      onChange: event => setDate(event.target.value),
                    }))
                  : null,
                h('label', { className: 'bm-label' }, t('routine.time'),
                  h('input', {
                    className: 'bm-input', type: 'time', value: time,
                    onChange: event => setTime(event.target.value),
                  }))),
            h('label', { className: 'bm-label' }, `${t('routine.runs')} · ${t('routine.runsHint')}`,
              h('input', {
                className: 'bm-input', type: 'number', min: 1, step: 1, value: runs,
                placeholder: t('routine.runsPlaceholder'), disabled: freq === 'once',
                onChange: event => setRuns(String(event.target.value).replace(/[^\d]/g, '')),
              })),
            h('p', { className: 'bm-rc-preview', 'data-tone': draft.problem !== '' ? 'bad' : undefined }, note),
            error ? h('div', { className: 'bm-error' }, error) : null,
            h('div', { className: 'bm-rc-actions' },
              h('button', { type: 'button', className: 'bm-btn small', onClick: props.onCancel }, t('form.cancel')),
              h('button', {
                type: 'submit', className: 'bm-btn small primary',
                disabled: busy || !name.trim() || !prompt.trim(),
              }, busy ? t('routine.creating') : t('routine.createBtn'))))
        }

        function ProfileRowIcon({ kind }) {
          const common = { width: 17, height: 17, viewBox: '0 0 20 20', fill: 'none', 'aria-hidden': true }
          if (kind === 'host') {
            return h('span', { className: 'bm-prof-ricon', 'data-tone': 'blue' },
              h('svg', common,
                h('rect', { x: 2.5, y: 3.5, width: 15, height: 10.5, rx: 2, stroke: 'currentColor', strokeWidth: '1.5' }),
                h('path', { d: 'M6 10.5l2.2-2.6 2 1.8 3.6-3.7', stroke: 'currentColor', strokeWidth: '1.5', strokeLinecap: 'round', strokeLinejoin: 'round' }),
                h('path', { d: 'M7 16.5h6', stroke: 'currentColor', strokeWidth: '1.5', strokeLinecap: 'round' })))
          }
          if (kind === 'files') {
            return h('span', { className: 'bm-prof-ricon', 'data-tone': 'sky' },
              h('svg', common,
                h('path', { d: 'M2.8 6.2A1.8 1.8 0 0 1 4.6 4.4h3.5l1.6 1.8h5.7a1.8 1.8 0 0 1 1.8 1.8v6.2a1.8 1.8 0 0 1-1.8 1.8H4.6a1.8 1.8 0 0 1-1.8-1.8V6.2Z', stroke: 'currentColor', strokeWidth: '1.5', strokeLinejoin: 'round' })))
          }
          if (kind === 'remote') {
            return h('span', { className: 'bm-prof-ricon', 'data-tone': 'teal' },
              h('svg', common,
                h('circle', { cx: 10, cy: 10, r: 7, stroke: 'currentColor', strokeWidth: '1.5' }),
                h('path', { d: 'M3.4 10h13.2M10 3c2.2 2.2 2.2 11.8 0 14M10 3c-2.2 2.2-2.2 11.8 0 14', stroke: 'currentColor', strokeWidth: '1.35' })))
          }
          if (kind === 'vault') {
            return h('span', { className: 'bm-prof-ricon', 'data-tone': 'amber' },
              h('svg', common,
                h('rect', { x: 2.8, y: 4.8, width: 14.4, height: 10.4, rx: 2.2, stroke: 'currentColor', strokeWidth: '1.5' }),
                h('path', { d: 'M2.8 8.4h14.4', stroke: 'currentColor', strokeWidth: '1.5' }),
                h('circle', { cx: 6.4, cy: 11.8, r: 1.1, fill: 'currentColor' })))
          }
          if (kind === 'apps') {
            return h('span', { className: 'bm-prof-ricon', 'data-tone': 'neutral' },
              h('svg', common,
                h('path', { d: 'M10 2.6L16.4 6.3v7.4L10 17.4l-6.4-3.7V6.3L10 2.6Z', stroke: 'currentColor', strokeWidth: '1.45', strokeLinejoin: 'round' }),
                h('path', { d: 'M10 10v7.4M10 10l6.4-3.7M10 10L3.6 6.3', stroke: 'currentColor', strokeWidth: '1.35' })))
          }
          if (kind === 'routines') {
            return h('span', { className: 'bm-prof-ricon', 'data-tone': 'neutral' },
              h('svg', common,
                h('circle', { cx: 10, cy: 10.4, r: 6.2, stroke: 'currentColor', strokeWidth: '1.45' }),
                h('path', { d: 'M10 7.2v3.4l2.3 1.4M8 2.8h4', stroke: 'currentColor', strokeWidth: '1.45', strokeLinecap: 'round', strokeLinejoin: 'round' })))
          }
          if (kind === 'memory') {
            return h('span', { className: 'bm-prof-ricon', 'data-tone': 'neutral' },
              h('svg', common,
                h('ellipse', { cx: 10, cy: 5.5, rx: 5.8, ry: 2.4, stroke: 'currentColor', strokeWidth: '1.45' }),
                h('path', { d: 'M4.2 5.5v9c0 1.3 2.6 2.4 5.8 2.4s5.8-1.1 5.8-2.4v-9', stroke: 'currentColor', strokeWidth: '1.45' }),
                h('path', { d: 'M4.2 10c0 1.3 2.6 2.4 5.8 2.4s5.8-1.1 5.8-2.4', stroke: 'currentColor', strokeWidth: '1.35' })))
          }
          return h('span', { className: 'bm-prof-ricon', 'data-tone': 'neutral' },
            h('svg', common,
              h('path', { d: 'M4 5.5h12a1.5 1.5 0 0 1 1.5 1.5v6.5A1.5 1.5 0 0 1 16 15H8.5L5 17.4V15H4a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 4 5.5Z', stroke: 'currentColor', strokeWidth: '1.45', strokeLinejoin: 'round' })))
        }

        function RightScreenPanel(props) {
          const t = useT()
          const {
            bot, screen, screenGateway, systemInfo, gatewayAvailable, routines,
            onCommand, onOpenTakeover, onOpenTerminal, onRefreshHost, onOpenSystemSettings,
            onOpenSettings, onOpenRemote, onOpenDetail, onCloseRail, onNewChat, onEditBot,
            sessionCount = 1, skillsCount = 0, memoryLabel = '',
          } = props
          const [shotTick, setShotTick] = useState(0)
          const [busy, setBusy] = useState(false)
          const [err, setErr] = useState('')
          const [files, setFiles] = useState([])
          const [filesLoaded, setFilesLoaded] = useState(false)
          const [filesOpen, setFilesOpen] = useState(false)
          const [hostOpen, setHostOpen] = useState(false)
          const [routinesOpen, setRoutinesOpen] = useState(false)
          const [creatingRoutine, setCreatingRoutine] = useState(false)
          const [confirmingDelete, setConfirmingDelete] = useState('')
          const [settingUpVm, setSettingUpVm] = useState(false)
          const [setupNotice, setSetupNotice] = useState('')
          const [headMenuOpen, setHeadMenuOpen] = useState(false)
          const [compMenuOpen, setCompMenuOpen] = useState(false)
          const [termRunning, setTermRunning] = useState(false)
          const [termBusy, setTermBusy] = useState(false)
          const fileInputRef = useRef(null)
          const headMenuRef = useRef(null)
          const compMenuRef = useRef(null)

          useEffect(() => {
            if (!headMenuOpen && !compMenuOpen) return undefined
            const onDown = (ev) => {
              if (headMenuOpen && headMenuRef.current && !headMenuRef.current.contains(ev.target)) setHeadMenuOpen(false)
              if (compMenuOpen && compMenuRef.current && !compMenuRef.current.contains(ev.target)) setCompMenuOpen(false)
            }
            const onKey = (ev) => { if (ev.key === 'Escape') { setHeadMenuOpen(false); setCompMenuOpen(false) } }
            document.addEventListener('mousedown', onDown)
            document.addEventListener('keydown', onKey)
            return () => {
              document.removeEventListener('mousedown', onDown)
              document.removeEventListener('keydown', onKey)
            }
          }, [headMenuOpen, compMenuOpen])

          const screenState = (screen && screen.state) || 'STOPPED'
          const healthy = Boolean(screen && screen.healthy)
          const isRunning = healthy && screenState !== 'STOPPED'
          const gatewayStarting = Boolean(screenGateway && screenGateway.starting)
          const autoStartable = !screenGateway || screenGateway.autoStartable !== false
          const gatewayErr = (screenGateway && screenGateway.error) || ''
          const backend = (screenGateway && screenGateway.backend) || ''
          const isManagedVm = backend === 'win-wsl2-microvm' || backend === 'macos-vz-microvm'
          const canOneClickSetup = Boolean(screenGateway && screenGateway.canOneClickSetup)
          const vmProvisioning = (screenGateway && screenGateway.vmProvisioning) || null
          const provPhase = (vmProvisioning && vmProvisioning.phase) || ''
          const provisioningActive = Boolean(
            provPhase && ['probing', 'probing_mirrors', 'downloading', 'verifying', 'extracting', 'importing', 'installing_wsl', 'signing', 'booting'].includes(provPhase),
          )

          useEffect(() => {
            if ((!gatewayStarting && !provisioningActive) || !onRefreshHost) return undefined
            const timer = window.setInterval(() => onRefreshHost(), provisioningActive ? 800 : 1200)
            return () => window.clearInterval(timer)
          }, [gatewayStarting, provisioningActive])

          const fmtBytesMb = (bytes) => {
            const n = Number(bytes)
            if (!Number.isFinite(n) || n <= 0) return '0 MB'
            if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`
            return `${(n / (1024 * 1024)).toFixed(1)} MB`
          }
          const fmtSpeed = (bps) => {
            const n = Number(bps)
            if (!Number.isFinite(n) || n <= 0) return ''
            if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB/s`
            if (n >= 1024) return `${Math.round(n / 1024)} KB/s`
            return `${Math.round(n)} B/s`
          }
          const fmtEta = (sec) => {
            const n = Number(sec)
            if (!Number.isFinite(n) || n < 0) return ''
            if (n < 60) return `剩余 ${Math.max(1, Math.round(n))}s`
            const m = Math.floor(n / 60)
            const s = Math.round(n % 60)
            return `剩余 ${m}m ${s}s`
          }

          const runOneClickSetup = async () => {
            if (settingUpVm) return
            setCompMenuOpen(false)
            setSettingUpVm(true)
            setErr('')
            setSetupNotice('')
            try {
              const res = await onCommand('screen.vm.setup', {})
              if (res && res.message) setSetupNotice(res.message)
              if (res && res.ok === false && res.message) setErr(res.message)
              if (onRefreshHost) onRefreshHost()
            } catch (e) {
              setErr(e && e.message ? e.message : String(e))
            } finally {
              setSettingUpVm(false)
            }
          }

          const screenRev = `${(screen && screen.epoch) || 0}_${Math.floor((screen && screen.last_agent_call) || 0)}_${shotTick}`

          // 终端状态轮询（轻量）：跟随 Bot 切换刷新。
          const refreshTerminalStatus = useCallback(async () => {
            if (!bot || !onCommand) return
            try {
              const res = await fetch(botmodeApi(`terminal/status?botId=${encodeURIComponent(bot.id)}`), { credentials: 'include', cache: 'no-store' })
              const data = await res.json()
              if (data && data.ok) setTermRunning(Boolean(data.running))
            } catch (_e) { /* ignore */ }
          }, [bot && bot.id, onCommand])
          useEffect(() => {
            setTermRunning(false)
            void refreshTerminalStatus()
            const timer = window.setInterval(() => { void refreshTerminalStatus() }, 4000)
            return () => window.clearInterval(timer)
          }, [refreshTerminalStatus])

          const toggleTerminal = async () => {
            if (termBusy) return
            setTermBusy(true)
            setErr('')
            try {
              if (termRunning) {
                await onCommand('terminal.stop', { botId: bot.id })
                setTermRunning(false)
              } else {
                await onCommand('terminal.start', { botId: bot.id })
                setTermRunning(true)
                if (onOpenTerminal) onOpenTerminal(bot)
              }
            } catch (e) {
              setErr(e && e.message ? e.message : String(e))
            } finally { setTermBusy(false) }
          }

          const refreshFiles = async () => {
            if (!bot) return
            try {
              const res = await fetch(botmodeApi(`screen/files?botId=${encodeURIComponent(bot.id)}`), { credentials: 'include', cache: 'no-store' })
              const data = await res.json()
              if (data && data.ok) {
                setFiles(data.files || [])
                setFilesLoaded(true)
              }
            } catch (_e) { /* ignore */ }
          }

          useEffect(() => {
            if (filesOpen) void refreshFiles()
          }, [filesOpen, bot && bot.id])

          const runScreenCmd = async (type, extra = {}) => {
            setCompMenuOpen(false)
            setBusy(true)
            setErr('')
            try {
              const res = await onCommand(type, { botId: bot.id, ...extra })
              setShotTick(v => v + 1)
              return res
            } catch (e) {
              setErr(e && e.message ? e.message : String(e))
              return null
            } finally {
              setBusy(false)
            }
          }

          const startOnly = async () => {
            await runScreenCmd('screen.start')
          }

          const triggerTakeover = async () => {
            if (busy || !props.hostScreenSupported || (!gatewayAvailable && !autoStartable)) return
            setBusy(true)
            setErr('')
            try {
              await onOpenTakeover(bot)
              setShotTick(v => v + 1)
            } catch (e) {
              setErr(e && e.message ? e.message : String(e))
            } finally {
              setBusy(false)
            }
          }

          const hasSavedSession = Boolean(screen && screen.has_saved_session)
          const hasCachedPreview = Boolean(screen && screen.has_cached_preview)

          const screenBadge = !props.hostScreenSupported
            ? { text: t('profile.statusOffline'), tone: 'muted' }
            : gatewayStarting
              ? { text: t('profile.statusStarting'), tone: 'info' }
              : !gatewayAvailable
                ? { text: t('profile.statusOffline'), tone: 'muted' }
                : !isRunning
                  ? (hasSavedSession ? { text: t('profile.statusSaved'), tone: 'info' } : { text: t('profile.statusOff'), tone: 'muted' })
                  : screenState === 'NEED_HUMAN'
                    ? { text: t('profile.statusNeedHuman'), tone: 'warn' }
                    : screenState === 'HUMAN_TAKEOVER'
                      ? { text: t('profile.statusTakeover'), tone: 'warn' }
                      : { text: t('profile.statusRunning'), tone: 'ok' }

          const showPreviewImg = isRunning || (gatewayAvailable && hasCachedPreview)
          const previewUrl = showPreviewImg
            ? botmodeApi(`screen/preview?botId=${encodeURIComponent(bot.id)}&cached=1&onlyCached=1&t=${screenRev}`)
            : ''

          const saveNewRoutine = async (draft) => {
            setErr('')
            await onCommand('routine.save', {
              botId: bot.id,
              name: draft.name,
              prompt: draft.prompt,
              contract: draft.contract,
              schedule: draft.schedule,
              tz: draft.tz,
              policy: { repeat: draft.repeat },
              enabled: true,
            })
            setCreatingRoutine(false)
            setRoutinesOpen(true)
          }

          const previewRoutine = async (schedule) => onCommand('routine.preview', { schedule, tz: routineZone })

          const uploadScreenFile = async (file) => {
            if (!file || !bot) return
            setBusy(true)
            try {
              const buf = await file.arrayBuffer()
              await fetch(botmodeApi(`screen/files?botId=${encodeURIComponent(bot.id)}&name=${encodeURIComponent(file.name)}`), {
                method: 'POST',
                credentials: 'include',
                headers: { 'content-type': file.type || 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name) },
                body: buf,
              })
              await refreshFiles()
            } finally {
              setBusy(false)
            }
          }

          // Host metrics summary
          const host = (screenGateway && screenGateway.host) || systemInfo || null
          const cpu = host && host.cpu
          const mem = host && host.memory
          const disk = host && host.disk
          const up = host && host.uptime
          const memTotal = mem && mem.total_mb != null ? mem.total_mb : (host && host.limit_mb != null ? host.limit_mb : null)
          const memAvail = mem && mem.available_mb != null ? mem.available_mb : (host && host.available_mb != null ? host.available_mb : null)
          const memUsed = mem && mem.used_mb != null
            ? mem.used_mb
            : (memTotal != null && memAvail != null ? Math.max(0, memTotal - memAvail) : null)
          const memPct = mem && mem.usage_percent != null
            ? mem.usage_percent
            : (memTotal != null && memTotal > 0 && memUsed != null ? Math.round((memUsed / memTotal) * 1000) / 10 : null)
          const cpuPct = cpu && cpu.usage_percent != null ? cpu.usage_percent : null
          const diskPct = disk && disk.usage_percent != null ? disk.usage_percent : null
          const hasMetrics = cpuPct != null || memPct != null || diskPct != null
          const isFallback = Boolean(host && (host.degraded || host.source === 'host-fallback'))
          const statusChip = gatewayAvailable
            ? (host && host.cgroup === false ? t('system.cgroupOff') : t('system.online'))
            : (isFallback ? t('system.fallbackMode') : t('system.waitingGateway'))
          const hostSummaryText = hasMetrics
            ? [cpuPct != null ? `CPU ${Math.round(cpuPct)}%` : '', memPct != null ? `${t('system.memory').slice(0, 2)} ${Math.round(memPct)}%` : ''].filter(Boolean).join(' · ')
            : statusChip
          const miniBar = (pct) => {
            const num = Number(pct)
            const clamped = Number.isFinite(num) ? Math.max(0, Math.min(100, num)) : 0
            return h('div', { className: 'bm-sys-bar' },
              h('div', {
                className: 'bm-sys-bar-fill',
                'data-warn': clamped >= 75 && clamped < 90,
                'data-crit': clamped >= 90,
                style: { width: `${clamped}%` },
              }))
          }

          const showRoutinesDrawer = creatingRoutine || routinesOpen || routines.length > 0

          return h('aside', {
            className: 'bm-right-rail bm-prof-rail',
            style: props.width ? { width: `${Math.round(props.width)}px`, flex: 'none' } : undefined,
          },
            /* Top header: 个人资料 + [edit] [···] [>|] */
            h('div', { className: 'bm-prof-head' },
              h('span', { className: 'bm-prof-head-title' }, t('profile.title')),
              h('div', { className: 'bm-prof-head-acts' },
                onOpenSettings
                  ? h('button', {
                    type: 'button',
                    className: 'bm-prof-hbtn',
                    title: t('profile.settings'),
                    'aria-label': t('profile.settings'),
                    onClick: () => onOpenSettings('soul'),
                  }, h('svg', { width: 15, height: 15, viewBox: '0 0 18 18', fill: 'none', 'aria-hidden': true },
                    h('path', { d: 'M9 3.5v7.5M6 6.2L9 3.2l3 3', stroke: 'currentColor', strokeWidth: '1.4', strokeLinecap: 'round', strokeLinejoin: 'round' }),
                    h('path', { d: 'M4 11.2v2.4a1.4 1.4 0 0 0 1.4 1.4h7.2a1.4 1.4 0 0 0 1.4-1.4v-2.4', stroke: 'currentColor', strokeWidth: '1.4', strokeLinecap: 'round' })))
                  : null,
                h('div', { className: 'bm-prof-menu-wrap', ref: headMenuRef },
                  h('button', {
                    type: 'button',
                    className: 'bm-prof-hbtn',
                    title: t('profile.moreActions'),
                    'aria-label': t('profile.moreActions'),
                    'aria-expanded': headMenuOpen ? 'true' : 'false',
                    onClick: () => setHeadMenuOpen(v => !v),
                  }, h('svg', { width: 15, height: 15, viewBox: '0 0 18 18', fill: 'none', 'aria-hidden': true },
                    h('circle', { cx: 4, cy: 9, r: 1.25, fill: 'currentColor' }),
                    h('circle', { cx: 9, cy: 9, r: 1.25, fill: 'currentColor' }),
                    h('circle', { cx: 14, cy: 9, r: 1.25, fill: 'currentColor' }))),
                  headMenuOpen
                    ? h('div', { className: 'bm-prof-menu', role: 'menu' },
                      onEditBot
                        ? h('button', { type: 'button', className: 'bm-prof-menu-item', onClick: () => { setHeadMenuOpen(false); onEditBot(bot) } }, t('profile.editBot'))
                        : null,
                      onNewChat
                        ? h('button', { type: 'button', className: 'bm-prof-menu-item', onClick: () => { setHeadMenuOpen(false); onNewChat() } }, t('profile.newChat'))
                        : null,
                      onOpenDetail
                        ? h('button', { type: 'button', className: 'bm-prof-menu-item', onClick: () => { setHeadMenuOpen(false); onOpenDetail() } }, t('profile.sessions'))
                        : null,
                      onOpenSystemSettings
                        ? h('button', { type: 'button', className: 'bm-prof-menu-item', onClick: () => { setHeadMenuOpen(false); onOpenSystemSettings() } }, t('settings.system'))
                        : null)
                    : null),
                onCloseRail
                  ? h('button', {
                    type: 'button',
                    className: 'bm-prof-hbtn',
                    title: t('profile.collapseRail'),
                    'aria-label': t('profile.collapseRail'),
                    onClick: onCloseRail,
                  }, h('svg', { width: 15, height: 15, viewBox: '0 0 18 18', fill: 'none', 'aria-hidden': true },
                    h('rect', { x: 2.5, y: 3, width: 13, height: 12, rx: 2.2, stroke: 'currentColor', strokeWidth: '1.35' }),
                    h('path', { d: 'M11 3v12M6.8 7l2 2-2 2', stroke: 'currentColor', strokeWidth: '1.35', strokeLinecap: 'round', strokeLinejoin: 'round' })))
                  : null)),

            /* Scrollable profile body */
            h('div', { className: 'bm-prof-body' },
              /* Centered Bot avatar + name */
              h('div', { className: 'bm-prof-hero' },
                h(BotAvatarBadge, { bot, px: 64, animated: true }),
                h('div', { className: 'bm-prof-hero-name' }, bot.name),
                bot.role ? h('div', { className: 'bm-prof-hero-role' }, bot.role) : null),

              /* Computer / Virtual Screen section */
              h('div', { className: 'bm-prof-comp' },
                h('div', { className: 'bm-prof-comp-head' },
                  h('span', { className: 'bm-prof-comp-title' }, t('profile.computer', { name: bot.name })),
                  h('span', { className: 'bm-prof-badge', 'data-tone': screenBadge.tone }, screenBadge.text),
                  props.hostScreenSupported && (gatewayAvailable || autoStartable || canOneClickSetup)
                    ? h('div', { className: 'bm-prof-menu-wrap bm-prof-comp-more', ref: compMenuRef },
                      h('button', {
                        type: 'button',
                        className: 'bm-prof-hbtn',
                        title: t('profile.screenActions'),
                        'aria-label': t('profile.screenActions'),
                        onClick: () => setCompMenuOpen(v => !v),
                      }, h('svg', { width: 15, height: 15, viewBox: '0 0 18 18', fill: 'none', 'aria-hidden': true },
                        h('circle', { cx: 4, cy: 9, r: 1.25, fill: 'currentColor' }),
                        h('circle', { cx: 9, cy: 9, r: 1.25, fill: 'currentColor' }),
                        h('circle', { cx: 14, cy: 9, r: 1.25, fill: 'currentColor' }))),
                      compMenuOpen
                        ? h('div', { className: 'bm-prof-menu', role: 'menu' },
                          (gatewayAvailable || autoStartable)
                            ? (!isRunning
                              ? h('button', { type: 'button', className: 'bm-prof-menu-item', disabled: busy, onClick: () => void startOnly() }, t('screen.start'))
                              : h('button', { type: 'button', className: 'bm-prof-menu-item', disabled: busy, onClick: () => void runScreenCmd('screen.stop') }, t('screen.stop')))
                            : null,
                          isRunning
                            ? h('button', { type: 'button', className: 'bm-prof-menu-item danger', disabled: busy, onClick: () => void runScreenCmd('screen.brake') }, t('screen.brake'))
                            : null,
                          canOneClickSetup
                            ? h('button', { type: 'button', className: 'bm-prof-menu-item', disabled: settingUpVm, onClick: () => void runOneClickSetup() }, settingUpVm ? '正在启用 WSL2…' : '一键启用 WSL2')
                            : null)
                        : null)
                    : null),

                /* Screen preview thumbnail — kept as-is (backdrop color unchanged).
                   Clicking it now opens the workspace terminal instead of screen takeover. */
                h('div', {
                  className: 'bm-screen-card bm-prof-screen-card',
                  'data-state': isRunning ? screenState : 'STOPPED',
                  role: 'button',
                  tabIndex: 0,
                  onClick: () => void triggerTakeover(),
                  onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void triggerTakeover() } },
                },
                  showPreviewImg
                    ? h('img', {
                      className: 'bm-screen-img',
                      src: previewUrl,
                      alt: bot.name,
                      'data-frozen': screenState === 'FROZEN',
                      'data-stopped': !isRunning,
                      onLoad: (e) => { e.currentTarget.style.opacity = '' },
                      onError: (e) => { e.currentTarget.style.opacity = '0.15' },
                    })
                    : h('div', { className: 'bm-prof-screen-empty' },
                      h(MonitorGlyph, { size: 28 }),
                      h('span', null, screenBadge.text)),
                  isRunning && screen && screen.display
                    ? h('span', { className: 'bm-screen-overlay-badge' }, `${screen.display} · ${fmtScreenBytes(screen.memory_bytes)}`)
                    : null,
                  h('span', { className: 'bm-prof-screen-hover' }, t('screen.takeover'))),

                /* Action bar: Terminal button (opens a new terminal window/tab) +
                   Start/Stop toggle. The old "take over virtual screen" CTA is gone. */
                h('div', { className: 'bm-prof-comp-actions' },
                  h('button', {
                    type: 'button',
                    className: 'bm-prof-comp-cta',
                    onClick: () => { if (onOpenTerminal) onOpenTerminal(bot) },
                  },
                    h(TerminalGlyph, { size: 16 }),
                    h('span', { className: 'bm-prof-comp-cta-label' }, t('profile.terminalBtn')),
                    h('span', { className: 'bm-prof-chev', 'aria-hidden': true }, '›')),
                  h('button', {
                    type: 'button',
                    className: 'bm-prof-comp-toggle',
                    'data-running': termRunning ? 'true' : undefined,
                    disabled: termBusy,
                    title: t(termRunning ? 'profile.terminalStop' : 'profile.terminalStart'),
                    onClick: () => void toggleTerminal(),
                  }, termBusy ? '…' : (termRunning ? h(StopGlyph, { size: 15 }) : h(PlayGlyph, { size: 15 })))),

                setupNotice
                  ? h('div', { className: 'bm-prof-notice' }, setupNotice)
                  : null,

                (() => {
                  const showProv = provisioningActive || provPhase === 'reboot_required' || (provPhase === 'error' && Boolean(vmProvisioning && vmProvisioning.error))
                  if (!showProv) return null
                  const isProvError = provPhase === 'error'
                  const pctNum = !isProvError && vmProvisioning && typeof vmProvisioning.percent === 'number' && Number.isFinite(vmProvisioning.percent)
                    ? Math.max(0, Math.min(100, vmProvisioning.percent))
                    : null
                  const phaseTitleMap = {
                    probing: '正在初始化虚拟屏环境…',
                    probing_mirrors: '正在初始化虚拟屏环境…',
                    downloading: '正在下载虚拟屏镜像',
                    verifying: '正在校验镜像 SHA-256…',
                    extracting: '正在解压虚拟屏组件…',
                    importing: '正在导入独立 WSL2 实例…',
                    installing_wsl: '正在自动启用/更新 WSL2…',
                    signing: '正在签发运行权限…',
                    booting: '正在启动虚拟屏网关…',
                    reboot_required: 'WSL2 已启用，请重启 Windows 生效',
                    error: '虚拟屏初始化失败',
                  }
                  const titleText = isProvError
                    ? ((vmProvisioning && (vmProvisioning.error || vmProvisioning.message)) || phaseTitleMap.error)
                    : ((vmProvisioning && vmProvisioning.message) || phaseTitleMap[provPhase] || '正在初始化虚拟屏…')
                  const speedText = !isProvError && vmProvisioning ? fmtSpeed(vmProvisioning.speedBps) : ''
                  const etaText = !isProvError && vmProvisioning ? fmtEta(vmProvisioning.etaSec) : ''
                  const hasBytes = Boolean(!isProvError && vmProvisioning && Number(vmProvisioning.downloadedBytes) > 0)
                  const bytesText = hasBytes
                    ? (Number(vmProvisioning.totalBytes) > 0
                      ? `${fmtBytesMb(vmProvisioning.downloadedBytes)} / ${fmtBytesMb(vmProvisioning.totalBytes)}`
                      : fmtBytesMb(vmProvisioning.downloadedBytes))
                    : ''
                  const subParts = [bytesText, speedText, etaText].filter(Boolean)
                  return h('div', { className: 'bm-host-mini', style: { marginTop: '8px' } },
                    h('div', { style: { display: 'flex', flexDirection: 'column', gap: '5px' } },
                      h('div', { style: { display: 'flex', alignItems: isProvError ? 'flex-start' : 'center', justifyContent: 'space-between', gap: '8px', fontSize: '12px' } },
                        h('span', {
                          style: isProvError
                            ? { fontWeight: 600, color: 'var(--bm-danger, #dc2626)', lineHeight: '1.4', whiteSpace: 'normal', wordBreak: 'break-word' }
                            : { fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
                          title: titleText,
                        }, titleText),
                        pctNum !== null
                          ? h('strong', { style: { fontFamily: 'monospace', fontSize: '12px', flexShrink: 0 } }, `${pctNum.toFixed(1)}%`)
                          : null),
                      pctNum !== null
                        ? h('div', { className: 'bm-sys-bar', style: { height: '5px' } },
                          h('div', { className: 'bm-sys-bar-fill', style: { width: `${pctNum}%`, transition: 'width 0.25s ease' } }))
                        : null,
                      subParts.length > 0
                        ? h('div', { className: 'bm-muted', style: { fontSize: '11px', fontFamily: 'monospace' } }, subParts.join(' · '))
                        : null))
                })(),

                err ? h('div', { className: 'bm-error', style: { marginTop: '8px' } }, err) : null,
                !err && props.hostScreenSupported && !gatewayAvailable && gatewayErr && !gatewayStarting
                  ? h('div', { className: 'bm-muted', style: { marginTop: '6px', fontSize: '11.5px', lineHeight: '1.4', wordBreak: 'break-word' } }, gatewayErr)
                  : null),

              /* Section 1: Assets & Host (资产) */
              h('div', { className: 'bm-prof-section' },
                h('div', { className: 'bm-prof-section-label' }, t('profile.assets')),
                h('div', { className: 'bm-prof-list' },
                  /* Row: Host Performance */
                  props.hostScreenSupported
                    ? h('div', { className: 'bm-prof-item-wrap' },
                      h('button', {
                        type: 'button',
                        className: 'bm-prof-row',
                        'aria-expanded': hostOpen ? 'true' : 'false',
                        onClick: () => setHostOpen(v => !v),
                      },
                        h(ProfileRowIcon, { kind: 'host' }),
                        h('span', { className: 'bm-prof-row-label' }, t('profile.hostMetrics')),
                        h('span', { className: 'bm-prof-row-val' }, hostSummaryText),
                        h('span', { className: 'bm-prof-chev', 'data-open': hostOpen ? 'true' : undefined }, '›')),
                      hostOpen
                        ? h('div', { className: 'bm-prof-drawer' },
                          h('div', { className: 'bm-host-mini', style: { marginTop: 0 } },
                            h('div', { className: 'bm-host-mini-head' },
                              h('span', { className: 'bm-host-mini-title', title: (host && host.hostname) || '' },
                                `${(host && host.hostname) || t('system.hostPanelTitle')}`),
                              onOpenSystemSettings
                                ? h('button', { type: 'button', className: 'bm-btn xs', onClick: onOpenSystemSettings }, t('system.openDetails'))
                                : null),
                            h('div', { className: 'bm-host-mini-meta' },
                              h('span', { className: 'bm-act-chip' }, statusChip),
                              up && up.formatted ? h('span', null, `${t('system.uptime')} ${up.formatted}`) : null),
                            hasMetrics
                              ? h('div', { className: 'bm-host-mini-rows' },
                                h('div', { className: 'bm-host-mini-row' },
                                  h('div', { className: 'bm-host-mini-row-top' },
                                    h('span', null, `${t('system.cpu')}${cpu && cpu.cores ? ` (${cpu.cores}C)` : ''}`),
                                    h('strong', null, cpuPct != null ? `${cpuPct}%` : '—')),
                                  miniBar(cpuPct)),
                                h('div', { className: 'bm-host-mini-row' },
                                  h('div', { className: 'bm-host-mini-row-top' },
                                    h('span', null, t('system.memory')),
                                    h('strong', null, memPct != null
                                      ? `${memPct}%${memTotal != null ? ` · ${memUsed}/${memTotal}MB` : ''}`
                                      : (memAvail != null ? `${t('system.available')} ${memAvail}MB` : '—'))),
                                  miniBar(memPct)),
                                h('div', { className: 'bm-host-mini-row' },
                                  h('div', { className: 'bm-host-mini-row-top' },
                                    h('span', null, `${t('system.disk')}${disk && disk.path ? ` (${disk.path})` : ''}`),
                                    h('strong', null, diskPct != null
                                      ? `${diskPct}%${disk && disk.total_gb != null ? ` · ${disk.used_gb}/${disk.total_gb}G` : ''}`
                                      : '—')),
                                  miniBar(diskPct)))
                              : h('div', { className: 'bm-muted', style: { fontSize: '11.5px' } }, statusChip)))
                        : null)
                    : null,

                  /* Row: Screen Files Transfer */
                  h('div', { className: 'bm-prof-item-wrap' },
                    h('button', {
                      type: 'button',
                      className: 'bm-prof-row',
                      'aria-expanded': filesOpen ? 'true' : 'false',
                      onClick: () => setFilesOpen(v => !v),
                    },
                      h(ProfileRowIcon, { kind: 'files' }),
                      h('span', { className: 'bm-prof-row-label' }, t('profile.screenFiles')),
                      h('span', { className: 'bm-prof-row-val' }, filesLoaded ? t('profile.filesCount', { n: files.length }) : t('profile.viewFiles')),
                      h('span', { className: 'bm-prof-chev', 'data-open': filesOpen ? 'true' : undefined }, '›')),
                    filesOpen
                      ? h('div', { className: 'bm-prof-drawer' },
                        h('div', { className: 'bm-prof-files-head' },
                          h('span', { className: 'bm-muted' }, t('screen.files')),
                          h('div', { style: { display: 'flex', gap: '6px' } },
                            h('button', { type: 'button', className: 'bm-btn xs', onClick: () => void refreshFiles() }, t('remote.refresh')),
                            h('button', { type: 'button', className: 'bm-btn xs primary', onClick: () => fileInputRef.current && fileInputRef.current.click() }, t('screen.upload')),
                            h('input', {
                              ref: fileInputRef, type: 'file', hidden: true,
                              onChange: (e) => { const f = e.target.files && e.target.files[0]; if (f) void uploadScreenFile(f); e.target.value = '' },
                            }))),
                        files.length === 0
                          ? h('p', { className: 'bm-muted', style: { margin: '4px 0 0' } }, t('screen.filesEmpty'))
                          : h('div', { className: 'bm-prof-files-list' },
                            files.map(f => h('div', { key: f.name, className: 'bm-routine', style: { alignItems: 'center' } },
                              h('div', { className: 'bm-routine-text' },
                                h('span', { className: 'bm-routine-name' }, f.name),
                                h('span', { className: 'bm-routine-meta' }, `${Math.max(1, Math.round((f.size || 0) / 1024))} KB`)),
                              h('a', {
                                className: 'bm-btn xs',
                                href: botmodeApi(`screen/file?botId=${encodeURIComponent(bot.id)}&name=${encodeURIComponent(f.name)}`),
                                download: f.name,
                                style: { textDecoration: 'none' },
                              }, t('rich.download'))))))
                      : null),

                  /* Row: Remote Access */
                  onOpenRemote
                    ? h('div', { className: 'bm-prof-item-wrap' },
                      h('button', {
                        type: 'button',
                        className: 'bm-prof-row',
                        onClick: onOpenRemote,
                      },
                        h(ProfileRowIcon, { kind: 'remote' }),
                        h('span', { className: 'bm-prof-row-label' }, t('profile.remote')),
                        h('span', { className: 'bm-prof-row-val' }, t('profile.manage')),
                        h('span', { className: 'bm-prof-chev' }, '›')))
                    : null,

                  /* Row: Password Vault with + 添加 pill button */
                  onOpenSettings
                    ? h('div', { className: 'bm-prof-item-wrap' },
                      h('div', { className: 'bm-prof-row bm-prof-row-static' },
                        h(ProfileRowIcon, { kind: 'vault' }),
                        h('span', { className: 'bm-prof-row-label' }, t('profile.vault')),
                        h('button', {
                          type: 'button',
                          className: 'bm-prof-add-btn',
                          onClick: () => onOpenSettings('vault'),
                        }, `+ ${t('profile.add')}`)))
                    : null)),

              /* Section 2: Configuration (配置) */
              h('div', { className: 'bm-prof-section' },
                h('div', { className: 'bm-prof-section-label' }, t('profile.config')),
                h('div', { className: 'bm-prof-list' },
                  /* Row: Skills & MCP (replaces 应用) */
                  onOpenSettings
                    ? h('div', { className: 'bm-prof-item-wrap' },
                      h('button', {
                        type: 'button',
                        className: 'bm-prof-row',
                        onClick: () => onOpenSettings('skills'),
                      },
                        h(ProfileRowIcon, { kind: 'apps' }),
                        h('span', { className: 'bm-prof-row-label' }, t('profile.skillsMcp')),
                        skillsCount > 0
                          ? h('span', { className: 'bm-prof-row-val' }, t('profile.itemsCount', { n: skillsCount }))
                          : null,
                        h('span', { className: 'bm-prof-chev' }, '›')))
                    : null,

                  /* Row: Routines / Automation (replaces 自动化 + 添加) */
                  h('div', { className: 'bm-prof-item-wrap' },
                    h('div', { className: 'bm-prof-row bm-prof-row-static' },
                      h('button', {
                        type: 'button',
                        className: 'bm-prof-row-main',
                        onClick: () => setRoutinesOpen(v => !v),
                      },
                        h(ProfileRowIcon, { kind: 'routines' }),
                        h('span', { className: 'bm-prof-row-label' }, t('detail.routines')),
                        routines.length > 0
                          ? h('span', { className: 'bm-prof-count-pill' }, String(routines.length))
                          : null),
                      h('button', {
                        type: 'button',
                        className: 'bm-prof-add-btn',
                        onClick: () => {
                          setCreatingRoutine(v => !v)
                          setRoutinesOpen(true)
                        },
                      }, creatingRoutine ? t('form.cancel') : `+ ${t('profile.add')}`)),
                    showRoutinesDrawer
                      ? h('div', { className: 'bm-prof-drawer' },
                        creatingRoutine
                          ? h(RoutineComposer, {
                            bot,
                            autoFocus: true,
                            onSubmit: saveNewRoutine,
                            onPreview: previewRoutine,
                            onCancel: () => setCreatingRoutine(false),
                          })
                          : null,
                        routines.length > 0
                          ? h('div', { className: 'bm-routine-list' },
                            routines.map((rt) => {
                              const badge = routineBadge(rt, t)
                              const once = rt.schedule && rt.schedule.kind === 'at'
                              const meta = [
                                rt.enabled && rt.nextAt && !once ? `${t('routine.next')} ${routineStamp(rt.nextAt)}` : '',
                                rt.policy && rt.policy.repeat
                                  ? t('routine.runsOf', { n: rt.runCount || 0, max: rt.policy.repeat })
                                  : (rt.runCount ? t('routine.runsUsed', { n: rt.runCount }) : ''),
                                !rt.enabled && rt.pausedReason && rt.pausedReason !== 'completed' ? rt.pausedReason : '',
                              ].filter(Boolean).join(' · ')
                              return h('div', { key: rt.id, className: 'bm-rcard', 'data-off': !rt.enabled },
                                h('div', { className: 'bm-rcard-head' },
                                  h('span', { className: 'bm-rcard-name', title: rt.name },
                                    `${rt.origin && rt.origin.kind === 'bot' ? '🤖 ' : ''}${rt.name}`),
                                  h('span', { className: 'bm-rcard-badge', 'data-state': badge.state }, badge.label)),
                                h('div', {
                                  className: 'bm-rcard-when',
                                  title: meta === '' ? routineSummary(rt, t) : `${routineSummary(rt, t)} · ${meta}`,
                                },
                                  routineSummary(rt, t),
                                  meta !== '' ? h('span', { className: 'bm-rcard-extra' }, ` · ${meta}`) : null),
                                h('div', { className: 'bm-rcard-prompt' }, rt.prompt),
                                h('div', { className: 'bm-rcard-acts' },
                                  h('button', {
                                    type: 'button', className: 'bm-btn xs',
                                    onClick: () => void onCommand('routine.run', { routineId: rt.id }),
                                  }, t('routine.run')),
                                  h('button', {
                                    type: 'button', className: 'bm-btn xs',
                                    onClick: () => void onCommand('routine.toggle', { routineId: rt.id, enabled: !rt.enabled }),
                                  }, rt.enabled ? t('routine.pause') : t('routine.resume')),
                                  confirmingDelete === rt.id
                                    ? h('button', {
                                      type: 'button', className: 'bm-btn xs primary',
                                      onClick: () => { void onCommand('routine.delete', { routineId: rt.id }); setConfirmingDelete('') },
                                    }, t('routine.deleteConfirm'))
                                    : h('button', {
                                      type: 'button', className: 'bm-btn xs danger',
                                      onClick: () => setConfirmingDelete(rt.id),
                                    }, t('routine.delete')),
                                  confirmingDelete === rt.id
                                    ? h('button', {
                                      type: 'button', className: 'bm-btn xs',
                                      onClick: () => setConfirmingDelete(''),
                                    }, t('form.cancel'))
                                    : null))
                            }))
                          : null)
                      : null),

                  /* Row: Memory Hub */
                  onOpenSettings
                    ? h('div', { className: 'bm-prof-item-wrap' },
                      h('button', {
                        type: 'button',
                        className: 'bm-prof-row',
                        onClick: () => onOpenSettings('memory'),
                      },
                        h(ProfileRowIcon, { kind: 'memory' }),
                        h('span', { className: 'bm-prof-row-label' }, t('profile.memory')),
                        memoryLabel ? h('span', { className: 'bm-prof-row-val' }, memoryLabel) : null,
                        h('span', { className: 'bm-prof-chev' }, '›')))
                    : null,

                  /* Row: Sessions & Bot Details */
                  onOpenDetail
                    ? h('div', { className: 'bm-prof-item-wrap' },
                      h('button', {
                        type: 'button',
                        className: 'bm-prof-row',
                        onClick: onOpenDetail,
                      },
                        h(ProfileRowIcon, { kind: 'sessions' }),
                        h('span', { className: 'bm-prof-row-label' }, t('profile.sessions')),
                        h('span', { className: 'bm-prof-row-val' }, t('profile.sessionsCount', { n: sessionCount })),
                        h('span', { className: 'bm-prof-chev' }, '›')))
                    : null))))
        }

        function BotsPage() {
          const t = useT()
          const stored = useSyncExternalStore(roster.subscribe, roster.getSnapshot)
          const groups = useSyncExternalStore(groupStore.subscribe, groupStore.getSnapshot)
          const list = useSyncExternalStore(
            listener => sessions.list.subscribe(listener),
            rawSessionSnapshot,
          )
          const hostSnapshot = useSyncExternalStore(hostStore.subscribe, hostStore.getSnapshot)
          const models = useSyncExternalStore(modelStore.subscribe, modelStore.getSnapshot)
          useEffect(() => {
            if (modelStore.getSnapshot().status === 'idle') void loadModels()
          }, [])
          const sections = (hostSnapshot.state && hostSnapshot.state.sections) || []
          const routines = (hostSnapshot.state && hostSnapshot.state.routines) || []
          const approvals = (hostSnapshot.state && hostSnapshot.state.approvals) || []
          const questions = (hostSnapshot.state && hostSnapshot.state.questions) || []
          const screenHelps = (hostSnapshot.state && hostSnapshot.state.screenHelps) || []
          const screensMap = (hostSnapshot.state && hostSnapshot.state.screens) || {}
          const screenGateway = (hostSnapshot.state && hostSnapshot.state.screenGateway) || { available: false }
          const memoryHub = (hostSnapshot.state && hostSnapshot.state.memory) || null
          const mcpInfo = (hostSnapshot.state && hostSnapshot.state.mcp) || null
          const webhooksList = (hostSnapshot.state && hostSnapshot.state.webhooks) || []
          const notificationLogs = (hostSnapshot.state && hostSnapshot.state.notificationLogs) || []
          const appSettings = (hostSnapshot.state && hostSnapshot.state.settings) || null
          const usageSummary = (hostSnapshot.state && hostSnapshot.state.usage) || null
          const artifactsList = (hostSnapshot.state && hostSnapshot.state.artifacts) || []
          const hostTools = (hostSnapshot.state && hostSnapshot.state.tools) || []
          const runtimeInfo = (hostSnapshot.state && hostSnapshot.state.runtime) || {}
          const bots = stored.filter(bot => bot.hidden !== true)
          const seenAlertIdsRef = useRef(null)
          useEffect(() => {
            const desktopOn = !appSettings || !appSettings.notifications || appSettings.notifications.desktopNotifications !== false
            const currentIds = new Set([
              ...approvals.map(a => `apr:${a.id}`),
              ...screenHelps.map(s => `scr:${s.id}`),
            ])
            if (seenAlertIdsRef.current === null) {
              seenAlertIdsRef.current = currentIds
              return
            }
            if (desktopOn && typeof window !== 'undefined' && 'Notification' in window && window.Notification.permission === 'granted') {
              for (const apr of approvals) {
                const key = `apr:${apr.id}`
                if (!seenAlertIdsRef.current.has(key)) {
                  try { new window.Notification(`Bot Approval: ${apr.botName || 'Bot'}`, { body: apr.reason || apr.toolName || 'Approval required' }) } catch (_e) {}
                }
              }
              for (const sh of screenHelps) {
                const key = `scr:${sh.id}`
                if (!seenAlertIdsRef.current.has(key)) {
                  try { new window.Notification(`Screen Takeover: ${sh.botName || 'Bot'}`, { body: sh.reason || 'Human screen intervention requested' }) } catch (_e) {}
                }
              }
            }
            seenAlertIdsRef.current = currentIds
          }, [approvals, screenHelps, appSettings])
          const lang = useLang()
          const activeLang = (lang && lang.active) || 'en'
          const [form, setForm] = useState(null)
          // 浏览器式多标签：每个标签是一个独立“页面”（会话 / 群聊 / 设置 / 屏幕）。
          const [tabs, setTabs] = useState([])
          const [activeTabId, setActiveTabId] = useState('')
          const [tabPickerOpen, setTabPickerOpen] = useState(false)
          const tabSeqRef = useRef(0)
          const didInitTabRef = useRef(false)
          // Chat slots per Bot: primary + child chats, plus archive records.
          const [chatsByBot, setChatsByBot] = useState({})
          const [archivesByBot, setArchivesByBot] = useState({})
          const [chatBusy, setChatBusy] = useState(false)
          const loadChats = useCallback(async (botId) => {
            try {
              const payload = await hostRequest(`chats?botId=${encodeURIComponent(botId)}`)
              setChatsByBot(prev => ({ ...prev, [botId]: payload.chats || [] }))
              setArchivesByBot(prev => ({ ...prev, [botId]: payload.archives || [] }))
            } catch (_error) { /* host older than chat slots */ }
          }, [])
          const [query, setQuery] = useState('')
          const [railOpen, setRailOpen] = useState(true)
          const [remoteOpen, setRemoteOpen] = useState(false)
          const [chatViewTab, setChatViewTab] = useState('chat')
          const detectHostTheme = () => {
            try {
              const html = document.documentElement
              const body = document.body
              const isDarkEl = (el) => {
                if (!el) return false
                const ds = el.getAttribute('data-ds-dark-theme')
                if (ds !== null && ds !== 'false' && ds !== 'light' && ds !== '0') return true
                const dt = (el.getAttribute('data-theme') || el.getAttribute('data-color-scheme') || '').toLowerCase()
                if (dt === 'dark') return true
                return Boolean(el.classList && el.classList.contains('dark'))
              }
              const isLightEl = (el) => {
                if (!el) return false
                const dt = (el.getAttribute('data-theme') || el.getAttribute('data-color-scheme') || '').toLowerCase()
                if (dt === 'light') return true
                return Boolean(el.classList && el.classList.contains('light'))
              }
              if (isDarkEl(body) || isDarkEl(html)) return 'dark'
              if (isLightEl(body) || isLightEl(html)) return 'light'
              const readLum = (el) => {
                if (!el) return null
                const m = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/.exec(window.getComputedStyle(el).backgroundColor || '')
                if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return null
                return Number(m[1]) * 0.299 + Number(m[2]) * 0.587 + Number(m[3]) * 0.114
              }
              const bodyLum = readLum(body)
              if (bodyLum !== null) return bodyLum < 128 ? 'dark' : 'light'
              const htmlLum = readLum(html)
              if (htmlLum !== null) return htmlLum < 128 ? 'dark' : 'light'
              if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) return 'dark'
            } catch (_err) { /* ignore */ }
            return 'light'
          }
          const [bmTheme, setBmTheme] = useState(detectHostTheme)
          useEffect(() => {
            const sync = () => setBmTheme(detectHostTheme())
            sync()
            const obs = typeof window.MutationObserver === 'function'
              ? new window.MutationObserver(sync)
              : null
            if (obs) {
              const opts = { attributes: true, attributeFilter: ['class', 'style', 'data-ds-dark-theme', 'data-theme', 'data-color-scheme'] }
              if (document.documentElement) obs.observe(document.documentElement, opts)
              if (document.body) obs.observe(document.body, opts)
            }
            const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null
            if (mq && typeof mq.addEventListener === 'function') mq.addEventListener('change', sync)
            return () => {
              if (obs) obs.disconnect()
              if (mq && typeof mq.removeEventListener === 'function') mq.removeEventListener('change', sync)
            }
          }, [])
          const [paneCollapsed, setPaneCollapsed] = useState(() => {
            try { return window.localStorage.getItem('botmode.paneCollapsed') !== '0' } catch (_err) { return true }
          })
          // 三栏可拖拽宽度：左侧 Bot 列表 / 右侧个人资料与电脑栏。
          const [paneWidth, setPaneWidth] = useState(() => {
            try { const v = Number(window.localStorage.getItem('botmode.paneWidth')); return Number.isFinite(v) && v >= 200 ? v : 256 } catch (_err) { return 256 }
          })
          const [railWidth, setRailWidth] = useState(() => {
            try { const v = Number(window.localStorage.getItem('botmode.railWidth')); return Number.isFinite(v) && v >= 260 ? v : 328 } catch (_err) { return 328 }
          })
          const beginColumnResize = (which) => (event) => {
            if (event.button !== undefined && event.button !== 0) return
            event.preventDefault()
            const startX = event.clientX
            const startW = which === 'pane' ? paneWidth : railWidth
            const minW = which === 'pane' ? 210 : 260
            const maxW = which === 'pane' ? Math.min(440, Math.round(window.innerWidth * 0.42)) : Math.min(480, Math.round(window.innerWidth * 0.46))
            try { event.currentTarget.setPointerCapture(event.pointerId) } catch (_e) { /* ignore */ }
            const onMove = (ev) => {
              const dx = ev.clientX - startX
              const next = Math.max(minW, Math.min(maxW, which === 'pane' ? startW + dx : startW - dx))
              if (which === 'pane') setPaneWidth(next)
              else setRailWidth(next)
            }
            const onUp = () => {
              window.removeEventListener('pointermove', onMove)
              window.removeEventListener('pointerup', onUp)
              window.removeEventListener('pointercancel', onUp)
              document.body.style.cursor = ''
              document.body.style.userSelect = ''
            }
            window.addEventListener('pointermove', onMove)
            window.addEventListener('pointerup', onUp)
            window.addEventListener('pointercancel', onUp)
            document.body.style.cursor = 'col-resize'
            document.body.style.userSelect = 'none'
          }
          useEffect(() => {
            try { window.localStorage.setItem('botmode.paneWidth', String(Math.round(paneWidth))) } catch (_err) { /* ignore */ }
          }, [paneWidth])
          useEffect(() => {
            try { window.localStorage.setItem('botmode.railWidth', String(Math.round(railWidth))) } catch (_err) { /* ignore */ }
          }, [railWidth])
          const [takeoverModal, setTakeoverModal] = useState(null)
          const [takeoverNotice, setTakeoverNotice] = useState(null)
          const takeoverWindowRef = useRef(null)
          const takeoverWatchRef = useRef(null)
          const takeoverNoticeTimer = useRef(null)
          const showTakeoverNotice = (notice) => {
            if (takeoverNoticeTimer.current) {
              window.clearTimeout(takeoverNoticeTimer.current)
              takeoverNoticeTimer.current = null
            }
            setTakeoverNotice(notice)
            if (notice && notice.autoHide !== false) {
              takeoverNoticeTimer.current = window.setTimeout(() => {
                setTakeoverNotice(null)
                takeoverNoticeTimer.current = null
              }, notice.tone === 'err' ? 12000 : 7000)
            }
          }
          useEffect(() => () => {
            if (takeoverNoticeTimer.current) window.clearTimeout(takeoverNoticeTimer.current)
          }, [])

          useEffect(() => {
            try { window.localStorage.setItem('botmode.paneCollapsed', paneCollapsed ? '1' : '0') } catch (_err) { /* storage unavailable */ }
          }, [paneCollapsed])
          // Standalone page: while the Bot page is mounted the shell's workspace
          // sidebar is dropped, so the Bot list is the only navigation column.
          React.useLayoutEffect(() => {
            const root = document.documentElement
            const previous = root.getAttribute('data-bm-page')
            root.setAttribute('data-bm-page', 'standalone')
            closeSidebarDrawer()
            return () => {
              if (previous === null) root.removeAttribute('data-bm-page')
              else root.setAttribute('data-bm-page', previous)
            }
          }, [])

          // 接管屏：一律独立新开一个虚拟屏窗口（顶层 KasmVNC），绝不在 DSH 内嵌一个画面。
          // 两种外壳分别处理：
          //  · 普通浏览器：window.open 得到真实顶层窗口；关闭该窗口即交还控制权（release）。
          //  · DSH 桌面（Electron，dsh-app:// 壳）：窗口内 window.open 会被主进程拦截，
          //    转而 shell.openExternal 到系统默认浏览器——这才是“单独新开一个虚拟屏窗口”。
          //    此时拿不到窗口句柄，关窗后由网关按“无观看者的接管”自动归还。
          const stopTakeoverWatch = () => {
            if (takeoverWatchRef.current) {
              window.clearInterval(takeoverWatchRef.current)
              takeoverWatchRef.current = null
            }
          }
          const watchTakeoverWindow = (botId, win, helpId = '') => {
            stopTakeoverWatch()
            takeoverWindowRef.current = win
            takeoverWatchRef.current = window.setInterval(() => {
              let closed = true
              try { closed = !win || win.closed } catch (_e) { closed = true }
              if (!closed) return
              stopTakeoverWatch()
              takeoverWindowRef.current = null
              // 关窗即交还控制权：求助单走 decide(release)，普通接管走 release。
              if (helpId) void hostCommand('screen.help.decide', { helpId, decision: 'release', note: '' }).catch(() => undefined)
              else void hostCommand('screen.release', { botId }).catch(() => undefined)
            }, 800)
          }
          useEffect(() => () => { stopTakeoverWatch() }, [])

          // 是否为 DSH 桌面壳（Electron）。桌面壳本身就跑在网关同机，外部浏览器可直连回环网关，
          // 因此不能再用“页面 host 是否回环”来判定可达性。
          const isDesktopShell = () => {
            try {
              if (typeof window === 'undefined') return false
              if (window.location && window.location.protocol === 'dsh-app:') return true
              if (window.dshDesktop && window.dshDesktop.fileActions) return true
              if (typeof navigator !== 'undefined' && /Electron/i.test(navigator.userAgent || '')) return true
            } catch (_e) { /* ignore */ }
            return false
          }

          // 计算可在“顶层新窗口”里直接载入的接管地址（KasmVNC 页或网关画布查看器）。
          // 网关只监听回环：仅当浏览器与网关同机（回环页面）或 DSH 桌面壳（本就跑在本机，
          // 外部浏览器可直连回环）时放行。
          const resolveGatewayUrl = (raw) => {
            if (!raw) return ''
            try {
              const target = new URL(raw, window.location.href)
              const isLoop = (h) => h === '127.0.0.1' || h === 'localhost' || h === '[::1]' || h === '::1'
              if (target.host === window.location.host) return target.href
              if (isLoop(target.hostname) && (isLoop(window.location.hostname) || isDesktopShell())) return target.href
              return ''
            } catch (_e) { return '' }
          }

          // 选一个“独立窗口”能直接打开的接管地址：
          //  1) KasmVNC 顶层页（有 VNC 后端时）——最完整的桌面体验；
          //  2) 网关自带画布查看器（xvfb 微虚拟机无 VNC 时的回退，依旧是独立窗口）；
          //  3) 远程中继：走同源 /gw 代理的画布查看器（KasmVNC 静态页不被 /gw 放行）。
          const pickTakeoverUrl = (res, botId) => {
            const directStream = resolveGatewayUrl((res && res.gateway_stream_url) || '')
            if (directStream) return directStream
            const token = (res && res.token) || ''
            // 画布查看器地址：优先用 Host 回传的 gateway_viewer_url；老 Host 未升级时
            // 由 gateway_ws_url 推导网关 origin 也能拼出同一地址，保证换 Host 前不至于失效。
            let viewerAbs = (res && res.gateway_viewer_url) || ''
            if (!viewerAbs && token && res && res.gateway_ws_url) {
              try {
                const gw = new URL(res.gateway_ws_url)
                const base = `${gw.protocol === 'wss:' ? 'https:' : 'http:'}//${gw.host}`
                viewerAbs = `${base}/viewer/${encodeURIComponent(botId)}?token=${encodeURIComponent(token)}`
              } catch (_e) { /* ignore */ }
            }
            const directViewer = resolveGatewayUrl(viewerAbs)
            if (directViewer) return directViewer
            // 远程中继：同源 /gw 代理的画布查看器（KasmVNC 静态页不被 /gw 放行）。
            if (token && viewerAbs) {
              try {
                return `${window.location.origin}/gw/viewer/${encodeURIComponent(botId)}?token=${encodeURIComponent(token)}`
              } catch (_e) { /* ignore */ }
            }
            return ''
          }

          // DSH 桌面壳：window.open(http URL) 由主进程 shell.openExternal 到系统默认浏览器。
          // 返回值在桌面壳里恒为 null（窗口被 deny），但外部窗口确实已打开，只负责把 URL 交出去。
          const openInExternalBrowser = (url) => {
            try {
              const opened = window.open(url, '_blank', 'noopener,noreferrer')
              try { if (opened) opened.focus() } catch (_e) { /* ignore */ }
              return true
            } catch (_e) { /* fall through to anchor */ }
            try {
              const a = document.createElement('a')
              a.href = url
              a.target = '_blank'
              a.rel = 'noopener noreferrer'
              a.style.display = 'none'
              document.body.appendChild(a)
              a.click()
              a.remove()
              return true
            } catch (_e) { return false }
          }

          const openScreenTakeover = async (targetBot, helpEntry = null) => {
            const botId = (targetBot && targetBot.id) || (helpEntry && helpEntry.botId)
            if (!botId) return
            const botObj = bots.find(b => b.id === botId) || targetBot
            const botName = (botObj && botObj.name) || (helpEntry && helpEntry.botName) || botId
            let res
            try {
              res = await hostCommand('screen.takeover', {
                botId,
                reason: (helpEntry && helpEntry.reason) || 'human',
              })
            } catch (err) {
              showTakeoverNotice({ tone: 'err', text: `${t('screen.takeoverFailed')}: ${err && err.message ? err.message : err}` })
              return
            }
            // 默认作为“屏幕”标签页内嵌打开（Hermes 式多标签）；标签头仍保留「弹出独立窗口」。
            const popoutUrl = pickTakeoverUrl(res, botId)
            openPage({
              kind: 'screen',
              refId: botId,
              botId,
              botName,
              helpId: (helpEntry && helpEntry.id) || '',
              category: (helpEntry && helpEntry.category) || '',
              reasonLabel: (helpEntry && helpEntry.reasonLabel) || '',
              reasonSummary: (helpEntry && helpEntry.reasonSummary) || '',
              actionRequired: (helpEntry && helpEntry.actionRequired) || '',
              tried: (helpEntry && helpEntry.tried) || '',
              reason: (helpEntry && helpEntry.reason) || '',
              gatewayStreamUrl: (res && res.gateway_stream_url) || '',
              gatewayWsUrl: (res && res.gateway_ws_url) || '',
              popoutUrl,
            })
          }

          const botActivity = () => () => {}
          const botSeen = () => () => {}

          const sessionRowsOf = (bot) => {
            const roomSessions = hiddenRoomSessionIds()
            const knownSessions = (list.ids || []).filter(id => !roomSessions.has(id))
            // Prefer the persisted chat slots; fall back to the old session-list
            // heuristic for Hosts that predate chat slots.
            const slots = chatsByBot[bot.id]
            const rows = Array.isArray(slots) && slots.length > 0
              ? slots.map(slot => ({
                id: slot.id,
                title: slot.kind === 'primary' ? (bot.name || bot.sessionId || slot.id) : (slot.title || slot.id),
                kind: slot.kind,
                sessionId: slot.sessionId,
                archived: slot.archived === true,
                primary: slot.kind === 'primary',
                active: slot.id === activeChatId,
                summary: knownSessions.includes(slot.sessionId) && list.byId[slot.sessionId]
                  ? list.byId[slot.sessionId]
                  : {
                    sessionId: slot.sessionId,
                    displayTitle: slot.title || bot.name,
                    cwd: bot.dir || '',
                    updatedAt: bot.lastTurnAt ? Date.parse(bot.lastTurnAt) || 0 : 0,
                    running: slot.id === 'primary' && bot.running === true,
                  },
              }))
              : knownSessions
                .filter(id => id === bot.sessionId || (bot.dir && list.byId[id] && list.byId[id].cwd === bot.dir && list.byId[id].blank !== true))
                .map(id => ({
                  id: id === bot.sessionId ? 'primary' : id,
                  title: id === bot.sessionId ? (bot.name || id) : (list.byId[id].displayTitle || id),
                  sessionId: id,
                  primary: id === bot.sessionId,
                  active: (id === bot.sessionId) === (activeChatId === 'primary'),
                  summary: list.byId[id],
                }))
            rows.sort((a, b) => (b.primary ? 1 : 0) - (a.primary ? 1 : 0)
              || ((b.summary && b.summary.updatedAt) || 0) - ((a.summary && a.summary.updatedAt) || 0))
            return rows
          }

          const q = query.trim().toLowerCase()
          const visibleBots = bots.filter(bot => q === '' || `${bot.name} ${bot.role || ''}`.toLowerCase().includes(q))
          const visibleGroups = groups.filter(group => q === '' || `${group.name} ${(group.messages || []).slice(-1).map(m => m.text).join(' ')}`.toLowerCase().includes(q))

          const activeTab = tabs.find(tb => tb.id === activeTabId) || null
          const activeChatId = activeTab && activeTab.kind === 'bot' ? (activeTab.chatId || 'primary') : 'primary'
          const selection = !activeTab ? null
            : activeTab.kind === 'bot' ? { kind: 'bot', id: activeTab.refId }
              : activeTab.kind === 'screen' ? { kind: 'bot', id: activeTab.refId }
                : activeTab.kind === 'terminal' ? { kind: 'terminal', id: activeTab.refId }
                  : activeTab.kind === 'group' ? { kind: 'group', id: activeTab.refId }
                    : { kind: 'settings', module: activeTab.module || 'soul', botId: activeTab.botId || '' }
          const selectedBot = selection && selection.kind === 'bot'
            ? bots.find(bot => bot.id === selection.id)
            : undefined
          const isSettingsView = selection && (selection.kind === 'settings' || selection.kind === 'memory')
          const activeBot = selectedBot
          // 打开设置页时自动折叠左侧 Bot 列表栏；离开时恢复此前状态。
          // 设置针对当前 Bot，左栏折叠后右侧设置区即可全宽展示。
          const paneCollapsedBeforeSettingsRef = useRef(null)
          useEffect(() => {
            if (isSettingsView) {
              if (paneCollapsedBeforeSettingsRef.current === null) paneCollapsedBeforeSettingsRef.current = paneCollapsed
              if (!paneCollapsed) setPaneCollapsed(true)
            } else if (paneCollapsedBeforeSettingsRef.current !== null) {
              setPaneCollapsed(paneCollapsedBeforeSettingsRef.current)
              paneCollapsedBeforeSettingsRef.current = null
            }
          }, [isSettingsView])
          const activeGroup = selection && selection.kind === 'group'
            ? groups.find(group => group.id === selection.id)
            : undefined
          const activeRows = activeBot ? sessionRowsOf(activeBot) : []
          const activeChatRow = activeRows.find(row => row.id === activeChatId)
          // A child chat reads its own Session; the primary reads bot.sessionId.
          const activeSessionId = activeBot
            ? (activeChatId === 'primary' ? activeBot.sessionId : (activeChatRow && activeChatRow.sessionId) || null)
            : null
          // Human-interaction cards live in the conversation now, filtered to
          // whichever Bot/Group Room the user is currently looking at.
          const inScope = (entry) => {
            if (!entry) return false
            if (activeGroup) return entry.roomId === activeGroup.id
            if (activeBot) return entry.botId === activeBot.id && !entry.roomId
            return false
          }
          const scopedInteractions = {
            approvals: approvals.filter(inScope),
            questions: questions.filter(inScope),
            screenHelps: screenHelps.filter(inScope),
            onCommand: hostCommand,
            onTakeover: (entry) => { void openScreenTakeover(null, entry) },
          }

          // 设置标签按 botId + module 区分：设置针对当前 Bot，不同 Bot 的设置互不串台。
          const tabKeyOf = (page) => page.kind === 'settings'
            ? `settings:${page.botId || 'all'}:${page.module || 'soul'}`
            : page.kind === 'bot'
              ? `bot:${page.refId}:${page.chatId || 'primary'}`
              : page.kind === 'terminal'
                ? `terminal:${page.refId}:${page.nonce || ''}`  // 每次打开终端都是全新窗口/会话
                : `${page.kind}:${page.refId}`
          const openPage = (page, opts = {}) => {
            setForm(null)
            setChatViewTab('chat')
            if (page.kind === 'bot') void loadChats(page.refId)
            const key = tabKeyOf(page)
            const existing = tabs.find(tb => tabKeyOf(tb) === key)
            if (existing) {
              // 同一 Bot 的屏幕标签重复接管：用最新 token / 网关地址刷新，避免旧令牌过期。
              if (page.kind === 'screen') setTabs(prev => prev.map(tb => tb.id === existing.id ? { ...tb, ...page } : tb))
              setActiveTabId(existing.id)
              return existing.id
            }
            const id = `tab_${Date.now()}_${++tabSeqRef.current}`
            // Messenger-style direct switching from left rail: replace the active primary conversation
            // tab instead of piling up redundant browser tabs, while keeping screen/settings/child tabs intact.
            if (opts.replacePrimary && (page.kind === 'bot' || page.kind === 'group') && (!page.chatId || page.chatId === 'primary')) {
              const cur = tabs.find(tb => tb.id === activeTabId)
              if (cur && (cur.kind === 'bot' || cur.kind === 'group') && (!cur.chatId || cur.chatId === 'primary')) {
                setTabs(prev => prev.map(tb => tb.id === cur.id ? { ...page, id } : tb))
                setActiveTabId(id)
                return id
              }
            }
            setTabs(prev => prev.some(tb => tabKeyOf(tb) === key) ? prev : [...prev, { ...page, id }])
            setActiveTabId(id)
            return id
          }
          const releaseScreenTab = (tab) => {
            if (!tab) return
            if (tab.helpId) void hostCommand('screen.help.decide', { helpId: tab.helpId, decision: 'release', note: '' }).catch(() => undefined)
            else void hostCommand('screen.release', { botId: tab.refId }).catch(() => undefined)
          }
          const closeTab = (id) => {
            const tab = tabs.find(tb => tb.id === id)
            if (tab && tab.kind === 'screen') releaseScreenTab(tab)
            const idx = tabs.findIndex(tb => tb.id === id)
            const next = tabs.filter(tb => tb.id !== id)
            setTabs(next)
            if (activeTabId === id) setActiveTabId(next.length ? next[Math.max(0, Math.min(idx, next.length - 1))].id : '')
          }
          // 兼容既有 setSelection(...) 调用点：翻译成“打开/关闭标签”。
          const setSelection = (sel) => {
            if (!sel) { if (activeTabId) closeTab(activeTabId); return }
            if (sel.kind === 'bot') openPage({ kind: 'bot', refId: sel.id })
            else if (sel.kind === 'group') openPage({ kind: 'group', refId: sel.id })
            else openPage({ kind: 'settings', module: sel.module || (sel.kind === 'memory' ? 'memory' : 'soul'), botId: sel.botId || '' })
          }
          const tabTitleOf = (tab) => {
            if (!tab) return ''
            if (tab.kind === 'bot') {
              const b = bots.find(x => x.id === tab.refId)
              const base = b ? b.name : tab.refId
              if (!tab.chatId || tab.chatId === 'primary') return base
              const chats = chatsByBot[tab.refId] || []
              const child = chats.find(c => c.id === tab.chatId)
              return `${base} · ${child && child.title ? child.title : tab.chatId}`
            }
            if (tab.kind === 'group') { const g = groups.find(x => x.id === tab.refId); return g ? g.name : tab.refId }
            if (tab.kind === 'screen') return `${tab.botName || tab.refId} · ${t('screen.tabLabel')}`
            if (tab.kind === 'terminal') {
              const b = bots.find(x => x.id === tab.refId)
              return `${b ? b.name : tab.refId} · ${t('profile.terminalTab')}`
            }
            if (tab.kind === 'settings') {
              const b = bots.find(x => x.id === tab.botId)
              return b ? `${b.name} · ${t('pane.settings')}` : t('pane.settings')
            }
            return t('pane.settings')
          }
          const openBotEntry = (bot, chatId = 'primary', opts = {}) => openPage({ kind: 'bot', refId: bot.id, chatId }, opts)
          const openGroupEntry = (group, opts = {}) => openPage({ kind: 'group', refId: group.id }, opts)
          const openSettingsView = (moduleKey = 'soul', targetBotId = '') => openPage({ kind: 'settings', module: moduleKey, botId: targetBotId || (activeBot && activeBot.id) || '' })
          const createGroup = async (draft) => {
            const room = await hostCommand('room.save', { draft: {
              name: draft.name,
              memberIds: draft.members,
              mode: draft.mode || 'auto',
              leadBotId: draft.leadBotId || '',
              workDir: draft.workDir || '',
              purpose: draft.purpose || '',
              notes: draft.notes || '',
              tokenLimit: draft.tokenLimit !== undefined ? draft.tokenLimit : 0,
              idleRoundLimit: draft.idleRoundLimit || 5,
              maxRounds: draft.maxRounds !== undefined ? draft.maxRounds : 0,
              maxMessages: draft.maxMessages !== undefined ? draft.maxMessages : 0,
              color: COLORS[(groups.length + 2) % COLORS.length],
            } })
            setForm(null)
            setSelection({ kind: 'group', id: room.id })
          }
          const saveGroup = async (group, draft) => {
            await hostCommand('room.save', { roomId: group.id, draft: {
              name: draft.name,
              memberIds: draft.members,
              mode: draft.mode || group.mode || 'auto',
              leadBotId: draft.leadBotId || '',
              workDir: draft.workDir ?? group.workDir ?? '',
              purpose: draft.purpose ?? group.purpose ?? '',
              notes: draft.notes ?? group.notes ?? '',
              tokenLimit: draft.tokenLimit !== undefined ? draft.tokenLimit : ((group.budget && group.budget.tokenLimit) ?? 0),
              idleRoundLimit: draft.idleRoundLimit ?? (group.budget && group.budget.idleRoundLimit) ?? 5,
              maxRounds: draft.maxRounds !== undefined ? draft.maxRounds : ((group.budget && group.budget.maxRounds) ?? 0),
              maxMessages: draft.maxMessages !== undefined ? draft.maxMessages : ((group.budget && group.budget.maxMessages) ?? 0),
            } })
            setForm(null)
          }
          const deleteGroup = async (group) => {
            await hostCommand('room.delete', { roomId: group.id })
            setForm(null)
            setSelection(null)
          }

          const botRow = (bot) => {
            const summary = sessionOf(list, bot)
            const active = activeBot && activeBot.id === bot.id
            const time = bot.lastTurnAt ? Date.parse(bot.lastTurnAt) : (summary && summary.updatedAt)
            const preview = bot.lastReply || bot.role || t('card.noPreview')
            const scr = screensMap[bot.id]
            const scrState = scr && scr.healthy && scr.state !== 'STOPPED' ? scr.state : ''
            return h('button', {
              key: bot.id, type: 'button', className: 'bm-frow', 'data-active': active,
              onClick: () => openBotEntry(bot),
            },
              h(BotAvatarBadge, { bot, size: 'sm' }),
              h('span', { className: 'bm-frow-text' },
                h('span', { className: 'bm-frow-top' },
                  h('span', { className: 'bm-frow-name' }, bot.name),
                  time ? h('span', { className: 'bm-frow-time' }, new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })) : null),
                h('span', { className: 'bm-frow-preview' }, preview)),
              scrState ? h('span', { className: 'bm-bot-screen-dot', 'data-state': scrState, title: scrState }) : null,
              bot.running ? h('span', { className: 'bm-srow-dot', 'data-running': true }) : null)
          }

          const groupRow = (group) => {
            const active = activeGroup && activeGroup.id === group.id
            const last = (group.messages || []).length > 0 ? group.messages[group.messages.length - 1] : undefined
            const preview = last ? `${last.name}: ${last.text}` : t('group.emptyPreview')
            return h('button', {
              key: group.id, type: 'button', className: 'bm-frow', 'data-active': active,
              onClick: () => openGroupEntry(group),
            },
              h(GroupAvatar, { group, bots, px: 30 }),
              h('span', { className: 'bm-frow-text' },
                h('span', { className: 'bm-frow-top' },
                  h('span', { className: 'bm-frow-name' }, group.name),
                  last ? h('span', { className: 'bm-frow-time' }, new Date(last.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })) : null),
                h('span', { className: 'bm-frow-preview' }, preview)),
              group.needsYou ? h('span', { className: 'bm-unread' }) : null)
          }

          const hostNotice = hostSnapshot.status === 'ready'
            ? null
            : h('div', { className: 'bm-room-alert' },
              h('span', null, hostSnapshot.status === 'loading'
                ? t('host.loading')
                : `${t('host.error')}: ${hostSnapshot.error || ''}`),
              hostSnapshot.status === 'error'
                ? h('button', { className: 'bm-btn small', onClick: () => { void refreshHost() } }, t('host.retry'))
                : null)
          const paneToggleLabel = t(paneCollapsed ? 'pane.expand' : 'pane.collapse')
          const paneCollapseButton = h('button', {
            type: 'button',
            className: 'bm-pane-collapse',
            title: paneToggleLabel,
            'aria-label': paneToggleLabel,
            'aria-expanded': paneCollapsed ? 'false' : 'true',
            onClick: () => setPaneCollapsed(value => !value),
          }, h(SidebarToggleIcon, { size: 16 }))
          const paneRail = h('div', { className: 'bm-pane-rail' },
            visibleBots.length === 0
              ? h('span', { className: 'bm-pane-rail-empty' }, t('pane.empty'))
              : visibleBots.map(bot => h('button', {
                key: `rail-bot-${bot.id}`,
                type: 'button',
                className: 'bm-pane-rail-btn bm-rail-avatar-tile',
                title: bot.role ? `${bot.name} · ${bot.role}` : bot.name,
                'aria-label': bot.name,
                'data-active': Boolean(activeBot && activeBot.id === bot.id) || undefined,
                onClick: () => openBotEntry(bot, 'primary', { replacePrimary: true }),
              },
                h(BotAvatarBadge, { bot, px: 34 }),
                bot.running ? h('span', { className: 'bm-pane-rail-dot' }) : null)),
            visibleGroups.length > 0 ? h('span', { className: 'bm-pane-rail-sep' }) : null,
            visibleGroups.map(group => h('button', {
              key: `rail-group-${group.id}`,
              type: 'button',
              className: 'bm-pane-rail-btn bm-rail-avatar-tile',
              title: group.name,
              'aria-label': group.name,
              'data-active': Boolean(activeGroup && activeGroup.id === group.id) || undefined,
              onClick: () => openGroupEntry(group, { replacePrimary: true }),
            },
              h(GroupAvatar, { group, bots, px: 34 }),
              group.needsYou ? h('span', { className: 'bm-pane-rail-dot' }) : null)))
          const paneRailFoot = h('div', { className: 'bm-pane-rail-foot' },
            h('button', {
              type: 'button',
              className: 'bm-pane-rail-btn bm-rail-tool-btn',
              title: t('profile.newGroup'),
              'aria-label': t('profile.newGroup'),
              onClick: () => setForm({ mode: 'group' }),
            }, h('svg', { width: 17, height: 17, viewBox: '0 0 20 20', fill: 'none', 'aria-hidden': true },
              h('circle', { cx: 7.5, cy: 7.5, r: 2.6, stroke: 'currentColor', strokeWidth: '1.45' }),
              h('path', { d: 'M3.2 15.2c.6-2.2 2.2-3.3 4.3-3.3s3.7 1.1 4.3 3.3', stroke: 'currentColor', strokeWidth: '1.45', strokeLinecap: 'round' }),
              h('circle', { cx: 13.8, cy: 8.2, r: 2, stroke: 'currentColor', strokeWidth: '1.35' }),
              h('path', { d: 'M13.8 12.2c1.5.2 2.6 1.1 3.1 2.8', stroke: 'currentColor', strokeWidth: '1.35', strokeLinecap: 'round' }))),
            h('button', {
              type: 'button',
              className: 'bm-pane-rail-btn bm-rail-tool-btn',
              title: t('profile.toggleList'),
              'aria-label': t('profile.toggleList'),
              onClick: () => setPaneCollapsed(value => !value),
            }, h(SidebarToggleIcon, { size: 17 })),
            h('button', {
              type: 'button',
              className: 'bm-pane-rail-btn bm-rail-tool-btn',
              title: t('remote.button'),
              'aria-label': t('remote.button'),
              onClick: () => setRemoteOpen(true),
            }, h(RemoteIcon, { size: 17 })),
            h('button', {
              type: 'button',
              className: 'bm-pane-rail-btn bm-rail-tool-btn',
              'data-active': isSettingsView ? 'true' : undefined,
              title: t('pane.settings'),
              'aria-label': t('pane.settings'),
              onClick: () => openSettingsView('soul'),
            }, h(SettingsIcon, { kind: 'gear' })),
            h('button', {
              type: 'button',
              className: 'bm-pane-rail-btn bm-rail-tool-btn bm-rail-harness-btn',
              title: t('foot.back'),
              'aria-label': t('foot.back'),
              onClick: toHarness,
            }, h(PanelIcon, { size: 17 })))
          const brandHeader = h('div', { className: 'bm-ds-brand' },
            h('span', { className: 'bm-ds-brand-name' },
              h('span', { className: 'bm-ds-brand-word' }, 'quay'),
              h('span', { className: 'bm-ds-brand-tag' }, 'BOT')))
          const pane = h('aside', {
            className: 'bm-pane',
            'data-collapsed': paneCollapsed ? 'true' : undefined,
            style: paneCollapsed ? undefined : { width: `${Math.round(paneWidth)}px`, transition: 'none' },
          },
            paneCollapsed ? null : brandHeader,
            paneCollapsed
              ? h('div', { className: 'bm-pane-head bm-pane-head-rail' },
                h('button', {
                  type: 'button',
                  className: 'bm-pane-rail-btn bm-rail-plus-btn',
                  title: t('page.new'),
                  'aria-label': t('page.new'),
                  onClick: () => setForm({ mode: 'create' }),
                }, h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
                  h('path', { d: 'M12 5v14M5 12h14', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' }))))
              : h('div', { className: 'bm-pane-head' },
                h('span', { className: 'bm-pane-title' }, h(PanelIcon, { size: 16 }), t('pane.title')),
                h('div', { className: 'bm-pane-actions' }, paneCollapseButton)),
            paneCollapsed
              ? paneRail
              : h(React.Fragment, null,
                h('button', {
                  type: 'button',
                  className: 'bm-new-bot-btn',
                  onClick: () => setForm({ mode: 'create' }),
                }, h(PlusCircleIcon, { size: 15 }), t('page.new')),
                h('input', {
                  className: 'bm-search', value: query, placeholder: t('pane.search'),
                  onChange: event => setQuery(event.target.value),
                }),
                h('div', { className: 'bm-groups' },
                  h('div', { className: 'bm-section' },
                    h('span', null, t('pane.general'))),
                  visibleBots.length === 0
                    ? h('p', { className: 'bm-muted bm-pane-empty' }, t('pane.empty'))
                    : h('div', { className: 'bm-bot-group' }, visibleBots.map(botRow)),
                  h('div', { className: 'bm-section' },
                    h('span', null, t('pane.groups')),
                    h('button', { className: 'bm-section-add', onClick: () => setForm({ mode: 'group' }) }, t('pane.newGroup'))),
                  visibleGroups.length === 0
                    ? h('p', { className: 'bm-muted bm-pane-empty' }, t('group.none'))
                    : visibleGroups.map(groupRow))),
            paneCollapsed
              ? paneRailFoot
              : h('div', { className: 'bm-pane-foot' },
                h('button', {
                  type: 'button',
                  className: 'bm-pane-foot-btn',
                  'data-active': isSettingsView ? 'true' : undefined,
                  onClick: () => openSettingsView('soul'),
                }, h(SettingsIcon, { kind: 'gear' }), t('pane.settings')),
                h('button', {
                  type: 'button',
                  className: 'bm-pane-foot-btn',
                  onClick: toHarness,
                }, t('foot.back'))))

          const newChat = async (bot) => {
            if (chatBusy) return
            setChatBusy(true)
            try {
              const res = await hostCommand('chat.create', { botId: bot.id, title: '' })
              await loadChats(bot.id)
              if (res && res.chatId) openBotEntry(bot, res.chatId)
            } finally { setChatBusy(false) }
          }
          const manageChat = async (bot, row, action) => {
            if (chatBusy) return
            setChatBusy(true)
            try {
              await hostCommand(action === 'archive' ? 'chat.archive' : 'chat.delete', {
                botId: bot.id, chatId: row.id,
              })
              await loadChats(bot.id)
              // Clearing the active chat rotates its Session; re-open to rebind.
              if (row.id === activeChatId) {
                const tab = tabs.find(tb => tb.id === activeTabId)
                if (tab) setTabs(prev => prev.map(tb => tb.id === tab.id ? { ...tb, sessionEpoch: Date.now() } : tb))
              }
            } finally { setChatBusy(false) }
          }
          const removeArchive = async (bot, record) => {
            try {
              await hostCommand('chat.archive.delete', {
                botId: bot.id, chatId: record.chatId || 'primary', stamp: record.stamp || '',
              })
              await loadChats(bot.id)
            } catch (_error) { /* best effort */ }
          }
          const detailBody = activeBot
            ? h(BotDetail, {
              bot: activeBot,
              summary: sessionOf(list, activeBot),
              sessions: activeRows,
              models,
              routines: routines.filter(routine => routine.botId === activeBot.id),
              onCommand: hostCommand,
              brief: bots.length >= 2 ? h(BriefBox, { bots, onCommand: hostCommand }) : null,
              onOpen: (bot) => openBotEntry(bot),
              onOpenSession: (id) => openBotEntry(activeBot, id),
              onNewChat: () => newChat(activeBot),
              onManageChat: (row, action) => manageChat(activeBot, row, action),
              onRemoveArchive: (record) => removeArchive(activeBot, record),
              chatBusy,
              archives: archivesByBot[activeBot.id] || [],
              onEdit: (bot) => setForm({ mode: 'edit', bot }),
              onDelete: deleteBot,
              onMigrate: (bot) => migrateBot(bot),
            })
            : null
          const screenTab = activeTab && activeTab.kind === 'screen' ? activeTab : null
          const terminalTab = activeTab && activeTab.kind === 'terminal' ? activeTab : null
          const terminalBot = terminalTab ? bots.find(b => b.id === terminalTab.refId) : null
          const openTerminalTabs = tabs.filter(tb => tb.kind === 'terminal')
          // 每次点击「终端」都开一个全新窗口（新 nonce -> 新 tab -> 新会话）。
          const openTerminal = (b) => openPage({ kind: 'terminal', refId: b && b.id, nonce: `${Date.now()}_${++tabSeqRef.current}` })
          const activeSkillsCount = activeBot
            ? ((Array.isArray(activeBot.discoveredSkills) && activeBot.discoveredSkills.length > 0
              ? activeBot.discoveredSkills.filter(s => s.enabled !== false).length
              : (activeBot.skills ? activeBot.skills.length : 0))
              + ((mcpInfo && Array.isArray(mcpInfo.botServers)) ? mcpInfo.botServers.length : 0))
            : 0
          const activeMemoryLabel = (() => {
            if (!memoryHub) return ''
            const st = memoryHub.status || memoryHub.mode || ''
            if (st === 'gateway' || st === 'ok' || memoryHub.healthy === true) return t('memory.modeGateway')
            if (st === 'fallback' || st === 'local') return t('memory.modeFallbackShort')
            return ''
          })()
          const showTabBar = tabs.length > 1 || Boolean(screenTab) || Boolean(terminalTab) || isSettingsView || Boolean(form)
          const tabBar = showTabBar
            ? h('div', { className: 'bm-tabbar' },
              h('div', { className: 'bm-tabbar-strip' },
                tabs.map(tab => h('div', {
                  key: tab.id,
                  className: 'bm-tab',
                  'data-active': tab.id === activeTabId ? 'true' : undefined,
                  'data-kind': tab.kind,
                  role: 'tab',
                  title: tabTitleOf(tab),
                  onClick: () => { setActiveTabId(tab.id); setForm(null); setTabPickerOpen(false) },
                },
                tab.kind === 'screen' ? h('span', { className: 'bm-tab-ic', 'data-kind': 'screen' }) : null,
                tab.kind === 'terminal' ? h('span', { className: 'bm-tab-ic', 'data-kind': 'terminal' }) : null,
                h('span', { className: 'bm-tab-label' }, tabTitleOf(tab)),
                h('button', {
                  type: 'button', className: 'bm-tab-close', 'aria-label': 'close',
                  onClick: (e) => { e.stopPropagation(); closeTab(tab.id) },
                }, '×')))),
              h('div', { className: 'bm-tabbar-tail' },
                h('button', { type: 'button', className: 'bm-tab-add', title: t('tabs.new'), onClick: () => setTabPickerOpen(v => !v) }, '+'),
                tabPickerOpen
                  ? h('div', { className: 'bm-tab-picker' },
                    bots.map(b => h('button', { key: `pick-b-${b.id}`, type: 'button', className: 'bm-tab-pick', onClick: () => { openPage({ kind: 'bot', refId: b.id }); setTabPickerOpen(false) } }, b.name)),
                    groups.map(g => h('button', { key: `pick-g-${g.id}`, type: 'button', className: 'bm-tab-pick', onClick: () => { openPage({ kind: 'group', refId: g.id }); setTabPickerOpen(false) } }, g.name)),
                    h('button', { type: 'button', className: 'bm-tab-pick', onClick: () => { openSettingsView('soul'); setTabPickerOpen(false) } }, t('pane.settings')))
                  : null))
            : null
          // 所有已打开的终端标签页保持挂载（非当前标签隐藏但不销毁 PTY，关闭标签 × 时才销毁进程树）。
          const terminalViews = openTerminalTabs.map(tab => {
            const tbBot = bots.find(b => b.id === tab.refId)
            if (!tbBot) return null
            return h(TerminalView, {
              key: `terminal-${tab.id}`,
              bot: tbBot,
              active: Boolean(terminalTab && terminalTab.id === tab.id),
              onCommand: hostCommand,
              onClose: () => closeTab(tab.id),
              onOpenUrl: openInExternalBrowser,
            })
          })
          const detail = terminalTab
            ? (terminalBot ? null : h('div', { className: 'bm-detail-empty' }, t('host.loading')))
            : screenTab
            ? h(ScreenTakeoverModal, {
              key: `screentab-${screenTab.id}`,
              inline: true,
              modal: screenTab,
              screen: screensMap[screenTab.refId] || null,
              onCommand: hostCommand,
              onScreenInput: sendScreenInput,
              onClose: () => closeTab(screenTab.id),
              popoutUrl: screenTab.popoutUrl,
              onPopout: (u) => { if (u) openInExternalBrowser(u) },
            })
            : form
            ? form.mode === 'group'
              ? h(GroupForm, {
                key: 'group-create',
                bots,
                onCancel: () => setForm(null),
                onSave: createGroup,
              })
              : form.mode === 'groupEdit'
                ? h(GroupForm, {
                  key: `group-${form.group.id}`,
                  bots,
                  group: form.group,
                  onCancel: () => setForm(null),
                  onSave: (draft) => saveGroup(form.group, draft),
                  onDelete: () => deleteGroup(form.group),
                })
                : h(BotForm, {
                  key: form.mode === 'edit' ? `bot-${form.bot.id}` : 'bot-create',
                  mode: form.mode,
                  bot: form.bot,
                  lang: activeLang,
                  sections,
                  models,
                  onReloadModels: (force) => { void loadModels(force) },
                  initial: form.mode === 'create'
                    ? {
                      name: '', role: '', instructions: '',
                      audience: '', outputContract: '', escalation: '', handoff: '',
                      color: '',
                      avatar: null,
                      sectionId: sections[0] ? sections[0].id : 'general',
                      model: { provider: '', model: '', reasoningEffort: '' },
                      tools: { allow: [], deny: [] },
                      approvalPolicy: 'ask',
                    }
                    : {
                      name: form.bot.name,
                      role: form.bot.role || '',
                      instructions: form.bot.instructions || '',
                      audience: form.bot.audience || '',
                      outputContract: form.bot.outputContract || '',
                      escalation: form.bot.escalation || '',
                      handoff: form.bot.handoff || '',
                      color: form.bot.color || COLORS[0],
                      avatar: form.bot.avatar ? { ...form.bot.avatar } : defaultClientAvatar(form.bot.color),
                      sectionId: form.bot.sectionId || 'general',
                      model: form.bot.model || { provider: '', model: '', reasoningEffort: '' },
                      tools: form.bot.tools || { allow: [], deny: [] },
                      approvalPolicy: form.bot.approvalPolicy || 'ask',
                    },
                  onCancel: () => setForm(null),
                  onDone: () => setForm(null),
                })
            : isSettingsView
              ? h(SettingsView, {
                key: `settings-${selection && selection.botId ? selection.botId : 'all'}`,
                initialBotId: (selection && selection.botId) || '',
                initialModule: (selection && selection.module) || (selection && selection.kind === 'memory' ? 'memory' : 'soul'),
                bots,
                rooms: groups,
                routines,
                sections,
                models,
                memory: memoryHub,
                mcp: mcpInfo,
                webhooks: webhooksList,
                notificationLogs,
                settings: appSettings,
                usage: usageSummary,
                artifacts: artifactsList,
                tools: hostTools,
                runtime: runtimeInfo,
                screenGateway,
                systemInfo: (hostSnapshot.state && hostSnapshot.state.system) || null,
                onReloadModels: (force) => { void loadModels(force) },
                onCommand: hostCommand,
                onNewBot: () => setForm({ mode: 'create' }),
                onEditGroup: (room) => setForm({ mode: 'groupEdit', group: room }),
              })
            : activeGroup
              ? h(GroupChat, {
                key: activeGroup.id,
                group: activeGroup,
                bots,
                settings: appSettings,
                interactions: scopedInteractions,
                onEdit: () => setForm({ mode: 'groupEdit', group: activeGroup }),
              })
              : activeBot
                ? h('div', { className: 'bm-workspace' },
                  h(ChatPane, {
                    key: `${activeSessionId}:${activeChatId}:${activeTab && activeTab.sessionEpoch || 0}`,
                    sessionId: activeSessionId,
                    chatId: activeChatId,
                    bot: activeBot,
                    models,
                    onReloadModels: (force) => { void loadModels(force) },
                    detail: detailBody,
                    viewTab: chatViewTab,
                    onViewTabChange: setChatViewTab,
                    railOpen,
                    onToggleRail: () => setRailOpen(v => !v),
                    onActivity: botActivity(activeBot),
                    onSeen: botSeen(activeBot),
                    interactions: scopedInteractions,
                  }),
                  railOpen
                    ? h(React.Fragment, null,
                      h('div', {
                        className: 'bm-col-resizer',
                        role: 'separator',
                        'aria-orientation': 'vertical',
                        title: t('layout.resize'),
                        onPointerDown: beginColumnResize('rail'),
                      }),
                      h(RightScreenPanel, {
                        key: `rail-${activeBot.id}`,
                        width: railWidth,
                        bot: activeBot,
                        screen: screensMap[activeBot.id] || null,
                        screenGateway,
                        systemInfo: (hostSnapshot.state && hostSnapshot.state.system) || null,
                        hostScreenSupported: Boolean(hostSnapshot.state && 'screenGateway' in hostSnapshot.state),
                        gatewayAvailable: screenGateway.available === true,
                        routines: routines.filter(routine => routine.botId === activeBot.id),
                        sessionCount: activeRows.length,
                        skillsCount: activeSkillsCount,
                        memoryLabel: activeMemoryLabel,
                        onCommand: hostCommand,
                        onRefreshHost: () => { void refreshHost() },
                        onOpenSystemSettings: () => openSettingsView('system', activeBot.id),
                        onOpenSettings: (mod) => openSettingsView(mod || 'soul', activeBot.id),
                        onOpenRemote: () => setRemoteOpen(true),
                        onOpenDetail: () => setChatViewTab(v => (v === 'detail' ? 'chat' : 'detail')),
                        onCloseRail: () => setRailOpen(false),
                        onNewChat: () => { void newChat(activeBot) },
                        onEditBot: (b) => setForm({ mode: 'edit', bot: b }),
                        onOpenTakeover: (b) => openScreenTakeover(b, screenHelps.find(s => s.botId === b.id) || null),
                        onOpenTerminal: openTerminal,
                      }))
                    : null)
                : activeBot
                  ? h('section', { className: 'bm-detail-col' }, detailBody)
                  : h('div', { className: 'bm-empty-companion-host' },
                    h(EmptyBotCompanion, {
                      bots,
                      onCreate: () => setForm({ mode: 'create' }),
                      onPick: (bot) => openBotEntry(bot),
                    }))

          const fullBleedRight = !form && (isSettingsView || Boolean(screenTab) || Boolean(terminalTab) || activeGroup || Boolean(activeBot) || !activeTab)
          return h('div', { className: 'bm-page bm-page-split', 'data-bm-theme': bmTheme },
            h('style', null, CSS + DS_THEME_CSS),
            pane,
            paneCollapsed ? null : h('div', {
              className: 'bm-col-resizer',
              role: 'separator',
              'aria-orientation': 'vertical',
              title: t('layout.resize'),
              onPointerDown: beginColumnResize('pane'),
            }),
            h('section', {
              className: 'bm-detail-col',
              style: fullBleedRight ? { padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' } : undefined,
            }, tabBar, hostNotice, terminalViews, detail),
            remoteOpen ? h(RemoteDialog, { onClose: () => setRemoteOpen(false) }) : null,
            h(ScreenTakeoverModal, {
              modal: takeoverModal,
              screen: takeoverModal ? (screensMap[takeoverModal.botId] || null) : null,
              onCommand: hostCommand,
              onScreenInput: sendScreenInput,
              onClose: () => setTakeoverModal(null),
            }),
            takeoverNotice
              ? h('div', {
                className: 'bm-takeover-toast',
                'data-tone': takeoverNotice.tone || 'info',
                style: {
                  position: 'fixed', right: '22px', bottom: '22px', zIndex: 9999,
                  maxWidth: '440px', padding: '12px 14px', borderRadius: '10px',
                  background: takeoverNotice.tone === 'err' ? 'rgba(127,29,29,.97)'
                    : takeoverNotice.tone === 'ok' ? 'rgba(6,78,59,.97)' : 'rgba(15,23,42,.97)',
                  color: '#e2e8f0', fontSize: '12.5px', lineHeight: 1.55,
                  boxShadow: '0 10px 30px rgba(0,0,0,.45)',
                  border: '1px solid rgba(148,163,184,.28)',
                  display: 'flex', flexDirection: 'column', gap: '8px',
                },
              },
              h('div', { style: { display: 'flex', gap: '10px', alignItems: 'flex-start' } },
                h('div', { style: { flex: 1 } }, takeoverNotice.text),
                h('button', {
                  type: 'button', className: 'bm-btn small',
                  style: { padding: '0 8px', lineHeight: '20px' },
                  onClick: () => showTakeoverNotice(null),
                }, '✕')),
              takeoverNotice.url
                ? h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' } },
                  h('a', {
                    href: takeoverNotice.url, target: '_blank', rel: 'noopener noreferrer',
                    style: { color: '#93c5fd', textDecoration: 'underline' },
                  }, t('screen.openInNewWindow')),
                  h('button', {
                    type: 'button', className: 'bm-btn small',
                    onClick: () => {
                      try {
                        void navigator.clipboard.writeText(takeoverNotice.url)
                        showTakeoverNotice({ tone: 'ok', text: t('screen.copied') })
                      } catch (_e) { /* clipboard unavailable */ }
                    },
                  }, t('screen.copyLink')))
                : null)
              : null)
        }

        function PanelIcon(props) {
          const size = props.size || 16
          return h('svg', {
            width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true,
          },
            h('rect', { x: 3, y: 6, width: 18, height: 13, rx: 4, stroke: 'currentColor', strokeWidth: 1.6 }),
            h('circle', { cx: 9, cy: 12.5, r: 1.6, fill: 'currentColor' }),
            h('circle', { cx: 15, cy: 12.5, r: 1.6, fill: 'currentColor' }),
            h('path', { d: 'M12 3v3', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' }))
        }

        function ModeSwitch(props) {
          const t = useT()
          const panel = useMainPanel()
          const mode = panel && panel.activePanelId === PANEL_ID ? 'bots' : 'harness'
          const choose = (next) => {
            if (next === mode) return
            if (next === 'bots') toBots()
            else toHarness()
          }
          const control = props.wide
            ? h('div', { className: 'bm-switch', role: 'group', 'aria-label': t('mode.label') },
              h('button', {
                type: 'button', 'data-active': mode === 'harness', 'aria-pressed': mode === 'harness',
                title: t(mode === 'harness' ? 'mode.currentHarness' : 'mode.toHarness'),
                onClick: () => choose('harness'),
              }, t('mode.harness')),
              h('button', {
                type: 'button', 'data-active': mode === 'bots', 'aria-pressed': mode === 'bots',
                title: t(mode === 'bots' ? 'mode.currentBots' : 'mode.toBots'),
                onClick: () => choose('bots'),
              }, t('mode.bot')))
            : h('button', {
              type: 'button', className: 'bm-rail', title: t(mode === 'bots' ? 'mode.toHarness' : 'mode.toBots'),
              'aria-label': t(mode === 'bots' ? 'mode.toHarness' : 'mode.toBots'),
              onClick: () => choose(mode === 'bots' ? 'harness' : 'bots'),
            }, h(PanelIcon, { size: 18 }))
          return h('div', { style: { display: 'contents' } }, h('style', null, CSS + DS_THEME_CSS), props.children, control)
        }

        function FooterToggle(props) {
          const t = useT()
          const panel = useMainPanel()
          const active = Boolean(panel && panel.activePanelId === PANEL_ID)
          return h('button', {
            type: 'button',
            className: 'bm-foot-toggle',
            'data-active': active,
            'data-wide': props.wide !== false,
            title: t(active ? 'mode.toHarness' : 'mode.toBots'),
            onClick: () => { if (active) toHarness(); else toBots() },
          },
            h(PanelIcon, { size: 15 }),
            props.wide === false ? null : h('span', null, t(active ? 'foot.back' : 'mode.bot')))
        }


    /* =========================================================================
       Bot 工作区终端（PC 原生级 xterm.js 6.0 终端）
       - 真正完整的 VT100/VT220/xterm-256color/TrueColor 仿真（支持 vim/htop/less/
         tmux/fzf/claude/交互式 CLI、备用屏幕缓冲、256色与真彩色、Unicode 11 中日韩
         宽字符与 Emoji、WebGL2 硬件加速渲染与自动回退）。
       - 原生 PC 键鼠与输入法交互：macOS/Win/Linux 完整 IME 候选浮窗定位、自由划词
         选中、Cmd/Ctrl+Shift+C/V 剪贴板、括号粘贴模式、Cmd+F 页内查找、Cmd+K 清屏、
         Cmd+=/−/0 字体缩放、macOS 原生 Cmd/Option 行词跳转与删除、右键菜单、中键粘贴、
         Cmd/Ctrl+点击打开链接、ResizeObserver 自适应列行数同步到 PTY。
       - 每个终端标签页拥有独立 PTY 会话；切换标签页保持进程存活，关闭标签页（×）
         立即销毁该会话及其进程树；重新打开终端永远是全新 shell。
       ========================================================================= */

      function ensureXtermStyleSheet(cssText) {
        if (!cssText || typeof document === 'undefined') return
        if (document.querySelector('style[data-dsh-xterm-css="1"]')) return
        const style = document.createElement('style')
        style.setAttribute('data-dsh-xterm-css', '1')
        style.textContent = cssText
        document.head.appendChild(style)
      }

      const XTERM_THEME = {
        background: '#0d1117',
        foreground: '#e6edf3',
        cursor: '#3fb950',
        cursorAccent: '#0d1117',
        selectionBackground: 'rgba(88, 166, 255, 0.34)',
        selectionInactiveBackground: 'rgba(88, 166, 255, 0.16)',
        black: '#484f58',
        red: '#ff7b72',
        green: '#3fb950',
        yellow: '#d29922',
        blue: '#58a6ff',
        magenta: '#bc8cff',
        cyan: '#39c5cf',
        white: '#b1bac4',
        brightBlack: '#6e7681',
        brightRed: '#ffa198',
        brightGreen: '#56d364',
        brightYellow: '#e3b341',
        brightBlue: '#79c0ff',
        brightMagenta: '#d2a8ff',
        brightCyan: '#56d4dd',
        brightWhite: '#f0f6fc',
      }

      const XTERM_FONT_FAMILY = "'SF Mono', 'JetBrains Mono', Menlo, Monaco, Consolas, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei Mono', 'Liberation Mono', monospace"

      function isMacPlatform() {
        try {
          const p = (typeof navigator !== 'undefined' && (navigator.platform || navigator.userAgent)) || ''
          return /mac|iphone|ipad|ipod/i.test(p)
        } catch (_e) { return false }
      }

      function copyTextReliable(text) {
        const str = String(text == null ? '' : text)
        if (!str) return Promise.resolve(false)
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          return navigator.clipboard.writeText(str).then(() => true).catch(() => fallbackCopyText(str))
        }
        return Promise.resolve(fallbackCopyText(str))
      }

      function fallbackCopyText(str) {
        try {
          const ta = document.createElement('textarea')
          ta.value = str
          ta.style.position = 'fixed'
          ta.style.opacity = '0'
          ta.style.pointerEvents = 'none'
          document.body.appendChild(ta)
          ta.select()
          const ok = document.execCommand('copy')
          document.body.removeChild(ta)
          return ok
        } catch (_e) { return false }
      }

      function readClipboardText() {
        try {
          if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
            return navigator.clipboard.readText().catch(() => '')
          }
        } catch (_e) {}
        return Promise.resolve('')
      }

      function buildTerminalWsUrl(hostWsUrl, botId, sessionId, cols, rows) {
        const qs = new URLSearchParams()
        if (botId) qs.set('botId', String(botId))
        if (sessionId) qs.set('sessionId', String(sessionId))
        if (cols) qs.set('cols', String(cols))
        if (rows) qs.set('rows', String(rows))
        try {
          const proto = typeof window !== 'undefined' && window.location ? window.location.protocol : ''
          if (proto === 'http:' || proto === 'https:') {
            const wsProto = proto === 'https:' ? 'wss:' : 'ws:'
            return `${wsProto}//${window.location.host}${botmodeApi('terminal/ws')}?${qs.toString()}`
          }
        } catch (_e) {}
        if (!hostWsUrl) return ''
        try {
          const u = new URL(hostWsUrl, typeof window !== 'undefined' ? window.location.href : 'http://localhost')
          u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:'
          if (cols) u.searchParams.set('cols', String(cols))
          if (rows) u.searchParams.set('rows', String(rows))
          return u.href
        } catch (_e) {
          return hostWsUrl
        }
      }

      function TerminalView(props) {
        const t = useT()
        const { bot, active = true, onCommand, onClose, onOpenUrl } = props
        const botId = bot && bot.id
        const { status: xtermStatus, xterm: xtermLib } = useXtermBundle()

        const stageRef = useRef(null)
        const termRef = useRef(null)
        const fitRef = useRef(null)
        const searchRef = useRef(null)
        const wsRef = useRef(null)
        const sessionRef = useRef('')
        const closedRef = useRef(false)
        const activeRef = useRef(Boolean(active))
        activeRef.current = Boolean(active)
        const lastDimsRef = useRef({ cols: 0, rows: 0 })
        const pendingInputRef = useRef([])
        const fontSizeRef = useRef(13)
        const searchInputRef = useRef(null)
        const searchOpenRef = useRef(false)

        const [phase, setPhase] = useState('starting') // starting | connected | exited | disconnected
        const [exitCode, setExitCode] = useState(null)
        const [err, setErr] = useState('')
        const [oscTitle, setOscTitle] = useState('')
        const [dims, setDims] = useState({ cols: 0, rows: 0 })
        const [fontSize, setFontSize] = useState(13)
        const [sessionEpoch, setSessionEpoch] = useState(0)

        const [searchOpen, setSearchOpen] = useState(false)
        searchOpenRef.current = searchOpen
        const [searchQuery, setSearchQuery] = useState('')
        const [searchCase, setSearchCase] = useState(false)
        const [searchRegex, setSearchRegex] = useState(false)
        const [searchMatch, setSearchMatch] = useState(null) // null | true | false
        const [ctxMenu, setCtxMenu] = useState(null) // { x, y, hasSelection }

        const sendInput = useCallback((data) => {
          if (typeof data !== 'string' || !data) return
          const ws = wsRef.current
          if (ws && ws.readyState === 1) {
            try { ws.send(JSON.stringify({ type: 'input', data })) } catch (_e) {}
          } else if (!closedRef.current && pendingInputRef.current.length < 64) {
            pendingInputRef.current.push(data)
          }
        }, [])

        const sendResize = useCallback((cols, rows) => {
          if (!cols || !rows) return
          if (lastDimsRef.current.cols === cols && lastDimsRef.current.rows === rows) return
          lastDimsRef.current = { cols, rows }
          setDims({ cols, rows })
          const ws = wsRef.current
          if (ws && ws.readyState === 1) {
            try { ws.send(JSON.stringify({ type: 'resize', cols, rows })) } catch (_e) {}
          }
        }, [])

        const fitAndSync = useCallback(() => {
          const term = termRef.current
          const fit = fitRef.current
          const el = stageRef.current
          if (!term || !fit || !el) return
          if (el.clientWidth < 16 || el.clientHeight < 16) return
          try {
            fit.fit()
            sendResize(term.cols, term.rows)
          } catch (_e) {}
        }, [sendResize])

        const focusTerminal = useCallback(() => {
          try {
            if (termRef.current && activeRef.current) termRef.current.focus()
          } catch (_e) {}
        }, [])

        const pasteFromClipboard = useCallback(() => {
          void readClipboardText().then((txt) => {
            if (!txt) return
            const term = termRef.current
            if (term && typeof term.paste === 'function') term.paste(txt)
            else sendInput(txt)
            focusTerminal()
          })
        }, [sendInput, focusTerminal])

        const openSearchBar = useCallback(() => {
          setSearchOpen(true)
          const term = termRef.current
          if (term && term.hasSelection()) {
            const sel = term.getSelection().split(/\r?\n/)[0] || ''
            if (sel && sel.length <= 120) setSearchQuery(sel)
          }
          window.setTimeout(() => {
            try {
              if (searchInputRef.current) {
                searchInputRef.current.focus()
                searchInputRef.current.select()
              }
            } catch (_e) {}
          }, 10)
        }, [])

        const closeSearchBar = useCallback(() => {
          setSearchOpen(false)
          setSearchMatch(null)
          try { searchRef.current && searchRef.current.clearDecorations && searchRef.current.clearDecorations() } catch (_e) {}
          window.setTimeout(() => focusTerminal(), 0)
        }, [focusTerminal])

        const runSearch = useCallback((dir, queryOverride) => {
          const addon = searchRef.current
          const q = queryOverride !== undefined ? queryOverride : searchQuery
          if (!addon || !q) { setSearchMatch(null); return }
          const opts = { caseSensitive: searchCase, regex: searchRegex, incremental: dir === 'inc' }
          try {
            const found = dir === 'prev' ? addon.findPrevious(q, opts) : addon.findNext(q, opts)
            setSearchMatch(Boolean(found))
          } catch (_e) {
            setSearchMatch(false)
          }
        }, [searchQuery, searchCase, searchRegex])

        const applyZoom = useCallback((nextSize) => {
          const clamped = Math.max(10, Math.min(24, Math.round(nextSize)))
          fontSizeRef.current = clamped
          setFontSize(clamped)
          const term = termRef.current
          if (term) {
            term.options.fontSize = clamped
            window.requestAnimationFrame(() => fitAndSync())
          }
        }, [fitAndSync])

        const restartSession = useCallback(() => {
          setCtxMenu(null)
          setExitCode(null)
          setErr('')
          setOscTitle('')
          try { termRef.current && termRef.current.reset() } catch (_e) {}
          setSessionEpoch(v => v + 1)
        }, [])

        const copyAllBuffer = useCallback(() => {
          const term = termRef.current
          if (!term) return
          try {
            const buf = term.buffer && term.buffer.active
            if (!buf) return
            const out = []
            for (let i = 0; i < buf.length; i++) {
              const line = buf.getLine(i)
              if (line) out.push(line.translateToString(true))
            }
            while (out.length && out[out.length - 1] === '') out.pop()
            void copyTextReliable(out.join('\n'))
          } catch (_e) {}
        }, [])

        // 1. 挂载并初始化真正的 xterm.js 6.0 实例（WebGL2 + Unicode11 + Fit + WebLinks + Search）
        useEffect(() => {
          if (!xtermLib || !stageRef.current) return undefined
          ensureXtermStyleSheet(xtermLib.css)
          const el = stageRef.current
          el.innerHTML = ''

          const isMac = isMacPlatform()
          const term = new xtermLib.Terminal({
            cursorBlink: true,
            cursorStyle: 'block',
            fontSize: fontSizeRef.current,
            lineHeight: 1.25,
            fontFamily: XTERM_FONT_FAMILY,
            scrollback: 10000,
            allowProposedApi: true,
            allowTransparency: false,
            macOptionIsMeta: false,
            macOptionClickForcesSelection: true,
            altClickMovesCursor: true,
            rightClickSelectsWord: false,
            copyOnSelect: false,
            convertEol: false,
            drawBoldTextInBrightColors: true,
            smoothScrollDuration: 0,
            theme: XTERM_THEME,
          })

          const fitAddon = new xtermLib.FitAddon()
          term.loadAddon(fitAddon)

          if (xtermLib.Unicode11Addon) {
            try {
              const unicodeAddon = new xtermLib.Unicode11Addon()
              term.loadAddon(unicodeAddon)
              term.unicode.activeVersion = '11'
            } catch (_e) {}
          }

          if (xtermLib.WebLinksAddon) {
            try {
              const linksAddon = new xtermLib.WebLinksAddon((ev, uri) => {
                if (!uri) return
                if (typeof onOpenUrl === 'function') { onOpenUrl(uri); return }
                try { window.open(uri, '_blank', 'noopener,noreferrer') } catch (_e) {}
              })
              term.loadAddon(linksAddon)
            } catch (_e) {}
          }

          let searchAddon = null
          if (xtermLib.SearchAddon) {
            try {
              searchAddon = new xtermLib.SearchAddon()
              term.loadAddon(searchAddon)
            } catch (_e) {}
          }

          term.open(el)
          if (term.textarea) {
            term.textarea.setAttribute('aria-label', t('profile.terminalTab'))
            term.textarea.setAttribute('autocomplete', 'off')
            term.textarea.setAttribute('autocorrect', 'off')
            term.textarea.setAttribute('autocapitalize', 'off')
            term.textarea.setAttribute('spellcheck', 'false')
          }

          // WebGL2 硬件加速渲染（60fps），遇到 GPU context lost 或不支持时无感回退 DOM 渲染
          let webglAddon = null
          if (xtermLib.WebglAddon) {
            try {
              webglAddon = new xtermLib.WebglAddon()
              webglAddon.onContextLoss(() => {
                try { webglAddon && webglAddon.dispose() } catch (_e) {}
                webglAddon = null
              })
              term.loadAddon(webglAddon)
            } catch (_e) {
              webglAddon = null
            }
          }

          termRef.current = term
          fitRef.current = fitAddon
          searchRef.current = searchAddon

          // 完整 PC 原生快捷键处理（IME 组合完全放行给 xterm 原生管线）
          term.attachCustomKeyEventHandler((ev) => {
            if (ev.isComposing || ev.keyCode === 229) return true
            const key = String(ev.key || '').toLowerCase()
            const mod = isMac ? (ev.metaKey && !ev.ctrlKey) : (ev.ctrlKey && !ev.metaKey)
            const isDown = ev.type === 'keydown'

            // 查找：Cmd+F (macOS) / Ctrl+Shift+F (Win/Linux)
            if ((isMac && ev.metaKey && !ev.ctrlKey && !ev.altKey && key === 'f')
              || (!isMac && ev.ctrlKey && ev.shiftKey && !ev.metaKey && !ev.altKey && key === 'f')) {
              ev.preventDefault(); ev.stopPropagation()
              if (isDown) openSearchBar()
              return false
            }

            // 复制：Cmd+C (macOS) / Ctrl+Shift+C (全平台) / Win+Linux 有选区时 Ctrl+C
            if ((isMac && ev.metaKey && !ev.ctrlKey && !ev.altKey && key === 'c')
              || (ev.ctrlKey && ev.shiftKey && !ev.metaKey && !ev.altKey && key === 'c')) {
              if (term.hasSelection()) {
                ev.preventDefault(); ev.stopPropagation()
                if (isDown) void copyTextReliable(term.getSelection())
              }
              return false
            }
            if (!isMac && ev.ctrlKey && !ev.shiftKey && !ev.metaKey && !ev.altKey && key === 'c' && term.hasSelection()) {
              ev.preventDefault(); ev.stopPropagation()
              if (isDown) {
                void copyTextReliable(term.getSelection())
                term.clearSelection()
              }
              return false
            }

            // 粘贴：macOS Cmd+V 放行浏览器/Electron 原生 paste 事件到 xterm textarea（零重复、完整括号粘贴）
            if (isMac && ev.metaKey && !ev.ctrlKey && !ev.altKey && key === 'v') {
              return false
            }
            // Ctrl+Shift+V / Shift+Insert 主动读剪贴板并走 term.paste（自动支持括号粘贴）
            if ((ev.ctrlKey && ev.shiftKey && !ev.metaKey && !ev.altKey && key === 'v')
              || (ev.shiftKey && !ev.ctrlKey && !ev.metaKey && !ev.altKey && ev.key === 'Insert')) {
              ev.preventDefault(); ev.stopPropagation()
              if (isDown) pasteFromClipboard()
              return false
            }

            // macOS 全选 Cmd+A（不干扰 Ctrl+A 行首）
            if (isMac && ev.metaKey && !ev.ctrlKey && !ev.altKey && key === 'a') {
              ev.preventDefault(); ev.stopPropagation()
              if (isDown) term.selectAll()
              return false
            }

            // macOS 清屏 Cmd+K
            if (isMac && ev.metaKey && !ev.ctrlKey && !ev.altKey && key === 'k') {
              ev.preventDefault(); ev.stopPropagation()
              if (isDown) term.clear()
              return false
            }

            // 字体缩放 Cmd/Ctrl + = / - / 0
            if (mod && !ev.altKey && (ev.key === '=' || ev.key === '+')) {
              ev.preventDefault(); ev.stopPropagation()
              if (isDown) applyZoom(fontSizeRef.current + 1)
              return false
            }
            if (mod && !ev.altKey && (ev.key === '-' || ev.key === '_')) {
              ev.preventDefault(); ev.stopPropagation()
              if (isDown) applyZoom(fontSizeRef.current - 1)
              return false
            }
            if (mod && !ev.altKey && ev.key === '0') {
              ev.preventDefault(); ev.stopPropagation()
              if (isDown) applyZoom(13)
              return false
            }

            // macOS 原生行/词导航与删除（对齐 iTerm2 / Terminal.app / VS Code）
            if (isMac && ev.metaKey && !ev.ctrlKey && !ev.altKey && !ev.shiftKey) {
              if (ev.key === 'Backspace') { ev.preventDefault(); ev.stopPropagation(); if (isDown) sendInput('\x15'); return false }
              if (ev.key === 'ArrowLeft') { ev.preventDefault(); ev.stopPropagation(); if (isDown) sendInput('\x01'); return false }
              if (ev.key === 'ArrowRight') { ev.preventDefault(); ev.stopPropagation(); if (isDown) sendInput('\x05'); return false }
            }
            if (isMac && ev.altKey && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey) {
              if (ev.key === 'Backspace') { ev.preventDefault(); ev.stopPropagation(); if (isDown) sendInput('\x1b\x7f'); return false }
              if (ev.key === 'ArrowLeft') { ev.preventDefault(); ev.stopPropagation(); if (isDown) sendInput('\x1bb'); return false }
              if (ev.key === 'ArrowRight') { ev.preventDefault(); ev.stopPropagation(); if (isDown) sendInput('\x1bf'); return false }
            }

            // Escape 在终端内部消费，避免误关闭外层浮层
            if (ev.key === 'Escape' && !searchOpenRef.current) {
              ev.stopPropagation()
            }
            return true
          })

          const dData = term.onData((data) => sendInput(data))
          const dBinary = term.onBinary((data) => sendInput(data))
          const dTitle = term.onTitleChange((title) => setOscTitle(String(title || '').trim()))
          const dResize = term.onResize(({ cols, rows }) => sendResize(cols, rows))

          let rafId = 0
          const scheduleFit = () => {
            if (rafId) return
            rafId = window.requestAnimationFrame(() => {
              rafId = 0
              if (activeRef.current) fitAndSync()
            })
          }
          scheduleFit()
          if (document.fonts && document.fonts.ready) {
            void document.fonts.ready.then(() => scheduleFit())
          }

          let ro = null
          if (typeof ResizeObserver !== 'undefined') {
            ro = new ResizeObserver(() => scheduleFit())
            ro.observe(el)
          }
          window.addEventListener('resize', scheduleFit)

          if (activeRef.current) {
            window.requestAnimationFrame(() => focusTerminal())
          }

          return () => {
            if (rafId) window.cancelAnimationFrame(rafId)
            window.removeEventListener('resize', scheduleFit)
            try { ro && ro.disconnect() } catch (_e) {}
            try { dData.dispose() } catch (_e) {}
            try { dBinary.dispose() } catch (_e) {}
            try { dTitle.dispose() } catch (_e) {}
            try { dResize.dispose() } catch (_e) {}
            try { webglAddon && webglAddon.dispose() } catch (_e) {}
            try { term.dispose() } catch (_e) {}
            termRef.current = null
            fitRef.current = null
            searchRef.current = null
          }
        }, [xtermLib]) // eslint-disable-line react-hooks/exhaustive-deps

        // 2. 标签切回可见时自动重新贴合尺寸并恢复焦点
        useEffect(() => {
          if (!active) {
            setCtxMenu(null)
            return
          }
          const raf = window.requestAnimationFrame(() => {
            fitAndSync()
            focusTerminal()
          })
          return () => window.cancelAnimationFrame(raf)
        }, [active, fitAndSync, focusTerminal])

        // 3. 建立并维护该终端窗口的独立 PTY + WebSocket 会话（卸载或关闭标签时彻底销毁进程树）
        useEffect(() => {
          if (!botId || !xtermLib) return undefined
          closedRef.current = false
          pendingInputRef.current = []
          lastDimsRef.current = { cols: 0, rows: 0 }
          setPhase('starting')
          setErr('')
          setExitCode(null)

          let alive = true
          let pingTimer = 0
          let activeWs = null

          void (async () => {
            try {
              // 尽早测算可视区域列行数，让 shell 从首帧即按精确尺寸启动
              let initCols = 100
              let initRows = 30
              try {
                if (fitRef.current && stageRef.current && stageRef.current.clientWidth > 16) {
                  const prop = fitRef.current.proposeDimensions()
                  if (prop && prop.cols >= 20 && prop.rows >= 5) {
                    initCols = prop.cols
                    initRows = prop.rows
                  }
                }
              } catch (_e) {}

              const res = await onCommand('terminal.start', { botId, cols: initCols, rows: initRows })
              if (!alive || closedRef.current) {
                if (res && res.sessionId) void onCommand('terminal.stop', { sessionId: res.sessionId }).catch(() => {})
                return
              }
              const sid = (res && res.sessionId) || ''
              sessionRef.current = sid
              const url = buildTerminalWsUrl(res && res.wsUrl ? res.wsUrl : '', botId, sid, initCols, initRows)
              if (!url) {
                setPhase('disconnected')
                setErr(t('profile.terminalConnectFail'))
                return
              }

              const ws = new WebSocket(url)
              activeWs = ws
              wsRef.current = ws

              ws.onopen = () => {
                if (!alive || closedRef.current) { try { ws.close() } catch (_e) {}; return }
                setPhase('connected')
                setErr('')
                // 先同步精确尺寸，再冲刷启动期间抢先输入的按键
                window.requestAnimationFrame(() => {
                  fitAndSync()
                  if (pendingInputRef.current.length) {
                    const queued = pendingInputRef.current.splice(0).join('')
                    if (queued && ws.readyState === 1) {
                      try { ws.send(JSON.stringify({ type: 'input', data: queued })) } catch (_e) {}
                    }
                  }
                  focusTerminal()
                })
                pingTimer = window.setInterval(() => {
                  try { if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'ping' })) } catch (_e) {}
                }, 25000)
              }

              ws.onmessage = (ev) => {
                if (!alive || closedRef.current) return
                let msg
                try { msg = JSON.parse(ev.data) } catch (_e) { return }
                if (!msg || typeof msg !== 'object') return
                if (msg.type === 'data' && typeof msg.data === 'string') {
                  try { termRef.current && termRef.current.write(msg.data) } catch (_e) {}
                } else if (msg.type === 'ready') {
                  if (msg.sessionId) sessionRef.current = msg.sessionId
                  if (msg.cols && msg.rows) {
                    lastDimsRef.current = { cols: msg.cols, rows: msg.rows }
                    setDims({ cols: msg.cols, rows: msg.rows })
                  }
                } else if (msg.type === 'exit') {
                  setExitCode(typeof msg.exitCode === 'number' ? msg.exitCode : 0)
                  setPhase('exited')
                }
              }

              ws.onerror = () => {
                if (!alive || closedRef.current) return
                setErr(t('profile.terminalConnectFail'))
              }

              ws.onclose = () => {
                if (pingTimer) { window.clearInterval(pingTimer); pingTimer = 0 }
                if (wsRef.current === ws) wsRef.current = null
                if (!alive || closedRef.current) return
                setPhase(prev => (prev === 'exited' ? 'exited' : 'disconnected'))
              }
            } catch (e) {
              if (alive && !closedRef.current) {
                setPhase('disconnected')
                setErr(e && e.message ? e.message : String(e))
              }
            }
          })()

          return () => {
            alive = false
            closedRef.current = true
            if (pingTimer) { window.clearInterval(pingTimer); pingTimer = 0 }
            try { if (activeWs) activeWs.close() } catch (_e) {}
            if (wsRef.current === activeWs) wsRef.current = null
            const sid = sessionRef.current
            sessionRef.current = ''
            if (sid) void onCommand('terminal.stop', { sessionId: sid }).catch(() => {})
          }
        }, [botId, xtermLib, sessionEpoch]) // eslint-disable-line react-hooks/exhaustive-deps

        // 4. 查找关键字变化时实时增量定位
        useEffect(() => {
          if (!searchOpen) return
          if (!searchQuery) { setSearchMatch(null); return }
          runSearch('inc', searchQuery)
        }, [searchOpen, searchQuery, searchCase, searchRegex, runSearch])

        // 5. 关闭右键菜单的全局监听
        useEffect(() => {
          if (!ctxMenu) return undefined
          const dismiss = () => setCtxMenu(null)
          const onKey = (ev) => { if (ev.key === 'Escape') setCtxMenu(null) }
          window.addEventListener('pointerdown', dismiss)
          window.addEventListener('keydown', onKey)
          return () => {
            window.removeEventListener('pointerdown', dismiss)
            window.removeEventListener('keydown', onKey)
          }
        }, [ctxMenu])

        const handleContextMenu = (ev) => {
          ev.preventDefault()
          ev.stopPropagation()
          const term = termRef.current
          const hasSelection = Boolean(term && term.hasSelection())
          const rect = ev.currentTarget.getBoundingClientRect()
          const x = Math.min(Math.max(8, ev.clientX - rect.left), Math.max(8, rect.width - 168))
          const y = Math.min(Math.max(8, ev.clientY - rect.top), Math.max(8, rect.height - 210))
          setCtxMenu({ x, y, hasSelection })
        }

        const handleAuxClick = (ev) => {
          if (ev.button === 1) {
            ev.preventDefault()
            pasteFromClipboard()
          }
        }

        const handleStageMouseUp = () => {
          const term = termRef.current
          if (!term) return
          if (!term.hasSelection()) focusTerminal()
        }

        const statusLabel = phase === 'connected'
          ? t('profile.terminalRunning')
          : phase === 'starting'
            ? (t('terminal.connecting') || '连接中…')
            : phase === 'exited'
              ? `${t('terminal.exited') || '已退出'}${exitCode != null ? ` (${exitCode})` : ''}`
              : (t('profile.terminalDisconnected') || '已断开')

        const dotState = phase === 'connected' ? 'on' : phase === 'starting' ? 'warn' : 'off'
        const titleBase = `${t('profile.terminalTab')} · ${bot && bot.name ? bot.name : ''}`
        const titleDisplay = oscTitle ? `${titleBase} — ${oscTitle}` : titleBase

        return h('div', {
          className: 'bm-term',
          style: active ? undefined : { display: 'none' },
          'data-active': active ? 'true' : 'false',
        },
          h('style', null, TERM_CSS),
          h('div', { className: 'bm-term-bar' },
            h('span', { className: 'bm-term-dot', 'data-state': dotState }),
            h('span', { className: 'bm-term-title', title: titleDisplay }, titleDisplay),
            dims.cols > 0 ? h('span', { className: 'bm-term-meta' }, `${dims.cols}×${dims.rows}`) : null,
            fontSize !== 13 ? h('button', {
              type: 'button', className: 'bm-term-meta bm-term-zoom',
              title: 'Reset zoom (13px)',
              onClick: () => applyZoom(13),
            }, `${fontSize}px`) : null,
            h('span', { className: 'bm-term-status', 'data-state': dotState }, statusLabel),
            (phase === 'exited' || phase === 'disconnected')
              ? h('button', {
                type: 'button', className: 'bm-term-pill',
                onClick: (e) => { e.stopPropagation(); restartSession() },
              }, t('terminal.restart') || '重启终端')
              : null,
            h('button', {
              type: 'button', className: 'bm-term-icon',
              title: `${t('terminal.find') || '查找'} (${isMacPlatform() ? '⌘F' : 'Ctrl+Shift+F'})`,
              onClick: (e) => { e.stopPropagation(); if (searchOpen) closeSearchBar(); else openSearchBar() },
            }, '⌕'),
            h('button', {
              type: 'button', className: 'bm-term-icon',
              title: `${t('terminal.clear') || '清屏'} (${isMacPlatform() ? '⌘K' : ''})`,
              onClick: (e) => { e.stopPropagation(); try { termRef.current && termRef.current.clear() } catch (_e) {}; focusTerminal() },
            }, '⌫'),
            h('button', {
              type: 'button', className: 'bm-term-icon',
              title: t('terminal.copyAll') || '复制全部',
              onClick: (e) => { e.stopPropagation(); copyAllBuffer(); focusTerminal() },
            }, '⧉'),
            h('button', {
              type: 'button', className: 'bm-term-close', title: '×',
              onClick: (e) => { e.stopPropagation(); onClose && onClose() },
            }, '×')),
          err ? h('div', { className: 'bm-term-err' }, err) : null,
          h('div', {
            className: 'bm-term-body',
            onContextMenu: handleContextMenu,
            onAuxClick: handleAuxClick,
          },
            h('div', {
              className: 'bm-term-stage',
              ref: stageRef,
              onMouseUp: handleStageMouseUp,
            }),
            xtermStatus === 'loading' || xtermStatus === 'idle'
              ? h('div', { className: 'bm-term-placeholder' }, t('terminal.loadingEngine') || '正在加载终端引擎…')
              : xtermStatus === 'error'
                ? h('div', { className: 'bm-term-placeholder bm-term-placeholder-err' }, t('profile.terminalConnectFail'))
                : null,
            searchOpen
              ? h('div', {
                className: 'bm-term-find',
                onMouseDown: (e) => e.stopPropagation(),
                onClick: (e) => e.stopPropagation(),
              },
                h('input', {
                  ref: searchInputRef,
                  type: 'text',
                  className: 'bm-term-find-input',
                  'data-miss': searchMatch === false && searchQuery ? 'true' : undefined,
                  placeholder: t('terminal.findPlaceholder') || '在终端中查找…',
                  value: searchQuery,
                  onChange: (e) => setSearchQuery(e.target.value),
                  onKeyDown: (e) => {
                    e.stopPropagation()
                    if (e.key === 'Escape') { e.preventDefault(); closeSearchBar() }
                    else if (e.key === 'Enter') { e.preventDefault(); runSearch(e.shiftKey ? 'prev' : 'next') }
                  },
                }),
                h('button', {
                  type: 'button', className: 'bm-term-find-btn',
                  'data-on': searchCase ? 'true' : undefined,
                  title: 'Match Case',
                  onClick: () => setSearchCase(v => !v),
                }, 'Aa'),
                h('button', {
                  type: 'button', className: 'bm-term-find-btn',
                  'data-on': searchRegex ? 'true' : undefined,
                  title: 'Regex',
                  onClick: () => setSearchRegex(v => !v),
                }, '.*'),
                h('button', {
                  type: 'button', className: 'bm-term-find-btn', title: 'Previous (Shift+Enter)',
                  onClick: () => runSearch('prev'),
                }, '↑'),
                h('button', {
                  type: 'button', className: 'bm-term-find-btn', title: 'Next (Enter)',
                  onClick: () => runSearch('next'),
                }, '↓'),
                h('button', {
                  type: 'button', className: 'bm-term-find-btn', title: 'Close (Esc)',
                  onClick: closeSearchBar,
                }, '×'))
              : null,
            ctxMenu
              ? h('div', {
                className: 'bm-term-menu',
                style: { left: `${ctxMenu.x}px`, top: `${ctxMenu.y}px` },
                onPointerDown: (e) => e.stopPropagation(),
                onClick: (e) => e.stopPropagation(),
              },
                h('button', {
                  type: 'button', className: 'bm-term-menu-item', disabled: !ctxMenu.hasSelection,
                  onClick: () => {
                    if (termRef.current && termRef.current.hasSelection()) {
                      void copyTextReliable(termRef.current.getSelection())
                    }
                    setCtxMenu(null); focusTerminal()
                  },
                }, h('span', null, t('terminal.copy') || '复制'), h('span', { className: 'bm-term-menu-key' }, isMacPlatform() ? '⌘C' : 'Ctrl+Shift+C')),
                h('button', {
                  type: 'button', className: 'bm-term-menu-item',
                  onClick: () => { setCtxMenu(null); pasteFromClipboard() },
                }, h('span', null, t('terminal.paste') || '粘贴'), h('span', { className: 'bm-term-menu-key' }, isMacPlatform() ? '⌘V' : 'Ctrl+Shift+V')),
                h('button', {
                  type: 'button', className: 'bm-term-menu-item',
                  onClick: () => { try { termRef.current && termRef.current.selectAll() } catch (_e) {}; setCtxMenu(null); focusTerminal() },
                }, h('span', null, t('terminal.selectAll') || '全选'), h('span', { className: 'bm-term-menu-key' }, isMacPlatform() ? '⌘A' : '')),
                h('div', { className: 'bm-term-menu-sep' }),
                h('button', {
                  type: 'button', className: 'bm-term-menu-item',
                  onClick: () => { setCtxMenu(null); openSearchBar() },
                }, h('span', null, t('terminal.find') || '查找'), h('span', { className: 'bm-term-menu-key' }, isMacPlatform() ? '⌘F' : 'Ctrl+Shift+F')),
                h('button', {
                  type: 'button', className: 'bm-term-menu-item',
                  onClick: () => { try { termRef.current && termRef.current.clear() } catch (_e) {}; setCtxMenu(null); focusTerminal() },
                }, h('span', null, t('terminal.clear') || '清屏'), h('span', { className: 'bm-term-menu-key' }, isMacPlatform() ? '⌘K' : '')),
                h('div', { className: 'bm-term-menu-sep' }),
                h('button', {
                  type: 'button', className: 'bm-term-menu-item',
                  onClick: () => restartSession(),
                }, h('span', null, t('terminal.restart') || '重启终端')))
              : null))
      }

      const TERM_CSS = `
        .bm-term { outline:none; display:flex; flex-direction:column; flex:1 1 auto; height:100%; min-height:0; min-width:0; background:#0d1117; color:#e6edf3; -webkit-app-region:no-drag; }
        .bm-term-bar { display:flex; align-items:center; gap:8px; height:36px; flex:none; padding:0 12px; background:#161b22; border-bottom:1px solid #262c36; user-select:none; -webkit-app-region:no-drag; }
        .bm-term-dot { width:8px; height:8px; border-radius:50%; background:#ef4444; flex:none; }
        .bm-term-dot[data-state='on'] { background:#3fb950; }
        .bm-term-dot[data-state='warn'] { background:#d29922; }
        .bm-term-title { font-size:12px; font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',sans-serif; color:#e6edf3; flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .bm-term-meta { font-size:11px; font-family:'SF Mono',Menlo,Consolas,monospace; color:#8b949e; padding:1px 6px; border-radius:4px; background:rgba(110,118,129,0.16); flex:none; }
        .bm-term-zoom { border:0; cursor:pointer; }
        .bm-term-zoom:hover { color:#e6edf3; background:rgba(110,118,129,0.28); }
        .bm-term-status { font-size:11px; color:#8b949e; flex:none; }
        .bm-term-status[data-state='on'] { color:#3fb950; }
        .bm-term-status[data-state='warn'] { color:#d29922; }
        .bm-term-status[data-state='off'] { color:#f85149; }
        .bm-term-pill { appearance:none; border:1px solid #30363d; background:#21262d; color:#e6edf3; font-size:11px; border-radius:6px; padding:3px 9px; cursor:pointer; flex:none; }
        .bm-term-pill:hover { background:#30363d; border-color:#8b949e; }
        .bm-term-icon { appearance:none; border:0; background:transparent; color:#8b949e; font-size:14px; line-height:1; cursor:pointer; padding:4px 6px; border-radius:5px; flex:none; }
        .bm-term-icon:hover { color:#f0f6fc; background:rgba(177,186,196,0.14); }
        .bm-term-close { appearance:none; border:0; background:transparent; color:#8b949e; font-size:16px; line-height:1; cursor:pointer; padding:3px 7px; border-radius:5px; flex:none; }
        .bm-term-close:hover { color:#f0f6fc; background:rgba(177,186,196,0.14); }
        .bm-term-err { padding:6px 12px; font-size:11.5px; color:#fca5a5; background:#3a1414; border-bottom:1px solid #5a1e1e; flex:none; }
        .bm-term-body { position:relative; flex:1 1 auto; min-height:0; min-width:0; overflow:hidden; background:#0d1117; padding:8px 10px 10px 12px; box-sizing:border-box; }
        .bm-term-stage { width:100%; height:100%; min-height:0; min-width:0; overflow:hidden; -webkit-app-region:no-drag; }
        .bm-term-stage .xterm { width:100%; height:100%; }
        .bm-term-stage .xterm-viewport { background-color:#0d1117 !important; scrollbar-width:thin; scrollbar-color:#30363d transparent; }
        .bm-term-stage .xterm-viewport::-webkit-scrollbar { width:8px; height:8px; }
        .bm-term-stage .xterm-viewport::-webkit-scrollbar-track { background:transparent; }
        .bm-term-stage .xterm-viewport::-webkit-scrollbar-thumb { background:rgba(139,148,158,0.35); border-radius:4px; }
        .bm-term-stage .xterm-viewport::-webkit-scrollbar-thumb:hover { background:rgba(139,148,158,0.6); }
        .bm-term-stage .xterm .composition-view { background:#1f2937 !important; color:#f0f6fc !important; border-bottom:1px solid #58a6ff; }
        .bm-term-placeholder { position:absolute; left:14px; top:12px; color:#8b949e; font-size:12.5px; font-family:'SF Mono',Menlo,Consolas,monospace; pointer-events:none; z-index:4; }
        .bm-term-placeholder-err { color:#fca5a5; }
        .bm-term-find { position:absolute; top:10px; right:14px; z-index:20; display:flex; align-items:center; gap:4px; padding:5px 7px; border-radius:8px; background:#161b22; border:1px solid #30363d; box-shadow:0 8px 24px rgba(0,0,0,0.48); }
        .bm-term-find-input { width:180px; height:24px; padding:0 8px; border-radius:5px; border:1px solid #30363d; background:#0d1117; color:#e6edf3; font-size:12px; outline:none; }
        .bm-term-find-input:focus { border-color:#58a6ff; }
        .bm-term-find-input[data-miss='true'] { border-color:#f85149; color:#ffa198; }
        .bm-term-find-btn { appearance:none; border:1px solid transparent; background:transparent; color:#8b949e; font-size:11.5px; min-width:24px; height:24px; padding:0 5px; border-radius:5px; cursor:pointer; display:inline-flex; align-items:center; justify-content:center; }
        .bm-term-find-btn:hover { background:rgba(177,186,196,0.14); color:#f0f6fc; }
        .bm-term-find-btn[data-on='true'] { background:rgba(88,166,255,0.22); border-color:rgba(88,166,255,0.5); color:#79c0ff; }
        .bm-term-menu { position:absolute; z-index:30; min-width:162px; padding:5px; border-radius:9px; background:#1c2128; border:1px solid #30363d; box-shadow:0 12px 32px rgba(0,0,0,0.55); display:flex; flex-direction:column; gap:1px; }
        .bm-term-menu-item { appearance:none; border:0; background:transparent; color:#e6edf3; font-size:12px; padding:6px 9px; border-radius:6px; cursor:pointer; display:flex; align-items:center; justify-content:space-between; gap:14px; text-align:left; }
        .bm-term-menu-item:hover:not(:disabled) { background:#2f81f7; color:#fff; }
        .bm-term-menu-item:disabled { opacity:0.4; cursor:default; }
        .bm-term-menu-key { font-size:11px; opacity:0.65; font-family:'SF Mono',Menlo,Consolas,monospace; }
        .bm-term-menu-sep { height:1px; background:#30363d; margin:4px 2px; }
      `
        function RemoteIcon({ size = 15 }) {
          return h('svg', {
            width: size, height: size, viewBox: '0 0 16 16', 'aria-hidden': 'true',
            fill: 'none', stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round', strokeLinejoin: 'round',
          },
            h('rect', { x: 2, y: 2, width: 4.6, height: 4.6, rx: 0.9 }),
            h('rect', { x: 9.4, y: 2, width: 4.6, height: 4.6, rx: 0.9 }),
            h('rect', { x: 2, y: 9.4, width: 4.6, height: 4.6, rx: 0.9 }),
            h('path', { d: 'M9.6 9.6h1.6v1.6H9.6zM12.6 12.6h1.2v1.2h-1.2zM12.6 9.6h1.2M9.6 12.9h1.6' }))
        }

        function RemoteDialog({ onClose }) {
          const t = useT()
          const [data, setData] = useState(null)
          const [busy, setBusy] = useState('')
          const [error, setError] = useState('')
          const [toast, setToast] = useState('')
          const [downloadSource, setDownloadSource] = useState('mirror')
          const [passwordInput, setPasswordInput] = useState('')
          const [hubCredentials, setHubCredentials] = useState({ email: '', password: '' })
          const [manualOpen, setManualOpen] = useState(false)
          const [manual, setManual] = useState({ email: '', hostId: '', secret: '', password: '' })
          const [gatewayInput, setGatewayInput] = useState('')
          const toastTimer = useRef(null)

          const flash = (message) => {
            setToast(message)
            if (toastTimer.current) window.clearTimeout(toastTimer.current)
            toastTimer.current = window.setTimeout(() => setToast(''), 2400)
          }

          useEffect(() => () => {
            if (toastTimer.current) window.clearTimeout(toastTimer.current)
          }, [])

          const inferMode = (st) => {
            if (!st) return 'quick'
            if (st.mode === 'quick' || st.mode === 'worker') return st.mode
            if (st.tunnel && st.tunnel.mode === 'quick') return 'quick'
            if (typeof st.publicUrl === 'string' && st.publicUrl.includes('.trycloudflare.com')) return 'quick'
            return 'worker'
          }

          const syncRemoteError = (next) => {
            if (!next) return
            if (next.healthy && (next.qrUrl || next.publicUrl)) {
              setError('')
              return
            }
            if (inferMode(next) === 'quick' && next.cloudflared && next.cloudflared.needsDownload) {
              setError('')
              return
            }
            if (next.needsHubLogin || (next.gateway && next.gateway.needsLogin)) {
              setError('')
              return
            }
            if (next.followEnabled === false) {
              setError('')
              return
            }
            const gw = (next && next.gateway) || {}
            const errMsg = String(gw.lastError || (next.tunnel && next.tunnel.lastError) || '')
            const authError = gw.authError || null
            if (authError || /\b40[13]\b/u.test(errMsg)) {
              const status = Number(authError && authError.status) || (/\b401\b/u.test(errMsg) ? 401 : 403)
              const reason = String((authError && authError.reason) || '')
              if (reason === 'host_secret_rotated' || /host_secret_rotated|secret rotated/iu.test(errMsg)) {
                setError('本机通道密钥与中继记录已不一致（该设备在面板被轮换或被移除）。点上方「退出账号」后重新登录，插件会按这台机器重建设备凭据。')
                return
              }
              if (/agent_secret_mismatch|account_required/iu.test(errMsg)) {
                setError('中继不认这台设备的通道密钥（403 agent_secret_mismatch）：本机保存的密钥与中继记录不是同一把。请「退出账号」重新登录，让插件按当前设备重新登记。')
                return
              }
              if (/account_disabled|host_disabled/iu.test(errMsg)) {
                setError('中继拒绝了这台设备：账号或设备已被禁用/移除。请登录账号后在中继设备列表确认该记录。')
                return
              }
              if (/e2e_strict_required|blind relay|纯盲/iu.test(errMsg)) {
                setError('中继已开启纯盲转发，只放行 E2EE 通道；当前客户端走的是明文接口。请升级插件/App 后重试。')
                return
              }
              setError(`中继拒绝本机通道（HTTP ${status}）：${errMsg || '未返回原因'}。请「退出账号」重新登录以重建凭据。`)
              return
            }
            setError(errMsg ? errMsg : '')
          }

          const load = async ({ silent = false } = {}) => {
            if (!silent) setError('')
            try {
              const next = await hostRequest('remote')
              setData(next)
              if (next && next.cloudflared && next.cloudflared.source) {
                setDownloadSource(next.cloudflared.source === 'official' ? 'official' : 'mirror')
              }
              syncRemoteError(next)
            } catch (failure) {
              if (!silent) setError(String(failure && failure.message ? failure.message : failure))
            }
          }

          useEffect(() => { void load() }, [])

          // 隧道启动中自动静默轮询，就绪后停止
          useEffect(() => {
            if (!data || !data.running || data.healthy) return undefined
            if (inferMode(data) === 'quick' && data.cloudflared && data.cloudflared.needsDownload) return undefined
            const timer = window.setInterval(() => {
              void load({ silent: true })
            }, 2000)
            return () => window.clearInterval(timer)
          }, [data && data.running, data && data.healthy, data && data.mode, data && data.cloudflared && data.cloudflared.needsDownload])

          useEffect(() => {
            const onKey = (event) => { if (event.key === 'Escape') onClose() }
            window.addEventListener('keydown', onKey)
            return () => window.removeEventListener('keydown', onKey)
          }, [onClose])

          const hasPassword = Boolean(data && (data.hasPassword || data.connectEnabled))
          const followEnabled = Boolean(data && data.followEnabled !== false && hasPassword)
          const currentMode = inferMode(data)
          const isQuick = currentMode === 'quick'
          const isWorker = !isQuick
          // 持久连接只保留中继连接入口：Cloudflare 云中继通道已整条下线
          const isSelfChannel = Boolean(isWorker)
          const hubAccount = (data && data.hubAccount) || null
          const needsHubLogin = Boolean(isSelfChannel && (data && (data.needsHubLogin || (data.gateway && data.gateway.needsLogin) || !hubAccount)))
          const hubAuthUrl = (data && (data.hubAuthUrl || (data.gateway && data.gateway.authUrl))) || 'https://quaybot.cc.cd/auth'
          const needsCloudflared = Boolean(hasPassword && isQuick && data && data.cloudflared && data.cloudflared.needsDownload)
          const qrImage = data && (data.qrDataUrl || data.connectQrDataUrl)
          const qrUrl = (data && (data.qrUrl || data.publicUrl)) || ''

          const hubLogout = async () => {
            if (busy) return
            setError('')
            setBusy(t('remote.hubLogout'))
            try {
              const res = await hostCommand('remote.hubLogout')
              const next = (res && res.status) || (await hostRequest('remote'))
              setData(next)
              setError('')
              flash(t('remote.hubLoggedOut'))
            } catch (failure) {
              setError(String(failure && failure.message ? failure.message : failure))
            } finally {
              setBusy('')
            }
          }

          const submitManualLogin = async () => {
            if (busy) return
            const email = String(manual.email || '').trim()
            const hostId = String(manual.hostId || '').trim()
            const secret = String(manual.secret || '').trim()
            const password = String(manual.password || '')
            if (!email.includes('@')) { setError('请填写账号邮箱'); return }
            if (!hostId) { setError('请填写节点 ID（hostId）'); return }
            if (secret.length < 16) { setError('节点密钥至少 16 位'); return }
            setError('')
            setBusy(t('remote.hubLoginSyncing'))
            try {
              const res = await hostCommand('remote.hubLogin', {
                email,
                hostId,
                slug: hostId,
                secret,
                ...(password ? { password } : {}),
              })
              const next = (res && res.status) || (await hostRequest('remote'))
              setData(next)
              syncRemoteError(next)
              setManualOpen(false)
              flash(t('remote.hubLoginSuccess'))
            } catch (failure) {
              const message = String(failure && failure.message ? failure.message : failure)
              setError(message.includes('Unknown command "remote.hubAuthenticate"')
                ? '插件后台仍是旧版本，请完整重启 DSH 插件宿主后再登录。'
                : message)
            } finally {
              setBusy('')
            }
          }

          const submitHubLogin = async () => {
            if (busy) return
            const email = String(hubCredentials.email || '').trim()
            const password = String(hubCredentials.password || '')
            if (!email.includes('@')) { setError('请填写有效的账号邮箱'); return }
            if (!password) { setError('请填写中继账号密码'); return }
            setError('')
            setBusy(t('remote.hubLoginSyncing'))
            try {
              const res = await hostCommand('remote.hubAuthenticate', {
                email,
                password,
                gatewayUrl: data && data.gateway && data.gateway.gatewayUrl,
              })
              setHubCredentials((current) => ({ ...current, password: '' }))
              const next = (res && res.status) || (await hostRequest('remote'))
              setData(next)
              syncRemoteError(next)
              flash(t('remote.hubLoginSuccess'))
            } catch (failure) {
              setError(String(failure && failure.message ? failure.message : failure))
            } finally {
              setBusy('')
            }
          }

          const applyGatewayUrl = async () => {
            if (busy) return
            const url = String(gatewayInput || '').trim()
            setError('')
            setBusy('正在切换中转地址…')
            try {
              const res = await hostCommand('remote.gatewaySetUrl', { gatewayUrl: url })
              const next = (res && res.status) || (await hostRequest('remote'))
              setData(next)
              syncRemoteError(next)
              flash('中转地址已切换')
            } catch (failure) {
              setError(String(failure && failure.message ? failure.message : failure))
            } finally {
              setBusy('')
            }
          }

          const toggleFollow = async () => {
            if (busy || !hasPassword) return
            const nextEnabled = !(data && data.running ? true : followEnabled)
            setError('')
            setBusy(nextEnabled ? t('remote.starting') : t('remote.stoppedToast'))
            try {
              const res = await hostCommand('remote.setEnabled', {
                enabled: nextEnabled,
                source: isQuick ? downloadSource : undefined,
              })
              const next = (res && res.status) || (await hostRequest('remote'))
              setData(next)
              syncRemoteError(next)
              if (!nextEnabled) flash(t('remote.stoppedToast'))
            } catch (failure) {
              setError(String(failure && failure.message ? failure.message : failure))
            } finally {
              setBusy('')
            }
          }

          const switchMode = async (targetMode) => {
            if (targetMode === currentMode || busy) return
            setError('')
            setBusy(targetMode === 'quick' ? t('remote.modeSwitchingQuick') : t('remote.modeSwitchingWorker'))
            try {
              const res = await hostCommand('remote.setMode', { mode: targetMode })
              const next = (res && res.status) || (await hostRequest('remote'))
              setData(next)
              syncRemoteError(next)
              if (!(res && res.needsCloudflared)) {
                flash(targetMode === 'quick' ? t('remote.modeSwitchedQuick') : t('remote.modeSwitchedWorker'))
              }
            } catch (failure) {
              setError(String(failure && failure.message ? failure.message : failure))
            } finally {
              setBusy('')
            }
          }

          const savePassword = async ({ initialCreate = false } = {}) => {
            const value = passwordInput.trim()
            if (value.length < 4) {
              setError('密码长度不能少于 4 位')
              return
            }
            setError('')
            setBusy(initialCreate ? t('remote.pwCreateBtn') : t('remote.pwChangeBtn'))
            try {
              let next = await hostCommand('remote.setPassword', { password: value })
              setPasswordInput('')
              // 首次创建密码后，若环境就绪则直接跟随启用，无需再手动点开启
              if (initialCreate && !(inferMode(next) === 'quick' && next.cloudflared && next.cloudflared.needsDownload)) {
                const enabledRes = await hostCommand('remote.setEnabled', { enabled: true })
                if (enabledRes && enabledRes.status) next = enabledRes.status
              }
              setData(next)
              syncRemoteError(next)
              flash(t('remote.pwUpdated'))
            } catch (failure) {
              setError(String(failure && failure.message ? failure.message : failure))
            } finally {
              setBusy('')
            }
          }

          const downloadAndStart = async () => {
            setError('')
            setBusy(downloadSource === 'official' ? t('remote.downloadingOfficial') : t('remote.downloadingMirror'))
            try {
              const next = await hostCommand('remote.up', { source: downloadSource })
              setData(next)
              syncRemoteError(next)
            } catch (failure) {
              setError(String(failure && failure.message ? failure.message : failure))
            } finally {
              setBusy('')
            }
          }

          const restartTunnel = async () => {
            if (busy) return
            setError('')
            setBusy(t('remote.restarting'))
            try {
              const next = await hostCommand('remote.up', { restart: true, source: isQuick ? downloadSource : undefined })
              setData(next)
              syncRemoteError(next)
            } catch (failure) {
              setError(String(failure && failure.message ? failure.message : failure))
            } finally {
              setBusy('')
            }
          }

          const closeTunnel = async () => {
            if (busy) return
            setError('')
            setBusy(t('remote.stoppedToast'))
            try {
              const next = await hostCommand('remote.down')
              setData(next)
              setError('')
              flash(t('remote.stoppedToast'))
            } catch (failure) {
              setError(String(failure && failure.message ? failure.message : failure))
            } finally {
              setBusy('')
            }
          }

          const copyAddress = async () => {
            const addr = (data && data.publicUrl) || qrUrl
            if (!addr) return
            try {
              await navigator.clipboard.writeText(addr)
              flash(t('remote.copied'))
            } catch {
              flash(t('remote.copyFailed'))
            }
          }

          const statusState = data && data.running ? (data.healthy && qrUrl ? 'online' : 'starting') : 'off'
          const statusText = statusState === 'online'
            ? t('remote.healthy')
            : (statusState === 'starting' ? t('remote.tunnelStarting') : t('remote.stopped'))

          // 1) 未创建密码：强制先设密码才能使用远程模块
          const passwordGatePane = h('div', { className: 'bm-remote-setup' },
            h('div', { className: 'bm-remote-setup-title' }, t('remote.pwGateTitle')),
            h('div', { className: 'bm-remote-setup-desc' }, t('remote.pwGateDesc')),
            h('div', { className: 'bm-remote-pw-inline' },
              h('input', {
                type: 'password',
                className: 'bm-remote-input',
                value: passwordInput,
                placeholder: t('remote.pwCreatePlaceholder'),
                onInput: (event) => setPasswordInput(event.target.value ? event.target.value : ''),
                onChange: (event) => setPasswordInput(event.target.value ? event.target.value : ''),
                onKeyDown: (event) => { if (event.key === 'Enter') void savePassword({ initialCreate: true }) },
                disabled: Boolean(busy),
              }),
              h('button', {
                type: 'button',
                className: 'bm-remote-btn',
                'data-primary': 'true',
                disabled: Boolean(busy) || passwordInput.trim().length < 4,
                onClick: () => { void savePassword({ initialCreate: true }) },
              }, t('remote.pwCreateBtn'))))

          // 2) 临时连接首次安装 cloudflared 引导
          const quickSetupPane = h('div', { className: 'bm-remote-setup' },
            h('div', { className: 'bm-remote-setup-title' }, t('remote.setupTitle')),
            h('div', { className: 'bm-remote-setup-desc' }, t('remote.setupDesc')),
            h('div', { className: 'bm-remote-source-grid' },
              h('button', {
                type: 'button',
                className: 'bm-remote-source-card',
                'data-selected': downloadSource === 'mirror' ? 'true' : 'false',
                disabled: Boolean(busy),
                onClick: () => setDownloadSource('mirror'),
              },
                h('span', { className: 'bm-remote-source-name' }, t('remote.sourceMirror')),
                h('span', { className: 'bm-remote-source-sub' }, t('remote.sourceMirrorDesc'))),
              h('button', {
                type: 'button',
                className: 'bm-remote-source-card',
                'data-selected': downloadSource === 'official' ? 'true' : 'false',
                disabled: Boolean(busy),
                onClick: () => setDownloadSource('official'),
              },
                h('span', { className: 'bm-remote-source-name' }, t('remote.sourceOfficial')),
                h('span', { className: 'bm-remote-source-sub' }, t('remote.sourceOfficialDesc')))),
            h('div', { className: 'bm-remote-setup-actions' },
              h('button', {
                type: 'button',
                className: 'bm-remote-btn',
                'data-primary': 'true',
                disabled: Boolean(busy),
                onClick: downloadAndStart,
              }, t('remote.downloadAndStart'))))

          // 3) 主隧道二维码区（两个模式二维码均直接展示，不隐藏、不含密码与 token）
          const tunnelMainPane = (() => {
            if (!data) return h('div', { className: 'bm-remote-empty' }, t('remote.starting'))
            if (needsCloudflared) return quickSetupPane
            if (!followEnabled && !data.running) {
              return h('div', { className: 'bm-remote-empty' }, t('remote.closedNotice'))
            }
            if (qrImage && qrUrl) {
              return h('div', { className: 'bm-remote-pane' },
                h('div', { className: 'bm-remote-qr-wrap' },
                  h('img', { className: 'bm-remote-qr', src: qrImage, alt: 'QR' })),
                h('div', { className: 'bm-remote-addr-row' },
                  h('div', { className: 'bm-remote-link' }, data.publicUrl || qrUrl),
                  h('button', {
                    type: 'button',
                    className: 'bm-remote-btn',
                    onClick: copyAddress,
                    disabled: Boolean(busy),
                  }, t('remote.copyAddr'))),
                h('div', { className: 'bm-remote-hint' }, t('remote.qrPrompt')))
            }
            return h('div', { className: 'bm-remote-empty' }, busy || t('remote.tunnelStarting'))
          })()

          // 5) 两个模式共用的修改密码区（无需校验旧密码，直接修改）
          const sharedPasswordPane = h('div', { className: 'bm-remote-password-box' },
            h('div', { className: 'bm-remote-hint' }, t('remote.pwChangeTitle')),
            h('div', { className: 'bm-remote-pw-inline' },
              h('input', {
                type: 'password',
                className: 'bm-remote-input',
                value: passwordInput,
                placeholder: t('remote.pwChangePlaceholder'),
                onInput: (event) => setPasswordInput(event.target.value ? event.target.value : ''),
                onChange: (event) => setPasswordInput(event.target.value ? event.target.value : ''),
                onKeyDown: (event) => { if (event.key === 'Enter') void savePassword({ initialCreate: false }) },
                disabled: Boolean(busy),
              }),
              h('button', {
                type: 'button',
                className: 'bm-remote-btn',
                onClick: () => { void savePassword({ initialCreate: false }) },
                disabled: Boolean(busy) || passwordInput.trim().length < 4,
              }, t('remote.pwChangeBtn'))))

          const switchChecked = Boolean(hasPassword && !needsHubLogin && (followEnabled || (data && data.running)))

          const authProbe = (data && (data.hubAuthProbe || (data.gateway && data.gateway.authProbe))) || null
          const authBroken = Boolean(authProbe && authProbe.ok === false)
          const manualField = (label, key, options = {}) => h('label', {
            style: { display: 'block', marginBottom: '6px' },
          },
          h('span', { style: { display: 'block', fontSize: '11.5px', opacity: 0.72, marginBottom: '3px' } }, label),
          h('input', {
            type: options.password ? 'password' : 'text',
            value: manual[key],
            placeholder: options.placeholder || '',
            autoComplete: 'off',
            onChange: (event) => setManual({ ...manual, [key]: event.target.value }),
            style: {
              width: '100%', height: '30px', borderRadius: '7px', padding: '0 8px',
              border: '1px solid rgba(127,127,127,.35)', background: 'transparent',
              color: 'inherit', fontSize: '12.5px',
            },
          }))

          const manualPane = h('div', {
            style: { borderTop: '1px solid rgba(127,127,127,.22)', marginTop: '10px', paddingTop: '10px' },
          },
          h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' } },
            h('div', { style: { fontSize: '12px', opacity: 0.8 } }, '手动导入节点凭据（中继侧签发 hostId / 密钥）'),
            h('button', {
              type: 'button',
              className: 'bm-remote-btn',
              onClick: () => setManualOpen((open) => !open),
            }, manualOpen ? '收起' : '展开')),
          manualOpen
            ? h('div', { style: { marginTop: '8px' } },
              manualField('账号邮箱', 'email', { placeholder: 'you@example.com' }),
              manualField('节点 ID (hostId)', 'hostId', { placeholder: 'h0123456789abcdef' }),
              manualField('节点密钥 (secret)', 'secret', { placeholder: '至少 16 位' }),
              manualField('连接密码（可选）', 'password', { password: true, placeholder: '留空则保留本机现有密码' }),
              h('button', {
                type: 'button',
                className: 'bm-remote-btn',
                'data-primary': 'true',
                disabled: Boolean(busy),
                onClick: submitManualLogin,
              }, busy || '导入并连接'))
            : null,
          h('div', {
            style: { borderTop: '1px solid rgba(127,127,127,.22)', marginTop: '10px', paddingTop: '10px' },
          },
          h('div', { style: { fontSize: '12px', opacity: 0.8, marginBottom: '6px' } }, '自建中转地址（自带 /auth 登录页的中继服务）'),
          h('div', { style: { display: 'flex', gap: '6px' } },
            h('input', {
              type: 'text',
              value: gatewayInput,
              placeholder: (data && data.gateway && data.gateway.gatewayUrl) || 'https://relay.example.com',
              onChange: (event) => setGatewayInput(event.target.value),
              style: {
                flex: 1, minWidth: 0, height: '30px', borderRadius: '7px', padding: '0 8px',
                border: '1px solid rgba(127,127,127,.35)', background: 'transparent',
                color: 'inherit', fontSize: '12.5px',
              },
            }),
            h('button', {
              type: 'button',
              className: 'bm-remote-btn',
              disabled: Boolean(busy),
              onClick: applyGatewayUrl,
            }, '切换')),
          h('div', { style: { fontSize: '11px', opacity: 0.6, marginTop: '6px', lineHeight: 1.6 } },
            '部署方式见仓库 server/README.md：node server/index.mjs，自带账号注册、登录页、反向 Agent 通道与公网透传。')))

          const hubAuthPane = h('div', { className: 'bm-remote-auth-wrap' },
            authBroken
              ? h('div', {
                style: {
                  background: 'rgba(239,68,68,.12)', border: '1px solid rgba(239,68,68,.42)',
                  borderRadius: '9px', padding: '9px 11px', marginBottom: '8px',
                  fontSize: '12px', lineHeight: 1.65, color: 'inherit',
                },
              },
              h('div', { style: { fontWeight: 600, marginBottom: '2px' } }, '中继账号门户不可用'),
              h('div', null, `${authProbe && authProbe.url ? authProbe.url : hubAuthUrl} · ${authProbe && authProbe.status ? `HTTP ${authProbe.status}` : (authProbe && authProbe.error ? authProbe.error : '不可达')}`),
              authProbe && authProbe.hint ? h('div', { style: { opacity: 0.78 } }, authProbe.hint) : null,
              h('div', { style: { display: 'flex', gap: '6px', marginTop: '8px', flexWrap: 'wrap' } },
                h('button', {
                  type: 'button',
                  className: 'bm-remote-btn',
                  disabled: Boolean(busy),
                  onClick: () => { void switchMode('quick') },
                }, '改用临时连接'),
                h('button', {
                  type: 'button',
                  className: 'bm-remote-btn',
                  disabled: Boolean(busy),
                  onClick: () => { void load({ silent: true }) },
                }, '重新探测')))
              : null,
            h('div', {
              style: { border: '1px solid rgba(127,127,127,.24)', borderRadius: '10px', padding: '12px', marginBottom: '10px' },
            },
              h('div', { style: { fontSize: '13px', fontWeight: 600, marginBottom: '4px' } }, '中继账号登录'),
              h('div', { style: { fontSize: '11.5px', opacity: 0.68, marginBottom: '10px', lineHeight: 1.5 } }, '在插件内登录并绑定本机，账号密码只提交给中继服务器。'),
              h('label', { style: { display: 'block', marginBottom: '8px' } },
                h('span', { style: { display: 'block', fontSize: '11.5px', opacity: 0.72, marginBottom: '4px' } }, '账号邮箱'),
                h('input', {
                  type: 'email', className: 'bm-remote-input', autoComplete: 'username',
                  value: hubCredentials.email,
                  placeholder: 'you@example.com',
                  onInput: (event) => setHubCredentials((current) => ({ ...current, email: event.target.value })),
                  onChange: (event) => setHubCredentials((current) => ({ ...current, email: event.target.value })),
                  disabled: Boolean(busy),
                })),
              h('label', { style: { display: 'block', marginBottom: '10px' } },
                h('span', { style: { display: 'block', fontSize: '11.5px', opacity: 0.72, marginBottom: '4px' } }, '中继账号密码'),
                h('input', {
                  type: 'password', className: 'bm-remote-input', autoComplete: 'current-password',
                  value: hubCredentials.password,
                  placeholder: '输入中继账号密码',
                  onInput: (event) => setHubCredentials((current) => ({ ...current, password: event.target.value })),
                  onChange: (event) => setHubCredentials((current) => ({ ...current, password: event.target.value })),
                  onKeyDown: (event) => { if (event.key === 'Enter') void submitHubLogin() },
                  disabled: Boolean(busy),
                })),
              h('button', {
                type: 'button', className: 'bm-remote-btn', 'data-primary': 'true',
                disabled: Boolean(busy) || !hubCredentials.email.trim() || !hubCredentials.password,
                onClick: submitHubLogin,
              }, busy || '登录并连接本机'),
              h('div', { className: 'bm-remote-auth-foot', style: { marginTop: '9px' } },
                h('a', { href: hubAuthUrl, target: '_blank', rel: 'noreferrer' }, '注册账号或找回密码'))),
            manualPane,
            null)

          const hubAccountBar = hubAccount
            ? h('div', { className: 'bm-remote-hub-bar' },
              h('div', { className: 'bm-remote-hub-meta' },
                h('div', { className: 'bm-remote-hub-email' }, `${t('remote.hubAccountBadge')} · ${hubAccount.email}`),
                h('div', { className: 'bm-remote-hub-sub' }, t('remote.hubPwSyncedHint'))),
              h('button', {
                type: 'button',
                className: 'bm-remote-btn',
                'data-danger': 'true',
                disabled: Boolean(busy),
                onClick: hubLogout,
              }, t('remote.hubLogout')))
            : null

          const showTunnelControls = Boolean(!needsHubLogin && hasPassword && !needsCloudflared)

          const dialog = h('div', {
            className: 'bm-modal-backdrop bm-remote-backdrop',
            onClick: (event) => { if (event.target === event.currentTarget) onClose() },
          },
            h('div', { className: 'bm-remote-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('remote.title') },
              h('div', { className: 'bm-remote-head' },
                h('div', null,
                  h('div', { className: 'bm-remote-title' },
                    h('span', { className: 'bm-remote-status-dot', 'data-state': needsHubLogin ? 'off' : statusState }),
                    t('remote.title')),
                  h('div', { className: 'bm-remote-sub' },
                    needsHubLogin
                      ? t('remote.hubLoginRequired')
                      : (hasPassword
                        ? `${statusText} · ${switchChecked ? t('remote.followOnHint') : t('remote.followOffHint')}`
                        : t('remote.pwGateTitle')))),
                h('div', { className: 'bm-remote-head-right' },
                  hasPassword && !needsHubLogin
                    ? h('label', { className: 'bm-remote-switch-wrap', title: t('remote.followSwitch') },
                      h('span', null, t('remote.followSwitch')),
                      h('button', {
                        type: 'button',
                        role: 'switch',
                        'aria-checked': switchChecked ? 'true' : 'false',
                        className: 'bm-remote-switch',
                        'data-checked': switchChecked ? 'true' : 'false',
                        disabled: Boolean(busy),
                        onClick: toggleFollow,
                      }, h('span', { className: 'bm-remote-switch-thumb' })))
                    : null,
                  h('button', { type: 'button', className: 'bm-remote-x', onClick: onClose, 'aria-label': t('remote.close') }, '×'))),

              h('div', { className: 'bm-remote-body' },
                !data
                  ? h('div', { className: 'bm-remote-empty' }, t('remote.starting'))
                  : h(React.Fragment, null,
                    h('div', { className: 'bm-remote-tabs' },
                      h('button', {
                        type: 'button',
                        className: 'bm-remote-tab',
                        'data-active': isQuick ? 'true' : 'false',
                        disabled: Boolean(busy),
                        onClick: () => { void switchMode('quick') },
                      }, t('remote.modeQuickShort')),
                      h('button', {
                        type: 'button',
                        className: 'bm-remote-tab',
                        'data-active': isWorker ? 'true' : 'false',
                        disabled: Boolean(busy),
                        onClick: () => { void switchMode('worker') },
                      }, t('remote.modeWorkerShort'))),
                    h('div', { className: 'bm-remote-explain' },
                      isQuick ? t('remote.modeQuickExplain') : t('remote.modeWorkerExplain')),
                    isSelfChannel
                      ? (needsHubLogin
                        ? hubAuthPane
                        : h(React.Fragment, null, hubAccountBar, tunnelMainPane))
                      : (!hasPassword
                        ? passwordGatePane
                        : h(React.Fragment, null, tunnelMainPane, sharedPasswordPane))),
                busy ? h('div', { className: 'bm-remote-busy' }, busy) : null,
                error ? h('div', { className: 'bm-remote-error' }, error) : null),

              showTunnelControls
                ? h('div', { className: 'bm-remote-foot' },
                  h('div', { className: 'bm-remote-actions-bar' },
                    toast ? h('span', { className: 'bm-remote-toast', style: { marginRight: 'auto' } }, toast) : null,
                    h('button', {
                      type: 'button',
                      className: 'bm-remote-btn',
                      'data-primary': 'true',
                      onClick: restartTunnel,
                      disabled: Boolean(busy),
                    }, t('remote.restartTunnel')),
                    h('button', {
                      type: 'button',
                      className: 'bm-remote-btn',
                      'data-danger': 'true',
                      onClick: closeTunnel,
                      disabled: Boolean(busy) || (!data.running && !followEnabled),
                    }, t('remote.closeTunnel'))))
                : (toast
                  ? h('div', { className: 'bm-remote-foot' }, h('span', { className: 'bm-remote-toast' }, toast))
                  : null)))

          // 侧边栏存在 transform 祖先，fixed 定位会被拽回；挂到 body 才是真正的全屏浮层
          return typeof ReactDOM?.createPortal === 'function' && document?.body
            ? ReactDOM.createPortal(h(React.Fragment, null, h('style', null, REMOTE_CSS), dialog), document.body)
            : dialog
        }

        function RemoteFooterButton(props) {
          const t = useT()
          const [open, setOpen] = useState(false)
          return h('div', { style: { display: 'contents' } },
            h('button', {
              type: 'button',
              className: 'bm-foot-toggle bm-remote-trigger',
              'data-wide': props.wide !== false,
              title: t('remote.button'),
              onClick: () => setOpen(true),
            },
              h(RemoteIcon, { size: 15 }),
              props.wide === false ? null : h('span', null, t('remote.button'))),
            open ? h(RemoteDialog, { onClose: () => setOpen(false) }) : null)
        }

        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: 'botmode.remote',
          order: 11,
          label: () => (typeof locale.getLocale === 'function'
            ? (String((locale.getLocale() || {}).active || '').startsWith('zh') ? '远程访问' : 'Remote')
            : 'Remote'),
          locale: NS,
        }, RemoteFooterButton))

        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: 'botmode.mode-switch',
          order: 10,
          label: () => (typeof locale.getLocale === 'function'
            ? (String((locale.getLocale() || {}).active || '').startsWith('zh') ? 'Bot 模式' : 'Bot mode')
            : 'Bot mode'),
          locale: NS,
        }, FooterToggle))

        const panelLabel = () => {
          const active = String((locale.getLocale() && locale.getLocale().active) || '').toLowerCase()
          return active.startsWith('zh') ? 'Bot 团队' : 'Bots'
        }
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: PANEL_ID,
          order: 20,
          label: panelLabel,
          locale: NS,
        }, PanelIcon))

        const homeFilesLabel = () => {
          const active = String((locale.getLocale() && locale.getLocale().active) || '').toLowerCase()
          return active.startsWith('zh') ? '本机文件' : 'Local Files'
        }
        function HomeFilesIcon(props) {
          const size = props.size || 16
          return h('svg', {
            width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true,
          },
            h('path', {
              d: 'M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2h7.5A2.5 2.5 0 0 1 21 9.5v7A2.5 2.5 0 0 1 18.5 19h-13A2.5 2.5 0 0 1 3 16.5v-9Z',
              stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round',
            }),
            h('path', { d: 'M3 10h18', stroke: 'currentColor', strokeWidth: 1.6 }))
        }
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: HOME_FILES_PANEL_ID,
          order: 21,
          label: homeFilesLabel,
          locale: NS,
        }, HomeFilesIcon))

        class PageBoundary extends React.Component {
          constructor(props) {
            super(props)
            this.state = { error: null }
          }
          static getDerivedStateFromError(error) {
            return { error }
          }
          render() {
            if (this.state.error) {
              return h('div', { className: 'bm-page', style: { padding: '32px', overflow: 'auto' } },
                h('h2', null, 'Bot 模式渲染失败 / Bot mode failed to render'),
                h('pre', { style: { whiteSpace: 'pre-wrap', fontSize: '12px', opacity: 0.8 } },
                  String((this.state.error && this.state.error.stack) || this.state.error)))
            }
            return this.props.children
          }
        }
        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: PANEL_ID,
          locale: NS,
        }, () => h(PageBoundary, null, h(BotsPage))))

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: HOME_FILES_PANEL_ID,
          locale: NS,
        }, () => h(PageBoundary, null,
          h('div', { className: 'bm-page', style: { padding: '24px', height: '100%', overflow: 'auto' } },
            h(HomeFilesPanel)))))
      },
    }
  },
})
