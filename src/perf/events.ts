// Things worth a line in the performance log (src/perf/log.ts) as they happen, from anywhere
// in the app: how long the smart queue took, errors, and how much the app downloaded from
// the server. Kept in memory until the log's next sample writes them down. No imports, so
// the player and the API client can use it without import cycles.

export interface PerfEvent {
  t: number;
  kind: string;
  data?: Record<string, unknown>;
}

const MAX_WAITING = 300;
const waiting: PerfEvent[] = [];
let apiBytes = 0;

export function notePerf(kind: string, data?: Record<string, unknown>) {
  waiting.push({ t: Date.now(), kind, data });
  if (waiting.length > MAX_WAITING) waiting.shift();
}

/** The events since the last call. */
export function takePerfEvents(): PerfEvent[] {
  return waiting.splice(0);
}

/** Bytes per kind of request (path with ids taken out) since the last sample. */
const apiByPath = new Map<string, number>();

/** A server answer arrived (its size in bytes, roughly: characters of text), from `url`. */
export function countApiBytes(n: number, url?: string) {
  apiBytes += n;
  if (url) {
    const path = endpoint(url);
    apiByPath.set(path, (apiByPath.get(path) ?? 0) + n);
  }
}

/** "/Users/<id>/Items/<id>?..." → "/Users/:id/Items/:id": what was asked, not which item. */
function endpoint(url: string): string {
  const path = url.replace(/^https?:\/\/[^/]+/, '').split('?')[0];
  return path.replace(/[0-9a-f]{32}|[0-9a-f-]{36}/gi, ':id').slice(0, 60);
}

/** Bytes from the server since the last call. */
export function takeApiBytes(): number {
  const n = apiBytes;
  apiBytes = 0;
  return n;
}

/**
 * The requests that brought in the most since the last call, when that was a lot (1 MB or
 * more), as "path KB" (so a big burst in the log says what it was; 2026-12 logs had 74 MB with
 * no way to tell).
 */
export function takeApiTop(totalBytes: number): string[] | undefined {
  if (totalBytes < 1024 * 1024) {
    apiByPath.clear();
    return undefined;
  }
  const top = [...apiByPath.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  apiByPath.clear();
  return top.map(([path, n]) => `${path} ${Math.round(n / 1024)}`);
}

let downloadBytes = 0;

/** A song finished downloading (its size). */
export function countDownloadBytes(n: number) {
  downloadBytes += n;
}

/** Downloaded bytes since the last call. */
export function takeDownloadBytes(): number {
  const n = downloadBytes;
  downloadBytes = 0;
  return n;
}
