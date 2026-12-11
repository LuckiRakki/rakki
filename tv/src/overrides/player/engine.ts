// Rakki TV's audio engine: the phone's interface (src/player/engine.ts) over expo-audio, which
// plays through Android's ExoPlayer. The player store talks only to this.
//
// What's different from the phone's expo-audio fallback:
// - Android's system media controls: the TV knows what's playing (Google TV's dashboard and
//   ambient mode show the song), and a foreground service keeps it playing in the background.
// - The next song is loaded ahead, so songs follow each other with almost no gap.
// - Jellyfin's converted streams come as one plain file instead of HLS: ExoPlayer picks HLS by
//   the address (.m3u8), and the /universal address doesn't say.
// - Play and pause from outside the app (the media session, Assistant, HDMI-CEC) are followed.
import {
  createAudioPlayer,
  preload,
  setAudioModeAsync,
  type AudioMetadata,
  type AudioPlayer,
  type AudioStatus,
} from 'expo-audio';

import type {
  ErrorEvent,
  Progress,
  RakkiTrack,
  RepeatMode,
  StateEvent,
  TrackChangeEvent,
} from '../../../../modules/rakki-audio';

export type { Progress, RakkiTrack, RepeatMode, StateEvent, TrackChangeEvent, ErrorEvent };

export interface EngineHandlers {
  onState(e: StateEvent): void;
  onTrackChange(e: TrackChangeEvent): void;
  onError(e: ErrorEvent): void;
}

export interface PlayerEngine {
  readonly native: boolean;
  setQueue(tracks: RakkiTrack[], startIndex: number, startPosition: number, autoplay: boolean): Promise<void>;
  updateQueue(tracks: RakkiTrack[]): Promise<void>;
  play(): Promise<void>;
  pause(): Promise<void>;
  togglePlayPause(): Promise<void>;
  skipToNext(): Promise<void>;
  skipToPrevious(): Promise<void>;
  skipTo(index: number): Promise<void>;
  seekTo(seconds: number): Promise<void>;
  setRepeatMode(mode: RepeatMode): Promise<void>;
  setVolume(volume: number): Promise<void>;
  stop(): Promise<void>;
  getProgress(): Progress;
  getLevels(count: number): number[] | null;
  stepAside(aside: boolean): Promise<void>;
  subscribe(handlers: EngineHandlers): () => void;
}

/**
 * Jellyfin's /universal stream, converted (when the file can't play as it is, or is over the
 * quality cap) as a plain AAC file rather than HLS segments, which ExoPlayer can't tell from
 * the address. Files that play as they are still stream untouched.
 */
export function androidStreamUrl(url: string): string {
  if (!url.includes('/universal?')) return url;
  return url.replace('TranscodingProtocol=hls', 'TranscodingProtocol=http').replace('TranscodingContainer=ts', 'TranscodingContainer=aac');
}

/** How long after our own play or pause a different state is still ours settling in. */
const SETTLE_MS = 1500;

/** The player, once one exists. Each player has an Android media session. */
let systemPlayer: AudioPlayer | null = null;

/**
 * True once Android's media session answers the remote's play/pause, fast-forward and rewind
 * buttons itself (Rakki follows what it does). Before that, the app handles them.
 */
export function systemHandlesMediaKeys(): boolean {
  return systemPlayer !== null;
}

function tvEngine(): PlayerEngine {
  let player: AudioPlayer | null = null;
  let tracks: RakkiTrack[] = [];
  let index = 0;
  let repeat: RepeatMode = 'off';
  let intendsToPlay = false;
  let volume = 1;
  let commandAt = 0;
  let onLockScreen = false;
  let preloaded: string | null = null;
  let last: Progress = { position: 0, duration: 0, buffered: 0, playing: false };
  const listeners = new Set<EngineHandlers>();

  const emit = {
    state(ended = false) {
      const e: StateEvent = {
        playing: intendsToPlay,
        buffering: intendsToPlay && !last.playing,
        index: tracks.length ? index : null,
        key: tracks[index]?.key ?? null,
        repeatMode: repeat,
        ended,
      };
      listeners.forEach((l) => l.onState(e));
    },
    track(previousKey: string | null, previousPosition: number | null, reason: TrackChangeEvent['reason']) {
      const t = tracks[index];
      if (!t) return;
      const e: TrackChangeEvent = { index, key: t.key, id: t.id, previousKey, previousPosition, reason };
      listeners.forEach((l) => l.onTrackChange(e));
    },
  };

  const metadata = (t: RakkiTrack): AudioMetadata => ({
    title: t.title,
    artist: t.artist,
    albumTitle: t.album,
    artworkUrl: t.artworkUrl ?? undefined,
  });

  /** Android's media controls show this song (from the first play on). */
  function showOnSystem() {
    const t = tracks[index];
    if (!player || !t) return;
    try {
      if (!onLockScreen) {
        player.setActiveForLockScreen(true, metadata(t), { showSeekForward: false, showSeekBackward: false, isLiveStream: !!t.live });
        onLockScreen = true;
      } else {
        player.updateLockScreenMetadata(metadata(t));
      }
    } catch {}
  }

  function nextIndex(): number | null {
    if (repeat === 'one') return index;
    if (index + 1 < tracks.length) return index + 1;
    return repeat === 'all' && tracks.length ? 0 : null;
  }

  /** Start loading the song after this one, so it starts at once. */
  function preloadNext() {
    const n = nextIndex();
    const t = n === null || n === index ? undefined : tracks[n];
    if (!t || t.live) return;
    const url = androidStreamUrl(t.url);
    if (url === preloaded) return;
    preloaded = url;
    void preload({ uri: url }).catch(() => {});
  }

  function onStatus(s: AudioStatus) {
    const duration = s.duration > 0 && Number.isFinite(s.duration) ? s.duration : (tracks[index]?.duration ?? 0);
    last = { position: s.currentTime, duration, buffered: 0, playing: s.playing };
    if (s.error) {
      listeners.forEach((l) => l.onError({ key: tracks[index]?.key ?? null, index, message: s.error! }));
    }
    if (s.didJustFinish) {
      const endedKey = tracks[index]?.key ?? null;
      const endedDuration = tracks[index]?.duration ?? null;
      const next = nextIndex();
      if (next === null) {
        intendsToPlay = false;
        void player?.seekTo(0);
        player?.pause();
        emit.state(true);
      } else {
        load(next, 0);
        emit.track(endedKey, endedDuration, 'ended');
        emit.state();
      }
      return;
    }
    // Played or paused from outside Rakki (the system's media controls, Assistant, the TV's
    // own remote over HDMI-CEC): follow it, once our own command has had time to land.
    if (s.isLoaded && !s.isBuffering && Date.now() - commandAt > SETTLE_MS) {
      if (s.playing && !intendsToPlay) intendsToPlay = true;
      else if (!s.playing && intendsToPlay && s.playbackState !== 'buffering' && s.playbackState !== 'loading') intendsToPlay = false;
    }
    emit.state();
  }

  function ensure(): AudioPlayer {
    if (player) return player;
    void setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => {});
    player = createAudioPlayer(null, { updateInterval: 250 });
    player.addListener('playbackStatusUpdate', onStatus);
    systemPlayer = player;
    return player;
  }

  function load(i: number, position: number) {
    const p = ensure();
    index = i;
    const t = tracks[i];
    if (!t) return;
    commandAt = Date.now();
    p.replace({ uri: androidStreamUrl(t.url) });
    p.volume = volume * t.gain;
    if (position > 0) void p.seekTo(position);
    last = { position, duration: t.duration, buffered: 0, playing: false };
    if (intendsToPlay) {
      p.play();
      showOnSystem();
    } else if (onLockScreen) {
      showOnSystem();
    }
    preloadNext();
  }

  function jump(i: number) {
    const previousKey = tracks[index]?.key ?? null;
    const previousPosition = last.position;
    load(i, 0);
    emit.track(previousKey, previousPosition, 'skip');
    emit.state();
  }

  return {
    native: false,
    async setQueue(t, i, position, autoplay) {
      const previousKey = tracks[index]?.key ?? null;
      const previousPosition = player ? last.position : null;
      tracks = t;
      intendsToPlay = autoplay;
      if (!t.length) return this.stop();
      load(Math.min(Math.max(i, 0), t.length - 1), position);
      emit.track(previousKey, previousPosition, 'skip');
      emit.state();
    },
    async updateQueue(t) {
      const key = tracks[index]?.key;
      tracks = t;
      const i = t.findIndex((x) => x.key === key);
      if (i >= 0) {
        index = i;
        preloadNext();
        emit.state();
      } else if (t.length) {
        jump(Math.min(index, t.length - 1));
      } else {
        await this.stop();
      }
    },
    async play() {
      if (!tracks.length) return;
      intendsToPlay = true;
      commandAt = Date.now();
      ensure().play();
      showOnSystem();
      emit.state();
    },
    async pause() {
      intendsToPlay = false;
      commandAt = Date.now();
      player?.pause();
      emit.state();
    },
    async togglePlayPause() {
      return intendsToPlay ? this.pause() : this.play();
    },
    async skipToNext() {
      if (index + 1 < tracks.length) jump(index + 1);
      else if (repeat !== 'off' && tracks.length) jump(0);
    },
    async skipToPrevious() {
      if (last.position > 3 || (index === 0 && repeat === 'off')) {
        await player?.seekTo(0);
        last = { ...last, position: 0 };
      } else {
        jump(index > 0 ? index - 1 : tracks.length - 1);
      }
    },
    async skipTo(i) {
      if (i >= 0 && i < tracks.length) jump(i);
    },
    async seekTo(s) {
      commandAt = Date.now();
      await player?.seekTo(s);
      last = { ...last, position: s };
    },
    async setRepeatMode(m) {
      repeat = m;
      preloadNext();
      emit.state();
    },
    async setVolume(v) {
      volume = v;
      if (player) player.volume = v * (tracks[index]?.gain ?? 1);
    },
    async stop() {
      intendsToPlay = false;
      commandAt = Date.now();
      player?.pause();
      if (onLockScreen) {
        try {
          player?.clearLockScreenControls();
        } catch {}
        onLockScreen = false;
      }
      tracks = [];
      index = 0;
      preloaded = null;
      last = { position: 0, duration: 0, buffered: 0, playing: false };
      emit.state();
    },
    getProgress: () => last,
    getLevels: () => null,
    stepAside: async () => {},
    subscribe(h) {
      listeners.add(h);
      return () => listeners.delete(h);
    },
  };
}

export const engine: PlayerEngine = tvEngine();

/** Android's media controls belong to Rakki once it has played (nothing to take back here). */
export function reclaimAudioSession() {}

/** No equalizer on the TV (the phone's is in its own Swift engine). */
export const hasEqualizer = false;
