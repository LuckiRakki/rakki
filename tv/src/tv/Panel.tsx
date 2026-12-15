// The panels that slide in from the right: the long-press menu's shell, a pick-one list (sleep
// timer, crossfade) and Add to Playlist. Back closes each, and focus goes back to what opened it.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, BackHandler, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeOut, SlideInRight, SlideOutRight } from 'react-native-reanimated';

import { queryClient, usePlaylists } from '@/api/queries';
import type { BaseItem } from '@/api/jellyfin';
import { useAuth } from '@/auth/store';
import { setLiked } from '@/library/actions';
import { checkPlaylistsNow, refreshPlaylist, usePlaylistCache } from '@/library/playlistCache';
import { Ionicons } from '@/ui/Icon';
import { showToast, useOverlays, type OptionsSheet } from '@/ui/overlays';
import { useTheme } from '@/ui/theme';
import { Focus, takeFocusedNow } from '~/tv/Focus';
import { TVFocusGuideView } from '~/tv/platform';
import { MOTION, TT, TV } from '~/tv/ui';

const INK = '#0B0B0D';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

let handed: (() => void) | null = null;

/** A panel opening the next one in its place: the next one gives focus back where this would. */
export function handFocusOver(giveBack: () => void) {
  handed = giveBack;
}

function takeGiveBack(): () => void {
  const h = handed;
  handed = null;
  return h ?? takeFocusedNow();
}

/** What had focus when a panel opened, to focus again when it closes (taken once, at open). */
export function useGiveBack(): () => void {
  const [giveBack] = useState(takeGiveBack);
  return giveBack;
}

/** Back closes the panel. */
export function useBackCloses(close: () => void) {
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [close]);
}

export function SidePanel({ head, children }: { head: ReactNode; children: ReactNode }) {
  return (
    <View style={StyleSheet.absoluteFill}>
      {/* Slides in fast and settles (ease out), leaves quicker (ease in), like the pages. */}
      <Animated.View entering={FadeIn.duration(MOTION.enter)} exiting={FadeOut.duration(MOTION.leave)} style={[StyleSheet.absoluteFill, styles.scrim]} />
      <Animated.View
        entering={SlideInRight.duration(MOTION.enter + 60).easing(Easing.out(Easing.cubic))}
        exiting={SlideOutRight.duration(MOTION.leave + 20).easing(Easing.in(Easing.cubic))}
        style={styles.panel}>
        <TVFocusGuideView autoFocus trapFocusUp trapFocusDown trapFocusLeft trapFocusRight style={{ flex: 1 }}>
          <View style={styles.head}>{head}</View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 6, paddingBottom: TV.edgeY + 12 }} showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
        </TVFocusGuideView>
      </Animated.View>
    </View>
  );
}

export function PanelRow({
  icon,
  label,
  detail,
  onPress,
  preferred,
  right,
}: {
  icon?: IconName;
  label: string;
  detail?: string;
  onPress: () => void;
  preferred?: boolean;
  /** Drawn at the end of the row (a tick, a spinner); gets the focused state. */
  right?: (focused: boolean) => ReactNode;
}) {
  const t = useTheme();
  return (
    <Focus ring={false} grow={1} preferred={preferred} claim={preferred} onPress={onPress} accessibilityLabel={label}>
      {(focused) => (
        <View style={[styles.row, focused && { backgroundColor: '#FFFFFF' }]}>
          {icon ? <Ionicons name={icon} size={22} color={focused ? INK : t.colors.text} /> : null}
          <View style={{ flex: 1 }}>
            <TT variant="bodyStrong" numberOfLines={1} color={focused ? INK : t.colors.text}>
              {label}
            </TT>
            {detail ? (
              <TT variant="caption" numberOfLines={1} color={focused ? 'rgba(11,11,13,0.7)' : t.colors.textMuted}>
                {detail}
              </TT>
            ) : null}
          </View>
          {right?.(focused)}
        </View>
      )}
    </Focus>
  );
}

export function PanelTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <TT variant="heading" numberOfLines={2}>
        {title}
      </TT>
      {sub ? (
        <TT variant="caption" numberOfLines={1} style={{ marginTop: 4 }}>
          {sub}
        </TT>
      ) : null}
    </View>
  );
}

// ---- Pick one (sleep timer, crossfade) ----

export function OptionsHost() {
  const sheet = useOverlays((s) => s.options);
  if (!sheet) return null;
  return <Options sheet={sheet} />;
}

function Options({ sheet }: { sheet: OptionsSheet }) {
  const t = useTheme();
  const giveBack = useGiveBack();
  const close = useMemo(
    () => () => {
      useOverlays.getState().closeOptions();
      setTimeout(giveBack, 30);
    },
    [giveBack],
  );
  useBackCloses(close);
  const start = Math.max(0, sheet.options.findIndex((o) => o.key === sheet.selected));
  return (
    <SidePanel head={<PanelTitle title={sheet.title} />}>
      {sheet.options.map((o, i) => (
        <PanelRow
          key={o.key}
          label={o.label}
          preferred={i === start}
          onPress={() => {
            close();
            sheet.onSelect(o.key);
          }}
          right={(focused) =>
            o.key === sheet.selected ? <Ionicons name="checkmark" size={22} color={focused ? INK : t.colors.accentText} /> : null
          }
        />
      ))}
    </SidePanel>
  );
}

// ---- Add to Playlist ----

const LIKED = '__liked__';

export function AddToPlaylistHost() {
  const request = useOverlays((s) => s.addTo);
  if (!request) return null;
  return <AddToPlaylist items={request.items} title={request.title} />;
}

/**
 * Liked Songs, then every playlist, each ticked when it already has the song (from the playlist
 * cache). Select adds it there at once (or takes it out again), with a toast; the panel stays
 * open, so a song can go into several playlists in a row.
 */
function AddToPlaylist({ items, title }: { items: BaseItem[]; title: string }) {
  const t = useTheme();
  const client = useAuth((s) => s.client);
  const giveBack = useGiveBack();
  const close = useMemo(
    () => () => {
      useOverlays.getState().closeAddToPlaylist();
      setTimeout(giveBack, 30);
    },
    [giveBack],
  );
  useBackCloses(close);
  useEffect(() => checkPlaylistsNow(), []);

  const playlists = usePlaylists();
  const cached = usePlaylistCache((s) => s.lists);
  const ids = useMemo(() => new Set(items.map((i) => i.Id)), [items]);
  const single = items.length === 1 ? items[0] : null;
  // What you changed here (true = in it now), and what's still saving.
  const [changed, setChanged] = useState<Record<string, boolean>>({});
  const [saving, setSaving] = useState<Record<string, boolean>>({});

  const wasIn = (id: string): boolean | null => {
    if (id === LIKED) return !!single?.UserData?.IsFavorite;
    const c = cached[id];
    if (!c) return null;
    const have = new Set(c.pairs.map(([songId]) => songId));
    return items.every((i) => have.has(i.Id));
  };
  const isIn = (id: string) => changed[id] ?? wasIn(id);

  async function toggle(id: string, name: string) {
    if (!client || saving[id]) return;
    const on = !isIn(id);
    setSaving((s) => ({ ...s, [id]: true }));
    try {
      if (id === LIKED) {
        if (single) await setLiked(single, on);
      } else {
        // What it really has right now: saving never trusts the cache.
        const entries = await refreshPlaylist(id);
        const already = entries.filter((x) => ids.has(x.Id));
        const present = new Set(already.map((x) => x.Id));
        if (on) {
          const missing = items.filter((i) => !present.has(i.Id)).map((i) => i.Id);
          if (missing.length) await client.addToPlaylist(id, missing);
        } else if (already.length) {
          await client.removeFromPlaylist(id, already.map((x) => x.PlaylistItemId!).filter(Boolean));
        }
        void queryClient.invalidateQueries({ predicate: (q) => ['playlistItems', 'playlists'].includes(q.queryKey[0] as string) });
      }
      setChanged((c) => ({ ...c, [id]: on }));
      showToast(on ? `Added to ${name}` : `Removed from ${name}`);
    } catch {
      showToast(`Couldn’t change ${name}`);
    } finally {
      setSaving((s) => ({ ...s, [id]: false }));
    }
  }

  const markFor = (id: string, focused: boolean) => {
    if (saving[id]) return <ActivityIndicator color={focused ? INK : t.colors.textMuted} style={{ width: 24 }} />;
    const on = isIn(id);
    if (on === null) return null;
    return <Ionicons name={on ? 'checkmark-circle' : 'add-circle-outline'} size={24} color={focused ? INK : on ? t.colors.accentText : t.colors.textMuted} />;
  };

  return (
    <SidePanel head={<PanelTitle title="Add to Playlist" sub={title} />}>
      {single ? <PanelRow icon="heart-outline" label="Liked Songs" preferred onPress={() => void toggle(LIKED, 'Liked Songs')} right={(f) => markFor(LIKED, f)} /> : null}
      {(playlists.data ?? []).map((p, i) => (
        <PanelRow key={p.Id} icon="list-outline" label={p.Name} preferred={!single && i === 0} onPress={() => void toggle(p.Id, p.Name)} right={(f) => markFor(p.Id, f)} />
      ))}
      {playlists.isLoading ? <ActivityIndicator color={t.colors.textMuted} style={{ marginTop: 16 }} /> : null}
      {!playlists.isLoading && !playlists.data?.length ? (
        <TT variant="caption" style={{ marginTop: 12, marginLeft: 16 }}>
          No playlists yet. Make one on your phone or computer.
        </TT>
      ) : null}
    </SidePanel>
  );
}

const styles = StyleSheet.create({
  scrim: { backgroundColor: 'rgba(0,0,0,0.55)' },
  panel: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 0,
    width: 400,
    backgroundColor: '#141417',
    paddingTop: TV.edgeY + 12,
    paddingHorizontal: 28,
    paddingRight: TV.edgeX,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 22 },
  row: { minHeight: 50, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 16 },
});
