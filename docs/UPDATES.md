# 安装包与增量更新

轻阅同时保留免安装便携版和 NSIS 安装版。安装版由 `electron-updater` 读取 GitHub Releases 中的更新清单，优先下载变化块；旧版 blockmap 缺失、网络代理不支持范围请求或差分失败时，会自动回退到完整 Setup 包。

## 构建

```powershell
pnpm dist:installer
pnpm dist:lite:installer
```

本地构建使用 `--publish never`，只生成产物，不会上传 GitHub。完整版输出到 `release/`，Lite 输出到 `release/lite/`。

## 发布资产

同一个最新 GitHub Release 必须同时包含相互匹配的安装包、blockmap 和更新清单：

- 完整版：`QingYue-Markdown-<version>-Setup-x64.exe`、对应 `.blockmap`、`latest.yml`；
- Lite：`QingYue-Lite-<version>-Setup-x64.exe`、对应 `.blockmap`、`lite.yml`。

清单与安装包必须由同一次构建生成，不能混用旧清单。发布前分别递增完整版和 Lite 的版本号，再生成两套产物。便携 EXE / ZIP 可以放在同一 Release，但不会被应用内更新器使用。

## 兼容性约束

- 不要更改完整版 `appId`：`com.local.qingyue.markdown`；
- 不要更改 Lite `appId`：`com.local.qingyue.lite`；
- 完整版更新通道固定为 `latest`，Lite 固定为 `lite`；
- 不要把 `QingYue-Portable.txt` 打进 NSIS 安装包；
- 不要在升级脚本中删除 `QingYue-Data`、`QingYueLite-Data` 或 Electron `userData`；
- `deleteAppDataOnUninstall` 保持 `false`；
- 正式发布建议使用稳定的 Windows 代码签名证书，减少 SmartScreen 警告并加强更新包身份校验。

NSIS 使用稳定的 `appId` 派生升级标识，因此再次运行 Setup 或应用内更新都会识别当前安装位置并原位覆盖。安装程序文件与用户设置分开保存；更新前渲染进程会先刷新会话快照，重启后恢复标签、当前文档、阅读位置、目录与侧栏状态。

## 2.0 正式发布流程

`v2.0.0` 同一 Release 同时提供 Full 2.0.0 与 Lite 0.2.0 的安装包、便携包、更新清单及 SHA-256 校验文件。Windows CI 完成两版构建、单元测试、Electron 图表/搜索冒烟测试和 `pnpm run verify:update` 校验后才允许发布。不会覆盖历史版本或已存在的正式发布，不修改应用标识或数据路径。

## 新 Lite 0.3.0-alpha.3 预发布

[独立预发布](https://github.com/HeYun0576/qingyue/releases/tag/lite-v0.3.0-alpha.3) 使用已经通过 Windows CI 的原始 EXE / ZIP 和 SHA-256 校验文件，标签指向经过测试的源码提交。不要上传 `latest.yml`、`lite.yml` 或 blockmap，不将其标记为 Latest 稳定版，也不修改既有 v2.0.0 资产。应用内更新图标直接打开 Releases。alpha.1 / alpha.2 原目录升级及卸载已通过真实安装器回归；Electron Lite 与便携目录不自动卸载。
