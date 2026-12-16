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

