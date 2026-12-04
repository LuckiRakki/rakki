// The phone radio player's heart, for the song on air when it's in your library (match.ts).
import type { BaseItem } from '@/api/jellyfin';
import { queryClient } from '@/api/queries';
import { setLiked } from '@/library/actions';

/** Like (or unlike) the song on air: the radio's heart shows it straight away. */
export async function likeOnAirSong(song: BaseItem, liked: boolean) {
  const patch = (on: boolean) =>
    queryClient.setQueriesData<BaseItem | null>({ queryKey: ['radioSong'] }, (old) =>
      old && old.Id === song.Id ? { ...old, UserData: { ...old.UserData, IsFavorite: on } } : old,
    );
  patch(liked);
  try {
    await setLiked(song, liked);
  } catch {
    patch(!liked);
  }
}
