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
          const [hostScreenState, setHostScreenState] = useState(null)
          const [hostScreenModalOpen, setHostScreenModalOpen] = useState(false)
          const toastTimer = useRef(null)

          const refreshHostScreenSummary = async () => {
            try {
              const res = await fetch(botmodeApi('host-screen/state'), { credentials: 'include', cache: 'no-store' })
              if (res.ok) setHostScreenState(await res.json())
            } catch {}
          }
          const toggleRemoteHostScreen = async (enable) => {
            try {
              setBusy(enable ? '正在开启物理主屏幕…' : '正在关闭物理主屏幕…')
              const res = await fetch(botmodeApi('host-screen/config'), {
                method: 'PUT',
                credentials: 'include',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ enabled: enable }),
              })
              const next = await res.json().catch(() => null)
              if (!res.ok) throw new Error(next?.error || `HTTP ${res.status}`)
              setHostScreenState(next)
              flash(enable ? '已开启物理主屏幕' : '已关闭物理主屏幕')
            } catch (err) {
              setError(err?.message || String(err))
            } finally {
              setBusy('')
            }
          }
          useEffect(() => { void refreshHostScreenSummary() }, [])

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
                hostScreenState
                  ? h('div', {
                    style: {
                      marginTop: '10px', padding: '10px 12px', borderRadius: '10px',
                      border: '1px solid rgba(255,255,255,0.08)', background: 'rgba(255,255,255,0.03)',
                      display: 'flex', alignItems: 'center', gap: '10px', fontSize: '12px',
                    },
                  },
                    h(HostScreenIcon, { size: 14 }),
                    h('span', null, `物理主屏幕: ${hostScreenState.enabled ? (hostScreenState.stream?.activeCodec || '已开启') : '已关闭'}`),
                    h('button', {
                      type: 'button',
                      role: 'switch',
                      'aria-checked': hostScreenState.enabled ? 'true' : 'false',
                      className: 'bm-remote-switch',
                      'data-checked': hostScreenState.enabled ? 'true' : 'false',
                      disabled: Boolean(busy),
                      style: { marginLeft: 'auto' },
                      onClick: () => { void toggleRemoteHostScreen(!hostScreenState.enabled) },
                    }, h('span', { className: 'bm-remote-switch-thumb' })),
                    h('button', {
                      type: 'button',
                      className: 'bm-remote-btn',
                      style: { padding: '4px 10px', fontSize: '11.5px' },
                      onClick: () => setHostScreenModalOpen(true),
                    }, '打开主屏幕'))
                  : null,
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
            ? ReactDOM.createPortal(
              h(React.Fragment, null,
                h('style', null, REMOTE_CSS),
                dialog,
                hostScreenModalOpen ? h(HostScreenDialog, { onClose: () => { setHostScreenModalOpen(false); void refreshHostScreenSummary() } }) : null),
              document.body)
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
          id: 'botmode.host-screen',
          order: 12,
          label: () => (typeof locale.getLocale === 'function'
            ? (String((locale.getLocale() || {}).active || '').startsWith('zh') ? '主屏幕' : 'Host Screen')
            : 'Host Screen'),
          locale: NS,
        }, HostScreenFooterButton))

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
