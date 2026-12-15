// The top tabs' rows (Home, Your Library) are kept on the TV between launches, so a page opens
// with what it showed last time instead of empty rows while the server answers. They count as old
// (updatedAt 0), so each is loaded again straight away and swaps in when it arrives. Only the
// online answers of the rows those pages show are kept, in one pref, saved a few seconds after a
// load (several loads land at once).
import { queryClient } from '@/api/queries';
import { readPref, writePref } from '@/lib/prefs';

const PREF = 'rakki.tv.pageCache.v1';
const KEEP = new Set([
  'me',
  'recentlyPlayed',
  'playlists',
  'recentlyAdded',
  'mostPlayed',
  'rediscover',
  'musicVideos',
  'topArtists',
  'genreCounts',
]);
const SAVE_AFTER_MS = 4000;

type Saved = { key: unknown[]; data: unknown }[];

const kept = (key: readonly unknown[]) => KEEP.has(String(key[0])) && (key[0] === 'me' || key[key.length - 1] === 'online');

export function startPageCache() {
  try {
    const raw = readPref(PREF);
    const saved: Saved = raw ? JSON.parse(raw) : [];
    for (const s of saved) {
      if (queryClient.getQueryData(s.key) === undefined) queryClient.setQueryData(s.key, s.data, { updatedAt: 0 });
    }
  } catch {}

  let timer: ReturnType<typeof setTimeout> | null = null;
  const save = () => {
    timer = null;
    try {
      const out: Saved = queryClient
        .getQueryCache()
        .findAll()
        .filter((q) => kept(q.queryKey) && q.state.status === 'success' && q.state.data !== undefined)
        .map((q) => ({ key: q.queryKey as unknown[], data: q.state.data }));
      writePref(PREF, JSON.stringify(out));
    } catch {}
  };
  queryClient.getQueryCache().subscribe((e) => {
    if (e.type !== 'updated' || e.action.type !== 'success' || e.action.manual) return;
    if (!kept(e.query.queryKey) || timer) return;
    timer = setTimeout(save, SAVE_AFTER_MS);
  });
}
