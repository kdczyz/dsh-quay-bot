/**
 * Account-level connector catalog. Capabilities are shared by every Bot;
 * secrets stay in the connector store and never enter chat.
 */

export const CONNECTOR_CATALOG = [
  {
    id: 'email',
    name: 'Email',
    nameZh: '邮箱',
    summary: 'Read the inbox and send mail over IMAP/SMTP.',
    summaryZh: '通过 IMAP/SMTP 读收件箱、发邮件。',
    fields: [
      { key: 'imapHost', label: 'IMAP host', labelZh: 'IMAP 主机', placeholder: 'imap.gmail.com' },
      { key: 'imapPort', label: 'IMAP port', labelZh: 'IMAP 端口', placeholder: '993', optional: true },
      { key: 'smtpHost', label: 'SMTP host', labelZh: 'SMTP 主机', placeholder: 'smtp.gmail.com' },
      { key: 'smtpPort', label: 'SMTP port', labelZh: 'SMTP 端口', placeholder: '465', optional: true },
      { key: 'username', label: 'Username', labelZh: '账号', placeholder: 'you@example.com' },
      { key: 'password', label: 'App password', labelZh: '应用专用密码', secret: true },
      { key: 'from', label: 'From address', labelZh: '发件人', placeholder: 'you@example.com', optional: true },
    ],
    actions: ['inbox', 'read', 'send'],
    mutating: ['send'],
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    nameZh: 'Cloudflare',
    summary: 'Verify the API token, list zones, and manage DNS records.',
    summaryZh: '校验 API Token，列出站点并管理 DNS 记录。',
    fields: [
      { key: 'apiToken', label: 'API token', labelZh: 'API Token', secret: true },
      { key: 'accountId', label: 'Account ID', labelZh: 'Account ID', optional: true },
    ],
    actions: ['verify', 'zones', 'dns_list', 'dns_upsert', 'dns_delete', 'purge'],
    mutating: ['dns_upsert', 'dns_delete', 'purge'],
  },
  {
    id: 'github',
    name: 'GitHub',
    nameZh: 'GitHub',
    summary: 'Inspect the signed-in account, repositories, and issues.',
    summaryZh: '查看当前账号、仓库和 Issue。',
    fields: [
      { key: 'token', label: 'Personal access token', labelZh: '个人访问令牌', secret: true },
    ],
    actions: ['me', 'repos', 'issues'],
    mutating: [],
  },
  {
    id: 'slack',
    name: 'Slack',
    nameZh: 'Slack',
    summary: 'List channels and post messages with a bot token.',
    summaryZh: '用 Bot Token 列出频道并发送消息。',
    fields: [
      { key: 'botToken', label: 'Bot token', labelZh: 'Bot Token', secret: true, placeholder: 'xoxb-...' },
    ],
    actions: ['me', 'channels', 'post'],
    mutating: ['post'],
  },
]

export const connectorById = (id) => CONNECTOR_CATALOG.find(item => item.id === id)

export const isMutatingAction = (connectorId, action) => {
  const spec = connectorById(connectorId)
  return Boolean(spec && Array.isArray(spec.mutating) && spec.mutating.includes(action))
}
