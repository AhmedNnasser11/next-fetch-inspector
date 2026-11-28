# Testing

next-fetch-inspector is tested at three levels:

1. Unit / integration tests that run on every change.
2. End-to-end checks against real Next.js 16 apps.
3. Attack probes from the security review.

## Run the tests

```bash
npm test        # node --test test/*.test.js — no dependencies needed
```

The suite starts real local HTTP servers, so every test makes real `fetch()` calls through the inspector. Nothing is mocked except a "Next.js-like" patched fetch in one test.

```
# tests 33
# pass 33
# fail 0
```

## What the 33 tests cover

### Capture and correctness

| Test | Verifies |
| --- | --- |
| captures request, response, curl and leaves the response usable | Method, URL, headers, body, status, Next cache options, source file:line, cURL with shell-escaped quotes. The caller can still read the body. |
| warns when JSON is sent without a JSON content-type | The common `text/plain` bug is real (the server sees it) and flagged |
| warns when HTML comes back for a JSON request | `Accept: json` + `text/html` response → hint |
| records network errors with a hint and rethrows | `ECONNREFUSED` and relative-URL errors are recorded, hinted, and still thrown to your code |
| truncates big bodies and skips binary | 500 KB body capped at `maxBodySize`; the caller gets all 500 KB; binary bodies are not read |
| Request objects and FormData | `fetch(new Request(…))`, `-X PUT`, multipart becomes `curl -F` |
| lowercase "patch" is shown as sent | A raw TCP server proves fetch sends `patch` lowercase. It is displayed that way, with a warning. `post` is upper-cased like fetch does. |
| Request + init.headers shows only the headers really sent | `init.headers` replace a Request's headers, as in fetch |
| Blob bodies use the Blob type as Content-Type | No false "JSON without Content-Type" warning |
| a streaming Request body does not delay the real request | The server receives the request in < 300 ms while the body is still streaming |
| truncated request body is flagged | Warning + `# ⚠ … body was cut` line in the cURL |
| long streaming bodies stop being read after bodyTimeoutMs | Never-ending NDJSON still completes its entry |
| custom ignore list keeps the built-in Next.js ignores | User `ignore` is added to the defaults, not a replacement |
| RegExp with /g in ignore and redact options works every time | `/g` RegExps are made stateless (they used to match every other call) |
| findSource handles Windows paths and file:// URLs | `C:\…`, `file:///C:/…`, `%20`, `node_modules` frames skipped |
| stays outermost when another lib re-patches fetch, and detects cache hits | Proxy forwards `__nextPatched`; no double logging; cache hit → `next-cache`; relative-URL error caught |
| keeps only the last 50 requests by default | 55 requests → the oldest 5 dropped |
| toCurl handles GET / HEAD / DELETE | `curl`, `curl -I`, `curl -X DELETE` |
| pause/resume is announced in the terminal | One message per state change; per-boot data version |

### Dashboard and views

| Test | Verifies |
| --- | --- |
| dashboard route serves html, json and HAR (with token) | HTML, JSON, `unchanged` polling, HAR, `POST clear` |
| dashboard: real values by default, ?redacted=1 masks, HAR sanitized unless sensitive=1 | Real token in JSON; masked with `redacted=1`; default HAR has no secrets; `sensitive=1` HAR does |
| terminal + onEntry get the redacted view; redact:false shows real values there too | Masking per output, and the redacted view always masks |

### Security

| Test | Verifies |
| --- | --- |
| dashboard is locked without the token, even with spoofed localhost headers | `Host: localhost` + `X-Forwarded-For: 127.0.0.1` from a LAN IP → 401. A wrong cookie → 401. The right `?token=` → 303 + `HttpOnly; SameSite=Strict` cookie, and the token is dropped from the URL. |
| POST needs JSON content-type and the token | `text/plain` → 415, no token → 401, a token in the query isn't accepted for POST |
| dashboard is 404 in production even with allowInProduction | GET and POST → 404 |
| secrets in bodies, headers, URLs and Location are redacted | `user:pass@`, `?key=`, `x-goog-api-key`, nested `refresh_token`, urlencoded `client_secret`. Non-secret values are kept, and `null` stays visible. |
| response bodies are redacted; truncated JSON uses a fallback | `access_token` in a response, `Location` query, truncated JSON |
| URL redaction handles #fragment tokens and "@" in passwords | `#access_token=…`, `user:p@ss@host` |
| cURL never contains an unquoted, attacker-controlled method | `GET; touch /tmp/PWNED` is quoted, and `'` is escaped everywhere |
| terminal output neutralises escape sequences | OSC 52 clipboard, screen clear and bidi override become visible text |
| malformed cookie does not crash the dashboard route | 401, not 500 |
| dashboard HTML uses a CSP nonce instead of unsafe-inline | Per-response nonce matches the page's `<script>` |
| "__proto__" keys in JSON bodies stay normal keys | No prototype change; nested secrets still masked |

## End-to-end checks against real Next.js

These were run by hand during development, on **Next.js 16.4.6, Node 22**:

| Check | Result |
| --- | --- |
| `next dev` (Turbopack): Server Component, Route Handler, Server Action | All captured. `from app/page.tsx:4:21`, exact line through source maps. |
| `next dev --webpack` | All captured. `from app/page.tsx` (file only). |
| Reload a page with `next: { revalidate: 30 }` | Second load: `⚡ served by the Next.js cache` |
| [Playground](https://github.com/AhmedNnasser11/next-fetch-inspector-playground): all 21 scenarios clicked in headless Chrome | Expected status / error for each, no page errors, no CSP violations |
| Copy cURL from the dashboard and run it | The real cURL returns the same 200 response. The redacted one gets 401, as intended. |
| Dashboard from the LAN IP with spoofed `Host` / `X-Forwarded-For` | 401 |
| `next build && next start` | Dashboard 404, nothing logged |
| `cacheComponents: true` | Builds and works. That's why the docs no longer use `export const dynamic`, which breaks this build. |
| Production with `allowInProduction` | Terminal logging and `getEntries()` work; the dashboard is 404 |

## Not covered by automated tests

- Real browser UI interactions (covered by the manual Playwright runs above).
- Edge runtime routes.
- Windows end-to-end. Path handling is unit-tested.
