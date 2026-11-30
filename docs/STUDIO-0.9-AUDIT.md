# Studio 0.9 安全与产品质量审查记录

基线：Studio 0.8.0-alpha.1 / fc04fc9a43c9cf832d867ecc47e87465aedc3a4d，CI 46422681401 全绿。仅修改 studio/0.1.0；不更新 main、正式 Lite 版本或发布渠道。

| ID | 分类 | 证据/影响 | 本轮代码修复 | 验收证据 |
|---|---|---|---|---|
| S01 | P0 安全 | Electron main createWindow 缺少顶层导航限制，IPC 未验证发送 frame | 主文档 URL 与主 frame 检查，阻止导航/重定向/弹窗/webview | window-security 单测、security smoke |
| S02 | P0 安全 | 普通 PDF 打印页 JS 启用且使用默认分区 | 隔离打印分区、关闭 JS、首个 CSP；专业出版禁止远程请求 | 静态打印策略单测、实际 PDF |
| S03 | P0 安全 | Native load_session 将 renderer 可写 JSON 中的路径直接授权 | 仅既有 native grants；无授权草稿作为未命名恢复 | permission_tests、原生回归 |
| S04 | P0 数据 | workspace.replaceFolder 重新读取备份并非原子写入，错误静默，场景元数据可被替换 | 两运行时原始字节备份/指纹/原子写入，跳过源场景及非无损编码，报告跳过项 | Node/Rust 工作区测试 |
| S05 | P0 数据 | 基础导出可能覆盖已打开源文档；关闭标签忽略历史返回 false | 禁止已打开目标及异步过期导出；备份失败保留标签、阻止未保存大文件退出 | security smoke、既有恢复回归 |
| S06 | P1 安全 | 附件目录可能为 junction，copyFile 存在同名覆盖竞态 | Electron 检查附件目录、COPYFILE_EXCL；原子写入拒绝目录/链接 | workspace-hardening 单测 |
| P01 | P1 性能 | 源码模式键入仍编译隐藏预览，ResizeObserver 重复重排 | 预览失效标记、切回阅读按需编译、合并 resize | 既有编辑与渲染回归 |
| P02 | P1 安全/性能 | Mermaid 任意文档配置、数量和单块大小未约束 | 受限语法、32 块/64 KiB/500 边，阻止资源动作 | diagram-guard 单测、集成 |
| U01 | P1 产品化 | 仅验证解包应用，未覆盖 Studio 实际安装升级卸载 | CI 真实 0.8 -> 0.9 自定义路径安装与卸载验证 | test-studio-upgrade.ps1 |
| U02 | P1 体验 | 批量替换没有跳过原因，创作源编码计入字数 | 跳过原因面板、排除源场景记录计数 | UI/工作区测试 |

核查范围：Electron 主进程/预加载/媒体访问/工作区/文件版本/Office/发行配置；Tauri 主机/存储/权限/CSP/安装；前端入口/编辑恢复/导出/搜索/图片/富组件/场景/出版；Studio 创作工作台、可视编辑、布局验证；测试和 CI。此表是第一批已定位问题和修复，不代表安全认证。

## 待评估或未关闭风险

- Electron 受信任渲染器仍有广泛文件 IPC；需独立选择器、拖放、目录及恢复授权模型，不能以主 frame 校验替代文件级授权。
- Office 压缩文档解压规模、工作表总量、外部关系需进一步预算和验证；Word 复杂公式与真实排版保真需实测。
- 外部非协作进程恰好在指纹检查和 rename 之间仍有竞态；Native 附件原子排他创建及路径竞态待加强。
- 恢复历史总量、损坏缓存恢复、长文档多个富块和图表交互性能需专项基准；不得给出未实测的加速百分比。
- 跨平台、签名、真实用户设备升级、旧无授权会话导入需验证；无 native grants 的旧清洁会话文件须手动重新选择。
- 依赖漏洞清单由 CI pnpm audit 生成；连接器未提供仓库安全告警 API，报告不等于无漏洞。

## 验收方式

先集中提交本轮修复，Windows CI 运行 Node、Rust、真实 Studio 创作/出版/冲突测试、Full、Electron Lite、原生 Tauri WebView2、安装升级及包隔离。依赖报告单独留档。CI 仅产生预览产物，不上传 Release。
