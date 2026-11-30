# QingYue Lite Tauri architecture preview (0.3.0-alpha.1)

Only the 2.0 development branch changes. Full and the existing Electron Lite remain available. Tauri 2.13.0 + system WebView2 replaces the Electron host; Vite builds the same Lite TypeScript renderer and all rich Markdown engines into dist-tauri. Native Rust IPC owns file IO, media authorization, dialogs, history, recovery, folder search, backup-first replacement, registry association, startup/drop and PDF printing. No Node runtime is shipped. The Tauri app has a separate application ID, executable, updater strategy and QingYueLite-Tauri-Data folder.

- Windows x64, Evergreen WebView2 required. The NSIS installer can download WebView2 when necessary; portable EXE needs an existing runtime. No fixed runtime is bundled.
- New portable marker and dedicated WebView2 profile keep portable data separate. Copy only selected recovery/history via the explicit import command, not Electron Local Storage or registry settings. Back up originals.
- Signed Tauri auto-update is deferred; preview distribution uses CI artifacts, not the stable Release. No automatic cross-runtime upgrade.
- Build: pnpm install --frozen-lockfile; pnpm dist:tauri. CI verifies TypeScript and Rust and runs an actual WebView2 smoke test before uploading test packages.
- Limitations to validate: WebView2 runtime availability/version, PDF layout and font differences, native drag/drop, file association, migration, and comparable process-tree memory/launch time. Do not infer speed from installer size.

The preview measures demo-ready latency and whole-process-tree memory on the same CI runner; the optional Electron baseline uses the published 0.2.0 portable ZIP. This is a single-run diagnostic, not a validated multi-run benchmark. The Tauri WebView2 smoke also verifies local image decoding, read/write round-trip and embedded-asset history recovery. Legacy import requires no nonempty new session/history and restores the copied old session from the archive slot; existing source data is left untouched.
