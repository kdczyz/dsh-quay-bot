/**
 * Minimal IMAP/SMTP client for the Email connector. No third-party mail SDK.
 */
import net from 'node:net'
import tls from 'node:tls'

const TIMEOUT_MS = 15_000

const withTimeout = (socket, label) => {
  socket.setTimeout(TIMEOUT_MS)
  socket.on('timeout', () => {
    socket.destroy(new Error(`${label} timed out`))
  })
}

const readUntil = (socket, predicate) => new Promise((resolve, reject) => {
  let buf = ''
  const onData = (chunk) => {
    buf += chunk.toString('utf8')
    if (predicate(buf)) {
      cleanup()
      resolve(buf)
    }
  }
  const onError = (error) => {
    cleanup()
    reject(error)
  }
  const onClose = () => {
    cleanup()
    reject(new Error('connection closed'))
  }
  const cleanup = () => {
    socket.off('data', onData)
    socket.off('error', onError)
    socket.off('close', onClose)
  }
  socket.on('data', onData)
  socket.on('error', onError)
  socket.on('close', onClose)
})

const connectTcp = (host, port, secure) => new Promise((resolve, reject) => {
  const socket = secure
    ? tls.connect({ host, port, servername: host }, () => resolve(socket))
    : net.connect({ host, port }, () => resolve(socket))
  socket.once('error', reject)
  withTimeout(socket, `${host}:${port}`)
})

const sendLine = (socket, line) => {
  socket.write(`${line}\r\n`)
}

const smtpExpect = async (socket, codes) => {
  const text = await readUntil(socket, buf => /^\d{3} /m.test(buf.split('\n').filter(Boolean).at(-1) || ''))
  const last = text.trim().split(/\r?\n/).at(-1) || ''
  const code = Number(last.slice(0, 3))
  if (!codes.includes(code)) throw new Error(`SMTP ${code}: ${last.slice(4)}`)
  return text
}

const encodeAuth = (value) => Buffer.from(String(value), 'utf8').toString('base64')

export async function smtpSend(config, message) {
  const host = String(config.smtpHost || '').trim()
  const port = Number(config.smtpPort || 465)
  const secure = port === 465
  if (!host) throw new Error('SMTP host is required.')
  let socket = await connectTcp(host, port, secure)
  try {
    await smtpExpect(socket, [220])
    sendLine(socket, 'EHLO quay-bot')
    await smtpExpect(socket, [250])
    if (!secure) {
      sendLine(socket, 'STARTTLS')
      await smtpExpect(socket, [220])
      socket = await new Promise((resolve, reject) => {
        const upgraded = tls.connect({ socket, servername: host }, () => resolve(upgraded))
        upgraded.once('error', reject)
        withTimeout(upgraded, `${host}:${port}`)
      })
      sendLine(socket, 'EHLO quay-bot')
      await smtpExpect(socket, [250])
    }
    sendLine(socket, 'AUTH LOGIN')
    await smtpExpect(socket, [334])
    sendLine(socket, encodeAuth(config.username))
    await smtpExpect(socket, [334])
    sendLine(socket, encodeAuth(config.password))
    await smtpExpect(socket, [235])
    const from = String(message.from || config.from || config.username).trim()
    const to = String(message.to || '').trim()
    if (!to) throw new Error('Recipient is required.')
    sendLine(socket, `MAIL FROM:<${from}>`)
    await smtpExpect(socket, [250])
    sendLine(socket, `RCPT TO:<${to}>`)
    await smtpExpect(socket, [250, 251])
    sendLine(socket, 'DATA')
    await smtpExpect(socket, [354])
    const subject = String(message.subject || '').replace(/\r?\n/g, ' ')
    const body = String(message.body || '').replace(/\r?\n/g, '\r\n')
    socket.write(`From: ${from}\r\nTo: ${to}\r\nSubject: ${subject}\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${body}\r\n.\r\n`)
    await smtpExpect(socket, [250])
    sendLine(socket, 'QUIT')
    return { ok: true, from, to, subject }
  } finally {
    socket.end()
  }
}

const imapCommand = async (socket, tag, command) => {
  sendLine(socket, `${tag} ${command}`)
  const text = await readUntil(socket, buf => new RegExp(`^${tag} (OK|NO|BAD)`, 'm').test(buf))
  if (!new RegExp(`^${tag} OK`, 'm').test(text)) {
    const line = text.trim().split(/\r?\n/).find(item => item.startsWith(`${tag} `)) || text.trim()
    throw new Error(`IMAP ${line}`)
  }
  return text
}

const parseHeaders = (raw) => {
  const header = String(raw || '').split(/\r?\n\r?\n/)[0] || ''
  const pick = (name) => {
    const match = new RegExp(`^${name}:\\s*(.*)$`, 'im').exec(header)
    return match ? match[1].trim() : ''
  }
  return { from: pick('From'), subject: pick('Subject'), date: pick('Date') }
}

async function withImap(config, fn) {
  const host = String(config.imapHost || '').trim()
  const port = Number(config.imapPort || 993)
  if (!host) throw new Error('IMAP host is required.')
  const socket = await connectTcp(host, port, true)
  try {
    await readUntil(socket, buf => buf.includes('\n'))
    await imapCommand(socket, 'A1', `LOGIN ${JSON.stringify(config.username)} ${JSON.stringify(config.password)}`)
    await imapCommand(socket, 'A2', 'SELECT INBOX')
    return await fn(socket)
  } finally {
    try { await imapCommand(socket, 'A9', 'LOGOUT') } catch { /* ignore */ }
    socket.end()
  }
}

export async function imapInbox(config, { limit = 10, unseenOnly = false } = {}) {
  return withImap(config, async (socket) => {
    const search = await imapCommand(socket, 'A3', unseenOnly ? 'UID SEARCH UNSEEN' : 'UID SEARCH ALL')
    const line = search.split(/\r?\n/).find(item => item.startsWith('* SEARCH')) || '* SEARCH'
    const uids = line.replace('* SEARCH', '').trim().split(/\s+/).filter(Boolean)
    const selected = uids.slice(-Math.max(1, Math.min(30, Number(limit) || 10))).reverse()
    const messages = []
    let n = 4
    for (const uid of selected) {
      const tag = `A${n++}`
      const raw = await imapCommand(socket, tag, `UID FETCH ${uid} (FLAGS BODY.PEEK[HEADER.FIELDS (FROM SUBJECT DATE)])`)
      messages.push({ uid, ...parseHeaders(raw) })
    }
    return { ok: true, count: messages.length, messages }
  })
}

export async function imapRead(config, uid) {
  const id = String(uid || '').trim()
  if (!id) throw new Error('Message uid is required.')
  return withImap(config, async (socket) => {
    const raw = await imapCommand(socket, 'A3', `UID FETCH ${id} (BODY.PEEK[])`)
    const headers = parseHeaders(raw)
    const bodyMatch = raw.split(/\r?\n\r?\n/).slice(1).join('\n\n')
    return { ok: true, uid: id, ...headers, body: bodyMatch.slice(0, 20_000) }
  })
}

export async function verifyEmail(config) {
  await imapInbox(config, { limit: 1 })
  return { ok: true, account: config.username }
}
