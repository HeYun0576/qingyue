import examples from './rich-examples.json';

export type StudioExample=typeof examples[number];
export function mountRichGallery(host:HTMLElement,open:(item:StudioExample)=>void,drag?:(e:DragEvent,item:StudioExample)=>void,end?:()=>void){
 const filter=document.createElement('select');filter.setAttribute('aria-label','图表分类');
 const search=document.createElement('input');search.type='search';search.placeholder='搜索图表';search.setAttribute('aria-label','搜索图表');
 const layout=document.createElement('div');layout.className='studio-gallery-filters';layout.append(filter,search);
 const list=document.createElement('div');list.className='studio-gallery-list';
 const count=document.createElement('small');count.setAttribute('role','status');
 const groups=['全部',...new Set(examples.map(item=>item.group))];
 for(const group of groups){const option=document.createElement('option');option.value=option.textContent=group;filter.append(option);}
 function render(){
  const query=search.value.trim().toLowerCase(),selected=filter.value;
  const results=examples.filter(item=>(selected==='全部'||item.group===selected)&&(!query||(item.title+' '+item.group+' '+item.kind).toLowerCase().includes(query)));
  list.replaceChildren(...results.map(item=>{
   const button=document.createElement('button');button.type='button';button.dataset.studioExample=item.id;
   const name=document.createElement('strong'),category=document.createElement('small');
   name.textContent=item.title;category.textContent=item.group;button.append(name,category);button.onclick=()=>open(item);button.draggable=!!drag;if(drag)button.ondragstart=e=>drag(e,item);if(end)button.ondragend=end;return button;
  }));
  count.textContent=results.length?results.length+' 种图表':'没有匹配图表';
 }
 filter.onchange=search.oninput=render;host.append(layout,count,list);render();
}
