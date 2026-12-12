// Spicy Lyrics on a TV. The same word-by-word scene as the phone (src/spicy/SpicyLyricsView.tsx),
// made lighter for a TV's slower chip, which is what made the lyrics feel like 20 frames a second:
//
// - The scroll moves on the UI thread. The scene is recorded on the JavaScript thread, which on a
//   TV manages about 30 pictures a second; each picture remembers where it was scrolled to, and
//   the UI thread moves it the rest of the way at the screen's full rate, with the same glide.
//   Line changes (the biggest motion on screen) are smooth even when the words step at 30.
// - The edge fade is drawn by the UI thread around the moved picture (it can't be baked in).
// - No glow around the lines near the sung one and no blur on the lines away from it: both draw
//   every word on screen through a blur filter on every frame. The sung words still glow.
// - Nothing to touch on a TV, so no gestures.
import {
  Canvas,
  Group,
  LinearGradient,
  Picture,
  Rect,
  Skia,
  useFont,
  vec,
  type SkImage,
  type SkPicture,
} from '@shopify/react-native-skia';
import { useEffect, useMemo, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { Easing, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnUI } from 'react-native-worklets';
import { useShallow } from 'zustand/react/shallow';

import { FONT_FILES, FONTS } from '@/appearance/fonts';
import { useAppActive, useInBackground } from '@/lib/appActive';
import { useLyricsStyle } from '@/lyrics/style';
import type { Lyrics } from '@/lyrics/types';
import { SCROLL_MS, SPICY_LAYOUT_DEFAULTS, SpicyScene, type SpicyLayout } from '@/spicy/scene';
import { useTheme } from '@/ui/theme';
import { usePerformance } from '~/tv/performance';

function emptyPicture(): SkPicture {
  const rec = Skia.PictureRecorder();
  rec.beginRecording(Skia.XYWHRect(0, 0, 1, 1));
  return rec.finishRecordingAsPicture();
}

/** How long everything must be still (paused, nothing moving) before drawing rests. */
const SETTLE_MS = 1500;
/** Pictures kept after they're replaced, in case the screen is a few frames behind. */
const KEEP_PICTURES = 4;
/** While resting, how often to look for play or a seek. */
const REST_CHECK_MS = 50;
/** A chip that can't keep up draws every other frame: a steady 30 looks smoother than 60 with stutters. */
const SLOW_FRAME_MS = 22;
/** Rows drawn this far past the edges, so a picture moved ahead of the next one never shows a gap. */
const CULL_MARGIN = 160;
/** The scene's own glide (the web mod's cubic-bezier(0.22, 1, 0.36, 1)). */
const GLIDE = { duration: SCROLL_MS, easing: Easing.bezier(0.22, 1, 0.36, 1) };
/** The settings a TV always draws with (see the top of this file). */
const LIGHT = { lineGlowEnabled: false, lineBlurEnabled: false } as const;
/** Settings → Performance → Lyrics Effects: Light. The words only sweep. */
const LIGHTER = { wordPop: 0, wordLift: 0, letterPop: 0, glowEnabled: false } as const;
/** After a song changes, how long the last song's pictures are kept before they're freed. */
const FREE_LATER_MS = 600;

/** Frees old pictures on the UI thread, between draws and after the newer picture is up. */
function disposePictures(pictures: SkPicture[]) {
  'worklet';
  for (const p of pictures) p.dispose();
}

/** Credits' profile pictures, kept for the session. */
const avatarCache = new Map<string, SkImage>();

/** A recorded picture and the scroll position it was recorded at. */
type Frame = { pic: SkPicture; y: number };

export function SpicyLyricsView({
  lyrics,
  nowMs,
  durationMs,
  layout = SPICY_LAYOUT_DEFAULTS,
}: {
  lyrics: Lyrics;
  nowMs: () => number;
  durationMs: () => number;
  /** Tapping a line seeks on the phone; a TV has nothing to tap. */
  onSeek?: (ms: number) => void;
  layout?: SpicyLayout;
}) {
  const t = useTheme();
  const style = useLyricsStyle(useShallow((s) => ({ spicy: s.spicy, scale: s.spicySize, font: s.spicyFont, color: s.spicyColor })));
  const app = t.appearance.font;
  const faces = style.font === 'app' && app !== 'own' ? (FONTS[app]?.faces ?? FONTS.inter.faces) : FONTS.inter.faces;
  const files = FONT_FILES as Record<string, number>;
  const [size, setSize] = useState({ w: 0, h: 0 });
  const fontSize = Math.max(26, Math.min(44, size.w * 0.08)) * style.scale;
  const lead = useFont(files[faces.bold], fontSize);
  const bg = useFont(files[faces.semibold], fontSize * 0.75);
  const credits = useFont(files[faces.semibold], 16);
  const light = usePerformance((p) => p.lightLyrics);
  const edgeFade = usePerformance((p) => p.lyricsFade);
  const settings = useMemo(
    () => ({ ...style.spicy, ...LIGHT, ...(light ? LIGHTER : null), color: style.color === 'accent' ? t.colors.accent : '#ffffff' }),
    [style.spicy, style.color, t.colors.accent, light],
  );
  const [blank] = useState(emptyPicture);
  const frame = useSharedValue<Frame>({ pic: blank, y: 0 });
  /** Where the content shows now: glides on the UI thread, follows the pictures otherwise. */
  const shownY = useSharedValue(0);
  const active = useAppActive();
  const away = useInBackground();

  const scene = useMemo(() => {
    if (!lead || !bg || !credits || size.w <= 0 || size.h <= 0) return null;
    const s = new SpicyScene(lyrics, { lead, bg, credits }, size.w, size.h, settings, {
      anchor: layout.anchor,
      fadeTop: layout.fadeTop,
      fadeBottom: layout.fadeBottom,
    });
    s.cullMargin = CULL_MARGIN;
    s.cacheRows = true;
    return s;
  }, [lyrics, lead, bg, credits, size.w, size.h, settings, layout.anchor, layout.fadeTop, layout.fadeBottom]);

  useEffect(() => {
    if (!scene || !active) return;
    let raf = 0;
    let rest: ReturnType<typeof setTimeout> | null = null;
    let last = 0;
    let lastMs = -1;
    let movedAt = 0;
    let seq = scene.glideSeq;
    let glideEnds = 0;
    let followed = Number.NaN;
    /** Where the picture up now was recorded (NaN: nothing recorded by this run yet). */
    let drawnY = Number.NaN;
    const bounds = Skia.XYWHRect(0, 0, size.w, size.h);
    const rec = Skia.PictureRecorder();
    const old: SkPicture[] = [];
    // The picture up now, kept here (reading the shared value back from this thread every frame
    // would wait on the UI thread each time).
    let up = frame.value.pic;
    let avg = 1000 / 60;
    let skip = false;
    let odd = false;
    const step = (now: number) => {
      odd = !odd;
      if (skip && odd) {
        raf = requestAnimationFrame(step);
        return;
      }
      if (last && !skip) {
        avg += (Math.min(now - last, 100) - avg) / 30;
        if (avg > SLOW_FRAME_MS) skip = true;
      }
      const dt = last ? Math.min(now - last, 100) / 1000 : 0;
      last = now;
      const ms = nowMs();
      scene.tick(ms, dt, durationMs());
      const { y, to } = scene.scrollState;
      // A new glide: the UI thread runs it at full rate. A jump (a seek): straight there.
      // Otherwise (resting, or unsynced lyrics creeping down) it follows the pictures.
      if (scene.glideSeq !== seq) {
        seq = scene.glideSeq;
        if (scene.glideAnimated) {
          shownY.set(withTiming(to, GLIDE));
          glideEnds = now + SCROLL_MS;
        } else {
          shownY.set(to);
          glideEnds = 0;
        }
        followed = Number.NaN;
      } else if (now > glideEnds && y !== followed) {
        followed = y;
        shownY.set(y);
      }
      if (ms !== lastMs || !scene.settled) movedAt = now;
      lastMs = ms;
      if (now - movedAt > SETTLE_MS) {
        rest = setTimeout(() => {
          rest = null;
          last = 0;
          raf = requestAnimationFrame(step);
        }, REST_CHECK_MS);
        return;
      }
      // Nothing changed but the scroll (moved on the UI thread): keep the picture up. Once a
      // glide ends, one more so rows that scrolled in are there.
      if (scene.drawStill && (y === drawnY || now <= glideEnds)) {
        raf = requestAnimationFrame(step);
        return;
      }
      drawnY = y;
      scene.drawUnfaded(rec.beginRecording(bounds));
      const next = rec.finishRecordingAsPicture();
      old.push(up);
      up = next;
      frame.value = { pic: next, y };
      if (old.length >= KEEP_PICTURES * 2) scheduleOnUI(disposePictures, old.splice(0, old.length - KEEP_PICTURES));
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      if (rest) clearTimeout(rest);
      // Not straight away: the screen may still be showing one of them for a frame or two.
      const last = old.splice(0);
      if (last.length) setTimeout(() => scheduleOnUI(disposePictures, last), FREE_LATER_MS);
    };
  }, [scene, active, size.w, size.h, nowMs, durationMs, frame, shownY]);

  useEffect(() => {
    if (!scene) return;
    return () => {
      setTimeout(() => scene.dispose(), FREE_LATER_MS);
    };
  }, [scene]);

  useEffect(() => {
    if (!scene) return;
    let alive = true;
    for (const url of scene.avatarUrls()) {
      const cached = avatarCache.get(url);
      if (cached) {
        scene.setImage(url, cached);
        continue;
      }
      Skia.Data.fromURI(url)
        .then((data) => {
          const image = Skia.Image.MakeImageFromEncoded(data);
          if (!image) return;
          avatarCache.set(url, image);
          if (alive) scene.setImage(url, image);
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
    };
  }, [scene]);

  // The picture, moved from where it was recorded to where the content shows now.
  const pic = useDerivedValue(() => frame.get().pic);
  const shift = useDerivedValue(() => [{ translateY: shownY.get() - frame.get().y }]);
  // The edge fade (the scene's own, drawn here): the top one grows in only as lines scroll up
  // under it, so the first line isn't dimmed while it rests at the top.
  const h = Math.max(1, size.h);
  const top = scene?.scrollState.top ?? 0;
  const { fadeTop, fadeBottom } = layout;
  const fading = edgeFade && (fadeTop > 0 || fadeBottom > 0);
  const stops = useDerivedValue(() => {
    const ft = fadeTop * Math.max(0, Math.min(1, (top - shownY.get()) / Math.max(1, fadeTop)));
    return [0, Math.min(0.49, Math.round(ft) / h), Math.max(0.51, 1 - Math.round(fadeBottom) / h), 1];
  });

  return (
    <View style={{ flex: 1 }} onLayout={(e: LayoutChangeEvent) => setSize({ w: Math.round(e.nativeEvent.layout.width), h: Math.round(e.nativeEvent.layout.height) })}>
      {scene && !away ? (
        <Canvas style={{ flex: 1 }}>
          <Group layer={fading}>
            <Group transform={shift}>
              <Picture picture={pic} />
            </Group>
            {fading ? (
              <Rect x={0} y={0} width={size.w} height={h} blendMode="dstIn">
                <LinearGradient start={vec(0, 0)} end={vec(0, h)} colors={['transparent', 'black', 'black', 'transparent']} positions={stops} />
              </Rect>
            ) : null}
          </Group>
        </Canvas>
      ) : null}
    </View>
  );
}
