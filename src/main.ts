import {hasStudioAiLineAddress,studioAiCodeRequest,studioAiLineRange,studioAiLineScopeLabel,studioAiFlowchartRequest,studioAiSemanticMayEdit,STUDIO_AI_FLOWCHART_SCOPE_LABEL,STUDIO_AI_SEMANTIC_SCOPE_LABEL} from './studio/ai-chat-intent.mjs';
import type {StudioSemanticIntent} from './studio/ai-semantic-target.mjs';
import {studioLiteralRequest,planStudioLiteralEdit} from './studio/ai-literal-edits.mjs';
import {isStudioAiDemoMeeting,renderDemoMeeting,wantsMeetingCodeBlock} from '../electron/ai-meeting.mjs';
import {resolveStudioEditorTarget,studioAiTrackedLine,studioAiMonacoEdits,studioAiFlowchartTarget} from './studio/ai-editor-target.mjs';
import { normalizeExportPageBreaks, exportPageBreakCss } from './renderer/export-page-breaks';
import * as monaco from 'monaco-editor';
import MarkdownIt from 'markdown-it';
import markdownItAnchor from 'markdown-it-anchor';
import markdownItFootnote from 'markdown-it-footnote';
import markdownItFrontMatter from 'markdown-it-front-matter';
import markdownMath from './renderer/math-markdown.mjs';
import markdownItTaskLists from 'markdown-it-task-lists';
import DOMPurify from 'dompurify';
import hljs from 'highlight.js/lib/common';
import 'highlight.js/styles/github.css';
import 'katex/dist/katex.min.css';
import 'monaco-editor/esm/vs/base/browser/ui/codicons/codicon/codicon.css';
import './styles.css';
import studioBookLogo from '../build/studio-icon.svg?raw';
import { mountStudioTraySettings, traySettingsMarkup } from './studio/tray-settings';
import { readStartupSettings, type StartupSettings } from './startup-policy';
import { splitEmbeddedAssets, serializeEmbeddedAssets, embeddedReferences, addEmbeddedAsset, imageBytes, embeddedAssetUsage, MAX_ASSET_CHARS, MAX_IMAGE_BYTES } from '../electron/embedded-assets.mjs';
import { imageExtensions, prepareImage, assetAlt, safeSvg } from './assets/images';
import { renderRichBlocks, disposeRichBlocks, staticRichExport } from './renderer/rich-renderer';
import { rasterizeVisual } from './renderer/export-images';
import {MAX_MERMAID_BLOCKS,MAX_MERMAID_BYTES,validateMermaidSource} from './renderer/diagram-guard.mjs';
import {findLiteral,wrapMatch,type SearchMatch} from '../electron/search-core.mjs';
import {findRendered,clearRenderedHighlights,paintRenderedHighlights,revealRenderedHit,appendHighlightedText,type RangeHit} from './renderer/document-search';

if (__TAURI_LITE__) await (await import('./platform/tauri')).installTauriBridge();
if (!__LITE__) await import('./editor-workers');
const studioInsertTools=__STUDIO__?await import('./studio/workspace-insert.mjs'):null;
const studioPanelTools=__STUDIO__?await import('./studio/workspace-panel'):null;
const studioProfiles=__STUDIO__?await import('./studio/workspace-avatar'):null;
if (__STUDIO__) { await import('./studio/shell.css'); await import('./studio/studio.css'); }
import type {StudioAnchor,StudioChart} from './studio/workspace-insert.mjs';
import type {PageCanvasDocument} from './studio/page-canvas-model.mjs';
const studioPages=__STUDIO__?await import('./studio/page-canvas-model.mjs'):null;
const studioPagination=__STUDIO__?await import('./studio/document-pagination'):null;
const pagePlan=__STUDIO__?await import('./studio/pagination-plan.mjs'):null;
const studioMarkerTracking=__STUDIO__?await import('./studio/block-marker-history.mjs'):null;
const studioMarkerHistories=new WeakMap<monaco.editor.ITextModel,import('./studio/block-marker-history.mjs').BlockMarkerHistory>();

import type {PagePreferences} from './studio/pagination-plan.mjs';
import type {StudioAiCardOptions,StudioAiChartTable,StudioAiChartSelection} from './studio/ai-card';
const studioAiUi=__STUDIO__?await import('./studio/ai-card'):null;


type ViewMode = 'split' | 'edit' | 'preview';
type DestructiveChoice = 'save' | 'discard' | 'cancel';
type DocumentKind = 'text' | 'docx' | 'xlsx';
type ExcelChange = { sheetName: string; row: number; column: number; value: string; original: string };
type Annotation = { id: string; line: number; text: string; createdAt: number };

type DiskVersion={revision:string;size:number;modifiedAt:number};
interface TabState {
  id: string;
  kind: DocumentKind;
  path: string | null;
  name: string;
  encoding: string;
  dirty: boolean;
  largeMode: boolean;
  model?: monaco.editor.ITextModel;
  embeddedAssets?: Map<string, string>;
  pageCanvas?:PageCanvasDocument;
  pageCanvasCache?:{model:monaco.editor.ITextModel;version:number;encoded:string};
  pageCanvasError?:string;
  showedLegacyLayoutNotice?:boolean;
  diskVersion?: DiskVersion;
  diskConflict?: string;
  lastDiskRead?: number;
  docxHtml?: string;
  sheets?: ExcelSheetData[];
  excelChanges?: Map<string, ExcelChange>;
  activeSheetIndex: number;
  officeCopyRequired: boolean;
  view: ViewMode;
  previewScrollTop: number;
  cursorLine: number;
  cursorColumn: number;
  bookmarks: number[];
  annotations: Annotation[];
}

const svg = (path: string, viewBox = '0 0 24 24') => `<svg viewBox="${viewBox}" aria-hidden="true">${path}</svg>`;
const icons = {
  logo: svg('<rect x="1" y="1" width="22" height="22" rx="5.5" fill="#3370ff"/><path d="M7 4.8h7.5L18 8.3v11H7v-14.5Z" fill="#fff"/><path d="M14.4 4.8v3.7H18" fill="#dbe7ff"/><path d="M9.2 15.8v-4l1.7 1.8 1.7-1.8v4M14.5 13.8l1.3 1.4 1.3-1.4M15.8 11.5v3.5" fill="none" stroke="#245bdb" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>'),
  folder: svg('<path d="M3.5 6.5h6l2 2h9v9.8c0 1-.8 1.7-1.8 1.7H5.3c-1 0-1.8-.8-1.8-1.7V6.5Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M3.5 9h17" stroke="currentColor" stroke-width="1.7"/>'),
  save: svg('<path d="M5 3.5h12l2 2v15H5v-17Z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M8 3.5v6h8v-6M8 20.5v-7h8v7" fill="none" stroke="currentColor" stroke-width="1.7"/>'),
  plus: svg('<path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
  format: svg('<path d="M4 6h16M4 12h10M4 18h7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="m17 14 .7 1.7L19.5 17l-1.8.8L17 19.5l-.8-1.7-1.7-.8 1.7-.7L17 14Z" fill="currentColor"/>'),
  settings: svg('<path d="M12 8.4a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2Z" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M19.4 13.4a7.6 7.6 0 0 0 0-2.8l2-1.5-2-3.5-2.5 1a8 8 0 0 0-2.4-1.4L14.2 2h-4.4l-.4 3.2A8 8 0 0 0 7 6.6l-2.5-1-2 3.5 2 1.5a7.6 7.6 0 0 0 0 2.8l-2 1.5 2 3.5 2.5-1a8 8 0 0 0 2.4 1.4l.4 3.2h4.4l.4-3.2a8 8 0 0 0 2.4-1.4l2.5 1 2-3.5-2.1-1.5Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>'),
  split: svg('<rect x="3" y="4" width="18" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 4v16" stroke="currentColor" stroke-width="1.6"/>'),
  edit: svg('<rect x="3" y="4" width="18" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m9 15 1.2-3.5 6-6 2.3 2.3-6 6L9 15Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>'),
  preview: svg('<path d="M2.8 12s3.2-5.5 9.2-5.5 9.2 5.5 9.2 5.5-3.2 5.5-9.2 5.5S2.8 12 2.8 12Z" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/>'),
  fullscreen: svg('<path d="M8.5 4H4v4.5M15.5 4H20v4.5M20 15.5V20h-4.5M8.5 20H4v-4.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'),
  outline: svg('<path d="M9 6h11M9 12h11M9 18h11" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="4.5" cy="6" r="1" fill="currentColor"/><circle cx="4.5" cy="12" r="1" fill="currentColor"/><circle cx="4.5" cy="18" r="1" fill="currentColor"/>'),
  close: svg('<path d="m6 6 12 12M18 6 6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
  check: svg('<path d="m5 12.5 4 4L19 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>'),
  info: svg('<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 11v6M12 7.5v.2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  file: svg('<path d="M6 3.5h8l4 4v13H6zM14 3.5v4.5h4" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>'),
  export: svg('<path d="M12 16V3m-4 4 4-4 4 4M4 13v7h16v-7" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>'),
  attach: svg('<path d="m9 13.5 6.8-6.8a3 3 0 0 1 4.2 4.2l-8.8 8.8a5 5 0 0 1-7.1-7.1L13 3.7a3.8 3.8 0 0 1 5.4 5.4L10 17.5a1.8 1.8 0 1 1-2.5-2.5l6.7-6.7" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"/>'),
  image: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="2" fill="none" stroke="currentColor" stroke-width="1.65"/><circle cx="9" cy="9" r="1.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="m4 17 5-4 3 2.5 4-5 4 4.5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>'),
  help: svg('<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M9.4 9a2.8 2.8 0 0 1 5.4 1c0 1.9-2.8 2-2.8 4m0 3v.1" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>'),
  more: svg('<circle cx="5" cy="12" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="19" cy="12" r="1.4" fill="currentColor"/>'),
  clock: svg('<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 7.5v5l3.5 2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>'),
  update: svg('<path d="M7.4 17.2H6a4.2 4.2 0 0 1-.8-8.3 6.8 6.8 0 0 1 13.3 1.3 3.6 3.6 0 0 1-.5 7H17M12 10.5v9m-3.5-3.5L12 19.5l3.5-3.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>'),
  book: svg('<path d="M12 5.5c-3-2-6-2-9-.5v14c3-1.5 6-1.5 9 .5 3-2 6-2 9-.5V5c-3-1.5-6-1.5-9 .5V19" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>'),
  play: svg('<rect x="3.5" y="3.5" width="17" height="17" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="m10 8 6 4-6 4z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>'),
  keyboard: svg('<rect x="2.8" y="5.5" width="18.4" height="13" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M6.5 9h.2m3.4 0h.2m3.4 0h.2m3.4 0h.2M6.5 12.5h.2m3.4 0h.2m3.4 0h.2m3.4 0h.2M8 15.5h8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>'),
  bookmark: svg('<path d="M6.5 3.8h11v16l-5.5-4-5.5 4z" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round"/>'),
  comment: svg('<path d="M3.5 4.5h14v10h-8L5 18v-3.5H3.5zM19.5 8h1v11h-3v3l-4-3H10" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round" stroke-linecap="round"/>'),
  speaker: svg('<path d="M3.5 9h4l5-4v14l-5-4h-4zM16 8.5a5 5 0 0 1 0 7M18.7 5.8a8.5 8.5 0 0 1 0 12.4" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"/>'),
  search: svg('<circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="1.75"/><path d="m15.2 15.2 5 5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/>'),
};

const settingsShortcuts=`<section class="settings-section" aria-labelledby="shortcuts-title">
          <div class="settings-section-header"><span class="settings-section-icon">${icons.keyboard}</span><div class="settings-section-copy"><h3 id="shortcuts-title">快捷键</h3><p>自定义应用内快捷键，避开系统与其他软件冲突。</p></div><button class="button ghost" id="shortcut-settings-button">自定义快捷键</button></div>
        </section>`;

const settingsAssociation=`<section class="settings-section association-section" aria-labelledby="association-title">
          <div class="settings-section-header">
            <span class="settings-section-icon">${icons.file}</span>
            <div class="settings-section-copy"><h3 id="association-title">文件关联</h3><p id="association-description">正在检查注册状态…</p></div>
            <div class="settings-section-actions"><span class="association-status" id="association-status" data-registered="unknown">检查中</span><button class="button primary" id="association-button" disabled>注册文件关联</button></div>
          </div>
          <div class="extension-list"><span class="extension-label">关联类型</span><span>Markdown</span><span>JSON / YAML</span>${__LITE__ ? '' : '<span>Word / Excel</span>'}<span>代码文件</span><span>TXT / LOG</span><span>CSV / 配置</span></div>
          <div class="settings-note">${icons.info}<p>仅注册当前用户，不改变 BAT、CMD、PowerShell 的执行行为。</p></div>
          <div class="settings-footer">
            <div class="settings-footer-actions">${__TAURI_LITE__ ? '<button class="button ghost" id="import-legacy-button">导入旧数据</button><button class="button ghost" id="cleanup-associations-button">清理失效关联</button>' : ''}<button class="button ghost" id="default-apps-button">默认应用</button></div>
            <span id="app-version"></span>
          </div>
        </section>`;

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <div class="app-shell" data-view="split" data-edition="${__LITE__?'lite':'full'}" data-studio="${__STUDIO__}">
    <header class="topbar">
      <div class="brand"><span class="brand-icon">${__STUDIO__?studioBookLogo:icons.logo}</span><span class="brand-name">${__STUDIO__ ? '轻阅studio' : __LITE__ ? '轻阅 Lite' : '轻阅'}</span></div>
      <div class="document-title" id="document-title"><span id="filename">欢迎使用轻阅.md</span><span class="dirty-dot" id="dirty-dot"></span></div>
      <div class="top-actions" role="toolbar" aria-label="文档工具">
        <div class="toolbar-group" aria-label="文件">
          ${__STUDIO__ ? '<button class="icon-button" id="studio-shell-new" title="新建文档（Ctrl+N）" aria-label="新建文档"><i class="codicon codicon-new-file"></i></button>' : ''}
          <button class="icon-button" id="open-button" title="打开（Ctrl+O）" aria-label="打开文件">${icons.folder}</button>
          <button class="icon-button" id="save-button" title="保存（Ctrl+S）" aria-label="保存文件">${icons.save}</button>
        </div>
        ${__LITE__ ? '' : `<span class="toolbar-divider" aria-hidden="true"></span><div class="toolbar-group" aria-label="编辑工具">
          <button class="icon-button" id="format-button" title="格式化 JSON/JSONC、JS/TS、CSS、HTML、YAML（Shift+Alt+F）" aria-label="格式化文档">${icons.format}</button>
          <button class="icon-button" id="validate-button" title="结构校验" aria-label="结构校验">${icons.check}</button>
          <button class="icon-button" id="diff-button" title="与其他文件对比" aria-label="文件对比">${icons.split}</button>
        </div>`}
        <span class="toolbar-divider" aria-hidden="true"></span>
        <div class="toolbar-group" aria-label="导出与资源">
          <button class="icon-button" id="export-button" title="导出文档" aria-label="导出文档">${icons.export}</button>
          <button class="icon-button" id="insert-button" title="插入图片、音频或附件" aria-label="插入附件">${icons.attach}</button>
          ${__STUDIO__ ? '' : `<button class="icon-button" id="assets-button" title="文档图片资源" aria-label="文档图片资源">${icons.image}</button>`}
          ${__LITE__ || __STUDIO__ ? '' : '<button class="icon-button" id="creative-button" title="白板、思维导图与图片工具" aria-label="创作工具"><i class="codicon codicon-symbol-color"></i></button>'}
        </div>
        <span class="toolbar-divider" aria-hidden="true"></span>
        <div class="toolbar-group" aria-label="应用">
          <button class="icon-button" id="help-button" title="使用帮助" aria-label="使用帮助">${icons.help}</button>
          <button class="icon-button" id="settings-button" title="设置" aria-label="设置">${icons.settings}</button>
          ${__STUDIO__ ? '<button class="button primary studio-publish-direct" id="studio-shell-publish"><i class="codicon codicon-export"></i><span>发布</span></button>' : ''}
        </div>
      </div>
    </header>
    ${__STUDIO__ ? '<aside class="studio-rail" id="studio-rail" aria-label="Studio 工作区"><div class="studio-rail-main"><button data-studio-nav="home" class="studio-rail-item" title="主页"><i class="codicon codicon-home"></i><span>主页</span></button><button data-studio-nav="document" class="studio-rail-item" title="文档"><i class="codicon codicon-file-text"></i><span>文档</span></button><button data-studio-nav="publish" class="studio-rail-item" title="专业出版"><i class="codicon codicon-export"></i><span>发布</span></button></div><div class="studio-rail-bottom"><button data-studio-nav="settings" class="studio-rail-item" title="设置"><i class="codicon codicon-settings-gear"></i><span>设置</span></button><button data-studio-nav="help" class="studio-rail-item" title="帮助"><i class="codicon codicon-question"></i><span>帮助</span></button></div></aside>' : ''}
    <div class="tab-strip">
      <div class="tab-track">
        <div class="document-tabs" id="document-tabs" role="tablist" aria-label="已打开文档"></div>
        <button class="new-tab" id="new-tab" title="新建标签（Ctrl+N）" aria-label="新建标签">${icons.plus}</button>
      </div>
      <div class="tab-strip-spacer"></div>
      <button class="tab-menu-button" id="tab-menu-button" title="标签页管理" aria-label="标签页管理" aria-expanded="false" aria-controls="tab-menu">${icons.more}</button>
      <div class="tab-menu" id="tab-menu" hidden>
        <div class="tab-menu-heading">已打开文档</div><div class="tab-menu-list" id="tab-menu-list"></div>
        <div class="tab-menu-divider"></div>
        <button data-tab-action="close-current">关闭当前标签</button>
        <button data-tab-action="close-right">关闭右侧标签</button>
        <button data-tab-action="close-all">关闭全部标签</button>
      </div>
    </div>
    <nav class="viewbar">
      <div class="viewbar-left"><button class="text-button" id="project-button">${icons.folder}<span>文件夹</span></button><div class="view-tabs" role="tablist" aria-label="显示方式">
        <button data-mode="split" class="view-tab active" title="分栏模式" aria-label="分栏模式">${icons.split}<span>分栏</span></button>
        <button data-mode="edit" class="view-tab" title="编辑模式" aria-label="编辑模式">${icons.edit}<span>编辑</span></button>
        <button data-mode="preview" class="view-tab" title="阅读模式" aria-label="阅读模式">${icons.preview}<span>阅读</span></button>
        ${__STUDIO__ ? '<button class="view-tab studio-visual-mode" id="studio-visual-button" title="可视化编辑" aria-label="可视化编辑" aria-pressed="false"><i class="codicon codicon-edit"></i><span>创作模式</span></button>' : ''}
      </div></div>
      <div class="viewbar-right">
        <button class="text-button" id="bookmark-button" title="书签管理（Ctrl+Shift+B 快速添加）">${icons.bookmark}<span>书签</span><b class="nav-count" id="bookmark-count" hidden>0</b></button>
        <button class="text-button" id="annotation-button" title="添加批注（Ctrl+Shift+M）">${icons.comment}<span>批注</span><b class="nav-count" id="annotation-count" hidden>0</b></button>
        <button class="text-button" id="history-button" title="历史版本（Ctrl+Shift+H）">${icons.clock}<span>历史</span></button>
        <button class="text-button" id="speech-button" title="朗读设置（Ctrl+Shift+L）">${icons.speaker}<span>朗读</span></button>
        <button class="text-button" id="document-search-button" title="文档搜索（Ctrl+F）">${icons.search}<span>搜索</span></button>
        <button class="text-button" id="outline-button" title="文档目录（Ctrl+Shift+O）">${icons.outline}<span>目录</span></button>
        <button class="text-button primary-quiet" id="fullscreen-button">${icons.fullscreen}<span>全屏阅读</span><kbd>F11</kbd></button>
      </div>
    </nav>
    <main class="workspace">
      ${__STUDIO__?'<nav id="studio-authoring-layout" aria-label="创作排版" hidden><strong>创作排版</strong><div role="group" aria-label="排版方式"><button type="button" id="studio-flow-mode" aria-pressed="true"><i class="codicon codicon-list-flat" aria-hidden="true"></i>流式排版</button><button type="button" id="studio-page-mode" aria-controls="preview" aria-pressed="false"><i class="codicon codicon-layout" aria-hidden="true"></i>页面排版</button></div><div id="studio-page-action-slot" hidden><button type="button" id="studio-page-break-button" title="在插入点添加分页符"><i class="codicon codicon-split-vertical" aria-hidden="true"></i>分页符</button><details id="studio-page-settings"><summary title="页面设置"><i class="codicon codicon-settings-gear" aria-hidden="true"></i>纸张设置</summary><fieldset><legend>页面设置</legend><label>纸张<select id="studio-page-paper"><option>A4</option><option>Letter</option></select></label><label>方向<select id="studio-page-orientation"><option value="portrait">纵向</option><option value="landscape">横向</option></select></label><label>页边距<select id="studio-page-margin"><option value="15">15 毫米</option><option selected value="20">20 毫米</option><option value="25">25 毫米</option><option value="30">30 毫米</option></select></label></fieldset></details></div></nav>':''}
      <div id="file-conflict-banner" class="file-conflict-banner" hidden role="status" aria-live="polite">
        <span id="file-conflict-message"></span>
        ${__STUDIO__?'<button type="button" id="file-conflict-compare" class="button ghost">查看差异</button>':''}
        <button type="button" id="file-conflict-reload" class="button ghost">重新读取磁盘</button>
        <button type="button" id="file-conflict-copy" class="button primary">另存副本</button>
      </div>
      <section class="empty-workspace"><h1>${__STUDIO__ ? '轻阅studio' : __LITE__ ? '轻阅 Lite' : '轻阅'}</h1><p>${__STUDIO__?'简单创作，丰富表达。用 Markdown 制作可阅读、可编辑、可分享的富文档。':'打开文档，安心阅读。也可以将文件拖到这里。'}</p>${__STUDIO__?'<div class="studio-home-art" aria-hidden="true"><svg viewBox="0 0 420 176"><rect x="69" y="18" width="286" height="145" rx="15" fill="#e8efff"/><rect x="88" y="9" width="248" height="145" rx="12" fill="white" stroke="#b9ccf6"/><rect x="88" y="9" width="248" height="26" rx="12" fill="#d8e5ff"/><circle cx="104" cy="22" r="3" fill="#6993ef"/><circle cx="115" cy="22" r="3" fill="#a4bdf3"/><path d="M105 52h91M105 67h73M105 81h82M105 95h62M105 109h80" stroke="#b2c6ec" stroke-width="5" stroke-linecap="round"/><rect x="214" y="48" width="104" height="87" rx="7" fill="#f1f5ff"/><path d="M225 121h83" stroke="#b2c6ec"/><rect x="231" y="88" width="16" height="32" rx="3" fill="#8daef4"/><rect x="256" y="69" width="16" height="51" rx="3" fill="#5e8ceb"/><rect x="281" y="55" width="16" height="65" rx="3" fill="#3267dc"/><rect x="30" y="65" width="58" height="49" rx="11" fill="#fff" stroke="#c9d8fa"/><text x="59" y="95" text-anchor="middle" font-size="20" font-weight="700" fill="#3267dc">M↓</text><rect x="337" y="66" width="55" height="49" rx="11" fill="#fff" stroke="#c9d8fa"/><path d="M364 82v8m-13 7v-7h26v7" stroke="#3267dc" stroke-width="2" fill="none"/><rect x="357" y="74" width="14" height="9" rx="3" fill="#8daef4"/><rect x="345" y="97" width="14" height="8" rx="2" fill="#8daef4"/><rect x="369" y="97" width="14" height="8" rx="2" fill="#8daef4"/></svg></div>':''}<div><button class="button ${__STUDIO__?'ghost':'primary'}" id="empty-open">打开文件</button><button class="button ${__STUDIO__?'primary':'ghost'}" id="empty-new">${__STUDIO__?'开始创作':'新建 Markdown'}</button><button class="button ghost" id="empty-recover">恢复上次标签</button></div>${__STUDIO__?'<p class="studio-hint">新建文档后，可插入数据图表、白板、导图，并专业出版。</p>':''}</section>
      <aside class="project-panel" id="project-panel" aria-hidden="true">
        <div class="project-header"><strong id="project-name">文件夹</strong><button id="project-close">${icons.close}</button></div>
        <button class="open-folder-button" id="open-folder-button">${icons.folder} 打开文件夹</button>
        <div class="project-search"><input id="project-query" placeholder="搜索文件名或内容"><label><input id="project-case" type="checkbox"> 区分大小写 · ${__LITE__ ? '文本内容检索' : '支持文本 / Word / Excel'}</label><button id="project-search-button">搜索</button></div>
        <div class="project-replace"><input id="project-replacement" placeholder="替换为"><button id="project-replace-button">批量替换</button></div>
        <div class="project-results" id="project-results"></div>
        <div class="file-tree" id="file-tree"></div>
      </aside>
      <aside class="outline-panel" id="outline-panel" aria-hidden="true">
        <div class="outline-header"><div class="outline-title">文档目录</div><button class="outline-close" id="outline-close" aria-label="关闭目录">${icons.close}</button></div>
        <nav id="outline-list"></nav>
      </aside>
      <div class="outline-resizer" id="outline-resizer" role="separator" aria-label="调整目录宽度" aria-orientation="vertical" aria-valuemin="180" aria-valuemax="520" tabindex="0" title="左右拖动调整目录宽度"></div>
      <section class="editor-pane" aria-label="文件编辑器"><div id="editor"></div></section>
      <div class="splitter" id="splitter" role="separator" aria-orientation="vertical"></div>
      <section class="preview-pane" aria-label="Markdown 预览">
        ${__STUDIO__ ? '<div class="studio-visual-bar" id="studio-visual-bar" hidden><span class="studio-edit-hint">点击内容直接编辑</span><button type="button" id="studio-shell-properties" aria-pressed="true">属性</button><button type="button" id="studio-visual-add-heading">＋ 标题</button><button type="button" id="studio-visual-add-paragraph">＋ 正文</button><button type="button" id="studio-visual-undo" title="撤销">撤销</button><button type="button" id="studio-visual-redo" title="重做">重做</button><div id="studio-inline-actions" hidden></div></div>' : ''}
        <div class="preview-scroll" id="preview-scroll"><article class="markdown-body" id="preview"></article></div>
      </section>
      ${__STUDIO__?'<aside id="studio-inspector" class="studio-inspector" aria-label="内容属性" hidden><header><div><i class="codicon codicon-settings"></i> <strong>块属性</strong></div><button type="button" id="studio-inspector-close" aria-label="收起属性" title="收起属性">×</button></header><div class="studio-inspector-inner"><p class="studio-inspector-eyebrow">当前内容</p><h3 id="studio-inspector-kind">文档</h3><p id="studio-inspector-summary">点击正文直接编辑；选择图表或导图可修改当前组件。</p><button class="button primary" id="studio-inspector-component" hidden>编辑当前组件</button><button class="button ghost" id="studio-inspector-source" hidden>在源码中定位</button><div class="studio-inspector-divider"></div><p class="studio-inspector-note">保留标准 Markdown 源码，排版样式可在出版时统一设置。</p></div></aside>':''}
      <section class="office-pane" id="office-pane" aria-label="Office 轻量编辑器">
        <div class="office-notice" id="office-notice"></div>
        <div class="sheet-tabs" id="sheet-tabs"></div>
        <div class="office-scroll" id="office-scroll">
          <article class="word-editor" id="word-editor" contenteditable="true" spellcheck="true"></article>
          <div class="excel-editor" id="excel-editor"></div>
        </div>
      </section>
      <div class="document-find" id="document-find" role="search" aria-label="当前文档搜索" hidden>
        <input id="document-find-input" type="search" maxlength="512" placeholder="搜索当前文档" aria-label="搜索关键词" autocomplete="off" spellcheck="false">
        <select id="document-find-scope" aria-label="定位范围" hidden><option value="rendered">阅读</option><option value="source">源码</option></select>
        <button id="document-find-case" type="button" aria-pressed="false" title="区分大小写">Aa</button>
        <span id="document-find-count" role="status" aria-live="polite">0 / 0</span>
        <button id="document-find-previous" type="button" title="上一处（Shift+Enter / Shift+F3）" aria-label="上一处">↑</button>
        <button id="document-find-next" type="button" title="下一处（Enter / F3）" aria-label="下一处">↓</button>
        <button id="document-find-close" type="button" title="关闭搜索（Esc）" aria-label="关闭搜索">×</button>
      </div>
      <div class="reading-controls" id="reading-controls" aria-label="阅读缩放">
        <button id="zoom-out" title="缩小（Ctrl+-）">−</button><span id="zoom-label">100%</span><button id="zoom-in" title="放大（Ctrl++）">＋</button>
      </div>
      <div class="reading-progress"><span id="reading-progress-bar"></span></div>
      <div class="file-drop-overlay" id="file-drop-overlay" aria-hidden="true">
        <div class="file-drop-card"><i class="codicon codicon-cloud-upload"></i><strong>松开即可打开文件</strong><span>拖到 Markdown 编辑区可插入图片、音频或附件</span></div>
      </div>
      <button class="exit-fullscreen" id="exit-fullscreen">${icons.close}<span>退出全屏</span><kbd>Esc</kbd></button>
    </main>
    <footer class="statusbar">
      <div class="status-left"><span class="saved-state" id="saved-state">${icons.check} 已保存</span><button id="reveal-button" class="status-button" hidden>在文件夹中显示</button></div>
      <div class="status-right"><span id="cursor-status">第 1 行，第 1 列</span><span id="document-stats">0 字</span><span id="encoding-status">UTF-8</span><span id="language-status">Markdown</span></div>
    </footer>
    <div class="toast-region" id="toast-region" aria-live="polite"></div>
  <div class="modal-backdrop" id="confirm-modal" hidden>
    <section class="modal confirm-card" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
      <div class="modal-symbol warning">!</div><h2 id="confirm-title">保存更改？</h2><p id="confirm-message"></p>
      <div class="modal-actions"><button class="button ghost" data-choice="cancel">取消</button><button class="button danger-quiet" data-choice="discard">放弃更改</button><button class="button primary" data-choice="save">保存</button></div>
    </section>
  </div>
  <div class="modal-backdrop" id="settings-modal" hidden>
    <section class="modal settings-card${__STUDIO__?' studio-settings-card':''}" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <header class="settings-heading">
        <div class="modal-symbol brand-symbol">${__STUDIO__?studioBookLogo:icons.logo}</div>
        <div class="settings-heading-copy"><h2 id="settings-title">${__STUDIO__?'Studio 设置与偏好':'轻阅设置'}</h2><p>${__STUDIO__?'阅读与创作偏好':'管理阅读偏好、文件关联、启动与快捷键。'}</p></div>
        <div class="settings-header-actions">
          <button class="icon-button settings-update-toggle" id="settings-update-toggle" aria-label="软件更新" aria-expanded="false" aria-controls="settings-update-popover" title="软件更新">${icons.update}<span class="update-indicator" id="update-indicator" hidden></span></button>
          <button class="icon-button settings-close-button" id="settings-close" aria-label="关闭设置" title="关闭设置">${icons.close}</button>
        </div>
        <div class="settings-update-popover" id="settings-update-popover" hidden>
          <h3>软件更新</h3><p id="update-description" role="status" aria-live="polite">正在读取更新方式…</p>
          <div class="update-progress" id="update-progress" hidden><span></span></div>
          <div class="settings-update-actions"><button class="button primary" id="update-button">查看新版本</button></div>
        </div>
      </header>
      ${__STUDIO__?`<nav class="studio-settings-nav" aria-label="设置分类"><span class="studio-settings-nav-caption" aria-hidden="true">分类</span><button type="button" id="settings-general-tab" aria-pressed="true" aria-controls="settings-general-pane"><i class="codicon codicon-settings-gear" aria-hidden="true"></i><span>通用</span></button><button type="button" id="settings-ai-tab" aria-pressed="false" aria-controls="settings-ai-pane"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4.5" y="7" width="15" height="12" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 4v3M2.7 11v4m18.6-4v4M9 15.5h6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><circle cx="9" cy="11.8" r="1" fill="currentColor"/><circle cx="15" cy="11.8" r="1" fill="currentColor"/></svg><span>AI 创作</span></button></nav>`:''}
      <div class="settings-scroll" id="settings-scroll">
        ${__STUDIO__?`<div id="settings-general-pane" class="studio-settings-page"><div class="studio-settings-intro"><h3>通用</h3><p>按你的习惯调整阅读、打开文档和窗口行为。</p></div><div class="studio-settings-sections">`:''}
        ${__STUDIO__?'':settingsAssociation}
        <section class="settings-section" aria-labelledby="appearance-title">
          <div class="settings-section-header"><span class="settings-section-icon">${icons.book}</span><div class="settings-section-copy"><h3 id="appearance-title">阅读偏好</h3><p>调整阅读显示效果，让内容更易读。</p></div></div>
          <div class="appearance-settings">
            <label for="theme-select"><span>阅读主题</span><select id="theme-select"><option value="system">跟随系统</option><option value="light">明亮</option><option value="dark">深色</option><option value="eye">护眼</option><option value="paper">纸张</option></select></label>
            <label for="font-size-range"><span>字号 <output id="font-size-value">15px</output></span><input id="font-size-range" type="range" min="13" max="22" value="15"></label>
            <label for="line-width-range"><span>行宽 <output id="line-width-value">820px</output></span><input id="line-width-range" type="range" min="640" max="1100" step="20" value="820"></label>
          </div>
        </section>
        <section class="settings-section" aria-labelledby="startup-title">
          <div class="settings-section-header"><span class="settings-section-icon">${icons.play}</span><div class="settings-section-copy"><h3 id="startup-title">启动与打开</h3><p>配置应用启动行为与文档恢复方式。</p></div></div>
          <div class="startup-settings">
            <label class="settings-field"><span>Markdown 默认模式</span><select id="default-view-select"><option value="preview">阅读</option><option value="edit">编辑</option><option value="split">分栏</option></select></label>
            <label class="settings-field"><span>启动时</span><select id="startup-mode-select"><option value="restore">恢复上次状态（推荐）</option><option value="empty">全新打开（无文件）</option><option value="blank">新建空白 Markdown</option></select></label>
            <label class="checkbox-setting"><input type="checkbox" id="remember-folder-check"><span>记住上次文件夹及打开 / 关闭状态</span></label>
            <p class="startup-hint">恢复标签、阅读位置、分栏及侧栏状态；双击时优先打开指定文件。</p>
            <div class="startup-actions"><button class="button primary" id="save-startup-settings">保存设置</button><button class="button ghost" id="restore-previous-session">恢复上次标签</button><button class="button ghost" id="clear-project">关闭并忘记文件夹</button></div>
          </div>
        </section>
        ${__STUDIO__?traySettingsMarkup:''}
        ${settingsShortcuts}
        ${__STUDIO__?settingsAssociation:''}
        ${__STUDIO__?`</div></div><div id="settings-ai-pane" class="studio-settings-page studio-ai-settings-page" hidden>
          <div class="studio-settings-intro"><h3>AI 创作</h3><p>管理模型连接、凭据和网络路径。</p></div>
          <section class="settings-section studio-ai-settings-section" aria-labelledby="settings-ai-title">
            <h3 id="settings-ai-title" class="studio-settings-sr">模型连接</h3>
            <div id="settings-ai-mount"></div>
          </section></div>`:''}
      </div>
    </section>
  </div>
  <div class="modal-backdrop" id="utility-modal" hidden>
    <section class="modal utility-card" role="dialog" aria-modal="true" aria-labelledby="utility-title"><button class="modal-close" id="utility-close" aria-label="关闭窗口" title="关闭窗口">${icons.close}</button><h2 id="utility-title" tabindex="-1"></h2><div id="utility-content"></div></section>
  </div>
  </div>
`;

const appShell = document.querySelector<HTMLElement>('.app-shell')!;
const filenameEl = document.querySelector<HTMLElement>('#filename')!;
const dirtyDot = document.querySelector<HTMLElement>('#dirty-dot')!;
const savedState = document.querySelector<HTMLElement>('#saved-state')!;
const cursorStatus = document.querySelector<HTMLElement>('#cursor-status')!;
const documentStats = document.querySelector<HTMLElement>('#document-stats')!;
const encodingStatus = document.querySelector<HTMLElement>('#encoding-status')!;
const languageStatus = document.querySelector<HTMLElement>('#language-status')!;
const preview = document.querySelector<HTMLElement>('#preview')!;
const previewScroll = document.querySelector<HTMLElement>('#preview-scroll')!;
const outlinePanel = document.querySelector<HTMLElement>('#outline-panel')!;
const outlineList = document.querySelector<HTMLElement>('#outline-list')!;
const outlineResizer = document.querySelector<HTMLElement>('#outline-resizer')!;
const splitter = document.querySelector<HTMLElement>('#splitter')!;
const revealButton = document.querySelector<HTMLButtonElement>('#reveal-button')!;
const formatButton = document.querySelector<HTMLButtonElement>('#format-button')!;
const confirmModal = document.querySelector<HTMLElement>('#confirm-modal')!;
const settingsModal = document.querySelector<HTMLElement>('#settings-modal')!;
if(__STUDIO__)void mountStudioTraySettings(settingsModal.querySelector<HTMLElement>('#studio-tray-settings')!);
const officeNotice = document.querySelector<HTMLElement>('#office-notice')!;
const officeScroll = document.querySelector<HTMLElement>('#office-scroll')!;
const wordEditor = document.querySelector<HTMLElement>('#word-editor')!;
const excelEditor = document.querySelector<HTMLElement>('#excel-editor')!;
const sheetTabs = document.querySelector<HTMLElement>('#sheet-tabs')!;
const zoomLabel = document.querySelector<HTMLElement>('#zoom-label')!;
const documentTabs = document.querySelector<HTMLElement>('#document-tabs')!;
const tabMenu = document.querySelector<HTMLElement>('#tab-menu')!;
const workspaceElement = document.querySelector<HTMLElement>('.workspace')!;
const fileDropOverlay = document.querySelector<HTMLElement>('#file-drop-overlay')!;
const projectPanel = document.querySelector<HTMLElement>('#project-panel')!;
const fileTree = document.querySelector<HTMLElement>('#file-tree')!;
const projectResults = document.querySelector<HTMLElement>('#project-results')!;
const utilityModal = document.querySelector<HTMLElement>('#utility-modal')!;
const utilityTitle = document.querySelector<HTMLElement>('#utility-title')!;
const utilityContent = document.querySelector<HTMLElement>('#utility-content')!;
let restoreUtilityFocus:{element:HTMLElement|null;tabId:string|null}|null=null;
let menuUtilityOpener:HTMLElement|null=null;
const readingProgressBar = document.querySelector<HTMLElement>('#reading-progress-bar')!;
const systemThemeQuery = window.matchMedia('(prefers-color-scheme: dark)');

const welcomeMarkdown = `# 欢迎使用轻阅

轻阅是一款完全本地、离线优先的 Markdown 与代码文件阅读编辑器。

> 左侧安心书写，右侧即时呈现。你的文件始终留在自己的电脑上。

## 快速开始

- 按 **Ctrl + O** 打开 Markdown、JSON、代码或普通文本文件
- 按 **Ctrl + S** 保存，按 **Shift + Alt + F** 格式化 JSON
- 点击右上角 **全屏阅读**，获得干净、沉浸的阅读体验
- 在设置中注册文件关联，以后可以从资源管理器直接打开

## 渲染能力

| 内容 | 支持情况 |
| --- | --- |
| 标题、列表、引用、表格 | 完整支持 |
| 任务清单与脚注 | 完整支持 |
| 代码高亮 | 自动识别主流语言 |
| 数学公式 | 支持行内与块级公式 |

- [x] 清爽的飞书风格阅读排版
- [x] 编辑、分栏、阅读三种布局
- [x] 本地图片与相对链接

公式示例：$E = mc^2$

\`\`\`javascript
const message = 'Hello, QingYue';
console.log(message);
\`\`\`

---

现在，打开一个文件开始吧。
`;

let currentPath: string | null = null;
let currentName = '欢迎使用轻阅.md';
let currentEncoding = 'utf8';
let currentView: ViewMode = 'split';
let viewBeforeFullscreen: ViewMode = 'split';
let dirty = false;
let loadingContent = false;
let markdownDocument = true;
let currentDocumentKind: DocumentKind = 'text';
let officeCopyRequired = false;
let excelSheets: ExcelSheetData[] = [];
let activeSheetIndex = 0;
let excelChanges = new Map<string, ExcelChange>();
let previewZoom = Math.min(2.5, Math.max(.6, Number(localStorage.getItem('qingyue-preview-zoom')) || 1));
let officeZoom = Math.min(2.5, Math.max(.6, Number(localStorage.getItem('qingyue-office-zoom')) || 1));
const OUTLINE_WIDTH_MIN = 180;
const OUTLINE_WIDTH_MAX = 520;
let outlineWidthPreference = Math.min(OUTLINE_WIDTH_MAX, Math.max(OUTLINE_WIDTH_MIN, Number(localStorage.getItem('qingyue-outline-width')) || 240));
let editorRatio = Math.min(.72, Math.max(.28, Number(localStorage.getItem('qingyue-editor-ratio')) || .5));
let tabs: TabState[] = [];
let activeTabId = '';
let startupSettings: StartupSettings = readStartupSettings(localStorage);
let projectRoot: string | null = null;
let projectTreeLoaded=false,projectLoadGeneration=0;
let sessionTimer = 0;
let historyTimer = 0;
let restoringSession = true;
let mermaidPromise: Promise<typeof import('mermaid')> | null = null;
let mermaidTask: Promise<void> = Promise.resolve();
let markdownGeneration=0;
let previewScrollIntent=0;
const readingAnchors=new WeakMap<TabState,{line:number;offset:number;version:number}>();
const authoringByTab=new WeakMap<TabState,'flow'|'page'>();
let previewStale=false;
let studioVisualEnabled=false;
let pageCanvasTab:TabState|null=null;
let pageCanvasController:ReturnType<typeof import('./studio/document-pagination').mountDocumentPagination>|null=null;
let pageStats={count:1,overflow:false};
let studioPagePreferences:PagePreferences={paper:'A4',orientation:'portrait',marginMm:20};
if(pagePlan)try{studioPagePreferences=pagePlan.pagePreferences(JSON.parse(localStorage.getItem('qingyue-page-preferences')??'null'));}catch{}
let studioVisualController:import('./studio/visual-editor').VisualController|null=null;
let pendingStudioFocus:{tab:TabState;key:string;offset?:number}|null=null;
type SpeechQueueItem = { text: string; element?: HTMLElement; line?: number };
let speechQueue: SpeechQueueItem[] = [];
let speechIndex = 0;
let speechCurrentIndex = -1;
let speechSelectedIndex = 0;
let speechPaused = false;
let speechActiveElement: HTMLElement | null = null;
let annotationDecorations: monaco.editor.IEditorDecorationsCollection | null = null;
let markerDecorationTab: TabState | undefined;
let studioReviewAnchor:{model:monaco.editor.ITextModel;tracking:monaco.editor.IEditorDecorationsCollection}|null=null;
let renderTimer = 0;
let confirmResolver: ((choice: DestructiveChoice) => void) | null = null;
let activeUtilityCleanup: (() => void) | null = null;
let activeStudioExit:(()=>('clean'|'dirty'|'busy'))|null=null;
let lastUpdateState: UpdateState | null = null;
let lastAppInfo: Awaited<ReturnType<typeof window.qingyue.getAppInfo>> | null = null;

type ShortcutCommand = { id: string; label: string; defaultShortcut: string };
const shortcutCommands: ShortcutCommand[] = [
  { id: 'open', label: '打开文件', defaultShortcut: 'Ctrl+KeyO' },
  { id: 'save', label: '保存', defaultShortcut: 'Ctrl+KeyS' },
  { id: 'saveAs', label: '另存为', defaultShortcut: 'Ctrl+Shift+KeyS' },
  { id: 'new', label: '新建文件', defaultShortcut: 'Ctrl+KeyN' },
  { id: 'bookmark', label: '添加/移除书签', defaultShortcut: 'Ctrl+Shift+KeyB' },
  { id: 'annotation', label: '快速批注', defaultShortcut: 'Ctrl+Shift+KeyM' },
  { id: 'diff', label: '文件对比', defaultShortcut: 'Ctrl+Shift+KeyD' },
  { id: 'export', label: '导出', defaultShortcut: 'Ctrl+Shift+KeyE' },
  { id: 'speech', label: '朗读设置', defaultShortcut: 'Ctrl+Shift+KeyL' },
  { id: 'history', label: '历史版本', defaultShortcut: 'Ctrl+Shift+KeyH' },
  { id: 'outline', label: '显示/隐藏目录', defaultShortcut: 'Ctrl+Shift+KeyO' },
  { id: 'projectSearch', label: '文件夹搜索', defaultShortcut: 'Ctrl+Shift+KeyF' },
  { id: 'viewEdit', label: '编辑模式', defaultShortcut: 'Ctrl+Digit1' },
  { id: 'viewSplit', label: '分栏模式', defaultShortcut: 'Ctrl+Digit2' },
  { id: 'viewPreview', label: '阅读模式', defaultShortcut: 'Ctrl+Digit3' },
  { id: 'closeTab', label: '关闭当前标签', defaultShortcut: 'Ctrl+KeyW' },
  { id: 'nextTab', label: '下一个标签', defaultShortcut: 'Ctrl+Tab' },
  { id: 'previousTab', label: '上一个标签', defaultShortcut: 'Ctrl+Shift+Tab' },
  { id: 'format', label: '格式化文档', defaultShortcut: 'Alt+Shift+KeyF' },
  { id: 'fullscreen', label: '全屏阅读', defaultShortcut: 'F11' },
  { id: 'help', label: '使用帮助', defaultShortcut: 'F1' },
].filter((item) => !__LITE__ || !['diff', 'format'].includes(item.id));

function shortcutOverrides(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem('qingyue-shortcuts') || '{}') as Record<string, string>; }
  catch { return {}; }
}

function shortcutFor(id: string) {
  const definition = shortcutCommands.find((item) => item.id === id);
  return shortcutOverrides()[id] ?? definition?.defaultShortcut ?? '';
}

function shortcutSignature(event: KeyboardEvent) {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return '';
  const parts: string[] = [];
  if (event.ctrlKey || event.metaKey) parts.push('Ctrl');
  if (event.altKey) parts.push('Alt');
  if (event.shiftKey) parts.push('Shift');
  parts.push(event.code || event.key);
  return parts.join('+');
}

function shortcutDisplay(shortcut: string) {
  return shortcut.replace(/Key([A-Z])/g, '$1').replace(/Digit([0-9])/g, '$1').replace('ArrowLeft', '←').replace('ArrowRight', '→').replace('ArrowUp', '↑').replace('ArrowDown', '↓');
}

const welcomeModel = monaco.editor.createModel('', 'markdown', monaco.Uri.parse('qingyue:///welcome.md'));
const editor = monaco.editor.create(document.querySelector<HTMLElement>('#editor')!, {
  model: welcomeModel,
  theme: 'vs',
  automaticLayout: true,
  fontFamily: "'Cascadia Code', 'JetBrains Mono', Consolas, 'Microsoft YaHei UI', monospace",
  fontSize: 14,
  lineHeight: 23,
  minimap: { enabled: false },
  wordWrap: 'on',
  wrappingIndent: 'same',
  scrollBeyondLastLine: false,
  smoothScrolling: true,
  cursorSmoothCaretAnimation: 'on',
  padding: { top: 22, bottom: 28 },
  lineNumbersMinChars: __STUDIO__?3:4,
  glyphMargin: true,
  renderLineHighlight: 'line',
  folding: true,
  bracketPairColorization: { enabled: true },
  guides: { bracketPairs: true, indentation: false },
  overviewRulerLanes: 0,
  hideCursorInOverviewRuler: true,
  scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 },
  unicodeHighlight: { ambiguousCharacters: false },
});

monaco.editor.defineTheme('qingyue-light', {
  base: 'vs', inherit: true,
  rules: [
    { token: 'keyword', foreground: '7C3AED' },
    { token: 'string', foreground: '16865C' },
    { token: 'number', foreground: 'D26A00' },
    { token: 'comment', foreground: '8A9099', fontStyle: 'italic' },
  ],
  colors: {
    'editor.background': '#FFFFFF',
    'editor.foreground': '#252A34',
    'editorLineNumber.foreground': '#B0B5BD',
    'editorLineNumber.activeForeground': '#646A73',
    'editor.lineHighlightBackground': '#F7F8FA',
    'editor.selectionBackground': '#DCE8FF',
    'editorCursor.foreground': '#3370FF',
    'editorIndentGuide.background1': '#EBEDF0',
  },
});
monaco.editor.setTheme('qingyue-light');

monaco.editor.defineTheme('qingyue-dark', {
  base: 'vs-dark', inherit: true,
  rules: [{ token: 'comment', foreground: '8F9AA8', fontStyle: 'italic' }, { token: 'string', foreground: '8BD5A7' }],
  colors: { 'editor.background': '#20242B', 'editor.lineHighlightBackground': '#292E36', 'editorCursor.foreground': '#78A2FF' },
});

monaco.editor.defineTheme('qingyue-eye', {
  base: 'vs', inherit: true,
  rules: [{ token: 'comment', foreground: '78836E', fontStyle: 'italic' }, { token: 'string', foreground: '24705A' }, { token: 'keyword', foreground: '5D55A5' }],
  colors: { 'editor.background': '#F4F8E8', 'editor.foreground': '#2C382D', 'editor.lineHighlightBackground': '#EAF0DB', 'editor.selectionBackground': '#D5E4C8', 'editorCursor.foreground': '#3D7B60', 'editorLineNumber.foreground': '#A1AA94' },
});

monaco.editor.defineTheme('qingyue-paper', {
  base: 'vs', inherit: true,
  rules: [{ token: 'comment', foreground: '948673', fontStyle: 'italic' }, { token: 'string', foreground: '2C705D' }, { token: 'keyword', foreground: '7653A6' }],
  colors: { 'editor.background': '#F7F0DF', 'editor.foreground': '#40372D', 'editor.lineHighlightBackground': '#EFE6D3', 'editor.selectionBackground': '#E4D8BE', 'editorCursor.foreground': '#9B6137', 'editorLineNumber.foreground': '#AA9D88' },
});

type FindScope='source'|'rendered';
const findPanel=document.querySelector<HTMLElement>('#document-find')!;
const findWorkspace=findPanel.parentElement!,findAnchor=findPanel.nextElementSibling!;
const findInput=document.querySelector<HTMLInputElement>('#document-find-input')!;
const findScopeSelect=document.querySelector<HTMLSelectElement>('#document-find-scope')!;
const findCount=document.querySelector<HTMLElement>('#document-find-count')!;
const findCase=document.querySelector<HTMLButtonElement>('#document-find-case')!;
const findPrev=document.querySelector<HTMLButtonElement>('#document-find-previous')!;
const findNext=document.querySelector<HTMLButtonElement>('#document-find-next')!;
const findButton=document.querySelector<HTMLButtonElement>('#document-search-button')!;
let findScope:FindScope='rendered', findMatchCase=false, findIndex=-1, findTimer=0;
let sourceFindMatches:SearchMatch[]=[], renderedFindMatches:RangeHit[]=[];
let sourceTruncated=false,renderedTruncated=false;
let searchDecorations:monaco.editor.IEditorDecorationsCollection|null=null;
let activeSearchDecoration:monaco.editor.IEditorDecorationsCollection|null=null;
let paintedSourceMatches:SearchMatch[]|null=null;
let pendingFindReset=false,pendingFindJump=false;
type LiteSearchAdapter={getSearchText():string;setSearchMatches(matches:SearchMatch[],active:number):void;revealSearchMatch(match:SearchMatch):void};
const liteSearch=()=>editor as unknown as LiteSearchAdapter;
function hasSourceFind(){return currentDocumentKind==='text'&&currentView!=='preview'&&Boolean(activeTab()?.model);}
function hasRenderedFind(){return currentDocumentKind!=='text'||(markdownDocument&&currentView!=='edit');}
function findLength(){return findScope==='source'?sourceFindMatches.length:renderedFindMatches.length;}
function syncFindScope(){
  const split=hasSourceFind()&&hasRenderedFind();
  findScopeSelect.hidden=!split;
  if(!hasSourceFind())findScope='rendered';
  else if(!hasRenderedFind())findScope='source';
  findScopeSelect.value=findScope;
}
function clearSourceFind(){
  searchDecorations?.clear();searchDecorations=null;
  activeSearchDecoration?.clear();activeSearchDecoration=null;paintedSourceMatches=null;
  if(__LITE__)liteSearch().setSearchMatches([],-1);
}
function paintSourceFind(){
  const active=findScope==='source'?findIndex:-1;
  if(__LITE__){liteSearch().setSearchMatches(sourceFindMatches,active);return;}
  const model=editor.getModel();
  if(!model||!sourceFindMatches.length){clearSourceFind();return;}
  const rangeOf=(hit:SearchMatch)=>{
    const a=model.getPositionAt(hit.start),b=model.getPositionAt(hit.end);
    return new monaco.Range(a.lineNumber,a.column,b.lineNumber,b.column);
  };
  if(paintedSourceMatches!==sourceFindMatches){
    searchDecorations?.clear();
    searchDecorations=editor.createDecorationsCollection(sourceFindMatches.map(hit=>({range:rangeOf(hit),options:{inlineClassName:'qy-editor-find-match'}})));
    paintedSourceMatches=sourceFindMatches;
  }
  activeSearchDecoration?.clear();activeSearchDecoration=null;
  if(active>=0&&sourceFindMatches[active])activeSearchDecoration=editor.createDecorationsCollection([{range:rangeOf(sourceFindMatches[active]),options:{inlineClassName:'qy-editor-find-current',zIndex:10}}]);
}
function paintFind(){
  paintSourceFind();
  paintRenderedHighlights(renderedFindMatches,findScope==='rendered'?findIndex:-1);
  const total=findLength(),truncated=findScope==='source'?sourceTruncated:renderedTruncated;
  findCount.textContent=findInput.value?(total?String(findIndex+1)+' / '+total+(truncated?'+':''):'无匹配'):'0 / 0';
  findCount.classList.toggle('no-match',Boolean(findInput.value&&!total));
  findPrev.disabled=findNext.disabled=!total;
}
function revealFind(){
  if(findScope==='source'){
    const hit=sourceFindMatches[findIndex],model=editor.getModel();if(!hit||!model)return;
    if(__LITE__)liteSearch().revealSearchMatch(hit);
    else{
      const a=model.getPositionAt(hit.start),b=model.getPositionAt(hit.end);
      editor.revealRangeInCenter(new monaco.Range(a.lineNumber,a.column,b.lineNumber,b.column),monaco.editor.ScrollType.Immediate);
    }
  }else{
    const hit=renderedFindMatches[findIndex];
    if(hit)revealRenderedHit(hit,currentDocumentKind==='text'?previewScroll:officeScroll);
  }
}
function refreshDocumentFind(reset=false,jump=false,preferredLine?:number,preferredColumn=1){
  window.clearTimeout(findTimer);findTimer=0;pendingFindReset=false;pendingFindJump=false;
  if(findPanel.hidden)return;
  syncFindScope();
  const query=findInput.value;
  const source=hasSourceFind()?findLiteral(__LITE__?liteSearch().getSearchText():editor.getValue(),query,findMatchCase):{matches:[],truncated:false};
  const root=currentDocumentKind==='docx'?wordEditor:currentDocumentKind==='xlsx'?excelEditor:preview;
  const rendered=hasRenderedFind()?findRendered(root,query,findMatchCase):{matches:[],truncated:false};
  sourceFindMatches=source.matches;sourceTruncated=source.truncated;renderedFindMatches=rendered.matches;renderedTruncated=rendered.truncated;
  const total=findLength();
  if(!total)findIndex=-1;
  else if(preferredLine!==undefined){
    if(findScope==='source'){
      const model=editor.getModel()!;
      // The Lite adapter works with textarea offsets; line/column can be resolved without Monaco.
      const body=__LITE__?liteSearch().getSearchText():editor.getValue();
      const lines=body.split(/\r?\n/);
      let offset=0;for(let i=0;i<Math.min(preferredLine-1,lines.length);i++)offset+=lines[i].length+1;
      offset+=Math.max(0,preferredColumn-1);
      if(!__LITE__)offset=model.getOffsetAt({lineNumber:Math.max(1,Math.min(preferredLine,model.getLineCount())),column:Math.max(1,preferredColumn)});
      const at=sourceFindMatches.findIndex(hit=>hit.end>offset);findIndex=at<0?0:at;
    }else{
      let best=Infinity;findIndex=0;
      renderedFindMatches.forEach((hit,index)=>{if(hit.line===null)return;const d=Math.abs(hit.line-preferredLine);if(d<best){best=d;findIndex=index;}});
      const exact=renderedFindMatches.map((hit,index)=>({hit,index})).filter(item=>item.hit.line===preferredLine);
      if(exact.length>1&&currentDocumentKind==='text'){
        const line=editor.getModel()?.getLineContent(preferredLine)||'';
        const offsets=findLiteral(line,query,findMatchCase).matches;
        const ordinal=offsets.findIndex(hit=>hit.end>=preferredColumn);
        if(ordinal>=0&&ordinal<exact.length)findIndex=exact[ordinal].index;
      }
    }
  }else if(reset||findIndex<0)findIndex=0;
  else findIndex=Math.min(findIndex,total-1);
  paintFind();
  if(jump&&findIndex>=0)revealFind();
}
function scheduleDocumentFind(reset=false,jump=false){
  if(findPanel.hidden)return;
  pendingFindReset ||= reset;pendingFindJump ||= jump;
  window.clearTimeout(findTimer);
  findTimer=window.setTimeout(()=>refreshDocumentFind(pendingFindReset,pendingFindJump),90);
}
function moveDocumentFind(direction:number){
  if(findPanel.hidden)return;
  if(findTimer){
    const reset=pendingFindReset;
    refreshDocumentFind(reset,pendingFindJump);
    if(reset)return;
  }
  findIndex=wrapMatch(findIndex,direction,findLength());paintFind();revealFind();
}
function closeDocumentFind(restoreFocus=false){
  window.clearTimeout(findTimer);findTimer=0;pendingFindReset=false;pendingFindJump=false;
  findPanel.hidden=true;findButton.classList.remove('active');findButton.setAttribute('aria-expanded','false');
  appShell.classList.remove('document-find-open');
  clearSourceFind();clearRenderedHighlights();
  sourceFindMatches=[];renderedFindMatches=[];findIndex=-1;
  if(restoreFocus){
    if(currentDocumentKind==='text'&&(currentView==='edit'||currentView==='split'&&findScope==='source'))editor.focus();
    else (currentDocumentKind==='text'?previewScroll:officeScroll).focus({preventScroll:true});
  }
}
function placeDocumentFind(){
  if(!__STUDIO__)return;
  const visual=studioVisualEnabled&&!appShell.classList.contains('fullscreen-reading');
  const spot=visual?previewScroll:findAnchor;
  if(findPanel.parentElement===spot.parentElement)return;
  const focused=document.activeElement instanceof HTMLElement&&findPanel.contains(document.activeElement)?document.activeElement:undefined;
  if(visual)spot.before(findPanel);
  else findWorkspace.insertBefore(findPanel,findAnchor);
  focused?.focus({preventScroll:true});
}
function openDocumentFind(query?:string,preferredLine?:number,preferredColumn=1,matchCase?:boolean){
  if(!activeTab())return;
  const wasHidden=findPanel.hidden;
  if(wasHidden){
    const fromEditor=document.activeElement?.closest('.editor-pane');
    findScope=hasSourceFind()&&(!hasRenderedFind()||fromEditor)?'source':'rendered';
  }
  if(query!==undefined)findInput.value=query.slice(0,512);
  if(matchCase!==undefined){findMatchCase=matchCase;findCase.setAttribute('aria-pressed',String(matchCase));}
  placeDocumentFind();
  findPanel.hidden=false;findButton.classList.add('active');findButton.setAttribute('aria-expanded','true');
  appShell.classList.add('document-find-open');syncFindScope();
  refreshDocumentFind(wasHidden||query!==undefined,wasHidden||query!==undefined,preferredLine,preferredColumn);
  findInput.focus();findInput.select();
}
findButton.setAttribute('aria-expanded','false');
findButton.setAttribute('aria-controls','document-find');
previewScroll.tabIndex=-1;officeScroll.tabIndex=-1;
findButton.addEventListener('click',()=>{
  if(__STUDIO__&&!findPanel.hidden){closeDocumentFind();findButton.focus({preventScroll:true});}
  else openDocumentFind();
});
findInput.addEventListener('input',()=>scheduleDocumentFind(true,true));
findScopeSelect.addEventListener('change',()=>{findScope=findScopeSelect.value as FindScope;refreshDocumentFind(true,true);findInput.focus();});
findCase.addEventListener('click',()=>{findMatchCase=!findMatchCase;findCase.setAttribute('aria-pressed',String(findMatchCase));refreshDocumentFind(true,true);findInput.focus();});
findPrev.addEventListener('click',()=>{moveDocumentFind(-1);findInput.focus();});
findNext.addEventListener('click',()=>{moveDocumentFind(1);findInput.focus();});
document.querySelector('#document-find-close')!.addEventListener('click',()=>closeDocumentFind(true));
// Capture before Monaco or the native textarea's key handlers. Do not steal shortcuts from modals.
window.addEventListener('keydown',event=>{
  if(event.isComposing||!activeTab()||!utilityModal.hidden||!settingsModal.hidden||!confirmModal.hidden||(__STUDIO__&&studioVisualController?.contains(event.target as Node)))return;
  const target=event.target instanceof Element?event.target:null;
  if(target?.closest('.project-search,.project-replace,.shortcut-capture'))return;
  if((event.ctrlKey||event.metaKey)&&!event.shiftKey&&!event.altKey&&event.key.toLowerCase()==='f'){
    event.preventDefault();event.stopImmediatePropagation();openDocumentFind();return;
  }
  if(findPanel.hidden){
    if(event.key==='F3'){event.preventDefault();event.stopImmediatePropagation();openDocumentFind();}
    return;
  }
  if(event.key==='Escape'){event.preventDefault();event.stopImmediatePropagation();closeDocumentFind(true);return;}
  if(event.key==='F3'||(event.key==='Enter'&&target===findInput)){
    event.preventDefault();event.stopImmediatePropagation();moveDocumentFind(event.shiftKey?-1:1);
  }
},true);

function activeTab() {
  return tabs.find((tab) => tab.id === activeTabId) || null;
}

function newTabId() {
  return `tab-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function getReadingAnchor(tab:TabState|null) {
  if(!tab||tab.kind!=='text'||!tab.model||!markdownDocument||currentView!=='preview'||previewScroll.scrollTop<=0)return;
  const viewport=previewScroll.getBoundingClientRect();
  let crossing:{line:number;offset:number;version:number}|undefined;
  let nearest:typeof crossing,distance=Infinity;
  const guide=viewport.top+viewport.height*.5;
  const version=tab.model.getVersionId();
  for(const block of studioDocumentBlocks()){
    const line=Number(block.dataset.qyLine);
    if(!line)continue;
    const rect=block.getBoundingClientRect();
    if(rect.top>=viewport.bottom)break;
    if(rect.height<=0||rect.bottom<=viewport.top)continue;
    const anchor={line,offset:rect.top-viewport.top,version};
    if(rect.top>=viewport.top){
      const next=Math.abs(rect.top-guide);
      if(next<distance){nearest=anchor;distance=next;}
    } else crossing??=anchor;
  }
  return nearest??crossing;
}

function rememberReadingAnchor(tab:TabState|null){
  if(!tab)return;
  const anchor=getReadingAnchor(tab);
  if(anchor)readingAnchors.set(tab,anchor);
  else readingAnchors.delete(tab);
}
let panelReadingAnchor: {tab:TabState;anchor:NonNullable<ReturnType<typeof getReadingAnchor>>;generation:number;intent:number;visual:boolean;page:TabState|null;viewportHeight:number;expectedScroll:number}|undefined;
function cancelPanelReadingPosition(){
  panelReadingAnchor=undefined;delete previewScroll.dataset.panelReadingRestore;
}
function capturePanelReadingPosition(){
  const tab=activeTab(),visual=studioVisualEnabled,page=pageCanvasTab;
  // Page mode already maintains its anchor for horizontal resizing; the
  // stacked presentation additionally changes the height of the viewport.
  if(!tab||currentView!=='preview'||(page&&innerWidth>650)||!utilityModal.hidden||studioVisualController?.editing())return undefined;
  const intent=previewScrollIntent,generation=markdownGeneration;
  const existing=panelReadingAnchor;
  const reusable=existing?.tab===tab&&existing.intent===intent&&existing.generation===generation&&existing.visual===visual&&existing.page===page?existing:undefined;
  const anchor=reusable?.anchor??getReadingAnchor(tab);
  if(!anchor)return undefined;
  const current={tab,anchor,generation,intent,visual,page,viewportHeight:reusable?.viewportHeight??previewScroll.clientHeight,expectedScroll:previewScroll.scrollTop};
  panelReadingAnchor=current;previewScroll.dataset.panelReadingRestore='true';
  return ()=>{
    let started=0,stableSince=0,lastSize='';
    const next=(time:number)=>{
      if(panelReadingAnchor!==current)return;
      if(activeTab()!==tab||currentView!=='preview'||generation!==markdownGeneration||
        visual!==studioVisualEnabled||page!==pageCanvasTab||studioVisualController?.editing()||
        intent!==previewScrollIntent||anchor.version!==tab.model?.getVersionId()){
        cancelPanelReadingPosition();
        return;
      }
      const block=studioDocumentBlocks().find(el=>Number(el.dataset.qyLine)===anchor.line);
      if(!block){cancelPanelReadingPosition();return;}
      if(!started)started=stableSince=time;
      const scroll=previewScroll.scrollTop,max=Math.max(0,previewScroll.scrollHeight-previewScroll.clientHeight);
      // Native scroll anchoring is suspended during this short transition.
      // A different viewport position that isn't the browser clamping to its
      // new range comes from another interaction and must win.
      const height=previewScroll.clientHeight;
      const size=previewScroll.clientWidth+':'+height+':'+previewScroll.scrollHeight;
      if(Math.abs(scroll-Math.min(current.expectedScroll,max))>2&&(!page||size===lastSize)){cancelPanelReadingPosition();return;}
      const offset=anchor.offset*(height/Math.max(1,current.viewportHeight));
      const drift=block.getBoundingClientRect().top-previewScroll.getBoundingClientRect().top-offset;
      if(size!==lastSize||Math.abs(drift)>1)stableSince=time;
      lastSize=size;
      if(Math.abs(drift)>1)previewScroll.scrollTo({top:scroll+drift,behavior:'instant'});
      current.expectedScroll=previewScroll.scrollTop;
      // Responsive charts can settle one at a time. Retain the anchor until
      // the preview layout is quiet, without fighting explicit reading input.
      if(time-stableSince<96&&time-started<450)requestAnimationFrame(next);
      else cancelPanelReadingPosition();
    };
    requestAnimationFrame(next);
  };
}

function captureActiveTab() {
  const tab = activeTab();
  if (!tab) return;
  tab.path = currentPath;
  tab.name = currentName;
  tab.encoding = currentEncoding;
  tab.dirty = dirty;
  tab.view = currentView;
  tab.previewScrollTop=tab.kind==='text'?previewScroll.scrollTop:officeScroll.scrollTop;
  const position = editor.getPosition();
  tab.cursorLine = position?.lineNumber || 1;
  tab.cursorColumn = position?.column || 1;
  tab.officeCopyRequired = officeCopyRequired;
  if (tab.kind === 'docx') tab.docxHtml = wordEditor.innerHTML;
  if (tab.kind === 'xlsx') {
    tab.sheets = excelSheets;
    tab.excelChanges = new Map(excelChanges);
    tab.activeSheetIndex = activeSheetIndex;
  }
}

function setTabMenuOpen(open:boolean){
  tabMenu.hidden=!open;
  document.querySelector('#tab-menu-button')?.setAttribute('aria-expanded',String(open));
}

function renderTabs() {
  documentTabs.replaceChildren();
  const list=document.querySelector<HTMLElement>('#tab-menu-list')!;
  list.replaceChildren();
  tabs.forEach((tab) => {
    const active=tab.id===activeTabId;
    const row=document.createElement('div');
    row.className='document-tab'+(active?' active':'');
    row.dataset.tabId=tab.id;
    const select=document.createElement('button');
    select.type='button';select.className='tab-select';
    select.setAttribute('role','tab');select.setAttribute('aria-selected',String(active));
    select.title=tab.path||tab.name;select.setAttribute('aria-label',tab.name);
    select.innerHTML='<span class="tab-file-icon">'+icons.file+'</span><span class="tab-name">'+escapeHtml(tab.name)+'</span>'+(tab.dirty?'<span class="tab-dirty" title="未保存" aria-label="未保存"></span>':'');
    select.addEventListener('click',()=>activateTab(tab.id));
    select.addEventListener('auxclick',event=>{if(event.button===1){event.preventDefault();void closeTab(tab.id);}});
    const close=document.createElement('button');
    close.type='button';close.className='tab-close';close.title='关闭 '+tab.name;
    close.setAttribute('aria-label','关闭 '+tab.name);close.innerHTML=icons.close;
    close.addEventListener('click',()=>void closeTab(tab.id));
    row.append(select,close);documentTabs.append(row);
    const item=document.createElement('button');
    item.type='button';item.className='tab-menu-document'+(active?' active':'');item.dataset.openTabId=tab.id;
    item.title=tab.path||tab.name;item.innerHTML='<span class="tab-menu-file">'+icons.file+'</span><span>'+escapeHtml(tab.name)+'</span>'+(active?icons.check:'');
    list.append(item);
  });
  if(!tabs.length){const note=document.createElement('span');note.className='tab-menu-empty';note.textContent='暂无打开文档';list.append(note);}
  const currentIndex=tabs.findIndex(t=>t.id===activeTabId);
  tabMenu.querySelectorAll<HTMLButtonElement>('[data-tab-action]').forEach(button=>{
    button.disabled=button.dataset.tabAction==='close-right'?currentIndex<0||currentIndex===tabs.length-1:!tabs.length;
  });
  // Scroll the tab viewport only, never the application or document.
  const active=documentTabs.querySelector<HTMLElement>('.document-tab.active');
  if(active){
    const outer=documentTabs.getBoundingClientRect(),inner=active.getBoundingClientRect();
    if(inner.left<outer.left)documentTabs.scrollLeft-=outer.left-inner.left;
    else if(inner.right>outer.right)documentTabs.scrollLeft+=inner.right-outer.right;
  }
}

async function closeTabs(ids: string[]) {
  if(__STUDIO__&&(!flushStudioVisualDraft()||!flushStudioPageCanvas()||!leaveStudioWorkspace()))return;
  captureActiveTab();
  const candidates = tabs.filter((tab) => ids.includes(tab.id));
  if (!candidates.length) return;
  if(candidates.some(tab=>savingTabs.has(tab.id)||closingTabs.has(tab.id)))return showToast('文档正在保存或关闭，请稍后重试');
  const dirtyTabs=candidates.filter(tab=>tab.dirty);
  if(dirtyTabs.length&&!window.confirm(dirtyTabs.length+' 个标签包含未保存内容。文本将先写入本地历史；Office 未保存内容没有文本历史备份。确定关闭吗？'))return;
  const snapshots=candidates.map(tab=>({tab,model:tab.model,dirty:tab.dirty,content:tab.dirty&&tab.kind==='text'&&tab.model?textWithAssets(tab):undefined,office:tab.kind==='docx'?tab.docxHtml:tab.kind==='xlsx'?JSON.stringify(Array.from(tab.excelChanges||[])):undefined}));
  candidates.forEach(tab=>closingTabs.add(tab.id));
  try{
    for(const item of snapshots){
      if(item.dirty&&item.content!==undefined&&!await window.qingyue.saveHistory({identity:item.tab.path||item.tab.id,name:item.tab.name,content:item.content}))throw Error('未保存内容无法写入历史，请先保存或另存副本');
    }
    captureActiveTab();
    if(snapshots.some(({tab,model,dirty,content,office})=>!tabs.includes(tab)||tab.model!==model||tab.dirty!==dirty||(content!==undefined&&textWithAssets(tab)!==content)||(tab.kind==='docx'&&tab.docxHtml!==office)||(tab.kind==='xlsx'&&JSON.stringify(Array.from(tab.excelChanges||[]))!==office)))throw Error('关闭期间文档已变化，已保留标签');
  }catch(error){showToast(String(error),'error');return;}
  finally{candidates.forEach(tab=>closingTabs.delete(tab.id));}
  const activeIndex = tabs.findIndex((tab) => tab.id === activeTabId);
  const activeClosing = ids.includes(activeTabId);
  tabs = tabs.filter((tab) => !ids.includes(tab.id));
  candidates.forEach((tab) => tab.model?.dispose());
  if (!tabs.length) {
    activeTabId = '';
    showEmptyWorkspace();
  } else if (activeClosing) {
    activeTabId = '';
    activateTab(tabs[Math.min(activeIndex, tabs.length - 1)].id);
  } else renderTabs();
  window.qingyue.setDirty(tabs.some((tab) => tab.dirty));
  scheduleSessionSave();
}

function closeTabsToRight(id = activeTabId) {
  const index = tabs.findIndex((tab) => tab.id === id);
  if (index < 0 || index === tabs.length - 1) return showToast('右侧没有标签页');
  return closeTabs(tabs.slice(index + 1).map((tab) => tab.id));
}

function configureLargeMode(enabled: boolean) {
  editor.updateOptions({
    wordWrap: enabled ? 'off' : 'on',
    folding: !enabled,
    bracketPairColorization: { enabled: !enabled },
    guides: { bracketPairs: !enabled, indentation: false },
    renderWhitespace: enabled ? 'none' : 'selection',
  });
}

function applyTextTab(tab: TabState) {
  if (!tab.model) return;
  const savedScroll=tab.previewScrollTop,scrollIntent=previewScrollIntent,anchor=readingAnchors.get(tab);
  currentPath = tab.path;
  currentName = tab.name;
  currentEncoding = tab.encoding;
  markdownDocument = isMarkdownName(tab.name) && !tab.largeMode;
  setDocumentKind('text');
  editor.setModel(tab.model);
  const language = tab.model.getLanguageId();
  filenameEl.textContent = tab.name;
  encodingStatus.textContent = tab.encoding.toUpperCase().replace('-', '‑');
  languageStatus.textContent = tab.largeMode ? `${languageLabel(language)} · 大文件模式` : languageLabel(language);
  revealButton.hidden = !tab.path;
  configureLargeMode(tab.largeMode);
  if (formatButton) formatButton.disabled = tab.largeMode || markdownDocument || !['json', 'javascript', 'typescript', 'css', 'html', 'yaml'].includes(language);
  document.querySelectorAll<HTMLButtonElement>('.view-tab[data-mode="split"], .view-tab[data-mode="preview"]').forEach((button) => button.disabled = !markdownDocument);
  document.querySelector<HTMLButtonElement>('#fullscreen-button')!.disabled = !markdownDocument;
  document.querySelector<HTMLButtonElement>('#outline-button')!.disabled = !markdownDocument;
  const authoring=__STUDIO__&&markdownDocument?authoringByTab.get(tab):undefined;
  applyView(authoring?'preview':markdownDocument?tab.view:'edit');
  if(authoring)setStudioVisualMode(true,false);
  renderMarkdown();
  if(authoring==='page')openStudioPageCanvas();
  updateStats();
  editor.setPosition({ lineNumber: Math.min(tab.cursorLine, tab.model.getLineCount()), column: tab.cursorColumn });
  const generation=markdownGeneration;
  const restorePreviewScroll=(afterLayout=false)=>{
    if(activeTab()!==tab||generation!==markdownGeneration||scrollIntent!==previewScrollIntent)return;
    const block=afterLayout&&anchor?.version===tab.model?.getVersionId()
      ?studioDocumentBlocks().find(el=>Number(el.dataset.qyLine)===anchor?.line):undefined;
    const top=block&&anchor?previewScroll.scrollTop+block.getBoundingClientRect().top-previewScroll.getBoundingClientRect().top-anchor.offset:savedScroll;
    previewScroll.scrollTo({top,behavior:'instant'});
  };
  requestAnimationFrame(() => {
    if(activeTab()!==tab)return;
    restorePreviewScroll();
    editor.revealLineInCenter(tab.cursorLine);
  });
  if(markdownDocument&&tab.view==='preview'&&savedScroll>0){
    // Rich diagrams change the scroll range after plain Markdown is painted.
    // Do not let the browser's temporary clamp replace the saved position.
    void mermaidTask.then(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>restorePreviewScroll(true))),()=>{});
  }
}

function applyOfficeTab(tab: TabState) {
  disposeRichBlocks(preview);
  preview.replaceChildren();
  currentName = tab.name;
  currentPath = tab.path;
  currentEncoding = 'office';
  markdownDocument = false;
  officeCopyRequired = tab.officeCopyRequired;
  setDocumentKind(tab.kind);
  filenameEl.textContent = tab.name;
  revealButton.hidden = !tab.path;
  if (tab.kind === 'docx') {
    encodingStatus.textContent = 'DOCX'; languageStatus.textContent = 'Word 轻量编辑';
    wordEditor.innerHTML = tab.docxHtml || '';
    excelEditor.innerHTML = ''; sheetTabs.innerHTML = '';
    officeNotice.textContent = `Word 轻量编辑 · ${officeCopyRequired ? '首次保存将创建副本' : '正在编辑副本'}`;
    setOfficeZoom(officeZoom);
  } else {
    encodingStatus.textContent = 'XLSX'; languageStatus.textContent = 'Excel 轻量编辑';
    excelSheets = tab.sheets || [];
    excelChanges = new Map(tab.excelChanges || []);
    activeSheetIndex = tab.activeSheetIndex;
    wordEditor.innerHTML = '';
    officeNotice.textContent = `Excel 轻量编辑 · ${officeCopyRequired ? '首次保存将创建副本' : '正在编辑副本'} · 公式由 Excel 重新计算`;
    populateSheetTabs(); renderSheet(activeSheetIndex);
  }
  updateStats();
  updateMarkerCounts();
  requestAnimationFrame(() => { officeScroll.scrollTop = tab.previewScrollTop; });
}

function activateTab(id: string) {
  if(__STUDIO__){if(!leaveStudioWorkspace())return;setStudioHome(false);}
  if (id === activeTabId && activeTab()) return;
  const previous=activeTab(),authoringScroll=__STUDIO__&&studioVisualEnabled?previewScroll.scrollTop:undefined;
  rememberReadingAnchor(previous);
  if(__STUDIO__){
    if(!flushStudioVisualDraft()||!flushStudioPageCanvas())return;
    if(previous){
      if(studioVisualEnabled)authoringByTab.set(previous,pageCanvasTab===previous?'page':'flow');
      else authoringByTab.delete(previous);
    }
    closeStudioPageCanvas();setStudioVisualMode(false,false);
  }
  studioAiDocumentEpoch++;studioAiLocalAsset=undefined;clearStudioAiPin();studioAiUndoPin=null;studioAiRecentAnchor?.tracking.clear();studioAiRecentAnchor=null;
  studioReviewAnchor?.tracking.clear();studioReviewAnchor=null;
  closeDocumentFind();
  if (window.speechSynthesis.speaking || speechPaused) stopSpeech();
  captureActiveTab();
  if(previous&&authoringScroll!==undefined)previous.previewScrollTop=authoringScroll;
  const tab = tabs.find((item) => item.id === id);
  if (!tab) return;
  appShell.dataset.empty = 'false';
  activeTabId = id;if(__STUDIO__)setStudioHome(false);
  loadingContent = true;
  if (tab.kind === 'text') applyTextTab(tab); else applyOfficeTab(tab);
  loadingContent = false;
  notifyStudioDocumentAssets();
  dirty = tab.dirty;
  dirtyDot.classList.toggle('visible', dirty);
  savedState.classList.toggle('unsaved', dirty);
  savedState.innerHTML = dirty ? '<span class="unsaved-mark">●</span> 未保存' : `${icons.check} 已保存`;
  document.title = `${dirty ? '● ' : ''}${currentName} - ${__STUDIO__ ? '轻阅studio' : __LITE__ ? '轻阅 Lite' : '轻阅'}`;
  window.qingyue.setDirty(tabs.some((item) => item.dirty));
  renderTabs();
  updateMarkerCounts();
  renderDiskConflict();
  scheduleSessionSave();
  void checkActiveDisk(true);
}

function readPageAwareMarkdown(content:string,eligible:boolean){
  const resources=eligible?splitEmbeddedAssets(content):{body:content,assets:new Map<string,string>()};
  const pages=eligible&&studioPages?studioPages.splitPageCanvas(resources.body):null;
  return {body:pages?.body??resources.body,assets:resources.assets,canvas:pages?.canvas??undefined,error:pages?.error};
}
function setStoredPageLayout(tab:TabState,layout?:PageCanvasDocument,error?:string){
 tab.pageCanvas=layout;tab.pageCanvasCache=undefined;tab.pageCanvasError=error;
}
function createTextTab(name: string, filePath: string | null, content: string, encoding = 'utf8', largeMode = false, recovered = false, forcedId?: string, activate = true, diskVersion?:DiskVersion) {
  const language = languageFor(name);
  const tabId = forcedId || newTabId();
  const uri = monaco.Uri.parse(`qingyue:///documents/${encodeURIComponent(name)}?tab=${encodeURIComponent(tabId)}`);
  const parsed=readPageAwareMarkdown(content,isMarkdownName(name)&&!largeMode);
  const model = monaco.editor.createModel(parsed.body, language, uri);
  const tab: TabState = {
    id: tabId, kind: 'text', path: filePath, name, encoding, dirty: recovered, largeMode, model, embeddedAssets: parsed.assets, diskVersion, lastDiskRead:Date.now(),
    diskConflict: filePath && !diskVersion ? '恢复内容缺少原始磁盘版本。为保护文件，请另存副本或重新读取磁盘。' : undefined,
    activeSheetIndex: 0, officeCopyRequired: false, view: isMarkdownName(name) && !largeMode ? startupSettings.defaultView : 'edit', previewScrollTop: 0,
    cursorLine: 1, cursorColumn: 1, bookmarks: [], annotations: [],
  };
  setStoredPageLayout(tab,parsed.canvas,parsed.error);
  tabs.push(tab);
  if (activate) activateTab(tab.id);
  if (recovered) showToast(`已恢复 ${name} 的未保存内容`);
  return tab;
}

async function closeTab(id: string) {
  await closeTabs([id]);
}

function textWithAssets(tab = activeTab(),referencedOnly=false) {
  const model=tab?.model;
  let body=model?.getValue()??'';
  if(studioPages&&model&&tab?.pageCanvas){
    const version=model.getVersionId(),cached=tab.pageCanvasCache;
    if(cached?.model===model&&cached.version===version)body=cached.encoded;
    else{
      body=studioPages.serializePageCanvas(body,tab.pageCanvas);
      tab.pageCanvasCache={model,version,encoded:body};
    }
  }
  let assets=tab?.embeddedAssets;
  if(referencedOnly&&assets?.size){
    // The editable source keeps resources for undo. A sharing copy should
    // not contain unreferenced image bytes. Include legacy layout sources.
    const layout=tab?.pageCanvas?JSON.stringify(tab.pageCanvas):'';
    const unused=new Set(embeddedAssetUsage(body+'\n'+layout,assets).unusedIds);
    if(unused.size)assets=new Map([...assets].filter(([id])=>!unused.has(id)));
  }
  return serializeEmbeddedAssets(body,assets);
}

function serializeSession() {
  captureActiveTab();
  const active=activeTab();
  return {
    version: 2, activeTabId, projectRoot, savedAt: Date.now(),
    projectOpen: projectPanel.classList.contains('open'),
    outlineOpen: outlinePanel.classList.contains('open'),
    outlineWidth: outlineWidthPreference,
    outlineScrollTop: outlinePanel.scrollTop,
    projectScrollTop: fileTree.scrollTop,
    editorRatio,
    tabs: tabs.map((tab) => ({
      id: tab.id, kind: tab.kind, path: tab.path, name: tab.name, encoding: tab.encoding, dirty: tab.dirty,
      largeMode: tab.largeMode, diskVersion:tab.diskVersion,
      content: tab.kind === 'text' && tab.model && !tab.largeMode && (tab.dirty || !tab.path) ? textWithAssets(tab) : undefined,
      docxHtml: tab.kind === 'docx' && tab.dirty ? tab.docxHtml : undefined,
      excelChanges: tab.kind === 'xlsx' ? [...(tab.excelChanges || new Map()).values()] : undefined,
      officeCopyRequired: tab.officeCopyRequired, view: tab.view, previewScrollTop: tab.previewScrollTop,
      studioAuthoring: __STUDIO__&&tab.kind==='text'?(tab===active?(studioVisualEnabled?(pageCanvasTab===tab?'page':'flow'):undefined):authoringByTab.get(tab)):undefined,
      cursorLine: tab.cursorLine, cursorColumn: tab.cursorColumn, bookmarks: tab.bookmarks, annotations: tab.annotations,
    })),
  };
}

function scheduleSessionSave() {
  if (restoringSession) return;
  window.clearTimeout(sessionTimer);
  sessionTimer = window.setTimeout(() => window.qingyue.saveSession(serializeSession()).catch(error => showToast(`会话恢复保存失败：${String(error)}`, 'error')), 700);
}

function scheduleHistorySnapshot() {
  window.clearTimeout(historyTimer);
  historyTimer = window.setTimeout(() => {
    const tab = activeTab();
    if (tab?.dirty && tab.kind === 'text' && tab.model) window.qingyue.saveHistory({ identity: tab.path || tab.id, name: tab.name, content: textWithAssets(tab) }).catch(() => undefined);
  }, 5000);
}

const configureStudioMarkdownSyntax=(parser:MarkdownIt)=>parser
  .use(markdownItFootnote)
  .use(markdownItTaskLists, { enabled: true, label: true, labelAfter: true })
  .use(markdownMath)
  .use(markdownItFrontMatter, () => undefined);
const md = configureStudioMarkdownSyntax(new MarkdownIt({
  html: false,
  linkify: true,
  typographer: true,
  breaks: false,
  highlight(code, language) {
    try {
      if(['mermaid','echarts','graph','dashboard','qingyue-ui','svg'].includes(language)||code.length>131072)return escapeHtml(code);
      if (language && hljs.getLanguage(language)) return hljs.highlight(code, { language, ignoreIllegals: true }).value;
      return code.length>32768?escapeHtml(code):hljs.highlightAuto(code).value;
    } catch { return escapeHtml(code); }
  },
})
  .use(markdownItAnchor, { permalink: markdownItAnchor.permalink.linkInsideHeader({ symbol: '#', placement: 'before', ariaHidden: true }) }));
// The preview injects a synthetic link + HTML "#" into every heading. Never
// confuse those decorations with links/HTML authored in the Markdown source.
const studioAiSourceMd=__STUDIO__?configureStudioMarkdownSyntax(new MarkdownIt({html:false,linkify:true})):null;

if(pagePlan){
 for(const parser of [md,studioAiSourceMd])parser?.block.ruler.before('hr','qy_page_break',(state,startLine,_end,silent)=>{
  if(state.blkIndent!==0||state.sCount[startLine]>3||state.bMarks[startLine]>0&&state.src[state.bMarks[startLine]-1]!=='\n')return false;
  const text=state.src.slice(state.bMarks[startLine]+state.tShift[startLine],state.eMarks[startLine]).trimEnd();
  if(text!==pagePlan.PAGE_BREAK_MARKDOWN)return false;
  if(silent)return true;
  const token=state.push('qy_page_break','div',0);token.map=[startLine,startLine+1];state.line=startLine+1;return true;
 },{alt:['paragraph']});
 md.renderer.rules.qy_page_break=(tokens,i)=>'<div class="studio-page-break" data-qy-line="'+(tokens[i].map![0]+1)+'" role="group" aria-label="手动分页符"><span>分页符</span><button type="button" class="qy-rich-export" data-remove-page-break aria-label="删除分页符">×</button></div>\n';
}

md.core.ruler.push('qy-search-source-lines', state => {
  for (const token of state.tokens) {
    if (token.map && (token.nesting===1 || token.type==='fence' || token.type==='code_block' || token.type==='hr')){
      token.attrSet('data-qy-line',String(token.map[0]+1));
      if(__STUDIO__&&token.level===0)token.attrSet('data-qy-line-label',token.map[1]>token.map[0]+1?(token.map[0]+1)+'–'+token.map[1]:String(token.map[0]+1));
    }
  }
});

function isAudioReference(reference: string) {
  return /\.(mp3|wav|m4a|ogg|flac)(?:$|[?#])/i.test(reference);
}

function normalizeEmbeddedAudio(source: string) {
  return source
    .replace(/<audio\b[^>]*\bsrc=["']([^"']+)["'][^>]*>(?:[\s\S]*?<\/audio>)?/gi, (_all, src) => `![音频](${src})`)
    .replace(/<audio\b[^>]*>[\s\S]*?<source\b[^>]*\bsrc=["']([^"']+)["'][^>]*>[\s\S]*?<\/audio>/gi, (_all, src) => `![音频](${src})`);
}

function audioMimeType(reference: string) {
  const types: Record<string, string> = { '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.flac': 'audio/flac' };
  return types[extensionOf(reference.split(/[?#]/)[0])] || 'audio/mpeg';
}

function markdownToPlainText(source: string) {
  return source
    .replace(/^\[qy-studio-scene-[a-f0-9]{32}\]: #qy-studio-scene-v1-[A-Za-z0-9_-]+\r?$/gm,'')
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/^```\w*\n?/, '').replace(/```$/, ''))
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/[*_~]{1,3}/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const defaultImageRule = md.renderer.rules.image!;
md.renderer.rules.image = (tokens, idx, options, env, self) => {
  const src = tokens[idx].attrGet('src') || '';
  if (isAudioReference(src)) {
    const url = currentPath && isRelativeReference(src) ? toAssetUrl(resolveLocalReference(currentPath, src)) : src;
    const label = tokens[idx].content || '音频';
    return `<figure class="audio-embed"><figcaption><i class="codicon codicon-unmute"></i>${escapeHtml(label)}</figcaption><audio controls preload="metadata"><source src="${escapeHtml(url)}" type="${audioMimeType(src)}">当前环境无法播放此音频。</audio><span class="audio-error" hidden>音频无法播放，请检查文件是否被移动。</span></figure>`;
  }
  if (src && currentPath && isRelativeReference(src)) {
    const path=resolveLocalReference(currentPath,src);
    if(__TAURI_LITE__){
      // Avoid depending on WebView2 custom-scheme URL normalization for images.
      // The Rust host validates the authorized canonical path and image type.
      tokens[idx].attrSet('data-qy-native-image',path);
      const index=tokens[idx].attrIndex('src');
      if(index>=0)tokens[idx].attrs?.splice(index,1);
    }else tokens[idx].attrSet('src',toAssetUrl(path));
  }
  tokens[idx].attrSet('loading', 'lazy');
  return defaultImageRule(tokens, idx, options, env, self);
};

const defaultLinkOpenRule = md.renderer.rules.link_open || ((tokens, idx, options, _env, self) => self.renderToken(tokens, idx, options));
md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
  const href = tokens[idx].attrGet('href') || '';
  if (currentPath && isRelativeReference(href) && !href.startsWith('#')) {
    tokens[idx].attrSet('data-local-path', resolveLocalReference(currentPath, href));
    tokens[idx].attrSet('href', '#');
  } else if (/^https?:\/\//i.test(href)) {
    tokens[idx].attrSet('target', '_blank');
    tokens[idx].attrSet('rel', 'noopener noreferrer');
  }
  return defaultLinkOpenRule(tokens, idx, options, env, self);
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[char]!);
}

function extensionOf(name: string) {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot).toLowerCase() : name.toLowerCase();
}

function isMarkdownName(name: string) {
  return ['.md', '.markdown', '.mdown', '.mkd', '.mdx'].includes(extensionOf(name));
}

function languageFor(name: string) {
  const extension = extensionOf(name);
  const languages: Record<string, string> = {
    '.md': 'markdown', '.markdown': 'markdown', '.mdown': 'markdown', '.mkd': 'markdown', '.mdx': 'markdown',
    '.json': 'json', '.jsonc': 'json', '.js': 'javascript', '.jsx': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript',
    '.ts': 'typescript', '.tsx': 'typescript', '.css': 'css', '.scss': 'scss', '.less': 'less', '.html': 'html', '.htm': 'html',
    '.xml': 'xml', '.svg': 'xml', '.yaml': 'yaml', '.yml': 'yaml', '.py': 'python', '.java': 'java', '.c': 'c', '.h': 'cpp',
    '.cpp': 'cpp', '.hpp': 'cpp', '.cs': 'csharp', '.go': 'go', '.rs': 'rust', '.php': 'php', '.rb': 'ruby', '.swift': 'swift',
    '.kt': 'kotlin', '.kts': 'kotlin', '.sql': 'sql', '.sh': 'shell', '.bash': 'shell', '.zsh': 'shell', '.ps1': 'powershell',
    '.bat': 'bat', '.cmd': 'bat', '.ini': 'ini', '.toml': 'ini', '.properties': 'ini', '.txt': 'plaintext', '.log': 'plaintext',
    '.csv': 'plaintext', '.tsv': 'plaintext', dockerfile: 'dockerfile', makefile: 'plaintext', '.gitignore': 'plaintext', '.env': 'plaintext',
  };
  return languages[extension] || 'plaintext';
}

function languageLabel(language: string) {
  const labels: Record<string, string> = { plaintext: '纯文本', markdown: 'Markdown', javascript: 'JavaScript', typescript: 'TypeScript', json: 'JSON', yaml: 'YAML', shell: 'Shell', powershell: 'PowerShell', csharp: 'C#', cpp: 'C++' };
  return labels[language] || language.charAt(0).toUpperCase() + language.slice(1);
}

function isRelativeReference(reference: string) {
  return !/^(?:[a-z]+:|#|\\\\)/i.test(reference) && !/^[a-z]:[\\/]/i.test(reference);
}

function resolveLocalReference(baseFile: string, reference: string) {
  const clean = decodeURIComponent(reference.split('#')[0].split('?')[0]).replace(/\//g, '\\');
  const baseDir = baseFile.replace(/[\\/][^\\/]*$/, '');
  const raw = /^[a-z]:[\\/]/i.test(clean) ? clean : `${baseDir}\\${clean}`;
  const drive = raw.match(/^[a-z]:/i)?.[0] || '';
  const parts = raw.slice(drive.length).split(/[\\/]+/);
  const normalized: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') normalized.pop(); else normalized.push(part);
  }
  return `${drive}\\${normalized.join('\\')}`;
}

const nativeMac=/Mac|iPhone|iPad/.test(navigator.userAgent);
const tauriLiteMac=__TAURI_LITE__&&nativeMac;
function toAssetUrl(filePath: string) {
  return __TAURI_LITE__ ? `${tauriLiteMac?'qy-media://localhost/':'https://qy-media.localhost/'}${encodeURIComponent(filePath)}` : `qingyue-file://asset/${encodeURIComponent(filePath)}`;
}

let nativeImageGeneration=0;
let pendingNativeImages:Promise<void>=Promise.resolve();
async function hydrateNativeImages(root:HTMLElement){
  const generation=++nativeImageGeneration;
  if(!__TAURI_LITE__||!window.qingyueNative)return;
  const bridge=window.qingyueNative;
  const queue=[...root.querySelectorAll<HTMLImageElement>('img[data-qy-native-image]')];
  // Deduplicate within the active render; never carry media across document switches.
  const requests=new Map<string,Promise<string>>();
  let encodedBytes=0;
  const worker=async()=>{
    while(queue.length&&generation===nativeImageGeneration){
      const image=queue.shift()!;
      if(!root.contains(image))continue;
      const path=image.dataset.qyNativeImage!;
      try{
        let request=requests.get(path);
        if(!request){
          request=bridge.readLocalImage(path).then(uri=>{
            if(!/^data:image\/(?:png|jpeg|gif|webp|bmp|svg\+xml|x-icon|avif);base64,[A-Za-z0-9+/=]+$/.test(uri))throw Error('图片格式无效');
            encodedBytes+=uri.length;
            if(encodedBytes>64*1024*1024)throw Error('本地图片预览总量超过限制');
            return uri;
          });
          requests.set(path,request);
        }
        const uri=await request;
        if(generation===nativeImageGeneration&&root.contains(image)){
          image.src=uri;image.removeAttribute('data-qy-native-image');
        }
      }catch(error){
        if(generation===nativeImageGeneration&&root.contains(image)){
          image.dataset.qyNativeImageError=String(error);
          image.title='本地图片加载失败：'+String(error);
          image.classList.add('qy-local-image-error');
        }
      }
    }
  };
  await Promise.all(Array.from({length:Math.min(3,queue.length)},worker));
}

function renderMarkdown() {
  window.clearTimeout(renderTimer); renderTimer=0;
  if(__STUDIO__){if(!flushStudioVisualDraft())return;disposeStudioVisual();}
  if (currentDocumentKind !== 'text' || !markdownDocument) return;
  previewStale=false;markdownGeneration++;
  const source = normalizeEmbeddedAudio(editor.getValue());
  const html = md.render(source, { references: embeddedReferences(activeTab()?.embeddedAssets) });
  clearRenderedHighlights();
  disposeRichBlocks(preview);
  preview.innerHTML = DOMPurify.sanitize(html, {
    ADD_TAGS: ['audio', 'source', 'figure', 'figcaption'],
    ADD_ATTR: ['target', 'data-local-path', 'aria-hidden', 'checked', 'disabled', 'controls', 'preload', 'type', 'hidden', 'data-qy-line', 'data-qy-line-label', 'data-qy-native-image'],
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|data|qingyue-file):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i,
  });
  if(__TAURI_LITE__)pendingNativeImages=hydrateNativeImages(preview);
  if (currentPath) preview.querySelectorAll<HTMLMediaElement>('audio[src],video[src]').forEach((media) => {
    const reference = media.getAttribute('src');
    if (reference && isRelativeReference(reference)) media.src = toAssetUrl(resolveLocalReference(currentPath!, reference));
  });
  preview.querySelectorAll<HTMLAudioElement>('audio').forEach((audio) => audio.addEventListener('error', () => {
    const message = audio.closest('.audio-embed')?.querySelector<HTMLElement>('.audio-error');
    if (message) message.hidden = false;
  }));
  decorateCodeBlocks();
  pageCanvasController?.layout();
  scheduleDocumentFind();
  void renderMermaidDiagrams();
  buildOutline();
  renderDocumentMarkers();
  updateStats();
  if(__STUDIO__&&studioVisualEnabled)void decorateStudioVisual(markdownGeneration);
}

function renderMermaidDiagrams(force = false): Promise<void> {
  const generation=markdownGeneration,tab=activeTab();
  const run = async () => {
    if(!force)await yieldForDocumentPaint();
    if(generation!==markdownGeneration||tab!==activeTab())return;
    if (currentDocumentKind !== 'text' || !markdownDocument || (!force && currentView === 'edit')) return;
    await Promise.all([renderMermaidNow(force), renderRichBlocks(preview, appShell.dataset.theme || 'light')]);
    if(__STUDIO__)await decorateStudioRichBlocks(generation);
    if(generation===markdownGeneration&&tab===activeTab())pageCanvasController?.schedule();
    scheduleDocumentFind();
  };
  mermaidTask = mermaidTask.then(run, run);
  return mermaidTask;
}

async function renderMermaidNow(force = false, root:HTMLElement = preview, darkOverride?:boolean) {
  if (root===preview&&((!force && currentView === 'edit') || currentDocumentKind !== 'text' || !markdownDocument)) return;
  const blocks = [...root.querySelectorAll<HTMLElement>('pre code.language-mermaid')];
  if (!blocks.length) return;
  try {
    mermaidPromise ||= import('mermaid').catch(error=>{mermaidPromise=null;throw error;});
    const { default: mermaid } = await mermaidPromise;
    const dark = darkOverride ?? (appShell.dataset.theme === 'dark');
    const init=(accent?:string)=>mermaid.initialize({
      startOnLoad: false, securityLevel: 'strict', theme: 'base', htmlLabels: true,maxTextSize:MAX_MERMAID_BYTES,maxEdges:500,
      fontFamily: 'Segoe UI, Microsoft YaHei UI, sans-serif',
      themeVariables: {
        darkMode: dark, background: dark ? '#20252d' : '#ffffff',
        primaryColor: dark ? '#293b57' : '#e8efff', primaryTextColor: dark ? '#f0f4ff' : '#1f2937',
        secondaryColor: dark ? '#263c34' : '#e5f5ec', secondaryTextColor: dark ? '#edf9f1' : '#1f2937',
        tertiaryColor: dark ? '#403a2b' : '#fff3d6', tertiaryTextColor: dark ? '#fff4db' : '#1f2937',
        primaryBorderColor: accent||(dark ? '#83a8ee' : '#5279b8'), lineColor: accent||(dark ? '#bbc8db' : '#52647b'),
        textColor: dark ? '#f0f4ff' : '#1f2937', edgeLabelBackground: dark ? '#20252d' : '#ffffff',
      },
    });
    init();
    let previousAccent:string|undefined;
    for (const [index, code] of blocks.entries()) {
      if (!code.isConnected) continue;
      const source = code.textContent || '';
      const container = document.createElement('div');
      container.className = 'mermaid-diagram';
      container.dataset.source = source;
      if(__STUDIO__){const line=code.dataset.qyLine||code.closest('pre')?.dataset.qyLine;if(line)container.dataset.qyLine=line;}
      try {
        if(index>=MAX_MERMAID_BLOCKS)throw Error('每篇文档最多渲染 '+MAX_MERMAID_BLOCKS+' 个 Mermaid 图表');
        validateMermaidSource(source);
        const accent=/^%% qy-studio-accent: (#[a-f0-9]{6})[ \t]*$/im.exec(source)?.[1];
        if(accent!==previousAccent){init(accent);previousAccent=accent;}
        const { svg: diagram } = await mermaid.render(`qingyue-mermaid-${Date.now()}-${index}`, source);
        // Some Mermaid diagrams use XHTML labels inside SVG foreignObject. SVG-only
        // sanitization removed that text; allow safe HTML while still stripping scripts.
        container.innerHTML = DOMPurify.sanitize(diagram, {
          USE_PROFILES: { svg: true, svgFilters: true, html: true },
          ADD_TAGS: ['foreignObject'], FORBID_TAGS: ['script', 'iframe', 'object', 'embed'],
          HTML_INTEGRATION_POINTS: { foreignobject: true },
        });
      } catch (error) {
        container.classList.add('mermaid-error');
        container.textContent = `Mermaid 图表错误：${error instanceof Error ? error.message : String(error)}`;
      }
      if (code.isConnected) code.closest('pre')?.replaceWith(container);
    }
  } catch (error) {
    showToast(`Mermaid 加载失败：${error instanceof Error ? error.message : String(error)}`, 'error');
  }
}

function markerHistoryFor(model:monaco.editor.ITextModel|undefined){
 if(!studioMarkerTracking||!model)return undefined;
 let tracked=studioMarkerHistories.get(model);
 if(!tracked){tracked=new studioMarkerTracking.BlockMarkerHistory();tracked.version=model.getAlternativeVersionId();studioMarkerHistories.set(model,tracked);}
 return tracked;
}
function applyStudioTrackedInsert(tab:TabState,id:string,range:monaco.Range,text:string,error:string){
 const model=tab.model,tools=studioMarkerTracking;
 if(!model||editor.getModel()!==model||!range.isEmpty()||!tools)throw Error(error);
 const marks=[...tab.bookmarks,...tab.annotations.map(note=>note.line)];
 const lineMap=tools.insertedLineMap(marks,range.startLineNumber,range.startColumn,model.getLineMaxColumn(range.startLineNumber),text);
 const tracked=marks.length?markerHistoryFor(model):undefined;
 editor.pushUndoStop();
 tracked?.prepare(model.getAlternativeVersionId(),tab,lineMap);
 try{
  if(!editor.executeEdits(id,[{range,text:text.replace(/\r?\n/g,model.getEOL()),forceMoveMarkers:true}]))throw Error(error);
 }finally{if(tracked?.incoming)tracked.incoming=undefined;}
}
function applyStudioTrackedReplacement(tab:TabState,id:string,range:monaco.Range,text:string,error:string){
 const model=tab.model,tools=studioMarkerTracking;
 if(!model||editor.getModel()!==model||range.startColumn!==1||range.endColumn!==model.getLineMaxColumn(range.endLineNumber))throw Error(error);
 const marks=[...tab.bookmarks,...tab.annotations.map(note=>note.line)];
 const tracked=marks.length?markerHistoryFor(model):undefined;
 if(marks.length&&(!tracked||!tools))throw Error('书签或批注暂不可用，未保存');
 const lineMap=tools?.replacedVerifiedBlockLineMap(marks,range.startLineNumber,range.endLineNumber,text);
 editor.pushUndoStop();
 if(tracked&&lineMap)tracked.prepare(model.getAlternativeVersionId(),tab,lineMap);
 try{
  if(!editor.executeEdits(id,[{range,text:text.replace(/\r?\n/g,model.getEOL()),forceMoveMarkers:true}]))throw Error(error);
 }finally{if(tracked?.incoming)tracked.incoming=undefined;}
}
function rememberStudioReviewLine(line:number){
 const model=editor.getModel();
 if(!studioVisualEnabled||previewStale||!model||model!==activeTab()?.model||!Number.isInteger(line)||line<1||line>model.getLineCount())return;
 studioReviewAnchor?.tracking.clear();
 studioReviewAnchor={model,tracking:editor.createDecorationsCollection([{
  range:new monaco.Range(line,1,line,1),options:{stickiness:monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges},
 }])};
}
function currentReviewLine(){
 if(__STUDIO__&&studioVisualEnabled&&studioReviewAnchor?.model===editor.getModel()&&studioReviewAnchor){
  const position=studioReviewAnchor.tracking.getRange(0)?.startLineNumber;
  if(position!==undefined)return position;
 }
 return editor.getPosition()?.lineNumber||1;
}
function renderDocumentMarkers() {
  const tab = activeTab();
  annotationDecorations?.clear();
  markerDecorationTab=tab??undefined;
  updateMarkerCounts();
  if (!tab || tab.kind !== 'text') return;
  markerHistoryFor(tab.model)?.sync(tab.bookmarks);
  annotationDecorations = editor.createDecorationsCollection([
    ...tab.bookmarks.map((line) => ({ range: new monaco.Range(line, 1, line, 1), options: {
      isWholeLine: true, stickiness:monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges, glyphMarginClassName: 'codicon codicon-bookmark bookmark-glyph',
      glyphMarginHoverMessage: { value: `书签 · 第 ${line} 行` },
      overviewRuler: { color: '#e3a008', position: monaco.editor.OverviewRulerLane.Right },
    } })),
    ...tab.annotations.map((note) => ({ range: new monaco.Range(note.line, 1, note.line, 1), options: {
      isWholeLine: true, stickiness:monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges, className: 'annotation-line-highlight',
      glyphMarginClassName: 'codicon codicon-comment-discussion annotation-glyph',
      glyphMarginHoverMessage: { value: note.text },
      overviewRuler: { color: '#8b5cf6', position: monaco.editor.OverviewRulerLane.Right },
    } })),
  ]);
}

function updateMarkerCounts() {
  const tab = activeTab();
  const bookmarks = tab?.kind === 'text' ? tab.bookmarks.length : 0;
  const annotations = tab?.kind === 'text' ? tab.annotations.length : 0;
  const bookmarkCount = document.querySelector<HTMLElement>('#bookmark-count')!;
  const annotationCount = document.querySelector<HTMLElement>('#annotation-count')!;
  bookmarkCount.textContent = String(bookmarks); bookmarkCount.hidden = bookmarks === 0;
  annotationCount.textContent = String(annotations); annotationCount.hidden = annotations === 0;
}

function jumpToSourceLine(line: number) {
  const model = editor.getModel();
  if (!model) return;
  const safeLine = Math.min(Math.max(1, line), model.getLineCount());
  editor.setPosition({ lineNumber: safeLine, column: 1 });
  editor.revealLineInCenter(safeLine);
  if(__STUDIO__&&studioVisualEnabled){
    rememberStudioReviewLine(safeLine);
    const target=preview.querySelector<HTMLElement>('[data-qy-source-line="'+safeLine+'"],[data-qy-line="'+safeLine+'"]')
      ??studioDocumentBlocks().filter(item=>Number(item.dataset.qyLine)<=safeLine).at(-1);
    if(target){utilityModal.hidden=true;preview.tabIndex=-1;preview.focus({preventScroll:true});target.scrollIntoView({block:'center',behavior:'auto'});return;}
  }
  editor.focus();
  if (markdownDocument) {
    const ratio = (safeLine - 1) / Math.max(1, model.getLineCount() - 1);
    previewScroll.scrollTo({ top: ratio * Math.max(0, previewScroll.scrollHeight - previewScroll.clientHeight), behavior: 'smooth' });
  }
  utilityModal.hidden = true;
}

function decorateCodeBlocks() {
  preview.querySelectorAll('pre').forEach((block) => {
    if(__STUDIO__){
      const code=block.querySelector<HTMLElement>(':scope > code[data-qy-line-label]');
      if(code?.dataset.qyLineLabel){
        // Keep line metadata on the code for locating it; the visual badge belongs outside its scroll clip.
        block.dataset.qyLineLabel=code.dataset.qyLineLabel;
        delete code.dataset.qyLineLabel;
      }
    }
    if (block.querySelector('.copy-code')) return;
    const button = document.createElement('button');
    button.className = 'copy-code';
    button.textContent = '复制';
    button.addEventListener('click', async () => {
      await navigator.clipboard.writeText(block.querySelector('code')?.textContent || '');
      button.textContent = '已复制';
      window.setTimeout(() => { button.textContent = '复制'; }, 1200);
    });
    block.append(button);
  });
}

function buildOutline() {
  const headings = [...preview.querySelectorAll<HTMLHeadingElement>('h1, h2, h3, h4')];
  const sourceHeadings = md.parse(editor.getValue(), {}).filter((token) => token.type === 'heading_open' && /^h[1-4]$/.test(token.tag));
  outlineList.innerHTML = '';
  if (!headings.length) {
    outlineList.innerHTML = '<div class="outline-empty">暂无标题</div>';
    return;
  }
  headings.forEach((heading, index) => {
    const link = document.createElement('button');
    link.className = `outline-link level-${heading.tagName.slice(1)}`;
    link.dataset.target = heading.id;
    const sourceLine = (sourceHeadings[index]?.map?.[0] ?? 0) + 1;
    link.dataset.line = String(sourceLine);
    link.textContent = heading.textContent?.replace(/^#/, '').trim() || '未命名标题';
    link.addEventListener('click', () => {
      heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
      editor.setPosition({ lineNumber: sourceLine, column: 1 });
      editor.revealLineInCenter(sourceLine, monaco.editor.ScrollType.Smooth);
      outlineList.querySelectorAll('.outline-link').forEach((item) => item.classList.toggle('active', item === link));
    });
    outlineList.append(link);
  });
}

function maximumOutlineWidth() {
  const projectWidth = workspaceElement.classList.contains('project-open') ? projectPanel.offsetWidth : 0;
  const available = workspaceElement.clientWidth ? workspaceElement.clientWidth - projectWidth - 420 : OUTLINE_WIDTH_MAX;
  return Math.max(OUTLINE_WIDTH_MIN, Math.min(OUTLINE_WIDTH_MAX, available));
}

function renderOutlineWidth() {
  const visibleWidth = Math.min(outlineWidthPreference, maximumOutlineWidth());
  workspaceElement.style.setProperty('--outline-width', `${visibleWidth}px`);
  outlineResizer.setAttribute('aria-valuenow', String(Math.round(visibleWidth)));
  outlineResizer.setAttribute('aria-valuemax', String(Math.round(maximumOutlineWidth())));
  requestAnimationFrame(() => editor.layout());
}

function setOutlineWidth(value: number, persist = true) {
  const requested = Math.round(Math.min(OUTLINE_WIDTH_MAX, Math.max(OUTLINE_WIDTH_MIN, value)));
  outlineWidthPreference = persist ? Math.min(requested, maximumOutlineWidth()) : requested;
  if (persist) localStorage.setItem('qingyue-outline-width', String(outlineWidthPreference));
  renderOutlineWidth();
  scheduleSessionSave();
}

function setEditorRatio(value: number, persist = true) {
  editorRatio = Math.min(.72, Math.max(.28, value));
  appShell.style.setProperty('--editor-ratio', `${editorRatio * 100}%`);
  if (persist) localStorage.setItem('qingyue-editor-ratio', String(editorRatio));
  requestAnimationFrame(() => editor.layout());
  scheduleSessionSave();
}

function setOutlineOpen(open: boolean) {
  if(__STUDIO__&&open&&projectPanel.classList.contains('open'))setProjectOpen(false);
  outlinePanel.classList.toggle('open', open);
  workspaceElement.classList.toggle('outline-open', open);
  outlinePanel.setAttribute('aria-hidden', String(!open));
  const nav=document.querySelector<HTMLButtonElement>('#outline-button')!;
  nav.classList.toggle('active', open);if(__STUDIO__)nav.setAttribute('aria-expanded',String(open));
  renderOutlineWidth();
  scheduleSessionSave();
}

function updateActiveOutlineItem() {
  const headings = [...preview.querySelectorAll<HTMLHeadingElement>('h1, h2, h3, h4')];
  if (!headings.length) return;
  const threshold = previewScroll.getBoundingClientRect().top + 110;
  let active = headings[0];
  for (const heading of headings) {
    if (heading.getBoundingClientRect().top <= threshold) active = heading;
    else break;
  }
  outlineList.querySelectorAll<HTMLButtonElement>('.outline-link').forEach((link) => {
    const selected = link.dataset.target === active.id;
    link.classList.toggle('active', selected);
    if (selected && outlinePanel.classList.contains('open')) link.scrollIntoView({ block: 'nearest' });
  });
}

function scheduleRender(){
  previewStale=true;window.clearTimeout(renderTimer);renderTimer=0;
  if(currentDocumentKind==='text'&&markdownDocument&&currentView!=='edit')renderTimer=window.setTimeout(renderMarkdown,120);
}

const studioDocumentAssetsChanged='qy-studio-document-assets-changed';
function notifyStudioDocumentAssets(){if(__STUDIO__)window.dispatchEvent(new Event(studioDocumentAssetsChanged));}
function setDirty(value: boolean) {
  const changed = dirty !== value;
  dirty = value;
  const tab = activeTab();
  const tabChanged = Boolean(tab && tab.dirty !== value);
  if (tab) tab.dirty = value;
  dirtyDot.classList.toggle('visible', value);
  savedState.classList.toggle('unsaved', value);
  savedState.innerHTML = value ? '<span class="unsaved-mark">●</span> 未保存' : `${icons.check} 已保存`;
  window.qingyue.setDirty(tabs.some((item) => item.dirty));
  document.title = `${value ? '● ' : ''}${currentName} - ${__STUDIO__ ? '轻阅studio' : __LITE__ ? '轻阅 Lite' : '轻阅'}`;
  if (changed || tabChanged) renderTabs();
  notifyStudioDocumentAssets();
  scheduleSessionSave();
  if (value) scheduleHistorySnapshot();
}

function updateStats() {
  if(pageCanvasTab){
    documentStats.textContent=pageStats.count+(pageStats.overflow?' 页段 · 有超长块':' 页')+' · '+studioPagePreferences.paper;return;
  }
  if (currentDocumentKind === 'docx') {
    documentStats.textContent = `${wordEditor.innerText.trim().length.toLocaleString()} 字符 · Word 轻量模式`;
    return;
  }
  if (currentDocumentKind === 'xlsx') {
    const sheet = excelSheets[activeSheetIndex];
    documentStats.textContent = sheet ? `${sheet.rowCount} 行 × ${sheet.columnCount} 列 · ${excelChanges.size} 处修改` : 'Excel 轻量模式';
    return;
  }
  const value = editor.getValue();
  const lines = editor.getModel()?.getLineCount() || 1;
  if (markdownDocument) {
    const visible=value.includes('[qy-studio-scene-')?value.replace(/^\[qy-studio-scene-[a-f0-9]{32}\]: #qy-studio-scene-v1-[A-Za-z0-9_-]+\r?$/gm,''):value;
    const plain = visible.replace(/```[\s\S]*?```/g, '').replace(/[#>*_`\[\]()-]/g, ' ').trim();
    const cjk = plain.match(/[\u3400-\u9fff\uf900-\ufaff]/g)?.length || 0;
    const words = plain.replace(/[\u3400-\u9fff\uf900-\ufaff]/g, ' ').match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g)?.length || 0;
    documentStats.textContent = `${cjk + words} 字 · ${lines} 行`;
  } else {
    documentStats.textContent = `${value.length.toLocaleString()} 字符 · ${lines} 行`;
  }
}

function applyView(mode: ViewMode) {
  if(__STUDIO__){if(!flushStudioPageCanvas())return;closeStudioPageCanvas();setStudioHome(false);}
  if(__STUDIO__&&studioVisualEnabled&&mode!=='preview'){if(!flushStudioVisualDraft())return;setStudioVisualMode(false,false);}
  if (currentDocumentKind !== 'text') return;
  if (!markdownDocument && mode !== 'edit') {
    showToast('只有 Markdown 文件提供编译预览');
    mode = 'edit';
  }
  currentView = mode;
  appShell.dataset.view = mode;
  if(__STUDIO__)syncStudioMarkdownToolbar();
  document.querySelectorAll<HTMLButtonElement>('.view-tab[data-mode]').forEach((button) => button.classList.toggle('active', button.dataset.mode === mode && (!__STUDIO__||!studioVisualEnabled)));
  if(__STUDIO__)syncStudioVisualMode();
  if (activeTab()) activeTab()!.view = mode;
  requestAnimationFrame(() => {if(currentView!==mode)return;editor.layout();if(mode!=='edit'){if(previewStale||renderTimer)renderMarkdown();else void renderMermaidDiagrams();}if(!findPanel.hidden){syncFindScope();refreshDocumentFind(true,true);} });
  scheduleSessionSave();
}

function setPreviewZoom(value: number) {
  const oldScrollable = Math.max(1, previewScroll.scrollHeight - previewScroll.clientHeight);
  const position = previewScroll.scrollTop / oldScrollable;
  previewZoom = Math.min(2.5, Math.max(.6, Math.round(value * 10) / 10));
  preview.style.zoom = String(previewZoom);
  zoomLabel.textContent = `${Math.round(previewZoom * 100)}%`;
  localStorage.setItem('qingyue-preview-zoom', String(previewZoom));
  requestAnimationFrame(() => {
    const nextScrollable = Math.max(1, previewScroll.scrollHeight - previewScroll.clientHeight);
    previewScroll.scrollTop = position * nextScrollable;
  });
}

function setOfficeZoom(value: number) {
  const oldScrollable = Math.max(1, officeScroll.scrollHeight - officeScroll.clientHeight);
  const position = officeScroll.scrollTop / oldScrollable;
  officeZoom = Math.min(2.5, Math.max(.6, Math.round(value * 10) / 10));
  wordEditor.style.zoom = String(officeZoom);
  zoomLabel.textContent = `${Math.round(officeZoom * 100)}%`;
  localStorage.setItem('qingyue-office-zoom', String(officeZoom));
  requestAnimationFrame(() => {
    const nextScrollable = Math.max(1, officeScroll.scrollHeight - officeScroll.clientHeight);
    officeScroll.scrollTop = position * nextScrollable;
  });
}

function setActiveZoom(delta: number | 'reset') {
  if(pageCanvasController){
    if(delta==='reset')preview.style.removeProperty('--qy-sheet-zoom-override');
    else{
      const ratio=preview.getBoundingClientRect().width/Math.max(1,preview.offsetWidth);
      preview.style.setProperty('--qy-sheet-zoom-override',String(Math.min(2.5,Math.max(.25,Math.round((ratio+delta)*100)/100))));
    }
    pageCanvasController.layout();
    return;
  }
  if (currentDocumentKind === 'docx') setOfficeZoom(delta === 'reset' ? 1 : officeZoom + delta);
  else setPreviewZoom(delta === 'reset' ? 1 : previewZoom + delta);
}

function setDocumentKind(kind: DocumentKind) {
  currentDocumentKind = kind;
  appShell.dataset.documentKind = kind === 'text' ? 'text' : 'office';
  appShell.dataset.officeKind = kind;
  const office = kind !== 'text';
  if (formatButton) formatButton.disabled = office;
  document.querySelectorAll<HTMLButtonElement>('.view-tab, #fullscreen-button, #outline-button').forEach((button) => button.disabled = office);
  if(__STUDIO__)syncStudioVisualMode();
  if (office) setOutlineOpen(false);
  zoomLabel.textContent = `${Math.round((kind === 'docx' ? officeZoom : previewZoom) * 100)}%`;
}

function setOfficeBase(name: string, filePath: string, kind: 'docx' | 'xlsx') {
  currentName = name;
  currentPath = filePath;
  currentEncoding = 'office';
  markdownDocument = false;
  setDocumentKind(kind);
  filenameEl.textContent = name;
  encodingStatus.textContent = kind === 'docx' ? 'DOCX' : 'XLSX';
  languageStatus.textContent = kind === 'docx' ? 'Word 轻量编辑' : 'Excel 轻量编辑';
  revealButton.hidden = false;
  officeCopyRequired = true;
  setDirty(false);
}

function copySuggestedName(name: string) {
  const extension = extensionOf(name);
  const stem = extension && name.toLowerCase().endsWith(extension) ? name.slice(0, -extension.length) : name;
  return `${stem}-轻阅副本${extension}`;
}

function textRuns(root: Node) {
  const runs: Array<{ text: string; bold?: boolean; italic?: boolean; underline?: boolean; break?: boolean }> = [];
  const visit = (node: Node, style = { bold: false, italic: false, underline: false }) => {
    if (node.nodeType === Node.TEXT_NODE) {
      if (node.textContent) runs.push({ text: node.textContent, ...style });
      return;
    }
    if (!(node instanceof HTMLElement)) return;
    if (node.tagName === 'BR') { runs.push({ text: '', break: true, ...style }); return; }
    const next = {
      bold: style.bold || ['B', 'STRONG'].includes(node.tagName) || Number(getComputedStyle(node).fontWeight) >= 600,
      italic: style.italic || ['I', 'EM'].includes(node.tagName),
      underline: style.underline || node.tagName === 'U',
    };
    node.childNodes.forEach((child) => visit(child, next));
  };
  root.childNodes.forEach((child) => visit(child));
  return runs;
}

function serializeWordBlocks(root: HTMLElement = wordEditor,professional=false) {
  const blocks: unknown[] = [];
  [...root.children].forEach((element) => {
    const tag = element.tagName;
    if (element.classList.contains('mermaid-diagram')) {
      blocks.push({ type: 'paragraph', runs: [{ text: `Mermaid 图表\n${(element as HTMLElement).dataset.source || element.textContent || ''}`, bold: false }] });
    } else if (tag === 'UL' || tag === 'OL') {
      const visitList=(list:Element,level:number)=>{
        [...list.children].filter(child=>child.tagName==='LI').forEach(item=>{
          const clone=item.cloneNode(true) as HTMLElement;
          if(professional)clone.querySelectorAll('ul,ol').forEach(n=>n.remove());
          blocks.push({type:list.tagName==='UL'?'bullet':'number',level:Math.min(3,level),runs:textRuns(clone)});
          if(professional)[...item.children].filter(child=>child.tagName==='UL'||child.tagName==='OL').forEach(child=>visitList(child,level+1));
        });
      };
      visitList(element,0);
    } else if (tag === 'TABLE') {
      const rows = [...element.querySelectorAll(':scope > tbody > tr, :scope > thead > tr, :scope > tr')].map((row) => ({
        cells: [...row.children].map((cell) => ({ runs: textRuns(cell) })),
      }));
      blocks.push({ type: 'table', rows: rows.map((row) => row.cells) });
    } else if ((professional?/^H[1-6]$/:/^H[1-3]$/).test(tag)) blocks.push({ type: 'heading', level: Number(tag.slice(1)), runs: textRuns(element) });
    else blocks.push({ type: 'paragraph', runs: textRuns(element) });
  });
  return blocks;
}

async function serializeWordExportBlocks(root: HTMLElement,professional=false) {
  const blocks: unknown[] = [];
  let total = 0;
  for (const element of [...root.children]) {
    if(element.classList.contains('qy-export-page-break')){blocks.push({type:'page-break'});continue;}
    const visual = element.matches('.qy-rich-block,.mermaid-diagram')
      ? element.querySelector<SVGElement|HTMLImageElement>('svg,img')
      : null;
    const images = visual ? [visual] : [...element.querySelectorAll<HTMLImageElement>('img')];
    if (element instanceof HTMLImageElement) images.unshift(element);
    if (!visual) {
      const wrap = document.createElement('div'); wrap.append(element.cloneNode(true));
      blocks.push(...serializeWordBlocks(wrap,professional));
    }
    for (const image of images) {
      try {
        const data = await rasterizeVisual(image, appShell.dataset.theme === 'dark');
        total += data.length;
        if(total > 40*1024*1024) throw new Error('Word 图片总量超限，请分拆文档');
        blocks.push({type:'image',data});
      } catch(error) {
        if (total > 40*1024*1024) throw error;
        blocks.push({type:'paragraph',runs:[{text:'[图片或图表未能导出：'+(error instanceof Error?error.message:'无法生成快照')+']'}]});
      }
    }
  }
  return blocks;
}

function columnLabel(column: number) {
  let value = column;
  let result = '';
  while (value > 0) { value -= 1; result = String.fromCharCode(65 + (value % 26)) + result; value = Math.floor(value / 26); }
  return result;
}

function excelChangeKey(sheetName: string, row: number, column: number) {
  return `${sheetName}\u0000${row}\u0000${column}`;
}

function renderSheet(index: number) {
  activeSheetIndex = index;
  sheetTabs.querySelectorAll<HTMLButtonElement>('button').forEach((button, buttonIndex) => button.classList.toggle('active', buttonIndex === index));
  excelEditor.innerHTML = '';
  const sheet = excelSheets[index];
  if (!sheet) return;
  const table = document.createElement('table');
  table.className = 'excel-grid';
  const header = document.createElement('tr');
  header.append(document.createElement('th'));
  for (let column = 1; column <= sheet.columnCount; column += 1) {
    const th = document.createElement('th');
    th.textContent = columnLabel(column);
    th.style.width = `${sheet.widths[column - 1] * 7.5}px`;
    header.append(th);
  }
  const thead = document.createElement('thead'); thead.append(header); table.append(thead);
  const tbody = document.createElement('tbody');
  sheet.rows.forEach((row, rowIndex) => {
    const tr = document.createElement('tr');
    const rowHeader = document.createElement('th'); rowHeader.textContent = String(rowIndex + 1); tr.append(rowHeader);
    row.forEach((cell, columnIndex) => {
      const td = document.createElement('td');
      const change = excelChanges.get(excelChangeKey(sheet.name, rowIndex + 1, columnIndex + 1));
      td.contentEditable = 'true';
      td.spellcheck = false;
      td.textContent = change?.value ?? cell.value;
      td.dataset.row = String(rowIndex + 1);
      td.dataset.column = String(columnIndex + 1);
      td.dataset.original = change?.original ?? cell.value;
      td.style.width = `${sheet.widths[columnIndex] * 7.5}px`;
      if (cell.style.bold) td.style.fontWeight = '700';
      if (cell.style.italic) td.style.fontStyle = 'italic';
      if (cell.style.align) td.style.textAlign = cell.style.align;
      if (cell.style.fill) td.style.backgroundColor = cell.style.fill;
      if (cell.style.color) td.style.color = cell.style.color;
      tr.append(td);
    });
    tbody.append(tr);
  });
  table.append(tbody);
  excelEditor.append(table);
  if (sheet.truncated) showToast('表格较大，轻量模式只显示前 500 行、100 列');
  updateStats();scheduleDocumentFind(true,false);
}

function populateSheetTabs() {
  sheetTabs.innerHTML = '';
  excelSheets.forEach((sheet, index) => {
    const button = document.createElement('button');
    button.textContent = sheet.name;
    button.addEventListener('click', () => renderSheet(index));
    sheetTabs.append(button);
  });
}

async function openDocx(filePath: string) {
  const file = await window.qingyue.readDocx(filePath);
  const tab: TabState = {
    id: newTabId(), kind: 'docx', path: file.path, name: file.name, encoding: 'office', dirty: false, largeMode: false,
    docxHtml: DOMPurify.sanitize(file.html), diskVersion:diskVersionOf(file),activeSheetIndex: 0, officeCopyRequired: true, view: 'edit', previewScrollTop: 0,
    cursorLine: 1, cursorColumn: 1, bookmarks: [], annotations: [],
  };
  tabs.push(tab); activateTab(tab.id);
  if (file.warnings.length) showToast(`检测到 ${file.warnings.length} 项 Word 兼容性提示`);
}

async function openXlsx(filePath: string) {
  const file = await window.qingyue.readXlsx(filePath);
  const tab: TabState = {
    id: newTabId(), kind: 'xlsx', path: file.path, name: file.name, encoding: 'office', dirty: false, largeMode: false,
    sheets: file.sheets, diskVersion:diskVersionOf(file),excelChanges: new Map(), activeSheetIndex: 0, officeCopyRequired: true, view: 'edit', previewScrollTop: 0,
    cursorLine: 1, cursorColumn: 1, bookmarks: [], annotations: [],
  };
  tabs.push(tab); activateTab(tab.id);
}

function setDocument(name: string, filePath: string | null, content: string, encoding = 'utf8', largeMode = false, recovered = false,diskVersion?:DiskVersion) {
  return createTextTab(name, filePath, content, encoding, largeMode, recovered,undefined,true,diskVersion);
}

async function confirmBeforeDestructive(message: string): Promise<DestructiveChoice> {
  if (!dirty) return 'discard';
  document.querySelector<HTMLElement>('#confirm-message')!.textContent = message;
  confirmModal.hidden = false;
  return new Promise((resolve) => { confirmResolver = resolve; });
}

async function handleDestructiveAction(message: string, action: () => Promise<void>) {
  const choice = await confirmBeforeDestructive(message);
  if (choice === 'cancel') return;
  if (choice === 'save' && !(await saveCurrent())) return;
  await action();
}

async function openFile(filePath?: string) {
  if(__STUDIO__&&(!flushStudioVisualDraft()||!leaveStudioWorkspace()))return;
  const selected = filePath || await window.qingyue.openDialog();
  if (!selected) return;
  if (__LITE__ && ['.docx', '.xlsx', '.excalidraw', '.mindmap', '.smm', '.xmind', '.mm', '.opml', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.mp3', '.wav', '.m4a', '.ogg', '.flac'].includes(extensionOf(selected))) return showToast('轻量版只打开文本文件；Office、白板、导图及独立媒体请使用完整版');
  const existing = tabs.find((tab) => tab.path?.toLowerCase() === selected.toLowerCase());
  if (existing) return activateTab(existing.id);
  try {
    const extension = extensionOf(selected);
    if (!__LITE__ && ['.excalidraw', '.mindmap', '.smm', '.xmind', '.mm', '.opml', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg', '.mp3', '.wav', '.m4a', '.ogg', '.flac'].includes(extension)) await openCreativeFile(selected);
    else if (!__LITE__ && extension === '.docx') await openDocx(selected);
    else if (!__LITE__ && extension === '.xlsx') await openXlsx(selected);
    else {
      let file: OpenedFile;
      try { file = await window.qingyue.readFile(selected); }
      catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (__LITE__ || !message.includes('超过 32 MB') || !window.confirm(`${message}\n\n是否使用大文件模式打开？预览、折叠和部分语法功能会关闭。`)) throw error;
        file = await window.qingyue.readLargeFile(selected);
      }
      setDocument(file.name, file.path, file.content, file.encoding, Boolean(file.largeMode),false,diskVersionOf(file));
      if (file.largeMode) showToast('已启用大文件模式：关闭预览、自动换行及部分语法分析，以保持流畅');
    }
    rememberRecent(selected);
    showToast(`已打开 ${selected.split(/[\\/]/).pop()}`);
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), 'error');
  }
}

function diskVersionOf(value:unknown):DiskVersion|undefined {
  if(!value||typeof value!=='object')return undefined;
  const v=value as Partial<DiskVersion>;
  return typeof v.revision==='string'&&/^[a-f0-9]{64}$/.test(v.revision)&&typeof v.size==='number'&&Number.isFinite(v.size)&&v.size>=0&&typeof v.modifiedAt==='number'&&Number.isFinite(v.modifiedAt)?{revision:v.revision,size:v.size,modifiedAt:v.modifiedAt}:undefined;
}
const savingTabs=new Set<string>();
const closingTabs=new Set<string>();
let diskCheckRunning=false;
const pathKey=(p:string)=>p.replace(/\\/g,'/').toLowerCase();
function renderDiskConflict(){
  const tab=activeTab(),banner=document.querySelector<HTMLElement>('#file-conflict-banner')!;
  banner.hidden=!tab?.diskConflict;
  document.querySelector<HTMLElement>('#file-conflict-message')!.textContent=tab?.diskConflict||'';
}
function diskConflict(tab:TabState,message:string){
  tab.diskConflict=message;if(activeTab()===tab)renderDiskConflict();
}
function canAutoReload(tab:TabState){
  return !tab.dirty&&!tab.largeMode&&!tab.bookmarks.length&&!tab.annotations.length&&utilityModal.hidden&&settingsModal.hidden&&confirmModal.hidden&&(!__STUDIO__||!pageCanvasTab&&!studioVisualController?.editing());
}
function applyDiskReload(tab:TabState,file:OpenedFile){
  const version=diskVersionOf(file);if(!version||!tab.model)throw Error('磁盘版本校验失败');
  const parsed=readPageAwareMarkdown(file.content,isMarkdownName(tab.name)&&!file.largeMode);
  const uri=monaco.Uri.parse('qingyue:///documents/'+encodeURIComponent(tab.name)+'?tab='+encodeURIComponent(tab.id)+'&reload='+newTabId());
  const next=monaco.editor.createModel(parsed.body,languageFor(tab.name),uri);
  if(__STUDIO__){closeStudioPageCanvas();setStudioVisualMode(false,false);}
  captureActiveTab();closeDocumentFind();
  if(window.speechSynthesis.speaking||speechPaused)stopSpeech();
  const old=tab.model;
  loadingContent=true;
  try{
    tab.model=next;tab.embeddedAssets=parsed.assets;setStoredPageLayout(tab,parsed.canvas,parsed.error);tab.encoding=file.encoding;tab.largeMode=Boolean(file.largeMode);tab.diskVersion=version;tab.lastDiskRead=Date.now();tab.diskConflict=undefined;tab.dirty=false;
    tab.cursorLine=Math.max(1,Math.min(tab.cursorLine,next.getLineCount()));
    tab.cursorColumn=Math.max(1,Math.min(tab.cursorColumn,next.getLineContent(tab.cursorLine).length+1));
    applyTextTab(tab);old.dispose();setDirty(false);updateMarkerCounts();renderDocumentMarkers();
  }finally{loadingContent=false;renderDiskConflict();}
}
async function checkActiveDisk(force=false){
  const tab=activeTab();
  if(diskCheckRunning||appShell.dataset.ready!=='true'||loadingContent||document.hidden||!tab||tab.kind!=='text'||!tab.path||!tab.model||!tab.diskVersion||savingTabs.has(tab.id))return;
  const path=tab.path,model=tab.model,version=tab.diskVersion;
  const current=()=>activeTab()===tab&&tab.path===path&&tab.model===model&&tab.diskVersion===version&&!savingTabs.has(tab.id)&&!closingTabs.has(tab.id);
  diskCheckRunning=true;
  try{
    const stat=await window.qingyue.statFile(path);
    if(!current())return;
    const changed=stat.size!==version.size||stat.modifiedAt!==version.modifiedAt;
    // Fast metadata poll only for active document. Occasionally recheck small
    // documents by content; full raw byte verification also occurs before save.
    const verifyContent=stat.size<=1024*1024&&(force||Date.now()-(tab.lastDiskRead||0)>=30000);
    if(!changed&&!verifyContent&&!tab.diskConflict)return;
    if(tab.largeMode||stat.size>32*1024*1024){
      if(changed)diskConflict(tab,'磁盘文件已变化；大文件不自动重载。请重新读取或另存副本。');
      return;
    }
    const file=await window.qingyue.readFile(path);
    if(!current())return;
    tab.lastDiskRead=Date.now();
    const next=diskVersionOf(file);if(!next)throw Error('磁盘版本校验失败');
    if(next.revision===version.revision){tab.diskVersion=next;tab.diskConflict=undefined;renderDiskConflict();return;}
    if(!canAutoReload(tab)||file.largeMode){
      diskConflict(tab,'外部文件已修改。当前内容与书签、批注或创作状态保留；请选择重新读取或另存副本。');return;
    }
    applyDiskReload(tab,file);showToast('已刷新磁盘文件');
  }catch(error){
    if(current())diskConflict(tab,'磁盘文件暂不可读取或已移动。当前内容未丢失，请重试或另存副本。');
  }finally{diskCheckRunning=false;}
}
async function reloadActiveDisk(){
  const tab=activeTab();
  if(!tab||tab.kind!=='text'||!tab.path||!tab.model||savingTabs.has(tab.id)||closingTabs.has(tab.id)||diskCheckRunning||!utilityModal.hidden||!settingsModal.hidden||!confirmModal.hidden)return;
  if(__STUDIO__&&!flushStudioVisualDraft())return;
  if((tab.dirty||tab.bookmarks.length||tab.annotations.length)&&!window.confirm('重新读取将替换当前编辑内容；未保存文本会先写入本地历史。现有书签和批注保留原行号，可能需要重新定位。继续吗？'))return;
  const model=tab.model,path=tab.path,original=textWithAssets(tab),baseline=tab.diskVersion;
  diskCheckRunning=true;
  try{
    const file=tab.largeMode?await window.qingyue.readLargeFile(path):await window.qingyue.readFile(path);
    if(activeTab()!==tab||tab.model!==model||tab.path!==path||tab.diskVersion!==baseline||textWithAssets(tab)!==original||savingTabs.has(tab.id)||closingTabs.has(tab.id)||!utilityModal.hidden||!settingsModal.hidden||!confirmModal.hidden||(__STUDIO__&&studioVisualController?.editing()))throw Error('读取期间文档已变化，请重试');
    if(tab.dirty&&!await window.qingyue.saveHistory({identity:path,name:tab.name,content:original}))throw Error('未保存内容无法备份，请先另存副本');
    if(activeTab()!==tab||tab.model!==model||tab.path!==path||tab.diskVersion!==baseline||textWithAssets(tab)!==original||savingTabs.has(tab.id)||closingTabs.has(tab.id)||!utilityModal.hidden||!settingsModal.hidden||!confirmModal.hidden||(__STUDIO__&&studioVisualController?.editing()))throw Error('读取期间文档已变化，请重试');
    applyDiskReload(tab,file);showToast('已重新读取磁盘文件');
  }catch(error){showToast(error instanceof Error?error.message:String(error),'error');}
  finally{diskCheckRunning=false;}
}

async function saveCurrent(saveAs = false,copyOnly=false): Promise<boolean> {
  if(__STUDIO__&&(!flushStudioVisualDraft()||!flushStudioPageCanvas()))return false;
  const savingTab=activeTab();
  if(!savingTab){showToast('请先打开或新建文档');return false;}
  if(currentDocumentKind!=='text')return saveOffice(saveAs);
  if(savingTabs.has(savingTab.id)||closingTabs.has(savingTab.id))return false;
  savingTabs.add(savingTab.id);
  const originalPath=savingTab.path,openedAt=studioAiDocumentEpoch;
  let destination=originalPath;
  try{
    if(!destination||saveAs)destination=await window.qingyue.saveAsDialog(copyOnly?copySuggestedName(savingTab.name):currentName==='欢迎使用轻阅.md'?'未命名.md':currentName);
    if(!destination)return false;
    if(__STUDIO__&&openedAt!==studioAiDocumentEpoch){showToast('文档已切换，请重新选择保存位置','error');return false;}
    if(activeTab()!==savingTab||savingTab.path!==originalPath)return false;
    if(savingTab.pageCanvas&&!isMarkdownName(destination)){showToast('带有页面排版的文档请保存为 Markdown（.md）','error');return false;}
    const same=Boolean(originalPath&&pathKey(destination)===pathKey(originalPath));
    if(copyOnly&&same){showToast('请使用不同文件名保存副本','error');return false;}
    if(tabs.some(t=>t!==savingTab&&t.path&&pathKey(t.path)===pathKey(destination!))){showToast('目标文件已在其他标签打开，请更换文件名','error');return false;}
    if(same&&!savingTab.diskVersion){
      diskConflict(savingTab,'缺少原始磁盘版本，已阻止覆盖。请另存副本或重新读取磁盘。');return false;
    }
    if(markdownDocument&&originalPath&&destination.replace(/[\\/][^\\/]*$/,'').toLowerCase()!==originalPath.replace(/[\\/][^\\/]*$/,'').toLowerCase()){
      const relativeImage=md.parse(editor.getValue(),{references:embeddedReferences(savingTab.embeddedAssets)}).some(token=>token.children?.some(child=>child.type==='image'&&isRelativeReference(child.attrGet('src')||'')));
      if(relativeImage&&!window.confirm('此文档仍有外部相对路径图片，跨目录另存可能导致图片失效。建议先在图片资源面板迁移旧图片。继续另存？'))return false;
    }
    const savedContent=textWithAssets(savingTab);
    const result=await window.qingyue.writeFile({path:destination,content:savedContent,encoding:savingTab.encoding,expectedRevision:same?savingTab.diskVersion!.revision:undefined});
    if(!tabs.includes(savingTab))return true;
    const newPath=result.path||destination,newName=result.name||destination.split(/[\\/]/).pop()||savingTab.name;
    const moved=savingTab.path!==newPath||savingTab.name!==newName;
    savingTab.path=newPath;savingTab.name=newName;savingTab.diskVersion=diskVersionOf(result);savingTab.diskConflict=undefined;savingTab.lastDiskRead=Date.now();
    const stillDirty=textWithAssets(savingTab)!==savedContent;
    if(activeTab()===savingTab){currentPath=newPath;currentName=newName;filenameEl.textContent=newName;setDirty(stillDirty);if(moved)renderTabs();renderDiskConflict();if(markdownDocument)renderMarkdown();}
    else{savingTab.dirty=stillDirty;renderTabs();window.qingyue.setDirty(tabs.some(t=>t.dirty));scheduleSessionSave();}
    rememberRecent(newPath);
    if(__STUDIO__){
      // A confirmed save must retire the previous recovery draft. Otherwise a
      // sudden restart during the debounce can reopen stale text over the file.
      // Serialize the actual current state: edits made during the write stay dirty.
      window.clearTimeout(sessionTimer);
      try{await window.qingyue.saveSession(serializeSession());}
      catch{
        scheduleSessionSave();
        showToast('文件已保存，但恢复记录更新失败，正在重试','error');
        return true;
      }
    }
    showToast(savingTab.dirty?'已保存快照，后续修改仍未保存':'文件已保存');return true;
  }catch(error){
    const message=error instanceof Error?error.message:String(error);
    if(message.includes('QY_FILE_CONFLICT')){
      diskConflict(savingTab,'磁盘文件已变化，已阻止覆盖。当前编辑内容保留，请另存副本或重新读取。');
      return false;
    }
    showToast(message,'error');return false;
  }finally{savingTabs.delete(savingTab.id);}
}

async function saveOffice(saveAs=false):Promise<boolean>{
 const tab=activeTab();if(!tab||!tab.path||tab.kind==='text'||savingTabs.has(tab.id)||closingTabs.has(tab.id))return false;
 const sourcePath=tab.path,kind=tab.kind,sourceRevision=tab.diskVersion?.revision;
 savingTabs.add(tab.id);
 try{
  let destination:string|null=sourcePath;
  if(saveAs||officeCopyRequired)destination=await window.qingyue.saveAsDialog(copySuggestedName(tab.name));
  if(!destination||activeTab()!==tab||tab.path!==sourcePath)return false;
  const same=pathKey(destination)===pathKey(sourcePath);
  if(officeCopyRequired&&same){showToast('为保护原文件，请换一个文件名保存副本','error');return false;}
  if(tabs.some(other=>other!==tab&&other.path&&pathKey(other.path)===pathKey(destination!)))throw Error('目标文件已在其他标签打开');
  if((same||kind==='xlsx')&&!sourceRevision)throw Error('缺少原始 Office 文件版本，请关闭并重新打开源文档后编辑');
  captureActiveTab();
  const html=kind==='docx'?wordEditor.innerHTML:undefined,changes=kind==='xlsx'?[...excelChanges.values()]:[];
  const snapshot=kind==='docx'?html:JSON.stringify(changes);
  const result=kind==='docx'?await window.qingyue.writeDocx({path:destination,blocks:serializeWordBlocks(),expectedRevision:same?sourceRevision:undefined}):await window.qingyue.writeXlsx({path:destination,sourcePath,changes,expectedRevision:sourceRevision});
  if(!tabs.includes(tab))return true;
  captureActiveTab();
  const stillDirty=kind==='docx'?tab.docxHtml!==snapshot:JSON.stringify([...(tab.excelChanges||new Map()).values()])!==snapshot;
  tab.path=result.path||destination;tab.name=result.name||destination.split(/[\\/]/).pop()||tab.name;tab.diskVersion=diskVersionOf(result);tab.officeCopyRequired=false;
  if(kind==='xlsx'){
   for(const change of changes){
    const cell=tab.sheets?.find(s=>s.name===change.sheetName)?.rows[change.row-1]?.[change.column-1];if(cell)cell.value=change.value;
    const key=excelChangeKey(change.sheetName,change.row,change.column),pending=tab.excelChanges?.get(key);
    if(pending?.value===change.value)tab.excelChanges?.delete(key);
    else if(pending)pending.original=change.value;
   }
  }
  tab.dirty=stillDirty;
  if(activeTab()===tab){currentPath=tab.path;currentName=tab.name;filenameEl.textContent=tab.name;officeCopyRequired=false;if(kind==='xlsx')excelChanges=new Map(tab.excelChanges||[]);revealButton.hidden=false;setDirty(stillDirty);updateStats();}
  else{renderTabs();window.qingyue.setDirty(tabs.some(item=>item.dirty));scheduleSessionSave();}
  rememberRecent(tab.path);showToast(stillDirty?'已保存快照，后续修改仍未保存':'Office 文件已保存');return true;
 }catch(error){showToast(error instanceof Error?error.message:String(error),'error');return false;}
 finally{savingTabs.delete(tab.id);}
}

function startStudioDocument(content='# 未命名文档\n\n',name='未命名.md'){
  if(!__STUDIO__||!flushStudioVisualDraft()||!leaveStudioWorkspace())return;
  studioWorkspacePanel?.close();
  const tab=setDocument(name,null,content,'utf8');
  if(activeTab()!==tab)return;setDirty(true);pendingStudioFocus={tab,key:'heading:1',offset:-1};setStudioVisualMode(true);
}
function newFile() {
  if(__STUDIO__&&(!flushStudioVisualDraft()||!leaveStudioWorkspace()))return;
  setDocument('未命名.md', null, '', 'utf8');
  applyView('edit');
}

async function formatDocument() {
  if (__LITE__ || !activeTab()) return;
  const language = editor.getModel()?.getLanguageId();
  const before = editor.getValue();
  if (language === 'yaml') {
    try {
      const YAML = await import('yaml');
      const parsed = YAML.parseDocument(before);
      if (parsed.errors.length) throw parsed.errors[0];
      const text = parsed.toString({ indent: 2 });
      if (text !== before) editor.executeEdits('format-yaml', [{ range: editor.getModel()!.getFullModelRange(), text }]);
      showToast(text === before ? '格式已规范，无需修改' : 'YAML 已格式化（缩进与排版）');
    } catch (error) { showToast('YAML 格式错误：' + String(error), 'error'); }
    return;
  }
  if (language === 'json') {
    try {
      const parsed = JSON.parse(editor.getValue());
      editor.executeEdits('format-json', [{ range: editor.getModel()!.getFullModelRange(), text: `${JSON.stringify(parsed, null, 2)}\n` }]);
      showToast(editor.getValue() === before ? '格式已规范，无需修改' : 'JSON 已格式化（缩进与换行）');
      return;
    } catch { /* Let Monaco attempt JSONC-aware formatting. */ }
  }
  const action = editor.getAction('editor.action.formatDocument');
  if (action?.isSupported()) {
    try { await action.run(); showToast(editor.getValue() === before ? '没有格式变化：内容可能已规范，或有语法错误' : '已整理缩进与换行，不改变代码含义'); }
    catch (error) { showToast('格式化失败：' + String(error), 'error'); }
  } else showToast('此格式没有可用的格式化器；支持 JSON/JSONC、JS/TS、CSS、HTML、YAML。Markdown 预览不需要格式化。');
}

function rememberRecent(filePath: string) {
  const recents = JSON.parse(localStorage.getItem('qingyue-recents') || '[]') as string[];
  localStorage.setItem('qingyue-recents', JSON.stringify([filePath, ...recents.filter((item) => item !== filePath)].slice(0, 10)));
}

function showToast(message: string, type: 'normal' | 'error' = 'normal') {
  const region=document.querySelector('#toast-region')!;
  if(__STUDIO__&&type==='normal')region.querySelectorAll('.toast.normal').forEach(previous=>previous.remove());
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  region.append(toast);
  requestAnimationFrame(() => toast.classList.add('visible'));
  window.setTimeout(() => {
    toast.classList.remove('visible');
    window.setTimeout(() => toast.remove(), 220);
  }, 2400);
}

async function toggleFullscreen(force?: boolean) {
  if(__STUDIO__&&studioVisualEnabled){if(!flushStudioVisualDraft())return;setStudioVisualMode(false,false);}
  const enabled = force ?? !(await window.qingyue.getFullscreen());
  if (enabled && (currentDocumentKind !== 'text' || !markdownDocument)) return showToast('请先打开 Markdown 文件');
  if (enabled) {
    viewBeforeFullscreen = currentView;
    setOutlineOpen(false);
    applyView('preview');
    appShell.classList.add('fullscreen-reading');
  } else {
    appShell.classList.remove('fullscreen-reading');
    applyView(viewBeforeFullscreen);
  }
  await window.qingyue.setFullscreen(enabled);
}

let studioAiSettings:ReturnType<NonNullable<typeof studioAiUi>['mountStudioAiSettings']>|undefined;
let settingsLauncher:HTMLElement|null=null;
function setSettingsPage(page:'general'|'ai'){
  if(!__STUDIO__)return;
  const ai=page==='ai',pane=document.querySelector<HTMLElement>('#settings-ai-pane')!;
  if(!ai&&!pane.hidden)studioAiSettings?.reset();
  pane.hidden=!ai;
  document.querySelector<HTMLElement>('#settings-general-pane')!.hidden=ai;
  document.querySelector('#settings-general-tab')!.setAttribute('aria-pressed',String(!ai));
  document.querySelector('#settings-ai-tab')!.setAttribute('aria-pressed',String(ai));
  document.querySelector<HTMLElement>('#settings-scroll')!.scrollTop=0;
  if(ai&&studioAiUi){
    studioAiSettings??=studioAiUi.mountStudioAiSettings(document.querySelector('#settings-ai-mount')!,studioAiModels()!);
    studioAiSettings.open();
  }
}
function closeSettings(restoreFocus=true){
  setSettingsUpdateOpen(false);
  studioAiSettings?.reset();
  settingsModal.hidden=true;
  const launcher=settingsLauncher;settingsLauncher=null;
  if(restoreFocus&&__STUDIO__&&launcher?.isConnected&&launcher.getClientRects().length)launcher.focus({preventScroll:true});
}
async function showSettings(page?:'general'|'ai',trigger?:HTMLElement){
  const opening=settingsModal.hidden;
  if(opening)settingsLauncher=trigger??(document.activeElement instanceof HTMLElement?document.activeElement:null);
  settingsModal.hidden = false;
  if(opening){setSettingsUpdateOpen(false);document.querySelector<HTMLElement>('#settings-scroll')!.scrollTop=0;}
  if(page||opening)setSettingsPage(page??'general');
  if(__STUDIO__&&(page||opening))document.querySelector<HTMLElement>(page==='ai'?'#settings-ai-tab':'#settings-close')!.focus({preventScroll:true});
  document.querySelector<HTMLSelectElement>('#default-view-select')!.value = startupSettings.defaultView;
  document.querySelector<HTMLSelectElement>('#startup-mode-select')!.value = startupSettings.startupMode;
  document.querySelector<HTMLInputElement>('#remember-folder-check')!.checked = startupSettings.rememberFolder;
  const description = document.querySelector<HTMLElement>('#association-description')!;
  const button = document.querySelector<HTMLButtonElement>('#association-button')!;
  try {
    const [status, info, update] = await Promise.all([window.qingyue.getAssociationStatus(), window.qingyue.getAppInfo(), window.qingyue.getUpdateState()]);
    lastAppInfo = info;
    if (tauriLiteMac) {
      document.querySelector<HTMLElement>('#association-status')!.textContent = '由系统管理';
      description.textContent = 'macOS 通过访达的「打开方式」管理默认应用：右键文件 →「打开方式 → 其他应用…」选择轻阅，并勾选「始终以此方式打开」。';
      button.disabled = true;
      document.querySelector<HTMLElement>('#default-apps-button')!.hidden = true;
      document.querySelector<HTMLElement>('#cleanup-associations-button')?.setAttribute('hidden','');
    } else {
    button.dataset.registered = String(status.registered);
    button.textContent = status.registered ? '移除文件关联' : '注册文件关联';
    button.classList.toggle('danger-quiet', status.registered);
    button.classList.toggle('primary', !status.registered);
    const statusLabel=document.querySelector<HTMLElement>('#association-status')!;
    statusLabel.dataset.registered=String(status.registered);
    statusLabel.textContent=status.registered?'已关联':'未关联';
    description.textContent=status.registered?'可在资源管理器中通过“打开方式”打开支持的文件。':info.packaged?'注册后可从资源管理器打开支持的文件。移动或更新程序后可重新注册。':'开发模式不能注册，请使用正式构建。';
    if(__STUDIO__){description.textContent='Studio 预览包暂不注册文件关联，避免影响 Lite 和稳定版。';button.disabled=true;}else button.disabled = !info.packaged;
    }
    document.querySelector<HTMLElement>('#app-version')!.textContent = `${__STUDIO__ ? '轻阅studio' : __LITE__ ? '轻阅 Lite' : '轻阅'} ${info.version} · ${info.portable ? '便携运行' : info.packaged ? '安装版' : '开发模式'}`;
    renderUpdateState(update);
  } catch (error) {
    description.textContent = error instanceof Error ? error.message : String(error);
    document.querySelector<HTMLElement>('#association-status')!.textContent='状态未知';
    button.disabled=true;
  }
}

function setSettingsUpdateOpen(open:boolean){
  document.querySelector<HTMLElement>('#settings-update-popover')!.hidden=!open;
  document.querySelector('#settings-update-toggle')!.setAttribute('aria-expanded',String(open));
}

function updateBytes(value: number) {
  if (!value) return '0 MB';
  return `${(value / 1024 / 1024).toFixed(value > 100 * 1024 * 1024 ? 0 : 1)} MB`;
}

function renderUpdateState(state: UpdateState) {
  lastUpdateState = state;
  const description = document.querySelector<HTMLElement>('#update-description')!;
  const button = document.querySelector<HTMLButtonElement>('#update-button')!;
  const progress = document.querySelector<HTMLElement>('#update-progress')!;
  const progressBar = progress.querySelector<HTMLElement>('span')!;
  const indicator=document.querySelector<HTMLElement>('#update-indicator')!;
  indicator.hidden=__TAURI_LITE__||!state.supported||!['available','ready'].includes(state.status);
  document.querySelector('#settings-update-toggle')!.setAttribute('title',__TAURI_LITE__?'查看新版本（GitHub Releases）':indicator.hidden?'软件更新':'有新版本可用');
  if (__STUDIO__) {description.textContent='Studio 独立预览构建，尚未发布签名更新。';button.textContent='预览版';button.disabled=true;button.dataset.action='disabled';progress.hidden=true;return;}
  if (__TAURI_LITE__) {
    description.textContent = '当前为预览版，暂不支持应用内自动更新。请前往下载页面手动升级。';
    button.textContent = '查看新版本'; button.disabled = false; button.dataset.action = 'releases'; progress.hidden = true; return;
  }
  if (!state.supported) {
    description.textContent = lastAppInfo?.portable
      ? '便携版保留免安装方式，不自动覆盖；可前往发布页下载新版。'
      : '开发模式不检查更新。安装版会识别当前目录并原位升级。';
    button.textContent = lastAppInfo?.portable ? '查看新版本' : '检查更新';
    button.disabled = !lastAppInfo?.portable;
    button.dataset.action = lastAppInfo?.portable ? 'releases' : 'disabled';
    progress.hidden = true;
    return;
  }
  description.textContent = state.status === 'downloading' && state.total
    ? `${state.message} · ${updateBytes(state.transferred)} / ${updateBytes(state.total)}`
    : state.message || `安装目录：${state.installDirectory}；设置保存在独立数据目录，升级不会清空。`;
  progress.hidden = state.status !== 'downloading';
  progressBar.style.width = `${Math.max(0, Math.min(100, state.percent || 0))}%`;
  button.disabled = state.status === 'checking' || state.status === 'downloading';
  button.dataset.action = state.status === 'available' ? 'download' : state.status === 'ready' ? 'install' : 'check';
  button.textContent = state.status === 'available' ? '下载更新' : state.status === 'ready' ? '重启并安装' : state.status === 'checking' ? '检查中…' : state.status === 'downloading' ? '下载中…' : '检查更新';
}

let studioContextualClose:(()=>boolean|void)|null=null;
let studioAiDocumentEpoch=0;
let studioAiLocalAsset:{tab:TabState;epoch:number;id:string;name:string}|undefined;
type StudioAiPin={model:monaco.editor.ITextModel;tracking:monaco.editor.IEditorDecorationsCollection;text:string;sourceCursor?:boolean};
let studioAiPinnedElement:StudioAiPin|null=null;
let studioAiUndoPin:{model:monaco.editor.ITextModel;before:number;after:number;oldLine:number;result:StudioAiPin|null}|null=null;
let studioAiRecentAnchor:(StudioAiPin&{committedAlt:number})|null=null;
let studioWorkspacePanel:ReturnType<typeof import('./studio/workspace-panel').mountStudioWorkspacePanel>|undefined;
function studioWorkspaceActive(){return __STUDIO__&&!utilityModal.hidden&&!!utilityModal.dataset.studioWorkbench;}
function syncStudioWorkspace(){
 if(!__STUDIO__)return;
 const active=studioWorkspaceActive(),card=utilityModal.querySelector<HTMLElement>('.utility-card')!;
 const contextual=active&&utilityModal.dataset.studioContextual==='true';
 appShell.dataset.studioSurface=active?(contextual?'context':(['whiteboard','mindmap'].includes(utilityModal.dataset.studioWorkbench||'')&&!!studioSnapshotTarget()?'scene':utilityModal.dataset.studioWorkbench==='composer'&&innerWidth>=1180?'dock':'page')):'document';
 if(active){card.setAttribute('role',contextual?'dialog':'region');if(contextual)card.setAttribute('aria-modal','true');else card.removeAttribute('aria-modal');utilityModal.dataset.studioSurface=appShell.dataset.studioSurface;const back=document.querySelector<HTMLButtonElement>('#utility-close');if(back){back.setAttribute('aria-label','返回文档');back.title='返回文档';}}
 else{card.setAttribute('role','dialog');card.setAttribute('aria-modal','true');delete utilityModal.dataset.studioSurface;const back=document.querySelector<HTMLButtonElement>('#utility-close');if(back){back.setAttribute('aria-label','关闭窗口');back.title='关闭窗口';}}
 workspaceElement.inert=active&&(appShell.dataset.studioSurface==='page'||contextual);
 for(const selector of ['.topbar','.tab-strip','.viewbar','#studio-rail','.studio-document-rail','#studio-insert-panel']){
  const el=appShell.querySelector<HTMLElement>(selector);if(el)el.inert=contextual;
 }
 for(const key of ['whiteboard','mindmap']){
  const button=appShell.querySelector('[data-studio-module="'+key+'"]');
  if(button){const on=active&&utilityModal.dataset.studioWorkbench===key,opened=appShell.dataset.studioPanel===key;button.setAttribute('aria-expanded',String(on||opened));button.classList.toggle('active',on);}
 }
 if(appShell.dataset.studioSurface==='scene'){const key=utilityModal.dataset.studioWorkbench;studioWorkspacePanel?.close();appShell.querySelector('[data-studio-module="'+key+'"]')?.setAttribute('aria-expanded','true');}else delete appShell.dataset.studioSceneWide;
 const route=active?(['whiteboard','mindmap','image','creative'].includes(utilityModal.dataset.studioWorkbench||'')?'creative':utilityModal.dataset.studioWorkbench):(appShell.dataset.studioHome==='true'||appShell.dataset.empty==='true'?'home':'document');
 for(const button of document.querySelectorAll<HTMLButtonElement>('[data-studio-nav]')){const selected=button.dataset.studioNav===route;button.classList.toggle('active',selected);if(selected)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');}
 if(!active){activeStudioExit=null;delete utilityModal.dataset.studioWorkbench;delete utilityModal.dataset.studioContextual;}
 requestAnimationFrame(()=>editor.layout());
}
function leaveStudioWorkspace(){
 if(!studioWorkspaceActive())return true;
 if(utilityModal.dataset.studioContextual==='true'&&studioContextualClose)return studioContextualClose()!==false;
 let state:'clean'|'dirty'|'busy';
 try{state=activeStudioExit?.()||'clean';}catch{state='dirty';}
 if(state==='busy'){showToast('正在生成或保存，请完成当前操作后再切换');return false;}
 if(state==='dirty'&&!window.confirm('当前工作区还有未应用或未保存的修改。离开将放弃这些草稿，已保存的文档不受影响。确定离开吗？'))return false;
 activeUtilityCleanup?.();activeUtilityCleanup=null;activeStudioExit=null;utilityModal.hidden=true;syncStudioWorkspace();return true;
}
function showStudioWorkspace(title:string,kind:string,contextual=false){
 const content=showUtility(title);pendingStudioFocus=null;setStudioHome(false);utilityModal.dataset.studioWorkbench=kind;
 if(contextual)utilityModal.dataset.studioContextual='true';
 syncStudioWorkspace();return content;
}
function showUtility(title: string) {
  const wasClosed=utilityModal.hidden,focused=document.activeElement;
  if(__STUDIO__&&!leaveStudioWorkspace())throw Error('当前工作区有未完成的操作');
  if(__STUDIO__&&wasClosed)restoreUtilityFocus={element:menuUtilityOpener??(focused instanceof HTMLElement&&focused!==document.body?focused:null),tabId:activeTab()?.id??null};
  activeUtilityCleanup?.(); activeUtilityCleanup = null;activeStudioExit=null;
  utilityModal.querySelector('.utility-card')?.classList.remove('wide');
  utilityModal.querySelector('.utility-card')?.classList.remove('creative-card','shortcut-card','studio-card');
  utilityTitle.textContent = title;
  utilityContent.innerHTML = '';
  utilityModal.hidden = false;
  if(__STUDIO__){delete utilityModal.dataset.studioWorkbench;syncStudioWorkspace();requestAnimationFrame(()=>{if(!utilityModal.hidden)utilityTitle.focus({preventScroll:true});});}
  return utilityContent;
}

function currentIdentity() {
  return currentPath || activeTabId || currentName;
}

async function showHistory() {
  const tab=activeTab();if(!tab||tab.kind!=='text')return showToast('请先打开要查看历史的文档');
  if(__STUDIO__&&!flushStudioVisualDraft())return;
  const identity=currentIdentity(),host=showUtility(`历史版本 · ${tab.name}`);
  const panel=document.createElement('div');panel.innerHTML='<div class="utility-empty" role="status">正在读取历史版本…</div>';host.replaceChildren(panel);
  const live=()=>panel.isConnected&&!utilityModal.hidden&&activeTab()===tab;
  try{
    const items=await window.qingyue.listHistory(identity);
    if(!live())return;
    panel.replaceChildren();
    if(!items.length){panel.innerHTML='<div class="utility-empty">暂无历史版本。编辑约 5 秒后会自动生成快照。</div>';return;}
    for(const item of items){
      const row=document.createElement('div');row.className='utility-row';
      const time=document.createElement('span'),name=document.createElement('span');
      time.textContent=new Date(item.timestamp).toLocaleString();name.textContent=item.name;
      const restore=document.createElement('button');restore.type='button';restore.className='button ghost';restore.textContent='恢复到新标签';
      restore.onclick=async()=>{
        if(!live()||restore.disabled)return;
        restore.disabled=true;
        try{
          const snapshot=await window.qingyue.readHistory({identity,file:item.file});
          if(!live())return;
          utilityModal.hidden=true;
          createTextTab(isMarkdownName(snapshot.name)?snapshot.name.replace(/(\.[^.]+)$/,'-恢复$1'):`${snapshot.name}-恢复`,null,snapshot.content,'utf8',false,true);
        }catch(error){if(live())showToast('无法恢复历史版本：'+String(error),'error');}
        finally{if(live())restore.disabled=false;}
      };
      row.append(time,name,restore);panel.append(row);
    }
  }catch(error){
    if(live()){const message=document.createElement('p');message.className='diagnostic-error';message.setAttribute('role','alert');message.textContent='无法读取历史版本：'+String(error);panel.replaceChildren(message);}
  }
}

function toggleBookmarkAtCurrentLine() {
  const tab = activeTab();
  if (!tab || tab.kind !== 'text') return showToast('当前文件不支持书签');
  const line = currentReviewLine();
  const existing = tab.bookmarks.indexOf(line);
  if (existing >= 0) { tab.bookmarks.splice(existing, 1); showToast(`已移除第 ${line} 行书签`); }
  else { tab.bookmarks.push(line); tab.bookmarks.sort((a, b) => a - b); showToast(`已添加第 ${line} 行书签`); }
  renderDocumentMarkers(); scheduleSessionSave();
}

function showBookmarks() {
  const tab = activeTab();
  if (!tab || tab.kind !== 'text') return showToast('当前文件不支持书签');
  const line = currentReviewLine();
  const content = showUtility(`书签管理 · ${currentName}`);
  const actions = document.createElement('div'); actions.className = 'utility-manager-bar';
  const currentBookmarked = tab.bookmarks.includes(line);
  actions.innerHTML = `<span>当前光标：第 ${line} 行</span>`;
  const toggle = document.createElement('button'); toggle.className = currentBookmarked ? 'button danger-quiet' : 'button primary';
  toggle.textContent = currentBookmarked ? '移除当前位置书签' : '添加当前位置书签';
  toggle.addEventListener('click', () => {
    if (currentBookmarked) tab.bookmarks = tab.bookmarks.filter((item) => item !== line); else tab.bookmarks.push(line);
    tab.bookmarks.sort((a, b) => a - b); renderDocumentMarkers(); scheduleSessionSave(); showBookmarks();
  });
  actions.append(toggle); content.append(actions);
  if (!tab.bookmarks.length) content.insertAdjacentHTML('beforeend', '<div class="utility-empty">当前文档没有书签。先把光标放到目标行，再点击“添加当前位置书签”。</div>');
  tab.bookmarks.forEach((bookmarkLine) => {
    const row = document.createElement('div'); row.className = 'utility-row marker-row';
    row.innerHTML = `<i class="codicon codicon-bookmark marker-icon bookmark"></i><div class="marker-copy"><strong>第 ${bookmarkLine} 行</strong><span>${escapeHtml(tab.model?.getLineContent(bookmarkLine).trim().slice(0, 120) || '空行')}</span></div>`;
    const jump = document.createElement('button'); jump.className = 'button ghost'; jump.textContent = '跳转';
    jump.addEventListener('click', () => jumpToSourceLine(bookmarkLine));
    const remove = document.createElement('button'); remove.className = 'button danger-quiet'; remove.textContent = '删除';
    remove.addEventListener('click', () => { tab.bookmarks = tab.bookmarks.filter((item) => item !== bookmarkLine); renderDocumentMarkers(); scheduleSessionSave(); showBookmarks(); });
    row.append(jump, remove); content.append(row);
  });
}

function startQuickAnnotation() {
  showAnnotations();
  requestAnimationFrame(() => utilityContent.querySelector<HTMLTextAreaElement>('.annotation-composer textarea')?.focus());
}

function showAnnotations() {
  const tab = activeTab();
  if (!tab || tab.kind !== 'text') return showToast('当前文件不支持批注');
  const content = showUtility(`文档批注 · ${currentName}`);
  const currentLine = currentReviewLine();
  const composer = document.createElement('div'); composer.className = 'annotation-composer';
  composer.innerHTML = `<label>给第 ${currentLine} 行添加批注<textarea placeholder="记录想法、疑问或待办事项"></textarea></label><button class="button primary">添加批注</button>`;
  composer.querySelector('button')!.addEventListener('click', () => {
    const input = composer.querySelector('textarea')!;
    if (!input.value.trim()) return;
    tab.annotations.push({ id: newTabId(), line: currentLine, text: input.value.trim(), createdAt: Date.now() });
    renderDocumentMarkers(); scheduleSessionSave(); showAnnotations();
  });
  content.append(composer);
  if(__STUDIO__&&tab.annotations.length){
    const tools=document.createElement('div');tools.className='studio-annotation-tools';const hint=document.createElement('span');hint.textContent='复制批注及当前行上下文，交给外部 Agent；不会自动发送文档。';
    const copy=document.createElement('button');copy.type='button';copy.id='studio-copy-annotation-tasks';copy.className='button ghost';copy.textContent='复制修改任务';
    copy.addEventListener('click',async()=>{try{const {annotationTasks}=await import('./studio/annotation-tasks.mjs');if(activeTab()!==tab||!tab.model)throw Error('文档已切换');const text=annotationTasks(tab.name,tab.model.getValue(),tab.annotations);await navigator.clipboard.writeText(text);showToast('已复制修改任务');}catch(error){showToast(String(error),'error');}});tools.append(hint,copy);content.append(tools);
  }
  if (!tab.annotations.length) content.insertAdjacentHTML('beforeend', '<div class="utility-empty">暂无批注。</div>');
  tab.annotations.forEach((note) => {
    const row = document.createElement('div'); row.className = 'utility-row marker-row';
    const validLine=!!tab.model&&Number.isInteger(note.line)&&note.line>=1&&note.line<=tab.model.getLineCount();
    const source = validLine ? tab.model!.getLineContent(note.line).trim().slice(0, 100) || '空行' : '行定位已失效，请人工确认';
    row.innerHTML = `<i class="codicon codicon-comment-discussion marker-icon annotation"></i><div class="marker-copy"><strong>第 ${note.line} 行 · ${new Date(note.createdAt).toLocaleString()}</strong><span>${escapeHtml(source)}</span><em>${escapeHtml(note.text)}</em></div>`;
    const jump = document.createElement('button'); jump.className = 'button ghost'; jump.textContent = '跳转';
    jump.addEventListener('click', () => jumpToSourceLine(note.line));
    const edit = document.createElement('button'); edit.className = 'button ghost'; edit.textContent = '编辑';
    edit.addEventListener('click', () => { const next = window.prompt('编辑批注', note.text); if (next?.trim()) { note.text = next.trim(); renderDocumentMarkers(); scheduleSessionSave(); showAnnotations(); } });
    const remove = document.createElement('button'); remove.className = 'button danger-quiet'; remove.textContent = '删除';
    remove.addEventListener('click', () => { tab.annotations = tab.annotations.filter((item) => item.id !== note.id); renderDocumentMarkers(); scheduleSessionSave(); showAnnotations(); });
    row.append(jump, edit, remove); content.append(row);
  });
}

function showHelp() {
  const content = showUtility('轻阅使用帮助');
  content.innerHTML = `
    <div class="help-grid">
      <section><i class="codicon codicon-files"></i><div><h3>打开与管理</h3><p>拖入文件，或按 <kbd>Ctrl+O</kbd> 打开。文件夹面板可搜索文件名以及${__LITE__ ? '文本' : '文本、Word、Excel'}内容。</p></div></section>
      <section><i class="codicon codicon-search"></i><div><h3>当前文档搜索</h3><p>阅读、分栏、编辑及全屏均可 Ctrl+F；所有命中高亮，Enter / F3 下一处，Shift+Enter / Shift+F3 上一处，Esc 清除。分栏可选择阅读或源码定位，Aa 区分大小写。</p></div></section>
      <section><i class="codicon codicon-preview"></i><div><h3>阅读与缩放</h3><p>Markdown 可切换分栏、阅读和全屏。按住 Ctrl 滚轮，或使用右下角按钮缩放。</p></div></section>
      <section><i class="codicon codicon-bookmark"></i><div><h3>书签与批注</h3><p>先把光标放到目标行，再打开书签或批注管理器。列表可跳转、编辑和删除。</p></div></section>
      <section><i class="codicon codicon-history"></i><div><h3>启动与恢复</h3><p>设置中可保存默认布局、选择空白/无文档/恢复历史启动，并选择记住文件夹。全新启动不删除恢复快照，可点“恢复上次标签”找回。</p></div></section>
      <section><i class="codicon codicon-unmute"></i><div><h3>朗读</h3><p>点击“朗读”选择系统语音并拖动进度。未选文字时，从当前可见段落或编辑光标处开始。</p></div></section>
      <section><i class="codicon codicon-keyboard"></i><div><h3>阅读按键</h3><p><kbd>←</kbd>/<kbd>→</kbd>、<kbd>PageUp</kbd>/<kbd>PageDown</kbd> 整页翻阅；<kbd>↑</kbd>/<kbd>↓</kbd> 小幅滚动。</p></div></section>
      ${__LITE__ ? '<section><i class="codicon codicon-edit"></i><div><h3>轻量编辑</h3><p>使用精简文本编辑器，不加载 IDE 语言服务。Ctrl+F 查找，Enter 下一处，Shift+Enter 上一处；单文件上限 32 MB。</p></div></section>' : '<section><i class="codicon codicon-symbol-color"></i><div><h3>白板与导图</h3><p>'+(__STUDIO__?'从右侧栏新建白板、思维导图。也可点「打开」打开已有画布、图片或音频。':'点击顶部调色板图标，新建本地白板、思维导图，或打开图片和音频。')+' 所有内容都保存在本机。</p></div></section>'}
      <section><i class="codicon codicon-attach"></i><div><h3>插入附件</h3><p>在 Markdown 中点击回形针、拖入图片或粘贴截图，图片默认内嵌保存；音频和其他附件仍使用同名 .assets 文件夹。</p></div></section>
    </div>
    <div class="shortcut-grid">
      <span><kbd>${shortcutDisplay(shortcutFor('bookmark'))}</kbd> 添加/移除书签</span><span><kbd>${shortcutDisplay(shortcutFor('annotation'))}</kbd> 快速批注</span>
      <span><kbd>${shortcutDisplay(shortcutFor('viewEdit'))} / ${shortcutDisplay(shortcutFor('viewSplit'))} / ${shortcutDisplay(shortcutFor('viewPreview'))}</kbd> 编辑/分栏/阅读</span><span><kbd>${shortcutDisplay(shortcutFor('projectSearch'))}</kbd> 文件夹搜索</span>
      ${__LITE__ ? '' : `<span><kbd>${shortcutDisplay(shortcutFor('diff'))}</kbd> 文件对比</span>`}<span><kbd>${shortcutDisplay(shortcutFor('export'))}</kbd> 导出</span>
      <span><kbd>${shortcutDisplay(shortcutFor('speech'))}</kbd> 朗读设置</span><span><kbd>${shortcutDisplay(shortcutFor('closeTab'))}</kbd> 关闭当前标签</span>
      <span><kbd>${shortcutDisplay(shortcutFor('nextTab'))}</kbd> 下一个标签</span><span><kbd>${shortcutDisplay(shortcutFor('help'))}</kbd> 打开帮助</span>
    </div>`;
}

function runShortcutCommand(id: string) {
  if(__STUDIO__&&!leaveStudioWorkspace())return;
  if (id === 'open') void openFile();
  else if (id === 'save') void saveCurrent(false);
  else if (id === 'saveAs') void saveCurrent(true);
  else if (id === 'new') {if(__STUDIO__)startStudioDocument();else newFile();}
  else if (id === 'bookmark') toggleBookmarkAtCurrentLine();
  else if (id === 'annotation') startQuickAnnotation();
  else if (id === 'diff') void compareCurrent();
  else if (id === 'export') showExportMenu();
  else if (id === 'speech') showSpeechPanel();
  else if (id === 'history') void showHistory();
  else if (id === 'outline') setOutlineOpen(!outlinePanel.classList.contains('open'));
  else if (id === 'projectSearch') { setProjectOpen(true); requestAnimationFrame(() => document.querySelector<HTMLInputElement>('#project-query')?.focus()); }
  else if (id === 'viewEdit') applyView('edit');
  else if (id === 'viewSplit') applyView('split');
  else if (id === 'viewPreview') applyView('preview');
  else if (id === 'closeTab') void closeTabs([activeTabId]);
  else if (id === 'nextTab' || id === 'previousTab') {
    if (tabs.length < 2) return;
    const index = tabs.findIndex((tab) => tab.id === activeTabId);
    const direction = id === 'previousTab' ? -1 : 1;
    activateTab(tabs[(index + direction + tabs.length) % tabs.length].id);
  } else if (id === 'format') formatDocument();
  else if (id === 'fullscreen') void toggleFullscreen();
  else if (id === 'help') showHelp();
}

function showShortcutManager() {
  closeSettings(false);
  const content = showUtility('自定义快捷键');
  utilityModal.querySelector('.utility-card')?.classList.add('wide','shortcut-card');
  const values: Record<string, string> = Object.fromEntries(shortcutCommands.map((item) => [item.id, shortcutFor(item.id)]));
  content.innerHTML = `<p class="shortcut-manager-hint">点击输入框设置组合键，仅在轻阅内生效；重复组合会被阻止。</p><div class="shortcut-manager">${shortcutCommands.map((item) => `<label><span>${escapeHtml(item.label)}</span><input class="shortcut-capture" data-shortcut-id="${item.id}" readonly value="${escapeHtml(shortcutDisplay(values[item.id]))}" title="点击后按下快捷键"></label>`).join('')}</div><p class="shortcut-manager-status" id="shortcut-manager-status"></p><div class="modal-actions"><button class="button ghost" id="shortcut-reset">恢复默认</button><button class="button primary" id="shortcut-save">保存快捷键</button></div>`;
  const status = content.querySelector<HTMLElement>('#shortcut-manager-status')!;
  const refreshInputs = () => content.querySelectorAll<HTMLInputElement>('.shortcut-capture').forEach((input) => { input.value = shortcutDisplay(values[input.dataset.shortcutId!]); });
  content.querySelectorAll<HTMLInputElement>('.shortcut-capture').forEach((input) => input.addEventListener('keydown', (event) => {
    event.preventDefault(); event.stopPropagation();
    const signature = shortcutSignature(event);
    if (!signature) return;
    const duplicate = Object.entries(values).find(([id, value]) => id !== input.dataset.shortcutId && value === signature);
    if (duplicate) {
      const definition = shortcutCommands.find((item) => item.id === duplicate[0]);
      status.textContent = `“${shortcutDisplay(signature)}”已用于“${definition?.label || duplicate[0]}”，请选择其他组合。`;
      status.classList.add('error'); return;
    }
    values[input.dataset.shortcutId!] = signature; input.value = shortcutDisplay(signature);
    status.textContent = `已设置 ${shortcutDisplay(signature)}，点击“保存快捷键”生效。`; status.classList.remove('error');
  }));
  content.querySelector('#shortcut-reset')!.addEventListener('click', () => {
    shortcutCommands.forEach((item) => { values[item.id] = item.defaultShortcut; }); refreshInputs(); status.textContent = '已恢复默认组合，点击保存后生效。'; status.classList.remove('error');
  });
  content.querySelector('#shortcut-save')!.addEventListener('click', () => {
    const overrides = Object.fromEntries(shortcutCommands.filter((item) => values[item.id] !== item.defaultShortcut).map((item) => [item.id, values[item.id]]));
    localStorage.setItem('qingyue-shortcuts', JSON.stringify(overrides)); utilityModal.hidden = true; showToast('快捷键已保存');
  });
}

function syncAuthoringLayout(){
 if(!findPanel.hidden)placeDocumentFind();
 if(!__STUDIO__)return;
 const shell=document.querySelector<HTMLElement>('#studio-authoring-layout')!;
 const paged=!!pageCanvasTab;
 shell.hidden=!studioVisualEnabled||!markdownDocument||appShell.dataset.studioHome==='true';
 shell.querySelector('#studio-flow-mode')!.setAttribute('aria-pressed',String(!paged));
 shell.querySelector('#studio-page-mode')!.setAttribute('aria-pressed',String(paged));
 shell.querySelector<HTMLElement>('#studio-page-action-slot')!.hidden=!paged;
 if(!paged)shell.querySelector<HTMLDetailsElement>('#studio-page-settings')!.open=false;
 appShell.dataset.studioPage=String(paged);
}
function flushStudioPageCanvas(){return !pageCanvasTab||flushStudioVisualDraft();}
function studioDocumentBlocks(){return studioPagination?.documentFlowBlocks(preview)??Array.from(preview.children) as HTMLElement[];}
function toggleLayoutAnchor(){
 const top=previewScroll.getBoundingClientRect().top+8;
 return studioDocumentBlocks().find(node=>node.dataset.qyLine&&node.getBoundingClientRect().bottom>top);
}
function restoreLayoutAnchor(anchor?:HTMLElement){
 if(anchor?.isConnected)previewScroll.scrollTo({top:previewScroll.scrollTop+anchor.getBoundingClientRect().top-previewScroll.getBoundingClientRect().top-16,behavior:'instant'});
}
function closeStudioPageCanvas(){
 if(!pageCanvasTab)return;
 pendingStudioFocus=null;
 const anchor=toggleLayoutAnchor();
 pageCanvasController?.dispose();pageCanvasController=null;pageCanvasTab=null;preview.style.removeProperty('--qy-sheet-zoom-override');
 zoomLabel.textContent=Math.round(previewZoom*100)+'%';
 syncAuthoringLayout();updateStats();syncStudioWritingHint();restoreLayoutAnchor(anchor);
 if(!findPanel.hidden)refreshDocumentFind(pendingFindReset,pendingFindJump);
}
function openStudioPageCanvas(){
 const tab=activeTab();
 if(pageCanvasTab||!studioPagination||!tab?.model||!markdownDocument||tab.largeMode||!studioVisualEnabled)return;
 if(!flushStudioVisualDraft()||!leaveStudioWorkspace())return;
 pendingStudioFocus=null;
 if(previewStale||renderTimer)renderMarkdown();
 const anchor=toggleLayoutAnchor();
 pageCanvasTab=tab;syncAuthoringLayout();
 pageCanvasController=studioPagination.mountDocumentPagination(preview,previewScroll,()=>studioPagePreferences,()=>studioVisualController?.editing()??false,(count,overflow,nodesMoved)=>{
  // Moving a table row collapses the live DOM Range used for its highlight.
  // Rebuild after the actual move instead of re-debouncing during layout.
  if(nodesMoved&&!findPanel.hidden)refreshDocumentFind(pendingFindReset,pendingFindJump);
  pageStats={count,overflow};updateStats();paintStudioInsertionCaret();
  const override=preview.style.getPropertyValue('--qy-sheet-zoom-override');
  zoomLabel.textContent=override?Math.round(Number(override)*100)+'%':'适合宽度';
 });
 restoreLayoutAnchor(anchor);
 if(!tab.showedLegacyLayoutNotice&&(tab.pageCanvasError||tab.pageCanvas)){
  tab.showedLegacyLayoutNotice=true;
  showToast(tab.pageCanvasError?'旧画布记录无法读取，原记录已保留，分页视图只显示正文。':'旧自由画布记录仍保存在文档中，分页视图按正文顺序显示。');
 }
}
function bindStudioPageSettings(){
 if(!pagePlan)return;
 const paper=document.querySelector<HTMLSelectElement>('#studio-page-paper')!,orientation=document.querySelector<HTMLSelectElement>('#studio-page-orientation')!,margin=document.querySelector<HTMLSelectElement>('#studio-page-margin')!;
 paper.value=studioPagePreferences.paper;orientation.value=studioPagePreferences.orientation;margin.value=String(studioPagePreferences.marginMm);
 for(const control of [paper,orientation,margin])control.addEventListener('change',()=>{
  if(!flushStudioVisualDraft()){paper.value=studioPagePreferences.paper;orientation.value=studioPagePreferences.orientation;margin.value=String(studioPagePreferences.marginMm);return;}
  studioPagePreferences=pagePlan!.pagePreferences({paper:paper.value,orientation:orientation.value,marginMm:Number(margin.value)});
  localStorage.setItem('qingyue-page-preferences',JSON.stringify(studioPagePreferences));pageCanvasController?.layout();
 });
 const details=document.querySelector<HTMLDetailsElement>('#studio-page-settings')!;
 details.addEventListener('keydown',event=>{if(event.key==='Escape'&&details.open){event.preventDefault();event.stopPropagation();details.open=false;details.querySelector('summary')?.focus();}});
 document.addEventListener('pointerdown',event=>{if(details.open&&event.target instanceof Node&&!details.contains(event.target))details.open=false;});
 document.querySelector('#studio-page-break-button')?.addEventListener('click',()=>{
  const tab=activeTab(),model=tab?.model;
  const line=studioReviewAnchor&&studioReviewAnchor.model===model?studioReviewAnchor.tracking.getRange(0)?.startLineNumber:undefined;
  if(tab&&model&&line!==undefined&&!currentStudioWritingAnchor()?.boundary){
   const target=studioPagination?.documentBlockAt(preview,preview.querySelector('[data-qy-source-line="'+line+'"],[data-qy-line="'+line+'"]'));
   if(target?.dataset.qyLine)studioWritingAnchor={tab,line:Number(target.dataset.qyLine),version:model.getVersionId(),boundary:{before:false}};
  }
  void appendStudioVisualText(pagePlan!.PAGE_BREAK_MARKDOWN,'');
 });
}

type StudioBlockContext={kind:string;line:number;summary:string;editing?:boolean;format?:boolean;action?:HTMLButtonElement};
let studioInspectorOpen=false,studioBlockContext:StudioBlockContext|null=null;
let studioWritingAnchor:{tab:NonNullable<ReturnType<typeof activeTab>>;line:number;version:number;boundary?:{before:boolean}}|null=null;
function currentStudioWritingAnchor(){
 const tab=activeTab();
 return studioWritingAnchor&&studioWritingAnchor.tab===tab&&tab?.model?.getVersionId()===studioWritingAnchor.version?studioWritingAnchor:null;
}
function paintStudioInsertionCaret(){
 preview.querySelector('#studio-insertion-caret')?.remove();
 const saved=currentStudioWritingAnchor();
 if(!studioVisualEnabled||!saved?.boundary||previewStale||appShell.dataset.studioHome==='true')return;
 const block=studioDocumentBlocks().find(el=>Number(el.dataset.qyLine)===saved.line);
 const afterBreak=block?.classList.contains('studio-page-break')&&!saved.boundary.before;
 const empty=afterBreak?block?.nextElementSibling?.querySelector<HTMLElement>('.studio-document-sheet-body'):null;
 const r=(empty??block)?.getBoundingClientRect(),canvas=preview.getBoundingClientRect();
 const caret=document.createElement('i');caret.id='studio-insertion-caret';caret.className='studio-insertion-caret qy-rich-export';caret.setAttribute('aria-hidden','true');
 if(r){const edge=empty||saved.boundary.before?r.top:r.bottom,scale=canvas.width/Math.max(1,preview.offsetWidth)||1;caret.style.top=((edge-canvas.top)/scale+(saved.boundary.before?-11:7))+'px';
 if(pageCanvasTab){const area=empty??studioPagination?.documentBlockArea(preview,block);if(area)caret.style.insetInlineStart=((area.getBoundingClientRect().left-canvas.left)/scale)+'px';}}
 else caret.style.top=getComputedStyle(preview).paddingTop;
 preview.append(caret);
}
let studioWritingDropLabel:string|null=null;
function syncStudioWritingLabel(){
 const hint=document.querySelector<HTMLElement>('#studio-writing-target');
 if(hint){
  if(studioWritingDropLabel){
   hint.dataset.dragTarget='true';
   hint.textContent='拖放：'+studioWritingDropLabel;
   hint.title='松开鼠标，插入到'+studioWritingDropLabel;
   return;
  }
  delete hint.dataset.dragTarget;
  const anchor=currentStudioWritingAnchor(),line=anchor?.line,side=anchor?.boundary?.before?'前':'后';
  hint.textContent=line?'插入：第 '+line+' 行所在块'+side:'插入：文档末尾';
  hint.title=line?'插入到第 '+line+' 行所在内容块之'+side:'未选中内容块，插入到文档末尾';
 }
}
function syncStudioWritingHint(){
 syncStudioWritingLabel();
 paintStudioInsertionCaret();
}
function setStudioHome(open:boolean){
 if(!__STUDIO__)return;
 if(open&&(!flushStudioVisualDraft()||!flushStudioPageCanvas()))return;
 if(open){closeStudioPageCanvas();studioWorkspacePanel?.close();}
 appShell.dataset.studioHome=String(open);
 syncAuthoringLayout();paintStudioInsertionCaret();
 document.querySelectorAll<HTMLButtonElement>('[data-studio-nav]').forEach(b=>{
  const selected=b.dataset.studioNav===(open||appShell.dataset.empty==='true'?'home':'document');
  b.classList.toggle('active',selected);if(selected)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
 });
 if(!open)requestAnimationFrame(()=>editor.layout());
}
function syncStudioInspector(){
 if(!__STUDIO__)return;
 const panel=document.querySelector<HTMLElement>('#studio-inspector');if(!panel)return;
 panel.hidden=!studioVisualEnabled||!studioInspectorOpen;
 appShell.dataset.studioInspector=String(!panel.hidden);
 const entry=document.querySelector<HTMLButtonElement>('#studio-shell-properties');
 if(entry){
  entry.setAttribute('aria-pressed',String(!panel.hidden));
  entry.disabled=!studioVisualEnabled;entry.title=studioVisualEnabled?'查看所选块的属性':'切换到「创作」后可查看块属性';
 }
}
function showStudioBlock(block:StudioBlockContext|null){
 if(!__STUDIO__)return;
 studioBlockContext=block;
 if(block){
  const tab=activeTab();if(tab?.model)studioWritingAnchor={tab,line:block.line,version:tab.model.getVersionId()};
 }
 syncStudioWritingHint();
 document.querySelectorAll<HTMLButtonElement>('[data-studio-inline-format]').forEach(button=>button.disabled=!block?.format);
 const q=(id:string)=>document.querySelector<HTMLElement>('#studio-inspector-'+id)!;
 if(!q('kind'))return;
 q('kind').textContent=block?block.kind+' · 第 '+block.line+' 行':'文档';
 q('summary').textContent=block?.summary||'双击正文，或选择图表、导图以编辑当前内容。';
 q('component').hidden=!block?.action;
 q('source').hidden=!block;
}
function mountStudioShellActions(){
 const click=(id:string,fn:()=>void)=>document.querySelector('#'+id)?.addEventListener('click',fn);
 // Relocate the original controls instead of cloning them. Every command
 // keeps one DOM identity, one handler, and one keyboard command mapping.
 const navigation:Record<string,string>={publish:'studio-shell-publish',settings:'settings-button',help:'help-button'};
 for(const placeholder of document.querySelectorAll<HTMLButtonElement>('[data-studio-nav]')){
  const key=placeholder.dataset.studioNav!,id=navigation[key];
  if(!id)continue;
  const button=document.querySelector<HTMLButtonElement>('#'+id);if(!button)continue;
  button.className='studio-rail-item';button.dataset.studioNav=key;
  button.title=placeholder.title;button.setAttribute('aria-label',placeholder.textContent?.trim()||placeholder.title);
  button.replaceChildren(...Array.from(placeholder.childNodes));placeholder.replaceWith(button);
  if(key==='publish')button.id='studio-publish-button';
 }
 document.querySelector('#studio-shell-new')?.remove();
 const top=document.querySelector<HTMLElement>('.top-actions')!;
 const makeMenu=(id:string,label:string)=>{
  const menu=document.createElement('details');menu.className='studio-command-menu studio-shell-menu';menu.id=id;
  menu.innerHTML='<summary><i class="codicon codicon-ellipsis" aria-hidden="true"></i></summary><div class="studio-command-list" role="group"></div>';
  menu.querySelector('summary')!.setAttribute('aria-label',label);menu.querySelector('summary')!.title=label;
  menu.querySelector('.studio-command-list')!.setAttribute('aria-label',label);
  return menu;
 };
 const more=makeMenu('studio-command-menu','更多文档工具');
 const commands=more.querySelector<HTMLElement>('.studio-command-list')!;
 const workspaceActions=document.createElement('nav');workspaceActions.className='studio-workspace-actions';
 workspaceActions.setAttribute('role','group');workspaceActions.setAttribute('aria-label','工作区工具');
 top.before(workspaceActions);
 const quickDoc=document.createElement('div');quickDoc.className='studio-document-actions';
 quickDoc.setAttribute('role','group');quickDoc.setAttribute('aria-label','阅读与批注');
 const avatar=document.createElement('button');avatar.type='button';avatar.id='studio-workspace-avatar';avatar.className='studio-account-avatar';
 avatar.title='更换工作区头像';avatar.setAttribute('aria-label',avatar.title);
 studioProfiles?.mountWorkspaceAvatar(avatar,()=>showUtility('工作区头像'),()=>!utilityModal.hidden);
 const secondary:Record<string,string>={'tab-menu-button':'标签页管理',
  'project-button':'文件夹','outline-button':'文档目录','document-search-button':'文档搜索','studio-shell-properties':'块属性',
  'format-button':'格式化源码','validate-button':'结构校验','bookmark-button':'书签','annotation-button':'批注','history-button':'历史版本','speech-button':'朗读','fullscreen-button':'全屏阅读'};
 const brand=document.querySelector<HTMLElement>('.topbar .brand')!;
 const place=document.createElement('span');place.className='studio-brand-context';place.textContent='工作区';brand.append(place);
 const tabBar=document.querySelector<HTMLElement>('.tab-strip')!;
 const actions=document.createElement('div');actions.className='studio-tab-actions';
 const modes=document.querySelector<HTMLElement>('.view-tabs')!;
 const primary=document.createElement('div');primary.className='studio-primary-actions';primary.setAttribute('role','group');primary.setAttribute('aria-label','文件操作');
 for(const [id,label,hint,icon] of [
  ['open-button','打开','打开 / 导入本地文件（Ctrl+O）','M3.25 6.25h4l1.25 1.5h5.25a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5H4.25a1.5 1.5 0 0 1-1.5-1.5v-6.5a1.5 1.5 0 0 1 .5-1.5Z'],
  ['save-button','保存','保存当前文档（Ctrl+S）','M3.5 5a1.5 1.5 0 0 1 1.5-1.5h8l2.5 2.5v9a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 15ZM6 3.5V8h6V3.5m-5.5 13V12h6v4.5'],
  ['export-button','导出','选择 PDF、HTML、Word 或 Markdown 等导出格式','M9.5 12V3.5m-3 3 3-3 3 3M4 10.5v4.75c0 .7.55 1.25 1.25 1.25h8.5c.7 0 1.25-.55 1.25-1.25V10.5'],
  ['diff-button','对比','文件对比：已保存版本、已打开文档或磁盘文件','M3.5 4.5h5v10h-5zM10.5 4.5h5v10h-5zM5.25 7.5h1.5m5.5 4h1.5M5.25 10h1.5m5.5-2.5h1.5'],
 ]){
  const button=document.querySelector<HTMLButtonElement>('#'+id);if(!button)continue;
  button.className='studio-primary-action';button.setAttribute('aria-label',label);button.title=hint;
  button.innerHTML='<svg aria-hidden="true" focusable="false" viewBox="0 0 19 19" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="'+icon+'"/></svg><span></span>';
  button.querySelector('span')!.textContent=label;primary.append(button);
 }
 actions.append(primary,modes,quickDoc,more);tabBar.insertBefore(actions,document.querySelector('#tab-menu'));
 top.hidden=true;
 more.querySelector('summary')!.setAttribute('aria-label','更多文档工具');
 for(const [mode,label] of [['edit','Markdown 源码'],['split','源码与预览']] as const){
  const button=modes.querySelector<HTMLButtonElement>('[data-mode="'+mode+'"]')!;
  button.setAttribute('aria-label',label);button.querySelector('span')!.textContent=label;button.classList.add('studio-command-item');
  button.addEventListener('click',()=>{more.open=false;});commands.append(button);
 }
 modes.querySelector('#studio-visual-button span')!.textContent='创作';
 for(const [id,label] of Object.entries(secondary)){
  const button=document.querySelector<HTMLButtonElement>('#'+id);if(!button)continue;
  button.className='studio-command-item';button.setAttribute('aria-label',label);
  const span=button.querySelector<HTMLElement>('span');
  if(span)span.textContent=label;
  else{const text=document.createElement('span');text.textContent=label;button.append(text);}
  button.addEventListener('click',()=>{more.open=false;});
  commands.append(button);
 }
 const visual=document.querySelector<HTMLElement>('#studio-visual-bar')!;
 const tools=document.createElement('div');tools.className='studio-canvas-tools';tools.id='studio-canvas-formatting';
 const svg=(path:string)=>'<svg aria-hidden="true" focusable="false" viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
 const group=(label:string)=>{
  const part=document.createElement('div');part.className='studio-writing-group';part.setAttribute('role','group');part.setAttribute('aria-label',label);tools.append(part);return part;
 };
 const formatGroup=group('文字格式');
 for(const [format,label,title] of [['bold','B','粗体'],['italic','I','斜体']]){
  const button=document.createElement('button');button.type='button';button.textContent=label;
  button.dataset.studioInlineFormat=format;button.disabled=true;button.title=title+'（先编辑正文）';button.setAttribute('aria-label',title);
  button.addEventListener('mousedown',e=>e.preventDefault());
  button.addEventListener('click',()=>document.querySelector<HTMLButtonElement>('#studio-inline-actions [aria-label="'+title+'"]')?.click());
  formatGroup.append(button);
 }
 const blockGroup=group('插入 Markdown 内容块'),fence=String.fromCharCode(96).repeat(3);
 const adopt=(id:string,label:string,path:string,parent:HTMLElement)=>{
  const button=document.querySelector<HTMLButtonElement>('#'+id)!;button.className='studio-writing-icon';button.innerHTML=svg(path);
  button.title=label;button.setAttribute('aria-label',label);parent.append(button);return button;
 };
 adopt('studio-visual-add-heading','二级标题（##）','M3 4v12m8-12v12M3 10h8m3-3c0-2 4-2 4 0 0 1-2 3-4 5h4',blockGroup).dataset.studioInsertMarkdown='heading';
 adopt('studio-visual-add-paragraph','正文段落','M14.5 4H8a3 3 0 0 0 0 6h1m0-6v12m3.5-12v12',blockGroup);
 for(const [id,label,path,snippet,focus] of [
  ['bullet','项目列表（-）','M7 5h9M7 10h9M7 15h9M4 5h.1M4 10h.1M4 15h.1','- 列表项','list'],
  ['number','编号列表（1.）','M8 5h8M8 10h8M8 15h8M3 4l2-1v4m-2 5h2l-2 3h2','1. 列表项','list'],
  ['tasks','待办清单（- [ ]）','M3.5 4.5h13v11h-13zm3.5 5.5 2 2 4-4','- [ ] 待办事项',''],
  ['quote','引用（>）','M8 5H4v5h4V8a6 6 0 0 1-3 6m11-9h-4v5h4V8a6 6 0 0 1-3 6','> 引用内容',''],
  ['table','表格','M3 4h14v12H3zm0 4h14m-14 4h14m-7-8v12','| 项目 | 说明 |\n| --- | --- |\n| 条目 | 内容 |','cell'],
  ['code','代码块','M7 5l-5 5 5 5m6-10 5 5-5 5m-2-11-2 12',fence+'text\n代码内容\n'+fence,''],
  ['separator','分隔线（***）','M3 10h14','***',''],
 ]){
  const button=document.createElement('button');button.type='button';button.className='studio-writing-icon';button.dataset.studioInsertMarkdown=id;
  button.title=label;button.setAttribute('aria-label',label);button.innerHTML=svg(path);
  button.onclick=()=>void appendStudioVisualText(snippet,focus);button.draggable=true;button.ondragstart=e=>studioWorkspacePanel?.dragSnippet(e,snippet,label);button.ondragend=()=>studioWorkspacePanel?.endDrag();blockGroup.append(button);
 }
 for(const [selector,snippet,label] of [['#studio-visual-add-heading','## 新标题','标题'],['#studio-visual-add-paragraph','新段落','正文']] as const){
  const button=document.querySelector<HTMLButtonElement>(selector);if(!button)continue;
  button.draggable=true;button.ondragstart=e=>studioWorkspacePanel?.dragSnippet(e,snippet,label);button.ondragend=()=>studioWorkspacePanel?.endDrag();
 }
 const media=group('链接和附件');
 const link=document.createElement('button');link.type='button';link.className='studio-writing-icon';link.title='插入链接';link.setAttribute('aria-label','插入链接');
 link.innerHTML=svg('M8 12l4-4m-5 6-1 1a3 3 0 0 1-4-4l3-3a3 3 0 0 1 4 0m2 4a3 3 0 0 0 4 0l3-3a3 3 0 0 0-4-4l-1 1');
 link.onclick=()=>void appendStudioVisualText('[链接文字](https://example.com)');media.append(link);
 adopt('insert-button','图片、音频或附件','M7 9.5l5-5a2.5 2.5 0 0 1 3.5 3.5L9 14.5a1.5 1.5 0 0 1-2-2l5.5-5.5m-8 6a4 4 0 0 0 6 4l7-7',media);
 const history=group('撤销和重做');
 adopt('studio-visual-undo','撤销（Ctrl+Z）','M7 4 3 8l4 4M3 8h9a4 4 0 0 1 0 8h-4',history);
 adopt('studio-visual-redo','重做（Ctrl+Y）','M13 4l4 4-4 4m4-4H8a4 4 0 0 0 0 8h4',history);
 const target=document.createElement('span');target.id='studio-writing-target';tools.append(target);
 const inlineActions=visual.querySelector('#studio-inline-actions');
 visual.prepend(tools);if(inlineActions)tools.insertBefore(inlineActions,target);syncStudioWritingHint();
 for(const id of ['tab-menu-button','outline-button','project-button']){
  const button=commands.querySelector<HTMLButtonElement>('#'+id);
  if(button){button.classList.add('studio-command-item');button.addEventListener('click',()=>{more.open=false;});}
 }
 // Remove empty groups/dividers left behind by relocation.
 for(const group of [...top.querySelectorAll<HTMLElement>('.toolbar-group')])if(!group.children.length)group.remove();
 for(const divider of [...top.querySelectorAll<HTMLElement>('.toolbar-divider')])divider.remove();
 document.addEventListener('click',event=>{if(event.target instanceof Node&&!more.contains(event.target))more.open=false;});
 const openDoc=()=>{setStudioHome(false);if(pageCanvasTab)return;if(!activeTab()){startStudioDocument();return;}if(studioSnapshotTarget()&&!studioVisualEnabled)setStudioVisualMode(true);};
 const requireDoc=(fn:()=>void)=>{if(!studioSnapshotTarget()){showToast('请先创建或打开 Markdown 文档');return;}setStudioHome(false);fn();};
 click('studio-publish-button',()=>requireDoc(()=>void showStudioPublisher()));
 for(const button of document.querySelectorAll<HTMLButtonElement>('#studio-rail [data-studio-nav="home"],#studio-rail [data-studio-nav="document"]'))button.addEventListener('click',()=>{
  if(!flushStudioVisualDraft()||!leaveStudioWorkspace())return;
  if(button.dataset.studioNav==='home')setStudioHome(true);else openDoc();
 });
 // The command list is still detached at this point. Bind the moved button
 // directly instead of querying the document and silently missing the control.
 const properties=commands.querySelector<HTMLButtonElement>('#studio-shell-properties');
 if(properties){
  properties.innerHTML=icons.settings+'<span>块属性</span>';
  properties.setAttribute('aria-controls','studio-inspector');
  properties.addEventListener('click',()=>{if(!studioVisualEnabled)return;if(!studioInspectorOpen)studioWorkspacePanel?.close();studioInspectorOpen=!studioInspectorOpen;syncStudioInspector();if(studioInspectorOpen)document.querySelector<HTMLElement>('#studio-inspector-close')?.focus({preventScroll:true});});
 }
 click('studio-inspector-close',()=>{studioInspectorOpen=false;syncStudioInspector();document.querySelector<HTMLElement>('#studio-shell-properties')?.focus({preventScroll:true});});
 click('studio-inspector-component',()=>{const action=studioBlockContext?.action;if(action?.isConnected)action.click();else showStudioBlock(null);});
 click('studio-inspector-source',()=>{const line=studioBlockContext?.line;if(!line||!flushStudioVisualDraft())return;setStudioVisualMode(false,false);applyView('split');jumpToSourceLine(line);});
 preview.addEventListener('click',event=>{
  if(previewStale||!utilityModal.hidden||!(event.target instanceof Element)||event.target.closest('button,a,input'))return;
  const raw=event.target.closest<HTMLElement>('[data-qy-source-line],[data-qy-line]');
  const block=raw&&preview.contains(raw)?raw:studioPagination?.documentBlockAt(preview,event.target);
  if(block){const line=Number(block.dataset.qySourceLine??block.dataset.qyLine??block.querySelector<HTMLElement>(':scope > code[data-qy-line]')?.dataset.qyLine);pinStudioAiLine(line);rememberStudioReviewLine(line);}
 },true);
 preview.addEventListener('click',event=>{
  const button=event.target instanceof Element?event.target.closest('[data-remove-page-break]'):null;
  if(!button||!studioVisualEnabled||previewStale||!flushStudioVisualDraft())return;
  const line=Number(button.parentElement?.dataset.qyLine),model=editor.getModel();
  if(!model||!Number.isInteger(line)||line<1||line>model.getLineCount()||model.getLineContent(line).trim()!==pagePlan?.PAGE_BREAK_MARKDOWN)return;
  editor.pushUndoStop();editor.executeEdits('studio-page-break-remove',[{range:new monaco.Range(line,1,line,model.getLineMaxColumn(line)),text:''}]);editor.pushUndoStop();renderMarkdown();
 });
 preview.addEventListener('click',event=>{
  if(!studioVisualEnabled||studioVisualController?.editing()||!(event.target instanceof Element))return;
  if((event.target===preview||event.target.matches('.studio-document-sheet,.studio-document-sheet-body'))&&!previewStale&&utilityModal.hidden){
   const target=findStudioChartAnchor({x:event.clientX,y:event.clientY,target:event.target});
   studioWritingAnchor=target?.point?{tab:target.tab,version:target.version,line:target.point.line,boundary:{before:target.point.before}}:null;
   showStudioBlock(null);
   if(target?.point){pinStudioAiLine(target.point.line);rememberStudioReviewLine(target.point.line);}
   if(target){preview.tabIndex=-1;preview.focus({preventScroll:true});}
   return;
  }
  const rich=event.target.closest<HTMLElement>('.qy-rich-block, p[data-qy-line]');
  const action=rich?.querySelector<HTMLButtonElement>('.studio-edit-rich,.studio-scene-edit');
  if(!rich||!action||event.target.closest('button'))return;
  const line=Number(rich.dataset.qyLine)||Number(action.getAttribute('aria-label')?.match(/\d+/)?.[0])||1;
  showStudioBlock({kind:'富文档组件',line,summary:(rich.querySelector('.qy-rich-title')?.textContent||'选中的图表或可编辑场景').slice(0,180),action});
 });
 new ResizeObserver(()=>{if(currentStudioWritingAnchor()?.boundary)paintStudioInsertionCaret();}).observe(preview);
 preview.addEventListener('keydown',event=>{
  if(event.target===preview&&event.key==='Escape'&&currentStudioWritingAnchor()?.boundary){event.preventDefault();studioWritingAnchor=null;syncStudioWritingHint();}
 });
 const rail=document.querySelector<HTMLElement>('#studio-rail')!;
 const leftNav=document.createElement('aside');leftNav.className='studio-document-rail';leftNav.setAttribute('aria-label','左侧文档工具');
 appShell.insertBefore(leftNav,workspaceElement);
 {
  const menu=more,opener=menu.querySelector<HTMLElement>('summary')!;
  menu.addEventListener('click',event=>{
   if(!(event.target instanceof Element)||!event.target.closest('.studio-command-item'))return;
   menuUtilityOpener=opener;
   window.setTimeout(()=>{if(menuUtilityOpener===opener)menuUtilityOpener=null;},0);
  },true);
  menu.addEventListener('keydown',event=>{
   if(event.key==='Escape'&&menu.open){event.preventDefault();event.stopPropagation();menu.open=false;opener.focus();}
  });
 }
 const workspaceIcon=(path:string)=>'<svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
 const bindWorkspaceButton=(button:HTMLButtonElement,label:string,hint:string,path:string)=>{
  button.className='studio-workspace-action';button.title=hint;
  button.setAttribute('aria-label',hint);
  button.innerHTML=workspaceIcon(path)+'<span></span>';button.querySelector('span')!.textContent=label;
 };
 const workspaceCluster=(label:string)=>{
  const node=document.createElement('div');node.className='studio-workspace-cluster';
  node.setAttribute('role','group');node.setAttribute('aria-label',label);workspaceActions.append(node);return node;
 };
 const populate=(host:HTMLElement,definition:readonly (readonly [string,string,string,string])[])=>{
  for(const [selector,label,hint,path] of definition){
   const tool=rail.querySelector<HTMLButtonElement>(selector);if(!tool)continue;
   bindWorkspaceButton(tool,label,hint,path);host.append(tool);
  }
 };
 populate(workspaceCluster('导航'),[
  ['[data-studio-nav=home]','主页','返回主页','M3 9.4 10 3.6l7 5.8v6.5a1 1 0 0 1-1 1h-4v-4.2H8v4.2H4a1 1 0 0 1-1-1z'],
  ['[data-studio-nav=document]','文档','回到创作文档','M6 3.2h5.2l3.7 3.6v8.9c0 .7-.5 1.1-1.1 1.1H6c-.6 0-1.1-.4-1.1-1.1V4.3c0-.6.5-1.1 1.1-1.1m5.1.3v3.8h3.5m-7 3.2h4.5m-4.5 2.7h4.5'],
 ]);
 const utilities=workspaceCluster('帮助');
 populate(utilities,[['#help-button','帮助','使用帮助','M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-8.8-2a1.9 1.9 0 1 1 2.8 1.7c-.6.4-1 .7-1 1.4m0 2.3v.1']]);
 const publishGroup=workspaceCluster('出版');
 populate(publishGroup,[['#studio-publish-button','发布','专业出版','M4 8.5v6.2c0 1 .5 1.6 1.5 1.6h9c1 0 1.5-.6 1.5-1.6V8.5M10 12V3.4m-3 3 3-3 3 3']]);
 publishGroup.querySelector('button')?.classList.add('studio-workspace-publish');
 const settings=rail.querySelector<HTMLButtonElement>('#settings-button');
 if(settings){
  settings.className='studio-rail-item studio-doc-tool studio-rail-settings';settings.title='工作区设置';settings.setAttribute('aria-label','工作区设置');
  settings.innerHTML=icons.settings+'<span>设置</span>';
 }
 const avatarRow=document.createElement('div');avatarRow.className='studio-rail-profile';avatarRow.append(avatar);
 const railTop=document.createElement('div');railTop.className='studio-document-rail-top';leftNav.append(railTop);
 const primaryDocTools=document.createElement('nav');primaryDocTools.className='studio-doc-direct';primaryDocTools.setAttribute('aria-label','文档导航');
 for(const [id,label,icon,hint,controls] of [
  ['project-button','文件','folder','浏览文件夹中的文档','project-panel'],
  ['outline-button','大纲','list-tree','查看当前文档的标题大纲（Ctrl+Shift+O）','outline-panel'],
  ['document-search-button','查找','search','在当前文档查找（Ctrl+F）','document-find'],
 ]){
  const button=commands.querySelector<HTMLButtonElement>('#'+id);if(!button)continue;
  button.className='studio-rail-item studio-doc-tool';button.dataset.studioDocTool=id;
  button.title=hint;button.setAttribute('aria-label',hint);button.setAttribute('aria-controls',controls);
  button.setAttribute('aria-expanded',String(document.getElementById(controls)?.classList.contains('open')??false));
  button.innerHTML='<i class="codicon codicon-'+icon+'" aria-hidden="true"></i><span>'+label+'</span>';
  primaryDocTools.append(button);
 }
 railTop.append(primaryDocTools);
 const railPersonal=document.createElement('div');railPersonal.className='studio-document-rail-personal';
 railPersonal.setAttribute('role','group');railPersonal.setAttribute('aria-label','头像与设置');
 railPersonal.append(avatarRow);if(settings)railPersonal.append(settings);leftNav.append(railPersonal);
 for(const [id,label] of [['speech-button','朗读'],['bookmark-button','书签'],['annotation-button','批注'],['studio-shell-properties','块属性']]){
  const button=commands.querySelector<HTMLButtonElement>('#'+id);if(!button)continue;
  button.className='studio-document-action';button.setAttribute('aria-label',label);quickDoc.append(button);
 }
 const organize=(target:HTMLElement,groups:readonly (readonly [string,readonly string[]])[])=>{
  for(const [label,selectors] of groups){
   const group=document.createElement('div');group.className='studio-command-group';group.setAttribute('role','group');group.setAttribute('aria-label',label);
   const heading=document.createElement('span');heading.className='studio-command-group-title';heading.textContent=label;group.append(heading);
   for(const selector of selectors){const item=target.querySelector(selector);if(item)group.append(item);}
   if(group.children.length>1)target.append(group);
  }
 };
 organize(commands,[
  ['审阅与版本',['#diff-button','#history-button','#validate-button']],
  ['阅读与源码',['[data-mode=edit]','[data-mode=split]','#fullscreen-button','#format-button','#tab-menu-button']],
 ]);
  studioWorkspacePanel=studioPanelTools?.mountStudioWorkspacePanel(appShell,rail,workspaceElement,{
  captureReadingPosition:capturePanelReadingPosition,
  cancelReadingPosition:cancelPanelReadingPosition,
  chart:(type,location)=>void openStudioChartAt(type,location),
  drag:(x,y,target,label)=>showStudioDropTarget(x,y,target,label),
  asset:(choice,location,alive)=>{void insertStudioAssetAt(choice,location,alive).catch(error=>showToast(String(error),'error'));},
  example:(item,point)=>void showStudioExampleAt(item,point),
  snippet:(body,name,point)=>void insertStudioSidebarSnippet(body,name,point),
  ai:host=>mountAiIntoWorkspace(host),
  useTemplate:item=>{if(!flushStudioVisualDraft())return;const name=item.name.replace(/[\\/<>:"|?*]/g,'-').trim()||'新建文档';startStudioDocument(item.body,name.endsWith('.md')?name:name+'.md');},
  mindmap:(layout,point)=>{if(point)void insertStudioMindMapPreset(layout,point);else void showMindMap(undefined,undefined,layout);},
  whiteboard:(id,point)=>{
   if(!flushStudioVisualDraft())return;
   const chosen=findStudioChartAnchor(point);
   if(point&&!chosen){showToast('请选择白板要放置的正文位置');return;}
   void showWhiteboard(undefined,undefined,id,chosen??undefined);
  },
  assets:mountStudioSidebarAssets,switchFromScene:leaveStudioWorkspace,activeScene:()=>utilityModal.hidden?undefined:utilityModal.dataset.studioWorkbench,
  chartWorkbench:()=>void showStudioComposer(),clear:clearStudioDropTarget,
  open:panel=>{if(panel==='whiteboard')void showWhiteboard();else if(panel==='mindmap')void showMindMap();else void showStudioTemplateStudio();}
 });
 setStudioHome(!activeTab());syncStudioWorkspace();
}
function clearStudioAiPin(){
 studioAiPinnedElement?.tracking.clear();studioAiPinnedElement=null;
}
function pinStudioAiLine(line:number,sourceCursor=false){
 const model=editor.getModel(),tab=activeTab();
 if(!__STUDIO__||!model||tab?.model!==model||!markdownDocument||tab.largeMode||!Number.isInteger(line)||line<1||line>model.getLineCount())return;
 const text=model.getLineContent(line);
 if(studioAiPinnedElement?.model===model&&!!studioAiPinnedElement.sourceCursor===sourceCursor&&studioAiPinnedElement.text===text&&pinnedStudioAiLine(model)===line)return;
 clearStudioAiPin();
 if(!text.trim())return;
 studioAiPinnedElement={model,text,sourceCursor,tracking:editor.createDecorationsCollection([{
  range:new monaco.Range(line,1,line,model.getLineMaxColumn(line)),options:{stickiness:monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges},
 }])};
}
// null = no explicit selection; zero = selected row was deleted/changed.
// A stale selection must not silently become the next paragraph or the entire document.
function pinnedStudioAiLine(model:monaco.editor.ITextModel):number|null{
 const pin=studioAiPinnedElement;
 if(!pin||pin.model!==model)return null;
 return studioAiTrackedLine(pin.text,pin.tracking.getRange(0),line=>model.getLineContent(line));
}
function rememberStudioAiLine(model:monaco.editor.ITextModel,line:number){
 studioAiRecentAnchor?.tracking.clear();
 const n=Math.max(1,Math.min(line,model.getLineCount()));
 studioAiRecentAnchor={model,text:model.getLineContent(n),committedAlt:model.getAlternativeVersionId(),tracking:editor.createDecorationsCollection([{
  range:new monaco.Range(n,1,n,model.getLineMaxColumn(n)),options:{stickiness:monaco.editor.TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges},
 }])};
}
function studioAiTargetLine(prompt=''){
 const tab=activeTab(),model=editor.getModel();
 if(!tab?.model||!model||tab.model!==model)return 0;
 const recent=studioAiRecentAnchor?.model===model?studioAiTrackedLine(studioAiRecentAnchor.text,studioAiRecentAnchor.tracking.getRange(0),line=>model.getLineContent(line)):null;
 return resolveStudioEditorTarget({pinned:pinnedStudioAiLine(model),prompt,recent,
  marked:studioReviewAnchor?.model===model?studioReviewAnchor.tracking.getRange(0)?.startLineNumber??0:0,
  writing:studioVisualEnabled?currentStudioWritingAnchor()?.line??0:0,visual:studioVisualEnabled,
  cursor:editor.hasTextFocus()||tab.view==='edit'||tab.view==='split'?editor.getPosition()?.lineNumber??0:0});
}
const aiChartNumber=(value:string)=>/^[+-]?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)$/.test(value)&&Number.isFinite(Number(value));
function studioTableRows(source:string,parse:(text:string)=>ReturnType<typeof md.parse>,line:number,whole:boolean,maxRows=30,maxColumns=12){
 const tokens=parse(source);
 const candidates=tokens.map((t,i)=>({t,i})).filter(({t})=>t.type==='table_open'&&t.level===0&&t.map);
 const chosen=candidates.find(({t})=>line>t.map![0]&&line<=t.map![1])??(whole&&candidates.length===1?candidates[0]:undefined);
 if(!chosen)return undefined;
 const rows:string[][]=[];
 for(let i=chosen.i+1;i<tokens.length&&tokens[i].type!=='table_close';i++){
  if(tokens[i].type==='tr_open')rows.push([]);
  else if(tokens[i].type==='inline'){
   if(tokens[i].children?.some(t=>!['text','code_inline','em_open','em_close','strong_open','strong_close','s_open','s_close'].includes(t.type)))return undefined;
   rows.at(-1)?.push(tokens[i].children?.map(t=>t.content).join('').trim()??tokens[i].content.trim());
  }
 }
 const columns=rows[0];
 if(rows.length<2||rows.length>maxRows+1||columns.length<2||columns.length>maxColumns||columns.some(x=>!x||x.length>64)||rows.some(row=>row.length!==columns.length))return undefined;
 return {columns,rows:rows.slice(1),line:chosen.t.map![0]+1};
}
type AiRawTable=NonNullable<ReturnType<typeof studioTableRows>>;
function studioAiDataProjection(table:AiRawTable|undefined,columns?:StudioAiChartSelection){
 if(!table||!columns&&table.columns.length!==2)return undefined;
 const x=columns?.category??0,y=columns?.value??1;
 if(!Number.isInteger(x)||!Number.isInteger(y)||x===y||!table.columns[x]||!table.columns[y])return undefined;
 const data:Array<[string,number]>=[];
 for(const row of table.rows){
  const label=row[x],value=row[y];
  if(!label||label.length>64||!aiChartNumber(value))return undefined;
  data.push([label,Number(value)]);
 }
 return {id:'table-'+table.line,columns:[table.columns[x],table.columns[y]] as [string,string],rows:data};
}
let studioAiTableCache:{model:monaco.editor.ITextModel;version:number;line:number;table?:StudioAiChartTable}|undefined;
function studioAiSelectedTable(){
 const tab=activeTab(),model=editor.getModel(),line=studioAiTargetLine();
 if(!tab?.model||tab.model!==model||!line||!markdownDocument||tab.largeMode||!model||model.getValueLength()>512*1024)return undefined;
 const version=model.getVersionId();
 if(studioAiTableCache?.model===model&&studioAiTableCache.version===version&&studioAiTableCache.line===line)return studioAiTableCache.table;
 const text=model.getValue(monaco.editor.EndOfLinePreference.LF);
 const raw=studioTableRows(text,value=>md.parse(value,{references:embeddedReferences(tab.embeddedAssets)}),line,false);
 const table=!raw||raw.columns.length===2?undefined:{key:tab.id+'-'+version+'-'+raw.line,line:raw.line,columns:raw.columns,numeric:raw.columns.map((_,i)=>raw.rows.every(row=>aiChartNumber(row[i])))};
 studioAiTableCache={model,version,line,table};
 return table;
}
const studioAiActions:Record<string,string>={
 replace:'改写正文',replaceCode:'原位替换代码块',insertCode:'插入可编辑代码块',insertChartFromPrompt:'创建可编辑图表',insertFlowchart:'创建可编辑流程图',insertTimeline:'创建可编辑时间线',delete:'删除块',insertAfter:'在块后插入',insertBefore:'在块前插入',append:'追加正文',
 insertTemplate:'插入模板或文档块',insertExample:'插入内置图表示例',insertChart:'用表格生成可编辑图表',changeChartType:'修改原有图表类型',editSvg:'编辑原图对象',editComponent:'编辑原件属性',layoutBlock:'调整正文块版式',insertScene:'插入可编辑素材原件',insertLocalImage:'嵌入本机选中图片',
};
function studioAiCanvasMarker(line:number,label:string){
 const found=line>0?preview.querySelector<HTMLElement>('[data-qy-source-line="'+line+'"],[data-qy-line="'+line+'"]'):null;
 const block=found?studioPagination?.documentBlockAt(preview,found)??found:null;
 block?.classList.add('studio-ai-target-pending');
 const chip=document.createElement('span');chip.className='studio-ai-canvas-status qy-rich-export';chip.textContent=label;chip.setAttribute('role','status');
 const root=preview.getBoundingClientRect(),rect=block?.getBoundingClientRect(),scale=root.width/Math.max(1,preview.offsetWidth)||1;
 chip.style.top=(rect?Math.max(4,(rect.top-root.top)/scale-21):8)+'px';
 chip.style.right='10px';preview.append(chip);
 return ()=>{chip.remove();block?.classList.remove('studio-ai-target-pending');};
}
function studioAiLocate(line:number){
 if(!Number.isInteger(line)||line<1)return;
 jumpToSourceLine(line);
}
function studioAiBridge(){
 const bridge=window.qingyue;
 const {studioAiListProfiles,studioAiSaveProfile,studioAiDeleteProfile,studioAiTestProfile,studioAiRun,studioAiCancel,onStudioAiProgress}=bridge;
 if(!studioAiListProfiles||!studioAiSaveProfile||!studioAiDeleteProfile||!studioAiTestProfile||!studioAiRun||!studioAiCancel||!onStudioAiProgress)
  throw Error('当前运行环境不支持 AI 模型连接，请在 Studio 桌面版使用。');
 return {studioAiListProfiles,studioAiSaveProfile,studioAiDeleteProfile,studioAiTestProfile,studioAiRun,studioAiCancel,onStudioAiProgress};
}
let aiModels:ReturnType<NonNullable<typeof studioAiUi>['createStudioAiModels']>|undefined;
function studioAiModels(){
 return aiModels??=studioAiUi?.createStudioAiModels({
  listProfiles:async()=>studioAiBridge().studioAiListProfiles(),
  saveProfile:async input=>studioAiBridge().studioAiSaveProfile(input),
  deleteProfile:async id=>studioAiBridge().studioAiDeleteProfile(id),
  testProfile:async id=>studioAiBridge().studioAiTestProfile(id),
  discoverModels:async input=>{
   const discover=window.qingyue.studioAiDiscoverModels;
   if(!discover)throw Error('当前运行环境不支持获取模型列表，请手动填写模型 ID。');
   return discover(input);
  },
 });
}
async function studioPublicationFindings(source:string,assets:TabState['embeddedAssets'],valid:()=>boolean){
 const {checkPublication,checkPublicationMermaid,combinePublicationIssues}=await import('./studio/publication-check.mjs');
 const requireCurrent=()=>{if(!valid())throw Error('正文已变化，请重新检查。');};
 requireCurrent();
 const tokens=md.parse(source,{references:embeddedReferences(assets)});
 const structural=checkPublication(source,tokens,{assetIds:assets?.keys(),validateSvg:safeSvg});
 if(!tokens.some(t=>t.type==='fence'&&t.info.trim().split(/\s+/)[0]==='mermaid'))return structural;
 const evaluate=()=>checkPublicationMermaid(tokens,async code=>{
  mermaidPromise ||= import('mermaid').catch(error=>{mermaidPromise=null;throw error;});
  const {default:mermaid}=await mermaidPromise;
  try{return !!await mermaid.parse(code,{suppressErrors:true});}catch{return false;}
 },valid);
 const diagrams=mermaidTask.then(evaluate,evaluate);
 mermaidTask=diagrams.then(()=>{},()=>{});
 const results=await diagrams;
 requireCurrent();
 return combinePublicationIssues(structural,results);
}
function mountAiIntoWorkspace(host:HTMLElement){
 let alive=true;let dispose:(()=>void)|undefined;
 void import('./studio/ai-catalog').then(data=>{
  if(!alive||!host.isConnected||!studioAiUi)return;
  const options:StudioAiCardOptions={
   models:studioAiModels()!,
   openSettings:button=>void showSettings('ai',button),
   locate:studioAiLocate,
   scopeLabel:prompt=>{const line=studioAiTargetLine(prompt);return line?'正文第 '+line+' 行':'未选中正文';},
   boundElement:()=>!!studioAiPinnedElement&&studioAiPinnedElement.model===editor.getModel(),
   documentKey:()=>activeTab()?.id??'',
   capabilities:()=>data.studioAiCapabilityCoverage,
   chartTable:studioAiSelectedTable,
   localClear:async(signal,emit)=>{
    const tab=activeTab(),model=tab?.model;
    if(!tab||!model||tab.kind!=='text'||!markdownDocument||tab.largeMode||!flushStudioVisualDraft()||!flushStudioPageCanvas())
     throw Error('请先完成当前编辑，确保打开的是普通 Markdown 文档。');
    if(tab.bookmarks.length||tab.annotations.length)throw Error('本文档有书签或批注，请先处理标记，避免清空后位置丢失。正文未改。');
    const source=model.getValue(),version=model.getVersionId();
    if(!source.trim())return {message:'当前正文已经是空白。',outcomeLabel:'没有改动'};
    if(!window.confirm('清空当前文档的全部正文？可以一次撤销，不会自动保存到磁盘。'))
     return {message:'已取消清空，原文未改。',outcomeLabel:'已取消'};
    if(signal.aborted||activeTab()!==tab||model.getVersionId()!==version||editor.getModel()!==model)
     throw Error('正文已变化，未清空。');
    editor.pushUndoStop();
    if(!editor.executeEdits('studio-ai-clear',[{range:model.getFullModelRange(),text:'',forceMoveMarkers:true}]))throw Error('未能清空正文。');
    editor.pushUndoStop();setDirty(true);renderMarkdown();
    const committed=model.getAlternativeVersionId();
    emit({label:'本机清空正文',status:'success',output:'可撤销，未自动保存，不调用模型。'});
    return {message:'已清空当前文档。可以一次撤销，尚未保存。',changed:true,line:1,undo:async()=>{
     if(activeTab()!==tab||editor.getModel()!==model||model.getAlternativeVersionId()!==committed||studioVisualController?.editing())
      return {ok:false,message:'之后还有其他编辑，请按正文的撤销顺序恢复。'};
     await (model as monaco.editor.ITextModel&{undo():void|Promise<void>}).undo();
     const ok=model.getValue()===source;
     return {ok,message:ok?'已恢复清空前的正文。':'未能确认正文已经恢复，请检查。'};
    }};
   },
   localCheck:async(signal,emit)=>{
    const tab=activeTab(),model=tab?.model;
    if(!markdownDocument||tab?.kind!=='text'||tab.largeMode||!model)throw Error('请先打开普通 Markdown 文档，再检查排版。');
    if(studioVisualController?.editing())throw Error('请先完成当前段落编辑，再检查排版。');
    const source=model.getValue(),version=model.getVersionId(),assets=tab.embeddedAssets;
    const valid=()=>!signal.aborted&&activeTab()===tab&&model.getVersionId()===version&&assets===tab.embeddedAssets&&!studioVisualController?.editing();
    const findings=await studioPublicationFindings(source,assets,valid);
    const errors=findings.filter(x=>x.severity==='error').length,warnings=findings.length-errors;
    emit({label:'本机排版检查',detail:'检查标题层级、文档内链接、图片引用、代码围栏、内置富组件和 Mermaid 语法。不访问外部链接，也不发送正文。',status:'success'});
    const ranked=[...findings.filter(x=>x.severity==='error'),...findings.filter(x=>x.severity==='warning')];
    for(const issue of ranked.slice(0,12)){
     emit({label:issue.severity==='error'?'需要修正':'建议检查',detail:issue.message,line:issue.line,status:issue.severity==='error'?'error':undefined});
    }
    if(ranked.length>12)emit({label:'更多检查项',detail:'这里先列出 12 项。可到「专业出版」查看完整预检列表。',status:'success'});
    const count=(findings.length>=200?'至少 ':'')+errors+' 项需要修正，'+warnings+' 项建议检查。';
    return {message:findings.length?'本机检查发现 '+count+'可展开并定位到正文；没有改动原文。':'本次规则未发现问题。未验证外链可用性、内容准确性或打印效果。',outcomeLabel:findings.length?'已检查 · 有待核对':'已检查 · 未发现问题',line:ranked[0]?.line};
   },
   localExport:async(format,signal,emit)=>{
    if(!markdownDocument||activeTab()?.kind!=='text')throw Error('请先打开普通 Markdown 文档，再使用本地导出。');
    const label=exportFormatOptions.find(item=>item.id===format)?.label||format.toUpperCase();
    emit({label:'本机导出',input:label,detail:'由 Studio 处理；不会把正文发送给模型。',output:'请在保存窗口选择文件名和位置。',status:'working'});
    const result=await exportMarkdown(format,signal);
    if(result.status==='failed')throw Error(result.message);
    if(result.status==='cancelled'){
     emit({label:'本机导出',input:label,detail:'没有确认保存位置。',output:'未创建导出文件。',status:'cancelled'});
     return {message:'已取消导出，没有写入文件。',outcomeLabel:'已取消导出'};
    }
    emit({label:'本机导出',input:label,detail:'使用当前文档排版，正文未改。',output:result.name,status:'success'});
    return {message:'已导出「'+result.name+'」。',outcomeLabel:'已导出'};
   },
   localImage:()=>{
    const ref=studioAiLocalAsset;
    return ref&&ref.tab===activeTab()&&ref.epoch===studioAiDocumentEpoch?{label:ref.name,clear:()=>{if(studioAiLocalAsset===ref)studioAiLocalAsset=undefined;}}:undefined;
   },
   run:request=>runStudioAi(request,data.studioAiCatalog),
   localEdit:(prompt,signal,emit,selectedScopeLabel)=>runStudioAi({prompt,signal,emit,scope:'current',selectedScopeLabel,local:true},[]),
   chat:runStudioAiChat,
  };
  dispose=studioAiUi.mountStudioAiCard(host,options);
 }).catch(()=>{if(alive&&host.isConnected)host.textContent='AI 创作暂无法载入，请重新打开。';});
 return ()=>{alive=false;dispose?.();};
}
async function runStudioAiChat({prompt,history,profileId,signal,emit}:Parameters<StudioAiCardOptions['chat']>[0]){
 if(signal.aborted)throw Error('任务已取消。');
 const bridge=studioAiBridge(),requestId=crypto.randomUUID();
 const cancel=()=>{void bridge.studioAiCancel(requestId).catch(()=>{});};
 const unsubscribe=bridge.onStudioAiProgress(event=>{
  if(event.requestId===requestId&&!signal.aborted&&event.phase==='receiving')emit({label:'正在接收回复',status:'working'});
 });
 signal.addEventListener('abort',cancel,{once:true});
 try{
  const answer=await bridge.studioAiRun({profileId,requestId,chat:{prompt,history}});
  if(signal.aborted)throw Error('已停止回复。');
  if(typeof answer!=='string'||!answer.trim())throw Error('模型未返回可显示的聊天内容。');
  return {message:answer};
 }finally{unsubscribe?.();signal.removeEventListener('abort',cancel);}
}
async function runStudioAi(
 {prompt,profileId,scope,signal,emit,chartColumns,selectedScopeLabel,profileIdentity,local,semantic}:Omit<Parameters<StudioAiCardOptions['run']>[0],'profileId'|'profileIdentity'>&{profileId?:string;profileIdentity?:string;local?:boolean;semantic?:true},
 catalog:typeof import('./studio/ai-catalog').studioAiCatalog,
){
 if(!prompt.trim()||prompt.length>4000)throw Error('请输入 1–4000 字的创作要求。');
 const tab=activeTab(),model=tab?.model;
 if(!model||tab.kind!=='text'||!markdownDocument||tab.largeMode)throw Error('请先打开普通 Markdown 文档。');
 if(!utilityModal.hidden||!settingsModal.hidden||!confirmModal.hidden||!flushStudioVisualDraft())throw Error('请先结束当前编辑。');
 if(signal.aborted)throw Error('任务已取消。');
 const chosenTable=chartColumns?studioAiSelectedTable():undefined;
 if(chartColumns&&(scope!=='current'||!chosenTable||chosenTable.key!==chartColumns.key))throw Error('选中的表格已经变化，请重新选列。');
 if(semantic&&(local||chartColumns||scope!=='current'))throw Error('语义定位不能与其他编辑范围同时使用。');
 const literal=semantic?undefined:studioLiteralRequest(prompt);
 if(local&&!literal)throw Error('本机未识别这条精确编辑指令；未发送给模型，也未修改正文。');
 const clarify=(message:string)=>({changed:false,message,outcomeLabel:'需要你补充 · 未修改正文'});
 if(literal?.kind==='clarify')return clarify(literal.message);
 const codeRequest=literal||semantic?undefined:studioAiCodeRequest(prompt),lineRange=literal||semantic?undefined:studioAiLineRange(prompt);
 const literalLine=literal?.kind==='text'?literal.line:undefined,flow=literal?literal.kind==='flow':!semantic&&!lineRange&&!codeRequest&&studioAiFlowchartRequest(prompt);
 if(!semantic&&!literal&&!lineRange&&hasStudioAiLineAddress(codeRequest?.instruction??prompt))throw Error('没有识别出准确行号。请用「把第 7–9 行改成……」。未发送或修改正文。');
 if(lineRange&&chartColumns)throw Error('不能同时指定行号和表格列，请先清除列选择。正文未改。');
 const meeting=!literal&&!flow&&!lineRange&&!codeRequest&&isStudioAiDemoMeeting(prompt)&&scope==='document'&&!chartColumns;
 const codeOnly=!!codeRequest||lineRange?.code===true;
 let line=chosenTable?.line??studioAiTargetLine(prompt);const epoch=studioAiDocumentEpoch,pinAtRequest=studioAiPinnedElement,oldPinLine=pinnedStudioAiLine(model);
 if(!semantic&&scope==='current'&&!line&&!codeRequest&&!lineRange&&!flow&&literalLine===undefined)throw Error('请在正文选中要修改的段落、表格或图形，再发送。');
 const source=model.getValue(monaco.editor.EndOfLinePreference.LF),version=model.getVersionId(),assets=tab.embeddedAssets,localRef=studioAiLocalAsset;
 const selection=!studioVisualEnabled&&(literal?.kind==='text'||semantic)&&literalLine===undefined&&pinAtRequest?.sourceCursor&&oldPinLine?editor.getSelection():null;
 // Monaco's offset includes both bytes of CRLF; plans index the LF snapshot.
 // Never intersect an explicitly addressed line with an older editor selection.
 const lfOffset=(pos:monaco.IPosition)=>model.getOffsetAt(pos)-(pos.lineNumber-1)*(model.getEOL().length-1);
 const selectedText=selection&&!selection.isEmpty()&&oldPinLine&&oldPinLine>=selection.startLineNumber&&oldPinLine<=selection.endLineNumber?
  {start:lfOffset(selection.getStartPosition()),end:lfOffset(selection.getEndPosition())}:undefined;
 const chosen=localRef?.tab===tab&&localRef.epoch===epoch?localRef:undefined;
 const valid=()=>!signal.aborted&&epoch===studioAiDocumentEpoch&&activeTab()===tab&&editor.getModel()===model&&model.getVersionId()===version&&assets===tab.embeddedAssets&&studioAiLocalAsset===localRef&&
  ((!literal&&!flow&&(scope!=='current'||!!lineRange))||studioAiPinnedElement===pinAtRequest)&&
  (!selectedText||!!selection&&editor.getSelection()?.equalsRange(selection)===true);
 const parser=studioAiSourceMd!;
 const parse=(value:string)=>parser.parse(value,{references:embeddedReferences(assets)});
 if(flow&&source.length>512*1024)throw Error('当前文档过大，无法安全地自动定位流程图，请在较小的副本中操作。');
 if(flow){
  const target=studioAiFlowchartTarget(parse(source),oldPinLine);
  if(target.message!==undefined)return clarify(target.message);
  line=target.line;
 }
 if(literalLine!==undefined)line=literalLine;
 let requestId=crypto.randomUUID(),intentOnly=!!semantic;
 const bridge=literal?undefined:studioAiBridge();
 let cleanup=semantic?()=>{}:studioAiCanvasMarker(line,literal?'正在本机核对修改位置':'AI 正在生成，正文尚未写入');
 const cancel=()=>{void bridge?.studioAiCancel(requestId).catch(()=>{});};
 signal.addEventListener('abort',cancel,{once:true});
 const unsubscribe=bridge?.onStudioAiProgress(event=>{
  if(event.requestId!==requestId||signal.aborted)return;
  if(intentOnly)return;
  if(event.phase==='receiving')emit({label:'请求所选模型',detail:meeting?'正在接收纪要要点与图表数据；完成前不改正文。':'正在接收完整操作。收到一部分不会改正文。',status:'working'});
  if(event.phase==='retrying')emit({label:'缩短输出后重试',detail:'模型未完成原回复；再试一次更短的会议纪要。不写入任何不完整内容。',status:'working'});
 });
 try{
  if(normalizeEmbeddedAudio(source)!==source)throw Error('当前文档含旧式音频标记，不能安全定位原文。请先转换为普通 Markdown 引用。');
  const [profiles,ops,svg,components]=await Promise.all([bridge?.studioAiListProfiles(),import('./studio/ai-operations.mjs'),import('./studio/ai-svg'),import('./studio/ai-components')]);
  if(!valid())throw Error('文档已切换、修改或任务已停止，未发送正文。');
  const profile=profiles?.find(x=>x.id===profileId);
  const expectedScope=semantic?STUDIO_AI_SEMANTIC_SCOPE_LABEL:literalLine!==undefined?studioAiLineScopeLabel({start:literalLine,end:literalLine}):lineRange?studioAiLineScopeLabel(lineRange):flow?STUDIO_AI_FLOWCHART_SCOPE_LABEL:codeRequest?'仅目标代码块':meeting?studioAiUi?.DEMO_MEETING_LABEL:chartColumns&&chosenTable&&studioAiUi?studioAiUi.chartScopeLabel(chosenTable,chartColumns):scope==='document'?(studioAiUi?.DOCUMENT_SCOPE_LABEL??'当前文档'):line?'正文第 '+line+' 行':'未选中正文';
  if(!studioAiUi||!literal&&(!profile||studioAiUi.studioAiProfileIdentity(profile)!==profileIdentity)||selectedScopeLabel!==expectedScope)throw Error('模型或正文范围已变化，请核对后重新发送。');
  if(selectedText&&literal?.kind==='text'){
   const part=source.slice(selectedText.start,selectedText.end),first=part.indexOf(literal.oldText);
   if(first<0)return clarify('选区里没有指定的旧文字，未修改正文。');
   if(part.indexOf(literal.oldText,first+1)>=0)return clarify('选区里有多处相同的旧文字，请再缩小选区，或指定准确行号。');
   line=source.slice(0,selectedText.start+first).split('\n').length;
  }
  let semanticAction:'modify'|'create'|undefined,appendOnly=false,semanticSelected=false;
  if(semantic){
   if(!bridge||!profileId)throw Error('请先选择一个模型连接。');
   emit({label:'理解指令',detail:'这一步只发送你输入的要求，不发送正文、标题列表或文档信息。',status:'working'});
   const intent=await bridge.studioAiRun({profileId,requestId,intent:{prompt}}) as StudioSemanticIntent;
   if(!valid()||studioVisualController?.editing())throw Error('文档或选区已变化；没有发送目标内容，也未写入。');
   if(!intent||!['edit','chat','clarify'].includes(intent.kind))return clarify('没有识别出可安全执行的编辑意图。未发送正文。');
   emit({label:'理解指令',output:'仅指令已解析。',status:'success'});
   if(intent.kind==='chat')return {message:intent.message,changed:false,textOnlyChat:true as const,outcomeLabel:'仅回答 · 未发送正文'};
   if(intent.kind!=='edit')return clarify(intent.message);
   if(!studioAiSemanticMayEdit(prompt))return clarify('本轮是询问或没有明确允许修改，未发送正文。要写入请说明改动和目标。');
   if(!['modify','create'].includes(intent.action)||!intent.target||typeof intent.target.kind!=='string')return clarify('未能确定操作或目标。未发送正文。');
   semanticAction=intent.action;
   semanticSelected=intent.action==='modify'&&intent.target.kind==='selected';
   appendOnly=intent.action==='create'&&intent.target.kind==='document'&&Object.keys(intent.target).length===1;
   if(!appendOnly){
    const {resolveStudioSemanticTarget}=await import('./studio/ai-semantic-target.mjs');
    const resolved=resolveStudioSemanticTarget(source,parse,intent.target,oldPinLine,prompt);
    if(resolved.message!==undefined)return clarify(resolved.message);
    line=resolved.line;
   }else line=0;
   intentOnly=false;requestId=crypto.randomUUID();
   cleanup=studioAiCanvasMarker(line,appendOnly?'在文末新建内容，现有正文保持不变':'已定位具体元素，等待操作校验');
  }
  if(lineRange)line=lineRange.start;
  if(codeOnly)line=ops.resolveStudioAiCodeTarget(source,parse,line,codeRequest?.quote,lineRange?.code?lineRange:undefined);
  const opScope=appendOnly?'document':literal||flow||codeRequest||lineRange||semantic?'current':scope;
  const whole=opScope==='document';
  const explicitData=semantic||literal||flow||meeting||codeRequest||lineRange?undefined:studioAiDataProjection(studioTableRows(source,parse,line,whole),chartColumns);
  if(chartColumns&&!explicitData)throw Error('所选分类列需有内容，数值列每行都必须是数字；原表未改。');
  const availableCatalog=chosen?[{id:'chosen-local-image',title:'当前选中的本机图片',kind:'localImage'} as const,...catalog]:catalog;
  let state=ops.buildStudioAiContext(source,parse,{line,scope:opScope,catalog:semanticAction==='modify'||literal||flow||meeting||codeOnly||lineRange?[]:availableCatalog,explicitData,dataOnly:!!chartColumns,codeOnly,lineRange:lineRange?.code?undefined:lineRange,...(meeting||codeOnly?{}:{svg,components})});
  const data=semantic?undefined:state.provider.data,coverage=semantic?undefined:state.provider.coverage,contents=appendOnly?[]:state.provider.blocks;
  if(semantic&&!appendOnly&&(contents.length!==1||contents[0].line!==line))return clarify('定位到的元素当前无法安全编辑。没有发送该元素或其他正文。');
  if(appendOnly&&!state.provider.canAppend)return clarify('文档末尾不是安全插入位置，未发送正文。请选中一个可插入的段落。');
  const modifyOps=semanticAction==='modify'?(await import('./studio/ai-semantic-target.mjs')).semanticModifyOps(contents[0]):undefined;
  if(modifyOps&&!modifyOps.length)return clarify('这个元素暂时没有可安全执行的原位修改。未发送或改动其他正文。');
  const selectedExcerpt=semanticSelected&&selectedText?source.slice(selectedText.start,selectedText.end):undefined;
  const partialSelection=selectedExcerpt!==undefined&&selectedExcerpt!==contents[0]?.text;
  if(partialSelection&&(!contents[0]?.editable||!['heading_open','paragraph_open'].includes(contents[0].kind)||!selectedExcerpt?.trim()||selectedExcerpt.length>240||/[\r\n]/u.test(selectedExcerpt)))
   return clarify('当前文字选区跨行、过长或属于结构组件。请只选择要改的一句，或点选整个元素。未发送正文。');
  const outbound=partialSelection?[{id:contents[0].id,kind:'paragraph_open',text:selectedExcerpt!,editable:true}]:contents;
  if(!valid()||studioVisualController?.editing())throw Error('文档或选区已变化，请重新发起操作。');
  const coverageSummary=coverage?'本轮发送 '+coverage.sent+' / '+coverage.total+' 个内容块，其中 '+coverage.withText+' 个带原文。'+(coverage.total>coverage.sent?'未发送 '+(coverage.total-coverage.sent)+' 块。长文可以选定后分段处理。':''):'';
  if(meeting&&!state.provider.canAppend)throw Error('文末不是安全插入位置。请在文末加一个普通段落，或在空白文档生成。原文未改。');
  if(flow&&(contents.length!==1||contents[0].component?.kind!=='flow'))return clarify('定位到第 '+line+' 行的流程图，但它不是目前支持安全改写节点的结构。未修改其他图或正文。');
  let raw:unknown;
  if(literal){
   emit({label:'本机精确编辑',detail:flow?'只匹配已定位流程图的节点名称。':'只匹配指定范围内的原文字串。',output:'不调用模型，不发送正文。',line,status:'success'});
   raw=planStudioLiteralEdit(literal,source,parse,state,selectedText);
  }else{
  if(!bridge||!profile||!profileId)throw Error('请先选择一个模型连接。');
  emit(semantic?{label:'本机定位目标',detail:appendOnly?'文末新增，不发送文中已有的段落、标题或图表。':'本机已确定唯一元素，只向所选模型提供该元素及其可用操作。',output:appendOnly?'文末（不发送已有正文）':'正文第 '+line+' 行',line:line||undefined,status:'success'}:meeting?{label:'准备模拟会议纪要',detail:'只把这条指令交给模型，不发送现有正文或素材。',output:'保留原文，新内容会追加到文末。',status:'success'}:
   {label:'收集本轮范围',detail:lineRange?'只发送第 '+lineRange.start+'–'+lineRange.end+' 行':codeRequest?'只发送定位到的普通代码块，其余正文不发送':chartColumns?'只发送已选的两列':whole?'优先本轮选中块，保护未授权或超限内容':'只读取选中的正文块',input:line?'正文第 '+line+' 行':'没有选区',output:(coverageSummary||contents.length+' 个内容块')+(data?'，已识别 '+data.rows.length+' 行真实表格数据':''),line:line||undefined,status:'success'});
  emit({label:'请求所选模型',detail:profile.mode==='cloud'?'云端：'+profile.name:'本地：'+profile.name,input:profile.model,output:'不会自动更换服务。',status:'working'});
  raw=await bridge.studioAiRun(meeting?{profileId,requestId,meeting:{prompt}}:{profileId,requestId,context:{
   prompt:codeRequest?.instruction??prompt,scope:opScope,blocks:outbound.map(b=>({id:b.id,type:b.kind,text:b.text,editable:b.editable,...('chartType' in b&&b.chartType?{chartType:b.chartType}:{}),...('diagram' in b&&b.diagram?{diagram:b.diagram}:{}),...('component' in b&&b.component?{component:b.component}:{}),...('layout' in b&&b.layout?{layout:b.layout}:{})})),
   catalog:state.provider.catalog.map(c=>({id:c.id,label:c.title,kind:c.kind})),canAppend:semantic?(appendOnly&&state.provider.canAppend):flow?false:state.provider.canAppend,
   ...(appendOnly?{restriction:'create-content' as const}:semanticAction==='modify'?{restriction:'edit-target' as const}:flow?{restriction:'edit-flowchart' as const}:lineRange&&!lineRange.code?{restriction:'replace-lines' as const}:codeOnly?{restriction:'replace-code' as const}:chartColumns?{restriction:'chart-columns' as const}:{}),
   ...(coverage?{coverage}:{}),...(data?{data}:{}),
  }});
  emit({label:'请求所选模型',detail:'已收到完整回复。',status:'success'});
  }
  if(meeting){
   if(!valid()||studioVisualController?.editing())throw Error('文档已变化，未插入模拟会议纪要。');
   const draft=renderDemoMeeting(raw,prompt);
   const [{chartOption},{default:mermaid}]=await Promise.all([import('./renderer/rich-spec.mjs'),mermaidPromise ||= import('mermaid').catch(error=>{mermaidPromise=null;throw error;})]);
   chartOption(draft.barSource);chartOption(draft.sankeySource);
   const flow=await mermaid.parse(validateMermaidSource(draft.flow),{suppressErrors:true});
   if(!flow||!/^flowchart(?:-v2)?$/.test(flow.diagramType))throw Error('生成的流程图未通过语法检查，原文未改。');
   if(!valid()||studioVisualController?.editing())throw Error('文档已变化，未插入模拟会议纪要。');
   const id='studio-ai-validated-meeting';
   state=ops.buildStudioAiContext(source,parse,{scope:'document',catalog:[{id,title:'模拟会议纪要 · 正文、柱状图、桑基图、流程图',kind:'template',markdown:draft.markdown}]});
   raw={kind:'edit',summary:'已在文末加入一份模拟会议纪要，含正文、柱状图、桑基图、流程图'+(wantsMeetingCodeBlock(prompt)?'和代码块':'')+'。可一次撤销。',operations:[{type:'insertTemplate',id}]};
   emit({label:'生成原生图表',detail:'柱状图与桑基图共用一份分工数据；流程图通过语法校验。',status:'success'});
  }
  if(!valid()||studioVisualController?.editing())throw Error('正文或选中的文档已经变化，未写入。请基于当前内容重新发送。');
  if(semanticAction){
   const {guardStudioSemanticReply}=await import('./studio/ai-semantic-target.mjs');
   if(partialSelection&&selectedExcerpt){
    // The provider saw only the selected phrase. Turn its replacement into
    // a host-bound literal edit; the hidden remainder of the paragraph survives.
    const projected={...contents[0],kind:'paragraph_open',text:selectedExcerpt};
    const candidate=guardStudioSemanticReply(raw,semanticAction,projected,false,parse) as {kind:string;operations?:{text?:string}[]};
    if(candidate.kind==='edit'){
     const next=candidate.operations?.[0]?.text;
     if(typeof next!=='string'||!next.trim()||next.length>240||/[\r\n]/u.test(next))return clarify('选区只允许短句的原位替换，未写入正文。');
     raw=planStudioLiteralEdit({kind:'text',oldText:selectedExcerpt,newText:next},source,parse,state,selectedText);
    }else raw=candidate;
   }else raw=guardStudioSemanticReply(raw,semanticAction,contents[0],appendOnly,parse);
   if(!valid()||studioVisualController?.editing())throw Error('目标已变化，未提交操作。');
  }
  emit({label:'校验 Studio 操作',detail:'检查目标、授权范围、源结构和书签批注。',status:'working'});
  const markerLines=[...tab.bookmarks,...tab.annotations.map(mark=>mark.line)];
  let commitAssets=assets;
  const assertCurrent=()=>{if(!valid()||studioVisualController?.editing())throw Error('正文已变化，未写入素材或白板。');};
  const insertScene=await ops.prepareStudioAiSceneInsertion(source,state,raw,prompt,async ref=>{
   if(ref.kind==='localImage'){
    assertCurrent();
    if(!chosen)throw Error('本机图片选择已失效，请重新选择。');
    const file=await window.qingyue.readStudioAsset(chosen.id);
    assertCurrent();
    if(file.id!==chosen.id||file.name!==chosen.name)throw Error('图片已变化，请重新从素材库选择。');
    const asset=await prepareImage(file.bytes,file.name,'balanced');
    assertCurrent();
    return {source:'!['+assetAlt(chosen.name)+']['+asset.id+']',asset};
   }
   const {prepareAiBuiltinScene}=await import('./studio/ai-scene-insert');
   return prepareAiBuiltinScene(ref,mindMapStarter,assertCurrent);
  });
  const prepared=insertScene??await ops.prepareStudioAiWhiteboard(source,state,raw,async(binding,commands)=>{
   const {prepareAiWhiteboard}=await import('./studio/ai-whiteboard-render');
   return prepareAiWhiteboard(binding,commands,assertCurrent);
  });
  if(prepared?.asset){
   commitAssets=new Map(assets??[]);
   addEmbeddedAsset(commitAssets,prepared.asset.id,prepared.asset.uri);
  }
  if(!valid()||studioVisualController?.editing())throw Error('文档已变化，未提交 AI 原件修改。');
  const commitParse=commitAssets===assets?parse:(value:string)=>parser.parse(value,{references:embeddedReferences(commitAssets)});
  const planned=ops.applyStudioAiPlan(source,commitParse,state,raw,markerLines,prepared?.token,prompt);
  if(planned.kind!=='edit'){
   emit({label:planned.kind==='clarify'?'需要你补充':'仅回答',output:planned.message,status:'success'});
   return {message:planned.message,changed:false,outcomeLabel:planned.kind==='clarify'?'需要你补充 · 未修改正文':'未修改正文'};
  }
  if(flow&&(planned.steps.length!==1||planned.steps[0].type!=='editComponent'||planned.steps[0].target!==contents[0].id||planned.steps[0].componentKind!=='flow'))
   throw Error('这条指令只允许修改定位到的流程图。返回的操作与目标不符，未写入。');
  const mermaidKinds:Record<string,RegExp>={
   sequence:/^sequence$/,mindmapDiagram:/^mindmap$/,state:/^stateDiagram(?:-v2)?$/,flow:/^flowchart(?:-v2)?$/,gantt:/^gantt$/,erDiagram:/^(?:er|erDiagram)$/,classDiagram:/^(?:class|classDiagram)(?:Diagram|-v2)?$/,timeline:/^timeline$/,
  };
  const diagrams=planned.steps.flatMap((step,i)=>Object.hasOwn(mermaidKinds,step.componentKind??'')?[{source:step.diagramSource??planned.edits[step.editIndex??i].text,kind:step.componentKind}]:[]);
  if(diagrams.length){
   mermaidPromise ||= import('mermaid').catch(error=>{mermaidPromise=null;throw error;});
   const {default:mermaid}=await mermaidPromise;
   for(const item of diagrams){
    const syntax=await mermaid.parse(validateMermaidSource(item.source),{suppressErrors:true});
    if(!syntax||!mermaidKinds[item.kind!].test(syntax.diagramType))throw Error('图表没有通过语法校验，正文未改。');
   }
  }
  if(!valid()||studioVisualController?.editing())throw Error('正文正在编辑，未覆盖当前草稿。');
  const deletions=planned.steps.reduce((count,step)=>count+(step.type==='delete'?1:step.removals??0),0);
  if(deletions&&(!/删除|删掉|去掉|移除|去除|删了|删去|\bdelete\b|\bremove\b/i.test(prompt)||/(?:不要|不要再|不能|不许|禁止|无需|避免|别).{0,4}(删|移除)|do not delete|don['’]t delete/i.test(prompt)))
   throw Error('模型提出了删除，但本轮没有明确授权删除。正文未改；请指明要删除的位置。');
  const removedObjects=planned.steps.reduce((count,step)=>count+(step.removals??0),0);
  if(removedObjects&&!/(?:删除|删掉|去掉|移除|去除|删去).{0,28}(?:节点|状态|图形|形状|对象|任务|实体|字段|成员|时间点|事件|分组|里程碑|分类|扇区|切片|数据点|分支|指标|热力图.{0,6}(?:行|列)|(?:一|第.{0,4})(?:行|列))|\b(?:delete|remove)\b.{0,30}\b(?:node|state|shape|object|task|entity|field|member|event|milestone|category|slice|branch|row|column)\b/i.test(prompt))
   throw Error('模型提出删除图形对象，但本轮没有明确授权删除指定对象。');
  const disconnected=planned.steps.reduce((count,step)=>count+(step.disconnects??0),0);
  if(disconnected&&(!/(?:断开|解除|取消|去掉|删除|移除|删掉).{0,20}(?:连线|连接|关系|迁移|转换)|(?:连线|连接|关系|迁移|转换).{0,8}(?:断开|去掉|删除|移除)|\bdisconnect\b/i.test(prompt)||/(?:不要|不能|不许|禁止|无需|避免|别).{0,4}(断开|解除|取消|删|移除)/i.test(prompt)))
   throw Error('模型提出断开连线，但本轮没有明确授权，原图未改。');
  if(deletions+disconnected>1&&!window.confirm('本轮将移除 '+(deletions+disconnected)+' 个对象、连线或正文块；一次撤销可恢复。继续吗？'))throw Error('已取消批量删除，正文未改。');
  if(planned.source===source||!planned.edits.length)return {message:'没有需要写入的改动。',changed:false};
  // Verification before the transaction: use only host-reconstructed edits.
  const checked=[...planned.edits].sort((a,b)=>b.start-a.start).reduce((value,e)=>value.slice(0,e.start)+e.text+value.slice(e.end),source);
  if(checked!==planned.source)throw Error('操作与校验结果不一致，正文保持不变。');
  for(const step of planned.steps)emit({label:studioAiActions[step.type]||'正文操作',detail:step.detail,line:step.line,status:'working',output:'已校验，正在写入正文。'});
  const edits=studioAiMonacoEdits(source,planned.edits,model.getEOL());
  const anchorLine=planned.changedLines[0]??(line||1);
  const scroll=previewScroll.scrollTop,tracked=markerHistoryFor(model),beforeAlt=model.getAlternativeVersionId();
  editor.pushUndoStop();
  if(markerLines.length)tracked?.prepare(model.getAlternativeVersionId(),tab,planned.lineMap);
  try{if(!editor.executeEdits('studio-ai-turn',edits))throw Error('编辑器未接受本轮操作，未写入。');}
  finally{if(tracked?.incoming)tracked.incoming=undefined;}
  editor.pushUndoStop();
  // Detect any violation of the editor's transaction contract; reverse only this edit.
  if(model.getValue(monaco.editor.EndOfLinePreference.LF)!==planned.source){
   await (model as monaco.editor.ITextModel&{undo():void|Promise<void>}).undo();
   throw Error('写入校验失败，本轮操作已撤回。');
  }
  if(commitAssets!==assets)tab.embeddedAssets=commitAssets;
  if(planned.steps.some(step=>step.type==='insertLocalImage')&&studioAiLocalAsset===chosen)studioAiLocalAsset=undefined;
  const applied=model.getAlternativeVersionId();
  setDirty(true);renderMarkdown();previewScroll.scrollTop=scroll;
  if(planned.changedLines.length)rememberStudioAiLine(model,anchorLine);
  else{studioAiRecentAnchor?.tracking.clear();studioAiRecentAnchor=null;}
  if(studioAiPinnedElement===pinAtRequest&&pinAtRequest){
   clearStudioAiPin();
   if(opScope==='current'&&planned.changedLines.length)pinStudioAiLine(anchorLine);
   studioAiUndoPin=oldPinLine?{model,before:beforeAlt,after:applied,oldLine:oldPinLine,result:studioAiPinnedElement}:null;
  }
  rememberStudioReviewLine(Math.max(1,Math.min(anchorLine,model.getLineCount())));
  const excerpt=(value:string)=>{
   const chars=Array.from(value.trim());return chars.length<=800?chars.join(''):chars.slice(0,800).join('')+'…（摘录）';
  };
  for(const [i,step] of planned.steps.entries()){
   const editIndex=step.editIndex??i,edit=planned.edits[editIndex];
   const plain=['replace','replaceCode','insertCode','delete','insertAfter','insertBefore','append'].includes(step.type)&&!planned.steps.some((other,j)=>j!==i&&(other.editIndex??j)===editIndex);
   const textPreview=edit&&plain?{
    ...(edit.end>edit.start?{before:excerpt(source.slice(edit.start,edit.end))}:{}),
    ...(edit.text.trim()?{after:excerpt(edit.text)}:{}),
   }:undefined;
   const sourceDetail=step.type==='insertLocalImage'?'当前选中的单张本机图片；未上传给模型':
    step.type==='insertScene'?'选择的内置素材；只在当前文档生成副本':
    step.type==='layoutBlock'?'正文第 '+step.originalLine+' 行':
    ['editSvg','editComponent'].includes(step.type)?'原图，第 '+step.originalLine+' 行':
    step.type==='insertChart'?'使用选中的原始数据，不使用示例数值。':step.type==='insertChartFromPrompt'?'使用本轮指令中的数据。':
    meeting&&step.type==='insertTemplate'?'内容为模拟会议，数据仅演示；未改写原文。':
    ['insertExample','insertTemplate'].includes(step.type)?'使用已登记的目录条目。':undefined;
   const outputDetail=step.type==='insertLocalImage'?'已从本机嵌入文档，保存后随文档保留。':
    step.type==='insertScene'?'源场景与正文展示同步，保存重开后仍可编辑。':
    step.type==='layoutBlock'?'已调整，定位可查看新位置；本轮可撤销。':
    ['editSvg','editComponent'].includes(step.type)?'已写入当前编辑器，未自动保存到文件。原图仍可手动编辑。':
    step.type==='insertTimeline'?'时间线已通过 Mermaid 语法检查，可在正文继续编辑。':step.type==='insertFlowchart'?'流程图已通过 Mermaid 语法检查，可在正文继续编辑。':
    ['insertChart','insertChartFromPrompt'].includes(step.type)?'已在正文插入原生可编辑图表。':
    ['insertExample','insertTemplate'].includes(step.type)?'已插入正文，可定位和撤销。':undefined;
   emit({label:studioAiActions[step.type]||'正文操作',detail:step.detail,line:step.line,status:'success',
    input:sourceDetail,output:outputDetail,preview:textPreview});
  }
  requestAnimationFrame(()=>{
   if(activeTab()!==tab||editor.getModel()!==model||model.getAlternativeVersionId()!==applied)return;
   const changed=planned.changedLines.flatMap(n=>{const target=preview.querySelector<HTMLElement>('[data-qy-line="'+n+'"]');return target?[target]:[];});
   changed.forEach(target=>target.classList.add('studio-ai-changed'));
   changed[0]?.scrollIntoView({block:'nearest',behavior:'auto'});
   window.setTimeout(()=>changed.forEach(target=>target.classList.remove('studio-ai-changed')),4200);
  });
  emit({label:'提交到正文',output:planned.steps.length+' 项改动已写入。可一次撤销，尚未自动保存。',line:anchorLine,status:'success'});
  return {message:planned.summary||'已直接修改正文。',changed:true,line:anchorLine,undo:async()=>{
   if(activeTab()!==tab||editor.getModel()!==model||model.getAlternativeVersionId()!==applied||studioVisualController?.editing())
    return {ok:false,message:'本轮之后还有其他编辑，未撤销。请先按正文的撤销顺序处理后续改动。'};
   try{await (model as monaco.editor.ITextModel&{undo():void|Promise<void>}).undo();}
   catch{return {ok:false,message:'编辑器没有完成撤销，请检查当前正文后重试。'};}
   if(tab.model!==model||model.getValue(monaco.editor.EndOfLinePreference.LF)!==source)
    return {ok:false,message:'未能确认正文已恢复，请检查当前内容。'};
   return {ok:true,message:'已撤销本轮改动，正文已恢复，尚未自动保存。'};
  }};
 }finally{
  unsubscribe?.();cleanup();signal.removeEventListener('abort',cancel);
 }
}
function flushStudioVisualDraft(){return studioVisualController?.flush()??true;}
// Monaco's global undo command prefers a focused native input. The source editor is
// hidden during visual authoring, so address its model directly, not the focus target.
function changeStudioDocumentHistory(redo=false){
 if(!flushStudioVisualDraft())return;
 const model=editor.getModel() as (monaco.editor.ITextModel&{undo():void|Promise<void>;redo():void|Promise<void>})|null;
 if(!model||model!==activeTab()?.model)return;
 void Promise.resolve(redo?model.redo():model.undo()).catch(error=>showToast(String(error),'error'));
}

let disposeStudioBlockControls:(()=>void)|undefined;
function disposeStudioVisual(){disposeStudioBlockControls?.();disposeStudioBlockControls=undefined;studioVisualController?.dispose();studioVisualController=null;if(__STUDIO__)showStudioBlock(null);}
function syncStudioVisualMode(){
  const button=document.querySelector<HTMLButtonElement>('#studio-visual-button'),bar=document.querySelector<HTMLElement>('#studio-visual-bar');
  if(!button||!bar)return;
  button.disabled=!activeTab()?.model||currentDocumentKind!=='text'||!markdownDocument||!!activeTab()?.largeMode;
  button.classList.toggle('active',studioVisualEnabled);
  button.setAttribute('aria-pressed',String(studioVisualEnabled));
  bar.hidden=!studioVisualEnabled;appShell.dataset.studioVisual=String(studioVisualEnabled);
  syncAuthoringLayout();
  syncStudioInspector();
  if(studioVisualEnabled)document.querySelectorAll('.view-tab[data-mode]').forEach(b=>b.classList.remove('active'));
}
function setStudioVisualMode(enabled:boolean,refresh=true){
 if(!enabled&&pageCanvasTab){if(!flushStudioPageCanvas())return;closeStudioPageCanvas();}
  if(!__STUDIO__||!flushStudioVisualDraft())return;
  if(enabled&&(!activeTab()?.model||currentDocumentKind!=='text'||!markdownDocument||activeTab()?.largeMode))return showToast('请打开普通 Markdown 文档');
  disposeStudioVisual();studioVisualEnabled=enabled;
 if(!enabled){studioReviewAnchor?.tracking.clear();studioReviewAnchor=null;}
  if(enabled){setStudioHome(false);setProjectOpen(false);setOutlineOpen(false);studioInspectorOpen=false;}
  if(refresh){closeDocumentFind();applyView('preview');renderMarkdown();}
  syncStudioVisualMode();
  syncStudioMarkdownToolbar();
}
async function decorateStudioVisual(generation:number){
  if(!__STUDIO__||!studioVisualEnabled||generation!==markdownGeneration||!markdownDocument)return;
  const tab=activeTab(),model=tab?.model;if(!tab||!model||tab.largeMode)return;
  const source=model.getValue(monaco.editor.EndOfLinePreference.LF),version=model.getVersionId();
  if(normalizeEmbeddedAudio(source)!==source){showToast('音频 HTML 影响行定位，请使用源码模式编辑此文档');return;}
  try{
    const {mountStudioVisualEditor,applyVisualTextEdit}=await import('./studio/visual-editor');
    if(!studioVisualEnabled||generation!==markdownGeneration||activeTab()!==tab||editor.getModel()!==model||model.getVersionId()!==version)return;
    const parse=(value:string)=>md.parse(value,{references:embeddedReferences(tab.embeddedAssets)});
    let restoringVisualFocus=false;
    studioVisualController=mountStudioVisualEditor(preview,{
      source,parse,isCurrent:()=>studioVisualEnabled&&activeTab()===tab&&editor.getModel()===model&&model.getVersionId()===version,
      actions:document.querySelector<HTMLElement>('#studio-inline-actions')!,requestFocus:(key,offset)=>{pendingStudioFocus={tab,key,offset};scheduleRender();},next:()=>void appendStudioVisualText('新段落'),
      selected:target=>{if(target){const line=source.slice(0,target.start).split('\n').length;if(!restoringVisualFocus)pinStudioAiLine(line);rememberStudioReviewLine(line);}showStudioBlock(target?{kind:({heading:'标题',paragraph:'正文',list:'列表项',quote:'引用',task:'待办项',cell:'表格单元格',image:'图片说明'} as const)[target.kind],line:target.line,summary:target.runs.map(r=>r.text).join('').slice(0,180),editing:true,format:target.kind!=='image'&&target.kind!=='task'}:null);},
      apply:(target,runs)=>{
        if(activeTab()!==tab||editor.getModel()!==model||model.getVersionId()!==version)throw Error('文档已变化，未覆盖原文；请取消后重新编辑');
        const edit=applyVisualTextEdit(source,parse,target,runs);if(edit.source===source)return;
        // Source offsets are LF based, so convert through line/column positions
        // rather than raw offsets in CRLF models.
        const position=(offset:number)=>{const part=source.slice(0,offset).split('\n');return {line:part.length,column:part.at(-1)!.length+1};};
        const a=position(edit.start),b=position(edit.end);editor.pushUndoStop();
        if(!editor.executeEdits('studio-visual-inline',[{range:new monaco.Range(a.line,a.column,b.line,b.column),text:edit.text,forceMoveMarkers:true}]))throw Error('原位写入失败');
        pinStudioAiLine(a.line);
        editor.pushUndoStop();setDirty(true);
        if(studioWritingAnchor?.tab===tab&&studioWritingAnchor.line===target.line)studioWritingAnchor.version=model.getVersionId();
      },
      save:()=>void saveCurrent(),
      cancelled:()=>{if(activeTab()===tab&&model.getVersionId()!==version)scheduleRender();},
      report:(message,error)=>showToast(message,error?'error':'normal'),
    });
    const pending=pendingStudioFocus;pendingStudioFocus=null;
    if(pending?.tab===tab){
     // Opening a new document focuses its placeholder; that is not a user selection for AI.
     restoringVisualFocus=true;try{studioVisualController.start(pending.key,pending.offset);}finally{restoringVisualFocus=false;}
    }else paintStudioInsertionCaret();
  }catch(error){showToast(String(error),'error');}
}
async function appendStudioVisualText(snippet:string,focus?:string){
  if(!__STUDIO__||!studioVisualEnabled||!studioInsertTools||!flushStudioVisualDraft())return;
  const tab=activeTab(),model=tab?.model;if(!tab||!model||!markdownDocument)return;
  const source=model.getValue(monaco.editor.EndOfLinePreference.LF),writing=currentStudioWritingAnchor(),line=writing?.line;
  try{
    const parse=(value:string)=>md.parse(value,{references:embeddedReferences(tab.embeddedAssets)});
    const anchor=line===undefined?{index:null,offset:source.length,label:'文档末尾'}:studioInsertTools.resolveStudioAnchor(source,parse,line,writing?.boundary?.before,!!writing?.boundary);
    if(!anchor)throw Error('当前内容块不能作为插入位置。请选正文段落，或在源码中插入。');
    const next=studioInsertTools.planStudioInsert(source,parse,anchor,snippet);
    const start=next.start+(model.getEOL()==='\r\n'?source.slice(0,next.start).split('\n').length-1:0);
    editor.pushUndoStop();
    const nativeText=next.text.replace(/\n/g,model.getEOL());
    if(!editor.executeEdits('studio-visual-add',[{range:monaco.Range.fromPositions(model.getPositionAt(start)),text:nativeText,forceMoveMarkers:true}]))throw Error('插入失败');
    editor.pushUndoStop();setDirty(true);
    studioWritingAnchor={tab,line:next.line,version:model.getVersionId(),boundary:snippet===pagePlan?.PAGE_BREAK_MARKDOWN?{before:false}:undefined};
    const kind=focus??(snippet.startsWith('#')?'heading':snippet.startsWith('- ')?'list':'paragraph');
    if(kind)pendingStudioFocus={tab,key:kind+':'+next.line+(kind==='cell'?':0:0':''),offset:-1};
    renderMarkdown();
    requestAnimationFrame(()=>{
      const inserted=preview.querySelector<HTMLElement>('[data-qy-line="'+next.line+'"]');
      const target=snippet===pagePlan?.PAGE_BREAK_MARKDOWN&&pageCanvasTab&&inserted?.nextElementSibling?.classList.contains('studio-document-sheet')?inserted.nextElementSibling:inserted;
      target?.scrollIntoView({block:'nearest'});
    });
  }catch(error){showToast(error instanceof Error?error.message:String(error),'error');}
}


function syncStudioMarkdownToolbar(){
  const toolbar=document.querySelector<HTMLElement>('#studio-markdown-toolbar');
  if(!toolbar)return;
  const visible=!!__STUDIO__&&!!activeTab()?.model&&markdownDocument&&currentDocumentKind==='text'&&!studioVisualEnabled&&(currentView==='edit'||currentView==='split');
  const changed=toolbar.hidden===visible;toolbar.hidden=!visible;
  if(changed)requestAnimationFrame(()=>editor.layout());
}
function insertStudioMarkdown(value:string,placeholder=''){
  const model=editor?.getModel();if(!model)return;
  const range=editor.getSelection()||new monaco.Range(1,1,1,1);
  const start=model.getOffsetAt(range.getStartPosition());
  editor.pushUndoStop();
  if(!editor.executeEdits('studio-markdown-toolbar',[{range,text:value,forceMoveMarkers:true}]))return;
  if(placeholder){
    const offset=value.indexOf(placeholder);
    if(offset>=0){const a=model.getPositionAt(start+offset),b=model.getPositionAt(start+offset+placeholder.length);editor.setSelection(new monaco.Range(a.lineNumber,a.column,b.lineNumber,b.column));}
  }
  editor.pushUndoStop();setDirty(true);editor.focus();
}
function applyStudioMarkdownAction(action:string){
  const model=editor?.getModel();if(!model)return;
  const range=editor.getSelection()||new monaco.Range(1,1,1,1);
  const selected=model.getValueInRange(range),lines=selected.split(/\r?\n/),fence=String.fromCharCode(96).repeat(3);
  if(action==='bold'||action==='italic'){
    const value=selected||'重点内容',mark=action==='bold'?'**':'*';insertStudioMarkdown(mark+value+mark,selected?'':value);
  }else if(action==='heading'){
    const value=selected||'章节标题';insertStudioMarkdown('## '+value,selected?'':value);
  }else if(action==='quote'){
    const value=selected?lines.map(line=>'> '+line).join('\n'):'> 引用内容';insertStudioMarkdown(value,selected?'':'引用内容');
  }else if(action==='list'||action==='ordered'||action==='task'){
    const prefix=action==='list'?'- ':action==='task'?'- [ ] ':'1. ';
    const value=selected?lines.map(line=>prefix+line).join('\n'):action==='task'?'- [ ] 待办事项一\n- [ ] 待办事项二':action==='ordered'?'1. 第一步\n2. 第二步':'- 列表项一\n- 列表项二';
    insertStudioMarkdown(value,selected?'':action==='task'?'待办事项一':action==='ordered'?'第一步':'列表项一');
  }else if(action==='table'){
    insertStudioMarkdown('| 项目 | 内容 | 备注 |\n| --- | --- | --- |\n| 项目一 | 待填写 | 待填写 |\n| 项目二 | 待填写 | 待填写 |');
  }else if(action==='link'){
    const value=selected||'链接文字';insertStudioMarkdown('['+value+'](https://example.com)',selected?'':value);
  }else if(action==='code'){
    const value=selected||'在这里输入代码';insertStudioMarkdown(fence+'text\n'+value+'\n'+fence,selected?'':value);
  }else if(action==='mermaid'){
    insertStudioMarkdown(fence+'mermaid\nflowchart TD\n  A[开始] --> B[处理任务]\n  B --> C{是否完成？}\n  C -->|是| D[结束]\n  C -->|否| B\n'+fence);
  }else if(action==='math'){
    const value=selected||'x^2 + y^2 = z^2';insertStudioMarkdown('\n\n$$\n'+value+'\n$$\n\n',selected?'':value);
  }else if(action==='divider'){
    insertStudioMarkdown('\n\n---\n\n');
  }else if(action==='image'){
    document.querySelector<HTMLButtonElement>('#insert-button')?.click();
  }
}
function mountStudioMarkdownToolbar(){
  if(!__STUDIO__)return;
  const pane=document.querySelector<HTMLElement>('.editor-pane');if(!pane||pane.querySelector('#studio-markdown-toolbar'))return;
  const markup='<div class="studio-markdown-toolbar" id="studio-markdown-toolbar" hidden aria-label="Markdown 快速插入工具"><span class="studio-markdown-toolbar-label">快速插入</span><button type="button" data-md-action="heading">标题</button><button type="button" data-md-action="bold">加粗</button><button type="button" data-md-action="italic">斜体</button><button type="button" data-md-action="quote">引用</button><button type="button" data-md-action="list">列表</button><button type="button" data-md-action="task">任务</button><button type="button" data-md-action="table">表格</button><button type="button" data-md-action="link">链接</button><button type="button" data-md-action="image">图片</button><details class="studio-md-tool-menu"><summary>更多 ▾</summary><div class="studio-md-tool-popover"><button type="button" data-md-action="ordered">编号列表</button><button type="button" data-md-action="code">代码块</button><button type="button" data-md-action="mermaid">流程图</button><button type="button" data-md-action="math">数学公式</button><button type="button" data-md-action="divider">分隔线</button></div></details><details class="studio-md-tool-menu studio-md-help"><summary>语法速查</summary><div class="studio-md-help-content"><div><code># 标题</code><span>用 # 数量控制层级</span></div><div><code>**文字**</code><span>加粗强调</span></div><div><code>*文字*</code><span>斜体强调</span></div><div><code>&gt; 引用</code><span>引用原话或提示</span></div><div><code>- 项目</code><span>无序列表</span></div><div><code>1. 项目</code><span>有序列表</span></div><div><code>- [ ] 任务</code><span>可勾选任务</span></div><div><code>| A | B |</code><span>表格</span></div><div><code>[文字](链接)</code><span>超链接</span></div><div><code>&#96;&#96;&#96;</code><span>代码块</span></div><div><code>$x^2$ 或 $$x^2$$</code><span>数学公式</span></div><div><code>&#96;&#96;&#96;mermaid</code><span>流程图与时序图</span></div></div></details></div>';
  pane.insertAdjacentHTML('afterbegin',markup);
  pane.querySelectorAll<HTMLButtonElement>('[data-md-action]').forEach(button=>button.addEventListener('click',()=>{
    applyStudioMarkdownAction(button.dataset.mdAction||'');
    const menu=button.closest('details');if(menu)menu.open=false;
  }));
  syncStudioMarkdownToolbar();editor.layout();
}

type StudioChartRequest={type:StudioChart;anchor:StudioAnchor;source:string;tab:TabState;version:number;seed?:{table:import('./studio/studio-spec.mjs').Table;label:string}};
let studioDropMarker:HTMLElement|null=null;
function setStudioWritingDropLabel(label:string|null){
 if(studioWritingDropLabel===label)return;
 studioWritingDropLabel=label;syncStudioWritingLabel();
}
function clearStudioDropTarget(){studioDropMarker?.remove();studioDropMarker=null;setStudioWritingDropLabel(null);}
function studioDropLine(x:number,y:number,target:Element){
 if(target.closest('#preview')){
  // A drop on a source code block must not become a nearby insertion.
  // Rich blocks retain their own visual boundary; only raw Markdown code is excluded.
  if(target.closest('pre')&&!target.closest('.qy-rich-block'))return null;
  const hit=studioPagination?.documentBlockAt(preview,target);
  if(hit&&preview.contains(hit)){
   const visual=studioPagination?.documentBlockFragment(preview,target)??hit,rect=visual.getBoundingClientRect();
   const before=studioPagination?studioPagination.documentTableBoundary(hit,visual,y):y<rect.top+rect.height/2;
   return before===null?null:{line:Number(hit.dataset.qyLine),before,rect};
  }
  const blocks=studioDocumentBlocks().filter(node=>!!node.dataset.qyLine&&!node.classList.contains('studio-page-break'));
  const sheet=target.closest<HTMLElement>('.studio-document-sheet');
  if(sheet?.dataset.emptySheet==='true'){
   const prev=sheet.previousElementSibling as HTMLElement|null,next=sheet.nextElementSibling as HTMLElement|null;
   const marker=prev?.classList.contains('studio-page-break')?prev:next?.classList.contains('studio-page-break')?next:null;
   if(marker?.dataset.qyLine)return {line:Number(marker.dataset.qyLine),before:marker===next,rect:sheet.querySelector('.studio-document-sheet-body')!.getBoundingClientRect()};
  }
  const inSheet=sheet?blocks.filter(block=>sheet.contains(block)):blocks;
  const next=inSheet.find(block=>y<block.getBoundingClientRect().top);
  const block=next||inSheet.at(-1)||blocks.at(-1);
  if(block)return {line:Number(block.dataset.qyLine),before:!!next,rect:block.getBoundingClientRect()};
  return {line:1,before:false,rect:preview.getBoundingClientRect()};
 }
 if(target.closest('.editor-pane')){
  const position=editor.getTargetAtClientPoint(x,y)?.position;
  if(position)return {line:position.lineNumber,before:false,rect:target.closest('.editor-pane')!.getBoundingClientRect()};
 }
 return null;
}
function findStudioChartAnchor(location?:{x:number;y:number;target:Element}){
 const tab=activeTab(),model=tab?.model;
 if(!studioInsertTools||!tab||!model||tab.largeMode||!markdownDocument||appShell.dataset.studioHome==='true'||!utilityModal.hidden)return null;
 const point=location?studioDropLine(location.x,location.y,location.target):null;
 if(location&&!point)return null;
 if(point&&point.rect.width<=0)return null;
 const source=model.getValue(monaco.editor.EndOfLinePreference.LF);
 if(location?.target.closest('#preview')&&(previewStale||normalizeEmbeddedAudio(source)!==source))return null;
 const parse=(q:string)=>md.parse(q,{references:embeddedReferences(tab.embeddedAssets)});
 const selected=studioVisualEnabled?currentStudioWritingAnchor():null;
 const boundary=!location?selected?.boundary:undefined;
 const line=point?.line||selected?.line||editor.getPosition()?.lineNumber||1;
 let anchor=studioInsertTools.resolveStudioAnchor(source,parse,line,point?.before??boundary?.before,!!location?.target.closest('#preview')||!!boundary);
 if(!anchor&&!location&&!boundary&&studioVisualEnabled&&!previewStale){
  const rendered=studioDocumentBlocks().map(el=>Number(el.dataset.qyLine)).filter(n=>Number.isInteger(n)&&n>0);
  const nearest=rendered.filter(n=>n<=line).at(-1)??rendered[0];
  if(nearest)anchor=studioInsertTools.resolveStudioAnchor(source,parse,nearest,false,true);
 }
 return anchor?{anchor,tab,source,version:model.getVersionId(),point}:null;
}
function showStudioDropTarget(x:number,y:number,target:Element,label:string){
 try{
  const found=findStudioChartAnchor({x,y,target});if(!found?.point){clearStudioDropTarget();return false;}
  const {rect,before}=found.point;
  setStudioWritingDropLabel(found.anchor.label);
  if(!studioDropMarker){studioDropMarker=document.createElement('div');studioDropMarker.id='studio-chart-drop-marker';studioDropMarker.setAttribute('aria-hidden','true');studioDropMarker.append(document.createElement('span'));document.body.append(studioDropMarker);}
  studioDropMarker.firstElementChild!.textContent=label;
  const canvas=target.closest('#preview')?previewScroll.getBoundingClientRect():rect;
  Object.assign(studioDropMarker.style,{left:Math.max(rect.left,canvas.left)+'px',width:Math.min(rect.width,canvas.width)+'px',top:Math.max(canvas.top,Math.min(canvas.bottom-3,target.closest('#preview')?(before?rect.top:rect.bottom):y))+'px'});
  return true;
 }catch{clearStudioDropTarget();return false;}
}
async function openChartFromDocumentTable(line:number){
 try{
  const tab=activeTab(),model=tab?.model,tools=studioInsertTools;
  if(!tab||!model||!tools||!markdownDocument||tab.largeMode||!utilityModal.hidden||!flushStudioVisualDraft())return;
  const source=model.getValue(monaco.editor.EndOfLinePreference.LF),version=model.getVersionId();
  const parse=(value:string)=>md.parse(value,{references:embeddedReferences(tab.embeddedAssets)});
  const chosen=studioTableRows(source,parse,line,false,200,25);
  if(!chosen||chosen.line!==line)throw Error('请选中普通 Markdown 表格。支持 200 行、25 列以内的表格，不会改动原表。');
  const anchor=tools.resolveStudioAnchor(source,parse,line,false,true);
  if(!anchor)throw Error('未找到原表后的可插入位置，正文未改。');
  const {tableFromRows}=await import('./studio/studio-spec.mjs');
  if(activeTab()!==tab||tab.model!==model||model.getVersionId()!==version||!utilityModal.hidden)return;
  const table=tableFromRows([chosen.columns,...chosen.rows]);
  await showStudioComposer(undefined,{type:'bar',anchor,source,tab,version,seed:{table,label:'来自正文第 '+line+' 行表格 · 图表与原表独立'}});
 }catch(error){showToast(error instanceof Error?error.message:String(error),'error');}
}
async function openStudioChartAt(type:StudioChart,location?:{x:number;y:number;target:Element}){
 try {
  if(!flushStudioVisualDraft())return;
  const found=findStudioChartAnchor(location);
  if(!found){showToast('请在普通 Markdown 文档的可编辑段落边界插入图表');return;}
  await showStudioComposer(undefined,{type,...found});
 }catch(error){showToast(String(error),'error');}
}

function insertStudioSidebarSnippet(body:string,name:string,location?:StudioAssetDropPoint){
 try{
  if(!flushStudioVisualDraft())return;
  const state=findStudioChartAnchor(location);if(!state||!studioInsertTools)throw Error('请先打开 Markdown 文档，再选择正文位置');
  const {tab,source,anchor}=state,model=tab.model!;
  const parsed=splitEmbeddedAssets(body),assets=new Map(tab.embeddedAssets||[]);
  for(const [id,uri] of parsed.assets)addEmbeddedAsset(assets,id,uri);
  const result=studioInsertTools.planStudioInsert(source,q=>md.parse(q,{references:embeddedReferences(assets)}),anchor,parsed.body);
  const head=source.slice(0,result.start).split('\n'),at=new monaco.Position(head.length,head.at(-1)!.length+1);
  applyStudioTrackedInsert(tab,'studio-catalog-insert',monaco.Range.fromPositions(at),result.text,'没有写入当前文档');
  tab.embeddedAssets=assets;editor.pushUndoStop();setDirty(true);renderMarkdown();showToast('已插入「'+name+'」，Ctrl+Z 可撤销');
 }catch(error){showToast(String(error),'error');}
}
const mindMapStarter=(layout:string)=>{
 const leaf=(text:string)=>({data:{text},children:[]});
 return {layout,data:{text:layout==='fishbone'?'待分析的问题':'中心主题'},children:layout==='fishbone'?['流程','人员','环境','工具'].map(text=>({data:{text},children:[leaf('可能的原因')]})):[leaf('分支主题一'),leaf('分支主题二')]};
};
async function insertStudioMindMapPreset(layout:string,location:StudioAssetDropPoint){
 try{
  if(!flushStudioVisualDraft())return;
  const target=findStudioChartAnchor(location);
  if(!target)throw Error('请选择正文中的可插入位置');
  const {mindMapSnapshot}=await import('./studio/studio-spec.mjs'),data=mindMapStarter(layout);
  await persistStudioScene(target.tab,target.version,'mindmap',data,mindMapSnapshot(data).markdown,()=>utilityModal.hidden,undefined,undefined,target.anchor);
 }catch(error){showToast(String(error),'error');}
}
async function showStudioExampleAt(item:import('./studio/rich-gallery').StudioExample,location?:StudioAssetDropPoint,bound?:{start:number;end:number;original:string}){
 try{await runStudioChartForm(item,location,bound);}catch(error){showToast(String(error),'error');}
}
async function runStudioChartForm(item:import('./studio/rich-gallery').StudioExample,location?:StudioAssetDropPoint,bound?:{start:number;end:number;original:string}){
 const invokingControl=document.activeElement;
 if(!flushStudioVisualDraft())return;
 const tools=studioInsertTools,active=activeTab(),activeModel=active?.model;
 const state=bound&&active&&activeModel?{tab:active,source:activeModel.getValue(monaco.editor.EndOfLinePreference.LF),version:activeModel.getVersionId(),anchor:null}:findStudioChartAnchor(location);
 if(!state||!tools){showToast('请先在普通 Markdown 文档选择可插入的段落');return;}
 const {tab,source,version,anchor}=state,model=tab.model!;
 const [{mountAdvancedTableEditor},{mountChartForm},{mountVisualChartEditing}]=await Promise.all([import('./studio/advanced-editor'),import('./studio/chart-form'),import('./studio/visual-chart-edit')]);
 if(activeTab()!==tab||model.getVersionId()!==version||!utilityModal.hidden)return;
 if(bound&&source.split('\n').slice(bound.start-1,bound.end).join('\n')!==bound.original)throw Error('此块已变化，请重新选择');
 const content=showStudioWorkspace(item.title,'example',true);
 const card=utilityModal.querySelector('.utility-card')!;
 card.classList.add('studio-card');
 const loc=document.createElement('p');loc.className='studio-insert-location';loc.textContent=bound?'编辑原位置 · 第 '+bound.start+' 行':'插入位置：'+anchor!.label;
 const ui=document.createElement('div');ui.className='studio-example-editor studio-example-canvas-first';
 ui.dataset.exampleTab='preview';
 ui.innerHTML='<div class="studio-example-tabs" role="group" aria-label="编辑视图"><button type="button" data-example-tab="preview" aria-pressed="true"><i class="codicon codicon-symbol-color" aria-hidden="true"></i>画布</button><button type="button" data-example-tab="data" aria-pressed="false"><i class="codicon codicon-settings" aria-hidden="true"></i>数据与结构</button></div><div class="studio-example-config"><div class="studio-advanced-data"></div><div class="studio-gallery-chart-form"></div><textarea hidden readonly aria-label="内部图表数据"></textarea></div><div class="studio-example-output"><div class="studio-example-attributes"></div><div class="studio-example-preview" aria-label="可编辑图形画布"></div></div><p role="status"></p><div class="modal-actions"><button type="button" class="button ghost" data-example-refresh>应用到画布</button><button type="button" class="button primary" data-example-insert disabled>插入到此处</button></div>';
 const input=ui.querySelector('textarea')!,out=ui.querySelector<HTMLElement>('.studio-example-preview')!,message=ui.querySelector('p')!;
 const insert=ui.querySelector<HTMLButtonElement>('[data-example-insert]')!,refresh=ui.querySelector<HTMLButtonElement>('[data-example-refresh]')!;
 input.value=['svg','mermaid'].includes(item.kind)?item.source:JSON.stringify(JSON.parse(item.source),null,2);
 content.append(loc,ui);const initialConfig=input.value;let generation=0,validated='',inserted=false;
 const setExampleTab=(tab:'data'|'preview')=>{
  ui.dataset.exampleTab=tab;
  for(const button of ui.querySelectorAll<HTMLElement>('[data-example-tab]'))button.setAttribute('aria-pressed',String(button.dataset.exampleTab===tab));
 };
 for(const button of ui.querySelectorAll<HTMLButtonElement>('[data-example-tab]'))button.onclick=()=>setExampleTab(button.dataset.exampleTab==='preview'?'preview':'data');
 let editing:ReturnType<typeof mountAdvancedTableEditor>=null;
 const tableHost=ui.querySelector<HTMLElement>('.studio-advanced-data')!;
 const formHost=ui.querySelector<HTMLElement>('.studio-gallery-chart-form')!;
 let formDirty=false;
 let direct:ReturnType<typeof mountVisualChartEditing>|undefined;
 const dirtyForm=()=>{formDirty=true;insert.disabled=true;message.textContent='改动还未应用到画布。';};
 let form=mountChartForm(formHost,item.kind,input.value,dirtyForm);
 if(bound)insert.textContent='更新原位置';
 const reviveForm=()=>{formHost.replaceChildren();form=mountChartForm(formHost,item.kind,input.value,dirtyForm);};
 function resetTable(){
  editing?.dispose();
  editing=mountAdvancedTableEditor(tableHost,item.kind,input.value,dirty=>{input.readOnly=dirty;insert.disabled=true;message.textContent=dirty?'改动还未应用到画布。':'已撤销数据修改。';});
  const dataTab=ui.querySelector<HTMLButtonElement>('[data-example-tab=data]');if(dataTab)dataTab.lastChild!.textContent=editing?' 数据与样式':' 结构设置';
 }
 resetTable();
 const alive=()=>ui.isConnected&&!utilityModal.hidden&&utilityModal.dataset.studioWorkbench==='example';
 const dispose=()=>{generation++;direct?.dispose();editing?.dispose();disposeRichBlocks(out);};
 studioContextualClose=()=>{
  if(!inserted&&(formDirty||editing?.dirty||direct?.hasUnapplied()||input.value!==initialConfig)&&!window.confirm('这个图形还有未写入文档的修改。确定放弃吗？'))return false;
  dispose();if(activeUtilityCleanup===dispose)activeUtilityCleanup=null;studioContextualClose=null;utilityModal.hidden=true;syncStudioWorkspace();
  let returned=false;
  if(!inserted&&activeTab()===tab&&invokingControl instanceof HTMLElement&&invokingControl.isConnected&&invokingControl.matches('button:not([disabled]),[tabindex="0"]')){
   invokingControl.focus({preventScroll:true});returned=document.activeElement===invokingControl;
  }
  if(!returned)studioWorkspacePanel?.focus();
  return true;
 };
 activeUtilityCleanup=dispose;
 const parse=(value:string)=>md.parse(value,{references:embeddedReferences(tab.embeddedAssets)});
 const make=()=>{
  const fence='~'.repeat(3);
  const draft=fence+item.kind+'\n'+input.value.trim()+'\n'+fence;
  const tokens=parse(draft);
  if(tokens.length!==1||tokens[0].type!=='fence'||tokens[0].info!==item.kind||tokens[0].content.trim()!==input.value.trim())throw Error('配置不能包含额外的 Markdown 代码围栏');
  return draft;
 };
 const update=async(showPreview=false)=>{
  const ticket=++generation;direct?.suspend();insert.disabled=true;refresh.disabled=true;message.textContent='正在更新预览…';
  try{
   if(editing?.dirty){input.value=editing.commit();input.readOnly=false;resetTable();}
   if(formDirty){input.value=form.write(input.value);formDirty=false;reviveForm();resetTable();}
   const draft=make(),pre=document.createElement('pre'),code=document.createElement('code');if(showPreview)setExampleTab('preview');code.className='language-'+item.kind;code.textContent=input.value;pre.append(code);disposeRichBlocks(out);out.replaceChildren(pre);
   if(item.kind==='mermaid'){const task=()=>renderMermaidNow(true,out);mermaidTask=mermaidTask.then(task,task);await mermaidTask;}
   else await renderRichBlocks(out,appShell.dataset.theme||'light',out);
   if(!alive()||generation!==ticket)return;
   const error=out.querySelector('.qy-rich-error,.mermaid-error');
   if(error||out.querySelector('pre')===pre)throw Error(error?.textContent||'无法生成预览');
   if(make()!==draft){message.textContent='配置已变化，请重新预览。';return;}
   validated=draft;direct?.refresh();insert.disabled=false;message.textContent='';
  }catch(error){if(alive()&&generation===ticket){if(showPreview)setExampleTab('data');message.textContent=String(error);}}
  finally{if(alive()&&generation===ticket)refresh.disabled=false;}
 };
 input.oninput=()=>{resetTable();insert.disabled=true;message.textContent='配置已变化，请更新预览。';};
 refresh.onclick=()=>{
  if(direct?.hasUnapplied()&&!window.confirm('图中还有未应用的修改。放弃这些修改并刷新预览吗？'))return;
  void update(true);
 };
 insert.onclick=()=>{
  try{
   if(direct?.hasUnapplied())throw Error('请先应用图中改动');
   if(!alive()||formDirty||editing?.dirty||activeTab()!==tab||editor.getModel()!==model||model.getVersionId()!==version||make()!==validated)throw Error('文档或配置已变化，请重新选择位置');
   if(bound){
    const rows=source.split('\n');
    if(rows.slice(bound.start-1,bound.end).join('\n')!==bound.original)throw Error('此块已变化，请重新选中');
    const check=[...rows.slice(0,bound.start-1),validated,...rows.slice(bound.end)].join('\n');
    if(!parse(check).some(t=>t.type==='fence'&&t.map?.[0]===bound.start-1&&t.info.trim()===item.kind&&t.content.trim()===input.value.trim()))throw Error('更改会影响相邻内容，未保存');
    applyStudioTrackedReplacement(tab,'studio-update-visual-chart',new monaco.Range(bound.start,1,bound.end,model.getLineMaxColumn(bound.end)),validated,'无法写入图表');
    editor.pushUndoStop();setDirty(true);inserted=true;studioContextualClose?.();renderMarkdown();showToast('已更新原位置的图表');return;
   }
   const token=parse(source),limitKinds=new Set(['echarts','svg','graph','dashboard','qingyue-ui']);
   if(limitKinds.has(item.kind)&&token.filter(t=>t.type==='fence'&&limitKinds.has(t.info.trim())).length>=32)throw Error('每篇文档最多支持 32 个富图表块');
   if(item.kind==='mermaid'&&token.filter(t=>t.type==='fence'&&t.info.trim()==='mermaid').length>=MAX_MERMAID_BLOCKS)throw Error('此文档的 Mermaid 图表已达上限');
   const result=tools.planStudioInsert(source,parse,anchor!,validated);
   const at=result.start+(model.getEOL()==='\r\n'?source.slice(0,result.start).split('\n').length-1:0);
   applyStudioTrackedInsert(tab,'studio-insert-example',monaco.Range.fromPositions(model.getPositionAt(at)),result.text,'未能写入当前文档');
   editor.pushUndoStop();setDirty(true);inserted=true;studioContextualClose?.();renderMarkdown();
  }catch(error){message.textContent=String(error);}
 };
 direct=mountVisualChartEditing({canvas:true,kind:item.kind,preview:out,host:ui.querySelector<HTMLElement>('.studio-example-attributes')!,getSource:()=>input.value,apply:value=>{
  if(!alive()||formDirty||editing?.dirty)throw Error('还有未应用的数据改动，请先在设置中应用。');
  input.value=value;reviveForm();resetTable();void update();
 }});
 setExampleTab('preview');
 void update();
}

async function showStudioComposer(initialLine?:number,request?:StudioChartRequest) {
  if (!__STUDIO__||!flushStudioVisualDraft()) return;
  const tab=activeTab();
  if (!tab?.model || currentDocumentKind!=='text' || !markdownDocument || tab.largeMode) return showToast('请先打开普通 Markdown 文档');
  try {
    const [{mountStudioComposer},{editableRichBlocks},{sceneCandidates}]=await Promise.all([import('./studio/composer'),import('./studio/studio-spec.mjs'),import('./studio/scenes.mjs')]);
    if (activeTab()!==tab || editor.getModel()!==tab.model) return;
    const originalModel=tab.model, version=originalModel.getVersionId(), source=originalModel.getValue(monaco.editor.EndOfLinePreference.LF);
    if(request&&(request.tab!==tab||request.version!==version||request.source!==source))return showToast('文档已变化，请重新选择插入位置');
    const tokens=md.parse(source,{references:embeddedReferences(tab.embeddedAssets)}),bound=new Set(sceneCandidates(source,tokens).map(c=>c.startLine));
    const components=editableRichBlocks(source,tokens).filter(c=>!bound.has(c.startLine));
    if(initialLine!==undefined&&!components.some(c=>c.startLine===initialLine))return showToast('此组件位于嵌套或未闭合代码块中，请直接编辑源码');
    if(previewStale||renderTimer){renderMarkdown();}
    if(activeTab()!==tab||originalModel.getVersionId()!==version)return showToast('文档已变化，请重新选择组件');
    const contextual=!!request||initialLine!==undefined;
    const originalFocus=document.activeElement as HTMLElement|null;
    const originalScroll=previewScroll.scrollTop, originalEditorScroll=editor.getScrollTop();
    const chartName=request&&studioInsertTools?.STUDIO_CHARTS.find(entry=>entry[0]===request.type)?.[1];
    const content=showStudioWorkspace(request?.seed?'用正文表格建图':request?'编辑'+(chartName||'图表'):initialLine?'编辑当前组件':'组件编辑','composer',contextual);
    utilityModal.querySelector('.utility-card')?.classList.add('wide','studio-card');
    let pending:HTMLElement|undefined;
    if(request){
      const message=document.createElement('p');message.className='studio-insert-location';message.textContent='插入位置：'+(request.seed?'当前正文表格之后':request.anchor.label);content.append(message);
      const host=request.anchor.index===-1?preview.firstElementChild:undefined;
      const before=host||studioDocumentBlocks().find(el=>Number(el.dataset.qyLine)>source.slice(0,request.anchor.offset).split('\n').length);
      pending=document.createElement('div');pending.className='studio-insert-pending';pending.textContent=(request.seed?'图表':chartName||'图表')+' · 待插入';
      if(before)before.before(pending);else preview.append(pending);
    }
    const finish=(cancelled:boolean)=>{
      pending?.remove();activeUtilityCleanup?.();activeUtilityCleanup=null;studioContextualClose=null;utilityModal.hidden=true;syncStudioWorkspace();
      if(cancelled){previewScroll.scrollTop=originalScroll;editor.setScrollTop(originalEditorScroll);if(originalFocus?.isConnected)originalFocus.focus({preventScroll:true});else studioWorkspacePanel?.focus();}
    };
    if(contextual)studioContextualClose=()=>finish(true);
    const composerHost=request?document.createElement('div'):content;
    if(request){composerHost.className='studio-target-composer';content.append(composerHost);}
    activeUtilityCleanup=mountStudioComposer(composerHost,{
      theme:()=>appShell.dataset.theme||'light',components,initialLine,initialChart:request?.type,initialTable:request?.seed,contextual,registerExit:guard=>activeStudioExit=guard,
      canvas:contextual?undefined:{scroll:previewScroll,document:preview,docked:()=>appShell.dataset.studioSurface==='dock',locate:line=>preview.querySelector<HTMLElement>('.qy-rich-block[data-qy-line="'+line+'"]')},
      close:()=>document.querySelector<HTMLButtonElement>('#utility-close')?.click(),
      insert:(block,target)=>{
        const model=tab.model;
        if (!model || model!==originalModel || activeTab()!==tab || editor.getModel()!==model || !markdownDocument || tab.largeMode || model.getVersionId()!==version) throw new Error('文档内容已变化，请关闭工作台后重新打开，避免覆盖修改');
        const kinds=new Set(['echarts','svg','graph','dashboard','qingyue-ui']);
        const richFences=(value:string)=>md.parse(value,{}).filter(token=>token.type==='fence'&&kinds.has(token.info.trim().split(/\s+/)[0]));
        const existing=richFences(source);
        let line:number,range:monaco.Range,insertion:string,candidate:string;
        if(target){
          if(target.kind!==block.kind||!components.includes(target))throw new Error('组件定位已失效');
          const lines=model.getLinesContent();
          if(lines.slice(target.startLine-1,target.endLine).join('\n')!==target.original)throw new Error('原始组件已变化');
          line=target.startLine;range=new monaco.Range(line,1,target.endLine,model.getLineMaxColumn(target.endLine));insertion=block.markdown;
          candidate=[...lines.slice(0,line-1),...block.markdown.split('\n'),...lines.slice(target.endLine)].join('\n');
          if(richFences(candidate).length!==existing.length)throw new Error('替换会改变文档结构，已取消');
        }else if(request&&studioInsertTools){
          const result=studioInsertTools.planStudioInsert(source,q=>md.parse(q,{references:embeddedReferences(tab.embeddedAssets)}),request.anchor,block.markdown);
          const at=model.getPositionAt(result.start+ (model.getEOL()==='\r\n'?source.slice(0,result.start).split('\n').length-1:0));
          line=result.line;range=monaco.Range.fromPositions(at);insertion=result.text;candidate=result.candidate;
        }else{
          if(existing.length>=32)throw new Error('文档最多支持 32 个富图表');
          const last=model.getLineCount(),column=model.getLineMaxColumn(last);
          line=last+2;range=new monaco.Range(last,column,last,column);insertion='\n\n'+block.markdown+'\n';candidate=source+insertion;
          if(richFences(candidate).length!==existing.length+1)throw new Error('文档末尾可能有未闭合的代码块，请修正后重试');
        }
        const next=editableRichBlocks(candidate,md.parse(candidate,{}));
        if(!next.some(c=>c.startLine===line&&c.kind===block.kind&&c.source===block.source))throw new Error('组件校验失败，未修改原文');
        const nativeText=insertion.replace(/\n/g,model.getEOL());
        const caretOffset=model.getOffsetAt(range.getStartPosition())+nativeText.length;
        if(range.isEmpty())applyStudioTrackedInsert(tab,'studio-upsert-component',range,insertion,'写入失败，请重试');
        else{
          editor.pushUndoStop();
          if(!editor.executeEdits('studio-upsert-component',[{range,text:nativeText,forceMoveMarkers:true}]))throw new Error('写入失败，请重试');
        }
        if(request)editor.setPosition(model.getPositionAt(caretOffset));
        editor.pushUndoStop();finish(false);
        setDirty(true);
        if(request){renderMarkdown();previewScroll.scrollTop=originalScroll;if(studioVisualEnabled){preview.tabIndex=-1;preview.focus({preventScroll:true});}else if(currentView!=='preview'){editor.focus();editor.revealPositionInCenterIfOutsideViewport(model.getPositionAt(caretOffset));}}
        else{if(currentView==='preview'&&!studioVisualEnabled)applyView('split');if(!studioVisualEnabled){editor.revealLineInCenter(Math.min(line,model.getLineCount()));editor.focus();}}
        showToast(target?'组件已在原位置更新':request?'图表已插入，可用 Ctrl+Z 撤销':'富文档组件已插入');
      }
    });
  } catch(error){showToast(String(error),'error');}
}

async function decorateStudioRichBlocks(generation:number){
  if(!__STUDIO__||generation!==markdownGeneration||!markdownDocument||activeTab()?.largeMode)return;
  const tab=activeTab(),model=tab?.model,version=model?.getVersionId();
  const source=editor.getValue();
  // Audio normalization can change source line numbers; the component list remains
  // available even when inline edit cannot reliably locate the original fence.
  if(normalizeEmbeddedAudio(source)!==source)return;
  const [{editableRichBlocks},{sceneCandidates,sceneBindings}]=await Promise.all([import('./studio/studio-spec.mjs'),import('./studio/scenes.mjs')]);
  if(generation!==markdownGeneration||source!==editor.getValue())return;
  const tokens=md.parse(source,{references:embeddedReferences(activeTab()?.embeddedAssets)});
  const protectedLines=new Set(sceneCandidates(source,tokens).map(c=>c.startLine));
  const components=new Map(editableRichBlocks(source,tokens).filter(c=>!protectedLines.has(c.startLine)).map(c=>[c.startLine,c]));
  const rows=source.split(/\r?\n/);
  for(const t of tokens){
   const kind=t.info?.trim(),r=t.map;
   if(t.type!=='fence'||t.level!==0||!r||!['svg','mermaid'].includes(kind)||!/^ {0,3}(?:~{3,}|\x60{3,})\s*$/.test(rows[r[1]-1]||''))continue;
   components.set(r[0]+1,{kind:kind as any,startLine:r[0]+1,endLine:r[1],source:t.content.trimEnd(),original:rows.slice(r[0],r[1]).join('\n'),label:kind==='svg'?'矢量图':'Mermaid 图表'});
  }
  const addAiEditButton=(host:HTMLElement,line:number)=>{
      const ai=document.createElement('button');ai.type='button';ai.className='qy-rich-export studio-ai-edit-rich';ai.textContent='用 AI 改图';
      ai.setAttribute('aria-label','用 AI 修改第 '+line+' 行原图');
      ai.addEventListener('click',event=>{
        event.stopPropagation();
        if(previewStale||generation!==markdownGeneration||source!==editor.getValue()||!flushStudioVisualDraft())return;
        studioAiRecentAnchor?.tracking.clear();studioAiRecentAnchor=null;
        rememberStudioReviewLine(line);
        pinStudioAiLine(line);
        studioWorkspacePanel?.open('ai');
        // If the panel is still mounting, keep focus on the invoking button.
        document.querySelector<HTMLElement>('[data-ai-prompt]')?.focus({preventScroll:true});
      });host.append(ai);
  };
  for(const binding of sceneBindings(source,tokens)){
    const selector=binding.kind==='whiteboard'?'p[data-qy-line="'+binding.startLine+'"]':'.qy-rich-block[data-qy-line="'+binding.startLine+'"]';
    const host=preview.querySelector<HTMLElement>(selector);
    if(!host||host.querySelector('.studio-scene-edit')||binding.kind==='whiteboard'&&!host.querySelector('img'))continue;
    const button=document.createElement('button');button.type='button';button.className='qy-rich-export studio-scene-edit';button.textContent=binding.kind==='whiteboard'?'编辑源白板':'编辑源导图';button.setAttribute('aria-label',button.textContent+'，第 '+binding.startLine+' 行');button.dataset.sceneKind=binding.kind;
    button.addEventListener('click',()=>{if(generation!==markdownGeneration||source!==editor.getValue())return;if(binding.kind==='whiteboard')void showWhiteboard(undefined,binding);else void showMindMap(undefined,binding);});host.append(button);
    addAiEditButton(host,binding.startLine);
  }
  for(const host of preview.querySelectorAll<HTMLElement>('.qy-rich-block[data-qy-line],.mermaid-diagram[data-qy-line]')){
    const line=Number(host.dataset.qyLine);
    if(!components.has(line)||host.querySelector('.studio-edit-rich'))continue;
    const button=document.createElement('button');button.type='button';button.className='qy-rich-export studio-edit-rich';button.textContent='编辑组件';button.setAttribute('aria-label','编辑第 '+line+' 行富组件');
    button.addEventListener('click',()=>{
      const component=components.get(line);
      if(!component)return;
      void showStudioExampleAt({id:'source-'+line,title:component.label,group:'当前文档',kind:component.kind,source:component.source},undefined,{start:component.startLine,end:component.endLine,original:component.original});
    });host.append(button);
    const item=components.get(line),kind=String(item?.kind);
    if(item&&!protectedLines.has(line)&&
        (['svg','echarts','graph','dashboard','qingyue-ui'].includes(kind)||kind==='mermaid'&&/^(?:sequenceDiagram\b|flowchart\s|graph\s|gantt\b|erDiagram\b|classDiagram\b|timeline\b|mindmap\b|stateDiagram-v2\b)/u.test(item.source.trimStart()))){
      addAiEditButton(host,line);
    }
  }
  if(!tab||!model)return;
  const [{workspaceBlocks,planWorkspaceBlockChange},{mountWorkspaceBlockControls}]=await Promise.all([import('./studio/workspace-blocks.mjs'),import('./studio/workspace-block-controls')]);
  if(generation!==markdownGeneration||activeTab()!==tab||model.getVersionId()!==version)return;
  try{
   const value=model.getValue(monaco.editor.EndOfLinePreference.LF);
   const parse=(s:string)=>md.parse(s,{references:embeddedReferences(tab.embeddedAssets)});
   const scroll=previewScroll.scrollTop;
   disposeStudioBlockControls?.();
   disposeStudioBlockControls=mountWorkspaceBlockControls(preview,previewScroll,{
    blocks:workspaceBlocks(value,parse),valid:()=>studioVisualEnabled&&utilityModal.hidden&&!previewStale&&activeTab()===tab&&editor.getModel()===model&&model.getVersionId()===version,
    editing:()=>studioVisualController?.editing()??false,clear:clearStudioDropTarget,chartFromTable:line=>void openChartFromDocumentTable(line),
    source:line=>{
     if(!flushStudioVisualDraft())return;
     setStudioVisualMode(false,false);applyView('edit');
     const position=new monaco.Position(line,1);editor.setPosition(position);editor.revealPositionInCenter(position);editor.focus();
    },
    caption:element=>{
     const area=element.getBoundingClientRect();
     insertStudioSidebarSnippet('图注：在这里填写说明。','图注',{x:area.left+Math.min(area.width/2,80),y:area.bottom-.5,target:element});
    },
    apply:op=>{
     try{
      if(!flushStudioVisualDraft()||model.getVersionId()!==version)return;
      const activeReview=studioReviewAnchor?.model===model?studioReviewAnchor.tracking.getRange(0)?.startLineNumber:undefined;
      const marked=[...tab.bookmarks,...tab.annotations.map(mark=>mark.line)];
      const action=op.type==='style'||op.type==='duplicate'||op.type==='move'&&op.position!==undefined?{...op,id:crypto.randomUUID().replaceAll('-','')}:op;
      let planned:ReturnType<typeof planWorkspaceBlockChange>;
      if(activeReview!==undefined&&!marked.includes(activeReview)&&op.type!=='delete'){
       // A transient selection may follow the edit but must not veto it.
       try{planned=planWorkspaceBlockChange(value,parse,action,[...marked,activeReview]);}
       catch{planned=planWorkspaceBlockChange(value,parse,action,marked);}
      }else planned=planWorkspaceBlockChange(value,parse,action,marked);
      const nextReview=activeReview===undefined?undefined:planned.lineMap.get(activeReview);
      const next=planned.source;
      if(next===value)return;
      let a=0,b=value.length,c=next.length;
      while(a<b&&a<c&&value[a]===next[a])a++;
      while(b>a&&c>a&&value[b-1]===next[c-1]){b--;c--;}
      const pos=(n:number)=>{const row=value.slice(0,n).split('\n');return new monaco.Position(row.length,row.at(-1)!.length+1);};
      const visibleAt=previewScroll.scrollTop;
      editor.pushUndoStop();
      const track=markerHistoryFor(model);
      if(marked.length)track?.prepare(model.getAlternativeVersionId(),tab,planned.lineMap);
      try{
       if(!editor.executeEdits('studio-block-'+op.type,[{range:monaco.Range.fromPositions(pos(a),pos(b)),text:next.slice(a,c).replaceAll('\n',model.getEOL())}]))throw Error('文档写入失败');
      }finally{if(track?.incoming)track.incoming=undefined;}
      editor.pushUndoStop();setDirty(true);renderMarkdown();
      if(nextReview!==undefined)rememberStudioReviewLine(nextReview);
      previewScroll.scrollTop=visibleAt;
      showToast(op.type==='delete'?'块已删除，可用 Ctrl+Z 撤销':op.type==='move'?'块已移动，可用 Ctrl+Z 撤销':op.type==='duplicate'?'已在下方复制此块，可用 Ctrl+Z 撤销':'块的排版已保存到当前文档');
     }catch(error){renderMarkdown();showToast(String(error),'error');}
    }
   });
   if(!studioVisualEnabled)previewScroll.scrollTop=scroll;
  }catch(error){
   const hint=document.querySelector<HTMLElement>('#studio-writing-target');
   if(studioVisualEnabled&&hint&&generation===markdownGeneration){hint.textContent='块操作暂不可用';hint.title=error instanceof Error?error.message:String(error);}
  }
}


async function showStudioTemplateStudio(){
  if(!__STUDIO__||!flushStudioVisualDraft())return;
  try{
    const [{mountTemplateStudio},{renderStudioDocumentPreview}]=await Promise.all([import('./studio/template-studio'),import('./studio/document-preview')]);
    const content=showStudioWorkspace('模板中心','arrange');
    utilityModal.querySelector('.utility-card')?.classList.add('wide','studio-card');
    activeUtilityCleanup=mountTemplateStudio(content,{
      theme:()=>appShell.dataset.theme||'light',
      parse:source=>md.parse(source,{references:embeddedReferences(splitEmbeddedAssets(source).assets)}),
      render:source=>renderStudioDocumentPreview(md,source),
      createDocument:template=>{
        activeStudioExit=()=> 'clean';
        const stem=template.name.replaceAll('/','-').replaceAll(String.fromCharCode(92),'-').replace(/[<>:"|?*]/g,'-').trim()||'新建文档';
        startStudioDocument(template.body,stem.toLowerCase().endsWith('.md')?stem:stem+'.md');
      },
      currentDocument:()=>{
        const tab=activeTab();
        if(!tab?.model||!markdownDocument||currentDocumentKind!=='text')return null;
        return {name:tab.name||'当前文档.md',body:serializeEmbeddedAssets(tab.model?.getValue()||'',tab.embeddedAssets)};
      },
      openDocumentArranger:()=>showStudioDocumentDesigner(),
      registerExit:guard=>{activeStudioExit=guard;},
    });
  }catch(error){showToast(String(error),'error');}
}

async function showStudioDocumentDesigner(){
  if(!__STUDIO__||!flushStudioVisualDraft()||!flushStudioPageCanvas())return;
  const tab=activeTab(),model=tab?.model;
  if(!tab||!model||!markdownDocument||currentDocumentKind!=='text'||tab.largeMode)return showToast('请先打开普通 Markdown 文档');
  // Bookmarks and annotations currently store numeric line positions. Do not
  // silently invalidate them through a whole-document rearrangement.
  if(tab.bookmarks.length||tab.annotations.length)return showToast('当前文档含书签或批注；请使用无标记的副本进行文档编排，以保护原定位','error');
  try{
    const [{mountDocumentDesigner},{renderStudioDocumentPreview}]=await Promise.all([import('./studio/document-designer'),import('./studio/document-preview')]);
    if(activeTab()!==tab||editor.getModel()!==model)return;
    const source=model.getValue(monaco.editor.EndOfLinePreference.LF),version=model.getVersionId();
    const content=showStudioWorkspace('文档编排与模板','arrange');
    utilityModal.querySelector('.utility-card')?.classList.add('wide','studio-card');
    activeUtilityCleanup=mountDocumentDesigner(content,{
      source,parse:s=>md.parse(s,{references:embeddedReferences(tab.embeddedAssets)}),registerExit:guard=>activeStudioExit=guard,
      openTemplateCenter:()=>showStudioTemplateStudio(),
      theme:()=>appShell.dataset.theme||'light',
      render:s=>renderStudioDocumentPreview(md,s,tab.embeddedAssets),
      apply:draft=>{
        if(activeTab()!==tab||editor.getModel()!==model||model.getVersionId()!==version||tab.bookmarks.length||tab.annotations.length)throw Error('文档或标记已变化，请重新打开工作台');
        if(draft===source)return;
        editor.pushUndoStop();
        if(!editor.executeEdits('studio-arrange-document',[{range:model.getFullModelRange(),text:draft.replace(/\n/g,model.getEOL()),forceMoveMarkers:true}]))throw Error('应用失败');
        editor.pushUndoStop();activeUtilityCleanup?.();activeUtilityCleanup=null;utilityModal.hidden=true;
        setDirty(true);applyView('split');editor.focus();showToast('文档编排已应用，可撤销');
      }
    });
  }catch(error){showToast(String(error),'error');}
}

function studioSnapshotTarget(){
  const tab=activeTab();
  return __STUDIO__&&tab?.model&&markdownDocument&&currentDocumentKind==='text'&&!tab.largeMode?tab:null;
}
async function appendStudioSnapshot(tab:TabState,version:number,snippet:string,alive:()=>boolean,assets?:Map<string,string>){
  const model=tab.model;
  const {arrangeDocument}=await import('./studio/document-layout.mjs');
  if(!alive()||!model||activeTab()!==tab||editor.getModel()!==model||model.getVersionId()!==version||!markdownDocument||tab.largeMode)throw Error('文档或创作窗口已变化，未插入快照');
  const source=model.getValue(monaco.editor.EndOfLinePreference.LF);
  const next=arrangeDocument(source,s=>md.parse(s,{references:embeddedReferences(assets||tab.embeddedAssets)}),{type:'insert',index:null,snippet});
  const suffix=next.source.slice(source.length);
  if(!next.source.startsWith(source))throw Error('快照不得修改原文');
  const last=model.getLineCount(),col=model.getLineMaxColumn(last);
  editor.pushUndoStop();
  if(!editor.executeEdits('studio-append-snapshot',[{range:new monaco.Range(last,col,last,col),text:suffix.replace(/\n/g,model.getEOL()),forceMoveMarkers:true}]))throw Error('快照插入失败');
  if(assets)tab.embeddedAssets=assets;
  editor.pushUndoStop();setDirty(true);
  showToast('已插入文档快照，可在 Lite 阅读');
}

type StudioSceneBinding=import('./studio/scenes.mjs').SceneBinding;

async function persistStudioScene(tab:TabState,version:number,kind:'whiteboard'|'mindmap',data:unknown,snapshot:string,alive:()=>boolean,binding?:StudioSceneBinding,assets?:Map<string,string>,anchor?:StudioAnchor){
  const model=tab.model;
  const [{sceneId,encodeScene,verifySceneWrite},{arrangeDocument}]=await Promise.all([import('./studio/scenes.mjs'),import('./studio/document-layout.mjs')]);
  if(!alive()||!model||activeTab()!==tab||editor.getModel()!==model||model.getVersionId()!==version||!markdownDocument||tab.largeMode)throw Error('文档或创作窗口已变化，未写入场景');
  const source=model.getValue(monaco.editor.EndOfLinePreference.LF),parse=(s:string)=>md.parse(s,{references:embeddedReferences(assets||tab.embeddedAssets)});
  const id=binding?.id||sceneId(),record=encodeScene(kind,id,data,snapshot);
  let range:monaco.Range,insertion:string,candidate:string;
  if(binding){
    if(binding.kind!==kind)throw Error('源场景类型不一致');
    const lines=model.getLinesContent();
    if(lines.slice(binding.startLine-1,binding.endLine).join('\n')!==binding.original)throw Error('原场景已变化，请重新打开');
    range=new monaco.Range(binding.startLine,1,binding.endLine,model.getLineMaxColumn(binding.endLine));
    insertion=record.snippet;
    candidate=[...lines.slice(0,binding.startLine-1),...insertion.split('\n'),...lines.slice(binding.endLine)].join('\n');
  }else if(anchor&&studioInsertTools){
    const planned=studioInsertTools.planStudioInsert(source,parse,anchor,snapshot);
    const prefix=source.slice(0,planned.start).split('\n'),pos=new monaco.Position(prefix.length,prefix.at(-1)!.length+1);
    const index=planned.text.indexOf(snapshot);
    if(index<0)throw Error('场景预览没有出现在已验证的插入位置。');
    range=monaco.Range.fromPositions(pos);insertion=planned.text.slice(0,index)+record.snippet+planned.text.slice(index+snapshot.length);
    candidate=source.slice(0,planned.start)+insertion+source.slice(planned.start);
  }else{
    // First verify insertion of the ordinary visible snapshot with the existing
    // structural validator, then attach its hidden standard reference.
    const next=arrangeDocument(source,parse,{type:'insert',index:null,snippet:snapshot});
    if(!next.source.startsWith(source))throw Error('创作场景不得改变其他正文');
    candidate=next.source.trimEnd()+'\n\n'+record.definition+'\n';
    if(!candidate.startsWith(source))throw Error('场景追加不能修改原文尾部');
    const last=model.getLineCount();range=new monaco.Range(last,model.getLineMaxColumn(last),last,model.getLineMaxColumn(last));
    insertion=candidate.slice(source.length);
  }
  verifySceneWrite(source,candidate,parse,id,binding);
  if(!alive()||activeTab()!==tab||editor.getModel()!==model||model.getVersionId()!==version)throw Error('文档已变化，未写入场景');
  if(range.isEmpty())applyStudioTrackedInsert(tab,'studio-bind-scene',range,insertion,'场景写入失败');
  else applyStudioTrackedReplacement(tab,'studio-bind-scene',range,insertion,'场景写入失败');
  if(assets)tab.embeddedAssets=assets;
  editor.pushUndoStop();setDirty(true);
  showToast(binding?'原位置已更新，源场景与快照同步保存':'已插入可编辑创作场景，Lite 可直接阅读');
  // Close the editor on a successful write so a second click cannot insert a
  // duplicate or overwrite a later change using an obsolete scene binding.
  activeUtilityCleanup?.();activeUtilityCleanup=null;utilityModal.hidden=true;
  renderMarkdown();
}

function showCreativeMenu() {
  if (__LITE__) return;
  const content=showUtility('创作与媒体工具');
  content.innerHTML = `<div class="creative-menu">
    <button id="creative-whiteboard"><i class="codicon codicon-edit"></i><strong>新建白板</strong><span>自由书写、形状、连线、便签和图片</span></button>
    <button id="creative-mindmap"><i class="codicon codicon-type-hierarchy"></i><strong>新建思维导图</strong><span>创建节点、拖动调整并保存本地导图</span></button>
    <button id="creative-open"><i class="codicon codicon-folder-opened"></i><strong>打开创作文件</strong><span>Excalidraw、XMind、FreeMind、OPML、图片和音频</span></button>
    <button id="creative-image"><i class="codicon codicon-file-media"></i><strong>图片工具</strong><span>缩放、旋转、翻转、亮度和对比度</span></button>
  </div>`;
  content.querySelector('#creative-whiteboard')!.addEventListener('click', () => void showWhiteboard());
  content.querySelector('#creative-mindmap')!.addEventListener('click', () => void showMindMap());
  content.querySelector('#creative-open')!.addEventListener('click', async () => { const selected = await window.qingyue.openDialog(); if (selected) void openCreativeFile(selected); });
  content.querySelector('#creative-image')!.addEventListener('click', async () => { const selected = await window.qingyue.openDialog(); if (selected) void showImageEditor(selected); });
}

async function openCreativeFile(filePath: string) {
  if (__LITE__) return;
  const extension = extensionOf(filePath);
  if (extension === '.excalidraw') return showWhiteboard(filePath);
  if (['.mindmap', '.smm', '.xmind', '.mm', '.opml'].includes(extension)) return showMindMap(filePath);
  if (['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg'].includes(extension)) return showImageEditor(filePath);
  if (['.mp3', '.wav', '.m4a', '.ogg', '.flac'].includes(extension)) return showAudioPlayer(filePath);
  showToast('请选择白板、思维导图、图片或音频文件', 'error');
}

function polishStudioSceneChrome(content:HTMLElement,kind:'whiteboard'|'mindmap'){
 const bar=content.querySelector<HTMLElement>('.creative-toolbar')!,layout=content.querySelector<HTMLElement>('.studio-scene-layout')!;
 const panel=layout.querySelector<HTMLElement>('.studio-scene-properties')!;
 const main=document.createElement('div'),right=document.createElement('div');
 main.className='studio-scene-tools';right.className='studio-scene-actions';
 const take=(into:HTMLElement,selectors:string[])=>{for(const selector of selectors){const el=bar.querySelector<HTMLElement>(selector);if(el)into.append(el);}};
 const toggle=document.createElement('button');toggle.type='button';toggle.className='button ghost studio-scene-toggle';toggle.textContent=kind==='whiteboard'?'模板与设置':'节点属性';
 panel.id='studio-scene-inspector'; toggle.setAttribute('aria-controls',panel.id);
 const update=(shown:boolean)=>{panel.hidden=!shown;toggle.setAttribute('aria-expanded',String(shown));};
 update(false);toggle.onclick=()=>update(panel.hidden);
 const primary=kind==='whiteboard'?'#studio-whiteboard-insert':'#studio-mindmap-insert';
 const save=kind==='whiteboard'?'#whiteboard-save':'#mindmap-save';
 const commit=bar.querySelector<HTMLButtonElement>(primary);if(commit){commit.className='button primary';commit.title=commit.textContent||'';commit.textContent=commit.textContent?.startsWith('更新')?'更新文档':'插入文档';}
 const saveButton=bar.querySelector<HTMLButtonElement>(save);if(saveButton){saveButton.className='button ghost';saveButton.textContent='保存源文件';}
 const overflow=document.createElement('details');overflow.className='studio-scene-more';
 overflow.innerHTML='<summary title="更多画布操作" aria-label="更多画布操作"><svg viewBox="0 0 18 18" width="16" height="16" fill="currentColor" aria-hidden="true"><circle cx="4" cy="9" r="1"/><circle cx="9" cy="9" r="1"/><circle cx="14" cy="9" r="1"/></svg></summary><div></div>';
 const list=overflow.lastElementChild as HTMLElement;
 if(kind==='mindmap'){
  const fit=bar.querySelector<HTMLButtonElement>('#mindmap-fit');
  if(fit){fit.title='适应窗口';fit.setAttribute('aria-label','适应窗口');fit.innerHTML='<svg viewBox="0 0 18 18" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3.5H3.5V7m7-3.5h3.5V7M3.5 11v3.5H7m7-3.5v3.5h-3.5"/></svg>';}
  take(main,['.studio-map-layout','[data-mm-command=INSERT_CHILD_NODE]','[data-mm-command=INSERT_NODE]','#mindmap-fit']);
  take(list,['[data-mm-command=REMOVE_NODE]','[data-mm-command=BACK]','[data-mm-command=FORWARD]','#studio-mindmap-snapshot','#mindmap-xmind']);
 }else{
  take(list,['#whiteboard-new','#studio-whiteboard-snapshot']);
 }
 take(right,[primary,save]);right.append(toggle,overflow);
 list.addEventListener('click',event=>{if((event.target as Element)?.closest('button'))overflow.open=false;});
 const hint=bar.querySelector('#studio-mindmap-mode-hint');const sample=bar.querySelector('#studio-mindmap-sample');
 bar.replaceChildren(main,right);
 if(sample||hint){const supplementary=document.createElement('div');supplementary.className='studio-scene-extra';if(sample)supplementary.append(sample);if(hint)supplementary.append(hint);bar.after(supplementary);}
 bar.classList.add('studio-scene-toolbar');
 if(appShell.dataset.studioSurface==='scene'){
  const zoom=document.createElement('button');zoom.type='button';zoom.className='studio-scene-expand';zoom.setAttribute('aria-pressed','false');
  const updateZoom=(wide:boolean)=>{
   appShell.dataset.studioSceneWide=String(wide);zoom.textContent=wide?'收回画布':'展开画布';zoom.setAttribute('aria-pressed',String(wide));
  };
  updateZoom(false);zoom.onclick=()=>updateZoom(zoom.getAttribute('aria-pressed')!=='true');bar.before(zoom);
 }
}

async function showWhiteboard(filePath?: string,binding?:StudioSceneBinding,assetId?:string,selectedPosition?:ReturnType<typeof findStudioChartAnchor>) {
  if (__LITE__||(__STUDIO__&&!leaveStudioWorkspace())) return;
  const studioTab=__STUDIO__?studioSnapshotTarget():null;
  const boundVersion=studioTab?.model?.getVersionId();
  if(binding&&(!studioTab||binding.kind!=='whiteboard'))return showToast('请重新选择有效的白板场景','error');
  try {
    const lockWhiteboardTool = (appState: any = {}) => ({
      ...appState,
      viewBackgroundColor: appState.viewBackgroundColor || '#ffffff',
      activeTool: { type: appState.activeTool?.type || 'selection', lastActiveTool: appState.activeTool?.lastActiveTool ?? null, locked: true, customType: appState.activeTool?.customType ?? null },
    });
    let scene: any = { type: 'excalidraw', version: 2, source: 'qingyue', elements: [], appState: lockWhiteboardTool(), files: {} };
    if (__STUDIO__&&binding)scene=binding.source;
    if (filePath) {
      const stat = await window.qingyue.statFile(filePath);
      if (stat.size > 25 * 1024 * 1024) throw new Error('白板文件超过 25 MB，已阻止加载以避免崩溃。');
      scene = JSON.parse((await window.qingyue.readFile(filePath)).content);
      if (!Array.isArray(scene.elements)) throw new Error('不是有效的 Excalidraw 白板文件。');
      scene.appState = lockWhiteboardTool(scene.appState);
    }
    const content = showUtility(binding?'编辑文档源白板':filePath ? `白板 · ${filePath.split(/[\\/]/).pop()}` : '新建白板');
    const card = utilityModal.querySelector('.utility-card')!; card.classList.add('wide', 'creative-card');
    if(__STUDIO__){utilityModal.dataset.studioWorkbench='whiteboard';syncStudioWorkspace();}
    content.innerHTML = `<div class="creative-toolbar"><span>本地离线白板</span><label class="whiteboard-tool-lock"><input id="whiteboard-tool-lock" type="checkbox" checked disabled> 连续使用当前工具</label><button class="button ghost" id="whiteboard-new" disabled>清空</button>${__STUDIO__&&studioTab?'<button class="button ghost" id="studio-whiteboard-insert" disabled>'+(binding?'更新文档中的白板':'插入可编辑白板')+'</button><label class="whiteboard-tool-lock">背景 <input type="color" id="studio-whiteboard-background" value="#ffffff" disabled aria-label="白板背景颜色"></label>'+(binding?'':'<button class="button ghost" id="studio-whiteboard-snapshot" disabled>仅插入快照</button>'):''}<button class="button primary" id="whiteboard-save" disabled><i class="codicon codicon-save"></i> 保存白板</button></div><div class="creative-host excalidraw-host" id="whiteboard-host"><div class="creative-loading">正在载入白板组件…</div></div>`;
    const host = content.querySelector<HTMLElement>('#whiteboard-host')!;
    host.dataset.sceneReady='false';
    const sidebar=__STUDIO__?document.createElement('aside'):null;
    if(sidebar){
      const layout=document.createElement('div');layout.className='studio-scene-layout';
      sidebar.className='studio-scene-properties';
      sidebar.innerHTML='<div class="studio-board-tabs"><button type="button" data-board-tab="properties" aria-pressed="true">画布属性</button><button type="button" data-board-tab="library" aria-pressed="false">素材库</button></div><section id="studio-board-properties"><h3><i class="codicon codicon-settings"></i> 画布属性</h3><div class="studio-scene-summary"><span>元素数量</span><strong id="studio-board-count">0</strong><span>当前选中</span><strong id="studio-board-selection">未选择</strong></div><h4>画布设置</h4><div id="studio-board-options"></div><p class="studio-hint">本地离线白板。使用画布原生工具编辑形状、文字、连线及样式；可保存源文件或插入可编辑场景。</p></section><section id="studio-board-library" hidden><div class="studio-board-library-head"><h3>白板模块库</h3><p>选择一个标准结构添加到画布，所有形状和文字都可以继续编辑。</p><input id="studio-board-library-search" type="search" placeholder="搜索流程、分析、教学、拓扑等素材" aria-label="搜索白板素材"></div><div id="studio-board-library-list" class="studio-board-library-list"></div></section>';
      host.before(layout);layout.append(host,sidebar);
      const options=sidebar.querySelector('#studio-board-options')!;
      for(const id of ['whiteboard-tool-lock','studio-whiteboard-background']){
        const label=content.querySelector('#'+id)?.closest('label');if(label)options.append(label);
      }
      polishStudioSceneChrome(content,'whiteboard');
    }
    const controls=[...content.querySelectorAll<HTMLInputElement|HTMLButtonElement>('.creative-toolbar input,.creative-toolbar button,.studio-scene-properties input')];
    const background=__STUDIO__?content.querySelector<HTMLInputElement>('#studio-whiteboard-background'):null;
    const colorValue=(value:unknown)=>{
      if(typeof value!=='string')return null;
      if(/^#[a-f\d]{6}$/i.test(value))return value.toLowerCase();
      if(/^#[a-f\d]{3}$/i.test(value))return '#'+value.slice(1).split('').map(c=>c+c).join('').toLowerCase();
      return null;
    };
    const initialColor=colorValue(scene.appState?.viewBackgroundColor);
    if(background&&initialColor)background.value=initialColor;
    // Must be available before the lazy Excalidraw module registers its fonts.
    (window as Window & {EXCALIDRAW_ASSET_PATH?:string}).EXCALIDRAW_ASSET_PATH=new URL('./whiteboard/',document.baseURI).href;
    await import('@excalidraw/excalidraw/index.css');
    const ReactModule: any = await import('react');
    const ReactDomModule: any = await import('react-dom/client');
    const ExcalidrawModule: any = await import('@excalidraw/excalidraw');
    const whiteboardAssets = __STUDIO__?await import('./studio/whiteboard-assets.mjs'):null;
    const whiteboardLibrary = __STUDIO__?await import('./studio/whiteboard-library.mjs'):null;
    if(!host.isConnected||utilityModal.hidden)return;
    if(binding&&(activeTab()!==studioTab||studioTab?.model?.getVersionId()!==boundVersion))throw Error('文档已变化，请重新打开源白板');
    if(assetId&&whiteboardAssets)scene={...scene,elements:whiteboardAssets.createWhiteboardAssetElements(assetId,ExcalidrawModule.convertToExcalidrawElements)};
    let restoredLibrary:any[]=[];
    if(whiteboardLibrary){
      try{restoredLibrary=[...whiteboardLibrary.loadWhiteboardLibrary(localStorage)];}
      catch(error){showToast(String(error),'error');}
    }
    const root = ReactDomModule.createRoot(host);
    let currentScene = scene;
    let api: any = null;

    if(sidebar&&whiteboardAssets){
    const setBoardTab=(tab:string)=>{
      sidebar.querySelectorAll<HTMLButtonElement>('[data-board-tab]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.boardTab===tab)));
      const properties=sidebar.querySelector<HTMLElement>('#studio-board-properties'),library=sidebar.querySelector<HTMLElement>('#studio-board-library');
      if(properties)properties.hidden=tab!=='properties';
      if(library)library.hidden=tab!=='library';
    };
    sidebar.querySelectorAll<HTMLButtonElement>('[data-board-tab]').forEach(button=>button.addEventListener('click',()=>setBoardTab(button.dataset.boardTab||'properties')));
    const renderBoardLibrary=()=>{
      const list=sidebar.querySelector<HTMLElement>('#studio-board-library-list');if(!list)return;
      const query=sidebar.querySelector<HTMLInputElement>('#studio-board-library-search')?.value.trim().toLowerCase()||'';
      list.replaceChildren();
      whiteboardAssets.WHITEBOARD_ASSETS.filter(asset=>!query||(asset.name+' '+asset.description+' '+asset.category).toLowerCase().includes(query)).forEach(asset=>{
        const button=document.createElement('button');button.type='button';button.className='studio-board-asset-card';
        const name=document.createElement('strong');name.textContent=asset.name;
        const description=document.createElement('span');description.textContent=asset.description;
        const category=document.createElement('small');category.textContent=asset.category;
        button.append(name,description,category);
        button.addEventListener('click',()=>{
          if(!api||!sceneReady){showToast('白板正在加载，请稍候');return;}
          try{
            const current=api.getSceneElements();
            const active=current.filter((element:any)=>!element.isDeleted);
            const x=active.length?Math.max(...active.map((element:any)=>element.x+(element.width||0)))+65:120;
            const y=active.length?Math.min(...active.map((element:any)=>element.y)):100;
            const inserted=whiteboardAssets.createWhiteboardAssetElements(asset.id,ExcalidrawModule.convertToExcalidrawElements,x,y);
            api.updateScene({elements:[...current,...inserted]});
            api.scrollToContent(inserted,{fitToContent:true});
            showToast('已添加「'+asset.name+'」，可继续编辑其中的形状和文字');
          }catch(error){showToast(String(error),'error');}
        });
        list.append(button);
      });
    };
    sidebar.querySelector<HTMLInputElement>('#studio-board-library-search')?.addEventListener('input',renderBoardLibrary);
    renderBoardLibrary();
    }

    let sceneReady=false,disposed=false,readyFrame=0,savingFile=false;
    let libraryFingerprint=JSON.stringify(restoredLibrary),librarySaveFailed=false;
    const sceneFingerprint=()=>JSON.stringify([api?.getSceneElements()?.map((e:any)=>[e.id,e.version,e.versionNonce,e.isDeleted]),api?.getAppState()?.viewBackgroundColor,Object.keys(api?.getFiles?.()||{}).sort()]);let savedFingerprint='';
    if(__STUDIO__)activeStudioExit=()=>savingFile?'busy':(librarySaveFailed||sceneReady&&sceneFingerprint()!==savedFingerprint?'dirty':'clean');
    // The imperative API may be delivered before initialData has been applied.
    // Wait for actual state/element restoration, not merely API availability.
    const expectedIds=new Set((scene.elements||[]).filter((e:any)=>!e.isDeleted).map((e:any)=>e.id));
    const enableWhenRestored=()=>{
      readyFrame=0;
      if(disposed||!host.isConnected||utilityModal.hidden||!api||sceneReady)return;
      const state=api.getAppState(),elements=api.getSceneElements();
      const ids=new Set(elements.map((e:any)=>e.id));
      const ready=!state.isLoading&&[...expectedIds].every(id=>ids.has(id))&&(!initialColor||colorValue(state.viewBackgroundColor)===initialColor);
      if(!ready){readyFrame=requestAnimationFrame(enableWhenRestored);return;}
      sceneReady=true;host.dataset.sceneReady='true';savedFingerprint=sceneFingerprint();
      if(background){const color=colorValue(state.viewBackgroundColor);if(color)background.value=color;}
      controls.forEach(control=>control.disabled=false);
    };
    let keepToolSelected = true;
    let syncingToolLock = false;
    const keepActiveToolLocked = (activeTool: any) => {
      if (!api || syncingToolLock || !keepToolSelected || !activeTool || activeTool.locked || activeTool.type === 'selection') return;
      syncingToolLock = true;
      queueMicrotask(() => {
        const tool = activeTool.type === 'custom' ? { type: 'custom', customType: activeTool.customType, locked: true } : { type: activeTool.type, locked: true };
        api?.setActiveTool(tool);
        syncingToolLock = false;
      });
    };
    root.render(ReactModule.createElement(ExcalidrawModule.Excalidraw, {
      initialData: { elements: scene.elements || [], appState: lockWhiteboardTool(scene.appState), files: scene.files || {}, ...(__STUDIO__?{libraryItems:restoredLibrary}:{}) },
      langCode: 'zh-CN', theme: appShell.dataset.theme === 'dark' ? 'dark' : 'light',
      excalidrawAPI: (value:any)=>{api=value;if(api&&!readyFrame&&!sceneReady)readyFrame=requestAnimationFrame(enableWhenRestored);},
      onLibraryChange: whiteboardLibrary ? (items:any)=>{
        if(disposed||!host.isConnected)return;
        try{
          const next=JSON.stringify(items);
          if(next===libraryFingerprint){librarySaveFailed=false;return;}
          whiteboardLibrary.saveWhiteboardLibrary(localStorage,items);
          libraryFingerprint=next;librarySaveFailed=false;
        }catch(error){librarySaveFailed=true;showToast(String(error),'error');}
      } : undefined,
      onChange: (elements: any, appState: any, files: any) => {
        if(sceneReady&&background){const color=colorValue(appState.viewBackgroundColor);if(color)background.value=color;}
        if(__STUDIO__){const count=content.querySelector('#studio-board-count'),selection=content.querySelector('#studio-board-selection');if(count)count.textContent=String(elements.filter((e:any)=>!e.isDeleted).length);if(selection){const n=Object.values(appState.selectedElementIds||{}).filter(Boolean).length;selection.textContent=n?n+' 个元素':'未选择';}}
        keepActiveToolLocked(appState.activeTool);
        currentScene = { type: 'excalidraw', version: 2, source: 'qingyue', elements, appState: { ...appState, collaborators: undefined, activeTool: { ...appState.activeTool, locked: keepToolSelected && appState.activeTool?.type !== 'selection' } }, files };
      },
    }));
    activeUtilityCleanup=()=>{disposed=true;if(readyFrame)cancelAnimationFrame(readyFrame);root.unmount();api=null;};
    content.querySelector<HTMLInputElement>('#whiteboard-tool-lock')!.addEventListener('change', (event) => {
      keepToolSelected = (event.target as HTMLInputElement).checked;
      const activeTool = currentScene.appState?.activeTool;
      if (activeTool && activeTool.type !== 'selection') api?.setActiveTool(activeTool.type === 'custom' ? { type: 'custom', customType: activeTool.customType, locked: keepToolSelected } : { type: activeTool.type, locked: keepToolSelected });
    });
    content.querySelector('#whiteboard-new')!.addEventListener('click', () => { if (window.confirm('确定清空当前白板吗？')) api?.resetScene(); });
    if(__STUDIO__&&background)background.addEventListener('input',()=>{if(sceneReady)api?.updateScene({appState:{viewBackgroundColor:background.value}});});
    if(__STUDIO__){
      const editableButton=content.querySelector<HTMLButtonElement>('#studio-whiteboard-insert');
      const snapshotButton=content.querySelector<HTMLButtonElement>('#studio-whiteboard-snapshot');
      const insertButtons=[editableButton,snapshotButton].filter((button):button is HTMLButtonElement=>button!==null);
      let inserting=false;
      const insert=async(editable:boolean)=>{
        if(inserting)return;
        if(savingFile){showToast('正在保存源白板，请稍候');return;}
        inserting=true;insertButtons.forEach(button=>button.disabled=true);delete host.dataset.sceneError;
        try{
          if(!studioTab?.model||activeTab()!==studioTab||!api||!sceneReady)throw Error('请先打开目标 Markdown，等待白板加载');
          const version=binding?boundVersion!:selectedPosition?.version??studioTab.model.getVersionId();
          const {normalizeScene}=await import('./studio/scenes.mjs');
          if(disposed||!host.isConnected||utilityModal.hidden||!api)throw Error('白板已关闭，取消插入');
          const stamp=sceneFingerprint();
          const elements=api.getSceneElements().filter((e:any)=>!e.isDeleted);
          if(!elements.length)throw Error('白板为空');
          const data={elements,appState:api.getAppState(),files:api.getFiles()};
          const captured=editable?normalizeScene('whiteboard',data) as typeof data:data;
          // Snapshot encoding yields to the canvas; do not close a newer draft
          // or persist an earlier revision if the user kept editing meanwhile.
          const alive=()=>{
            if(disposed||!host.isConnected||utilityModal.hidden||!api)return false;
            if(sceneFingerprint()!==stamp)throw Error('白板在生成快照时又有改动，已保留新改动，请重新更新');
            return true;
          };
          const blob=await ExcalidrawModule.exportToBlob({elements:captured.elements,appState:{...captured.appState,exportBackground:true,exportEmbedScene:false,exportWithDarkMode:false},files:captured.files,mimeType:'image/png',maxWidthOrHeight:1920});
          if(!alive())return;
          const resource=await prepareImage(new Uint8Array(await blob.arrayBuffer()),'白板快照.png','balanced');
          if(!alive())return;
          const assets=new Map(studioTab.embeddedAssets||[]);addEmbeddedAsset(assets,resource.id,resource.uri);
          const snapshot='![白板快照]['+resource.id+']';
          if(editable)await persistStudioScene(studioTab,version,'whiteboard',captured,snapshot,alive,binding,assets,selectedPosition?.anchor);
          else await appendStudioSnapshot(studioTab,version,snapshot,alive,assets);
        }catch(error){
          if(!disposed&&host.isConnected&&!utilityModal.hidden){host.dataset.sceneError=String(error);showToast(String(error),'error');}
        }finally{inserting=false;if(!disposed&&sceneReady)insertButtons.forEach(button=>button.disabled=false);}
      };
      editableButton?.addEventListener('click',()=>void insert(true));
      snapshotButton?.addEventListener('click',()=>void insert(false));
    }
    const saveButton=content.querySelector<HTMLButtonElement>('#whiteboard-save')!;
    saveButton.addEventListener('click', async () => {
      if(!sceneReady||!api||savingFile)return;
      savingFile=true;saveButton.disabled=true;
      try{
        const destination=filePath||await window.qingyue.saveAsDialog('未命名白板.excalidraw');
        if(!destination||disposed||!host.isConnected||!api)return;
        const stamp=sceneFingerprint(),appState=api.getAppState();
        const payload={...currentScene,elements:api.getSceneElements(),appState:{...appState,collaborators:undefined,activeTool:{...appState.activeTool,locked:keepToolSelected&&appState.activeTool?.type!=='selection'}},files:api.getFiles()};
        await window.qingyue.writeFile({path:destination,content:JSON.stringify(payload,null,2),encoding:'utf8'});
        if(disposed||!host.isConnected||!api)return;
        filePath=destination;savedFingerprint=stamp;
        showToast(sceneFingerprint()===stamp?'白板已保存':'已保存点击时的白板，之后的改动还未保存');
      }catch(error){if(!disposed&&host.isConnected)showToast(String(error),'error');}
      finally{savingFile=false;if(!disposed&&sceneReady)saveButton.disabled=false;}
    });
  } catch (error) { showToast(`白板打开失败：${error instanceof Error ? error.message : String(error)}`, 'error'); }
}

function parseOutlineMindMap(xml: string, extension: string): any {
  const documentValue = new DOMParser().parseFromString(xml, 'text/xml');
  if (documentValue.querySelector('parsererror')) throw new Error('导图 XML 格式无效。');
  const rootElement = extension === '.mm' ? documentValue.querySelector('map > node') : documentValue.querySelector('body > outline');
  if (!rootElement) throw new Error(extension === '.mm' ? '未找到 FreeMind 根节点。' : '未找到 OPML 根节点。');
  const convert = (element: Element): any => ({
    data: { text: element.getAttribute(extension === '.mm' ? 'TEXT' : 'text') || element.getAttribute('title') || '未命名节点' },
    children: [...element.children].filter((child) => child.tagName.toLowerCase() === (extension === '.mm' ? 'node' : 'outline')).map(convert),
  });
  return convert(rootElement);
}

function countMindMapNodes(node: any): number {
  if (!node || typeof node !== 'object') return 0;
  return 1 + (Array.isArray(node.children) ? node.children.reduce((sum: number, child: any) => sum + countMindMapNodes(child), 0) : 0);
}

async function showMindMap(filePath?: string,binding?:StudioSceneBinding,layout?:string) {
  if (__LITE__||(__STUDIO__&&!leaveStudioWorkspace())) return;
  const selectedPosition=layout?findStudioChartAnchor():null;
  const studioTab=__STUDIO__?studioSnapshotTarget():null;
  const boundVersion=studioTab?.model?.getVersionId();
  if(binding&&(!studioTab||binding.kind!=='mindmap'))return showToast('请重新选择有效的导图场景','error');
  try {
    const MindMapModule:any=await import('./creative/mindmap-engine');
    const MindMap = MindMapModule.default;
    let data: any = { data: { text: '中心主题' }, children: [{ data: { text: '分支主题' }, children: [] }] };
    if(__STUDIO__&&layout)data=mindMapStarter(layout);
    if(__STUDIO__&&binding)data=binding.source;
    if(binding&&(activeTab()!==studioTab||studioTab?.model?.getVersionId()!==boundVersion))throw Error('文档已变化，请重新打开源导图');
    if (filePath) {
      const stat = await window.qingyue.statFile(filePath);
      if (stat.size > 40 * 1024 * 1024) throw new Error('思维导图超过 40 MB，已阻止加载以避免崩溃。');
      const extension = extensionOf(filePath);
      if (extension === '.xmind') {
        const binary = await window.qingyue.readBinary(filePath); const copy = new Uint8Array(binary.byteLength); copy.set(binary);
        data = await MindMap.xmind.parseXmindFile(new Blob([copy.buffer]));
      }
      else {
        const text = (await window.qingyue.readFile(filePath)).content;
        if (extension === '.mm' || extension === '.opml') data = parseOutlineMindMap(text, extension);
        else {
          const parsed = JSON.parse(text);
          data = parsed.type === 'qingyue-mindmap' ? parsed.data : parsed.root ? parsed : parsed.data || parsed;
        }
      }
    }
    const {normalizePlainMindMap,convertLegacyMindMap,MINDMAP_LAYOUTS,isMindMapLayout}=await import('./creative/mindmap-data.mjs');
    let convertedFrom:string|undefined;
    if(binding)data=normalizePlainMindMap(data);
    else{
      try{data=normalizePlainMindMap(data,true);}
      catch(error){
        if(!filePath)throw error;
        const conversion=convertLegacyMindMap(data,html=>{
          const clean=DOMPurify.sanitize(html,{RETURN_DOM_FRAGMENT:true,ALLOWED_TAGS:['p','br','div','span','strong','em','b','i','u','s','ul','ol','li'],ALLOWED_ATTR:[]});
          for(const br of clean.querySelectorAll('br'))br.replaceWith(document.createTextNode('\n'));
          for(const block of clean.querySelectorAll('p,div,li'))block.append(document.createTextNode('\n'));
          return (clean.textContent||'').trim();
        });
        const details=conversion.omitted.length?'\n转换时将省略：'+conversion.omitted.join('、'):'';
        if(!window.confirm('此导图含旧版富文本或扩展数据。新版使用安全纯文本节点编辑器，可将 '+conversion.nodes+' 个节点转换为独立副本，原文件不会修改。'+details+'\n是否继续？'))return;
        convertedFrom=filePath;data=conversion.source;filePath=undefined;
      }
    }
    let plainScene=false,plainSceneError='',sceneTools:typeof import('./studio/scenes.mjs')|undefined;
    if(__STUDIO__&&studioTab){
      sceneTools=await import('./studio/scenes.mjs');
      try{data=sceneTools.normalizeScene('mindmap',data);plainScene=true;}catch(error){if(binding)throw error;plainSceneError=String(error);}
      if(activeTab()!==studioTab||binding&&studioTab.model?.getVersionId()!==boundVersion)throw Error('文档已变化，请重新打开导图');
    }
    const nodeCount = countMindMapNodes(data);
    if (nodeCount > 8000) throw new Error(`导图包含 ${nodeCount} 个节点，超过 8000 节点安全上限。建议拆分后再编辑。`);
    const content = showUtility(binding?'编辑文档源导图':convertedFrom?'思维导图 · 安全转换副本':filePath ? `思维导图 · ${filePath.split(/[\\/]/).pop()}` : '新建思维导图');
    utilityModal.querySelector('.utility-card')!.classList.add('wide', 'creative-card');
    if(__STUDIO__){utilityModal.dataset.studioWorkbench='mindmap';syncStudioWorkspace();}
    content.innerHTML = `<div class="creative-toolbar"><span>双击节点编辑${convertedFrom?' · 安全副本，原文件保留':__STUDIO__&&plainScene?' · 可编辑纯文本场景':' · 安全纯文本编辑'}</span><button class="button ghost" data-mm-command="INSERT_CHILD_NODE">＋ 子节点</button><button class="button ghost" data-mm-command="INSERT_NODE">＋ 同级</button><button class="button ghost" data-mm-command="REMOVE_NODE">删除</button><button class="button ghost" data-mm-command="BACK">撤销</button><button class="button ghost" data-mm-command="FORWARD">重做</button><button class="button ghost" id="mindmap-fit">适应窗口</button>${__STUDIO__&&studioTab?(plainScene?'<button class="button ghost" id="studio-mindmap-insert">'+(binding?'更新文档中的导图':'插入可编辑导图')+'</button>':'<span id="studio-mindmap-mode-hint">复杂源数据仅支持快照</span>')+(binding?'':'<button class="button ghost" id="studio-mindmap-snapshot">仅插入快照</button>'):''}<button class="button primary" id="mindmap-save"><i class="codicon codicon-save"></i> 保存</button><button class="button ghost" id="mindmap-xmind">导出 XMind</button></div><div class="creative-host mindmap-host" id="mindmap-host"></div>`;
    const host = content.querySelector<HTMLElement>('#mindmap-host')!;
    if(__STUDIO__){
      const layout=document.createElement('div');layout.className='studio-scene-layout';
      const sidebar=document.createElement('aside');sidebar.className='studio-scene-properties';
      sidebar.innerHTML='<h3><i class="codicon codicon-symbol-structure"></i> 节点属性</h3><div class="studio-scene-summary"><span>节点总数</span><strong id="studio-map-count">'+nodeCount+'</strong><span>当前选中</span><strong id="studio-map-selected">未选择</strong></div><h4>当前节点</h4><p id="studio-map-text" class="studio-selected-node">未选择节点</p><p class="studio-hint">双击画布节点，直接修改文字。</p><h4>节点样式</h4><label class="studio-scene-field">填充色<input type="color" id="studio-map-fill" value="#dbeafe" disabled></label><label class="studio-scene-field">字号<select id="studio-map-size" disabled><option value="14">14 px</option><option value="16">16 px</option><option value="18">18 px</option><option value="20">20 px</option><option value="24">24 px</option></select></label><p class="studio-hint">安全纯文本节点，可保留受支持的样式与结构。双击直接编辑，插入后仍可从 Markdown 恢复。</p>';
      host.before(layout);layout.append(host,sidebar);
    }
    const mapOptions={
      el: host, data, layout: isMindMapLayout(data?.layout)?data.layout:'mindMap', theme: 'default', enableFreeDrag: false,
      enableClipboard:false,fit:__STUDIO__,fitPadding:__STUDIO__?26:50,
      themeConfig: {
        paddingX: 22, paddingY: 12,
        root: { textAlign: 'center', paddingX: 28, paddingY: 16 },
        second: { textAlign: 'center', paddingX: 22, paddingY: 13 },
        node: { textAlign: 'center', paddingX: 18, paddingY: 10 },
      },
    };
    const mindMap:any=new MindMap(mapOptions);
    let chosenLayout:string=mapOptions.layout;
    const savedSource=()=>({...mindMap.getData(),layout:chosenLayout});
    if(__STUDIO__){
     const setting=document.createElement('label');setting.className='studio-map-layout';
     setting.textContent='布局 ';
     const select=document.createElement('select');select.id='studio-mindmap-layout';select.setAttribute('aria-label','思维导图布局');
     for(const [key,title] of MINDMAP_LAYOUTS){const option=document.createElement('option');option.value=key;option.textContent=title;select.append(option);}
     select.value=chosenLayout;
     const sample=document.createElement('button');sample.type='button';sample.className='button ghost';sample.id='studio-mindmap-sample';sample.textContent='载入因果示例';sample.hidden=chosenLayout!=='fishbone';
     const fit=()=>{const done=()=>{mindMap.off?.('node_tree_render_end',done);mindMap.view?.fit?.();};mindMap.on?.('node_tree_render_end',done);};
     select.addEventListener('change',()=>{if(!isMindMapLayout(select.value))return;mindMap.renderer?.textEdit?.hideEditTextBox?.();chosenLayout=select.value;sample.hidden=chosenLayout!=='fishbone';fit();mindMap.setLayout(chosenLayout);});
     sample.onclick=()=>{
      if(!window.confirm('用示例替换当前画布中的节点？已保存的文件不会改变。'))return;
      const branch=(text:string,...reasons:string[])=>({data:{text},children:reasons.map(reason=>({data:{text:reason}}))});
      fit();mindMap.setData({data:{text:'交付延期'},children:[branch('流程','验收条件不明确','审批等待'),branch('人员','交接不完整','高峰期人手不足'),branch('工具','测试环境不一致'),branch('材料','输入版本不一致')]});
     };
     setting.append(select);content.querySelector('.creative-toolbar')?.prepend(setting,sample);polishStudioSceneChrome(content,'mindmap');
    }
    const mapFingerprint=()=>JSON.stringify(savedSource(),(key,value)=>['uid','isActive','inserting','smmVersion','needUpdate'].includes(key)?undefined:value);
    let savedMap=mapFingerprint(),savingFile=false;
    if(__STUDIO__)activeStudioExit=()=>savingFile?'busy':(mapFingerprint()===savedMap?'clean':'dirty');
    if(__STUDIO__){
      const txt=content.querySelector<HTMLElement>('#studio-map-text')!,fill=content.querySelector<HTMLInputElement>('#studio-map-fill')!,size=content.querySelector<HTMLSelectElement>('#studio-map-size')!;
      let selectedNode:any=null;
      const refreshSelection=(_node:any,list:any[])=>{
        selectedNode=Array.isArray(list)&&list.length===1?list[0]:null;
        fill.disabled=size.disabled=!selectedNode;
        const selected=content.querySelector('#studio-map-selected')!;
        selected.textContent=selectedNode?'单个节点':list?.length?list.length+' 个节点':'未选择';
        txt.textContent=selectedNode?String(selectedNode.getData('text')||''):'未选择节点';
        const color=selectedNode?.getData('fillColor');fill.value=typeof color==='string'&&/^#[\da-f]{6}$/i.test(color)?color:'#dbeafe';
        const font=String(selectedNode?.getData('fontSize')||'16');size.value=[...size.options].some(o=>o.value===font)?font:'16';
      };
      mindMap.on('node_active',refreshSelection);
      mindMap.on('data_change',()=>{const count=content.querySelector('#studio-map-count');if(count)count.textContent=String(countMindMapNodes(mindMap.getData()));});
      fill.addEventListener('change',()=>{if(selectedNode&&mindMap.renderer?.activeNodeList?.includes(selectedNode))mindMap.execCommand('SET_NODE_STYLE',selectedNode,'fillColor',fill.value);});
      size.addEventListener('change',()=>{if(selectedNode&&mindMap.renderer?.activeNodeList?.includes(selectedNode))mindMap.execCommand('SET_NODE_STYLE',selectedNode,'fontSize',Number(size.value));});
    }
    if(__STUDIO__&&plainSceneError){const hint=content.querySelector<HTMLElement>('#studio-mindmap-mode-hint');if(hint)hint.title=plainSceneError;}
    content.querySelectorAll<HTMLButtonElement>('[data-mm-command]').forEach((button) => button.addEventListener('click', () => mindMap.execCommand(button.dataset.mmCommand)));
    content.querySelector('#mindmap-fit')!.addEventListener('click', () => mindMap.view?.fit?.());
    if(__STUDIO__){
      const insert=async(event:Event,editable:boolean)=>{
        if(savingFile){showToast('正在保存源导图，请稍候');return;}
        const button=event.currentTarget as HTMLButtonElement;button.disabled=true;delete host.dataset.sceneError;
        try{
          if(!studioTab?.model||activeTab()!==studioTab)throw Error('目标文档已切换');
          const version=binding?boundVersion!:selectedPosition?.version??studioTab.model.getVersionId();
          const {mindMapSnapshot}=await import('./studio/studio-spec.mjs');
          if(!host.isConnected||utilityModal.hidden)throw Error('导图已关闭，取消插入');
          mindMap.renderer?.textEdit?.hideEditTextBox?.();
          let data=savedSource();
          if(editable){if(!plainScene)throw Error('此导图仅支持展示快照');const {normalizeScene}=await import('./studio/scenes.mjs');data=normalizeScene('mindmap',data);}
          const snapshot=mindMapSnapshot(data),alive=()=>host.isConnected&&!utilityModal.hidden;
          if(editable)await persistStudioScene(studioTab,version,'mindmap',data,snapshot.markdown,alive,binding,undefined,selectedPosition?.anchor);
          else await appendStudioSnapshot(studioTab,version,snapshot.markdown,alive);
        }catch(error){host.dataset.sceneError=String(error);showToast(String(error),'error');}finally{button.disabled=false;}
      };
      content.querySelector<HTMLButtonElement>('#studio-mindmap-insert')?.addEventListener('click',event=>void insert(event,true));
      content.querySelector<HTMLButtonElement>('#studio-mindmap-snapshot')?.addEventListener('click',event=>void insert(event,false));
    }
    const saveButton=content.querySelector<HTMLButtonElement>('#mindmap-save')!;
    saveButton.addEventListener('click', async () => {
      if(savingFile)return;
      savingFile=true;saveButton.disabled=true;
      try{
        const destination=filePath&&['.mindmap','.smm'].includes(extensionOf(filePath))?filePath:await window.qingyue.saveAsDialog('未命名导图.mindmap');
        if(!destination||!host.isConnected||utilityModal.hidden)return;
        if(convertedFrom&&pathKey(destination)===pathKey(convertedFrom))throw Error('请选择其他文件名，原始富文本导图不能被转换副本覆盖');
        mindMap.renderer?.textEdit?.hideEditTextBox?.();
        const stamp=mapFingerprint(),payload={type:'qingyue-mindmap',version:1,data:normalizePlainMindMap(savedSource(),true)};
        await window.qingyue.writeFile({path:destination,content:JSON.stringify(payload,null,2),encoding:'utf8'});
        if(!host.isConnected||utilityModal.hidden)return;
        filePath=destination;savedMap=stamp;
        showToast(mapFingerprint()===stamp?'思维导图已保存':'已保存点击时的导图，之后的改动还未保存');
      }catch(error){if(host.isConnected&&!utilityModal.hidden)showToast(String(error),'error');}
      finally{savingFile=false;if(host.isConnected&&!utilityModal.hidden)saveButton.disabled=false;}
    });
    content.querySelector('#mindmap-xmind')!.addEventListener('click', async () => {
      const destination = await window.qingyue.saveAsDialog(`${(filePath?.split(/[\\/]/).pop() || '未命名导图').replace(/\.[^.]+$/, '')}.xmind`);
      if (!destination) return;
      try{
        if(convertedFrom&&pathKey(destination)===pathKey(convertedFrom))throw Error('请选择其他文件名，保留原导图');
        mindMap.renderer?.textEdit?.hideEditTextBox?.();
        const blob=await MindMap.xmind.transformToXmind(normalizePlainMindMap(mindMap.getData(),true),destination.split(/[\\/]/).pop());
        await window.qingyue.writeBinary({path:destination,data:new Uint8Array(await blob.arrayBuffer())});showToast('已导出 XMind');
      }catch(error){showToast(String(error),'error');}
    });
    let resizeFrame=0,width=host.clientWidth,height=host.clientHeight;
    const recenter=()=>{mindMap.off?.('node_tree_render_end',recenter);mindMap.view?.fit?.();};
    const resize=()=>{
      if(resizeFrame)return;
      resizeFrame=requestAnimationFrame(()=>{
        resizeFrame=0;
        const nextWidth=host.clientWidth,nextHeight=host.clientHeight;
        if(!host.isConnected||!nextWidth||!nextHeight||(nextWidth===width&&nextHeight===height))return;
        width=nextWidth;height=nextHeight;
        if(__STUDIO__){mindMap.off?.('node_tree_render_end',recenter);mindMap.on?.('node_tree_render_end',recenter);}
        mindMap.resize?.();
      });
    };
    window.addEventListener('resize',resize);
    const observer=__STUDIO__?new ResizeObserver(resize):null;observer?.observe(host);
    activeUtilityCleanup=()=>{if(resizeFrame)cancelAnimationFrame(resizeFrame);mindMap.off?.('node_tree_render_end',recenter);observer?.disconnect();window.removeEventListener('resize',resize);mindMap.destroy?.();};
  } catch (error) { showToast(`思维导图打开失败：${error instanceof Error ? error.message : String(error)}`, 'error'); }
}

async function showImageEditor(filePath: string) {
  if (__LITE__) return;
  try {
    const stat = await window.qingyue.statFile(filePath);
    if (stat.size > 48 * 1024 * 1024) throw new Error('图片超过 48 MB，已阻止加载以避免内存溢出。');
    const content=__STUDIO__?showStudioWorkspace(`图片工具 · ${stat.name}`,'image'):showUtility(`图片工具 · ${stat.name}`);
    utilityModal.querySelector('.utility-card')!.classList.add('wide', 'creative-card');
    content.innerHTML = `<div class="creative-toolbar image-toolbar"><button class="button ghost" data-image-action="rotate-left">↶ 左转</button><button class="button ghost" data-image-action="rotate-right">↷ 右转</button><button class="button ghost" data-image-action="flip-x">水平翻转</button><button class="button ghost" data-image-action="flip-y">垂直翻转</button><label>亮度 <input id="image-brightness" type="range" min="40" max="160" value="100"></label><label>对比度 <input id="image-contrast" type="range" min="40" max="160" value="100"></label><label>缩放 <input id="image-zoom" type="range" min="10" max="300" value="100"></label><button class="button ghost" data-image-action="reset">重置</button><button class="button primary" id="image-save">保存副本</button></div><div class="creative-host image-host"><canvas id="image-canvas"></canvas></div>`;
    const canvas = content.querySelector<HTMLCanvasElement>('#image-canvas')!; const context = canvas.getContext('2d')!;
    const image = new Image(); image.src = toAssetUrl(filePath); await image.decode();
    if (image.naturalWidth * image.naturalHeight > 24_000_000) throw new Error(`图片分辨率 ${image.naturalWidth}×${image.naturalHeight} 过大，请先压缩后编辑。`);
    let rotation = 0; let flipX = 1; let flipY = 1; let brightness = 100; let contrast = 100; let zoom = 100;
    const draw = () => {
      const swap = Math.abs(rotation % 180) === 90; canvas.width = swap ? image.naturalHeight : image.naturalWidth; canvas.height = swap ? image.naturalWidth : image.naturalHeight;
      context.save(); context.translate(canvas.width / 2, canvas.height / 2); context.rotate(rotation * Math.PI / 180); context.scale(flipX, flipY); context.filter = `brightness(${brightness}%) contrast(${contrast}%)`; context.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2); context.restore();
      canvas.style.width = `${canvas.width * zoom / 100}px`; canvas.style.height = `${canvas.height * zoom / 100}px`;
    };
    content.querySelectorAll<HTMLButtonElement>('[data-image-action]').forEach((button) => button.addEventListener('click', () => {
      const action = button.dataset.imageAction;
      if (action === 'rotate-left') rotation -= 90; else if (action === 'rotate-right') rotation += 90; else if (action === 'flip-x') flipX *= -1; else if (action === 'flip-y') flipY *= -1; else { rotation = 0; flipX = 1; flipY = 1; brightness = 100; contrast = 100; zoom = 100; (content.querySelector('#image-brightness') as HTMLInputElement).value = '100'; (content.querySelector('#image-contrast') as HTMLInputElement).value = '100'; (content.querySelector('#image-zoom') as HTMLInputElement).value = '100'; } draw();
    }));
    [['brightness', (value: number) => { brightness = value; }], ['contrast', (value: number) => { contrast = value; }], ['zoom', (value: number) => { zoom = value; }]].forEach(([name, setter]) => content.querySelector<HTMLInputElement>(`#image-${name}`)!.addEventListener('input', (event) => { (setter as (value: number) => void)(Number((event.target as HTMLInputElement).value)); draw(); }));
    content.querySelector('#image-save')!.addEventListener('click', async () => {
      const destination = await window.qingyue.saveAsDialog(`${stat.name.replace(/\.[^.]+$/, '')}-编辑.png`); if (!destination) return;
      const mime = /\.jpe?g$/i.test(destination) ? 'image/jpeg' : 'image/png';
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((value) => value ? resolve(value) : reject(new Error('图片编码失败')), mime, .92));
      await window.qingyue.writeBinary({ path: destination, data: new Uint8Array(await blob.arrayBuffer()) }); showToast('图片副本已保存');
    });
    draw();
  } catch (error) { showToast(`图片打开失败：${error instanceof Error ? error.message : String(error)}`, 'error'); }
}

async function showAudioPlayer(filePath: string) {
  try {
    const stat = await window.qingyue.statFile(filePath);
    const content = showUtility(`音频 · ${stat.name}`);
    content.innerHTML = `<div class="audio-player"><i class="codicon codicon-unmute"></i><strong>${escapeHtml(stat.name)}</strong><span>${(stat.size / 1024 / 1024).toFixed(1)} MB</span><audio controls preload="metadata" src="${toAssetUrl(filePath)}"></audio></div>`;
  } catch (error) { showToast(error instanceof Error ? error.message : String(error), 'error'); }
}

const droppedOpenExtensions = new Set([
  '.md', '.markdown', '.mdown', '.mkd', '.mdx', '.txt', '.log', '.json', '.jsonc', '.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx',
  '.css', '.scss', '.less', '.html', '.htm', '.xml', '.svg', '.yaml', '.yml', '.toml', '.ini', '.cfg', '.conf', '.env', '.py', '.java',
  '.c', '.h', '.cpp', '.hpp', '.cs', '.go', '.rs', '.php', '.rb', '.swift', '.kt', '.kts', '.sql', '.sh', '.bash', '.zsh', '.ps1', '.bat',
  '.cmd', '.properties', '.csv', '.tsv', '.docx', '.xlsx', '.excalidraw', '.mindmap', '.smm', '.xmind', '.mm', '.opml', '.png', '.jpg',
  '.jpeg', '.webp', '.gif', '.bmp', '.mp3', '.wav', '.m4a', '.ogg', '.flac',
]);
const droppedInsertExtensions = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg', '.mp3', '.wav', '.m4a', '.ogg', '.flac']);

function isDroppedFileOpenable(filePath: string) {
  const base = filePath.split(/[\\/]/).pop()?.toLowerCase() || '';
  return droppedOpenExtensions.has(extensionOf(filePath)) || ['dockerfile', 'makefile', 'license', 'readme'].includes(base);
}

async function insertImageBytes(bytes: Uint8Array, name: string, expectedTab = activeTab()) {
  const resource = await prepareImage(bytes, name, localStorage.getItem('qingyue-image-quality') === 'balanced' ? 'balanced' : 'original');
  if (!expectedTab?.model || activeTab() !== expectedTab || !markdownDocument) throw new Error('文档已切换，请重新插入图片');
  const assets = expectedTab.embeddedAssets ||= new Map();
  addEmbeddedAsset(assets, resource.id, resource.uri);
  const position = editor.getPosition() || { lineNumber: 1, column: 1 };
  editor.executeEdits('insert-embedded-image', [{ range: new monaco.Range(position.lineNumber, position.column, position.lineNumber, position.column), text: '\n![' + assetAlt(name) + '][' + resource.id + ']\n', forceMoveMarkers: true }]);
  setDirty(true);
  editor.focus(); showToast('已内嵌图片：' + name);
}

async function insertAttachment(sourcePath?: string) {
  if (currentDocumentKind !== 'text' || !markdownDocument) return showToast('请先打开 Markdown 文件');
  const tab=activeTab(),openedAt=studioAiDocumentEpoch;
  const inAuthoring=__STUDIO__&&studioVisualEnabled;
  if(inAuthoring&&!flushStudioVisualDraft())return;
  const writing=inAuthoring?currentStudioWritingAnchor():null;
  const visualTarget=inAuthoring?findStudioChartAnchor():null;
  if(visualTarget&&!writing)visualTarget.anchor={index:null,offset:visualTarget.source.length,label:'文档末尾'};
  const sameDocument=()=>activeTab()===tab&&(!__STUDIO__||openedAt===studioAiDocumentEpoch);
  try {
    const selected=sourcePath||await window.qingyue.openDialog();
    if(!selected)return;
    if(!sameDocument())throw Error('文档位置已变化，未插入附件；请重新选择');
    if (imageExtensions.has(extensionOf(selected))) {
      if(inAuthoring){
        if(!visualTarget)throw Error('请在可编辑的普通段落前后选择插入位置');
        await insertStudioImagesAt([selected],visualTarget,openedAt);
        return;
      }
      const stat = await window.qingyue.statFile(selected);
      if (stat.size > (localStorage.getItem('qingyue-image-quality') === 'balanced' ? 24 * 1024 * 1024 : MAX_IMAGE_BYTES)) throw new Error('图片超过导入上限，请在图片资源面板选择均衡压缩或先缩小图片');
      await insertImageBytes(await window.qingyue.readBinary(selected), stat.name, tab);
      return;
    }
    const checkVisualTarget=()=>{
      if(inAuthoring&&(!visualTarget||!studioInsertTools||!visualTarget.tab.model||editor.getModel()!==visualTarget.tab.model||visualTarget.tab.model.getVersionId()!==visualTarget.version||!utilityModal.hidden))
        throw Error('文档位置已变化，未插入附件；请重新选择');
    };
    checkVisualTarget();
    if (!currentPath && !(await saveCurrent(true))) return;
    if (!currentPath || !sameDocument()) return;
    checkVisualTarget();
    const attached = await window.qingyue.attachFile({ source: selected, documentPath: currentPath });
    if (!sameDocument()) return;
    const extension = extensionOf(attached.name);
    const reference=attached.relative.replace(/\\/g,'/').split('/').map(part=>encodeURIComponent(part).replace(/[()]/g,c=>c==='('?'%28':'%29')).join('/');
    const isAudio = isAudioReference(attached.name);
    const markup = droppedInsertExtensions.has(extension)
      ? '![' + (isAudio ? '音频：' : '') + assetAlt(attached.name) + '](' + reference + ')'
      : '[附件：' + assetAlt(attached.name) + '](' + reference + ')';
    if(inAuthoring&&visualTarget){
      checkVisualTarget();
      const {tab:target,source,anchor}=visualTarget,model=target.model!;
      const edit=studioInsertTools!.planStudioInsert(source,value=>md.parse(value,{references:embeddedReferences(target.embeddedAssets)}),anchor,markup);
      const at=edit.start+(model.getEOL()==='\r\n'?source.slice(0,edit.start).split('\n').length-1:0);
      applyStudioTrackedInsert(target,'studio-insert-attachment',monaco.Range.fromPositions(model.getPositionAt(at)),edit.text,'附件插入失败');
      editor.pushUndoStop();setDirty(true);renderMarkdown();
      showToast('已在指定位置插入 '+attached.name);
      return;
    }
    const position = editor.getPosition() || { lineNumber: 1, column: 1 };
    editor.executeEdits('insert-attachment', [{ range: new monaco.Range(position.lineNumber, position.column, position.lineNumber, position.column), text: '\n' + markup + '\n', forceMoveMarkers: true }]);
    editor.focus(); showToast('已复制并插入 ' + attached.name);
  } catch (error) { showToast(error instanceof Error ? error.message : String(error), 'error'); }
}

window.addEventListener('paste', async (event) => {
  if (!markdownDocument || currentDocumentKind !== 'text' || !(event.target instanceof Element)) return;
  const visual=__STUDIO__&&studioVisualEnabled&&utilityModal.hidden&&!!event.target.closest('#preview');
  if(!visual&&!event.target.closest('.editor-pane'))return;
  const images = [...(event.clipboardData?.files || [])].filter(file => file.type.startsWith('image/'));
  if (!images.length) return;
  // A copied paragraph with an accompanying preview retains its text inside the inline editor.
  if(visual&&event.target.closest('[contenteditable=true]')&&event.clipboardData?.getData('text/plain'))return;
  event.preventDefault(); event.stopPropagation();
  if(visual){
    try{
      if(event.target.closest('pre,code,.qy-rich-block,.mermaid-diagram,.footnotes,[data-scene-kind]'))
        throw Error('请把光标放在普通段落前后，不能把图片粘进代码块或组件内部');
      if(!flushStudioVisualDraft())return;
      const writing=currentStudioWritingAnchor(),target=findStudioChartAnchor();
      if(!target)throw Error('请在可编辑的普通段落前后选择插入位置');
      if(!writing)target.anchor={index:null,offset:target.source.length,label:'文档末尾'};
      await insertStudioImageSources(images.map(image=>async()=>({
        name:image.name||'截图.png',size:image.size,read:async()=>new Uint8Array(await image.arrayBuffer())
      })),target,studioAiDocumentEpoch);
    }catch(error){showToast(error instanceof Error?error.message:String(error),'error');}
    return;
  }
  const tab = activeTab();
  for (const image of images) {
    try {
      if (image.size > (localStorage.getItem('qingyue-image-quality') === 'balanced' ? 24 * 1024 * 1024 : MAX_IMAGE_BYTES)) throw new Error('图片超过导入上限，请先缩小或启用均衡压缩');
      await insertImageBytes(new Uint8Array(await image.arrayBuffer()), image.name || '截图.png', tab);
    } catch (error) { showToast(String(error), 'error'); break; }
  }
}, true);

async function migrateLegacyImages() {
  const tab = activeTab();
  if (!tab?.model || !tab.path || !markdownDocument) return showToast('请先保存 Markdown 文档');
  const original = tab.model.getValue();
  const assets = new Map(tab.embeddedAssets || []);
  const lines = original.split('\n');
  let fence = '';
  let count = 0;
  for (let i = 0; i < lines.length; i++) {
    const marker = /^\s{0,3}(\x60{3,}|~{3,})/.exec(lines[i]);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && /^\s{0,3}(?:\x60{3,}|~{3,})\s*$/.test(lines[i])) fence = '';
      continue;
    }
    if (fence) continue;
    const match = /^(\s*)!\[([^\]]*)\]\(([^()\s]+)\)\s*$/.exec(lines[i]);
    if (!match || !isRelativeReference(match[3]) || !/\.assets[\\/]/i.test(match[3]) || !imageExtensions.has(extensionOf(match[3]))) continue;
    const name = decodeURIComponent(match[3].split(/[\\/]/).pop() || 'image.png');
    const bytes = await window.qingyue.readDocumentImage({ documentPath: tab.path, reference: match[3] });
    const prepared = await prepareImage(bytes, name);
    addEmbeddedAsset(assets, prepared.id, prepared.uri);
    lines[i] = match[1] + '![' + match[2] + '][' + prepared.id + ']';
    count++;
  }
  if (activeTab() !== tab || tab.model.getValue() !== original) throw new Error('迁移过程中内容已变化，请重试');
  if (!count) return showToast('未找到可迁移的独立 .assets 图片引用');
  tab.embeddedAssets = assets;
  const lastLine = tab.model.getLineCount();
  const lastColumn = (original.split('\n').pop() || '').length + 1;
  editor.executeEdits('migrate-embedded-images', [{ range: new monaco.Range(1, 1, lastLine, lastColumn), text: lines.join('\n'), forceMoveMarkers: true }]);
  setDirty(true);
  showToast('已迁移 ' + count + ' 张图片，保存后生效；原图片文件保留');
}


type StudioAssetChoice=import('./studio/asset-library').AssetChoice;
type StudioAssetDropPoint={x:number;y:number;target:Element};
function mountStudioSidebarAssets(host:HTMLElement,drag:(event:DragEvent,choice:StudioAssetChoice)=>void,end:()=>void){
 let live=true,cleanup:(()=>void)|undefined;
 host.textContent='正在加载素材…';
 void import('./studio/asset-library.ts').then(({mountStudioAssetLibrary})=>{
  if(!live||!host.isConnected)return;
  cleanup=mountStudioAssetLibrary(host,{compact:true,drag,endDrag:end,
   listUserAssets:()=>window.qingyue.listStudioAssets(),
   readUserAsset:id=>window.qingyue.readStudioAsset(id),
   importAsset:async()=>{const path=await window.qingyue.openImageDialog();return path?window.qingyue.importStudioAsset(path):null;},
   deleteAsset:id=>window.qingyue.deleteStudioAsset(id),
   hasDocument:()=>!!activeTab()?.model&&markdownDocument&&currentDocumentKind==='text'&&!activeTab()?.largeMode,
   documentAssetsCount:()=>activeTab()?.embeddedAssets?.size||0,
   subscribeDocumentAssets:refresh=>{window.addEventListener(studioDocumentAssetsChanged,refresh);return ()=>window.removeEventListener(studioDocumentAssetsChanged,refresh);},
   openDocumentAssets:()=>showEmbeddedAssets(),
   insertDocument:choice=>insertStudioAssetAt(choice,undefined,()=>live&&host.isConnected),
   handToAi:choice=>{
    const tab=activeTab();
    if(!live||!host.isConnected||!tab?.model||!markdownDocument||tab.largeMode||!utilityModal.hidden||!flushStudioVisualDraft())return;
    studioAiLocalAsset={tab,epoch:studioAiDocumentEpoch,id:choice.asset.id,name:choice.asset.name};
    studioWorkspacePanel?.open('ai');
    document.querySelector<HTMLTextAreaElement>('[data-ai-prompt]')?.focus({preventScroll:true});
   },
  });
 }).catch(error=>{if(live)host.textContent='素材库加载失败：'+String(error);});
 return()=>{live=false;cleanup?.();};
}
async function insertStudioAssetAt(choice:StudioAssetChoice,location:StudioAssetDropPoint|undefined,alive:()=>boolean){
 if(!flushStudioVisualDraft())throw Error('先完成或取消当前正文编辑');
 const state=findStudioChartAnchor(location),tools=studioInsertTools;
 if(!state||!tools)throw Error('请将素材放在普通 Markdown 的段落边界，不能放入代码块或组件内部');
 const {tab,version,source,anchor}=state,model=tab.model!,openedAt=studioAiDocumentEpoch;
 const bytes=choice.kind==='builtin'?new TextEncoder().encode(choice.asset.svg):(await window.qingyue.readStudioAsset(choice.asset.id)).bytes;
 const image=await prepareImage(bytes,choice.kind==='builtin'?choice.asset.name+'.svg':choice.asset.name,'balanced');
 if(!alive()||openedAt!==studioAiDocumentEpoch||activeTab()!==tab||editor.getModel()!==model||model.getVersionId()!==version||!utilityModal.hidden)throw Error('文档或素材侧栏已变化，未插入');
 const assets=new Map(tab.embeddedAssets||[]);addEmbeddedAsset(assets,image.id,image.uri);
 const snippet='!['+assetAlt(choice.asset.name)+']['+image.id+']';
 const insert=tools.planStudioInsert(source,q=>md.parse(q,{references:embeddedReferences(assets)}),anchor,snippet);
 const at=insert.start+(model.getEOL()==='\r\n'?source.slice(0,insert.start).split('\n').length-1:0);
 applyStudioTrackedInsert(tab,'studio-sidebar-asset',monaco.Range.fromPositions(model.getPositionAt(at)),insert.text,'图片插入失败');
 tab.embeddedAssets=assets;editor.pushUndoStop();setDirty(true);renderMarkdown();
 showToast('已插入「'+choice.asset.name+'」');
}
function showEmbeddedAssets() {
  if (!markdownDocument) return showToast('请先打开 Markdown 文件');
  const tab = activeTab();
  const assets = tab?.embeddedAssets || new Map<string, string>();
  const root = showUtility('文档图片资源');
  const usage=embeddedAssetUsage(tab?.model?.getValue()??'',assets);
  const unreadIds=new Set(usage.unusedIds);
  const sizeLabel=(bytes:number)=>bytes===0?'0 KiB':bytes<1048576?(bytes/1024).toFixed(1)+' KiB':(bytes/1048576).toFixed(2)+' MiB';
  const info = document.createElement('p');info.id='document-image-usage';
  info.textContent=usage.total+' 张内嵌图片 · 编码占用 '+sizeLabel(usage.encodedBytes)+' / '+sizeLabel(MAX_ASSET_CHARS)+' · 随 Markdown 保存';
  const pending = document.createElement('p');pending.id='document-image-unused';pending.className='studio-hint';
  pending.textContent=usage.unusedIds.length?'未在正文找到标识：'+usage.unusedIds.length+' 张 · 预计释放 '+sizeLabel(usage.unusedEncodedBytes)+'。只会在确认后清理。':'没有可清理的图片。';
  root.append(info,pending);
  const migrate = document.createElement('button'); migrate.className = 'button ghost'; migrate.textContent = '迁移旧 .assets 图片';
  migrate.addEventListener('click', async () => { try { await migrateLegacyImages(); showEmbeddedAssets(); } catch (error) { showToast(String(error), 'error'); } });
  root.append(migrate);
  const quality = document.createElement('select');
  quality.setAttribute('aria-label','新增图片质量');
  for (const [value,label] of [['original','原图（默认）'],['balanced','均衡压缩（WebP）']]) {
    const option=document.createElement('option');option.value=value;option.textContent=label;quality.append(option);
  }
  quality.value=localStorage.getItem('qingyue-image-quality')==='balanced'?'balanced':'original';
  quality.addEventListener('change',()=>localStorage.setItem('qingyue-image-quality',quality.value));
  root.append(quality);
  const clean=document.createElement('button');clean.className='button ghost';clean.textContent='清理未引用图片';
  clean.disabled=!usage.unusedIds.length;
  clean.addEventListener('click',()=>{
    const model=tab?.model;
    if (!tab||!model||activeTab()!==tab||tab.embeddedAssets!==assets) return;
    const version=model.getVersionId(),candidate=embeddedAssetUsage(model.getValue(),assets);
    if (!candidate.unusedIds.length) {showEmbeddedAssets();return;}
    if (!window.confirm('将清理 '+candidate.unusedIds.length+' 张正文中未找到标识的图片，预计释放 '+sizeLabel(candidate.unusedEncodedBytes)+'。撤销旧编辑时可能无法恢复这些图片。继续吗？')) return;
    if(activeTab()!==tab||tab.model!==model||model.getVersionId()!==version||tab.embeddedAssets!==assets){showToast('文档或图片已变化，请重新查看资源','error');return;}
    const remaining=new Map(assets);
    candidate.unusedIds.forEach(id=>remaining.delete(id));
    tab.embeddedAssets=remaining;setDirty(true);showEmbeddedAssets();
  });
  root.append(clean);
  for (const [id, uri] of assets) {
    const row = document.createElement('div'); row.className = 'utility-row';
    const image = document.createElement('img'); image.src = uri; image.alt = '内嵌图片'; image.loading = 'lazy'; image.style.cssText = 'width:64px;height:48px;object-fit:contain';
    const label = document.createElement('span'); label.textContent = id.slice(0, 20) + '… · ' + sizeLabel(imageBytes(uri)) + (unreadIds.has(id)?' · 可清理':' · 正文含标识');
    const save = document.createElement('button'); save.className = 'button ghost'; save.textContent = '提取';
    save.addEventListener('click', async () => {
      try {
        const mime = uri.slice(11, uri.indexOf(';'));
        const extension = mime === 'svg+xml' ? 'svg' : mime === 'jpeg' ? 'jpg' : mime;
        const destination = await window.qingyue.saveAsDialog(id.slice(0, 20) + '.' + extension);
        if (!destination) return;
        const bytes = Uint8Array.from(atob(uri.slice(uri.indexOf(',') + 1)), c => c.charCodeAt(0));
        await window.qingyue.writeBinary({ path: destination, data: bytes }); showToast('已提取图片');
      } catch (error) { showToast(String(error), 'error'); }
    });
    row.append(image, label, save); root.append(row);
  }
}

let fileDragDepth = 0;
function setFileDragActive(active: boolean) {
  appShell.classList.toggle('file-drag-active', active);
  fileDropOverlay.setAttribute('aria-hidden', String(!active));
}

function studioFileDropPoint(event:DragEvent):StudioAssetDropPoint|undefined{
  const target=event.target;
  return __STUDIO__&&studioVisualEnabled&&utilityModal.hidden&&target instanceof Element&&target.closest('#preview')
    ?{x:event.clientX,y:event.clientY,target}:undefined;
}

function protectedStudioFileDropPoint(point:StudioAssetDropPoint){
  return !point.target.isConnected||!!point.target.closest('pre,code,.qy-rich-block,.mermaid-diagram,.footnotes,[data-scene-kind]');
}

type StudioImageDropAnchor=NonNullable<ReturnType<typeof findStudioChartAnchor>>;
type StudioImageSource=()=>Promise<{name:string;size:number;read:()=>Promise<Uint8Array>}>;
async function insertStudioImagesAt(paths:string[],state:StudioImageDropAnchor,openedAt:number){
  return insertStudioImageSources(paths.map(path=>async()=>{
    const stat=await window.qingyue.statFile(path);
    if(!stat.isFile)throw Error('所选图片无法读取，未插入');
    return {size:stat.size,name:stat.name||path.split(/[\\/]/).at(-1)||'图片',read:()=>window.qingyue.readBinary(path)};
  }),state,openedAt);
}
async function insertStudioImageSources(sources:StudioImageSource[],state:StudioImageDropAnchor,openedAt:number){
  const {tab,source,version,anchor}=state,model=tab.model,tools=studioInsertTools;
  if(!model||!tools)throw Error('图片插入位置已失效');
  const current=()=>openedAt===studioAiDocumentEpoch&&activeTab()===tab&&tab.model===model&&editor.getModel()===model&&model.getVersionId()===version&&utilityModal.hidden&&studioVisualEnabled&&!studioVisualController?.editing();
  const ensureCurrent=()=>{if(!current())throw Error('文档位置已变化，未插入图片；请重新选择插入位置');};
  ensureCurrent();
  if(!sources.length||sources.length>12)throw Error('一次最多插入 12 张图片');
  const assets=new Map(tab.embeddedAssets||[]),items:string[]=[];
  const quality=localStorage.getItem('qingyue-image-quality')==='balanced'?'balanced':'original';
  for(const load of sources){
    const imageSource=await load();
    ensureCurrent();
    if(imageSource.size>(quality==='balanced'?24 * 1024 * 1024:MAX_IMAGE_BYTES))throw Error('所选图片超过大小上限，未插入');
    const bytes=await imageSource.read();
    ensureCurrent();
    const image=await prepareImage(bytes,imageSource.name,quality);
    ensureCurrent();
    addEmbeddedAsset(assets,image.id,image.uri);
    items.push('!['+assetAlt(image.name)+']['+image.id+']');
  }
  const insert=tools.planStudioInsert(source,value=>md.parse(value,{references:embeddedReferences(assets)}),anchor,items.join('\n\n'));
  const at=insert.start+(model.getEOL()==='\r\n'?source.slice(0,insert.start).split('\n').length-1:0);
  applyStudioTrackedInsert(tab,'studio-drop-images',monaco.Range.fromPositions(model.getPositionAt(at)),insert.text,'图片插入失败');
  tab.embeddedAssets=assets;editor.pushUndoStop();setDirty(true);renderMarkdown();
  showToast(items.length===1?'已在指定位置插入图片':'已按顺序插入 '+items.length+' 张图片');
}

window.addEventListener('dragenter', (event) => {
  if (!event.dataTransfer?.types.includes('Files')) return;
  event.preventDefault(); fileDragDepth += 1; setFileDragActive(true);
});
window.addEventListener('dragover', (event) => {
  const transfer=event.dataTransfer;
  if(!transfer?.types.includes('Files'))return;
  event.preventDefault();
  const point=studioFileDropPoint(event),items=[...transfer.items].filter(item=>item.kind==='file');
  if(point&&(!items.length||items.every(item=>!item.type||item.type.startsWith('image/')))){
    setFileDragActive(false);
    if(protectedStudioFileDropPoint(point)){clearStudioDropTarget();transfer.dropEffect='none';}
    else transfer.dropEffect=showStudioDropTarget(point.x,point.y,point.target,'在此插入图片')?'copy':'none';
    return;
  }
  if(__STUDIO__)clearStudioDropTarget();
  transfer.dropEffect=currentDocumentKind==='text'&&markdownDocument&&(event.target as Element|null)?.closest?.('.editor-pane')?'copy':'link';
  setFileDragActive(true);
});
window.addEventListener('dragleave', (event) => {
  if(!event.dataTransfer?.types.includes('Files'))return;
  fileDragDepth=Math.max(0,fileDragDepth-1);
  if(!fileDragDepth){setFileDragActive(false);if(__STUDIO__)clearStudioDropTarget();}
});
async function handleDroppedPaths(paths:string[],droppedOnEditor:boolean){
  for (const filePath of [...new Set(paths.filter(Boolean))]) {
    const extension = extensionOf(filePath);
    if (droppedOnEditor && currentDocumentKind === 'text' && markdownDocument && (droppedInsertExtensions.has(extension) || !isDroppedFileOpenable(filePath))) await insertAttachment(filePath);
    else if (isDroppedFileOpenable(filePath)) await openFile(filePath);
    else showToast('暂不支持直接打开 '+filePath.split(/[\\/]/).pop()+'，可拖到 Markdown 编辑区作为附件插入', 'error');
  }
}
window.addEventListener('drop', async (event) => {
  const files=[...(event.dataTransfer?.files||[])];
  if(!files.length)return;
  event.preventDefault();fileDragDepth=0;setFileDragActive(false);
  if(__STUDIO__)clearStudioDropTarget();
  if(__TAURI_LITE__)return; // Native WebView2 drag/drop supplies real paths.
  const droppedOnEditor=Boolean((event.target as Element|null)?.closest?.('.editor-pane'));
  const point=studioFileDropPoint(event);
  const visualImages=point&&files.some(file=>imageExtensions.has(extensionOf(file.name)));
  let state:StudioImageDropAnchor|null=null;
  const openedAt=studioAiDocumentEpoch;
  if(visualImages){
    if(files.some(file=>!imageExtensions.has(extensionOf(file.name)))){showToast('正文一次只能拖入图片；其他文件可拖到工作区空白处打开','error');return;}
    if(files.length>12){showToast('一次最多拖入 12 张图片','error');return;}
    if(!flushStudioVisualDraft())return;
    state=protectedStudioFileDropPoint(point)?null:findStudioChartAnchor(point);
    if(!state){showToast('请把图片拖到普通段落前后，不能插进代码块或组件内部','error');return;}
  }
  try{
    const paths=await Promise.all(files.map(async file=>{try{return await window.qingyue.getPathForFile(file);}catch{return '';}}));
    if(state){
      if(paths.some(path=>!path||!imageExtensions.has(extensionOf(path))))throw Error('无法获取所选图片，正文未改动');
      await insertStudioImagesAt([...new Set(paths)],state,openedAt);
    }else await handleDroppedPaths(paths,droppedOnEditor);
  }catch(error){showToast(error instanceof Error?error.message:String(error),'error');}
});
if(__TAURI_LITE__)window.qingyueNative?.drop((paths,x,y)=>{
  setFileDragActive(false);
  const target=document.elementFromPoint(x,y);
  void handleDroppedPaths(paths,Boolean(target?.closest('.editor-pane'))).catch(e=>showToast(String(e),'error'));
});

function splitSpeechText(text: string, element?: HTMLElement, line?: number): SpeechQueueItem[] {
  return text.replace(/\s+/g, ' ').trim().match(/.{1,260}(?:[。！？；.!?;]|$)/g)?.map((part) => ({ text: part.trim(), element, line })).filter((part) => part.text) || [];
}

function firstVisibleSpeechElement(elements: HTMLElement[], scrollRoot: HTMLElement) {
  const rootRect = scrollRoot.getBoundingClientRect();
  const index = elements.findIndex((element) => element.getBoundingClientRect().bottom >= rootRect.top + 12);
  return index < 0 ? Math.max(0, elements.length - 1) : index;
}

function buildSpeechQueue(): { items: SpeechQueueItem[]; startIndex: number } {
  const selection = window.getSelection()?.toString().trim();
  if (selection) return { items: splitSpeechText(selection), startIndex: 0 };
  if (currentDocumentKind === 'docx') {
    const elements = [...wordEditor.querySelectorAll<HTMLElement>('h1,h2,h3,h4,p,li,blockquote,td')];
    const activeElement = firstVisibleSpeechElement(elements, officeScroll);
    const items = elements.flatMap((element, index) => splitSpeechText(element.innerText, element).map((item) => ({ ...item, line: index })));
    return { items, startIndex: Math.max(0, items.findIndex((item) => item.line === activeElement)) };
  }
  if (currentDocumentKind === 'xlsx') {
    const elements = [...excelEditor.querySelectorAll<HTMLElement>('tr')];
    const activeElement = firstVisibleSpeechElement(elements, officeScroll);
    const items = elements.flatMap((element, index) => splitSpeechText(element.innerText, element).map((item) => ({ ...item, line: index })));
    return { items, startIndex: Math.max(0, items.findIndex((item) => item.line === activeElement)) };
  }
  if (markdownDocument && currentView !== 'edit') {
    const elements = [...preview.querySelectorAll<HTMLElement>('h1,h2,h3,h4,p,li,blockquote,td')];
    const activeElement = firstVisibleSpeechElement(elements, previewScroll);
    const items = elements.flatMap((element, index) => splitSpeechText(element.innerText, element).map((item) => ({ ...item, line: index })));
    return { items, startIndex: Math.max(0, items.findIndex((item) => item.line === activeElement)) };
  }
  const selectionRange = editor.getSelection();
  const editorSelection = selectionRange ? editor.getModel()?.getValueInRange(selectionRange).trim() : '';
  if (editorSelection) return { items: splitSpeechText(editorSelection), startIndex: 0 };
  const items = editor.getValue().split(/\r?\n/).flatMap((line, index) => splitSpeechText(line, undefined, index + 1));
  const cursorLine = editor.getPosition()?.lineNumber || 1;
  const startIndex = items.findIndex((item) => (item.line || 1) >= cursorLine);
  return { items, startIndex: startIndex < 0 ? Math.max(0, items.length - 1) : startIndex };
}

function selectedSpeechVoice() {
  const name = localStorage.getItem('qingyue-speech-voice') || '';
  return window.speechSynthesis.getVoices().find((voice) => voice.name === name) || null;
}

function updateSpeechButton() {
  const active = window.speechSynthesis.speaking || speechPaused;
  document.querySelector<HTMLButtonElement>('#speech-button')!.classList.toggle('active', active);
}

function updateSpeechProgress(index = speechCurrentIndex >= 0 ? speechCurrentIndex : speechSelectedIndex) {
  const range = utilityContent.querySelector<HTMLInputElement>('#speech-progress');
  const label = utilityContent.querySelector<HTMLElement>('#speech-progress-value');
  const total = speechQueue.length;
  const safeIndex = total ? Math.min(total - 1, Math.max(0, index)) : 0;
  if (range) {
    range.max = String(Math.max(0, total - 1));
    range.value = String(safeIndex);
    range.disabled = total < 2;
  }
  if (label) label.textContent = total ? `第 ${safeIndex + 1} / ${total} 段 · ${Math.round(((safeIndex + 1) / total) * 100)}%` : '没有可朗读内容';
}

function stopSpeech(showMessage = false) {
  window.speechSynthesis.cancel();
  speechIndex = 0; speechCurrentIndex = -1; speechPaused = false;
  speechActiveElement?.classList.remove('speech-active-block'); speechActiveElement = null;
  updateSpeechButton(); updateSpeechProgress(speechSelectedIndex);
  if (showMessage) showToast('已停止朗读');
}

function speakNext() {
  speechActiveElement?.classList.remove('speech-active-block');
  const itemIndex = speechIndex;
  const item = speechQueue[speechIndex++];
  if (!item) { stopSpeech(); showToast('朗读完成'); return; }
  speechCurrentIndex = itemIndex; speechSelectedIndex = itemIndex;
  speechActiveElement = item.element || null;
  speechActiveElement?.classList.add('speech-active-block');
  speechActiveElement?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  const utterance = new SpeechSynthesisUtterance(item.text);
  const voice = selectedSpeechVoice(); if (voice) utterance.voice = voice;
  utterance.rate = Number(localStorage.getItem('qingyue-speech-rate')) || 1;
  utterance.pitch = Number(localStorage.getItem('qingyue-speech-pitch')) || 1;
  utterance.volume = Number(localStorage.getItem('qingyue-speech-volume')) || 1;
  utterance.onend = () => { if (!speechPaused) speakNext(); };
  utterance.onerror = (event) => { if (event.error !== 'canceled' && event.error !== 'interrupted') showToast(`朗读失败：${event.error}`, 'error'); };
  window.speechSynthesis.speak(utterance);
  updateSpeechButton(); updateSpeechProgress(itemIndex);
}

function startSpeech(requestedIndex?: number) {
  window.speechSynthesis.cancel();
  speechActiveElement?.classList.remove('speech-active-block'); speechActiveElement = null;
  speechPaused = false; speechCurrentIndex = -1;
  const built = buildSpeechQueue();
  speechQueue = built.items;
  if (!speechQueue.length) return showToast('当前文档没有可朗读的内容');
  speechSelectedIndex = Math.min(speechQueue.length - 1, Math.max(0, typeof requestedIndex === 'number' ? requestedIndex : built.startIndex));
  speechIndex = speechSelectedIndex; updateSpeechProgress(); speakNext();
}

function toggleSpeechPause() {
  if (!window.speechSynthesis.speaking && !speechPaused) return startSpeech();
  if (speechPaused) { speechPaused = false; window.speechSynthesis.resume(); }
  else { speechPaused = true; window.speechSynthesis.pause(); }
  updateSpeechButton(); showSpeechPanel();
}

function showSpeechPanel() {
  const content = showUtility('朗读设置');
  if (!window.speechSynthesis.speaking && !speechPaused) {
    const built = buildSpeechQueue();
    speechQueue = built.items; speechSelectedIndex = built.startIndex; speechCurrentIndex = -1;
  }
  const voices = window.speechSynthesis.getVoices();
  const savedVoice = localStorage.getItem('qingyue-speech-voice') || '';
  content.innerHTML = `<div class="speech-settings">
    <div class="speech-progress-card"><div><strong>朗读进度</strong><span id="speech-progress-value"></span></div><input id="speech-progress" type="range" min="0" max="${Math.max(0, speechQueue.length - 1)}" step="1" value="${speechSelectedIndex}"><p>拖动到任意段落；点击开始后会从该位置继续朗读。</p></div>
    <label>语音<select id="speech-voice"><option value="">系统默认语音</option>${voices.map((voice) => `<option value="${escapeHtml(voice.name)}" ${voice.name === savedVoice ? 'selected' : ''}>${escapeHtml(voice.name)} · ${escapeHtml(voice.lang)}</option>`).join('')}</select></label>
    <label>语速 <span id="speech-rate-value">${localStorage.getItem('qingyue-speech-rate') || '1.0'}×</span><input id="speech-rate" type="range" min="0.5" max="2" step="0.1" value="${localStorage.getItem('qingyue-speech-rate') || '1'}"></label>
    <label>音调 <span id="speech-pitch-value">${localStorage.getItem('qingyue-speech-pitch') || '1.0'}</span><input id="speech-pitch" type="range" min="0.5" max="2" step="0.1" value="${localStorage.getItem('qingyue-speech-pitch') || '1'}"></label>
    <label>音量 <span id="speech-volume-value">${Math.round((Number(localStorage.getItem('qingyue-speech-volume')) || 1) * 100)}%</span><input id="speech-volume" type="range" min="0" max="1" step="0.1" value="${localStorage.getItem('qingyue-speech-volume') || '1'}"></label>
    <p class="speech-hint">这里显示 Windows 已安装语音。需要更多声音时，可在系统“时间和语言 → 语音”中添加。</p>
    <div class="modal-actions"><button class="button primary" id="speech-start"><i class="codicon codicon-play"></i> 从当前位置朗读</button><button class="button ghost" id="speech-pause"><i class="codicon codicon-debug-pause"></i> ${speechPaused ? '继续' : '暂停'}</button><button class="button danger-quiet" id="speech-stop"><i class="codicon codicon-debug-stop"></i> 停止</button></div>
  </div>`;
  content.querySelector<HTMLSelectElement>('#speech-voice')!.addEventListener('change', (event) => localStorage.setItem('qingyue-speech-voice', (event.target as HTMLSelectElement).value));
  const progress = content.querySelector<HTMLInputElement>('#speech-progress')!;
  progress.addEventListener('input', () => { speechSelectedIndex = Number(progress.value); updateSpeechProgress(speechSelectedIndex); });
  progress.addEventListener('change', () => {
    speechSelectedIndex = Number(progress.value);
    if (window.speechSynthesis.speaking || speechPaused) startSpeech(speechSelectedIndex);
  });
  ['rate', 'pitch', 'volume'].forEach((key) => content.querySelector<HTMLInputElement>(`#speech-${key}`)!.addEventListener('input', (event) => {
    const value = (event.target as HTMLInputElement).value; localStorage.setItem(`qingyue-speech-${key}`, value);
    content.querySelector(`#speech-${key}-value`)!.textContent = key === 'rate' ? `${value}×` : key === 'volume' ? `${Math.round(Number(value) * 100)}%` : value;
  }));
  content.querySelector('#speech-start')!.addEventListener('click', () => startSpeech(speechSelectedIndex));
  content.querySelector('#speech-pause')!.addEventListener('click', toggleSpeechPause);
  content.querySelector('#speech-stop')!.addEventListener('click', () => stopSpeech(true));
  updateSpeechProgress();
}

async function validateCurrent(schemaPath?: string) {
  if (__LITE__) return;
  if (currentDocumentKind !== 'text') return showToast('当前文件类型不支持结构校验');
  const language = editor.getModel()?.getLanguageId();
  const content = showUtility(`结构校验 · ${currentName}`);
  try {
    let value: unknown;
    if (language === 'json') value = JSON.parse(editor.getValue());
    else if (language === 'yaml') {
      const YAML = await import('yaml');
      const documentValue = YAML.parseDocument(editor.getValue());
      if (documentValue.errors.length) throw new Error(documentValue.errors.map((error) => error.message).join('\n'));
      value = documentValue.toJS();
    } else throw new Error('请打开 JSON 或 YAML 文件。');
    content.innerHTML = '<div class="diagnostic-ok">✓ 语法和基础结构有效</div>';
    if (schemaPath) {
      const schemaFile = await window.qingyue.readFile(schemaPath);
      const schema = JSON.parse(schemaFile.content);
      const { default: Ajv } = await import('ajv');
      const validate = new Ajv({ allErrors: true, strict: false }).compile(schema);
      if (!validate(value)) {
        content.innerHTML = '';
        validate.errors?.forEach((error) => content.insertAdjacentHTML('beforeend', `<div class="diagnostic-error">${escapeHtml(`${error.instancePath || '/'} ${error.message || ''}`)}</div>`));
      } else content.insertAdjacentHTML('beforeend', '<div class="diagnostic-ok">✓ 通过所选 JSON Schema</div>');
    }
    if (language === 'json') {
      const schemaButton = document.createElement('button'); schemaButton.className = 'button ghost'; schemaButton.textContent = '选择 JSON Schema 继续校验';
      schemaButton.addEventListener('click', async () => { const selected = await window.qingyue.openDialog(); if (selected) validateCurrent(selected); });
      content.append(schemaButton);
    }
  } catch (error) {
    content.innerHTML = `<div class="diagnostic-error">${escapeHtml(error instanceof Error ? error.message : String(error))}</div>`;
  }
}

async function compareConflictVersion(){
 if(!__STUDIO__||!flushStudioVisualDraft())return;
 const tab=activeTab(),model=tab?.model,path=tab?.path;
 if(!tab?.diskConflict||!model||tab.kind!=='text'||!path||!utilityModal.hidden||!settingsModal.hidden)return;
 const version=model.getVersionId();
 const button=document.querySelector<HTMLButtonElement>('#file-conflict-compare');
 if(!button||button.disabled)return;
 button.disabled=true;
 try{
  const baseline=await window.qingyue.readFile(path);
  if(activeTab()!==tab||tab.model!==model||model.getVersionId()!==version||!utilityModal.hidden||!settingsModal.hidden)return;
  await compareAgainst({...baseline,origin:'磁盘 · 外部改动'},tab,version,()=>utilityModal.hidden&&settingsModal.hidden);
 }catch(error){showToast(error instanceof Error?error.message:String(error),'error');}
 finally{button.disabled=false;}
}
async function compareCurrent() {
  if (__LITE__) return;
  if(__STUDIO__&&!flushStudioVisualDraft())return;
  const current=activeTab(),model=current?.model;
  if (currentDocumentKind !== 'text'||!current||!model) return showToast('请先打开要对比的文本文件');
  const currentLabel=current.name,version=model.getVersionId(),baselineRevision=current.diskVersion?.revision;
  if(!__STUDIO__){
   const selected=await window.qingyue.openDialog();if(!selected)return;
   try{await compareAgainst(await window.qingyue.readFile(selected),current,version);}
   catch(error){showToast(String(error),'error');}
   return;
  }
  const choose=showUtility('文件对比');
  choose.innerHTML='<p>当前文档：<strong></strong>。选择一个基准，查看相对它的新增、删除和修改。对比不会修改任何文件。</p><label>已打开的文档 <select aria-label="选作对比基准的文档"><option value="">选择文档</option></select></label><div class="modal-actions"><button type="button" class="button ghost" id="diff-use-saved" hidden>对比磁盘版本</button><button type="button" class="button ghost" id="diff-pick-disk">从磁盘选择…</button><button type="button" class="button primary" id="diff-use-tab" disabled>开始对比</button></div><p role="status"></p>';
  choose.querySelector('strong')!.textContent=currentLabel;
  const select=choose.querySelector('select')!,start=choose.querySelector<HTMLButtonElement>('#diff-use-tab')!,disk=choose.querySelector<HTMLButtonElement>('#diff-pick-disk')!,saved=choose.querySelector<HTMLButtonElement>('#diff-use-saved')!,status=choose.querySelector<HTMLElement>('[role=status]')!;
  const savedPath=current.dirty?current.path:undefined;
  saved.hidden=!savedPath;
  let busy=false;
  const candidates=tabs.filter(tab=>tab!==current&&tab.kind==='text'&&tab.model);
  for(const tab of candidates){const option=document.createElement('option');option.value=tab.id;option.textContent=tab.name+(tab.dirty?'（未保存）':'');select.append(option);}
  const refresh=()=>{start.disabled=busy||!select.value;disk.disabled=saved.disabled=busy;};select.onchange=refresh;
  if(!candidates.length){select.disabled=true;status.textContent=savedPath?'可直接对比当前文件在磁盘上的版本，或选择另一文件。':'没有其他已打开的文本；可以从磁盘选择。';}
  const alive=()=>disk.isConnected&&!utilityModal.hidden&&settingsModal.hidden;
  start.onclick=async()=>{
   if(busy)return;
   const baseline=candidates.find(x=>x.id===select.value);
   if(!baseline?.model||!tabs.includes(baseline)){status.textContent='对比基准已关闭，请重新选择。';return;}
   busy=true;refresh();
   try{await compareAgainst({name:baseline.name,content:textWithAssets(baseline),origin:baseline.dirty?'已打开 · 未保存草稿':'已打开 · 已保存内容'},current,version,alive);}
   finally{busy=false;if(alive())refresh();}
  };
  const openBaseline=async(useSaved:boolean)=>{
   if(busy)return;
   busy=true;refresh();
   try{
    const selected=useSaved?savedPath:await window.qingyue.openDialog();
    if(!selected||!alive())return;
    status.textContent='正在读取对比基准…';
    const baseline=await window.qingyue.readFile(selected);
    if(alive()){
     const observedRevision=diskVersionOf(baseline)?.revision;
     const origin=!useSaved?undefined:!baselineRevision||!observedRevision?'磁盘 · 当前版本':observedRevision===baselineRevision?'磁盘 · 已保存版本':'磁盘 · 外部改动';
     await compareAgainst({...baseline,origin},current,version,alive);
    }
   }catch(error){if(alive())status.textContent=error instanceof Error?error.message:String(error);}
   finally{busy=false;if(alive())refresh();}
  };
  disk.onclick=()=>void openBaseline(false);saved.onclick=()=>void openBaseline(true);
}

async function compareAgainst(other:{name:string;content:string;origin?:string},current:TabState,version:number,alive=()=>true){
  try {
    const { diffArrays, diffWords, diffWordsWithSpace } = await import('diff');
    if(!alive())return;
    if(activeTab()!==current||current.model?.getVersionId()!==version)throw Error('当前文档已切换或改动，请重新选择对比基准');
    const currentRaw=textWithAssets(current);
    const separate=(raw:string,name:string)=>readPageAwareMarkdown(raw,isMarkdownName(name));
    const left=separate(other.content,other.name),right=separate(currentRaw,current.name);
    if(left.body.length+right.body.length>8_000_000)throw Error('参与对比的正文总量超过 8 MB，请缩小范围。');
    const inserted=[...right.assets.keys()].filter(k=>!left.assets.has(k)).length;
    const removed=[...left.assets.keys()].filter(k=>!right.assets.has(k)).length;
    const changed=[...right.assets.entries()].filter(([k,v])=>left.assets.has(k)&&left.assets.get(k)!==v).length;
    const currentName=current.name,savedBaseline=other.origin==='磁盘 · 已保存版本',externalBaseline=other.origin==='磁盘 · 外部改动',diskBaseline=other.origin==='磁盘 · 当前版本',sameDiskBaseline=savedBaseline||externalBaseline||diskBaseline;
    const content=showUtility(__STUDIO__?'文件对比':`差异对比 · ${other.name} → ${currentName}`);
    utilityModal.querySelector('.utility-card')?.classList.add('wide');
    type DiffRow = { kind: 'same' | 'added' | 'removed' | 'modified'; leftLine: number | null; rightLine: number | null; left: string; right: string };
    const leftLines = left.body.replace(/\r/g, '').split('\n');
    const rightLines = right.body.replace(/\r/g, '').split('\n');
    if (leftLines.at(-1) === '') leftLines.pop();
    if (rightLines.at(-1) === '') rightLines.pop();
    let rows: DiffRow[] = [];
    let ignoreWhitespace = true;
    let mode: 'all' | 'changes' = 'changes';
    const enabledKinds = new Set<DiffRow['kind']>(['added', 'removed', 'modified']);
    const normalizeWhitespace = (line: string) => line.replace(/[\t\u00a0 ]+/g, ' ').trim();
    const buildRows = () => {
      const leftComparable = ignoreWhitespace ? leftLines.map(normalizeWhitespace) : leftLines;
      const rightComparable = ignoreWhitespace ? rightLines.map(normalizeWhitespace) : rightLines;
      const parts = diffArrays(leftComparable, rightComparable, { timeout: 3000 });
      if(!parts)throw Error('文件对比超时，未生成差异结果。请缩小对比范围后重试。');
      const result: DiffRow[] = [];
      let leftIndex = 0; let rightIndex = 0;
      for (let index = 0; index < parts.length; index += 1) {
        const part = parts[index]; const next = parts[index + 1];
        if ((part.removed && next?.added) || (part.added && next?.removed)) {
          const removedCount = (part.removed ? part : next).value.length;
          const addedCount = (part.added ? part : next).value.length;
          const removed = leftLines.slice(leftIndex, leftIndex + removedCount);
          const added = rightLines.slice(rightIndex, rightIndex + addedCount);
          for (let line = 0; line < Math.max(removedCount, addedCount); line += 1) {
            const hasLeft = line < removedCount; const hasRight = line < addedCount;
            result.push({ kind: hasLeft && hasRight ? 'modified' : hasLeft ? 'removed' : 'added', leftLine: hasLeft ? leftIndex + line + 1 : null, rightLine: hasRight ? rightIndex + line + 1 : null, left: removed[line] || '', right: added[line] || '' });
          }
          leftIndex += removedCount; rightIndex += addedCount; index += 1; continue;
        }
        const count = part.value.length;
        if (part.added) {
          for (let line = 0; line < count; line += 1) result.push({ kind: 'added', leftLine: null, rightLine: rightIndex + line + 1, left: '', right: rightLines[rightIndex + line] || '' });
          rightIndex += count;
        } else if (part.removed) {
          for (let line = 0; line < count; line += 1) result.push({ kind: 'removed', leftLine: leftIndex + line + 1, rightLine: null, left: leftLines[leftIndex + line] || '', right: '' });
          leftIndex += count;
        } else {
          for (let line = 0; line < count; line += 1) result.push({ kind: 'same', leftLine: leftIndex + line + 1, rightLine: rightIndex + line + 1, left: leftLines[leftIndex + line] || '', right: rightLines[rightIndex + line] || '' });
          leftIndex += count; rightIndex += count;
        }
      }
      return result;
    };
    content.innerHTML = `<div class="diff-summary"><div>${__STUDIO__?`<strong>${sameDiskBaseline?escapeHtml(currentName):'差异统计'}</strong>`:`<strong>${escapeHtml(other.name)}</strong><i class="codicon codicon-arrow-right"></i><strong>${escapeHtml(currentName)}</strong>`}</div><div class="diff-counts" aria-label="差异统计"><span class="modified" id="diff-modified-count"></span><span class="added" id="diff-added-count"></span><span class="removed" id="diff-removed-count"></span></div></div>
      <div class="diff-options"><label><input id="diff-ignore-whitespace" type="checkbox" checked> 忽略空格、Tab 与行首尾空白</label><div class="diff-kind-filters" role="group" aria-label="筛选差异类型"><button data-diff-kind="modified" aria-pressed="true" class="active modified">修改</button><button data-diff-kind="added" aria-pressed="true" class="active added">新增</button><button data-diff-kind="removed" aria-pressed="true" class="active removed">删除</button></div></div>
      <div class="diff-toolbar"><div class="diff-mode" role="group" aria-label="对比显示范围"><button data-diff-mode="changes" aria-pressed="true" class="active">仅差异</button><button data-diff-mode="all" aria-pressed="false">全量显示</button></div><span id="diff-position">0 / 0</span><button class="button ghost" id="diff-previous"><i class="codicon codicon-arrow-up"></i> 上一处</button><button class="button ghost" id="diff-next">下一处 <i class="codicon codicon-arrow-down"></i></button></div>
      <div class="diff-page-controls" hidden><button type="button" class="button ghost" id="diff-page-back">上一页</button><span id="diff-page-count" role="status"></span><button type="button" class="button ghost" id="diff-page-forward">下一页</button></div>
      <div class="diff-columns"><strong>${externalBaseline?'磁盘外部版本':savedBaseline?'已保存版本':diskBaseline?'磁盘当前版本':escapeHtml(other.name)}<small>基准 · ${escapeHtml(sameDiskBaseline?'磁盘文件':other.origin||'从磁盘读取')}</small></strong><strong>${sameDiskBaseline?(current.dirty?'当前草稿':'当前打开的内容'):escapeHtml(currentName)}<small>当前 · ${current.dirty?'未保存草稿':externalBaseline||diskBaseline?'打开时的内容':'已保存内容'}</small></strong></div><div class="diff-view" id="diff-view"></div>`;
    if(inserted||removed||changed){
      const note=document.createElement('p');note.id='diff-asset-summary';note.className='studio-hint';
      note.textContent=`另有内嵌资源变化：新增 ${inserted}、移除 ${removed}、内容变化 ${changed}；正文差异不展开资源编码。`;
      content.querySelector('.diff-summary')?.after(note);
    }
    if(JSON.stringify(left.canvas)!==JSON.stringify(right.canvas)){
      const note=document.createElement('p');note.className='studio-hint';
      note.textContent='页面排版设置有变化，正文内容仍在下方对比。';
      content.querySelector('.diff-summary')?.after(note);
    }
    const view = content.querySelector<HTMLElement>('#diff-view')!;
    const batchSize=200,pages=content.querySelector<HTMLElement>('.diff-page-controls')!;
    const pageBack=content.querySelector<HTMLButtonElement>('#diff-page-back')!,pageForward=content.querySelector<HTMLButtonElement>('#diff-page-forward')!;
    const counter=content.querySelector('#diff-position')!,backDiff=content.querySelector<HTMLButtonElement>('#diff-previous')!,forwardDiff=content.querySelector<HTMLButtonElement>('#diff-next')!;
    let activeDifference=-1,pageIndex=0,visible:DiffRow[]=[],locations:number[]=[];
    const inlineMarkup = (row: DiffRow, side: 'left' | 'right') => {
      if (row.kind !== 'modified') return escapeHtml(side === 'left' ? row.left : row.right) || '&nbsp;';
      const plain=()=>escapeHtml(side==='left'?row.left:row.right)||'&nbsp;';
      if(row.left.length+row.right.length>8000)return plain();
      const words = ignoreWhitespace ? diffWords(row.left, row.right,{timeout:20}) : diffWordsWithSpace(row.left, row.right,{timeout:20});
      if(!words)return plain();
      return words.filter((word) => side === 'left' ? !word.added : !word.removed).map((word) => `<mark class="${word.added ? 'word-added' : word.removed ? 'word-removed' : ''}">${escapeHtml(word.value)}</mark>`).join('') || '&nbsp;';
    };
    const paintPage=(resetScroll=true)=>{
      const start=pageIndex*batchSize;
      const displayed=visible.slice(start,start+batchSize),selected=locations[activeDifference];
      view.innerHTML = displayed.length ? displayed.map((row,i) => `<div class="diff-row diff-${row.kind}${start+i===selected?' active-difference':''}" data-difference="${row.kind !== 'same'}" data-diff-index="${start+i}"><div class="diff-line-number">${row.leftLine ?? ''}</div><pre>${inlineMarkup(row, 'left')}</pre><div class="diff-status">${row.kind === 'modified' ? '修改' : row.kind === 'added' ? '新增' : row.kind === 'removed' ? '删除' : ''}</div><div class="diff-line-number">${row.rightLine ?? ''}</div><pre>${inlineMarkup(row, 'right')}</pre></div>`).join('') : `<div class="diagnostic-ok">${rows.some(r=>r.kind!=='same')?'当前筛选条件下没有可显示的差异':ignoreWhitespace ? '没有实际内容差异（空格与 Tab 差异已忽略）' : '两个文件内容完全一致'}</div>`;
      if(resetScroll)view.scrollTo(0,0);
      const pageCount=Math.max(1,Math.ceil(visible.length/batchSize));
      pages.hidden=pageCount<=1;pageBack.disabled=pageIndex===0;pageForward.disabled=pageIndex+1>=pageCount;
      content.querySelector('#diff-page-count')!.textContent=`第 ${pageIndex+1} / ${pageCount} 页 · 共 ${visible.length} 行`;
      counter.textContent=`${activeDifference<0?'—':activeDifference+1} / ${locations.length}`;
      backDiff.disabled=forwardDiff.disabled=!locations.length||locations.length===1&&activeDifference===0;
    };
    const renderDiff=()=>{
      const totals={added:0,removed:0,modified:0};for(const row of rows)if(row.kind!=='same')totals[row.kind]++;
      content.querySelector('#diff-modified-count')!.textContent=`修改 ${totals.modified}`;
      content.querySelector('#diff-added-count')!.textContent=`新增 ${totals.added}`;
      content.querySelector('#diff-removed-count')!.textContent=`删除 ${totals.removed}`;
      visible=rows.filter(row=>row.kind==='same'?mode==='all':enabledKinds.has(row.kind));locations=[];
      visible.forEach((row,i)=>{if(row.kind!=='same')locations.push(i);});
      pageIndex=0;activeDifference=locations[0]<batchSize?0:-1;paintPage();
    };
    const navigateDifference=(step:number)=>{
      if(!locations.length)return;
      if(activeDifference<0){
       if(step>0){const found=locations.findIndex(i=>i>=pageIndex*batchSize);activeDifference=found<0?0:found;}
       else{let found=locations.length-1;while(found>=0&&locations[found]>=(pageIndex+1)*batchSize)found--;activeDifference=found<0?locations.length-1:found;}
      }else activeDifference=(activeDifference+step+locations.length)%locations.length;
      const index=locations[activeDifference],destination=Math.floor(index/batchSize);
      if(destination!==pageIndex){pageIndex=destination;paintPage();}
      else{view.querySelector('.active-difference')?.classList.remove('active-difference');counter.textContent=`${activeDifference+1} / ${locations.length}`;}
      const row=view.querySelector<HTMLElement>(`[data-diff-index="${index}"]`);row?.classList.add('active-difference');row?.scrollIntoView({block:'nearest'});
    };
    const turnPage=(step:number)=>{
      pageIndex=Math.min(Math.max(0,pageIndex+step),Math.max(0,Math.ceil(visible.length/batchSize)-1));
      activeDifference=locations.findIndex(i=>i>=pageIndex*batchSize&&i<(pageIndex+1)*batchSize);paintPage();
    };
    pageBack.onclick=()=>turnPage(-1);pageForward.onclick=()=>turnPage(1);
    content.querySelectorAll<HTMLButtonElement>('[data-diff-mode]').forEach((button) => button.addEventListener('click', () => {
      mode = button.dataset.diffMode as 'all' | 'changes'; content.querySelectorAll('[data-diff-mode]').forEach((item) => {
       item.classList.toggle('active',item===button);item.setAttribute('aria-pressed',String(item===button));
      }); renderDiff();
    }));
    content.querySelectorAll<HTMLButtonElement>('[data-diff-kind]').forEach((button) => button.addEventListener('click', () => {
      const kind = button.dataset.diffKind as DiffRow['kind'];
      if (enabledKinds.has(kind)) enabledKinds.delete(kind); else enabledKinds.add(kind);
      button.classList.toggle('active', enabledKinds.has(kind));button.setAttribute('aria-pressed',String(enabledKinds.has(kind)));renderDiff();
    }));
    content.querySelector<HTMLInputElement>('#diff-ignore-whitespace')!.addEventListener('change', (event) => {
      const box=event.target as HTMLInputElement,previous=ignoreWhitespace;
      try{ignoreWhitespace=box.checked;const next=buildRows();rows=next;renderDiff();}
      catch(error){ignoreWhitespace=previous;box.checked=previous;showToast(String(error),'error');}
    });
    content.querySelector('#diff-previous')!.addEventListener('click', () => navigateDifference(-1));
    content.querySelector('#diff-next')!.addEventListener('click', () => navigateDifference(1));
    try{rows=buildRows();renderDiff();}
    catch(error){view.textContent=String(error);view.setAttribute('role','status');for(const control of content.querySelectorAll<HTMLButtonElement|HTMLInputElement>('button,input'))control.disabled=true;}
  } catch (error) { if(alive())showToast(error instanceof Error ? error.message : String(error), 'error'); }
}

function activeExcelRowsForExport() {
  const sheet = excelSheets[activeSheetIndex];
  if (!sheet) return [] as string[][];
  return sheet.rows.map((row, rowIndex) => Array.from({ length: sheet.columnCount }, (_value, columnIndex) => {
    const change = excelChanges.get(excelChangeKey(sheet.name, rowIndex + 1, columnIndex + 1));
    return change?.value ?? row[columnIndex]?.value ?? '';
  }));
}

function plainTextForExport() {
  if (currentDocumentKind === 'docx') return wordEditor.innerText.trim();
  if (currentDocumentKind === 'xlsx') return activeExcelRowsForExport().map((row) => row.join('\t')).join('\n');
  if(!markdownDocument)return editor.getValue();
  if(!pageCanvasTab)return preview.innerText.trim()||markdownToPlainText(editor.getValue());
  const root=createExportRoot();
  root.style.cssText='position:fixed;left:-100000px;top:0;width:640px';
  document.body.append(root);
  try{return root.innerText.trim()||markdownToPlainText(editor.getValue());}finally{root.remove();}
}

function markdownCell(value: string) {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, '<br>');
}

function rowsToMarkdownTable(rows: string[][]) {
  if (!rows.length) return '';
  const columns = Math.max(1, ...rows.map((row) => row.length));
  const normalized = rows.map((row) => Array.from({ length: columns }, (_value, index) => markdownCell(row[index] || '')));
  return [`| ${normalized[0].join(' | ')} |`, `| ${Array.from({ length: columns }, () => '---').join(' | ')} |`, ...normalized.slice(1).map((row) => `| ${row.join(' | ')} |`)].join('\n');
}

function documentToMarkdown() {
  if (currentDocumentKind === 'text') return textWithAssets(activeTab(),__STUDIO__);
  if (currentDocumentKind === 'xlsx') return `# ${excelSheets[activeSheetIndex]?.name || currentName}\n\n${rowsToMarkdownTable(activeExcelRowsForExport())}\n`;
  const blocks = [...wordEditor.children].map((element) => {
    const text = (element as HTMLElement).innerText.trim();
    if (!text) return '';
    if (/^H[1-6]$/.test(element.tagName)) return `${'#'.repeat(Number(element.tagName.slice(1)))} ${text}`;
    if (element.tagName === 'UL') return [...element.querySelectorAll(':scope > li')].map((item) => `- ${(item as HTMLElement).innerText.trim()}`).join('\n');
    if (element.tagName === 'OL') return [...element.querySelectorAll(':scope > li')].map((item, index) => `${index + 1}. ${(item as HTMLElement).innerText.trim()}`).join('\n');
    if (element.tagName === 'TABLE') return rowsToMarkdownTable([...element.querySelectorAll('tr')].map((row) => [...row.children].map((cell) => (cell as HTMLElement).innerText.trim())));
    return text;
  }).filter(Boolean);
  return `${blocks.join('\n\n')}\n`;
}

function createExportRoot(preserveExplicitBreaks=false) {
  const root = document.createElement('article');
  root.className = 'document-content';
  if (currentDocumentKind === 'docx') root.append(...[...wordEditor.children].map((child) => child.cloneNode(true)));
  else if (currentDocumentKind === 'xlsx') {
    const table = excelEditor.querySelector('table')?.cloneNode(true) as HTMLTableElement | undefined;
    if (table) {
      table.querySelectorAll('tr').forEach((row) => row.firstElementChild?.remove());
      table.querySelectorAll('[contenteditable]').forEach((cell) => cell.removeAttribute('contenteditable'));
      root.append(table);
    }
  } else if (markdownDocument) root.append(...(studioPagination?.cloneDocumentFlowBlocks(preview)??[...preview.children].map(child=>child.cloneNode(true)))
    .filter(child=>preserveExplicitBreaks||!(child instanceof HTMLElement&&child.classList.contains('studio-page-break'))));
  else {
    const pre = document.createElement('pre'); pre.textContent = editor.getValue(); root.append(pre);
  }
  if(preserveExplicitBreaks&&markdownDocument)normalizeExportPageBreaks(root);
  root.querySelectorAll('.header-anchor, .copy-code, .audio-error').forEach((item) => item.remove());
  staticRichExport(root);
  root.querySelectorAll<HTMLImageElement>('img[data-qy-native-image]').forEach(image=>{const notice=document.createElement('span');notice.textContent='[本地图片无法读取：'+image.alt+']';image.replaceWith(notice);});
  return root;
}

function rtfFromText(value: string) {
  let body = '';
  for (const character of value) {
    if (character === '\\' || character === '{' || character === '}') body += `\\${character}`;
    else if (character === '\n') body += '\\par\n';
    else if (character === '\r') continue;
    else if (character === '\t') body += '\\tab ';
    else {
      for (let index = 0; index < character.length; index += 1) {
        const code = character.charCodeAt(index);
        body += code >= 32 && code <= 126 ? character[index] : `\\u${code > 32767 ? code - 65536 : code}?`;
      }
    }
  }
  return `{\\rtf1\\ansi\\ansicpg936\\deff0{\\fonttbl{\\f0 Microsoft YaHei;}}\\uc1\\f0\\fs22 ${body}}`;
}

function csvFromRows(rows: string[][]) {
  return rows.map((row) => row.map((value) => /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value).join(',')).join('\r\n');
}

async function embedExportMedia(clone:HTMLElement){
  for (const media of clone.querySelectorAll<HTMLElement>('img[src],audio[src],source[src]')) {
    const source = media.getAttribute('src') || '';
    if (!source.startsWith('qingyue-file:') && !source.startsWith('https://qy-media.localhost/') && !source.startsWith('qy-media://localhost/')) continue;
    try {
      const response = await fetch(source);
      if (!response.ok) throw new Error('资源读取失败');
      const blob = await response.blob();
      media.setAttribute('src', await new Promise<string>((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.readAsDataURL(blob); }));
    } catch {
      const notice = document.createElement('span'); notice.textContent='[本地资源无法读取]'; media.replaceWith(notice);
    }
  }
}
function createPagedExportRoot(){
 const root=document.createElement('article');root.className='markdown-body qy-print-pages';
 for(const section of preview.querySelectorAll<HTMLElement>(':scope > .studio-document-sheet')){
  const copy=section.cloneNode(true) as HTMLElement;
  copy.removeAttribute('aria-label');copy.removeAttribute('data-page-label');
  root.append(copy);
 }
 root.querySelectorAll('.header-anchor,.copy-code,.audio-error,.studio-page-break').forEach(el=>el.remove());
 staticRichExport(root);
 return root;
}
async function pagedPdfHtml(root:HTMLElement){
 const g=studioPagination!.geometryForPage(studioPagePreferences);
 const {default:baseStyles}=await import('./styles.css?inline');
 const font=getComputedStyle(preview).fontFamily.replace(/[<>{};]/g,'');
 return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${escapeHtml(currentName)}</title><style>${baseStyles}
 @page{size:${g.widthMm}mm ${g.heightMm}mm;margin:${studioPagePreferences.marginMm}mm}
 :root,body{height:auto;overflow:visible;background:#fff;color:#27314e}body{font-family:${font}}
 .markdown-body.qy-print-pages{width:100%;margin:0;padding:0;color:#27314e;font-size:15px;line-height:1.74}
 .qy-print-pages .studio-document-sheet + .studio-document-sheet{break-before:page}
 .qy-print-pages .studio-document-sheet[data-empty-sheet=true]{min-height:1px}
 .qy-print-pages .studio-document-sheet-body{display:flex;flex-direction:column;width:100%}
 .qy-print-pages .studio-document-sheet-body>*{flex:none;min-width:0}
 .qy-print-pages .studio-document-sheet-body>h1{font-size:30px;font-weight:750;line-height:1.24;margin:0 0 10px;padding:0;border:0;color:#222a49}
 .qy-print-pages h2{font-size:18px;font-weight:680;line-height:1.4;margin:22px 0 9px;padding:0;border:0;color:#222a49}
 .qy-print-pages hr{height:1px;background:var(--border);margin:19px 0 22px}
 .qy-print-pages pre{white-space:pre-wrap;overflow-wrap:anywhere}
 .qy-print-pages table{overflow:visible}
 .qy-print-pages img,.qy-print-pages svg{max-width:100%;height:auto}
 .qy-print-pages .studio-sized-block{max-width:100%;box-sizing:border-box}
 .qy-print-pages .studio-sized-block.mermaid-diagram svg{width:100%}
 .qy-print-pages .studio-sized-block :is(.qy-metric-grid){grid-template-columns:repeat(auto-fit,minmax(min(100%,140px),1fr))}
 .qy-print-pages .studio-document-sheet[data-overflow=true] .studio-document-sheet-body{display:block}
 .qy-print-pages .studio-document-sheet[data-overflow=true] :is(pre,table,.qy-rich-block){overflow:visible;max-height:none}
 .qy-print-pages .studio-document-sheet[data-overflow=true] tr{break-inside:avoid}
 </style></head><body>${root.outerHTML}</body></html>`;
}
async function exportHtmlDocument(paged=false,explicitBreaks=false) {
  const theme = appShell.dataset.theme || 'light';
  const background = theme === 'dark' ? '#20242b' : theme === 'paper' ? '#f7f0df' : theme === 'eye' ? '#f4f8e8' : '#fff';
  const color = theme === 'dark' ? '#e7eaf0' : '#1f2329';
  const clone = paged?createPagedExportRoot():createExportRoot(explicitBreaks);
  await embedExportMedia(clone);
  if(paged)return pagedPdfHtml(clone);
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${escapeHtml(currentName)}</title><style>body{margin:0;background:${background};color:${color};font:15px/1.82 -apple-system,BlinkMacSystemFont,"Segoe UI","Microsoft YaHei",sans-serif}.document{max-width:${getComputedStyle(appShell).getPropertyValue('--reading-width') || '820px'};margin:auto;padding:54px 44px 100px}h1{font-size:30px;border-bottom:1px solid #ddd;padding-bottom:14px}h2{margin-top:40px;font-size:23px}h3{margin-top:30px;font-size:19px}pre{padding:18px;overflow:auto;white-space:pre-wrap;background:rgba(127,127,127,.1);border-radius:8px}code{font-family:Consolas,monospace}blockquote{padding:12px 18px;border-left:4px solid #6594ff;background:rgba(101,148,255,.1)}table{width:100%;border-collapse:collapse}th,td{padding:9px 12px;border:1px solid #dfe1e5}img,svg{max-width:100%;height:auto}.qy-rich-block{margin:20px 0;padding:14px;border:1px solid #94a3b84d;border-radius:10px;break-inside:avoid}.qy-metric-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px}.qy-metric{padding:12px;border:1px solid #94a3b84d;border-radius:8px}.qy-metric-label{display:block;font-size:12px;opacity:.75}.qy-metric-value{display:block;font-size:22px}.qy-calculator-input{display:flex;justify-content:space-between;gap:12px;margin:10px 0}.qy-chart-canvas{width:100%;height:360px;overflow:hidden}.qy-rich-title{margin:0 0 12px}audio{width:min(520px,100%)}@media print{.document{padding:0}}${explicitBreaks?exportPageBreakCss:''}</style></head><body><article class="document">${clone.innerHTML}</article></body></html>`;
}

type ExportFormat = 'pdf' | 'html' | 'docx' | 'md' | 'txt' | 'rtf' | 'csv';
const exportFormatOptions: Array<{ id: ExportFormat; label: string; detail: string; available?: () => boolean }> = [
  { id: 'pdf', label: 'PDF', detail: '便于分享与打印' },
  { id: 'html', label: 'HTML 网页', detail: '保留排版，可在浏览器打开' },
  { id: 'docx', label: 'Word（DOCX）', detail: '正文可继续编辑，图表以图片保留' },
  { id: 'md', label: 'Markdown', detail: __STUDIO__?'另存为 Markdown，仅保留正文引用的图片':'文本、Word、表格均可转换' },
  { id: 'txt', label: '纯文本 TXT', detail: '去除排版后的可读文本' },
  { id: 'rtf', label: '富文本 RTF', detail: '兼容 Word 与写字板' },
  { id: 'csv', label: 'CSV 表格', detail: '导出当前工作表', available: () => currentDocumentKind === 'xlsx' },
];

type DocumentExportResult={status:'exported';name:string}|{status:'cancelled'}|{status:'failed';message:string};
async function exportMarkdown(format:ExportFormat,signal?:AbortSignal):Promise<DocumentExportResult> {
  const fail=(message:string):DocumentExportResult=>{if(!signal)showToast(message,'error');return {status:'failed',message};};
  if(signal?.aborted)return {status:'cancelled'};
  if(__STUDIO__&&(!flushStudioVisualDraft()||!flushStudioPageCanvas()))return fail('请先完成当前编辑，再导出。');
  if (!activeTab()) return fail('请先打开或新建文档');
  const option = exportFormatOptions.find((item) => item.id === format);
  if (option?.available && !option.available()) return fail('当前文件类型不支持该导出格式');
  const exportTab=activeTab()!;
  const sourceSignature=()=>exportTab.kind==='text'?textWithAssets(exportTab):exportTab.kind==='docx'?wordEditor.innerHTML:JSON.stringify([activeSheetIndex,...excelChanges]);
  const source=sourceSignature(),model=exportTab.model,sourcePath=exportTab.path,openedAt=studioAiDocumentEpoch;
  // A native save picker may finish after the user briefly opened another
  // document. Returning to the original tab must not revive the old export.
  const valid=()=>!signal?.aborted&&activeTab()===exportTab&&exportTab.model===model&&exportTab.path===sourcePath&&sourceSignature()===source&&(!__STUDIO__||openedAt===studioAiDocumentEpoch&&!studioVisualController?.editing());
  const pinsPaper=__STUDIO__&&(format==='pdf'||format==='docx');
  const activePagination=()=>exportTab===pageCanvasTab&&studioPagination?pageCanvasController:null;
  const pinnedPager=pinsPaper?activePagination():null;
  const paper=pinnedPager?{...studioPagePreferences}:undefined;
  const paperKey=paper?JSON.stringify(paper):'';
  function assertExportState(){
   if(!valid())throw Error('文档已变化，请重新导出');
   if(pinsPaper&&(pinnedPager!==activePagination()||paper&&paperKey!==JSON.stringify(studioPagePreferences)))throw Error('页面排版已变化，请重新导出');
  }
  try{
    if (markdownDocument) { if (previewStale || renderTimer || currentView === 'edit') renderMarkdown(); await renderMermaidDiagrams(true); if(__TAURI_LITE__)await pendingNativeImages; }
    if(signal?.aborted)return {status:'cancelled'};
    assertExportState();
    const stem = currentName.replace(/\.[^.]+$/, '');
    const destination = await window.qingyue.saveAsDialog(`${stem}.${format}`);
    if(!destination||signal?.aborted)return {status:'cancelled'};
    assertExportState();
    if(tabs.some(tab=>tab.path&&pathKey(tab.path)===pathKey(destination)))throw Error('导出不能覆盖已打开的源文件，请选择不同文件名');
    if(__STUDIO__){
      const extension=extensionOf(destination);
      const matches=format==='md'?isMarkdownName(destination):format==='html'?extension==='.html'||extension==='.htm':extension==='.'+format;
      if(!matches)throw Error('请使用 .'+format+' 扩展名，未写入文件');
    }
    if (format === 'md') await window.qingyue.writeFile({ path: destination, content: documentToMarkdown(), encoding: 'utf8' });
    else if (format === 'txt') {
      const text = plainTextForExport();
      await window.qingyue.writeFile({ path: destination, content: text.endsWith('\n') ? text : `${text}\n`, encoding: 'utf8' });
    } else if (format === 'rtf') await window.qingyue.writeFile({ path: destination, content: rtfFromText(plainTextForExport()), encoding: 'utf8' });
    else if (format === 'csv') await window.qingyue.writeFile({ path: destination, content: `\uFEFF${csvFromRows(activeExcelRowsForExport())}`, encoding: 'utf8' });
    else if (format === 'docx') {
      const exportRoot = createExportRoot(true);
      const blocks = currentDocumentKind === 'text' && !markdownDocument
        ? editor.getValue().split(/\r?\n/).map((text) => ({ type: 'paragraph', runs: [{ text }] }))
        : await serializeWordExportBlocks(exportRoot);
      assertExportState();
      await window.qingyue.writeDocx({ path: destination, blocks, ...(paper?{pageLayout:paper}:{}) });
    } else {
      const paged=format==='pdf'&&!!paper;
      if(paged){
        if(previewStale||renderTimer)renderMarkdown();
        await renderMermaidDiagrams(true);
        assertExportState();
        pinnedPager!.layout(true);
      }
      const html = await exportHtmlDocument(paged,format==='pdf');
      assertExportState();
      if (format === 'pdf') await window.qingyue.exportPdf(paged?{path:destination,html,publication:studioPagination!.publicationForPage(paper!)}:{path:destination,html});
      else await window.qingyue.exportHtml({ path: destination, html });
    }
    const name=destination.split(/[\\/]/).pop()||format;
    if(!signal)showToast(`已导出 ${name}`);
    return {status:'exported',name};
  } catch (error) {
    if(signal?.aborted)return {status:'cancelled'};
    return fail(error instanceof Error?error.message:String(error));
  }
}

async function showStudioPublisher(){
  if(!__STUDIO__||!flushStudioVisualDraft())return;
  const tab=activeTab(),model=tab?.model,openedAt=studioAiDocumentEpoch;
  if(!tab||!model||!markdownDocument||currentDocumentKind!=='text'||tab.largeMode)return showToast('请先打开普通 Markdown 文档');
  try{
    const {mountStudioPublisher,preparePublicationSnapshot}=await import('./studio/publisher');
    if(openedAt!==studioAiDocumentEpoch||activeTab()!==tab||editor.getModel()!==model)return;
    const version=model.getVersionId(),source=model.getValue();
    let alive=true;
    const valid=()=>openedAt===studioAiDocumentEpoch&&alive&&!utilityModal.hidden&&activeTab()===tab&&editor.getModel()===model&&model.getVersionId()===version;
    const content=showStudioWorkspace('专业出版','publish');
    utilityModal.querySelector('.utility-card')?.classList.add('wide','studio-card');
    const cleanup=mountStudioPublisher(content,{
      title:currentName.replace(/\.[^.]+$/,''),registerExit:guard=>activeStudioExit=guard,
      preflight:()=>studioPublicationFindings(source,tab.embeddedAssets,valid),
      locate:line=>{if(!valid()||!leaveStudioWorkspace())return;if(studioVisualEnabled)setStudioVisualMode(false,false);applyView('split');jumpToSourceLine(line);},
      prepare:async()=>{
        if(!valid())throw Error('文档已变化，请重新打开出版中心');
        // Render fresh from source using the shared parser, then remove remote
        // resource URLs before connecting this offscreen publication DOM.
        const fragment=DOMPurify.sanitize(md.render(normalizeEmbeddedAudio(source),{references:embeddedReferences(tab.embeddedAssets)}),{
          RETURN_DOM_FRAGMENT:true,ADD_TAGS:['audio','source','figure','figcaption'],
          ADD_ATTR:['data-local-path','data-qy-line','controls','preload','type','checked','disabled'],
          ALLOWED_URI_REGEXP:/^(?:(?:https?|mailto|data|qingyue-file):|[^a-z]|[a-z+.-]+(?:[^a-z+.-:]|$))/i
        });
        return preparePublicationSnapshot(fragment,async root=>{
          const run=()=>renderMermaidNow(true,root,false);mermaidTask=mermaidTask.then(run,run);await mermaidTask;
        },valid);
      },
      deliver:async(format,output)=>{
        if(!valid())throw Error('文档已变化，请重新打开出版中心');
        const stem=output.settings.title.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/[. ]+$/,'').slice(0,100)||'报告';
        const destination=await window.qingyue.saveAsDialog(stem+'.'+format);
        if(!destination)return false;
        if(!valid())throw Error('文档已变化，取消导出');
        if(!destination.toLowerCase().endsWith('.'+format))throw Error('请使用 .'+format+' 扩展名');
        if(tabs.some(item=>item.path&&pathKey(item.path)===pathKey(destination)))throw Error('出版物不能覆盖已打开的源文档');
        if(format==='docx'){
          const body=output.body.cloneNode(true) as HTMLElement;
          body.querySelectorAll('math').forEach(math=>{const annotation=math.querySelector('annotation');math.replaceWith(document.createTextNode('[公式：'+(annotation?.textContent||math.textContent||'')+']'));});
          const blocks:unknown[]=[];
          // Keep indicator labels and values structured; use snapshots for charts.
          for(const element of [...body.children]){
            if(element.classList.contains('studio-publication-caption')){blocks.push({type:'caption',runs:[{text:element.textContent||''}]});continue;}
            if(element.classList.contains('qy-rich-block')&&!element.querySelector('svg,img')&&element.querySelector('.qy-metric')){
              const title=element.querySelector('.qy-rich-title')?.textContent;
              if(title)blocks.push({type:'paragraph',runs:[{text:title,bold:true}]});
              for(const input of element.querySelectorAll('.qy-calculator-input'))blocks.push({type:'paragraph',runs:[{text:[...input.children].map(e=>e.textContent?.trim()).filter(Boolean).join('：')}]});
              blocks.push({type:'table',rows:[[{runs:[{text:'指标'}]},{runs:[{text:'数值'}]}],...[...element.querySelectorAll('.qy-metric')].map(card=>[{runs:[{text:card.querySelector('.qy-metric-label')?.textContent||''}]},{runs:[{text:card.querySelector('.qy-metric-value')?.textContent||''}]}]) ]});continue;
            }
            const wrap=document.createElement('div');wrap.append(element.cloneNode(true));blocks.push(...await serializeWordExportBlocks(wrap,true));
          }
          let imageChars=0;for(const block of blocks as Array<{type?:string;data?:string}>){if(block.type==='image')imageChars+=block.data?.length||0;}if(imageChars>40*1024*1024)throw Error('Word 图片总量超限，请分拆文档');
          if(!valid())throw Error('文档已变化，取消导出');
          await window.qingyue.writeDocx({path:destination,blocks,publication:output.settings});
        }else if(format==='pdf')await window.qingyue.exportPdf({path:destination,html:output.html,publication:output.settings});
        else await window.qingyue.exportHtml({path:destination,html:output.html});
        showToast('已导出 '+destination.split(/[\\/]/).pop());return true;
      }
    });
    activeUtilityCleanup=()=>{alive=false;cleanup();};
  }catch(error){showToast(String(error),'error');}
}

function showExportMenu() {
  const content = showUtility('导出文档');
  content.innerHTML = '<p>按当前内容选择格式。PDF / HTML / Word 保留排版，Markdown / TXT / RTF 便于继续编辑；Excel 还可导出当前工作表为 CSV。</p><div class="export-grid" id="export-grid"></div>';
  const grid = content.querySelector<HTMLElement>('#export-grid')!;
  if(pageCanvasTab)content.querySelector('p')!.textContent='PDF 使用当前纸张和分页；普通长表按行续页，不可拆分的超长内容另标。Word 保留手动分页符；Markdown 等格式导出同一份正文。';
  if (__LITE__) content.querySelector('p')!.textContent = '轻量版支持 PDF、HTML、Markdown、TXT、RTF。文件在本地生成，无需联网。';
  exportFormatOptions.forEach((format) => {
    if (__LITE__ && ['docx', 'csv'].includes(format.id)) return;
    const button = document.createElement('button'); button.className = 'export-choice';
    button.innerHTML = `<i class="codicon codicon-export"></i><strong>${format.label}</strong><span>${format.detail}</span>`;
    button.disabled = Boolean(format.available && !format.available());
    button.addEventListener('click', () => { utilityModal.hidden = true; exportMarkdown(format.id); }); grid.append(button);
  });
}

async function loadProject(root: string) {
  const generation=++projectLoadGeneration;projectTreeLoaded=false;
  projectRoot = root;
  setProjectOpen(true);
  if (startupSettings.rememberFolder) localStorage.setItem('qingyue-project-root', root);
  document.querySelector<HTMLElement>('#project-name')!.textContent = root.split(/[\\/]/).pop() || root;
  fileTree.innerHTML = '<div class="utility-empty">正在读取文件夹…</div>';
  const tree = await window.qingyue.loadTree(root);
  if(generation!==projectLoadGeneration||root!==projectRoot)return;
  projectTreeLoaded=true;
  fileTree.innerHTML = '';
  tree.items.forEach((item) => {
    const row = document.createElement('button'); row.className = `tree-item ${item.type}`; row.style.paddingLeft = `${8 + item.depth * 13}px`;
    row.innerHTML = `<i class="codicon ${item.type === 'directory' ? 'codicon-folder-opened' : 'codicon-file'}"></i><span>${escapeHtml(item.name)}</span>`; row.title = item.path;
    if (item.type === 'file') row.addEventListener('click', () => openFile(item.path));
    fileTree.append(row);
  });
  if (tree.truncated) showToast('文件夹较大，文件树仅显示前 5000 项');
  scheduleSessionSave();
}

function setProjectOpen(open: boolean) {
  if(__STUDIO__&&open&&outlinePanel.classList.contains('open'))setOutlineOpen(false);
  projectPanel.classList.toggle('open', open);
  workspaceElement.classList.toggle('project-open', open);
  projectPanel.setAttribute('aria-hidden', String(!open));
  const nav=document.querySelector<HTMLButtonElement>('#project-button')!;
  nav.classList.toggle('active', open);if(__STUDIO__)nav.setAttribute('aria-expanded',String(open));
  localStorage.setItem('qingyue-project-open', String(open));
  renderOutlineWidth();
  scheduleSessionSave();
}

async function chooseProject() {
  const root = await window.qingyue.openFolderDialog();
  if (root) await loadProject(root);
}

let projectSearchGeneration=0;
async function searchProject() {
  if (!projectRoot) return chooseProject();
  const query=document.querySelector<HTMLInputElement>('#project-query')!.value;
  if(!query)return;
  if(query.length>512)return showToast('搜索词最多 512 字符','error');
  const root=projectRoot,matchCase=document.querySelector<HTMLInputElement>('#project-case')!.checked,generation=++projectSearchGeneration;
  projectResults.innerHTML='<div class="utility-empty">正在搜索…</div>';
  try{
    const results=await window.qingyue.searchFolder({root,query,matchCase});
    if(generation!==projectSearchGeneration||root!==projectRoot)return;
    projectResults.replaceChildren();
    const status=document.createElement('div');status.className='project-search-summary';
    status.textContent=results.length?(results.length>=500?'显示前 500 条匹配':'找到 '+results.length+' 条匹配'):'没有找到匹配内容';
    projectResults.append(status);
    results.forEach(result=>{
      const row=document.createElement('button');row.className='search-result';
      const location=result.matchKind==='filename'?'文件名匹配':result.officeKind==='xlsx'?(result.sheetName||'工作表')+' · '+(result.row||1)+' 行':result.line?'第 '+result.line+' 行 · 第 '+result.column+' 列':'文件名';
      const filename=document.createElement('strong');appendHighlightedText(filename,result.relative,query,matchCase);
      const loc=document.createElement('small');loc.textContent=location;
      const snippet=document.createElement('span');appendHighlightedText(snippet,result.preview,query,matchCase);
      row.append(filename,loc,snippet);
      row.addEventListener('click',async()=>{
        await openFile(result.path);
        if(currentPath?.toLowerCase()!==result.path.toLowerCase())return;
        if(result.matchKind==='filename')return;
        if(result.officeKind==='xlsx'){
          const sheetIndex=excelSheets.findIndex(sheet=>sheet.name===result.sheetName);
          if(sheetIndex>=0){activeSheetIndex=sheetIndex;populateSheetTabs();renderSheet(sheetIndex);}
          openDocumentFind(query,undefined,1,matchCase);
          const cell=excelEditor.querySelector<HTMLElement>('td[data-row="'+Number(result.row)+'"][data-column="'+Number(result.cellColumn)+'"]');
          const at=renderedFindMatches.findIndex(hit=>cell?.contains(hit.range.startContainer));
          if(at>=0){findIndex=at;paintFind();revealFind();}else cell?.scrollIntoView({block:'center',inline:'center'});
        }else if(result.officeKind==='docx'){
          openDocumentFind(query,undefined,1,matchCase);
        }else if(result.line){
          if(currentView==='split'){editor.focus();findScope='source';}
          openDocumentFind(query,result.line,result.column,matchCase);
          if(!findLength()&&currentView==='preview'){
            applyView('split');findScope='source';refreshDocumentFind(true,true,result.line,result.column);
            if(findLength())showToast('匹配位于 Markdown 源码，已在分栏中定位');
          }
        }
      });
      projectResults.append(row);
    });
  }catch(error){
    if(generation===projectSearchGeneration&&root===projectRoot){projectResults.textContent='搜索失败：'+String(error);showToast('文件夹搜索失败','error');}
  }
}

async function replaceProject() {
  if (!projectRoot) return chooseProject();
  const search = document.querySelector<HTMLInputElement>('#project-query')!.value;
  const replacement = document.querySelector<HTMLInputElement>('#project-replacement')!.value;
  if (!search) return showToast('请先输入查找内容');
  if(__STUDIO__&&!flushStudioVisualDraft())return;
  const root=projectRoot,prefix=pathKey(root).replace(/\/+$/,'')+'/';
  if(tabs.some(tab=>tab.path&&pathKey(tab.path).startsWith(prefix)&&(tab.dirty||savingTabs.has(tab.id))))return showToast('项目内存在未保存或正在保存的文档，请先保存后再批量替换','error');
  if(!window.confirm('将在整个文件夹中执行文本替换，并为每个修改文件备份原始字节。创作场景和冲突文件会跳过。确定继续吗？'))return;
  try{
    const result=await window.qingyue.replaceFolder({root,search,replacement,matchCase:document.querySelector<HTMLInputElement>('#project-case')!.checked});
    showToast('已修改 '+result.changed.length+' 个文件，跳过 '+(result.skipped?.length||0)+' 个'+(result.backupRoot?'；原始备份位于 .qingyue-backup':''));
    if(result.skipped?.length){
      const panel=showUtility('批量替换结果'),summary=document.createElement('p');
      summary.textContent='已修改 '+result.changed.length+' 个文件，以下 '+result.skipped.length+' 个文件未修改：';panel.append(summary);
      for(const item of result.skipped.slice(0,200)){const row=document.createElement('p');row.textContent=item.path+' · '+item.reason;panel.append(row);}
      if(result.skipped.length>200){const note=document.createElement('p');note.textContent='仅显示前 200 项。';panel.append(note);}
    }
    if(projectRoot===root)await searchProject();
    void checkActiveDisk(true);
  }catch(error){showToast(String(error),'error');}
}

function applyAppearance() {
  const preference = localStorage.getItem('qingyue-theme') || 'system';
  const theme = preference === 'system' ? (systemThemeQuery.matches ? 'dark' : 'light') : preference;
  const fontSize = Number(localStorage.getItem('qingyue-font-size')) || 15;
  const lineWidth = Number(localStorage.getItem('qingyue-line-width')) || 820;
  appShell.dataset.theme = theme;
  appShell.dataset.themePreference = preference;
  document.documentElement.style.colorScheme = theme === 'dark' ? 'dark' : 'light';
  appShell.style.setProperty('--reading-font-size', `${fontSize}px`);
  appShell.style.setProperty('--reading-width', `${lineWidth}px`);
  monaco.editor.setTheme(theme === 'dark' ? 'qingyue-dark' : theme === 'eye' ? 'qingyue-eye' : theme === 'paper' ? 'qingyue-paper' : 'qingyue-light');
  const themeSelect = document.querySelector<HTMLSelectElement>('#theme-select'); if (themeSelect) themeSelect.value = preference;
  const fontRange = document.querySelector<HTMLInputElement>('#font-size-range'); if (fontRange) fontRange.value = String(fontSize);
  const widthRange = document.querySelector<HTMLInputElement>('#line-width-range'); if (widthRange) widthRange.value = String(lineWidth);
  document.querySelector('#font-size-value')!.textContent = `${fontSize}px`;
  document.querySelector('#line-width-value')!.textContent = `${lineWidth}px`;
  if (markdownDocument) renderMarkdown();
}

systemThemeQuery.addEventListener('change', () => { if ((localStorage.getItem('qingyue-theme') || 'system') === 'system') applyAppearance(); });

type SavedSession = {
  fileGrantRecoveryWarning?:number;
  activeTabId?: string;
  projectRoot?: string;
  projectOpen?: boolean;
  outlineOpen?: boolean;
  outlineWidth?: number;
  outlineScrollTop?: number;
  projectScrollTop?: number;
  editorRatio?: number;
  tabs?: Array<Record<string, unknown>>;
};

function restoreWorkspaceState(session: SavedSession | null) {
  if (Number.isFinite(session?.outlineWidth)) setOutlineWidth(Number(session!.outlineWidth), false);
  else renderOutlineWidth();
  if (Number.isFinite(session?.editorRatio)) setEditorRatio(Number(session!.editorRatio), false);
  else setEditorRatio(editorRatio, false);
  setOutlineOpen(Boolean(session?.outlineOpen && markdownDocument && tabs.length));
  requestAnimationFrame(() => requestAnimationFrame(() => {
    outlinePanel.scrollTop = Math.max(0, Number(session?.outlineScrollTop) || 0);
    fileTree.scrollTop = Math.max(0, Number(session?.projectScrollTop) || 0);
  }));
}

function showEmptyWorkspace() {
  if(__STUDIO__){disposeStudioVisual();studioVisualEnabled=false;syncStudioVisualMode();setStudioHome(true);}
  closeDocumentFind();
  editor.setModel(null);
  activeTabId = ''; currentPath = null; currentName = ''; dirty = false;
  appShell.dataset.empty = 'true';
  filenameEl.textContent = '未打开文档';
  disposeRichBlocks(preview);
  preview.innerHTML = ''; outlineList.innerHTML = '';
  documentStats.textContent = ''; cursorStatus.textContent = '';
  revealButton.hidden = true; dirtyDot.classList.remove('visible');
  savedState.textContent = '就绪';
  document.title = __STUDIO__?'轻阅studio':__LITE__ ? '轻阅 Lite' : '轻阅';
  renderTabs(); setOutlineOpen(false);renderDiskConflict();
}

async function restoreSavedTabs(session: SavedSession | null, yieldBetween=false) {
  let processed=0;
  for (const saved of session?.tabs || []) {
    if(yieldBetween&&processed++%3===0){renderTabs();await yieldForDocumentPaint();}
    if (saved.path && tabs.some((tab) => tab.path?.toLowerCase() === String(saved.path).toLowerCase())) continue;
    if (tabs.some((tab) => tab.id === saved.id)) continue;
    try {
      if (saved.kind === 'text') {
        let content = typeof saved.content === 'string' ? saved.content : '';
        let encoding = String(saved.encoding || 'utf8');
        let largeMode = Boolean(saved.largeMode);
        let diskVersion=diskVersionOf(saved.diskVersion);
        if (saved.path && typeof saved.content !== 'string') {
          const file = largeMode ? await window.qingyue.readLargeFile(String(saved.path)) : await window.qingyue.readFile(String(saved.path));
          content = file.content; encoding = file.encoding; largeMode = Boolean(file.largeMode);diskVersion=diskVersionOf(file);
        }
        if((saved.path&&tabs.some(tab=>tab.path?.toLowerCase()===String(saved.path).toLowerCase()))||tabs.some(tab=>tab.id===saved.id))continue;
        if (saved.assetRecoveryWarning) showToast('恢复图片缓存缺失，已保留正文，请从原文档检查图片', 'error');
        const tab = createTextTab(String(saved.name || '恢复文档.md'), saved.path ? String(saved.path) : null, content, encoding, largeMode, Boolean(saved.dirty), String(saved.id || newTabId()), false,diskVersion);
        tab.view = ['edit', 'split', 'preview'].includes(String(saved.view)) ? saved.view as ViewMode : tab.view;
        if(__STUDIO__&&!largeMode&&isMarkdownName(tab.name)&&(saved.studioAuthoring==='flow'||saved.studioAuthoring==='page'))authoringByTab.set(tab,saved.studioAuthoring);
        tab.previewScrollTop = Number(saved.previewScrollTop) || 0;
        tab.cursorLine = Number(saved.cursorLine) || 1; tab.cursorColumn = Number(saved.cursorColumn) || 1;
        tab.bookmarks = Array.isArray(saved.bookmarks) ? saved.bookmarks.map(Number) : [];
        tab.annotations = Array.isArray(saved.annotations) ? saved.annotations as Annotation[] : [];
      } else if (!__LITE__ && saved.path && (saved.kind === 'docx' || saved.kind === 'xlsx')) {
        const common = { id: String(saved.id || newTabId()), path: String(saved.path), name: String(saved.name), encoding: 'office', dirty: Boolean(saved.dirty), largeMode: false, activeSheetIndex: Number(saved.activeSheetIndex) || 0, officeCopyRequired: saved.officeCopyRequired !== false, view: 'edit' as ViewMode, previewScrollTop: Number(saved.previewScrollTop) || 0, cursorLine: 1, cursorColumn: 1, bookmarks: [], annotations: [] };
        if (saved.kind === 'docx') {
          const file = await window.qingyue.readDocx(String(saved.path));
          if(tabs.some(tab=>tab.id===saved.id||tab.path?.toLowerCase()===String(saved.path).toLowerCase()))continue;
          tabs.push({...common,kind:'docx',diskVersion:diskVersionOf(saved.dirty?saved.diskVersion:file),docxHtml:DOMPurify.sanitize(typeof saved.docxHtml==='string'?saved.docxHtml:file.html)});
        } else {
          const file = await window.qingyue.readXlsx(String(saved.path));
          if(tabs.some(tab=>tab.id===saved.id||tab.path?.toLowerCase()===String(saved.path).toLowerCase()))continue;
          const changes = Array.isArray(saved.excelChanges) ? saved.excelChanges as ExcelChange[] : [];
          tabs.push({...common,kind:'xlsx',diskVersion:diskVersionOf(saved.dirty?saved.diskVersion:file),sheets:file.sheets,excelChanges:new Map(changes.map(change=>[excelChangeKey(change.sheetName,change.row,change.column),change]))});
        }
      }
    } catch { /* One missing file must not stop other restored tabs or explicit opens. */ }
  }
}

async function openExternalFiles(paths: string[]) {
  for (const filePath of [...new Set(paths)]) {
    await openFile(filePath);
    // An explicitly opened Markdown always wins over the restored tab's old view.
    if(currentPath?.toLowerCase()===filePath.toLowerCase()&&markdownDocument){
      const tab=activeTab();
      if(__STUDIO__&&tab){authoringByTab.delete(tab);if(studioVisualEnabled)setStudioVisualMode(false,false);}
      applyView(startupSettings.defaultView);
    }
  }
}

function clearProject() {
  projectLoadGeneration++;projectTreeLoaded=false;
  projectRoot = null;
  localStorage.removeItem('qingyue-project-root');
  localStorage.removeItem('qingyue-project-open');
  fileTree.innerHTML = ''; projectResults.innerHTML = '';
  document.querySelector('#project-name')!.textContent = '文件夹';
  setProjectOpen(false); scheduleSessionSave();
}

async function restorePreviousSession() {
  closeSettings();
  const session = await window.qingyue.loadArchivedSession() as SavedSession | null;
  if (!session?.tabs?.length) return showToast('没有可恢复的上次标签');
  restoringSession = true;
  try {
    captureActiveTab();
    await restoreSavedTabs(session);
    const selected = tabs.find((tab) => tab.id === session.activeTabId) || tabs[tabs.length - 1];
    if (selected) activateTab(selected.id);
    if (startupSettings.rememberFolder && session.projectRoot) {
      try { await loadProject(session.projectRoot); setProjectOpen(session.projectOpen !== false); }
      catch { clearProject(); }
    }
    restoreWorkspaceState(session);
    renderTabs();
  } finally { restoringSession = false; scheduleSessionSave(); }
}

function yieldForDocumentPaint():Promise<void>{
 return new Promise(resolve=>{
  let done=false;
  const finish=()=>{if(!done){done=true;clearTimeout(timer);resolve();}};
  const timer=window.setTimeout(finish,50);
  requestAnimationFrame(()=>window.setTimeout(finish,0));
 });
}
async function restoreSession(initialPaths:string[]){
 restoringSession=true;
 const initialModel=editor.getModel();editor.setModel(null);initialModel?.dispose();
 try{
  const session=await window.qingyue.loadSession() as SavedSession|null;
  if(session?.fileGrantRecoveryWarning)showToast('部分旧文件需要重新选择授权；原会话已归档，文本草稿仍保留。','error');
  const restoringPreviousState=startupSettings.startupMode==='restore';
  const saved=restoringPreviousState?(session?.tabs||[]):[];
  const wanted=new Set(initialPaths.map(path=>path.toLowerCase()));
  // Preserve dirty recovery for the requested file, while not reading unrelated tabs first.
  const priority=initialPaths.length?saved.filter(t=>typeof t.path==='string'&&wanted.has(t.path.toLowerCase())):saved.filter(t=>t.id===session?.activeTabId).slice(0,1);
  if(!initialPaths.length&&!priority.length&&saved.length)priority.push(saved[0]);
  if(priority.length)await restoreSavedTabs({...session,tabs:priority});
  if(initialPaths.length)await openExternalFiles(initialPaths);
  else if(tabs.length)activateTab(tabs.find(t=>t.id===session?.activeTabId)?.id||tabs[0].id);
  if(!tabs.length){if(!initialPaths.length&&startupSettings.startupMode==='blank')newFile();else showEmptyWorkspace();}
  await yieldForDocumentPaint();
  appShell.dataset.firstDocumentReady=activeTab()?'true':'false';
  if(__TAURI_LITE__)void window.qingyueNative?.reportFirstDocument(Boolean(activeTab())).catch(console.error);
  if(!restoringPreviousState)await window.qingyue.archiveSession();
  else{
   const remaining=saved.filter(t=>!priority.includes(t));
   if(remaining.length)await restoreSavedTabs({...session,tabs:remaining},true);
   if(!activeTab()&&tabs.length)activateTab(tabs.find(t=>t.id===session?.activeTabId)?.id||tabs[0].id);
   const order=new Map(saved.map((t,i)=>[String(t.id),i]));
   tabs.sort((x,y)=>(order.get(x.id)??Number.MAX_SAFE_INTEGER)-(order.get(y.id)??Number.MAX_SAFE_INTEGER));
   renderTabs();
  }
  if(startupSettings.rememberFolder&&!projectRoot){
   const root=localStorage.getItem('qingyue-project-root')||session?.projectRoot;
   if(root){
    const rememberedOpen=localStorage.getItem('qingyue-project-open');
    const shouldOpen=restoringPreviousState&&typeof session?.projectOpen==='boolean'?session.projectOpen:rememberedOpen!=='false';
    if(shouldOpen){try{await loadProject(root);}catch{clearProject();}}
    else{projectRoot=root;projectTreeLoaded=false;document.querySelector<HTMLElement>('#project-name')!.textContent=root.split(/[\\/]/).pop()||root;setProjectOpen(false);}
   }
  }
  if(restoringPreviousState)restoreWorkspaceState(session);
  else{setOutlineOpen(false);renderOutlineWidth();setEditorRatio(editorRatio,false);}
 }catch(error){
  if(!tabs.length)showEmptyWorkspace();
  showToast('启动恢复失败，可从“历史”或“恢复上次标签”重试','error');
  if(initialPaths.length)await openExternalFiles(initialPaths);
 }finally{restoringSession=false;scheduleSessionSave();}
}

document.querySelector('#save-startup-settings')!.addEventListener('click', () => {
  startupSettings = {
    defaultView: document.querySelector<HTMLSelectElement>('#default-view-select')!.value as ViewMode,
    startupMode: document.querySelector<HTMLSelectElement>('#startup-mode-select')!.value as StartupSettings['startupMode'],
    rememberFolder: document.querySelector<HTMLInputElement>('#remember-folder-check')!.checked,
  };
  localStorage.setItem('qingyue-startup-settings', JSON.stringify(startupSettings));
  if (startupSettings.rememberFolder && projectRoot) localStorage.setItem('qingyue-project-root', projectRoot);
  else localStorage.removeItem('qingyue-project-root');
  showToast('设置已保存，下次打开文件和启动时生效');
});
document.querySelector('#clear-project')!.addEventListener('click', clearProject);
document.querySelector('#restore-previous-session')!.addEventListener('click', () => void restorePreviousSession());

editor.onDidChangeModelContent(event => {

  if (!loadingContent) {
    // Monaco tracks the ranges through edits and undo. Persist their updated source lines.
    const tab=activeTab(),marks=annotationDecorations;
    if(__STUDIO__&&tab&&tab.model&&tab.model===editor.getModel()){
      const version=tab.model.getAlternativeVersionId(),history=markerHistoryFor(tab.model);
      if(event.isUndoing&&studioAiRecentAnchor?.model===tab.model&&studioAiRecentAnchor.committedAlt===history?.version){studioAiRecentAnchor.tracking.clear();studioAiRecentAnchor=null;}
      if(event.isUndoing&&studioAiUndoPin?.model===tab.model&&studioAiUndoPin.before===version&&studioAiUndoPin.after===history?.version){
        const undo=studioAiUndoPin;studioAiUndoPin=null;
        if(undo.result===studioAiPinnedElement){clearStudioAiPin();pinStudioAiLine(undo.oldLine);}
      }
      const compatible=tab===markerDecorationTab&&marks?.length===tab.bookmarks.length+tab.annotations.length;
      const remapped=history?.onChange(version,event.isUndoing,event.isRedoing,history.version??version,tab,i=>compatible?marks?.getRange(i)?.startLineNumber:undefined);
      if(remapped){tab.bookmarks.sort((a,b)=>a-b);renderDocumentMarkers();}
    }
    setDirty(true);
  }
  scheduleRender();
  updateStats();
  if(!loadingContent)scheduleDocumentFind();
});

if(__STUDIO__)editor.onMouseDown(event=>{
 const target=event.target;
 if(!studioVisualEnabled&&target.position&&[monaco.editor.MouseTargetType.CONTENT_TEXT,monaco.editor.MouseTargetType.CONTENT_EMPTY].includes(target.type))
  pinStudioAiLine(target.position.lineNumber,true);
});
editor.onDidChangeCursorPosition(({ position,source,reason }) => {
 if(__STUDIO__&&!loadingContent&&!studioVisualEnabled&&editor.hasTextFocus()&&reason!==monaco.editor.CursorChangeReason.Undo&&reason!==monaco.editor.CursorChangeReason.Redo&&['keyboard','mouse'].includes(source))pinStudioAiLine(position.lineNumber,true);
  cursorStatus.textContent = `第 ${position.lineNumber} 行，第 ${position.column} 列`;
  scheduleSessionSave();
});

editor.onDidScrollChange((event) => {
  if (currentView !== 'split' || !event.scrollTopChanged) return;
  const editorScrollable = Math.max(1, editor.getScrollHeight() - editor.getLayoutInfo().height);
  const previewScrollable = Math.max(1, previewScroll.scrollHeight - previewScroll.clientHeight);
  previewScroll.scrollTop = (event.scrollTop / editorScrollable) * previewScrollable;
});

preview.addEventListener('click', (event) => {
  const target = event.target as HTMLElement;
  if (target instanceof HTMLImageElement && target.src && !target.closest('a')) {
    const root = showUtility(target.alt || '图片预览');
    const image=document.createElement('img');image.src=target.src;image.alt=target.alt;image.style.cssText='display:block;max-width:100%;max-height:65vh;object-fit:contain;margin:auto';
    const zoom=document.createElement('input');zoom.type='range';zoom.min='50';zoom.max='250';zoom.value='100';zoom.setAttribute('aria-label','图片缩放');
    const host=document.createElement('div');host.style.cssText='overflow:auto;max-height:70vh';host.append(image);
    zoom.addEventListener('input',()=>{image.style.maxWidth='none';image.style.maxHeight='none';image.style.width=(Number(zoom.value)/100*Math.min(target.naturalWidth,host.clientWidth||target.naturalWidth))+'px';});
    root.append(zoom,host);
    return;
  }
  const anchor = target.closest<HTMLAnchorElement>('a');
  if (!anchor) return;
  const localPath = anchor.dataset.localPath;
  if (localPath) {
    event.preventDefault();
    if(window.qingyue.openLinkedFile&&currentPath){void window.qingyue.openLinkedFile({documentPath:currentPath,path:localPath}).then(selected=>{if(selected)void openFile(selected);}).catch(error=>showToast(String(error),'error'));}
    else void openFile(localPath);
  } else if (/^(https?:\/\/|mailto:)/i.test(anchor.href)) {
    event.preventDefault();
    void window.qingyue.openExternal(anchor.href).catch(error=>showToast(String(error),'error'));
  }
});

// A delayed tab restore must not override a deliberate reading action.
for(const eventName of ['wheel','pointerdown','touchstart'])previewScroll.addEventListener(eventName,()=>{previewScrollIntent++;},{passive:true});
window.addEventListener('keydown',event=>{
  if(event.isComposing||event.ctrlKey||event.metaKey||event.altKey)return;
  const target=event.target;
  if(target instanceof HTMLElement&&target.closest('input,textarea,select,[contenteditable=true]'))return;
  if(['PageDown','PageUp','Home','End','ArrowDown','ArrowUp',' '].includes(event.key))previewScrollIntent++;
},true);
previewScroll.addEventListener('scroll', updateActiveOutlineItem, { passive: true });
previewScroll.addEventListener('scroll', () => {
  const maximum = Math.max(1, previewScroll.scrollHeight - previewScroll.clientHeight);
  const percent = Math.min(100, Math.max(0, (previewScroll.scrollTop / maximum) * 100));
  readingProgressBar.style.width = `${percent}%`;
  const tab = activeTab(); if (tab) tab.previewScrollTop = previewScroll.scrollTop;
  scheduleSessionSave();
}, { passive: true });
outlinePanel.addEventListener('scroll', scheduleSessionSave, { passive: true });
fileTree.addEventListener('scroll', scheduleSessionSave, { passive: true });
previewScroll.addEventListener('wheel', (event) => {
  if (!event.ctrlKey || currentDocumentKind !== 'text' || currentView !== 'preview') return;
  event.preventDefault();
  setActiveZoom(event.deltaY < 0 ? .1 : -.1);
}, { passive: false });

wordEditor.addEventListener('input', () => { if (currentDocumentKind === 'docx') { setDirty(true); updateStats(); scheduleDocumentFind(); } });
excelEditor.addEventListener('input', (event) => {
  const cell = (event.target as HTMLElement).closest<HTMLTableCellElement>('td[data-row][data-column]');
  const sheet = excelSheets[activeSheetIndex];
  if (!cell || !sheet) return;
  const row = Number(cell.dataset.row);
  const column = Number(cell.dataset.column);
  const key = excelChangeKey(sheet.name, row, column);
  const value = cell.innerText.replace(/\r?\n/g, ' ');
  if (value === cell.dataset.original) excelChanges.delete(key);
  else excelChanges.set(key, { sheetName: sheet.name, row, column, value, original: cell.dataset.original || '' });
  setDirty(excelChanges.size > 0);
  updateStats();scheduleDocumentFind();
});

officeScroll.addEventListener('scroll', () => {
  if (currentDocumentKind !== 'docx') return;
  const maximum = Math.max(1, officeScroll.scrollHeight - officeScroll.clientHeight);
  readingProgressBar.style.width = `${Math.min(100, Math.max(0, officeScroll.scrollTop / maximum * 100))}%`;
  const tab = activeTab(); if (tab) tab.previewScrollTop = officeScroll.scrollTop;
  scheduleSessionSave();
}, { passive: true });
officeScroll.addEventListener('wheel', (event) => {
  if (!event.ctrlKey || currentDocumentKind !== 'docx') return;
  event.preventDefault(); setOfficeZoom(officeZoom + (event.deltaY < 0 ? .1 : -.1));
}, { passive: false });

document.querySelector('#zoom-out')!.addEventListener('click', () => setActiveZoom(-.1));
document.querySelector('#zoom-in')!.addEventListener('click', () => setActiveZoom(.1));

document.querySelector('#empty-new')!.addEventListener('click',()=>{if(__STUDIO__)startStudioDocument();else newFile();});
document.querySelector('#empty-open')!.addEventListener('click', () => openFile());
document.querySelector('#empty-recover')!.addEventListener('click', () => void restorePreviousSession());
document.querySelector('#new-tab')!.addEventListener('click',()=>{if(__STUDIO__)startStudioDocument();else newFile();});
document.querySelector('#open-button')!.addEventListener('click', () => openFile());
document.querySelector('#save-button')!.addEventListener('click', () => saveCurrent());
formatButton?.addEventListener('click', formatDocument);
document.querySelector('#validate-button')?.addEventListener('click', () => validateCurrent());
document.querySelector('#diff-button')?.addEventListener('click', compareCurrent);
document.querySelector('#export-button')!.addEventListener('click', showExportMenu);
document.querySelector('#insert-button')!.addEventListener('click', () => void insertAttachment());
document.querySelector('#assets-button')?.addEventListener('click',showEmbeddedAssets);
document.querySelector('#creative-button')?.addEventListener('click', showCreativeMenu);
if (__STUDIO__) {mountStudioMarkdownToolbar();mountStudioShellActions();
  document.querySelector('#studio-visual-button')?.addEventListener('click',()=>setStudioVisualMode(!studioVisualEnabled));
  bindStudioPageSettings();
  document.querySelector('#studio-page-mode')?.addEventListener('click',()=>void openStudioPageCanvas());
  document.querySelector('#studio-flow-mode')?.addEventListener('click',()=>{if(flushStudioPageCanvas())closeStudioPageCanvas();});
  document.querySelector('#studio-visual-add-heading')?.addEventListener('click',()=>void appendStudioVisualText('## 新章节'));
  document.querySelector('#studio-visual-add-paragraph')?.addEventListener('click',()=>void appendStudioVisualText('新段落'));
  document.querySelector('#studio-visual-undo')?.addEventListener('click',()=>changeStudioDocumentHistory());
  document.querySelector('#studio-visual-redo')?.addEventListener('click',()=>changeStudioDocumentHistory(true));
  document.addEventListener('click',event=>{if(studioWorkspaceActive()&&event.target instanceof Element&&!utilityModal.contains(event.target)&&!event.target.closest('.studio-canvas-draft,#studio-panel-presentation')&&event.target.closest('.topbar,.studio-rail,.studio-document-rail,.tab-strip,.viewbar,.workspace')&&event.target.closest('button,a,.studio-visual-editable,.qy-rich-block')&&!leaveStudioWorkspace()){event.preventDefault();event.stopImmediatePropagation();}},true);
  document.addEventListener('click',event=>{if(studioVisualController?.editing()&&!studioVisualController.contains(event.target as Node)&&!(event.target instanceof Element&&event.target.closest('.studio-visual-editable,[data-studio-inline-format]'))&&!flushStudioVisualDraft()){event.preventDefault();event.stopImmediatePropagation();}},true);
}
document.querySelector('#help-button')!.addEventListener('click', showHelp);
document.querySelector<HTMLButtonElement>('#settings-button')!.addEventListener('click',event=>{
  const nav=document.querySelector<HTMLElement>('[data-studio-nav="settings"]');
  void showSettings('general',event.isTrusted?event.currentTarget as HTMLElement:nav??undefined);
});
document.querySelector('#settings-general-tab')?.addEventListener('click',()=>setSettingsPage('general'));
document.querySelector('#settings-ai-tab')?.addEventListener('click',()=>setSettingsPage('ai'));
document.querySelector('#import-legacy-button')?.addEventListener('click',async()=>{try{if(!window.confirm('选择旧 QingYueLite-Data 文件夹。只复制恢复和历史数据到新目录，不修改旧版本；新版本恢复目录必须为空。继续？'))return;if(await window.qingyueNative?.importLegacy()){showToast('导入成功，正在恢复旧版标签。');await restorePreviousSession();}}catch(e){showToast(String(e),'error');}});
document.querySelector('#cleanup-associations-button')?.addEventListener('click',async()=>{
 const button=document.querySelector<HTMLButtonElement>('#cleanup-associations-button')!;
 button.disabled=true;
 try{
  const result=await window.qingyueNative!.cleanupAssociations();
  await showSettings();showToast(result.removed?'已清理 '+result.removed+' 项失效关联，保留有效版本与文档数据':'未发现可安全清理的失效关联');
 }catch(error){showToast('清理关联失败：'+String(error),'error');}finally{button.disabled=false;}
});
document.querySelector('#shortcut-settings-button')!.addEventListener('click', showShortcutManager);
document.querySelectorAll<HTMLButtonElement>('.view-tab[data-mode]').forEach((button) => button.addEventListener('click', () => {if(__STUDIO__&&studioVisualEnabled){if(!flushStudioVisualDraft())return;setStudioVisualMode(false,false);}applyView(button.dataset.mode as ViewMode);}));
document.querySelector('#outline-button')!.addEventListener('click', () => setOutlineOpen(!outlinePanel.classList.contains('open')));
document.querySelector('#outline-close')!.addEventListener('click', () => setOutlineOpen(false));
document.querySelector('#project-button')!.addEventListener('click',()=>{
 const opening=!projectPanel.classList.contains('open');setProjectOpen(opening);
 if(opening&&projectRoot&&!projectTreeLoaded)void loadProject(projectRoot).catch(()=>{clearProject();showToast('无法读取原文件夹','error');});
});
document.querySelector('#project-close')!.addEventListener('click', () => setProjectOpen(false));
document.querySelector('#open-folder-button')!.addEventListener('click', chooseProject);
document.querySelector('#project-search-button')!.addEventListener('click', searchProject);
document.querySelector('#project-replace-button')!.addEventListener('click', replaceProject);
document.querySelector<HTMLInputElement>('#project-query')!.addEventListener('keydown', (event) => { if (event.key === 'Enter') searchProject(); });
document.querySelector('#bookmark-button')!.addEventListener('click', showBookmarks);
document.querySelector('#annotation-button')!.addEventListener('click', showAnnotations);
document.querySelector('#history-button')!.addEventListener('click', showHistory);
document.querySelector('#speech-button')!.addEventListener('click', showSpeechPanel);
document.querySelector('#fullscreen-button')!.addEventListener('click', () => toggleFullscreen(true));
document.querySelector('#exit-fullscreen')!.addEventListener('click', () => toggleFullscreen(false));
revealButton.addEventListener('click', () => currentPath && window.qingyue.revealFile(currentPath));

documentTabs.addEventListener('wheel',event=>{
  if(documentTabs.scrollWidth<=documentTabs.clientWidth||event.ctrlKey||event.metaKey)return;
  const delta=Math.abs(event.deltaX)>Math.abs(event.deltaY)?event.deltaX:event.deltaY;
  if(delta){event.preventDefault();documentTabs.scrollLeft+=delta*(event.deltaMode===1?24:event.deltaMode===2?documentTabs.clientWidth:1);}
},{passive:false});
document.querySelector('#tab-menu-button')!.addEventListener('click',event=>{event.stopPropagation();setTabMenuOpen(tabMenu.hidden);});
tabMenu.addEventListener('click',event=>{
  const target=event.target instanceof Element?event.target:null;
  const documentId=target?.closest<HTMLButtonElement>('[data-open-tab-id]')?.dataset.openTabId;
  const action=target?.closest<HTMLButtonElement>('[data-tab-action]')?.dataset.tabAction;
  if(!documentId&&!action)return;
  setTabMenuOpen(false);
  if(documentId)activateTab(documentId);
  else if(action==='close-current')void closeTabs([activeTabId]);
  else if(action==='close-right')void closeTabsToRight();
  else if(action==='close-all')void closeTabs(tabs.map(tab=>tab.id));
});
document.addEventListener('click',event=>{if(event.target instanceof Element&&!event.target.closest('#tab-menu-button,#tab-menu'))setTabMenuOpen(false);});

document.querySelectorAll<HTMLButtonElement>('#confirm-modal [data-choice]').forEach((button) => button.addEventListener('click', () => {
  confirmModal.hidden = true;
  confirmResolver?.(button.dataset.choice as DestructiveChoice);
  confirmResolver = null;
}));

document.querySelector('#settings-close')!.addEventListener('click',()=>closeSettings());
document.querySelector('#settings-update-toggle')!.addEventListener('click',event=>{
 event.stopPropagation();
 if(__TAURI_LITE__){void window.qingyue.openExternal('https://github.com/HeYun0576/qingyue/releases').catch(error=>showToast(String(error),'error'));return;}
 setSettingsUpdateOpen(document.querySelector<HTMLElement>('#settings-update-popover')!.hidden);
});
settingsModal.addEventListener('click',event=>{
  if(event.target===settingsModal)closeSettings();
  else if(event.target instanceof Element&&!event.target.closest('#settings-update-popover,#settings-update-toggle'))setSettingsUpdateOpen(false);
});
document.querySelector('#default-apps-button')!.addEventListener('click', () => window.qingyue.openDefaultApps());
document.querySelector('#update-button')!.addEventListener('click', async () => {
  const button = document.querySelector<HTMLButtonElement>('#update-button')!;
  const action = button.dataset.action || 'check';
  if (action === 'releases') return void window.qingyue.openExternal('https://github.com/HeYun0576/qingyue/releases').catch(error=>showToast(String(error),'error'));
  if (action === 'disabled') return;
  button.disabled = true;
  try {
    let state: UpdateState;
    if (action === 'download') state = await window.qingyue.downloadUpdate();
    else if (action === 'install') {
      await window.qingyue.saveSession(serializeSession());
      await window.qingyue.installUpdate();
      return;
    } else state = await window.qingyue.checkForUpdates();
    renderUpdateState(state);
  } catch (error) {
    renderUpdateState(await window.qingyue.getUpdateState());
    showToast(error instanceof Error ? error.message : String(error), 'error');
  }
});
document.querySelector('#utility-close')!.addEventListener('click', () => {if(studioWorkspaceActive()){leaveStudioWorkspace();return;}activeUtilityCleanup?.();activeUtilityCleanup=null;utilityModal.hidden=true;});
if(__STUDIO__){
 new MutationObserver(()=>{
  if(!utilityModal.hidden)return;
  syncStudioWorkspace();
  const destination=restoreUtilityFocus;restoreUtilityFocus=null;
  if(!destination)return;
  requestAnimationFrame(()=>{
   if(!utilityModal.hidden||!confirmModal.hidden||!settingsModal.hidden||(activeTab()?.id??null)!==destination.tabId)return;
   const visible=(element:HTMLElement|null)=>{
    if(!element?.isConnected||!element.getClientRects().length||element.closest('[hidden],[inert]')||element.matches(':disabled'))return false;
    const collapsed=element.closest('details:not([open])');
    return !collapsed||!!collapsed.querySelector(':scope > summary')?.contains(element);
   };
   const active=document.activeElement;
   if(active instanceof HTMLElement&&active!==document.body&&!utilityModal.contains(active)&&visible(active))return;
   let element=destination.element;
   if(!visible(element))element=element?.closest('.studio-shell-menu')?.querySelector<HTMLElement>(':scope > summary')??element;
   if(!visible(element))element=studioVisualEnabled?previewScroll:document.querySelector<HTMLElement>('#open-button');
   if(visible(element))element?.focus({preventScroll:true});
  });
 }).observe(utilityModal,{attributes:true,attributeFilter:['hidden']});
 window.addEventListener('resize',syncStudioWorkspace);
}
if(__STUDIO__){
  document.addEventListener('keydown',event=>{
    if(event.key!=='Tab'||event.isComposing)return;
    const modal=[confirmModal,utilityModal,settingsModal].find(item=>!item.hidden&&(item!==utilityModal||!studioWorkspaceActive()||item.dataset.studioContextual==='true'));if(!modal)return;
    const items=[...modal.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],summary,[tabindex]:not([tabindex="-1"]),[contenteditable=true]')].filter(item=>item.getClientRects().length>0&&!item.closest('[hidden]')&&getComputedStyle(item).visibility!=='hidden');
    const first=items[0],last=items[items.length-1],focused=document.activeElement;
    if(!first)return;
    if(!modal.contains(focused)||event.shiftKey&&focused===first||!event.shiftKey&&focused===last){event.preventDefault();(event.shiftKey?last:first).focus();}
  },true);
}
utilityModal.addEventListener('click', (event) => { if (event.target === utilityModal&&!studioWorkspaceActive()) { activeUtilityCleanup?.(); activeUtilityCleanup = null; utilityModal.hidden = true; } });
document.querySelector<HTMLSelectElement>('#theme-select')!.addEventListener('change', (event) => { localStorage.setItem('qingyue-theme', (event.target as HTMLSelectElement).value); applyAppearance(); });
document.querySelector<HTMLInputElement>('#font-size-range')!.addEventListener('input', (event) => { localStorage.setItem('qingyue-font-size', (event.target as HTMLInputElement).value); applyAppearance(); });
document.querySelector<HTMLInputElement>('#line-width-range')!.addEventListener('input', (event) => { localStorage.setItem('qingyue-line-width', (event.target as HTMLInputElement).value); applyAppearance(); });
document.querySelector('#association-button')!.addEventListener('click', async () => {
  const button = document.querySelector<HTMLButtonElement>('#association-button')!;
  button.disabled = true;
  try {
    if (button.dataset.registered === 'true') await window.qingyue.unregisterAssociations();
    else await window.qingyue.registerAssociations();
    await showSettings();
    showToast(button.dataset.registered === 'true' ? '文件关联已注册' : '文件关联已移除');
  } catch (error) {
    showToast(error instanceof Error ? error.message : String(error), 'error');
  } finally { button.disabled = false; }
});

outlineResizer.addEventListener('pointerdown', (event) => {
  if (!outlinePanel.classList.contains('open')) return;
  event.preventDefault();
  outlineResizer.setPointerCapture(event.pointerId);
  outlineResizer.classList.add('dragging');
  const panelLeft = outlinePanel.getBoundingClientRect().left;
  const move = (moveEvent: PointerEvent) => setOutlineWidth(moveEvent.clientX - panelLeft);
  const up = () => {
    outlineResizer.classList.remove('dragging');
    outlineResizer.removeEventListener('pointermove', move);
    outlineResizer.removeEventListener('pointerup', up);
    outlineResizer.removeEventListener('pointercancel', up);
  };
  outlineResizer.addEventListener('pointermove', move);
  outlineResizer.addEventListener('pointerup', up);
  outlineResizer.addEventListener('pointercancel', up);
});

outlineResizer.addEventListener('keydown', (event) => {
  let next = outlineWidthPreference;
  if (event.key === 'ArrowLeft') next -= 20;
  else if (event.key === 'ArrowRight') next += 20;
  else if (event.key === 'Home') next = OUTLINE_WIDTH_MIN;
  else if (event.key === 'End') next = maximumOutlineWidth();
  else return;
  event.preventDefault(); event.stopPropagation(); setOutlineWidth(next);
});

window.addEventListener('resize', renderOutlineWidth);

splitter.addEventListener('pointerdown', (event) => {
  if (currentView !== 'split') return;
  splitter.setPointerCapture(event.pointerId);
  splitter.classList.add('dragging');
  const move = (moveEvent: PointerEvent) => {
    const workspace = document.querySelector<HTMLElement>('.workspace')!;
    const sidebarWidth = (workspace.classList.contains('project-open') ? projectPanel.offsetWidth : 0) + (workspace.classList.contains('outline-open') ? outlinePanel.offsetWidth : 0);
    const availableWidth = Math.max(1, workspace.clientWidth - sidebarWidth);
    setEditorRatio((moveEvent.clientX - workspace.getBoundingClientRect().left - sidebarWidth) / availableWidth);
  };
  const up = () => {
    splitter.classList.remove('dragging');
    splitter.removeEventListener('pointermove', move);
    splitter.removeEventListener('pointerup', up);
  };
  splitter.addEventListener('pointermove', move);
  splitter.addEventListener('pointerup', up);
});

window.addEventListener('keydown', (event) => {
  if(event.isComposing||event.defaultPrevented||(event.target as HTMLElement)?.classList?.contains('shortcut-capture'))return;
  if(__STUDIO__&&event.key==='Escape'){
    // Close the topmost real overlay before reaching the document shortcuts.
    if(!confirmModal.hidden){event.preventDefault();confirmModal.hidden=true;confirmResolver?.('cancel');confirmResolver=null;return;}
    if(!settingsModal.hidden){
      event.preventDefault();
      if(!document.querySelector<HTMLElement>('#settings-update-popover')!.hidden)setSettingsUpdateOpen(false);else closeSettings();
      return;
    }
    if(!utilityModal.hidden){
      if(studioWorkspaceActive()&&event.target instanceof HTMLElement&&event.target.isContentEditable)return;
      event.preventDefault();document.querySelector<HTMLButtonElement>('#utility-close')?.click();return;
    }
  }
  if(__STUDIO__&&studioWorkspaceActive()&&utilityModal.contains(event.target as Node)){
    if(event.isComposing)return;
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='s'){
      event.preventDefault();
      const kind=utilityModal.dataset.studioWorkbench,selector=kind==='composer'?'#studio-insert-button':kind==='arrange'?'#studio-arrange-apply':kind==='whiteboard'?'#whiteboard-save':kind==='mindmap'?'#mindmap-save':'';
      const button=selector?utilityContent.querySelector<HTMLButtonElement>(selector):null;
      if(button&&!button.disabled)button.click();else showToast('请完成当前编辑或选择对应的应用、导出操作');
      return;
    }
    if(event.key==='Escape'&&!(event.target instanceof HTMLElement&&event.target.isContentEditable)){event.preventDefault();leaveStudioWorkspace();}return;
  }
  if(__STUDIO__&&(!confirmModal.hidden||!settingsModal.hidden||!utilityModal.hidden&&!studioWorkspaceActive()))return;
  if(__STUDIO__&&studioVisualController?.contains(event.target as Node))return;
  if(__STUDIO__&&studioVisualEnabled&&(event.ctrlKey||event.metaKey)&&!event.altKey&&['z','y'].includes(event.key.toLowerCase())&&utilityModal.hidden&&settingsModal.hidden&&!(event.target instanceof Element&&event.target.closest('input,textarea,select,[contenteditable=true]'))){event.preventDefault();changeStudioDocumentHistory(event.key.toLowerCase()==='y'||event.shiftKey);return;}
  const signature = shortcutSignature(event);
  const command = shortcutCommands.find((item) => shortcutFor(item.id) === signature);
  if (command) {event.preventDefault();runShortcutCommand(command.id);return; }
  const ctrl = event.ctrlKey || event.metaKey;
  if (ctrl && ((currentDocumentKind === 'text' && currentView === 'preview') || currentDocumentKind === 'docx')) {
    if (event.key === '+' || event.key === '=') { event.preventDefault(); setActiveZoom(.1); }
    if (event.key === '-') { event.preventDefault(); setActiveZoom(-.1); }
    if (event.key === '0') { event.preventDefault(); setActiveZoom('reset'); }
  }
  const target = event.target as HTMLElement;
  const typing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target.isContentEditable;
  if (!ctrl && !event.altKey && !typing && ((currentDocumentKind === 'text' && currentView === 'preview') || currentDocumentKind === 'docx')) {
    const scrollTarget = currentDocumentKind === 'docx' ? officeScroll : previewScroll;
    const page = Math.max(120, scrollTarget.clientHeight - 72);
    if (event.key === 'ArrowRight' || event.key === 'PageDown' || (event.key === ' ' && !event.shiftKey)) {
      event.preventDefault(); scrollTarget.scrollBy({ top: page, behavior: 'smooth' });
    } else if (event.key === 'ArrowLeft' || event.key === 'PageUp' || (event.key === ' ' && event.shiftKey)) {
      event.preventDefault(); scrollTarget.scrollBy({ top: -page, behavior: 'smooth' });
    } else if (event.key === 'ArrowDown') {
      event.preventDefault(); scrollTarget.scrollBy({ top: 72, behavior: 'smooth' });
    } else if (event.key === 'ArrowUp') {
      event.preventDefault(); scrollTarget.scrollBy({ top: -72, behavior: 'smooth' });
    }
  }
  if (event.key === 'Escape') {
    if (!settingsModal.hidden) {
      if(!document.querySelector<HTMLElement>('#settings-update-popover')!.hidden)setSettingsUpdateOpen(false);
      else closeSettings();
    } else if(__STUDIO__&&!utilityModal.hidden&&utilityModal.querySelector('.studio-card,.shortcut-card')){event.preventDefault();document.querySelector<HTMLButtonElement>('#utility-close')!.click();}
    else if(!tabMenu.hidden)setTabMenuOpen(false);
    else if (!confirmModal.hidden) {
      confirmModal.hidden = true;
      confirmResolver?.('cancel');
      confirmResolver = null;
    } else if (outlinePanel.classList.contains('open')) setOutlineOpen(false);
    else if (projectPanel.classList.contains('open')) setProjectOpen(false);
    else if (appShell.classList.contains('fullscreen-reading')) toggleFullscreen(false);
  }
});

let externalOpenQueue = Promise.resolve();
window.qingyue.onOpenFiles((paths) => {
  externalOpenQueue = externalOpenQueue.then(() => startupReady).then(() => openExternalFiles(paths)).catch((error) => showToast(String(error), 'error'));
});
window.qingyue.onRequestClose(async () => {
  try {
    if(__STUDIO__&&(!flushStudioVisualDraft()||!flushStudioPageCanvas()||!leaveStudioWorkspace())){window.qingyue.respondToClose(false);return;}
    await startupReady;
    captureActiveTab();
    if(savingTabs.size||closingTabs.size||tabs.some(tab=>tab.dirty&&tab.kind==='text'&&tab.largeMode)){
      showToast('存在正在保存或未保存的大文件，请先完成保存再退出','error');window.qingyue.respondToClose(false);return;
    }
    await window.qingyue.saveSession(serializeSession());
    await Promise.all(tabs.filter((tab) => tab.dirty && tab.kind === 'text' && tab.model).map((tab) => window.qingyue.saveHistory({ identity: tab.path || tab.id, name: tab.name, content: textWithAssets(tab) })));
    window.qingyue.respondToClose(true);
  } catch {
    window.qingyue.respondToClose(window.confirm('自动恢复数据写入失败。仍然退出可能丢失未保存内容，确定退出吗？'));
  }
});
window.qingyue.onFullscreenChanged((enabled) => {
  if (!enabled && appShell.classList.contains('fullscreen-reading')) {
    appShell.classList.remove('fullscreen-reading');
    applyView(viewBeforeFullscreen);
  }
});
window.qingyue.onUpdateState((state) => renderUpdateState(state));

applyAppearance();
setPreviewZoom(previewZoom);
renderOutlineWidth();
setEditorRatio(editorRatio, false);
document.querySelector('#file-conflict-reload')?.addEventListener('click',()=>void reloadActiveDisk());
document.querySelector('#file-conflict-compare')?.addEventListener('click',()=>void compareConflictVersion());
document.querySelector('#file-conflict-copy')?.addEventListener('click',()=>void saveCurrent(true,true));
window.setInterval(()=>void checkActiveDisk(),2000);
window.addEventListener('focus',()=>void checkActiveDisk(true));
document.addEventListener('visibilitychange',()=>{if(!document.hidden)void checkActiveDisk(true);});
const startupReady = (async () => {
  const initialFiles = await window.qingyue.takeStartupFiles();
  await restoreSession(initialFiles);
  const lateFiles = await window.qingyue.rendererReady();
  if (lateFiles.length) await openExternalFiles(lateFiles);
  appShell.dataset.ready = 'true';
  if(__TAURI_LITE__)void window.qingyueNative?.reportReady(Boolean(activeTab())).catch(console.error);
})().catch(error=>{
  if(__TAURI_LITE__)void window.qingyueNative?.reportFailure().catch(console.error);
  showToast('启动失败：'+String(error),'error');
  throw error;
});
