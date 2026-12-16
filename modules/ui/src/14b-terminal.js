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
