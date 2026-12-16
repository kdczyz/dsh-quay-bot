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

        function ProfileRowIcon({ kind }) {
          const common = { width: 17, height: 17, viewBox: '0 0 20 20', fill: 'none', 'aria-hidden': true }
          if (kind === 'host') {
            return h('span', { className: 'bm-prof-ricon', 'data-tone': 'blue' },
              h('svg', common,
                h('rect', { x: 2.5, y: 3.5, width: 15, height: 10.5, rx: 2, stroke: 'currentColor', strokeWidth: '1.5' }),
                h('path', { d: 'M6 10.5l2.2-2.6 2 1.8 3.6-3.7', stroke: 'currentColor', strokeWidth: '1.5', strokeLinecap: 'round', strokeLinejoin: 'round' }),
                h('path', { d: 'M7 16.5h6', stroke: 'currentColor', strokeWidth: '1.5', strokeLinecap: 'round' })))
          }
          if (kind === 'files') {
            return h('span', { className: 'bm-prof-ricon', 'data-tone': 'sky' },
              h('svg', common,
                h('path', { d: 'M2.8 6.2A1.8 1.8 0 0 1 4.6 4.4h3.5l1.6 1.8h5.7a1.8 1.8 0 0 1 1.8 1.8v6.2a1.8 1.8 0 0 1-1.8 1.8H4.6a1.8 1.8 0 0 1-1.8-1.8V6.2Z', stroke: 'currentColor', strokeWidth: '1.5', strokeLinejoin: 'round' })))
          }
          if (kind === 'remote') {
            return h('span', { className: 'bm-prof-ricon', 'data-tone': 'teal' },
              h('svg', common,
                h('circle', { cx: 10, cy: 10, r: 7, stroke: 'currentColor', strokeWidth: '1.5' }),
                h('path', { d: 'M3.4 10h13.2M10 3c2.2 2.2 2.2 11.8 0 14M10 3c-2.2 2.2-2.2 11.8 0 14', stroke: 'currentColor', strokeWidth: '1.35' })))
          }
          if (kind === 'vault') {
            return h('span', { className: 'bm-prof-ricon', 'data-tone': 'amber' },
              h('svg', common,
                h('rect', { x: 2.8, y: 4.8, width: 14.4, height: 10.4, rx: 2.2, stroke: 'currentColor', strokeWidth: '1.5' }),
                h('path', { d: 'M2.8 8.4h14.4', stroke: 'currentColor', strokeWidth: '1.5' }),
                h('circle', { cx: 6.4, cy: 11.8, r: 1.1, fill: 'currentColor' })))
          }
          if (kind === 'apps') {
            return h('span', { className: 'bm-prof-ricon', 'data-tone': 'neutral' },
              h('svg', common,
                h('path', { d: 'M10 2.6L16.4 6.3v7.4L10 17.4l-6.4-3.7V6.3L10 2.6Z', stroke: 'currentColor', strokeWidth: '1.45', strokeLinejoin: 'round' }),
                h('path', { d: 'M10 10v7.4M10 10l6.4-3.7M10 10L3.6 6.3', stroke: 'currentColor', strokeWidth: '1.35' })))
          }
          if (kind === 'routines') {
            return h('span', { className: 'bm-prof-ricon', 'data-tone': 'neutral' },
              h('svg', common,
                h('circle', { cx: 10, cy: 10.4, r: 6.2, stroke: 'currentColor', strokeWidth: '1.45' }),
                h('path', { d: 'M10 7.2v3.4l2.3 1.4M8 2.8h4', stroke: 'currentColor', strokeWidth: '1.45', strokeLinecap: 'round', strokeLinejoin: 'round' })))
          }
          if (kind === 'memory') {
            return h('span', { className: 'bm-prof-ricon', 'data-tone': 'neutral' },
              h('svg', common,
                h('ellipse', { cx: 10, cy: 5.5, rx: 5.8, ry: 2.4, stroke: 'currentColor', strokeWidth: '1.45' }),
                h('path', { d: 'M4.2 5.5v9c0 1.3 2.6 2.4 5.8 2.4s5.8-1.1 5.8-2.4v-9', stroke: 'currentColor', strokeWidth: '1.45' }),
                h('path', { d: 'M4.2 10c0 1.3 2.6 2.4 5.8 2.4s5.8-1.1 5.8-2.4', stroke: 'currentColor', strokeWidth: '1.35' })))
          }
          return h('span', { className: 'bm-prof-ricon', 'data-tone': 'neutral' },
            h('svg', common,
              h('path', { d: 'M4 5.5h12a1.5 1.5 0 0 1 1.5 1.5v6.5A1.5 1.5 0 0 1 16 15H8.5L5 17.4V15H4a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 4 5.5Z', stroke: 'currentColor', strokeWidth: '1.45', strokeLinejoin: 'round' })))
        }

        function RightScreenPanel(props) {
          const t = useT()
          const {
            bot, screen, screenGateway, systemInfo, gatewayAvailable, routines,
            onCommand, onOpenTakeover, onOpenTerminal, onRefreshHost, onOpenSystemSettings,
            onOpenSettings, onOpenRemote, onOpenDetail, onCloseRail, onNewChat, onEditBot,
            sessionCount = 1, skillsCount = 0, memoryLabel = '',
          } = props
          const [shotTick, setShotTick] = useState(0)
          const [busy, setBusy] = useState(false)
          const [err, setErr] = useState('')
          const [files, setFiles] = useState([])
          const [filesLoaded, setFilesLoaded] = useState(false)
          const [filesOpen, setFilesOpen] = useState(false)
          const [hostOpen, setHostOpen] = useState(false)
          const [routinesOpen, setRoutinesOpen] = useState(false)
          const [creatingRoutine, setCreatingRoutine] = useState(false)
          const [confirmingDelete, setConfirmingDelete] = useState('')
          const [settingUpVm, setSettingUpVm] = useState(false)
          const [setupNotice, setSetupNotice] = useState('')
          const [headMenuOpen, setHeadMenuOpen] = useState(false)
          const [compMenuOpen, setCompMenuOpen] = useState(false)
          const [termRunning, setTermRunning] = useState(false)
          const [termBusy, setTermBusy] = useState(false)
          const fileInputRef = useRef(null)
          const headMenuRef = useRef(null)
          const compMenuRef = useRef(null)

          useEffect(() => {
            if (!headMenuOpen && !compMenuOpen) return undefined
            const onDown = (ev) => {
              if (headMenuOpen && headMenuRef.current && !headMenuRef.current.contains(ev.target)) setHeadMenuOpen(false)
              if (compMenuOpen && compMenuRef.current && !compMenuRef.current.contains(ev.target)) setCompMenuOpen(false)
            }
            const onKey = (ev) => { if (ev.key === 'Escape') { setHeadMenuOpen(false); setCompMenuOpen(false) } }
            document.addEventListener('mousedown', onDown)
            document.addEventListener('keydown', onKey)
            return () => {
              document.removeEventListener('mousedown', onDown)
              document.removeEventListener('keydown', onKey)
            }
          }, [headMenuOpen, compMenuOpen])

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

          const runOneClickSetup = async () => {
            if (settingUpVm) return
            setCompMenuOpen(false)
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

          // 终端状态轮询（轻量）：跟随 Bot 切换刷新。
          const refreshTerminalStatus = useCallback(async () => {
            if (!bot || !onCommand) return
            try {
              const res = await fetch(botmodeApi(`terminal/status?botId=${encodeURIComponent(bot.id)}`), { credentials: 'include', cache: 'no-store' })
              const data = await res.json()
              if (data && data.ok) setTermRunning(Boolean(data.running))
            } catch (_e) { /* ignore */ }
          }, [bot && bot.id, onCommand])
          useEffect(() => {
            setTermRunning(false)
            void refreshTerminalStatus()
            const timer = window.setInterval(() => { void refreshTerminalStatus() }, 4000)
            return () => window.clearInterval(timer)
          }, [refreshTerminalStatus])

          const toggleTerminal = async () => {
            if (termBusy) return
            setTermBusy(true)
            setErr('')
            try {
              if (termRunning) {
                await onCommand('terminal.stop', { botId: bot.id })
                setTermRunning(false)
              } else {
                await onCommand('terminal.start', { botId: bot.id })
                setTermRunning(true)
                if (onOpenTerminal) onOpenTerminal(bot)
              }
            } catch (e) {
              setErr(e && e.message ? e.message : String(e))
            } finally { setTermBusy(false) }
          }

          const refreshFiles = async () => {
            if (!bot) return
            try {
              const res = await fetch(botmodeApi(`screen/files?botId=${encodeURIComponent(bot.id)}`), { credentials: 'include', cache: 'no-store' })
              const data = await res.json()
              if (data && data.ok) {
                setFiles(data.files || [])
                setFilesLoaded(true)
              }
            } catch (_e) { /* ignore */ }
          }

          useEffect(() => {
            if (filesOpen) void refreshFiles()
          }, [filesOpen, bot && bot.id])

          const runScreenCmd = async (type, extra = {}) => {
            setCompMenuOpen(false)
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
            if (busy || !props.hostScreenSupported || (!gatewayAvailable && !autoStartable)) return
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

          const screenBadge = !props.hostScreenSupported
            ? { text: t('profile.statusOffline'), tone: 'muted' }
            : gatewayStarting
              ? { text: t('profile.statusStarting'), tone: 'info' }
              : !gatewayAvailable
                ? { text: t('profile.statusOffline'), tone: 'muted' }
                : !isRunning
                  ? (hasSavedSession ? { text: t('profile.statusSaved'), tone: 'info' } : { text: t('profile.statusOff'), tone: 'muted' })
                  : screenState === 'NEED_HUMAN'
                    ? { text: t('profile.statusNeedHuman'), tone: 'warn' }
                    : screenState === 'HUMAN_TAKEOVER'
                      ? { text: t('profile.statusTakeover'), tone: 'warn' }
                      : { text: t('profile.statusRunning'), tone: 'ok' }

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
            setRoutinesOpen(true)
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

          // Host metrics summary
          const host = (screenGateway && screenGateway.host) || systemInfo || null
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
          const statusChip = gatewayAvailable
            ? (host && host.cgroup === false ? t('system.cgroupOff') : t('system.online'))
            : (isFallback ? t('system.fallbackMode') : t('system.waitingGateway'))
          const hostSummaryText = hasMetrics
            ? [cpuPct != null ? `CPU ${Math.round(cpuPct)}%` : '', memPct != null ? `${t('system.memory').slice(0, 2)} ${Math.round(memPct)}%` : ''].filter(Boolean).join(' · ')
            : statusChip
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

          const showRoutinesDrawer = creatingRoutine || routinesOpen || routines.length > 0

          return h('aside', {
            className: 'bm-right-rail bm-prof-rail',
            style: props.width ? { width: `${Math.round(props.width)}px`, flex: 'none' } : undefined,
          },
            /* Top header: 个人资料 + [edit] [···] [>|] */
            h('div', { className: 'bm-prof-head' },
              h('span', { className: 'bm-prof-head-title' }, t('profile.title')),
              h('div', { className: 'bm-prof-head-acts' },
                onOpenSettings
                  ? h('button', {
                    type: 'button',
                    className: 'bm-prof-hbtn',
                    title: t('profile.settings'),
                    'aria-label': t('profile.settings'),
                    onClick: () => onOpenSettings('soul'),
                  }, h('svg', { width: 15, height: 15, viewBox: '0 0 18 18', fill: 'none', 'aria-hidden': true },
                    h('path', { d: 'M9 3.5v7.5M6 6.2L9 3.2l3 3', stroke: 'currentColor', strokeWidth: '1.4', strokeLinecap: 'round', strokeLinejoin: 'round' }),
                    h('path', { d: 'M4 11.2v2.4a1.4 1.4 0 0 0 1.4 1.4h7.2a1.4 1.4 0 0 0 1.4-1.4v-2.4', stroke: 'currentColor', strokeWidth: '1.4', strokeLinecap: 'round' })))
                  : null,
                h('div', { className: 'bm-prof-menu-wrap', ref: headMenuRef },
                  h('button', {
                    type: 'button',
                    className: 'bm-prof-hbtn',
                    title: t('profile.moreActions'),
                    'aria-label': t('profile.moreActions'),
                    'aria-expanded': headMenuOpen ? 'true' : 'false',
                    onClick: () => setHeadMenuOpen(v => !v),
                  }, h('svg', { width: 15, height: 15, viewBox: '0 0 18 18', fill: 'none', 'aria-hidden': true },
                    h('circle', { cx: 4, cy: 9, r: 1.25, fill: 'currentColor' }),
                    h('circle', { cx: 9, cy: 9, r: 1.25, fill: 'currentColor' }),
                    h('circle', { cx: 14, cy: 9, r: 1.25, fill: 'currentColor' }))),
                  headMenuOpen
                    ? h('div', { className: 'bm-prof-menu', role: 'menu' },
                      onEditBot
                        ? h('button', { type: 'button', className: 'bm-prof-menu-item', onClick: () => { setHeadMenuOpen(false); onEditBot(bot) } }, t('profile.editBot'))
                        : null,
                      onNewChat
                        ? h('button', { type: 'button', className: 'bm-prof-menu-item', onClick: () => { setHeadMenuOpen(false); onNewChat() } }, t('profile.newChat'))
                        : null,
                      onOpenDetail
                        ? h('button', { type: 'button', className: 'bm-prof-menu-item', onClick: () => { setHeadMenuOpen(false); onOpenDetail() } }, t('profile.sessions'))
                        : null,
                      onOpenSystemSettings
                        ? h('button', { type: 'button', className: 'bm-prof-menu-item', onClick: () => { setHeadMenuOpen(false); onOpenSystemSettings() } }, t('settings.system'))
                        : null)
                    : null),
                onCloseRail
                  ? h('button', {
                    type: 'button',
                    className: 'bm-prof-hbtn',
                    title: t('profile.collapseRail'),
                    'aria-label': t('profile.collapseRail'),
                    onClick: onCloseRail,
                  }, h('svg', { width: 15, height: 15, viewBox: '0 0 18 18', fill: 'none', 'aria-hidden': true },
                    h('rect', { x: 2.5, y: 3, width: 13, height: 12, rx: 2.2, stroke: 'currentColor', strokeWidth: '1.35' }),
                    h('path', { d: 'M11 3v12M6.8 7l2 2-2 2', stroke: 'currentColor', strokeWidth: '1.35', strokeLinecap: 'round', strokeLinejoin: 'round' })))
                  : null)),

            /* Scrollable profile body */
            h('div', { className: 'bm-prof-body' },
              /* Centered Bot avatar + name */
              h('div', { className: 'bm-prof-hero' },
                h(BotAvatarBadge, { bot, px: 64, animated: true }),
                h('div', { className: 'bm-prof-hero-name' }, bot.name),
                bot.role ? h('div', { className: 'bm-prof-hero-role' }, bot.role) : null),

              /* Computer / Virtual Screen section */
              h('div', { className: 'bm-prof-comp' },
                h('div', { className: 'bm-prof-comp-head' },
                  h('span', { className: 'bm-prof-comp-title' }, t('profile.computer', { name: bot.name })),
                  h('span', { className: 'bm-prof-badge', 'data-tone': screenBadge.tone }, screenBadge.text),
                  props.hostScreenSupported && (gatewayAvailable || autoStartable || canOneClickSetup)
                    ? h('div', { className: 'bm-prof-menu-wrap bm-prof-comp-more', ref: compMenuRef },
                      h('button', {
                        type: 'button',
                        className: 'bm-prof-hbtn',
                        title: t('profile.screenActions'),
                        'aria-label': t('profile.screenActions'),
                        onClick: () => setCompMenuOpen(v => !v),
                      }, h('svg', { width: 15, height: 15, viewBox: '0 0 18 18', fill: 'none', 'aria-hidden': true },
                        h('circle', { cx: 4, cy: 9, r: 1.25, fill: 'currentColor' }),
                        h('circle', { cx: 9, cy: 9, r: 1.25, fill: 'currentColor' }),
                        h('circle', { cx: 14, cy: 9, r: 1.25, fill: 'currentColor' }))),
                      compMenuOpen
                        ? h('div', { className: 'bm-prof-menu', role: 'menu' },
                          (gatewayAvailable || autoStartable)
                            ? (!isRunning
                              ? h('button', { type: 'button', className: 'bm-prof-menu-item', disabled: busy, onClick: () => void startOnly() }, t('screen.start'))
                              : h('button', { type: 'button', className: 'bm-prof-menu-item', disabled: busy, onClick: () => void runScreenCmd('screen.stop') }, t('screen.stop')))
                            : null,
                          isRunning
                            ? h('button', { type: 'button', className: 'bm-prof-menu-item danger', disabled: busy, onClick: () => void runScreenCmd('screen.brake') }, t('screen.brake'))
                            : null,
                          canOneClickSetup
                            ? h('button', { type: 'button', className: 'bm-prof-menu-item', disabled: settingUpVm, onClick: () => void runOneClickSetup() }, settingUpVm ? '正在启用 WSL2…' : '一键启用 WSL2')
                            : null)
                        : null)
                    : null),

                /* Screen preview thumbnail — kept as-is (backdrop color unchanged).
                   Clicking it now opens the workspace terminal instead of screen takeover. */
                h('div', {
                  className: 'bm-screen-card bm-prof-screen-card',
                  'data-state': isRunning ? screenState : 'STOPPED',
                  role: 'button',
                  tabIndex: 0,
                  onClick: () => void triggerTakeover(),
                  onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void triggerTakeover() } },
                },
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
                    : h('div', { className: 'bm-prof-screen-empty' },
                      h(MonitorGlyph, { size: 28 }),
                      h('span', null, screenBadge.text)),
                  isRunning && screen && screen.display
                    ? h('span', { className: 'bm-screen-overlay-badge' }, `${screen.display} · ${fmtScreenBytes(screen.memory_bytes)}`)
                    : null,
                  h('span', { className: 'bm-prof-screen-hover' }, t('screen.takeover'))),

                /* Action bar: Terminal button (opens a new terminal window/tab) +
                   Start/Stop toggle. The old "take over virtual screen" CTA is gone. */
                h('div', { className: 'bm-prof-comp-actions' },
                  h('button', {
                    type: 'button',
                    className: 'bm-prof-comp-cta',
                    onClick: () => { if (onOpenTerminal) onOpenTerminal(bot) },
                  },
                    h(TerminalGlyph, { size: 16 }),
                    h('span', { className: 'bm-prof-comp-cta-label' }, t('profile.terminalBtn')),
                    h('span', { className: 'bm-prof-chev', 'aria-hidden': true }, '›')),
                  h('button', {
                    type: 'button',
                    className: 'bm-prof-comp-toggle',
                    'data-running': termRunning ? 'true' : undefined,
                    disabled: termBusy,
                    title: t(termRunning ? 'profile.terminalStop' : 'profile.terminalStart'),
                    onClick: () => void toggleTerminal(),
                  }, termBusy ? '…' : (termRunning ? h(StopGlyph, { size: 15 }) : h(PlayGlyph, { size: 15 })))),

                setupNotice
                  ? h('div', { className: 'bm-prof-notice' }, setupNotice)
                  : null,

                (() => {
                  const showProv = provisioningActive || provPhase === 'reboot_required' || (provPhase === 'error' && Boolean(vmProvisioning && vmProvisioning.error))
                  if (!showProv) return null
                  const isProvError = provPhase === 'error'
                  const pctNum = !isProvError && vmProvisioning && typeof vmProvisioning.percent === 'number' && Number.isFinite(vmProvisioning.percent)
                    ? Math.max(0, Math.min(100, vmProvisioning.percent))
                    : null
                  const phaseTitleMap = {
                    probing: '正在初始化虚拟屏环境…',
                    probing_mirrors: '正在初始化虚拟屏环境…',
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
                    : ((vmProvisioning && vmProvisioning.message) || phaseTitleMap[provPhase] || '正在初始化虚拟屏…')
                  const speedText = !isProvError && vmProvisioning ? fmtSpeed(vmProvisioning.speedBps) : ''
                  const etaText = !isProvError && vmProvisioning ? fmtEta(vmProvisioning.etaSec) : ''
                  const hasBytes = Boolean(!isProvError && vmProvisioning && Number(vmProvisioning.downloadedBytes) > 0)
                  const bytesText = hasBytes
                    ? (Number(vmProvisioning.totalBytes) > 0
                      ? `${fmtBytesMb(vmProvisioning.downloadedBytes)} / ${fmtBytesMb(vmProvisioning.totalBytes)}`
                      : fmtBytesMb(vmProvisioning.downloadedBytes))
                    : ''
                  const subParts = [bytesText, speedText, etaText].filter(Boolean)
                  return h('div', { className: 'bm-host-mini', style: { marginTop: '8px' } },
                    h('div', { style: { display: 'flex', flexDirection: 'column', gap: '5px' } },
                      h('div', { style: { display: 'flex', alignItems: isProvError ? 'flex-start' : 'center', justifyContent: 'space-between', gap: '8px', fontSize: '12px' } },
                        h('span', {
                          style: isProvError
                            ? { fontWeight: 600, color: 'var(--bm-danger, #dc2626)', lineHeight: '1.4', whiteSpace: 'normal', wordBreak: 'break-word' }
                            : { fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
                          title: titleText,
                        }, titleText),
                        pctNum !== null
                          ? h('strong', { style: { fontFamily: 'monospace', fontSize: '12px', flexShrink: 0 } }, `${pctNum.toFixed(1)}%`)
                          : null),
                      pctNum !== null
                        ? h('div', { className: 'bm-sys-bar', style: { height: '5px' } },
                          h('div', { className: 'bm-sys-bar-fill', style: { width: `${pctNum}%`, transition: 'width 0.25s ease' } }))
                        : null,
                      subParts.length > 0
                        ? h('div', { className: 'bm-muted', style: { fontSize: '11px', fontFamily: 'monospace' } }, subParts.join(' · '))
                        : null))
                })(),

                err ? h('div', { className: 'bm-error', style: { marginTop: '8px' } }, err) : null,
                !err && props.hostScreenSupported && !gatewayAvailable && gatewayErr && !gatewayStarting
                  ? h('div', { className: 'bm-muted', style: { marginTop: '6px', fontSize: '11.5px', lineHeight: '1.4', wordBreak: 'break-word' } }, gatewayErr)
                  : null),

              /* Section 1: Assets & Host (资产) */
              h('div', { className: 'bm-prof-section' },
                h('div', { className: 'bm-prof-section-label' }, t('profile.assets')),
                h('div', { className: 'bm-prof-list' },
                  /* Row: Host Performance */
                  props.hostScreenSupported
                    ? h('div', { className: 'bm-prof-item-wrap' },
                      h('button', {
                        type: 'button',
                        className: 'bm-prof-row',
                        'aria-expanded': hostOpen ? 'true' : 'false',
                        onClick: () => setHostOpen(v => !v),
                      },
                        h(ProfileRowIcon, { kind: 'host' }),
                        h('span', { className: 'bm-prof-row-label' }, t('profile.hostMetrics')),
                        h('span', { className: 'bm-prof-row-val' }, hostSummaryText),
                        h('span', { className: 'bm-prof-chev', 'data-open': hostOpen ? 'true' : undefined }, '›')),
                      hostOpen
                        ? h('div', { className: 'bm-prof-drawer' },
                          h('div', { className: 'bm-host-mini', style: { marginTop: 0 } },
                            h('div', { className: 'bm-host-mini-head' },
                              h('span', { className: 'bm-host-mini-title', title: (host && host.hostname) || '' },
                                `${(host && host.hostname) || t('system.hostPanelTitle')}`),
                              onOpenSystemSettings
                                ? h('button', { type: 'button', className: 'bm-btn xs', onClick: onOpenSystemSettings }, t('system.openDetails'))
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
                              : h('div', { className: 'bm-muted', style: { fontSize: '11.5px' } }, statusChip)))
                        : null)
                    : null,

                  /* Row: Screen Files Transfer */
                  h('div', { className: 'bm-prof-item-wrap' },
                    h('button', {
                      type: 'button',
                      className: 'bm-prof-row',
                      'aria-expanded': filesOpen ? 'true' : 'false',
                      onClick: () => setFilesOpen(v => !v),
                    },
                      h(ProfileRowIcon, { kind: 'files' }),
                      h('span', { className: 'bm-prof-row-label' }, t('profile.screenFiles')),
                      h('span', { className: 'bm-prof-row-val' }, filesLoaded ? t('profile.filesCount', { n: files.length }) : t('profile.viewFiles')),
                      h('span', { className: 'bm-prof-chev', 'data-open': filesOpen ? 'true' : undefined }, '›')),
                    filesOpen
                      ? h('div', { className: 'bm-prof-drawer' },
                        h('div', { className: 'bm-prof-files-head' },
                          h('span', { className: 'bm-muted' }, t('screen.files')),
                          h('div', { style: { display: 'flex', gap: '6px' } },
                            h('button', { type: 'button', className: 'bm-btn xs', onClick: () => void refreshFiles() }, t('remote.refresh')),
                            h('button', { type: 'button', className: 'bm-btn xs primary', onClick: () => fileInputRef.current && fileInputRef.current.click() }, t('screen.upload')),
                            h('input', {
                              ref: fileInputRef, type: 'file', hidden: true,
                              onChange: (e) => { const f = e.target.files && e.target.files[0]; if (f) void uploadScreenFile(f); e.target.value = '' },
                            }))),
                        files.length === 0
                          ? h('p', { className: 'bm-muted', style: { margin: '4px 0 0' } }, t('screen.filesEmpty'))
                          : h('div', { className: 'bm-prof-files-list' },
                            files.map(f => h('div', { key: f.name, className: 'bm-routine', style: { alignItems: 'center' } },
                              h('div', { className: 'bm-routine-text' },
                                h('span', { className: 'bm-routine-name' }, f.name),
                                h('span', { className: 'bm-routine-meta' }, `${Math.max(1, Math.round((f.size || 0) / 1024))} KB`)),
                              h('a', {
                                className: 'bm-btn xs',
                                href: botmodeApi(`screen/file?botId=${encodeURIComponent(bot.id)}&name=${encodeURIComponent(f.name)}`),
                                download: f.name,
                                style: { textDecoration: 'none' },
                              }, t('rich.download'))))))
                      : null),

                  /* Row: Remote Access */
                  onOpenRemote
                    ? h('div', { className: 'bm-prof-item-wrap' },
                      h('button', {
                        type: 'button',
                        className: 'bm-prof-row',
                        onClick: onOpenRemote,
                      },
                        h(ProfileRowIcon, { kind: 'remote' }),
                        h('span', { className: 'bm-prof-row-label' }, t('profile.remote')),
                        h('span', { className: 'bm-prof-row-val' }, t('profile.manage')),
                        h('span', { className: 'bm-prof-chev' }, '›')))
                    : null,

                  /* Row: Password Vault with + 添加 pill button */
                  onOpenSettings
                    ? h('div', { className: 'bm-prof-item-wrap' },
                      h('div', { className: 'bm-prof-row bm-prof-row-static' },
                        h(ProfileRowIcon, { kind: 'vault' }),
                        h('span', { className: 'bm-prof-row-label' }, t('profile.vault')),
                        h('button', {
                          type: 'button',
                          className: 'bm-prof-add-btn',
                          onClick: () => onOpenSettings('vault'),
                        }, `+ ${t('profile.add')}`)))
                    : null)),

              /* Section 2: Configuration (配置) */
              h('div', { className: 'bm-prof-section' },
                h('div', { className: 'bm-prof-section-label' }, t('profile.config')),
                h('div', { className: 'bm-prof-list' },
                  /* Row: Skills & MCP (replaces 应用) */
                  onOpenSettings
                    ? h('div', { className: 'bm-prof-item-wrap' },
                      h('button', {
                        type: 'button',
                        className: 'bm-prof-row',
                        onClick: () => onOpenSettings('skills'),
                      },
                        h(ProfileRowIcon, { kind: 'apps' }),
                        h('span', { className: 'bm-prof-row-label' }, t('profile.skillsMcp')),
                        skillsCount > 0
                          ? h('span', { className: 'bm-prof-row-val' }, t('profile.itemsCount', { n: skillsCount }))
                          : null,
                        h('span', { className: 'bm-prof-chev' }, '›')))
                    : null,

                  /* Row: Routines / Automation (replaces 自动化 + 添加) */
                  h('div', { className: 'bm-prof-item-wrap' },
                    h('div', { className: 'bm-prof-row bm-prof-row-static' },
                      h('button', {
                        type: 'button',
                        className: 'bm-prof-row-main',
                        onClick: () => setRoutinesOpen(v => !v),
                      },
                        h(ProfileRowIcon, { kind: 'routines' }),
                        h('span', { className: 'bm-prof-row-label' }, t('detail.routines')),
                        routines.length > 0
                          ? h('span', { className: 'bm-prof-count-pill' }, String(routines.length))
                          : null),
                      h('button', {
                        type: 'button',
                        className: 'bm-prof-add-btn',
                        onClick: () => {
                          setCreatingRoutine(v => !v)
                          setRoutinesOpen(true)
                        },
                      }, creatingRoutine ? t('form.cancel') : `+ ${t('profile.add')}`)),
                    showRoutinesDrawer
                      ? h('div', { className: 'bm-prof-drawer' },
                        creatingRoutine
                          ? h(RoutineComposer, {
                            bot,
                            autoFocus: true,
                            onSubmit: saveNewRoutine,
                            onPreview: previewRoutine,
                            onCancel: () => setCreatingRoutine(false),
                          })
                          : null,
                        routines.length > 0
                          ? h('div', { className: 'bm-routine-list' },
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
                                    type: 'button', className: 'bm-btn xs',
                                    onClick: () => void onCommand('routine.run', { routineId: rt.id }),
                                  }, t('routine.run')),
                                  h('button', {
                                    type: 'button', className: 'bm-btn xs',
                                    onClick: () => void onCommand('routine.toggle', { routineId: rt.id, enabled: !rt.enabled }),
                                  }, rt.enabled ? t('routine.pause') : t('routine.resume')),
                                  confirmingDelete === rt.id
                                    ? h('button', {
                                      type: 'button', className: 'bm-btn xs primary',
                                      onClick: () => { void onCommand('routine.delete', { routineId: rt.id }); setConfirmingDelete('') },
                                    }, t('routine.deleteConfirm'))
                                    : h('button', {
                                      type: 'button', className: 'bm-btn xs danger',
                                      onClick: () => setConfirmingDelete(rt.id),
                                    }, t('routine.delete')),
                                  confirmingDelete === rt.id
                                    ? h('button', {
                                      type: 'button', className: 'bm-btn xs',
                                      onClick: () => setConfirmingDelete(''),
                                    }, t('form.cancel'))
                                    : null))
                            }))
                          : null)
                      : null),

                  /* Row: Memory Hub */
                  onOpenSettings
                    ? h('div', { className: 'bm-prof-item-wrap' },
                      h('button', {
                        type: 'button',
                        className: 'bm-prof-row',
                        onClick: () => onOpenSettings('memory'),
                      },
                        h(ProfileRowIcon, { kind: 'memory' }),
                        h('span', { className: 'bm-prof-row-label' }, t('profile.memory')),
                        memoryLabel ? h('span', { className: 'bm-prof-row-val' }, memoryLabel) : null,
                        h('span', { className: 'bm-prof-chev' }, '›')))
                    : null,

                  /* Row: Sessions & Bot Details */
                  onOpenDetail
                    ? h('div', { className: 'bm-prof-item-wrap' },
                      h('button', {
                        type: 'button',
                        className: 'bm-prof-row',
                        onClick: onOpenDetail,
                      },
                        h(ProfileRowIcon, { kind: 'sessions' }),
                        h('span', { className: 'bm-prof-row-label' }, t('profile.sessions')),
                        h('span', { className: 'bm-prof-row-val' }, t('profile.sessionsCount', { n: sessionCount })),
                        h('span', { className: 'bm-prof-chev' }, '›')))
                    : null))))
        }

