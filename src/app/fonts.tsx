import { Ionicons } from '@/ui/Icon';
import * as Font from 'expo-font';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { FONT_LIST, fontFiles, FONTS, loadFont, type FontKey } from '@/appearance/fonts';
import { addOwnFont, OwnFontError, ownFontSupported, removeOwnFont, useOwnFont } from '@/appearance/ownFont';
import { useAppearance } from '@/appearance/store';
import { tick } from '@/lib/haptics';
import { showToast } from '@/ui/overlays';
import { T } from '@/ui/T';
import { closeKeyboardOnScroll, useSwipeClosesKeyboard } from '@/ui/keyboard';
import { makeStyles, useTheme } from '@/ui/theme';

/** Only what the tiles show: each font's bold (its "Aa" and name) and regular (its note). */
const PREVIEW_FACES = Object.assign({}, ...FONT_LIST.map((f) => fontFiles(f.key, ['bold', 'regular']))) as Record<string, number>;

const TILE_HEIGHT = 118;

/**
 * Settings → Look → Font: the same fonts as the desktop, each tile drawn in its own font. Picking
 * one loads its five weights first, then the whole app (and Spicy lyrics, if they follow the app)
 * switches at once.
 */
export default function FontsScreen() {
  const t = useTheme();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const font = useAppearance((s) => s.font);
  const own = useOwnFont((s) => s.font);
  const [link, setLink] = useState('');
  const [adding, setAdding] = useState(false);
  const swipeKb = useSwipeClosesKeyboard();
  const [previews, setPreviews] = useState(() => Object.keys(PREVIEW_FACES).every((f) => Font.isLoaded(f)));

  useEffect(() => {
    if (previews) return;
    let live = true;
    Font.loadAsync(PREVIEW_FACES).then(
      () => live && setPreviews(true),
      // Whatever loaded shows; the rest draw in the app's font.
      () => live && setPreviews(true),
    );
    return () => {
      live = false;
    };
  }, [previews]);

  const pick = (key: FontKey) => {
    tick();
    loadFont(key).then(
      () => useAppearance.getState().set('font', key),
      () => showToast(`Couldn't load ${FONTS[key].label}.`),
    );
  };

  const pickOwn = () => {
    tick();
    loadFont('own').then(
      () => useAppearance.getState().set('font', 'own'),
      () => showToast("Couldn't load your font."),
    );
  };

  const add = async () => {
    if (!link.trim() || adding) return;
    setAdding(true);
    try {
      const added = await addOwnFont(link);
      setLink('');
      useAppearance.getState().set('font', 'own');
      showToast(`Using ${added.name}`);
    } catch (e) {
      showToast(e instanceof OwnFontError ? e.message : "Couldn't add that font.");
    } finally {
      setAdding(false);
    }
  };

  const remove = () => {
    if (useAppearance.getState().font === 'own') useAppearance.getState().set('font', 'figtree');
    removeOwnFont();
  };

  const tileWidth = (width - t.space.lg * 2 - t.space.sm) / 2;

  return (
    <View {...swipeKb} style={{ flex: 1, backgroundColor: t.colors.page }}>
      <View style={styles.header}>
        <Pressable hitSlop={12} onPress={() => router.back()} accessibilityLabel="Close">
          <Ionicons name="chevron-down" size={28} color={t.colors.text} />
        </Pressable>
        <T style={{ fontFamily: t.fonts.bold, fontSize: t.size(16) }}>Font</T>
        <View style={{ width: 28 }} />
      </View>
      <ScrollView {...closeKeyboardOnScroll} contentContainerStyle={{ padding: t.space.lg, paddingBottom: insets.bottom + t.space.xxl }}>
        {/* How the app reads in the font you use: a page title, then a song. */}
        <View style={styles.sample}>
          <T style={{ fontFamily: t.fonts.display, fontSize: t.size(28), color: t.colors.text }} numberOfLines={1}>
            Good Evening
          </T>
          <View style={styles.sampleRow}>
            <View style={[styles.sampleArt, { backgroundColor: t.colors.accent }]} />
            <View style={{ flex: 1 }}>
              <T variant="bodyStrong" numberOfLines={1}>
                Midnight City
              </T>
              <T variant="caption" numberOfLines={1}>
                M83 · Hurry Up, We&apos;re Dreaming
              </T>
            </View>
          </View>
        </View>

        <View style={styles.grid}>
          {FONT_LIST.map((f) => {
            const on = f.key === font;
            const faces = FONTS[f.key].faces;
            return (
              <Pressable
                key={f.key}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={f.label}
                onPress={() => pick(f.key)}
                style={({ pressed }) => [
                  styles.tile,
                  { width: tileWidth, borderColor: on ? t.colors.accent : 'transparent' },
                  pressed && { opacity: 0.7 },
                ]}>
                {previews ? (
                  <Animated.View entering={t.reduceMotion ? undefined : FadeIn.duration(260).easing(Easing.out(Easing.cubic))} style={{ flex: 1 }}>
                    <T style={{ fontFamily: faces.bold, fontSize: 30, lineHeight: 38, color: t.colors.text }}>Aa</T>
                    <View style={{ flex: 1 }} />
                    <T style={{ fontFamily: faces.bold, fontSize: t.size(15), color: t.colors.text }} numberOfLines={1}>
                      {f.label}
                    </T>
                    <T style={{ fontFamily: faces.regular, fontSize: t.size(12), color: t.colors.textMuted }} numberOfLines={1}>
                      {f.note}
                    </T>
                  </Animated.View>
                ) : null}
                {on ? <Ionicons name="checkmark-circle" size={22} color={t.colors.accent} style={styles.check} /> : null}
              </Pressable>
            );
          })}
        </View>
        {ownFontSupported ? (
          <>
            <T variant="label" style={{ marginTop: t.space.xl, marginBottom: t.space.sm }}>
              Your Own Font
            </T>
            {own ? (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: font === 'own' }}
                accessibilityLabel={own.name}
                onPress={pickOwn}
                style={({ pressed }) => [styles.ownRow, { borderColor: font === 'own' ? t.colors.accent : 'transparent' }, pressed && { opacity: 0.7 }]}>
                <T style={{ fontFamily: own.family, fontSize: 30, lineHeight: 38, color: t.colors.text, marginRight: t.space.md }}>Aa</T>
                <View style={{ flex: 1 }}>
                  <T style={{ fontFamily: own.family, fontSize: t.size(15), color: t.colors.text }} numberOfLines={1}>
                    {own.name}
                  </T>
                  <T variant="caption" style={{ fontSize: t.size(12) }} numberOfLines={1}>
                    {font === 'own' ? 'In use' : 'Tap to use it'}
                  </T>
                </View>
                <Pressable hitSlop={10} accessibilityLabel={`Remove ${own.name}`} onPress={remove} style={{ marginLeft: t.space.md }}>
                  <Ionicons name="trash-outline" size={20} color={t.colors.textMuted} />
                </Pressable>
              </Pressable>
            ) : null}
            <View style={[styles.addCard, own ? { marginTop: t.space.sm } : null]}>
              <T variant="caption" style={{ fontSize: t.size(12) }}>
                Paste a link to a .ttf or .otf file. Rakki keeps a copy, so it works offline. {own ? 'Adding another replaces this one. ' : ''}A font file is
                one weight, so bold text uses it too.
              </T>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: t.space.sm, marginTop: t.space.md }}>
                <TextInput
                  value={link}
                  onChangeText={setLink}
                  onSubmitEditing={() => void add()}
                  autoCapitalize="none"
                  autoCorrect={false}
                  spellCheck={false}
                  keyboardType="url"
                  keyboardAppearance="dark"
                  returnKeyType="done"
                  placeholder="https://…/MyFont.ttf"
                  placeholderTextColor={t.colors.textMuted}
                  style={styles.input}
                />
                <Pressable
                  accessibilityRole="button"
                  disabled={!link.trim() || adding}
                  onPress={() => void add()}
                  style={({ pressed }) => [styles.add, (!link.trim() || adding) && { opacity: 0.4 }, pressed && { opacity: 0.7 }]}>
                  <T variant="bodyStrong" color="#000">
                    {adding ? 'Adding' : 'Add'}
                  </T>
                </Pressable>
              </View>
            </View>
          </>
        ) : null}
        <T variant="caption" style={{ marginTop: t.space.md, fontSize: t.size(12) }}>
          The desktop has the same fonts. Spicy lyrics keep Inter unless Look → Lyrics Style → Font is Same as app (your own font keeps Inter there too).
        </T>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((t) => ({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: t.space.lg,
    paddingVertical: t.space.md,
  },
  sample: { backgroundColor: t.colors.surface, borderRadius: t.radius.card, padding: t.space.lg, gap: t.space.md },
  sampleRow: { flexDirection: 'row', alignItems: 'center', gap: t.space.md },
  sampleArt: { width: 44, height: 44, borderRadius: t.radius.art, opacity: 0.85 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: t.space.sm, marginTop: t.space.xl },
  tile: {
    height: TILE_HEIGHT,
    padding: t.space.md,
    borderRadius: t.radius.card,
    borderWidth: 2,
    backgroundColor: t.colors.surface,
  },
  check: { position: 'absolute', top: t.space.sm, right: t.space.sm },
  ownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: t.space.md,
    borderRadius: t.radius.card,
    borderWidth: 2,
    backgroundColor: t.colors.surface,
  },
  addCard: { backgroundColor: t.colors.surface, borderRadius: t.radius.card, padding: t.space.lg },
  input: {
    flex: 1,
    height: 40,
    paddingHorizontal: t.space.md,
    borderRadius: t.radius.card,
    backgroundColor: t.colors.surface3,
    color: t.colors.text,
    fontFamily: t.fonts.regular,
    fontSize: t.size(14),
  },
  add: { height: 36, paddingHorizontal: t.space.lg, borderRadius: t.radius.pill, backgroundColor: t.colors.accent, alignItems: 'center', justifyContent: 'center' },
}));
