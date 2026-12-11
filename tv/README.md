# Rakki for Google TV

Rakki on Google TV and Android TV: Home, Search, Your Library, Radio, album, artist, playlist and
genre pages, and Now Playing on Kawarp with Spicy Lyrics, all moved through with the remote.

## Install

1. On the TV: Settings → System → About → tap **Android TV OS build** 7 times (developer options),
   then allow installing unknown apps for the app you'll install with (Downloader or a file manager).
2. Get `rakki-tv-<version>.apk` from the **tv-latest** pre-release on GitHub (or from the
   project files) and open it on the TV. A newer `.apk` installs over the old one; signing in stays.
3. Open Rakki, enter your server's address, and approve the Quick Connect code on your phone or
   computer (Rakki or Jellyfin → Settings → Quick Connect), or sign in with a password.

## The remote

- Arrows move, Select opens or plays, hold Select for the menu (Play Next, Add to Queue, Like,
  Start Radio, Go to Album or Artist).
- Back goes back; on a page from the rail it goes to Home first, then leaves the app.
- Play/Pause, Next, Previous, Fast-forward and Rewind work everywhere, also from the TV's own
  media controls. On the player's progress bar, Left and Right go back and forward 10 seconds.

## How it's built

A separate Expo app beside the phone app (`tv/`), on react-native-tvos, sharing the phone's code
(`../src`): `@/x` is `tv/src/overrides/x` when there is one, else `src/x`; `~/x` is `tv/src/x`.
The overrides swap phone-only pieces (the iOS audio engine for expo-audio's ExoPlayer, no OTA
updates, no haptics). Pushing `tv/` never ships a phone update (update.yml ignores it).

```
cd tv
npm install
npm run typecheck && npm run lint
EXPO_TV=1 npx expo prebuild --platform android   # then build android/ with Gradle
```

`.github/workflows/tv.yml` publishes every push that changes `tv/` (or the shared code) as an
over-the-air update on the `tv` channel, and builds a new `.apk` when `runtimeVersion` in
`app.json` changes. Change `runtimeVersion` whenever something native changes (dependencies,
config plugins, app.json); the workflow stops you if you forget.
