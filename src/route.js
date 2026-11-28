// Dashboard route handler. In your app:
//   app/fetch-inspector/route.ts
//     export { GET, POST } from 'next-fetch-inspector/route'
// (No `export const dynamic`: it's not needed — the handler reads the request —
//  and Next.js 16 rejects it when cacheComponents is on.)
import { cookieName, getDashboardToken, readCookie, safeEqual } from './auth.js'
import { clearEntries, getEntries, getOptions, getVersion, isInstalled, isPaused, setPaused, VERSION } from './core.js'
import { toHar } from './format.js'
import { html } from './ui.js'

const csp = (nonce) =>
  `default-src 'none'; script-src ${nonce ? `'nonce-${nonce}'` : "'none'"}; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`

const SECURITY_HEADERS = {
  'cache-control': 'no-store',
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'cross-origin-resource-policy': 'same-origin',
  // No inline script may run unless it carries this response's nonce.
  'content-security-policy': csp(''),
}

function newNonce() {
  const b = new Uint8Array(16)
  globalThis.crypto.getRandomValues(b)
  return btoa(String.fromCharCode(...b))
}

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

const respond = (body, init = {}) =>
  new Response(body, { ...init, headers: { ...SECURITY_HEADERS, ...(init.headers || {}) } })
const json = (data, status = 200) =>
  respond(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })

/** The dashboard never exists in production, whatever the options say. */
const isProduction = () => globalThis.process?.env?.NODE_ENV === 'production'

/**
 * @returns {{ ok: true } | { ok: false, response: Response }}
 */
function authorize(request, { allowQueryToken }) {
  if (getOptions().dashboardToken === false) return { ok: true }
  const token = getDashboardToken()
  const name = cookieName(request)
  if (safeEqual(readCookie(request, name), token)) return { ok: true }

  const url = new URL(request.url)
  const given = url.searchParams.get('token')
  if (allowQueryToken && given && safeEqual(given, token)) {
    // Swap the token in the URL for an HttpOnly cookie, then drop it from the address bar.
    url.searchParams.delete('token')
    return {
      ok: false,
      response: respond(null, {
        status: 303,
        headers: {
          location: url.pathname + url.search,
          'set-cookie': `${name}=${token}; Path=${url.pathname}; HttpOnly; SameSite=Strict; Max-Age=2592000`,
        },
      }),
    }
  }
  const wantsJson = url.searchParams.has('format') || request.method !== 'GET'
  return {
    ok: false,
    response: wantsJson
      ? json({ error: 'unauthorized', message: 'Open the dashboard link printed in the terminal.' }, 401)
      : respond(
          `<!doctype html><meta charset="utf-8"><title>Fetch Inspector</title>
<body style="font:15px system-ui;max-width:560px;margin:80px auto;padding:0 20px;line-height:1.6">
<h2>Fetch Inspector is locked</h2>
<p>Open the link printed in the terminal where <code>next dev</code> is running. It looks like
<code>${escapeHtml(url.pathname)}?token=…</code>.</p>
<p style="color:#666">The token keeps people on your network from reading your server-side requests.
It is saved in <code>.next/cache/next-fetch-inspector/token</code>.</p></body>`,
          { status: 401, headers: { 'content-type': 'text/html; charset=utf-8' } }
        ),
  }
}

/** @param {Request} request */
export async function GET(request) {
  if (isProduction()) return new Response('Not Found', { status: 404 })
  const auth = authorize(request, { allowQueryToken: true })
  if (!auth.ok) return auth.response

  const url = new URL(request.url)
  const format = url.searchParams.get('format')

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
  const nonce = newNonce()
  return respond(html.replace('<script>', `<script nonce="${nonce}">`), {
    headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': csp(nonce) },
  })
}

/** POST { action: 'clear' | 'pause' | 'resume' } */
export async function POST(request) {
  if (isProduction()) return new Response('Not Found', { status: 404 })
  // A JSON content type can't be sent cross-site without a CORS preflight.
  if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) {
    return json({ error: 'expected application/json' }, 415)
  }
  const auth = authorize(request, { allowQueryToken: false })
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
