// Whether a push needs a new .apk (tv.yml). Over-the-air updates only reach .apks with the same
// runtimeVersion (app.json), so: a new runtimeVersion = a new .apk; and a change to anything
// native (dependencies, app.json besides the version, config plugins, native modules) without a
// new runtimeVersion is an error, since an update would reach .apks that can't run it.
//   node scripts/native-check.js <commit before the push>   (compared with HEAD; run from tv/)
// Prints "build=true|false" for $GITHUB_OUTPUT.
const { execFileSync } = require('child_process');

const before = process.argv[2] ?? '';
const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const at = (sha, path) => {
  try {
    return git('show', `${sha}:${path}`);
  } catch {
    return null;
  }
};

function nativeOf(sha) {
  const read = (p) => at(sha, p);
  const app = JSON.parse(read('tv/app.json') ?? '{}').expo ?? {};
  const pkg = JSON.parse(read('tv/package.json') ?? '{}');
  const { version: _v, runtimeVersion, ...rest } = app;
  const files = (dir) => {
    try {
      return git('ls-tree', '-r', '--full-tree', sha, '--', dir);
    } catch {
      return '';
    }
  };
  return {
    runtimeVersion: runtimeVersion ?? null,
    native: JSON.stringify([rest, pkg.dependencies, read('tv/app.config.js'), files('tv/plugins'), files('modules')]),
  };
}

const zero = !before || /^0+$/.test(before) || !at(before, 'tv/app.json');
const now = nativeOf('HEAD');
if (zero) {
  console.log('build=true');
  process.exit(0);
}
const was = nativeOf(before);
if (now.runtimeVersion !== was.runtimeVersion) {
  console.log('build=true');
} else if (now.native !== was.native) {
  console.error(`::error::Native parts of the TV app changed, but tv/app.json runtimeVersion is still "${now.runtimeVersion}". Give it a new value so the change ships as a new .apk.`);
  process.exit(1);
} else {
  console.log('build=false');
}
