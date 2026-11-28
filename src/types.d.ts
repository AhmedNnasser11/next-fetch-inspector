export interface CapturedBody {
  kind: 'json' | 'text' | 'urlencoded' | 'formdata' | 'binary' | 'stream' | 'unknown'
  text?: string
  size?: number
  truncated: boolean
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
  curl: string
  fetchSnippet: string
  done: boolean
}

export interface InspectorOptions {
  /** Terminal output. Default 'full'. */
  log?: 'full' | 'summary' | 'curl' | false
  /** How many requests to keep in memory for the dashboard. Default 200. */
  maxEntries?: number
  /** Max characters of request/response body to capture. Default 100_000. */
  maxBodySize?: number
  /** Max characters of body printed to the terminal. Default 1_500. */
  maxLogBodySize?: number
  /** Header names to mask, or false to show everything. */
  redactHeaders?: string[] | false
  /** Query param names to mask, or false. */
  redactQueryParams?: string[] | false
  /** URLs to skip (substring or RegExp). */
  ignore?: (string | RegExp)[]
  /** Never enable this unless you know why. Default false. */
  allowInProduction?: boolean
  /** Called for every finished request — send it anywhere you like. */
  onEntry?: (entry: FetchEntry) => void
}
