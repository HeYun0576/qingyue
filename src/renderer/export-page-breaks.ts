// The edit marker contains controls and a visible label. Print/Word receive
// only an empty structural marker, derived from the canonical document blocks.
export function normalizeExportPageBreaks(root:HTMLElement){
 for(const marker of root.querySelectorAll<HTMLElement>('.studio-page-break')){
  const blank=document.createElement('div');
  blank.className='qy-export-page-break';blank.setAttribute('aria-hidden','true');
  marker.replaceWith(blank);
 }
}
export const exportPageBreakCss='.qy-export-page-break{display:none}@media print{.qy-export-page-break{display:block;break-before:page;page-break-before:always;height:1px;margin:0;padding:0;border:0}}';
