// Microsoft Store package (.appx). Microsoft signs it when the Store accepts
// it, which is what gets QRelay past Smart App Control.
//
// The three identity values come from Partner Center → your app → Product
// identity. Set them before a build you mean to upload:
//   QRELAY_STORE_IDENTITY   Package/Identity/Name           e.g. 12345YourName.QRelay
//   QRELAY_STORE_PUBLISHER  Package/Identity/Publisher      e.g. CN=1A2B3C4D-....
//   QRELAY_STORE_PUBLISHER_NAME  Package/Properties/PublisherDisplayName
// Without them the build uses test values: fine to check the package, not to upload.
const fs = require('node:fs');
const path = require('node:path');

const env = process.env;

// makeappx.exe refuses to start from electron-builder's cache folder: its
// name has an "@" (win-codesign@1.1.0) and Windows then can't load the tool's
// side-by-side DLLs. Copy the kit to a plain folder and point the build at it.
function plainWindowsKit() {
  if (env.ELECTRON_BUILDER_WINDOWS_KITS_PATH) return;
  const local = path.join(__dirname, '.winkit');
  if (!fs.existsSync(path.join(local, 'makeappx.exe'))) {
    const cache = env.ELECTRON_BUILDER_CACHE || path.join(env.LOCALAPPDATA || '', 'electron-builder', 'Cache');
    const bundles = path.join(cache, 'win-codesign@1.1.0');
    const bundle = fs.existsSync(bundles) && fs.readdirSync(bundles).find((d) => d.startsWith('windows-kits-bundle-10_0_26100_0'));
    if (!bundle) {
      console.warn('\n  Windows SDK tools not downloaded yet. This first build fetches them and then fails; run it again.\n');
      return;
    }
    fs.cpSync(path.join(bundles, bundle, 'x64'), local, { recursive: true });
  }
  env.ELECTRON_BUILDER_WINDOWS_KITS_PATH = local;
}
plainWindowsKit();
const identityName = env.QRELAY_STORE_IDENTITY || 'QRelay.Test';
const publisher = env.QRELAY_STORE_PUBLISHER || 'CN=QRelay-Test';
const publisherDisplayName = env.QRELAY_STORE_PUBLISHER_NAME || 'QRelay (test build)';

if (!env.QRELAY_STORE_IDENTITY) {
  console.warn('\n  Store identity not set: building with test values. This package cannot be uploaded.\n');
}

/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: 'com.qrelay.desktop',
  productName: 'QRelay',
  directories: { output: 'release', buildResources: 'build' },
  // The default (legacy) toolset ships a makeappx.exe that no longer starts on
  // current Windows 11 ("side-by-side configuration is incorrect").
  toolsets: { winCodeSign: '1.1.0' },
  files: ['main.cjs', 'preload.cjs', 'icon.png', 'web/**/*', 'package.json'],
  win: {
    target: [{ target: 'appx', arch: ['x64'] }],
    icon: 'icon.png',
  },
  appx: {
    identityName,
    publisher,
    publisherDisplayName,
    displayName: 'QRelay',
    applicationId: 'QRelay',
    backgroundColor: 'transparent',
    showNameOnTiles: true,
    languages: ['en-US'],
    // Electron apps run full trust. No webcam: the desktop app only sends.
    capabilities: ['runFullTrust'],
  },
};
