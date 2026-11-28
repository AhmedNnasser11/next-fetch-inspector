# Security design

next-fetch-inspector shows your server-side requests exactly as they were sent, real tokens included. That's what makes the cURL reproducible. So it was designed around one rule: **that data is shown to you, and only to you, only in development.**

Every protection below is covered by an automated test ([testing.md](./testing.md)). Each one was also checked end to end on a real Next.js 16 app.

## Where your data is shown

| Place | Shows | Why |
| --- | --- | --- |
| Dashboard | Real values | It's your Network tab for the server |
| Copy cURL / Export HAR (with secrets) | Real values | So the backend developer can reproduce the request exactly |
| Copy redacted / Export HAR / Hide secrets | Secrets masked | For issues, chat and screen sharing |
| Terminal / `onEntry` | Secrets masked (unless `redact: false`) | Terminal output often ends up in shared places |

Requests are kept in memory only: the last 50 by default (`maxEntries`). Nothing is written to disk except the dashboard token and HAR files you export yourself.

## Dashboard access

- **Development only.** The dashboard route answers 404 whenever `NODE_ENV=production`.
- **A private link.** When `next dev` starts, the terminal prints `…/fetch-inspector#token=…`. The token is random (192 bits) and is part of the link's `#fragment`, which browsers never send to a server, so it doesn't show up in request logs.
- **This tab only.** The dashboard keeps the token in the tab's `sessionStorage` and sends it as an `Authorization: Bearer` header. There are no cookies, so:
  - Other pages and scripts running on `localhost`, including your app's own client-side code and its packages, **cannot read the dashboard data**.
  - Other websites can't use your browser to read or change it.
  - Devices on your network can't see it either. `next dev` listens on your whole network, so this matters.
- **Hardened page.**
  - Content-Security-Policy with a per-response nonce (`default-src 'none'`).
  - It can't be framed (`frame-ancestors 'none'`, `X-Frame-Options: DENY`).
  - `Cross-Origin-Opener-Policy` and `-Resource-Policy: same-origin`, `nosniff`, `no-referrer`, `no-store`.
  - All captured text is rendered as text, never as HTML.
- **Writes** (Clear / Pause) require `POST` with `application/json` and the token.
- **With `dashboardToken: false`** (for isolated setups), only `localhost` / `127.0.0.1` / `[::1]` host names, plus any you list in `dashboardHosts`, are answered.

## Masking

Masking is by name, so it catches new header and field names automatically. It covers:

- **Headers:** `Authorization`, cookies, and any name containing `token`, `secret`, `password`, `api-key`, `signature`, `session`, `csrf`…
- **URLs:** `user:password@`, sensitive query **and** `#fragment` parameters (e.g. OAuth `access_token`), and `Location` / `Referer` / `Link` headers.
- **Bodies, in requests and responses:** JSON (nested), urlencoded, multipart and `a=1&b=2` text fields such as `password`, `access_token`, `client_secret`, `otp`, `cvv`.
- **Shared views:** your home folder is shown as `~`.

Add your own names with `redactHeaders`, `redactQueryParams` and `redactBodyKeys` ([configuration](./configuration.md)).

## Copy cURL is safe to paste

The copied command replays the request and does nothing else:

- Every value is quoted for bash/zsh, including the HTTP method.
- Text with control characters uses `$'…'` quoting. It pastes as plain text and still replays the exact bytes.
- A URL is never read as a curl option (`--url`), and `[]` / `{}` are never expanded (`--globoff`).
- Form fields are sent as text (`--form-string`), even if they start with `@` or `<`.
- Files are referenced as `@REPLACE_WITH_FILE_PATH`, so curl never picks up a local file on its own.
- A body bigger than `maxBodySize` is labelled with a `# ⚠` line.

## Safe terminal output

Captured text is printed with control characters made visible (`\e`, `\uXXXX`). Single-line fields also escape newlines, so an API response or URL can't change your terminal or add fake log lines.

## Options that change these defaults

| Option | Effect |
| --- | --- |
| `redact: false` | Real values in the terminal and `onEntry` too |
| `dashboardToken: false` | No token, for isolated environments (localhost host names only) |
| `allowInProduction: true` | Also records in production (terminal, `onEntry`, `getEntries()`). The dashboard route stays 404. |

## Reporting

Found something? Please use GitHub's **private vulnerability reporting** (Security → Report a vulnerability) on [the repository](https://github.com/AhmedNnasser11/next-fetch-inspector).
