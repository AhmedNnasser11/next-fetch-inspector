// Pure helpers: redaction, body description, cURL / fetch snippet, HAR.
// No Node-only APIs here so it also works in the Edge runtime.

export const DEFAULT_REDACT_HEADERS = [
  'authorization',
  'proxy-authorization',
  'cookie',
  'set-cookie',
  'x-api-key',
  'x-auth-token',
  'x-csrf-token',
]

export const DEFAULT_REDACT_QUERY = [
  'api_key',
  'apikey',
  'access_token',
  'token',
  'secret',
  'client_secret',
  'password',
  'signature',
]

export const REDACTED = '[REDACTED]'

/** @param {string} value */
export function shellQuote(value) {
  return `'${String(value).replace(/'/g, `'\\''`)}'`
}

/**
 * @param {Record<string,string>} headers
 * @param {string[] | false} names
 */
export function redactHeaders(headers, names) {
  if (!names) return { ...headers }
  const set = new Set(names.map((n) => n.toLowerCase()))
  /** @type {Record<string,string>} */
  const out = {}
  for (const [k, v] of Object.entries(headers)) {
    out[k] = set.has(k.toLowerCase()) ? REDACTED : v
  }
  return out
}

/**
 * @param {string} url
 * @param {string[] | false} names
 */
export function redactUrl(url, names) {
  if (!names || !url.includes('?')) return url
  try {
    const u = new URL(url)
    const set = new Set(names.map((n) => n.toLowerCase()))
    let changed = false
    for (const key of [...u.searchParams.keys()]) {
      if (set.has(key.toLowerCase())) {
        u.searchParams.set(key, REDACTED)
        changed = true
      }
    }
    return changed ? u.toString().replace(/%5BREDACTED%5D/g, REDACTED) : url
  } catch {
    return url
  }
}

/** @param {Headers} headers */
export function headersToObject(headers) {
  /** @type {Record<string,string>} */
  const out = {}
  headers.forEach((value, key) => {
    out[key] = value
  })
  return out
}

/**
 * Turns any fetch body into something we can display + replay.
 * @param {unknown} body
 * @returns {Promise<import('./types').CapturedBody | null>}
 */
export async function describeBody(body, maxBytes) {
  if (body == null) return null
  if (typeof body === 'string') return textBody(body, maxBytes)
  if (body instanceof URLSearchParams) {
    return { kind: 'urlencoded', ...textBody(body.toString(), maxBytes) }
  }
  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    /** @type {{name:string, value?:string, fileName?:string, size?:number, type?:string}[]} */
    const fields = []
    for (const [name, value] of body.entries()) {
      if (typeof value === 'string') fields.push({ name, value })
      else
        fields.push({
          name,
          fileName: /** @type {File} */ (value).name || 'blob',
          size: value.size,
          type: value.type,
        })
    }
    return { kind: 'formdata', fields, size: undefined, truncated: false }
  }
  if (typeof Blob !== 'undefined' && body instanceof Blob) {
    if (isTextType(body.type)) return textBody(await body.text(), maxBytes)
    return { kind: 'binary', size: body.size, truncated: false }
  }
  if (body instanceof ArrayBuffer || ArrayBuffer.isView(body)) {
    const size = /** @type {ArrayBuffer} */ (body).byteLength
    return { kind: 'binary', size, truncated: false }
  }
  if (typeof ReadableStream !== 'undefined' && body instanceof ReadableStream) {
    return { kind: 'stream', truncated: false }
  }
  return { kind: 'unknown', text: String(body), truncated: false }
}

/** @param {string} text @param {number} maxBytes */
export function textBody(text, maxBytes) {
  const truncated = text.length > maxBytes
  const shown = truncated ? text.slice(0, maxBytes) : text
  let json
  try {
    json = JSON.parse(text)
  } catch {
    /* not JSON */
  }
  return {
    kind: json !== undefined ? 'json' : 'text',
    text: shown,
    size: text.length,
    truncated,
  }
}

/** @param {string | null | undefined} type */
export function isTextType(type) {
  if (!type) return false
  const t = type.toLowerCase()
  return (
    t.startsWith('text/') ||
    t.includes('json') ||
    t.includes('xml') ||
    t.includes('javascript') ||
    t.includes('graphql') ||
    t.includes('x-www-form-urlencoded') ||
    t.includes('yaml')
  )
}

/**
 * Reads at most `limit` chars from a stream, then cancels the rest.
 * @param {ReadableStream<Uint8Array>} stream
 * @param {number} limit
 */
export async function readLimited(stream, limit) {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let bytes = 0
  let truncated = false
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      text += decoder.decode(value, { stream: true })
      if (text.length > limit) {
        truncated = true
        text = text.slice(0, limit)
        break
      }
    }
    if (!truncated) text += decoder.decode()
  } finally {
    if (truncated) reader.cancel().catch(() => {})
    else reader.releaseLock()
  }
  return { text, bytes, truncated }
}

/**
 * @param {{method:string, url:string, headers:Record<string,string>, body: any}} req
 */
export function toCurl(req) {
  let first = 'curl'
  if (req.method === 'HEAD') first += ' -I'
  else if (req.method !== 'GET' && !(req.method === 'POST' && req.body)) first += ` -X ${req.method}`
  const parts = [`${first} ${shellQuote(req.url)}`]
  for (const [k, v] of Object.entries(req.headers)) {
    // curl sets its own multipart boundary
    if (req.body?.kind === 'formdata' && k.toLowerCase() === 'content-type') continue
    parts.push(`-H ${shellQuote(`${k}: ${v}`)}`)
  }
  const body = req.body
  if (body) {
    if (body.kind === 'formdata') {
      for (const f of body.fields) {
        if (f.fileName !== undefined) parts.push(`-F ${shellQuote(`${f.name}=@${f.fileName}`)}`)
        else parts.push(`-F ${shellQuote(`${f.name}=${f.value}`)}`)
      }
    } else if (body.text !== undefined) {
      parts.push(`--data-raw ${shellQuote(body.text)}`)
    } else if (body.kind === 'binary') {
      parts.push(`--data-binary '@body.bin'`)
    }
  }
  return parts.join(' \\\n  ')
}

/**
 * @param {{method:string, url:string, headers:Record<string,string>, body:any}} req
 */
export function toFetchSnippet(req) {
  /** @type {Record<string, unknown>} */
  const init = {}
  if (req.method !== 'GET') init.method = req.method
  if (Object.keys(req.headers).length) init.headers = req.headers
  if (req.body?.text !== undefined) init.body = req.body.text
  const initStr = Object.keys(init).length ? `, ${JSON.stringify(init, null, 2)}` : ''
  return `await fetch(${JSON.stringify(req.url)}${initStr})`
}

/** Builds a HAR 1.2 document. Chrome DevTools > Network can import it. */
export function toHar(entries, version) {
  return {
    log: {
      version: '1.2',
      creator: { name: 'next-fetch-inspector', version },
      pages: [],
      entries: entries.map((e) => {
        const reqHeaders = Object.entries(e.request.headers).map(([name, value]) => ({ name, value }))
        const resHeaders = e.response
          ? Object.entries(e.response.headers).map(([name, value]) => ({ name, value }))
          : []
        let queryString = []
        try {
          queryString = [...new URL(e.request.url).searchParams].map(([name, value]) => ({ name, value }))
        } catch {}
        const body = e.request.body
        return {
          startedDateTime: new Date(e.startedAt).toISOString(),
          time: e.duration ?? 0,
          request: {
            method: e.request.method,
            url: e.request.url,
            httpVersion: 'HTTP/1.1',
            cookies: [],
            headers: reqHeaders,
            queryString,
            ...(body && body.text !== undefined
              ? {
                  postData: {
                    mimeType: e.request.headers['content-type'] || 'text/plain',
                    text: body.text,
                  },
                }
              : {}),
            headersSize: -1,
            bodySize: body?.size ?? (body ? -1 : 0),
          },
          response: {
            status: e.response?.status ?? 0,
            statusText: e.response?.statusText ?? (e.error ? e.error.message : ''),
            httpVersion: 'HTTP/1.1',
            cookies: [],
            headers: resHeaders,
            content: {
              size: e.response?.body?.size ?? -1,
              mimeType: e.response?.headers['content-type'] || 'x-unknown',
              ...(e.response?.body?.text !== undefined ? { text: e.response.body.text } : {}),
            },
            redirectURL: e.response?.headers.location || '',
            headersSize: -1,
            bodySize: -1,
          },
          cache: {},
          timings: { send: 0, wait: e.duration ?? 0, receive: 0 },
          _source: e.source,
          _nextCache: e.nextOptions,
        }
      }),
    },
  }
}
