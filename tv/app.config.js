// On top of app.json. RAKKI_UPDATE / RAKKI_COMMIT are set by the TV workflow (tv.yml), so each
// .apk and each over-the-air update carries its number and commit (Settings → About).
// RAKKI_VERSION_CODE sets the .apk's Android version code (the workflow's run number), so each
// new .apk installs over the last.
// RAKKI_DEV=1 makes the dev app (below).
module.exports = ({ config }) => {
  const build = {};
  if (process.env.RAKKI_UPDATE) build.update = Number(process.env.RAKKI_UPDATE);
  if (process.env.RAKKI_COMMIT) build.commit = process.env.RAKKI_COMMIT.slice(0, 7);
  const versionCode = Number(process.env.RAKKI_VERSION_CODE) || config.android.versionCode;
  // RAKKI_DEV=1 (tv-dev.yml): "Rakki TV Dev", its own app next to Rakki, a debug build that loads
  // the code live from Metro on the PC (adb reverse tcp:8081 tcp:8081). See tv/DEV.md.
  if (process.env.RAKKI_DEV === '1') {
    return {
      ...config,
      name: 'Rakki TV Dev',
      extra: { ...config.extra, build, dev: true },
      android: { ...config.android, package: `${config.android.package}.dev`, versionCode },
    };
  }
  return { ...config, extra: { ...config.extra, build }, android: { ...config.android, versionCode } };
};
