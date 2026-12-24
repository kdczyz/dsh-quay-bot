        function HostScreenIcon({ size = 15 }) {
          return h('svg', {
            width: size, height: size, viewBox: '0 0 16 16', 'aria-hidden': 'true',
            fill: 'none', stroke: 'currentColor', strokeWidth: 1.35, strokeLinecap: 'round', strokeLinejoin: 'round',
          },
            h('rect', { x: 1.8, y: 2.5, width: 12.4, height: 8.6, rx: 1.4 }),
            h('path', { d: 'M5.5 13.5h5M8 11.1v2.4' }))
        }

        async function probeHostScreenWebCodecs() {
          const fallback = ['h264_sw', 'vp8_sw']
          if (typeof window.VideoDecoder !== 'function' || typeof window.VideoDecoder.isConfigSupported !== 'function') {
            return fallback
          }
          const checks = [
            ['h265_hw', { codec: 'hvc1.1.6.L93.B0', hardwareAcceleration: 'prefer-hardware' }],
            ['h264_hw', { codec: 'avc1.42E01F', hardwareAcceleration: 'prefer-hardware' }],
            ['vp9_hw', { codec: 'vp09.00.10.08', hardwareAcceleration: 'prefer-hardware' }],
            ['vp8_hw', { codec: 'vp8', hardwareAcceleration: 'prefer-hardware' }],
            ['h264_sw', { codec: 'avc1.42E01F', hardwareAcceleration: 'prefer-software' }],
            ['vp8_sw', { codec: 'vp8', hardwareAcceleration: 'prefer-software' }],
            ['vp9_sw', { codec: 'vp09.00.10.08', hardwareAcceleration: 'prefer-software' }],
            ['h265_sw', { codec: 'hvc1.1.6.L93.B0', hardwareAcceleration: 'prefer-software' }],
          ]
          const out = []
          for (const [profile, cfg] of checks) {
            try {
              const res = await window.VideoDecoder.isConfigSupported(cfg)
              if (res && res.supported) out.push(profile)
            } catch (_err) {}
          }
          return out.length ? out : fallback
        }

        function webCodecsConfigForCodec(codecName, width, height) {
          const w = Math.max(2, Number(width) || 1280)
          const h = Math.max(2, Number(height) || 720)
          if (codecName === 'h265') return { codec: 'hvc1.1.6.L93.B0', codedWidth: w, codedHeight: h, optimizeForLatency: true }
          if (codecName === 'vp9') return { codec: 'vp09.00.10.08', codedWidth: w, codedHeight: h, optimizeForLatency: true }
          if (codecName === 'vp8') return { codec: 'vp8', codedWidth: w, codedHeight: h, optimizeForLatency: true }
          return { codec: 'avc1.42E01F', codedWidth: w, codedHeight: h, optimizeForLatency: true }
        }

        const HOST_SCREEN_CSS = `
          .bm-hs-backdrop { position: fixed; inset: 0; z-index: 9999; background: rgba(7, 9, 14, 0.84); backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center; padding: 16px; }
          .bm-hs-dialog { width: min(1140px, 96vw); height: min(88vh, 820px); background: #0d1017; border: 1px solid rgba(255,255,255,0.12); border-radius: 16px; display: flex; flex-direction: column; overflow: hidden; color: #f3f5f8; box-shadow: 0 24px 60px rgba(0,0,0,0.55); }
          .bm-hs-head { display: flex; align-items: center; gap: 10px; padding: 10px 14px; background: rgba(255,255,255,0.03); border-bottom: 1px solid rgba(255,255,255,0.08); flex-wrap: wrap; }
          .bm-hs-pill { font-size: 11px; padding: 3px 9px; border-radius: 999px; background: rgba(59,130,246,0.16); color: #93c5fd; border: 1px solid rgba(59,130,246,0.28); }
          .bm-hs-btn { font-size: 12px; padding: 5px 11px; border-radius: 999px; border: 1px solid rgba(255,255,255,0.14); background: rgba(255,255,255,0.07); color: #f3f5f8; cursor: pointer; }
          .bm-hs-btn[data-active="true"] { background: #2563eb; border-color: #3b82f6; color: #fff; }
          .bm-hs-btn[data-danger="true"] { background: rgba(239,68,68,0.18); border-color: rgba(239,68,68,0.45); color: #fca5a5; }
          .bm-hs-stage { position: relative; flex: 1; min-height: 0; background: #05070b; display: flex; align-items: center; justify-content: center; overflow: hidden; touch-action: none; }
          .bm-hs-canvas-wrap { position: relative; max-width: 100%; max-height: 100%; aspect-ratio: 16 / 9; }
          .bm-hs-canvas { width: 100%; height: 100%; display: block; object-fit: contain; }
          .bm-hs-overlay { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
          .bm-hs-empty { text-align: center; max-width: 460px; padding: 24px; color: #9ca3af; font-size: 13px; line-height: 1.6; }
        `

        function HostScreenDialog({ onClose }) {
          const [hsState, setHsState] = useState(null)
          const [error, setError] = useState('')
          const [codecLabel, setCodecLabel] = useState('待协商')
          const [takenOver, setTakenOver] = useState(false)
          const [holderLabel, setHolderLabel] = useState('')
          const [inputMode, setInputMode] = useState(() => {
            try { return window.localStorage.getItem('dsh_hostscreen_input_mode') || 'touch' } catch { return 'touch' }
          })
          const [needsKeyframe, setNeedsKeyframe] = useState(false)
          const needsKeyframeRef = useRef(false)
          const [conflictHolder, setConflictHolder] = useState(null)
          const [hud, setHud] = useState({ rtt: 0, latency: 0 })
          const clockRef = useRef({ offset: 0, rtt: 0, synced: false })
          const pingTimerRef = useRef(null)

          const videoCanvasRef = useRef(null)
          const overlayCanvasRef = useRef(null)
          const wsRef = useRef(null)
          const decoderRef = useRef(null)
          const activeCodecRef = useRef('')
          const cursorRef = useRef({ x: 0.5, y: 0.5, visible: true, shapes: new Map(), currentId: null })
          const pointerDragRef = useRef({ active: false, lastX: 0, lastY: 0, moved: false })
          const clientIdRef = useRef(`web_${newId()}`)

          const refreshState = async () => {
            try {
              const res = await fetch(botmodeApi('host-screen/state'), { credentials: 'include', cache: 'no-store' })
              const data = await res.json()
              setHsState(data)
              setTakenOver(Boolean(data?.holder?.clientId && data.holder.clientId === clientIdRef.current))
              setHolderLabel(data?.holder?.label || '')
            } catch (err) {
              setError(err?.message || String(err))
            }
          }

          const toggleHostScreenEnabled = async (enable) => {
            try {
              setError('')
              const res = await fetch(botmodeApi('host-screen/config'), {
                method: 'PUT',
                credentials: 'include',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ enabled: enable }),
              })
              const data = await res.json()
              if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`)
              setHsState(data)
            } catch (err) {
              setError(err?.message || String(err))
            }
          }

          const drawCursorOverlay = () => {
            const ov = overlayCanvasRef.current
            if (!ov) return
            const ctx = ov.getContext('2d')
            if (!ctx) return
            ctx.clearRect(0, 0, ov.width, ov.height)
            const cur = cursorRef.current
            if (!cur.visible) return
            const px = Math.round(cur.x * ov.width)
            const py = Math.round(cur.y * ov.height)
            const shape = cur.currentId ? cur.shapes.get(cur.currentId) : null
            if (shape && shape.bitmap) {
              ctx.drawImage(shape.bitmap, px - shape.hx, py - shape.hy)
            } else {
              ctx.save()
              ctx.beginPath()
              ctx.moveTo(px, py)
              ctx.lineTo(px + 13, py + 10)
              ctx.lineTo(px + 7, py + 11)
              ctx.lineTo(px + 10, py + 17)
              ctx.lineTo(px + 7, py + 18)
              ctx.lineTo(px + 4, py + 12)
              ctx.lineTo(px, py + 15)
              ctx.closePath()
              ctx.fillStyle = '#ffffff'
              ctx.fill()
              ctx.lineWidth = 1.4
              ctx.strokeStyle = '#0f172a'
              ctx.stroke()
              ctx.restore()
            }
          }

          const resetDecoder = (codecName, width, height) => {
            if (decoderRef.current) {
              try { decoderRef.current.close() } catch {}
              decoderRef.current = null
            }
            if (typeof window.VideoDecoder !== 'function') {
              setError('当前浏览器不支持 WebCodecs VideoDecoder，请使用 Chrome/Edge 或 Android public-bot')
              return
            }
            const dec = new window.VideoDecoder({
              output: (frame) => {
                const cv = videoCanvasRef.current
                const ov = overlayCanvasRef.current
                if (cv) {
                  if (cv.width !== frame.displayWidth || cv.height !== frame.displayHeight) {
                    cv.width = frame.displayWidth
                    cv.height = frame.displayHeight
                    if (ov) { ov.width = frame.displayWidth; ov.height = frame.displayHeight }
                  }
                  const ctx = cv.getContext('2d')
                  if (ctx) ctx.drawImage(frame, 0, 0)
                  drawCursorOverlay()
                }
                frame.close()
              },
              error: () => {
                needsKeyframeRef.current = true
                setNeedsKeyframe(true)
                try {
                  wsRef.current?.send(JSON.stringify({
                    type: 'decode_error',
                    codec: activeCodecRef.current || codecName,
                    unsupported: false,
                  }))
                } catch {}
              },
            })
            dec.configure(webCodecsConfigForCodec(codecName, width, height))
            decoderRef.current = dec
            needsKeyframeRef.current = true
            setNeedsKeyframe(true)
          }

          useEffect(() => {
            void refreshState()
          }, [])

          useEffect(() => {
            if (!hsState?.enabled) return undefined
            let disposed = false
            const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
            const wsUrl = `${proto}//${window.location.host}${botmodeApi(`host-screen/ws?clientId=${encodeURIComponent(clientIdRef.current)}&label=Web`)}`
            const ws = new window.WebSocket(wsUrl)
            ws.binaryType = 'arraybuffer'
            wsRef.current = ws

            const sendPing = () => {
              if (disposed || ws.readyState !== 1) return
              try { ws.send(JSON.stringify({ type: 'ping', t: Date.now() })) } catch (_e) {}
            }
            ws.onopen = async () => {
              const caps = await probeHostScreenWebCodecs()
              if (disposed) return
              ws.send(JSON.stringify({ type: 'hello', codecs: caps }))
              sendPing()
              pingTimerRef.current = window.setInterval(() => {
                sendPing()
                const dec = decoderRef.current
                try {
                  ws.send(JSON.stringify({
                    type: 'ack_stats',
                    rttMs: clockRef.current.rtt || 0,
                    decodeQueue: dec && typeof dec.decodeQueueSize === 'number' ? dec.decodeQueueSize : 0,
                  }))
                } catch (_e) {}
              }, 1000)
            }

            ws.onmessage = async (event) => {
              if (disposed || !(event.data instanceof ArrayBuffer)) return
              const view = new DataView(event.data)
              if (event.data.byteLength < 16) return
              if (view.getUint8(0) !== 0x44 || view.getUint8(1) !== 0x53 || view.getUint8(2) !== 0x48 || view.getUint8(3) !== 0x56) return
              const msgType = view.getUint8(5)
              const payloadLen = view.getUint32(12, true)
              if (event.data.byteLength < 16 + payloadLen) return
              const payload = new Uint8Array(event.data, 16, payloadLen)

              if (msgType === 0x10) {
                let msg = null
                try { msg = JSON.parse(new TextDecoder().decode(payload)) } catch {}
                if (!msg) return
                if (msg.type === 'pong') {
                  const t0 = Number(msg.t)
                  const serverTs = Number(msg.ts)
                  if (Number.isFinite(t0) && Number.isFinite(serverTs)) {
                    const t3 = Date.now()
                    const rtt = Math.max(0, t3 - t0)
                    clockRef.current = { rtt, offset: serverTs - (t0 + rtt / 2), synced: true }
                    setHud({ rtt, latency: Math.max(0, Math.round(rtt / 2)) })
                  }
                } else if (msg.type === 'codec_switch') {
                  activeCodecRef.current = msg.profile || msg.codec || ''
                  setCodecLabel(`${String(msg.codec || '').toUpperCase()} ${msg.hw ? 'HW' : 'SW'}`)
                  resetDecoder(msg.codec, msg.width, msg.height)
                } else if (msg.type === 'takeover_state') {
                  const mine = Boolean(msg.holder?.clientId && msg.holder.clientId === clientIdRef.current)
                  setTakenOver(mine)
                  setHolderLabel(msg.holder?.label || '')
                  if (mine) setConflictHolder(null)
                } else if (msg.type === 'takeover_denied') {
                  setConflictHolder(msg.holder || { label: '其他端' })
                } else if (msg.type === 'capture_error') {
                  setError(msg.message || '屏幕采集失败')
                }
              } else if (msgType === 0x03 && payloadLen >= 13) {
                const pv = new DataView(payload.buffer, payload.byteOffset, payloadLen)
                cursorRef.current.x = pv.getFloat32(0, true)
                cursorRef.current.y = pv.getFloat32(4, true)
                cursorRef.current.visible = pv.getUint8(12) !== 0
                drawCursorOverlay()
              } else if (msgType === 0x02 && payloadLen >= 20) {
                const sv = new DataView(payload.buffer, payload.byteOffset, payloadLen)
                const cid = `${sv.getUint32(0, true)}_${sv.getUint32(4, true)}`
                const w = sv.getUint16(8, true)
                const h = sv.getUint16(10, true)
                const hx = sv.getInt16(12, true)
                const hy = sv.getInt16(14, true)
                const rgba = new Uint8ClampedArray(payload.buffer, payload.byteOffset + 20, w * h * 4)
                try {
                  const imgData = new ImageData(rgba, w, h)
                  const bmp = await createImageBitmap(imgData)
                  cursorRef.current.shapes.set(cid, { bitmap: bmp, hx, hy })
                  cursorRef.current.currentId = cid
                  drawCursorOverlay()
                } catch {}
              } else if (msgType === 0x01 && payloadLen > 8) {
                setError('')
                const dec = decoderRef.current
                if (!dec || dec.state !== 'configured') return
                const flags = payload[1]
                const isKey = (flags & 1) !== 0
                if (needsKeyframeRef.current && !isKey) return
                if (!isKey && typeof dec.decodeQueueSize === 'number' && dec.decodeQueueSize > 2) {
                  needsKeyframeRef.current = true
                  setNeedsKeyframe(true)
                  try { ws.send(JSON.stringify({ type: 'request_keyframe' })) } catch (_e) {}
                  return
                }
                if (isKey) {
                  needsKeyframeRef.current = false
                  setNeedsKeyframe(false)
                }
                const ptsMs = new DataView(payload.buffer, payload.byteOffset, 8).getUint32(4, true)
                const chunkData = payload.subarray(8)
                const recvAt = Date.now()
                try {
                  dec.decode(new window.EncodedVideoChunk({
                    type: isKey ? 'key' : 'delta',
                    timestamp: ptsMs * 1000,
                    data: chunkData,
                  }))
                  const clock = clockRef.current
                  if (clock.synced) {
                    setHud({ rtt: clock.rtt, latency: Math.max(0, Math.round(clock.rtt / 2)) })
                  }
                } catch {
                  needsKeyframeRef.current = true
                  setNeedsKeyframe(true)
                  ws.send(JSON.stringify({ type: 'request_keyframe' }))
                }
              }
            }

            ws.onclose = () => {
              if (!disposed) setCodecLabel('已断开')
            }

            return () => {
              disposed = true
              if (pingTimerRef.current) {
                window.clearInterval(pingTimerRef.current)
                pingTimerRef.current = null
              }
              try { ws.close(1000, 'dialog closed') } catch {}
              if (decoderRef.current) {
                try { decoderRef.current.close() } catch {}
                decoderRef.current = null
              }
            }
          }, [hsState?.enabled])

          const sendInput = (input) => {
            if (!takenOver || !wsRef.current || wsRef.current.readyState !== 1) return
            wsRef.current.send(JSON.stringify({ type: 'input', ...input }))
          }

          const toggleTakeover = (force = false) => {
            if (!wsRef.current || wsRef.current.readyState !== 1) return
            if (takenOver) {
              wsRef.current.send(JSON.stringify({ type: 'release' }))
            } else {
              wsRef.current.send(JSON.stringify({ type: 'takeover', label: 'Web', force }))
            }
          }

          const normCoordsFromEvent = (e) => {
            const cv = videoCanvasRef.current
            if (!cv) return { x: 0.5, y: 0.5 }
            const rect = cv.getBoundingClientRect()
            return {
              x: Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width))),
              y: Math.max(0, Math.min(1, (e.clientY - rect.top) / Math.max(1, rect.height))),
            }
          }

          const switchInputMode = (m) => {
            setInputMode(m)
            try { window.localStorage.setItem('dsh_hostscreen_input_mode', m) } catch {}
          }

          const isLocalHost = window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost'

          const modal = h('div', {
            className: 'bm-hs-backdrop',
            onClick: (e) => { if (e.target === e.currentTarget) onClose() },
          },
            h('div', { className: 'bm-hs-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': '物理主屏幕' },
              h('div', { className: 'bm-hs-head' },
                h(HostScreenIcon, { size: 16 }),
                h('strong', { style: { fontSize: '13.5px' } }, '物理主屏幕'),
                h('span', { className: 'bm-hs-pill' }, codecLabel),
                h('span', { className: 'bm-hs-pill' }, hud.rtt ? `RTT ${hud.rtt}ms` : 'RTT —'),
                h('span', { className: 'bm-hs-pill' }, hud.latency ? `延迟 ${hud.latency}ms` : '延迟 —'),
                holderLabel ? h('span', { className: 'bm-hs-pill' }, takenOver ? '已接管' : `${holderLabel} 接管中`) : null,
                h('div', { style: { marginLeft: 'auto', display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
                  h('button', {
                    type: 'button',
                    className: 'bm-hs-btn',
                    'data-active': inputMode === 'touch' ? 'true' : 'false',
                    onClick: () => switchInputMode('touch'),
                  }, '触控'),
                  h('button', {
                    type: 'button',
                    className: 'bm-hs-btn',
                    'data-active': inputMode === 'pointer' ? 'true' : 'false',
                    onClick: () => switchInputMode('pointer'),
                  }, '虚拟指针'),
                  h('button', {
                    type: 'button',
                    className: 'bm-hs-btn',
                    'data-active': takenOver ? 'true' : 'false',
                    disabled: !hsState?.enabled,
                    onClick: () => toggleTakeover(false),
                  }, takenOver ? '交还控制' : '接管'),
                  hsState?.enabled
                    ? h('button', { type: 'button', className: 'bm-hs-btn', 'data-danger': 'true', onClick: () => void toggleHostScreenEnabled(false) }, '关闭屏幕')
                    : null,
                  h('button', { type: 'button', className: 'bm-hs-btn', onClick: onClose }, '关闭'))),

              conflictHolder
                ? h('div', { style: { padding: '8px 14px', background: 'rgba(245,158,11,0.16)', borderBottom: '1px solid rgba(245,158,11,0.35)', fontSize: '12px', display: 'flex', alignItems: 'center', gap: '10px' } },
                  h('span', null, `当前由「${conflictHolder.label || '其他终端'}」接管中，是否强制抢占控制权？`),
                  h('button', { type: 'button', className: 'bm-hs-btn', 'data-active': 'true', onClick: () => toggleTakeover(true) }, '强制接管'))
                : null,

              h('div', {
                className: 'bm-hs-stage',
                tabIndex: 0,
                onKeyDown: (e) => {
                  if (!takenOver) return
                  if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
                    sendInput({ kind: 'type', text: e.key })
                  } else {
                    const mods = []
                    if (e.ctrlKey) mods.push('ctrl')
                    if (e.shiftKey) mods.push('shift')
                    if (e.altKey) mods.push('alt')
                    mods.push(e.key)
                    sendInput({ kind: 'key', combo: mods.join('+') })
                  }
                  e.preventDefault()
                },
              },
                !hsState?.enabled
                  ? h('div', { className: 'bm-hs-empty' },
                    h('div', { style: { fontSize: '15px', color: '#f3f5f8', marginBottom: '8px' } }, '物理主屏幕共享未开启'),
                    h('div', null, '点击下方按钮即可远程开启物理主屏幕传输与接管。'),
                    h('button', {
                      type: 'button',
                      className: 'bm-hs-btn',
                      'data-active': 'true',
                      style: { marginTop: '14px' },
                      onClick: () => void toggleHostScreenEnabled(true),
                    }, '开启物理主屏幕'),
                    error ? h('div', { style: { color: '#fca5a5', marginTop: '10px' } }, error) : null)
                  : h('div', {
                    className: 'bm-hs-canvas-wrap',
                    onPointerDown: (e) => {
                      if (!takenOver) return
                      if (inputMode === 'pointer') {
                        pointerDragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY, moved: false }
                      } else {
                        const pt = normCoordsFromEvent(e)
                        sendInput({ kind: 'down', x: pt.x, y: pt.y, button: e.button === 2 ? 3 : 1 })
                      }
                    },
                    onPointerMove: (e) => {
                      if (!takenOver) return
                      if (inputMode === 'pointer') {
                        if (!pointerDragRef.current.active) return
                        const dx = e.clientX - pointerDragRef.current.lastX
                        const dy = e.clientY - pointerDragRef.current.lastY
                        pointerDragRef.current.lastX = e.clientX
                        pointerDragRef.current.lastY = e.clientY
                        if (Math.abs(dx) + Math.abs(dy) > 1) pointerDragRef.current.moved = true
                        const cv = videoCanvasRef.current
                        const w = cv ? Math.max(1, cv.clientWidth) : 1280
                        const hpx = cv ? Math.max(1, cv.clientHeight) : 720
                        cursorRef.current.x = Math.max(0, Math.min(1, cursorRef.current.x + (dx * 0.5) / w))
                        cursorRef.current.y = Math.max(0, Math.min(1, cursorRef.current.y + (dy * 0.5) / hpx))
                        drawCursorOverlay()
                        sendInput({ kind: 'move', x: cursorRef.current.x, y: cursorRef.current.y })
                      } else {
                        const pt = normCoordsFromEvent(e)
                        sendInput({ kind: 'move', x: pt.x, y: pt.y })
                      }
                    },
                    onPointerUp: (e) => {
                      if (!takenOver) return
                      if (inputMode === 'pointer') {
                        const moved = pointerDragRef.current.moved
                        pointerDragRef.current.active = false
                        if (!moved) {
                          sendInput({ kind: 'click', x: cursorRef.current.x, y: cursorRef.current.y, button: e.button === 2 ? 3 : 1 })
                        }
                      } else {
                        const pt = normCoordsFromEvent(e)
                        sendInput({ kind: 'up', x: pt.x, y: pt.y, button: e.button === 2 ? 3 : 1 })
                      }
                    },
                    onWheel: (e) => {
                      if (!takenOver) return
                      sendInput({ kind: 'wheel', x: cursorRef.current.x, y: cursorRef.current.y, deltaY: Math.sign(e.deltaY) })
                    },
                    onContextMenu: (e) => e.preventDefault(),
                  },
                    h('canvas', { ref: videoCanvasRef, className: 'bm-hs-canvas' }),
                    h('canvas', { ref: overlayCanvasRef, className: 'bm-hs-overlay' })))))

          return typeof ReactDOM?.createPortal === 'function' && document?.body
            ? ReactDOM.createPortal(h(React.Fragment, null, h('style', null, HOST_SCREEN_CSS), modal), document.body)
            : modal
        }

        function HostScreenFooterButton(props) {
          const [open, setOpen] = useState(false)
          const label = (typeof locale.getLocale === 'function'
            ? (String((locale.getLocale() || {}).active || '').startsWith('zh') ? '主屏幕' : 'Host Screen')
            : 'Host Screen')
          return h('div', { style: { display: 'contents' } },
            h('button', {
              type: 'button',
              className: 'bm-foot-toggle bm-hostscreen-trigger',
              'data-wide': props.wide !== false,
              title: label,
              onClick: () => setOpen(true),
            },
              h(HostScreenIcon, { size: 15 }),
              props.wide === false ? null : h('span', null, label)),
            open ? h(HostScreenDialog, { onClose: () => setOpen(false) }) : null)
        }
