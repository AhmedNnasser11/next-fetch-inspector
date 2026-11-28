# How next-fetch-inspector works

## 1. Wrapping `fetch`, and staying outermost

`register()` in `instrumentation.ts` runs once per server process, before any request is handled. The inspector replaces `globalThis.fetch` with a `Proxy` around the original.

Next.js patches `fetch` too, to add caching and request deduplication, and so can Sentry, OpenTelemetry or MSW. To keep seeing every call, the inspector defines `globalThis.fetch` as a getter/setter. Whatever another library assigns gets wrapped again, so the inspector always stays the **outermost** layer. That's how it can also see:

- calls that **Next.js answers from its cache** without touching the network
- errors Next.js throws **before** any network call, such as a relative URL on the server

## 2. Recording each call once, and detecting cache hits

The real network fetch sits *inside* Next.js' patched fetch, which sits inside the inspector. So the same call passes through the wrapper more than once. An `AsyncLocalStorage` context marks the outer call, and inner passes only flip a `network = true` flag. Each call is recorded exactly once.

If the call finishes and the real fetch never ran, Next.js served it from its cache. The entry is marked `servedFrom: 'next-cache'`, and the terminal prints `⚡ served by the Next.js cache`.

## 3. Capturing without slowing you down

- **Request:** method, headers and body are read from the `fetch` arguments, mirroring fetch's own rules:
  - only the six standard methods are upper-cased
  - `init.headers` *replace* a `Request`'s headers
  - a `Blob`'s type becomes the `Content-Type`

  A `Request` with a stream body is cloned and read in the background, so the real request leaves immediately.
- **Response:** the response is `clone()`d and the clone is read in the background, up to `maxBodySize` characters and `bodyTimeoutMs`. Binary and `text/event-stream` bodies are not read. Your code gets the original response right away.

## 4. "Called from": stack traces and source maps

The stack trace is captured synchronously when `fetch` is called. Frames from `node_modules`, Next.js internals and the inspector itself are skipped. Under **Turbopack**, the remaining frame points into a compiled chunk in `.next/`, so the inspector reads that chunk's source map with a small built-in decoder (sectioned maps supported). That gives `app/page.tsx:9:23`. Under **webpack** dev, modules are `eval`'d, so only the file is reported.

## 5. Storage and views

Entries are stored **exactly as sent**, in memory, in a ring buffer of `maxEntries` (default 50). Nothing is written to disk except the dashboard token and HARs you export yourself.

Masking happens **when an entry is shown**:

| Where | View |
| --- | --- |
| Dashboard, Copy cURL, HAR (with secrets) | real values |
| Terminal, `onEntry` | masked (unless `redact: false`) |
| Copy redacted, Export HAR, Hide secrets | always masked |

Finished entries' views are cached. The dashboard only downloads data when a version counter changes, and that counter includes a per-boot id.

## 6. The dashboard route

`next-fetch-inspector/route` exports `GET` / `POST` handlers. They share the same in-memory store with the interceptor, because both run in the same Node.js process.

The page itself contains no data. It reads the token from the link's `#fragment`, keeps it in the tab's `sessionStorage`, and asks for data with an `Authorization: Bearer` header. See [security.md](./security.md).

## Good to know

- `fetch` is what's recorded. That includes libraries built on it (ky, ofetch, graphql-request, axios with `adapter: 'fetch'`).
- A `fetch` made from inside another recorded `fetch` call (e.g. a token refresh inside a custom fetch wrapper) is shown as part of that call.
- Duration is the time until the response headers arrive.
- A `ReadableStream` passed as `init.body` is shown as `<stream>`, so it's never consumed twice.
- Masking works on names. Add your own with the `redact*` options.
