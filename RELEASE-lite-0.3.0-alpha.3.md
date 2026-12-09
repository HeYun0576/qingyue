# 轻阅 Lite 0.3.0-alpha.3

新一代轻阅 Lite 的公开预览版，面向 Windows x64。应用名称统一为「轻阅 Lite」，共用轻阅 2.0 富 Markdown 前端，使用系统 WebView2 减少包体积。

## 下载

| 文件 | 实际大小 | 使用方式 |
| --- | ---: | --- |
| QingYue-Lite-0.3.0-alpha.3-Setup-x64.exe | 4,120,866 字节（约 4.12 MB） | 安装，支持识别历史原生预览版目录并原位升级 |
| QingYue-Lite-0.3.0-alpha.3-Portable-x64.zip | 4,569,166 字节（约 4.57 MB） | 解压运行 QingYue-Lite.exe，保留便携标记 |
| SHA256SUMS.txt | — | 校验以上两份文件 |

需 Windows x64、WebView2 Runtime 140 或更新版本。安装器可在联网时安装所需运行时；已有运行时则可离线使用。包大小不含系统运行时。

## 主要更新

- 保留 Markdown、内嵌图片、公式、ECharts / Mermaid / SVG、仪表盘、交互计算器、阅读及编辑搜索高亮。
- 顶部工具栏与标签页重新对齐，新建按钮紧跟标签，管理菜单固定右侧，支持多标签横向滚动。
- 设置改为单页双列布局，快捷键三列；更新图标直接进入 GitHub Releases。
- 优先展示指定文件及其未保存恢复内容，随后恢复其他标签；延迟未展开文件夹的扫描。
- 安装器识别原生 Lite alpha.1 / alpha.2 旧版本，卸载后在原目录安装；清理失效 Open With 关联，保留用户文档及恢复数据。设置中亦可手动清理失效关联，不强制设置 Windows 默认应用。

## 测试证据

[Windows CI #46378888983](https://github.com/HeYun0576/qingyue/actions/runs/46378888983) 全部通过：55 项 JavaScript 测试、5 项 Rust 单元测试、实际 WebView2 图表/图片/搜索/HTML/PDF/界面测试、Full 与原 Electron Lite 回归；真实 alpha.1 / alpha.2 安装器升级、卸载和数据保留均通过。920×650 窗口下设置和快捷键均通过单页布局检查。

二进制来自该次 CI 的已验证构建，源码提交 `7f89879a71036ff6b39dc6b9b49ba804902ad109`。体积改善已实测，但启动速度和内存取决于系统运行时、文档及会话状态，不承诺固定的性能提升。

## macOS 预览版（Apple Silicon，实验分支）

macOS 原生构建目前来自实验分支 `lite-macos`（[PR #7](https://github.com/HeYun0576/qingyue/pull/7)），与 Windows 版共享同一前端与 IPC 命令，仅将 Windows 专属件替换为 macOS 原生实现：

- **文件关联**：App Bundle `CFBundleDocumentTypes` 声明 md 等 47 种扩展名，默认应用由访达「打开方式 → 始终以此方式打开」管理系统管理。
- **PDF 导出**：WKWebView `createPDFWithConfiguration`，与 Windows 版 WebView2 `PrintToPdf` 对应。
- **Finder 双击打开**：经 Apple Event 文档打开事件进入现有标签页管线。
- **图文资源**：`qy-media://` 自定义协议加载本地图片与附件。

| 文件 | 实际大小 | 使用方式 |
| --- | ---: | --- |
| QingYue-Lite-0.3.0-alpha.3-aarch64.dmg | 5,491,446 字节（约 5.49 MB） | 双击挂载，拖入应用程序；需 macOS 11 或更新，Apple Silicon |
| QingYue-Lite-0.3.0-alpha.3-macOS-ARM64.tar.gz | 5,094,451 字节（约 5.09 MB） | 解压得到 QingYue Lite.app，自行放置 |
| QingYue-Lite-0.3.0-alpha.3-macOS-SHA256SUMS.txt | — | 校验以上两份文件 |

构建证据：[macOS CI #48267255403](https://github.com/HeYun0576/qingyue/actions/runs/48267255403) 通过 typecheck、JavaScript 测试、Rust 单元测试与 Tauri app + dmg 打包（Apple Silicon runner）。源码提交 `58ae7b553cf60c30ab6d636bbbc7b15d38469cac`。二进制未签名公证，首次打开可能需右键「打开」；合并进 `main` 前标记为预览。

## 升级说明与边界

- 原生预览版使用既有独立数据目录；不要删除恢复目录或用户文档。不同架构的旧 Electron Lite、完整版与便携目录不自动卸载。
- 这是 alpha 预发布，暂不支持签名自动更新；请从 Releases 手动下载。Windows 可能提示未签名应用。系统朗读、旧数据迁移等其他边界仍需实际体验验证。
- 稳定版 [v2.0.0](https://github.com/HeYun0576/qingyue/releases/tag/v2.0.0) 继续提供完整版本和原 Lite，不变更稳定更新清单。

[问题反馈](https://github.com/HeYun0576/qingyue/issues) · [富 Markdown 演示文档](https://github.com/HeYun0576/qingyue/blob/main/docs/2.0-demo.md)
