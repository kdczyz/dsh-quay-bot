        function MemoryHubPanel(props) {
          const t = useT()
          const memory = props.memory || {
            provider: 'memory_tencentdb',
            teamId: 'dsh-botmode',
            userId: 'default',
            prefetchEnabled: true,
            syncEnabled: true,
            syncGroupRooms: true,
            autoReflectionEnabled: true,
            reflectionOnTurnEnd: true,
            reflectionContextTokenThreshold: 120000,
            reflectionGroupRooms: false,
            health: null,
            providers: [],
            catalog: [],
          }
          const [teamId, setTeamId] = useState(memory.teamId || 'dsh-botmode')
          const [userId, setUserId] = useState(memory.userId || 'default')
          const [prefetchEnabled, setPrefetchEnabled] = useState(memory.prefetchEnabled !== false)
          const [syncEnabled, setSyncEnabled] = useState(memory.syncEnabled !== false)
          const [syncGroupRooms, setSyncGroupRooms] = useState(memory.syncGroupRooms !== false)
          const [autoReflectionEnabled, setAutoReflectionEnabled] = useState(memory.autoReflectionEnabled !== false)
          const [reflectionOnTurnEnd, setReflectionOnTurnEnd] = useState(memory.reflectionOnTurnEnd !== false)
          const [reflectionThreshold, setReflectionThreshold] = useState(Number(memory.reflectionContextTokenThreshold ?? 120000))
          const [reflectionGroupRooms, setReflectionGroupRooms] = useState(memory.reflectionGroupRooms === true)
          const [expandedId, setExpandedId] = useState('')
          const [cfgDrafts, setCfgDrafts] = useState({})
          const [installSource, setInstallSource] = useState('')
          const [searchBotId, setSearchBotId] = useState((props.bots[0] && props.bots[0].id) || '')
          const [searchQuery, setSearchQuery] = useState('')
          const [searchOut, setSearchOut] = useState('')
          const [busy, setBusy] = useState(false)
          const [notice, setNotice] = useState('')
          const [error, setError] = useState('')

          useEffect(() => {
            setTeamId(memory.teamId || 'dsh-botmode')
            setUserId(memory.userId || 'default')
            setPrefetchEnabled(memory.prefetchEnabled !== false)
            setSyncEnabled(memory.syncEnabled !== false)
            setSyncGroupRooms(memory.syncGroupRooms !== false)
            setAutoReflectionEnabled(memory.autoReflectionEnabled !== false)
            setReflectionOnTurnEnd(memory.reflectionOnTurnEnd !== false)
            setReflectionThreshold(Number(memory.reflectionContextTokenThreshold ?? 120000))
            setReflectionGroupRooms(memory.reflectionGroupRooms === true)
          }, [memory.teamId, memory.userId, memory.prefetchEnabled, memory.syncEnabled, memory.syncGroupRooms, memory.autoReflectionEnabled, memory.reflectionOnTurnEnd, memory.reflectionContextTokenThreshold, memory.reflectionGroupRooms])

          const runAction = async (fn, successMsg = '') => {
            setBusy(true)
            setError('')
            setNotice('')
            try {
              const out = await fn()
              if (successMsg) setNotice(successMsg)
              return out
            } catch (failure) {
              setError(failure && failure.message ? failure.message : String(failure))
              return undefined
            } finally {
              setBusy(false)
            }
          }

          const health = memory.health
          const healthState = !health ? 'warn'
            : health.ok && health.mode === 'fallback-local' ? 'warn'
              : health.ok ? 'ok' : 'err'
          const modeLabel = !health ? t('memory.modeOffline')
            : health.mode === 'gateway' ? t('memory.modeGateway')
              : health.mode === 'fallback-local' ? t('memory.modeFallback')
                : health.mode === 'local-sqlite' ? t('memory.modeLocal')
                  : health.mode === 'builtin' ? t('memory.modeBuiltin')
                    : (health.ok ? health.mode : t('memory.modeOffline'))

          const openConfig = (provider) => {
            if (expandedId === provider.id) { setExpandedId(''); return }
            setCfgDrafts(prev => ({ ...prev, [provider.id]: { ...(provider.config || {}) } }))
            setExpandedId(provider.id)
          }

          const updateDraftField = (providerId, key, value) => {
            setCfgDrafts(prev => ({
              ...prev,
              [providerId]: { ...(prev[providerId] || {}), [key]: value },
            }))
          }

          const saveProviderConfig = async (provider) => {
            const draft = cfgDrafts[provider.id] || {}
            const coerced = {}
            for (const field of provider.configSchema || []) {
              const val = draft[field.key]
              if (field.type === 'integer' || field.type === 'number') coerced[field.key] = Number(val)
              else if (field.type === 'boolean') coerced[field.key] = Boolean(val)
              else coerced[field.key] = String(val ?? '')
            }
            await runAction(() => props.onCommand('memory.configure', {
              providerId: provider.id,
              config: coerced,
            }), t('memory.saved'))
          }

          const doSearch = async (event) => {
            event.preventDefault()
            if (!searchQuery.trim()) return
            const botId = searchBotId || (props.bots[0] && props.bots[0].id) || ''
            const res = await runAction(() => props.onCommand('memory.search', {
              botId,
              query: searchQuery.trim(),
            }))
            if (res) setSearchOut(res.text || t('memory.searchEmpty'))
          }

          return h('div', { className: 'bm-mem-panel' },
            h('header', { className: 'bm-mem-head' },
              h('div', null,
                h('div', { className: 'bm-eyebrow' }, t('pane.memory')),
                h('h2', { className: 'bm-title' }, t('memory.title')),
                h('p', { className: 'bm-sub' }, t('memory.subtitle'))),
              h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
                h('span', { className: 'bm-mem-badge', 'data-state': healthState }, modeLabel),
                h('button', {
                  type: 'button', className: 'bm-btn small', disabled: busy,
                  onClick: () => runAction(() => props.onCommand('memory.test', { providerId: memory.provider }), ''),
                }, busy ? t('memory.testing') : t('memory.test')))),
            health && health.detail ? h('div', { className: 'bm-muted' }, health.detail) : null,
            error ? h('div', { className: 'bm-error' }, error) : null,
            notice ? h('div', { className: 'bm-ok' }, notice) : null,

            h('section', { className: 'bm-form' },
              h('h2', null, t('memory.globalSettings')),
              h('div', { className: 'bm-row' },
                h('label', { className: 'bm-label' }, t('memory.teamId'),
                  h('input', { className: 'bm-input', value: teamId, onChange: e => setTeamId(e.target.value) })),
                h('label', { className: 'bm-label' }, t('memory.userId'),
                  h('input', { className: 'bm-input', value: userId, onChange: e => setUserId(e.target.value) }))),
              h('div', { className: 'bm-mem-checks' },
                h('label', null,
                  h('input', { type: 'checkbox', checked: prefetchEnabled, onChange: e => setPrefetchEnabled(e.target.checked) }),
                  t('memory.prefetch')),
                h('label', null,
                  h('input', { type: 'checkbox', checked: syncEnabled, onChange: e => setSyncEnabled(e.target.checked) }),
                  t('memory.sync')),
                h('label', null,
                  h('input', { type: 'checkbox', checked: syncGroupRooms, onChange: e => setSyncGroupRooms(e.target.checked) }),
                  t('memory.syncRooms'))),
              h('div', { className: 'bm-mem-checks' },
                h('label', null,
                  h('input', { type: 'checkbox', checked: autoReflectionEnabled, onChange: e => setAutoReflectionEnabled(e.target.checked) }),
                  t('memory.autoReflection')),
                h('label', null,
                  h('input', { type: 'checkbox', checked: reflectionOnTurnEnd, disabled: !autoReflectionEnabled, onChange: e => setReflectionOnTurnEnd(e.target.checked) }),
                  t('memory.reflectionOnTurnEnd')),
                h('label', null,
                  h('input', { type: 'checkbox', checked: reflectionGroupRooms, disabled: !autoReflectionEnabled, onChange: e => setReflectionGroupRooms(e.target.checked) }),
                  t('memory.reflectionRooms'))),
              h('label', { className: 'bm-label' }, t('memory.reflectionThreshold'),
                h('input', {
                  className: 'bm-input', type: 'number', min: 0, step: 10000,
                  value: reflectionThreshold, disabled: !autoReflectionEnabled,
                  onChange: e => setReflectionThreshold(Math.max(0, Number(e.target.value) || 0)),
                })),
              h('p', { className: 'bm-form-hint' }, t('memory.reflectionHint')),
              memory.reflection && (memory.reflection.running > 0 || memory.reflection.queued > 0 || memory.reflection.retrying > 0)
                ? h('p', { className: 'bm-muted' }, `Reflection: ${memory.reflection.running || 0} running · ${memory.reflection.queued || 0} queued · ${memory.reflection.retrying || 0} retrying`)
                : null,
              h('div', { className: 'bm-form-actions' },
                h('button', {
                  type: 'button', className: 'bm-btn primary small', disabled: busy,
                  onClick: () => runAction(() => props.onCommand('memory.configure', {
                    teamId: teamId.trim(),
                    userId: userId.trim(),
                    prefetchEnabled,
                    syncEnabled,
                    syncGroupRooms,
                    autoReflectionEnabled,
                    reflectionOnTurnEnd,
                    reflectionContextTokenThreshold: reflectionThreshold,
                    reflectionGroupRooms,
                  }), t('memory.saved')),
                }, t('memory.saveSettings')))),

            h('section', { className: 'bm-block' },
              h('h3', null, t('memory.providers')),
              h('div', { className: 'bm-mem-grid' }, (memory.providers || []).map(provider => {
                const isExpanded = expandedId === provider.id
                const draft = cfgDrafts[provider.id] || provider.config || {}
                return h('div', { key: provider.id, className: 'bm-mem-card', 'data-active': provider.active === true },
                  h('div', { className: 'bm-mem-card-top' },
                    h('strong', { className: 'bm-name' }, provider.displayName),
                    h('span', { className: 'bm-mem-badge' }, provider.bundled ? t('memory.bundled') : t('memory.downloaded')),
                    h('span', { className: 'bm-mem-badge' }, `v${provider.version}`),
                    provider.active
                      ? h('span', { className: 'bm-mem-badge', 'data-state': 'ok' }, t('memory.inUse'))
                      : null,
                    h('div', { style: { marginLeft: 'auto', display: 'flex', gap: '6px' } },
                      (provider.configSchema || []).length > 0
                        ? h('button', { type: 'button', className: 'bm-btn small', onClick: () => openConfig(provider) },
                          isExpanded ? t('memory.hideConfig') : t('memory.config'))
                        : null,
                      !provider.active
                        ? h('button', {
                          type: 'button', className: 'bm-btn small primary', disabled: busy,
                          onClick: () => runAction(() => props.onCommand('memory.select', { providerId: provider.id }), ''),
                        }, t('memory.use'))
                        : null,
                      !provider.bundled
                        ? h('button', {
                          type: 'button', className: 'bm-btn small danger', disabled: busy,
                          onClick: () => runAction(() => props.onCommand('memory.uninstall', { providerId: provider.id }), ''),
                        }, t('memory.uninstall'))
                        : null)),
                  provider.description ? h('p', { className: 'bm-muted', style: { margin: 0 } }, provider.description) : null,
                  isExpanded
                    ? h('div', { className: 'bm-mem-cfg' },
                      (provider.configSchema || []).map(field => {
                        const val = draft[field.key] ?? field.default ?? ''
                        if (field.type === 'boolean') {
                          return h('label', { key: field.key, style: { display: 'inline-flex', alignItems: 'center', gap: '8px', fontSize: '12px' } },
                            h('input', {
                              type: 'checkbox', checked: Boolean(val),
                              onChange: e => updateDraftField(provider.id, field.key, e.target.checked),
                            }),
                            field.label || field.key)
                        }
                        return h('label', { key: field.key, className: 'bm-label' },
                          field.label || field.key,
                          h('input', {
                            className: 'bm-input',
                            type: field.secret ? 'password' : (field.type === 'integer' || field.type === 'number' ? 'number' : 'text'),
                            value: String(val),
                            placeholder: field.description || '',
                            onChange: e => updateDraftField(provider.id, field.key, e.target.value),
                          }))
                      }),
                      h('div', { className: 'bm-form-actions' },
                        h('button', {
                          type: 'button', className: 'bm-btn small primary', disabled: busy,
                          onClick: () => saveProviderConfig(provider),
                        }, t('memory.saveConfig'))))
                    : null)
              }))),

            h('section', { className: 'bm-form' },
              h('h2', null, t('memory.installTitle')),
              h('p', { className: 'bm-form-hint' }, t('memory.installHint')),
              h('div', { className: 'bm-compose-row' },
                h('input', {
                  className: 'bm-input', value: installSource, placeholder: t('memory.installPlaceholder'),
                  onChange: e => setInstallSource(e.target.value),
                }),
                h('button', {
                  type: 'button', className: 'bm-btn primary', disabled: busy || installSource.trim() === '',
                  onClick: async () => {
                    const ok = await runAction(() => props.onCommand('memory.install', {
                      source: installSource.trim(),
                      activate: true,
                      overwrite: true,
                    }), t('memory.saved'))
                    if (ok) setInstallSource('')
                  },
                }, t('memory.installBtn'))),
              (memory.catalog || []).length > 0
                ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '6px' } },
                  h('div', { className: 'bm-muted' }, t('memory.catalogTitle')),
                  (memory.catalog || []).map(item => h('div', { key: item.id, className: 'bm-mem-card' },
                    h('div', { className: 'bm-mem-card-top' },
                      h('strong', { className: 'bm-name' }, item.displayName),
                      h('span', { className: 'bm-mem-badge' }, `v${item.version}`),
                      h('button', {
                        type: 'button', className: 'bm-btn small', style: { marginLeft: 'auto' },
                        disabled: busy || item.installed,
                        onClick: () => runAction(() => props.onCommand('memory.install', {
                          source: item.installSource,
                          activate: true,
                          overwrite: true,
                        }), t('memory.saved')),
                      }, item.installed ? t('memory.installed') : t('memory.catalogInstall'))),
                    h('p', { className: 'bm-muted', style: { margin: 0 } }, item.description))))
                : null),

            props.bots.length > 0
              ? h('form', { className: 'bm-form', onSubmit: doSearch },
                h('h2', null, t('memory.searchTitle')),
                h('div', { className: 'bm-row' },
                  h('select', {
                    className: 'bm-input', value: searchBotId || props.bots[0].id,
                    onChange: e => setSearchBotId(e.target.value),
                  }, props.bots.map(bot => h('option', { key: bot.id, value: bot.id }, bot.name))),
                  h('div', { className: 'bm-compose-row' },
                    h('input', {
                      className: 'bm-input', value: searchQuery, placeholder: t('memory.searchPlaceholder'),
                      onChange: e => setSearchQuery(e.target.value),
                    }),
                    h('button', { type: 'submit', className: 'bm-btn primary', disabled: busy || searchQuery.trim() === '' }, t('memory.searchBtn')))),
                searchOut !== '' ? h('div', { className: 'bm-mem-results' }, searchOut) : null)
              : null)
        }

        function SettingsIcon(props) {
          const kind = props.kind || 'gear'
          const common = { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
          if (kind === 'model') {
            return h('svg', common, h('rect', { x: 6, y: 6, width: 12, height: 12, rx: 2 }), h('path', { d: 'M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4' }))
          }
          if (kind === 'skills') {
            return h('svg', common, h('path', { d: 'M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3z' }), h('path', { d: 'M12 12l8-4.5M12 12v9M12 12L4 7.5' }))
          }
          if (kind === 'tools') {
            return h('svg', common, h('path', { d: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.2 2.2-2.2-2.2 1.4-3z' }))
          }
          if (kind === 'workspace') {
            return h('svg', common, h('path', { d: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z' }))
          }
          if (kind === 'routines') {
            return h('svg', common, h('circle', { cx: 12, cy: 12, r: 9 }), h('path', { d: 'M12 7v5l3 2' }))
          }
          if (kind === 'artifacts') {
            return h('svg', common, h('rect', { x: 3, y: 4, width: 18, height: 4, rx: 1 }), h('path', { d: 'M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8M10 12h4' }))
          }
          if (kind === 'rooms') {
            return h('svg', common, h('rect', { x: 3, y: 4, width: 18, height: 16, rx: 2 }), h('path', { d: 'M9 4v16M15 4v16' }))
          }
          if (kind === 'soul') {
            return h('svg', common, h('path', { d: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z' }))
          }
          if (kind === 'memory') {
            return h('svg', common, h('path', { d: 'M9 4a5 5 0 0 0-4 8 4 4 0 0 0 2 7h3V4H9zM15 4a5 5 0 0 1 4 8 4 4 0 0 1-2 7h-3V4h1z' }))
          }
          if (kind === 'format') {
            return h('svg', common, h('path', { d: 'M4 6h16M4 12h10M4 18h14' }))
          }
          if (kind === 'usage') {
            return h('svg', common, h('rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }), h('path', { d: 'M8 16v-5M12 16V8M16 16v-3' }))
          }
          if (kind === 'approval') {
            return h('svg', common, h('path', { d: 'M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z' }), h('path', { d: 'M9.5 12l2 2 3.5-4' }))
          }
          if (kind === 'integrations') {
            return h('svg', common, h('path', { d: 'M12 2v5M7 7h10v4a5 5 0 0 1-10 0V7zM12 16v6' }))
          }
          if (kind === 'logs') {
            return h('svg', common, h('path', { d: 'M6 3h9l4 4v14H6z' }), h('path', { d: 'M9 11h6M9 15h6' }))
          }
          if (kind === 'system') {
            return h('svg', common,
              h('rect', { x: 3, y: 4, width: 18, height: 12, rx: 2 }),
              h('path', { d: 'M7 20h10M12 16v4M7 10h2l1.5-3 2.5 6 1.5-3H17' }))
          }
          return h('svg', common,
            h('circle', { cx: 12, cy: 12, r: 3 }),
            h('path', { d: 'M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 .9-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5.9H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z' }))
        }

        const FORMAT_PREVIEW_SAMPLE = [
          '> [!TIP] 现代 Agent 富媒体回复规范已生效，支持表格、提示框、Diff、折叠面板、图表与结构化卡片。',
          '',
          '| 模块 | 状态 | 说明 |',
          '| --- | --- | --- |',
          '| 扩展 Markdown | 已启用 | 表格 / Callouts / Diff / 折叠面板 |',
          '| 结构化卡片 | 已启用 | Metrics / Card / File / Artifact |',
          '',
          '```metrics',
          '{"title":"实时指标示例","items":[{"label":"吞吐","value":"128 req/s","delta":"+12%","tone":"ok"},{"label":"P95 延迟","value":"42ms","delta":"-8ms","tone":"ok"},{"label":"错误率","value":"0.02%","delta":"稳定","tone":"neutral"}]}',
          '```',
          '',
          '```diff',
          '- maxRounds = 16',
          '+ terminalState = "room_finish_task"',
          '```',
          '',
          '```mermaid',
          'flowchart LR',
          '  A[用户指令] --> B[多 Bot 并行处理]',
          '  B --> C[room_finish_task 验收完成]',
          '```',
          '',
          '<details><summary>展开查看折叠详情</summary>冗长的诊断日志或背景信息可收纳在折叠面板里，不干扰主回复阅读。</details>',
          '',
          '<artifact type="html" title="独立 HTML 预览卡"><div style="font-family:sans-serif;padding:12px;color:#0f172a"><strong>Artifact 预览</strong><p style="margin:4px 0 0;color:#475569">复杂代码、报告或 HTML 片段自动分流到独立卡片中。</p></div></artifact>',
        ].join('\n')

        function SystemMonitorPanel(props) {
          const t = useT()
          const initialCfg = (props.settings && props.settings.system) || {}
          const initialInfo = props.initialSystem || (props.screenGateway && props.screenGateway.host) || null
          const [info, setInfo] = useState(initialInfo)
          const [endpoints, setEndpoints] = useState(null)
          const [live, setLive] = useState(true)
          const [busy, setBusy] = useState(false)
          const [notice, setNotice] = useState('')
          const [error, setError] = useState('')

          const [gatewayUrl, setGatewayUrl] = useState(initialCfg.gatewayUrl || '')
          const [adminToken, setAdminToken] = useState(initialCfg.adminToken || '')
          const [diskPaths, setDiskPaths] = useState(Array.isArray(initialCfg.diskPaths) ? initialCfg.diskPaths.join(', ') : '/')
          const [refreshIntervalSec, setRefreshIntervalSec] = useState(String(initialCfg.refreshIntervalSec ?? 5))
          const [frameRate, setFrameRate] = useState(String([60, 30, 15].includes(Number(initialCfg.frameRate)) ? Number(initialCfg.frameRate) : 30))
          const [qualityMode, setQualityMode] = useState(['high', 'balanced', 'low'].includes(initialCfg.qualityMode) ? initialCfg.qualityMode : 'high')
          const [pushUrl, setPushUrl] = useState(initialCfg.pushUrl || '')
          const [pushIntervalSec, setPushIntervalSec] = useState(String(initialCfg.pushIntervalSec ?? 0))
          const [pushToken, setPushToken] = useState(initialCfg.pushToken || '')

          const fetchNow = async () => {
            setError('')
            try {
              const res = await props.onCommand('system.info', {})
              if (res && res.system) setInfo(res.system)
              if (res && res.config && res.config.endpoints) setEndpoints(res.config.endpoints)
            } catch (err) {
              setError(err && err.message ? err.message : String(err))
            }
          }

          useEffect(() => {
            void fetchNow()
            void props.onCommand('system.config.get', {})
              .then((res) => {
                const cfg = res && res.config
                if (cfg) {
                  setGatewayUrl(cfg.gatewayUrl || '')
                  setAdminToken(cfg.adminToken || '')
                  setDiskPaths(Array.isArray(cfg.diskPaths) ? cfg.diskPaths.join(', ') : '/')
                  setRefreshIntervalSec(String(cfg.refreshIntervalSec ?? 5))
                  setFrameRate(String([60, 30, 15].includes(Number(cfg.frameRate)) ? Number(cfg.frameRate) : 30))
                  setQualityMode(['high', 'balanced', 'low'].includes(cfg.qualityMode) ? cfg.qualityMode : 'high')
                  setPushUrl(cfg.pushUrl || '')
                  setPushIntervalSec(String(cfg.pushIntervalSec ?? 0))
                  setPushToken(cfg.pushToken || '')
                  if (cfg.endpoints) setEndpoints(cfg.endpoints)
                }
              })
              .catch(() => {})
          }, [])

          useEffect(() => {
            if (!live) return undefined
            const sec = Math.max(1, Math.min(60, Number(refreshIntervalSec) || 5))
            let cancelled = false
            let es = null
            let pollTimer = null
            let watchdog = null
            let receivedAny = false

            const startPolling = () => {
              if (cancelled || pollTimer) return
              if (es) {
                try { es.close() } catch (_e) { /* ignore */ }
                es = null
              }
              if (watchdog) {
                window.clearTimeout(watchdog)
                watchdog = null
              }
              void fetchNow()
              pollTimer = window.setInterval(() => { void fetchNow() }, sec * 1000)
            }

            if (typeof window.EventSource === 'function') {
              es = new window.EventSource(`/botmode/api/system/stream?interval=${encodeURIComponent(String(sec))}`, { withCredentials: true })
              watchdog = window.setTimeout(() => {
                if (!cancelled && !receivedAny) startPolling()
              }, Math.max(4000, sec * 1000 + 2500))
              es.onmessage = (ev) => {
                if (cancelled || !ev.data) return
                try {
                  const pkt = JSON.parse(ev.data)
                  if (pkt && (pkt.cpu || pkt.memory || pkt.disk || pkt.uptime)) {
                    receivedAny = true
                    if (watchdog) {
                      window.clearTimeout(watchdog)
                      watchdog = null
                    }
                    setInfo(prev => ({ ...(prev || {}), ...pkt, available: true }))
                  }
                } catch (_e) { /* ignore */ }
              }
              es.onerror = () => {
                if (!cancelled) startPolling()
              }
            } else {
              startPolling()
            }

            return () => {
              cancelled = true
              if (es) {
                try { es.close() } catch (_e) { /* ignore */ }
                es = null
              }
              if (watchdog) {
                window.clearTimeout(watchdog)
                watchdog = null
              }
              if (pollTimer) {
                window.clearInterval(pollTimer)
                pollTimer = null
              }
            }
          }, [live, refreshIntervalSec])

          const saveConfig = async () => {
            setBusy(true)
            setError('')
            setNotice('')
            try {
              const res = await props.onCommand('system.config.save', {
                config: {
                  gatewayUrl: gatewayUrl.trim(),
                  adminToken: adminToken.trim(),
                  diskPaths: diskPaths.split(/[,\n]/).map(s => s.trim()).filter(Boolean),
                  refreshIntervalSec: Number(refreshIntervalSec) || 5,
                  frameRate: Number(frameRate) || 30,
                  qualityMode,
                  pushUrl: pushUrl.trim(),
                  pushIntervalSec: Number(pushIntervalSec) || 0,
                  pushToken: pushToken.trim(),
                },
              })
              if (res && res.config && res.config.endpoints) setEndpoints(res.config.endpoints)
              setNotice(res && res.gatewaySynced
                ? t('settings.saved')
                : `${t('settings.saved')}${res && res.gatewayError ? ` (${res.gatewayError})` : ''}`)
              await fetchNow()
            } catch (err) {
              setError(err && err.message ? err.message : String(err))
            } finally {
              setBusy(false)
            }
          }

          const triggerPush = async () => {
            setBusy(true)
            setError('')
            setNotice('')
            try {
              const res = await props.onCommand('system.push', {
                url: pushUrl.trim() || undefined,
                token: pushToken.trim() || undefined,
              })
              if (res && res.ok) {
                setNotice(`${t('system.pushOk')} (HTTP ${res.status_code}, ${res.latency_ms}ms)`)
              } else {
                setError((res && res.error) || 'Push failed')
              }
            } catch (err) {
              setError(err && err.message ? err.message : String(err))
            } finally {
              setBusy(false)
            }
          }

          const cpu = info && info.cpu
          const mem = info && info.memory
          const disk = info && info.disk
          const up = info && info.uptime
          const fallbackMemTotal = mem && mem.total_mb != null ? mem.total_mb : (info && info.limit_mb != null ? info.limit_mb : null)
          const fallbackMemAvail = mem && mem.available_mb != null ? mem.available_mb : (info && info.available_mb != null ? info.available_mb : null)
          const fallbackMemUsed = mem && mem.used_mb != null
            ? mem.used_mb
            : (fallbackMemTotal != null && fallbackMemAvail != null ? Math.max(0, fallbackMemTotal - fallbackMemAvail) : null)
          const memPct = mem && mem.usage_percent != null
            ? mem.usage_percent
            : (fallbackMemTotal != null && fallbackMemTotal > 0 && fallbackMemUsed != null
              ? Math.round((fallbackMemUsed / fallbackMemTotal) * 1000) / 10
              : null)
          const gwOnline = Boolean(info && info.available !== false && info.gatewayAvailable !== false && (cpu || mem || disk || up || fallbackMemAvail != null))
          const isFallback = Boolean(info && (info.degraded || info.source === 'host-fallback'))
          const cgroupDisabled = info && info.cgroup === false

          const metricBar = (pct) => {
            const num = Number(pct)
            if (!Number.isFinite(num)) return null
            const clamped = Math.max(0, Math.min(100, num))
            return h('div', { className: 'bm-sys-bar' },
              h('div', {
                className: 'bm-sys-bar-fill',
                'data-warn': clamped >= 75 && clamped < 90,
                'data-crit': clamped >= 90,
                style: { width: `${clamped}%` },
              }))
          }

          return h('div', { className: 'bm-set-panel' },
            error ? h('div', { className: 'bm-error' }, error) : null,
            notice ? h('div', { className: 'bm-ok' }, notice) : null,
            h('section', { className: 'bm-form' },
              h('div', { className: 'bm-block-head' },
                h('h2', null, t('system.title')),
                h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
                  h('span', { className: 'bm-act-chip' }, `${t('system.gatewayStatus')}: ${gwOnline ? t('system.online') : (isFallback ? t('system.fallbackMode') : t('system.offline'))}`),
                  cgroupDisabled ? h('span', { className: 'bm-act-chip' }, t('system.cgroupOff')) : null,
                  h('button', {
                    type: 'button', className: 'bm-btn small',
                    onClick: () => setLive(v => !v),
                  }, live ? t('system.liveOn') : t('system.liveOff')),
                  h('button', {
                    type: 'button', className: 'bm-btn small',
                    onClick: () => { void fetchNow() },
                  }, t('system.refresh')))),
              h('p', { className: 'bm-form-hint' }, t('system.hint')),
              info && (info.hostname || info.platform || info.gatewayError)
                ? h('div', { className: 'bm-host-mini-meta', style: { marginBottom: '2px' } },
                  info.hostname ? h('span', { className: 'bm-act-chip' }, `${t('system.hostname')}: ${info.hostname}`) : null,
                  info.os && info.arch ? h('span', { className: 'bm-act-chip' }, `${info.os} ${info.arch}${info.kernel ? ` (${info.kernel})` : ''}`) : (info.platform ? h('span', { className: 'bm-act-chip' }, info.platform) : null),
                  info.gatewayError ? h('span', { className: 'bm-act-chip', style: { color: '#f59e0b' } }, info.gatewayError) : null)
                : null,
              h('div', { className: 'bm-sys-grid' },
                h('div', { className: 'bm-sys-card' },
                  h('span', { className: 'bm-sys-card-label' }, t('system.cpu')),
                  h('strong', { className: 'bm-sys-card-val' }, cpu && cpu.usage_percent != null ? `${cpu.usage_percent}%` : '—'),
                  metricBar(cpu && cpu.usage_percent),
                  h('span', { className: 'bm-sys-card-sub' }, cpu
                    ? `${t('system.cores')}: ${cpu.cores}${cpu.load_avg ? ` · ${t('system.load')}: ${cpu.load_avg['1m']} / ${cpu.load_avg['5m']} / ${cpu.load_avg['15m']}` : ''}`
                    : '—')),
                h('div', { className: 'bm-sys-card' },
                  h('span', { className: 'bm-sys-card-label' }, t('system.memory')),
                  h('strong', { className: 'bm-sys-card-val' }, memPct != null ? `${memPct}%` : '—'),
                  metricBar(memPct),
                  h('span', { className: 'bm-sys-card-sub' }, fallbackMemTotal != null
                    ? `${fallbackMemUsed ?? '—'} / ${fallbackMemTotal} MB (${t('system.available')} ${fallbackMemAvail ?? '—'} MB)`
                    : (fallbackMemAvail != null ? `${t('system.available')} ${fallbackMemAvail} MB` : '—'))),
                h('div', { className: 'bm-sys-card' },
                  h('span', { className: 'bm-sys-card-label' }, `${t('system.disk')}${disk && disk.path ? ` (${disk.path})` : ''}`),
                  h('strong', { className: 'bm-sys-card-val' }, disk && disk.usage_percent != null ? `${disk.usage_percent}%` : '—'),
                  metricBar(disk && disk.usage_percent),
                  h('span', { className: 'bm-sys-card-sub' }, disk && disk.total_gb != null
                    ? `${disk.used_gb} / ${disk.total_gb} GB (${t('system.free')} ${disk.free_gb} GB)`
                    : '—')),
                h('div', { className: 'bm-sys-card' },
                  h('span', { className: 'bm-sys-card-label' }, t('system.uptime')),
                  h('strong', { className: 'bm-sys-card-val', style: { fontSize: '16px' } }, up && up.formatted ? up.formatted : '—'),
                  h('span', { className: 'bm-sys-card-sub' }, up && up.boot_time
                    ? `${t('system.bootTime')}: ${up.boot_time.replace('T', ' ').slice(0, 19)} UTC`
                    : (info && info.hostname ? info.hostname : '—')))),
              disk && Array.isArray(disk.mounts) && disk.mounts.length > 1
                ? h('div', { className: 'bm-table-wrap', style: { margin: '8px 0 0' } },
                  h('table', { className: 'bm-table' },
                    h('thead', null, h('tr', null,
                      h('th', null, t('system.mountsTitle')),
                      h('th', null, 'Used / Total'),
                      h('th', null, 'Free'),
                      h('th', null, '%'))),
                    h('tbody', null, disk.mounts.map(m => h('tr', { key: m.path },
                      h('td', null, m.path),
                      h('td', null, m.ok ? `${m.used_gb} / ${m.total_gb} GB` : (m.error || 'N/A')),
                      h('td', null, m.ok ? `${m.free_gb} GB` : '—'),
                      h('td', null, m.ok ? `${m.usage_percent}%` : '—'))))))
                : null),
            h('section', { className: 'bm-form' },
              h('h2', null, t('system.configTitle')),
              h('div', { className: 'bm-row' },
                h('label', { className: 'bm-label' }, t('system.gatewayUrl'),
                  h('input', {
                    className: 'bm-input', value: gatewayUrl,
                    placeholder: t('system.gatewayUrlPlaceholder'),
                    onChange: e => setGatewayUrl(e.target.value),
                  })),
                h('label', { className: 'bm-label' }, t('system.adminToken'),
                  h('input', {
                    className: 'bm-input', type: 'password', value: adminToken,
                    placeholder: t('system.adminTokenPlaceholder'),
                    onChange: e => setAdminToken(e.target.value),
                  }))),
              h('div', { className: 'bm-row' },
                h('label', { className: 'bm-label' }, t('system.diskPaths'),
                  h('input', {
                    className: 'bm-input', value: diskPaths,
                    placeholder: t('system.diskPathsPlaceholder'),
                    onChange: e => setDiskPaths(e.target.value),
                  })),
                h('label', { className: 'bm-label' }, t('system.refreshInterval'),
                  h('input', {
                    className: 'bm-input', type: 'number', min: 1, max: 60, value: refreshIntervalSec,
                    onChange: e => setRefreshIntervalSec(e.target.value),
                  })),
                h('label', { className: 'bm-label' }, t('system.frameRate'),
                  h('select', {
                    className: 'bm-input', value: frameRate,
                    onChange: e => setFrameRate(e.target.value),
                  }, [60, 30, 15].map(fps => h('option', { key: fps, value: String(fps) }, `${fps} fps`))),
                  h('span', { className: 'bm-form-hint', style: { display: 'block', marginTop: '2px' } }, t('system.frameRateHint'))),
                h('label', { className: 'bm-label' }, t('system.quality'),
                  h('select', {
                    className: 'bm-input', value: qualityMode,
                    onChange: e => setQualityMode(e.target.value),
                  }, [
                    ['high', t('system.qualityHigh')],
                    ['balanced', t('system.qualityBalanced')],
                    ['low', t('system.qualityLow')],
                  ].map(([value, label]) => h('option', { key: value, value }, label))),
                  h('span', { className: 'bm-form-hint', style: { display: 'block', marginTop: '2px' } }, t('system.qualityHint')))),
              h('div', { className: 'bm-row' },
                h('label', { className: 'bm-label' }, t('system.pushUrl'),
                  h('input', {
                    className: 'bm-input', value: pushUrl,
                    placeholder: t('system.pushUrlPlaceholder'),
                    onChange: e => setPushUrl(e.target.value),
                  })),
                h('label', { className: 'bm-label' }, t('system.pushInterval'),
                  h('input', {
                    className: 'bm-input', type: 'number', min: 0, max: 86400, value: pushIntervalSec,
                    onChange: e => setPushIntervalSec(e.target.value),
                  }))),
              h('label', { className: 'bm-label' }, t('system.pushToken'),
                h('input', {
                  className: 'bm-input', type: 'password', value: pushToken,
                  onChange: e => setPushToken(e.target.value),
                })),
              h('div', { className: 'bm-form-actions' },
                h('button', {
                  type: 'button', className: 'bm-btn primary', disabled: busy,
                  onClick: () => { void saveConfig() },
                }, t('system.saveConfig')),
                h('button', {
                  type: 'button', className: 'bm-btn', disabled: busy || !pushUrl.trim(),
                  onClick: () => { void triggerPush() },
                }, t('system.testPush')))),
            endpoints
              ? h('section', { className: 'bm-form' },
                h('h2', null, t('system.endpointsTitle')),
                h('div', { className: 'bm-table-wrap', style: { margin: 0 } },
                  h('table', { className: 'bm-table' },
                    h('tbody', null,
                      h('tr', null, h('th', null, 'Plugin Info (GET)'), h('td', null, h('code', null, endpoints.hostInfo))),
                      endpoints.hostAlias ? h('tr', null, h('th', null, 'Plugin Host Alias (GET)'), h('td', null, h('code', null, endpoints.hostAlias))) : null,
                      h('tr', null, h('th', null, 'Plugin Config (GET/PUT)'), h('td', null, h('code', null, endpoints.hostConfig))),
                      h('tr', null, h('th', null, 'Plugin SSE Stream (GET)'), h('td', null, h('code', null, endpoints.hostStream))),
                      h('tr', null, h('th', null, 'Plugin Push (POST)'), h('td', null, h('code', null, endpoints.hostPush))),
                      h('tr', null, h('th', null, 'Gateway Info (GET)'), h('td', null, h('code', null, endpoints.gatewayInfo))),
                      endpoints.gatewayAlias ? h('tr', null, h('th', null, 'Gateway Host Alias (GET)'), h('td', null, h('code', null, endpoints.gatewayAlias))) : null,
                      h('tr', null, h('th', null, 'Gateway Config (GET/PUT)'), h('td', null, h('code', null, endpoints.gatewayConfig))),
                      h('tr', null, h('th', null, 'Gateway Stream (GET)'), h('td', null, h('code', null, endpoints.gatewayStream)))))))
              : null)
        }

        function SettingsView(props) {
          const t = useT()
          const bots = props.bots || []
          const rooms = props.rooms || []
          const routines = props.routines || []
          const sections = props.sections || []
          const allTools = props.tools || []
          const artifacts = props.artifacts || []
          const mcpInfo = props.mcp || { configPath: '', servers: [], botServers: [], normalServers: [] }
          const webhooksList = props.webhooks || []
          const notificationLogs = props.notificationLogs || []
          const usage = props.usage || { totalTokens: 0, totalRoomMessages: 0, byRoom: [] }
          const runtimeInfo = props.runtime || {}
          const appSettings = props.settings || {
            responseFormat: { enabled: true, extendedMarkdown: true, diagramsAndMath: true, artifacts: true, structuredCards: true, multimodal: true },
            groupChat: { defaultTokenLimit: 0, defaultIdleRoundLimit: 5, enableSoftLock: true, enableErrorProbe: true, autoProgressReview: true, showActivityStrip: false },
            governance: { requireApprovalForBotCrud: true, defaultDailyTokenLimit: 0, protectExternalWrites: false },
            notifications: { enabled: false, desktopNotifications: true, webhookUrl: '', format: 'generic', secret: '', onApproval: true, onScreenHelp: true, onRoomComplete: true, onBudgetExceeded: true, onRoutineError: true, onRoutineComplete: true },
          }

          const [botId, setBotId] = useState(props.initialBotId || (bots[0] && bots[0].id) || '')
          const [moduleKey, setModuleKey] = useState(props.initialModule || 'soul')
          const [advOpen, setAdvOpen] = useState(true)
          const [busy, setBusy] = useState(false)
          const [notice, setNotice] = useState('')
          const [error, setError] = useState('')

          const bot = bots.find(item => item.id === botId) || bots[0] || null

          // Bot-level editable state
          const [botName, setBotName] = useState(bot ? bot.name : '')
          const [botRole, setBotRole] = useState(bot ? (bot.role || '') : '')
          const [botInstructions, setBotInstructions] = useState(bot ? (bot.instructions || '') : '')
          const [botColor, setBotColor] = useState(bot ? (bot.color || COLORS[0]) : COLORS[0])
          const [botAvatar, setBotAvatar] = useState(bot && bot.avatar ? { ...bot.avatar } : defaultClientAvatar(bot ? bot.color : COLORS[0]))
          const [botSectionId, setBotSectionId] = useState(bot ? (bot.sectionId || 'general') : 'general')
          const [botApproval, setBotApproval] = useState(bot ? (bot.approvalPolicy || 'ask') : 'ask')
          const [botPermRole, setBotPermRole] = useState(bot ? (bot.permissionRole || 'worker') : 'worker')
          const [botDailyLimit, setBotDailyLimit] = useState(bot ? (Number(bot.dailyTokenLimit) || 0) : 0)
          const [botToolsAllow, setBotToolsAllow] = useState(bot && bot.tools ? (bot.tools.allow || []).join(', ') : '')
          const [botToolsDeny, setBotToolsDeny] = useState(bot && bot.tools ? (bot.tools.deny || []).join(', ') : '')
          const [botModel, setBotModel] = useState(bot && bot.model ? { ...bot.model } : { ...EMPTY_MODEL })
          const [soulMd, setSoulMd] = useState('')
          const [memoryMd, setMemoryMd] = useState('')
          const [logs, setLogs] = useState([])

          // Modular Global Settings state
          const [rf, setRf] = useState(appSettings.responseFormat)
          const [gc, setGc] = useState(appSettings.groupChat)
          const [gov, setGov] = useState(appSettings.governance || { requireApprovalForBotCrud: true, defaultDailyTokenLimit: 0, protectExternalWrites: false })
          const [notif, setNotif] = useState(appSettings.notifications || { enabled: false, desktopNotifications: true, webhookUrl: '', format: 'generic', secret: '', onApproval: true, onScreenHelp: true, onRoomComplete: true, onBudgetExceeded: true, onRoutineError: true, onRoutineComplete: true })

          // MCP form state
          const [mcpForm, setMcpForm] = useState({ name: '', transport: 'stdio', command: '', argsText: '', url: '', envText: '', disabled: false })
          const [mcpProbe, setMcpProbe] = useState('')

          // Custom Skill editor state
          const [skillForm, setSkillForm] = useState({
            name: '',
            scope: 'shared',
            content: '---\nname: my-custom-skill\ndescription: Concise summary of when and how to use this skill.\n---\n\n# My Custom Skill\n\n1. Step one...\n',
          })

          // Inbound Webhook form state
          const [hookForm, setHookForm] = useState({
            name: '',
            targetKind: 'bot',
            targetId: (bots[0] && bots[0].id) || '',
            promptTemplate: '[Webhook {{name}} · {{event}}]\n{{payload}}',
          })

          useEffect(() => {
            if (!bot) return
            setBotName(bot.name || '')
            setBotRole(bot.role || '')
            setBotInstructions(bot.instructions || '')
            setBotColor(bot.color || COLORS[0])
            setBotAvatar(bot.avatar ? { ...bot.avatar } : defaultClientAvatar(bot.color || COLORS[0]))
            setBotSectionId(bot.sectionId || 'general')
            setBotApproval(bot.approvalPolicy || 'ask')
            setBotPermRole(bot.permissionRole || 'worker')
            setBotDailyLimit(Number(bot.dailyTokenLimit) || 0)
            setBotToolsAllow((bot.tools && bot.tools.allow ? bot.tools.allow : []).join(', '))
            setBotToolsDeny((bot.tools && bot.tools.deny ? bot.tools.deny : []).join(', '))
            setBotModel(bot.model ? { ...bot.model } : { ...EMPTY_MODEL })
            void props.onCommand('bot.files.read', { botId: bot.id })
              .then((res) => {
                if (res) {
                  setSoulMd(res.soul || '')
                  setMemoryMd(res.memoryMd || '')
                }
              })
              .catch(() => {})
          }, [bot && bot.id])

          useEffect(() => {
            setRf(appSettings.responseFormat)
            setGc(appSettings.groupChat)
            if (appSettings.governance) setGov(appSettings.governance)
            if (appSettings.notifications) setNotif(appSettings.notifications)
          }, [appSettings])

          const loadLogs = async () => {
            try {
              const res = await props.onCommand('logs.read', { limit: 80 })
              setLogs((res && res.entries) || [])
            } catch (_err) { /* ignore */ }
          }

          useEffect(() => {
            if (moduleKey === 'logs') void loadLogs()
          }, [moduleKey])

          const runSave = async (fn) => {
            setBusy(true)
            setError('')
            setNotice('')
            try {
              await fn()
              setNotice(t('settings.saved'))
              window.setTimeout(() => setNotice(''), 2000)
            } catch (failure) {
              setError(failure && failure.message ? failure.message : String(failure))
            } finally {
              setBusy(false)
            }
          }

          const saveBotPatch = async (extraDraft = {}, filesPatch = null) => {
            if (!bot) return
            const splitList = (raw) => String(raw || '').split(/[,\n]/).map(s => s.trim()).filter(Boolean)
            await props.onCommand('bot.save', {
              botId: bot.id,
              draft: {
                name: botName.trim() || bot.name,
                role: botRole.trim(),
                instructions: botInstructions,
                color: (botAvatar && botAvatar.color) || botColor,
                avatar: botAvatar,
                sectionId: botSectionId,
                approvalPolicy: botApproval,
                permissionRole: botPermRole,
                dailyTokenLimit: Number(botDailyLimit) || 0,
                model: botModel,
                tools: { allow: splitList(botToolsAllow), deny: splitList(botToolsDeny) },
                ...extraDraft,
              },
            })
            if (filesPatch) {
              await props.onCommand('bot.files.save', { botId: bot.id, ...filesPatch })
            }
          }

          const catalog = props.models && props.models.catalog
          const activeModelLabel = bot
            ? (modelLabelOf(catalog, effectiveModelOf(catalog, bot.model))
              || (bot.model && bot.model.model)
              || t('model.default'))
            : '—'
          const botRoutines = bot ? routines.filter(r => r.botId === bot.id) : []
          const toolCountLabel = bot && bot.tools && bot.tools.allow && bot.tools.allow.length > 0
            ? String(bot.tools.allow.length)
            : (allTools.length > 0 ? String(allTools.length) : t('settings.allTools'))
          const memLabel = props.memory ? props.memory.provider : 'memory_tencentdb'

          const navRow = (key, icon, label, valueText) => h('button', {
            key,
            type: 'button',
            className: 'bm-set-row',
            'data-active': moduleKey === key,
            onClick: () => { setModuleKey(key); setError(''); setNotice('') },
          },
            h('span', { className: 'bm-set-icon' }, h(SettingsIcon, { kind: icon })),
            h('span', { className: 'bm-set-row-label' }, label),
            valueText !== undefined && valueText !== '' ? h('span', { className: 'bm-set-row-val' }, valueText) : null,
            h('span', { className: 'bm-set-chev' }, '›'))

          const providers = (catalog && catalog.groups) || []
          const selectedProvider = providers.find(g => g.id === botModel.provider)
          const selectedModelEntry = modelEntryOf(catalog, botModel)

          const renderModuleBody = () => {
            if (moduleKey === 'memory') {
              return h('div', { className: 'bm-set-panel' },
                h(MemoryHubPanel, { memory: props.memory, bots, onCommand: props.onCommand }),
                bot
                  ? h('section', { className: 'bm-form' },
                    h('h2', null, `${bot.name} · ${t('settings.memoryMdTitle')}`),
                    h('textarea', {
                      className: 'bm-area', rows: 8, value: memoryMd,
                      onChange: e => setMemoryMd(e.target.value),
                    }),
                    h('div', { className: 'bm-form-actions' },
                      h('button', {
                        type: 'button', className: 'bm-btn primary', disabled: busy,
                        onClick: () => runSave(() => props.onCommand('bot.files.save', { botId: bot.id, memoryMd })),
                      }, t('settings.save'))))
                  : null)
            }

            if (moduleKey === 'format') {
              const toggleRf = (key) => {
                const next = { ...rf, [key]: !rf[key] }
                setRf(next)
                void runSave(() => props.onCommand('settings.save', { responseFormat: next }))
              }
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, t('settings.format')),
                  h('p', { className: 'bm-form-hint' }, t('settings.formatDesc')),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.fmtEnable')),
                    h('input', { type: 'checkbox', checked: rf.enabled !== false, onChange: () => toggleRf('enabled') })),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.fmtExtMd')),
                    h('input', { type: 'checkbox', checked: rf.extendedMarkdown !== false, onChange: () => toggleRf('extendedMarkdown') })),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.fmtDiagrams')),
                    h('input', { type: 'checkbox', checked: rf.diagramsAndMath !== false, onChange: () => toggleRf('diagramsAndMath') })),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.fmtArtifacts')),
                    h('input', { type: 'checkbox', checked: rf.artifacts !== false, onChange: () => toggleRf('artifacts') })),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.fmtCards')),
                    h('input', { type: 'checkbox', checked: rf.structuredCards !== false, onChange: () => toggleRf('structuredCards') })),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.fmtMultimodal')),
                    h('input', { type: 'checkbox', checked: rf.multimodal !== false, onChange: () => toggleRf('multimodal') }))),
                h('section', { className: 'bm-form' },
                  h('h2', null, t('settings.fmtPreview')),
                  h(MarkdownText, { text: FORMAT_PREVIEW_SAMPLE, formatOptions: rf })))
            }

            if (moduleKey === 'rooms') {
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, t('settings.rooms')),
                  h('div', { className: 'bm-row' },
                    h('label', { className: 'bm-label' }, t('settings.gcTokenLimit'),
                      h('input', {
                        type: 'number', min: 0, step: 50000, className: 'bm-input',
                        value: gc.defaultTokenLimit ?? 0,
                        onChange: e => setGc({ ...gc, defaultTokenLimit: Number(e.target.value) || 0 }),
                      })),
                    h('label', { className: 'bm-label' }, t('settings.gcIdleLimit'),
                      h('input', {
                        type: 'number', min: 1, max: 100, className: 'bm-input',
                        value: gc.defaultIdleRoundLimit ?? 5,
                        onChange: e => setGc({ ...gc, defaultIdleRoundLimit: Number(e.target.value) || 5 }),
                      }))),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.gcSoftLock')),
                    h('input', { type: 'checkbox', checked: gc.enableSoftLock !== false, onChange: e => setGc({ ...gc, enableSoftLock: e.target.checked }) })),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.gcErrorProbe')),
                    h('input', { type: 'checkbox', checked: gc.enableErrorProbe !== false, onChange: e => setGc({ ...gc, enableErrorProbe: e.target.checked }) })),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.gcAutoReview')),
                    h('input', { type: 'checkbox', checked: gc.autoProgressReview !== false, onChange: e => setGc({ ...gc, autoProgressReview: e.target.checked }) })),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.gcActivityStrip')),
                    h('input', { type: 'checkbox', checked: gc.showActivityStrip === true, onChange: e => setGc({ ...gc, showActivityStrip: e.target.checked }) })),
                  h('div', { className: 'bm-form-actions' },
                    h('button', {
                      type: 'button', className: 'bm-btn primary', disabled: busy,
                      onClick: () => runSave(() => props.onCommand('settings.save', { groupChat: gc })),
                    }, t('settings.save')))),
                rooms.length > 0
                  ? h('section', { className: 'bm-form' },
                    h('h2', null, `${t('pane.groups')} (${rooms.length})`),
                    rooms.map(r => h('div', { key: r.id, className: 'bm-routine' },
                      h('div', { className: 'bm-routine-text' },
                        h('span', { className: 'bm-routine-name' }, r.name),
                        h('span', { className: 'bm-routine-meta' }, `${r.mode} · ${r.status}${r.workDir ? ` · ${r.workDir}` : ''}`)),
                      h('button', { type: 'button', className: 'bm-btn small', onClick: () => props.onEditGroup(r) }, t('card.edit')))))
                  : null)
            }

            if (moduleKey === 'artifacts') {
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, `${t('settings.artifacts')} (${artifacts.length})`),
                  artifacts.length === 0
                    ? h('p', { className: 'bm-muted' }, t('settings.artifactsEmpty'))
                    : artifacts.map(item => {
                      const dlUrl = item.downloadUrl
                        || `/botmode/api/artifacts/download?id=${encodeURIComponent(item.artifactId || item.id)}${item.botId ? `&botId=${encodeURIComponent(item.botId)}` : ''}`
                      return h('div', { key: item.id, className: 'bm-routine' },
                        h('div', { className: 'bm-routine-text' },
                          h('span', { className: 'bm-routine-name' }, `${item.title} [${item.type}]`),
                          h('span', { className: 'bm-routine-meta' }, `${item.roomName || ''}${item.botName ? ` · @${item.botName}` : ''}${item.filename ? ` · ${item.filename}` : ''}`),
                          item.preview ? h('span', { className: 'bm-routine-prompt' }, item.preview) : null),
                        h('a', {
                          className: 'bm-btn small',
                          href: dlUrl,
                          download: item.filename || '',
                          style: { textDecoration: 'none', flex: 'none' },
                        }, t('rich.download')))
                    })))
            }

            if (moduleKey === 'usage') {
              return h('div', { className: 'bm-set-panel' },
                h(MetricsCard, {
                  data: {
                    title: t('settings.usage'),
                    items: [
                      { label: 'Total Tokens', value: `${Math.round((usage.totalTokens || 0) / 100) / 10}k`, tone: 'ok' },
                      { label: t('pane.bots'), value: String(usage.botCount ?? bots.length) },
                      { label: t('pane.groups'), value: String(usage.roomCount ?? rooms.length) },
                      { label: t('settings.routines'), value: String(usage.routineCount ?? routines.length) },
                    ],
                  },
                }),
                (usage.byRoom || []).length > 0
                  ? h('section', { className: 'bm-form' },
                    h('h2', null, t('pane.groups')),
                    h('div', { className: 'bm-table-wrap', style: { margin: 0 } },
                      h('table', { className: 'bm-table' },
                        h('thead', null, h('tr', null,
                          h('th', null, t('group.name')),
                          h('th', null, 'Status'),
                          h('th', null, 'Msgs'),
                          h('th', null, 'Tokens'))),
                        h('tbody', null, usage.byRoom.map(r => h('tr', { key: r.roomId },
                          h('td', null, r.name),
                          h('td', null, r.status),
                          h('td', null, String(r.messages)),
                          h('td', null, `${Math.round((r.tokensUsed || 0) / 100) / 10}k${r.tokenLimit > 0 ? ` / ${Math.round(r.tokenLimit / 1000)}k` : ''}`)))))))
                  : null)
            }

            if (moduleKey === 'system') {
              return h(SystemMonitorPanel, {
                settings: appSettings,
                screenGateway: props.screenGateway,
                initialSystem: props.systemInfo,
                onCommand: props.onCommand,
              })
            }

            if (moduleKey === 'mcp') {
              const botServers = Array.isArray(mcpInfo.botServers) ? mcpInfo.botServers : []
              const normalServers = Array.isArray(mcpInfo.normalServers) ? mcpInfo.normalServers : []
              const saveMcp = () => runSave(async () => {
                const name = String(mcpForm.name || '').trim()
                if (!name) throw new Error('MCP server name is required.')
                const cfg = { disabled: mcpForm.disabled === true }
                if (mcpForm.transport === 'streamable-http') {
                  cfg.type = 'streamable-http'
                  cfg.url = String(mcpForm.url || '').trim()
                } else {
                  cfg.command = String(mcpForm.command || '').trim()
                  cfg.args = String(mcpForm.argsText || '').trim()
                    ? String(mcpForm.argsText).trim().split(/\s+/)
                    : []
                  const envObj = {}
                  for (const line of String(mcpForm.envText || '').split('\n')) {
                    const idx = line.indexOf('=')
                    if (idx > 0) envObj[line.slice(0, idx).trim()] = line.slice(idx + 1).trim()
                  }
                  if (Object.keys(envObj).length > 0) cfg.env = envObj
                }
                await props.onCommand('mcp.save', { name, config: cfg })
                setMcpForm({ name: '', transport: 'stdio', command: '', argsText: '', url: '', envText: '', disabled: false })
              })
              const testMcp = async (srvName) => {
                setMcpProbe('')
                try {
                  const res = await props.onCommand('mcp.test', { name: srvName })
                  setMcpProbe(res && res.ok ? `✓ ${srvName}: ${res.detail || 'OK'}` : `✗ ${srvName}: ${(res && res.detail) || 'Failed'}`)
                } catch (err) {
                  setMcpProbe(`✗ ${srvName}: ${err && err.message ? err.message : String(err)}`)
                }
              }
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, `${t('settings.mcp')} (${botServers.length} Bot / ${normalServers.length} Shared)`),
                  h('p', { className: 'bm-form-hint' }, `${t('settings.mcpDesc')}${mcpInfo.configPath ? ` · ${mcpInfo.configPath}` : ''}`),
                  mcpProbe ? h('div', { className: mcpProbe.startsWith('✓') ? 'bm-ok' : 'bm-error' }, mcpProbe) : null,
                  botServers.length === 0
                    ? h('p', { className: 'bm-muted' }, 'No Bot-priority MCP servers configured yet.')
                    : botServers.map(srv => h('div', { key: srv.name, className: 'bm-routine' },
                      h('div', { className: 'bm-routine-text' },
                        h('span', { className: 'bm-routine-name' },
                          `${srv.name} [${srv.transport}]${srv.disabled ? ' (disabled)' : ''}${srv.overridesNormal ? ` · ★ ${t('settings.mcpOverride')}` : ''}`),
                        h('span', { className: 'bm-routine-meta' },
                          srv.url ? srv.url : `${srv.command} ${(srv.args || []).join(' ')}`)),
                      h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap' } },
                        h('button', { type: 'button', className: 'bm-btn small', disabled: busy, onClick: () => { void testMcp(srv.name) } }, t('settings.mcpTest')),
                        h('button', {
                          type: 'button', className: 'bm-btn small', disabled: busy,
                          onClick: () => runSave(() => props.onCommand('mcp.toggle', { name: srv.name, disabled: !srv.disabled })),
                        }, srv.disabled ? 'Enable' : 'Disable'),
                        h('button', {
                          type: 'button', className: 'bm-btn small',
                          onClick: () => setMcpForm({
                            name: srv.name,
                            transport: srv.transport === 'streamable-http' ? 'streamable-http' : 'stdio',
                            command: srv.command || '',
                            argsText: Array.isArray(srv.args) ? srv.args.join(' ') : '',
                            url: srv.url || '',
                            envText: '',
                            disabled: srv.disabled === true,
                          }),
                        }, t('card.edit')),
                        h('button', {
                          type: 'button', className: 'bm-btn small danger', disabled: busy,
                          onClick: () => runSave(() => props.onCommand('mcp.delete', { name: srv.name })),
                        }, '×')))),
                  normalServers.length > 0
                    ? h('div', { style: { marginTop: '10px' } },
                      h('p', { className: 'bm-form-hint' }, `Shared Normal-Mode MCP (${normalServers.length}):`),
                      h('div', { className: 'bm-picks' }, normalServers.map(s => h('span', { key: s.name, className: 'bm-act-chip' }, `${s.name} [shared · ${s.transport}]`))))
                    : null),
                h('section', { className: 'bm-form' },
                  h('h2', null, t('settings.mcpAdd')),
                  h('div', { className: 'bm-row' },
                    h('label', { className: 'bm-label' }, 'Name',
                      h('input', {
                        className: 'bm-input', placeholder: 'github / postgres / playwright',
                        value: mcpForm.name, onChange: e => setMcpForm({ ...mcpForm, name: e.target.value }),
                      })),
                    h('label', { className: 'bm-label' }, 'Transport',
                      h('select', {
                        className: 'bm-input', value: mcpForm.transport,
                        onChange: e => setMcpForm({ ...mcpForm, transport: e.target.value }),
                      },
                        h('option', { value: 'stdio' }, 'stdio (local command)'),
                        h('option', { value: 'streamable-http' }, 'streamable-http (remote URL)')))),
                  mcpForm.transport === 'streamable-http'
                    ? h('label', { className: 'bm-label' }, 'Endpoint URL',
                      h('input', {
                        className: 'bm-input', placeholder: 'https://mcp.example.com/sse',
                        value: mcpForm.url, onChange: e => setMcpForm({ ...mcpForm, url: e.target.value }),
                      }))
                    : h('div', null,
                      h('div', { className: 'bm-row' },
                        h('label', { className: 'bm-label' }, 'Command',
                          h('input', {
                            className: 'bm-input', placeholder: 'npx / uvx / node',
                            value: mcpForm.command, onChange: e => setMcpForm({ ...mcpForm, command: e.target.value }),
                          })),
                        h('label', { className: 'bm-label' }, 'Args (space separated)',
                          h('input', {
                            className: 'bm-input', placeholder: '-y @modelcontextprotocol/server-filesystem /path',
                            value: mcpForm.argsText, onChange: e => setMcpForm({ ...mcpForm, argsText: e.target.value }),
                          }))),
                      h('label', { className: 'bm-label' }, 'Env (KEY=VALUE per line, optional)',
                        h('textarea', {
                          className: 'bm-area', rows: 2, placeholder: 'GITHUB_TOKEN=ghp_xxx',
                          value: mcpForm.envText, onChange: e => setMcpForm({ ...mcpForm, envText: e.target.value }),
                        }))),
                  h('div', { className: 'bm-form-actions' },
                    h('button', { type: 'button', className: 'bm-btn primary', disabled: busy, onClick: saveMcp }, t('settings.save')))))
            }

            if (moduleKey === 'channels') {
              const origin = typeof window !== 'undefined' && window.location ? window.location.origin : ''
              const reqDesktopPerm = () => {
                if (typeof window !== 'undefined' && 'Notification' in window && window.Notification.requestPermission) {
                  void window.Notification.requestPermission()
                }
              }
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, t('settings.notifyTitle')),
                  h('p', { className: 'bm-form-hint' }, t('settings.channelsDesc')),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, 'Browser Desktop Notifications (approvals & screen takeover)'),
                    h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
                      h('button', { type: 'button', className: 'bm-btn small', onClick: reqDesktopPerm }, 'Allow'),
                      h('input', { type: 'checkbox', checked: notif.desktopNotifications !== false, onChange: e => setNotif({ ...notif, desktopNotifications: e.target.checked }) }))),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, 'Enable Outbound IM / Webhook Push'),
                    h('input', { type: 'checkbox', checked: notif.enabled === true, onChange: e => setNotif({ ...notif, enabled: e.target.checked }) })),
                  h('div', { className: 'bm-row' },
                    h('label', { className: 'bm-label' }, 'Format',
                      h('select', {
                        className: 'bm-input', value: notif.webhookFormat || notif.format || 'generic',
                        onChange: e => setNotif({ ...notif, webhookFormat: e.target.value }),
                      },
                        h('option', { value: 'generic' }, 'Generic JSON'),
                        h('option', { value: 'feishu' }, 'Feishu / Lark (飞书)'),
                        h('option', { value: 'wecom' }, 'WeCom (企业微信)'),
                        h('option', { value: 'dingtalk' }, 'DingTalk (钉钉)'),
                        h('option', { value: 'slack' }, 'Slack'))),
                    h('label', { className: 'bm-label' }, 'Secret (optional HMAC/token)',
                      h('input', {
                        className: 'bm-input', type: 'password', value: notif.webhookSecret || notif.secret || '',
                        onChange: e => setNotif({ ...notif, webhookSecret: e.target.value }),
                      }))),
                  h('label', { className: 'bm-label' }, 'Outbound Webhook URL',
                    h('input', {
                      className: 'bm-input', placeholder: 'https://open.feishu.cn/open-apis/bot/v2/hook/...',
                      value: notif.webhookUrl || '', onChange: e => setNotif({ ...notif, webhookUrl: e.target.value }),
                    })),
                  h('div', { className: 'bm-picks', style: { marginTop: '6px' } },
                    [
                      ['onApproval', 'Approvals'],
                      ['onScreenHelp', 'Screen Takeover'],
                      ['onRoomComplete', 'Room Complete'],
                      ['onBudgetExceeded', 'Budget Exceeded'],
                      ['onRoutineError', 'Routine Error'],
                      ['onRoutineComplete', 'Routine Completion'],
                    ].map(([k, lbl]) => h('button', {
                      key: k, type: 'button', className: 'bm-pick', 'data-on': notif[k] !== false,
                      onClick: () => setNotif({ ...notif, [k]: notif[k] === false }),
                    }, lbl))),
                  h('div', { className: 'bm-form-actions' },
                    h('button', {
                      type: 'button', className: 'bm-btn', disabled: busy,
                      onClick: () => runSave(async () => {
                        const res = await props.onCommand('notifications.test', { override: notif })
                        if (res && res.ok === false) throw new Error(res.error || 'Test failed')
                      }),
                    }, t('settings.notifyTest')),
                    h('button', {
                      type: 'button', className: 'bm-btn primary', disabled: busy,
                      onClick: () => runSave(() => props.onCommand('settings.save', { notifications: notif })),
                    }, t('settings.save'))),
                  notificationLogs.length > 0
                    ? h('div', { style: { marginTop: '10px' } },
                      notificationLogs.slice(0, 6).map((lg, i) => h('div', { key: `${lg.at}-${i}`, className: 'bm-routine' },
                        h('div', { className: 'bm-routine-text' },
                          h('span', { className: 'bm-routine-name' }, `${lg.ok ? '✓' : '✗'} [${lg.kind}] ${lg.title}`),
                          h('span', { className: 'bm-routine-meta' }, `${lg.at || ''}${lg.error ? ` · ${lg.error}` : ''}`)))))
                    : null),
                h('section', { className: 'bm-form' },
                  h('h2', null, `${t('settings.webhookTitle')} (${webhooksList.length})`),
                  webhooksList.length === 0
                    ? h('p', { className: 'bm-muted' }, 'No Inbound Webhooks yet.')
                    : webhooksList.map(wh => h('div', { key: wh.id, className: 'bm-routine' },
                      h('div', { className: 'bm-routine-text' },
                        h('span', { className: 'bm-routine-name' }, `${wh.name} → ${wh.targetKind}:${wh.targetId} (${wh.triggerCount || 0}×)`),
                        h('span', { className: 'bm-routine-meta' }, `POST ${origin}/botmode/api/webhook/${wh.id}`),
                        h('span', { className: 'bm-routine-prompt' }, `Secret: ${wh.secret}`)),
                      h('div', { style: { display: 'flex', gap: '6px' } },
                        h('button', {
                          type: 'button', className: 'bm-btn small', disabled: busy,
                          onClick: () => runSave(() => props.onCommand('webhook.test', { webhookId: wh.id })),
                        }, t('settings.webhookTest')),
                        h('button', {
                          type: 'button', className: 'bm-btn small danger', disabled: busy,
                          onClick: () => runSave(() => props.onCommand('webhook.delete', { webhookId: wh.id })),
                        }, '×')))),
                  h('h2', { style: { marginTop: '12px' } }, t('settings.webhookAdd')),
                  h('div', { className: 'bm-row' },
                    h('label', { className: 'bm-label' }, 'Name',
                      h('input', {
                        className: 'bm-input', placeholder: 'GitHub PR Alert / Sentry Hook',
                        value: hookForm.name, onChange: e => setHookForm({ ...hookForm, name: e.target.value }),
                      })),
                    h('label', { className: 'bm-label' }, 'Target Type',
                      h('select', {
                        className: 'bm-input', value: hookForm.targetKind,
                        onChange: e => {
                          const k = e.target.value
                          const firstId = k === 'room' ? ((rooms[0] && rooms[0].id) || '') : ((bots[0] && bots[0].id) || '')
                          setHookForm({ ...hookForm, targetKind: k, targetId: firstId })
                        },
                      },
                        h('option', { value: 'bot' }, 'Bot (1:1)'),
                        h('option', { value: 'room' }, 'Group Room')))),
                  h('label', { className: 'bm-label' }, 'Target',
                    h('select', {
                      className: 'bm-input', value: hookForm.targetId,
                      onChange: e => setHookForm({ ...hookForm, targetId: e.target.value }),
                    },
                      (hookForm.targetKind === 'room' ? rooms : bots).map(item => h('option', { key: item.id, value: item.id }, item.name)))),
                  h('label', { className: 'bm-label' }, 'Prompt Template ({{name}}, {{event}}, {{payload}})',
                    h('textarea', {
                      className: 'bm-area', rows: 2, value: hookForm.promptTemplate,
                      onChange: e => setHookForm({ ...hookForm, promptTemplate: e.target.value }),
                    })),
                  h('div', { className: 'bm-form-actions' },
                    h('button', {
                      type: 'button', className: 'bm-btn primary', disabled: busy,
                      onClick: () => runSave(async () => {
                        await props.onCommand('webhook.save', { draft: hookForm })
                        setHookForm({ ...hookForm, name: '' })
                      }),
                    }, t('settings.webhookAdd')))))
            }

            if (moduleKey === 'integrations') {
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, t('settings.integrations')),
                  h('div', { className: 'bm-table-wrap', style: { margin: 0 } },
                    h('table', { className: 'bm-table' },
                      h('tbody', null,
                        h('tr', null, h('th', null, 'State Root'), h('td', null, runtimeInfo.root || '—')),
                        h('tr', null, h('th', null, 'Host PID'), h('td', null, String(runtimeInfo.pid || '—'))),
                        h('tr', null, h('th', null, 'Memory Provider'), h('td', null, memLabel)),
                        h('tr', null, h('th', null, 'Registered Tools'), h('td', null, String(allTools.length)))))),
                  allTools.length > 0
                    ? h('div', { className: 'bm-picks' }, allTools.map(tn => h('span', { key: tn, className: 'bm-act-chip' }, tn)))
                    : null))
            }

            if (moduleKey === 'logs') {
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('div', { className: 'bm-block-head' },
                    h('h2', null, t('settings.logs')),
                    h('button', { type: 'button', className: 'bm-btn small', onClick: () => { void loadLogs() } }, t('settings.logsRefresh'))),
                  logs.length === 0
                    ? h('p', { className: 'bm-muted' }, t('settings.logsEmpty'))
                    : logs.map((entry, idx) => h('div', { key: entry.id || `lg${idx}`, className: 'bm-routine' },
                      h('div', { className: 'bm-routine-text' },
                        h('span', { className: 'bm-routine-name' }, `[${entry.roomName || entry.roomId}] ${entry.kind}${entry.botName ? ` · ${entry.botName}` : ''}`),
                        h('span', { className: 'bm-routine-meta' }, `${entry.at || ''}${entry.reason ? ` · ${entry.reason}` : ''}`))))))
            }

            // Bot-scoped settings modules
            if (!bot) {
              return h('div', { className: 'bm-set-panel' },
                h('div', { className: 'bm-empty' },
                  h('p', null, t('settings.noBot')),
                  h('button', { type: 'button', className: 'bm-btn primary', onClick: props.onNewBot }, t('page.new'))))
            }

            if (moduleKey === 'model') {
              const useCustom = Boolean(botModel.provider && botModel.model)
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, `${bot.name} · ${t('settings.model')}`),
                  h('div', { className: 'bm-seg' },
                    h('button', {
                      type: 'button', 'data-active': !useCustom,
                      onClick: () => setBotModel({ ...EMPTY_MODEL }),
                    }, t('form.modelDefault')),
                    h('button', {
                      type: 'button', 'data-active': useCustom,
                      onClick: () => {
                        const firstG = providers[0]
                        const firstM = firstG && firstG.models && firstG.models[0]
                        setBotModel({
                          provider: (firstG && firstG.id) || (catalog && catalog.default && catalog.default.provider) || '',
                          model: (firstM && firstM.id) || (catalog && catalog.default && catalog.default.model) || '',
                          reasoningEffort: '',
                        })
                      },
                    }, t('form.modelCustom'))),
                  useCustom
                    ? h('div', { className: 'bm-row' },
                      h('label', { className: 'bm-label' }, t('form.modelProvider'),
                        providers.length > 0
                          ? h('select', {
                            className: 'bm-input', value: botModel.provider,
                            onChange: (e) => {
                              const g = providers.find(item => item.id === e.target.value)
                              const m = g && g.models && g.models[0]
                              setBotModel({ provider: e.target.value, model: (m && m.id) || '', reasoningEffort: '' })
                            },
                          }, providers.map(g => h('option', { key: g.id, value: g.id }, g.name || g.id)))
                          : h('input', {
                            className: 'bm-input', value: botModel.provider,
                            onChange: e => setBotModel({ ...botModel, provider: e.target.value }),
                          })),
                      h('label', { className: 'bm-label' }, t('form.modelPick'),
                        selectedProvider && selectedProvider.models && selectedProvider.models.length > 0
                          ? h('select', {
                            className: 'bm-input', value: botModel.model,
                            onChange: e => setBotModel({ ...botModel, model: e.target.value, reasoningEffort: '' }),
                          }, selectedProvider.models.map(m => h('option', { key: m.id, value: m.id }, m.name || m.id)))
                          : h('input', {
                            className: 'bm-input', value: botModel.model,
                            onChange: e => setBotModel({ ...botModel, model: e.target.value }),
                          })))
                    : h('p', { className: 'bm-form-hint' }, t('form.modelDefaultHint')),
                  useCustom && selectedModelEntry && selectedModelEntry.reasoning && selectedModelEntry.reasoning.efforts
                    ? h('label', { className: 'bm-label' }, t('form.reasoning'),
                      h('select', {
                        className: 'bm-input', value: botModel.reasoningEffort || '',
                        onChange: e => setBotModel({ ...botModel, reasoningEffort: e.target.value }),
                      },
                        h('option', { value: '' }, t('form.reasoningDefault')),
                        selectedModelEntry.reasoning.efforts.map(ef => h('option', { key: ef.id, value: ef.id }, ef.name || ef.id))))
                    : null,
                  h('div', { className: 'bm-form-actions' },
                    h('button', { type: 'button', className: 'bm-btn', onClick: () => props.onReloadModels(true) }, t('form.modelRefresh')),
                    h('button', {
                      type: 'button', className: 'bm-btn primary', disabled: busy,
                      onClick: () => runSave(() => saveBotPatch({ model: botModel })),
                    }, t('settings.save')))))
            }

            if (moduleKey === 'tools') {
              const allowSet = new Set(String(botToolsAllow || '').split(/[,\n]/).map(s => s.trim()).filter(Boolean))
              const toggleTool = (name) => {
                const next = new Set(allowSet)
                if (next.has(name)) next.delete(name)
                else next.add(name)
                setBotToolsAllow([...next].join(', '))
              }
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, `${bot.name} · ${t('settings.tools')}`),
                  h('label', { className: 'bm-label' }, t('form.tools'),
                    h('input', {
                      className: 'bm-input', value: botToolsAllow, placeholder: t('form.toolsPlaceholder'),
                      onChange: e => setBotToolsAllow(e.target.value),
                    })),
                  allTools.length > 0
                    ? h('div', { className: 'bm-picks' }, allTools.map(tn => h('button', {
                      key: tn, type: 'button', className: 'bm-pick', 'data-on': allowSet.has(tn),
                      onClick: () => toggleTool(tn),
                    }, tn)))
                    : null,
                  h('div', { className: 'bm-form-actions' },
                    h('button', {
                      type: 'button', className: 'bm-btn primary', disabled: busy,
                      onClick: () => runSave(() => saveBotPatch()),
                    }, t('settings.save')))))
            }

            if (moduleKey === 'skills') {
              const discovered = Array.isArray(bot.discoveredSkills) ? bot.discoveredSkills : []
              const sharedDir = runtimeInfo && runtimeInfo.skillsRoot ? runtimeInfo.skillsRoot : ''
              const loadSkillForEdit = async (sk) => {
                try {
                  const res = await props.onCommand('skills.read', { botId: bot.id, name: sk.name })
                  if (res && res.skill) {
                    setSkillForm({
                      name: res.skill.name,
                      scope: res.skill.source === 'bot-local' ? 'bot' : 'shared',
                      content: res.skill.raw || '',
                    })
                  }
                } catch (err) {
                  setError(err && err.message ? err.message : String(err))
                }
              }
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, `${bot.name} · ${t('settings.skills')} (${discovered.filter(s => s.enabled !== false).length}/${discovered.length})`),
                  h('p', { className: 'bm-form-hint' }, [
                    'Priority: Bot local > Bot shared > Bot built-in > Shared normal skills',
                    bot.dir ? ` · ${bot.dir}/.dsh/skills/` : '',
                    sharedDir ? ` · ${sharedDir}` : '',
                  ].filter(Boolean).join('')),
                  discovered.length === 0
                    ? h('p', { className: 'bm-muted' }, 'No skills discovered yet.')
                    : discovered.map(sk => h('div', { key: sk.name, className: 'bm-routine' },
                      h('div', { className: 'bm-routine-text' },
                        h('span', { className: 'bm-routine-name' },
                          `${sk.name} [${sk.tier === 'bot' ? 'Bot 优先' : '共享'} · ${sk.source || 'bot'}]`),
                        h('span', { className: 'bm-routine-meta' }, sk.description || sk.path || '')),
                      h('div', { style: { display: 'flex', alignItems: 'center', gap: '6px' } },
                        h('input', {
                          type: 'checkbox',
                          title: 'Enable/disable for this Bot',
                          checked: sk.enabled !== false,
                          onChange: e => runSave(() => props.onCommand('skills.toggle', { botId: bot.id, name: sk.name, enabled: e.target.checked })),
                        }),
                        h('button', { type: 'button', className: 'bm-btn small', onClick: () => { void loadSkillForEdit(sk) } }, t('card.edit')),
                        sk.editable === true
                          ? h('button', {
                            type: 'button', className: 'bm-btn small danger', disabled: busy,
                            onClick: () => runSave(() => props.onCommand('skills.delete', {
                              botId: bot.id,
                              scope: sk.source === 'bot-local' ? 'bot' : 'shared',
                              name: sk.name,
                            })),
                          }, '×')
                          : null)))),
                h('section', { className: 'bm-form' },
                  h('h2', null, t('settings.skillsAdd')),
                  h('div', { className: 'bm-row' },
                    h('label', { className: 'bm-label' }, 'Skill Name (kebab-case)',
                      h('input', {
                        className: 'bm-input', placeholder: 'my-custom-skill',
                        value: skillForm.name, onChange: e => setSkillForm({ ...skillForm, name: e.target.value }),
                      })),
                    h('label', { className: 'bm-label' }, 'Target Library',
                      h('select', {
                        className: 'bm-input', value: skillForm.scope,
                        onChange: e => setSkillForm({ ...skillForm, scope: e.target.value }),
                      },
                        h('option', { value: 'shared' }, t('settings.skillsScopeShared')),
                        h('option', { value: 'bot' }, t('settings.skillsScopeBot'))))),
                  h('label', { className: 'bm-label' }, 'SKILL.md',
                    h('textarea', {
                      className: 'bm-area', rows: 10, value: skillForm.content,
                      onChange: e => setSkillForm({ ...skillForm, content: e.target.value }),
                    })),
                  h('div', { className: 'bm-form-actions' },
                    h('button', {
                      type: 'button', className: 'bm-btn primary', disabled: busy,
                      onClick: () => runSave(() => props.onCommand('skills.save', {
                        botId: bot.id,
                        scope: skillForm.scope,
                        name: skillForm.name,
                        content: skillForm.content,
                      })),
                    }, t('settings.save')))))
            }

            if (moduleKey === 'workspace') {
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, `${bot.name} · ${t('settings.workspace')}`),
                  h('div', { className: 'bm-table-wrap', style: { margin: 0 } },
                    h('table', { className: 'bm-table' },
                      h('tbody', null,
                        h('tr', null, h('th', null, 'Bot Directory'), h('td', null, bot.dir || '—')),
                        h('tr', null, h('th', null, 'Primary Session'), h('td', null, bot.sessionId || '—')))))))
            }

            if (moduleKey === 'routines') {
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, `${bot.name} · ${t('settings.routines')}`),
                  h(RoutineSection, { bot, routines: botRoutines, onCommand: props.onCommand })))
            }

            if (moduleKey === 'approval') {
              const todayTokens = (bot.tokenUsage && bot.tokenUsage.tokens) ? bot.tokenUsage.tokens : 0
              const todayDay = (bot.tokenUsage && bot.tokenUsage.day) ? bot.tokenUsage.day : ''
              return h('div', { className: 'bm-set-panel' },
                h('section', { className: 'bm-form' },
                  h('h2', null, `${bot.name} · ${t('settings.approval')}`),
                  h('label', { className: 'bm-label' }, t('form.approval'),
                    h('select', {
                      className: 'bm-input', value: botApproval,
                      onChange: e => setBotApproval(e.target.value),
                    },
                      h('option', { value: 'ask' }, t('approval.ask')),
                      h('option', { value: 'always' }, t('approval.allowAlways')),
                      h('option', { value: 'never' }, t('approval.denyAlways')))),
                  h('div', { className: 'bm-row' },
                    h('label', { className: 'bm-label' }, t('settings.botRole'),
                      h('select', {
                        className: 'bm-input', value: botPermRole,
                        onChange: e => setBotPermRole(e.target.value),
                      },
                        h('option', { value: 'worker' }, t('settings.botRoleWorker')),
                        h('option', { value: 'admin' }, t('settings.botRoleAdmin')))),
                    h('label', { className: 'bm-label' }, t('settings.botDailyLimit'),
                      h('input', {
                        type: 'number', min: 0, step: 10000, className: 'bm-input',
                        value: botDailyLimit,
                        onChange: e => setBotDailyLimit(Number(e.target.value) || 0),
                      }))),
                  h('p', { className: 'bm-form-hint' }, `Today usage${todayDay ? ` (${todayDay})` : ''}: ${todayTokens.toLocaleString()} tokens`),
                  h('div', { className: 'bm-form-actions' },
                    h('button', {
                      type: 'button', className: 'bm-btn primary', disabled: busy,
                      onClick: () => runSave(() => saveBotPatch({
                        approvalPolicy: botApproval,
                        permissionRole: botPermRole,
                        dailyTokenLimit: Number(botDailyLimit) || 0,
                      })),
                    }, t('settings.save')))),
                h('section', { className: 'bm-form' },
                  h('h2', null, t('settings.govTitle')),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.govBotCrud')),
                    h('input', {
                      type: 'checkbox', checked: gov.requireApprovalForBotCrud !== false,
                      onChange: e => setGov({ ...gov, requireApprovalForBotCrud: e.target.checked }),
                    })),
                  h('label', { className: 'bm-toggle-row' },
                    h('span', null, t('settings.govExtWrite')),
                    h('input', {
                      type: 'checkbox', checked: gov.protectExternalWrites === true,
                      onChange: e => setGov({ ...gov, protectExternalWrites: e.target.checked }),
                    })),
                  h('label', { className: 'bm-label' }, t('settings.govDefaultBudget'),
                    h('input', {
                      type: 'number', min: 0, step: 50000, className: 'bm-input',
                      value: gov.defaultDailyTokenLimit ?? 0,
                      onChange: e => setGov({ ...gov, defaultDailyTokenLimit: Number(e.target.value) || 0 }),
                    })),
                  h('div', { className: 'bm-form-actions' },
                    h('button', {
                      type: 'button', className: 'bm-btn primary', disabled: busy,
                      onClick: () => runSave(() => props.onCommand('settings.save', { governance: gov })),
                    }, t('settings.save')))))
            }

            // Default: `soul`
            return h('div', { className: 'bm-set-panel' },
              h('section', { className: 'bm-form' },
                h('h2', null, `${bot.name} · ${t('settings.soul')}`),
                h('p', { className: 'bm-form-hint' }, t('settings.soulHint')),
                h('div', { className: 'bm-row' },
                  h('label', { className: 'bm-label' }, t('form.name'),
                    h('input', { className: 'bm-input', value: botName, onChange: e => setBotName(e.target.value) })),
                  h('label', { className: 'bm-label' }, t('form.role'),
                    h('input', { className: 'bm-input', value: botRole, onChange: e => setBotRole(e.target.value) }))),
                h(BotAvatarEditor, {
                  mode: 'edit',
                  useCustom: true,
                  value: botAvatar,
                  fallbackColor: botColor,
                  onChange: (nextAv) => {
                    setBotAvatar(nextAv)
                    if (nextAv && nextAv.color) setBotColor(nextAv.color)
                  },
                }),
                h('label', { className: 'bm-label' }, t('form.instructions'),
                  h('textarea', { className: 'bm-area', rows: 4, value: botInstructions, onChange: e => setBotInstructions(e.target.value) })),
                h('label', { className: 'bm-label' }, 'SOUL.md',
                  h('textarea', { className: 'bm-area', rows: 6, value: soulMd, onChange: e => setSoulMd(e.target.value) })),
                h('div', { className: 'bm-form-actions' },
                  h('button', {
                    type: 'button', className: 'bm-btn primary', disabled: busy,
                    onClick: () => runSave(() => saveBotPatch({}, { soul: soulMd })),
                  }, t('settings.save')))))
          }

          return h('div', { className: 'bm-settings' },
            h('nav', { className: 'bm-set-nav' },
              h('div', { className: 'bm-set-hero' },
                h('div', { className: 'bm-set-hero-top' },
                  h('strong', { style: { fontSize: '14px' } }, t('settings.title')),
                  h('button', { type: 'button', className: 'bm-btn small', onClick: props.onNewBot }, `+ ${t('page.new')}`)),
                bot
                  ? h(BotAvatarBadge, { bot, avatar: botAvatar, size: 'lg', animated: true })
                  : null,
                bot ? h('strong', { style: { fontSize: '15px' } }, bot.name) : null,
                bots.length > 1
                  ? h('div', { className: 'bm-set-botpills' }, bots.map(item => h('button', {
                    key: item.id, type: 'button', className: 'bm-pick', 'data-on': bot && bot.id === item.id,
                    onClick: () => setBotId(item.id),
                  }, item.name)))
                  : null),
              h('div', { className: 'bm-set-card' },
                navRow('model', 'model', t('settings.model'), activeModelLabel),
                navRow('skills', 'skills', t('settings.skills'), String(
                  bot && Array.isArray(bot.discoveredSkills) && bot.discoveredSkills.length > 0
                    ? bot.discoveredSkills.filter(s => s.enabled !== false).length
                    : ((bot && bot.skills ? bot.skills.length : 0) + 5),
                )),
                navRow('mcp', 'integrations', t('settings.mcp'), String((mcpInfo.botServers || []).length)),
                navRow('tools', 'tools', t('settings.tools'), toolCountLabel)),
              h('div', { className: 'bm-set-group-label' }, t('settings.groupWork')),
              h('div', { className: 'bm-set-card' },
                navRow('workspace', 'workspace', t('settings.workspace'), ''),
                navRow('routines', 'routines', t('settings.routines'), String(botRoutines.length)),
                navRow('artifacts', 'artifacts', t('settings.artifacts'), String(artifacts.length)),
                navRow('rooms', 'rooms', t('settings.rooms'), String(rooms.length))),
              h('div', { className: 'bm-set-group-label' }, t('settings.groupAgent')),
              h('div', { className: 'bm-set-card' },
                navRow('soul', 'soul', t('settings.soul'), ''),
                navRow('memory', 'memory', t('settings.memory'), memLabel),
                navRow('format', 'format', t('settings.format'), rf.enabled !== false ? 'ON' : 'OFF'),
                navRow('usage', 'usage', t('settings.usage'), `${Math.round((usage.totalTokens || 0) / 100) / 10}k`)),
              h('div', { className: 'bm-set-card' },
                h('button', {
                  type: 'button', className: 'bm-set-row',
                  onClick: () => setAdvOpen(v => !v),
                },
                  h('span', { className: 'bm-set-icon' }, h(SettingsIcon, { kind: 'gear' })),
                  h('span', { className: 'bm-set-row-label' }, t('settings.groupAdvanced')),
                  h('span', { className: 'bm-set-chev' }, advOpen ? '⌄' : '›')),
                advOpen ? navRow('approval', 'approval', t('settings.approval'), bot ? `${bot.permissionRole || 'worker'} · ${bot.approvalPolicy}` : '') : null,
                advOpen ? navRow('channels', 'routines', t('settings.channels'), String(webhooksList.length)) : null,
                advOpen ? navRow('system', 'system', t('settings.system'), props.screenGateway && props.screenGateway.available ? 'ON' : '') : null,
                advOpen ? navRow('integrations', 'integrations', t('settings.integrations'), String(allTools.length)) : null,
                advOpen ? navRow('logs', 'logs', t('settings.logs'), '') : null)),
            h('div', { className: 'bm-set-body' },
              error ? h('div', { className: 'bm-error', style: { maxWidth: '780px', margin: '0 auto 12px' } }, error) : null,
              notice ? h('div', { className: 'bm-ok', style: { maxWidth: '780px', margin: '0 auto 12px' } }, notice) : null,
              renderModuleBody()))
        }

