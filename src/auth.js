// Dashboard access token.
//
// `next dev` listens on every network interface, and Next.js forwards the
// client's Host / X-Forwarded-For headers unchanged, so "is this request from
// localhost?" can't be answered safely inside a Route Handler. Instead the
// dashboard needs a random token that is only ever printed in your terminal
// (like Jupyter). It is kept in .next/cache so the link survives restarts.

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

export function cookieName(request) {
  // Cookies are shared between ports on localhost, so scope the name by port.
  let port = ''
  try {
    port = new URL(request.url).port
  } catch {}
  return `nfi_token_${port || 'default'}`
}

export function readCookie(request, name) {
  const header = request.headers.get('cookie') || ''
  for (const part of header.split(';')) {
    const i = part.indexOf('=')
    if (i !== -1 && part.slice(0, i).trim() === name) {
      try {
        return decodeURIComponent(part.slice(i + 1).trim())
      } catch {
        return '' // malformed cookie: treat as missing instead of crashing the route
      }
    }
  }
  return ''
}
