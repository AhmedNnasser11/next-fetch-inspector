// Dashboard access token.
//
// The dashboard data is only served to requests that carry this token in an
// `Authorization: Bearer …` header. There is no cookie: a cookie would be sent
// automatically by *any* script running on your app's origin (localhost:3000),
// including client-side packages. The token is printed only in your terminal,
// travels in the link's #fragment (never sent to the server or logged), and the
// dashboard keeps it in that tab's sessionStorage, which other tabs can't read.
// It is saved in .next/cache so the link survives restarts.

const STATE_KEY = Symbol.for('next-fetch-inspector.auth')

function getFs() {
  try {
    return globalThis.process?.getBuiltinModule?.('node:fs') || null
  } catch {
    return null
  }
}

function tokenFile() {
  const cwd = globalThis.process?.cwd?.()
  return cwd ? `${cwd}/.next/cache/next-fetch-inspector/token` : null
}

function randomToken() {
  const bytes = new Uint8Array(24)
  globalThis.crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** @returns {string} */
export function getDashboardToken() {
  const g = /** @type {any} */ (globalThis)
  if (g[STATE_KEY]) return g[STATE_KEY]
  let token = globalThis.process?.env?.NEXT_FETCH_INSPECTOR_TOKEN || ''
  if (token && token.length < 32) {
    console.warn('[next-fetch-inspector] NEXT_FETCH_INSPECTOR_TOKEN must be at least 32 characters; using a generated token instead.')
    token = ''
  }
  const fs = getFs()
  const file = tokenFile()
  if (!token && fs && file) {
    try {
      const saved = fs.readFileSync(file, 'utf8').trim()
      if (/^[a-f0-9]{48}$/.test(saved)) token = saved
    } catch {}
  }
  if (!token) {
    token = randomToken()
    if (fs && file) {
      try {
        fs.mkdirSync(file.slice(0, file.lastIndexOf('/')), { recursive: true })
        fs.writeFileSync(file, token, { mode: 0o600 })
      } catch {}
    }
  }
  g[STATE_KEY] = token
  return token
}

/** Compares two strings without leaking where they differ through timing. */
export function safeEqual(a, b) {
  a = String(a)
  b = String(b)
  if (!a || a.length !== b.length) return false // the length isn't secret
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** Reads `Authorization: Bearer <token>`. */
export function bearerToken(request) {
  const h = request.headers.get('authorization') || ''
  const m = h.match(/^Bearer\s+(\S+)$/i)
  return m ? m[1] : ''
}

/** True for localhost names and loopback IPs (with or without a port). */
export function isLoopbackHost(host) {
  const h = String(host || '').toLowerCase().replace(/:\d+$/, '')
  return h === 'localhost' || h.endsWith('.localhost') || h === '[::1]' || /^127(\.\d{1,3}){3}$/.test(h)
}
