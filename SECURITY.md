# Security

next-fetch-inspector is a development tool. It shows your server-side requests exactly as sent, so the dashboard is private to you by design:

- **Development only.** The dashboard route is 404 in production.
- **Private link.** The dashboard opens from a link with a random token, printed only in your terminal. The token lives in that browser tab only. No cookies are used, so other scripts and pages on `localhost`, other websites, and other devices on your network can't read the data.
- **Masked where it travels.** The terminal, `onEntry`, "Copy redacted", the default HAR export and "Hide secrets" mask tokens, cookies and passwords.
- **Safe cURL.** Copied commands are quoted so that pasting them only replays the request.
- **Safe output.** Control characters from captured data are made visible, so they can't affect your terminal.

Full details, and how each protection is tested: [docs/security.md](./docs/security.md).

## Reporting a vulnerability

Please use GitHub's **private vulnerability reporting** on this repository (Security → Report a vulnerability) rather than a public issue. You'll get a reply as soon as possible.
