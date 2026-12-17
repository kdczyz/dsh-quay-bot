        // ---- Home Files panel: Finder-style icon grid, gateway transfer ----
        const HMF_CSS = `
.hmf-root{--hmf-bg:#fff;--hmf-bar:#f4f5f7;--hmf-border:#e2e4e8;--hmf-text:#1d1d1f;--hmf-sub:#86868b;--hmf-hover:#e9f3fc;--hmf-sel:#d6e9fa;--hmf-accent:#2b8fd4;
  height:100%;min-height:0;display:flex;flex-direction:column;background:var(--hmf-bg);color:var(--hmf-text);font-size:13px;overflow:hidden;border-radius:10px;border:0.5px solid var(--hmf-border)}
@media (prefers-color-scheme:dark){.hmf-root{--hmf-bg:#1c1d21;--hmf-bar:#24262b;--hmf-border:#34363d;--hmf-text:#e8e8ed;--hmf-sub:#9b9ba4;--hmf-hover:#2c3945;--hmf-sel:#24445e;--hmf-accent:#5ab0ef}}
.hmf-bar{height:52px;flex:0 0 52px;display:flex;align-items:center;gap:6px;padding:0 12px;background:var(--hmf-bar);border-bottom:0.5px solid var(--hmf-border)}
.hmf-nav{display:flex;align-items:center;gap:2px}
.hmf-ib{appearance:none;border:0;background:transparent;color:var(--hmf-sub);width:30px;height:30px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0;flex:0 0 auto}
.hmf-ib:hover:not(:disabled){background:rgba(127,127,127,.14);color:var(--hmf-text)}
.hmf-ib:disabled{opacity:.32;cursor:default}
.hmf-ib.on{background:var(--hmf-sel);color:var(--hmf-accent)}
.hmf-title{font-size:15px;font-weight:650;margin-left:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:42%}
.hmf-spacer{flex:1}
.hmf-search{display:flex;align-items:center;gap:4px;height:28px;padding:0 8px;border-radius:8px;background:rgba(127,127,127,.1);border:0.5px solid transparent}
.hmf-search:focus-within{border-color:var(--hmf-accent);background:var(--hmf-bg)}
.hmf-search input{appearance:none;border:0;outline:0;background:transparent;color:var(--hmf-text);font-size:12px;width:130px}
.hmf-search input::placeholder{color:var(--hmf-sub)}
.hmf-body{position:relative;flex:1;min-height:0;overflow:auto}
.hmf-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:16px 6px;padding:18px 10px;align-content:start}
.hmf-item{appearance:none;border:0;background:transparent;color:var(--hmf-text);cursor:pointer;padding:8px 4px 10px;border-radius:10px;display:flex;flex-direction:column;align-items:center;gap:8px;text-decoration:none;min-width:0;transition:background .12s}
.hmf-item:hover{background:var(--hmf-hover)}
.hmf-item:active{background:var(--hmf-sel)}
.hmf-icon{width:60px;height:54px;display:flex;align-items:center;justify-content:center;flex:0 0 auto}
.hmf-icon svg{width:100%;height:100%;filter:drop-shadow(0 1px 1px rgba(0,0,0,.12))}
.hmf-name{font-size:12px;line-height:1.35;text-align:center;word-break:break-all;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;max-width:96px}
.hmf-list{padding:6px 4px}
.hmf-row{display:flex;align-items:center;gap:10px;padding:7px 12px;border-radius:8px;cursor:pointer;text-decoration:none;color:var(--hmf-text)}
.hmf-row:hover{background:var(--hmf-hover)}
.hmf-row .hmf-icon{width:30px;height:28px}
.hmf-row-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hmf-row-size{color:var(--hmf-sub);font-size:11px}
.hmf-head{display:flex;padding:6px 12px;color:var(--hmf-sub);font-size:11px;border-bottom:0.5px solid var(--hmf-border)}
.hmf-head .hmf-row-name{flex:1}
.hmf-state{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--hmf-sub);font-size:13px;pointer-events:none}
.hmf-err{margin:10px 12px;padding:8px 12px;border-radius:8px;background:rgba(231,76,60,.12);color:#c0392b;font-size:12px}
.hmf-path{color:var(--hmf-sub);font-size:11px;margin-left:6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hmf-svg-btn{width:16px;height:16px;display:block}
.hmf-access{margin:10px 12px 0;padding:14px 16px;border-radius:10px;background:var(--hmf-bar);border:0.5px solid var(--hmf-border);display:flex;flex-direction:column;gap:10px}
.hmf-access-title{font-weight:650;font-size:14px}
.hmf-access-hint{color:var(--hmf-sub);font-size:11px;line-height:1.5}
.hmf-check{display:flex;align-items:center;gap:8px;cursor:pointer;font-size:12px}
.hmf-check input{accent-color:var(--hmf-accent);width:15px;height:15px}
.hmf-access-label{font-size:11px;color:var(--hmf-sub);margin-top:2px}
.hmf-access-area{width:100%;box-sizing:border-box;resize:vertical;padding:8px 10px;border-radius:8px;border:0.5px solid var(--hmf-border);background:var(--hmf-bg);color:var(--hmf-text);font:12px/1.5 ui-monospace,monospace;outline:none}
.hmf-access-area:focus{border-color:var(--hmf-accent)}
.hmf-access-actions{display:flex;align-items:center;gap:12px}
.hmf-access-notice{font-size:11px;color:var(--hmf-accent)}
.hmf-filterbar{position:sticky;top:0;z-index:2;display:flex;align-items:center;gap:12px;padding:8px 14px;background:var(--hmf-bar);border-bottom:0.5px solid var(--hmf-border);font-size:12px;color:var(--hmf-sub)}
.hmf-filter-clear{margin-left:auto;appearance:none;border:0.5px solid var(--hmf-border);background:var(--hmf-bg);color:var(--hmf-accent);border-radius:7px;padding:3px 10px;font-size:11px;cursor:pointer}
.hmf-filter-clear:hover{background:var(--hmf-hover)}
.hmf-menu{position:fixed;z-index:50;min-width:168px;padding:5px;border-radius:9px;background:var(--hmf-bg);border:0.5px solid var(--hmf-border);box-shadow:0 8px 28px rgba(0,0,0,.22);display:flex;flex-direction:column;gap:1px}
.hmf-menu-title{padding:5px 9px 4px;font-size:10px;color:var(--hmf-sub);text-transform:uppercase;letter-spacing:.04em}
.hmf-menu-item{appearance:none;border:0;background:transparent;color:var(--hmf-text);display:flex;align-items:center;gap:8px;padding:6px 9px;border-radius:6px;font-size:12px;cursor:pointer;text-align:left;width:100%}
.hmf-menu-item:hover{background:var(--hmf-sel)}
.hmf-menu-item .hmf-checkmark{width:14px;color:var(--hmf-accent)}
.hmf-menu-sep{height:1px;background:var(--hmf-border);margin:4px 3px}
.hmf-sort-ind{font-size:10px;color:var(--hmf-accent);margin-left:3px}
.hmf-head-cell{cursor:pointer;user-select:none}
.hmf-head-cell:hover{color:var(--hmf-text)}
`

        function HmfFolderIcon() {
          return h('svg', { viewBox: '0 0 64 54', 'aria-hidden': true },
            h('defs', null,
              h('linearGradient', { id: 'hmf-folder-g', x1: '0', y1: '0', x2: '0', y2: '1' },
                h('stop', { offset: '0', 'stop-color': '#6cc0f5' }),
                h('stop', { offset: '1', 'stop-color': '#2b8fd4' }))),
            h('path', { d: 'M4 12a5 5 0 0 1 5-5h13l5 6h28a5 5 0 0 1 5 5v26a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5Z', fill: 'url(#hmf-folder-g)' }),
            h('path', { d: 'M4 20h56v4H4z', fill: '#bfe4ff', opacity: '.45' }))
        }

        function HmfFileIcon({ mime = '', name = '' }) {
          const isImage = /^image\//.test(mime)
          const ext = String(name).split('.').pop().toLowerCase()
          const docColor = ext === 'pdf' ? '#e5484d' : (ext === 'docx' || ext === 'doc') ? '#2b6cb0'
            : (ext === 'xlsx' || ext === 'xls' || ext === 'csv') ? '#2f9e6e'
              : (ext === 'zip' || ext === 'gz' || ext === 'tar') ? '#8b5cf6' : '#8e8e93'
          const tag = ext && ext.length <= 4 ? ext.toUpperCase() : ''
          if (isImage) {
            return h('svg', { viewBox: '0 0 64 54', 'aria-hidden': true },
              h('rect', { x: '8', y: '7', width: '48', height: '40', rx: '4', fill: '#fff', stroke: '#c7c9cf', 'stroke-width': '1.5' }),
              h('rect', { x: '11', y: '10', width: '42', height: '34', rx: '2', fill: '#eef4fb' }),
              h('circle', { cx: '24', cy: '21', r: '4', fill: '#f5c451' }),
              h('path', { d: 'M13 42l12-13 8 9 6-6 12 10z', fill: '#7fb2e5' }))
          }
          return h('svg', { viewBox: '0 0 64 54', 'aria-hidden': true },
            h('path', { d: 'M15 5h25l11 11v33a3 3 0 0 1-3 3H15a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z', fill: '#fff', stroke: '#c7c9cf', 'stroke-width': '1.5' }),
            h('path', { d: 'M40 5v11h11z', fill: '#e6e8ec' }),
            h('rect', { x: '19', y: '27', width: '26', height: '16', rx: '2', fill: docColor }),
            tag ? h('text', { x: '32', y: '38', 'text-anchor': 'middle', fill: '#fff', 'font-size': '9', 'font-family': 'sans-serif', 'font-weight': '700' }, tag) : null)
        }

        function HomeFilesPanel() {
          const t = useT()
          const [current, setCurrent] = useState('')
          const [root, setRoot] = useState('')
          const [items, setItems] = useState([])
          const [loading, setLoading] = useState(false)
          const [error, setError] = useState('')
          const [filter, setFilter] = useState('')
          const [view, setView] = useState('grid')
          const [past, setPast] = useState([])
          const [future, setFuture] = useState([])
          const [showAccess, setShowAccess] = useState(false)
          const [accessCfg, setAccessCfg] = useState({ enabled: true, allowRoot: true, allowedPaths: [] })
          const [accessDraft, setAccessDraft] = useState('')
          const [savingAccess, setSavingAccess] = useState(false)
          const [accessNotice, setAccessNotice] = useState('')
          const [sortBy, setSortBy] = useState(() => { try { return localStorage.getItem('hmf.sortBy') || 'name' } catch (_e) { return 'name' } })
          const [sortAsc, setSortAsc] = useState(() => { try { return localStorage.getItem('hmf.sortAsc') !== '0' } catch (_e) { return true } })
          const [dirsFirst, setDirsFirst] = useState(() => { try { return localStorage.getItem('hmf.dirsFirst') !== '0' } catch (_e) { return true } })
          const [showHidden, setShowHidden] = useState(() => { try { return localStorage.getItem('hmf.showHidden') === '1' } catch (_e) { return false } })
          const [menu, setMenu] = useState(null) // { x, y }

          useEffect(() => {
            try {
              localStorage.setItem('hmf.sortBy', sortBy)
              localStorage.setItem('hmf.sortAsc', sortAsc ? '1' : '0')
              localStorage.setItem('hmf.dirsFirst', dirsFirst ? '1' : '0')
              localStorage.setItem('hmf.showHidden', showHidden ? '1' : '0')
            } catch (_e) { /* storage unavailable */ }
          }, [sortBy, sortAsc, dirsFirst, showHidden])

          useEffect(() => {
            if (!menu) return undefined
            const close = () => setMenu(null)
            window.addEventListener('click', close)
            window.addEventListener('contextmenu', close)
            return () => { window.removeEventListener('click', close); window.removeEventListener('contextmenu', close) }
          }, [menu])

          const fetchList = useCallback(async (path) => {
            setLoading(true)
            setError('')
            try {
              const res = await fetch(botmodeApi(`home-files/list?path=${encodeURIComponent(path || '')}`), { credentials: 'include', cache: 'no-store' })
              const data = await res.json().catch(() => ({}))
              if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`)
              setRoot(data.root || '')
              setCurrent(data.path || '')
              setItems(Array.isArray(data.items) ? data.items : [])
            } catch (e) {
              setError(e && e.message ? e.message : String(e))
              setItems([])
            } finally {
              setLoading(false)
            }
          }, [])

          const loadAccess = useCallback(async () => {
            try {
              const res = await fetch(botmodeApi('home-files/config'), { credentials: 'include', cache: 'no-store' })
              const data = await res.json().catch(() => ({}))
              if (res.ok && data.ok) {
                setAccessCfg(data)
                setAccessDraft((data.allowedPaths || []).join('\n'))
              }
            } catch (_e) { /* keep defaults */ }
          }, [])

          useEffect(() => { fetchList(''); loadAccess() }, [fetchList, loadAccess])

          const saveAccess = async () => {
            setSavingAccess(true)
            setAccessNotice('')
            try {
              const res = await fetch(botmodeApi('home-files/config'), {
                method: 'PUT', credentials: 'include',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                  enabled: accessCfg.enabled,
                  allowRoot: accessCfg.allowRoot,
                  allowedPaths: accessDraft.split('\n').map(s => s.trim()).filter(Boolean),
                }),
              })
              const data = await res.json().catch(() => ({}))
              if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`)
              setAccessCfg(data)
              setAccessDraft((data.allowedPaths || []).join('\n'))
              setAccessNotice(t('homeFiles.saved'))
              fetchList('')
            } catch (e) {
              setAccessNotice(e && e.message ? e.message : String(e))
            } finally {
              setSavingAccess(false)
            }
          }

          const navigate = (path) => {
            if (path === current) { fetchList(path); return }
            setPast(p => [...p, current])
            setFuture([])
            fetchList(path)
          }
          const goBack = () => {
            if (!past.length) return
            const prev = past[past.length - 1]
            setPast(p => p.slice(0, -1))
            setFuture(f => [current, ...f])
            fetchList(prev)
          }
          const goForward = () => {
            if (!future.length) return
            const next = future[0]
            setFuture(f => f.slice(1))
            setPast(p => [...p, current])
            fetchList(next)
          }

          const downloadUrl = (path, inline = false) => botmodeApi(
            `home-files/download?path=${encodeURIComponent(path)}${inline ? '&inline=1' : ''}`,
          )
          const fmtSize = (n) => {
            const v = Number(n) || 0
            if (v < 1024) return `${v} B`
            if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB`
            if (v < 1024 * 1024 * 1024) return `${(v / (1024 * 1024)).toFixed(1)} MB`
            return `${(v / (1024 * 1024 * 1024)).toFixed(2)} GB`
          }

          // Finder-style: hide dotfiles by default; search matches name OR full relative path.
          const baseItems = showHidden ? items : items.filter(item => !String(item.name).startsWith('.'))
          const query = filter.trim().toLowerCase()
          const matched = query
            ? baseItems.filter(item => String(item.name).toLowerCase().includes(query)
                || String(item.path || item.name).toLowerCase().includes(query))
            : baseItems
          const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
          const valOf = (item) => {
            if (sortBy === 'size') return item.kind === 'dir' ? -1 : (Number(item.size) || 0)
            if (sortBy === 'date') return Number(item.mtimeMs) || 0
            if (sortBy === 'type') return String(item.mimeType || (item.kind === 'dir' ? 'dir' : ''))
            return String(item.name)
          }
          const shown = matched.slice().sort((a, b) => {
            if (dirsFirst && a.kind !== b.kind) return a.kind === 'dir' ? -1 : 1
            let cmp
            if (typeof valOf(a) === 'number' && typeof valOf(b) === 'number') cmp = valOf(a) - valOf(b)
            else cmp = collator.compare(String(valOf(a)), String(valOf(b)))
            return sortAsc ? cmp : -cmp
          })
          const shownFrom = baseItems.length
          const sortLabel = { name: t('homeFiles.sortName'), size: t('homeFiles.sortSize'), date: t('homeFiles.sortDate'), type: t('homeFiles.sortType') }[sortBy] || t('homeFiles.sortName')
          const setSort = (key) => {
            if (key === sortBy) setSortAsc(v => !v)
            else { setSortBy(key); setSortAsc(true) }
            setMenu(null)
          }
          const title = current ? String(current).split('/').filter(Boolean).pop() : (root ? root.split('/').filter(Boolean).pop() : t('homeFiles.root'))

          const itemIcon = (item) => item.kind === 'dir'
            ? h(HmfFolderIcon)
            : h(HmfFileIcon, { mime: item.mimeType || '', name: item.name })

          const openMenu = (e) => {
            e.preventDefault()
            e.stopPropagation()
            setMenu({ x: Math.min(e.clientX, window.innerWidth - 180), y: Math.min(e.clientY, window.innerHeight - 220) })
          }

          const renderSortMenu = () => menu
            ? h('div', { className: 'hmf-menu', style: { left: menu.x, top: menu.y }, onClick: e => e.stopPropagation() },
              h('div', { className: 'hmf-menu-title' }, t('homeFiles.sort')),
              ['name', 'size', 'date', 'type'].map(key => h('button', {
                key, type: 'button', className: 'hmf-menu-item', onClick: () => setSort(key),
              },
                h('span', { className: 'hmf-checkmark' }, sortBy === key ? (sortAsc ? '↑' : '↓') : ''),
                t(`homeFiles.sort${key[0].toUpperCase()}${key.slice(1)}`))),
              h('div', { className: 'hmf-menu-sep' }),
              h('button', { type: 'button', className: 'hmf-menu-item', onClick: () => { setDirsFirst(v => !v); setMenu(null) } },
                h('span', { className: 'hmf-checkmark' }, dirsFirst ? '✓' : ''), '文件夹优先'),
              h('button', { type: 'button', className: 'hmf-menu-item', onClick: () => { setShowHidden(v => !v); setMenu(null) } },
                h('span', { className: 'hmf-checkmark' }, showHidden ? '✓' : ''), t('homeFiles.showHidden')))
            : null

          const renderItem = (item) => {
            const props = {
              key: item.path,
              className: 'hmf-item',
              title: item.kind === 'dir' ? item.name : `${item.name} · ${fmtSize(item.size)}`,
              onContextMenu: openMenu,
            }
            if (item.kind === 'dir') {
              props.onClick = () => navigate(item.path)
            } else {
              props.href = downloadUrl(item.path)
              props.download = ''
            }
            return h(item.kind === 'dir' ? 'button' : 'a', props,
              h('span', { className: 'hmf-icon' }, itemIcon(item)),
              h('span', { className: 'hmf-name' }, item.name))
          }

          return h('div', { className: 'hmf-root', onContextMenu: openMenu },
            h('style', null, HMF_CSS),
            h('div', { className: 'hmf-bar' },
              h('div', { className: 'hmf-nav' },
                h('button', { type: 'button', className: 'hmf-ib', title: t('homeFiles.up'), disabled: loading || !past.length, onClick: goBack },
                  h('svg', { className: 'hmf-svg-btn', viewBox: '0 0 24 24', fill: 'none' },
                    h('path', { d: 'M15 5l-7 7 7 7', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }))),
                h('button', { type: 'button', className: 'hmf-ib', title: t('homeFiles.forward') || '前进', disabled: loading || !future.length, onClick: goForward },
                  h('svg', { className: 'hmf-svg-btn', viewBox: '0 0 24 24', fill: 'none' },
                    h('path', { d: 'M9 5l7 7-7 7', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })))),
              h('span', { className: 'hmf-title' }, title),
              h('span', { className: 'hmf-path' }, current || '~'),
              h('span', { className: 'hmf-spacer' }),
              h('button', { type: 'button', className: `hmf-ib ${view === 'grid' ? 'on' : ''}`, title: '图标视图', onClick: () => setView('grid') },
                h('svg', { className: 'hmf-svg-btn', viewBox: '0 0 24 24', fill: 'none' },
                  h('rect', { x: '3', y: '3', width: '7', height: '7', rx: '1.5', stroke: 'currentColor', 'stroke-width': '1.7' }),
                  h('rect', { x: '14', y: '3', width: '7', height: '7', rx: '1.5', stroke: 'currentColor', 'stroke-width': '1.7' }),
                  h('rect', { x: '3', y: '14', width: '7', height: '7', rx: '1.5', stroke: 'currentColor', 'stroke-width': '1.7' }),
                  h('rect', { x: '14', y: '14', width: '7', height: '7', rx: '1.5', stroke: 'currentColor', 'stroke-width': '1.7' }))),
              h('button', { type: 'button', className: `hmf-ib ${view === 'list' ? 'on' : ''}`, title: '列表视图', onClick: () => setView('list') },
                h('svg', { className: 'hmf-svg-btn', viewBox: '0 0 24 24', fill: 'none' },
                  h('path', { d: 'M4 6h16M4 12h16M4 18h16', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round' }))),
              current
                ? h('a', { className: 'hmf-ib', title: t('homeFiles.downloadFolder'), href: downloadUrl(current), download: '' },
                  h('svg', { className: 'hmf-svg-btn', viewBox: '0 0 24 24', fill: 'none' },
                    h('path', { d: 'M12 3v12m0 0l-4-4m4 4l4-4M4 19h16', stroke: 'currentColor', 'stroke-width': '1.7', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })))
                : null,
              h('div', { className: 'hmf-search' },
                h('svg', { className: 'hmf-svg-btn', viewBox: '0 0 24 24', fill: 'none', style: { color: 'var(--hmf-sub)', flex: '0 0 auto' } },
                  h('circle', { cx: '11', cy: '11', r: '6.5', stroke: 'currentColor', 'stroke-width': '1.8' }),
                  h('path', { d: 'M16 16l4 4', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round' })),
                h('input', { value: filter, placeholder: `${t('homeFiles.search')} · ${t('homeFiles.searchPath')}`, onChange: e => setFilter(e.target.value) })),
              h('button', { type: 'button', className: `hmf-ib ${showAccess ? 'on' : ''}`, title: t('homeFiles.access'), onClick: () => { setShowAccess(v => !v); if (!showAccess) loadAccess() } },
                h('svg', { className: 'hmf-svg-btn', viewBox: '0 0 24 24', fill: 'none' },
                  h('circle', { cx: '12', cy: '12', r: '3', stroke: 'currentColor', 'stroke-width': '1.7' }),
                  h('path', { d: 'M12 2a2 2 0 0 1 2 2v.2a1.7 1.7 0 0 0 1.03 1.56 1.7 1.7 0 0 0 1.88-.34l.14-.14a2 2 0 1 1 2.83 2.83l-.14.14a1.7 1.7 0 0 0-.34 1.88A1.7 1.7 0 0 0 20 12h.2a2 2 0 1 1 0 4H20a1.7 1.7 0 0 0-1.56 1.03 1.7 1.7 0 0 0 .34 1.88l.14.14a2 2 0 1 1-2.83 2.83l-.14-.14a1.7 1.7 0 0 0-1.88-.34A1.7 1.7 0 0 0 14 22v.2a2 2 0 1 1-4 0V22a1.7 1.7 0 0 0-1.03-1.56 1.7 1.7 0 0 0-1.88.34l-.14.14a2 2 0 1 1-2.83-2.83l.14-.14a1.7 1.7 0 0 0 .34-1.88A1.7 1.7 0 0 0 4 16h-.2a2 2 0 1 1 0-4H4a1.7 1.7 0 0 0 1.56-1.03 1.7 1.7 0 0 0-.34-1.88l-.14-.14a2 2 0 1 1 2.83-2.83l.14.14a1.7 1.7 0 0 0 1.88.34A1.7 1.7 0 0 0 10 4V2a2 2 0 0 1 2-2z', stroke: 'currentColor', 'stroke-width': '1.3', 'stroke-linejoin': 'round' })))),
            error ? h('div', { className: 'hmf-err' }, error) : null,
            showAccess ? h('div', { className: 'hmf-access' },
              h('div', { className: 'hmf-access-title' }, t('homeFiles.access')),
              h('div', { className: 'hmf-access-hint' }, t('homeFiles.accessHint')),
              h('label', { className: 'hmf-check' },
                h('input', { type: 'checkbox', checked: accessCfg.enabled !== false, onChange: e => setAccessCfg(c => ({ ...c, enabled: e.target.checked })) }),
                t('homeFiles.enabled')),
              h('label', { className: 'hmf-check' },
                h('input', { type: 'checkbox', checked: accessCfg.allowRoot !== false, onChange: e => setAccessCfg(c => ({ ...c, allowRoot: e.target.checked })) }),
                t('homeFiles.allowRoot')),
              h('div', { className: 'hmf-access-label' }, t('homeFiles.allowedPaths')),
              h('textarea', { className: 'hmf-access-area', rows: 5, value: accessDraft, placeholder: 'Documents\nDownloads', onChange: e => setAccessDraft(e.target.value) }),
              h('div', { className: 'hmf-access-actions' },
                h('button', { type: 'button', className: 'bm-btn primary small', disabled: savingAccess, onClick: saveAccess }, t('homeFiles.saveAccess')),
                accessNotice ? h('span', { className: 'hmf-access-notice' }, accessNotice) : null)) : null,
            h('div', { className: 'hmf-body' },
              filter.trim() && !loading
                ? h('div', { className: 'hmf-filterbar' },
                  h('span', null, t('homeFiles.filterInfo', { shown: shown.length, total: shownFrom, query: filter.trim() })),
                  h('button', { type: 'button', className: 'hmf-filter-clear', onClick: () => setFilter('') }, t('homeFiles.clearFilter')))
                : null,
              loading
                ? h('div', { className: 'hmf-state' }, t('homeFiles.loading'))
                : shown.length === 0
                  ? h('div', { className: 'hmf-state' }, t('homeFiles.empty'))
                  : view === 'grid'
                    ? h('div', { className: 'hmf-grid' }, shown.map(renderItem))
                    : h('div', { className: 'hmf-list' },
                      h('div', { className: 'hmf-head' },
                        h('span', { className: 'hmf-row-name hmf-head-cell', onClick: () => setSort('name') },
                          t('homeFiles.name'), sortBy === 'name' ? h('span', { className: 'hmf-sort-ind' }, sortAsc ? ' ↑' : ' ↓') : null),
                        h('span', { className: 'hmf-head-cell', style: { width: '64px', textAlign: 'right' }, onClick: () => setSort('size') },
                          t('homeFiles.size'), sortBy === 'size' ? h('span', { className: 'hmf-sort-ind' }, sortAsc ? ' ↑' : ' ↓') : null)),
                      shown.map(item => {
                        const props = { key: item.path, className: 'hmf-row', onContextMenu: openMenu }
                        if (item.kind === 'dir') props.onClick = () => navigate(item.path)
                        else { props.href = downloadUrl(item.path); props.download = '' }
                        return h(item.kind === 'dir' ? 'div' : 'a', props,
                          h('span', { className: 'hmf-icon' }, itemIcon(item)),
                          h('span', { className: 'hmf-row-name' }, item.name),
                          h('span', { className: 'hmf-row-size' }, item.kind === 'file' ? fmtSize(item.size) : ''))
                      })))
            , renderSortMenu())
        }
