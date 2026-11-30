# 轻阅 2.0 富 Markdown 语法（v1）

文档仍是 .md 文件。标准 Markdown、Mermaid、KaTeX 保留。新扩展使用围栏代码块，其他阅读器会显示源代码，不会执行配置。所有图表依赖随应用构建，运行时不依赖 CDN。

## 图片

回形针、拖入编辑区或粘贴截图默认写入内嵌资源。正文是引用式 Markdown 图片，文件尾部由轻阅管理资源定义。支持 PNG、JPEG、GIF、WebP、BMP 以及清洗后的 SVG。单图上限 6 MiB、资源 Base64 总量 16 MiB、最多 256 张。重复内容复用 SHA-256 ID。资源面板可提取图片及迁移旧 .assets 独立图片引用，原文件不会删除。

## 图表

代码块语言 echarts，内容为 JSON ECharts option。支持 line、bar（堆叠、双轴等）、pie（环形）、scatter（气泡）、radar、heatmap、boxplot、candlestick、sankey、funnel、gauge、treemap、tree、graph、sunburst 等。面积图使用 line + areaStyle，组合图使用多个 series。SVG 渲染支持缩放和静态导出。安全限制：不支持任意 JS、函数 formatter、远程图片 symbol、graphic、map、外部链接、自定义 series。

graph 也可使用 {"title":"拓扑","nodes":[{"id":"a","name":"路由器"},{"id":"b","name":"交换机"}],"links":[{"source":"a","target":"b"}]}。

svg 使用清洗后的静态 SVG 源码，不允许脚本、外部资源、foreignObject 或任意 HTML。

dashboard 使用 {"title":"运行状态","metrics":[{"label":"在线设备","value":132,"unit":"台"},{"label":"利用率","value":"68%","progress":68}]}。

qingyue-ui 使用 {"title":"带宽估算","inputs":[{"id":"rate","label":"码率","min":5,"max":100,"step":5,"value":30,"unit":"Mbps"}],"outputs":[{"label":"带宽","expr":{"op":"*","args":[{"var":"rate"},1.2]},"decimals":1,"unit":"Mbps"}]}。表达式只允许数值、变量及 + - * / min max 二元运算，无任意代码执行。

每块 JSON/SVG 上限 512 KiB，最多 32 个富图表。复杂图表需要有效的 ECharts 数据结构，配置错误仅影响当前块。

恢复和历史快照使用应用数据目录内独立的 SHA-256 内容寻址资源库；文档仍独立携带图片。可选均衡 WebP 压缩（最长边 2560），SVG 和 GIF 不会被扁平化。资源面板可显式清理未引用资源。

## 导出与兼容边界

使用本地图片协议只允许读取已打开 Markdown 所在文件夹下的媒体资源或显式打开的媒体文件；跨目录相对路径可能被拒绝，推荐内嵌。Word 导出将可转换图表与图片栅格化为 PNG，失败时保留可见提示；HTML/PDF 保留静态图形。第三方 Markdown 阅读器可能禁止 data URI 或不认识富图表代码块。图表展厅见 [2.0-demo.md](2.0-demo.md)。

## 文档搜索

Ctrl+F 支持阅读、编辑、分栏、全屏模式，Aa 切换大小写，Enter/F3 与 Shift+Enter/Shift+F3 前后定位，Esc 清除。预览搜索匹配渲染后的普通文本，不包含 SVG 图表标签；编辑搜索匹配源码。文件夹搜索跳过受管理的图片资源尾块，最多返回 500 条匹配。
