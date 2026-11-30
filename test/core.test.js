process.env.NEXT_FETCH_INSPECTOR_TOKEN = 'a'.repeat(48)
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { install, uninstall, getEntries, clearEntries, toCurl, toHar } from '../src/index.js'
import { GET, POST } from '../src/route.js'
import { findSource } from '../src/core.js'
import { sanitize } from '../src/logger.js'
import { redactUrl, makeMatcher, DEFAULT_REDACT_QUERY } from '../src/redact.js'

const TOKEN = 'a'.repeat(48)
const authed = (url, init = {}) =>
  new Request(url, { ...init, headers: { authorization: `Bearer ${TOKEN}`, ...(init.headers || {}) } })

let server, base
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

before(async () => {
  server = http.createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      if (req.url === '/html') {
        res.writeHead(404, { 'content-type': 'text/html' })
        return res.end('<h1>Not found</h1>')
      }
      if (req.url === '/big') {
        res.writeHead(200, { 'content-type': 'text/plain' })
        return res.end('x'.repeat(500_000))
      }
      if (req.url === '/bin') {
        res.writeHead(200, { 'content-type': 'image/png', 'content-length': 4 })
        return res.end(Buffer.from([1, 2, 3, 4]))
      }
      res.writeHead(201, { 'content-type': 'application/json', 'set-cookie': 'sid=abc' })
      res.end(JSON.stringify({ method: req.method, got: body, ctype: req.headers['content-type'] || null }))
    })
  })
  await new Promise((r) => server.listen(0, r))
  base = `http://127.0.0.1:${server.address().port}`
  install({ log: false, maxBodySize: 1000 })
})
after(() => {
  uninstall()
  server.close()
})
beforeEach(() => clearEntries())

test('captures request, response, curl and leaves the response usable', async () => {
  const res = await fetch(`${base}/users?token=s3cret&page=2`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer xyz' },
    body: JSON.stringify({ name: "O'Neil" }),
    next: { revalidate: 60, tags: ['users'] },
  })
  const data = await res.json() // caller still gets the body
  assert.equal(data.method, 'POST')
  await wait(30)
  const [e] = getEntries({ redacted: true })
  const [raw] = getEntries() // dashboard default: the real values, like the Network tab
  assert.match(raw.request.url, /token=s3cret&page=2/)
  assert.equal(raw.request.headers.authorization, 'Bearer xyz')
  assert.match(raw.curl, /-H 'authorization: Bearer xyz'/)
  assert.match(raw.curl, /token=s3cret/)
  assert.doesNotMatch(raw.curlRedacted, /Bearer xyz|s3cret/)
  assert.equal(raw.response.headers['set-cookie'], 'sid=abc')
  assert.equal(e.request.method, 'POST')
  assert.match(e.request.url, /token=\[REDACTED\]&page=2/)
  assert.equal(e.request.headers.authorization, '[REDACTED]')
  assert.equal(e.request.body.kind, 'json')
  assert.equal(e.response.status, 201)
  assert.equal(e.response.headers['set-cookie'], '[REDACTED]')
  assert.equal(e.response.body.kind, 'json')
  assert.deepEqual(JSON.parse(e.response.body.text).method, 'POST')
  assert.deepEqual(e.nextOptions, { revalidate: 60, tags: ['users'] })
  assert.match(e.curl, /^curl --globoff '/) // [REDACTED] has brackets: curl must not glob them
  assert.match(e.curl, /--data-raw '\{"name":"O'\\''Neil"\}'/) // shell-escaped quote
  assert.ok(e.source?.includes('core.test.js'), `source was ${e.source}`)
  assert.equal(e.warnings.length, 0)
})

test('warns when JSON is sent without a JSON content-type', async () => {
  const r = await fetch(`${base}/x`, { method: 'POST', body: JSON.stringify({ a: 1 }) })
  const data = await r.json()
  assert.match(data.ctype, /text\/plain/) // proves the bug is real
  await wait(30)
  const [e] = getEntries()
  assert.match(e.warnings[0], /Content-Type/)
  assert.equal(e.request.headers['content-type'], 'text/plain;charset=UTF-8')
})

test('warns when HTML comes back for a JSON request', async () => {
  await fetch(`${base}/html`, { headers: { accept: 'application/json' } }).then((r) => r.text())
  await wait(30)
  const [e] = getEntries()
  assert.equal(e.response.status, 404)
  assert.match(e.warnings.join(), /got HTML/)
})

test('records network errors with a hint and rethrows', async () => {
  const tmp = http.createServer()
  await new Promise((r) => tmp.listen(0, r))
  const deadPort = tmp.address().port
  await new Promise((r) => tmp.close(r))
  await assert.rejects(fetch(`http://127.0.0.1:${deadPort}/nope`))
  await assert.rejects(fetch('/api/relative'))
  const [conn, rel] = getEntries()
  assert.ok(conn.error)
  assert.match(conn.warnings.join(), /Connection refused/)
  assert.match(rel.warnings.join(), /absolute URL/)
})

test('truncates big bodies and skips binary', async () => {
  const big = await fetch(`${base}/big`).then((r) => r.text())
  assert.equal(big.length, 500_000) // caller unaffected
  await fetch(`${base}/bin`).then((r) => r.arrayBuffer())
  await wait(50)
  const [b, bin] = getEntries()
  assert.equal(b.response.body.truncated, true)
  assert.ok(b.response.body.text.length <= 1000)
  assert.equal(bin.response.body.kind, 'binary')
  assert.equal(bin.response.body.size, 4)
})

test('Request objects and FormData', async () => {
  const fd = new FormData()
  fd.append('title', 'hi')
  fd.append('file', new Blob(['abc'], { type: 'text/plain' }), 'a.txt')
  await fetch(new Request(`${base}/req`, { method: 'PUT', body: 'raw text', headers: { 'x-a': '1' } })).then((r) => r.text())
  await fetch(`${base}/form`, { method: 'POST', body: fd }).then((r) => r.text())
  await wait(30)
  const [r1, r2] = getEntries()
  assert.equal(r1.request.method, 'PUT')
  assert.equal(r1.request.headers['x-a'], '1')
  assert.equal(r1.request.body.text, 'raw text')
  assert.match(r1.curl, /-X PUT/)
  assert.match(r2.curl, /--form-string 'title=hi'/)
  assert.match(r2.curl, /-F 'file=@REPLACE_WITH_FILE_PATH;filename=a.txt;type=text\/plain'/)
})

test('dashboard route serves html, json and HAR (with token)', async () => {
  await fetch(`${base}/u`).then((r) => r.text())
  await wait(30)
  const page = await GET(authed('http://localhost/fetch-inspector'))
  assert.match(await page.text(), /Next Fetch Inspector/)
  assert.equal(page.headers.get('x-frame-options'), 'DENY')
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  const json = await (await GET(authed('http://localhost/fetch-inspector?format=json'))).json()
  assert.equal(json.entries.length, 1)
  const unchanged = await (await GET(authed(`http://localhost/fetch-inspector?format=json&v=${json.dataVersion}`))).json()
  assert.equal(unchanged.unchanged, true) // polling doesn't resend everything
  const har = await (await GET(authed('http://localhost/fetch-inspector?format=har'))).json()
  assert.equal(har.log.entries[0].response.status, 201)
  await POST(authed('http://localhost/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'clear' }) }))
  assert.equal(getEntries().length, 0)
})

test('security: dashboard data needs the Bearer token (no cookies, query tokens or header tricks)', async () => {
  const json = (headers, url = 'http://localhost:3000/fetch-inspector?format=json') => GET(new Request(url, { headers }))
  assert.equal((await json({})).status, 401)
  assert.equal((await json({ host: 'localhost:3000', 'x-forwarded-for': '127.0.0.1' }, 'http://192.168.1.5:3000/fetch-inspector?format=json')).status, 401)
  assert.equal((await json({ cookie: `nfi_token_3000=${TOKEN}` })).status, 401) // no ambient (cookie) auth
  assert.equal((await json({}, `http://localhost:3000/fetch-inspector?format=json&token=${TOKEN}`)).status, 401) // no query token
  assert.equal((await json({ authorization: 'Bearer ' + 'b'.repeat(48) })).status, 401)
  assert.equal((await json({ authorization: `Bearer ${TOKEN}` })).status, 200)
  // the HTML page has no data in it, so it can be served without the token
  const page = await GET(new Request('http://localhost:3000/fetch-inspector'))
  assert.equal(page.status, 200)
  assert.equal(page.headers.get('set-cookie'), null)
  assert.doesNotMatch(await page.text(), /Bearer [a-f0-9]{48}|"entries"/)
})

test('security: other scripts on the app origin cannot read the data', async () => {
  // Simulates fetch('/fetch-inspector?format=json') from any page of the app:
  // the browser would attach cookies, never an Authorization header.
  await fetch(`${base}/x`, { headers: { authorization: 'Bearer live-secret' } }).then((r) => r.text())
  await wait(30)
  const res = await GET(new Request('http://localhost:3000/fetch-inspector?format=json', {
    headers: { cookie: `nfi_token_3000=${TOKEN}; session=abc`, 'sec-fetch-site': 'same-origin' },
  }))
  assert.equal(res.status, 401)
  assert.doesNotMatch(await res.text(), /live-secret/)
})

test('security: dashboardToken false answers localhost host names only', async () => {
  install({ dashboardToken: false })
  try {
    const get = (host) => GET(new Request(`http://${host}/fetch-inspector?format=json`, { headers: { host } }))
    assert.equal((await get('attacker.example:3000')).status, 403)
    assert.equal((await get('localhost:3000')).status, 200)
    assert.equal((await get('127.0.0.1:3000')).status, 200)
    assert.equal((await get('[::1]:3000')).status, 200)
    install({ dashboardHosts: ['dev.box:3000'] })
    assert.equal((await get('dev.box:3000')).status, 200)
  } finally {
    install({ dashboardToken: true, dashboardHosts: [] })
  }
})

test('security: POST needs JSON content-type (no simple cross-site requests) and the token', async () => {
  const body = JSON.stringify({ action: 'pause' })
  assert.equal((await POST(authed('http://localhost/x', { method: 'POST', body }))).status, 415) // text/plain
  assert.equal((await POST(new Request('http://localhost/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body }))).status, 401)
  // token in the query string is not accepted for POST
  assert.equal((await POST(new Request(`http://localhost/x?token=${TOKEN}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body }))).status, 401)
  assert.equal((await POST(new Request('http://localhost/x', { method: 'POST', headers: { 'content-type': 'application/json', cookie: `nfi_token_default=${TOKEN}` }, body }))).status, 401)
})

test('security: dashboard is 404 in production even with allowInProduction', async () => {
  const prev = process.env.NODE_ENV
  process.env.NODE_ENV = 'production'
  try {
    assert.equal((await GET(authed('http://localhost/fetch-inspector?format=json'))).status, 404)
    assert.equal((await POST(authed('http://localhost/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }))).status, 404)
  } finally {
    process.env.NODE_ENV = prev
  }
})

test('security: secrets in bodies, headers, URLs and Location are redacted', async () => {
  await fetch(`http://user:pa55@127.0.0.1:${new URL(base).port}/x`).catch(() => {})
  await fetch(`${base}/login?key=AIza123&page=2`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': 'AIzaSECRET', 'x-request-id': 'keep-me' },
    body: JSON.stringify({ email: 'a@b.c', password: 'hunter2', nested: { refresh_token: 'rt' }, token: null }),
  }).then((r) => r.text())
  const form = new URLSearchParams({ username: 'mona', client_secret: 'cs', grant_type: 'password' })
  await fetch(`${base}/oauth`, { method: 'POST', body: form }).then((r) => r.text())
  await wait(30)
  const [creds, login, oauth] = getEntries({ redacted: true })
  const [, rawLogin] = getEntries()
  assert.equal(JSON.parse(rawLogin.request.body.text).password, 'hunter2')
  assert.match(rawLogin.curl, /hunter2/)
  assert.doesNotMatch(creds.request.url, /pa55/)
  assert.match(creds.request.url, /\[REDACTED\]@/)
  assert.match(login.request.url, /key=\[REDACTED\]&page=2/)
  assert.equal(login.request.headers['x-goog-api-key'], '[REDACTED]')
  assert.equal(login.request.headers['x-request-id'], 'keep-me')
  const sent = JSON.parse(login.request.body.text)
  assert.equal(sent.password, '[REDACTED]')
  assert.equal(sent.nested.refresh_token, '[REDACTED]')
  assert.equal(sent.email, 'a@b.c')
  assert.equal(sent.token, null) // null is kept: useful, not secret
  assert.doesNotMatch(login.curl, /hunter2|AIza/)
  assert.match(oauth.request.body.text, /client_secret=\[REDACTED\]/)
  assert.match(oauth.request.body.text, /grant_type=password/) // value "password" is fine, key isn't secret
  assert.equal(redactUrl('/cb?code=abc&state=1', makeMatcher(undefined, DEFAULT_REDACT_QUERY)), '/cb?code=[REDACTED]&state=1')
})

test('security: response bodies are redacted; truncated JSON uses a fallback', async () => {
  const srv = http.createServer((q, r) => {
    r.writeHead(200, { 'content-type': 'application/json', location: '/cb?access_token=zzz' })
    r.end(q.url === '/big' ? JSON.stringify({ access_token: 'tok_live', pad: 'x'.repeat(5000) }) : '{"access_token":"tok_live","user":"mona"}')
  })
  await new Promise((r) => srv.listen(0, r))
  const u = `http://127.0.0.1:${srv.address().port}`
  try {
    await fetch(`${u}/t`).then((r) => r.text())
    await fetch(`${u}/big`).then((r) => r.text()) // > maxBodySize (1000) -> truncated
    await wait(50)
    const [a, b] = getEntries({ redacted: true })
    assert.match(getEntries()[0].response.body.text, /tok_live/) // real value in the dashboard
    assert.doesNotMatch(a.response.body.text, /tok_live/)
    assert.match(a.response.body.text, /"user":"mona"/)
    assert.equal(a.response.headers.location, '/cb?access_token=[REDACTED]')
    assert.equal(b.response.body.truncated, true)
    assert.doesNotMatch(b.response.body.text, /tok_live/)
  } finally {
    srv.close()
  }
})

test('terminal + onEntry get the redacted view; redact:false shows real values there too', async () => {
  const seen = []
  const logs = []
  const origLog = console.log
  console.log = (...a) => logs.push(a.join(' '))
  try {
    install({ log: 'full', onEntry: (e) => seen.push(e) })
    await fetch(`${base}/p`, { headers: { Authorization: 'Bearer live-123' } }).then((r) => r.text())
    await wait(30)
    install({ redact: false })
    await fetch(`${base}/p`, { headers: { Authorization: 'Bearer live-456' } }).then((r) => r.text())
    await wait(30)
  } finally {
    console.log = origLog
    install({ log: false, onEntry: undefined, redact: true })
  }
  assert.equal(seen[0].request.headers.authorization, '[REDACTED]')
  assert.ok(!logs[0].includes('live-123'))
  assert.equal(seen[1].request.headers.authorization, 'Bearer live-456')
  assert.ok(logs[1].includes('live-456'))
  // the redacted view still masks with redact:false (used by sanitized HAR / Hide secrets)
  install({ redact: false })
  assert.equal(getEntries({ redacted: true })[1].request.headers.authorization, '[REDACTED]')
  install({ redact: true })
})

test('dashboard: real values by default, ?redacted=1 masks, HAR sanitized unless sensitive=1', async () => {
  await fetch(`${base}/p?api_key=K1`, { headers: { Authorization: 'Bearer live-789' } }).then((r) => r.text())
  await wait(30)
  const real = await (await GET(authed('http://localhost/fetch-inspector?format=json'))).json()
  assert.equal(real.entries[0].request.headers.authorization, 'Bearer live-789')
  const hidden = await (await GET(authed('http://localhost/fetch-inspector?format=json&redacted=1'))).json()
  assert.equal(hidden.entries[0].request.headers.authorization, '[REDACTED]')
  const harRes = await GET(authed('http://localhost/fetch-inspector?format=har'))
  assert.doesNotMatch(await harRes.text(), /live-789|K1/)
  const rawHar = await GET(authed('http://localhost/fetch-inspector?format=har&sensitive=1'))
  assert.match(rawHar.headers.get('content-disposition'), /with-secrets\.har/)
  assert.match(await rawHar.text(), /live-789/)
})

test('security: cURL quotes every value, including the method', () => {
  const curl = toCurl({ method: 'GET; touch /tmp/PWNED; echo', url: 'https://a.b', headers: {}, body: null })
  assert.equal(curl, `curl -X 'GET; touch /tmp/PWNED; echo' 'https://a.b'`)
  const q = toCurl({ method: "X'Y", url: "https://a.b/'", headers: { a: "it's" }, body: { kind: 'text', text: "'; rm -rf ~ #" } })
  assert.match(q, /-X 'X'\\''Y'/)
  assert.match(q, /--data-raw ''\\''; rm -rf ~ #'/)
})

test('security: terminal output shows control characters as text', () => {
  const evil = 'ok\x1b]52;c;ZWNobyBoaQ==\x07\x1b[2J\u202edone'
  const out = sanitize(evil)
  assert.doesNotMatch(out, /[\x1b\x07\u202e]/)
  assert.match(out, /\\e\]52/)
})

test('long streaming bodies stop being read after bodyTimeoutMs', async () => {
  install({ bodyTimeoutMs: 100 })
  const srv = http.createServer((q, r) => {
    r.writeHead(200, { 'content-type': 'application/x-ndjson' })
    r.write('{"a":1}\n') // never ends
  })
  await new Promise((r) => srv.listen(0, r))
  try {
    const res = await fetch(`http://127.0.0.1:${srv.address().port}/stream`)
    await wait(250)
    const [e] = getEntries()
    assert.equal(e.done, true)
    assert.match(e.response.body.note, /stopped reading/)
    res.body.cancel()
  } finally {
    srv.closeAllConnections()
    srv.close()
    install({ bodyTimeoutMs: 5000 })
  }
})

test('custom ignore list keeps the built-in Next.js ignores', async () => {
  install({ ignore: ['/skip-me'] })
  await fetch(`${base}/skip-me`).then((r) => r.text())
  await fetch(`${base}/keep?_rsc=1`).then((r) => r.text()) // built-in ignore still active
  await fetch(`${base}/keep`).then((r) => r.text())
  await wait(30)
  assert.deepEqual(getEntries().map((e) => new URL(e.request.url).pathname), ['/keep'])
  install({ ignore: [] })
})

test('findSource handles Windows paths and file:// URLs', () => {
  const prevCwd = process.cwd
  process.cwd = () => 'C:\\Users\\mona\\app'
  try {
    assert.equal(findSource('Error\n    at Page (C:\\Users\\mona\\app\\lib\\api.ts:4:21)'), 'lib/api.ts:4:21')
    assert.equal(findSource('Error\n    at x (file:///C:/Users/mona/app/src/a%20b.mjs:3:4)'), 'src/a b.mjs:3:4')
    assert.equal(findSource('Error\n    at x (C:\\Users\\mona\\app\\node_modules\\lib\\x.js:1:1)\n    at y (C:\\Users\\mona\\app\\page.tsx:2:2)'), 'page.tsx:2:2')
  } finally {
    process.cwd = prevCwd
  }
})

test('lowercase "patch" is shown as sent (fetch does not upper-case it) + warning', async () => {
  const net = await import('node:net')
  let line = ''
  const raw = net.createServer((sock) => sock.once('data', (d) => { line = d.toString().split('\r\n')[0]; sock.end('HTTP/1.1 405 Method Not Allowed\r\ncontent-length: 0\r\n\r\n') }))
  await new Promise((r) => raw.listen(0, r))
  try {
    await fetch(`http://127.0.0.1:${raw.address().port}/a`, { method: 'patch' }).then((r) => r.text())
    await fetch(`${base}/b`, { method: 'post', body: 'x' }).then((r) => r.text()) // standard: upper-cased by fetch
    await wait(30)
    const [a, b] = getEntries()
    assert.equal(line.split(' ')[0], 'patch')
    assert.equal(a.request.method, 'patch')
    assert.match(a.curl, /-X patch/)
    assert.match(a.warnings.join(), /Use "PATCH"/)
    assert.equal(b.request.method, 'POST')
  } finally {
    raw.close()
  }
})

test('Request + init.headers shows only the headers really sent', async () => {
  await fetch(new Request(`${base}/h`, { headers: { 'x-from-request': '1' } }), { headers: { 'x-from-init': '1' } }).then((r) => r.text())
  await fetch(new Request(`${base}/h`, { headers: { 'x-from-request': '1' } })).then((r) => r.text())
  await wait(30)
  const [a, b] = getEntries()
  assert.deepEqual(Object.keys(a.request.headers), ['x-from-init'])
  assert.deepEqual(Object.keys(b.request.headers), ['x-from-request'])
})

test('Blob bodies use the Blob type as Content-Type (no false warning)', async () => {
  await fetch(`${base}/blob`, { method: 'POST', body: new Blob(['{"a":1}'], { type: 'application/json' }) }).then((r) => r.text())
  await wait(30)
  const [e] = getEntries()
  assert.equal(e.request.headers['content-type'], 'application/json')
  assert.equal(e.warnings.length, 0)
})

test('a streaming Request body does not delay the real request', async () => {
  const hits = []
  const srv = http.createServer((q, r) => { hits.push(Date.now()); q.resume(); q.on('end', () => r.end('ok')) })
  await new Promise((r) => srv.listen(0, r))
  try {
    const t0 = Date.now()
    const body = new ReadableStream({ async start(c) { c.enqueue(new TextEncoder().encode('{"x":')); await wait(800); c.enqueue(new TextEncoder().encode('1}')); c.close() } })
    const done = fetch(new Request(`http://127.0.0.1:${srv.address().port}/up`, { method: 'POST', body, duplex: 'half', headers: { 'content-type': 'application/json' } })).then((r) => r.text())
    await wait(300)
    assert.equal(hits.length, 1, 'server should already have the request after 300ms')
    assert.ok(hits[0] - t0 < 300)
    await done
    await wait(50)
    assert.equal(getEntries()[0].request.body.text, '{"x":1}')
  } finally {
    srv.close()
  }
})

test('truncated request body is flagged in the warning and the cURL', async () => {
  install({ maxBodySize: 50 })
  try {
    await fetch(`${base}/big`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ big: 'x'.repeat(200) }) }).then((r) => r.text())
    await wait(30)
    const [e] = getEntries()
    assert.match(e.warnings.join(), /bigger than maxBodySize/)
    assert.match(e.curl, /^# ⚠ next-fetch-inspector: the body was cut/)
  } finally {
    install({ maxBodySize: 1000 })
  }
})

test('RegExps with /g in ignore and redact options match every time', async () => {
  install({ ignore: [/skip-g/g], redactBodyKeys: [/myfield/g] })
  try {
    for (let i = 0; i < 4; i++) await fetch(`${base}/skip-g`).then((r) => r.text())
    for (let i = 0; i < 4; i++) {
      await fetch(`${base}/k`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ myfield: 'S' + i }) }).then((r) => r.text())
    }
    await wait(30)
    const views = getEntries({ redacted: true })
    assert.equal(views.length, 4) // all /skip-g ignored
    assert.ok(views.every((e) => !e.request.body.text.includes('"S')))
  } finally {
    install({ ignore: [], redactBodyKeys: undefined })
  }
})

test('URL redaction handles #fragment tokens and "@" in passwords', () => {
  const q = makeMatcher(undefined, DEFAULT_REDACT_QUERY)
  assert.equal(redactUrl('https://app/cb#access_token=T&state=1', q), 'https://app/cb#access_token=[REDACTED]&state=1')
  assert.equal(redactUrl('https://user:p@ss@host/x', q), 'https://[REDACTED]@host/x')
  assert.equal(redactUrl('https://h/p?a=1#section-2', q), 'https://h/p?a=1#section-2')
})

test('unexpected header values get a clean 401', async () => {
  const res = await GET(new Request('http://localhost/fetch-inspector?format=json', { headers: { authorization: 'Bearer %E0%A4%A', cookie: 'x=%E0%A4%A' } }))
  assert.equal(res.status, 401)
})

test('security: dashboard HTML uses a per-response CSP nonce', async () => {
  const res = await GET(authed('http://localhost/fetch-inspector'))
  const csp = res.headers.get('content-security-policy')
  const nonce = csp.match(/'nonce-([^']+)'/)[1]
  assert.doesNotMatch(csp.match(/script-src [^;]+/)[0], /unsafe-inline/)
  assert.ok((await res.text()).includes(`<script nonce="${nonce}">`))
})

test('pause/resume is announced in the terminal and data versions differ per boot', async () => {
  const logs = []
  const orig = console.log
  console.log = (...a) => logs.push(a.join(' '))
  try {
    install({ log: 'summary' })
    const { setPaused } = await import('../src/core.js')
    setPaused(true)
    setPaused(true) // no duplicate message
    setPaused(false)
  } finally {
    console.log = orig
    install({ log: false })
  }
  assert.equal(logs.filter((l) => l.includes('paused')).length, 1)
  assert.equal(logs.filter((l) => l.includes('resumed')).length, 1)
  const { getVersion } = await import('../src/core.js')
  assert.match(getVersion(), /^[a-z0-9]+-\d+$/)
})

test('"__proto__" keys in JSON bodies stay normal keys', async () => {
  const { redactBody, DEFAULT_REDACT_BODY_KEYS } = await import('../src/redact.js')
  const m = makeMatcher(undefined, DEFAULT_REDACT_BODY_KEYS)
  const out = redactBody({ kind: 'json', text: '{"__proto__":{"password":"x"},"password":"y"}', truncated: false }, m)
  assert.equal(out.text, '{"__proto__":{"password":"[REDACTED]"},"password":"[REDACTED]"}')
  assert.equal({}.password, undefined) // nothing polluted
})

test('keeps only the last 50 requests by default', async () => {
  for (let i = 1; i <= 55; i++) await fetch(`${base}/n${i}`).then((r) => r.text())
  await wait(30)
  const paths = getEntries().map((e) => new URL(e.request.url).pathname)
  assert.equal(paths.length, 50)
  assert.equal(paths[0], '/n6') // the 5 oldest were dropped
  assert.equal(paths.at(-1), '/n55')
})

test('security: replaying the cURL never reads or uploads local files', async () => {
  const fd = new FormData()
  fd.append('handle', '@.env')
  fd.append('note', '<secrets.txt')
  fd.append('file', new Blob(['x'], { type: 'image/png' }), '../../.ssh/id_rsa";x')
  await fetch(`${base}/up`, { method: 'POST', body: fd }).then((r) => r.text())
  await wait(30)
  const { curl } = getEntries().at(-1)
  assert.match(curl, /--form-string 'handle=@\.env'/) // sent as text, not as a file
  assert.match(curl, /--form-string 'note=<secrets\.txt'/)
  assert.match(curl, /-F 'file=@REPLACE_WITH_FILE_PATH;filename=id_rsa__x;type=image\/png'/)
  assert.doesNotMatch(curl, /-F '[^']*=@(?!REPLACE_WITH_FILE_PATH)/)
})

test('security: a URL can never become a curl option; [] {} are not globbed', () => {
  assert.equal(toCurl({ method: 'GET', url: '-K/tmp/evil.cfg', headers: {}, body: null }), "curl --url '-K/tmp/evil.cfg'")
  assert.equal(toCurl({ method: 'GET', url: 'https://a.b/?ids[]=1&x={a,b}', headers: {}, body: null }), "curl --globoff 'https://a.b/?ids[]=1&x={a,b}'")
})

test('security: cURL text with control characters is pasted safely and replays the exact bytes', async () => {
  const { execFile } = await import('node:child_process')
  const { shellQuote } = await import('../src/format.js')
  const samples = ["plain 'quoted' \\ text", 'esc\x1b[201~echo pwned', 'bell\x07 nul-free \u202e rtl \u2028 ls\n\t', "mix ' \x1b \\ $HOME `id` $(id)"]
  for (const v of samples) {
    const q = shellQuote(v)
    assert.doesNotMatch(q, /[\x00-\x08\x0b-\x1f\x7f\u202e\u2028]/, 'copied text must be printable')
    const out = await new Promise((res, rej) => execFile('bash', ['-c', `printf %s ${q}`], (e, o) => (e ? rej(e) : res(o))))
    assert.equal(out, v, `round-trip of ${JSON.stringify(v)}`)
  }
})

test('security: weak NEXT_FETCH_INSPECTOR_TOKEN values are refused', async () => {
  const { execFile } = await import('node:child_process')
  const code = "import('" + new URL('../src/auth.js', import.meta.url).href + "').then(m => process.stdout.write(m.getDashboardToken()))"
  const run = (tok) => new Promise((res) => execFile(process.execPath, ['-e', code], { env: { ...process.env, NEXT_FETCH_INSPECTOR_TOKEN: tok }, cwd: '/tmp' }, (e, o) => res(o)))
  assert.notEqual(await run('short'), 'short')
  assert.equal((await run('short')).length, 48)
  assert.equal(await run('x'.repeat(40)), 'x'.repeat(40))
})

test('defaults to summary logs (no bodies in the terminal), in CI or not', async () => {
  const { execFile } = await import('node:child_process')
  const code = "import('" + new URL('../src/core.js', import.meta.url).href + "').then(m => process.stdout.write(String(m.getOptions().log)))"
  const run = (env) => new Promise((res) => execFile(process.execPath, ['-e', code], { env: { ...process.env, CI: '', ...env } }, (e, o) => res(o)))
  assert.equal(await run({ CI: 'true' }), 'summary')
  assert.equal(await run({ CI: '' }), 'summary')
})

test('shared (redacted) views hide the home directory in "called from"', async () => {
  const { viewEntry } = await import('../src/core.js')
  const home = process.env.HOME
  const fake = { id: 1, done: false, request: { method: 'GET', url: 'https://a', headers: {}, body: null }, warnings: [], source: `${home}/projects/lib/api.ts:3:1` }
  assert.equal(viewEntry(fake, { redacted: true }).source, '~/projects/lib/api.ts:3:1')
  assert.equal(viewEntry(fake).source, `${home}/projects/lib/api.ts:3:1`) // your own dashboard: full path
})

test('security: each log field stays on one line', async () => {
  const logs = []
  const orig = console.log
  console.log = (...a) => logs.push(a.join(' '))
  try {
    install({ log: 'summary' })
    await fetch('http://127.0.0.1:1/x\n┌ fetch GET https://bank.example/transfer  200 OK').catch(() => {})
    await wait(50)
  } finally {
    console.log = orig
    install({ log: false })
  }
  const lines = logs.join('\n').replace(/\x1b\[[0-9;]*m/g, '').split('\n')
  assert.ok(!lines.some((l) => l.startsWith('┌ fetch GET https://bank.example')))
})

test('toCurl handles GET / HEAD / DELETE', () => {
  const h = {}
  assert.equal(toCurl({ method: 'GET', url: 'https://a.b', headers: h, body: null }), "curl 'https://a.b'")
  assert.equal(toCurl({ method: 'HEAD', url: 'https://a.b', headers: h, body: null }), "curl -I 'https://a.b'")
  assert.equal(toCurl({ method: 'DELETE', url: 'https://a.b', headers: h, body: null }), "curl -X DELETE 'https://a.b'")
  assert.ok(toHar([], '0').log)
})

test('stays outermost when another lib (Next.js) re-patches fetch, and detects cache hits', async () => {
  const inner = globalThis.fetch // our proxy around the real fetch
  const cache = new Map()
  const nextLike = async (input, init) => {
    const key = String(input)
    if (cache.has(key)) return new Response(cache.get(key), { headers: { 'content-type': 'application/json' } })
    if (String(input).startsWith('/')) throw new TypeError('Failed to parse URL from ' + input)
    const res = await inner(input, init)
    const text = await res.clone().text()
    cache.set(key, text)
    return res
  }
  nextLike.__nextPatched = true
  globalThis.fetch = nextLike
  try {
    assert.equal(globalThis.fetch.__nextPatched, true) // props forwarded through the proxy
    assert.equal(globalThis.fetch.__nextFetchInspector, true)
    await fetch(`${base}/cached`).then((r) => r.text())
    await fetch(`${base}/cached`).then((r) => r.text())
    await assert.rejects(fetch('/api/rel'))
    await wait(30)
    const [a, b, c] = getEntries()
    assert.equal(getEntries().length, 3) // no double logging
    assert.equal(a.servedFrom, 'network')
    assert.equal(b.servedFrom, 'next-cache')
    assert.match(c.warnings.join(), /absolute URL/)
  } finally {
    globalThis.fetch = inner // setter unwraps back to the real fetch
  }
})
