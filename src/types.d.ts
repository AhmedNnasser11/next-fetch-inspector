export interface CapturedBody {
  kind: 'json' | 'text' | 'urlencoded' | 'formdata' | 'binary' | 'stream' | 'unknown'
  text?: string
  size?: number
  truncated: boolean
  /** true when secret fields were masked */
  redacted?: boolean
  /** e.g. why reading stopped early */
  note?: string
  /** Content-Type taken from a Blob body */
  contentType?: string
  fields?: { name: string; value?: string; fileName?: string; size?: number; type?: string }[]
}

export interface FetchEntry {
  id: number
  startedAt: number
  finishedAt?: number
  duration?: number
  runtime: string
  /** First stack frame in your code, e.g. "app/users/page.tsx:8:21" */
  source?: string
  /** `cache`, `next.revalidate`, `next.tags` passed to fetch */
  nextOptions?: { cache?: string; revalidate?: number | false; tags?: string[] }
  /** 'next-cache' when Next.js answered from its data/HMR cache without touching the network */
  servedFrom?: 'network' | 'next-cache'
  request: { method: string; url: string; headers: Record<string, string>; body: CapturedBody | null }
  response?: {
    status: number
    statusText: string
    ok: boolean
    redirected: boolean
    url?: string
    headers: Record<string, string>
    body: CapturedBody | null
  }
  error?: { name: string; message: string; cause?: string }
  /** Hints about common mistakes (missing Content-Type, relative URL, HTML instead of JSON…) */
  warnings: string[]
  /** cURL of what was really sent (or masked, in a redacted view) */
  curl: string
  /** cURL with secrets masked — for sharing in chat / issues */
  curlRedacted: string
  fetchSnippet: string
  /** true when this is the redacted view of the entry */
  redacted?: boolean
  done: boolean
}

type NamePatterns = (string | RegExp)[] | false

export interface InspectorOptions {
  /** Terminal output. Default 'full' ('summary' when the CI env var is set). */
  log?: 'full' | 'summary' | 'curl' | false
  /** How many requests to keep in memory for the dashboard (oldest dropped first). Default 50. */
  maxEntries?: number
  /** Max characters of request/response body to capture. Default 100_000. */
  maxBodySize?: number
  /** Max characters of body printed to the terminal. Default 1_500. */
  maxLogBodySize?: number
  /** Stop reading a response body after this long (streams). Default 5000. */
  bodyTimeoutMs?: number
  /**
   * Mask secrets in the terminal output and in onEntry. Default true.
   * The dashboard always shows real values (it is token-protected), and the
   * sanitized HAR / "Hide secrets" toggle always mask, whatever this says.
   */
  redact?: boolean
  /** Extra header names to mask (added to the built-in patterns), or false to show all. */
  redactHeaders?: NamePatterns
  /** Extra query-param names to mask (added to the built-in patterns), or false. */
  redactQueryParams?: NamePatterns
  /** Extra JSON / form field names to mask in bodies (added to the built-in patterns), or false. */
  redactBodyKeys?: NamePatterns
  /** URLs to skip (substring or RegExp). Added to the built-in Next.js ignores. */
  ignore?: (string | RegExp)[]
  /** Record in production too (terminal / onEntry only — the dashboard is always 404 in production). Default false. */
  allowInProduction?: boolean
  /** Require the token printed in the terminal to read dashboard data. Default true. */
  dashboardToken?: boolean
  /** With dashboardToken: false, extra Host names (besides localhost / 127.0.0.1 / [::1]) allowed to read the dashboard. */
  dashboardHosts?: string[]
  /** Path of your dashboard route, used for the link printed at startup. Default '/fetch-inspector'; false to not print. */
  dashboardPath?: string | false
  /** Called for every finished request — send it anywhere you like. */
  onEntry?: (entry: FetchEntry) => void
}
