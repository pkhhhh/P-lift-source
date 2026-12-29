# P-lift for Windows

Use Windows x64 with Node.js and npm. Tested with Node 26.15.1 and npm 11.21.3. Run these PowerShell commands from the repository root.

```powershell
Set-Location windows-app
npm.cmd ci
npm.cmd start
```

Close the development window before packaging.

```powershell
npm.cmd test
npm.cmd run build
npm.cmd run test:desktop
```

Before running test:desktop on a fresh checkout, run `node ../checks/stage.cjs` from this directory to generate the Hosting tree for byte comparisons. Browser tests use Microsoft Edge. The first install and packaging run require network access for npm, Electron and NSIS tools.

The installer is `dist/P-lift Setup 1.1.0.exe`. Run it, choose the install location and start P-lift from the Start menu. The unpacked version is `dist/win-unpacked/P-lift.exe`. Keep its surrounding files intact. Use `npm.cmd run pack` to generate just the unpacked version. Releases without a configured signing certificate are unsigned. Sign release builds before public distribution.

## Architecture

Only the setup EXE is needed for installation. The development dependencies in `node_modules` and the unpacked build in `dist/win-unpacked` are disposable after testing. Run `npm.cmd ci` in `windows-app` before developing or running browser tests again, then `npm.cmd run build` to regenerate the unpacked build and installer.

Both development and installed builds open https://p-lift.web.app/ in a sandboxed Electron window. Only that HTTPS origin can navigate inside the app. No Node APIs or preload bridge are exposed. The installer contains no website copy or exercise library. First launch requires internet. Subsequent offline access depends on the deployed service worker and cached assets.

Install 1.1.0 once over the old version. Sync any pending workouts before upgrading. The origin changed, so sign in again with your existing account. Local-only preferences from the old origin do not transfer automatically. After a Firebase Hosting deployment, reopen the app or press Ctrl+R to load changes. A Git push alone only updates the site if deployment automation is configured. Rebuild the installer for Electron security updates and native wrapper changes.

The shared firebase-config.js points to the p-lift project. Firebase Auth stores the desktop session separately from the browser. Sign in with the same account to use the same Firestore document. First sign-in needs connectivity. Firestore caches data in the desktop profile and queues offline writes. Avoid editing the same account concurrently while offline because each client saves a whole state document. Sign out and use separate Windows profiles on a shared PC.

Alt reveals the native menu. Ctrl+R reloads, Ctrl+plus and Ctrl+minus adjust zoom, Ctrl+0 resets zoom, F11 toggles full screen and Ctrl+W closes the window. Approved external links open in the system browser.

## Verification

Run `npm.cmd audit` after dependency changes. The lockfile overrides vulnerable versions of tar, minimatch and semver used by build tools. Repeat the installer build and resource verification when upgrading them. The SDK in vendor/firebase-13.5.1 comes from the official gstatic release. Imports point to the local firebase-app.js and source map references were removed. Preserve license notices on updates.
