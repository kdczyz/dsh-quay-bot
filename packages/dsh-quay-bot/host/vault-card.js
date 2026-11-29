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
    description: 'Send the user a password-card form so they can store a login in the encrypted vault. '
      + 'Use when the user asks you to remember a password, or when you hit a login page you cannot pass. '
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
    description: 'Ask the vault to type a stored account password into the window you are currently controlling '
      + '(focused input). Use when a login prompt appears and the user has already stored credentials for it. '
      + 'Returns only a status and a fingerprint — you never see the password and must not ask for it.',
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
        return JSON.stringify({
          ok: false,
          error: res.error || 'fill_failed',
          hint: res.error === 'no_entry'
            ? 'No stored credentials for this origin. Ask the user whether to store them (vault_card_create).'
            : 'Do not retry blindly and never ask the user to paste the password here.',
        })
      }
      return JSON.stringify({ ok: true, entryId: res.entryId, fingerprint: res.fingerprint, typed: true })
    },
  })

  tools.push({
    name: 'vault_status',
    description: 'Check whether the vault already holds credentials for an origin, and the stored account name. '
      + 'Never returns the password. Use before offering to store a login again.',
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
      return JSON.stringify({ ok: true, present: Boolean(res.present), username: res.username || '' })
    },
  })

  return tools
}

export { CARD_MARKER_RE }