import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';

import { checkLastfmKey, LastfmError } from '@/lib/lastfm';
import { SOURCE_NAMES } from '@/lib/worldwide';
import { useSettings, type WorldSource } from '@/settings/store';
import { Segmented } from '@/ui/Segmented';
import { Toggle } from '@/ui/SettingRows';
import { T } from '@/ui/T';
import { makeStyles, useTheme } from '@/ui/theme';

const GET_KEY_URL = 'https://www.last.fm/api/account/create';

const SOURCES: { value: WorldSource; label: string }[] = [
  { value: 'listenbrainz', label: SOURCE_NAMES.listenbrainz },
  { value: 'lastfm', label: SOURCE_NAMES.lastfm },
];

/**
 * Settings → Worldwide Data: where worldwide play counts and similar artists come from
 * (ListenBrainz by default, free; Last.fm with the user's own key, which needs Last.fm Pro
 * since December 2026), and the Last.fm key. The key is shared with the Rakki plugin on the
 * server when there is one (lib/companion.ts).
 */
export function LastfmSettings() {
  const t = useTheme();
  const styles = useStyles();
  const saved = useSettings((s) => s.lastfmApiKey);
  const source = useSettings((s) => s.worldSource);
  const albumPlays = useSettings((s) => s.lastfmAlbumPlays);
  const [key, setKey] = useState(saved);
  const [state, setState] = useState<{ checking: boolean; result: string | null }>({ checking: false, result: null });

  const save = (value: string) => {
    setKey(value);
    setState({ checking: false, result: null });
    useSettings.getState().set('lastfmApiKey', value.trim());
  };

  const check = async () => {
    if (!key.trim()) return;
    setState({ checking: true, result: null });
    try {
      await checkLastfmKey(key);
      setState({ checking: false, result: 'Works. Last.fm answers whenever ListenBrainz can’t, or first if you pick it.' });
    } catch (e) {
      setState({
        checking: false,
        result:
          e instanceof LastfmError && e.code === 33
            ? 'Last.fm only answers this key with Last.fm Pro, so ListenBrainz answers for now. The key stays in case you get Pro.'
            : e instanceof LastfmError
              ? e.message
              : 'That key didn’t work.',
      });
    }
  };

  return (
    <>
      <T variant="label" style={styles.section}>
        Worldwide Data
      </T>
      <View style={styles.card}>
        <T variant="bodyStrong">Source</T>
        <T variant="caption" style={{ fontSize: t.size(12), marginTop: 2, marginBottom: t.space.md }}>
          Worldwide plays for artists&apos; popular songs and on album pages, and similar artists
          for the smart queue. ListenBrainz is free and needs nothing. Last.fm needs your own key,
          and since December 2026 Last.fm only answers keys whose owner has Last.fm Pro. The one
          you pick answers first; the other fills in when it can&apos;t.
        </T>
        <Segmented options={SOURCES} value={source} onChange={(v) => useSettings.getState().set('worldSource', v)} />
        <Toggle
          label="Plays on Albums"
          detail="Worldwide play counts under each song on album pages"
          value={albumPlays}
          onChange={(v) => useSettings.getState().set('lastfmAlbumPlays', v)}
        />
        <T variant="bodyStrong" style={{ marginTop: t.space.lg }}>
          Last.fm API Key
        </T>
        <T variant="caption" style={{ fontSize: t.size(12), marginTop: 2 }}>
          Optional. If your server has the Rakki plugin, it gets the key too (for Daily Mixes), and
          a key already there fills in here.
        </T>
        <TextInput
          value={key}
          onChangeText={save}
          placeholder="Paste your API key"
          placeholderTextColor={t.colors.textMuted}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          keyboardAppearance="dark"
          selectionColor={t.colors.accent}
          style={styles.input}
        />
        {state.result ? (
          <T variant="caption" style={{ fontSize: t.size(12), marginTop: t.space.sm }}>
            {state.result}
          </T>
        ) : null}
        <View style={styles.buttons}>
          <Pressable
            onPress={() => void WebBrowser.openBrowserAsync(GET_KEY_URL)}
            style={({ pressed }) => [styles.button, pressed && { opacity: 0.7 }]}>
            <T variant="bodyStrong">Get a Key</T>
          </Pressable>
          <Pressable
            disabled={!key.trim() || state.checking}
            onPress={() => void check()}
            style={({ pressed }) => [styles.button, (!key.trim() || pressed) && { opacity: 0.5 }]}>
            {state.checking ? <ActivityIndicator color={t.colors.text} /> : <T variant="bodyStrong">Check</T>}
          </Pressable>
        </View>
      </View>
    </>
  );
}

const useStyles = makeStyles((t) => ({
  section: { marginTop: t.space.xl, marginBottom: t.space.sm },
  card: { backgroundColor: t.colors.surface, borderRadius: t.radius.card, padding: t.space.lg },
  input: {
    marginTop: t.space.md,
    height: 42,
    paddingHorizontal: t.space.md,
    borderRadius: t.radius.card,
    backgroundColor: t.colors.surface3,
    color: t.colors.text,
    fontFamily: t.fonts.medium,
    fontSize: t.size(14),
  },
  buttons: { flexDirection: 'row', gap: t.space.sm, marginTop: t.space.md },
  button: {
    flex: 1,
    height: 40,
    borderRadius: t.radius.pill,
    backgroundColor: t.colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
}));
