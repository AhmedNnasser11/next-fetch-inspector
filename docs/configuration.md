# Configuration

You can use next-fetch-inspector in two ways:

- **Zero config:** `await import('next-fetch-inspector/register')`.
- **With options:** call `install()` yourself.

```ts
// instrumentation.ts
export async function register() {
  if (process.env.NODE_ENV === 'development') {
    const { install } = await import('next-fetch-inspector')
    install({ log: 'summary', maxEntries: 100 })
  }
}
```

`install()` is safe to call more than once. Later calls update the options.

## Options

| Option | Type | Default | What it does |
| --- | --- | --- | --- |
| `log` | `'full' \| 'summary' \| 'curl' \| false` | `'full'` (`'summary'` when `CI` is set) | Terminal output. `summary` shows one block per request (status, time, source, warnings). `curl` adds the cURL. `full` adds headers and bodies. |
| `maxEntries` | `number` | `50` | How many requests are kept in memory for the dashboard. Oldest are dropped first. |
| `maxBodySize` | `number` | `100_000` | Max characters of each request / response body that are captured. Larger bodies are cut, with a warning and a `# ⚠` note in the cURL. |
| `maxLogBodySize` | `number` | `1_500` | Max characters of a body printed in the terminal. The dashboard shows up to `maxBodySize`. |
| `bodyTimeoutMs` | `number` | `5_000` | Stop reading a streaming body after this long, so its entry still completes. |
| `redact` | `boolean` | `true` | Mask secrets in the **terminal** and `onEntry`. The dashboard always shows real values. The sanitized HAR and "Hide secrets" always mask. |
| `redactHeaders` | `(string \| RegExp)[] \| false` | built-in | Extra header names to mask, **added** to the built-in patterns. `false` turns header masking off. |
| `redactQueryParams` | `(string \| RegExp)[] \| false` | built-in | Extra query / fragment parameter names to mask. |
| `redactBodyKeys` | `(string \| RegExp)[] \| false` | built-in | Extra JSON / form field names to mask in bodies. |
| `ignore` | `(string \| RegExp)[]` | `[]` | URLs to skip (substring or RegExp). **Added** to the built-in Next.js ignores (telemetry, `_rsc`, `/_next/static` …). |
| `dashboardToken` | `boolean` | `true` | Require the private link's token to read dashboard data. `false` is meant for isolated environments; only `localhost` host names are answered. |
| `dashboardHosts` | `string[]` | `[]` | With `dashboardToken: false`, extra `Host` names to answer (e.g. `'dev.box:3000'`). |
| `dashboardPath` | `string \| false` | `'/fetch-inspector'` | Path used in the startup link. `false` prints no link. |
| `allowInProduction` | `boolean` | `false` | Also record when `NODE_ENV=production` (terminal, `onEntry`, `getEntries()`). The dashboard is a development-only page. Remove the `NODE_ENV === 'development'` check in `instrumentation.ts` to use it. |
| `onEntry` | `(entry: FetchEntry) => void` | – | Called for every finished request, with the same masking as the terminal. |

### Built-in secret patterns

These are masked in the terminal, `onEntry`, "Copy redacted", the sanitized HAR and "Hide secrets":

- **Headers:**
  - `authorization`, `proxy-authorization`
  - anything containing `cookie`, `token`, `secret`, `password`, `api-key`, `signature`, `credential`, `session`, `csrf`, `xsrf`
  - `x-*-key`
- **Query and fragment params:**
  - anything containing `token`, `secret`, `password`, `api_key`, `signature`, `credential`, `session`
  - exactly `key`, `code`, `auth`, `access_key`
- **Body fields** (JSON, urlencoded, multipart, `a=1&b=2` text):
  - anything containing `token`, `secret`, `password`, `api_key`, `credential`, `private_key`, `signature`
  - exactly `authorization`, `cookie`, `session`, `otp`, `pin`, `cvv`, `cvc`, `card_number`, `ssn`
- **URLs:** `user:password@` credentials, and `Location` / `Referer` / `Link` headers.

The built-in patterns are exported as `DEFAULT_REDACT_HEADERS`, `DEFAULT_REDACT_QUERY` and `DEFAULT_REDACT_BODY_KEYS`.

> RegExps with the `g` or `y` flag are made stateless automatically, so they match every time.

## Environment variables

| Variable | Effect |
| --- | --- |
| `NEXT_FETCH_INSPECTOR=off` | Disable completely without touching code. |
| `NEXT_FETCH_INSPECTOR_LOG=summary` | `full`, `summary`, `curl` or `off`. Unknown values print a warning. |
| `NEXT_FETCH_INSPECTOR_TOKEN=…` | Use a fixed dashboard token instead of a generated one: at least 32 characters, letters and digits. Shorter values are ignored. |

## Programmatic API

```ts
import {
  install, uninstall,              // patch / unpatch fetch
  getEntries, viewEntry,           // read captured requests
  clearEntries, setPaused, isPaused, isInstalled, getVersion,
  getDashboardToken,
  toCurl, toFetchSnippet, toHar,   // formatters
  DEFAULT_IGNORE, DEFAULT_REDACT_HEADERS, DEFAULT_REDACT_QUERY, DEFAULT_REDACT_BODY_KEYS, REDACTED,
} from 'next-fetch-inspector'

getEntries()                    // real values, like the dashboard
getEntries({ redacted: true })  // secrets masked
```

### `FetchEntry`

```ts
interface FetchEntry {
  id: number
  startedAt: number; finishedAt?: number; duration?: number   // ms, until response headers
  runtime: string                                             // 'nodejs' | 'edge'
  source?: string                                             // 'app/page.tsx:9:23'
  servedFrom?: 'network' | 'next-cache'
  nextOptions?: { cache?: string; revalidate?: number | false; tags?: string[] }
  request: { method: string; url: string; headers: Record<string, string>; body: CapturedBody | null }
  response?: { status: number; statusText: string; ok: boolean; redirected: boolean; url?: string;
               headers: Record<string, string>; body: CapturedBody | null }
  error?: { name: string; message: string; cause?: string }
  warnings: string[]
  curl: string            // exactly as sent (or masked, in a redacted view)
  curlRedacted: string    // always masked
  fetchSnippet: string
  redacted?: boolean
  done: boolean
}
```

## Example: send entries to a file

```ts
import fs from 'node:fs'
install({
  log: 'summary',
  onEntry: (e) => fs.appendFileSync('.next/fetch-log.ndjson', JSON.stringify(e) + '\n'),
})
```
