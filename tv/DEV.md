# Rakki TV Dev

A second app on the TV, **Rakki TV Dev** (`com.luckirakki.rakki.tv.dev`), next to Rakki. It's a
debug build: instead of its own copy of the code, it loads the code live from Metro on the PC,
so a change shows on the TV in a second or two, with no update to publish.

## Install (once, and again only when the native side changes)

1. Download `rakki-tv-dev.apk` from the `tv-dev-latest` pre-release.
2. With adb connected to the TV: `adb install -r rakki-tv-dev.apk`

## Use

On the PC, in the repo (on the TV branch):

```
cd tv
npm install
adb connect <tv-ip>:5555
adb reverse tcp:8081 tcp:8081
npx expo start
```

Then open Rakki TV Dev on the TV. Saving a file reloads it on the TV. The dev menu is on the
remote's Menu key (or `adb shell input keyevent 82`). `adb reverse` has to be run again after
the TV or adb restarts.

Debug code runs slower than the real app. To judge speed, start Metro with
`npx expo start --no-dev --minify` (production code, still live).
