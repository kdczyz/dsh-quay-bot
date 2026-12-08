        /**
         * The manual routine form: name, instruction, schedule (每天 / 每周 / 指定日期 / cron) and an
         * optional run count (blank = unlimited). `onSubmit` receives the exact Host payload —
         * { name, prompt, schedule, tz, repeat } — and `onPreview` the next-run preview.
         */
        /** Routine contract fields (prompts.chat: what a routine must specify when nobody is watching). */
        const EMPTY_ROUTINE_CONTRACT = { inputs: '', output: '', allowed: '', approval: '', failure: '' }
        const ROUTINE_CONTRACT_FIELDS = [
          ['inputs', 'routine.contractInputs', 'routine.contractInputsPlaceholder'],
          ['output', 'routine.contractOutput', 'routine.contractOutputPlaceholder'],
          ['allowed', 'routine.contractAllowed', 'routine.contractAllowedPlaceholder'],
          ['approval', 'routine.contractApproval', 'routine.contractApprovalPlaceholder'],
          ['failure', 'routine.contractFailure', 'routine.contractFailurePlaceholder'],
        ]

        function RoutineComposer(props) {
          const t = useT()
          const initial = props.initial || null
          const [name, setName] = useState(initial ? initial.name : '')
          const [prompt, setPrompt] = useState(initial ? initial.prompt : '')
          const [freq, setFreq] = useState('daily')
          const [days, setDays] = useState([new Date().getDay()])
          const [date, setDate] = useState(routineTodayISO())
          const [time, setTime] = useState('09:00')
          const [cronText, setCronText] = useState('0 9 * * 1-5')
          const [runs, setRuns] = useState('')
          const [contract, setContract] = useState(() => ({ ...EMPTY_ROUTINE_CONTRACT, ...(initial && initial.contract ? initial.contract : {}) }))
          const setContractField = (key, value) => setContract(prev => ({ ...prev, [key]: value }))
          const [preview, setPreview] = useState(null)
          const [error, setError] = useState('')
          const [busy, setBusy] = useState(false)

          const draft = useMemo(() => {
            const clock = /^(\d{1,2}):(\d{2})$/.exec(time)
            const hour = clock ? Number(clock[1]) : NaN
            const minute = clock ? Number(clock[2]) : NaN
            const clockOk = Number.isFinite(hour) && Number.isFinite(minute) && hour <= 23 && minute <= 59
            let schedule = null
            let problem = ''
            if (freq === 'cron') {
              if (!routineCronFields(cronText)) problem = t('routine.errCron')
              else schedule = { kind: 'cron', cron: String(cronText).trim().replace(/\s+/g, ' '), tz: routineZone }
            } else if (freq === 'once') {
              const when = new Date(`${date}T${routinePad2(hour)}:${routinePad2(minute)}:00`)
              if (!clockOk) problem = t('routine.errTime')
              else if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(when.getTime())) problem = t('routine.errDate')
              else if (when.getTime() <= Date.now()) problem = t('routine.errPast')
              else schedule = { kind: 'at', at: `${date} ${routinePad2(hour)}:${routinePad2(minute)}`, tz: routineZone }
            } else if (!clockOk) {
              problem = t('routine.errTime')
            } else if (freq === 'weekly' && days.length === 0) {
              problem = t('routine.errDays')
            } else {
              const sorted = [...days].sort((left, right) => left - right)
              schedule = {
                kind: 'cron',
                cron: freq === 'weekly' ? `${minute} ${hour} * * ${sorted.join(',')}` : `${minute} ${hour} * * *`,
                tz: routineZone,
              }
            }
            const trimmed = String(runs).trim()
            const count = trimmed === '' ? null : Number(trimmed)
            const countOk = count === null || (Number.isFinite(count) && count >= 1 && Math.trunc(count) === count)
            if (!countOk) problem = problem || t('routine.errRuns')
            return {
              schedule: problem === '' ? schedule : null,
              problem,
              repeat: freq === 'once' ? null : (countOk ? count : null),
            }
          }, [freq, days, date, time, cronText, runs, t])

          const previewKey = draft.schedule ? JSON.stringify(draft.schedule) : ''
          useEffect(() => {
            if (!previewKey || typeof props.onPreview !== 'function') {
              setPreview(null)
              return undefined
            }
            let alive = true
            const timer = window.setTimeout(() => {
              Promise.resolve()
                .then(() => props.onPreview(JSON.parse(previewKey)))
                .then((result) => { if (alive) setPreview(result || null) })
                .catch(() => { if (alive) setPreview(null) })
            }, 250)
            return () => {
              alive = false
              window.clearTimeout(timer)
            }
          }, [previewKey])

          const submit = async (event) => {
            event.preventDefault()
            if (busy) return
            if (!name.trim()) { setError(t('routine.errName')); return }
            if (!prompt.trim()) { setError(t('routine.errPrompt')); return }
            if (draft.problem) { setError(draft.problem); return }
            setBusy(true)
            setError('')
            try {
              await props.onSubmit({
                name: name.trim(),
                prompt: prompt.trim(),
                contract,
                schedule: draft.schedule,
                tz: routineZone,
                repeat: draft.repeat,
              })
              setName('')
              setPrompt('')
              setRuns('')
              setContract({ ...EMPTY_ROUTINE_CONTRACT })
            } catch (failure) {
              setError(failure && failure.message ? failure.message : String(failure))
            } finally {
              setBusy(false)
            }
          }

          const freqOptions = [
            ['daily', t('routine.freqDaily')],
            ['weekly', t('routine.freqWeekly')],
            ['once', t('routine.freqOnce')],
            ['cron', t('routine.freqCron')],
          ]
          const nextRuns = preview && Array.isArray(preview.nextRuns)
            ? preview.nextRuns.slice(0, 2).map(routineStamp).filter(Boolean)
            : []
          const note = draft.problem !== ''
            ? draft.problem
            : (nextRuns.length > 0 ? `${t('routine.previewNext')} ${nextRuns.join(' · ')}` : t('routine.previewNone'))
          return h('form', { className: 'bm-rc-form', onSubmit: submit },
            h('label', { className: 'bm-label' }, t('routine.name'),
              h('input', {
                className: 'bm-input', value: name, autoFocus: props.autoFocus === true,
                placeholder: t('routine.namePlaceholder'), onChange: event => setName(event.target.value),
              })),
            h('label', { className: 'bm-label' }, t('routine.promptLabel'),
              h('textarea', {
                className: 'bm-input', rows: 3, value: prompt,
                placeholder: t('routine.promptPlaceholder'), onChange: event => setPrompt(event.target.value),
              })),
            h('details', { className: 'bm-advanced' },
              h('summary', null, t('routine.contract')),
              h('p', { className: 'bm-form-hint' }, t('routine.contractHint')),
              ROUTINE_CONTRACT_FIELDS.map(([key, labelKey, placeholderKey]) => h('label', { key, className: 'bm-label' }, t(labelKey),
                h('input', {
                  className: 'bm-input', value: contract[key] || '',
                  placeholder: t(placeholderKey),
                  onChange: event => setContractField(key, event.target.value),
                })))),
            h('div', { className: 'bm-label' }, t('routine.repeat'),
              h('div', { className: 'bm-seg bm-rc-seg' },
                freqOptions.map(([value, label]) => h('button', {
                  key: value, type: 'button', 'data-active': freq === value, onClick: () => setFreq(value),
                }, label)))),
            freq === 'weekly'
              ? h('div', { className: 'bm-rc-wds' },
                [1, 2, 3, 4, 5, 6, 0].map(day => h('button', {
                  key: day,
                  type: 'button',
                  className: 'bm-rc-wd',
                  'data-active': days.includes(day),
                  title: t(`routine.wd${day}`),
                  onClick: () => setDays(list => (list.includes(day)
                    ? list.filter(item => item !== day)
                    : [...list, day].sort((left, right) => left - right))),
                }, t(`routine.wds${day}`))))
              : null,
            freq === 'cron'
              ? h('label', { className: 'bm-label' }, t('routine.cron'),
                h('input', {
                  className: 'bm-input', value: cronText, placeholder: '0 9 * * 1-5',
                  onChange: event => setCronText(event.target.value),
                }))
              : h('div', { className: 'bm-rc-row' },
                freq === 'once'
                  ? h('label', { className: 'bm-label' }, t('routine.date'),
                    h('input', {
                      className: 'bm-input', type: 'date', value: date, min: routineTodayISO(),
                      onChange: event => setDate(event.target.value),
                    }))
                  : null,
                h('label', { className: 'bm-label' }, t('routine.time'),
                  h('input', {
                    className: 'bm-input', type: 'time', value: time,
                    onChange: event => setTime(event.target.value),
                  }))),
            h('label', { className: 'bm-label' }, `${t('routine.runs')} · ${t('routine.runsHint')}`,
              h('input', {
                className: 'bm-input', type: 'number', min: 1, step: 1, value: runs,
                placeholder: t('routine.runsPlaceholder'), disabled: freq === 'once',
                onChange: event => setRuns(String(event.target.value).replace(/[^\d]/g, '')),
              })),
            h('p', { className: 'bm-rc-preview', 'data-tone': draft.problem !== '' ? 'bad' : undefined }, note),
            error ? h('div', { className: 'bm-error' }, error) : null,
            h('div', { className: 'bm-rc-actions' },
              h('button', { type: 'button', className: 'bm-btn small', onClick: props.onCancel }, t('form.cancel')),
              h('button', {
                type: 'submit', className: 'bm-btn small primary',
                disabled: busy || !name.trim() || !prompt.trim(),
              }, busy ? t('routine.creating') : t('routine.createBtn'))))
        }

        function RightScreenPanel(props) {
          const t = useT()
          const { bot, screen, screenGateway, systemInfo, gatewayAvailable, routines, onCommand, onOpenTakeover, onRefreshHost, onOpenSystemSettings } = props
          const [railTab, setRailTab] = useState('tasks')
          const [shotTick, setShotTick] = useState(0)
          const [busy, setBusy] = useState(false)
          const [err, setErr] = useState('')
          const [files, setFiles] = useState([])
          const [creatingRoutine, setCreatingRoutine] = useState(false)
          const [confirmingDelete, setConfirmingDelete] = useState('')
          const [probingMirrors, setProbingMirrors] = useState(false)
          const [settingUpVm, setSettingUpVm] = useState(false)
          const [probedMirrors, setProbedMirrors] = useState(null)
          const [setupNotice, setSetupNotice] = useState('')
          const fileInputRef = useRef(null)

          const screenState = (screen && screen.state) || 'STOPPED'
          const healthy = Boolean(screen && screen.healthy)
          const isRunning = healthy && screenState !== 'STOPPED'
          const gatewayStarting = Boolean(screenGateway && screenGateway.starting)
          const autoStartable = !screenGateway || screenGateway.autoStartable !== false
          const gatewayErr = (screenGateway && screenGateway.error) || ''
          const backend = (screenGateway && screenGateway.backend) || ''
          const isManagedVm = backend === 'win-wsl2-microvm' || backend === 'macos-vz-microvm'
          const canOneClickSetup = Boolean(screenGateway && screenGateway.canOneClickSetup)
          const vmProvisioning = (screenGateway && screenGateway.vmProvisioning) || null
          const provPhase = (vmProvisioning && vmProvisioning.phase) || ''
          const provisioningActive = Boolean(
            provPhase && ['probing', 'probing_mirrors', 'downloading', 'verifying', 'extracting', 'importing', 'installing_wsl', 'signing', 'booting'].includes(provPhase),
          )
          const mirrors = (Array.isArray(probedMirrors) && probedMirrors.length > 0)
            ? probedMirrors
            : ((vmProvisioning && Array.isArray(vmProvisioning.mirrors) && vmProvisioning.mirrors.length > 0)
              ? vmProvisioning.mirrors
              : ((screenGateway && Array.isArray(screenGateway.mirrors)) ? screenGateway.mirrors : []))

          useEffect(() => {
            if ((!gatewayStarting && !provisioningActive) || !onRefreshHost) return undefined
            const timer = window.setInterval(() => onRefreshHost(), provisioningActive ? 800 : 1200)
            return () => window.clearInterval(timer)
          }, [gatewayStarting, provisioningActive])

          const fmtBytesMb = (bytes) => {
            const n = Number(bytes)
            if (!Number.isFinite(n) || n <= 0) return '0 MB'
            if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`
            return `${(n / (1024 * 1024)).toFixed(1)} MB`
          }
          const fmtSpeed = (bps) => {
            const n = Number(bps)
            if (!Number.isFinite(n) || n <= 0) return ''
            if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB/s`
            if (n >= 1024) return `${Math.round(n / 1024)} KB/s`
            return `${Math.round(n)} B/s`
          }
          const fmtEta = (sec) => {
            const n = Number(sec)
            if (!Number.isFinite(n) || n < 0) return ''
            if (n < 60) return `剩余 ${Math.max(1, Math.round(n))}s`
            const m = Math.floor(n / 60)
            const s = Math.round(n % 60)
            return `剩余 ${m}m ${s}s`
          }

          const probeMirrorsNow = async () => {
            if (probingMirrors) return
            setProbingMirrors(true)
            setErr('')
            try {
              const res = await onCommand('screen.mirrors.probe', { timeoutMs: 3500 })
              const list = (res && Array.isArray(res.mirrors)) ? res.mirrors : []
              if (list.length > 0) setProbedMirrors(list)
              if (onRefreshHost) onRefreshHost()
            } catch (e) {
              setErr(e && e.message ? e.message : String(e))
            } finally {
              setProbingMirrors(false)
            }
          }

          const runOneClickSetup = async () => {
            if (settingUpVm) return
            setSettingUpVm(true)
            setErr('')
            setSetupNotice('')
            try {
              const res = await onCommand('screen.vm.setup', {})
              if (res && res.message) setSetupNotice(res.message)
              if (res && res.ok === false && res.message) setErr(res.message)
              if (onRefreshHost) onRefreshHost()
            } catch (e) {
              setErr(e && e.message ? e.message : String(e))
            } finally {
              setSettingUpVm(false)
            }
          }

          const screenRev = `${(screen && screen.epoch) || 0}_${Math.floor((screen && screen.last_agent_call) || 0)}_${shotTick}`

          const refreshFiles = async () => {
            if (!bot) return
            try {
              const res = await fetch(botmodeApi(`screen/files?botId=${encodeURIComponent(bot.id)}`), { credentials: 'include', cache: 'no-store' })
              const data = await res.json()
              if (data && data.ok) setFiles(data.files || [])
            } catch (_e) { /* ignore */ }
          }

          useEffect(() => {
            if (railTab === 'files') void refreshFiles()
          }, [railTab, bot && bot.id])

          const runScreenCmd = async (type, extra = {}) => {
            setBusy(true)
            setErr('')
            try {
              const res = await onCommand(type, { botId: bot.id, ...extra })
              setShotTick(v => v + 1)
              return res
            } catch (e) {
              setErr(e && e.message ? e.message : String(e))
              return null
            } finally {
              setBusy(false)
            }
          }

          const startOnly = async () => {
            await runScreenCmd('screen.start')
          }

          const triggerTakeover = async () => {
            if (busy) return
            setBusy(true)
            setErr('')
            try {
              await onOpenTakeover(bot)
              setShotTick(v => v + 1)
            } catch (e) {
              setErr(e && e.message ? e.message : String(e))
            } finally {
              setBusy(false)
            }
          }

          const hasSavedSession = Boolean(screen && screen.has_saved_session)
          const hasCachedPreview = Boolean(screen && screen.has_cached_preview)

          const stateLabel = !props.hostScreenSupported
            ? t('screen.hostOutdated')
            : gatewayStarting
              ? t('screen.starting')
              : !gatewayAvailable
                ? t('screen.offline')
                : !isRunning
                  ? (hasSavedSession ? t('screen.stoppedSaved') : t('screen.stopped'))
                  : screenState === 'FROZEN'
                    ? t('screen.stopped')
                    : screenState === 'NEED_HUMAN'
                      ? t('screen.needHuman')
                      : screenState === 'HUMAN_TAKEOVER'
                        ? t('screen.takeoverState')
                        : t('screen.active')

          const showPreviewImg = isRunning || (gatewayAvailable && hasCachedPreview)
          const previewUrl = showPreviewImg
            ? botmodeApi(`screen/preview?botId=${encodeURIComponent(bot.id)}&cached=1&onlyCached=1&t=${screenRev}`)
            : ''

          const saveNewRoutine = async (draft) => {
            setErr('')
            await onCommand('routine.save', {
              botId: bot.id,
              name: draft.name,
              prompt: draft.prompt,
              contract: draft.contract,
              schedule: draft.schedule,
              tz: draft.tz,
              policy: { repeat: draft.repeat },
              enabled: true,
            })
            setCreatingRoutine(false)
          }

          const previewRoutine = async (schedule) => onCommand('routine.preview', { schedule, tz: routineZone })

          const uploadScreenFile = async (file) => {
            if (!file || !bot) return
            setBusy(true)
            try {
              const buf = await file.arrayBuffer()
              await fetch(botmodeApi(`screen/files?botId=${encodeURIComponent(bot.id)}&name=${encodeURIComponent(file.name)}`), {
                method: 'POST',
                credentials: 'include',
                headers: { 'content-type': file.type || 'application/octet-stream', 'x-file-name': encodeURIComponent(file.name) },
                body: buf,
              })
              await refreshFiles()
            } finally {
              setBusy(false)
            }
          }

          return h('aside', {
            className: 'bm-right-rail',
            style: props.width ? { width: `${Math.round(props.width)}px`, flex: 'none' } : undefined,
          },
            h('div', { className: 'bm-rail-tabs' },
              h('button', { type: 'button', className: 'bm-rail-tab', 'data-active': railTab === 'tasks', onClick: () => setRailTab('tasks') }, t('detail.routines')),
              h('button', { type: 'button', className: 'bm-rail-tab', 'data-active': railTab === 'files', onClick: () => setRailTab('files') }, t('screen.files'))),
            h('div', { className: 'bm-rail-body' },
              // Top Screen Card (matching screenshot)
              h('div', null,
                h('div', { className: 'bm-screen-card', 'data-state': isRunning ? screenState : 'STOPPED' },
                  showPreviewImg
                    ? h('img', {
                      className: 'bm-screen-img',
                      src: previewUrl,
                      alt: bot.name,
                      'data-frozen': screenState === 'FROZEN',
                      'data-stopped': !isRunning,
                      onLoad: (e) => { e.currentTarget.style.opacity = '' },
                      onError: (e) => { e.currentTarget.style.opacity = '0.15' },
                    })
                    : h('div', { className: 'bm-screen-placeholder' }, h(MonitorGlyph, { size: 28 })),
                  isRunning && screen && screen.display
                    ? h('span', { className: 'bm-screen-overlay-badge' }, `${screen.display} · ${fmtScreenBytes(screen.memory_bytes)}`)
                    : (!isRunning && hasSavedSession
                      ? h('span', { className: 'bm-screen-overlay-badge' }, '0 MB · 状态已保存')
                      : null),
                  h('div', { className: 'bm-screen-footer' },
                    h('span', { className: 'bm-screen-dot', 'data-state': isRunning ? screenState : 'STOPPED' }),
                    h('div', { className: 'bm-screen-ftext' },
                      h('span', { className: 'bm-screen-ftitle' }, t('screen.title')),
                      h('span', { className: 'bm-screen-fsub' }, stateLabel)),
                    h('button', {
                      type: 'button',
                      className: 'bm-screen-cta',
                      'data-tone': (screenState === 'NEED_HUMAN' || screenState === 'HUMAN_TAKEOVER') ? 'warn' : undefined,
                      disabled: busy || !props.hostScreenSupported || (!gatewayAvailable && !autoStartable),
                      onClick: () => void triggerTakeover(),
                    }, t('screen.takeover')))),
                props.hostScreenSupported && (gatewayAvailable || autoStartable || isManagedVm || canOneClickSetup)
                  ? h('div', { className: 'bm-screen-toolbar' },
                    (gatewayAvailable || autoStartable)
                      ? (!isRunning
                        ? h('button', {
                          type: 'button', className: 'bm-btn xs', disabled: busy,
                          onClick: () => void startOnly(),
                        }, t('screen.start'))
                        : h('button', {
                          type: 'button', className: 'bm-btn xs', disabled: busy,
                          onClick: () => void runScreenCmd('screen.stop'),
                        }, t('screen.stop')))
                      : null,
                    isRunning
                      ? h('button', {
                        type: 'button', className: 'bm-btn xs danger', disabled: busy,
                        onClick: () => void runScreenCmd('screen.brake'),
                      }, t('screen.brake'))
                      : null,
                    canOneClickSetup
                      ? h('button', {
                        type: 'button',
                        className: 'bm-btn xs',
                        disabled: settingUpVm,
                        onClick: () => void runOneClickSetup(),
                      }, settingUpVm ? '正在启用 WSL2…' : '一键启用 WSL2')
                      : null,
                    h('button', {
                      type: 'button',
                      className: 'bm-btn xs',
                      disabled: probingMirrors,
                      onClick: () => void probeMirrorsNow(),
                      title: '测试国内与海外镜像源延迟并自动优选最快节点',
                    }, probingMirrors ? '测速中…' : '镜像测速'))
                  : null,
                setupNotice
                  ? h('div', {
                    className: 'bm-muted',
                    style: {
                      marginTop: '6px',
                      padding: '6px 8px',
                      borderRadius: '6px',
                      background: 'rgba(16, 185, 129, 0.12)',
                      color: 'var(--text, #111)',
                      fontSize: '11px',
                      lineHeight: '1.4',
                    },
                  }, setupNotice)
                  : null,
                (() => {
                  const showProv = provisioningActive || provPhase === 'reboot_required' || (provPhase === 'error' && Boolean(vmProvisioning && vmProvisioning.error))
                  const showMirrors = mirrors.length > 0
                  if (!showProv && !showMirrors) return null
                  const isProvError = provPhase === 'error'
                  const pctNum = !isProvError && vmProvisioning && typeof vmProvisioning.percent === 'number' && Number.isFinite(vmProvisioning.percent)
                    ? Math.max(0, Math.min(100, vmProvisioning.percent))
                    : null
                  const phaseTitleMap = {
                    probing: '正在测速选择最快镜像源…',
                    probing_mirrors: '正在测速选择最快镜像源…',
                    downloading: '正在下载虚拟屏镜像',
                    verifying: '正在校验镜像 SHA-256…',
                    extracting: '正在解压虚拟屏组件…',
                    importing: '正在导入独立 WSL2 实例…',
                    installing_wsl: '正在自动启用/更新 WSL2…',
                    signing: '正在签发运行权限…',
                    booting: '正在启动虚拟屏网关…',
                    reboot_required: 'WSL2 已启用，请重启 Windows 生效',
                    error: '虚拟屏初始化失败',
                  }
                  const titleText = isProvError
                    ? ((vmProvisioning && (vmProvisioning.error || vmProvisioning.message)) || phaseTitleMap.error)
                    : ((vmProvisioning && vmProvisioning.message) || phaseTitleMap[provPhase] || '镜像源延迟测速')
                  const speedText = !isProvError && vmProvisioning ? fmtSpeed(vmProvisioning.speedBps) : ''
                  const etaText = !isProvError && vmProvisioning ? fmtEta(vmProvisioning.etaSec) : ''
                  const hasBytes = Boolean(!isProvError && vmProvisioning && Number(vmProvisioning.downloadedBytes) > 0)
                  const bytesText = hasBytes
                    ? (Number(vmProvisioning.totalBytes) > 0
                      ? `${fmtBytesMb(vmProvisioning.downloadedBytes)} / ${fmtBytesMb(vmProvisioning.totalBytes)}`
                      : fmtBytesMb(vmProvisioning.downloadedBytes))
                    : ''
                  const subParts = [bytesText, speedText, etaText].filter(Boolean)
                  return h('div', {
                    className: 'bm-host-mini',
                    style: { marginTop: '8px', padding: '8px 10px' },
                  },
                    showProv
                      ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '5px', marginBottom: showMirrors ? '8px' : '0' } },
                        h('div', { style: { display: 'flex', alignItems: isProvError ? 'flex-start' : 'center', justifyContent: 'space-between', gap: '8px', fontSize: '11.5px' } },
                          h('span', {
                            style: isProvError
                              ? { fontWeight: 600, color: '#ef4444', lineHeight: '1.4', whiteSpace: 'normal', wordBreak: 'break-word' }
                              : { fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
                            title: titleText,
                          }, titleText),
                          pctNum !== null
                            ? h('strong', { style: { fontFamily: 'monospace', fontSize: '12px', flexShrink: 0 } }, `${pctNum.toFixed(1)}%`)
                            : null),
                        pctNum !== null
                          ? h('div', { className: 'bm-sys-bar', style: { height: '6px' } },
                            h('div', {
                              className: 'bm-sys-bar-fill',
                              style: { width: `${pctNum}%`, transition: 'width 0.25s ease' },
                            }))
                          : null,
                        subParts.length > 0
                          ? h('div', { className: 'bm-muted', style: { fontSize: '10.5px', fontFamily: 'monospace' } }, subParts.join(' · '))
                          : null,
                        vmProvisioning && vmProvisioning.mirrorName
                          ? h('div', { className: 'bm-muted', style: { fontSize: '10.5px' } },
                            `当前节点：${vmProvisioning.mirrorName}${vmProvisioning.mirrorLatencyMs != null ? ` (${vmProvisioning.mirrorLatencyMs}ms)` : ''}`)
                          : null)
                      : null,
                    showMirrors
                      ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px' } },
                        h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '11px', fontWeight: 600 } },
                          h('span', null, '镜像源延迟测速'),
                          h('span', { className: 'bm-muted', style: { fontWeight: 400, fontSize: '10px' } },
                            backend === 'win-wsl2-microvm' ? 'Windows WSL2' : (backend === 'macos-vz-microvm' ? 'macOS MicroVM' : '自动优选最快源'))),
                        ...mirrors.map((m, idx) => {
                          const ok = Boolean(m && m.reachable && m.latencyMs != null)
                          const lat = ok ? Number(m.latencyMs) : null
                          const color = !ok ? '#ef4444' : (lat < 300 ? '#16a34a' : (lat < 900 ? '#d97706' : '#dc2626'))
                          const active = Boolean(vmProvisioning && vmProvisioning.mirrorName && vmProvisioning.mirrorName === m.name)
                          return h('div', {
                            key: m.id || String(idx),
                            style: {
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '6px',
                              fontSize: '10.5px',
                              padding: '2px 4px',
                              borderRadius: '4px',
                              background: active ? 'rgba(59, 130, 246, 0.12)' : 'transparent',
                            },
                          },
                            h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } },
                              `${idx === 0 && ok ? '★ ' : ''}${m.name || m.id}`),
                            h('span', { style: { fontFamily: 'monospace', fontWeight: 600, color, flexShrink: 0 } },
                              ok ? `${lat}ms` : '超时'))
                        }))
                      : null)
                })(),
                err ? h('div', { className: 'bm-error', style: { marginTop: '6px' } }, err) : null,
                !err && !props.hostScreenSupported && onRefreshHost
                  ? h('div', { style: { marginTop: '6px', display: 'flex', justifyContent: 'flex-end' } },
                    h('button', { type: 'button', className: 'bm-btn xs', onClick: onRefreshHost }, t('screen.refreshHost')))
                  : null,
                !err && props.hostScreenSupported && !gatewayAvailable && gatewayErr && !gatewayStarting
                  ? h('div', { className: 'bm-muted', style: { marginTop: '6px', fontSize: '11px', lineHeight: '1.35', wordBreak: 'break-word' } }, gatewayErr)
                  : null,
                (() => {
                  const host = (screenGateway && screenGateway.host) || systemInfo || null
                  if (!props.hostScreenSupported) return null
                  const cpu = host && host.cpu
                  const mem = host && host.memory
                  const disk = host && host.disk
                  const up = host && host.uptime
                  const memTotal = mem && mem.total_mb != null ? mem.total_mb : (host && host.limit_mb != null ? host.limit_mb : null)
                  const memAvail = mem && mem.available_mb != null ? mem.available_mb : (host && host.available_mb != null ? host.available_mb : null)
                  const memUsed = mem && mem.used_mb != null
                    ? mem.used_mb
                    : (memTotal != null && memAvail != null ? Math.max(0, memTotal - memAvail) : null)
                  const memPct = mem && mem.usage_percent != null
                    ? mem.usage_percent
                    : (memTotal != null && memTotal > 0 && memUsed != null ? Math.round((memUsed / memTotal) * 1000) / 10 : null)
                  const cpuPct = cpu && cpu.usage_percent != null ? cpu.usage_percent : null
                  const diskPct = disk && disk.usage_percent != null ? disk.usage_percent : null
                  const hasMetrics = cpuPct != null || memPct != null || diskPct != null
                  const isFallback = Boolean(host && (host.degraded || host.source === 'host-fallback'))
                  const miniBar = (pct) => {
                    const num = Number(pct)
                    const clamped = Number.isFinite(num) ? Math.max(0, Math.min(100, num)) : 0
                    return h('div', { className: 'bm-sys-bar' },
                      h('div', {
                        className: 'bm-sys-bar-fill',
                        'data-warn': clamped >= 75 && clamped < 90,
                        'data-crit': clamped >= 90,
                        style: { width: `${clamped}%` },
                      }))
                  }
                  const statusChip = gatewayAvailable
                    ? (host && host.cgroup === false ? t('system.cgroupOff') : t('system.online'))
                    : (isFallback ? t('system.fallbackMode') : t('system.waitingGateway'))
                  return h('div', { className: 'bm-host-mini' },
                    h('div', { className: 'bm-host-mini-head' },
                      h('span', { className: 'bm-host-mini-title', title: (host && host.hostname) || '' },
                        `${t('system.hostPanelTitle')}${host && host.hostname ? ` · ${host.hostname}` : ''}`),
                      onOpenSystemSettings
                        ? h('button', {
                          type: 'button',
                          className: 'bm-btn xs',
                          onClick: onOpenSystemSettings,
                        }, t('system.openDetails'))
                        : null),
                    h('div', { className: 'bm-host-mini-meta' },
                      h('span', { className: 'bm-act-chip' }, statusChip),
                      up && up.formatted ? h('span', null, `${t('system.uptime')} ${up.formatted}`) : null),
                    hasMetrics
                      ? h('div', { className: 'bm-host-mini-rows' },
                        h('div', { className: 'bm-host-mini-row' },
                          h('div', { className: 'bm-host-mini-row-top' },
                            h('span', null, `${t('system.cpu')}${cpu && cpu.cores ? ` (${cpu.cores}C)` : ''}`),
                            h('strong', null, cpuPct != null ? `${cpuPct}%` : '—')),
                          miniBar(cpuPct)),
                        h('div', { className: 'bm-host-mini-row' },
                          h('div', { className: 'bm-host-mini-row-top' },
                            h('span', null, t('system.memory')),
                            h('strong', null, memPct != null
                              ? `${memPct}%${memTotal != null ? ` · ${memUsed}/${memTotal}MB` : ''}`
                              : (memAvail != null ? `${t('system.available')} ${memAvail}MB` : '—'))),
                          miniBar(memPct)),
                        h('div', { className: 'bm-host-mini-row' },
                          h('div', { className: 'bm-host-mini-row-top' },
                            h('span', null, `${t('system.disk')}${disk && disk.path ? ` (${disk.path})` : ''}`),
                            h('strong', null, diskPct != null
                              ? `${diskPct}%${disk && disk.total_gb != null ? ` · ${disk.used_gb}/${disk.total_gb}G` : ''}`
                              : '—')),
                          miniBar(diskPct)))
                      : h('div', { className: 'bm-muted', style: { fontSize: '10.5px' } }, statusChip))
                })()),

              // Bottom section: Scheduled Tasks or Screen Files
              railTab === 'tasks'
                ? h('div', { style: { display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, gap: '10px' } },
                  h('div', { className: 'bm-rail-bothead' },
                    h(BotAvatarBadge, { bot, size: 'sm' }),
                    h('div', { className: 'bm-rail-botmeta' },
                      h('div', { className: 'bm-rail-botname' },
                        h('span', null, bot.name),
                        bot.role ? h('span', { className: 'bm-rail-botrole' }, `@${bot.role}`) : null),
                      h('span', { className: 'bm-rail-sub' }, t('detail.routines'))),
                    h('button', {
                      type: 'button', className: 'bm-rail-plus', title: t('screen.routinesNew'),
                      onClick: () => setCreatingRoutine(v => !v),
                    }, creatingRoutine ? '×' : '+')),
                  creatingRoutine
                    ? h(RoutineComposer, {
                      bot,
                      autoFocus: true,
                      onSubmit: saveNewRoutine,
                      onPreview: previewRoutine,
                      onCancel: () => setCreatingRoutine(false),
                    })
                    : null,
                  routines.length === 0 && !creatingRoutine
                    ? h('div', { className: 'bm-rail-empty' },
                      h('span', { style: { color: 'var(--dsw-alias-label-tertiary)', opacity: 0.7 } }, h(ClockGlyph, { size: 28 })),
                      h('div', { className: 'bm-rail-empty-title' }, t('screen.routinesEmptyTitle')),
                      h('div', { className: 'bm-rail-empty-desc' }, t('screen.routinesEmptyDesc')),
                      h('button', {
                        type: 'button', className: 'bm-btn primary', style: { marginTop: '6px' },
                        onClick: () => setCreatingRoutine(true),
                      }, t('screen.routinesNew')))
                    : h('div', { className: 'bm-routine-list' },
                      routines.map((rt) => {
                        const badge = routineBadge(rt, t)
                        const once = rt.schedule && rt.schedule.kind === 'at'
                        const meta = [
                          rt.enabled && rt.nextAt && !once ? `${t('routine.next')} ${routineStamp(rt.nextAt)}` : '',
                          rt.policy && rt.policy.repeat
                            ? t('routine.runsOf', { n: rt.runCount || 0, max: rt.policy.repeat })
                            : (rt.runCount ? t('routine.runsUsed', { n: rt.runCount }) : ''),
                          !rt.enabled && rt.pausedReason && rt.pausedReason !== 'completed' ? rt.pausedReason : '',
                        ].filter(Boolean).join(' · ')
                        return h('div', { key: rt.id, className: 'bm-rcard', 'data-off': !rt.enabled },
                          h('div', { className: 'bm-rcard-head' },
                            h('span', { className: 'bm-rcard-name', title: rt.name },
                              `${rt.origin && rt.origin.kind === 'bot' ? '🤖 ' : ''}${rt.name}`),
                            h('span', { className: 'bm-rcard-badge', 'data-state': badge.state }, badge.label)),
                          h('div', {
                            className: 'bm-rcard-when',
                            title: meta === '' ? routineSummary(rt, t) : `${routineSummary(rt, t)} · ${meta}`,
                          },
                            routineSummary(rt, t),
                            meta !== '' ? h('span', { className: 'bm-rcard-extra' }, ` · ${meta}`) : null),
                          h('div', { className: 'bm-rcard-prompt' }, rt.prompt),
                          h('div', { className: 'bm-rcard-acts' },
                            h('button', {
                              type: 'button', className: 'bm-btn small',
                              onClick: () => void onCommand('routine.run', { routineId: rt.id }),
                            }, t('routine.run')),
                            h('button', {
                              type: 'button', className: 'bm-btn small',
                              onClick: () => void onCommand('routine.toggle', { routineId: rt.id, enabled: !rt.enabled }),
                            }, rt.enabled ? t('routine.pause') : t('routine.resume')),
                            confirmingDelete === rt.id
                              ? h('button', {
                                type: 'button', className: 'bm-btn small primary',
                                onClick: () => { void onCommand('routine.delete', { routineId: rt.id }); setConfirmingDelete('') },
                              }, t('routine.deleteConfirm'))
                              : h('button', {
                                type: 'button', className: 'bm-btn small danger',
                                onClick: () => setConfirmingDelete(rt.id),
                              }, t('routine.delete')),
                            confirmingDelete === rt.id
                              ? h('button', {
                                type: 'button', className: 'bm-btn small',
                                onClick: () => setConfirmingDelete(''),
                              }, t('form.cancel'))
                              : null))
                      })))
                : h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
                  h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' } },
                    h('span', { className: 'bm-muted' }, t('screen.files')),
                    h('div', { style: { display: 'flex', gap: '4px' } },
                      h('button', { type: 'button', className: 'bm-btn small', onClick: () => void refreshFiles() }, t('settings.logsRefresh')),
                      h('button', { type: 'button', className: 'bm-btn small primary', onClick: () => fileInputRef.current && fileInputRef.current.click() }, t('screen.upload')),
                      h('input', {
                        ref: fileInputRef, type: 'file', hidden: true,
                        onChange: (e) => { const f = e.target.files && e.target.files[0]; if (f) void uploadScreenFile(f); e.target.value = '' },
                      }))),
                  files.length === 0
                    ? h('p', { className: 'bm-muted' }, t('screen.filesEmpty'))
                    : files.map(f => h('div', { key: f.name, className: 'bm-routine', style: { alignItems: 'center' } },
                      h('div', { className: 'bm-routine-text' },
                        h('span', { className: 'bm-routine-name' }, f.name),
                        h('span', { className: 'bm-routine-meta' }, `${Math.max(1, Math.round((f.size || 0) / 1024))} KB`)),
                      h('a', {
                        className: 'bm-btn small',
                        href: botmodeApi(`screen/file?botId=${encodeURIComponent(bot.id)}&name=${encodeURIComponent(f.name)}`),
                        download: f.name,
                        style: { textDecoration: 'none' },
                      }, t('rich.download')))))))
        }

