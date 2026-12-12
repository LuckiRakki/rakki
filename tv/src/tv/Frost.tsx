// Glass for the TV's panels (the open mini player): the moving background behind the panel,
// frosted. The TV app has no live blur of the page under a panel (that's a native module, for the
// next .apk), so the glass is made of the backdrop itself: the playing cover's flow, lined up with
// the screen's and blurred twice as soft, smoked and edged like the phone's Frost (Tint colours
// it by the album). The page's cards don't show through it, so it stays calm to read.
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { useAuth } from '@/auth/store';
import { localArtUri } from '@/downloads/store';
import { artColor } from '@/lib/blurhash';
import { usePlayer } from '@/player/store';
import { Kawarp, prepareKawarp } from '@/spicy/Kawarp';
import { backdropFlowClock } from '@/ui/AppBackdrop';
import { FadeColor, SONG_FADE_MS } from '@/ui/FadeColor';
import { useTheme } from '@/ui/theme';

/** How much softer than the backdrop the glass blurs it. */
const FROST_BLUR = 2.2;

/** The cover the backdrop flows (as AppBackdrop picks it). */
function useFlowCover() {
  const client = useAuth((s) => s.client);
  const track = usePlayer((s) => s.queue[s.index]?.item);
  const uri = track ? (localArtUri(track.AlbumId ?? track.Id) ?? client?.imageUrl(track, 300)) : undefined;
  const base = track ? artColor(client?.blurhash(track)) : undefined;
  return { uri, base };
}

/** Blur the next song's glass ahead, so opening the panel never waits for it. */
export function usePrepareFrost() {
  const { uri } = useFlowCover();
  useEffect(() => {
    void prepareKawarp(uri, FROST_BLUR);
  }, [uri]);
}

/**
 * Fills its holder (which clips it). `top` and `left` are where the holder sits on the screen, so
 * the frosted flow lines up with the backdrop around it.
 */
export function Frost({ top, left = 0 }: { top: number; left?: number }) {
  const t = useTheme();
  const { width, height } = useWindowDimensions();
  const { uri, base } = useFlowCover();
  // Clear has no panels elsewhere, but this one floats over the page: it gets Frost's smoke.
  const smoke = t.glass.kind === 'tint' ? t.glass.fill : 'rgba(14,14,18,0.55)';
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <View style={{ position: 'absolute', left: -left, top: -top, width, height }}>
        <FadeColor color={base ? t.tint(base) : t.colors.bg} style={StyleSheet.absoluteFill}>
          {uri && t.backdrop !== 'none' ? <Kawarp uri={uri} clock={backdropFlowClock()} blur={FROST_BLUR} fade={SONG_FADE_MS} /> : null}
        </FadeColor>
      </View>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: smoke }]} />
      {/* A faint sheen down from the top edge, as light catches glass. */}
      <LinearGradient colors={['rgba(255,255,255,0.08)', 'rgba(255,255,255,0)']} locations={[0, 0.4]} style={StyleSheet.absoluteFill} />
    </View>
  );
}
