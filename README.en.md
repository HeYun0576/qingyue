# QingYue · 轻阅

**A comfortable place for your local documents.**

A portable, offline Markdown and text reader/editor for Windows. Write with a live split-pane preview, then hide the editor when you want to focus on reading. No installation or account is required. Full and Lite editions are available.

[简体中文](README.md) · [Download](#download) · [Demo](#see-it-in-action) · [Report an issue](https://github.com/HeYun0576/qingyue/issues)

**The application interface is currently in Chinese.** This page provides English documentation, not an English UI option.

![QingYue Full 1.3.3: a local folder tree, Markdown editor and live preview](docs/media/split-view.png)

*Actual released application UI with public demo files. Click any screenshot for the full-size image.*

## What's new in 2.0

- Self-contained Markdown images: insert, drag or paste, deduplicate by content hash, optionally compress, migrate older .assets images and extract embedded resources.
- Offline rich Markdown: ECharts, Mermaid, sanitized SVG, topology graphs, dashboards and declarative calculators, loaded on demand. Export individual charts as PNG or SVG.
- Unified document search ([Issue #2](https://github.com/HeYun0576/qingyue/issues/2)): Ctrl+F in reading, editing, split and fullscreen modes. All matches are highlighted, the active match is emphasized, Enter/F3 and Shift+Enter/Shift+F3 navigate matches; Esc clears highlighting. Folder search highlights snippets and jumps to matching lines and columns.
- Both editions share the rich Markdown reader and image storage format.

[Release notes (Chinese)](RELEASE-2.0.0.md) · [Rich Markdown specification](docs/rich-markdown-v1.md) · [Demo document](docs/2.0-demo.md)

## Latest Lite preview: 0.3.0-alpha.3

The new Lite uses a native Windows host with the system WebView2 runtime, retaining the shared Markdown, rich charts, embedded images and search renderer without shipping its own Electron browser engine.

- **Small downloads:** 4.12 MB installer and 4.57 MB portable ZIP, excluding WebView2; approximately 95% smaller than the original Lite 0.2.0 installer.
- **Reading first:** display the requested file before restoring other tabs; defer scanning a remembered closed folder.
- **Refined interface:** aligned toolbar and tabs, scrollable tab list, single-page settings, three-column shortcuts, and a compact update icon.
- **Installed upgrades:** tested alpha.1 / alpha.2 upgrades in their original directories, association cleanup, uninstall and preservation of user data. Windows default-app choices are not forced.

[Preview release notes](RELEASE-lite-0.3.0-alpha.3.md) · [CI evidence](https://github.com/HeYun0576/qingyue/actions/runs/46378888983) · [Technical and migration notes](docs/LITE-TAURI.md)

## Download

Windows x64 packages:

| Edition | Fast portable ZIP — recommended | Single-file portable EXE | NSIS installer |
| --- | --- | --- | --- |
| Full 2.0.0 (stable) | [Download ZIP](https://github.com/HeYun0576/qingyue/releases/download/v2.0.0/QingYue-2.0.0-Fast-Portable-x64.zip) | [Download EXE](https://github.com/HeYun0576/qingyue/releases/download/v2.0.0/QingYue-Markdown-2.0.0-Portable-x64.exe) | [Download Setup](https://github.com/HeYun0576/qingyue/releases/download/v2.0.0/QingYue-Markdown-2.0.0-Setup-x64.exe) |
| Lite 0.2.0 (stable) | [Download ZIP](https://github.com/HeYun0576/qingyue/releases/download/v2.0.0/QingYue-Lite-0.2.0-Fast-Portable-x64.zip) | [Download EXE](https://github.com/HeYun0576/qingyue/releases/download/v2.0.0/QingYue-Lite-0.2.0-Portable-x64.exe) | [Download Setup](https://github.com/HeYun0576/qingyue/releases/download/v2.0.0/QingYue-Lite-0.2.0-Setup-x64.exe) |

| **Lite 0.3.0-alpha.3 (latest preview)** | [ZIP · 4.57 MB](https://github.com/HeYun0576/qingyue/releases/download/lite-v0.3.0-alpha.3/QingYue-Lite-0.3.0-alpha.3-Portable-x64.zip) | — | [Setup · 4.12 MB](https://github.com/HeYun0576/qingyue/releases/download/lite-v0.3.0-alpha.3/QingYue-Lite-0.3.0-alpha.3-Setup-x64.exe) |

Extract the ZIP to a permanent folder. For the new Lite, run `QingYue-Lite.exe` and keep the portable marker and data folder. It needs WebView2 140 or later; the installer can obtain the runtime when online. Existing stable Electron builds remain available.

[Latest Lite preview and SHA-256 checksums](https://github.com/HeYun0576/qingyue/releases/tag/lite-v0.3.0-alpha.3). The preview is a manual download and does not replace either stable update channel.

[2.0 release and SHA-256 checksums](https://github.com/HeYun0576/qingyue/releases/tag/v2.0.0) · [All releases](https://github.com/HeYun0576/qingyue/releases) · [SHA-256 checksums](releases/SHA256SUMS.txt) · [Archive notes](releases/README.md)

## See it in action

Split-pane writing → reading mode → outline navigation → zoom → dark theme.

![Recorded QingYue workflow: live Markdown editing, reading mode, outline navigation, zoom and themes](docs/media/qingyue-demo.gif)

*Recorded from the released UI; pauses are adjusted for readability. This is not a launch-speed benchmark. [Static screenshots and provenance](docs/media/README.md) are also available.*

### Read without the editor getting in the way

An independent left outline helps you navigate long documents without covering the text. Reading controls include zoom, page navigation, bookmarks, annotations, and speech using installed Windows voices.

![Reading mode with a separate left outline](docs/media/reading-outline.png)

### Make reading comfortable

Choose light, dark, eye-comfort, paper, or system-following themes. Adjust reading font size and line width. Markdown supports tables, task lists, syntax-highlighted code, math, Mermaid and rich visualizations.

![Dark reading theme and a Mermaid flowchart](docs/media/dark-mode.png)

<details>
<summary>Lite 0.1.1 in the paper reading theme</summary>

![QingYue Lite in its paper reading theme](docs/media/lite-reading.png)

</details>

## Full or Lite?

| Capability | Full 2.0.0 | Lite 0.2.0 / 0.3.0-alpha.3 |
| --- | --- | --- |
| Markdown, text, JSON/YAML and source-file editing | Yes | Yes |
| Tabs, folder search, outline, themes, bookmarks and annotations | Yes | Yes |
| Math, Mermaid, ECharts, SVG, graphs and dashboards | Yes | Yes |
| Embedded images and interactive calculators | Yes | Yes |
| Search with highlights in reading, editing, split and fullscreen modes | Yes | Yes |
| PDF, HTML, Markdown, TXT and RTF export | Yes | Yes |
| Lightweight DOCX/XLSX editing and DOCX export | Yes | No |
| Whiteboard, mind-map editor, image tools, comparison and validation | Yes | No |
| Editor | Monaco with IDE language services | Simplified text editor |
| Runtime | Electron | 0.2.0: Electron; 0.3.0-alpha.3: system WebView2 |

Try the new 4 MB Lite preview if you mainly read and write, or choose stable Lite 0.2.0. Choose Full if you need its additional document tools.

## Everyday workflow

- Open a file from the app, drag it into the window, or choose QingYue through Windows “Open with”.
- Switch between editing, split-pane, and reading layouts. Use `F11` for fullscreen reading.
- Zoom with `Ctrl` + mouse wheel. In reading mode, Left/Right and PageUp/PageDown turn pages; Up/Down scroll normally.
- Keep several documents in tabs. Choose an empty launch, a blank document, or restoration of previous tabs.
- Use folder search, document history, bookmarks, annotations, and exports without a cloud account.

Portable Full edition data lives beside the application in `QingYue-Data`; stable Lite uses `QingYueLite-Data`. The new Lite preview retains its independent `QingYueLite-Tauri-Data` directory and supports explicit legacy recovery import and cleanup of stale file associations. If you move the application after registering file associations, remove and register them again from settings. Registration does not force Windows default-app choices or take over executable scripts such as BAT/CMD.

## Scope and limitations

- The published packages target **Windows x64**. No macOS or Linux binaries are provided.
- DOCX editing focuses on readable content, not exact reproduction of complex Word layouts. XLSX lightweight editing covers the first 500 rows and 100 columns. Formulas are recalculated by full spreadsheet software, and macros are not executed. Keep originals; the first Office save creates a copy.
- Normal file opening is capped at 32 MB; preview is disabled for Markdown bodies above 8 MiB. Full edition can open text up to 256 MB after confirmation in large-file mode. Embedded images have a 6 MiB per-image and 16 MiB aggregate encoded resource limit, with at most 256 assets.
- Search covers rendered body text and source text, not SVG chart labels. Document search displays up to 10,000 matches; folder search displays up to 500 results. Third-party Markdown readers may not support embedded Data URIs or rich code blocks. Maps, 3D and arbitrary JavaScript are not supported.
- Speech voices come from Windows. Availability and voice quality depend on installed voices; no bundled neural TTS engine is claimed.
- Documents are processed locally. Remote images/audio referenced in a document and external links can still access the network and may be unavailable offline.
- Historical versions 1.0.0–1.3.2 are original **binary archives only**. Their `archive-v*` tags contain an archive catalog, not original source snapshots. `v1.3.4` and `lite-v0.1.2` preserve earlier source; `v2.0.0` is the shared source for both new editions.

## Development

With Node.js and pnpm available:

```powershell
pnpm install
pnpm dev:app
```

Check and build Full portable and installed editions:

```powershell
pnpm dist:portable
pnpm dist:installer
```

Build Lite portable and installed editions:

```powershell
pnpm dist:lite:portable
pnpm dist:lite:installer
pnpm dist:fast
pnpm dist:lite:fast
# New Lite (requires Rust, Windows MSVC and WebView2)
pnpm dist:tauri
```

Stable Electron editions use separate Full (`latest.yml`) and Lite (`lite.yml`) channels. They update in place, prefer differential downloads, and keep settings outside the installation directory. The new Lite preview reuses its prior native-preview installation directory and links to Releases for manual updates; it does not yet implement signed automatic updates. See [update packaging notes](docs/UPDATES.md).

ZIP releases are archives of the corresponding packaged application directories. See the [Chinese documentation](README.md) for the full feature list and more detailed notes.

## Contribute

QingYue is released under the [MIT License](LICENSE). Issues, suggestions, and pull requests are welcome. If it is useful to you, a Star helps you find the project again and lets us know it is helping.

