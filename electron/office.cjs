const fsp = require('node:fs/promises');
const path = require('node:path');
const mammoth = require('mammoth');
const {readOfficeBytes}=require('./office-budget.cjs');
const {writeVersioned,digest}=require('./file-revision.cjs');
const ExcelJS = require('exceljs');
const {
  AlignmentType, Document, HeadingLevel, ImageRun, LevelFormat, Packer, Paragraph, PageBreak, Header, Footer, PageNumber, PageOrientation,
  ShadingType, Table, TableCell, TableLayoutType, TableRow, TextRun, WidthType,
} = require('docx');

const WORD_FONT = 'Microsoft YaHei';
// Declare a real East Asian font on each desktop. Some readers can show
// punctuation but drop entire CJK runs when an unavailable family is inherited.
const WORD_CJK_FONT = process.platform === 'darwin' ? 'PingFang SC' : process.platform === 'linux' ? 'Noto Sans CJK SC' : WORD_FONT;
const WORD_TEXT_FONTS = { ascii: WORD_FONT, hAnsi: WORD_FONT, cs: WORD_FONT, eastAsia: WORD_CJK_FONT };
const A4_CONTENT_WIDTH = 9026;

function officeStats(resolved, stats) {
  return { path: resolved, name: path.basename(resolved), size: stats.size, modifiedAt: stats.mtimeMs };
}

function wordRuns(runs = []) {
  const safeRuns = runs.length ? runs : [{ text: '' }];
  return safeRuns.map((run) => new TextRun({
    text: String(run.text || ''), bold: Boolean(run.bold), italics: Boolean(run.italic),
    underline: run.underline ? {} : undefined, break: run.break ? 1 : undefined,
  }));
}

function buildWordDocument(blocks = [], publication = null, pageLayout = null) {
  const p=publication?.settings, geometry=publication?.geometry??pageLayout?.geometry, orientation=p?.orientation??pageLayout?.orientation, accent=publication?.accent||'3370FF';
  const width=geometry?.contentWidthTwips||A4_CONTENT_WIDTH;
  const children = [];
  const headingSizes=p?[Math.round(p.fontPt*3.2),Math.round(p.fontPt*2.65),Math.round(p.fontPt*2.35)]:[32,26,24];
  let imageBytes = 0;
  for (const block of blocks) {
    if (block.type==='page-break'){children.push(new Paragraph({spacing:{before:0,after:0},children:[new PageBreak()]}));continue;}
    if (block.type === 'image') {
      if (typeof block.data !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(block.data) || block.data.length > 12 * 1024 * 1024) throw new Error('Word 图片格式或大小无效');
      const bytes = Buffer.from(block.data,'base64');
      imageBytes += bytes.length;
      if (imageBytes > 32 * 1024 * 1024 || bytes.length < 24 || !bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) throw new Error('Word 图片资源超限或不是 PNG');
      const w = bytes.readUInt32BE(16), h = bytes.readUInt32BE(20);
      if (!w || !h || w > 4096 || h > 4096) throw new Error('Word 图片尺寸无效');
      const ratio = Math.min(1,(geometry?geometry.contentWidthMm/25.4*96:600)/w,(geometry?geometry.contentHeightMm/25.4*96-30:780)/h);
      children.push(new Paragraph({alignment:AlignmentType.CENTER,children:[new ImageRun({type:'png',data:bytes,transformation:{width:Math.max(1,Math.round(w*ratio)),height:Math.max(1,Math.round(h*ratio))}})]}));
      continue;
    }
    if (block.type === 'table') {
      const columnCount = Math.max(1, ...(block.rows || []).map((row) => row.length));
      const baseWidth = Math.floor(width / columnCount);
      const columnWidths = Array.from({ length: columnCount }, (_unused, index) => index === columnCount - 1 ? width - baseWidth * (columnCount - 1) : baseWidth);
      const rows = (block.rows || []).map((row, rowIndex) => new TableRow({
        // The first row is already styled as a heading; give it Word's
        // semantic repeat-on-continuation flag as well.
        tableHeader: rowIndex === 0 ? true : undefined,
        children: Array.from({ length: columnCount }, (_unused, cellIndex) => {
          const cell = row[cellIndex] || { text: '' };
          const runs = (cell.runs || [{ text: cell.text || '' }]).map((run) => rowIndex === 0 ? { ...run, bold: true } : run);
          return new TableCell({
            width: { size: columnWidths[cellIndex], type: WidthType.DXA },
            margins: { top: 80, bottom: 80, left: 120, right: 120 },
            shading: rowIndex === 0 ? { type: ShadingType.CLEAR, fill: 'F2F4F7', color: 'auto' } : undefined,
            children: [new Paragraph({ children: wordRuns(runs), spacing: { after: 0 } })],
          });
        }),
      }));
      if (rows.length) children.push(new Table({ rows, width: { size: width, type: WidthType.DXA }, columnWidths, layout: TableLayoutType.FIXED }));
      continue;
    }
    const options = { children: wordRuns(block.runs) };
    if(p&&block.type==='caption'){options.alignment=AlignmentType.CENTER;options.spacing={after:80};}
    if (block.type === 'heading') options.heading = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3,HeadingLevel.HEADING_4,HeadingLevel.HEADING_5,HeadingLevel.HEADING_6][Math.max(0, Math.min(p?5:2, (block.level || 1) - 1))];
    if (block.type === 'bullet') options.numbering = { reference: 'qingyue-bullets', level: Math.max(0, Math.min(3, block.level || 0)) };
    if (block.type === 'number') options.numbering = { reference: 'qingyue-numbering', level: Math.max(0, Math.min(3, block.level || 0)) };
    children.push(new Paragraph(options));
  }
  if (!children.length) children.push(new Paragraph(''));
  if(p){
    const front=[];
    const centered=(text,size,bold=false,color='252A34',before=0,after=200)=>new Paragraph({alignment:AlignmentType.CENTER,spacing:{before,after},children:[new TextRun({text,size,bold,color,font:WORD_TEXT_FONTS})]});
    if(p.cover){
      if(p.logoPng){const bytes=Buffer.from(p.logoPng,'base64');if(bytes.length<24||!bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))throw Error('封面 Logo PNG 格式无效');const w=bytes.readUInt32BE(16),h=bytes.readUInt32BE(20);if(!w||!h||w>4096||h>4096)throw Error('封面 Logo 尺寸无效');const ratio=Math.min(1,180/w,90/h);front.push(new Paragraph({alignment:AlignmentType.CENTER,spacing:{before:1200,after:300},children:[new ImageRun({type:'png',data:bytes,transformation:{width:Math.max(1,Math.round(w*ratio)),height:Math.max(1,Math.round(h*ratio))}})]}));}
      if(p.organization)front.push(centered(p.organization,24,false,'64748B',p.logoPng?0:1800));
      front.push(centered(p.title,52,true,accent,p.organization||p.logoPng?700:2100,300));
      if(p.subtitle)front.push(centered(p.subtitle,30,false,'475569',0,700));
      if(p.author)front.push(centered(p.author,24));if(p.date)front.push(centered(p.date,22));
    }else front.push(centered(p.title,36,true,accent,0,320));
    const headings=blocks.filter(b=>b.type==='heading');
    if(p.toc&&headings.length){
      front.push(new Paragraph({pageBreakBefore:p.cover,heading:HeadingLevel.HEADING_1,children:[new TextRun('目录')]}));
      for(const heading of headings)front.push(new Paragraph({indent:{left:Math.max(0,Math.min(5,Number(heading.level||1)-1))*240},children:wordRuns(heading.runs)}));
    }
    if(p.cover||p.toc&&headings.length)front.push(new Paragraph({pageBreakBefore:true,spacing:{after:0},children:[new TextRun('')]}));
    children.unshift(...front);
  }
  const page=geometry?{size:{width:Math.min(geometry.widthTwips,geometry.heightTwips),height:Math.max(geometry.widthTwips,geometry.heightTwips),orientation:orientation==='landscape'?PageOrientation.LANDSCAPE:PageOrientation.PORTRAIT},margin:{top:geometry.marginTwips,right:geometry.marginTwips,bottom:geometry.marginTwips,left:geometry.marginTwips,header:Math.round(geometry.marginTwips*.48),footer:Math.round(geometry.marginTwips*.48)}}:{size:{width:11906,height:16838},margin:{top:1440,right:1440,bottom:1440,left:1440,header:708,footer:708}};
  const section={properties:{page},children};
  if(p?.header)section.headers={default:new Header({children:[new Paragraph({children:[new TextRun({text:p.header,size:18,color:'64748B'})]})]})};
  if(p&&(p.footer||p.pageNumbers))section.footers={default:new Footer({children:[new Paragraph({alignment:AlignmentType.RIGHT,children:[...(p.footer?[new TextRun({text:p.footer+'   ',size:18,color:'64748B'})]:[]),...(p.pageNumbers?[new TextRun({children:[PageNumber.CURRENT],size:18,color:'64748B'}),new TextRun({text:' / ',size:18}),new TextRun({children:[PageNumber.TOTAL_PAGES],size:18,color:'64748B'})]:[])]})]})};
  return new Document({
    styles: {
      default: {
        document: { run: { font: WORD_TEXT_FONTS, size: p?p.fontPt*2:22, color: '252A34' }, paragraph: { spacing: { after: 120, line: p?Math.round(240*p.lineHeight):276 } } },
        // Override the built-ins here instead of writing duplicate Heading IDs.
        heading1: { run: { font: WORD_TEXT_FONTS, size: headingSizes[0], bold: true, color: accent }, paragraph: { spacing: { before: 320, after: 160 }, keepNext: true } },
        heading2: { run: { font: WORD_TEXT_FONTS, size: headingSizes[1], bold: true, color: accent }, paragraph: { spacing: { before: 240, after: 120 }, keepNext: true } },
        heading3: { run: { font: WORD_TEXT_FONTS, size: headingSizes[2], bold: true, color: p?accent:'1F4D78' }, paragraph: { spacing: { before: 160, after: 80 }, keepNext: true } },
        ...(p?Object.fromEntries([4,5,6].map(level=>['heading'+level,{run:{font:WORD_TEXT_FONTS,size:Math.round(p.fontPt*(level===4?2.2:2)),bold:true,color:accent},paragraph:{outlineLevel:level-1,spacing:{before:120,after:80},keepNext:true}}])):{}),
      },
    },
    numbering: { config: [
      { reference: 'qingyue-numbering', levels: [0, 1, 2, 3].map((level) => ({
        level, format: LevelFormat.DECIMAL, text: `%${level + 1}.`, alignment: AlignmentType.START,
        style: { paragraph: { indent: { left: 720 + level * 360, hanging: 360 }, spacing: { after: 80, line: 276 } } },
      })) },
      { reference: 'qingyue-bullets', levels: ['•', '◦', '▪', '–'].map((text, level) => ({
        level, format: LevelFormat.BULLET, text, alignment: AlignmentType.START,
        style: { paragraph: { indent: { left: 720 + level * 360, hanging: 360 }, spacing: { after: 80, line: 276 } } },
      })) },
    ] },
    sections: [section],
  });
}

function excelCellText(value) {
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString().replace('T', ' ').slice(0, 19);
  if (typeof value === 'object') {
    if (value.formula) return `=${value.formula}`;
    if (value.richText) return value.richText.map((part) => part.text || '').join('');
    if (value.text !== undefined) return String(value.text);
    if (value.error) return String(value.error);
    if (value.result !== undefined) return String(value.result ?? '');
  }
  return String(value);
}

function parseExcelInput(value) {
  const text = String(value ?? '');
  if (!text.trim()) return null;
  if (text.startsWith('=')) return { formula: text.slice(1) };
  if (/^(true|false)$/i.test(text.trim())) return text.trim().toLowerCase() === 'true';
  if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(text.trim())) return Number(text.trim());
  return text;
}

async function readDocx(filePath) {
  const resolved = path.resolve(filePath);
  const {buffer,stats}=await readOfficeBytes(resolved,'docx');
  const result=await mammoth.convertToHtml({buffer},{externalFileAccess:false,ignoreEmptyParagraphs:false});
  if(Buffer.byteLength(result.value)>32*1024*1024)throw Error('Word 渲染正文超过32 MiB');
  return {...officeStats(resolved,stats),revision:digest(buffer),html:result.value,warnings:result.messages.map(message=>message.message)};
}

async function writeDocx(filePath,blocks,settings,expectedRevision,pageLayout) {
  const resolved = path.resolve(filePath);
  let publication=null,paper=null;
  if(settings!==undefined||pageLayout!==undefined){
    const spec=await import('./studio-publication.mjs');
    if(settings!==undefined){
      const p=spec.normalizePublication(settings);
      publication={settings:p,geometry:spec.publicationGeometry(p),accent:spec.PUBLICATION_COLORS[p.accent].slice(1).toUpperCase()};
    }else{
      const p=spec.normalizePublication({...spec.PUBLICATION_PRESETS.minimal,title:'页面排版',paper:pageLayout?.paper,orientation:pageLayout?.orientation,marginMm:pageLayout?.marginMm});
      paper={geometry:spec.publicationGeometry(p),orientation:p.orientation};
    }
  }
  if(!Array.isArray(blocks)||blocks.length>10000||Buffer.byteLength(JSON.stringify(blocks))>48*1024*1024)throw Error('Word 导出规模超限');
  const buffer=await Packer.toBuffer(buildWordDocument(blocks,publication,paper));
  if(buffer.length>25*1024*1024)throw Error('Word 导出超过25 MiB');
  return writeVersioned(resolved,buffer,expectedRevision);
}

async function readXlsx(filePath) {
  const resolved = path.resolve(filePath);
  const {buffer,stats}=await readOfficeBytes(resolved,'xlsx');
  const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(buffer);
  const displayed=workbook.worksheets.reduce((total,s)=>total+Math.min(Math.max(s.rowCount,1),500)*Math.min(Math.max(s.columnCount,1),100),0);
  if(workbook.worksheets.length>32||displayed>200000)throw Error('工作簿预览单元格总量超过20万，请分拆后打开');
  const sheets=workbook.worksheets.map(worksheet=>{
    const rowCount = Math.min(Math.max(worksheet.rowCount, 1), 500);
    const columnCount = Math.min(Math.max(worksheet.columnCount, 1), 100);
    const truncated=worksheet.rowCount>rowCount||worksheet.columnCount>columnCount;
    let chartDataTruncated=false;
    // A styled but empty far-away cell extends Excel's display dimensions.
    // Keep the worksheet display cap, but don't mistake styles for omitted data.
    if(truncated)worksheet.eachRow(row=>{
      if(chartDataTruncated)return;
      row.eachCell((cell,column)=>{
        if(chartDataTruncated||row.number<=rowCount&&column<=columnCount)return;
        const value=cell.value;
        if(value!==null&&value!==undefined&&(typeof value!=='string'||value.trim()))chartDataTruncated=true;
      });
    });
    const rows = [];
    for (let row = 1; row <= rowCount; row += 1) {
      const cells = [];
      for (let column = 1; column <= columnCount; column += 1) {
        const cell = worksheet.getCell(row, column);
        const fg = cell.fill?.fgColor?.argb;
        const color = cell.font?.color?.argb;
        const data=cell.value;
        const isFormula=cell.type===ExcelJS.ValueType.Formula;
        // ExcelJS omits zero/false on cell.value's formula copy, but cell.result retains them.
        const result=isFormula?cell.result:undefined;
        // Preserve the expression for the workbook editor. Charts can consume a saved
        // result, but must never execute Excel formulas or guess missing results.
        const cachedFormulaResult=(result instanceof Date&&Number.isFinite(result.getTime())
          ||typeof result==='number'&&Number.isFinite(result)
          ||typeof result==='string'||typeof result==='boolean')?excelCellText(result):null;
        cells.push({ value: excelCellText(data), ...(isFormula?{cachedFormulaResult}:{}), style: {
          bold: Boolean(cell.font?.bold), italic: Boolean(cell.font?.italic), align: cell.alignment?.horizontal || '',
          fill: fg && fg.length >= 6 ? `#${fg.slice(-6)}` : '', color: color && color.length >= 6 ? `#${color.slice(-6)}` : '',
        } });
      }
      rows.push(cells);
    }
    return {
      name: worksheet.name, rowCount, columnCount,
      truncated, ...(truncated?{chartDataTruncated}:{}),
      widths: Array.from({ length: columnCount }, (_unused, index) => Math.min(36, Math.max(8, worksheet.getColumn(index + 1).width || 12))), rows,
    };
  });
  return {...officeStats(resolved,stats),revision:digest(buffer),sheets};
}

async function writeXlsx(filePath,sourcePath,changes,expectedRevision) {
  const source = path.resolve(sourcePath);
  const resolved = path.resolve(filePath);
  const {buffer}=await readOfficeBytes(source,'xlsx'),sourceRevision=digest(buffer);
  if(expectedRevision!==undefined&&sourceRevision!==expectedRevision)throw Error('QY_FILE_CONFLICT：Excel 源文件已变化，请重新打开后编辑');
  if(!Array.isArray(changes)||changes.length>200000)throw Error('Excel 修改数量超限');
  const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(buffer);
  for(const change of changes){
    if(!Number.isInteger(change.row)||change.row<1||change.row>500||!Number.isInteger(change.column)||change.column<1||change.column>100||typeof change.value!=='string'||change.value.length>32768)throw Error('Excel 单元格修改无效');
    const worksheet = workbook.getWorksheet(change.sheetName);
    if (worksheet) worksheet.getCell(change.row, change.column).value = parseExcelInput(change.value);
  }
  workbook.calcProperties.fullCalcOnLoad = true;
  const bytes=Buffer.from(await workbook.xlsx.writeBuffer());
  if(bytes.length>25*1024*1024)throw Error('Excel 导出超过25 MiB');
  const same=process.platform==='win32'?source.toLowerCase()===resolved.toLowerCase():source===resolved;
  return writeVersioned(resolved,bytes,same?sourceRevision:undefined);
}

async function searchOffice(filePath, query, matchCase = false, limit = 100) {
  const resolved = path.resolve(filePath);
  const stats = await fsp.stat(resolved);
  if (stats.size > 25 * 1024 * 1024) return [];
  const needle = matchCase ? query : query.toLocaleLowerCase();
  const matches = [];
  if (path.extname(resolved).toLowerCase() === '.docx') {
    const {buffer}=await readOfficeBytes(resolved,'docx');
    const result=await mammoth.extractRawText({buffer});
    result.value.split(/\r?\n/).forEach((line, index) => {
      if (matches.length >= limit) return;
      const source = matchCase ? line : line.toLocaleLowerCase();
      const column = source.indexOf(needle);
      if (column >= 0) matches.push({ officeKind: 'docx', line: index + 1, column: column + 1, preview: line.trim().slice(0, 240) });
    });
    return matches;
  }
  if (path.extname(resolved).toLowerCase() === '.xlsx') {
    const {buffer}=await readOfficeBytes(resolved,'xlsx');
    const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(buffer);
    for (const sheet of workbook.worksheets) {
      sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
        if (matches.length >= limit) return;
        row.eachCell({ includeEmpty: false }, (cell, columnNumber) => {
          if (matches.length >= limit) return;
          const text = excelCellText(cell.value);
          const source = matchCase ? text : text.toLocaleLowerCase();
          const column = source.indexOf(needle);
          if (column >= 0) matches.push({ officeKind: 'xlsx', sheetName: sheet.name, row: rowNumber, cellColumn: columnNumber, line: rowNumber, column: column + 1, preview: `${sheet.name}!${cell.address}  ${text}`.slice(0, 240) });
        });
      });
      if (matches.length >= limit) break;
    }
  }
  return matches;
}

module.exports = { buildWordDocument, parseExcelInput, readDocx, writeDocx, readXlsx, writeXlsx, searchOffice };
