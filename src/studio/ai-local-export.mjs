// Recognize a single, explicit local export command. Mixed requests and
// destination/path instructions stay out of the file-writing route.
const formats={pdf:'pdf',word:'docx',docx:'docx',html:'html',markdown:'md',md:'md'};
export const studioLocalExportLabels={pdf:'PDF',docx:'Word（DOCX）',html:'HTML',md:'Markdown'};
export function parseStudioLocalExport(input){
 if(typeof input!=='string'||input.length>72)return undefined;
 const v=input.normalize('NFKC').trim();
 const cn=/^(?:请\s*)?(?:帮我\s*)?(?:把\s*(?:当前|这篇|这份)?(?:文档|正文)\s*)?导出\s*(?:(?:当前|这篇|这份)(?:文档|正文)\s*)?(?:为|成)?\s*(PDF|Word|DOCX|HTML|Markdown|MD)\s*(?:格式|文件)?[。.!！]?$/iu;
 const en=/^(?:please\s+)?export\s+(?:the current document\s+)?(?:as\s+)?(PDF|Word|DOCX|HTML|Markdown|MD)[.!]?$/iu;
 const found=cn.exec(v)??en.exec(v);
 return found?formats[found[1].toLowerCase()]:undefined;
}

// Only a visibly separated, terminal export command can open a save picker
// after a successful document edit. Leave conversational variants as text.
export function splitStudioEditExport(input){
 if(typeof input!=='string'||input.length>4000)return undefined;
 const match=/^([^\r\n]+?)[，,；;]\s*(?:然后|再|改完后)\s*(导出[^\r\n]+)$/u.exec(input.trim());
 if(!match)return undefined;
 const edit=match[1].trim(),format=parseStudioLocalExport(match[2]);
 if(!format||!/^(?:请\s*)?(?:帮我\s*)?(?:改写|润色|修改|生成|添加|新增|删除|插入|替换|调整|整理|把|将)\s*\S/u.test(edit))return undefined;
 if(/不要|不用|不必|切勿|禁止|算了|取消|除非|仅预览|只预览|先别|如果|假设|发送|发给|上传|发布|导出|保存到|[“”"'「」『』`]/u.test(edit))return undefined;
 return {edit,format};
}

export function isStudioLocalCheck(input){
 if(typeof input!=='string'||input.length>52)return false;
 return /^(?:请\s*)?(?:帮我\s*)?(?:检查(?:一下)?(?:当前|这篇|这份)?(?:文档|正文)(?:的排版)?|出版预检|排版自检)[。.!！]?$/u.test(input.normalize('NFKC').trim());
}
