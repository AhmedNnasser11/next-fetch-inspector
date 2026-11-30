# Changelog

## 0.4.6

- The terminal now defaults to `log: 'summary'` (one short block per request). Full headers and bodies stay in the dashboard; use `log: 'full'` to print them.
- Docs: a table of the `log` options.

## 0.4.5

- Fix: `next build` failed on Next.js 14 (webpack) when the dashboard route was present.
- The dashboard link is no longer printed in production.
- Docs: Next.js 14 setup (`next.config.mjs` + `experimental.instrumentationHook`), and a clear statement that axios isn't supported.

## 0.4.4

- Docs: a clear notice that only `fetch()` is captured (not axios, got, node-fetch or `http`), and a terminal screenshot of the dashboard link in the quick start.

## 0.4.3

- Removed the optional `next` peer dependency. The package never imports Next.js, so it now has zero dependencies of any kind (requirement unchanged: Next.js ≥ 13.4).

## 0.4.2

- Docs: step-by-step quick start with a diagram of where each file goes, and the `next.config` logging option as a standard step.

## 0.4.1

- Published from GitHub Actions with npm Trusted Publishing (OIDC) and provenance. No tokens involved.
- CI badge, and a release guide ([RELEASING.md](./RELEASING.md)).

## 0.4.0: first public release

**Inspect**
- Every server-side `fetch()` in Server Components, Route Handlers, Server Actions and `generateMetadata`: method, URL, status, duration, request and response headers and bodies.
- The `file:line` that made the call (source maps under Turbopack; the file under webpack).
- Next.js cache awareness: `⚡ served by the Next.js cache`.
- Hints for common mistakes:
  - JSON without `Content-Type`
  - relative URLs on the server
  - HTML instead of JSON
  - lowercase `patch`
  - redirects
  - `ECONNREFUSED`, DNS, TLS and timeouts
  - bodies over `maxBodySize`

**Dashboard** (`/fetch-inspector`)
- Real values, like the browser's Network tab, so **Copy cURL** reproduces requests exactly.
- **Copy redacted**, **Hide secrets**, and **Export HAR**, sanitized or with secrets.
- Filters, keyboard navigation, Pause / Resume, Clear, dark mode.
- Private link with a token kept in the browser tab (no cookies).

**Terminal**
- `full`, `summary` or `curl` output. Secrets are masked by default, and CI defaults to `summary`.

**Options**
- `maxEntries` (default 50), `maxBodySize`, `bodyTimeoutMs`, `ignore`, `redact*`, `onEntry`, `dashboardToken`, `dashboardHosts`, `dashboardPath`, `allowInProduction`.
- Environment variables: `NEXT_FETCH_INSPECTOR`, `NEXT_FETCH_INSPECTOR_LOG`, `NEXT_FETCH_INSPECTOR_TOKEN`.

**Compatibility**
- Next.js 13.4 → 16 (including `cacheComponents`), Turbopack and webpack, Node.js ≥ 20.9. Zero dependencies.

**Quality**
- 42 automated tests, plus end-to-end checks on Next.js 16.4. See [docs/testing.md](./docs/testing.md) and [docs/security.md](./docs/security.md).
