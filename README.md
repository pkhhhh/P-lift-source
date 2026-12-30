# P-lift

[Open P-lift in your browser](https://p-lift.web.app/) · [Release notes and checksums](https://github.com/pkhhhh/P-lift-downloads/releases/latest)

Track workouts, meals and weight across devices. Sign in with the same P-lift account to sync your data through Firebase.

## Download P-lift

| Platform | Installer |
| --- | --- |
| Windows x64 | [Download for Windows (.exe)](https://github.com/pkhhhh/P-lift-downloads/releases/latest/download/P-lift-Windows.exe) |
| Android 8 or later | [Download for Android (.apk)](https://github.com/pkhhhh/P-lift-downloads/releases/latest/download/P-lift-Android.apk) |

The Windows installer is unsigned, so Windows may display an unknown publisher warning. The Android APK is signed. Both apps open the hosted sign-in screen and need an internet connection on first launch.

## About me

I'm a second-year Computer and Communications Engineering student, and P-lift is my first open-source project on GitHub. I used AI extensively while building it. I estimate that AI helped me write about 90% of the code.

## Source

This snapshot includes the web app, [Windows client](windows-app/README.md), [Android client](android-app/) and Firestore rules. For a separate deployment, use your own Firebase project and update the hosted URLs in both clients. Keep signing keys and service credentials outside the repository.

## SPA routes and modules

`app.js` starts the shared workspace. `js/core/router.js` resolves the current URL after account initialization and imports the selected module from `js/tabs/`. The workspace owns the live workout, timer, shared dialogs and cross-tab actions. Auth and database subscriptions run for the account session. Static catalogs and anatomy SVG templates live in `js/data/`.

| Path | View |
| --- | --- |
| `/`, `/calendar` | Calendar and workout entry |
| `/split` | Gym Split |
| `/calories` | Calories and food log |
| `/weight` | Weight Tracker |
| `/exercises` | Exercise library |
| `/sets` | Sets Distribution |
| `/plates` | Plate Calculator |
| `/aicoach` | AI Coach |
| `/socialbeta` | Social Beta with the existing access gate |
| `/settings` | Settings over the previous tab, or Calendar on direct entry |
| `/welcome`, `/ui1`, `/ui2` | Existing welcome, onboarding and UI modes |

Serve the shell from the origin root. The Windows wrapper loads https://p-lift.web.app/ directly. When adding a tab, register its path in the router and add the module to the offline shell in `sw.js`. Run `node checks/web.cjs --fixture` for navigation, refresh and offline tests.

## Hosting and release

Use Node.js and the Firebase CLI from the repository root. The Hosting configuration serves only a generated directory. Regenerate it before local preview and after app changes. The Hosting predeploy hook runs the same staging command.

```powershell
node checks/stage.cjs
firebase.cmd emulators:start --only hosting --project demo-plift
```

The Hosting preview still loads the project's real Firebase configuration. Use the fixture or emulator tests below for isolated data. When ready to publish, run the following command with an authorized account.

```powershell
firebase.cmd deploy --only hosting,firestore:rules --project p-lift
```

Increment CACHE_NAME in sw.js for shell releases. Increment DATA_CACHE_NAME and version the asset URLs when changing an existing binary or Three.js file. Static data has a seven-day HTTP cache and the service worker keeps individual assets until the cache version changes or storage is evicted. On the web, open an exercise once online before relying on it offline.

## Checks

Install dependencies with `npm.cmd ci --prefix windows-app`. Browser tests listen on a temporary loopback port. The fixture replaces Firebase in the test server only. WebKit on Windows approximates mobile browser behavior and does not replace testing installed iOS PWAs.

```powershell
npm.cmd test --prefix windows-app
npm.cmd audit --prefix windows-app
node windows-app/node_modules/playwright/cli.js install chromium webkit
node checks/web.cjs --fixture --chromium
node checks/web.cjs --fixture --webkit
node checks/stage.cjs
npm.cmd run build --prefix windows-app
npm.cmd run test:desktop --prefix windows-app
```

For isolated rules and registration checks, run the Firestore emulator for demo-plift on 127.0.0.1 port 8197 and Auth emulator on port 9197. Run `npm.cmd run test:firebase --prefix windows-app`. The tests clear the demo database. The Firestore 1.23.0 emulator tested here needs Java 25.

The optional `node checks/live.cjs --sync` test requires PL_TEST_EMAIL and PL_TEST_PASSWORD in the process environment and a dedicated existing account with an initialized document. It reads the hosted account, temporarily changes the timer by one second with a desktop transaction, waits for the live browser snapshot, then restores and verifies the original timer. Write timestamps and client write IDs change. Do not put credentials in repository files or run this on a personal account.

## Security and compatibility

- Firebase Auth handles passwords and session persistence. Firestore rules restrict user documents by UID, deny listing, validate schema and server timestamps, and reserve social features for the verified administrator. Verify the administrator's email before deploying these rules.
- Firestore rules bound collection sizes but cannot validate all nested array or map values in the single-document format. Keep client sanitizers and output encoding. Whole-document sync can conflict when two clients edit concurrently.
- Plate settings sync separately at `users/{uid}/preferences/plates`. Each weight has optional `color` and `enabled` fields in the `kg` or `lb` map. Changes merge by field, including offline writes when reconnected. For simultaneous edits of the same field the last committed value wins. First use imports local preferences only for fields missing from Firestore. The old shared inventory is adopted by the first signed-in account on that device. Deploy the new rules before distributing updated clients. The workout JSON backup does not include this separate document.
- AI keys are kept in memory and must be entered again after reload. Old unscoped plaintext keys are removed. Existing unscoped chat history, previous split backups and saved exercise notes are left on the original device and are not automatically attributed to a new login. New local records use account-specific keys. These records and offline caches are not encrypted vaults.
- Custom AI URLs require HTTPS except loopback development servers. Provider requests block redirects and omit cookies. No model provider credentials are bundled.
- Firebase SDK modules are vendored under vendor/firebase-13.5.1. The public Firebase client configuration identifies the project. Server credentials must stay outside the application.
- The exercise dataset has 22 individual muscle tags. The detailed explorer adds combined Back and Shoulders filters. Both models are included for 682 exercises.
