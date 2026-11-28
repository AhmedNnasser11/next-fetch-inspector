# Security

`next-fetch-inspector` records server-side HTTP traffic, which can include credentials and personal data. This document describes what it protects against and what it doesn't.

## Threat model

| Threat | Mitigation |
| --- | --- |
| Someone on the same network opens `http://<your-ip>:3000/fetch-inspector`. `next dev` listens on all interfaces. | The dashboard needs a random 192-bit token that is printed only in your terminal. Next.js forwards client `Host` / `X-Forwarded-For` unchanged, so "is it localhost?" checks are not used. They can be spoofed. |
| A malicious website you visit reads or changes the dashboard (CSRF, DNS rebinding). | The token travels as an `HttpOnly; SameSite=Strict` cookie, scoped by port. A rebound origin never has it. Writes must be `POST` with `Content-Type: application/json`, which needs a CORS preflight that the route doesn't grant. A token in the query string is not accepted for writes. |
| Clickjacking or embedding the dashboard. | `X-Frame-Options: DENY`, CSP `frame-ancestors 'none'`. |
| XSS from captured data (headers, bodies, URLs). | The UI renders everything with `textContent`, never `innerHTML`. CSP `default-src 'none'`, `connect-src 'self'`, and `script-src` allows only the page's own script through a per-response nonce (no `'unsafe-inline'`). |
| A hostile upstream API injects escape sequences (clipboard via OSC 52, screen clearing, bidi tricks) into your terminal. | Every untrusted string is sanitized before printing: control characters become visible `\e` / `\uXXXX`. |
| A copied cURL command runs extra shell commands. | Every value, including the HTTP method, is single-quoted with `'` escaped. |
| Secrets leak through logs, screen shares or shared HAR files. | Captured data is stored exactly as sent and masked **when it is shown**. Masking also covers `#access_token=…` fragments (OAuth implicit flow), `user:p@ss@host` URLs, and plain-text `a=1&password=…` bodies. User-supplied RegExps with `/g` or `/y` are made stateless, so they match every time. Masked by default: terminal output, `onEntry`, the default HAR export, "Copy redacted", and the dashboard when "Hide secrets" is on. Shown in full: the dashboard (token-protected, like your browser's Network tab), "Copy cURL", and "Export HAR (with secrets)". Masking is name-based and covers headers, query params, URL credentials, `Location`-style headers, and JSON / form / multipart fields in request **and** response bodies. |
| Accidentally running in production. | Off unless `NODE_ENV !== 'production'`. The dashboard is always 404 in production. |
| Memory growth / slow requests. | Ring buffer (`maxEntries`). Bodies are read from a clone, up to `maxBodySize` and for at most `bodyTimeoutMs`. Your code never waits for the inspector. |

## Not covered

- Redaction works on *names*. A secret stored under an innocent key (`{"data": "sk_live_…"}`) or inside free text is not detected. Add your own names to the `redact*` options.
- Anyone who can read your terminal output or `.next/cache/next-fetch-inspector/token` can open the dashboard.
- The dashboard shows real tokens to anyone with the dashboard token. That is the point: it reproduces requests exactly. Treat a cURL copied from it like a password if it carries production credentials.
- `redact: false` puts real values in your terminal. `dashboardToken: false` opens the dashboard to your whole network. Use them only on a machine nobody else can reach.
- `allowInProduction: true` records in production: terminal and `onEntry` (masked unless `redact: false`), plus the in-memory buffer readable with `getEntries()`. That buffer holds real values, up to `maxEntries`. The dashboard route stays 404 in production.
- Data is kept in memory in the dev server process and is never written to disk, except the HAR you export yourself.

## Reporting

Please report vulnerabilities privately through the repository's security advisory page, not in a public issue.
