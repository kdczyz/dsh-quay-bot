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
          const [revealLink, setRevealLink] = useState(false)
          const toastTimer = useRef(null)

          const flash = (message) => {
            setToast(message)
            if (toastTimer.current) window.clearTimeout(toastTimer.current)
            toastTimer.current = window.setTimeout(() => setToast(''), 2200)
          }
          useEffect(() => () => { if (toastTimer.current) window.clearTimeout(toastTimer.current) }, [])

          const syncRemoteError = (next) => {
            if (!next) return
            if (next.appLink || next.connectLink) {
              setError('')
              return
            }
            if (next.cloudflared && next.cloudflared.needsDownload) {
              setError('')
              return
            }
            const tunnelErr = next.tunnel && next.tunnel.lastError
            if (tunnelErr) {
              setError(String(tunnelErr))
              return
            }
            setError('')
          }

          const load = async (ensure = false, { silent = false } = {}) => {
            if (!silent) {
              setError('')
              setBusy(ensure ? t('remote.starting') : '')
            }
            try {
              let next = await hostRequest('remote')
              if (next && next.cloudflared && next.cloudflared.source) {
                setDownloadSource(next.cloudflared.source === 'official' ? 'official' : 'mirror')
              }
              const needsDownload = Boolean(next && next.cloudflared && next.cloudflared.needsDownload)
              // 首次未安装 cloudflared 时不静默自动下载，先让用户手动选择国内镜像源或官方源
              if (ensure && !needsDownload && (!next.running || !next.healthy || !next.appLink)) {
                setData(next)
                next = await hostCommand('remote.up')
              }
              setData(next)
              syncRemoteError(next)
            } catch (failure) {
              if (!silent) setError(String(failure && failure.message ? failure.message : failure))
            } finally {
              if (!silent) setBusy('')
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

          useEffect(() => { void load(true) }, [])
          useEffect(() => {
            if (!data || !data.running || data.appLink) return undefined
            if (data.cloudflared && data.cloudflared.needsDownload) return undefined
            const timer = window.setInterval(() => {
              void load(false, { silent: true })
            }, 1500)
            return () => window.clearInterval(timer)
          }, [data && data.running, data && data.appLink, data && data.cloudflared && data.cloudflared.needsDownload])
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

          const activeLink = (data && data.connectLink) || (data && data.appLink) || ''
          const copy = async () => {
            if (!activeLink) return
            try {
              await navigator.clipboard.writeText(activeLink)
              flash(t('remote.copied'))
            } catch {
              flash(t('remote.copyFailed'))
            }
          }

          const tunnelState = data && data.tunnel ? data.tunnel.state : null
          const tunnelBroken = Boolean(data && data.running && tunnelState && (tunnelState === 'backoff' || tunnelState === 'error' || tunnelState === 'exited'))

          const chips = []
          if (data) {
            chips.push(h('span', { className: 'bm-remote-chip', 'data-ok': data.running ? 'true' : 'false' },
              data.running ? t('remote.running') : t('remote.stopped')))
            if (data.running) {
              chips.push(h('span', { className: 'bm-remote-chip', 'data-ok': data.healthy ? 'true' : 'false' },
                data.healthy ? t('remote.healthy') : t('remote.unhealthy')))
            }
            if (data.tunnel && data.tunnel.mode) {
              const tunnelOk = data.tunnel.mode === 'none' || (data.tunnel.state === 'running' && Boolean(data.tunnel.url || data.publicUrl))
              const protoPart = data.tunnel.protocol && data.tunnel.protocol !== 'auto' ? ` (${data.tunnel.protocol})` : ''
              const retryPart = data.tunnel.restarts > 0 && !tunnelOk ? ` · #${data.tunnel.restarts}` : ''
              const nextRetryMs = typeof data.tunnel.nextRetryAt === 'number'
                ? data.tunnel.nextRetryAt
                : (data.tunnel.nextRetryAt ? Date.parse(data.tunnel.nextRetryAt) : 0)
              const waitSec = Number.isFinite(nextRetryMs) && nextRetryMs > Date.now()
                ? Math.max(1, Math.ceil((nextRetryMs - Date.now()) / 1000))
                : 0
              const ratePart = data.tunnel.rateLimited && waitSec > 0 ? ` · 限流退避 ${waitSec}s` : ''
              chips.push(h('span', {
                className: 'bm-remote-chip',
                'data-ok': data.running ? (tunnelOk ? 'true' : 'false') : undefined,
              }, `${t('remote.tunnel')}: ${data.tunnel.mode}${protoPart} · ${data.tunnel.state || '-'}${retryPart}${ratePart}`))
            }
            if (data.pid) chips.push(h('span', { className: 'bm-remote-chip' }, `${t('remote.pid')}: ${data.pid}`))
          }

          const needsCloudflared = Boolean(data && data.cloudflared && data.cloudflared.needsDownload)
          const isStopped = Boolean(data && !data.running && !busy && !needsCloudflared)
          const emptyMessage = busy
            || (isStopped
              ? t('remote.stopped')
              : (tunnelBroken
                ? t('remote.tunnelNotReady')
                : (data && data.running && !data.appLink
                  ? t('remote.tunnelStarting')
                  : (error ? t('remote.failed') : t('remote.starting')))))

          const setupPane = h('div', { className: 'bm-remote-setup' },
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

          const hasConnect = Boolean(data && data.connectEnabled && data.connectLink)
          const qrDataUrl = hasConnect ? data.connectQrDataUrl : (data && data.appQrDataUrl)
          const qrError = hasConnect ? data.connectQrError : (data && data.appQrError)
          const connectEnabled = Boolean(data && data.connectEnabled)
          const linkLabel = hasConnect ? t('remote.selfHosted') : t('remote.appLabel')

          // 连接卡片：二维码与链接默认打码，点「显示链接」才明文展示
          const connectPane = (data && (hasConnect || data.appLink))
            ? h('div', { className: 'bm-remote-pane' },
              hasConnect ? h('div', { className: 'bm-remote-hint' }, t('remote.selfHostedHint')) : null,
              revealLink && qrDataUrl
                ? h('div', { className: 'bm-remote-qr-wrap' },
                  h('img', { className: 'bm-remote-qr', src: qrDataUrl, alt: 'QR' }))
                : null,
              revealLink && !qrDataUrl && qrError
                ? h('div', { className: 'bm-remote-error' }, qrError)
                : null,
              h('div', { className: 'bm-remote-hint' }, linkLabel),
              h('button', {
                type: 'button', className: 'bm-remote-btn',
                onClick: () => setRevealLink((v) => !v),
              }, revealLink ? t('remote.hideLink') : t('remote.revealLink')),
              hasConnect ? null : h('div', { className: 'bm-remote-hint' }, t('remote.appHint')))
            : null

          // 密码设置 / 修改模块：始终可见，随时可设置或更改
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

          const appPane = connectPane || (needsCloudflared ? setupPane : h('div', { className: 'bm-remote-empty' }, emptyMessage))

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
                appPane,
                passwordPane,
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
                data && data.running && !needsCloudflared
                  ? h('button', { type: 'button', className: 'bm-remote-btn', 'data-primary': (!data.appLink ? 'true' : undefined), onClick: restart, disabled: Boolean(busy) }, t('remote.restart'))
                  : null,
                data && data.running
                  ? h('button', { type: 'button', className: 'bm-remote-btn', 'data-danger': 'true', onClick: stop, disabled: Boolean(busy) }, t('remote.stop'))
                  : h('button', {
                    type: 'button',
                    className: 'bm-remote-btn',
                    'data-primary': 'true',
                    onClick: () => (needsCloudflared ? downloadAndStart() : load(true)),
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