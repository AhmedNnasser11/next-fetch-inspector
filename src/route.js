// Dashboard route handler. In your app:
//   app/fetch-inspector/route.ts
//     export { GET, POST } from 'next-fetch-inspector/route'
// (No `export const dynamic`: it's not needed — the handler reads the request —
//  and Next.js 16 rejects it when cacheComponents is on.)
import { bearerToken, getDashboardToken, isLoopbackHost, safeEqual } from './auth.js'
import { clearEntries, getEntries, getOptions, getVersion, isInstalled, isPaused, setPaused, VERSION } from './core.js'
import { toHar } from './format.js'
import { html } from './ui.js'

const csp = (nonce) =>
  `default-src 'none'; script-src ${nonce ? `'nonce-${nonce}'` : "'none'"}; style-src 'unsafe-inline'; connect-src 'self'; img-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`

const SECURITY_HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-origin',
  'cross-origin-opener-policy': 'same-origin',
  // No inline script may run unless it carries this response's nonce.
  'content-security-policy': csp(''),
}

function newNonce() {
  const b = new Uint8Array(16)
  globalThis.crypto.getRandomValues(b)
  return btoa(String.fromCharCode(...b))
}


const respond = (body, init = {}) =>
  new Response(body, { ...init, headers: { ...SECURITY_HEADERS, ...(init.headers || {}) } })
const json = (data, status = 200) =>
  respond(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })

/** The dashboard never exists in production, whatever the options say. */
const isProduction = () => globalThis.process?.env?.NODE_ENV === 'production'

/**
 * Data endpoints need `Authorization: Bearer <token>`. Nothing is accepted
 * from cookies or the query string, so no request is ever authorised just
 * because the browser sent it.
 * @returns {{ ok: true } | { ok: false, response: Response }}
 */
function authorize(request) {
  const opts = getOptions()
  if (opts.dashboardToken === false) {
    // Without a token, at least refuse other host names: this blocks DNS
    // rebinding (a web page pointing its own domain at 127.0.0.1).
    const host = request.headers.get('host') || new URL(request.url).host
    const allowed = isLoopbackHost(host) || (opts.dashboardHosts || []).some((h) => String(h).toLowerCase() === host.toLowerCase())
    return allowed ? { ok: true } : { ok: false, response: json({ error: 'forbidden host' }, 403) }
  }
  if (safeEqual(bearerToken(request), getDashboardToken())) return { ok: true }
  return { ok: false, response: json({ error: 'unauthorized', message: 'Open the dashboard link printed in the terminal.' }, 401) }
}

/** @param {Request} request */
export async function GET(request) {
  if (isProduction()) return new Response('Not Found', { status: 404 })
  const url = new URL(request.url)
  const format = url.searchParams.get('format')

  // The page itself holds no data; it asks for it with the token from the link.
  if (format !== 'json' && format !== 'har') {
    const nonce = newNonce()
    return respond(html.replace('<script>', `<script nonce="${nonce}">`), {
      headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': csp(nonce) },
    })
  }

  const auth = authorize(request)
  if (!auth.ok) return auth.response

  if (format === 'json') {
    const version = getVersion()
    // Only send data when something changed — the page polls every second.
    if (url.searchParams.get('v') === String(version)) return json({ unchanged: true, version })
    // Real values by default — the dashboard is your local Network tab.
    // ?redacted=1 masks secrets (the "Hide secrets" toggle, for screen sharing).
    const redacted = url.searchParams.get('redacted') === '1'
    return json({
      version: VERSION,
      dataVersion: version,
      installed: isInstalled(),
      paused: isPaused(),
      redacted,
      entries: getEntries({ redacted }),
    })
  }
  if (format === 'har') {
    // Like Chrome: sanitized by default, real values only when asked for.
    const sensitive = url.searchParams.get('sensitive') === '1'
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const name = `next-fetch-${stamp}${sensitive ? '-with-secrets' : ''}.har`
    return respond(JSON.stringify(toHar(getEntries({ redacted: !sensitive }), VERSION), null, 2), {
      headers: {
        'content-type': 'application/json',
        'content-disposition': `attachment; filename="${name}"`,
      },
    })
  }
}

/** POST { action: 'clear' | 'pause' | 'resume' } */
export async function POST(request) {
  if (isProduction()) return new Response('Not Found', { status: 404 })
  // A JSON content type can't be sent cross-site without a CORS preflight.
  if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) {
    return json({ error: 'expected application/json' }, 415)
  }
  const auth = authorize(request)
  if (!auth.ok) return auth.response
  let action
  try {
    action = (await request.json()).action
  } catch {}
  if (action === 'clear') clearEntries()
  else if (action === 'pause') setPaused(true)
  else if (action === 'resume') setPaused(false)
  else return json({ error: 'unknown action' }, 400)
  return json({ ok: true, paused: isPaused() })
}
