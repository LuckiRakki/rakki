// Settings, sized for the remote: each row shows its choice on the right, and Select moves to
// the next one. The same settings as the phone (shared stores), only the ones that matter on a TV.
import { router } from 'expo-router';
import * as Device from 'expo-device';
import { Alert, ScrollView, View } from 'react-native';

import { signOut, switchAccount } from '@/auth/actions';
import { accountKey, useAuth } from '@/auth/store';
import { useAppearance } from '@/appearance/store';
import { useLyricsStyle } from '@/lyrics/style';
import { appVersion, buildStamp, checkForUpdate } from '@/lib/updates';
import { BITRATE_OPTIONS, useSettings } from '@/settings/store';
import { Ionicons } from '@/ui/Icon';
import { useTheme } from '@/ui/theme';
import { CROSSFADE_OPTIONS, crossfadeLabel, setCrossfade, useCrossfade } from '~/tv/crossfade';
import { Focus } from '~/tv/Focus';
import { LYRIC_SIZES, setLyricAlign, setLyricSize, useLyricAlign, useLyricSize } from '~/tv/lyricsLook';
import { TT, TV } from '~/tv/ui';
import { setFrameMeter, useFrameMeter } from '~/tv/FrameMeter';
import { setPerformance, usePerformance } from '~/tv/performance';

const INK = '#0B0B0D';

/** The next choice after `value` (wrapping round). */
function next<T>(options: readonly T[], value: T): T {
  const i = options.indexOf(value);
  return options[(i + 1) % options.length];
}

function Row({
  label,
  detail,
  value,
  onPress,
  icon,
  memo,
  preferred,
}: {
  label: string;
  detail?: string;
  value?: string;
  onPress: () => void;
  icon?: React.ComponentProps<typeof Ionicons>['name'];
  memo?: string;
  preferred?: boolean;
}) {
  const t = useTheme();
  return (
    <Focus onPress={onPress} ring={false} grow={1.01} memo={memo} preferred={preferred} accessibilityLabel={label}>
      {(focused) => (
        <View
          style={{
            minHeight: 60,
            borderRadius: 12,
            paddingHorizontal: 18,
            paddingVertical: 10,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 14,
            backgroundColor: focused ? '#FFFFFF' : 'rgba(255,255,255,0.06)',
          }}>
          {icon ? <Ionicons name={icon} size={20} color={focused ? INK : t.colors.textSecondary} /> : null}
          <View style={{ flex: 1 }}>
            <TT variant="bodyStrong" color={focused ? INK : t.colors.text}>
              {label}
            </TT>
            {detail ? (
              <TT variant="caption" color={focused ? 'rgba(11,11,13,0.7)' : t.colors.textMuted} style={{ marginTop: 2 }}>
                {detail}
              </TT>
            ) : null}
          </View>
          {value ? (
            <TT variant="bodyStrong" color={focused ? INK : t.colors.accentText}>
              {value}
            </TT>
          ) : null}
        </View>
      )}
    </Focus>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <TT variant="label" style={{ marginLeft: 4, marginBottom: 2 }}>
        {title}
      </TT>
      {children}
    </View>
  );
}

const onOff = (on: boolean) => (on ? 'On' : 'Off');

export function Settings() {
  const session = useAuth((s) => s.session);
  const accounts = useAuth((s) => s.accounts);
  const s = useSettings();
  const fade = useCrossfade((c) => c.seconds);
  const lyricSize = useLyricSize();
  const frameMeter = useFrameMeter((x) => x.on);
  const lyricAlign = useLyricAlign();
  const look = useAppearance();
  const perf = usePerformance();
  const others = accounts.filter((a) => !session || accountKey(a) !== accountKey(session));
  const quality = BITRATE_OPTIONS.find((o) => o.value === s.wifiBitrate) ?? BITRATE_OPTIONS[0];
  const stamp = buildStamp();

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingTop: TV.pageTop, paddingBottom: TV.edgeY + 40, paddingLeft: TV.content, paddingRight: TV.edgeX }}
      showsVerticalScrollIndicator={false}>
      <View style={{ marginTop: 6, gap: 26, maxWidth: 640 }}>
        <Group title="Account">
          <Row
            icon="person-circle-outline"
            label={session?.userName ?? 'Not signed in'}
            detail={session ? `${session.serverName} · ${session.serverUrl}` : undefined}
            value="Sign Out"
            memo="sign-out"
            onPress={() =>
              Alert.alert('Sign out?', `${session?.serverName ?? 'This server'} will no longer be on this TV.`, [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Sign Out', style: 'destructive', onPress: () => void signOut() },
              ])
            }
          />
          {others.map((a) => (
            <Row
              key={accountKey(a)}
              icon="swap-horizontal"
              label={`Switch to ${a.userName}`}
              detail={`${a.serverName} · ${a.serverUrl}`}
              memo={`account:${accountKey(a)}`}
              onPress={() => void switchAccount(a)}
            />
          ))}
          <Row icon="add" label="Add Account" memo="add-account" onPress={() => router.push('/add-account')} />
        </Group>

        <Group title="Devices">
          <Row
            icon="tv-outline"
            label="Devices"
            detail="Bring music from your phone or computer to this TV, or send it there"
            memo="devices"
            onPress={() => router.push('/devices')}
          />
        </Group>

        <Group title="Playback">
          <Row
            label="Streaming Quality"
            detail={quality.detail}
            value={quality.label}
            memo="quality"
            onPress={() => s.set('wifiBitrate', next(BITRATE_OPTIONS.map((o) => o.value), s.wifiBitrate))}
          />
          <Row
            label="Even Out Loudness"
            detail="Songs play at about the same volume"
            value={onOff(s.normalize)}
            memo="normalize"
            onPress={() => s.set('normalize', !s.normalize)}
          />
          <Row
            label="Crossfade"
            detail="The next song fades in as this one fades out"
            value={crossfadeLabel(fade)}
            memo="crossfade"
            onPress={() => setCrossfade(next(CROSSFADE_OPTIONS, fade as (typeof CROSSFADE_OPTIONS)[number]))}
          />
          <Row
            label="Autoplay"
            detail="When the queue ends, keep going with similar songs"
            value={onOff(s.autoplay)}
            memo="autoplay"
            onPress={() => s.set('autoplay', !s.autoplay)}
          />
          <Row
            label="Autoplay Music Videos"
            detail="When a music video ends, play the next one"
            value={onOff(s.videoAutoplay)}
            memo="video-autoplay"
            onPress={() => s.set('videoAutoplay', !s.videoAutoplay)}
          />
          <Row
            label="Count Radio Plays"
            detail="Songs from your library heard on the radio count as plays"
            value={onOff(s.countRadio)}
            memo="count-radio"
            onPress={() => s.set('countRadio', !s.countRadio)}
          />
        </Group>

        <Group title="Look">
          <Row
            label="Lyrics"
            detail={s.lyricsMode === 'spicy' ? 'Word by word, with the full Spicy Lyrics look' : 'Clean, line by line'}
            value={s.lyricsMode === 'spicy' ? 'Spicy' : 'Regular'}
            memo="lyrics"
            onPress={() => s.set('lyricsMode', s.lyricsMode === 'spicy' ? 'regular' : 'spicy')}
          />
          <Row
            label="Lyrics Size"
            detail="How big the lyrics are on the player"
            value={lyricSize.label}
            memo="lyrics-size"
            onPress={() => setLyricSize(next(LYRIC_SIZES, lyricSize).scale)}
          />
          <Row
            label="Lyrics Alignment"
            value={lyricAlign === 'center' ? 'Centered' : 'Left'}
            memo="lyrics-align"
            onPress={() => setLyricAlign(lyricAlign === 'center' ? 'left' : 'center')}
          />
          <Row
            label="Progress When Idle"
            detail={
              perf.idleProgress === 'cover'
                ? 'A thin progress line stays under the cover when the controls hide'
                : perf.idleProgress === 'bottom'
                  ? 'A thin progress line stays along the bottom when the controls hide'
                  : 'Nothing stays when the controls hide'
            }
            value={perf.idleProgress === 'cover' ? 'Under Cover' : perf.idleProgress === 'bottom' ? 'Bottom' : 'Off'}
            memo="idle-progress"
            onPress={() => setPerformance('idleProgress', next(['off', 'bottom', 'cover'] as const, perf.idleProgress))}
          />
          <Row
            label="Glass"
            detail={look.glass === 'frost' ? 'Smoked glass panels' : look.glass === 'clear' ? 'No panels, a dark fade' : 'Glass coloured by the album'}
            value={look.glass === 'frost' ? 'Frost' : look.glass === 'clear' ? 'Clear' : 'Tint'}
            memo="glass"
            onPress={() => look.set('glass', next(['frost', 'clear', 'tint'] as const, look.glass))}
          />
          <Row
            label="Pause Button"
            value={look.pauseStyle === 'circle' ? 'Circle' : 'Plain'}
            memo="pause-style"
            onPress={() => look.set('pauseStyle', look.pauseStyle === 'circle' ? 'plain' : 'circle')}
          />
        </Group>

        <Group title="Performance">
          <Row
            label="Background"
            detail={look.playerMotion === 0 ? 'The blurred album cover, still: the lightest' : 'The blurred album cover, flowing'}
            value={look.playerMotion === 0 ? 'Still Blur' : look.playerMotion < 1 ? 'Slow' : look.playerMotion > 1 ? 'Fast' : 'Normal'}
            memo="motion"
            onPress={() => {
              const to = next([1, 1.6, 0, 0.5], look.playerMotion);
              look.set('playerMotion', to);
              // The player's background is the lyrics' own (its Movement), so it follows too.
              useLyricsStyle.getState().set('backdropMotion', to);
            }}
          />
          <Row
            label="Animations"
            detail={look.motion === 'reduced' ? 'Fewer: screens and panels switch straight away, and the background stays still' : 'Everything slides and settles'}
            value={look.motion === 'reduced' ? 'Fewer' : 'Full'}
            memo="animations"
            onPress={() => look.set('motion', look.motion === 'reduced' ? 'system' : 'reduced')}
          />
          <Row
            label="Lyrics Effects"
            detail={perf.lightLyrics ? 'Light: the words only sweep (no popping or glow)' : 'Full: the words pop, lift and glow as they\'re sung'}
            value={perf.lightLyrics ? 'Light' : 'Full'}
            memo="lyrics-effects"
            onPress={() => setPerformance('lightLyrics', !perf.lightLyrics)}
          />
          <Row
            label="Lyrics Edge Fade"
            detail="The lyrics fade out at the top and bottom (one more layer drawn every frame)"
            value={onOff(perf.lyricsFade)}
            memo="lyrics-fade"
            onPress={() => setPerformance('lyricsFade', !perf.lyricsFade)}
          />
          <Row
            icon="pulse-outline"
            label="Frame Rate"
            detail="Show how many frames a second the TV draws, in the corner"
            value={onOff(frameMeter)}
            memo="frame-meter"
            onPress={() => setFrameMeter(!frameMeter)}
          />
        </Group>

        <Group title="About">
          <Row
            icon="information-circle-outline"
            label={`Rakki for TV ${appVersion()}`}
            detail={[Device.modelName, stamp.commit ? `build ${stamp.commit}` : null].filter(Boolean).join(' · ')}
            memo="about"
            onPress={() => undefined}
          />
          <Row icon="refresh" label="Check for Updates" detail="New versions also download by themselves when Rakki opens" memo="updates" onPress={() => void checkForUpdate(false)} />
        </Group>
      </View>
    </ScrollView>
  );
}
