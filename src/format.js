// Pure helpers: redaction, body description, cURL / fetch snippet, HAR.
// No Node-only APIs here so it also works in the Edge runtime.

export { REDACTED, DEFAULT_REDACT_HEADERS, DEFAULT_REDACT_QUERY, DEFAULT_REDACT_BODY_KEYS } from './redact.js'

// Characters that must never reach a terminal raw: they could end a
// bracketed paste early, move the cursor, or reorder text visually.
const UNSAFE_FOR_PASTE = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/

/**
 * Quotes a value for bash/zsh. Plain values use '…'. Values with control
 * characters use ANSI-C quoting ($'…') so the exact bytes are replayed while
 * the copied text stays printable.
 * @param {string} value
 */
export function shellQuote(value) {
  const s = String(value)
  if (!UNSAFE_FOR_PASTE.test(s)) return `'${s.replace(/'/g, `'\\''`)}'`
  let out = ''
  for (const ch of s) {
    const c = ch.codePointAt(0)
    if (ch === '\\') out += '\\\\'
    else if (ch === "'") out += "\\'"
    else if (ch === '\n') out += '\\n'
    else if (ch === '\t') out += '\\t'
    else if (c < 0x20 || c === 0x7f) out += `\\x${c.toString(16).padStart(2, '0')}`
    // Non-ASCII control/format chars: write their UTF-8 bytes, which works in any locale.
    else if (UNSAFE_FOR_PASTE.test(ch)) for (const b of new TextEncoder().encode(ch)) out += `\\x${b.toString(16).padStart(2, '0')}`
    else out += ch
  }
  return `$'${out}'`
}

/** A file name that is safe inside curl's -F "…;filename=" syntax. */
function safeFileName(name) {
  const base = String(name || 'file').split(/[\\/]/).pop()
  return base.replace(/[^\w.\- ]/g, '_').slice(0, 100) || 'file'
}

const HTTP_TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/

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
    return { ...textBody(body.toString(), maxBytes), kind: 'urlencoded' }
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
    // fetch() sends a Blob's own type as the Content-Type.
    const contentType = body.type || undefined
    if (isTextType(body.type)) return { ...textBody(await body.text(), maxBytes), contentType }
    return { kind: 'binary', size: body.size, truncated: false, contentType }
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
export async function readLimited(stream, limit, timeoutMs = 0) {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let bytes = 0
  let truncated = false
  let timedOut = false
  let timer
  const deadline =
    timeoutMs > 0
      ? new Promise((resolve) => {
          timer = setTimeout(() => {
            timedOut = true
            resolve({ done: true, value: undefined })
          }, timeoutMs)
        })
      : null
  try {
    while (true) {
      const { done, value } = await (deadline ? Promise.race([reader.read(), deadline]) : reader.read())
      if (timedOut) {
        truncated = true
        break
      }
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
    clearTimeout(timer)
    if (truncated) reader.cancel().catch(() => {})
    else reader.releaseLock()
  }
  return { text, bytes, truncated, timedOut }
}

/**
 * @param {{method:string, url:string, headers:Record<string,string>, body: any}} req
 */
export function toCurl(req) {
  // A truncated body would silently send different data — say so up front.
  // (A "#" line is a shell comment, so the command still pastes and runs.)
  const note = req.body?.truncated
    ? `# ⚠ next-fetch-inspector: the body was cut at ${req.body.text?.length ?? 0} of ${req.body.size ?? '?'} chars (maxBodySize). This command does NOT send the full body.\n`
    : ''
  let first = 'curl'
  const method = String(req.method)
  if (method === 'HEAD') first += ' -I'
  else if (method !== 'GET' && !(method === 'POST' && req.body)) {
    // Always quote: the method comes from app code and may be attacker-influenced.
    first += ` -X ${HTTP_TOKEN.test(method) && !method.includes("'") ? method : shellQuote(method)}`
  }
  const url = String(req.url)
  // --globoff: curl must not expand [] or {} in the URL (that would send other requests).
  if (/[[\]{}]/.test(url)) first += ' --globoff'
  // --url: a URL starting with "-" must never be read as a curl option (e.g. -K config).
  const parts = [`${first} ${url.startsWith('-') ? '--url ' : ''}${shellQuote(url)}`]
  for (const [k, v] of Object.entries(req.headers)) {
    // curl sets its own multipart boundary
    if (req.body?.kind === 'formdata' && k.toLowerCase() === 'content-type') continue
    parts.push(`-H ${shellQuote(`${k}: ${v}`)}`)
  }
  const body = req.body
  if (body) {
    if (body.kind === 'formdata') {
      for (const f of body.fields) {
        if (f.fileName !== undefined) {
          // Never point curl at a path taken from captured data: "@../.env" would
          // upload a local file from the machine that runs the command.
          const type = /^[\w.+-]+\/[\w.+-]+$/.test(f.type || '') ? `;type=${f.type}` : ''
          parts.push(`-F ${shellQuote(`${f.name}=@REPLACE_WITH_FILE_PATH;filename=${safeFileName(f.fileName)}${type}`)}`)
        } else {
          // --form-string: the value is sent as text even if it starts with @ or <.
          parts.push(`--form-string ${shellQuote(`${f.name}=${f.value}`)}`)
        }
      }
    } else if (body.text !== undefined) {
      parts.push(`--data-raw ${shellQuote(body.text)}`)
    } else if (body.kind === 'binary') {
      parts.push(`--data-binary '@body.bin'`)
    }
  }
  return note + parts.join(' \\\n  ')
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
  const note = req.body?.truncated ? '// ⚠ body truncated by next-fetch-inspector (maxBodySize)\n' : ''
  return `${note}await fetch(${JSON.stringify(req.url)}${initStr})`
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
