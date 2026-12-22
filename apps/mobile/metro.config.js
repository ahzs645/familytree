const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');
const { appRoot, coreRoot, fileMap, packageMap, isCoreFile } = require('./core-redirects');

const config = getDefaultConfig(appRoot);

// Only the core is watched outside this folder, never the web app's
// node_modules: react and react-native must come from this package alone.
config.watchFolders = [coreRoot];
config.resolver.nodeModulesPaths = [path.join(appRoot, 'node_modules')];
config.resolver.assetExts = [...config.resolver.assetExts, 'wasm'];

const APP_ORIGIN = path.join(appRoot, 'package.json');
const ALIASES = [
  ['@core/', path.join(coreRoot, 'lib') + path.sep],
  ['@core-src/', coreRoot + path.sep],
];

const defaultResolve = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const next = defaultResolve ?? context.resolveRequest;

  let request = moduleName;
  for (const [prefix, target] of ALIASES) {
    if (moduleName.startsWith(prefix)) request = target + moduleName.slice(prefix.length);
  }

  const fromCore = isCoreFile(context.originModulePath);
  const isBare = !request.startsWith('.') && !path.isAbsolute(request);

  if (fromCore && isBare) {
    const shim = packageMap.get(request);
    if (shim) return { type: 'sourceFile', filePath: shim };
    // A bare import inside the core would otherwise walk up to the web app's
    // node_modules, which holds a different React.
    return next({ ...context, originModulePath: APP_ORIGIN }, request, platform);
  }

  if (!isBare) {
    const absolute = path.isAbsolute(request)
      ? request
      : path.resolve(path.dirname(context.originModulePath), request);
    const replacement = fileMap.get(absolute);
    if (replacement) return { type: 'sourceFile', filePath: replacement };
  }

  return next(context, request, platform);
};

module.exports = config;
