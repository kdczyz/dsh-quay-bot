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
          const [hud, setHud] = useState({ fps: 0, latency: 0, rtt: 0 })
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
          const clockRef = useRef({ offset: 0, rtt: 0, synced: false })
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
            clockRef.current = { offset: 0, rtt: 0, synced: false }
            setHud({ fps: 0, latency: 0, rtt: 0 })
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
                const clock = clockRef.current
                const lat = clock.synced ? (now - pkt.ts + clock.offset) : (now - pkt.ts)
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
                setHud({ fps, latency, rtt: clockRef.current.rtt || 0 })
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
            let gwPingTimer = null
            let gwActiveUrl = ''
            let fallbackStarted = false
            const applyPong = (pkt) => {
              const t0 = Number(pkt && pkt.t)
              const serverTs = Number(pkt && pkt.ts)
              if (!Number.isFinite(t0) || !Number.isFinite(serverTs)) return
              const t3 = Date.now()
              const rtt = Math.max(0, t3 - t0)
              clockRef.current = {
                rtt,
                offset: serverTs - (t0 + rtt / 2),
                synced: true,
              }
            }
            const sendPing = (ws) => {
              if (!ws || ws.readyState !== 1) return
              try { ws.send(JSON.stringify({ type: 'ping', t: Date.now() })) } catch (_e) { /* ignore */ }
            }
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
                  } else if (pkt && pkt.type === 'pong') {
                    applyPong(pkt)
                  }
                  return
                }
                if (!(data instanceof ArrayBuffer)) return
                firstFrameTimer = clearTimer(firstFrameTimer)
                parse(new Uint8Array(data), onPacket)
              }
              ws.onopen = () => {
                sendPing(ws)
                gwPingTimer = clearTimer(gwPingTimer)
                gwPingTimer = window.setInterval(() => sendPing(ws), 1000)
              }
              ws.onerror = () => {
                if (gwFrameSeen) setErr('画面通道（WS）连接中断，正在重连…')
              }
              ws.onclose = () => {
                firstFrameTimer = clearTimer(firstFrameTimer)
                gwPingTimer = clearTimer(gwPingTimer)
                gwPingTimer = null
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
              gwPingTimer = clearTimer(gwPingTimer)
              gwPingTimer = null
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
              `${t('screen.hudLatency')} `, h('strong', null, hud.latency ? `${hud.latency}ms` : '—'), ` ${t('screen.hudTarget')}`),
            h('span', { className: 'bm-screen-hud-chip', 'data-warn': hud.rtt > 300 ? '1' : '0' },
              `${t('screen.hudRtt')} `, h('strong', null, hud.rtt ? `${hud.rtt}ms` : '—')))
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

