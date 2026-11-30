import { describeBody, headersToObject, isTextType, readLimited, textBody, toCurl, toFetchSnippet } from './format.js'
import { printEntry } from './logger.js'
import {
  DEFAULT_REDACT_BODY_KEYS,
  DEFAULT_REDACT_HEADERS,
  DEFAULT_REDACT_QUERY,
  makeMatcher,
  redactBody,
  redactHeaders,
  redactUrl,
  statelessRegExp,
} from './redact.js'
import { getDashboardToken } from './auth.js'
import { cleanSource, mapPosition } from './sourcemap.js'

export const VERSION = '0.4.5'

/** fetch() upper-cases only these methods; anything else is sent exactly as written. */
const NORMALIZED_METHODS = new Set(['DELETE', 'GET', 'HEAD', 'OPTIONS', 'POST', 'PUT'])
export function normalizeMethod(m) {
  const s = String(m ?? 'GET')
  return NORMALIZED_METHODS.has(s.toUpperCase()) ? s.toUpperCase() : s
}

const STATE_KEY = Symbol.for('next-fetch-inspector.state')

/** @type {Required<import('./types').InspectorOptions>} */
const isCI = () => {
  const ci = globalThis.process?.env?.CI
  return !!ci && ci !== 'false' && ci !== '0'
}

const DEFAULTS = {
  // In CI, logs are often public: print one line per request instead of bodies.
  log: isCI() ? 'summary' : 'full',
  maxEntries: 50,
  maxBodySize: 100_000,
  maxLogBodySize: 1_500,
  bodyTimeoutMs: 5_000,
  redact: true,
  redactHeaders: undefined, // undefined = built-in list; array = built-in + yours; false = off
  redactQueryParams: undefined,
  redactBodyKeys: undefined,
  ignore: [], // added to DEFAULT_IGNORE
  allowInProduction: false,
  dashboardToken: true,
  dashboardPath: '/fetch-inspector',
  dashboardHosts: [], // extra Host names allowed when dashboardToken is false
  onEntry: undefined,
}

/** Next.js' own background requests — never interesting. */
export const DEFAULT_IGNORE = [
  /telemetry\.nextjs\.org/,
  /registry\.npmjs\.org\/-\/package\/next\//,
  /\/__nextjs/,
  /\/_next\/(static|webpack|image)/,
  /[?&]_rsc=/,
]

/** Builds the redaction matchers once per options object. */
function matchers(opts) {
  if (opts.__matchers) return opts.__matchers
  const off = opts.redact === false
  const m = {
    header: makeMatcher(off ? false : opts.redactHeaders, DEFAULT_REDACT_HEADERS),
    query: makeMatcher(off ? false : opts.redactQueryParams, DEFAULT_REDACT_QUERY),
    body: makeMatcher(off ? false : opts.redactBodyKeys, DEFAULT_REDACT_BODY_KEYS),
  }
  m.url = (u) => redactUrl(u, m.query)
  Object.defineProperty(opts, '__matchers', { value: m })
  return m
}

/** One shared state per process, survives HMR re-evaluation. */
function getState() {
  const g = /** @type {any} */ (globalThis)
  if (!g[STATE_KEY]) {
    g[STATE_KEY] = {
      installed: false,
      originalFetch: undefined,
      options: { ...DEFAULTS },
      entries: [],
      nextId: 1,
      version: 0,
      // Distinguishes data versions across dev-server restarts.
      bootId: Math.random().toString(36).slice(2, 8),
      paused: false,
      announced: false,
    }
  }
  return g[STATE_KEY]
}

export function isEnabledEnv(options = getState().options) {
  return globalThis.process?.env?.NODE_ENV !== 'production' || options.allowInProduction === true
}

export function getOptions() {
  return getState().options
}

function bump(state = getState()) {
  state.version++
}

/**
 * Prints the dashboard link (with its access token) once per process — even
 * with log: false, since it's the only way to open the dashboard.
 */
function announce(state) {
  if (state.announced) return
  state.announced = true
  const path = state.options.dashboardPath
  if (!path) return
  // The dashboard route only answers in development, so don't advertise it elsewhere.
  if (globalThis.process?.env?.NODE_ENV === 'production') return
  const port = globalThis.process?.env?.PORT || '3000'
  // The token goes in the #fragment: browsers never send it to the server.
  const token = state.options.dashboardToken === false ? '' : `#token=${encodeURIComponent(getDashboardToken())}`
  console.log(`\x1b[35m▸ next-fetch-inspector\x1b[0m dashboard: http://localhost:${port}${path}${token}`)
}

/**
 * Patch globalThis.fetch so every server-side request is recorded.
 * Safe to call many times; only the first call patches.
 * @param {import('./types').InspectorOptions} [options]
 */
export function install(options = {}) {
  const state = getState()
  state.options = { ...state.options, ...stripUndefined(options) }
  if (!isEnabledEnv(state.options)) return false
  if (state.installed) return true
  if (typeof globalThis.fetch !== 'function') return false
  try {
    announce(state)
  } catch {}

  const original = globalThis.fetch
  state.originalFetch = original
  const ALS = getAsyncLocalStorage()
  state.als = ALS ? new ALS() : null

  // Preferred: keep our wrapper outermost even after Next.js (or Sentry, OTel…)
  // re-assign globalThis.fetch. That way we also see calls Next answers from its
  // cache, and errors Next throws before any network call (e.g. relative URLs).
  if (state.als) {
    let current = original
    try {
      Object.defineProperty(globalThis, 'fetch', {
        configurable: true,
        enumerable: true,
        get: () => wrap(current),
        set: (v) => {
          current = unwrap(v)
        },
      })
      state.getCurrent = () => current
      state.mode = 'outermost'
      state.installed = true
      return true
    } catch {
      /* fall through */
    }
  }
  globalThis.fetch = wrap(original)
  state.getCurrent = () => original
  state.mode = 'simple'
  state.installed = true
  return true
}

/** Restores the original fetch (mainly for tests). */
export function uninstall() {
  const state = getState()
  if (!state.installed) return
  const value = state.getCurrent?.() || state.originalFetch
  Object.defineProperty(globalThis, 'fetch', { value, writable: true, configurable: true, enumerable: true })
  state.installed = false
}

function getAsyncLocalStorage() {
  const g = /** @type {any} */ (globalThis)
  if (typeof g.AsyncLocalStorage === 'function') return g.AsyncLocalStorage // Next.js sets this (node + edge)
  try {
    return g.process?.getBuiltinModule?.('node:async_hooks')?.AsyncLocalStorage || null
  } catch {
    return null
  }
}

const proxies = new WeakMap() // target -> proxy
const targets = new WeakMap() // proxy -> target

function wrap(target) {
  if (typeof target !== 'function') return target
  let p = proxies.get(target)
  if (!p) {
    p = new Proxy(target, {
      apply: (t, thisArg, args) => inspectedCall(t, thisArg, args),
      get: (t, prop) => (prop === '__nextFetchInspector' ? true : Reflect.get(t, prop)),
    })
    proxies.set(target, p)
    targets.set(p, target)
  }
  return p
}

function unwrap(fn) {
  return targets.get(fn) || fn
}

/** @param {typeof fetch} target */
async function inspectedCall(target, thisArg, args) {
  const s = getState()
  const [input, init] = args
  const call = () => Reflect.apply(target, thisArg, args)
  const als = s.als
  const ctx = als?.getStore()
  if (ctx) {
    // We're nested inside a fetch we already recorded (e.g. Next's patched
    // fetch calling the real one). Just note that the network was used.
    ctx.network = true
    return call()
  }
  const run = (store, fn) => (als ? als.run(store, fn) : fn())

  let url
  try {
    url = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url ?? String(input)
  } catch {
    return run({ skip: true }, call)
  }
  if (s.paused || matchesAny(String(url), DEFAULT_IGNORE) || matchesAny(String(url), s.options.ignore, true)) {
    return run({ skip: true }, call)
  }

  const opts = s.options
  // Capture the stack synchronously — after an await the caller's frames are gone.
  const stack = new Error().stack
  const entry = await buildEntry(s, input, init, String(url), opts, stack).catch(() => null)
  if (!entry) return run({ skip: true }, call)

  const store = { network: target === s.originalFetch }
  const t0 = performance.now()
  let response
  try {
    response = await run(store, call)
  } catch (err) {
    entry.duration = round(performance.now() - t0)
    entry.error = {
      name: err?.name || 'Error',
      message: String(err?.message || err),
      cause: err?.cause ? String(err.cause?.code || err.cause?.message || err.cause) : undefined,
    }
    const hint = errorHint(entry)
    if (hint) entry.warnings.push(hint)
    finish(s, entry)
    throw err
  }
  entry.duration = round(performance.now() - t0)
  if (als && target.__nextPatched) entry.servedFrom = store.network ? 'network' : 'next-cache'
  else if (store.network) entry.servedFrom = 'network'

  try {
    const resHeaders = headersToObject(response.headers)
    entry.response = {
      status: response.status,
      statusText: response.statusText,
      ok: response.ok,
      redirected: response.redirected,
      url: undefined,
      headers: resHeaders,
      body: null,
    }
    const ctype = response.headers.get('content-type')
    const accept = entry.request.headers.accept || ''
    if (/json/i.test(accept) && /text\/html/i.test(ctype || '')) {
      entry.warnings.push(
        'Asked for JSON but got HTML — often a wrong URL hitting a 404/login page, or a proxy error page.'
      )
    }
    // Next.js' patched fetch can return a copy where .redirected is false, so compare URLs too.
    const finalUrl = response.url && response.url !== String(url) ? response.url : ''
    if (response.redirected || finalUrl) {
      entry.response.redirected = true
      entry.response.url = finalUrl || response.url
      entry.warnings.push(`Request was redirected to ${entry.response.url}.`)
    }
    if (response.body && isTextType(ctype) && !ctype?.includes('event-stream')) {
      // Read a clone in the background so the caller is never delayed.
      const clone = response.clone()
      readLimited(clone.body, opts.maxBodySize, opts.bodyTimeoutMs)
        .then(({ text, truncated, timedOut }) => {
          let kind = 'text'
          if (ctype?.includes('json')) {
            try {
              JSON.parse(text)
              kind = 'json'
            } catch {}
          }
          entry.response.body = {
            kind,
            text,
            size: Number(response.headers.get('content-length')) || text.length,
            truncated,
            ...(timedOut ? { note: `stopped reading after ${opts.bodyTimeoutMs}ms (streaming?)` } : {}),
          }
        })
        .catch((e) => {
          entry.response.body = { kind: 'unknown', text: `<could not read body: ${e?.message}>`, truncated: false }
        })
        .finally(() => finish(s, entry))
    } else {
      const len = Number(response.headers.get('content-length'))
      entry.response.body = response.body
        ? { kind: ctype?.includes('event-stream') ? 'stream' : 'binary', size: len || undefined, truncated: false }
        : null
      finish(s, entry)
    }
  } catch {
    finish(s, entry)
  }
  return response
}

async function buildEntry(state, input, init, url, opts, stack) {
  const isRequest = typeof Request !== 'undefined' && input instanceof Request
  // Mirror fetch(): only the six standard methods are upper-cased.
  const method = normalizeMethod(init?.method ?? (isRequest ? input.method : 'GET'))
  const warnings = []
  if (method !== method.toUpperCase() && /^[a-z]+$/i.test(method)) {
    warnings.push(
      `Method "${method}" is sent exactly like that — fetch() only upper-cases GET/POST/PUT/DELETE/HEAD/OPTIONS. Most servers answer 405/400. Use "${method.toUpperCase()}".`
    )
  }

  // Mirror fetch(): headers in `init` *replace* a Request's headers, they don't merge.
  const headers = new Headers(init?.headers !== undefined ? init.headers : isRequest ? input.headers : undefined)

  let body = null
  let pendingRequestBody = false
  if (init?.body === undefined && isRequest && input.body) {
    pendingRequestBody = true // read in the background, see below
  } else {
    body = await describeBody(init?.body, opts.maxBodySize)
  }
  // Show the content-type fetch() will really send, so the common
  // "JSON body but server sees text/plain" bug is visible.
  if (body && !headers.has('content-type')) {
    if (body.contentType) headers.set('content-type', body.contentType)
    else if (body.kind === 'json' || body.kind === 'text') headers.set('content-type', 'text/plain;charset=UTF-8')
    else if (body.kind === 'urlencoded') headers.set('content-type', 'application/x-www-form-urlencoded;charset=UTF-8')
  }
  const checkBody = (b) => {
    if (b?.kind === 'json' && !/json/i.test(headers.get('content-type') || '')) {
      warnings.push(
        `Body is JSON but Content-Type is "${headers.get('content-type')}". Add headers: { 'Content-Type': 'application/json' }.`
      )
    }
    if (b?.truncated) {
      warnings.push(
        `Request body is bigger than maxBodySize (${opts.maxBodySize} chars), so the copied cURL sends only part of it. Raise maxBodySize to copy it whole.`
      )
    }
  }
  checkBody(body)

  // Stored exactly as sent. Redaction happens when an entry is *shown*
  // (terminal, onEntry, sanitized HAR) — see viewEntry().
  const request = { method, url, headers: headersToObject(headers), body }

  /** @type {import('./types').FetchEntry} */
  const entry = {
    id: state.nextId++,
    startedAt: Date.now(),
    duration: undefined,
    runtime: globalThis.process?.env?.NEXT_RUNTIME || 'node',
    source: findSource(stack),
    nextOptions: pickNextOptions(init),
    request,
    curl: undefined, // filled in by viewEntry()
    fetchSnippet: undefined,
    response: undefined,
    error: undefined,
    warnings,
    done: false,
  }
  if (pendingRequestBody) {
    // A Request's body is a stream: read a clone in the background so the real
    // request is never held back (a slow upload would otherwise wait for us).
    entry._bodyRead = readLimited(input.clone().body, opts.maxBodySize, opts.bodyTimeoutMs)
      .then(({ text, truncated }) => {
        entry.request.body = { ...textBody(text, opts.maxBodySize), truncated: truncated || text.length > opts.maxBodySize }
        checkBody(entry.request.body)
      })
      .catch(() => {
        entry.request.body = { kind: 'stream', truncated: false }
      })
      .finally(() => bump(state))
  }
  push(state, entry)
  return entry
}

function errorHint(entry) {
  const { message = '', cause = '' } = entry.error || {}
  const text = `${message} ${cause}`
  if (/Failed to parse URL|Invalid URL/i.test(text)) {
    return 'Server-side fetch needs an absolute URL (e.g. `${process.env.API_URL}/users`), not "/api/users".'
  }
  if (/ECONNREFUSED/.test(text)) {
    return 'Connection refused — is the API running? Inside Docker, "localhost" is the container itself.'
  }
  if (/ENOTFOUND|EAI_AGAIN/.test(text)) return 'DNS lookup failed — check the hostname / your network.'
  if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY/i.test(text)) {
    return 'TLS certificate problem — for local self-signed certs, set NODE_EXTRA_CA_CERTS.'
  }
  if (/UND_ERR_CONNECT_TIMEOUT|ETIMEDOUT|timeout/i.test(text)) return 'The request timed out.'
  return undefined
}

function pickNextOptions(init) {
  if (!init) return undefined
  const out = {}
  if (init.cache) out.cache = init.cache
  if (init.next?.revalidate !== undefined) out.revalidate = init.next.revalidate
  if (init.next?.tags) out.tags = init.next.tags
  return Object.keys(out).length ? out : undefined
}

function push(state, entry) {
  bump(state)
  state.entries.push(entry)
  const over = state.entries.length - state.options.maxEntries
  if (over > 0) state.entries.splice(0, over)
}

async function finish(state, entry) {
  if (entry.done) return
  entry.done = true
  if (entry._bodyRead) {
    await entry._bodyRead // log the request body too
    delete entry._bodyRead
  }
  entry.finishedAt = Date.now()
  bump(state)
  const { log, onEntry, maxLogBodySize } = state.options
  if (!log && !onEntry) return
  // Terminal output and onEntry leave this machine easily (CI logs, screen
  // shares, log shippers), so they get the redacted view unless redact: false.
  const view = viewEntry(entry, { redacted: state.options.redact !== false })
  if (log) {
    try {
      printEntry(view, { mode: log, maxBody: maxLogBodySize })
    } catch {}
  }
  if (onEntry) {
    try {
      onEntry(view)
    } catch {}
  }
}

const SKIP_FRAME = /node_modules|node:|internal\/|next\/dist|\(native\)/
const slash = (p) => String(p).replace(/\\/g, '/')
/** file:///C:/x -> C:/x, file:///home/x -> /home/x */
const fromFileUrl = (p) => {
  if (!/^file:\/\//i.test(p)) return p
  let out = p.replace(/^file:\/\//i, '')
  try {
    out = decodeURIComponent(out)
  } catch {}
  return /^\/[a-zA-Z]:\//.test(out) ? out.slice(1) : out
}
let OWN_DIR = ''
try {
  // Not `new URL('.', import.meta.url)`: webpack 5 (Next 14) treats that as an
  // asset reference and breaks `next build`.
  const here = import.meta.url
  OWN_DIR = fromFileUrl(String(here)).replace(/[^/]*$/, '')
} catch {}

/** Finds the first stack frame that belongs to the user's code. */
export function findSource(stack) {
  if (!stack) return undefined
  const cwd = slash(globalThis.process?.cwd?.() || '')
  const rel = (f) => (cwd && f.toLowerCase().startsWith(cwd.toLowerCase() + '/') ? f.slice(cwd.length + 1) : f)
  const lines = stack.split('\n').slice(1)
  for (const rawLine of lines) {
    const line = slash(rawLine)
    if (SKIP_FRAME.test(line) || (OWN_DIR && line.includes(OWN_DIR))) continue
    const m = line.match(/^\s*at (?:.*? \()?(.+?):(\d+):(\d+)\)?\s*$/)
    if (!m) continue
    // webpack dev evaluates modules with eval(): the file is right but the line
    // numbers belong to transpiled code, so only report the file.
    if (m[1].startsWith('webpack-internal:')) {
      const f = cleanSource(m[1])
      if (SKIP_FRAME.test(f)) continue
      return f
    }
    let file = fromFileUrl(m[1].replace(/^about:\/\/React\/Server\//, ''))
    let lineNo = Number(m[2])
    let col = Number(m[3])
    if (/\.next\//.test(file)) {
      // Compiled chunk: resolve through its source map.
      const pos = mapPosition(file, lineNo, col)
      if (!pos || SKIP_FRAME.test(pos.source)) continue
      file = pos.source
      lineNo = pos.line
      col = pos.column
    } else {
      file = cleanSource(file)
    }
    return `${rel(file)}:${lineNo}:${col}`
  }
  return undefined
}

const statelessCache = new WeakMap()
function matchesAny(url, patterns, userSupplied = false) {
  if (!patterns) return false
  return patterns.some((p) => {
    if (typeof p === 'string') return url.includes(p)
    if (userSupplied && (p.global || p.sticky)) {
      if (!statelessCache.has(p)) statelessCache.set(p, statelessRegExp(p))
      p = statelessCache.get(p)
    }
    return p.test(url)
  })
}

function round(n) {
  return Math.round(n * 10) / 10
}

function stripUndefined(o) {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined))
}

// ---- store API (used by the dashboard route and by users) ----

const URL_IN_TEXT = /\b[a-z][a-z0-9+.-]*:\/\/[^\s"'<>]+/gi

/**
 * Returns a copy of an entry ready to show. With `redacted: true` secrets in
 * the URL, headers, bodies, messages and the generated cURL are masked
 * (always, regardless of the `redact` option). With `redacted: false` you get
 * the real values — what the dashboard shows, like the browser's Network tab.
 * Both views always include `curlRedacted`, for sharing in chat/issues.
 * @returns {import('./types').FetchEntry}
 */
const viewCache = new WeakMap() // entry -> { opts, false: view, true: view }

export function viewEntry(entry, { redacted = false } = {}) {
  const opts = getState().options
  // Finished entries never change, so their views can be reused between polls.
  const cached = entry.done && !entry._bodyRead ? viewCache.get(entry) : undefined
  if (cached && cached.opts === opts && cached[redacted]) return cached[redacted]
  const view = buildView(entry, redacted, opts)
  if (entry.done) {
    const c = cached && cached.opts === opts ? cached : { opts }
    c[redacted] = view
    viewCache.set(entry, c)
  }
  return view
}

function buildView(entry, redacted, opts) {
  // The redacted view always masks, even with `redact: false`.
  if (opts.redact === false && !opts.__forced) {
    Object.defineProperty(opts, '__forced', { value: matchers({ ...opts, redact: true }) })
  }
  const m = opts.redact === false ? opts.__forced : matchers(opts)
  const text = (t) => (typeof t === 'string' ? t.replace(URL_IN_TEXT, (u) => m.url(u)) : t)
  const masked = {
    method: entry.request.method,
    url: m.url(entry.request.url),
    headers: redactHeaders(entry.request.headers, m.header, m.url),
    body: redactBody(entry.request.body, m.body),
  }
  const curlRedacted = toCurl(masked)
  if (!redacted) {
    return {
      ...strip(entry),
      curl: toCurl(entry.request),
      fetchSnippet: toFetchSnippet(entry.request),
      curlRedacted,
    }
  }
  return {
    ...strip(entry),
    source: maskHome(entry.source),
    request: masked,
    response: entry.response && {
      ...entry.response,
      url: entry.response.url && m.url(entry.response.url),
      headers: redactHeaders(entry.response.headers, m.header, m.url),
      body: redactBody(entry.response.body, m.body),
    },
    error: entry.error && { ...entry.error, message: text(entry.error.message), cause: text(entry.error.cause) },
    warnings: entry.warnings.map(text),
    curl: curlRedacted,
    fetchSnippet: toFetchSnippet(masked),
    curlRedacted,
    redacted: true,
  }
}

/** /Users/ahmed/… → ~/… in shared views (absolute paths reveal the user name). */
function maskHome(p) {
  const home = globalThis.process?.env?.HOME || globalThis.process?.env?.USERPROFILE
  if (!p || !home) return p
  const norm = (x) => String(x).replace(/\\/g, '/')
  return norm(p).startsWith(norm(home) + '/') ? '~' + norm(p).slice(norm(home).length) : p
}

/** Internal fields that must not reach the dashboard / onEntry. */
function strip(entry) {
  const { _bodyRead, ...rest } = entry
  return rest
}

/**
 * @param {{ since?: number, redacted?: boolean }} [opts]
 * @returns {import('./types').FetchEntry[]}
 */
export function getEntries({ since = 0, redacted = false } = {}) {
  return getState()
    .entries.filter((e) => e.id > since)
    .map((e) => viewEntry(e, { redacted }))
}

export function clearEntries() {
  getState().entries.length = 0
  bump()
}

/** Changes whenever an entry is added or completed (used by the dashboard poller). */
export function getVersion() {
  const s = getState()
  return `${s.bootId}-${s.version}`
}

export function setPaused(paused) {
  const s = getState()
  if (s.paused === !!paused) return
  s.paused = !!paused
  bump(s)
  // Make it obvious in the terminal too — otherwise "why is nothing logged?"
  if (s.options.log) {
    console.log(
      s.paused
        ? '\x1b[33m⏸ next-fetch-inspector: recording paused from the dashboard (requests still run normally)\x1b[0m'
        : '\x1b[32m▶ next-fetch-inspector: recording resumed\x1b[0m'
    )
  }
}

export function isPaused() {
  return getState().paused
}

export function isInstalled() {
  return getState().installed
}
