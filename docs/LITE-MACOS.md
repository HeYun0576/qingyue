# 轻阅 Lite（Tauri）macOS 版说明

本分支 `lite-macos` 在 Windows 版 Lite 3.0（`0.3.0-alpha.3`）基础上增加 macOS 原生构建，Windows 行为不变。

## 构建

macOS 产物在 GitHub Actions 的 `macos-14` runner 上生成（本仓库 `.github/workflows/lite-tauri.yml` 的 `macos` job）：

- `QingYue Lite_0.3.0-alpha.3_aarch64.dmg` — 安装包
- `QingYue Lite.app.tar.gz` — 免安装 .app
- `SHA256SUMS.txt`

本地构建（需在 Mac 上）：`pnpm install && pnpm run build:tauri && pnpm dlx @tauri-apps/cli@2.13.0 build --bundles app dmg`。
Linux/Windows 容器无法交叉产出 macOS bundle，请在 CI 取产物。

## 与 Windows 版的差异

| 项目 | Windows | macOS |
|---|---|---|
| WebView | WebView2（自带 bootstrapper） | 系统 WKWebView（要求 macOS 11+） |
| PDF 导出 | WebView2 `PrintToPdf` | WKWebView `createPDFWithURL:` |
| 文件关联 | 注册表（HKCU），设置内可注册/清理 | App Bundle `CFBundleDocumentTypes`（打包时声明），默认应用由访达「打开方式 → 始终以此方式打开」管理，设置页相应置灰 |
| 数据目录 | `%APPDATA%\\QingYueLite-Tauri-Data` | `~/Library/Application Support/QingYueLite-Tauri-Data`（便携模式仍放在 exe 旁，放 `QingYue-Portable.txt` 标记） |
| 在文件夹中显示 | `explorer.exe /select` | `open -R` |
| 自定义协议 `qy-media`/`qy-print` | `https://qy-*.localhost` | `qy-*://localhost`（WKWebView 不拦截 https，前端按 UA 自动切换） |
| 自动更新/升级回归脚本 | NSIS + PowerShell | 暂不适用，走手动下载 |

## 未包含（后续可加）

- universal（x86_64 + arm64）fat 包与公证（notarization，需 Apple 开发者证书）；
- macOS 版升级回归自动化（对应 Windows 的 `test-native-upgrade.ps1`）；
- Electron 共享 UI 回归暂未在 mac job 中启用（下载 Electron mac 包较重，先保构建主链路）。
