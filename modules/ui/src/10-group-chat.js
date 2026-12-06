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
              h('span', { className: 'bm-avatar bm-avatar-sm', style: { background: group.color || COLORS[3] } }, initialOf(group.name)),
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

