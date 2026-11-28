// Dashboard route handler. In your app:
//   app/fetch-inspector/route.ts
//     export { GET, POST } from 'next-fetch-inspector/route'
//     export const dynamic = 'force-dynamic'
import { clearEntries, getEntries, isEnabledEnv, isInstalled, isPaused, setPaused, VERSION } from './core.js'
import { toHar } from './format.js'
import { html } from './ui.js'

const notFound = () => new Response('Not Found', { status: 404 })
const noStore = { 'cache-control': 'no-store' }

/** @param {Request} request */
export async function GET(request) {
  if (!isEnabledEnv()) return notFound()
  const url = new URL(request.url)
  const format = url.searchParams.get('format')

  if (format === 'json') {
    const since = Number(url.searchParams.get('since')) || 0
    return Response.json(
      { version: VERSION, installed: isInstalled(), paused: isPaused(), entries: getEntries({ since }) },
      { headers: noStore }
    )
  }
  if (format === 'har') {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    return new Response(JSON.stringify(toHar(getEntries(), VERSION), null, 2), {
      headers: {
        ...noStore,
        'content-type': 'application/json',
        'content-disposition': `attachment; filename="next-fetch-${stamp}.har"`,
      },
    })
  }
  return new Response(html, { headers: { ...noStore, 'content-type': 'text/html; charset=utf-8' } })
}

/** POST { action: 'clear' | 'pause' | 'resume' } */
export async function POST(request) {
  if (!isEnabledEnv()) return notFound()
  let action
  try {
    action = (await request.json()).action
  } catch {}
  if (action === 'clear') clearEntries()
  else if (action === 'pause') setPaused(true)
  else if (action === 'resume') setPaused(false)
  else return Response.json({ error: 'unknown action' }, { status: 400 })
  return Response.json({ ok: true, paused: isPaused() })
}
