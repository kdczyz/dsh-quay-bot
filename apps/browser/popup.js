const RELAYS = [
  'https://quaybot.cc.cd',
  'https://quay.us.ci',
  'https://quay.bot.cd',
  'https://quay.new.tg',
  'https://quay.ccwu.cc',
  'https://quay.kz.ci',
  'https://quay.xyz.ci',
  'https://quay.pc.ci',
  'https://quay.nl0.net',
]

let bestUrl = RELAYS[0]
const listEl = document.getElementById('list')
const summaryEl = document.getElementById('summary')
const probeBtn = document.getElementById('probeBtn')
const openBtn = document.getElementById('openBtn')

function render(results) {
  listEl.innerHTML = ''
  for (const r of results) {
    const row = document.createElement('div')
    row.className = 'row'
    const host = document.createElement('span')
    host.textContent = new URL(r.url).host
    const status = document.createElement('span')
    if (r.state === 'ok') {
      status.className = 'ok'
      status.textContent = `${r.rttMs} ms`
    } else if (r.state === 'bad') {
      status.className = 'bad'
      status.textContent = r.reason || '不可达'
    } else {
      status.className = 'pending'
      status.textContent = '探测中…'
    }
    row.appendChild(host)
    row.appendChild(status)
    row.style.cursor = 'pointer'
    row.addEventListener('click', () => {
      chrome.tabs.create({ url: `${r.url}/auth` })
    })
    listEl.appendChild(row)
  }
}

async function probeOne(url) {
  const t0 = performance.now()
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), 3500)
  try {
    const res = await fetch(`${url}/healthz`, { cache: 'no-store', signal: ctrl.signal })
    if (!res.ok) return { url, state: 'bad', reason: `HTTP ${res.status}` }
    return { url, state: 'ok', rttMs: Math.round(performance.now() - t0) }
  } catch {
    return { url, state: 'bad', reason: '不可达' }
  } finally {
    clearTimeout(timer)
  }
}

async function probeAll() {
  probeBtn.disabled = true
  render(RELAYS.map((url) => ({ url, state: 'pending' })))
  summaryEl.textContent = '正在并发探测 9 个中继域名…'
  const results = await Promise.all(RELAYS.map(probeOne))
  const okList = results.filter((r) => r.state === 'ok').sort((a, b) => a.rttMs - b.rttMs)
  if (okList.length > 0) {
    bestUrl = okList[0].url
    chrome.storage.local.set({ bestRelayUrl: bestUrl, lastProbeAt: Date.now() })
    summaryEl.textContent = `最优节点：${new URL(bestUrl).host}（${okList[0].rttMs} ms），共 ${okList.length}/${RELAYS.length} 可达`
  } else {
    summaryEl.textContent = '当前网络下 9 个域名均不可达，请检查代理或网络'
  }
  render(results)
  probeBtn.disabled = false
}

probeBtn.addEventListener('click', probeAll)
openBtn.addEventListener('click', () => {
  chrome.tabs.create({ url: `${bestUrl}/auth` })
})

chrome.storage.local.get(['bestRelayUrl'], (data) => {
  if (data && data.bestRelayUrl) bestUrl = data.bestRelayUrl
  void probeAll()
})
