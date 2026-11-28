# Changelog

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
