# Changelog

## 0.3.1 docs
- Full documentation in `docs/`: getting started, configuration, dashboard, how it works, testing, security review, FAQ, with screenshots.
- `llms.txt`, package metadata, and a link to the playground repo.

## 0.3.1: final review

**Security**
- Masking: `#access_token=…` in URL fragments (e.g. OAuth redirects in `Location`), passwords containing `@`, and `a=1&password=…` text bodies.
- A user RegExp with `/g` in `redact*` or `ignore` used to match only every other time, so secrets leaked in half the requests. Fixed.
- Dashboard CSP: `script-src` uses a per-response nonce instead of `'unsafe-inline'`. The locked page escapes the path.
- A malformed `nfi_token_*` cookie no longer crashes the route (500).
- Warns if `NEXT_FETCH_INSPECTOR_TOKEN` is shorter than 32 characters.

**Correctness**
- Methods are shown as fetch sends them. `fetch(url, { method: 'patch' })` really sends lowercase `patch` (most servers answer 405), so it's shown that way, with a warning. It used to be displayed as `PATCH`, hiding the bug.
- `fetch(request, { headers })` shows only the headers really sent (init headers *replace* the Request's).
- Blob bodies show the Blob's own Content-Type (no false "JSON without Content-Type" warning).
- A streaming `Request` body is read in the background. It used to hold back the real request for up to 5s.
- Request bodies over `maxBodySize` add a warning, and a `# ⚠ … body was cut` line to the cURL.
- `export const dynamic` removed from the docs. It breaks the build with Next 16 `cacheComponents` and isn't needed.
- JSON keys named `__proto__` are kept as normal keys when masking.

**UX / performance**
- Keeps the last **50** requests in memory by default (was 200). Change it with `maxEntries`.
- Pause / Resume shows a yellow bar in the dashboard and prints a line in the terminal.
- The dashboard link is printed even with `log: false`.
- Finished entries' views are cached, so polling doesn't re-run masking and cURL generation every second.
- Data versions include a boot id, so a restarted dev server never looks "unchanged" to an open dashboard.

## 0.3.0: real values in the dashboard

- The dashboard shows requests **exactly as sent**, tokens and cookies included, like the browser's Network tab. **Copy cURL** reproduces the request 1:1 for the backend developer.
- New **Copy redacted** button, **Hide secrets** toggle (for screen sharing), and two HAR exports like Chrome: sanitized (default) and **with secrets**.
- Terminal output and `onEntry` stay masked by default. `redact: false` shows real values there too.
- Data is stored raw and masked when shown (`getEntries({ redacted })`, `viewEntry()`).

## 0.2.0: security review

**Security**
- Dashboard now requires a random token printed in the terminal (cookie `HttpOnly; SameSite=Strict`). Previously anyone on the same network could read captured traffic, because `next dev` listens on all interfaces.
- Dashboard: CSP, `X-Frame-Options: DENY`, `nosniff`, `no-referrer`. `POST` needs `application/json`. Always 404 in production.
- Redaction rewritten to match name patterns. Now also covers request/response **bodies** (JSON, urlencoded, multipart), `user:pass@` in URLs, `Location`/`Referer`/`Link` headers, URLs echoed in error messages, and many more header names (`x-goog-api-key`, `x-amz-security-token`…).
- Terminal output strips escape sequences from untrusted data.
- cURL: the HTTP method is quoted (it could inject shell commands before).

**Fixes**
- `URLSearchParams` bodies were labelled as plain text.
- Request bodies from `Request` objects are read with a size limit.
- Streaming responses stop being read after `bodyTimeoutMs` (5s), so their entries complete.
- Custom `ignore` no longer drops the built-in Next.js ignores.
- "Called from" works with Windows paths and `file://` URLs.
- Redirects are detected even when Next.js' fetch hides `response.redirected`.
- The dashboard only downloads data when something changed (it used to re-download everything every second).
- `NEXT_FETCH_INSPECTOR_LOG` is validated.

**Breaking**
- Node ≥ 20.9 (same as Next.js 15/16).
- `redactHeaders` / `redactQueryParams` arrays are now *added* to the defaults. Use `false` or `redact: false` to turn masking off.

## 0.1.0
- First release.
