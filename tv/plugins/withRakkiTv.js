// Android settings Rakki TV needs that app.json can't say:
// - Jellyfin servers at home are usually plain http (http://192.168.x.x:8096), which Android
//   blocks unless the app allows it.
// - Release builds skip Android lint (it ran out of memory in CI and left Gradle hanging).
// - Release builds are signed with the key in android/keystore.properties when the build makes
//   one (the GitHub workflow does, from repository secrets), else with the debug key.
const { withAndroidManifest, withAppBuildGradle } = require('expo/config-plugins');

function withCleartext(config) {
  return withAndroidManifest(config, (c) => {
    const manifest = c.modResults.manifest;
    const app = manifest.application?.[0];
    if (app) app.$['android:usesCleartextTraffic'] = 'true';
    return c;
  });
}

const SIGNING = `
// Rakki TV: no lint pass in release builds (a sideloaded app; it ran out of memory in CI).
android.lint.checkReleaseBuilds = false
android.lint.abortOnError = false

// Rakki TV: release key from keystore.properties when present (see plugins/withRakkiTv.js).
def rakkiKeystore = rootProject.file("keystore.properties")
if (rakkiKeystore.exists()) {
    def props = new Properties()
    rakkiKeystore.withInputStream { props.load(it) }
    android.signingConfigs.create("rakki") {
        storeFile rootProject.file(props["storeFile"])
        storePassword props["storePassword"]
        keyAlias props["keyAlias"]
        keyPassword props["keyPassword"]
    }
    android.buildTypes.release.signingConfig android.signingConfigs.rakki
}
`;

function withSigning(config) {
  return withAppBuildGradle(config, (c) => {
    if (!c.modResults.contents.includes('Rakki TV: release key')) c.modResults.contents += SIGNING;
    return c;
  });
}

module.exports = (config) => withSigning(withCleartext(config));
