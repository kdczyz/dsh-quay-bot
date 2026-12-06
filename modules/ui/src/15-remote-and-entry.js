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
          const [passwordInput, setPasswordInput] = useState('')
          const [gatewayUrlInput, setGatewayUrlInput] = useState('')
          const [revealLink, setRevealLink] = useState(false)
          const toastTimer = useRef(null)

          const flash = (message) => {
            setToast(message)
            if (toastTimer.current) window.clearTimeout(toastTimer.current)
            toastTimer.current = window.setTimeout(() => setToast(''), 2200)
          }

          useEffect(() => () => {
            if (toastTimer.current) window.clearTimeout(toastTimer.current)
          }, [])

          const syncRemoteError = (next) => {
            if (!next) return
            if (next.healthy && (next.connectLink || next.appLink || next.link)) {
              setError('')
              return
            }
            const errMsg = (next.gateway && next.gateway.lastError) || (next.tunnel && next.tunnel.lastError)
            if (errMsg) {
              setError(String(errMsg))
              return
            }
            setError('')
          }

          const syncGatewayInput = (next) => {
            if (next && next.gateway && next.gateway.gatewayUrl) {
              setGatewayUrlInput((prev) => prev || next.gateway.gatewayUrl)
            }
          }

          const load = async (ensure = false, { silent = false } = {}) => {
            if (!silent) {
              setError('')
              setBusy(ensure ? t('remote.starting') : '')
            }
            try {
              let next = await hostRequest('remote')
              if (ensure && (!next || !next.running || !next.healthy || !next.appLink)) {
                setData(next)
                next = await hostCommand('remote.up')
              }
              setData(next)
              syncGatewayInput(next)
              syncRemoteError(next)
            } catch (failure) {
              if (!silent) setError(String(failure && failure.message ? failure.message : failure))
            } finally {
              if (!silent) setBusy('')
            }
          }

          useEffect(() => { void load(true) }, [])
          useEffect(() => {
            if (!data || !data.running || data.healthy) return undefined
            const timer = window.setInterval(() => {
              void load(false, { silent: true })
            }, 2000)
            return () => window.clearInterval(timer)
          }, [data && data.running, data && data.healthy])

          useEffect(() => {
            const onKey = (event) => { if (event.key === 'Escape') onClose() }
            window.addEventListener('keydown', onKey)
            return () => window.removeEventListener('keydown', onKey)
          }, [onClose])

          const rotateApp = async () => {
            setError('')
            setBusy(t('remote.rotating'))
            try {
              const next = await hostCommand('remote.rotateApp')
              setData(next)
              if (next && next.rotated) flash(t('remote.rotatedApp'))
              else if (next && next.error === 'tunnel-not-ready') setError(t('remote.tunnelNotReady'))
              else if (next && next.error === 'app-bridge-disabled') setError(t('remote.appDisabled'))
            } catch (failure) {
              setError(String(failure && failure.message ? failure.message : failure))
            } finally {
              setBusy('')
            }
          }

          const setPassword = async () => {
            const value = passwordInput.trim()
            if (!value) { flash(t('remote.passwordPlaceholder')); return }
            setError('')
            setBusy(t('remote.passwordSetBtn'))
            try {
              const next = await hostCommand('remote.setPassword', { password: value })
              setData(next)
              setPasswordInput('')
              setRevealLink(false)
              flash(t('remote.passwordSaved'))
            } catch (failure) {
              setError(String(failure && failure.message ? failure.message : failure))
            } finally {
              setBusy('')
            }
          }

          const clearPassword = async () => {
            setError('')
            setBusy(t('remote.passwordClearBtn'))
            try {
              const next = await hostCommand('remote.setPassword', { password: '' })
              setData(next)
              setRevealLink(false)
              flash(t('remote.passwordCleared'))
            } catch (failure) {
              setError(String(failure && failure.message ? failure.message : failure))
            } finally {
              setBusy('')
            }
          }

          const saveGatewayUrl = async () => {
            setError('')
            setBusy(t('remote.gatewaySaveBtn'))
            try {
              const res = await hostCommand('remote.gatewaySetUrl', { gatewayUrl: gatewayUrlInput.trim() })
              if (res && res.status) {
                setData(res.status)
                if (res.gatewayUrl) setGatewayUrlInput(res.gatewayUrl)
                syncRemoteError(res.status)
              }
              flash(t('remote.gatewaySaved'))
            } catch (failure) {
              setError(String(failure && failure.message ? failure.message : failure))
            } finally {
              setBusy('')
            }
          }

          const resetGateway = async () => {
            setError('')
            setBusy(t('remote.gatewayResetting'))
            try {
              const res = await hostCommand('remote.gatewayReset')
              if (res && res.status) {
                setData(res.status)
                syncRemoteError(res.status)
              }
              setRevealLink(false)
              flash(t('remote.gatewayResetDone'))
            } catch (failure) {
              setError(String(failure && failure.message ? failure.message : failure))
            } finally {
              setBusy('')
            }
          }

          const restart = async () => {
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

          const stop = async () => {
            setError('')
            setBusy(t('remote.stoppedToast'))
            try {
              const next = await hostCommand('remote.down')
              setData(next)
              flash(t('remote.stoppedToast'))
            } catch (failure) {
              setError(String(failure && failure.message ? failure.message : failure))
            } finally {
              setBusy('')
            }
          }

          const activeLink = (data && data.connectLink) || (data && data.appLink) || (data && data.link) || ''
          const copy = async () => {
            if (!activeLink) return
            try {
              await navigator.clipboard.writeText(activeLink)
              flash(t('remote.copied'))
            } catch {
              flash(t('remote.copyFailed'))
            }
          }

          const gw = data && data.gateway ? data.gateway : null
          const gwStateKey = gw && gw.state ? `remote.gatewayState.${gw.state}` : ''
          const gwStateLabel = gwStateKey ? (t(gwStateKey) !== gwStateKey ? t(gwStateKey) : gw.state) : '-'

          const chips = []
          if (data) {
            chips.push(h('span', { className: 'bm-remote-chip', 'data-ok': data.running ? 'true' : 'false' },
              data.running ? t('remote.running') : t('remote.stopped')))
            if (data.running) {
              chips.push(h('span', { className: 'bm-remote-chip', 'data-ok': data.healthy ? 'true' : 'false' },
                data.healthy ? t('remote.healthy') : t('remote.unhealthy')))
            }
            if (gw) {
              chips.push(h('span', {
                className: 'bm-remote-chip',
                'data-ok': gw.connected ? 'true' : (data.running ? 'false' : undefined),
              }, `Workers · ${gwStateLabel}`))
              if (gw.hostId) {
                chips.push(h('span', { className: 'bm-remote-chip' }, `${t('remote.hostId')}: ${gw.hostId}`))
              }
            }
            if (data.pid) chips.push(h('span', { className: 'bm-remote-chip' }, `${t('remote.pid')}: ${data.pid}`))
          }

          const isStopped = Boolean(data && !data.running && !busy)
          const emptyMessage = busy
            || (isStopped
              ? t('remote.stopped')
              : (data && data.running && !activeLink
                ? t('remote.tunnelStarting')
                : (error ? t('remote.failed') : t('remote.starting'))))

          const hasConnect = Boolean(data && data.connectEnabled && data.connectLink)
          const qrDataUrl = hasConnect ? data.connectQrDataUrl : ((data && data.appQrDataUrl) || (data && data.qrDataUrl))
          const qrError = hasConnect ? data.connectQrError : ((data && data.appQrError) || (data && data.qrError))
          const connectEnabled = Boolean(data && data.connectEnabled)
          const linkLabel = hasConnect ? t('remote.selfHosted') : t('remote.appLabel')

          // 连接卡片：二维码与链接默认隐藏，点「显示二维码」才展示
          const connectPane = (data && activeLink)
            ? h('div', { className: 'bm-remote-pane' },
              hasConnect ? h('div', { className: 'bm-remote-hint' }, t('remote.selfHostedHint')) : null,
              revealLink && qrDataUrl
                ? h('div', { className: 'bm-remote-qr-wrap' },
                  h('img', { className: 'bm-remote-qr', src: qrDataUrl, alt: 'QR' }))
                : null,
              revealLink && !qrDataUrl && qrError
                ? h('div', { className: 'bm-remote-error' }, qrError)
                : null,
              revealLink && data.publicUrl
                ? h('div', { className: 'bm-remote-login-url' }, data.publicUrl)
                : null,
              h('div', { className: 'bm-remote-hint' }, linkLabel),
              h('button', {
                type: 'button', className: 'bm-remote-btn',
                onClick: () => setRevealLink((v) => !v),
              }, revealLink ? t('remote.hideLink') : t('remote.revealLink')),
              hasConnect ? null : h('div', { className: 'bm-remote-hint' }, t('remote.appHint')))
            : h('div', { className: 'bm-remote-empty' }, emptyMessage)

          // 密码设置 / 修改模块
          const passwordPane = h('div', { className: 'bm-remote-password-box' },
            h('div', { className: 'bm-remote-hint' },
              connectEnabled ? t('remote.passwordSet') : t('remote.passwordUnset')),
            h('input', {
              type: 'password',
              className: 'bm-remote-input bm-remote-password-input',
              value: passwordInput,
              placeholder: t('remote.passwordPlaceholder'),
              onInput: (event) => setPasswordInput(event.target.value ? event.target.value : ''),
              onChange: (event) => setPasswordInput(event.target.value ? event.target.value : ''),
              disabled: Boolean(busy),
            }),
            h('div', { className: 'bm-remote-password-actions' },
              h('button', {
                type: 'button', className: 'bm-remote-btn', 'data-primary': 'true',
                onClick: setPassword, disabled: Boolean(busy) || !passwordInput.trim(),
              }, t('remote.passwordSetBtn')),
              connectEnabled
                ? h('button', {
                  type: 'button', className: 'bm-remote-btn', 'data-danger': 'true',
                  onClick: clearPassword, disabled: Boolean(busy),
                }, t('remote.passwordClearBtn'))
                : null))

          // 中心 Workers 中转设置（自定义地址 / 重置专属 Host ID）
          const gatewayPane = h('div', { className: 'bm-remote-named-box' },
            h('div', { className: 'bm-remote-cf-section' },
              h('div', { className: 'bm-remote-setup-title' }, t('remote.gatewaySection')),
              h('div', { className: 'bm-remote-hint' }, t('remote.gatewayHint')),
              h('input', {
                type: 'text',
                className: 'bm-remote-input bm-remote-named-input',
                value: gatewayUrlInput,
                placeholder: (gw && gw.defaultGatewayUrl) || t('remote.gatewayUrlPlaceholder'),
                onInput: (event) => setGatewayUrlInput(event.target.value ? event.target.value : ''),
                onChange: (event) => setGatewayUrlInput(event.target.value ? event.target.value : ''),
                disabled: Boolean(busy),
              }),
              h('div', { className: 'bm-remote-named-row' },
                h('button', {
                  type: 'button', className: 'bm-remote-btn',
                  onClick: saveGatewayUrl, disabled: Boolean(busy),
                }, t('remote.gatewaySaveBtn')),
                h('button', {
                  type: 'button', className: 'bm-remote-btn', 'data-danger': 'true',
                  onClick: resetGateway, disabled: Boolean(busy),
                }, t('remote.gatewayResetBtn')))))

          const dialog = h('div', {
            className: 'bm-modal-backdrop bm-remote-backdrop',
            onClick: (event) => { if (event.target === event.currentTarget) onClose() },
          },
            h('div', { className: 'bm-remote-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('remote.title') },
              h('div', { className: 'bm-remote-head' },
                h('div', null,
                  h('div', { className: 'bm-remote-title' }, t('remote.title')),
                  h('div', { className: 'bm-remote-sub' }, t('remote.appSubtitle'))),
                h('button', { type: 'button', className: 'bm-remote-x', onClick: onClose, 'aria-label': t('remote.close') }, '×')),
              h('div', { className: 'bm-remote-body' },
                chips.length > 0 ? h('div', { className: 'bm-remote-meta' }, ...chips) : null,
                connectPane,
                passwordPane,
                gatewayPane,
                busy ? h('div', { className: 'bm-remote-busy' }, busy) : null,
                error ? h('div', { className: 'bm-remote-error' }, error) : null),
              h('div', { className: 'bm-remote-foot' },
                h('button', {
                  type: 'button', className: 'bm-remote-btn', 'data-primary': 'true',
                  onClick: copy, disabled: !activeLink,
                }, t(hasConnect ? 'remote.copy' : 'remote.copyApp')),
                h('button', {
                  type: 'button',
                  className: 'bm-remote-btn',
                  onClick: () => load(Boolean(data && data.running && (!data.healthy || !activeLink))),
                  disabled: Boolean(busy),
                }, t('remote.refresh')),
                hasConnect ? null : h('button', { type: 'button', className: 'bm-remote-btn', onClick: rotateApp, disabled: Boolean(busy) || !(data && data.appLink) }, t('remote.rotateApp')),
                data && data.running
                  ? h('button', { type: 'button', className: 'bm-remote-btn', 'data-primary': (!activeLink ? 'true' : undefined), onClick: restart, disabled: Boolean(busy) }, t('remote.restart'))
                  : null,
                data && data.running
                  ? h('button', { type: 'button', className: 'bm-remote-btn', 'data-danger': 'true', onClick: stop, disabled: Boolean(busy) }, t('remote.stop'))
                  : h('button', {
                    type: 'button',
                    className: 'bm-remote-btn',
                    'data-primary': 'true',
                    onClick: () => load(true),
                    disabled: Boolean(busy),
                  }, t('remote.start')),
                toast ? h('span', { className: 'bm-remote-toast' }, toast) : null)))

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
      },
    }
  },
})
