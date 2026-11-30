# 轻阅中文推广文案

以下为可复制、可修改的发布草稿，**尚未向任何社区、群聊或社交平台发布**。请按目标社区的自荐规则发布，避免重复群发。

## 完整介绍版

### 标题

轻阅：免安装、可离线使用的 Windows Markdown 阅读编辑器，附 Lite 轻量版

### 正文

分享一个正在维护的开源小工具：**轻阅（QingYue）**。

它想解决一个很日常的问题：双击打开一份本地 Markdown，既能舒服地阅读，也能随手修改，不用为了看一篇文档先登录账号或启动一整套工作空间。

目前提供 Windows x64 便携包，下载 ZIP、解压、运行即可。

主要做了这些：

- **左写右看**：Markdown 编辑与实时预览分栏显示；也能单独编辑或只看正文。
- **长文阅读**：独立目录、全文关键词高亮搜索、全屏阅读、缩放、翻页、书签和批注，方便回到需要的位置。
- **本地文档整理**：多标签页、文件夹搜索、历史快照，以及可选的退出后恢复。也可以设置每次干净启动。
- **按习惯阅读**：明亮、深色、护眼、纸张与跟随系统主题；支持字体大小和行宽设置。
- **保存与分享**：支持 PDF、HTML、Markdown、TXT 等导出；Markdown 预览支持表格、代码高亮、公式、Mermaid 与 ECharts 等富图表，支持图片内嵌存储和交互计算器。

有两个版本：

- **完整版 2.0.0**：包含更多工具，如 Word/Excel 轻量编辑、白板、思维导图、文件对比等。
- **Lite 0.2.0（稳定版）**：去掉 Office 和重型工具，专注 Markdown、文本和代码文件的阅读编辑。
- **Lite 0.3.0-alpha.3（新架构预览版）**：约 4.12 MB 安装包、4.57 MB 便携包，依赖 Windows WebView2，保留核心富 Markdown 阅读能力。

也说明几个边界：稳定 Lite 0.2.0 基于 Electron，新 Lite 预览版使用系统 WebView2（体积不含运行时）；Office 是轻量模式，不替代完整 Word/Excel；朗读使用系统已安装语音。文档在本机处理，但文档中的远程图片、音频和外部链接仍可能联网。

项目已按 MIT 协议开源，界面目前为中文，仓库另有英文介绍。

- 项目主页：[HeYun0576/qingyue](https://github.com/HeYun0576/qingyue)
- [完整版 2.0.0 下载](https://github.com/HeYun0576/qingyue/releases/tag/v2.0.0)
- [Lite 0.2.0 稳定版下载](https://github.com/HeYun0576/qingyue/releases/tag/v2.0.0)
- [Lite 0.3.0-alpha.3 预览版下载](https://github.com/HeYun0576/qingyue/releases/tag/lite-v0.3.0-alpha.3)

欢迎试用后告诉我：你最在意的是阅读排版、启动速度，还是文件编辑体验？遇到问题可以直接提 [Issue](https://github.com/HeYun0576/qingyue/issues)。觉得有用的话，也欢迎点个 Star，方便以后找到它。

## 短帖版

分享一个开源 Windows 小工具：**轻阅 QingYue**。免安装、无需账号，可离线阅读编辑本地 Markdown，支持左写右看、目录跳转、阅读缩放、深色主题和 PDF/HTML 等导出。提供完整版及去掉 Office、白板等重型工具的 Lite 版。

下载 ZIP，解压即可用。欢迎试用、反馈问题；觉得有用也欢迎 Star。

项目与演示：[github.com/HeYun0576/qingyue](https://github.com/HeYun0576/qingyue)

## 一句话简介

轻阅：让本地 Markdown 舒服地读、方便地改。Windows 免安装，支持离线使用，提供完整版与 Lite 版。

## 配图与动图

以下均为实际发布版本的界面，内容为公开演示文件，可直接随介绍使用：

1. [分栏编辑截图](media/split-view.png)：推荐作为第一张图。
2. [阅读模式与目录截图](media/reading-outline.png)：突出阅读体验。
3. [深色主题与流程图截图](media/dark-mode.png)。
4. [Lite 纸张主题截图](media/lite-reading.png)。
5. [操作演示 GIF](media/qingyue-demo.gif)：分栏编辑 → 阅读 → 目录跳转 → 缩放 → 主题。

如果发布平台不能显示 GitHub 内的图片，可下载这些文件后作为原生图片上传。动图只展示交互，调整过停顿，不用于证明启动速度。

## 发布前核对

- 保留当前版本号与真实下载链接；更新版本后再修改本文。
- 不宣称“秒开”“零内存占用”“完美替代 Office”或未经验证的性能数据。
- 不添加虚构用户评价、使用人数或 Star 数量。
- 按所在社区规则标明作者自荐，不做刷星、换星或批量骚扰。
