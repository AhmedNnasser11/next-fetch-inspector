# next-fetch-inspector

**A Network tab for server-side `fetch()` in Next.js.**

Browser DevTools only see requests the *browser* makes. Every `fetch()` in a Server Component, Route Handler, Server Action or `generateMetadata` runs in Node.js, so it never shows up there. Next.js' built-in `logging.fetches` prints the URL and cache status, but no headers, no body, no response, and no way to replay the call.

`next-fetch-inspector` records each server-side fetch and gives you:

- **Terminal log**: method, URL, status, duration, the file and line that made the call, request/response headers and bodies, and a ready-to-run **cURL** command.
- **Dashboard** at `/fetch-inspector`: a Network-tab-style list with filters, request/response viewers, copy-as-cURL, copy-as-`fetch()`, and **Export HAR**. You can drag the HAR into Chrome DevTools › Network.
- **Next.js cache awareness**: it tells you when Next.js answered from its cache and **no network request was made**.
- **Hints for common mistakes**:
  - JSON body sent without `Content-Type: application/json` (fetch sends `text/plain`)
  - a relative URL like `fetch('/api/users')` on the server
  - HTML coming back when you asked for JSON
  - `ECONNREFUSED`, DNS, TLS and timeout errors
- **Safe by default**: it runs in development only. `Authorization`, `Cookie`, `Set-Cookie`, API-key headers and token-like query params are masked. In production it does nothing and the dashboard returns 404.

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
export const dynamic = 'force-dynamic'
```

Open <http://localhost:3000/fetch-inspector>. Keyboard: `/` to filter, `↑`/`↓` or `j`/`k` to move.

> Don't use a folder name that starts with `_`. Next.js treats `_folders` as private, so they don't create routes.

## Options

Call `install()` yourself instead of importing `/register`:

```ts
// instrumentation.ts
export async function register() {
  if (process.env.NODE_ENV === 'development') {
    const { install } = await import('next-fetch-inspector')
    install({
      log: 'summary',                 // 'full' | 'summary' | 'curl' | false
      ignore: ['/health', /sentry\.io/],
      redactHeaders: ['authorization', 'cookie', 'x-my-secret'], // or false
      redactQueryParams: false,
      maxBodySize: 200_000,           // chars captured per body (default 100k)
      maxLogBodySize: 3_000,          // chars printed in the terminal (default 1.5k)
      maxEntries: 500,                // kept for the dashboard (default 200)
      onEntry: (entry) => { /* send it anywhere */ },
    })
  }
}
```

| Env var | Effect |
| --- | --- |
| `NEXT_FETCH_INSPECTOR=off` | disable without touching code |
| `NEXT_FETCH_INSPECTOR_LOG=summary` | `full` (default), `summary`, `curl` or `off` |

With `summary` you get one block per request: status, time, source, warnings. `curl` adds the cURL command.

## How it works

- `register()` in `instrumentation.ts` runs once, before your app handles requests. The inspector wraps `globalThis.fetch` in a `Proxy`.
- Next.js patches `fetch` too, for caching and dedupe. The inspector stays the **outermost** wrapper: an accessor on `globalThis.fetch` re-wraps whatever gets assigned. An `AsyncLocalStorage` marker makes sure every call is recorded once. If the real network fetch never runs under that marker, the call was served by **Next.js' cache**.
- The response is `clone()`d and read in the background, up to `maxBodySize`, so your code isn't slowed down. Binary and `text/event-stream` responses are not read.
- "Called from" comes from the stack trace. Under Turbopack it is resolved through the chunk's source map to `file:line:col` in your source. Under `--webpack` you get the file without a line number.

## Limitations

- Only `fetch` is recorded. `axios`, `got` or `node:http` requests are not, unless they use `fetch` underneath (for example axios with the `fetch` adapter).
- The dashboard keeps data in memory for the current dev server process. Restarting `next dev` clears it.
- Edge runtime: requests are logged to the terminal, but the dashboard route only sees requests from its own runtime.
- Request bodies that are `ReadableStream`s show as `<stream>`. Reading them would consume them.

## Requirements

Next.js ≥ 13.4 (App Router + `instrumentation.ts`), Node ≥ 18.17. Tested with Next.js 16.4 on Turbopack and webpack.

## Contributing

```bash
npm test                     # node:test, no deps
cd examples/basic && npm i && npm run mock & npm run dev
```

MIT License
