import http from 'node:http'
http.createServer((req, res) => {
  let b=''; req.on('data', c => b += c); req.on('end', () => {
    res.writeHead(req.method === 'POST' ? 422 : 200, { 'content-type': 'application/json' })
    res.end(JSON.stringify(req.method === 'POST' ? { error: 'expected application/json', got: req.headers['content-type'] } : [{ id: 1, name: 'Mona' }, { id: 2, name: 'Omar' }]))
  })
}).listen(4555)
