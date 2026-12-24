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
          const connectorsInfo = (hostSnapshot.state && hostSnapshot.state.connectors) || null
          const webhooksList = (hostSnapshot.state && hostSnapshot.state.webhooks) || []
          const notificationLogs = (hostSnapshot.state && hostSnapshot.state.notificationLogs) || []
          const appSettings = (hostSnapshot.state && hostSnapshot.state.settings) || null
          const usageSummary = (hostSnapshot.state && hostSnapshot.state.usage) || null
          const artifactsList = (hostSnapshot.state && hostSnapshot.state.artifacts) || []
          const hostTools = (hostSnapshot.state && hostSnapshot.state.tools) || []
          const runtimeInfo = (hostSnapshot.state && hostSnapshot.state.runtime) || {}
          const bots = stored.filter(bot => bot.hidden !== true)
          const hiddenBots = stored.filter(bot => bot.hidden === true)
          const [botMenu, setBotMenu] = useState(null)
          const [menuNote, setMenuNote] = useState('')
          const [deleteArmed, setDeleteArmed] = useState(false)
          const [groupFly, setGroupFly] = useState(false)
          const [sectionDraft, setSectionDraft] = useState('')
          const [groupMenu, setGroupMenu] = useState(null)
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
          const [searchOpen, setSearchOpen] = useState(false)
          const searchInputRef = useRef(null)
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
            try { const v = Number(window.localStorage.getItem('botmode.paneWidth')); return Number.isFinite(v) && v >= 280 ? v : 288 } catch (_err) { return 288 }
          })
          const [railWidth, setRailWidth] = useState(() => {
            try { const v = Number(window.localStorage.getItem('botmode.railWidth')); return Number.isFinite(v) && v >= 260 ? v : 328 } catch (_err) { return 328 }
          })
          const beginColumnResize = (which) => (event) => {
            if (event.button !== undefined && event.button !== 0) return
            event.preventDefault()
            const startX = event.clientX
            const startW = which === 'pane' ? paneWidth : railWidth
            const minW = which === 'pane' ? 248 : 260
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
          const visibleBots = bots
            .filter(bot => q === '' || `${bot.name} ${bot.role || ''} ${bot.lastReply || ''}`.toLowerCase().includes(q))
            .slice()
            .sort((a, b) => {
              const pin = (bot) => (bot.builtin === 'chief' || bot.pinned ? 1 : 0)
              if (pin(b) !== pin(a)) return pin(b) - pin(a)
              const ta = Date.parse(a.lastTurnAt || '') || 0
              const tb = Date.parse(b.lastTurnAt || '') || 0
              return tb - ta
            })
          const groupMatches = (group) => q === '' || `${group.name} ${(group.messages || []).slice(-1).map(m => m.text).join(' ')}`.toLowerCase().includes(q)
          const visibleGroups = groups
            .filter(group => group.hidden !== true && groupMatches(group))
            .slice()
            .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0))
          const hiddenGroups = groups.filter(group => group.hidden === true && groupMatches(group))

          const activeTab = tabs.find(tb => tb.id === activeTabId) || null
          const activeChatId = activeTab && activeTab.kind === 'bot' ? (activeTab.chatId || 'primary') : 'primary'
          const selection = !activeTab ? null
            : activeTab.kind === 'bot' ? { kind: 'bot', id: activeTab.refId }
              : activeTab.kind === 'screen' ? { kind: 'bot', id: activeTab.refId }
                : activeTab.kind === 'terminal' ? { kind: 'terminal', id: activeTab.refId }
                  : activeTab.kind === 'group' ? { kind: 'group', id: activeTab.refId }
                    : { kind: 'settings', module: activeTab.module || 'soul', botId: activeTab.botId || '' }
          const selectedBot = selection && selection.kind === 'bot'
            ? stored.find(bot => bot.id === selection.id)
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
              ? `bot:${page.refId}:${page.chatId || 'primary'}${page.nonce ? `:${page.nonce}` : ''}`
              : page.kind === 'terminal'
                ? `terminal:${page.refId}:${page.nonce || ''}`  // 每次打开终端都是全新窗口/会话
                : page.kind === 'group'
                  ? `group:${page.refId}${page.nonce ? `:${page.nonce}` : ''}`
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
              const b = stored.find(x => x.id === tab.refId)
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
          const openBotEntry = (bot, chatId = 'primary', opts = {}) => {
            if (bot && bot.unread) void updateBot(bot, { unread: false }).catch(() => undefined)
            return openPage({ kind: 'bot', refId: bot.id, chatId }, opts)
          }
          useEffect(() => {
            if (didInitTabRef.current || bots.length === 0) return
            didInitTabRef.current = true
            const chief = bots.find(bot => bot.builtin === 'chief') || bots.find(bot => bot.pinned) || bots[0]
            if (chief) openBotEntry(chief)
          }, [bots])
          const openGroupEntry = (group, opts = {}) => {
            if (group && group.unread) void hostCommand('room.save', { roomId: group.id, draft: { unread: false } }).catch(() => undefined)
            return openPage({ kind: 'group', refId: group.id }, opts)
          }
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

          const openBotMenu = (bot, event) => {
            event.preventDefault()
            event.stopPropagation()
            setDeleteArmed(false)
            setGroupFly(false)
            setMenuNote('')
            setGroupMenu(null)
            setBotMenu({ botId: bot.id, x: event.clientX, y: event.clientY })
          }
          const openGroupMenu = (group, event) => {
            event.preventDefault()
            event.stopPropagation()
            setDeleteArmed(false)
            setGroupFly(false)
            setMenuNote('')
            setBotMenu(null)
            setGroupMenu({ groupId: group.id, x: event.clientX, y: event.clientY })
          }
          useEffect(() => {
            if (!botMenu && !groupMenu) return undefined
            const close = () => { setBotMenu(null); setGroupMenu(null); setGroupFly(false); setDeleteArmed(false) }
            const onKey = (event) => { if (event.key === 'Escape') close() }
            window.addEventListener('click', close)
            window.addEventListener('contextmenu', close)
            window.addEventListener('keydown', onKey)
            window.addEventListener('resize', close)
            return () => {
              window.removeEventListener('click', close)
              window.removeEventListener('contextmenu', close)
              window.removeEventListener('keydown', onKey)
              window.removeEventListener('resize', close)
            }
          }, [botMenu, groupMenu])
          const botRow = (bot) => {
            const summary = sessionOf(list, bot)
            const active = activeBot && activeBot.id === bot.id
            const time = bot.lastTurnAt ? Date.parse(bot.lastTurnAt) : (summary && summary.updatedAt)
            const preview = bot.lastReply || t('card.noPreview')
            const scr = screensMap[bot.id]
            const scrState = scr && scr.healthy && scr.state !== 'STOPPED' ? scr.state : ''
            const unread = bot.unread === true || bot.running === true
            return h('button', {
              key: bot.id, type: 'button', className: 'bm-frow', 'data-active': active,
              'data-unread': bot.unread === true ? 'true' : undefined,
              onClick: () => openBotEntry(bot),
              onContextMenu: (event) => openBotMenu(bot, event),
            },
              h(BotAvatarBadge, { bot, px: 40 }),
              h('span', { className: 'bm-frow-text' },
                h('span', { className: 'bm-frow-top' },
                  bot.pinned ? h('span', { className: 'bm-frow-pin', 'aria-hidden': true },
                    h('svg', { viewBox: '0 0 24 24', fill: 'none' },
                      h('path', { d: 'M12 17v5M8 3h8l-1 7 3 3H6l3-3-1-7z', stroke: 'currentColor', strokeWidth: 1.7, strokeLinejoin: 'round' }))) : null,
                  h('span', { className: 'bm-frow-name' }, bot.name),
                  time ? h('span', { className: 'bm-frow-time' }, new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })) : null),
                h('span', { className: 'bm-frow-preview' }, preview)),
              scrState ? h('span', { className: 'bm-bot-screen-dot', 'data-state': scrState, title: scrState }) : null,
              unread ? h('span', { className: 'bm-unread' }) : null)
          }

          const groupRow = (group) => {
            const active = activeGroup && activeGroup.id === group.id
            const last = (group.messages || []).length > 0 ? group.messages[group.messages.length - 1] : undefined
            const preview = last ? `${last.name}: ${last.text}` : t('group.emptyPreview')
            return h('button', {
              key: group.id, type: 'button', className: 'bm-frow', 'data-active': active,
              'data-unread': group.unread === true ? 'true' : undefined,
              onClick: () => openGroupEntry(group),
              onContextMenu: (event) => openGroupMenu(group, event),
            },
              h(GroupAvatar, { group, bots, px: 40 }),
              h('span', { className: 'bm-frow-text' },
                h('span', { className: 'bm-frow-top' },
                  group.pinned ? h('span', { className: 'bm-frow-pin', 'aria-hidden': true },
                    h('svg', { viewBox: '0 0 24 24', fill: 'none' },
                      h('path', { d: 'M12 17v5M8 3h8l-1 7 3 3H6l3-3-1-7z', stroke: 'currentColor', strokeWidth: 1.7, strokeLinejoin: 'round' }))) : null,
                  h('span', { className: 'bm-frow-name' }, group.name),
                  last ? h('span', { className: 'bm-frow-time' }, new Date(last.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })) : null),
                h('span', { className: 'bm-frow-preview' }, preview)),
              (group.needsYou || group.unread) ? h('span', { className: 'bm-unread' }) : null)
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
            className: 'bm-pane-tool bm-pane-collapse',
            title: paneToggleLabel,
            'aria-label': paneToggleLabel,
            'aria-expanded': paneCollapsed ? 'false' : 'true',
            onClick: () => setPaneCollapsed(value => !value),
          }, h(SidebarToggleIcon, { size: 18 }))
          const searchIcon = h('svg', { width: 18, height: 18, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
            h('circle', { cx: 7, cy: 7, r: 4.25, stroke: 'currentColor', strokeWidth: '1.3' }),
            h('path', { d: 'M10.2 10.2 13.4 13.4', stroke: 'currentColor', strokeWidth: '1.3', strokeLinecap: 'round' }))
          const plusIcon = h('svg', { width: 18, height: 18, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
            h('path', { d: 'M8 3.2v9.6M3.2 8h9.6', stroke: 'currentColor', strokeWidth: '1.4', strokeLinecap: 'round' }))
          const gridIcon = h('svg', { width: 18, height: 18, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
            h('rect', { x: 2.4, y: 2.4, width: 4.4, height: 4.4, rx: 1, stroke: 'currentColor', strokeWidth: '1.25' }),
            h('rect', { x: 9.2, y: 2.4, width: 4.4, height: 4.4, rx: 1, stroke: 'currentColor', strokeWidth: '1.25' }),
            h('rect', { x: 2.4, y: 9.2, width: 4.4, height: 4.4, rx: 1, stroke: 'currentColor', strokeWidth: '1.25' }),
            h('rect', { x: 9.2, y: 9.2, width: 4.4, height: 4.4, rx: 1, stroke: 'currentColor', strokeWidth: '1.25' }))
          const openSearch = () => {
            if (paneCollapsed) setPaneCollapsed(false)
            setSearchOpen(true)
            window.setTimeout(() => { if (searchInputRef.current) searchInputRef.current.focus() }, 0)
          }
          const heroBot = activeBot
            || bots.find(bot => bot.builtin === 'chief')
            || bots.find(bot => bot.pinned)
            || bots[0]
            || null
          const paneHero = heroBot
            ? h('button', {
              type: 'button',
              className: 'bm-pane-hero',
              onClick: () => openBotEntry(heroBot),
              onContextMenu: (event) => openBotMenu(heroBot, event),
            },
              h(BotAvatarBadge, { bot: heroBot, px: 68, animated: true }),
              h('span', { className: 'bm-pane-hero-name' }, heroBot.name))
            : null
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
                onContextMenu: (event) => openBotMenu(bot, event),
              },
                h(BotAvatarBadge, { bot, px: 44 }),
                (bot.running || bot.unread) ? h('span', { className: 'bm-pane-rail-dot' }) : null)),
            visibleGroups.length > 0 ? h('span', { className: 'bm-pane-rail-sep' }) : null,
            visibleGroups.map(group => h('button', {
              key: `rail-group-${group.id}`,
              type: 'button',
              className: 'bm-pane-rail-btn bm-rail-avatar-tile',
              title: group.name,
              'aria-label': group.name,
              'data-active': Boolean(activeGroup && activeGroup.id === group.id) || undefined,
              onClick: () => openGroupEntry(group, { replacePrimary: true }),
              onContextMenu: (event) => openGroupMenu(group, event),
            },
              h(GroupAvatar, { group, bots, px: 44 }),
              (group.needsYou || group.unread) ? h('span', { className: 'bm-pane-rail-dot' }) : null)))
          const paneRailFoot = h('div', { className: 'bm-pane-rail-foot' },
            h('button', {
              type: 'button',
              className: 'bm-pane-rail-btn bm-rail-tool-btn',
              title: paneToggleLabel,
              'aria-label': paneToggleLabel,
              onClick: () => setPaneCollapsed(false),
            }, h(SidebarToggleIcon, { size: 18 })),
            h('button', {
              type: 'button',
              className: 'bm-pane-rail-btn bm-rail-tool-btn',
              title: t('page.new'),
              'aria-label': t('page.new'),
              onClick: () => setForm({ mode: 'create' }),
            }, plusIcon),
            h('button', {
              type: 'button',
              className: 'bm-pane-rail-btn bm-rail-tool-btn',
              title: t('pane.search'),
              'aria-label': t('pane.search'),
              onClick: openSearch,
            }, searchIcon),
            h('button', {
              type: 'button',
              className: 'bm-pane-rail-btn bm-rail-tool-btn',
              title: t('foot.back'),
              'aria-label': t('foot.back'),
              onClick: toHarness,
            }, gridIcon),
            h('button', {
              type: 'button',
              className: 'bm-pane-rail-btn bm-rail-avatar-tile bm-rail-harness-btn',
              'data-active': isSettingsView ? 'true' : undefined,
              title: t('pane.settings'),
              'aria-label': t('pane.settings'),
              onClick: () => openSettingsView('soul'),
            }, heroBot ? h(BotAvatarBadge, { bot: heroBot, px: 36 }) : h(SettingsIcon, { kind: 'gear' })))
          const pane = h('aside', {
            className: 'bm-pane',
            'data-collapsed': paneCollapsed ? 'true' : undefined,
            style: paneCollapsed ? undefined : { width: `${Math.round(paneWidth)}px`, transition: 'none' },
          },
            paneCollapsed
              ? h('div', { className: 'bm-pane-head bm-pane-head-rail' }, paneCollapseButton)
              : h('div', { className: 'bm-pane-toolbar' },
                paneCollapseButton,
                h('div', { className: 'bm-pane-toolbar-end' },
                  h('button', {
                    type: 'button',
                    className: 'bm-pane-tool',
                    title: t('pane.search'),
                    'aria-label': t('pane.search'),
                    'aria-pressed': searchOpen ? 'true' : 'false',
                    onClick: () => {
                      setSearchOpen(value => {
                        const next = !value
                        if (next) window.setTimeout(() => { if (searchInputRef.current) searchInputRef.current.focus() }, 0)
                        else setQuery('')
                        return next
                      })
                    },
                  }, searchIcon),
                  h('button', {
                    type: 'button',
                    className: 'bm-pane-tool',
                    title: t('page.new'),
                    'aria-label': t('page.new'),
                    onClick: () => setForm({ mode: 'create' }),
                  }, plusIcon))),
            paneCollapsed
              ? paneRail
              : h(React.Fragment, null,
                paneHero,
                searchOpen
                  ? h('input', {
                    ref: searchInputRef,
                    className: 'bm-search',
                    value: query,
                    placeholder: t('pane.search'),
                    onChange: event => setQuery(event.target.value),
                  })
                  : null,
                h('div', { className: 'bm-groups' },
                  visibleBots.length === 0 && hiddenBots.length === 0
                    ? h('p', { className: 'bm-muted bm-pane-empty' }, t('pane.empty'))
                    : h('div', { className: 'bm-bot-group' },
                      (sections.length > 1 ? sections : [{ id: 'general' }]).map((section) => {
                        const rows = visibleBots.filter(bot => (bot.sectionId || 'general') === section.id)
                        if (sections.length > 1 && rows.length === 0) return null
                        const label = activeLang === 'zh' ? (section.nameZh || section.name) : (section.name || section.nameZh)
                        return h(React.Fragment, { key: section.id },
                          sections.length > 1 ? h('div', { className: 'bm-section' }, label || t('pane.general')) : null,
                          rows.map(botRow))
                      }),
                      hiddenBots.length > 0
                        ? h(React.Fragment, null,
                          h('div', { className: 'bm-section' }, t('pane.hidden')),
                          hiddenBots
                            .filter(bot => q === '' || `${bot.name} ${bot.role || ''}`.toLowerCase().includes(q))
                            .map(botRow),
                          hiddenGroups.map(groupRow))
                        : (hiddenGroups.length > 0
                          ? h(React.Fragment, null,
                            h('div', { className: 'bm-section' }, t('pane.hidden')),
                            hiddenGroups.map(groupRow))
                          : null)),
                  visibleGroups.length > 0
                    ? h(React.Fragment, null,
                      h('div', { className: 'bm-section' },
                        h('span', null, t('pane.groups')),
                        h('button', { className: 'bm-section-add', onClick: () => setForm({ mode: 'group' }) }, t('pane.newGroup'))),
                      visibleGroups.map(groupRow))
                    : h('div', { className: 'bm-section' },
                      h('span', null, t('pane.groups')),
                      h('button', { className: 'bm-section-add', onClick: () => setForm({ mode: 'group' }) }, t('pane.newGroup'))))),
            paneCollapsed
              ? paneRailFoot
              : h('div', { className: 'bm-pane-foot' },
                h('button', {
                  type: 'button',
                  className: 'bm-pane-foot-user',
                  'data-active': isSettingsView ? 'true' : undefined,
                  onClick: () => openSettingsView('soul'),
                },
                  heroBot ? h(BotAvatarBadge, { bot: heroBot, px: 36 }) : h(SettingsIcon, { kind: 'gear' }),
                  h('span', { className: 'bm-pane-foot-user-name' }, heroBot ? heroBot.name : t('pane.settings'))),
                h('button', {
                  type: 'button',
                  className: 'bm-pane-tool bm-pane-foot-grid',
                  title: t('foot.back'),
                  'aria-label': t('foot.back'),
                  onClick: toHarness,
                }, gridIcon)))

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
                connectors: connectorsInfo,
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
          const menuBot = botMenu ? stored.find(bot => bot.id === botMenu.botId) : null
          const menuIcon = (d) => h('svg', { viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true },
            h('path', { d, stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round' }))
          const menuItem = (key, label, icon, onPick, extra) => h('button', {
            key,
            type: 'button',
            className: 'bm-ctx-item',
            role: 'menuitem',
            ...(extra || {}),
            onClick: (event) => { event.stopPropagation(); onPick() },
          }, icon, h('span', null, label))
          const closeBotMenu = () => { setBotMenu(null); setGroupFly(false); setDeleteArmed(false); setSectionDraft('') }
          const botMenuNode = menuBot ? (() => {
            const width = 208
            const left = Math.max(8, Math.min(botMenu.x, (window.innerWidth || 800) - width - 8))
            const top = Math.max(8, Math.min(botMenu.y, (window.innerHeight || 600) - 300))
            const flyLeft = left + width + 168 > (window.innerWidth || 800)
            const conversationId = menuBot.sessionId || menuBot.id
            const moveTo = (sectionId) => { void updateBot(menuBot, { sectionId }).then(closeBotMenu).catch(error => setMenuNote(String(error && error.message || error))) }
            const createSection = () => {
              const name = sectionDraft.trim()
              if (name === '') return
              void hostCommand('section.save', { name, nameZh: name })
                .then(section => updateBot(menuBot, { sectionId: section.id }))
                .then(closeBotMenu)
                .catch(error => setMenuNote(String(error && error.message || error)))
            }
            return h('div', {
              className: 'bm-ctx',
              role: 'menu',
              'aria-label': t('pane.menu'),
              style: { left: `${left}px`, top: `${top}px` },
              onClick: (event) => event.stopPropagation(),
              onContextMenu: (event) => { event.preventDefault(); event.stopPropagation() },
            },
              menuItem('pin', t(menuBot.pinned || menuBot.builtin === 'chief' ? 'pane.unpin' : 'pane.pin'),
                menuIcon('M12 17v5M8 3h8l-1 7 3 3H6l3-3-1-7z'),
                () => {
                  if (menuBot.builtin === 'chief') { closeBotMenu(); return }
                  void updateBot(menuBot, { pinned: !menuBot.pinned }).then(closeBotMenu).catch(error => setMenuNote(String(error && error.message || error)))
                }),
              h('div', {
                className: 'bm-ctx-wrap',
                onMouseEnter: () => setGroupFly(true),
              },
                menuItem('group', t('pane.moveGroup'), menuIcon('M3 7h6l2 2h10v10H3V7zM16 12v4M14 14h4'), () => setGroupFly(true), { 'data-open': groupFly ? 'true' : undefined }),
                groupFly ? h('div', { className: 'bm-ctx bm-ctx-fly', 'data-side': flyLeft ? 'left' : undefined },
                  menuItem('sec-general', t('pane.general'), null, () => moveTo('general')),
                  sections.filter(section => section.id !== 'general').map(section => menuItem(
                    `sec-${section.id}`,
                    activeLang === 'zh' ? (section.nameZh || section.name) : (section.name || section.nameZh),
                    null,
                    () => moveTo(section.id),
                  )),
                  h('div', { className: 'bm-ctx-sep' }),
                  h('input', {
                    className: 'bm-ctx-name',
                    value: sectionDraft,
                    placeholder: t('pane.sectionName'),
                    'aria-label': t('pane.sectionName'),
                    onClick: (event) => event.stopPropagation(),
                    onChange: (event) => setSectionDraft(event.target.value),
                    onKeyDown: (event) => { if (event.key === 'Enter') { event.preventDefault(); createSection() } },
                  }),
                  menuItem('sec-new', t('pane.newSection'), null, createSection),
                ) : null),
              menuItem('unread', t(menuBot.unread ? 'pane.markRead' : 'pane.markUnread'),
                menuIcon('M6 9a6 6 0 1 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9M10 21h4'),
                () => { void updateBot(menuBot, { unread: !menuBot.unread }).then(closeBotMenu).catch(error => setMenuNote(String(error && error.message || error))) }),
              menuItem('window', t('pane.newWindow'), menuIcon('M8 8h11v11H8zM5 16V5h11'),
                () => {
                  if (menuBot.unread) void updateBot(menuBot, { unread: false }).catch(() => undefined)
                  openPage({ kind: 'bot', refId: menuBot.id, chatId: 'primary', nonce: `${Date.now()}` })
                  closeBotMenu()
                }),
              h('div', { className: 'bm-ctx-sep' }),
              menuItem('copy', t('pane.copyId'), menuIcon('M8 8h11v11H8zM5 16V5h11'),
                () => {
                  const done = () => { setMenuNote(t('pane.copiedId')); window.setTimeout(closeBotMenu, 700) }
                  if (navigator.clipboard && navigator.clipboard.writeText) void navigator.clipboard.writeText(conversationId).then(done).catch(() => setMenuNote(t('remote.copyFailed')))
                  else setMenuNote(t('remote.copyFailed'))
                }),
              h('div', { className: 'bm-ctx-sep' }),
              menuItem('hide', t(menuBot.hidden ? 'pane.unhide' : 'pane.hide'),
                menuIcon('M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM4 4l16 16'),
                () => { void updateBot(menuBot, { hidden: !menuBot.hidden }).then(closeBotMenu).catch(error => setMenuNote(String(error && error.message || error))) }),
              menuItem('delete', deleteArmed ? t('pane.deleteConfirm') : t('card.delete'),
                menuIcon('M5 7h14M10 7V5h4v2M8 7l1 12h6l1-12'),
                () => {
                  if (!deleteArmed) { setDeleteArmed(true); return }
                  void deleteBot(menuBot).then(() => {
                    if (activeTab && activeTab.kind === 'bot' && activeTab.refId === menuBot.id) setSelection(null)
                    closeBotMenu()
                  }).catch(error => setMenuNote(String(error && error.message || error)))
                },
                { 'data-danger': 'true' }),
              menuNote ? h('div', { className: 'bm-ctx-note' }, menuNote) : null)
          })() : null
          const menuGroup = groupMenu ? groups.find(group => group.id === groupMenu.groupId) : null
          const closeGroupMenu = () => { setGroupMenu(null); setDeleteArmed(false) }
          const saveGroupFlags = (draft) => hostCommand('room.save', { roomId: menuGroup.id, draft })
          const groupMenuNode = menuGroup ? (() => {
            const width = 208
            const left = Math.max(8, Math.min(groupMenu.x, (window.innerWidth || 800) - width - 8))
            const top = Math.max(8, Math.min(groupMenu.y, (window.innerHeight || 600) - 280))
            return h('div', {
              className: 'bm-ctx',
              role: 'menu',
              'aria-label': t('pane.groupMenu'),
              style: { left: `${left}px`, top: `${top}px` },
              onClick: (event) => event.stopPropagation(),
              onContextMenu: (event) => { event.preventDefault(); event.stopPropagation() },
            },
              menuItem('pin', t(menuGroup.pinned ? 'pane.unpin' : 'pane.pin'),
                menuIcon('M12 17v5M8 3h8l-1 7 3 3H6l3-3-1-7z'),
                () => { void saveGroupFlags({ pinned: !menuGroup.pinned }).then(closeGroupMenu).catch(error => setMenuNote(String(error && error.message || error))) }),
              menuItem('settings', t('pane.groupSettings'),
                menuIcon('M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM4 12h2M18 12h2M12 4v2M12 18v2'),
                () => { setForm({ mode: 'groupEdit', group: menuGroup }); closeGroupMenu() }),
              menuItem('unread', t(menuGroup.unread ? 'pane.markRead' : 'pane.markUnread'),
                menuIcon('M6 9a6 6 0 1 1 12 0c0 7 3 7 3 9H3c0-2 3-2 3-9M10 21h4'),
                () => { void saveGroupFlags({ unread: !menuGroup.unread }).then(closeGroupMenu).catch(error => setMenuNote(String(error && error.message || error))) }),
              menuItem('window', t('pane.newWindow'), menuIcon('M8 8h11v11H8zM5 16V5h11'),
                () => {
                  if (menuGroup.unread) void saveGroupFlags({ unread: false }).catch(() => undefined)
                  openPage({ kind: 'group', refId: menuGroup.id, nonce: `${Date.now()}` })
                  closeGroupMenu()
                }),
              h('div', { className: 'bm-ctx-sep' }),
              menuItem('copy', t('pane.copyId'), menuIcon('M8 8h11v11H8zM5 16V5h11'),
                () => {
                  const done = () => { setMenuNote(t('pane.copiedId')); window.setTimeout(closeGroupMenu, 700) }
                  if (navigator.clipboard && navigator.clipboard.writeText) void navigator.clipboard.writeText(menuGroup.id).then(done).catch(() => setMenuNote(t('remote.copyFailed')))
                  else setMenuNote(t('remote.copyFailed'))
                }),
              h('div', { className: 'bm-ctx-sep' }),
              menuItem('hide', t(menuGroup.hidden ? 'pane.unhide' : 'pane.hide'),
                menuIcon('M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM4 4l16 16'),
                () => { void saveGroupFlags({ hidden: !menuGroup.hidden }).then(closeGroupMenu).catch(error => setMenuNote(String(error && error.message || error))) }),
              menuItem('delete', deleteArmed ? t('pane.groupDeleteConfirm') : t('group.delete'),
                menuIcon('M5 7h14M10 7V5h4v2M8 7l1 12h6l1-12'),
                () => {
                  if (!deleteArmed) { setDeleteArmed(true); return }
                  void hostCommand('room.delete', { roomId: menuGroup.id }).then(() => {
                    if (activeTab && activeTab.kind === 'group' && activeTab.refId === menuGroup.id) setSelection(null)
                    closeGroupMenu()
                  }).catch(error => setMenuNote(String(error && error.message || error)))
                },
                { 'data-danger': 'true' }),
              menuNote ? h('div', { className: 'bm-ctx-note' }, menuNote) : null)
          })() : null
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
            botMenuNode,
            groupMenuNode,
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
            className: 'bm-foot-toggle bm-bot-trigger',
            'data-active': active,
            'data-wide': props.wide !== false,
            title: t(active ? 'mode.toHarness' : 'mode.toBots'),
            onClick: () => { if (active) toHarness(); else toBots() },
          },
            h(PanelIcon, { size: 15 }),
            props.wide === false ? null : h('span', null, t(active ? 'foot.back' : 'mode.bot')))
        }


