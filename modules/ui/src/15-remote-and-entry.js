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

        function GithubIcon({ size = 16 }) {
          return h('svg', {
            width: size, height: size, viewBox: '0 0 16 16', 'aria-hidden': 'true', fill: 'currentColor',
          },
            h('path', {
              d: 'M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z',
            }))
        }

        function RemoteDialog({ onClose }) {
          const t = useT()
          const [data, setData] = useState(null)
          const [busy, setBusy] = useState('')
          const [error, setError] = useState('')
          const [toast, setToast] = useState('')
          const [hubCredentials, setHubCredentials] = useState({ email: '', password: '' })
          const [authMode, setAuthMode] = useState('login')
          const [authCode, setAuthCode] = useState('')
          const [confirmPassword, setConfirmPassword] = useState('')
          const [codeCooldown, setCodeCooldown] = useState(0)
          const [githubFlow, setGithubFlow] = useState(null)
          const [latencyProbe, setLatencyProbe] = useState(null)
          const githubFlowRef = useRef(null)
          githubFlowRef.current = githubFlow
          const toastTimer = useRef(null)

          const flash = (message) => {
            setToast(message)
            if (toastTimer.current) window.clearTimeout(toastTimer.current)
            toastTimer.current = window.setTimeout(() => setToast(''), 2400)
          }

          useEffect(() => () => {
            if (toastTimer.current) window.clearTimeout(toastTimer.current)
            const active = githubFlowRef.current
            if (active && active.flowId) {
              void hostCommand('remote.hubGithubCancel', { flowId: active.flowId }).catch(() => {})
            }
          }, [])

          const syncRemoteError = (next) => {
            if (!next) return
            if (next.healthy) {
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
              syncRemoteError(next)
            } catch (failure) {
              if (!silent) setError(String(failure && failure.message ? failure.message : failure))
            }
          }

          useEffect(() => { void load() }, [])

          // 持久连接启动中自动静默轮询，就绪后停止
          useEffect(() => {
            if (!data || !data.running || data.healthy) return undefined
            const timer = window.setInterval(() => {
              void load({ silent: true })
            }, 2000)
            return () => window.clearInterval(timer)
          }, [data && data.running, data && data.healthy])

          useEffect(() => {
            if (codeCooldown <= 0) return undefined
            const timer = window.setTimeout(() => setCodeCooldown((value) => Math.max(0, value - 1)), 1000)
            return () => window.clearTimeout(timer)
          }, [codeCooldown])

          useEffect(() => {
            const onKey = (event) => { if (event.key === 'Escape') onClose() }
            window.addEventListener('keydown', onKey)
            return () => window.removeEventListener('keydown', onKey)
          }, [onClose])

          const hubAccount = (data && data.hubAccount) || null
          const needsHubLogin = Boolean(data && (data.needsHubLogin || (data.gateway && data.gateway.needsLogin) || !hubAccount))
          const followEnabled = Boolean(data && data.followEnabled !== false)
          const hubAuthUrl = (data && (data.hubAuthUrl || (data.gateway && data.gateway.authUrl))) || 'https://quaybot.cc.cd/auth'
          const statusState = data && data.running
            ? ((data.healthy && hubAccount && !needsHubLogin) ? 'online' : 'starting')
            : 'off'
          const statusText = statusState === 'online'
            ? t('remote.healthy')
            : (statusState === 'starting' ? t('remote.tunnelStarting') : t('remote.stopped'))
          const switchChecked = Boolean(!needsHubLogin && (followEnabled || (data && data.running)))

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

          const authGatewayUrl = (data && data.gateway && data.gateway.gatewayUrl) || undefined

          useEffect(() => {
            if (!githubFlow || !githubFlow.flowId) return undefined
            let stopped = false
            const timer = window.setInterval(async () => {
              if (stopped) return
              try {
                const res = await hostCommand('remote.hubGithubPoll', { flowId: githubFlow.flowId })
                if (stopped) return
                if (!res || res.state === 'pending') return
                if (res.state === 'success') {
                  setGithubFlow(null)
                  const next = res.status || (await hostRequest('remote'))
                  setData(next)
                  syncRemoteError(next)
                  flash('GitHub 登录成功，已绑定本机')
                  return
                }
                setGithubFlow(null)
                if (res.state === 'error' || res.state === 'expired') {
                  setError(String(res.error || 'GitHub 授权失败，请重试'))
                }
              } catch (failure) {
                if (stopped) return
                setGithubFlow(null)
                setError(String(failure && failure.message ? failure.message : failure))
              }
            }, 1200)
            return () => {
              stopped = true
              window.clearInterval(timer)
            }
          }, [githubFlow && githubFlow.flowId])

          const startGithubLogin = async () => {
            if (busy || githubFlow) return
            setError('')
            setBusy('正在启动 GitHub 授权…')
            try {
              const res = await hostCommand('remote.hubGithubStart', {
                gatewayUrl: authGatewayUrl,
                openBrowser: true,
              })
              if (!res || !res.flowId || !res.authUrl) {
                throw new Error('未能生成 GitHub 授权链接，请重试')
              }
              setGithubFlow({ flowId: res.flowId, authUrl: res.authUrl })
              if (res.browserOpened === false) {
                try { window.open(res.authUrl, '_blank', 'noopener,noreferrer') } catch {}
                flash('请点击「重新打开」在浏览器中完成 GitHub 授权')
              } else {
                flash('已在浏览器打开 GitHub 授权页')
              }
            } catch (failure) {
              setError(String(failure && failure.message ? failure.message : failure))
            } finally {
              setBusy('')
            }
          }

          const cancelGithubLogin = async () => {
            const active = githubFlow
            setGithubFlow(null)
            if (active && active.flowId) {
              try { await hostCommand('remote.hubGithubCancel', { flowId: active.flowId }) } catch {}
            }
          }

          const switchAuthMode = (mode) => {
            if (busy) return
            setError('')
            setAuthMode(mode)
            setAuthCode('')
            setConfirmPassword('')
            setHubCredentials((current) => ({ ...current, password: '' }))
          }

          const sendAuthCode = async () => {
            if (busy || codeCooldown > 0) return
            const email = String(hubCredentials.email || '').trim()
            if (!email.includes('@')) { setError('请填写有效的账号邮箱'); return }
            setError('')
            setBusy('正在发送验证码…')
            try {
              await hostCommand('remote.hubSendCode', {
                email,
                purpose: authMode === 'reset' ? 'reset' : 'register',
                gatewayUrl: authGatewayUrl,
              })
              setCodeCooldown(60)
              flash('验证码已发送，请查收邮箱')
            } catch (failure) {
              setError(String(failure && failure.message ? failure.message : failure))
            } finally {
              setBusy('')
            }
          }

          const submitRegister = async () => {
            if (busy) return
            const email = String(hubCredentials.email || '').trim()
            const password = String(hubCredentials.password || '')
            if (!email.includes('@')) { setError('请填写有效的账号邮箱'); return }
            if (!authCode.trim()) { setError('请填写邮箱验证码'); return }
            if (!password) { setError('请填写账号密码'); return }
            if (password !== confirmPassword) { setError('两次输入的密码不一致'); return }
            setError('')
            setBusy('正在注册并绑定本机…')
            try {
              const res = await hostCommand('remote.hubRegister', {
                email,
                code: authCode.trim(),
                password,
                confirmPassword,
                gatewayUrl: authGatewayUrl,
              })
              const next = (res && res.status) || (await hostRequest('remote'))
              setData(next)
              syncRemoteError(next)
              setAuthCode('')
              setConfirmPassword('')
              setHubCredentials({ email, password: '' })
              setAuthMode('login')
              flash('注册成功，已绑定本机')
            } catch (failure) {
              setError(String(failure && failure.message ? failure.message : failure))
            } finally {
              setBusy('')
            }
          }

          const submitReset = async () => {
            if (busy) return
            const email = String(hubCredentials.email || '').trim()
            const password = String(hubCredentials.password || '')
            if (!email.includes('@')) { setError('请填写有效的账号邮箱'); return }
            if (!authCode.trim()) { setError('请填写邮箱验证码'); return }
            if (!password) { setError('请填写新密码'); return }
            if (password !== confirmPassword) { setError('两次输入的新密码不一致'); return }
            setError('')
            setBusy('正在重置密码…')
            try {
              const res = await hostCommand('remote.hubResetPassword', {
                email,
                code: authCode.trim(),
                password,
                confirmPassword,
                gatewayUrl: authGatewayUrl,
              })
              const next = (res && res.status) || (await hostRequest('remote'))
              setData(next)
              syncRemoteError(next)
              setAuthCode('')
              setConfirmPassword('')
              setHubCredentials({ email, password: '' })
              setAuthMode('login')
              flash('密码已重置并绑定本机')
            } catch (failure) {
              setError(String(failure && failure.message ? failure.message : failure))
            } finally {
              setBusy('')
            }
          }

          const toggleFollow = async () => {
            if (busy || !hubAccount) return
            const nextEnabled = !(data && data.running ? true : followEnabled)
            setError('')
            setBusy(nextEnabled ? t('remote.starting') : t('remote.stoppedToast'))
            try {
              const res = await hostCommand('remote.setEnabled', { enabled: nextEnabled })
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

          const restartTunnel = async () => {
            if (busy) return
            setError('')
            setBusy(t('remote.restarting'))
            try {
              const next = await hostCommand('remote.up', { restart: true })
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

          const authProbe = (data && (data.hubAuthProbe || (data.gateway && data.gateway.authProbe))) || null
          const authBroken = Boolean(authProbe && authProbe.ok === false)

          const authTitle = authMode === 'login'
            ? '登录 QuayRemote 账号'
            : (authMode === 'register' ? '注册 QuayRemote 账号' : '找回中继账号密码')
          const authDesc = authMode === 'login'
            ? '登录后自动绑定本机。App 使用同一账号发现设备并建立 E2EE 持久连接。'
            : (authMode === 'register'
              ? '使用邮箱验证码创建账号，注册成功后自动登录并绑定本机。'
              : '通过邮箱验证码重置密码，完成后自动登录并绑定本机。')
          const passwordLabel = authMode === 'login' ? '中继账号密码' : (authMode === 'register' ? '设置账号密码' : '新密码')
          const passwordPlaceholder = authMode === 'login'
            ? '输入中继账号密码'
            : (authMode === 'register' ? '至少 9 位，包含字母和数字' : '输入新密码')
          const primaryLabel = authMode === 'login' ? '登录并绑定本机' : (authMode === 'register' ? '注册并绑定本机' : '重置密码并登录')
          const primaryDisabled = Boolean(busy)
            || !hubCredentials.email.trim()
            || !hubCredentials.password
            || (authMode !== 'login' && (!authCode.trim() || !confirmPassword))
          const submitAuth = authMode === 'login' ? submitHubLogin : (authMode === 'register' ? submitRegister : submitReset)
          const authTabs = h('div', { className: 'bm-remote-auth-tabs' },
            [['login', '登录'], ['register', '注册'], ['reset', '找回密码']].map(([mode, label]) => h('button', {
              type: 'button',
              className: 'bm-remote-auth-tab',
              'data-active': authMode === mode ? 'true' : 'false',
              disabled: Boolean(busy),
              onClick: () => switchAuthMode(mode),
            }, label)))

          const hubAuthPane = h('div', { className: 'bm-remote-auth-wrap' },
            authBroken
              ? h('div', { className: 'bm-remote-alert bm-remote-alert-error' },
                h('div', { style: { fontWeight: 650, marginBottom: '2px' } }, '中继账号门户不可用'),
                h('div', null, `${authProbe && authProbe.url ? authProbe.url : hubAuthUrl} · ${authProbe && authProbe.status ? `HTTP ${authProbe.status}` : (authProbe && authProbe.error ? authProbe.error : '不可达')}`),
                authProbe && authProbe.hint ? h('div', { style: { opacity: 0.72, marginTop: '3px' } }, authProbe.hint) : null,
                h('button', {
                  type: 'button',
                  className: 'bm-remote-btn',
                  style: { marginTop: '9px' },
                  disabled: Boolean(busy),
                  onClick: () => { void load({ silent: true }) },
                }, '重新探测'))
              : null,
            h('div', { className: 'bm-remote-auth-card' },
              h('div', null,
                h('div', { className: 'bm-remote-card-title' }, authTitle),
                h('div', { className: 'bm-remote-card-desc' }, authDesc)),
              authTabs,
              h('label', { className: 'bm-remote-field' },
                h('span', { className: 'bm-remote-label' }, '账号邮箱'),
                h('input', {
                  type: 'email', className: 'bm-remote-input', autoComplete: 'username',
                  value: hubCredentials.email,
                  placeholder: 'you@example.com',
                  onInput: (event) => setHubCredentials((current) => ({ ...current, email: event.target.value })),
                  onChange: (event) => setHubCredentials((current) => ({ ...current, email: event.target.value })),
                  disabled: Boolean(busy),
                })),
              authMode !== 'login'
                ? h('label', { className: 'bm-remote-field' },
                  h('span', { className: 'bm-remote-label' }, '邮箱验证码'),
                  h('div', { className: 'bm-remote-code-row' },
                    h('input', {
                      type: 'text', className: 'bm-remote-input', inputMode: 'numeric', maxLength: 6,
                      autoComplete: 'one-time-code', value: authCode,
                      placeholder: '6 位验证码',
                      onInput: (event) => setAuthCode(event.target.value.replace(/\D/gu, '').slice(0, 6)),
                      onChange: (event) => setAuthCode(event.target.value.replace(/\D/gu, '').slice(0, 6)),
                      disabled: Boolean(busy),
                    }),
                    h('button', {
                      type: 'button',
                      className: 'bm-remote-btn bm-remote-code-btn',
                      disabled: Boolean(busy) || codeCooldown > 0 || !hubCredentials.email.trim(),
                      onClick: sendAuthCode,
                    }, codeCooldown > 0 ? `${codeCooldown}s 后重发` : '发送验证码')))
                : null,
              h('label', { className: 'bm-remote-field' },
                h('span', { className: 'bm-remote-label' }, passwordLabel),
                h('input', {
                  type: 'password', className: 'bm-remote-input',
                  autoComplete: authMode === 'login' ? 'current-password' : 'new-password',
                  value: hubCredentials.password,
                  placeholder: passwordPlaceholder,
                  onInput: (event) => setHubCredentials((current) => ({ ...current, password: event.target.value })),
                  onChange: (event) => setHubCredentials((current) => ({ ...current, password: event.target.value })),
                  onKeyDown: (event) => { if (event.key === 'Enter') void submitAuth() },
                  disabled: Boolean(busy),
                })),
              authMode !== 'login'
                ? h('label', { className: 'bm-remote-field' },
                  h('span', { className: 'bm-remote-label' }, '确认密码'),
                  h('input', {
                    type: 'password', className: 'bm-remote-input', autoComplete: 'new-password',
                    value: confirmPassword,
                    placeholder: '再次输入密码',
                    onInput: (event) => setConfirmPassword(event.target.value),
                    onChange: (event) => setConfirmPassword(event.target.value),
                    onKeyDown: (event) => { if (event.key === 'Enter') void submitAuth() },
                    disabled: Boolean(busy),
                  }))
                : null,
              h('button', {
                type: 'button', className: 'bm-remote-btn bm-remote-primary-btn',
                disabled: primaryDisabled,
                onClick: submitAuth,
              }, busy || primaryLabel),
              authMode !== 'reset'
                ? h(React.Fragment, null,
                  h('div', { className: 'bm-remote-divider' }, '或'),
                  githubFlow
                    ? h('div', { className: 'bm-remote-github-wait' },
                      h('span', null, '正在等待浏览器完成 GitHub 授权…'),
                      h('span', { className: 'bm-remote-github-wait-actions' },
                        h('a', {
                          className: 'bm-remote-link-btn',
                          href: githubFlow.authUrl,
                          target: '_blank',
                          rel: 'noopener noreferrer',
                          style: { textDecoration: 'none' },
                        }, '重新打开'),
                        h('button', {
                          type: 'button',
                          className: 'bm-remote-link-btn',
                          onClick: () => { void cancelGithubLogin() },
                        }, '取消')))
                    : h('button', {
                      type: 'button',
                      className: 'bm-remote-btn bm-remote-github-btn',
                      disabled: Boolean(busy),
                      onClick: () => { void startGithubLogin() },
                    },
                      h(GithubIcon, { size: 16 }),
                      h('span', null, '使用 GitHub 授权登录')))
                : null,
              h('div', { className: 'bm-remote-auth-foot' },
                authMode === 'login'
                  ? h(React.Fragment, null,
                    h('button', {
                      type: 'button', className: 'bm-remote-link-btn',
                      disabled: Boolean(busy), onClick: () => switchAuthMode('register'),
                    }, '注册新账号'),
                    h('button', {
                      type: 'button', className: 'bm-remote-link-btn',
                      disabled: Boolean(busy), onClick: () => switchAuthMode('reset'),
                    }, '忘记密码？'))
                  : h('button', {
                    type: 'button', className: 'bm-remote-link-btn',
                    disabled: Boolean(busy), onClick: () => switchAuthMode('login'),
                  }, '返回登录'))))

          const hubAccountBar = hubAccount
            ? h('div', { className: 'bm-remote-hub-bar' },
              h('div', { className: 'bm-remote-hub-meta' },
                h('div', { className: 'bm-remote-hub-email' }, `${t('remote.hubAccountBadge')} · ${hubAccount.email}`),
                h('div', { className: 'bm-remote-hub-sub' }, '已绑定本机，客户端通过账号设备列表建立 E2EE 持久连接')),
              h('button', {
                type: 'button',
                className: 'bm-remote-btn',
                'data-danger': 'true',
                disabled: Boolean(busy),
                onClick: hubLogout,
              }, t('remote.hubLogout')))
            : null

          const runLatencyProbe = async () => {
            setBusy(t('remote.latencyProbeBusy'))
            try {
              const result = await hostCommand('remote.probeLatency', {})
              setLatencyProbe(result || null)
              if (result && result.ok) flash(t('remote.latencyProbeOk').replace('{ms}', String(result.rttMs || 0)))
              else setError(t('remote.latencyProbeFail'))
            } catch (err) {
              setLatencyProbe({ ok: false, error: err && err.message ? err.message : String(err) })
              setError(t('remote.latencyProbeFail'))
            } finally {
              setBusy('')
            }
          }

          const connectedPane = h('div', { className: 'bm-remote-status-card' },
            h('div', { className: 'bm-remote-status-icon' }, h(RemoteIcon, { size: 18 })),
            h('div', { className: 'bm-remote-status-copy' },
              h('div', { className: 'bm-remote-status-title' },
                statusState === 'online' ? '持久连接在线' : '正在建立持久连接'),
              h('div', { className: 'bm-remote-status-desc' },
                '本机保持与中继账号的长连接。App 登录同一账号后自动发现设备并发起 E2EE 连接。'),
              h('div', { className: 'bm-remote-status-desc', style: { marginTop: '8px', display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
                h('button', {
                  type: 'button',
                  className: 'bm-remote-btn',
                  disabled: Boolean(busy),
                  onClick: () => { void runLatencyProbe() },
                }, t('remote.latencyProbe')),
                h('span', null, latencyProbe && latencyProbe.ok
                  ? t('remote.latencyProbeOk').replace('{ms}', String(latencyProbe.rttMs || 0))
                  : (latencyProbe ? t('remote.latencyProbeFail') : '')))),
            h('span', {
              className: 'bm-remote-status-pill',
              'data-state': statusState,
            }, statusState === 'online' ? '已连接' : '连接中'))

          const showTunnelControls = Boolean(hubAccount && !needsHubLogin)

          const dialog = h('div', {
            className: 'bm-modal-backdrop bm-remote-backdrop',
            onClick: (event) => { if (event.target === event.currentTarget) onClose() },
          },
            h('div', { className: 'bm-remote-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('remote.title') },
              h('div', { className: 'bm-remote-head' },
                h('div', { className: 'bm-remote-head-main' },
                  h('div', { className: 'bm-remote-head-icon' }, h(RemoteIcon, { size: 19 })),
                  h('div', null,
                    h('div', { className: 'bm-remote-title' },
                      h('span', { className: 'bm-remote-status-dot', 'data-state': needsHubLogin ? 'off' : statusState }),
                      t('remote.title')),
                    h('div', { className: 'bm-remote-sub' },
                      needsHubLogin
                        ? t('remote.hubLoginRequired')
                        : `${statusText} · ${switchChecked ? t('remote.followOnHint') : t('remote.followOffHint')}`))),
                h('div', { className: 'bm-remote-head-right' },
                  showTunnelControls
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
                    needsHubLogin
                      ? hubAuthPane
                      : h(React.Fragment, null, hubAccountBar, connectedPane)),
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
