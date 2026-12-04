// Which song in your library is the one on air (same title and artist, after matchKey's
// clean-up: case, accents, "feat." and "Remastered"-style tags don't matter). Used by the
// radio's lyrics, its heart and Add to Playlist, and counting radio plays (listens.ts).
import { useQuery } from '@tanstack/react-query';

import type { BaseItem, JellyfinClient } from '@/api/jellyfin';
import { useAuth } from '@/auth/store';
import { matchKey } from '@/lib/lastfm';

export async function findLibrarySong(client: JellyfinClient, title: string, artist: string | undefined): Promise<BaseItem | null> {
  const { songs } = await client.search(title, 20, ['songs']);
  const want = matchKey(title);
  const by = matchKey(artist ?? '');
  return (
    songs.find(
      (s) =>
        matchKey(s.Name) === want &&
        (!by || [...(s.Artists ?? []), s.AlbumArtist ?? ''].some((a) => matchKey(a) === by)),
    ) ?? null
  );
}

/** The song in your library that's on air (same title and artist), if you have it. */
export function useOnAirSong(title: string | undefined, artist: string | undefined) {
  const client = useAuth((s) => s.client);
  return useQuery({
    queryKey: ['radioSong', title, artist],
    enabled: !!client && !!title,
    staleTime: Infinity,
    queryFn: (): Promise<BaseItem | null> => findLibrarySong(client!, title!, artist),
  });
}
