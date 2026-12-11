// On top of app.json. RAKKI_UPDATE / RAKKI_COMMIT are set by the TV workflow (tv.yml), so each
// .apk and each over-the-air update carries its number and commit (Settings → About).
// RAKKI_VERSION_CODE sets the .apk's Android version code (the workflow's run number), so each
// new .apk installs over the last.
module.exports = ({ config }) => {
  const build = {};
  if (process.env.RAKKI_UPDATE) build.update = Number(process.env.RAKKI_UPDATE);
  if (process.env.RAKKI_COMMIT) build.commit = process.env.RAKKI_COMMIT.slice(0, 7);
  const versionCode = Number(process.env.RAKKI_VERSION_CODE) || config.android.versionCode;
  return { ...config, extra: { ...config.extra, build }, android: { ...config.android, versionCode } };
};
