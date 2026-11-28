const API = 'http://127.0.0.1:4555'

export async function POST(req: Request) {
  const input = await req.json()
  // classic bug: no Content-Type header
  const res = await fetch(`${API}/orders`, { method: 'POST', body: JSON.stringify(input) })
  const bad = await fetch(`/api/relative`).catch((e) => String(e))
  return Response.json({ upstream: await res.json(), bad })
}
