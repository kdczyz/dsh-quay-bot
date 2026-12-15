        function BotAvatarBadge(props) {
          const { engine } = useAvatarEngine()
          const bot = props.bot || null
          const avatar = props.avatar || (bot && bot.avatar) || null
          const sizeKey = props.size || 'md'
          const px = typeof props.px === 'number' ? props.px : (AVATAR_SIZE_PX[sizeKey] || 36)
          const baseCls = AVATAR_SIZE_CLS[sizeKey] || 'bm-avatar'
          const color = (avatar && avatar.color) || (bot && bot.color) || props.color || COLORS[0]
          const label = (bot && bot.name) || props.name || ''
          const animated = props.animated === true && px >= 32
          const runtimeState = props.state || (bot && bot.running ? 'working' : 'idle')
          const mountRef = useRef(null)
          const instanceRef = useRef(null)

          useEffect(() => {
            if (!animated || !engine || !avatar || !mountRef.current) return undefined
            const el = mountRef.current
            el.replaceChildren()
            let inst = null
            try {
              inst = engine.mountBotAvatar(el, avatar, {
                size: px,
                state: runtimeState,
                mood: 'auto',
                interactive: true,
                sleepWhenIdle: true,
              })
              instanceRef.current = inst
            } catch (_err) {
              instanceRef.current = null
            }
            return () => {
              if (inst) inst.destroy()
              instanceRef.current = null
              el.replaceChildren()
            }
          }, [
            animated,
            engine,
            px,
            avatar && avatar.avatarId,
            avatar && avatar.customJson,
            avatar && avatar.color,
            avatar && avatar.eyeColor,
            avatar && avatar.material,
            avatar && avatar.clay,
            avatar && avatar.depth,
            avatar && avatar.yaw,
            avatar && avatar.pitch,
            avatar && avatar.orbit,
            avatar && avatar.badge,
            avatar && avatar.followPointer,
          ])

          useEffect(() => {
            if (instanceRef.current && runtimeState) {
              try { instanceRef.current.setState(runtimeState) } catch (_err) { /* ignore */ }
            }
          }, [runtimeState])

          if (animated && engine && avatar) {
            return h('span', {
              ref: mountRef,
              className: `bm-avatar-live ${props.className || ''}`.trim(),
              style: { width: `${px}px`, height: `${px}px` },
              title: label,
            })
          }

          const svg = engine && avatar ? renderAvatarSvgCached(engine, avatar, px) : ''
          if (svg) {
            return h('span', {
              className: `${baseCls} bm-avatar-rendered ${props.className || ''}`.trim(),
              style: { width: `${px}px`, height: `${px}px` },
              title: label,
              dangerouslySetInnerHTML: { __html: svg },
            })
          }

          return h('span', {
            className: `${baseCls} ${props.className || ''}`.trim(),
            style: { width: `${px}px`, height: `${px}px`, background: color },
            title: label,
          }, initialOf(label))
        }

        function GroupAvatar(props) {
          const group = props.group || {}
          const bots = Array.isArray(props.bots) ? props.bots : []
          const px = Number(props.px) > 0 ? Number(props.px) : 30
          const memberIds = Array.isArray(group.members)
            ? group.members
            : (Array.isArray(group.memberIds) ? group.memberIds : [])
          const byId = new Map(bots.map(bot => [bot.id, bot]))
          const members = []
          for (const id of memberIds) {
            const bot = byId.get(id)
            if (!bot || members.some(member => member.id === bot.id)) continue
            members.push(bot)
            if (members.length === 4) break
          }
          if (members.length === 0) {
            return h('span', {
              className: `bm-avatar bm-avatar-sm ${props.className || ''}`.trim(),
              style: { width: `${px}px`, height: `${px}px`, background: group.color || COLORS[3] },
              title: group.name || '',
            }, initialOf(group.name))
          }
          const count = members.length
          const childPx = Math.max(14, Math.round(px * (count === 2 ? 0.62 : 0.56)))
          const radius = Math.max(4, Math.round(childPx * 0.32))
          const slotOf = (index) => {
            if (count === 1) return { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' }
            if (count === 2) return index === 0 ? { left: 0, top: 0 } : { right: 0, bottom: 0 }
            if (count === 3) return [
              { left: 0, top: 0 },
              { right: 0, top: 0 },
              { left: '50%', bottom: 0, transform: 'translateX(-50%)' },
            ][index]
            return [
              { left: 0, top: 0 },
              { right: 0, top: 0 },
              { left: 0, bottom: 0 },
              { right: 0, bottom: 0 },
            ][index]
          }
          return h('span', {
            className: `bm-group-avatar ${props.className || ''}`.trim(),
            style: { width: `${px}px`, height: `${px}px` },
            title: members.map(bot => bot.name).join(' · '),
            'data-count': count,
          }, members.map((bot, index) => h('span', {
            key: bot.id,
            className: 'bm-group-avatar-item',
            style: {
              ...slotOf(index),
              width: `${childPx}px`,
              height: `${childPx}px`,
              borderRadius: `${radius}px`,
              zIndex: index + 1,
            },
          }, h(BotAvatarBadge, { bot, px: childPx, size: childPx >= 20 ? 'sm' : 'xs', className: 'bm-group-avatar-item-av' }))))
        }

        function BotAvatarEditor(props) {
          const t = useT()
          const { status, engine } = useAvatarEngine()
          const isCreate = props.mode === 'create'
          const useCustom = isCreate ? Boolean(props.useCustom) : true
          const value = props.value || defaultClientAvatar(props.fallbackColor)
          const stageRef = useRef(null)
          const botRef = useRef(null)
          const dragRef = useRef(null)
          const [jsonOpen, setJsonOpen] = useState(Boolean(value.customJson))
          const [jsonText, setJsonText] = useState(value.customJson || '')
          const [jsonErr, setJsonErr] = useState('')

          useEffect(() => {
            setJsonText(value.customJson || '')
          }, [value.customJson])

          const patch = (partial) => {
            if (typeof props.onChange === 'function') {
              props.onChange({ ...value, ...partial })
            }
          }

          useEffect(() => {
            if (!useCustom || !engine || !stageRef.current) return undefined
            const hostEl = stageRef.current
            hostEl.replaceChildren()
            let inst = null
            try {
              inst = engine.mountBotAvatar(hostEl, value, {
                size: 118,
                state: 'idle',
                mood: 'auto',
                interactive: false,
                sleepWhenIdle: false,
              })
              botRef.current = inst
            } catch (_err) {
              botRef.current = null
            }
            return () => {
              if (inst) inst.destroy()
              botRef.current = null
              hostEl.replaceChildren()
            }
          }, [useCustom, engine])

          useEffect(() => {
            const inst = botRef.current
            if (!inst || !engine) return
            try {
              const mat = resolveClientMaterial(value)
              inst.setShape(engine.resolveDefinition(value))
              inst.setPalette(value.color || '#ff6a1a')
              inst.setEyeColor(value.eyeColor || undefined)
              inst.setDepth(Number(value.depth ?? 6))
              if (typeof inst.setMaterial === 'function') inst.setMaterial(mat)
              else inst.setClay(mat !== 'flat')
              inst.setOrbit(Boolean(value.orbit))
              inst.setBadge(engine.normalizeBadge(value.badge))
              inst.setFollowPointer(value.followPointer !== false)
              inst.setView(Number(value.yaw ?? 0), Number(value.pitch ?? 0), true)
            } catch (_err) { /* ignore transient invalid value */ }
          }, [
            engine,
            value.avatarId,
            value.customJson,
            value.color,
            value.eyeColor,
            value.material,
            value.depth,
            value.clay,
            value.orbit,
            value.badge,
            value.followPointer,
            value.yaw,
            value.pitch,
          ])

          const onStagePointerDown = (e) => {
            e.currentTarget.setPointerCapture?.(e.pointerId)
            dragRef.current = {
              x: e.clientX,
              y: e.clientY,
              yaw: Number(value.yaw ?? 0),
              pitch: Number(value.pitch ?? 0),
              moved: false,
            }
          }
          const onStagePointerMove = (e) => {
            const d = dragRef.current
            if (!d) return
            const dx = e.clientX - d.x
            const dy = e.clientY - d.y
            if (Math.hypot(dx, dy) > 4) d.moved = true
            if (!d.moved) return
            const nextYaw = Math.max(-0.9, Math.min(0.9, Number((d.yaw + dx / 180).toFixed(3))))
            const nextPitch = Math.max(-0.6, Math.min(0.6, Number((d.pitch - dy / 220).toFixed(3))))
            patch({ yaw: nextYaw, pitch: nextPitch })
          }
          const onStagePointerUp = (e) => {
            const d = dragRef.current
            dragRef.current = null
            e.currentTarget.releasePointerCapture?.(e.pointerId)
            if (d && !d.moved && botRef.current) {
              try { botRef.current.poke() } catch (_err) { /* ignore */ }
            }
          }

          const applyCustomJson = () => {
            const raw = String(jsonText || '').trim()
            if (raw === '') {
              setJsonErr('')
              patch({ customJson: '' })
              return
            }
            try {
              const parsed = JSON.parse(raw)
              if (engine && typeof engine.validateAvatar === 'function') {
                const res = engine.validateAvatar(parsed)
                if (!res.ok) {
                  setJsonErr(interpolate(t('avatar.customJsonInvalid'), { msg: (res.errors || []).join('; ') }))
                  return
                }
                setJsonErr('')
                patch({ customJson: JSON.stringify(res.value) })
                return
              }
              if (parsed.version !== 1 || !parsed.body || !parsed.body.path || !parsed.eyes) {
                setJsonErr(interpolate(t('avatar.customJsonInvalid'), { msg: 'version:1 + body.path + eyes required' }))
                return
              }
              setJsonErr('')
              patch({ customJson: JSON.stringify(parsed) })
            } catch (err) {
              setJsonErr(interpolate(t('avatar.customJsonInvalid'), { msg: err && err.message ? err.message : String(err) }))
            }
          }

          const allAvatars = (engine && engine.ALL_AVATARS) || []
          const palettes = (engine && engine.PALETTES) || COLORS.map(c => ({ id: c, name: c, base: c, eye: '#141622' }))
          const activeMaterial = resolveClientMaterial(value)

          return h('div', { className: 'bm-avatar-box' },
            h('div', { className: 'bm-avatar-head' },
              h('span', { className: 'bm-model-title' }, t('form.avatar')),
              isCreate
                ? h('div', { className: 'bm-seg' },
                  h('button', {
                    type: 'button', 'data-active': !useCustom,
                    onClick: () => props.onModeChange && props.onModeChange(false),
                  }, t('avatar.modeRandom')),
                  h('button', {
                    type: 'button', 'data-active': useCustom,
                    onClick: () => props.onModeChange && props.onModeChange(true),
                  }, t('avatar.modeCustom')))
                : null),
            !useCustom
              ? h('div', { className: 'bm-model-hint' }, t('avatar.randomHint'))
              : !engine
                ? h('div', { className: 'bm-model-hint' }, status === 'error' ? 'Avatar engine unavailable' : t('avatar.loading'))
                : h(React.Fragment, null,
                  h('div', { className: 'bm-avatar-stage-wrap' },
                    h('div', {
                      ref: stageRef,
                      className: 'bm-avatar-stage',
                      onPointerDown: onStagePointerDown,
                      onPointerMove: onStagePointerMove,
                      onPointerUp: onStagePointerUp,
                      onPointerCancel: onStagePointerUp,
                    }),
                    h('div', { className: 'bm-avatar-stage-side' },
                      h('div', { className: 'bm-model-hint' }, t('avatar.dragHint')),
                      value.customJson
                        ? h('div', { className: 'bm-model-now' }, t('avatar.customJsonApplied'))
                        : null,
                      h('div', { className: 'bm-avatar-stage-btns' },
                        h('button', {
                          type: 'button', className: 'bm-btn small',
                          onClick: () => { if (botRef.current) botRef.current.poke() },
                        }, t('avatar.poke')),
                        h('button', {
                          type: 'button', className: 'bm-btn small',
                          onClick: () => {
                            const next = pickRandomClientAvatar(engine, value.avatarId)
                            props.onChange && props.onChange(next)
                          },
                        }, t('avatar.randomize')),
                        (Number(value.yaw || 0) !== 0 || Number(value.pitch || 0) !== 0)
                          ? h('button', {
                            type: 'button', className: 'bm-btn small',
                            onClick: () => patch({ yaw: 0, pitch: 0 }),
                          }, t('avatar.resetView'))
                          : null),
                      h('div', { className: 'bm-avatar-toggles' },
                        h('div', { className: 'bm-seg' },
                          h('button', {
                            type: 'button', 'data-active': activeMaterial === 'clay',
                            onClick: () => patch({ material: 'clay', clay: true }),
                          }, t('avatar.materialClay')),
                          h('button', {
                            type: 'button', 'data-active': activeMaterial === 'plush',
                            onClick: () => patch({ material: 'plush', clay: true }),
                          }, t('avatar.materialPlush')),
                          h('button', {
                            type: 'button', 'data-active': activeMaterial === 'flat',
                            onClick: () => patch({ material: 'flat', clay: false }),
                          }, t('avatar.materialFlat'))),
                        h('label', { className: 'bm-avatar-depth' },
                          h('span', null, `${t('avatar.depth')} ${Math.round(Number(value.depth ?? 6))}`),
                          h('input', {
                            type: 'range', min: 0, max: 14, step: 1,
                            value: Number(value.depth ?? 6),
                            onChange: (e) => patch({ depth: Number(e.target.value) }),
                          }))))),
                  h('div', { className: 'bm-label' }, t('avatar.gallery'),
                    h('div', { className: 'bm-avatar-grid' }, allAvatars.map(item => {
                      const thumbSvg = renderAvatarSvgCached(engine, {
                        ...value,
                        avatarId: item.id,
                        customJson: '',
                        material: activeMaterial,
                        clay: activeMaterial !== 'flat',
                        yaw: 0,
                        pitch: 0,
                        orbit: false,
                        badge: false,
                      }, 38)
                      const active = !value.customJson && value.avatarId === item.id
                      return h('button', {
                        key: item.id,
                        type: 'button',
                        className: 'bm-avatar-item',
                        'data-active': active,
                        title: item.name,
                        onClick: () => patch({ avatarId: item.id, customJson: '' }),
                      },
                        h('span', { className: 'bm-avatar-item-thumb', dangerouslySetInnerHTML: { __html: thumbSvg } }),
                        h('span', { className: 'bm-avatar-item-name' }, item.name))
                    }))),
                  h('div', { className: 'bm-label' }, t('avatar.bodyColor'),
                    h('div', { className: 'bm-avatar-color-row' },
                      palettes.map(pal => h('button', {
                        key: pal.id,
                        type: 'button',
                        className: 'bm-swatch',
                        title: `${pal.name} (${pal.base})`,
                        style: { background: pal.base },
                        'data-active': String(value.color || '').toLowerCase() === String(pal.base).toLowerCase(),
                        onClick: () => patch({ color: pal.base, eyeColor: pal.eye || value.eyeColor }),
                      })),
                      h('input', {
                        type: 'color',
                        className: 'bm-avatar-color-picker',
                        value: /^#[0-9a-f]{6}$/i.test(value.color || '') ? value.color : '#ff8a1f',
                        title: t('avatar.bodyColor'),
                        onChange: (e) => patch({ color: e.target.value }),
                      }))),
                  h('div', { className: 'bm-label' }, t('avatar.eyeColor'),
                    h('div', { className: 'bm-avatar-color-row' },
                      AVATAR_EYE_SWATCHES.map(hex => h('button', {
                        key: hex,
                        type: 'button',
                        className: 'bm-swatch',
                        title: hex,
                        style: { background: hex },
                        'data-active': String(value.eyeColor || '').toLowerCase() === hex,
                        onClick: () => patch({ eyeColor: hex }),
                      })),
                      h('input', {
                        type: 'color',
                        className: 'bm-avatar-color-picker',
                        value: /^#[0-9a-f]{6}$/i.test(value.eyeColor || '') ? value.eyeColor : '#1b1b1b',
                        title: t('avatar.eyeColor'),
                        onChange: (e) => patch({ eyeColor: e.target.value }),
                      }))),
                  h('div', { className: 'bm-avatar-toggles' },
                    h('label', { className: 'bm-avatar-toggle' },
                      h('input', {
                        type: 'checkbox', checked: value.followPointer !== false,
                        onChange: (e) => patch({ followPointer: e.target.checked }),
                      }), t('avatar.follow')),
                    h('label', { className: 'bm-avatar-toggle' },
                      h('input', {
                        type: 'checkbox', checked: Boolean(value.orbit),
                        onChange: (e) => patch({ orbit: e.target.checked }),
                      }), t('avatar.orbit')),
                    h('label', { className: 'bm-avatar-toggle' },
                      h('input', {
                        type: 'checkbox', checked: Boolean(value.badge),
                        onChange: (e) => patch({ badge: e.target.checked }),
                      }), t('avatar.badge'))),
                  h('div', { className: 'bm-avatar-json-box' },
                    h('div', { className: 'bm-avatar-stage-btns' },
                      h('button', {
                        type: 'button', className: 'bm-btn small',
                        onClick: () => setJsonOpen(v => !v),
                      }, t('avatar.customJsonToggle')),
                      value.customJson
                        ? h('button', {
                          type: 'button', className: 'bm-btn small',
                          onClick: () => { setJsonText(''); setJsonErr(''); patch({ customJson: '' }) },
                        }, t('avatar.customJsonClear'))
                        : null),
                    jsonOpen
                      ? h(React.Fragment, null,
                        h('div', { className: 'bm-model-hint' }, t('avatar.customJsonHint')),
                        h('textarea', {
                          className: 'bm-area',
                          rows: 4,
                          value: jsonText,
                          placeholder: '{"version":1,"id":"custom","name":"Custom","body":{"path":"M...Z"},"eyes":{"x":50,"y":48,"spacing":18,"scale":1.1}}',
                          onChange: (e) => { setJsonText(e.target.value); setJsonErr('') },
                        }),
                        jsonErr ? h('div', { className: 'bm-error' }, jsonErr) : null,
                        h('div', { className: 'bm-avatar-stage-btns' },
                          h('button', { type: 'button', className: 'bm-btn small primary', onClick: applyCustomJson }, t('avatar.customJsonApply'))))
                      : null)))
        }

