const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// The text reader's engine and language data ship as plain assets (scripts/ocr-assets.mjs).
config.resolver.assetExts.push('ocrjs', 'wasm', 'gz');

// Web only: tslib's ESM entry (modules/index.js) reads helpers off a default
// import that Metro leaves undefined, which crashes pdf-lib on the Edit screen
// ("Cannot destructure property '__extends'"). Point web at the flat ES build.
const tslibEs6 = path.join(__dirname, 'node_modules', 'tslib', 'tslib.es6.js');
const upstream = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web' && moduleName === 'tslib') return { type: 'sourceFile', filePath: tslibEs6 };
  return (upstream ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
