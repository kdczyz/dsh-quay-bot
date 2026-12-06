/**
 * Vault tools for Bot mode.
 *
 * Three tools only, and none of them can return a stored secret:
 *   vault_card_create — mints a one-shot card the App renders as a form
 *   vault_fill        — asks the vault process to type the stored secret
 *   vault_status      — "does this origin have an entry, and for which user"
 *
 * The card travels to the App as a short marker (`[vault-card:vc_xxx]`) that the
 * model copies verbatim; the App fetches the card definition from the gateway,
 * so the origin, title and RSA public key never pass through the model.
 */
import { cardMarker, CARD_MARKER_RE, vault } from './vault-client.js'

const ORIGIN_HINT = 'Exact origin of the screen you are looking at right now. For a web page use the '
  + 'full login URL (https://host/path). For a desktop/Android window use window://<window title> or '
  + 'app://<package>/<activity>. Never invent one: read it from the page or window you actually control.'

export function buildVaultTools(resolveCallerBot) {
  const tools = []

  tools.push({
    name: 'vault_card_create',
    description: 'Send the user a password-card form so they can store a login in the encrypted vault shared by ALL bots. '
      + 'Call vault_status first and use this only when it returns present=false. '
      + 'The user types only the account and the password; everything else (origin, title) comes from here. '
      + 'After calling, you MUST copy the `marker` value from the result into your reply verbatim — the App '
      + 'turns that marker into the form. Never ask the user to type a password into the chat.',
    parameters: {
      type: 'object',
      properties: {
        origin: { type: 'string', description: ORIGIN_HINT },
        originKind: { type: 'string', enum: ['web', 'app'], description: 'web for browser pages, app for native windows.' },
        title: { type: 'string', description: 'Short human label, e.g. "GitHub 登录".' },
        usernamePrefill: { type: 'string', description: 'Account to prefill when you already know it, otherwise omit.' },
      },
      required: ['origin'],
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: String(value) }] },
    async execute(args, exec) {
      const caller = await resolveCallerBot(exec)
      if (!caller) return JSON.stringify({ ok: false, error: 'This Session is not a Bot.' })
      if (caller.takeoverAllowed === false) {
        return JSON.stringify({
          ok: false,
          code: 'vault_card_not_allowed_unattended',
          fallback: 'report_needs_attention',
          error: '定时/后台/网页应用任务不能弹出交互式密码卡，请在结果中回报「需要你处理」（例如需要预先在密码箱保存该站点凭据）。',
        })
      }
      const origin = String(args.origin || '').trim()
      if (origin === '') return JSON.stringify({ ok: false, error: 'origin is required' })
      const res = await vault.createCard({
        origin,
        originKind: args.originKind === 'app' ? 'app' : 'web',
        title: typeof args.title === 'string' && args.title.trim() !== '' ? args.title.trim() : origin,
        usernamePrefill: typeof args.usernamePrefill === 'string' ? args.usernamePrefill.trim() : '',
        botId: caller.bot?.id || '',
        roomId: caller.roomId || '',
      })
      if (!res.ok) return JSON.stringify({ ok: false, error: res.error || 'vault_unavailable' })
      // The public key stays on the gateway; the model only needs the id.
      return JSON.stringify({
        ok: true,
        cardId: res.cardId,
        marker: cardMarker(res.cardId),
        origin: res.origin,
        expiresInSeconds: Math.max(0, Math.round((res.expiresAt - Date.now()) / 1000)),
        instruction: 'Copy marker into your reply verbatim, as its own line. The user fills the form on their device; '
          + 'the password never enters this chat.',
      })
    },
  })

  tools.push({
    name: 'vault_fill',
    description: 'Type the shared-vault password into the CURRENT bot virtual screen. Every bot can use every stored entry; there is no per-bot vault. '
      + 'Before calling, focus the PASSWORD input with a click (do not use type_text for the password). '
      + 'Set pressEnter=false for multi-step forms; otherwise it defaults to true. '
      + 'On ok=true continue the original task immediately. Returns only status/fingerprint, never the password.',
    parameters: {
      type: 'object',
      properties: {
        origin: { type: 'string', description: ORIGIN_HINT },
        pressEnter: { type: 'boolean', description: 'Submit after typing (default true).' },
      },
      required: ['origin'],
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: String(value) }] },
    async execute(args, exec) {
      const caller = await resolveCallerBot(exec)
      if (!caller) return JSON.stringify({ ok: false, error: 'This Session is not a Bot.' })
      const origin = String(args.origin || '').trim()
      if (origin === '') return JSON.stringify({ ok: false, error: 'origin is required' })
      const res = await vault.fill({
        origin,
        botId: caller.bot?.id || '',
        actor: 'bot',
        pressEnter: args.pressEnter !== false,
      })
      if (!res.ok) {
        const code = res.error || 'fill_failed'
        const hint = code === 'no_entry'
          ? (caller.takeoverAllowed === false
            ? 'No shared-vault entry matches this exact origin. Because this is an unattended/non-chat task, stop and report that the user needs to save credentials for this origin.'
            : 'No shared-vault entry matches this exact origin. Check the current login URL; offer vault_card_create only after confirming the user wants to save it.')
          : code === 'inject_rejected'
            ? (caller.takeoverAllowed === false
              ? 'The screen rejected secret_type (possibly human is in control or screen unavailable). Do not request takeover in unattended/non-chat tasks; report that user attention is needed.'
              : 'The screen rejected secret_type. Ensure this bot virtual screen is running, click the password field, then retry once; if it still fails, ask the user to take over.')
            : code === 'botscreen_unreachable'
              ? 'The bot virtual screen is unavailable. Start it and retry once; do not ask for the password in chat.'
              : 'Inspect the included detail, fix focus/screen state, and never ask the user to paste the password here.'
        return JSON.stringify({ ok: false, error: code, status: res.status || 0, detail: res.detail || '', hint })
      }
      return JSON.stringify({ ok: true, entryId: res.entryId, fingerprint: res.fingerprint, typed: true, scope: 'all_bots' })
    },
  })

  tools.push({
    name: 'vault_status',
    description: 'Check the vault shared by ALL bots for an exact origin and return only whether it exists plus the account name. '
      + 'Use the full current login URL, not just the hostname. Never returns the password; call this before creating another card.',
    parameters: {
      type: 'object',
      properties: {
        origin: { type: 'string', description: ORIGIN_HINT },
      },
      required: ['origin'],
      additionalProperties: false,
    },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: String(value) }] },
    async execute(args) {
      const origin = String(args.origin || '').trim()
      if (origin === '') return JSON.stringify({ ok: false, error: 'origin is required' })
      const res = await vault.status(origin)
      if (!res.ok) return JSON.stringify({ ok: false, error: res.error || 'vault_unavailable' })
      return JSON.stringify({ ok: true, present: Boolean(res.present), username: res.username || '', scope: 'all_bots' })
    },
  })

  return tools
}

export { CARD_MARKER_RE }