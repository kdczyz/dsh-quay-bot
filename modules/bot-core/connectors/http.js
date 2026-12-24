const TIMEOUT_MS = 15_000

export async function requestJson(url, { method = 'GET', headers = {}, body, fetchImpl = fetch } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  try {
    const res = await fetchImpl(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    })
    const text = await res.text()
    let data = null
    try { data = text ? JSON.parse(text) : null } catch { data = { raw: text.slice(0, 2000) } }
    if (!res.ok) {
      const detail = data?.errors?.[0]?.message || data?.message || data?.error || text.slice(0, 240)
      throw new Error(`${res.status} ${detail}`)
    }
    return data
  } finally {
    clearTimeout(timer)
  }
}
