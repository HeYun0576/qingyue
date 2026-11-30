# QingYue Lite Tauri architecture preview (0.3.0-alpha.1)

Only the 2.0 development branch changes. Full and the existing Electron Lite remain available. Tauri 2.13.0 + system WebView2 replaces the Electron host; Vite builds the same Lite TypeScript renderer and all rich Markdown engines into dist-tauri. Native Rust IPC owns file IO, media authorization, dialogs, history, recovery, folder search, backup-first replacement, registry association, startup/drop and PDF printing. No Node runtime is shipped. The Tauri app has a separate application ID, executable, updater strategy and QingYueLite-Tauri-Data folder.

- Windows x64, Evergreen WebView2 required. The NSIS installer can download WebView2 when necessary; portable EXE needs an existing runtime. No fixed runtime is bundled.
- New portable marker and dedicated WebView2 profile keep portable data separate. Copy only selected recovery/history via the explicit import command, not Electron Local Storage or registry settings. Back up originals.
- Signed Tauri auto-update is deferred; preview distribution uses CI artifacts, not the stable Release. No automatic cross-runtime upgrade.
- Build: pnpm install --frozen-lockfile; pnpm dist:tauri. CI verifies TypeScript and Rust and runs an actual WebView2 smoke test before uploading test packages.
- Limitations to validate: WebView2 runtime availability/version, PDF layout and font differences, native drag/drop, file association, migration, and comparable process-tree memory/launch time. Do not infer speed from installer size.

The preview measures demo-ready latency and whole-process-tree memory on the same CI runner; the optional Electron baseline uses the published 0.2.0 portable ZIP. This is a single-run diagnostic, not a validated multi-run benchmark. The Tauri WebView2 smoke also verifies local image decoding, read/write round-trip and embedded-asset history recovery. Legacy import requires no nonempty new session/history and restores the copied old session from the archive slot; existing source data is left untouched.

## Native runtime verification (without CDP)

The earlier CI failed to connect to WebView2 CDP; this did not prove whether the application itself launched. The Windows job now checks the Microsoft Evergreen WebView2 runtime and version, then launches the actual production executable with an isolated APPDATA directory. A bounded startup.log records native start, WebView2 version, window/page lifecycle and frontend readiness (no Markdown content). A separate, compile-time ci-smoke feature runs static assertions within the real WebView2 renderer: charts, local and embedded images, calculator, reading/editor/split search, native file round trips, folder search, history, HTML and actual PrintToPdf. The test executable is not packaged or uploaded. The original production executable is preserved before building the test variant. Test failure retains diagnostics, not an unverified installer. The optional Electron baseline remains diagnostic-only.

Local relative images: the native integration run rendered all 13 charts and embedded images but failed on the relative image. This patch reads local images through authorized Rust IPC, using canonical path/type validation and a bounded per-render queue rather than relying on custom WebView2 scheme handling. Per linked image limit: 24 MiB; total encoded preview budget: 64 MiB; embedded resource limits are unchanged. Tests cover both simple and Unicode/space-containing paths. Audio range requests still use the native media protocol and require separate verification.

## CI fixture regression

A subsequent run reported `localImage: []` (no matching DOM image elements), rather than a failed decode. The LF-only replacement silently skips inserted content on CRLF source files. The shared fixture builder normalizes generated test-document line endings, verifies both local image links and exactly three search hits, preserves the embedded-resource trailer, and is covered by LF, CRLF and mixed newline regression tests. The integration runner isolates documents from the WebView profile, validates the actual loaded fixture, distinguishes missing markup from decoding failure, and verifies rejection of images outside the authorized document folder. The native image IPC implementation remains subject to real WebView2 validation.

## 0.3.0-alpha.2 — UI refresh

Public application, window, installer and portable package names now use QingYue Lite without the runtime name. The native app identifier, internal registry namespace and existing QingYueLite-Tauri-Data directory remain unchanged. The portable executable is QingYue-Lite.exe; extract beside the existing portable marker and data directory. Because the filename changes, re-register file associations from Settings if the old preview was associated. The previous preview installer name is not reused; installed-preview upgrade/association migration still needs manual verification. Electron Lite remains independent.

The settings page has a fixed header, icon-only update entry and four consistent sections; the update popover retains truthful manual-update status. The shared application chrome has a centered title, grouped same-size icons, a scrolling document tab track, adjacent new-tab button, and fixed right-side tab manager with a document list. Native WebView2 CI checks wide and narrow windows, multiple tabs, overflow and closing, settings alignment/scrolling, dark theme, and the public application name, in addition to all earlier rendering/search/export tests.

Explicitly registering or removing associations now cleans up the old native-preview Applications entry only when it exactly matches this variant's previous ProgID command. It never removes Electron Lite associations or changes Windows default-app choices. The branch CI also builds and smoke-tests both Electron editions because the interface is shared.

## 0.3.0-alpha.3

The public update icon opens GitHub Releases. Native preview installers recognize the prior product keys (including the old display name), verify the registered uninstaller and known executable, uninstall the old program and reuse the installation directory. Installer hooks register/remove this variant's current-user Open With entries, while Settings can explicitly clean known stale registrations. No forced default-app change; no recursive deletion of installation directories or document/recovery data. Electron editions and portable folders remain independent. CI tests actual old installers, custom-path upgrades, unrelated entries and document preservation, plus a final uninstall. If multiple independent installations coexist or a former uninstaller is missing, review the installed entries before migrating. Startup paints the requested document before remaining tabs and delays a closed folder's file tree; rich code blocks skip syntax autodetection. Desktop settings and shortcuts use two/three-column grids; unusually small accessibility viewports may scroll to keep controls reachable.

## 公共预发布

0.3.0-alpha.3 已同步 main。发布包来自通过 [CI #46378888983](https://github.com/HeYun0576/qingyue/actions/runs/46378888983) 的原始 Windows 产物，见 [Release](https://github.com/HeYun0576/qingyue/releases/tag/lite-v0.3.0-alpha.3)。此前各小节保留为开发过程记录；当前更新入口是公开 Releases，已通过 alpha.1 / alpha.2 原目录安装升级、卸载、数据保留和 920×650 单页设置回归。首次可见文档与完整恢复分别计时，单次 CI 测量不等于真实用户机器性能保证。
