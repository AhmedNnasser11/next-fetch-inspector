// Side-effect entry: `await import('next-fetch-inspector/register')`
// inside instrumentation.ts. Env vars let you tweak it without code:
//   NEXT_FETCH_INSPECTOR_LOG = full | summary | curl | off   (default: full)
//   NEXT_FETCH_INSPECTOR     = off                           (disable entirely)
import { install } from './core.js'

const env = typeof process !== 'undefined' ? process.env : {}

if (env.NEXT_FETCH_INSPECTOR !== 'off') {
  const logEnv = env.NEXT_FETCH_INSPECTOR_LOG
  install({
    log: logEnv === 'off' || logEnv === 'false' ? false : logEnv || undefined,
  })
}
