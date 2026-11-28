import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { install, uninstall, getEntries, clearEntries, toCurl, toHar } from '../src/index.js'
import { GET, POST } from '../src/route.js'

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
  const [e] = getEntries()
  assert.equal(e.request.method, 'POST')
  assert.match(e.request.url, /token=\[REDACTED\]&page=2/)
  assert.equal(e.request.headers.authorization, '[REDACTED]')
  assert.equal(e.request.body.kind, 'json')
  assert.equal(e.response.status, 201)
  assert.equal(e.response.headers['set-cookie'], '[REDACTED]')
  assert.equal(e.response.body.kind, 'json')
  assert.deepEqual(JSON.parse(e.response.body.text).method, 'POST')
  assert.deepEqual(e.nextOptions, { revalidate: 60, tags: ['users'] })
  assert.match(e.curl, /^curl '/)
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
  assert.match(r2.curl, /-F 'title=hi'/)
  assert.match(r2.curl, /-F 'file=@a.txt'/)
})

test('dashboard route serves html, json and HAR', async () => {
  await fetch(`${base}/u`).then((r) => r.text())
  await wait(30)
  const page = await GET(new Request('http://localhost/fetch-inspector'))
  assert.match(await page.text(), /Next Fetch Inspector/)
  const json = await (await GET(new Request('http://localhost/fetch-inspector?format=json'))).json()
  assert.equal(json.entries.length, 1)
  const har = await (await GET(new Request('http://localhost/fetch-inspector?format=har'))).json()
  assert.equal(har.log.entries[0].response.status, 201)
  await POST(new Request('http://localhost/x', { method: 'POST', body: JSON.stringify({ action: 'clear' }) }))
  assert.equal(getEntries().length, 0)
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
