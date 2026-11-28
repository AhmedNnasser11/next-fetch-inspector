import type { FetchEntry, InspectorOptions } from './types'
export type { FetchEntry, InspectorOptions, CapturedBody } from './types'

export declare const VERSION: string
export declare function install(options?: InspectorOptions): boolean
export declare function uninstall(): void
export declare function getEntries(opts?: { since?: number }): FetchEntry[]
export declare function clearEntries(): void
export declare function setPaused(paused: boolean): void
export declare function isPaused(): boolean
export declare function isInstalled(): boolean
type Req = { method: string; url: string; headers: Record<string, string>; body: any }
export declare function toCurl(req: Req): string
export declare function toFetchSnippet(req: Req): string
export declare function toHar(entries: FetchEntry[], version: string): unknown
