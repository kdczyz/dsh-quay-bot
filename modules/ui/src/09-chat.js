        function ChevronDownIcon({ size = 12 }) {
          return h('svg', {
            width: size, height: size, viewBox: '0 0 12 12', fill: 'none', 'aria-hidden': true,
          }, h('path', {
            d: 'M3 4.5L6 7.5L9 4.5',
            stroke: 'currentColor', strokeWidth: '1.5', strokeLinecap: 'round', strokeLinejoin: 'round',
          }))
        }

        function CheckIcon({ size = 14 }) {
          return h('svg', {
            width: size, height: size, viewBox: '0 0 14 14', fill: 'none', 'aria-hidden': true,
          }, h('path', {
            d: 'M2.75 7.25L5.75 10.25L11.25 4.25',
            stroke: 'currentColor', strokeWidth: '1.5', strokeLinecap: 'round', strokeLinejoin: 'round',
          }))
        }

        function PermissionShieldIcon({ preset, size = 14 }) {
          const outline = 'M6.59624 2.14853C7.50155 1.80917 8.49914 1.80919 9.40444 2.14859L13.9245 3.84317V7.11961C13.9245 11.6089 10.5565 13.5975 8.00035 14.5779C5.44423 13.5975 2.07544 11.6089 2.07544 7.11961V3.84317L6.59624 2.14853Z'
          if (preset === 'danger-full-access') {
            return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
              h('path', { d: outline, stroke: 'currentColor', strokeWidth: '1.15', strokeLinejoin: 'round' }),
              h('path', { d: 'M8 4.4V9.6', stroke: 'currentColor', strokeWidth: '1.2', strokeLinecap: 'round' }),
              h('path', { d: 'M8 10.9V11.8', stroke: 'currentColor', strokeWidth: '1.3', strokeLinecap: 'round' }))
          }
          if (preset === 'read-only') {
            return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
              h('path', { d: outline, stroke: 'currentColor', strokeWidth: '1.15', strokeLinejoin: 'round' }),
              h('path', { d: 'M5.1 8.15L7.15 10.2C7.24 10.29 7.38 10.28 7.46 10.19L11.4 5.7', stroke: 'currentColor', strokeWidth: '1.15', strokeLinecap: 'round', strokeLinejoin: 'round' }))
          }
          return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
            h('path', { d: outline, stroke: 'currentColor', strokeWidth: '1.15', strokeLinejoin: 'round' }),
            h('path', { d: 'M5.6 10.2L6.3 7.9L9.65 4.55L11.15 6.05L7.8 9.4L5.6 10.2Z', stroke: 'currentColor', strokeWidth: '1.05', strokeLinejoin: 'round' }))
        }

        function RailToggleIcon({ size = 16 }) {
          return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
            h('rect', { x: 2, y: 2.5, width: 12, height: 11, rx: 2.2, stroke: 'currentColor', strokeWidth: '1.25' }),
            h('circle', { cx: 8, cy: 6.7, r: 1.7, stroke: 'currentColor', strokeWidth: '1.2' }),
            h('path', { d: 'M5.2 11.4c.55-1.35 1.55-2 2.8-2s2.25.65 2.8 2', stroke: 'currentColor', strokeWidth: '1.2', strokeLinecap: 'round' }))
        }

        function SidebarToggleIcon({ size = 16 }) {
          return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
            h('rect', { x: 2, y: 2.5, width: 12, height: 11, rx: 2, stroke: 'currentColor', strokeWidth: '1.25' }),
            h('path', { d: 'M5.75 2.5V13.5', stroke: 'currentColor', strokeWidth: '1.25' }))
        }

        function PlusCircleIcon({ size = 15 }) {
          return h('svg', { width: size, height: size, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
            h('circle', { cx: 8, cy: 8, r: 6.25, stroke: 'currentColor', strokeWidth: '1.25' }),
            h('path', { d: 'M8 5.25V10.75M5.25 8H10.75', stroke: 'currentColor', strokeWidth: '1.25', strokeLinecap: 'round' }))
        }

        function PermissionPicker(props) {
          const t = useT()
          const [open, setOpen] = useState(false)
          const [saving, setSaving] = useState(false)
          const rootRef = useRef(null)
          const currentPreset = permissionPresetOf(props.bot && props.bot.approvalPolicy)
          const options = [
            { id: 'read-only', label: t('perm.readOnly'), desc: t('perm.readOnlyDesc') },
            { id: 'workspace-write', label: t('perm.workspaceWrite'), desc: t('perm.workspaceWriteDesc') },
            { id: 'danger-full-access', label: t('perm.fullAccess'), desc: t('perm.fullAccessDesc') },
          ]
          const current = options.find(opt => opt.id === currentPreset) || options[1]
          useEffect(() => {
            if (!open) return
            const onDown = (event) => {
              if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false)
            }
            const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
            document.addEventListener('mousedown', onDown)
            document.addEventListener('keydown', onKey)
            return () => {
              document.removeEventListener('mousedown', onDown)
              document.removeEventListener('keydown', onKey)
            }
          }, [open])
          const choose = async (presetId) => {
            setOpen(false)
            if (!props.bot || presetId === currentPreset || saving) return
            setSaving(true)
            try {
              await hostCommand('bot.permission.set', { botId: props.bot.id, permissionPreset: presetId })
              if (props.onError) props.onError('')
            } catch (failure) {
              if (props.onError) props.onError(failure && failure.message ? failure.message : String(failure))
            } finally {
              setSaving(false)
            }
          }
          return h('div', { className: 'bm-picker-anchor', ref: rootRef, 'data-bm-popover': 'true' },
            h('button', {
              type: 'button',
              className: 'bm-perm-trigger',
              'aria-haspopup': 'menu',
              'aria-expanded': open ? 'true' : 'false',
              'aria-label': `${t('perm.label')}: ${current.label}`,
              title: current.desc,
              disabled: saving,
              onClick: () => setOpen(v => !v),
            },
              h('span', { className: 'bm-perm-icon' }, h(PermissionShieldIcon, { preset: current.id, size: 14 })),
              h('span', { className: 'bm-picker-label' }, current.label),
              h('span', { className: 'bm-picker-chev', 'data-open': open ? 'true' : undefined }, h(ChevronDownIcon, { size: 12 }))),
            open
              ? h('div', { className: 'bm-pop-menu bm-perm-menu', role: 'menu', 'aria-label': t('perm.label') },
                options.map(opt => h('button', {
                  key: opt.id,
                  type: 'button',
                  role: 'menuitemradio',
                  'aria-checked': opt.id === currentPreset ? 'true' : 'false',
                  className: 'bm-pop-opt',
                  'data-selected': opt.id === currentPreset ? 'true' : undefined,
                  disabled: saving,
                  onClick: () => { void choose(opt.id) },
                },
                  h('span', { className: 'bm-pop-opt-icon' }, h(PermissionShieldIcon, { preset: opt.id, size: 15 })),
                  h('span', { className: 'bm-pop-opt-body' },
                    h('span', { className: 'bm-pop-opt-title' }, opt.label),
                    h('span', { className: 'bm-pop-opt-desc' }, opt.desc)),
                  h('span', { className: 'bm-pop-opt-check' },
                    opt.id === currentPreset ? h(CheckIcon, { size: 14 }) : null))))
              : null)
        }

        function ModelPicker(props) {
          const t = useT()
          const [open, setOpen] = useState(false)
          const [query, setQuery] = useState('')
          const [saving, setSaving] = useState(false)
          const rootRef = useRef(null)
          const searchRef = useRef(null)
          const models = props.models || { status: 'idle', catalog: null, error: '' }
          const catalog = models.catalog
          const groups = (catalog && Array.isArray(catalog.groups)) ? catalog.groups : []
          const botModel = (props.bot && props.bot.model) || EMPTY_MODEL
          const isPinned = Boolean(botModel.provider && botModel.model)
          const effective = effectiveModelOf(catalog, botModel)
          const effectiveEntry = modelEntryOf(catalog, effective)
          const efforts = (effectiveEntry && effectiveEntry.reasoning && Array.isArray(effectiveEntry.reasoning.efforts))
            ? effectiveEntry.reasoning.efforts
            : []
          const triggerLabel = modelLabelOf(catalog, effective)
            || (isPinned ? botModel.model : t('model.default'))
          const triggerEffort = reasoningNameOf(catalog, effective)
          const defaultSel = catalog && catalog.default ? catalog.default : undefined
          const defaultName = defaultSel
            ? `${modelLabelOf(catalog, defaultSel) || defaultSel.model}${reasoningNameOf(catalog, defaultSel) ? ` · ${reasoningNameOf(catalog, defaultSel)}` : ''}`
            : t('model.default')

          useEffect(() => {
            if (!open) return
            if (models.status === 'idle' || models.status === 'error') {
              if (props.onReloadModels) props.onReloadModels(false)
            }
            const timer = window.setTimeout(() => { if (searchRef.current) searchRef.current.focus() }, 20)
            const onDown = (event) => {
              if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false)
            }
            const onKey = (event) => { if (event.key === 'Escape') setOpen(false) }
            document.addEventListener('mousedown', onDown)
            document.addEventListener('keydown', onKey)
            return () => {
              window.clearTimeout(timer)
              document.removeEventListener('mousedown', onDown)
              document.removeEventListener('keydown', onKey)
            }
          }, [open])

          const applyModel = async (nextModel, closeMenu = true) => {
            if (!props.bot || saving) return
            if (closeMenu) setOpen(false)
            setSaving(true)
            try {
              await hostCommand('bot.model.set', { botId: props.bot.id, model: nextModel })
              if (props.onError) props.onError('')
            } catch (failure) {
              if (props.onError) props.onError(failure && failure.message ? failure.message : String(failure))
            } finally {
              setSaving(false)
            }
          }

          const pickDefault = () => {
            void applyModel({ provider: '', model: '', reasoningEffort: '' }, true)
          }

          const pickModel = (providerId, item) => {
            const curEffort = effective && effective.reasoningEffort ? effective.reasoningEffort : ''
            const itemEfforts = (item && item.reasoning && Array.isArray(item.reasoning.efforts)) ? item.reasoning.efforts : []
            const keepEffort = curEffort && itemEfforts.some(e => e.id === curEffort)
              ? curEffort
              : (item && item.reasoning && item.reasoning.defaultEffort ? item.reasoning.defaultEffort : '')
            void applyModel({ provider: providerId, model: item.id, reasoningEffort: keepEffort }, true)
          }

          const pickEffort = (effortId) => {
            if (!effective || !effective.provider || !effective.model) return
            void applyModel({
              provider: effective.provider,
              model: effective.model,
              reasoningEffort: effortId,
            }, false)
          }

          const needle = query.trim().toLowerCase()
          const filteredGroups = groups.map(group => {
            const matched = (group.models || []).filter(item => {
              if (!needle) return true
              const hay = `${group.name || ''} ${group.id || ''} ${item.name || ''} ${item.id || ''}`.toLowerCase()
              return hay.includes(needle)
            })
            return { ...group, models: matched }
          }).filter(group => group.models.length > 0)
          const showDefaultRow = !needle || `${t('model.followDefault')} ${defaultName} default`.toLowerCase().includes(needle)

          return h('div', { className: 'bm-picker-anchor', ref: rootRef, 'data-bm-popover': 'true' },
            h('button', {
              type: 'button',
              className: 'bm-model-trigger',
              'aria-haspopup': 'menu',
              'aria-expanded': open ? 'true' : 'false',
              'aria-label': `${t('model.select')}: ${triggerLabel}${triggerEffort ? ` ${triggerEffort}` : ''}`,
              title: describeModel(t, catalog, botModel, { optional: true }) || triggerLabel,
              disabled: saving,
              onClick: () => { setQuery(''); setOpen(v => !v) },
            },
              h('span', { className: 'bm-picker-label' }, triggerLabel),
              triggerEffort ? h('span', { className: 'bm-picker-effort' }, triggerEffort) : null,
              h('span', { className: 'bm-picker-chev', 'data-open': open ? 'true' : undefined }, h(ChevronDownIcon, { size: 12 }))),
            open
              ? h('div', { className: 'bm-pop-menu bm-model-menu', role: 'menu', 'aria-label': t('model.select') },
                h('div', { className: 'bm-model-search-row' },
                  h('input', {
                    ref: searchRef,
                    type: 'text',
                    className: 'bm-model-search',
                    value: query,
                    placeholder: t('model.search'),
                    onChange: event => setQuery(event.target.value),
                  }),
                  query
                    ? h('button', {
                      type: 'button',
                      className: 'bm-icon-btn',
                      title: t('card.cancel'),
                      onClick: () => { setQuery(''); if (searchRef.current) searchRef.current.focus() },
                    }, '×')
                    : null,
                  props.onReloadModels
                    ? h('button', {
                      type: 'button',
                      className: 'bm-icon-btn',
                      title: t('form.modelRefresh'),
                      onClick: () => props.onReloadModels(true),
                    }, h('svg', { width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
                      h('path', {
                        d: 'M13.2 8A5.2 5.2 0 1 1 11.7 4.3M13.2 2.8V5.2H10.8',
                        stroke: 'currentColor', strokeWidth: '1.35', strokeLinecap: 'round', strokeLinejoin: 'round',
                      })))
                    : null),
                h('div', { className: 'bm-model-list' },
                  showDefaultRow
                    ? h(React.Fragment, null,
                      h('button', {
                        type: 'button',
                        role: 'menuitemradio',
                        'aria-checked': !isPinned ? 'true' : 'false',
                        className: 'bm-pop-opt',
                        'data-selected': !isPinned ? 'true' : undefined,
                        disabled: saving,
                        onClick: pickDefault,
                      },
                        h('span', { className: 'bm-pop-opt-body' },
                          h('span', { className: 'bm-pop-opt-title' }, t('model.followDefault')),
                          h('span', { className: 'bm-pop-opt-desc' }, t('model.followDefaultSub', { model: defaultName }))),
                        h('span', { className: 'bm-pop-opt-check' }, !isPinned ? h(CheckIcon, { size: 14 }) : null)),
                      filteredGroups.length > 0 ? h('div', { className: 'bm-model-sep' }) : null)
                    : null,
                  models.status === 'loading' && groups.length === 0
                    ? h('div', { className: 'bm-pop-status' }, t('form.modelLoading'))
                    : null,
                  models.status === 'error' && groups.length === 0
                    ? h('div', { className: 'bm-pop-status' }, t('form.modelError', { msg: models.error || '' }))
                    : null,
                  filteredGroups.length === 0 && !showDefaultRow
                    ? h('div', { className: 'bm-pop-status' }, t('model.searchEmpty'))
                    : filteredGroups.map(group => h(React.Fragment, { key: group.id },
                      h('div', { className: 'bm-model-group-label' }, group.name),
                      group.models.map(item => {
                        const selected = isPinned && botModel.provider === group.id && botModel.model === item.id
                        return h('button', {
                          key: `${group.id}:${item.id}`,
                          type: 'button',
                          role: 'menuitemradio',
                          'aria-checked': selected ? 'true' : 'false',
                          className: 'bm-pop-opt',
                          'data-selected': selected ? 'true' : undefined,
                          disabled: saving,
                          onClick: () => pickModel(group.id, item),
                        },
                          h('span', { className: 'bm-pop-opt-body' },
                            h('span', { className: 'bm-pop-opt-title' }, item.name || item.id),
                            item.vision === false
                              ? h('span', { className: 'bm-pop-opt-desc' }, t('form.visionNo'))
                              : null),
                          h('span', { className: 'bm-pop-opt-check' }, selected ? h(CheckIcon, { size: 14 }) : null))
                      })))),
                efforts.length > 0 && effective
                  ? h('div', { className: 'bm-model-effort-bar' },
                    h('span', { className: 'bm-model-effort-label' }, t('model.effort')),
                    h('div', { className: 'bm-model-effort-pills' },
                      h('button', {
                        type: 'button',
                        className: 'bm-effort-pill',
                        'data-active': !(effective.reasoningEffort) ? 'true' : undefined,
                        disabled: saving,
                        onClick: () => pickEffort(''),
                      }, t('model.effortDefault')),
                      efforts.map(ef => {
                        const label = /^[a-z][a-z0-9_-]*$/.test(ef.name || ef.id)
                          ? (ef.name || ef.id).charAt(0).toUpperCase() + (ef.name || ef.id).slice(1)
                          : (ef.name || ef.id)
                        return h('button', {
                          key: ef.id,
                          type: 'button',
                          className: 'bm-effort-pill',
                          'data-active': effective.reasoningEffort === ef.id ? 'true' : undefined,
                          disabled: saving,
                          onClick: () => pickEffort(ef.id),
                        }, label)
                      })))
                  : null)
              : null)
        }

        function formatChatTimeLabel(ts, t) {
          if (!ts || !Number.isFinite(ts) || ts <= 0) return ''
          const d = new Date(ts)
          if (!Number.isFinite(d.getTime())) return ''
          const now = new Date()
          const hh = String(d.getHours())
          const mm = String(d.getMinutes()).padStart(2, '0')
          const clock = `${hh}:${mm}`
          const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
          const yestStart = todayStart - 86_400_000
          if (ts >= todayStart) return clock
          if (ts >= yestStart) return `${t('profile.yesterday')} ${clock}`
          return `${d.getMonth() + 1}/${d.getDate()} ${clock}`
        }

        function ChatPane(props) {
          const t = useT()
          const chatId = String(props.chatId || 'primary')
          const chatQuery = chatId === 'primary' ? '' : `&chatId=${encodeURIComponent(chatId)}`
          const [localTab, setLocalTab] = useState('chat')
          const tab = props.viewTab !== undefined ? props.viewTab : localTab
          const setTab = (next) => {
            if (typeof props.onViewTabChange === 'function') props.onViewTabChange(next)
            else setLocalTab(next)
          }
          const [text, setText] = useState('')
          const [error, setError] = useState('')
          const [busy, setBusy] = useState(false)
          const [images, setImages] = useState([])
          const [files, setFiles] = useState([])
          const [dragOver, setDragOver] = useState(false)
          const [echoed, setEchoed] = useState([])
          const [feed, setFeed] = useState([])
          const [snapshotTurns, setSnapshotTurns] = useState([])
          const [feedReady, setFeedReady] = useState(false)
          const [feedError, setFeedError] = useState('')
          const [elapsed, setElapsed] = useState(0)
          const imagesRef = useRef([])
          imagesRef.current = images
          const filesRef = useRef([])
          filesRef.current = files
          const attachRef = useRef(null)
          const inputRef = useRef(null)
          const composingRef = useRef(false)
          const composingDoneAt = useRef(0)
          const catalog = props.models && props.models.catalog
          const vision = modelVisionOf(catalog, effectiveModelOf(catalog, props.bot.model))
          const ATTACH_LIMIT = 6
          const ATTACH_MAX_BYTES = 12 * 1024 * 1024
          const FILE_MAX_BYTES = 32 * 1024 * 1024
          const attachedCount = () => imagesRef.current.length + filesRef.current.length
          const formatBytes = (bytes) => (bytes >= 1024 * 1024
            ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
            : `${Math.max(1, Math.round(bytes / 1024))} KB`)
          const releaseImages = (list) => {
            for (const item of list) {
              try { URL.revokeObjectURL(item.url) } catch (_error) { /* the browser may already have released it */ }
            }
          }
          useEffect(() => () => releaseImages(imagesRef.current), [])
          useEffect(() => {
            const node = inputRef.current
            if (!node) return
            node.style.height = 'auto'
            node.style.height = `${Math.min(168, Math.max(36, node.scrollHeight))}px`
          }, [text])
          const dragCarriesFiles = (transfer) => {
            if (!transfer) return false
            const types = Array.from(transfer.types || [])
            if (types.includes('Files')) return true
            return Array.from(transfer.items || []).some(item => item.kind === 'file')
          }
          const hostPathOf = (file) => {
            try {
              const bridge = window.__DSH_HOST_PATHS__
              const path = bridge && typeof bridge.pathFor === 'function' ? String(bridge.pathFor(file) || '') : ''
              if (path !== '') return path
            } catch (_error) { /* a served page has no desktop path bridge */ }
            return typeof file?.path === 'string' ? file.path : ''
          }
          // A dropped folder yields a File that cannot be read as bytes. The entry
          // API is the only reliable way to tell that File apart from an empty file.
          const droppedDirectories = (transfer, fileList) => {
            const directories = new Set()
            const files = Array.from(fileList || [])
            const items = Array.from(transfer && transfer.items || [])
            let fileIndex = 0
            for (const item of items) {
              if (!item || item.kind !== 'file') continue
              const file = files[fileIndex++]
              if (!item.webkitGetAsEntry || !file) continue
              const entry = item.webkitGetAsEntry()
              if (entry && entry.isDirectory) directories.add(file)
            }
            return directories
          }
          // One entry point for picker, drop and paste. Images stay on the vision
          // path; any other file can be attached even when the model is text-only.
          // Folders stay as local paths, because their bytes cannot be uploaded.
          const addFiles = (fileList, directories) => {
            const incoming = Array.from(fileList || [])
            if (incoming.length === 0) return
            const notes = []
            const acceptedImages = []
            const acceptedFiles = []
            for (const file of incoming) {
              if (directories && directories.has(file)) {
                const path = hostPathOf(file)
                if (path === '') { notes.push(t('chat.attachDirectory')); continue }
                acceptedFiles.push({ id: newId(), name: file.name || path, path, directory: true })
                continue
              }
              /* Some pickers hand over a file with an empty MIME (extensionless
                 or custom builds); fall back to the filename before classifying. */
              const fileType = String(file.type || '').toLowerCase()
              const imageOk = /^image\/(png|jpeg|jpg|webp|gif)$/.test(fileType)
                || (fileType === '' && /\.(png|jpe?g|webp|gif)$/i.test(String(file.name || '')))
              if (imageOk) {
                if (vision === false) { notes.push(t('chat.attachVisionOnly')); continue }
                if (file.size > ATTACH_MAX_BYTES) { notes.push(t('chat.attachSize')); continue }
                acceptedImages.push({ id: newId(), file, url: URL.createObjectURL(file), name: file.name || 'image' })
                continue
              }
              if (file.size > FILE_MAX_BYTES) { notes.push(t('chat.attachFileSize')); continue }
              acceptedFiles.push({ id: newId(), file, name: file.name || 'file' })
            }
            const room = Math.max(0, ATTACH_LIMIT - attachedCount())
            const accepted = acceptedImages.length + acceptedFiles.length
            if (accepted > room) notes.push(t('chat.attachLimit'))
            const keptImages = acceptedImages.slice(0, room)
            const keptFiles = acceptedFiles.slice(0, Math.max(0, room - keptImages.length))
            for (const extra of acceptedImages.slice(keptImages.length)) releaseImages([extra])
            if (keptImages.length > 0) setImages(current => [...current, ...keptImages])
            if (keptFiles.length > 0) setFiles(current => [...current, ...keptFiles])
            setError(Array.from(new Set(notes)).join(' '))
          }
          const removeImage = (id) => {
            setImages((current) => {
              const item = current.find(image => image.id === id)
              if (item) releaseImages([item])
              return current.filter(image => image.id !== id)
            })
          }
          const removeFile = (id) => {
            setFiles(current => current.filter(file => file.id !== id))
          }
          const clearImages = () => {
            setImages((current) => {
              releaseImages(current)
              return []
            })
            setFiles([])
            setError('')
          }
          const uploadImage = async (file) => {
            const response = await fetch(botmodeApi('image'), {
              method: 'POST',
              credentials: 'include',
              headers: {
                'content-type': file.type,
                'x-botmode-image-name': encodeURIComponent(file.name || 'image'),
              },
              body: await file.arrayBuffer(),
            })
            let payload
            try { payload = await response.json() } catch (_error) { payload = null }
            if (!payload || payload.ok !== true) {
              throw new Error((payload && payload.error) || `Image upload answered ${response.status}`)
            }
            return payload.attachment
          }
          const uploadFile = async (file) => {
            let body
            try { body = await file.arrayBuffer() } catch (failure) {
              const path = hostPathOf(file)
              const message = failure && failure.message ? failure.message : String(failure)
              throw new Error(path !== '' ? `${t('chat.attachUnreadable')} ${path}` : message)
            }
            const response = await fetch(botmodeApi('file'), {
              method: 'POST',
              credentials: 'include',
              headers: {
                'content-type': file.type || 'application/octet-stream',
                'x-botmode-file-name': encodeURIComponent(file.name || 'file'),
              },
              body,
            })
            let payload
            try { payload = await response.json() } catch (_error) { payload = null }
            if (!payload || payload.ok !== true) {
              throw new Error((payload && payload.error) || `File upload answered ${response.status}`)
            }
            return payload.attachment
          }
          const logRef = useRef(null)
          const stickRef = useRef(true)
          const liveRef = useRef({ source: null, cursor: -1, last: 0, chunks: [], chunksTotal: 0, focusAt: 0 })
          useEffect(() => {
            const node = logRef.current
            if (!node) return
            node.scrollTop = node.scrollHeight
          }, [])
          const running = Boolean(props.bot.running)
          const queueChatId = chatId === 'primary' ? '' : chatId
          const queueItems = (Array.isArray(props.bot.queue) ? props.bot.queue : [])
            .filter(item => item && (item.chatId || '') === queueChatId)
          // The Host owns this Bot Session, so the pane reads a Host-relayed event
          // log instead of the Client Session service: one HTTP snapshot on mount,
          // then the SSE feed for durable events and streamed chunks.
          const applyFeed = useCallback((list, cursor) => {
            liveRef.current.last = Date.now()
            if (Number.isInteger(cursor)) liveRef.current.cursor = cursor
            setFeed(list)
            setFeedReady(true)
            setFeedError('')
          }, [])
          const appendFeed = useCallback((entry) => {
            liveRef.current.last = Date.now()
            const seq = entry && entry.event && Number.isInteger(entry.event.seq) ? entry.event.seq : -1
            if (seq >= 0) {
              if (seq <= liveRef.current.cursor) return
              liveRef.current.cursor = seq
            }
            setFeed(current => (current.length > 4000 ? current.slice(-3000).concat(entry) : current.concat(entry)))
          }, [])
          const refreshTranscript = useCallback(async () => {
            const response = await fetch(botmodeApi(`transcript?botId=${encodeURIComponent(props.bot.id)}&limit=200${chatQuery}`), {
              credentials: 'include',
              cache: 'no-store',
            })
            let payload = null
            try { payload = await response.json() } catch (_error) { payload = null }
            if (!response.ok || !payload || payload.ok !== true) return false
            if (!Array.isArray(payload.turns)) return false
            setSnapshotTurns(payload.turns)
            setFeedReady(true)
            return true
          }, [props.bot.id, chatQuery])
          const refreshFeed = useCallback(async (silent) => {
            try {
              const response = await fetch(botmodeApi(`events?botId=${encodeURIComponent(props.bot.id)}&limit=1400${chatQuery}`), {
                credentials: 'include',
                cache: 'no-store',
              })
              let payload = null
              try { payload = await response.json() } catch (_error) { payload = null }
              if (!response.ok || !payload || payload.ok !== true || !Array.isArray(payload.entries)) {
                // Older Hosts have no event endpoint yet; the folded transcript is
                // still enough to show history while the stream catches up.
                if (await refreshTranscript()) { liveRef.current.last = Date.now(); setFeedError(''); return }
                throw new Error((payload && payload.error) || `History answered ${response.status}`)
              }
              if (payload.sessionId === '') {
                // First-mount race: the Bot is visible in state, but the Host
                // store has not attached its Session id yet. Do NOT mark ready
                // here — that would stop the periodic retry in `tick` and leave
                // the pane stuck on the empty placeholder until a manual refresh.
                liveRef.current.last = Date.now()
                return
              }
              applyFeed(payload.entries, payload.cursor)
            } catch (failure) {
              liveRef.current.last = Date.now()
              if (!silent) setFeedError((failure && failure.message) || String(failure))
            }
          }, [props.bot.id, chatQuery, applyFeed, refreshTranscript])
          const tRef = useRef(t)
          tRef.current = t
          const connectLive = useCallback(() => {
            const current = liveRef.current.source
            if (current) {
              try { current.close() } catch (_error) { /* already closed */ }
              liveRef.current.source = null
            }
            liveRef.current.chunks = []
            if (typeof window.EventSource !== 'function') return
            let source
            try {
              source = new window.EventSource(botmodeApi(`live?botId=${encodeURIComponent(props.bot.id)}${chatQuery}`))
            } catch (_error) {
              return
            }
            liveRef.current.source = source
            const touch = () => { liveRef.current.last = Date.now() }
            const readFrame = (message) => {
              try { return JSON.parse(message.data) } catch (_error) { return null }
            }
            source.addEventListener('hello', () => {
              touch()
              setFeedError('')
            })
            source.addEventListener('ping', touch)
            source.addEventListener('snapshot-begin', () => {
              touch()
              liveRef.current.chunks = []
              liveRef.current.chunksTotal = 0
            })
            source.addEventListener('snapshot-chunk', (message) => {
              touch()
              const payload = readFrame(message)
              if (!payload || !Array.isArray(payload.entries)) return
              for (const entry of payload.entries) liveRef.current.chunks.push(entry)
              if (Number.isInteger(payload.total)) liveRef.current.chunksTotal = payload.total
            })
            source.addEventListener('snapshot-end', (message) => {
              touch()
              const payload = readFrame(message)
              const list = liveRef.current.chunks.slice()
              liveRef.current.chunks = []
              const cursor = payload && Number.isInteger(payload.cursor) ? payload.cursor : -1
              // A stream opened before the Session existed answers with an empty
              // snapshot; keep whatever the HTTP snapshot already showed instead
              // of blanking the transcript for that moment.
              if (list.length === 0 && cursor < 0) return
              applyFeed(list, cursor)
            })
            // Older Hosts send the whole log in one frame; accept both.
            source.addEventListener('snapshot', (message) => {
              touch()
              const payload = readFrame(message)
              if (!payload || !Array.isArray(payload.entries)) return
              if (payload.entries.length === 0 && !Number.isInteger(payload.cursor)) return
              applyFeed(payload.entries, payload.cursor)
            })
            const append = (message) => {
              const entry = readFrame(message)
              if (!entry || !entry.event) return
              appendFeed(entry)
            }
            source.addEventListener('durable', append)
            source.addEventListener('frame', append)
            source.addEventListener('feed-error', (message) => {
              touch()
              const payload = readFrame(message)
              setFeedError((payload && payload.error) || tRef.current('chat.liveRetry'))
            })
            source.addEventListener('error', () => {
              if (liveRef.current.source !== source) return
              setFeedError(tRef.current('chat.liveRetry'))
            })
          }, [props.bot.id, chatQuery, applyFeed, appendFeed])
          useEffect(() => {
            setFeed([])
            setSnapshotTurns([])
            setFeedReady(false)
            setFeedError('')
            liveRef.current = { source: null, cursor: -1, last: 0, chunks: [], chunksTotal: 0, focusAt: 0 }
            void refreshFeed(true)
            connectLive()
            return () => {
              const source = liveRef.current.source
              if (source) {
                try { source.close() } catch (_error) { /* already closed */ }
                liveRef.current.source = null
              }
            }
          }, [refreshFeed, connectLive])
          // Keep the transcript honest without any manual refresh: reconnect a
          // dead stream, poll the snapshot while tokens arrive, and re-read when
          // the tab is looked at again.
          useEffect(() => {
            const tick = () => {
              if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
              const source = liveRef.current.source
              const now = Date.now()
              if (!source || source.readyState === 2) {
                connectLive()
                void refreshFeed(true)
                return
              }
              if (!feedReady || (running && now - liveRef.current.last > 3000)) void refreshFeed(true)
            }
            const id = window.setInterval(tick, 2000)
            const onVisible = () => {
              if (document.visibilityState !== 'visible') return
              const source = liveRef.current.source
              if (!source || source.readyState === 2) connectLive()
              void refreshFeed(true)
            }
            const onFocus = () => {
              if (Date.now() - liveRef.current.focusAt < 4000) return
              liveRef.current.focusAt = Date.now()
              void refreshFeed(true)
            }
            document.addEventListener('visibilitychange', onVisible)
            window.addEventListener('focus', onFocus)
            return () => {
              window.clearInterval(id)
              document.removeEventListener('visibilitychange', onVisible)
              window.removeEventListener('focus', onFocus)
            }
          }, [running, feedReady, connectLive, refreshFeed])
          // The Bot page already polls its state; a changed reply or turn stamp is
          // the cheapest possible "something settled" signal for the transcript.
          useEffect(() => {
            if (!feedReady) return
            void refreshFeed(true)
          }, [props.bot.lastTurnAt, props.bot.lastReply])
          const wasRunning = useRef(running)
          const runStartedRef = useRef(0)
          useEffect(() => {
            if (wasRunning.current === running) return
            wasRunning.current = running
            runStartedRef.current = running ? Date.now() : 0
            void refreshFeed(true)
            if (!running) {
              const id = window.setTimeout(() => { void refreshFeed(true) }, 500)
              return () => window.clearTimeout(id)
            }
          }, [running, refreshFeed])
          useEffect(() => {
            if (!running) { setElapsed(0); return }
            if (runStartedRef.current === 0) runStartedRef.current = Date.now()
            const update = () => setElapsed(Math.max(0, Math.floor((Date.now() - runStartedRef.current) / 1000)))
            update()
            const id = window.setInterval(update, 1000)
            return () => window.clearInterval(id)
          }, [running])
          const turns = useMemo(() => (feed.length > 0 ? buildTranscript(feed) : snapshotTurns), [feed, snapshotTurns])
          useEffect(() => {
            const node = logRef.current
            if (node && stickRef.current) node.scrollTop = node.scrollHeight
          }, [feed, snapshotTurns, running])
          useEffect(() => {
            if (props.onSeen) props.onSeen()
          }, [props.sessionId])
          useEffect(() => {
            if (!props.onActivity) return
            const last = [...turns].reverse().find(turn => turn.kind === 'assistant')
            if (!last) return
            const text = last.blocks.filter(block => block.kind === 'text').map(block => block.text).join('\n')
            if (text !== '') props.onActivity(text)
          }, [feed])
          // The log already holds what was just echoed; drop those repeats.
          useEffect(() => {
            if (turns.length === 0) return
            const recent = new Set(turns.filter(turn => turn.kind === 'user').slice(-16).map(turn => turn.text))
            setEchoed(current => (current.length === 0 ? current : current.filter(item => !recent.has(item.text))))
          }, [turns])
          const send = async (event, modeOverride = '') => {
            if (event && typeof event.preventDefault === 'function') event.preventDefault()
            const value = text.trim()
            if (busy) return
            const folderPaths = files.filter(item => item.directory && item.path).map(item => item.path.endsWith('/') ? item.path : `${item.path}/`)
            if (value === '' && images.length === 0 && files.length === 0) return
            const mode = modeOverride === 'steer' ? 'steer' : 'queue'
            setBusy(true)
            setError('')
            try {
              const attachments = []
              for (const image of images) attachments.push(await uploadImage(image.file))
              const uploadedFiles = []
              for (const item of files) {
                if (item.directory) continue
                uploadedFiles.push(await uploadFile(item.file))
              }
              const message = [value, ...folderPaths].filter(part => part !== '').join('\n')
              // Every Bot turn goes through the Host dispatcher; while running,
              // `steer` injects directly into DSH `agent.steer` (next-step) and
              // `queue` injects into DSH `agent.followup` (next-turn native inbox).
              await hostCommand('bot.dispatch', {
                botId: props.bot.id,
                text: message,
                chatId,
                mode,
                source: 'chat',
                ...attachments.length > 0 ? { images: attachments } : {},
                ...uploadedFiles.length > 0 ? { files: uploadedFiles } : {},
              })
              releaseImages(images)
              setImages([])
              setFiles([])
              setText('')
              if (message !== '' && !running) setEchoed(current => [...current, { id: newId(), text: message, at: Date.now() }])
              if (inputRef.current) inputRef.current.focus()
              void refreshFeed(true)
              window.setTimeout(() => { void refreshFeed(true) }, 900)
            } catch (failure) {
              setError(failure && failure.message ? failure.message : String(failure))
            } finally {
              setBusy(false)
            }
          }
          const stop = async () => {
            try { await hostCommand('bot.stop', { botId: props.bot.id }) } catch (_failure) { /* the turn may already be settling */ }
          }
          const elapsedText = elapsed < 60
            ? `${elapsed}s`
            : `${Math.floor(elapsed / 60)}分${String(elapsed % 60).padStart(2, '0')}秒`
          const head = h('header', { className: 'bm-chat-head' },
            h(BotAvatarBadge, { bot: props.bot, px: 22 }),
            h('div', { className: 'bm-chat-title' },
              h('span', { className: 'bm-name' }, props.bot.name),
              running
                ? h('span', { className: 'bm-chat-status', 'data-running': true },
                  h('span', { className: 'bm-live-dot' }),
                  t('chat.working'))
                : null),
            tab === 'detail'
              ? h('button', {
                type: 'button',
                className: 'bm-head-pill-btn',
                onClick: () => setTab('chat'),
              }, `← ${t('profile.backToChat')}`)
              : null,
            props.onToggleRail
              ? h('button', {
                type: 'button',
                className: 'bm-icon-btn bm-head-card-btn',
                'data-active': props.railOpen ? 'true' : undefined,
                title: t(props.railOpen ? 'profile.collapseRail' : 'profile.expandRail'),
                'aria-label': t(props.railOpen ? 'profile.collapseRail' : 'profile.expandRail'),
                onClick: props.onToggleRail,
              }, h(RailToggleIcon, { size: 15 }))
              : null)
          if (tab === 'detail') {
            return h('div', { className: 'bm-chat bm-chat-dm' }, head, h('div', { className: 'bm-detail-col' }, props.detail))
          }
          let prevStamp = 0
          return h('div', { className: 'bm-chat bm-chat-dm' },
            head,
            h('div', {
              className: 'bm-log', ref: logRef,
              onScroll: (event) => {
                const node = event.currentTarget
                stickRef.current = node.scrollHeight - node.scrollTop - node.clientHeight < 48
              },
            },
              h('div', { className: 'bm-flow' },
                turns.length === 0 && echoed.length === 0 && !running && feedReady
                  ? h('div', { className: 'bm-chat-hero' },
                    h(BotAvatarBadge, { bot: props.bot, px: 56, animated: true }),
                    h('h2', { className: 'bm-chat-hero-title' }, props.bot.name),
                    h('p', { className: 'bm-chat-hero-sub' }, props.bot.role || t('chat.empty', { name: props.bot.name })))
                  : null,
                (() => {
                  const items = []
                  for (let index = 0; index < turns.length; ) {
                    const turn = turns[index]
                    if (turn.kind === 'assistant') {
                      const group = []
                      while (index < turns.length && turns[index].kind === 'assistant') {
                        group.push(turns[index])
                        index += 1
                      }
                      items.push({ kind: 'assistant', key: group[0].key, turns: group, time: group[0].time || 0 })
                      continue
                    }
                    items.push(turn)
                    index += 1
                  }
                  return items.map((turn) => {
                    const stamp = turn.time || 0
                    const showStamp = stamp > 0 && (prevStamp === 0 || stamp - prevStamp >= 300_000)
                    if (stamp > 0) prevStamp = stamp
                    const stampLabel = showStamp ? formatChatTimeLabel(stamp, t) : ''
                    const itemNode = turn.kind === 'user'
                      ? h('div', { className: 'bm-msg bm-msg-user' }, stripInjectedContext(turn.text),
                        turn.images > 0 ? h('span', { className: 'bm-msg-badge' }, t('chat.imageCount', { count: turn.images })) : null,
                        Array.isArray(turn.files) && turn.files.length > 0
                          ? h('span', { className: 'bm-msg-badge' }, turn.files.join(', '))
                          : null)
                      : turn.kind === 'error'
                        ? h('div', { className: 'bm-turn-error' }, turn.text)
                        : turn.kind === 'notice'
                          ? h('div', { className: 'bm-turn-notice' }, t('chat.stopped'))
                          : h(AssistantReply, { turns: turn.turns, bot: props.bot })
                    if (!stampLabel) return h(React.Fragment, { key: turn.key }, itemNode)
                    return h(React.Fragment, { key: turn.key },
                      h('div', { className: 'bm-time-sep' }, stampLabel),
                      itemNode)
                  })
                })(),
                echoed.filter(item => !turns.some(turn => turn.kind === 'user' && turn.text === item.text))
                  .map(item => h('div', { key: item.id, className: 'bm-msg bm-msg-user' }, item.text)),
                running
                  ? h('div', { className: 'bm-run', role: 'status' },
                    h('span', { className: 'bm-run-icon' }, h('span', { className: 'bm-spin' })),
                    h('span', { className: 'bm-run-text' }, t('chat.runningFor', { time: elapsedText })),
                    h('span', { className: 'bm-run-dots', 'aria-hidden': true }, '···'))
                  : null,
                props.interactions
                  ? h(InteractionCards, {
                    approvals: props.interactions.approvals,
                    questions: props.interactions.questions,
                    screenHelps: props.interactions.screenHelps,
                    onCommand: props.interactions.onCommand,
                    onTakeover: props.interactions.onTakeover,
                  })
                  : null,
                feedError !== '' && !running
                  ? h('div', { className: 'bm-feed-note' }, feedError)
                  : null))
            ,
            error ? h('div', { className: 'bm-error bm-chat-error' }, error) : null,
            h('div', { className: 'bm-compose-seat' },
              queueItems.length > 0
                ? h('div', { className: 'bm-queue-dock', role: 'status' },
                  h('div', { className: 'bm-queue-head' }, t('chat.queuePending', { count: queueItems.length })),
                  queueItems.map((item, index) => h('div', {
                    key: item.id || `${item.mode}:${index}`,
                    className: 'bm-queue-item',
                  },
                    h('span', { className: 'bm-queue-kind' }, item.mode === 'steer' ? t('chat.steer') : t('chat.queue')),
                    h('span', { className: 'bm-queue-text' }, item.text || t('chat.queueImage')))))
                : null,
              h('form', {
                className: 'bm-compose bm-compose-card',
                onSubmit: send,
                'data-drag': dragOver ? 'true' : undefined,
                'data-ready': (text.trim() !== '' || images.length > 0 || files.length > 0) ? 'true' : undefined,
                'data-running': running ? 'true' : undefined,
                onClick: (event) => {
                  const el = event.target
                  if (el && el.closest && el.closest('button, input, textarea, a, select, [data-bm-popover]')) return
                  if (inputRef.current) inputRef.current.focus()
                },
                onDragOver: (event) => {
                  if (!dragCarriesFiles(event.dataTransfer)) return
                  event.preventDefault()
                  if (!dragOver) setDragOver(true)
                },
                onDragLeave: (event) => {
                  if (event.currentTarget.contains(event.relatedTarget)) return
                  setDragOver(false)
                },
                onDrop: (event) => {
                  if (!dragCarriesFiles(event.dataTransfer)) return
                  event.preventDefault()
                  setDragOver(false)
                  addFiles(event.dataTransfer && event.dataTransfer.files, droppedDirectories(event.dataTransfer, event.dataTransfer && event.dataTransfer.files))
                },
              },
                dragOver ? h('div', { className: 'bm-drop-hint' }, t('chat.attachDrop')) : null,
                images.length + files.length > 0
                  ? h('div', { className: 'bm-attach-list' },
                    images.map(image => h('div', { key: image.id, className: 'bm-attach-item' },
                      h('button', {
                        type: 'button',
                        className: 'bm-attach-thumb',
                        title: t('chat.attachOpen'),
                        onClick: () => { try { window.open(image.url, '_blank', 'noopener') } catch (_error) { /* popup blocked */ } },
                      }, h('img', { src: image.url, alt: image.name })),
                      h('span', { className: 'bm-attach-meta' },
                        h('span', { className: 'bm-attach-name', title: image.name }, image.name),
                        h('span', { className: 'bm-attach-size' }, formatBytes(image.file.size))),
                      h('button', {
                        type: 'button', className: 'bm-attach-remove', title: t('chat.attachRemove'),
                        'aria-label': `${t('chat.attachRemove')}: ${image.name}`,
                        onClick: () => removeImage(image.id),
                      }, '×'))),
                    files.map(item => h('div', { key: item.id, className: 'bm-attach-item' },
                      h('span', { className: 'bm-attach-file', 'aria-hidden': true }, '▤'),
                      h('span', { className: 'bm-attach-meta' },
                        h('span', { className: 'bm-attach-name', title: item.name }, item.name),
                        h('span', { className: 'bm-attach-size' }, item.directory ? t('chat.attachFolder') : formatBytes(item.file.size))),
                      h('button', {
                        type: 'button', className: 'bm-attach-remove', title: t('chat.attachRemove'),
                        'aria-label': `${t('chat.attachRemove')}: ${item.name}`,
                        onClick: () => removeFile(item.id),
                      }, '×'))),
                    h('div', { className: 'bm-attach-tools' },
                      h('span', { className: 'bm-attach-count' }, `${images.length + files.length}/${ATTACH_LIMIT}`),
                      images.length + files.length > 1
                        ? h('button', { type: 'button', className: 'bm-btn small', onClick: clearImages }, t('chat.attachClear'))
                        : null))
                  : null,
                h('div', { className: 'bm-compose-scroll' },
                  h('textarea', {
                    ref: inputRef,
                    value: text, rows: 1, placeholder: t('chat.placeholder', { name: props.bot.name }),
                    onChange: event => setText(event.target.value),
                    onPaste: (event) => {
                      const files = []
                      const items = event.clipboardData && event.clipboardData.items
                      if (items) {
                        for (const item of items) {
                          if (item.kind !== 'file') continue
                          const file = item.getAsFile()
                          if (file) files.push(file)
                        }
                      }
                      if (files.length === 0) return
                      event.preventDefault()
                      addFiles(files)
                    },
                    onCompositionStart: () => { composingRef.current = true },
                    onCompositionEnd: () => {
                      composingRef.current = false
                      composingDoneAt.current = Date.now()
                    },
                    onKeyDown: (event) => {
                      const native = event.nativeEvent || event
                      if (native.isComposing || composingRef.current || event.keyCode === 229) return
                      if (Date.now() - composingDoneAt.current < 60) return
                      if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(event) }
                    },
                  })),
                h('div', { className: 'bm-compose-row' },
                  h('div', { className: 'bm-compose-left' },
                    h('button', {
                      type: 'button',
                      className: 'bm-attach-btn',
                      disabled: busy || images.length + files.length >= ATTACH_LIMIT,
                      title: images.length + files.length >= ATTACH_LIMIT ? t('chat.attachLimit') : t('chat.attachAdd'),
                      onClick: () => { if (attachRef.current) attachRef.current.click() },
                    }, h('svg', { viewBox: '0 0 20 20', fill: 'none', xmlns: 'http://www.w3.org/2000/svg' },
                      h('path', { d: 'M10 4.5v11M4.5 10h11', stroke: 'currentColor', strokeWidth: '1.6', strokeLinecap: 'round' }))),
                    h('input', {
                      ref: attachRef, type: 'file', hidden: true, multiple: true,
                      accept: '*/*',
                      onChange: (event) => { addFiles(event.target.files); event.target.value = '' },
                    }),
                    h(PermissionPicker, { bot: props.bot, onError: setError })),
                  h('div', { className: 'bm-compose-right' },
                    h(ModelPicker, {
                      bot: props.bot,
                      models: props.models,
                      onReloadModels: props.onReloadModels,
                      onError: setError,
                    }),
                    running && (text.trim() !== '' || images.length > 0 || files.length > 0)
                      ? h('button', {
                        type: 'button',
                        className: 'bm-btn small primary',
                        disabled: busy,
                        title: t('chat.steerHint'),
                        onClick: (e) => { void send(e, 'steer') },
                      }, t('chat.steer'))
                      : null,
                    running
                      ? h('button', { type: 'button', className: 'bm-stop-btn', onClick: stop, title: t('chat.stop') }, '■')
                      : h('button', { type: 'submit', className: 'bm-send-btn', disabled: busy || (text.trim() === '' && images.length === 0 && files.length === 0), title: t('chat.send') },
                        h('svg', { viewBox: '0 0 20 20', fill: 'none', xmlns: 'http://www.w3.org/2000/svg' },
                          h('path', { d: 'M10 15.5V4.5M5 9.5l5-5 5 5', stroke: 'currentColor', strokeWidth: '1.7', strokeLinecap: 'round', strokeLinejoin: 'round' }))))))))
        }


        const IDLE_SESSION_SNAP = Object.freeze({ running: false, openState: 'idle', hasMore: false })
        const ERROR_SESSION_SNAP = Object.freeze({ running: false, openState: 'error', hasMore: false })
        const EMPTY_EVENT_SNAP = Object.freeze({ entries: Object.freeze([]), hasMore: false, revision: 0 })

