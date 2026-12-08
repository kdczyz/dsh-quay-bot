        /** Six prompt components shown as coverage chips in the Bot detail audit card. */
        const PROMPT_COMPONENT_KEYS = ['role', 'context', 'task', 'constraints', 'format', 'examples']

        function BotForm(props) {
          const t = useT()
          const [draft, setDraft] = useState(props.initial)
          const [avatarCustom, setAvatarCustom] = useState(props.mode !== 'create')
          const [busy, setBusy] = useState(false)
          const [error, setError] = useState('')
          const models = props.models || { status: 'idle', catalog: null, error: '' }
          const catalog = models.catalog
          const groups = (catalog && Array.isArray(catalog.groups)) ? catalog.groups : []
          const current = draft.model || EMPTY_MODEL
          const mode = current.provider && current.model ? 'custom' : 'default'
          const group = groups.find(item => item.id === current.provider)
          const entry = group ? (group.models || []).find(item => item.id === current.model) : undefined
          const efforts = (entry && entry.reasoning && Array.isArray(entry.reasoning.efforts)) ? entry.reasoning.efforts : []
          const setModel = (patch) => setDraft({ ...draft, model: { ...EMPTY_MODEL, ...(draft.model || {}), ...patch } })
          const chooseMode = (next) => {
            if (next === 'default') {
              setModel({ provider: '', model: '', reasoningEffort: '' })
              return
            }
            const preferred = catalog && catalog.default && groups.some(item => item.id === catalog.default.provider)
              ? catalog.default
              : groups[0] ? { provider: groups[0].id, model: (groups[0].models[0] || {}).id } : undefined
            setModel({
              provider: preferred ? preferred.provider : '',
              model: preferred && preferred.model ? preferred.model : '',
              reasoningEffort: preferred && preferred.reasoningEffort ? preferred.reasoningEffort : '',
            })
          }
          const changeProvider = (providerId) => {
            const next = groups.find(item => item.id === providerId)
            setModel({ provider: providerId, model: next && next.models[0] ? next.models[0].id : '', reasoningEffort: '' })
          }
          const changeModel = (modelId) => setModel({ provider: current.provider, model: modelId, reasoningEffort: '' })
          const catalogReady = groups.length > 0
          const defaultSelection = catalog && catalog.default ? catalog.default : undefined
          const containerLabel = (item) => {
            const marker = item.vision === true ? ` · ${t('form.visionYes')}` : item.vision === false ? ` · ${t('form.visionNo')}` : ''
            return `${item.name}${marker}`
          }
          const modelFields = mode === 'default'
            ? h('div', { className: 'bm-model-default' },
              h('div', { className: 'bm-model-hint' }, t('form.modelDefaultHint')),
              defaultSelection
                ? h('div', { className: 'bm-model-now' }, t('form.modelDefaultNow', {
                  model: `${defaultSelection.provider}/${defaultSelection.model}${reasoningNameOf(catalog, defaultSelection) ? ` · ${reasoningNameOf(catalog, defaultSelection)}` : ''}`,
                }))
                : null,
              models.status === 'loading' ? h('div', { className: 'bm-model-hint' }, t('form.modelLoading')) : null,
              models.status === 'error'
                ? h('div', { className: 'bm-error' }, t('form.modelError', { msg: models.error || '' }))
                : null)
            : catalogReady
              ? h('div', { className: 'bm-model-custom' },
                h('div', { className: 'bm-row' },
                  h('label', { className: 'bm-label' }, t('form.modelProvider'),
                    h('select', {
                      className: 'bm-input', value: current.provider,
                      onChange: event => changeProvider(event.target.value),
                    },
                      groups.map(item => h('option', { key: item.id, value: item.id }, item.name)),
                      current.provider && !groups.some(item => item.id === current.provider)
                        ? h('option', { value: current.provider }, `${current.provider} (${t('model.unknown')})`)
                        : null)),
                  h('label', { className: 'bm-label' }, t('form.modelPick'),
                    h('select', {
                      className: 'bm-input', value: current.model,
                      onChange: event => changeModel(event.target.value),
                    },
                      h('option', { value: '' }, t('form.modelPickPlaceholder')),
                      (group ? group.models : []).map(item => h('option', { key: item.id, value: item.id }, containerLabel(item))),
                      current.model && (!group || !group.models.some(item => item.id === current.model))
                        ? h('option', { value: current.model }, `${current.model} (${t('model.unknown')})`)
                        : null))),
                h('div', { className: 'bm-row' },
                  h('label', { className: 'bm-label' }, t('form.reasoning'),
                    efforts.length === 0
                      ? h('div', { className: 'bm-model-empty' }, t('form.reasoningNone'))
                      : h('select', {
                        className: 'bm-input',
                        value: current.reasoningEffort || '',
                        onChange: event => setModel({ reasoningEffort: event.target.value }),
                      },
                        h('option', { value: '' }, t('form.reasoningDefault')),
                        efforts.map(effort => h('option', { key: effort.id, value: effort.id }, effort.name)),
                        current.reasoningEffort && !efforts.some(effort => effort.id === current.reasoningEffort)
                          ? h('option', { value: current.reasoningEffort }, current.reasoningEffort)
                          : null)),
                  h('div', { className: 'bm-label' }, t('form.vision'),
                    h('div', { className: 'bm-model-caps' },
                      h('span', {
                        className: 'bm-cap',
                        'data-state': entry && entry.vision === true ? 'yes' : entry && entry.vision === false ? 'no' : 'unknown',
                      }, entry && entry.vision === true
                        ? t('form.visionYes')
                        : entry && entry.vision === false ? t('form.visionNo') : t('form.visionUnknown'))))))
              : h('div', { className: 'bm-model-manual' },
                models.status === 'loading' ? h('div', { className: 'bm-model-hint' }, t('form.modelLoading')) : null,
                models.status === 'error'
                  ? h('div', { className: 'bm-error' }, t('form.modelError', { msg: models.error || '' }))
                  : null,
                h('div', { className: 'bm-model-hint' }, t('form.modelManual')),
                h('div', { className: 'bm-row' },
                  h('label', { className: 'bm-label' }, t('form.provider'),
                    h('input', {
                      className: 'bm-input', value: current.provider,
                      placeholder: t('form.providerPlaceholder'),
                      onChange: event => setModel({ provider: event.target.value }),
                    })),
                  h('label', { className: 'bm-label' }, t('form.model'),
                    h('input', {
                      className: 'bm-input', value: current.model,
                      placeholder: t('form.modelPlaceholder'),
                      onChange: event => setModel({ model: event.target.value }),
                    })),
                  h('label', { className: 'bm-label' }, t('form.reasoning'),
                    h('input', {
                      className: 'bm-input', value: current.reasoningEffort || '',
                      placeholder: t('form.reasoningDefault'),
                      onChange: event => setModel({ reasoningEffort: event.target.value }),
                    }))))
          const modelBox = props.mode === 'create'
            ? h('div', { className: 'bm-model-box' },
              h('div', { className: 'bm-model-head' },
                h('span', { className: 'bm-model-title' }, t('form.model'))),
              h('div', { className: 'bm-model-default' },
                h('div', { className: 'bm-model-hint' }, t('model.createDefaultNote')),
                defaultSelection
                  ? h('div', { className: 'bm-model-now' }, t('form.modelDefaultNow', {
                    model: `${modelLabelOf(catalog, defaultSelection) || `${defaultSelection.provider}/${defaultSelection.model}`}${reasoningNameOf(catalog, defaultSelection) ? ` · ${reasoningNameOf(catalog, defaultSelection)}` : ''}`,
                  }))
                  : null))
            : h('div', { className: 'bm-model-box' },
              h('div', { className: 'bm-model-head' },
                h('span', { className: 'bm-model-title' }, t('form.modelMode')),
                h('div', { className: 'bm-seg' },
                  h('button', {
                    type: 'button', 'data-active': mode === 'default',
                    onClick: () => chooseMode('default'),
                  }, t('form.modelDefault')),
                  h('button', {
                    type: 'button', 'data-active': mode === 'custom',
                    onClick: () => chooseMode('custom'),
                  }, t('form.modelCustom'))),
                props.onReloadModels && (models.status === 'error' || catalogReady)
                  ? h('button', {
                    type: 'button', className: 'bm-btn small',
                    onClick: () => props.onReloadModels(true),
                  }, t('form.modelRefresh'))
                  : null),
              modelFields,
              catalog && Array.isArray(catalog.failures) && catalog.failures.length > 0
                ? h('div', { className: 'bm-model-hint' }, catalog.failures.map(failure => `${failure.name}: ${failure.message}`).join(' · '))
                : null)
          const submit = async (event) => {
            event.preventDefault()
            if (busy) return
            const name = String(draft.name || '').trim()
            if (name === '') return
            const model = props.mode === 'create' ? { ...EMPTY_MODEL } : (draft.model || EMPTY_MODEL)
            if (props.mode !== 'create' && (model.provider === '') !== (model.model === '')) {
              setError(t('form.modelNeed'))
              return
            }
            setBusy(true)
            setError('')
            try {
              const useCustomAvatar = props.mode !== 'create' || avatarCustom
              const value = {
                ...draft,
                name,
                model,
                ...(useCustomAvatar
                  ? {
                    color: (draft.avatar && draft.avatar.color) || draft.color,
                    avatar: draft.avatar || defaultClientAvatar(draft.color),
                    avatarRandom: false,
                  }
                  : {
                    color: '',
                    avatar: undefined,
                    avatarRandom: true,
                  }),
              }
              if (props.mode === 'create') await createBot(value, props.lang)
              else await updateBot(props.bot, value, props.lang)
              props.onDone()
            } catch (failure) {
              setError(interpolate(t(props.mode === 'create' ? 'err.create' : 'err.update'), {
                msg: failure && failure.message ? failure.message : String(failure),
              }))
            } finally {
              setBusy(false)
            }
          }
          return h('form', { className: 'bm-form', onSubmit: submit },
            h('h2', null, t(props.mode === 'create' ? 'form.createTitle' : 'form.editTitle')),
            props.mode === 'create' ? h('p', { className: 'bm-form-hint' }, t('form.hint')) : null,
            h('div', { className: 'bm-row' },
              h('label', { className: 'bm-label' }, t('form.name'),
                h('input', {
                  className: 'bm-input', value: draft.name, autoFocus: true,
                  placeholder: t('form.namePlaceholder'),
                  onChange: event => setDraft({ ...draft, name: event.target.value }),
                })),
              h('label', { className: 'bm-label' }, t('form.role'),
                h('input', {
                  className: 'bm-input', value: draft.role,
                  placeholder: t('form.rolePlaceholder'),
                  onChange: event => setDraft({ ...draft, role: event.target.value }),
                }))),
            h('label', { className: 'bm-label' }, t('form.instructions'),
              h('textarea', {
                className: 'bm-area', value: draft.instructions, rows: 4,
                placeholder: t('form.instructionsPlaceholder'),
                onChange: event => setDraft({ ...draft, instructions: event.target.value }),
              })),
            h('details', { className: 'bm-advanced' },
              h('summary', null, t('form.promptAdvanced')),
              h('p', { className: 'bm-form-hint' }, t('form.promptAdvancedHint')),
              h('label', { className: 'bm-label' }, t('form.audience'),
                h('input', {
                  className: 'bm-input', value: draft.audience || '',
                  placeholder: t('form.audiencePlaceholder'),
                  onChange: event => setDraft({ ...draft, audience: event.target.value }),
                })),
              h('label', { className: 'bm-label' }, t('form.outputContract'),
                h('textarea', {
                  className: 'bm-area', value: draft.outputContract || '', rows: 2,
                  placeholder: t('form.outputContractPlaceholder'),
                  onChange: event => setDraft({ ...draft, outputContract: event.target.value }),
                })),
              h('label', { className: 'bm-label' }, t('form.escalation'),
                h('textarea', {
                  className: 'bm-area', value: draft.escalation || '', rows: 2,
                  placeholder: t('form.escalationPlaceholder'),
                  onChange: event => setDraft({ ...draft, escalation: event.target.value }),
                })),
              h('label', { className: 'bm-label' }, t('form.handoff'),
                h('input', {
                  className: 'bm-input', value: draft.handoff || '',
                  placeholder: t('form.handoffPlaceholder'),
                  onChange: event => setDraft({ ...draft, handoff: event.target.value }),
                }))),
            h(BotAvatarEditor, {
              mode: props.mode,
              useCustom: avatarCustom,
              onModeChange: (next) => {
                setAvatarCustom(next)
                if (next && !draft.avatar) {
                  const initialAv = pickRandomClientAvatar(avatarEngineStore.getSnapshot().engine)
                  setDraft({ ...draft, avatar: initialAv, color: initialAv.color })
                }
              },
              value: draft.avatar || defaultClientAvatar(draft.color),
              fallbackColor: draft.color,
              onChange: (nextAvatar) => setDraft({
                ...draft,
                avatar: nextAvatar,
                color: nextAvatar.color || draft.color,
              }),
            }),
            modelBox,
            h('label', { className: 'bm-label' }, t('perm.label'),
              h('select', {
                className: 'bm-input',
                value: draft.approvalPolicy || 'ask',
                onChange: event => setDraft({ ...draft, approvalPolicy: event.target.value }),
              },
                h('option', { value: 'never' }, t('perm.readOnly')),
                h('option', { value: 'ask' }, t('perm.workspaceWrite')),
                h('option', { value: 'always' }, t('perm.fullAccess')))),
            h('label', { className: 'bm-label' }, t('form.tools'),
              h('input', {
                className: 'bm-input',
                value: ((draft.tools && draft.tools.allow) || []).join(', '),
                placeholder: t('form.toolsPlaceholder'),
                onChange: event => setDraft({
                  ...draft,
                  tools: {
                    ...(draft.tools || {}),
                    allow: event.target.value.split(',').map(item => item.trim()).filter(Boolean),
                  },
                }),
              })),
            error ? h('div', { className: 'bm-error' }, error) : null,
            h('div', { className: 'bm-form-actions' },
              h('button', { type: 'button', className: 'bm-btn', onClick: props.onCancel }, t('form.cancel')),
              h('button', { type: 'submit', className: 'bm-btn primary', disabled: busy || String(draft.name).trim() === '' },
                busy ? t('form.busy') : t(props.mode === 'create' ? 'form.create' : 'form.save'))),
          )
        }

        function BriefBox(props) {
          const t = useT()
          const [text, setText] = useState('')
          const [picked, setPicked] = useState([])
          const [busy, setBusy] = useState(false)
          const [notice, setNotice] = useState('')
          const toggle = (id) => setPicked(current => (current.includes(id) ? current.filter(item => item !== id) : [...current, id]))
          const send = async () => {
            if (busy) return
            if (String(text).trim() === '') { setNotice(t('brief.needText')); return }
            const targets = props.bots.filter(bot => picked.includes(bot.id) && bot.sessionId)
            if (targets.length === 0) { setNotice(t('brief.pick')); return }
            setBusy(true)
            setNotice('')
            try {
              for (const bot of targets) {
                await props.onCommand('bot.dispatch', { botId: bot.id, text: `[Team brief from the user] ${String(text).trim()}`, source: 'chat' })
              }
              setText('')
              setNotice(t('brief.sent', { n: targets.length }))
            } catch (failure) {
              setNotice(interpolate(t('err.brief'), { msg: failure && failure.message ? failure.message : String(failure) }))
            } finally {
              setBusy(false)
            }
          }
          return h('section', { className: 'bm-brief' },
            h('h2', null, t('brief.title')),
            h('p', null, t('brief.body')),
            h('div', { className: 'bm-picks' }, props.bots.map(bot => h('label', {
              key: bot.id, className: 'bm-pick', 'data-on': picked.includes(bot.id),
            },
              h('input', {
                type: 'checkbox', checked: picked.includes(bot.id),
                onChange: () => toggle(bot.id),
              }),
              bot.name))),
            h('textarea', {
              className: 'bm-area', rows: 3, value: text, placeholder: t('brief.placeholder'),
              onChange: event => setText(event.target.value),
            }),
            h('div', { className: 'bm-form-actions' },
              notice ? h('span', { className: 'bm-ok', style: { marginRight: 'auto' } }, notice) : null,
              h('button', { type: 'button', className: 'bm-btn primary', disabled: busy, onClick: send },
                busy ? t('form.busy') : t('brief.send'))),
          )
        }

        function BotCard(props) {
          const t = useT()
          const [confirming, setConfirming] = useState(false)
          const [migrating, setMigrating] = useState(false)
          const bot = props.bot
          const migrate = async () => {
            if (migrating) return
            setMigrating(true)
            try {
              await props.onMigrate(bot)
            } catch (_error) { /* the card keeps its old record on failure */ } finally {
              setMigrating(false)
            }
          }
          const summary = props.summary
          return h('article', { className: 'bm-card' },
            h('div', { className: 'bm-card-top' },
              h(BotAvatarBadge, { bot, size: 'md' }),
              h('div', null,
                h('div', { className: 'bm-name' }, bot.name),
                h('div', { className: 'bm-role' }, bot.role || '—')),
              h('span', { className: 'bm-chip' },
                !summary ? t('card.missing') : summary.running ? t('card.working') : t('card.ready'))),
            h('p', { className: 'bm-desc' }, bot.instructions || t('form.instructionsPlaceholder')),
            bot.dir
              ? h('div', { className: 'bm-dir', title: bot.dir }, `${t('card.workspace')} · ${bot.dir}`)
              : null,
            confirming
              ? h('div', { className: 'bm-card-actions' },
                h('span', { className: 'bm-ok', style: { width: '100%' } }, t('card.confirm')),
                h('button', { className: 'bm-btn small', onClick: () => setConfirming(false) }, t('card.cancel')),
                h('button', { className: 'bm-btn small danger', onClick: () => { props.onDelete(bot); setConfirming(false) } }, t('card.delete')))
              : h('div', { className: 'bm-card-actions' },
                !bot.dir
                  ? h('button', { className: 'bm-btn small', disabled: migrating, onClick: migrate },
                    migrating ? t('card.migrating') : t('card.migrate'))
                  : null,
                h('button', {
                  className: 'bm-btn small primary', disabled: !summary,
                  onClick: () => { if (summary) props.onOpen(bot) },
                }, t('card.open')),
                h('button', { className: 'bm-btn small', onClick: () => props.onEdit(bot) }, t('card.edit')),
                h('button', { className: 'bm-btn small danger', onClick: () => setConfirming(true) }, t('card.delete'))),
          )
        }

        function SessionRow(props) {
          const t = useT()
          const [confirming, setConfirming] = useState('')
          const summary = props.summary
          const time = summary && typeof summary.updatedAt === 'number'
            ? new Date(summary.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
            : ''
          const act = (kind) => {
            const action = kind
            setConfirming('')
            Promise.resolve(props.onManage(props.chat, action)).catch(() => undefined)
          }
          return h('div', {
            className: 'bm-srow-wrap',
            'data-active': props.active === true ? 'true' : undefined,
          },
            h('button', {
              type: 'button',
              className: 'bm-srow',
              'data-primary': props.primary === true,
              onClick: props.onOpen,
            },
              h('span', { className: 'bm-srow-dot', 'data-running': Boolean(summary && summary.running) }),
              h('span', { className: 'bm-srow-title' }, props.title),
              props.archived ? h('span', { className: 'bm-srow-tag' }, t('chat.archived')) : null,
              time ? h('span', { className: 'bm-srow-time' }, time) : null),
            confirming === ''
              ? h('span', { className: 'bm-srow-ops' },
                h('button', {
                  type: 'button', className: 'bm-srow-op', title: t('chat.archive'),
                  onClick: (e) => { e.stopPropagation(); setConfirming('archive') },
                }, t('chat.archive')),
                h('button', {
                  type: 'button', className: 'bm-srow-op danger', title: t('chat.delete'),
                  onClick: (e) => { e.stopPropagation(); setConfirming('delete') },
                }, t('chat.delete')))
              : h('span', { className: 'bm-srow-confirm' },
                h('span', null, confirming === 'archive' ? t('chat.archiveConfirm') : t('chat.deleteConfirm')),
                h('button', { type: 'button', className: 'bm-btn small', onClick: () => setConfirming('') }, t('card.cancel')),
                h('button', {
                  type: 'button', className: 'bm-btn small danger',
                  onClick: () => act(confirming),
                }, t('card.delete'))))
        }

        function RoutineSection(props) {
          const t = useT()
          const [open, setOpen] = useState(false)
          const [error, setError] = useState('')
          const [busy, setBusy] = useState(false)
          const routines = props.routines || []
          const act = (command, payload) => {
            setBusy(true)
            setError('')
            props.onCommand(command, payload)
              .catch((failure) => setError(failure && failure.message ? failure.message : String(failure)))
              .finally(() => setBusy(false))
          }
          const create = async (draft) => {
            setError('')
            await props.onCommand('routine.save', {
              botId: props.bot.id,
              name: draft.name,
              prompt: draft.prompt,
              contract: draft.contract,
              schedule: draft.schedule,
              tz: draft.tz,
              policy: { repeat: draft.repeat },
              enabled: true,
            })
            setOpen(false)
          }
          const preview = async (schedule) => props.onCommand('routine.preview', { schedule, tz: routineZone })
          const row = (routine) => h('div', { key: routine.id, className: 'bm-routine' },
            h('div', { className: 'bm-routine-text' },
              h('div', { className: 'bm-routine-name' },
                `${routine.origin?.kind === 'bot' ? '🤖 ' : ''}${routine.name}`),
              h('div', { className: 'bm-routine-meta' },
                `${routineSummary(routine, t)}${routine.lastStatus ? ` · ${routine.lastStatus}` : ''}${routine.nextAt ? ` · ${t('routine.next')} ${routineStamp(routine.nextAt)}` : ''}${routine.pausedReason ? ` · ${routine.pausedReason}` : ''}`),
              h('div', { className: 'bm-routine-prompt' }, routine.prompt)),
            h('div', { className: 'bm-routine-actions' },
              h('button', {
                className: 'bm-btn small', disabled: busy,
                onClick: () => act('routine.run', { routineId: routine.id }),
              }, t('routine.run')),
              h('button', {
                className: 'bm-btn small', disabled: busy,
                onClick: () => act('routine.toggle', { routineId: routine.id, enabled: !routine.enabled }),
              }, routine.enabled ? t('routine.pause') : t('routine.resume')),
              h('button', {
                className: 'bm-btn small danger', disabled: busy,
                onClick: () => act('routine.delete', { routineId: routine.id }),
              }, t('routine.delete'))))
          const form = open
            ? h(RoutineComposer, {
              bot: props.bot,
              autoFocus: true,
              onSubmit: create,
              onPreview: preview,
              onCancel: () => setOpen(false),
            })
            : null
          return h('section', { className: 'bm-block' },
            h('div', { className: 'bm-block-head' },
              h('h3', null, t('detail.routines')),
              h('button', { className: 'bm-section-add', onClick: () => setOpen(value => !value) }, t('routine.new'))),
            error ? h('div', { className: 'bm-error' }, error) : null,
            routines.length === 0 ? h('p', { className: 'bm-muted' }, t('routine.none')) : null,
            routines.length > 0 ? h('div', { className: 'bm-routine-list' }, routines.map(row)) : null,
            form)
        }

        function BotDetail(props) {
          const t = useT()
          const [confirming, setConfirming] = useState(false)
          const [migrating, setMigrating] = useState(false)
          const [audit, setAudit] = useState(null)
          const bot = props.bot
          const auditKey = `${bot.id}:${bot.updatedAt || ''}:${bot.role || ''}:${bot.instructions || ''}:${bot.audience || ''}:${bot.outputContract || ''}:${bot.escalation || ''}`
          useEffect(() => {
            if (typeof props.onCommand !== 'function' || !bot.id) return undefined
            let alive = true
            props.onCommand('prompt.audit', { botId: bot.id })
              .then((result) => { if (alive) setAudit(result && result.audit ? result.audit : null) })
              .catch(() => { if (alive) setAudit(null) })
            return () => { alive = false }
          }, [auditKey])
          const summary = props.summary
          const catalog = props.models && props.models.catalog
          const modelSelection = effectiveModelOf(catalog, bot.model)
          const vision = modelVisionOf(catalog, modelSelection)
          const migrate = async () => {
            if (migrating) return
            setMigrating(true)
            try { await props.onMigrate(bot) } catch (_error) { /* keep the record */ } finally { setMigrating(false) }
          }
          return h('div', { className: 'bm-detail' },
            h('header', { className: 'bm-dhead' },
              h(BotAvatarBadge, { bot, size: 'lg', animated: true }),
              h('div', { className: 'bm-dhead-text' },
                h('div', { className: 'bm-name bm-name-lg' }, bot.name),
                h('div', { className: 'bm-role' }, bot.role || '—'),
                bot.dir ? h('div', { className: 'bm-dir', title: bot.dir }, `${t('detail.workspace')} · ${bot.dir}`) : null)),
            h('div', { className: 'bm-dactions' },
              h('button', { className: 'bm-btn primary', disabled: !bot.sessionId, onClick: () => bot.sessionId && props.onOpen(bot) }, t('card.open')),
              !bot.dir
                ? h('button', { className: 'bm-btn', disabled: migrating, onClick: migrate },
                  migrating ? t('card.migrating') : t('card.migrate'))
                : null,
              h('button', { className: 'bm-btn', onClick: () => props.onEdit(bot) }, t('card.edit')),
              confirming
                ? h('span', { className: 'bm-confirm' },
                  h('span', null, t('card.confirm')),
                  h('button', { className: 'bm-btn small', onClick: () => setConfirming(false) }, t('card.cancel')),
                  h('button', { className: 'bm-btn small danger', onClick: () => { props.onDelete(bot); setConfirming(false) } }, t('card.delete')))
                : h('button', { className: 'bm-btn danger', onClick: () => setConfirming(true) }, t('card.delete'))),
            h('section', { className: 'bm-block' },
              h('h3', null, t('detail.instructions')),
              h('p', null, bot.instructions || t('form.instructionsPlaceholder'))),
            bot.audience
              ? h('section', { className: 'bm-block' }, h('h3', null, t('detail.audience')), h('p', null, bot.audience))
              : null,
            bot.outputContract
              ? h('section', { className: 'bm-block' }, h('h3', null, t('detail.outputContract')), h('p', null, bot.outputContract))
              : null,
            bot.escalation
              ? h('section', { className: 'bm-block' }, h('h3', null, t('detail.escalation')), h('p', null, bot.escalation))
              : null,
            bot.handoff
              ? h('section', { className: 'bm-block' }, h('h3', null, t('detail.handoff')), h('p', null, bot.handoff))
              : null,
            audit
              ? h('section', { className: 'bm-block bm-audit' },
                h('div', { className: 'bm-block-head' },
                  h('h3', null, t('prompt.title')),
                  h('span', { className: 'bm-audit-verdict', 'data-verdict': audit.verdict },
                    `${t(`prompt.${audit.verdict}`)} · ${Math.round((audit.score || 0) * 100)}%`)),
                h('div', { className: 'bm-audit-parts' },
                  PROMPT_COMPONENT_KEYS.map((key) => h('span', {
                    key, className: 'bm-cap', 'data-state': audit.components && audit.components[key] ? 'yes' : 'no',
                  }, t(`prompt.component.${key}`)))),
                audit.issues && audit.issues.length > 0
                  ? h('ul', { className: 'bm-audit-issues' },
                    audit.issues.slice(0, 4).map((issue, index) => h('li', {
                      key: `${issue.code}-${index}`, 'data-level': issue.level,
                    }, issue.message)))
                  : h('p', { className: 'bm-muted' }, t('prompt.ok')))
              : null,
            h('section', { className: 'bm-block' },
              h('h3', null, t('detail.model')),
              h('p', null, describeModel(t, catalog, bot.model)),
              h('div', { className: 'bm-model-caps' },
                h('span', {
                  className: 'bm-cap',
                  'data-state': vision === true ? 'yes' : vision === false ? 'no' : 'unknown',
                }, vision === true ? t('form.visionYes') : vision === false ? t('form.visionNo') : t('form.visionUnknown')))),
            h('section', { className: 'bm-block' },
              h('div', { className: 'bm-block-head' },
                h('h3', null, t('detail.sessions')),
                h('button', {
                  type: 'button', className: 'bm-btn small', title: t('chat.new'),
                  disabled: props.chatBusy === true,
                  onClick: () => props.onNewChat && props.onNewChat(),
                }, `+ ${t('chat.new')}`)),
              h('p', { className: 'bm-muted bm-chat-hint' }, t('chat.keepMemory')),
              props.sessions.length === 0
                ? h('p', { className: 'bm-muted' }, t('detail.noSessions'))
                : h('div', { className: 'bm-slist' }, props.sessions.map(row => h(SessionRow, {
                  key: row.id,
                  chat: row,
                  title: row.title,
                  summary: row.summary,
                  primary: row.primary,
                  active: row.active,
                  archived: row.archived,
                  onOpen: () => props.onOpenSession(row.id),
                  onManage: props.onManageChat,
                }))),
              props.archives && props.archives.length > 0
                ? h('div', { className: 'bm-archives' },
                  h('h4', null, t('chat.archives')),
                  h('div', { className: 'bm-slist' }, props.archives.map(row => h('div', {
                    key: `${row.chatId}:${row.archivedAt || row.deletedAt}`,
                    className: 'bm-srow bm-archive-row',
                  },
                    h('span', { className: 'bm-srow-dot' }),
                    h('span', { className: 'bm-srow-title' },
                      `${row.kind === 'delete' ? t('chat.deleted') : t('chat.archived')} · ${row.title || row.sessionId || ''}`),
                    h('button', {
                      type: 'button', className: 'bm-srow-op', title: t('chat.removeArchive'),
                      onClick: () => props.onRemoveArchive && props.onRemoveArchive(row),
                    }, '×')))))
                : null),
            h(RoutineSection, {
              bot,
              routines: props.routines,
              onCommand: props.onCommand,
            }),
            props.brief ? props.brief : null,
          )
        }

        // Host-injected context (memory recall, scene navigation, runtime reminders)
        // is part of the prompt, not part of the conversation the user typed.
        const INJECTED_CONTEXT_TAGS = [
          'relevant-memories', 'scene-navigation', 'system-reminder', 'runtime-context',
          'skill-catalog', 'time-context', 'memory-context', 'workspace-context',
          'sibling-conversations', 'bot-context', 'user-core',
        ]

        const stripContextTagBlocks = (chunk) => {
          let out = chunk
          for (const tag of INJECTED_CONTEXT_TAGS) {
            out = out.replace(new RegExp(`<${tag}(?:\\s[^>]*)?>[\\s\\S]*?<\\/${tag}>`, 'gi'), '')
            out = out.replace(new RegExp(`<${tag}(?:\\s[^>]*)?>[\\s\\S]*$`, 'i'), '')
            out = out.replace(new RegExp(`<\\/${tag}>`, 'gi'), '')
          }
          return out
        }

