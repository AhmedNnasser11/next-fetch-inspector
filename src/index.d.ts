import type { FetchEntry, InspectorOptions } from './types'
export type { FetchEntry, InspectorOptions, CapturedBody } from './types'

export declare const VERSION: string
export declare function install(options?: InspectorOptions): boolean
export declare function uninstall(): void
/** Real values by default; `redacted: true` masks secrets. */
export declare function getEntries(opts?: { since?: number; redacted?: boolean }): FetchEntry[]
export declare function viewEntry(entry: FetchEntry, opts?: { redacted?: boolean }): FetchEntry
export declare function clearEntries(): void
export declare function setPaused(paused: boolean): void
export declare function isPaused(): boolean
export declare function isInstalled(): boolean
export declare function getVersion(): number
export declare function getDashboardToken(): string
export declare const DEFAULT_IGNORE: RegExp[]
export declare const DEFAULT_REDACT_HEADERS: RegExp[]
export declare const DEFAULT_REDACT_QUERY: RegExp[]
export declare const DEFAULT_REDACT_BODY_KEYS: RegExp[]
export declare const REDACTED: '[REDACTED]'
type Req = { method: string; url: string; headers: Record<string, string>; body: any }
export declare function toCurl(req: Req): string
export declare function toFetchSnippet(req: Req): string
export declare function toHar(entries: FetchEntry[], version: string): unknown
