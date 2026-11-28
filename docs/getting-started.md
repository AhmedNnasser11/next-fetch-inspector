# Getting started with next-fetch-inspector

This guide takes you from zero to seeing your first server-side `fetch()` in about two minutes.

> Want to try it without touching your project? Clone the [playground](https://github.com/AhmedNnasser11/next-fetch-inspector-playground) and run `npm install && npm run dev`.

## 1. Install as a dev dependency

```bash
npm i -D next-fetch-inspector
# or: pnpm add -D next-fetch-inspector / yarn add -D next-fetch-inspector / bun add -d next-fetch-inspector
```

## 2. Register it in `instrumentation.ts`

Next.js calls `register()` once when the server starts, before any request is handled. That's where the inspector wraps `fetch`.

Create `instrumentation.ts` at the project root, next to `app/`. If you use a `src` folder, put it inside `src/`.

```ts
// instrumentation.ts
export async function register() {
  if (process.env.NODE_ENV === 'development') {
    await import('next-fetch-inspector/register')
  }
}
```

Start the dev server:

```bash
npm run dev
```

Load any page that calls `fetch()` on the server. You'll see a block like this in the terminal:

![Terminal output](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/terminal.png)

Each block shows:

| Line | Meaning |
| --- | --- |
| `┌ fetch POST http://…  415 …  1.3ms` | Method, URL, status and time until the response headers arrived |
| `from app/actions/scenarios.ts:84:14` | The file and line in **your** code that called `fetch` |
| `⚡ served by the Next.js cache` | Next.js answered from its cache, and no request left your machine |
| `⚠ …` | A hint about a likely mistake |
| `next: {"revalidate":30,"tags":["todos"]}` | The Next.js cache options you passed |
| `Request headers / body`, `Response headers / body` | What was sent and received. Secrets are masked in the terminal |
| `cURL` | A command that replays the request |

## 3. (Optional) Add the dashboard

Create a route handler:

```ts
// app/fetch-inspector/route.ts
export { GET, POST } from 'next-fetch-inspector/route'
```

> - Don't put it in a folder that starts with `_`. Next.js treats `_folders` as private.
> - Don't add `export const dynamic = 'force-dynamic'`. It isn't needed, and Next.js 16 rejects it when `cacheComponents` is on.
> - Keep it on the Node.js runtime (the default).

Restart `next dev`. The terminal prints a private link:

```
▸ next-fetch-inspector dashboard: http://localhost:3000/fetch-inspector#token=28a4d88c…
```

Open that link. The token is kept in that browser tab, so reloading works. To use the dashboard in another tab, open the link again. It stays the same across restarts, so you can bookmark it.

If you open `/fetch-inspector` without the link, you'll see this:

![Locked dashboard](https://raw.githubusercontent.com/AhmedNnasser11/next-fetch-inspector/main/docs/images/locked.png)

→ Next: [Dashboard guide](./dashboard.md) · [Configuration](./configuration.md)

## 4. Quiet the dashboard's own polling (recommended)

The dashboard refreshes every second. To keep those requests out of the terminal, add this to `next.config.ts`:

```ts
const nextConfig = {
  logging: { incomingRequests: { ignore: [/\/fetch-inspector/] } },
}
export default nextConfig
```

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| Nothing is logged | Check that `instrumentation.ts` is at the root (or in `src/`), not inside `app/`, and restart `next dev`. |
| "Open the link from your terminal" | Open the `#token=…` link printed when `next dev` starts. The token is also in `.next/cache/next-fetch-inspector/token`. |
| Dashboard 404 | The route file must be `app/fetch-inspector/route.ts`, or set `dashboardPath` if you used another path. It's always 404 in production. |
| No `from …` line | Use Node.js ≥ 20.16. Under `--webpack`, only the file is shown, without a line number. |
| Request never appears | It may be ignored (Next.js internals, or your `ignore` list), recording may be paused, or it isn't a `fetch` (e.g. axios without the fetch adapter). |
