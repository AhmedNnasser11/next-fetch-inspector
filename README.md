# next-fetch-inspector

**A Network tab for server-side `fetch()` in Next.js.**

Browser DevTools only see requests the *browser* makes. Every `fetch()` in a Server Component, Route Handler, Server Action or `generateMetadata` runs in Node.js, so it never shows up there. Next.js' built-in `logging.fetches` prints the URL and cache status, but no headers, no body, no response, and no way to replay the call.

`next-fetch-inspector` records each server-side fetch and gives you:

- **Terminal log**: method, URL, status, duration, the file and line that made the call, request/response headers and bodies, and a ready-to-run **cURL** command.
- **Dashboard** at `/fetch-inspector`: your local Network tab for the server. It shows **real values** (tokens, cookies, bodies), so **Copy cURL** gives the backend developer the exact request to reproduce the bug. It also has filters, request/response viewers, copy-as-`fetch()`, **Copy redacted** for public places, a **Hide secrets** toggle for screen sharing, and two HAR exports like Chrome's: sanitized, or with secrets. You can drag a HAR into Chrome DevTools › Network.
- **Next.js cache awareness**: it tells you when Next.js answered from its cache and **no network request was made**.
- **Hints for common mistakes**:
  - JSON body sent without `Content-Type: application/json` (fetch sends `text/plain`)
  - a relative URL like `fetch('/api/users')` on the server
  - HTML coming back when you asked for JSON
  - `ECONNREFUSED`, DNS, TLS and timeout errors
- **Safe by default**:
  - It runs in development only. In production the dashboard always returns 404.
  - The dashboard is locked with a random token that is printed only in your terminal. `next dev` is reachable from your whole network, so without the token anyone on the same Wi‑Fi could read your requests.
  - The dashboard shows real values, but only to whoever has the token. Everything that leaves the machine easily is masked by default: **terminal output**, `onEntry`, the default HAR export and **Copy redacted**. Masking covers credential headers (`Authorization`, cookies, `*-api-key`, `*token*`…), sensitive query params, `user:pass@` in URLs, `Location` headers, and fields like `password`, `access_token` and `client_secret` in JSON and form bodies (request *and* response). Set `redact: false` to see real values in the terminal too.
  - Terminal output is sanitized, so a malicious API can't inject escape sequences into your terminal.

Works with the App Router, Turbopack (the default) and `--webpack`, and with any library built on `fetch`. Zero dependencies.

```
┌ fetch POST http://api.local/orders  422 Unprocessable Entity  4.9ms
│ from app/api/checkout/route.ts:6:21
│ ⚠ Body is JSON but Content-Type is "text/plain;charset=UTF-8". Add headers: { 'Content-Type': 'application/json' }.
│ Request headers
│   content-type: text/plain;charset=UTF-8
│ Request body
│   { "item": "book" }
│ Response body
│   { "error": "expected application/json" }
│ cURL
│   curl 'http://api.local/orders' \
│     -H 'content-type: text/plain;charset=UTF-8' \
│     --data-raw '{"item":"book"}'
└
┌ fetch GET http://api.local/users  200  1.4ms
│ from app/page.tsx:4:21
│ ⚡ served by the Next.js cache — no network request was made
```

![Dashboard](./docs-overview.png)

## Install

```bash
npm i -D next-fetch-inspector
```

### 1. Hook it in `instrumentation.ts`

Put this file at the project root, or in `src/` if you use a `src` folder:

```ts
// instrumentation.ts
export async function register() {
  if (process.env.NODE_ENV === 'development') {
    await import('next-fetch-inspector/register')
  }
}
```

That's enough to get the terminal logs.

### 2. (Optional) Add the dashboard

```ts
// app/fetch-inspector/route.ts
export { GET, POST } from 'next-fetch-inspector/route'
```

When `next dev` starts, the terminal prints a link like this:

```
▸ next-fetch-inspector dashboard: http://localhost:3000/fetch-inspector?token=28a4…
```

Open that link once. The token is swapped for an `HttpOnly; SameSite=Strict` cookie and removed from the address bar. After that, plain `/fetch-inspector` works. The token is saved in `.next/cache/next-fetch-inspector/token`, so it survives restarts. Delete that file to rotate it.

Keyboard: `/` to filter, `↑`/`↓` or `j`/`k` to move.

**Pause / Resume** stops and restarts *recording*. Your requests keep running normally while paused; they just aren't captured. While paused, the dashboard shows a yellow bar, and the terminal prints a line when you pause and when you resume. The pause lasts until you resume or restart `next dev`.

> Don't use a folder name that starts with `_`. Next.js treats `_folders` as private, so they don't create routes.
>
> Don't add `export const dynamic = 'force-dynamic'`. It isn't needed, and Next.js 16 rejects it when `cacheComponents` is on.
>
> Keep this route on the Node.js runtime (the default). It shares memory with the interceptor.

## Options

Call `install()` yourself instead of importing `/register`:

```ts
// instrumentation.ts
export async function register() {
  if (process.env.NODE_ENV === 'development') {
    const { install } = await import('next-fetch-inspector')
    install({
      log: 'summary',                 // 'full' | 'summary' | 'curl' | false
      ignore: ['/health', /sentry\.io/],      // added to the built-in Next.js ignores
      redactHeaders: ['x-tenant-secret'],       // added to the built-in patterns
      redactBodyKeys: [/^ssn$/i, 'iban'],       // JSON / form fields in bodies
      redactQueryParams: ['sid'],
      // redact: false,                         // real values in the terminal / onEntry too
      maxBodySize: 200_000,           // chars captured per body (default 100k)
      maxLogBodySize: 3_000,          // chars printed in the terminal (default 1.5k)
      maxEntries: 100,                // kept in memory for the dashboard (default 50)
      bodyTimeoutMs: 5_000,           // stop reading streaming bodies after this long
      onEntry: (entry) => { /* send it anywhere */ },
    })
  }
}
```

| Env var | Effect |
| --- | --- |
| `NEXT_FETCH_INSPECTOR=off` | disable without touching code |
| `NEXT_FETCH_INSPECTOR_LOG=summary` | `full` (default), `summary`, `curl` or `off` |
| `NEXT_FETCH_INSPECTOR_TOKEN=…` | use a fixed dashboard token instead of a random one |

The dashboard polls every second. To keep those requests out of the terminal, add this to `next.config`:
`logging: { incomingRequests: { ignore: [/\/fetch-inspector/] } }`.

With `summary` you get one block per request: status, time, source, warnings. `curl` adds the cURL command.

## How it works

- `register()` in `instrumentation.ts` runs once, before your app handles requests. The inspector wraps `globalThis.fetch` in a `Proxy`.
- Next.js patches `fetch` too, for caching and dedupe. The inspector stays the **outermost** wrapper: an accessor on `globalThis.fetch` re-wraps whatever gets assigned. An `AsyncLocalStorage` marker makes sure every call is recorded once. If the real network fetch never runs under that marker, the call was served by **Next.js' cache**.
- The response is `clone()`d and read in the background, up to `maxBodySize`, so your code isn't slowed down. Binary and `text/event-stream` responses are not read.
- "Called from" comes from the stack trace. Under Turbopack it is resolved through the chunk's source map to `file:line:col` in your source. Under `--webpack` you get the file without a line number.

## Security

See [SECURITY.md](./SECURITY.md) for the threat model. In short:

- **Dev only.** `register` does nothing when `NODE_ENV=production`, and the dashboard route is always 404 there, even with `allowInProduction`.
- **Real values stay in the dashboard.** "Copy cURL" and "Export HAR (with secrets)" contain live tokens on purpose, so a request can be reproduced exactly. Use "Copy redacted", the default HAR, or "Hide secrets" for public places and screen shares.
- **Masking works on names**, so a secret in a field called `data` won't be caught. Add your own names with `redactHeaders`, `redactQueryParams` and `redactBodyKeys`.
- **Don't run `next dev` on a public server.** The token protects the dashboard, but your dev server exposes much more than this tool does.

## Limitations

- Only `fetch` is recorded. `axios`, `got` or `node:http` requests are not, unless they use `fetch` underneath (for example axios with the `fetch` adapter).
- The dashboard keeps data in memory for the current dev server process. Restarting `next dev` clears it.
- Edge runtime: requests are logged to the terminal, but the dashboard route only sees requests from its own runtime.
- Request bodies that are `ReadableStream`s show as `<stream>`. Reading them would consume them.
- A `fetch` started *while another recorded fetch is still in flight in the same async context* is counted as part of it. For example, a token-refresh call made from inside a custom fetch wrapper won't get its own row.
- Duration is the time until the response headers arrive, not until the body finishes.
- Request bodies bigger than `maxBodySize` are cut. You get a warning, and the copied cURL starts with a `# ⚠ … body was cut` comment so nobody replays half a body by accident.
- With `allowInProduction`, requests are logged, sent to `onEntry`, and kept in memory (`getEntries()`), but the dashboard route stays 404 in production.

## Requirements

Next.js ≥ 13.4 (App Router + `instrumentation.ts`), Node ≥ 20.9. **Node ≥ 20.16 is recommended**: older versions lack `process.getBuiltinModule`, so "Called from" source locations and the saved dashboard token are unavailable (the token then changes on every restart). Tested with Next.js 16.4 on Turbopack and webpack.

## Contributing

```bash
npm test                     # node:test, no deps
cd examples/basic && npm i && npm run mock & npm run dev
```

MIT License
