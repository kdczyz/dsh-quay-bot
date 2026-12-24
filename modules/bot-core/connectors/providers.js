import { imapInbox, imapRead, smtpSend, verifyEmail } from './email.js'
import { requestJson } from './http.js'

const cfHeaders = (token) => ({
  Authorization: `Bearer ${token}`,
  'Content-Type': 'application/json',
})

const ghHeaders = (token) => ({
  Authorization: `Bearer ${token}`,
  Accept: 'application/vnd.github+json',
  'User-Agent': 'dsh-quay-bot',
  'X-GitHub-Api-Version': '2022-11-28',
})

export async function verifyConnector(connectorId, config, fetchImpl = fetch) {
  if (connectorId === 'email') return verifyEmail(config)
  if (connectorId === 'cloudflare') {
    const data = await requestJson('https://api.cloudflare.com/client/v4/user/tokens/verify', {
      headers: cfHeaders(config.apiToken),
      fetchImpl,
    })
    if (data?.success === false) throw new Error(data?.errors?.[0]?.message || 'Cloudflare token rejected')
    return { ok: true, status: data?.result?.status || 'active' }
  }
  if (connectorId === 'github') {
    const me = await requestJson('https://api.github.com/user', { headers: ghHeaders(config.token), fetchImpl })
    return { ok: true, login: me.login }
  }
  if (connectorId === 'slack') {
    const data = await requestJson('https://slack.com/api/auth.test', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.botToken}`, 'Content-Type': 'application/json' },
      fetchImpl,
    })
    if (data?.ok === false) throw new Error(data.error || 'Slack token rejected')
    return { ok: true, team: data.team, user: data.user }
  }
  throw new Error(`Unknown connector "${connectorId}".`)
}

export async function runConnectorAction(connectorId, action, params, config, fetchImpl = fetch) {
  const p = params && typeof params === 'object' ? params : {}
  if (connectorId === 'email') {
    if (action === 'inbox') return imapInbox(config, { limit: p.limit, unseenOnly: p.unseenOnly === true })
    if (action === 'read') return imapRead(config, p.uid)
    if (action === 'send') return smtpSend(config, p)
    throw new Error(`Unknown email action "${action}".`)
  }
  if (connectorId === 'cloudflare') {
    const headers = cfHeaders(config.apiToken)
    if (action === 'verify') return verifyConnector('cloudflare', config, fetchImpl)
    if (action === 'zones') {
      const data = await requestJson('https://api.cloudflare.com/client/v4/zones?per_page=50', { headers, fetchImpl })
      return { ok: true, zones: (data.result || []).map(z => ({ id: z.id, name: z.name, status: z.status })) }
    }
    if (action === 'dns_list') {
      const zoneId = String(p.zoneId || '').trim()
      if (!zoneId) throw new Error('zoneId is required.')
      const data = await requestJson(`https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(zoneId)}/dns_records?per_page=100`, { headers, fetchImpl })
      return {
        ok: true,
        records: (data.result || []).map(r => ({ id: r.id, type: r.type, name: r.name, content: r.content, ttl: r.ttl, proxied: r.proxied })),
      }
    }
    if (action === 'dns_upsert') {
      const zoneId = String(p.zoneId || '').trim()
      if (!zoneId) throw new Error('zoneId is required.')
      const payload = {
        type: String(p.type || 'A').toUpperCase(),
        name: String(p.name || '').trim(),
        content: String(p.content || '').trim(),
        ttl: Number(p.ttl || 1),
        proxied: p.proxied === true,
      }
      if (!payload.name || !payload.content) throw new Error('name and content are required.')
      const recordId = String(p.recordId || '').trim()
      const url = recordId
        ? `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(zoneId)}/dns_records/${encodeURIComponent(recordId)}`
        : `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(zoneId)}/dns_records`
      const data = await requestJson(url, { method: recordId ? 'PUT' : 'POST', headers, body: payload, fetchImpl })
      return { ok: true, record: data.result }
    }
    if (action === 'dns_delete') {
      const zoneId = String(p.zoneId || '').trim()
      const recordId = String(p.recordId || '').trim()
      if (!zoneId || !recordId) throw new Error('zoneId and recordId are required.')
      await requestJson(`https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(zoneId)}/dns_records/${encodeURIComponent(recordId)}`, {
        method: 'DELETE', headers, fetchImpl,
      })
      return { ok: true, deleted: recordId }
    }
    if (action === 'purge') {
      const zoneId = String(p.zoneId || '').trim()
      if (!zoneId) throw new Error('zoneId is required.')
      await requestJson(`https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(zoneId)}/purge_cache`, {
        method: 'POST', headers, body: { purge_everything: true }, fetchImpl,
      })
      return { ok: true, purged: zoneId }
    }
    throw new Error(`Unknown Cloudflare action "${action}".`)
  }
  if (connectorId === 'github') {
    const headers = ghHeaders(config.token)
    if (action === 'me') return verifyConnector('github', config, fetchImpl)
    if (action === 'repos') {
      const repos = await requestJson('https://api.github.com/user/repos?per_page=30&sort=updated', { headers, fetchImpl })
      return { ok: true, repos: (Array.isArray(repos) ? repos : []).map(r => ({ fullName: r.full_name, private: r.private, url: r.html_url })) }
    }
    if (action === 'issues') {
      const repo = String(p.repo || '').trim()
      if (!repo) throw new Error('repo is required, e.g. owner/name.')
      const issues = await requestJson(`https://api.github.com/repos/${repo}/issues?per_page=20`, { headers, fetchImpl })
      return { ok: true, issues: (Array.isArray(issues) ? issues : []).map(i => ({ number: i.number, title: i.title, state: i.state, url: i.html_url })) }
    }
    throw new Error(`Unknown GitHub action "${action}".`)
  }
  if (connectorId === 'slack') {
    const headers = { Authorization: `Bearer ${config.botToken}`, 'Content-Type': 'application/json' }
    if (action === 'me') return verifyConnector('slack', config, fetchImpl)
    if (action === 'channels') {
      const data = await requestJson('https://slack.com/api/conversations.list?limit=50&types=public_channel,private_channel', {
        method: 'POST', headers, fetchImpl,
      })
      if (data?.ok === false) throw new Error(data.error || 'Slack conversations.list failed')
      return { ok: true, channels: (data.channels || []).map(c => ({ id: c.id, name: c.name })) }
    }
    if (action === 'post') {
      const channel = String(p.channel || '').trim()
      const text = String(p.text || '').trim()
      if (!channel || !text) throw new Error('channel and text are required.')
      const data = await requestJson('https://slack.com/api/chat.postMessage', {
        method: 'POST', headers, body: { channel, text }, fetchImpl,
      })
      if (data?.ok === false) throw new Error(data.error || 'Slack chat.postMessage failed')
      return { ok: true, channel, ts: data.ts }
    }
    throw new Error(`Unknown Slack action "${action}".`)
  }
  throw new Error(`Unknown connector "${connectorId}".`)
}
