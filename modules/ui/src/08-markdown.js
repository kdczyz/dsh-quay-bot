        /** Hide prompt-injected context blocks; text inside fenced code is untouched. */
        function stripInjectedContext(text) {
          const value = String(text ?? '')
          if (value === '' || value.indexOf('<') === -1) return value
          const segments = value.split(/(```[\s\S]*?```)/g)
          return segments
            .map((segment, index) => (index % 2 === 1 ? segment : stripContextTagBlocks(segment)))
            .join('')
            .replace(/[ \t]+\n/g, '\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim()
        }

        function blocksText(blocks) {
          const parts = []
          for (const block of blocks || []) {
            if (!block || typeof block !== 'object') continue
            if (block.type === 'text' && typeof block.text === 'string') parts.push(block.text)
            else if (block.type === 'tool-call') parts.push(`→ ${block.name || 'tool'}`)
            else if (block.type === 'image') parts.push('[image]')
            else if (block.type === 'file') parts.push(`[file${block.attachment && block.attachment.name ? `: ${block.attachment.name}` : ''}]`)
          }
          return parts.join('\n')
        }

        function normalizeAssistantBlocks(content) {
          const blocks = []
          for (const block of content || []) {
            if (!block || typeof block !== 'object') continue
            if (block.type === 'reasoning' && typeof block.text === 'string') {
              const text = stripInjectedContext(block.text)
              if (text !== '') blocks.push({ kind: 'reasoning', text })
            } else if (block.type === 'text' && typeof block.text === 'string') {
              const text = stripInjectedContext(block.text)
              if (text !== '') blocks.push({ kind: 'text', text })
            } else if (block.type === 'tool-call') {
              blocks.push({
                kind: 'tool',
                callId: block.id || block.callId || '',
                name: block.name || 'tool',
                arguments: typeof block.arguments === 'string' ? block.arguments : JSON.stringify(block.arguments || {}),
              })
            }
          }
          return blocks
        }

        function buildTranscript(entries) {
          const turns = []
          const calls = new Map()
          const live = { blocks: [], active: false, finished: false }
          const ensureLive = (index, type) => {
            if (!live.blocks[index] || live.blocks[index].kind !== type) {
              live.blocks[index] = type === 'tool'
                ? { kind: 'tool', callId: '', name: '', arguments: '', streaming: true }
                : { kind: type, text: '', streaming: true }
            }
            live.active = true
            return live.blocks[index]
          }
          const resetLive = () => {
            live.blocks = []
            live.active = false
            live.finished = false
          }
          const flushLive = () => {
            const blocks = live.blocks.filter(block => block && (block.kind === 'tool' || (block.text && block.text !== '')))
            if (blocks.length > 0) {
              turns.push({ kind: 'assistant', key: 'live', blocks, streaming: !live.finished })
            }
            live.blocks = []
            live.active = false
            live.finished = false
          }
          for (const entry of entries || []) {
            if (!entry || typeof entry !== 'object') continue
            if (entry.type === 'transient') {
              const chunk = entry.event && entry.event.data && entry.event.data.chunk
              if (!chunk) continue
              const index = Number.isFinite(chunk.index) ? chunk.index : 0
              if (chunk.type === 'block-start') {
                const blockType = chunk.blockType === 'reasoning' ? 'reasoning'
                  : chunk.blockType === 'tool-call' ? 'tool' : 'text'
                live.blocks[index] = blockType === 'tool'
                  ? { kind: 'tool', callId: '', name: '', arguments: '', streaming: true }
                  : { kind: blockType, text: '', streaming: true }
                live.active = true
              } else if (chunk.type === 'text-delta' && typeof chunk.text === 'string') {
                ensureLive(index, 'text').text += chunk.text
              } else if (chunk.type === 'reasoning-delta' && typeof chunk.text === 'string') {
                ensureLive(index, 'reasoning').text += chunk.text
              } else if (chunk.type === 'tool-call-delta') {
                const block = ensureLive(index, 'tool')
                if (typeof chunk.id === 'string') block.callId = chunk.id
                if (typeof chunk.name === 'string' && chunk.name !== '') block.name = chunk.name
                if (typeof chunk.argumentsDelta === 'string') block.arguments += chunk.argumentsDelta
              } else if (chunk.type === 'block-end' && chunk.block) {
                const block = chunk.block
                if (block.type === 'reasoning' || block.type === 'text') {
                  live.blocks[index] = { kind: block.type, text: block.text || '', streaming: true }
                } else if (block.type === 'tool-call') {
                  live.blocks[index] = {
                    kind: 'tool',
                    callId: block.id || block.callId || '',
                    name: block.name || 'tool',
                    arguments: typeof block.arguments === 'string' ? block.arguments : JSON.stringify(block.arguments || {}),
                    streaming: true,
                  }
                }
                live.active = true
              } else if (chunk.type === 'finish') {
                live.finished = true
              }
              continue
            }
            const event = entry.event
            if (!event || typeof event !== 'object') continue
            const data = event.data || {}
            if (event.type === 'user/message') {
              if (!data.source || data.source.kind !== 'user') continue
              const parts = Array.isArray(data.content) ? data.content : []
              const images = parts.filter(part => part && part.type === 'image').length
              const files = parts.filter(part => part && part.type === 'file')
                .map(part => String((part.attachment && part.attachment.name) || part.name || '').trim())
                .filter(name => name !== '')
              const text = stripInjectedContext(blocksText(parts.filter(part => !part || (part.type !== 'image' && part.type !== 'file'))))
              const stamp = typeof event.time === 'number' ? event.time : (event.time ? Date.parse(event.time) || 0 : 0)
              if (text !== '' || images > 0 || files.length > 0) turns.push({ kind: 'user', key: `u${event.seq}`, text, images, files, time: stamp })
            } else if (event.type === 'assistant/message') {
              resetLive()
              const blocks = normalizeAssistantBlocks((data.message || {}).content)
              const stamp = typeof event.time === 'number' ? event.time : (event.time ? Date.parse(event.time) || 0 : 0)
              if (blocks.length > 0) turns.push({ kind: 'assistant', key: `a${event.seq}`, blocks, streaming: false, time: stamp })
            } else if (event.type === 'tool/call') {
              const callId = data.callId || ''
              if (callId !== '') {
                calls.set(callId, {
                  callId,
                  name: data.name || 'tool',
                  arguments: typeof data.arguments === 'string' ? data.arguments : JSON.stringify(data.arguments || {}),
                  status: 'running',
                  output: '',
                  isError: false,
                })
              }
            } else if (event.type === 'tool/result') {
              const message = data.message || {}
              const callId = message.toolCallId || (message.source && message.source.callId) || ''
              if (callId !== '') {
                const existing = calls.get(callId) || { callId, name: message.name || 'tool', arguments: '', status: 'done', output: '', isError: false }
                existing.status = message.isError === true ? 'error' : 'done'
                existing.isError = message.isError === true
                existing.output = blocksText(message.content)
                calls.set(callId, existing)
              }
            } else if (event.type === 'turn/end') {
              flushLive()
              const reason = data.reason || {}
              if (reason.kind === 'error') {
                const text = reason.error && reason.error.message ? reason.error.message : 'The turn failed.'
                turns.push({ kind: 'error', key: `e${event.seq}`, text })
              } else if (reason.kind === 'aborted') {
                turns.push({ kind: 'notice', key: `n${event.seq}`, text: 'stopped' })
              }
            }
          }
          flushLive()
          const referenced = new Set()
          for (const turn of turns) {
            if (turn.kind !== 'assistant') continue
            turn.blocks = turn.blocks.map((block) => {
              if (block.kind !== 'tool') return block
              const call = calls.get(block.callId) || {
                callId: block.callId,
                name: block.name || 'tool',
                arguments: block.arguments || '',
                status: 'preparing',
                output: '',
                isError: false,
              }
              if (call.callId) referenced.add(call.callId)
              return { ...block, name: call.name || block.name, call }
            })
          }
          const extra = [...calls.values()].filter(call => !referenced.has(call.callId))
          if (extra.length > 0) {
            turns.push({
              kind: 'assistant',
              key: 'extra-tools',
              blocks: extra.map(call => ({ kind: 'tool', callId: call.callId, name: call.name, call })),
              streaming: false,
            })
          }
          return turns
        }

        function safeLinkHref(value) {
          const trimmed = String(value || '').trim()
          return /^(https?:\/\/|\/(?!\/))/i.test(trimmed) ? trimmed : undefined
        }

        function safeImageSrc(value) {
          const trimmed = String(value || '').trim()
          return /^(https?:\/\/|\/(?!\/)|data:image\/(png|jpeg|webp|gif|avif);base64,)/i.test(trimmed) ? trimmed : undefined
        }

        /* ---- Local file paths → servable URLs -------------------------------
           Agents quote real disk paths (`/home/<user>/.dsh/…`, `file://…`,
           `~/shots/a.png`). Browsers cannot fetch those, so every embedded
           screenshot rendered as a broken icon and every path was dead text.
           The Host serves the same paths through `/botmode/api/files`, confined
           to the Bot folders / room work dirs / DSH attachment store. */
        const LOCAL_FILES_ROUTE = '/botmode/api/files'
        const WEB_ROUTE_PREFIX_RE = /^\/(botmode|api|assets|static|_next|icons|favicon|node_modules)(\/|$)/i
        const LOCAL_PATH_HINT_RE = /\/(?:\.dsh|attachments|objects|shots|screenshots|frames|media|outputs|exports|downloads|workspace|home|root|tmp|var|opt|srv|mnt|data)\//i
        const FILE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|svg|mp4|webm|mov|m4v|mp3|wav|ogg|m4a|flac|pdf|md|markdown|txt|log|csv|tsv|json|ya?ml|zip|tar|gz|docx?|xlsx?|pptx?|py|js|mjs|ts|sh|html?|sql|xml)$/i
        const IMAGE_EXT_RE = /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i
        const VIDEO_EXT_RE = /\.(mp4|webm|mov|m4v)$/i
        const AUDIO_EXT_RE = /\.(mp3|wav|ogg|m4a|flac)$/i

        function stripFileScheme(value) {
          return String(value || '').trim().replace(/^file:\/\/(?:localhost)?/i, '')
        }

        function looksLikeLocalPath(value) {
          const raw = stripFileScheme(value)
          if (!raw || /\s/.test(raw)) return false
          if (/^(https?:)?\/\//i.test(raw)) return false
          if (raw.startsWith('~/')) return true
          if (!raw.startsWith('/')) return false
          if (/[?#]/.test(raw)) return false
          if (WEB_ROUTE_PREFIX_RE.test(raw)) return false
          if (FILE_EXT_RE.test(raw) || LOCAL_PATH_HINT_RE.test(raw)) return true
          const segments = raw.split('/').filter(Boolean)
          return segments.length >= 3 && /^[A-Za-z0-9._-]+$/.test(segments[segments.length - 1] || '')
        }

        function localFileHref(value, opts = {}) {
          const raw = stripFileScheme(value)
          if (!raw) return ''
          const params = new URLSearchParams()
          params.set('path', raw)
          if (opts.botId) params.set('botId', opts.botId)
          if (opts.inline === false) params.set('inline', '0')
          return `${LOCAL_FILES_ROUTE}?${params.toString()}`
        }

        function fileBasename(value) {
          const raw = stripFileScheme(value).replace(/\/+$/, '')
          const parts = raw.split('/')
          return parts[parts.length - 1] || raw
        }

        /* Images: inline local files, keep genuine same-origin app URLs. */
        function resolveImageSrc(value) {
          const trimmed = String(value || '').trim()
          if (looksLikeLocalPath(trimmed)) return localFileHref(trimmed)
          return safeImageSrc(trimmed)
        }

        /* Links: a local path becomes a download; media keeps inline preview. */
        function fileHrefWithMode(value) {
          const trimmed = String(value || '').trim()
          if (!looksLikeLocalPath(trimmed)) return safeLinkHref(trimmed)
          const previewable = IMAGE_EXT_RE.test(trimmed) || VIDEO_EXT_RE.test(trimmed)
            || AUDIO_EXT_RE.test(trimmed) || /\.pdf$/i.test(trimmed)
          return localFileHref(trimmed, { inline: previewable })
        }

        /* A code span that is really an address or a path must stay clickable. */
        function resolveCodeHref(value) {
          const raw = String(value || '').trim().replace(/[，。；、）)\]】]+$/, '')
          if (!raw || /\s/.test(raw)) return undefined
          if (/^https?:\/\/\S+$/i.test(raw)) return raw
          if (looksLikeLocalPath(raw)) return fileHrefWithMode(raw)
          if (/^\/(?!\/)\S*$/.test(raw) && (FILE_EXT_RE.test(raw) || /^\/(botmode|api)\//i.test(raw))) return raw
          return undefined
        }

        const HTML_ARTIFACT_CSP = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:;">'
        function wrapHtmlArtifactCsp(html) {
          const raw = String(html || '')
          if (/<head[\s>]/i.test(raw)) return raw.replace(/<head([\s>])/i, `<head$1${HTML_ARTIFACT_CSP}`)
          return `<!doctype html><html><head>${HTML_ARTIFACT_CSP}</head><body>${raw}</body></html>`
        }

        function currentFormatSettings() {
          const st = hostStore.getSnapshot().state
          const rf = st && st.settings && st.settings.responseFormat
          return {
            enabled: !rf || rf.enabled !== false,
            extendedMarkdown: !rf || rf.extendedMarkdown !== false,
            diagramsAndMath: !rf || rf.diagramsAndMath !== false,
            artifacts: !rf || rf.artifacts !== false,
            structuredCards: !rf || rf.structuredCards !== false,
            multimodal: !rf || rf.multimodal !== false,
          }
        }

        const MENTION_BEFORE_DISALLOW_RE = /[A-Za-z0-9._+-]/
        const MENTION_IDENT_RE = /[\p{L}\p{N}_]/u
        const MENTION_ASCII_IDENT_RE = /[A-Za-z0-9_]/
        const MENTION_ENDS_CJK_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]$/u

        function escapeRegExp(value) {
          return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        }

        function buildMentionTokens(mentionMembers) {
          const tokens = []
          const list = Array.isArray(mentionMembers) ? mentionMembers : []
          for (const bot of list) {
            if (!bot || typeof bot.id !== 'string') continue
            const color = bot.color || COLORS[0]
            const name = typeof bot.name === 'string' ? bot.name.trim() : ''
            if (name !== '') {
              tokens.push({ id: bot.id, token: name, label: name, color, kind: 'bot' })
            }
            if (bot.id && bot.id !== name) {
              tokens.push({ id: bot.id, token: bot.id, label: name || bot.id, color, kind: 'bot' })
            }
          }
          for (const word of ['所有人', '全员', 'everyone', 'all']) {
            tokens.push({ id: '__all__', token: word, label: word, color: '#4d6bfe', kind: 'all' })
          }
          for (const word of ['user', 'human', '你']) {
            tokens.push({ id: '__user__', token: word, label: word, color: '#ea580c', kind: 'user' })
          }
          tokens.sort((a, b) => b.token.length - a.token.length)
          return tokens
        }

        function findMentionSpans(rawText, mentionMembers) {
          const text = String(rawText || '')
          if (!text || (!text.includes('@') && !text.includes('＠'))) return []
          if (!Array.isArray(mentionMembers) || mentionMembers.length === 0) return []
          const tokens = buildMentionTokens(mentionMembers)
          const consumed = new Uint8Array(text.length)
          const spans = []
          for (const entry of tokens) {
            const regex = new RegExp(`[@＠][ \\t]?${escapeRegExp(entry.token)}`, 'giu')
            for (const match of text.matchAll(regex)) {
              const start = match.index ?? 0
              const end = start + match[0].length
              let overlap = false
              for (let i = start; i < end; i += 1) {
                if (consumed[i] === 1) { overlap = true; break }
              }
              if (overlap) continue
              const prev = start > 0 ? text[start - 1] : ''
              const next = end < text.length ? text[end] : ''
              if (prev !== '' && MENTION_BEFORE_DISALLOW_RE.test(prev)) continue
              const allowCjkAfter = entry.kind !== 'user' && MENTION_ENDS_CJK_RE.test(entry.token)
              if (next !== '' && (allowCjkAfter ? MENTION_ASCII_IDENT_RE.test(next) : MENTION_IDENT_RE.test(next))) continue
              for (let i = start; i < end; i += 1) consumed[i] = 1
              spans.push({
                start,
                end,
                raw: match[0],
                id: entry.id,
                label: entry.label,
                color: entry.color,
                kind: entry.kind,
              })
            }
          }
          spans.sort((a, b) => a.start - b.start)
          return spans
        }

        function renderTextWithMentions(rawText, keyPrefix, mentionMembers) {
          const text = String(rawText || '')
          const spans = findMentionSpans(text, mentionMembers)
          if (spans.length === 0) return [text]
          const out = []
          let cursor = 0
          spans.forEach((span, idx) => {
            if (span.start > cursor) out.push(text.slice(cursor, span.start))
            out.push(h('span', {
              key: `${keyPrefix}-m${idx}`,
              className: 'bm-mention-pill',
              style: { '--bm-mc': span.color },
            },
            h('span', { className: 'bm-mention-dot', 'aria-hidden': 'true' }),
            `@${span.label}`))
            cursor = span.end
          })
          if (cursor < text.length) out.push(text.slice(cursor))
          return out
        }

        const PLAIN_LINK_RE = /https?:\/\/[^\s<>"'`）)】\]，。；、]+|(?:~\/|\/)[A-Za-z0-9._\-\/]{2,}\.(?:png|jpe?g|webp|gif|bmp|avif|svg|mp4|webm|mov|mp3|wav|m4a|ogg|pdf|md|txt|csv|json|ya?ml|zip|docx?|xlsx?|pptx?|log|py|js|ts|sh|html?)/gi

        /* Bare addresses and bare disk paths in prose stay clickable too. */
        function renderAutolinks(text, keyPrefix) {
          const source = String(text || '')
          const nodes = []
          let cursor = 0
          let index = 0
          for (const match of source.matchAll(PLAIN_LINK_RE)) {
            const raw = match[0]
            const start = match.index ?? 0
            if (start > cursor) nodes.push(source.slice(cursor, start))
            const href = /^https?:\/\//i.test(raw) ? raw : fileHrefWithMode(raw)
            nodes.push(href
              ? h('a', {
                key: `${keyPrefix}-al${index++}`,
                className: 'bm-inline-link',
                href,
                target: '_blank',
                rel: 'noreferrer noopener',
                title: raw,
              }, raw)
              : raw)
            cursor = start + raw.length
          }
          if (cursor < source.length) nodes.push(source.slice(cursor))
          return nodes
        }

        function MediaThumb(props) {
          const [failed, setFailed] = useState(false)
          const alt = props.alt || props.label || 'image'
          const ext = (FILE_EXT_RE.exec(props.path || '') || [])[0] || ''
          const badge = (ext ? ext.slice(1) : 'img').slice(0, 4).toUpperCase()
          const href = props.href || props.src
          if (failed) {
            return h('a', {
              className: 'bm-inline-file',
              href,
              target: '_blank',
              rel: 'noreferrer noopener',
              title: props.path || href,
            },
            h('span', { className: 'bm-inline-file-badge' }, badge),
            h('span', { className: 'bm-inline-file-name' }, alt))
          }
          return h('a', {
            className: 'bm-inline-media-link',
            href,
            target: '_blank',
            rel: 'noreferrer noopener',
            title: props.path || alt,
          },
          h('img', {
            src: props.src,
            alt,
            className: 'bm-inline-img',
            loading: 'lazy',
            onError: () => setFailed(true),
          }))
        }

        function inlineMarkdown(text, keyPrefix, fmt = currentFormatSettings(), mentionMembers = null) {
          const nodes = []
          const pattern = /(!\[[^\]]*\]\([^)]+\)|\*\*[^*]+\*\*|`[^`]+`|\$[^$\n]+\$|\[[^\]]+\]\([^)]+\))/g
          let cursor = 0
          let index = 0
          const pushPlain = (slice, subKey) => {
            if (!slice) return
            const pieces = mentionMembers && mentionMembers.length > 0
              ? renderTextWithMentions(slice, subKey, mentionMembers)
              : [slice]
            pieces.forEach((piece, pieceIndex) => {
              if (typeof piece === 'string') nodes.push(...renderAutolinks(piece, `${subKey}-l${pieceIndex}`))
              else nodes.push(piece)
            })
          }
          for (const match of String(text || '').matchAll(pattern)) {
            if (match.index > cursor) pushPlain(text.slice(cursor, match.index), `${keyPrefix}-p${index}`)
            const token = match[0]
            const key = `${keyPrefix}-i${index++}`
            if (token.startsWith('![')) {
              const img = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(token)
              const rawSrc = img ? img[2].trim() : ''
              const src = img ? resolveImageSrc(rawSrc) : undefined
              if (src && fmt.multimodal) {
                const local = looksLikeLocalPath(rawSrc)
                nodes.push(h(MediaThumb, {
                  key,
                  src,
                  href: local ? fileHrefWithMode(rawSrc) : src,
                  alt: (img[1] || '').trim() || (local ? fileBasename(rawSrc) : 'image'),
                  label: local ? fileBasename(rawSrc) : '',
                  path: rawSrc,
                }))
              } else {
                nodes.push(token)
              }
            } else if (token.startsWith('**')) {
              const inner = token.slice(2, -2)
              nodes.push(h('strong', { key },
                mentionMembers && mentionMembers.length > 0
                  ? renderTextWithMentions(inner, `${key}-b`, mentionMembers)
                  : inner))
            } else if (token.startsWith('`')) {
              const inner = token.slice(1, -1)
              const codeHref = resolveCodeHref(inner)
              nodes.push(codeHref
                ? h('a', {
                  key,
                  className: 'bm-inline-code bm-inline-code-link',
                  href: codeHref,
                  target: '_blank',
                  rel: 'noreferrer noopener',
                  title: inner,
                }, inner)
                : h('code', { key, className: 'bm-inline-code' }, inner))
            } else if (token.startsWith('$') && token.endsWith('$') && fmt.diagramsAndMath) {
              nodes.push(h('span', { key, className: 'bm-math-inline' }, token.slice(1, -1)))
            } else {
              const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token)
              const rawHref = link === null ? '' : link[2].trim()
              const href = link === null ? undefined : fileHrefWithMode(rawHref)
              const local = looksLikeLocalPath(rawHref)
              if (href && fmt.multimodal && (AUDIO_EXT_RE.test(rawHref) || AUDIO_EXT_RE.test(href))) {
                nodes.push(h('audio', { key, controls: true, src: href, className: 'bm-inline-audio' }))
              } else if (href && fmt.multimodal && (VIDEO_EXT_RE.test(rawHref) || VIDEO_EXT_RE.test(href))) {
                nodes.push(h('video', { key, controls: true, src: href, className: 'bm-inline-video', preload: 'metadata' }))
              } else {
                nodes.push(href
                  ? h('a', {
                    key,
                    className: local ? 'bm-inline-link bm-inline-link-file' : 'bm-inline-link',
                    href,
                    target: '_blank',
                    rel: 'noreferrer noopener',
                    title: local ? rawHref : undefined,
                  }, link[1])
                  : token)
              }
            }
            cursor = match.index + token.length
          }
          if (cursor < text.length) pushPlain(text.slice(cursor), `${keyPrefix}-tail`)
          return nodes
        }

        function ArtifactCard(props) {
          const t = useT()
          // Never auto-execute untrusted HTML scripts on render; require explicit Preview click + strict no-network CSP.
          const [mode, setMode] = useState(props.type === 'markdown' ? 'preview' : 'source')
          const [copied, setCopied] = useState(false)
          const copy = async () => {
            try {
              await navigator.clipboard.writeText(props.content)
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1600)
            } catch (_error) { /* clipboard unavailable */ }
          }
          const download = () => {
            try {
              const ext = props.type === 'html' ? 'html' : props.type === 'json' ? 'json' : props.type === 'markdown' ? 'md' : 'txt'
              const blob = new Blob([props.content], { type: 'text/plain;charset=utf-8' })
              const url = URL.createObjectURL(blob)
              const a = document.createElement('a')
              a.href = url
              a.download = `${String(props.title || 'artifact').replace(/[^\w\u4e00-\u9fa5.-]+/g, '_')}.${ext}`
              a.click()
              window.setTimeout(() => URL.revokeObjectURL(url), 1000)
            } catch (_error) { /* download unavailable */ }
          }
          return h('div', { className: 'bm-artifact' },
            h('div', { className: 'bm-artifact-head' },
              h('span', { className: 'bm-artifact-type' }, props.type || 'artifact'),
              h('span', { className: 'bm-artifact-title' }, props.title || 'Artifact'),
              (props.type === 'html' || props.type === 'markdown')
                ? h('button', {
                  type: 'button', className: 'bm-code-copy',
                  onClick: () => setMode(m => (m === 'preview' ? 'source' : 'preview')),
                }, t(mode === 'preview' ? 'rich.source' : 'rich.preview'))
                : null,
              h('button', { type: 'button', className: 'bm-code-copy', onClick: copy }, t(copied ? 'chat.copied' : 'chat.copy')),
              h('button', { type: 'button', className: 'bm-code-copy', onClick: download }, t('rich.download'))),
            h('div', { className: 'bm-artifact-body' },
              mode === 'preview' && props.type === 'html'
                ? h('iframe', { className: 'bm-artifact-iframe', sandbox: 'allow-scripts', srcDoc: wrapHtmlArtifactCsp(props.content), title: props.title })
                : mode === 'preview' && props.type === 'markdown'
                  ? h(MarkdownText, { text: props.content })
                  : h('pre', { style: { margin: 0, overflow: 'auto' } }, h('code', null, props.content))))
        }

        function DiffBlock(props) {
          const [copied, setCopied] = useState(false)
          const copy = async () => {
            try {
              await navigator.clipboard.writeText(props.code)
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1600)
            } catch (_error) { /* clipboard unavailable */ }
          }
          const lines = String(props.code || '').split('\n')
          return h('div', { className: 'bm-code' },
            h('div', { className: 'bm-code-head' },
              h('span', { className: 'bm-code-lang' }, 'diff'),
              h('button', { type: 'button', className: 'bm-code-copy', onClick: copy }, props.t(copied ? 'chat.copied' : 'chat.copy'))),
            h('pre', null, h('code', null, lines.map((line, i) => {
              const kind = line.startsWith('+') && !line.startsWith('+++')
                ? 'add'
                : line.startsWith('-') && !line.startsWith('---')
                  ? 'del'
                  : line.startsWith('@@')
                    ? 'hunk'
                    : 'ctx'
              return h('span', { key: `d${i}`, className: 'bm-diff-line', 'data-diff': kind }, line || ' ')
            }))))
        }

        function parseMermaidEdges(code) {
          const edges = []
          for (const rawLine of String(code || '').split('\n')) {
            const line = rawLine.trim()
            if (!line || /^(graph|flowchart|sequenceDiagram|stateDiagram|classDiagram|erDiagram|subgraph|end|%%)/i.test(line)) continue
            const seq = /^([^\s:>-]+)\s*(--?>>?|->>|-->>)\s*([^\s:]+)\s*:\s*(.+)$/.exec(line)
            if (seq) {
              edges.push({ from: seq[1], to: seq[3], label: seq[4].trim() })
              continue
            }
            const flow = /^([A-Za-z0-9_]+)(?:\[([^\]]+)\]|\(([^)]+)\)|\{([^}]+)\})?\s*(?:--?>|==>|-\.->)(?:\|([^|]+)\|)?\s*([A-Za-z0-9_]+)(?:\[([^\]]+)\]|\(([^)]+)\)|\{([^}]+)\})?/.exec(line)
            if (flow) {
              edges.push({
                from: (flow[2] || flow[3] || flow[4] || flow[1]).replace(/^["']|["']$/g, ''),
                label: (flow[5] || '').trim(),
                to: (flow[7] || flow[8] || flow[9] || flow[6]).replace(/^["']|["']$/g, ''),
              })
            }
          }
          return edges
        }

        function MermaidCard(props) {
          const [view, setView] = useState('diagram')
          const [copied, setCopied] = useState(false)
          const edges = useMemo(() => parseMermaidEdges(props.code), [props.code])
          const copy = async () => {
            try {
              await navigator.clipboard.writeText(props.code)
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1600)
            } catch (_error) { /* clipboard unavailable */ }
          }
          return h('div', { className: 'bm-code' },
            h('div', { className: 'bm-code-head' },
              h('span', { className: 'bm-code-lang' }, 'mermaid'),
              h('div', { style: { display: 'flex', gap: '8px' } },
                edges.length > 0
                  ? h('button', {
                    type: 'button', className: 'bm-code-copy',
                    onClick: () => setView(v => (v === 'diagram' ? 'source' : 'diagram')),
                  }, props.t(view === 'diagram' ? 'rich.source' : 'rich.diagram'))
                  : null,
                h('button', { type: 'button', className: 'bm-code-copy', onClick: copy }, props.t(copied ? 'chat.copied' : 'chat.copy')))),
            view === 'diagram' && edges.length > 0
              ? h('div', { className: 'bm-mermaid-viz' }, edges.map((edge, i) => h('div', { key: `me${i}`, className: 'bm-mermaid-edge' },
                h('span', { className: 'bm-mermaid-node' }, edge.from),
                h('span', { className: 'bm-mermaid-arrow' }, edge.label ? `── ${edge.label} →` : '──→'),
                h('span', { className: 'bm-mermaid-node' }, edge.to))))
              : h('pre', null, h('code', null, props.code)))
        }

        function MetricsCard(props) {
          const data = props.data || {}
          const items = Array.isArray(data) ? data : (Array.isArray(data.items) ? data.items : [])
          return h('div', { className: 'bm-metrics-card' },
            data.title ? h('strong', { style: { fontSize: '12.5px' } }, String(data.title)) : null,
            h('div', { className: 'bm-metrics-grid' }, items.map((item, idx) => h('div', {
              key: `mt${idx}`,
              className: 'bm-metric-tile',
              'data-tone': item.tone || 'neutral',
            },
              h('div', { className: 'bm-metric-label' }, String(item.label || '')),
              h('div', { className: 'bm-metric-val' }, String(item.value ?? '')),
              item.delta ? h('div', { className: 'bm-metric-delta' }, String(item.delta)) : null))))
        }

        function FileCard(props) {
          const t = useT()
          const data = props.data || {}
          const [copied, setCopied] = useState(false)
          const name = String(data.name || data.path || 'file')
          const ext = (name.includes('.') ? name.split('.').pop() : 'FILE').slice(0, 4).toUpperCase()
          const copyPath = async () => {
            try {
              await navigator.clipboard.writeText(String(data.path || data.url || name))
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1600)
            } catch (_error) { /* clipboard unavailable */ }
          }
          return h('div', { className: 'bm-file-card' },
            h('div', { className: 'bm-file-row' },
              h('span', { className: 'bm-file-icon' }, ext),
              h('div', { style: { flex: 1, minWidth: 0 } },
                h('div', { style: { fontWeight: 600, fontSize: '12.5px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, name),
                h('div', { className: 'bm-muted' }, [data.size, data.mime, data.path].filter(Boolean).join(' · '))),
              h('button', { type: 'button', className: 'bm-btn small', onClick: copyPath }, t(copied ? 'chat.copied' : 'rich.copyPath'))),
            data.description ? h('div', { className: 'bm-muted' }, String(data.description)) : null)
        }

        function StructCard(props) {
          const data = props.data || {}
          const fields = Array.isArray(data.fields) ? data.fields : []
          return h('div', { className: 'bm-struct-card' },
            h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
              h('strong', { style: { fontSize: '13px', flex: 1 } }, String(data.title || 'Card')),
              data.badge ? h('span', { className: 'bm-status-pill' }, String(data.badge)) : null),
            data.subtitle ? h('div', { className: 'bm-muted' }, String(data.subtitle)) : null,
            fields.length > 0
              ? h('div', { className: 'bm-table-wrap', style: { margin: 0 } },
                h('table', { className: 'bm-table' },
                  h('tbody', null, fields.map((f, idx) => h('tr', { key: `sf${idx}` },
                    h('th', { style: { width: '34%' } }, String(f.label || '')),
                    h('td', null, String(f.value ?? '')))))))
              : null,
            data.note ? h('div', { className: 'bm-muted' }, String(data.note)) : null)
        }

        function parseMarkdownTable(lines) {
          if (lines.length < 2) return null
          const rowRe = /^\s*\|(.+)\|\s*$/
          const sepRe = /^\s*\|(?:\s*:?-{2,}:?\s*\|)+\s*$/
          if (!rowRe.test(lines[0]) || !sepRe.test(lines[1])) return null
          const splitRow = (line) => line.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim())
          const headers = splitRow(lines[0])
          const rows = lines.slice(2).filter(l => l.trim().includes('|')).map(splitRow)
          return { headers, rows }
        }

        function MarkdownText(props) {
          const t = useT()
          const fmt = props.formatOptions || currentFormatSettings()
          const mentionMembers = props.mentionMembers || null
          const nodes = []
          const source = String(props.text || '')

          // Password-vault markers render as an inline card instead of raw text.
          // Split on VAULT_CARD_MARKER_RE so the rest keeps its normal markdown flow.
          if (source.indexOf('[vault-card:') !== -1) {
            const segments = source.split(VAULT_CARD_MARKER_RE)
            for (let si = 0; si < segments.length; si += 1) {
              if (si % 2 === 1) {
                nodes.push(h(VaultCard, { key: `vault-${si}-${segments[si]}`, cardId: segments[si] }))
              } else if (segments[si].trim() !== '') {
                nodes.push(h('div', { key: `vault-text-${si}`, className: 'bm-vault-adjacent' },
                  h(MarkdownText, { text: segments[si], formatOptions: fmt, mentionMembers })))
              }
            }
            return h('div', { className: 'bm-md' }, nodes)
          }
          let index = 0

          const renderFencedOrPlain = (segment) => {
            const fence = /```([^\n`]*)\n([\s\S]*?)```|\$\$([\s\S]+?)\$\$/g
            let cursor = 0
            const pushProse = (prose) => {
              const paragraphs = prose.split(/\n{2,}/)
              for (const paragraph of paragraphs) {
                if (paragraph.trim() === '') continue
                const lines = paragraph.split('\n')
                if (fmt.extendedMarkdown) {
                  const tbl = parseMarkdownTable(lines)
                  if (tbl) {
                    nodes.push(h('div', { key: `md-tbl${index++}`, className: 'bm-table-wrap' },
                      h('table', { className: 'bm-table' },
                        h('thead', null, h('tr', null, tbl.headers.map((col, ci) => h('th', { key: `th${ci}` }, inlineMarkdown(col, `th${index}-${ci}`, fmt, mentionMembers))))),
                        h('tbody', null, tbl.rows.map((row, ri) => h('tr', { key: `tr${ri}` },
                          tbl.headers.map((_, ci) => h('td', { key: `td${ci}` }, inlineMarkdown(row[ci] || '', `td${index}-${ri}-${ci}`, fmt, mentionMembers)))))))))
                    continue
                  }
                }
                if (/^#{1,4}\s/.test(lines[0])) {
                  const level = Math.min(4, (lines[0].match(/^#+/) || ['#'])[0].length)
                  nodes.push(h(`h${level + 2}`, { key: `md-h${index++}`, className: 'bm-md-heading' },
                    inlineMarkdown(lines[0].replace(/^#{1,4}\s/, ''), `h${index}`, fmt, mentionMembers)))
                  if (lines.length > 1) pushProse(lines.slice(1).join('\n'))
                  continue
                }
                if (lines.every(line => /^\s*[-*]\s+/.test(line))) {
                  nodes.push(h('ul', { key: `md-ul${index++}`, className: 'bm-md-list' },
                    lines.map((line, lineIndex) => h('li', { key: `li${lineIndex}` },
                      inlineMarkdown(line.replace(/^\s*[-*]\s+/, ''), `li${index}-${lineIndex}`, fmt, mentionMembers)))))
                  continue
                }
                if (lines.every(line => /^\s*\d+[.)]\s+/.test(line))) {
                  nodes.push(h('ol', { key: `md-ol${index++}`, className: 'bm-md-list' },
                    lines.map((line, lineIndex) => h('li', { key: `li${lineIndex}` },
                      inlineMarkdown(line.replace(/^\s*\d+[.)]\s+/, ''), `li${index}-${lineIndex}`, fmt, mentionMembers)))))
                  continue
                }
                if (lines.every(line => /^>\s?/.test(line))) {
                  const stripped = lines.map(line => line.replace(/^>\s?/, ''))
                  const calloutMatch = fmt.extendedMarkdown ? /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(.*)$/i.exec(stripped[0] || '') : null
                  if (calloutMatch) {
                    const tone = calloutMatch[1].toLowerCase()
                    const rest = [calloutMatch[2], ...stripped.slice(1)].filter(Boolean).join('\n')
                    nodes.push(h('div', { key: `md-co${index++}`, className: 'bm-callout', 'data-tone': tone },
                      h('div', { className: 'bm-callout-head' }, calloutMatch[1].toUpperCase()),
                      rest ? h('div', null, inlineMarkdown(rest, `co${index}`, fmt, mentionMembers)) : null))
                    continue
                  }
                  nodes.push(h('blockquote', { key: `md-bq${index++}`, className: 'bm-md-quote' },
                    inlineMarkdown(stripped.join('\n'), `bq${index}`, fmt, mentionMembers)))
                  continue
                }
                const children = []
                lines.forEach((line, lineIndex) => {
                  if (lineIndex > 0) children.push(h('br', { key: `br${lineIndex}` }))
                  children.push(...inlineMarkdown(line, `p${index}-${lineIndex}`, fmt, mentionMembers))
                })
                nodes.push(h('p', { key: `md-p${index++}`, className: 'bm-md-p' }, children))
              }
            }
            for (const match of segment.matchAll(fence)) {
              if (match.index > cursor) pushProse(segment.slice(cursor, match.index))
              if (match[3] !== undefined) {
                if (fmt.diagramsAndMath) {
                  nodes.push(h('div', { key: `md-math${index++}`, className: 'bm-math-block' }, match[3].trim()))
                } else {
                  pushProse(match[0])
                }
              } else {
                const language = (match[1] || '').trim().toLowerCase()
                const code = match[2] || ''
                if (language === 'diff' && fmt.extendedMarkdown) {
                  nodes.push(h(DiffBlock, { key: `md-diff${index++}`, code, t }))
                } else if (language === 'mermaid' && fmt.diagramsAndMath) {
                  nodes.push(h(MermaidCard, { key: `md-merm${index++}`, code, t }))
                } else if ((language === 'metrics' || language === 'card' || language === 'file') && fmt.structuredCards) {
                  let parsed = null
                  try { parsed = JSON.parse(code) } catch (_err) { parsed = null }
                  if (parsed && typeof parsed === 'object') {
                    if (language === 'metrics') nodes.push(h(MetricsCard, { key: `md-met${index++}`, data: parsed }))
                    else if (language === 'file') nodes.push(h(FileCard, { key: `md-file${index++}`, data: parsed }))
                    else nodes.push(h(StructCard, { key: `md-card${index++}`, data: parsed }))
                  } else {
                    nodes.push(h(CodeBlock, { key: `md-code${index++}`, language, code, t }))
                  }
                } else {
                  nodes.push(h(CodeBlock, { key: `md-code${index++}`, language, code, t }))
                }
              }
              cursor = match.index + match[0].length
            }
            if (cursor < segment.length) pushProse(segment.slice(cursor))
          }

          // Top-level structured XML tags: <artifact ...>...</artifact> & <details><summary>...</summary>...</details>
          const xmlPattern = /<artifact\b([^>]*)>([\s\S]*?)<\/artifact>|<details\b[^>]*>\s*<summary>([\s\S]*?)<\/summary>([\s\S]*?)<\/details>/gi
          let topCursor = 0
          for (const match of source.matchAll(xmlPattern)) {
            if (match.index > topCursor) renderFencedOrPlain(source.slice(topCursor, match.index))
            if (match[1] !== undefined && match[2] !== undefined && fmt.artifacts) {
              const attrs = match[1] || ''
              const title = (/title="([^"]+)"/i.exec(attrs)?.[1] ?? /title='([^']+)'/i.exec(attrs)?.[1] ?? 'Artifact').trim()
              const type = (/type="([^"]+)"/i.exec(attrs)?.[1] ?? /type='([^']+)'/i.exec(attrs)?.[1] ?? 'code').trim().toLowerCase()
              nodes.push(h(ArtifactCard, { key: `md-art${index++}`, type, title, content: match[2].trim() }))
            } else if (match[3] !== undefined && match[4] !== undefined && fmt.extendedMarkdown) {
              nodes.push(h('details', { key: `md-det${index++}`, className: 'bm-details' },
                h('summary', null, match[3].trim()),
                h('div', { className: 'bm-details-body' }, h(MarkdownText, { text: match[4].trim(), formatOptions: fmt, mentionMembers }))))
            } else {
              renderFencedOrPlain(match[0])
            }
            topCursor = match.index + match[0].length
          }
          if (topCursor < source.length) renderFencedOrPlain(source.slice(topCursor))

          return h('div', { className: 'bm-md' }, nodes)
        }

        function CodeBlock(props) {
          const [copied, setCopied] = useState(false)
          const copy = async () => {
            try {
              await navigator.clipboard.writeText(props.code)
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1600)
            } catch (_error) { /* clipboard unavailable */ }
          }
          return h('div', { className: 'bm-code' },
            h('div', { className: 'bm-code-head' },
              h('span', { className: 'bm-code-lang' }, props.language || 'text'),
              h('button', { type: 'button', className: 'bm-code-copy', onClick: copy },
                props.t(copied ? 'chat.copied' : 'chat.copy'))),
            h('pre', null, h('code', null, props.code)))
        }

        function ToolGlyph(props) {
          const name = String(props.name || '').toLowerCase()
          const common = { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor', strokeWidth: 1.3, 'aria-hidden': true }
          if (name === 'bash' || name === 'shell') {
            return h('svg', common, h('rect', { x: 1.5, y: 2.5, width: 13, height: 11, rx: 2 }), h('path', { d: 'M4 6l2 2-2 2M8.5 10h3.5' }))
          }
          if (name === 'read' || name === 'write' || name === 'edit') {
            return h('svg', common, h('path', { d: 'M3 2h7l3 3v9H3z' }), h('path', { d: 'M9.5 2v3.5H13' }))
          }
          if (name === 'grep' || name === 'glob' || name === 'web_search') {
            return h('svg', common, h('circle', { cx: 7, cy: 7, r: 4.2 }), h('path', { d: 'M10.2 10.2L14 14' }))
          }
          if (name === 'web_fetch') {
            return h('svg', common, h('circle', { cx: 8, cy: 8, r: 5.8 }), h('path', { d: 'M2.4 8h11.2M8 2.2c2.8 3.4 2.8 8.2 0 11.6M8 2.2c-2.8 3.4-2.8 8.2 0 11.6' }))
          }
          if (name === 'reasoning' || name === 'think') {
            return h('svg', common,
              h('circle', { cx: 8, cy: 8, r: 5.6 }),
              h('path', { d: 'M8 4.6v6.8M4.6 8h6.8M5.6 5.6l4.8 4.8M10.4 5.6l-4.8 4.8' }))
          }
          if (name === 'skill' || name === 'bot_team' || name === 'message_agent') {
            return h('svg', common, h('path', { d: 'M8 1.8l1.7 3.6 3.9.5-2.9 2.7.8 3.9L8 10.6l-3.5 1.9.8-3.9L2.4 5.9l3.9-.5z' }))
          }
          return h('svg', common, h('circle', { cx: 8, cy: 8, r: 5.6 }), h('path', { d: 'M8 5.2v3.2l2.2 1.4' }))
        }

        function toolSummary(call) {
          const raw = String((call && call.arguments) || '').trim()
          if (raw === '') return ''
          try {
            const parsed = JSON.parse(raw)
            if (parsed && typeof parsed === 'object') {
              for (const key of ['description', 'command', 'path', 'query', 'name', 'target', 'url']) {
                if (typeof parsed[key] === 'string' && parsed[key] !== '') return parsed[key]
              }
              const first = Object.values(parsed).find(value => typeof value === 'string')
              if (typeof first === 'string') return first
            }
          } catch (_error) { /* show raw below */ }
          return raw
        }

        const TOOL_TITLE_KEYS = {
          bash: 'bash', sh: 'bash', shell: 'bash', zsh: 'bash', run: 'bash', exec: 'bash', pwsh: 'bash', powershell: 'bash',
          read: 'read', readfile: 'read', read_file: 'read',
          write: 'write', writefile: 'write', write_file: 'write',
          edit: 'edit', apply_patch: 'edit', applypatch: 'edit', patch: 'edit',
          read_image: 'readImage', readimage: 'readImage', view_image: 'readImage',
          grep: 'grep', search: 'grep', ripgrep: 'grep',
          glob: 'glob', find: 'glob', ls: 'glob',
          web_search: 'webSearch', websearch: 'webSearch',
          web_fetch: 'webFetch', webfetch: 'webFetch',
          skill: 'skill',
          message_agent: 'message', send_message: 'message',
          bot_team: 'botTeam', room_finish_task: 'botTeam',
        }

        /** The row title DSH shows for a tool: a Chinese/English verb, never the raw id. */
        function toolTitle(t, name) {
          const key = TOOL_TITLE_KEYS[String(name || '').toLowerCase()] || 'generic'
          return t(`chat.toolTitle.${key}`)
        }

        const looksLikePath = (value) => /^(?:~\/|\/|\.{1,2}\/|[A-Za-z]:[\\/])/.test(String(value || '').trim())

        /** First meaningful line of a reasoning block, without Markdown emphasis. */
        function reasoningSummary(text) {
          const line = String(text || '').split(/\r?\n/).map(part => part.trim()).find(part => part !== '') || ''
          return line.replaceAll('**', '').replace(/^[-*>#\s]+/, '').slice(0, 200)
        }

        /* ---- Password-vault card ------------------------------------------------
           A Bot emits `[vault-card:vc_xxx]` verbatim in its reply. The App swaps
           that marker for this form, fetches the one-shot card (origin + RSA
           public key) straight from the gateway, and encrypts the account +
           password entirely in the browser. The plaintext never reaches the
           chat, the model, or any log. */
        const VAULT_CARD_MARKER_RE = /\[vault-card:(vc_[a-z0-9]+)\]/g
        const vaultBytesToB64 = (bytes) => {
          let binary = ''
          const chunk = 0x8000
          for (let i = 0; i < bytes.length; i += chunk) {
            binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk))
          }
          return window.btoa(binary)
        }
        const vaultB64ToBytes = (b64) => {
          const binary = window.atob(String(b64 || '').replace(/\s/g, ''))
          const out = new Uint8Array(binary.length)
          for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i)
          return out
        }
        const vaultImportPublicKey = (pem) => {
          const body = String(pem || '')
            .replace(/-----BEGIN PUBLIC KEY-----/g, '')
            .replace(/-----END PUBLIC KEY-----/g, '')
            .replace(/\s/g, '')
          return window.crypto.subtle.importKey(
            'spki',
            vaultB64ToBytes(body),
            { name: 'RSA-OAEP', hash: 'SHA-256' },
            false,
            ['encrypt'],
          )
        }

        function VaultCard(props) {
          const t = useT()
          const cardId = props.cardId
          const [card, setCard] = useState(null)
          const [state, setState] = useState('loading') // loading | ready | expired | error | saved
          const [error, setError] = useState('')
          const [username, setUsername] = useState('')
          const [password, setPassword] = useState('')
          const [mode, setMode] = useState('update')
          const [busy, setBusy] = useState(false)
          useEffect(() => {
            let cancelled = false
            setState('loading')
            fetch(botmodeApi(`vault/card?cardId=${encodeURIComponent(cardId)}`), {
              credentials: 'include', cache: 'no-store',
            })
              .then(async (response) => {
                let payload = null
                try { payload = await response.json() } catch (_e) { payload = null }
                if (cancelled) return
                if (!response.ok || !payload || payload.ok !== true) {
                  setState(response.status === 404 ? 'expired' : 'error')
                  return
                }
                setCard(payload)
                setUsername(String(payload.usernamePrefill || ''))
                setMode(payload.targetEntryId ? 'update' : 'new')
                setState('ready')
              })
              .catch(() => { if (!cancelled) setState('error') })
            return () => { cancelled = true }
          }, [cardId])
          const submit = async (event) => {
            if (event && typeof event.preventDefault === 'function') event.preventDefault()
            if (busy || !card || !card.publicKey) return
            if (String(password).length === 0) { setError(t('chat.card.vaultPassword')); return }
            setBusy(true)
            setError('')
            try {
              if (!window.crypto || !window.crypto.subtle) throw new Error(t('chat.card.vaultEncryptFail'))
              const aesKey = await window.crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt'])
              const rawKey = await window.crypto.subtle.exportKey('raw', aesKey)
              const iv = window.crypto.getRandomValues(new Uint8Array(12))
              const payloadBytes = new TextEncoder().encode(JSON.stringify({
                username: String(username || '').slice(0, 200),
                password: String(password),
              }))
              // The vault sets AAD = cardId; WebCrypto must use the same AAD or
              // GCM authentication fails on the server side.
              const aad = new TextEncoder().encode(cardId)
              const ciphertext = new Uint8Array(await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, aesKey, payloadBytes))
              // WebCrypto appends the 16-byte GCM auth tag to the ciphertext;
              // the vault expects ct and tag as separate fields.
              const tagBytes = ciphertext.slice(ciphertext.length - 16)
              const ctBytes = ciphertext.slice(0, ciphertext.length - 16)
              const publicKey = await vaultImportPublicKey(card.publicKey)
              const wrappedKey = await window.crypto.subtle.encrypt(
                { name: 'RSA-OAEP' }, publicKey, rawKey,
              )
              const response = await fetch(botmodeApi('vault/entry'), {
                method: 'POST',
                credentials: 'include',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                  cardId,
                  wrappedKey: vaultBytesToB64(new Uint8Array(wrappedKey)),
                  iv: vaultBytesToB64(iv),
                  ct: vaultBytesToB64(ctBytes),
                  tag: vaultBytesToB64(tagBytes),
                  ...(mode === 'new' ? { mode: 'new' } : {}),
                }),
              })
              let saved = null
              try { saved = await response.json() } catch (_e) { saved = null }
              if (!response.ok || !saved || saved.ok !== true) throw new Error((saved && saved.error) || `Vault answered ${response.status}`)
              setPassword('')
              setState('saved')
            } catch (failure) {
              setError((failure && failure.message) || t('chat.card.vaultError'))
              setBusy(false)
            }
          }
          const title = (card && card.title) || t('chat.card.vaultTitle')
          const origin = (card && card.origin) || ''
          return h('div', { className: 'bm-vault-card', 'data-state': state },
            h('div', { className: 'bm-vault-head' },
              h('span', { className: 'bm-vault-icon' }, '🔐'),
              h('span', { className: 'bm-vault-title' }, title),
              h('span', { className: 'bm-vault-badge' }, 'vault')),
            state === 'loading'
              ? h('div', { className: 'bm-vault-body bm-muted' }, '…')
              : state === 'expired'
                ? h('div', { className: 'bm-vault-body bm-vault-note' }, t('chat.card.vaultExpired'))
                : state === 'error'
                  ? h('div', { className: 'bm-vault-body bm-vault-note' }, t('chat.card.vaultError'))
                  : state === 'saved'
                    ? h('div', { className: 'bm-vault-body bm-vault-saved' }, '✓ ', t('chat.card.vaultSaved'))
                    : h('form', { className: 'bm-vault-body', onSubmit: submit },
                      h('div', { className: 'bm-vault-desc' }, t('chat.card.vaultDesc')),
                      origin !== ''
                        ? h('div', { className: 'bm-vault-origin' },
                          h('span', { className: 'bm-vault-label' }, t('chat.card.vaultOrigin')),
                          h('code', null, origin))
                        : null,
                      h('label', { className: 'bm-vault-field' },
                        h('span', { className: 'bm-vault-label' }, t('chat.card.vaultUsername')),
                        h('input', {
                          className: 'bm-input', value: username, autoComplete: 'username',
                          placeholder: t('chat.card.vaultUsernamePlaceholder'),
                          onChange: e => setUsername(e.target.value),
                        })),
                      h('label', { className: 'bm-vault-field' },
                        h('span', { className: 'bm-vault-label' }, t('chat.card.vaultPassword')),
                        h('input', {
                          className: 'bm-input', type: 'password', value: password, autoComplete: 'current-password',
                          placeholder: t('chat.card.vaultPasswordPlaceholder'),
                          onChange: e => setPassword(e.target.value),
                        })),
                      h('div', { className: 'bm-vault-hint' }, t('chat.card.vaultOriginHint')),
                      error !== '' ? h('div', { className: 'bm-error' }, error) : null,
                      h('div', { className: 'bm-vault-actions' },
                        h('button', { type: 'submit', className: 'bm-btn small primary', disabled: busy }, t('chat.card.vaultSave')))))
        }

        /** A tool-approval card rendered inline in the conversation. */
        function ApprovalCard(props) {
          const t = useT()
          const approval = props.entry
          const decide = (decision) => {
            props.onCommand('approval.decide', { approvalId: approval.id, decision }).catch(() => {})
          }
          return h('div', { className: 'bm-approval bm-inline-approval' },
            h('div', { className: 'bm-approval-text' },
              h('span', { className: 'bm-approval-name' }, approval.botName || 'Bot'),
              h('span', { className: 'bm-approval-tool' }, approval.toolName),
              approval.reason ? h('span', { className: 'bm-approval-reason' }, approval.reason) : null),
            h('div', { className: 'bm-approval-actions' },
              h('button', { type: 'button', className: 'bm-btn small primary', onClick: () => decide('once') }, t('approval.once')),
              !approval.roomId && !approval.onceOnly
                ? h('button', { type: 'button', className: 'bm-btn small', onClick: () => decide('session') }, t('approval.session'))
                : null,
              !approval.roomId && !approval.onceOnly
                ? h('button', { type: 'button', className: 'bm-btn small', onClick: () => decide('always') }, t('approval.always'))
                : null,
              h('button', { type: 'button', className: 'bm-btn small danger', onClick: () => decide('deny') }, t('approval.deny'))))
        }

        /**
         * Pending human-interaction cards (tool approval / ask_user_question /
         * screen takeover) rendered IN the conversation instead of a top banner.
         * The caller pre-filters entries to the current Bot or Group Room.
         */
        function InteractionCards(props) {
          const t = useT()
          const approvals = props.approvals || []
          const questions = props.questions || []
          const helps = props.screenHelps || []
          const total = approvals.length + questions.length + helps.length
          if (total === 0) return null
          return h('div', { className: 'bm-interaction-cards' },
            approvals.map(approval => h('div', { key: `apr-${approval.id}`, className: 'bm-interaction-item' },
              h('div', { className: 'bm-interaction-kind' }, t('chat.card.approval')),
              h(ApprovalCard, { entry: approval, onCommand: props.onCommand }))),
            questions.map(question => h('div', { key: `q-${question.id}`, className: 'bm-interaction-item' },
              h('div', { className: 'bm-interaction-kind' }, t('chat.card.question')),
              h(QuestionCard, { entry: question }))),
            helps.map(help => h('div', { key: `help-${help.id}`, className: 'bm-interaction-item' },
              h('div', { className: 'bm-interaction-kind' }, t('chat.card.screenHelp')),
              h(ScreenHelpCard, {
                entry: help,
                onCommand: props.onCommand,
                onTakeover: props.onTakeover,
              }))))
        }

        function ToolCallRow(props) {
          const t = useT()
          const call = props.call || {}
          const [open, setOpen] = useState(false)
          const status = call.status || 'preparing'
          const name = call.name || props.name || 'tool'
          const summary = toolSummary(call)
          const output = String(call.output || '')
          const busy = status === 'running' || status === 'preparing'
          const expandable = status !== 'preparing' && (String(call.arguments || '') !== '' || output !== '')
          return h('div', { className: 'bm-row bm-row-tool', 'data-state': status },
            h('button', {
              type: 'button', className: 'bm-row-head', onClick: () => expandable && setOpen(value => !value),
              'aria-expanded': expandable ? open : undefined,
            },
              h('span', { className: 'bm-row-icon' }, busy ? h('span', { className: 'bm-spin' }) : h(ToolGlyph, { name })),
              h('span', { className: 'bm-row-title' }, toolTitle(t, name)),
              summary !== ''
                ? h('span', { className: 'bm-row-sep', 'aria-hidden': true })
                : null,
              summary !== ''
                ? h('span', {
                  className: 'bm-row-summary',
                  'data-path': looksLikePath(summary) ? 'true' : undefined,
                }, summary)
                : null,
              expandable ? h('span', { className: 'bm-row-chevron', 'data-open': open, 'aria-hidden': true }, '›') : null),
            open && expandable
              ? h('div', { className: 'bm-tool-body' },
                String(call.arguments || '') !== ''
                  ? h('div', { className: 'bm-tool-block' },
                    h('div', { className: 'bm-tool-label' }, t('chat.toolArgs')),
                    h('pre', null, String(call.arguments)))
                  : null,
                h('div', { className: 'bm-tool-block' },
                  h('div', { className: 'bm-tool-label' }, t('chat.toolOutput')),
                  output === '' ? h('div', { className: 'bm-tool-empty' }, t('chat.emptyTool')) : h('pre', null, output)))
              : null)
        }

        function ReasoningRow(props) {
          const t = useT()
          const [open, setOpen] = useState(false)
          const text = stripInjectedContext(String(props.text || ''))
          const summary = reasoningSummary(text)
          return h('div', { className: 'bm-row bm-row-think', 'data-running': props.running === true ? 'true' : undefined },
            h('button', {
              type: 'button', className: 'bm-row-head', onClick: () => setOpen(value => !value),
              'aria-expanded': open ? true : undefined,
            },
              h('span', { className: 'bm-row-icon' }, h(ToolGlyph, { name: 'reasoning' })),
              h('span', { className: 'bm-row-title' }, t('chat.thinking')),
              summary !== '' && !open
                ? h('span', { className: 'bm-row-sep', 'aria-hidden': true })
                : null,
              summary !== '' && !open
                ? h('span', { className: 'bm-row-summary', 'data-streaming': props.running === true ? 'true' : undefined }, summary)
                : null,
              h('span', { className: 'bm-row-chevron', 'data-open': open, 'aria-hidden': true }, '›')),
            open ? h('div', { className: 'bm-think-body' }, h(MarkdownText, { text })) : null)
        }

        function AssistantBubbleText(props) {
          const t = useT()
          const [copied, setCopied] = useState(false)
          const cleanText = stripInjectedContext(props.text)
          const copyText = async () => {
            try {
              await navigator.clipboard.writeText(cleanText)
              setCopied(true)
              window.setTimeout(() => setCopied(false), 1500)
            } catch (_err) { /* clipboard unavailable */ }
          }
          return h('div', { className: 'bm-bubble-row' },
            h('div', { className: 'bm-assistant-text bm-assistant-bubble' },
              h(MarkdownText, { text: cleanText })),
            !props.streaming
              ? h('div', { className: 'bm-bubble-actions' },
                h('button', {
                  type: 'button',
                  className: 'bm-bubble-act',
                  title: t(copied ? 'chat.copied' : 'chat.copy'),
                  'aria-label': t(copied ? 'chat.copied' : 'chat.copy'),
                  onClick: copyText,
                }, copied
                  ? h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
                    h('path', { d: 'M3.2 8.4L6.4 11.4L12.8 4.8', stroke: 'currentColor', strokeWidth: '1.5', strokeLinecap: 'round', strokeLinejoin: 'round' }))
                  : h('svg', { width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', 'aria-hidden': true },
                    h('rect', { x: 5.2, y: 5.2, width: 7.8, height: 7.8, rx: 1.6, stroke: 'currentColor', strokeWidth: '1.3' }),
                    h('path', { d: 'M3.4 10.6V4.2A1.2 1.2 0 0 1 4.6 3H11', stroke: 'currentColor', strokeWidth: '1.3', strokeLinecap: 'round' }))))
              : null)
        }

        function traceBucket(name) {
          const key = TOOL_TITLE_KEYS[String(name || '').toLowerCase()] || 'generic'
          if (key === 'read' || key === 'readImage' || key === 'glob' || key === 'write' || key === 'edit') return 'file'
          if (key === 'grep' || key === 'webSearch' || key === 'webFetch') return 'search'
          if (key === 'bash') return 'command'
          return 'tool'
        }

        function traceSummary(t, blocks, running) {
          const counts = { file: 0, search: 0, command: 0, tool: 0 }
          for (const block of blocks) counts[traceBucket((block.call && block.call.name) || block.name)] += 1
          const parts = []
          const fileKey = running ? 'chat.traceFilesLive' : 'chat.traceFiles'
          const searchKey = running ? 'chat.traceSearchesLive' : 'chat.traceSearches'
          const commandKey = running ? 'chat.traceCommandsLive' : 'chat.traceCommands'
          const toolKey = running ? 'chat.traceToolsLive' : 'chat.traceTools'
          if (counts.file > 0) parts.push(t(fileKey).replace('{n}', String(counts.file)))
          if (counts.search > 0) parts.push(t(searchKey).replace('{n}', String(counts.search)))
          if (counts.command > 0) parts.push(t(commandKey).replace('{n}', String(counts.command)))
          if (counts.tool > 0) parts.push(t(toolKey).replace('{n}', String(counts.tool)))
          const detail = parts.join(t('chat.traceJoin'))
          return running ? t('chat.traceExploring').replace('{detail}', detail) : detail
        }

        function ToolTrace(props) {
          const t = useT()
          const [open, setOpen] = useState(false)
          const steps = props.steps || []
          const blocks = steps.filter(block => block.kind === 'tool')
          const runningCall = blocks.map(block => block.call || {}).find(call => call.status === 'running' || call.status === 'preparing')
          const running = Boolean(runningCall) || props.streaming === true
          const lastTool = blocks.length > 0 ? (blocks[blocks.length - 1].call || blocks[blocks.length - 1]) : null
          const currentCall = runningCall || (props.streaming === true ? lastTool : null)
          const current = currentCall ? (toolSummary(currentCall) || toolTitle(t, currentCall.name)) : ''
          return h('div', { className: 'bm-trace', 'data-open': open ? 'true' : undefined },
            h('button', {
              type: 'button',
              className: 'bm-trace-toggle',
              'aria-expanded': open ? 'true' : 'false',
              onClick: () => setOpen(value => !value),
            }, traceSummary(t, blocks, running)),
            !open && running && current !== ''
              ? h('div', { className: 'bm-trace-run' }, t('chat.traceRunning').replace('{detail}', current))
              : null,
            open
              ? h('div', { className: 'bm-trace-list' }, steps.map((block, index) => block.kind === 'reasoning'
                ? h(ReasoningRow, { key: `r${index}`, text: block.text, running: false })
                : h(ToolCallRow, {
                  key: (block.call && block.call.callId) || `t${index}`,
                  call: block.call,
                  name: block.name,
                })))
              : null)
        }

        function AssistantReply(props) {
          const turns = props.turns || []
          const blocks = []
          let streaming = false
          for (const turn of turns) {
            if (turn && turn.streaming === true) streaming = true
            for (const block of (turn && turn.blocks) || []) blocks.push(block)
          }
          const nodes = []
          let trajectory = []
          const flush = (atEnd) => {
            if (trajectory.length === 0) return
            const hasTool = trajectory.some(block => block.kind === 'tool')
            const start = nodes.length
            if (!hasTool) {
              trajectory.forEach((block, index) => {
                nodes.push(h(ReasoningRow, {
                  key: `r${start}-${index}`,
                  text: block.text,
                  running: streaming && atEnd && index === trajectory.length - 1,
                }))
              })
            } else {
              nodes.push(h(ToolTrace, {
                key: `g${start}`,
                steps: trajectory,
                streaming: streaming && atEnd,
              }))
            }
            trajectory = []
          }
          for (let index = 0; index < blocks.length; index += 1) {
            const block = blocks[index]
            if (block.kind === 'text') {
              flush(false)
              nodes.push(h(AssistantBubbleText, {
                key: `x${index}`,
                text: block.text,
                streaming,
              }))
              continue
            }
            trajectory.push(block)
          }
          flush(true)
          return h('div', { className: 'bm-turn', 'data-streaming': streaming ? 'true' : undefined }, nodes)
        }

        function AssistantTurn(props) {
          return h(AssistantReply, { turns: [props.turn], bot: props.bot })
        }

