# Security review

next-fetch-inspector captures server-side traffic, including real tokens, cookies and personal data. It was reviewed three times during development (0.2.0, 0.3.0, 0.3.1).

Every finding was **reproduced with a real attack probe first**, then fixed. Each fix has a regression test, listed in [testing.md](./testing.md). For the short threat model, see [SECURITY.md](../SECURITY.md).

## Design decisions

1. **The dashboard shows real values.** It's a Network tab for the server, and its whole purpose is to give a backend developer a cURL that reproduces the request exactly. So access control matters more than masking there.
2. **Things that leave the machine easily are masked by default.** That covers the terminal (CI logs, screen shares), `onEntry` (log shippers), the default HAR, and "Copy redacted".
3. **Development only by default.** In production the dashboard is always 404. `allowInProduction` enables terminal logging, `onEntry` and `getEntries()` only.

## Findings

### Review 1 (0.2.0)

| # | Severity | Finding (as reproduced) | Fix |
| --- | --- | --- | --- |
| 1 | 🔴 Critical | **Dashboard readable by anyone on the same network.** `next dev` listens on all interfaces, and Next.js forwards client-supplied `Host` / `X-Forwarded-For` unchanged, so a "localhost only" check is spoofable. Reproduced from a LAN IP with `Host: localhost`. | Random 192-bit token, printed only in the terminal, exchanged for an `HttpOnly; SameSite=Strict` cookie scoped by port. Constant-time comparison. |
| 2 | 🟠 High | **Secrets in request / response bodies** (`password`, `access_token`, `client_secret`) were shown in full. | Name-pattern masking of JSON (deep), urlencoded and multipart bodies, in both directions. |
| 3 | 🟠 High | **Header list too narrow**: `x-goog-api-key`, `user:pass@` in URLs, `Location` with `?code=` leaked. | Pattern-based header / query matching, URL credentials, and `Location` / `Referer` / `Link` masking. |
| 4 | 🟠 High | **Shell injection through the copied cURL**: the HTTP method was unquoted, so `GET; touch /tmp/PWNED; echo` produced a runnable command. | Every value is single-quoted with `'` escaped, including the method. |
| 5 | 🟡 Medium | **Terminal escape injection**: an upstream API could send ESC / OSC sequences (clipboard write via OSC 52, screen clear). | All untrusted text is sanitized before printing, and control characters are shown as `\e` / `\uXXXX`. |
| 6 | 🟡 Medium | Clickjacking and cross-site writes (CSRF) on the dashboard. | `X-Frame-Options: DENY`, CSP `frame-ancestors 'none'`. POST requires `application/json` (which forces a preflight) and the cookie. A query token isn't accepted for writes. |
| 7 | 🟡 Medium | The dashboard was reachable in production with `allowInProduction`. | Route is always 404 in production. |

### Review 2 (0.3.0): redesign

Data is stored **raw** and masked **when shown**, so the dashboard can show real values (decision 1) while the terminal and shared exports stay masked (decision 2). Added: **Copy redacted**, **Hide secrets**, and **Export HAR** sanitized vs with secrets.

### Review 3 (0.3.1)

| # | Severity | Finding (as reproduced) | Fix |
| --- | --- | --- | --- |
| 8 | 🟠 High | A user RegExp with `/g` in `redactBodyKeys` matched every other call, so **secrets leaked in 2 of 4 requests**. | `g` / `y` flags are stripped from user patterns. |
| 9 | 🟡 Medium | `#access_token=…` in an OAuth `Location` fragment leaked in masked views. | Fragment parameters are masked too. |
| 10 | 🟡 Medium | A password containing `@` (`user:p@ss@host`) partially leaked. | Greedy userinfo match up to the last `@`. |
| 11 | 🟡 Medium | CSP allowed `'unsafe-inline'` scripts. | Per-response nonce. |
| 12 | 🟢 Low | A malformed cookie crashed the route (500). | Treated as missing (401). |
| 13 | 🟢 Low | No warning for a weak `NEXT_FETCH_INSPECTOR_TOKEN`. | Warns when shorter than 32 characters. |
| 14 | 🟢 Low | The locked page reflected the path without escaping. | HTML-escaped. |

The same review fixed correctness bugs that made the tool show something different from what was sent: lowercase `patch`, `Request` + `init.headers`, `Blob` content type, streaming `Request` bodies delayed by up to 5 s, and truncated bodies replayed silently. See the [changelog](../CHANGELOG.md).

## Verified protections

| Attack | Result |
| --- | --- |
| Open the dashboard from another device on the network | 401 |
| …with `Host: localhost` and `X-Forwarded-For: 127.0.0.1` | 401 |
| DNS rebinding to `127.0.0.1` | No cookie for the attacker's origin → 401 |
| Cross-site `POST` (form, `no-cors`) | 415 (needs JSON → preflight fails) and no cookie (`SameSite=Strict`) |
| Embedding in an iframe | Blocked by `X-Frame-Options` / `frame-ancestors` |
| XSS through captured headers / bodies | UI uses `textContent` only; CSP blocks any non-nonce script |
| Malicious API sends terminal escape codes | Printed as visible text |
| Copied cURL with a crafted method / body | Quoted; runs only `curl` |
| Production build | Dashboard 404, nothing captured unless `allowInProduction` |

## Known limits

- Masking is **name-based**. A secret under an innocent key, or inside free text (such as an error message), is not detected. Add your own names with `redactBodyKeys` / `redactHeaders` / `redactQueryParams`.
- Anyone who can read your terminal or `.next/cache/next-fetch-inspector/token` can open the dashboard.
- With `allowInProduction`, the last `maxEntries` requests are kept in memory **with real values**.
- `redact: false` puts real values in your terminal; `dashboardToken: false` opens the dashboard to your network.

## Reporting a vulnerability

Please use GitHub's **private vulnerability reporting** (Security → Report a vulnerability) on [the repository](https://github.com/AhmedNnasser11/next-fetch-inspector), not a public issue.
