# Saver

A simple, private budget and savings app. It runs in the browser, installs to a phone's home screen, and works offline. All data stays on the device (browser storage). There are no accounts and no servers.

Files: `index.html`, `app.js`, `sw.js` (offline cache), `manifest.webmanifest`, icons.

To publish an update: upload the changed files to this repository, then bump `VERSION` in `sw.js` (e.g. `saver-v2`) so phones pick up the new version.
