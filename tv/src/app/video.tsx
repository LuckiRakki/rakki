// A music video across the whole TV, with Rakki's own controls (they fade after a few seconds
// without a button; any button brings them back). Left / Right on the bar go back and forward
// 10 seconds; the remote's media buttons work too. When it ends, Up next plays (Settings →
// autoplay music videos), else the player closes. Back closes it and the song comes back paused.
import { useEvent } from 'expo';
import { router } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import type { BaseItem } from '@/api/jellyfin';
import { useMusicVideos } from '@/api/queries';
import { useAuth } from '@/auth/store';
import { formatDuration } from '@/lib/format';
import { afterVideo } from '@/player/store';
import { useSettings } from '@/settings/store';
import { useTheme } from '@/ui/theme';
import { newPlaySessionId, videoTitle } from '@/video/musicVideos';
import { useVideoSession } from '@/video/session';
import { IconButton } from '~/tv/Buttons';
import { Focus, FocusScope } from '~/tv/Focus';
import { SEEK_SECONDS } from '~/tv/keys';
import { TVFocusGuideView, useTVEventHandler, type HWEvent } from '~/tv/platform';
import { TT, TV } from '~/tv/ui';

const IDLE_MS = 4000;
const DOWN = 0;
const UP = 1;

export default function VideoScreen() {
  const video = useVideoSession((s) => s.video);
  const videos = useMusicVideos().data;
  const queueSize = useSettings((s) => s.videoQueueSize);

  // Leaving: the video stops and the song it paused is back (paused).
  useEffect(
    () => () => {
      useVideoSession.getState().stop();
      void afterVideo();
    },
    [],
  );
  // Up next, topped up as each one starts.
  useEffect(() => {
    useVideoSession.getState().fill(videos, Math.max(1, queueSize));
  }, [video, videos, queueSize]);
  useEffect(() => {
    if (!video && router.canGoBack()) router.back();
  }, [video]);

  if (!video) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  return <Playing key={video.Id} video={video} />;
}

function Playing({ video }: { video: BaseItem }) {
  const t = useTheme();
  const client = useAuth((s) => s.client);
  const session = useMemo(() => newPlaySessionId(), []);
  const uri = client?.videoStreamUrl(video, session) ?? null;
  const player = useVideoPlayer(uri, (p) => {
    p.timeUpdateEventInterval = 0.5;
    p.keepScreenOnWhilePlaying = true;
    // Rakki's buttons and the remote control it (a system media session would answer the
    // media buttons a second time).
    p.showNowPlayingNotification = false;
    p.play();
  });
  const { isPlaying } = useEvent(player, 'playingChange', { isPlaying: player.playing });
  const { currentTime } = useEvent(player, 'timeUpdate', { currentTime: 0, currentLiveTimestamp: null, currentOffsetFromLive: null, bufferedPosition: 0 });
  const upNext = useVideoSession((s) => s.upNext);
  const history = useVideoSession((s) => s.history);
  const title = videoTitle(video.Name, video.Artists ?? []) || video.Name;

  // The server can stop converting it once it's closed or replaced.
  useEffect(() => () => void client?.stopVideoEncoding(session).catch(() => {}), [client, session]);

  // The end: Up next, or close.
  useEffect(() => {
    const sub = player.addListener('playToEnd', () => {
      const s = useVideoSession.getState();
      if (useSettings.getState().videoAutoplay && s.upNext.length) s.next();
      else router.back();
    });
    return () => sub.remove();
  }, [player]);

  const seekBy = (sec: number) => player.seekBy(sec);
  const toggle = () => (player.playing ? player.pause() : player.play());

  // Idle: the controls fade. Any button wakes them.
  const [pressedAt, setPressedAt] = useState(0);
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setIdle(true), IDLE_MS);
    return () => clearTimeout(id);
  }, [pressedAt]);
  const onBar = useRef(false);
  useTVEventHandler((e: HWEvent) => {
    setIdle(false);
    setPressedAt(Date.now());
    if (e.eventKeyAction === DOWN && onBar.current && (e.eventType === 'left' || e.eventType === 'right')) {
      seekBy(e.eventType === 'right' ? SEEK_SECONDS : -SEEK_SECONDS);
      return;
    }
    if (e.eventKeyAction !== UP) return;
    switch (e.eventType) {
      case 'playPause':
        toggle();
        return;
      case 'play':
        player.play();
        return;
      case 'pause':
      case 'stop':
        player.pause();
        return;
      case 'fastForward':
        seekBy(SEEK_SECONDS);
        return;
      case 'rewind':
        seekBy(-SEEK_SECONDS);
        return;
      case 'next':
        useVideoSession.getState().next();
        return;
      case 'previous':
        useVideoSession.getState().previous();
        return;
    }
  });
  const shown = useSharedValue(1);
  useEffect(() => {
    shown.set(withTiming(idle ? 0 : 1, { duration: idle ? 600 : 250 }));
  }, [idle, shown]);
  const fade = useAnimatedStyle(() => ({ opacity: shown.get() }));

  const duration = player.duration || 0;
  const ratio = duration ? Math.min(1, currentTime / duration) : 0;
  const [barFocused, setBarFocused] = useState(false);

  return (
    <FocusScope>
      <View style={styles.root}>
        <VideoView player={player} style={StyleSheet.absoluteFill} contentFit="contain" nativeControls={false} focusable={false} />

        <Animated.View style={[StyleSheet.absoluteFill, fade]} pointerEvents="none">
          <View style={styles.topShade} />
          <View style={styles.bottomShade} />
        </Animated.View>

        <Animated.View style={[styles.top, fade]} pointerEvents="none">
          <TT variant="title" numberOfLines={1}>
            {title}
          </TT>
          <TT variant="bodyStrong" numberOfLines={1} color={t.colors.textSecondary} style={{ marginTop: 4 }}>
            {video.Artists?.join(', ') ?? ''}
            {upNext[0] ? `   ·   Up next: ${videoTitle(upNext[0].Name, upNext[0].Artists ?? []) || upNext[0].Name}` : ''}
          </TT>
        </Animated.View>

        <Animated.View style={[styles.bottom, fade]}>
          <TVFocusGuideView trapFocusLeft trapFocusRight>
            <Focus
              ring={false}
              grow={1}
              memo="seek"
              accessibilityLabel="Video Position"
              onFocus={() => {
                onBar.current = true;
                setBarFocused(true);
              }}
              onBlur={() => {
                onBar.current = false;
                setBarFocused(false);
              }}>
              <View style={{ paddingVertical: 8 }}>
                <View style={{ height: barFocused ? 8 : 4, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.25)', overflow: 'hidden' }}>
                  <View style={{ width: `${ratio * 100}%`, height: '100%', backgroundColor: barFocused ? '#FFFFFF' : t.colors.accent }} />
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
                  <TT variant="caption" color={t.colors.textSecondary} style={{ fontVariant: ['tabular-nums'] }}>
                    {formatDuration(Math.floor(currentTime))}
                  </TT>
                  <TT variant="caption" color={t.colors.textSecondary} style={{ fontVariant: ['tabular-nums'] }}>
                    {duration ? formatDuration(Math.round(duration)) : '–:––'}
                  </TT>
                </View>
              </View>
            </Focus>
          </TVFocusGuideView>
          <TVFocusGuideView autoFocus style={styles.buttons}>
            <IconButton icon="play-skip-back" label="Previous Video" size={48} memo="previous" onPress={() => (history.length ? useVideoSession.getState().previous() : player.replay())} />
            <IconButton icon={isPlaying ? 'pause' : 'play'} label={isPlaying ? 'Pause' : 'Play'} primary size={60} preferred memo="play" onPress={toggle} />
            <IconButton icon="play-skip-forward" label="Next Video" size={48} memo="next" onPress={() => (upNext.length ? useVideoSession.getState().next() : router.back())} />
          </TVFocusGuideView>
        </Animated.View>
      </View>
    </FocusScope>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  topShade: { position: 'absolute', left: 0, right: 0, top: 0, height: 140, backgroundColor: 'rgba(0,0,0,0.45)' },
  bottomShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 170, backgroundColor: 'rgba(0,0,0,0.5)' },
  top: { position: 'absolute', top: TV.edgeY + 6, left: TV.edgeX + 8, right: TV.edgeX + 8 },
  bottom: { position: 'absolute', left: TV.edgeX + 8, right: TV.edgeX + 8, bottom: TV.edgeY + 4, gap: 6 },
  buttons: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 16 },
});
