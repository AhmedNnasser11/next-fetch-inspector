# next-fetch-inspector: a Network tab for server-side fetch in Next.js

[![npm version](https://img.shields.io/npm/v/next-fetch-inspector.svg)](https://www.npmjs.com/package/next-fetch-inspector)
[![CI](https://github.com/AhmedNnasser11/next-fetch-inspector/actions/workflows/ci.yml/badge.svg)](https://github.com/AhmedNnasser11/next-fetch-inspector/actions/workflows/ci.yml)
[![tests](https://img.shields.io/badge/tests-42%20passing-brightgreen.svg)](./docs/testing.md)
[![Next.js](https://img.shields.io/badge/Next.js-13.4%20→%2016-black.svg)](https://nextjs.org)
[![zero dependencies](https://img.shields.io/badge/dependencies-0-blue.svg)](./package.json)
[![license: MIT](https://img.shields.io/badge/license-MIT-yellow.svg)](./LICENSE)

**next-fetch-inspector is a development-only tool that shows every `fetch()` your Next.js server makes, with its request, response and a ready-to-run cURL command.** It covers Server Components, Route Handlers, Server Actions and `generateMetadata`, none of which show up in the browser's Network tab.

You get it in your terminal and in a local dashboard. Copy the exact request as cURL and send it to your backend developer, and they can reproduce the bug in one paste.

> [!IMPORTANT]
> **Works with `fetch()` only.** It records calls made with `fetch` (and libraries built on it, like `ky` and `ofetch`). Requests made with **axios**, `got`, `node-fetch` or Node's `http`/`https` modules don't go through `fetch`, so they won't show up.

![next-fetch-inspector dashboard showing server-side fetch requests in Next.js, with a warning for a JSON body sent without Content-Type](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/dashboard-warning.png)

**Try it in 1 minute:** clone the [playground repo](https://github.com/AhmedNnasser11/next-fetch-inspector-playground). It's a Next.js 16 app with a mock API and 21 buttons for GET / POST / PUT / PATCH / DELETE, covering both success and error cases.

---

## Contents

- [Why: the problem it solves](#why-the-problem-it-solves)
- [Features](#features)
- [Quick start](#quick-start)
- [Screenshots](#screenshots)
- [How it compares](#how-it-compares)
- [Configuration](#configuration)
- [Is it safe?](#is-it-safe)
- [FAQ](#faq)
- [Documentation](#documentation)
- [Credits](#credits)

## Why: the problem it solves

When a Next.js Server Component calls `fetch()`, the request runs in **Node.js**, not the browser. Chrome DevTools never sees it. When an API call fails on the server, you usually end up adding `console.log` everywhere to find out:

- What URL, headers and body were actually sent?
- What did the API answer?
- Did the request even reach the network, or did the **Next.js cache** answer it?
- How do I give the backend developer something they can run?

Next.js' built-in [`logging.fetches`](https://nextjs.org/docs/app/api-reference/config/next-config-js/logging) prints only the URL and cache status. `next dev --inspect` gives you a debugger but no Network tab for server requests. **next-fetch-inspector fills that gap.**

## Features

- **Every server-side `fetch()` captured**: method, URL, status, duration, request and response headers and bodies.
- **The file and line that made the call**, e.g. `app/page.tsx:9:23`, resolved through source maps under Turbopack.
- **Copy as cURL, exactly as sent.** Tokens, cookies and body are included, so the request can be reproduced 1:1.
- **Copy redacted.** The same cURL with secrets masked, for issues and chat.
- **Next.js cache awareness**: `⚡ served by the Next.js cache — no network request was made`.
- **Hints for common mistakes**:
  - JSON sent without `Content-Type: application/json`
  - relative URLs on the server
  - HTML returned instead of JSON
  - lowercase `patch`
  - redirects
  - `ECONNREFUSED`, DNS, TLS and timeout errors
- **Dashboard** at `/fetch-inspector`:
  - filters and keyboard navigation
  - Pause / Resume
  - Hide secrets (for screen sharing)
  - dark mode
  - **Export HAR**, sanitized or with secrets, which you can drop into Chrome DevTools
- **Development only.** It does nothing in production unless you opt in, and the dashboard is always 404 there.
- **Zero dependencies.** Works with Next.js 13.4 → 16, Turbopack and webpack, Node.js and Edge.

## Quick start

Setup takes **3 files** and about 2 minutes:

> [!NOTE]
> Your server code must call `fetch()`. axios and other non-fetch clients are not captured.

![Where each file goes: instrumentation.ts at the project root, app/fetch-inspector/route.ts, and the logging option in next.config.ts](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/setup.png)

```text
your-next-app/
├── app/
│   ├── layout.tsx
│   ├── page.tsx
│   └── fetch-inspector/
│       └── route.ts          ← ② new: the dashboard
├── instrumentation.ts        ← ① new: turns the inspector on
├── next.config.ts            ← ③ edit: hide the dashboard's own requests from the log
└── package.json
```

> **Using a `src/` folder?** Then the files go in `src/instrumentation.ts` and `src/app/fetch-inspector/route.ts`. `next.config.ts` always stays at the project root.

### 0. Install

```bash
npm i -D next-fetch-inspector
# pnpm add -D next-fetch-inspector · yarn add -D next-fetch-inspector · bun add -d next-fetch-inspector
```

### ① Turn it on: `instrumentation.ts`

Create this file **at the project root**, next to `package.json`, not inside `app/`:

```ts
// instrumentation.ts
export async function register() {
  if (process.env.NODE_ENV === 'development') {
    await import('next-fetch-inspector/register')
  }
}
```

That's enough for the terminal: every server-side `fetch()` now prints a short line (method, URL, status, time and the file that called it). The full request, response and cURL are in the dashboard.

Want more or less in the terminal? Pass `log` to `install()`:

| `log` | What the terminal shows for each request |
|---|---|
| `'summary'` (default) | One short block: method, URL, status, time, source file, warnings |
| `'curl'` | The summary plus the cURL command |
| `'full'` | Everything: headers, bodies and cURL |
| `false` | Nothing (only the dashboard link at startup) |

```ts
const { install } = await import('next-fetch-inspector')
install({ log: 'curl' })
```

### ② Add the dashboard: `app/fetch-inspector/route.ts`

Create the folder `fetch-inspector` inside `app/`, and a `route.ts` file in it:

```ts
// app/fetch-inspector/route.ts
export { GET, POST } from 'next-fetch-inspector/route'
```

### ③ Keep the terminal quiet: `next.config.ts`

The dashboard refreshes itself while it's open, and Next.js logs every request it receives. This line hides those requests from your terminal:

```ts
// next.config.ts
import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  logging: {
    incomingRequests: { ignore: [/\/fetch-inspector/] },
  },
}

export default nextConfig
```

<details>
<summary>Already have a <code>next.config</code>? Or using <code>next.config.js</code> / <code>.mjs</code>?</summary>

Just add the `logging` key to the config you already have:

```js
// next.config.mjs
/** @type {import('next').NextConfig} */
const nextConfig = {
  // ...your existing options
  logging: {
    incomingRequests: { ignore: [/\/fetch-inspector/] },
  },
}

export default nextConfig
```

If you already have a `logging` key (e.g. `logging: { fetches: { fullUrl: true } }`), add `incomingRequests` next to what's there.

> [!NOTE]
> **On Next.js 14?** Use `next.config.mjs` (Next 14 doesn't read `next.config.ts`) and turn on the instrumentation hook, which Next 15+ has on by default:
>
> ```js
> // next.config.mjs
> const nextConfig = {
>   experimental: { instrumentationHook: true },
>   logging: { incomingRequests: { ignore: [/\/fetch-inspector/] } },
> }
> export default nextConfig
> ```

</details>

### ④ Run it

```bash
npm run dev
```

The terminal prints a private link:

![The terminal after npm run dev, with the next-fetch-inspector dashboard link highlighted: http://localhost:3000/fetch-inspector#token=…](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/terminal-link.png)

**Open that link.** Now load any page of your app that calls `fetch()` on the server. The request shows up in the dashboard and in the terminal. The token stays in that browser tab; for a new tab, open the link again.

**Not seeing anything?** Check that `instrumentation.ts` is at the root (or in `src/`), not inside `app/`, then restart `npm run dev`. More fixes: [troubleshooting](./docs/getting-started.md#troubleshooting).

## Screenshots

**Terminal.** Every request with its source, warnings, bodies and cURL:

![Terminal output of next-fetch-inspector showing a 415 error with a Content-Type warning, a Next.js cache hit, and ECONNREFUSED with a hint](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/terminal.png)

**Copy cURL.** The real request, ready for the backend developer:

![Dashboard cURL tab with Copy cURL and Copy redacted buttons](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/dashboard-curl.png)

**Errors with hints:**

![Dashboard overview of a failed fetch with a connection refused hint](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/dashboard-error.png)

<details>
<summary>More screenshots: response viewer, Hide secrets, Pause, dark mode, locked page</summary>

![Response tab showing a 404 JSON body](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/dashboard-response.png)
![Hide secrets mode masking Authorization and API key headers](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/dashboard-hide-secrets.png)
![Paused recording banner](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/dashboard-paused.png)
![Dark mode dashboard](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/dashboard-dark.png)
![Locked dashboard without the token](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/locked.png)

</details>

## How it compares

| | next-fetch-inspector | Next.js `logging.fetches` | `next dev --inspect` | next-fetch-har | next-axios-network |
| --- | :---: | :---: | :---: | :---: | :---: |
| Works with the App Router | ✅ | ✅ | ✅ | ❌ wraps `_app` (Pages Router) | — |
| Native `fetch` | ✅ | ✅ | ✅ | ✅ | ❌ axios only |
| Request / response headers & bodies | ✅ | ❌ | ❌ | ✅ | ✅ |
| Copy as cURL | ✅ | ❌ | ❌ | — | — |
| Shows file:line of the call | ✅ | ❌ | ❌ | — | — |
| Detects Next.js cache hits | ✅ | ✅ | ❌ | — | — |
| Hints for common mistakes | ✅ | ❌ | ❌ | — | — |
| HAR export | ✅ | ❌ | ❌ | ✅ | — |
| Setup | `instrumentation.ts` | `next.config` | CLI flag | wrap `_app` | webpack plugin + extra process |

"—" means not documented by that project. Check its README for the current state.

## Configuration

```ts
// instrumentation.ts
export async function register() {
  if (process.env.NODE_ENV === 'development') {
    const { install } = await import('next-fetch-inspector')
    install({
      log: 'summary',                 // 'summary' (default) | 'curl' | 'full' | false
      maxEntries: 50,                 // requests kept in memory (default 50)
      ignore: ['/health'],            // added to the built-in Next.js ignores
      redactBodyKeys: ['iban'],       // extra secret field names (terminal & shared exports)
    })
  }
}
```

Every option, the environment variables, and the TypeScript types: → [docs/configuration.md](./docs/configuration.md)

## Is it safe?

Yes. It was designed so that your data is shown to you, and only to you, only in development:

- **Development only.** `register` does nothing when `NODE_ENV=production`, and the dashboard route is 404 in production.
- **A private link.** The dashboard opens from a link with a random token, printed only in your terminal. The token stays in that browser tab, and no cookies are used. Other pages and scripts on `localhost`, other websites, and other devices on your network can't read the data.
- **Real values where you need them, masked where they travel.** The dashboard and "Copy cURL" show real values, like your browser's Network tab. The terminal, the default HAR export and "Copy redacted" mask tokens, cookies and passwords.
- **Safe to paste.** Copied cURL commands only replay the request, and terminal output can't be affected by captured data.

Every protection has an automated test. Details: [docs/security.md](./docs/security.md)

## FAQ

**Why don't I see my server-side fetch requests in Chrome DevTools?**
Server Components, Route Handlers and Server Actions run in Node.js on the server. The browser only receives the result. next-fetch-inspector records those requests on the server and shows them in your terminal and a local dashboard.

**How do I log the full request and response of `fetch` in Next.js?**
Install `next-fetch-inspector` as a dev dependency and import `next-fetch-inspector/register` from `instrumentation.ts` in development. Every server-side `fetch` is then printed with headers, bodies and a cURL command.

**How do I get a cURL command for a fetch made by my Next.js server?**
Open the dashboard, select the request, and click **Copy cURL**. It contains the exact URL, headers (including `Authorization`) and body that were sent.

**Is the response served from the Next.js cache or from the network?**
The inspector tells you. Cache hits are marked `⚡ served by the Next.js cache — no network request was made`.

**Does it work in production?**
It's made for `next dev`. If you need records from production, `allowInProduction: true` turns on terminal logging, `onEntry` and `getEntries()`. The dashboard stays a development-only page. For this, drop the `NODE_ENV === 'development'` check around `install()` in `instrumentation.ts`.

**Does it work with axios?**
No. It records `fetch()` only.

**Does it slow my app down?**
Responses are cloned and read in the background, so your code never waits. Bodies are capped (`maxBodySize`), and only the last 50 requests are kept.

More: [docs/faq.md](./docs/faq.md)

## Documentation

| Guide | What's inside |
| --- | --- |
| [Getting started](./docs/getting-started.md) | Install, `instrumentation.ts`, dashboard, first request |
| [Configuration](./docs/configuration.md) | Every option, env vars, TypeScript types |
| [Dashboard](./docs/dashboard.md) | Tabs, Copy cURL vs Copy redacted, HAR, Pause, keyboard |
| [How it works](./docs/how-it-works.md) | Fetch wrapping, cache detection, source maps |
| [Testing](./docs/testing.md) | 42 automated tests, end-to-end checks, how to run them |
| [Security](./docs/security.md) | How your data is protected, and how each protection is tested |
| [FAQ](./docs/faq.md) | Common questions and troubleshooting |
| [Changelog](./CHANGELOG.md) | Release history |
| [العربية](./README.ar.md) | شرح بالعربي |

**Playground:** [AhmedNnasser11/next-fetch-inspector-playground](https://github.com/AhmedNnasser11/next-fetch-inspector-playground). A Next.js 16 app with a CRUD mock API and 21 success and error scenarios to try every feature.

## Requirements

- Next.js ≥ 13.4 (App Router + `instrumentation.ts`). On 13.4–14, set `experimental.instrumentationHook: true`. Tested on **Next.js 14.2, 15.5 and 16.4**, with Turbopack and webpack.
- Node.js ≥ 20.9. **≥ 20.16 recommended**, for source locations and a dashboard token that survives restarts.

## Credits

Built by [Ahmed Nasser](https://github.com/AhmedNnasser11) with **Claude Opus 5.5** (Anthropic): design, implementation, security review and tests.

Contributions welcome. Run `npm test` before opening a PR. MIT License.
