# Testing

next-fetch-inspector is tested in two ways:

1. **42 automated tests** that run on every change.
2. **End-to-end checks** against real Next.js 16 apps, including the [playground](https://github.com/AhmedNnasser11/next-fetch-inspector-playground).

## Run the tests

```bash
npm test        # node --test test/*.test.js — no dependencies needed
```

The tests start real local HTTP servers, so every test makes real `fetch()` calls through the inspector.

```
# tests 42
# pass 42
# fail 0
```

## What the tests cover

### Capturing requests faithfully

| Test | Checks |
| --- | --- |
| captures request, response, cURL | Method, URL, headers, body, status, Next.js cache options and `file:line`. Your code still gets the full response. |
| JSON without Content-Type | The warning appears, and the server really receives `text/plain` |
| HTML instead of JSON | `Accept: application/json` + `text/html` gives a hint |
| network errors | `ECONNREFUSED` and relative URLs are recorded with a hint and still thrown to your code |
| big bodies & binary | Bodies are capped at `maxBodySize` while your code gets everything; binary isn't read |
| Request objects & FormData | `fetch(new Request(…))`, `-X PUT`, multipart |
| lowercase `patch` | Shown exactly as sent (a raw TCP server confirms it), with a warning |
| `Request` + `init.headers` | Shows the headers that are really sent |
| Blob bodies | The Blob's own Content-Type |
| streaming `Request` body | The server gets the request immediately; the body is captured in the background |
| truncated body | Warning, plus a `# ⚠` line in the cURL |
| streaming responses | The entry completes after `bodyTimeoutMs` |
| last 50 requests | 55 requests → the newest 50 are kept |
| Next.js cache & re-patching | Stays the outermost wrapper, records each call once, detects cache hits |
| source location | Windows paths, `file://` URLs, `node_modules` frames skipped |
| `ignore` option | Adds to the built-in Next.js ignores; `/g` RegExps match every time |
| Pause / Resume | One terminal message per change |

### Dashboard

| Test | Checks |
| --- | --- |
| HTML, JSON, HAR | Page, data, "unchanged" polling, both HAR exports, Clear |
| real values by default | Real tokens in the dashboard; masked with Hide secrets and in the default HAR |
| terminal & `onEntry` | Masked by default; real values with `redact: false` |
| Default log | `summary` (no bodies in the terminal) |

### Security

| Test | Checks |
| --- | --- |
| Bearer token required | No cookies, no query tokens, and spoofed `Host` / `X-Forwarded-For` are not accepted |
| other scripts on the app origin | A request with the browser's cookies gets 401, never data |
| `dashboardToken: false` | Only `localhost` / `127.0.0.1` / `[::1]` (and `dashboardHosts`) are answered |
| POST | Requires `application/json` and the token |
| production | 404, even with `allowInProduction` |
| per-response CSP nonce | The page's script carries this response's nonce |
| weak env token | Tokens under 32 characters are replaced by a generated one |
| masking | Bodies (nested JSON, urlencoded, multipart, text), headers, query and `#fragment` params, `user:pass@`, `Location`, truncated JSON, `__proto__` keys |
| home folder | Shown as `~` in shared views |
| cURL quoting | Every value quoted, including the method |
| cURL control characters | Printable when pasted, exact bytes replayed (round-trip through real `bash`) |
| cURL and local files | `--form-string` for text, a placeholder for files, `--url` and `--globoff` |
| terminal output | Control characters shown as text; each field stays on one line |
| unexpected header values | A clean 401, never a crash |

## End-to-end checks

Run on **Next.js 16.4.6** with Node 22:

| Check | Result |
| --- | --- |
| `next dev` (Turbopack): Server Component, Route Handler, Server Action | All captured, with exact `file:line:col` |
| `next dev --webpack` | All captured, with the file name |
| Page with `next: { revalidate: 30 }` reloaded | `⚡ served by the Next.js cache` |
| Playground: all 21 scenarios in headless Chrome | Expected status / error for each; no page errors or CSP violations |
| Dashboard from the printed link | Data loads; the token is removed from the address bar; reload keeps working; HAR downloads |
| A script on the app's own page calls the dashboard API | 401 |
| New tab without the link | Shows "Open the link from your terminal" |
| Copied cURL run in a real shell | Reproduces the same response |
| `next build && next start` | Dashboard 404, nothing captured |
| `cacheComponents: true` | Builds and works |
| Fresh `git clone` of the playground → `npm install` → `npm run dev` | Works first time |
