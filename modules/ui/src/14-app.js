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
          const [selection, setSelection] = useState(null)
          const [query, setQuery] = useState('')
          const [railOpen, setRailOpen] = useState(true)
          const [paneCollapsed, setPaneCollapsed] = useState(() => {
            try { return window.localStorage.getItem('botmode.paneCollapsed') === '1' } catch (_err) { return false }
          })
          const [takeoverModal, setTakeoverModal] = useState(null)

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

          const openScreenTakeover = async (targetBot, helpEntry = null) => {
            const botId = (targetBot && targetBot.id) || (helpEntry && helpEntry.botId)
            if (!botId) return
            const botObj = bots.find(b => b.id === botId) || targetBot
            const res = await hostCommand('screen.takeover', {
              botId,
              reason: (helpEntry && helpEntry.reason) || 'human',
            })
            setTakeoverModal({
              botId,
              botName: (botObj && botObj.name) || (helpEntry && helpEntry.botName) || botId,
              helpId: (helpEntry && helpEntry.id) || '',
              reason: (helpEntry && helpEntry.reason) || '',
              gatewayStreamUrl: (res && res.gateway_stream_url) || '',
              gatewayWsUrl: (res && res.gateway_ws_url) || '',
            })
          }

          const botActivity = () => () => {}
          const botSeen = () => () => {}

          const sessionRowsOf = (bot) => {
            const roomSessions = hiddenRoomSessionIds()
            const rows = (list.ids || [])
              .filter(id => !roomSessions.has(id) && (id === bot.sessionId || (bot.dir && list.byId[id] && list.byId[id].cwd === bot.dir && list.byId[id].blank !== true)))
              .map(id => ({
                id,
                title: list.byId[id] ? (list.byId[id].displayTitle || id) : id,
                summary: list.byId[id],
                primary: id === bot.sessionId,
              }))
            if (bot.sessionId && !rows.some(row => row.id === bot.sessionId)) {
              rows.unshift({
                id: bot.sessionId,
                title: bot.name || bot.sessionId,
                summary: {
                  sessionId: bot.sessionId,
                  displayTitle: bot.name || bot.sessionId,
                  cwd: bot.dir || '',
                  updatedAt: bot.lastTurnAt ? Date.parse(bot.lastTurnAt) || 0 : 0,
                  running: bot.running === true,
                },
                primary: true,
              })
            }
            rows.sort((a, b) => (b.primary ? 1 : 0) - (a.primary ? 1 : 0)
              || ((b.summary && b.summary.updatedAt) || 0) - ((a.summary && a.summary.updatedAt) || 0))
            return rows
          }

          const q = query.trim().toLowerCase()
          const visibleBots = bots.filter(bot => q === '' || `${bot.name} ${bot.role || ''}`.toLowerCase().includes(q))
          const visibleGroups = groups.filter(group => q === '' || `${group.name} ${(group.messages || []).slice(-1).map(m => m.text).join(' ')}`.toLowerCase().includes(q))

          const selectedBot = selection && selection.kind === 'bot'
            ? bots.find(bot => bot.id === selection.id)
            : undefined
          const isSettingsView = selection && (selection.kind === 'settings' || selection.kind === 'memory')
          const activeBot = selectedBot || (selection && (selection.kind === 'group' || selection.kind === 'settings' || selection.kind === 'memory') ? undefined : bots[0])
          const activeGroup = selection && selection.kind === 'group'
            ? groups.find(group => group.id === selection.id)
            : undefined
          const activeSessionId = activeBot ? activeBot.sessionId : null
          const activeRows = activeBot ? sessionRowsOf(activeBot) : []

          const openBotEntry = (bot) => { setSelection({ kind: 'bot', id: bot.id }); setForm(null) }
          const openGroupEntry = (group) => { setSelection({ kind: 'group', id: group.id }); setForm(null) }
          const openSettingsView = (moduleKey = 'soul', targetBotId = '') => {
            setSelection({ kind: 'settings', module: moduleKey, botId: targetBotId || (activeBot && activeBot.id) || '' })
            setForm(null)
          }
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
              h('span', { className: 'bm-avatar bm-avatar-sm', style: { background: group.color || COLORS[3] } }, initialOf(group.name)),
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
          const approvalBanner = (approvals.length === 0 && questions.length === 0 && screenHelps.length === 0) ? null : h('div', { className: 'bm-approvals' },
            screenHelps.map(help => h(ScreenHelpCard, {
              key: help.id,
              entry: help,
              onCommand: hostCommand,
              onTakeover: (entry) => { void openScreenTakeover(null, entry) },
            })),
            approvals.map(approval => h('div', { key: approval.id, className: 'bm-approval' },
              h('div', { className: 'bm-approval-text' },
                h('span', { className: 'bm-approval-name' }, approval.botName),
                h('span', { className: 'bm-approval-tool' }, approval.toolName),
                approval.reason ? h('span', { className: 'bm-approval-reason' }, approval.reason) : null),
              h('div', { className: 'bm-approval-actions' },
                h('button', { className: 'bm-btn small primary', onClick: () => hostCommand('approval.decide', { approvalId: approval.id, decision: 'once' }).catch(() => {}) }, t('approval.once')),
                !approval.roomId
                  ? h('button', { className: 'bm-btn small', onClick: () => hostCommand('approval.decide', { approvalId: approval.id, decision: 'session' }).catch(() => {}) }, t('approval.session'))
                  : null,
                !approval.roomId
                  ? h('button', { className: 'bm-btn small', onClick: () => hostCommand('approval.decide', { approvalId: approval.id, decision: 'always' }).catch(() => {}) }, t('approval.always'))
                  : null,
                h('button', { className: 'bm-btn small danger', onClick: () => hostCommand('approval.decide', { approvalId: approval.id, decision: 'deny' }).catch(() => {}) }, t('approval.deny'))))),
            questions.map(question => h(QuestionCard, { key: question.id, entry: question })))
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
                className: 'bm-pane-rail-btn',
                title: bot.role ? `${bot.name} · ${bot.role}` : bot.name,
                'aria-label': bot.name,
                'data-active': Boolean(activeBot && activeBot.id === bot.id) || undefined,
                onClick: () => openBotEntry(bot),
              },
                h(BotAvatarBadge, { bot, size: 'sm' }),
                bot.running ? h('span', { className: 'bm-pane-rail-dot' }) : null)),
            visibleGroups.length > 0 ? h('span', { className: 'bm-pane-rail-sep' }) : null,
            visibleGroups.map(group => h('button', {
              key: `rail-group-${group.id}`,
              type: 'button',
              className: 'bm-pane-rail-btn',
              title: group.name,
              'aria-label': group.name,
              'data-active': Boolean(activeGroup && activeGroup.id === group.id) || undefined,
              onClick: () => openGroupEntry(group),
            },
              h('span', { className: 'bm-avatar bm-avatar-sm', style: { background: group.color || COLORS[3] } }, initialOf(group.name)),
              group.needsYou ? h('span', { className: 'bm-pane-rail-dot' }) : null)))
          const paneRailFoot = h('div', { className: 'bm-pane-rail-foot' },
            h('button', {
              type: 'button',
              className: 'bm-pane-rail-btn',
              title: t('page.new'),
              'aria-label': t('page.new'),
              onClick: () => setForm({ mode: 'create' }),
            }, h('svg', {
              width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true,
            }, h('path', {
              d: 'M12 5v14M5 12h14', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round',
            }))),
            h('button', {
              type: 'button',
              className: 'bm-pane-rail-btn',
              title: t('pane.settings'),
              'aria-label': t('pane.settings'),
              onClick: () => openSettingsView('soul'),
            }, h(SettingsIcon, { kind: 'gear' })),
            h('button', {
              type: 'button',
              className: 'bm-pane-rail-btn',
              title: t('foot.back'),
              'aria-label': t('foot.back'),
              onClick: toHarness,
            }, h(PanelIcon, { size: 17 })))
          const pane = h('aside', { className: 'bm-pane', 'data-collapsed': paneCollapsed ? 'true' : undefined },
            h('div', { className: 'bm-pane-head' },
              paneCollapsed ? null : h('span', { className: 'bm-pane-title' }, h(PanelIcon, { size: 16 }), t('pane.title')),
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

          const detailBody = activeBot
            ? h(BotDetail, {
              bot: activeBot,
              summary: sessionOf(list, activeBot),
              sessions: activeRows,
              models,
              routines: routines.filter(routine => routine.botId === activeBot.id),
              onCommand: hostCommand,
              brief: bots.length >= 2 ? h(BriefBox, { bots, onCommand: hostCommand }) : null,
              onOpen: openBot,
              onOpenSession: (id) => setSelection({ kind: 'bot', id: activeBot.id }),
              onEdit: (bot) => setForm({ mode: 'edit', bot }),
              onDelete: deleteBot,
              onMigrate: (bot) => migrateBot(bot),
            })
            : null
          const detail = form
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
                onEdit: () => setForm({ mode: 'groupEdit', group: activeGroup }),
              })
              : activeBot && activeSessionId
                ? h('div', { className: 'bm-workspace' },
                  h(ChatPane, {
                    key: activeSessionId,
                    sessionId: activeSessionId,
                    bot: activeBot,
                    models,
                    onReloadModels: (force) => { void loadModels(force) },
                    detail: detailBody,
                    railOpen,
                    onToggleRail: () => setRailOpen(v => !v),
                    onActivity: botActivity(activeBot),
                    onSeen: botSeen(activeBot),
                  }),
                  railOpen
                    ? h(RightScreenPanel, {
                      key: `rail-${activeBot.id}`,
                      bot: activeBot,
                      screen: screensMap[activeBot.id] || null,
                      screenGateway,
                      systemInfo: (hostSnapshot.state && hostSnapshot.state.system) || null,
                      hostScreenSupported: Boolean(hostSnapshot.state && 'screenGateway' in hostSnapshot.state),
                      gatewayAvailable: screenGateway.available === true,
                      routines: routines.filter(routine => routine.botId === activeBot.id),
                      onCommand: hostCommand,
                      onRefreshHost: () => { void refreshHost() },
                      onOpenSystemSettings: () => openSettingsView('system'),
                      onOpenTakeover: (b) => openScreenTakeover(b, screenHelps.find(s => s.botId === b.id) || null),
                    })
                    : null)
                : activeBot
                  ? h('section', { className: 'bm-detail-col' }, detailBody)
                  : h('section', { className: 'bm-empty bm-detail-empty' },
                  h('h2', null, t('page.empty.title')),
                  h('p', null, t('page.empty.body')),
                  h('button', { className: 'bm-btn primary', onClick: () => setForm({ mode: 'create' }) }, t('page.empty.cta')))

          const fullBleedRight = !form && (isSettingsView || activeGroup || (activeBot && activeSessionId))
          return h('div', { className: 'bm-page bm-page-split' },
            h('style', null, CSS),
            pane,
            h('section', {
              className: 'bm-detail-col',
              style: fullBleedRight ? { padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column' } : undefined,
            }, hostNotice, approvalBanner, detail),
            h(ScreenTakeoverModal, {
              modal: takeoverModal,
              screen: takeoverModal ? (screensMap[takeoverModal.botId] || null) : null,
              onCommand: hostCommand,
              onScreenInput: sendScreenInput,
              onClose: () => setTakeoverModal(null),
            }))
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
          return h('div', { style: { display: 'contents' } }, h('style', null, CSS), props.children, control)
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


