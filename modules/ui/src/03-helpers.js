    function pickDict(lang) {
      const id = String(lang || '').toLowerCase()
      return id.startsWith('zh') ? DICT.zh : DICT.en
    }

    function interpolate(text, vars) {
      return String(text).replace(/\{(\w+)\}/g, (all, key) => (vars && key in vars ? String(vars[key]) : all))
    }

    function createStore(initial) {
      let value = initial
      const listeners = new Set()
      return {
        getSnapshot: () => value,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        set(next) {
          value = next
          for (const listener of [...listeners]) listener()
        },
      }
    }

    function readRoster() {
      try {
        const raw = window.localStorage.getItem(ROSTER_KEY)
        const parsed = raw ? JSON.parse(raw) : []
        if (!Array.isArray(parsed)) return []
        return parsed.filter(bot => bot && typeof bot.id === 'string' && typeof bot.name === 'string'
          && typeof bot.sessionId === 'string')
      } catch (_error) {
        return []
      }
    }

    function writeRoster(list) {
      try {
        window.localStorage.setItem(ROSTER_KEY, JSON.stringify(list))
      } catch (_error) {
        /* storage full or unavailable: the in-memory roster still works this session */
      }
    }

    function newId() {
      const cryptoObj = window.crypto
      if (cryptoObj && typeof cryptoObj.randomUUID === 'function') return cryptoObj.randomUUID()
      return `bot-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    }

    function initialOf(name) {
      const text = String(name || '').trim()
      return text === '' ? '?' : Array.from(text)[0].toUpperCase()
    }

    /* One catalog lookup shared by the Bot form, its detail page and the chat. */
    const EMPTY_MODEL = { provider: '', model: '', reasoningEffort: '' }

    function modelEntryOf(catalog, selection) {
      if (!catalog || !selection || !selection.provider || !selection.model) return undefined
      const group = (catalog.groups || []).find(item => item.id === selection.provider)
      return group ? (group.models || []).find(item => item.id === selection.model) : undefined
    }

    function effectiveModelOf(catalog, model) {
      if (model && model.provider && model.model) {
        return { provider: model.provider, model: model.model, ...(model.reasoningEffort ? { reasoningEffort: model.reasoningEffort } : {}) }
      }
      return catalog && catalog.default ? catalog.default : undefined
    }

    function modelLabelOf(catalog, selection) {
      if (!selection || !selection.provider || !selection.model) return ''
      const entry = modelEntryOf(catalog, selection)
      return entry ? entry.name : `${selection.provider}/${selection.model}`
    }

    function reasoningNameOf(catalog, selection) {
      if (!selection || !selection.reasoningEffort) return ''
      const entry = modelEntryOf(catalog, selection)
      const effort = entry && entry.reasoning ? entry.reasoning.efforts.find(item => item.id === selection.reasoningEffort) : undefined
      const raw = effort ? effort.name : selection.reasoningEffort
      if (/^[a-z][a-z0-9_-]*$/.test(raw)) return raw.charAt(0).toUpperCase() + raw.slice(1)
      return raw
    }

    function permissionPresetOf(approvalPolicy) {
      if (approvalPolicy === 'always') return 'danger-full-access'
      if (approvalPolicy === 'never') return 'read-only'
      return 'workspace-write'
    }

    function modelVisionOf(catalog, selection) {
      const entry = modelEntryOf(catalog, selection)
      return entry ? entry.vision : undefined
    }

    function describeModel(t, catalog, model, options = {}) {
      const selection = effectiveModelOf(catalog, model)
      if (!selection) return model && model.provider && model.model ? t('model.unknown') : t('model.default')
      if (options.optional && !catalog) return ''
      const label = modelLabelOf(catalog, selection)
      const source = model && model.provider && model.model ? t('model.custom') : t('model.default')
      const parts = [`${source} · ${selection.provider}/${selection.model}`]
      if (label && label !== selection.model) parts.push(label)
      const effort = reasoningNameOf(catalog, selection)
      if (effort) parts.push(effort)
      const vision = modelVisionOf(catalog, selection)
      if (vision === true) parts.push(t('form.visionYes'))
      else if (vision === false) parts.push(t('form.visionNo'))
      return parts.join(' · ')
    }

    function setupInChat(draft, team, lang, update = false) {
      const zh = String(lang || '').toLowerCase().startsWith('zh')
      const roster = team.length > 0 ? team.map(member => `- ${member.name}${member.role ? ` — ${member.role}` : ''}`).join('\n') : (zh ? '- （暂无其他 Bot）' : '- (no other Bots yet)')
      const audience = String(draft.audience || '').trim()
      const outputContract = String(draft.outputContract || '').trim()
      const escalation = String(draft.escalation || '').trim()
      const handoff = String(draft.handoff || '').trim()
      const sheetZh = [
        audience ? `服务对象：${audience}` : '',
        outputContract ? `完成标志：${outputContract}` : '',
        escalation ? `必须停下来问人：${escalation}` : '',
        handoff ? `队友交给你的活：${handoff}` : '',
      ].filter(Boolean)
      const sheetEn = [
        audience ? `Audience: ${audience}` : '',
        outputContract ? `A finished answer contains: ${outputContract}` : '',
        escalation ? `Stop and ask the user before: ${escalation}` : '',
        handoff ? `Teammates hand you: ${handoff}` : '',
      ].filter(Boolean)
      if (zh) {
        return `[Bot 初始化] 你是 ${draft.name}${draft.role ? `，职责：${draft.role}` : ''}。\n\n常驻指令：\n${draft.instructions || '（暂无）'}${sheetZh.length > 0 ? `\n\n工作边界：\n${sheetZh.map(line => `- ${line}`).join('\n')}` : ''}\n\n团队：\n${roster}\n\n请先做一件事：在**当前工作区**里建立你自己的设定文件（不存在才写，已存在就更新）：\n1. AGENTS.md：人格 + 职责 + 常驻指令 + 工作边界 + 团队规则\n2. SOUL.md：与 AGENTS.md 相同的人格内容\n3. TEAM.md：团队成员名单\n4. .dsh/skills/team/SKILL.md：说明用团队留言板与队友沟通（读留言、发留言）\n\n然后用一句短话介绍自己，等指令。${update ? '（这是一次档案更新，不要重复自我介绍。）' : ''}`
      }
      return `[Bot setup] You are ${draft.name}${draft.role ? `, role: ${draft.role}` : ''}.\n\nStanding instructions:\n${draft.instructions || '(none)'}${sheetEn.length > 0 ? `\n\nWorking boundaries:\n${sheetEn.map(line => `- ${line}`).join('\n')}` : ''}\n\nTeam:\n${roster}\n\nFirst, write your own setup files in **this workspace** (create them if missing, update them if present):\n1. AGENTS.md: persona + role + standing instructions + working boundaries + team rules\n2. SOUL.md: the same persona\n3. TEAM.md: the team roster\n4. .dsh/skills/team/SKILL.md: how to talk to teammates on the team board\n\nThen introduce yourself in one short sentence and wait.${update ? ' (This is a profile update; skip the introduction.)' : ''}`
    }

    function kickoff(name, lang) {
      const zh = String(lang || '').toLowerCase().startsWith('zh')
      return zh
        ? `[Bot 初始化] 你是 ${name}。你的职责、常驻指令和团队规则都写在当前工作区的 AGENTS.md 与 .dsh/skills/team/SKILL.md 里。先用一句短话介绍自己，然后等指令。`
        : `[Bot setup] You are ${name}. Your role, standing instructions and the team rules are in AGENTS.md and .dsh/skills/team/SKILL.md in this workspace. Introduce yourself in one short sentence, then wait.`
    }

    function profileUpdate(name, role, instructions, lang) {
      const zh = String(lang || '').toLowerCase().startsWith('zh')
      return zh
        ? `[你的档案已更新] 你现在是 ${name}。AGENTS.md 已写成最新版本，从现在起按它工作；如果这次改动对外有影响，用一句话说明。`
        : `[Your profile was updated] You are now ${name}. AGENTS.md holds the latest version; work from it from now on. If the change matters to the user, say so in one line.`
    }

