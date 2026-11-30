# Getting started with next-fetch-inspector

This guide takes you from zero to seeing your first server-side `fetch()` in about two minutes.

> [!IMPORTANT]
> **Works with `fetch()` only.** axios, `got`, `node-fetch` and Node's `http`/`https` aren't captured.

> Want to try it without touching your project? Clone the [playground](https://github.com/AhmedNnasser11/next-fetch-inspector-playground) and run `npm install && npm run dev`.

## The 3 files you'll touch

![Where each file goes](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/setup.png)

```text
your-next-app/
├── app/
│   └── fetch-inspector/
│       └── route.ts          ← ② new: the dashboard
├── instrumentation.ts        ← ① new: turns the inspector on
└── next.config.ts            ← ③ edit: hide the dashboard's own requests from the log
```

| Your project uses | ① instrumentation | ② dashboard route | ③ config |
| --- | --- | --- | --- |
| `app/` at the root | `instrumentation.ts` | `app/fetch-inspector/route.ts` | `next.config.ts` (root) |
| `src/app/` | `src/instrumentation.ts` | `src/app/fetch-inspector/route.ts` | `next.config.ts` (root) |
| JavaScript | `instrumentation.js` | `app/fetch-inspector/route.js` | `next.config.js` / `.mjs` |

## Step 0: Install

```bash
npm i -D next-fetch-inspector
# or: pnpm add -D next-fetch-inspector / yarn add -D next-fetch-inspector / bun add -d next-fetch-inspector
```

## Step ①: Turn it on (`instrumentation.ts`)

Next.js calls `register()` once when the server starts, before any request is handled. That's where the inspector wraps `fetch`.

Create `instrumentation.ts` **at the project root**, next to `package.json`. It goes inside `src/` only if you use a `src` folder. **Never put it inside `app/`.**

```ts
// instrumentation.ts
export async function register() {
  if (process.env.NODE_ENV === 'development') {
    await import('next-fetch-inspector/register')
  }
}
```

> Already have an `instrumentation.ts` (e.g. for Sentry or OpenTelemetry)? Add the `if` block inside your existing `register()` function.

## Step ②: Add the dashboard (`app/fetch-inspector/route.ts`)

Inside `app/`, create a folder named `fetch-inspector`, and in it a file named `route.ts`:

```ts
// app/fetch-inspector/route.ts
export { GET, POST } from 'next-fetch-inspector/route'
```

That single line is the whole file.

> - The folder name is the URL: `app/fetch-inspector/` → `/fetch-inspector`. Any name works, except ones that start with `_` (Next.js treats `_folders` as private). If you change it, set `dashboardPath` so the printed link matches.
> - You don't need `export const dynamic = 'force-dynamic'`. Next.js 16 rejects it when `cacheComponents` is on.

## Step ③: Keep the terminal quiet (`next.config.ts`)

While the dashboard is open, it keeps asking the server for new requests, and Next.js prints every incoming request (`GET /fetch-inspector?format=json… 200 in 9ms`). This hides those lines and leaves the rest of your logs alone:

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

If you already have a config, just add the `logging` key next to your other options. If you already have `logging` (e.g. `fetches: { fullUrl: true }`), add `incomingRequests` inside it. With `next.config.js` / `.mjs`, the same object works without the type import.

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

## Step ④: Run it and open the link

```bash
npm run dev
```

The terminal prints a private link:

![The terminal after npm run dev, with the dashboard link highlighted](./images/terminal-link.png)

Open that link, then load any page of your app that calls `fetch()` on the server. The request shows up in the dashboard, and in the terminal like this:

![Terminal output](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/terminal.png)

Each terminal block shows:

| Line | Meaning |
| --- | --- |
| `┌ fetch POST http://…  415 …  1.3ms` | Method, URL, status and time until the response headers arrived |
| `from app/actions/scenarios.ts:84:14` | The file and line in **your** code that called `fetch` |
| `⚡ served by the Next.js cache` | Next.js answered from its cache, and no request left your machine |
| `⚠ …` | A hint about a likely mistake |
| `next: {"revalidate":30,"tags":["todos"]}` | The Next.js cache options you passed |
| `Request headers / body`, `Response headers / body` | What was sent and received. Secrets are masked in the terminal |
| `cURL` | A command that replays the request |

The token stays in that browser tab, so reloading works. To use the dashboard in another tab, open the link again. The link stays the same across restarts, so you can bookmark it.

If you open `/fetch-inspector` without the link, you'll see this:

![Locked dashboard](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/locked.png)

→ Next: [Dashboard guide](./dashboard.md) · [Configuration](./configuration.md)

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Nothing is logged | Check that `instrumentation.ts` is at the root (or in `src/`), not inside `app/`, and restart `next dev`. |
| Terminal full of `GET /fetch-inspector?format=json…` | Add the `logging.incomingRequests.ignore` option from Step ③ and restart `next dev`. |
| "Open the link from your terminal" | Open the `#token=…` link printed when `next dev` starts. The token is also in `.next/cache/next-fetch-inspector/token`. |
| Dashboard 404 | The route file must be `app/fetch-inspector/route.ts`, or set `dashboardPath` if you used another path. It's always 404 in production. |
| No `from …` line | Use Node.js ≥ 20.16. Under `--webpack`, only the file is shown, without a line number. |
| Request never appears | It may be ignored (Next.js internals, or your `ignore` list), recording may be paused, or it isn't a `fetch` (e.g. axios). |
