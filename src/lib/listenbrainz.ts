// Worldwide listening data from ListenBrainz (MetaBrainz, free, no key): an artist's most played
// songs with their listen counts, and artists that listeners play together. The default source
// for Rakki's worldwide data since Last.fm started asking for Pro (December 2026); Last.fm stays
// as the second choice (lib/worldwide.ts picks).
//
// ListenBrainz knows artists by their MusicBrainz id (about 93% of library artists have one). Rakki uses the id from your library's tags
// when Jellyfin has it, else asks MusicBrainz's search for the name (one request a second, as
// MusicBrainz asks). Every answer is kept on the device: ids for 30 days, counts for a week.
import type { BaseItem } from '@/api/jellyfin';
import { matchKey, type LastfmTrack, type SimilarArtist } from '@/lib/lastfm';
import { readPref, writePref } from '@/lib/prefs';

const LB = 'https://api.listenbrainz.org/1';
const LABS = 'https://labs.api.listenbrainz.org';
const MB = 'https://musicbrainz.org/ws/2';
/** The one similar-artists dataset ListenBrainz runs (its maintainers say to always use it). */
const SIMILAR_ALGORITHM = 'session_based_days_9000_session_300_contribution_5_threshold_15_limit_50_skip_30';
const USER_AGENT = 'Rakki/2 ( https://github.com/LuckiRakki/rakki )';
const KEEP_MS = 7 * 24 * 60 * 60_000;
const KEEP_ID_MS = 30 * 24 * 60 * 60_000;
const TIMEOUT_MS = 10_000;
/**
 * On the phone, requests say who they are (MusicBrainz asks apps to). In a browser (desktop) a
 * User-Agent header would only make every request ask for CORS permission first, so not there.
 */
const HEADERS: Record<string, string> =
  typeof navigator !== 'undefined' && navigator.product === 'ReactNative'
    ? { Accept: 'application/json', 'User-Agent': USER_AGENT }
    : { Accept: 'application/json' };
const MBID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class ListenBrainzError extends Error {
  constructor(
    message: string,
    /** The HTTP status, when there was an answer. */
    readonly status?: number,
  ) {
    super(message);
  }
}

/** The MusicBrainz artist id Jellyfin has for an item (from the files' tags), if any. */
export function artistMbidOf(item: Pick<BaseItem, 'ProviderIds'> | null | undefined): string | undefined {
  const id = item?.ProviderIds?.MusicBrainzArtist?.split(/[;/]/)[0]?.trim();
  return id && MBID.test(id) ? id.toLowerCase() : undefined;
}

async function get(url: string, timeoutMs = TIMEOUT_MS): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: controller.signal, headers: HEADERS });
      // Busy (MusicBrainz sheds search load with 503; ListenBrainz allows 30 requests per 10 s):
      // wait as long as it says (at most 5 s) and try again, twice.
      if ((res.status === 429 || res.status === 503) && attempt < 2) {
        const wait = Number(res.headers.get('Retry-After') ?? res.headers.get('X-RateLimit-Reset-In')) || 1 + attempt * 2;
        await new Promise((r) => setTimeout(r, Math.min(5, wait) * 1000));
        continue;
      }
      if (res.status === 204 || res.status === 404) return null;
      if (!res.ok) throw new ListenBrainzError(`ListenBrainz answered ${res.status}.`, res.status);
      const text = await res.text();
      return text ? (JSON.parse(text) as unknown) : null;
    } catch (e) {
      if (e instanceof ListenBrainzError) throw e;
      throw new ListenBrainzError("Couldn't reach ListenBrainz.");
    } finally {
      clearTimeout(timer);
    }
  }
}

function kept<T>(key: string, ms = KEEP_MS): { v: T } | null {
  try {
    const k = JSON.parse(readPref(key) ?? 'null') as { at: number; v: T } | null;
    return k && Date.now() - k.at < ms ? { v: k.v } : null;
  } catch {
    return null;
  }
}

function keep<T>(key: string, v: T) {
  writePref(key, JSON.stringify({ at: Date.now(), v }));
}

/** One request at a time for the same thing (an album's songs all ask for their artist at once). */
const inFlight = new Map<string, Promise<unknown>>();
function once<T>(key: string, run: () => Promise<T>): Promise<T> {
  const had = inFlight.get(key);
  if (had) return had as Promise<T>;
  const p = run().finally(() => inFlight.delete(key));
  inFlight.set(key, p);
  return p;
}

// MusicBrainz allows one request a second from each app.
let mbQueue: Promise<unknown> = Promise.resolve();
function mbGet(url: string): Promise<unknown> {
  const run = mbQueue.then(() => get(url));
  mbQueue = run.catch(() => undefined).then(() => new Promise((r) => setTimeout(r, 1100)));
  return run;
}

/** The artist's MusicBrainz id: from the library's tags, else MusicBrainz's search (kept 30 days). */
export async function artistMbid(artist: string, hint?: string): Promise<string | null> {
  if (hint && MBID.test(hint)) return hint.toLowerCase();
  const name = artist.trim();
  if (!name) return null;
  return once(`mbid|${name.toLowerCase()}`, () => searchMbid(name));
}

async function searchMbid(name: string): Promise<string | null> {
  const cacheKey = `rakki.lb.mbid.${name.toLowerCase()}`;
  const hit = kept<string | null>(cacheKey, KEEP_ID_MS);
  if (hit) return hit.v;
  const json = (await mbGet(`${MB}/artist/?query=${encodeURIComponent(`artist:"${name.replace(/"/g, '')}"`)}&fmt=json&limit=5`)) as {
    artists?: { id: string; name: string; score?: number | string; aliases?: { name: string }[] }[];
  } | null;
  const want = matchKey(name);
  const found = json?.artists ?? [];
  const same = (a: { name: string; aliases?: { name: string }[] }) =>
    matchKey(a.name) === want || (a.aliases ?? []).some((x) => matchKey(x.name) === want);
  // The best scored artist with this name (search ranks the well known one first).
  const best = found.find((a) => Number(a.score ?? 0) >= 80 && same(a)) ?? null;
  const id = best?.id ?? null;
  keep(cacheKey, id);
  return id;
}

/** The artist's most listened songs on ListenBrainz, most listened first (kept a week). */
export async function topTracks(artist: string, hint?: string): Promise<LastfmTrack[]> {
  const mbid = await artistMbid(artist, hint);
  if (!mbid) return [];
  return once(`top|${mbid}`, () => fetchTop(mbid));
}

async function fetchTop(mbid: string): Promise<LastfmTrack[]> {
  const cacheKey = `rakki.lb.top.${mbid}`;
  const hit = kept<[string, number, number][]>(cacheKey);
  if (hit) return hit.v.map(([name, playcount, listeners]) => ({ name, playcount, listeners }));
  const json = await get(`${LB}/popularity/top-recordings-for-artist/${mbid}`);
  const rows = (Array.isArray(json) ? json : []) as { recording_name?: string; total_listen_count?: number | null; total_user_count?: number | null }[];
  // One entry per song (ListenBrainz can list the single and the album version apart).
  // [name, listens, listeners, the named version's own listens]: the most played version names it.
  const best = new Map<string, [string, number, number, number]>();
  for (const r of rows) {
    if (!r?.recording_name) continue;
    const plays = Number(r.total_listen_count) || 0;
    const users = Number(r.total_user_count) || 0;
    const k = matchKey(r.recording_name);
    const had = best.get(k);
    if (!had) best.set(k, [r.recording_name, plays, users, plays]);
    else {
      had[1] += plays;
      if (plays > had[3]) {
        had[0] = r.recording_name;
        had[2] = users;
        had[3] = plays;
      }
    }
  }
  const list = [...best.values()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 250)
    .map(([name, plays, users]) => [name, plays, users] as [string, number, number]);
  keep(cacheKey, list);
  return list.map(([name, playcount, listeners]) => ({ name, playcount, listeners }));
}

/** Artists ListenBrainz listeners play in the same sittings, closest first, match 0–1 (kept a week). */
export async function similarArtists(artist: string, hint?: string, limit = 30, timeoutMs = 6000): Promise<SimilarArtist[]> {
  const mbid = await artistMbid(artist, hint);
  if (!mbid) return [];
  const cacheKey = `rakki.lb.similar.${mbid}`;
  const hit = kept<[string, number][]>(cacheKey);
  if (hit) return hit.v.slice(0, limit).map(([name, match]) => ({ name, match }));
  const json = await get(`${LABS}/similar-artists/json?artist_mbids=${mbid}&algorithm=${SIMILAR_ALGORITHM}`, timeoutMs);
  const rows = similarRows(json).filter((r) => r.mbid !== mbid);
  const top = Math.max(1, ...rows.map((r) => r.score));
  const list = rows
    .sort((a, b) => b.score - a.score)
    .slice(0, 100)
    .map((r) => [r.name, Math.round((r.score / top) * 1000) / 1000] as [string, number]);
  keep(cacheKey, list);
  return list.slice(0, limit).map(([name, match]) => ({ name, match }));
}

/**
 * The labs answer's artists, wherever they sit: it has been a plain list of rows and a list of
 * sections ({ type, data: rows }) over time. A row: { artist_mbid, name, score }.
 */
function similarRows(json: unknown): { mbid: string; name: string; score: number }[] {
  const out: { mbid: string; name: string; score: number }[] = [];
  const visit = (v: unknown, depth: number) => {
    if (depth > 4 || !v || typeof v !== 'object') return;
    if (Array.isArray(v)) {
      for (const x of v) visit(x, depth + 1);
      return;
    }
    const o = v as Record<string, unknown>;
    if (typeof o.name === 'string' && (typeof o.score === 'number' || typeof o.score === 'string')) {
      out.push({ mbid: String(o.artist_mbid ?? ''), name: o.name, score: Number(o.score) || 0 });
      return;
    }
    for (const x of Object.values(o)) visit(x, depth + 1);
  };
  visit(json, 0);
  return out;
}

/** Worldwide listens of one song (from the artist's most listened songs); null when not listed. */
export async function trackPlaycount(artist: string, title: string, hint?: string): Promise<number | null> {
  const top = await topTracks(artist, hint);
  const want = matchKey(title);
  return top.find((t) => matchKey(t.name) === want)?.playcount ?? null;
}
