// Worldwide data (an artist's most played songs with their counts, a song's plays, artists and
// songs listeners like together) from one of two services, set in Settings → Worldwide Data:
// - ListenBrainz (the default): free, no key (lib/listenbrainz.ts).
// - Last.fm: needs the user's key, and since December 2026 that key's owner needs Last.fm Pro
//   (lib/lastfm.ts).
// The chosen one answers first; when it can't (no key, refused, down, or it doesn't know the
// artist), the other one fills in. A Last.fm key Last.fm refuses isn't asked again for 6 hours.
import * as lastfm from '@/lib/lastfm';
import type { LastfmTrack, SimilarArtist, SimilarTrack } from '@/lib/lastfm';
import * as lb from '@/lib/listenbrainz';
import { useSettings, type WorldSource } from '@/settings/store';

export type { WorldSource };

export const SOURCE_NAMES: Record<WorldSource, string> = { listenbrainz: 'ListenBrainz', lastfm: 'Last.fm' };

const REFUSED_MS = 6 * 60 * 60_000;
let lastfmRefusedUntil = 0;

/** Last.fm codes that mean "this key gets nothing": bad key, suspended, Pro needed. */
const refusal = (e: unknown) => e instanceof lastfm.LastfmError && (e.code === 10 || e.code === 26 || e.code === 33);

function lastfmUsable(): boolean {
  return useSettings.getState().lastfmApiKey.trim().length > 0 && Date.now() >= lastfmRefusedUntil;
}

/** The services to ask, in order. ListenBrainz is always there; Last.fm when it has a key. */
function order(): WorldSource[] {
  const first = useSettings.getState().worldSource ?? 'listenbrainz';
  const list: WorldSource[] = first === 'lastfm' ? ['lastfm', 'listenbrainz'] : ['listenbrainz', 'lastfm'];
  return list.filter((s) => s === 'listenbrainz' || lastfmUsable());
}

/**
 * The first service with an answer (one that isn't empty). Throws only when every service
 * failed; when they all answered empty, the first one's empty answer.
 */
async function first<T>(ask: (source: WorldSource) => Promise<T>, empty: (v: T) => boolean): Promise<{ source: WorldSource; value: T }> {
  let fallback: { source: WorldSource; value: T } | null = null;
  let error: unknown = null;
  for (const source of order()) {
    try {
      const value = await ask(source);
      if (!empty(value)) return { source, value };
      fallback ??= { source, value };
    } catch (e) {
      if (source === 'lastfm' && refusal(e)) lastfmRefusedUntil = Date.now() + REFUSED_MS;
      error ??= e;
    }
  }
  if (fallback) return fallback;
  throw error ?? new Error('No worldwide data.');
}

/** The artist's most played songs worldwide, most played first, and which service said so. */
export async function artistTopTracks(artist: string, artistMbid?: string): Promise<{ source: WorldSource; tracks: LastfmTrack[] }> {
  const r = await first(
    (s) => (s === 'listenbrainz' ? lb.topTracks(artist, artistMbid) : lastfm.artistTopTracks(artist)),
    (v) => v.length === 0,
  );
  return { source: r.source, tracks: r.value };
}

/** Artists listeners like alongside this one, closest first (match 0–1). */
export async function similarArtists(artist: string, artistMbid?: string, limit = 30, timeoutMs = 6000): Promise<SimilarArtist[]> {
  return (
    await first(
      (s) => (s === 'listenbrainz' ? lb.similarArtists(artist, artistMbid, limit, timeoutMs) : lastfm.similarArtists(artist, limit, timeoutMs)),
      (v) => v.length === 0,
    )
  ).value;
}

/**
 * Songs listeners play alongside this one. Only Last.fm has song-to-song likeness; without it
 * the smart queue goes by similar artists' most played songs instead (player/smartQueue.ts).
 */
export async function similarTracks(artist: string, title: string, limit = 80, timeoutMs = 6000): Promise<SimilarTrack[]> {
  if (!lastfmUsable()) return [];
  try {
    return await lastfm.similarTracks(artist, title, limit, timeoutMs);
  } catch (e) {
    if (refusal(e)) lastfmRefusedUntil = Date.now() + REFUSED_MS;
    throw e;
  }
}

/** One song's worldwide plays; null when no service knows it. */
export async function trackPlaycount(artist: string, title: string, artistMbid?: string): Promise<{ source: WorldSource; plays: number } | null> {
  const r = await first(
    (s) => (s === 'listenbrainz' ? lb.trackPlaycount(artist, title, artistMbid) : lastfm.trackPlaycount(artist, title)),
    (v) => v === null,
  ).catch(() => null);
  return r && r.value !== null ? { source: r.source, plays: r.value } : null;
}
