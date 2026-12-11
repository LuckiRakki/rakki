// Rakki TV shares the phone app's code (../src) the way the desktop does:
//   @/x  -> tv/src/overrides/x when the TV has its own version of that file, else ../src/x
//   ~/x  -> tv/src/x (the TV app's own code)
// Every package comes from tv/node_modules (react-native here is react-native-tvos), never from
// the phone app's node_modules, so there's one React and one React Native.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('node:path');

const tv = __dirname;
const repo = path.resolve(tv, '..');
const overrides = path.join(tv, 'src', 'overrides');
const shared = path.join(repo, 'src');

const config = getDefaultConfig(tv);

// Only the phone app's code and assets are watched (not its node_modules).
config.watchFolders = [shared, path.join(repo, 'modules'), path.join(repo, 'assets')];
config.resolver.nodeModulesPaths = [path.join(tv, 'node_modules')];

const isBare = (name) => !name.startsWith('.') && !name.startsWith('/') && !name.startsWith('@/') && !name.startsWith('~/');
const inTv = (file) => file.startsWith(tv + path.sep);
const fromTv = (context) => ({ ...context, originModulePath: path.join(tv, 'package.json') });

const upstream = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = (ctx, name) => (upstream ? upstream(ctx, name, platform) : ctx.resolveRequest(ctx, name, platform));
  if (moduleName.startsWith('@/')) {
    const rest = moduleName.slice(2);
    try {
      return resolve(context, path.join(overrides, rest));
    } catch {
      return resolve(context, path.join(shared, rest));
    }
  }
  if (moduleName.startsWith('~/')) return resolve(context, path.join(tv, 'src', moduleName.slice(2)));
  // A package imported by the phone app's code: the TV app's copy.
  if (isBare(moduleName) && !inTv(context.originModulePath)) return resolve(fromTv(context), moduleName);
  return resolve(context, moduleName);
};

module.exports = config;
