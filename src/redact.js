// Masking of secrets in headers, URLs and bodies.
// Matching is by *name pattern*, so x-goog-api-key, X-Amz-Security-Token,
// refresh_token, clientSecret, etc. are all caught without listing them.

export const REDACTED = '[REDACTED]'

/** Header names that carry credentials. */
export const DEFAULT_REDACT_HEADERS = [
  /^(proxy-)?authorization$/i,
  /cookie/i,
  /token|secret|password|passwd|api-?key|apikey|signature|credential|session|csrf|xsrf/i,
  /^x-.*-key$/i,
]

/** Query-string parameter names. */
export const DEFAULT_REDACT_QUERY = [
  /token|secret|password|passwd|api[-_]?key|apikey|signature|credential|session|sig$/i,
  /^(key|code|auth|access_key|x-amz-security-token|x-amz-signature)$/i,
]

/** JSON / form field names in request and response bodies. */
export const DEFAULT_REDACT_BODY_KEYS = [
  /token|secret|password|passwd|api[-_]?key|apikey|credential|private[-_]?key|signature/i,
  /^(authorization|cookie|session(id)?|otp|pin|cvv|cvc|card_?number|ssn)$/i,
]

/**
 * Normalises a user option into a matcher.
 *   false              -> nothing is redacted
 *   undefined          -> defaults
 *   (string|RegExp)[]  -> defaults + these
 * @returns {(name: string) => boolean}
 */
export function makeMatcher(option, defaults) {
  if (option === false) return () => false
  const list = [...defaults, ...(Array.isArray(option) ? option : [])].map(statelessRegExp)
  return (name) => {
    const n = String(name)
    return list.some((p) => (typeof p === 'string' ? p.toLowerCase() === n.toLowerCase() : p.test(n)))
  }
}

/**
 * A RegExp with the g or y flag keeps `lastIndex` between .test() calls, so
 * it matches only every other time. Strip those flags from user patterns.
 */
export function statelessRegExp(p) {
  return p instanceof RegExp && (p.global || p.sticky) ? new RegExp(p.source, p.flags.replace(/[gy]/g, '')) : p
}

/** @param {Record<string,string>} headers */
export function redactHeaders(headers, isSecret, redactUrlFn) {
  /** @type {Record<string,string>} */
  const out = {}
  for (const [k, v] of Object.entries(headers)) {
    if (isSecret(k)) out[k] = REDACTED
    else if (redactUrlFn && /^(location|content-location|referer|link)$/i.test(k)) out[k] = redactUrlFn(v)
    else out[k] = v
  }
  return out
}

/** Redacts `a=1&token=x` style pairs; returns the input unchanged if nothing matched. */
function redactPairs(str, isSecret) {
  let changed = false
  const out = str
    .split('&')
    .map((pair) => {
      const eq = pair.indexOf('=')
      if (eq === -1) return pair
      const rawKey = pair.slice(0, eq)
      let key = rawKey
      try {
        key = decodeURIComponent(rawKey.replace(/\+/g, ' '))
      } catch {}
      if (!isSecret(key)) return pair
      changed = true
      return `${rawKey}=${REDACTED}`
    })
    .join('&')
  return changed ? out : str
}

/**
 * Masks user:password@, sensitive query params, and sensitive params in the
 * fragment (OAuth implicit flow: #access_token=…). Works on relative URLs too.
 * Everything else is kept byte-for-byte so the cURL stays faithful.
 */
export function redactUrl(url, isSecret) {
  const s = String(url)
  // Greedy up to the last "@" before the path: "user:p@ss@host" is user "user", password "p@ss".
  let out = s.replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/?#]*@/i, (_, scheme) => `${scheme}${REDACTED}@`)
  const hashAt = out.indexOf('#')
  let fragment = hashAt === -1 ? '' : out.slice(hashAt + 1)
  let beforeHash = hashAt === -1 ? out : out.slice(0, hashAt)
  const q = beforeHash.indexOf('?')
  if (q !== -1) beforeHash = beforeHash.slice(0, q + 1) + redactPairs(beforeHash.slice(q + 1), isSecret)
  if (fragment.includes('=')) fragment = redactPairs(fragment, isSecret)
  out = beforeHash + (hashAt === -1 ? '' : `#${fragment}`)
  return out
}

function redactDeep(value, isSecret, depth = 0) {
  if (depth > 50 || value === null || typeof value !== 'object') return [value, false]
  let changed = false
  if (Array.isArray(value)) {
    const arr = value.map((v) => {
      const [nv, c] = redactDeep(v, isSecret, depth + 1)
      changed ||= c
      return nv
    })
    return [arr, changed]
  }
  const obj = {}
  // defineProperty, not obj[k] = …: a JSON key named "__proto__" must stay a
  // normal key instead of changing the object's prototype.
  const set = (k, v) => Object.defineProperty(obj, k, { value: v, enumerable: true, writable: true, configurable: true })
  for (const [k, v] of Object.entries(value)) {
    // Keep null/"" visible: "token": null is useful debugging info, not a secret.
    if (isSecret(k) && v !== null && v !== '') {
      set(k, REDACTED)
      changed = true
    } else {
      const [nv, c] = redactDeep(v, isSecret, depth + 1)
      changed ||= c
      set(k, nv)
    }
  }
  return [obj, changed]
}

/**
 * Redacts a captured body in place-safe way (returns a new object).
 * @param {import('./types').CapturedBody | null} body
 */
export function redactBody(body, isSecret) {
  if (!body) return body
  if (body.kind === 'formdata') {
    return {
      ...body,
      fields: body.fields.map((f) => (f.value !== undefined && isSecret(f.name) ? { ...f, value: REDACTED } : f)),
    }
  }
  if (body.text === undefined) return body
  if (body.kind === 'urlencoded') {
    const redacted = redactUrl(`?${body.text}`, isSecret).slice(1)
    return redacted === body.text ? body : { ...body, text: redacted, redacted: true }
  }
  if (body.kind === 'json' && !body.truncated) {
    try {
      const [value, changed] = redactDeep(JSON.parse(body.text), isSecret)
      return changed ? { ...body, text: JSON.stringify(value), redacted: true } : body
    } catch {}
  }
  // Plain text that is really form data (a=1&password=x): treat it like urlencoded.
  if (/^[^\s=&]+=[^&\s]*(&[^\s=&]+=[^&\s]*)*$/.test(body.text)) {
    const redacted = redactPairs(body.text, isSecret)
    if (redacted !== body.text) return { ...body, text: redacted, redacted: true }
  }
  // Truncated JSON or text that looks like JSON: best-effort regex on "key": "value" pairs.
  let changed = false
  const text = body.text.replace(/"([^"\\]{1,100})"(\s*:\s*)("(?:[^"\\]|\\.)*"|-?\d[\d.eE+-]*|true|false)/g, (m, key, sep) => {
    if (!isSecret(key)) return m
    changed = true
    return `"${key}"${sep}"${REDACTED}"`
  })
  return changed ? { ...body, text, redacted: true } : body
}
