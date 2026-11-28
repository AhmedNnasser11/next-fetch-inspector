// Side-effect entry: `await import('next-fetch-inspector/register')`
// inside instrumentation.ts. Env vars let you tweak it without code:
//   NEXT_FETCH_INSPECTOR_LOG = full | summary | curl | off   (default: full)
//   NEXT_FETCH_INSPECTOR     = off                           (disable entirely)
import { install } from './core.js'

const env = typeof process !== 'undefined' ? process.env : {}

if (env.NEXT_FETCH_INSPECTOR !== 'off') {
  const logEnv = (env.NEXT_FETCH_INSPECTOR_LOG || '').toLowerCase()
  const modes = { full: 'full', summary: 'summary', curl: 'curl', off: false, false: false }
  const known = Object.hasOwn(modes, logEnv)
  if (logEnv && !known) {
    console.warn(`[next-fetch-inspector] Unknown NEXT_FETCH_INSPECTOR_LOG="${logEnv}", using "full".`)
  }
  install({ log: known ? modes[logEnv] : undefined })
}
