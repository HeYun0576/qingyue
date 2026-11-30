// User-initiated local clipboard text; never call an external AI service.
export function annotationTasks(name,source,annotations){
  if(typeof name!=='string'||typeof source!=='string'||!Array.isArray(annotations))throw Error('批注数据无效');
  const lines=source.replace(/\r\n?/g,'\n').split('\n');
  if(!annotations.length)throw Error('当前文档没有批注');
  if(annotations.length>500)throw Error('批注超过 500 条，请分批处理');
  const safeText=s=>String(s??'').replace(/[\x00-\x08\x0b-\x1f\x7f]/g,'').slice(0,4000);
  const notes=[...annotations].sort((a,b)=>Number(a.line)-Number(b.line));
  const output=['# Markdown 修改任务','文档：'+safeText(name).replace(/\r?\n/g,' '),'','请根据以下批注修改文档。行号为当前参考位置，若原文已变化，先根据上下文核对，不要盲目覆盖。保留无关内容、图片资源、引用定义和富 Markdown 组件配置。',''];
  for(let i=0;i<notes.length;i++){
    const n=notes[i],line=Number(n.line),valid=Number.isInteger(line)&&line>=1&&line<=lines.length;
    let context=valid?lines[line-1].trim().slice(0,200):'';
    // Image data URIs and other long embedded payloads are never copied as context.
    if(/data:[^,]+;base64,/i.test(context)||/^\[qy-image-[a-f0-9]{64}\]:/i.test(context)||/^\[qy-studio-scene-[a-f0-9]{32}\]:/i.test(context))context='[内嵌资源，已省略]';
    output.push('## 任务 '+(i+1)+' · '+(valid?'第 '+line+' 行':'行定位已失效，请人工确认'),'当前行参考：'+JSON.stringify(context||'（空白或未知）'),'修改要求：'+safeText(n.text).replace(/\r?\n/g,'\n  '),'');
  }
  const text=output.join('\n');if(text.length>128*1024)throw Error('修改任务过长，请分批处理');return text;
}
