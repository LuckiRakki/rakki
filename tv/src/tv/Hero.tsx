// Home's banner: one recommendation at a time (a Daily Mix, something new in your library, an album
// to rediscover, your top artist, what's on repeat), big, with its cover on the right and a line
// about it. It moves on by itself every few seconds; focused, it holds still and Left / Right
// step through them. Select plays it; hold Select for its menu.
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, { Easing, FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import type { BaseItem } from '@/api/jellyfin';
import { useAuth } from '@/auth/store';
import { artColor } from '@/lib/blurhash';
import { Artwork } from '@/ui/Artwork';
import { FadeColor } from '@/ui/FadeColor';
import { openMenu } from '@/ui/overlays';
import { useTheme } from '@/ui/theme';
import { Focus, Ring } from '~/tv/Focus';
import { TVFocusGuideView, useTVEventHandler, type HWEvent } from '~/tv/platform';
import { MOTION, TT } from '~/tv/ui';

export interface Slide {
  key: string;
  /** What kind of pick it is ("Made for You"). */
  eyebrow: string;
  title: string;
  blurb: string;
  item: BaseItem;
  round?: boolean;
  play(): void;
}

/** Each pick shows this long before the next (while the banner isn't focused). */
const SHOW_MS = 8000;
const UP = 1;
export const HERO_H = 196;
const ART = 156;

export function Hero({ slides, width, preferred }: { slides: Slide[]; width: number; preferred?: boolean }) {
  const t = useTheme();
  const client = useAuth((s) => s.client);
  const [at, setAt] = useState(0);
  const [focused, setFocused] = useState(false);
  const focusedRef = useRef(false);
  const count = slides.length;
  const i = count ? at % count : 0;
  const slide = slides[i];

  // On by itself while you're elsewhere on the page.
  useEffect(() => {
    if (focused || count < 2) return;
    const id = setTimeout(() => setAt((n) => n + 1), SHOW_MS);
    return () => clearTimeout(id);
  }, [focused, count, at]);

  useTVEventHandler((e: HWEvent) => {
    if (!focusedRef.current || e.eventKeyAction !== UP || count < 2) return;
    if (e.eventType === 'right') setAt((n) => n + 1);
    else if (e.eventType === 'left') setAt((n) => n - 1 + count);
  });

  const grow = useSharedValue(1);
  const grown = useAnimatedStyle(() => ({ transform: [{ scale: grow.get() }] }));

  if (!slide) return <HeroPlaceholder width={width} />;
  const tint = t.tint(artColor(client?.blurhash(slide.item)));

  return (
    // Left and Right stay on the banner (they flip through it); the mini player is a row down.
    <TVFocusGuideView trapFocusLeft trapFocusRight>
      <Focus
        ring={false}
        grow={1}
        memo="hero"
        preferred={preferred}
        onFocus={() => {
          focusedRef.current = true;
          setFocused(true);
          grow.set(withTiming(1.015, { duration: MOTION.quick, easing: Easing.out(Easing.cubic) }));
        }}
        onBlur={() => {
          focusedRef.current = false;
          setFocused(false);
          grow.set(withTiming(1, { duration: MOTION.quick }));
        }}
        onPress={() => slide.play()}
        onLongPress={() => openMenu(slide.item)}
        accessibilityLabel={`${slide.eyebrow}: ${slide.title}`}>
        {() => (
          <Animated.View style={[{ width, height: HERO_H }, grown]}>
            <View style={styles.panel}>
              {/* The pick's colour, easing from one to the next, darkened toward the words. */}
              <FadeColor color={tint} />
              <LinearGradient
                colors={['rgba(8,8,10,0.78)', 'rgba(8,8,10,0.35)', 'rgba(8,8,10,0.1)']}
                locations={[0, 0.55, 1]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={StyleSheet.absoluteFill}
              />
              <Animated.View key={slide.key} entering={FadeIn.duration(MOTION.enter + 140)} exiting={FadeOut.duration(MOTION.leave)} style={styles.content}>
                <View style={styles.words}>
                  <TT variant="label" color={t.colors.accentText}>
                    {slide.eyebrow}
                  </TT>
                  <TT variant="display" numberOfLines={1} style={{ marginTop: 8 }}>
                    {slide.title}
                  </TT>
                  <TT variant="body" numberOfLines={2} color={t.colors.textSecondary} style={{ marginTop: 6, maxWidth: 440 }}>
                    {slide.blurb}
                  </TT>
                </View>
                <Artwork item={slide.item} size={ART} rounded={slide.round ? ART / 2 : 12} style={styles.art} />
              </Animated.View>
              {count > 1 ? (
                <View style={styles.dots}>
                  {slides.map((s, n) => (
                    <Dot key={s.key} on={n === i} />
                  ))}
                </View>
              ) : null}
            </View>
            {focused ? <Ring radius={18} /> : null}
          </Animated.View>
        )}
      </Focus>
    </TVFocusGuideView>
  );
}

function Dot({ on }: { on: boolean }) {
  const w = useSharedValue(on ? 18 : 6);
  useEffect(() => {
    w.set(withTiming(on ? 18 : 6, { duration: MOTION.enter, easing: Easing.out(Easing.cubic) }));
  }, [on, w]);
  const style = useAnimatedStyle(() => ({ width: w.get() }));
  return <Animated.View style={[styles.dot, { backgroundColor: on ? '#FFFFFF' : 'rgba(255,255,255,0.35)' }, style]} />;
}

export function HeroPlaceholder({ width }: { width: number }) {
  return <View style={[styles.panel, { width, height: HERO_H, backgroundColor: 'rgba(255,255,255,0.06)' }]} />;
}

const styles = StyleSheet.create({
  panel: { flex: 1, borderRadius: 18, overflow: 'hidden' },
  content: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', paddingLeft: 30, paddingRight: 22 },
  words: { flex: 1, paddingRight: 24, paddingBottom: 10 },
  art: { shadowColor: '#000', shadowOpacity: 0.45, shadowRadius: 16, shadowOffset: { width: 0, height: 8 } },
  dots: { position: 'absolute', left: 30, bottom: 16, flexDirection: 'row', gap: 6 },
  dot: { height: 6, borderRadius: 3 },
});
