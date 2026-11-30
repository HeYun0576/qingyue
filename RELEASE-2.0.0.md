# 轻阅 QingYue 2.0.0 / Lite 0.2.0

面向 Windows x64 的正式版。本次将轻阅升级为离线富 Markdown 阅读器，同时保留本地编辑、文件夹管理及历史恢复能力。

## 主要变化

- **图片自包含**：默认内嵌 Markdown，支持选择、拖拽和粘贴；SHA-256 去重、可选 WebP 压缩、资源提取、预览缩放及旧 .assets 独立图片迁移。历史与恢复资源独立去重。
- **富图表**：ECharts（折线、柱状、饼图、雷达、热力、桑基、箱线等）、Mermaid、SVG、拓扑图、仪表盘、声明式交互计算器，按需加载、离线运行。单图 PNG/SVG 导出；HTML/PDF 保留静态图形，完整版支持将可转换图片及图表嵌入 Word。
- **搜索升级（Issue #2）**：阅读、编辑、分栏和全屏统一 Ctrl+F，全量及当前项高亮、匹配数、大小写、循环定位，Esc 关闭。文件夹搜索显示命中片段和行列，跳过受管理的图片编码。
- **安全与可靠性**：图表配置校验、禁用任意 JavaScript、本地媒体路径限制、文档原子化保存、异常隔离、图表实例释放。
- **两版兼容**：共用 Markdown 图文、搜索、图表引擎。完整版额外保留 Office、Monaco、白板、思维导图、独立图片和音频工具等。

## 下载与升级

完整版 2.0.0、Lite 0.2.0 均提供极速便携 ZIP、单文件便携 EXE、NSIS 安装包。推荐极速 ZIP：解压完整文件夹后运行。安装版保留用户数据，使用独立 latest.yml / lite.yml 更新通道。本 Release 附带两版 Setup 的 blockmap 与 SHA-256 校验清单。

安装包未使用正式代码签名证书，Windows 可能显示 SmartScreen 提示。请从本仓库正式发布页下载并核对校验值。

## 使用边界

- 单图保存上限 6 MiB，资源编码总量 16 MiB，最多 256 个资源；第三方阅读器对 Data URI 及扩展代码块支持可能不同。
- 图表扩展块最多 32 个。不支持地图、三维可视化或任意 JavaScript。
- 阅读搜索不包含 SVG 图表内部标签；最多 10000 个匹配，文件夹搜索最多 500 条；Excel 搜索当前已加载工作表。
- 旧图片迁移不会删除原文件；非图片附件仍使用外部资源。

[富 Markdown 语法规范](https://github.com/HeYun0576/qingyue/blob/main/docs/rich-markdown-v1.md) · [图表展厅](https://github.com/HeYun0576/qingyue/blob/main/docs/2.0-demo.md) · [反馈 Issue](https://github.com/HeYun0576/qingyue/issues)
