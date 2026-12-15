// Spicy Lyrics on a TV. The same word-by-word scene as the phone (src/spicy/SpicyLyricsView.tsx),
// made lighter for a TV's slower chip and smaller memory:
//
// - Each picture goes straight to Skia's native view from the JavaScript thread. Nothing Skia
//   passes through Reanimated: on Lucki's 32-bit, 1.75 GB TV, Skia objects handed to the
//   animation thread every frame were freed there and crashed Rakki (1.3.0's N1 crashes).
// - Rows that aren't changing are recorded once and replayed (scene.cacheRows), and a frame where
//   nothing changed isn't drawn at all, so a frame costs about one sung line.
// - No glow around the lines near the sung one and no blur on the lines away from it: both draw
//   every word on screen through a blur filter on every frame. The sung words still glow.
// - Settings → Performance can make the words only sweep, and drop the edge fade (a layer).
// - Nothing to touch on a TV, so no gestures.
import { Skia, SkiaPictureView, useFont, type SkImage, type SkPicture } from '@shopify/react-native-skia';
import { useEffect, useMemo, useRef, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import { useShallow } from 'zustand/react/shallow';

import { FONT_FILES, FONTS } from '@/appearance/fonts';
import { useAppActive, useInBackground } from '@/lib/appActive';
import { useLyricsStyle } from '@/lyrics/style';
import type { Lyrics } from '@/lyrics/types';
import { SPICY_LAYOUT_DEFAULTS, SpicyScene, type SpicyLayout } from '@/spicy/scene';
import { useTheme } from '@/ui/theme';
import { usePerformance } from '~/tv/performance';

/** Skia's own bridge to its native views (what its Canvas uses). */
declare const SkiaViewApi: { setJsiProperty(nativeId: number, name: string, value: unknown): void };

/** The view's handle: on a TV, its native id; in the web preview, a setPicture of its own. */
type PictureViewHandle = { nativeId?: number; redraw(): void; setPicture?(pic: SkPicture): void };

function show(v: PictureViewHandle, pic: SkPicture) {
  if (v.setPicture) {
    v.setPicture(pic);
    return;
  }
  SkiaViewApi.setJsiProperty(v.nativeId!, 'picture', pic);
  v.redraw();
}

function free(pic: SkPicture | undefined) {
  try {
    pic?.dispose();
  } catch {}
}

/** How long everything must be still (paused, nothing moving) before drawing rests. */
const SETTLE_MS = 1500;
/** How long the glide to the next lines takes on the TV. */
const GLIDE_MS = 720;
/** Pictures kept after they're replaced, in case the screen is a frame or two behind. */
const KEEP_PICTURES = 3;
/** While resting, how often to look for play or a seek. */
const REST_CHECK_MS = 50;
/**
 * A chip that can't keep up draws every other frame: a steady 30 looks smoother than 60 with
 * stutters. Recording a frame takes longer than this (on average): every other frame; once it's
 * back under the second figure: every frame again.
 */
const SLOW_WORK_MS = 11;
const FAST_WORK_MS = 7;
/** The settings a TV always draws with (see the top of this file). */
const LIGHT = { lineGlowEnabled: false, lineBlurEnabled: false } as const;
/** Settings → Performance → Lyrics Effects: Light. The words only sweep. */
const LIGHTER = { wordPop: 0, wordLift: 0, letterPop: 0, glowEnabled: false } as const;
/** After a song changes, how long the last song's pictures are kept before they're freed. */
const FREE_LATER_MS = 600;

/** Credits' profile pictures, kept for the session. */
const avatarCache = new Map<string, SkImage>();


export function SpicyLyricsView({
  lyrics,
  nowMs,
  durationMs,
  layout = SPICY_LAYOUT_DEFAULTS,
  onContentEnd,
}: {
  lyrics: Lyrics;
  nowMs: () => number;
  durationMs: () => number;
  /** Tapping a line seeks on the phone; a TV has nothing to tap. */
  onSeek?: (ms: number) => void;
  layout?: SpicyLayout;
  /**
   * Where the lyrics (with their credits) end on screen, as they scroll, how the last line is
   * aligned and the side margin: Next Up sits there, as if it were part of the lyrics.
   */
  onContentEnd?: (y: number, align: 'left' | 'right' | 'center', pad: number) => void;
}) {
  const endRef = useRef(onContentEnd);
  useEffect(() => {
    endRef.current = onContentEnd;
  }, [onContentEnd]);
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
  const view = useRef<PictureViewHandle>(null);
  const active = useAppActive();
  const away = useInBackground();

  const scene = useMemo(() => {
    if (!lead || !bg || !credits || size.w <= 0 || size.h <= 0) return null;
    const s = new SpicyScene(lyrics, { lead, bg, credits }, size.w, size.h, settings, {
      anchor: layout.anchor,
      fadeTop: layout.fadeTop,
      fadeBottom: layout.fadeBottom,
    });
    s.cacheRows = true;
    // An even glide to the next lines: the TV draws fewer frames, and the web mod's quick start
    // turned into a few big jumps.
    s.scrollMs = GLIDE_MS;
    s.scrollEase = 'inOut';
    return s;
  }, [lyrics, lead, bg, credits, size.w, size.h, settings, layout.anchor, layout.fadeTop, layout.fadeBottom]);

  useEffect(() => {
    if (!scene || !active || away) return;
    let raf = 0;
    let rest: ReturnType<typeof setTimeout> | null = null;
    let last = 0;
    let lastMs = -1;
    let movedAt = 0;
    /** Where the picture up now was scrolled to (NaN: nothing drawn by this run yet). */
    let drawnY = Number.NaN;
    let lastEnd = Number.NaN;
    const bounds = Skia.XYWHRect(0, 0, size.w, size.h);
    const rec = Skia.PictureRecorder();
    const old: SkPicture[] = [];
    /** The JS work per drawn frame, averaged: over budget, every other frame; well under, all again. */
    let work = 8;
    let skip = false;
    let odd = false;
    const step = (now: number) => {
      odd = !odd;
      if (skip && odd) {
        raf = requestAnimationFrame(step);
        return;
      }
      const dt = last ? Math.min(now - last, 100) / 1000 : 0;
      last = now;
      const ms = nowMs();
      scene.tick(ms, dt, durationMs());
      const y = scene.scrollState.y;
      const end = Math.round(scene.contentHeight + y);
      if (end !== lastEnd) {
        lastEnd = end;
        endRef.current?.(end, scene.endAlign, scene.sidePad);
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
      // Nothing changed since the last picture: keep it up.
      if (scene.drawStill && y === drawnY) {
        raf = requestAnimationFrame(step);
        return;
      }
      drawnY = y;
      const began = performance.now();
      const canvas = rec.beginRecording(bounds);
      if (edgeFade) scene.draw(canvas);
      else scene.drawUnfaded(canvas);
      const pic = rec.finishRecordingAsPicture();
      // Straight to the native view: the picture never goes through the animation thread.
      if (view.current) show(view.current, pic);
      old.push(pic);
      // The view holds the newest; older ones are let go a few frames later.
      while (old.length > KEEP_PICTURES) free(old.shift());
      // (A hiccup, such as a song loading, used to drop the lyrics to 30 for good.)
      work += (Math.min(performance.now() - began, 50) - work) / 20;
      if (!skip && work > SLOW_WORK_MS) skip = true;
      else if (skip && work < FAST_WORK_MS) skip = false;
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      if (rest) clearTimeout(rest);
      // Not straight away: the screen may still be showing one of them for a frame or two.
      const keep = old.splice(0);
      setTimeout(() => keep.forEach(free), FREE_LATER_MS);
    };
  }, [scene, active, away, size.w, size.h, nowMs, durationMs, edgeFade]);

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

  return (
    <View style={{ flex: 1 }} onLayout={(e: LayoutChangeEvent) => setSize({ w: Math.round(e.nativeEvent.layout.width), h: Math.round(e.nativeEvent.layout.height) })}>
      {scene && !away ? <SkiaPictureView ref={view as never} style={{ flex: 1 }} /> : null}
    </View>
  );
}
