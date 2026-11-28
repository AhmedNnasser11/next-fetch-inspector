# FAQ: debugging server-side fetch in Next.js

### Why don't server-side fetch requests show up in Chrome DevTools' Network tab?
Server Components, Route Handlers, Server Actions and `generateMetadata` run in Node.js on the server. Their `fetch()` calls never pass through the browser, so DevTools can't see them. next-fetch-inspector records them on the server and shows them in the terminal and in a local dashboard.

### How do I see the request headers and body that Next.js sent to my API?
Add `await import('next-fetch-inspector/register')` to `instrumentation.ts` in development. Each request is printed with its headers and body. The dashboard's **Request** tab shows them unmasked.

### How do I copy a server-side Next.js fetch as cURL?
Open `/fetch-inspector` with the link printed in your terminal, select the request, and click **Copy cURL** (exact) or **Copy redacted** (secrets masked).

### Why does my API say "Unsupported Media Type" or get an empty body?
You probably sent `body: JSON.stringify(data)` without `headers: { 'Content-Type': 'application/json' }`. fetch then sends `text/plain`. The inspector warns about this on every such request.

### Why does `fetch('/api/users')` fail on the server?
The server has no base URL, so relative URLs fail with `Failed to parse URL`. Use an absolute URL (for example `${process.env.API_URL}/users`), or call your logic directly instead of your own Route Handler.

### My PATCH request returns 405. Why?
`fetch(url, { method: 'patch' })` sends the method **lowercase**. fetch only upper-cases GET, POST, PUT, DELETE, HEAD and OPTIONS. Use `'PATCH'`. The inspector shows the method exactly as sent, with a warning.

### Was my response served from the Next.js cache?
The inspector marks it as `⚡ served by the Next.js cache — no network request was made` (`servedFrom: 'next-cache'`).

### Is it safe to install?
Yes. It runs in development, and the dashboard is 404 in production. The dashboard opens only from a private link printed in your terminal; that link works in one browser tab and uses no cookies. Secrets are masked in the terminal and in shared exports. See [security.md](./security.md).

### Does it store my requests?
Only in memory, the last 50 by default (`maxEntries`), until you click **Clear** or restart `next dev`. Nothing is written to disk except the dashboard token and HAR files you export.

### Does it work with axios, ky, ofetch, GraphQL clients?
Anything built on `fetch` works: ky, ofetch, graphql-request, Apollo with fetch, and axios with `adapter: 'fetch'`. axios' default Node adapter (`http`) is not captured.

### Does it work with the Pages Router?
It should: `instrumentation.ts` wraps `fetch` for the whole server process, so `getServerSideProps` and API routes go through it too. Testing so far has been on the App Router, so please open an issue if something is missing. Next.js ≥ 13.4 is required.

### Does it work with Turbopack / webpack / Edge?
Turbopack and webpack: yes. Turbopack gives exact `file:line:col`; webpack gives the file. Edge: requests are logged to the terminal, but keep the dashboard route on Node.js.

### How do I turn it off temporarily?
Set `NEXT_FETCH_INSPECTOR=off`, or click **Pause** in the dashboard.

### Where can I try it?
In the [playground](https://github.com/AhmedNnasser11/next-fetch-inspector-playground). It has 21 ready-made success and error scenarios.
