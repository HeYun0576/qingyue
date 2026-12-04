export const PAGE_BREAK_MARKDOWN='<!-- qy-page-break -->';

export function pagePreferences(value){
 return {
  paper:value?.paper==='Letter'?'Letter':'A4',
  orientation:value?.orientation==='landscape'?'landscape':'portrait',
  marginMm:[15,20,25,30].includes(value?.marginMm)?value.marginMm:20,
 };
}

/** Compose physical sheets from block geometry and individually measured table rows.
 * Internal hand-offs do not create source edits; explicit breaks do create a page,
 * including at the start or end of a document.
 */
export function planPhysicalSheets(blocks, budget) {
 const sheets=[];let entries=[],height=0,overflow=false;
 function end(breakAfter){
  if(entries.length||breakAfter!==undefined)sheets.push({entries,overflow,...(breakAfter===undefined?{}:{breakAfter})});
  entries=[];height=0;overflow=false;
 }
 function firstHeight(block){
  return block?.table?block.table.overhead+(block.table.rows[0]||0):block?.height??0;
 }
 for(let index=0;index<blocks.length;index++){
  const block=blocks[index];
  if(block.break){end(index);continue;}
  if(block.table&&block.table.rows.length&&block.height>budget-height){
   const {rows,overhead}=block.table;
   let from=0;
   while(from<rows.length){
    if(entries.length&&height+overhead+rows[from]>budget)end();
    let to=from+1,size=overhead+rows[from];
    while(to<rows.length&&height+size+rows[to]<=budget)size+=rows[to++];
    entries.push({index,from,to});
    height+=size;
    if(height>budget)overflow=true;
    if(to<rows.length)end();
    from=to;
   }
   continue;
  }
  const next=blocks[index+1],nextHeight=firstHeight(next);
  const keep=block.heading&&next&&!next.break&&block.height+nextHeight<=budget?nextHeight:0;
  if(entries.length&&height+block.height+keep>budget)end();
  entries.push({index});height+=block.height;
  if(height>budget)overflow=true;
 }
 if(entries.length)end();
 else if(!sheets.length||sheets.at(-1).breakAfter!==undefined)sheets.push({entries:[],overflow:false});
 return sheets;
}
