// Move logical siblings rather than tearing apart figures, linked media or definition lists.
function moveGroup(n){
 if(!n||!containing(n,'main')||group(n,'next')||has(n,'back'))return;
 let item=pairOf(n)||containing(n,'figure')||unit(n);
 const tile=group(n,'tile'),minor=group(n,'minor');
 if(tile&&!group(n,'photos')&&!group(n,'more')&&!group(n,'brief'))item=tile;
 if(minor&&containing(n,'summary')&&!group(n,'photos'))item=minor;
 if(has(parent(item),'strip')&&children(parent(item)).length===1)item=parent(item);
 if(parent(item)?.t==='a')item=parent(item);
 if(containing(item,'li'))item=containing(item,'li');
 if(parent(item)?.t==='dd')item=parent(item);
 if(has(parent(item),'design-note'))item=parent(item);
 let host=parent(item);
 // A lone image in a two-column section moves with that section.
 if(has(host,'stage')||has(host,'module-visual')&&children(host).length===1){
  item=group(item,'custom-module')||host;host=parent(item);
 }
 if(!host)return;
 const peers=children(host).filter(k=>!has(k,'back')&&!has(k,'next')&&!has(k,'brand')&&!has(k,'pair-caption')&&k.t!=='drawing');
 const sets=host.t==='dl'?peers.filter(k=>k.t==='dt').map(k=>fieldPair(k)).filter(Boolean):peers.map(k=>[k]);
 for(let i=sets.length-1;i>0;i--){
  if(has(sets[i][0],'caption')&&has(sets[i-1][0],'strip'))sets[i-1].push(...sets.splice(i,1)[0]);
 }
 const current=sets.find(row=>row.includes(item));
 if(current&&sets.length>1)return {host,sets,current};
}
function moveTo(ctx,dest,after){
 const {host,current}=ctx;
 if(dest===current)return;
 const rest=host.c.filter(k=>!current.includes(k));
 const i=rest.indexOf(after?dest.at(-1):dest[0]);
 if(i<0)return;
 rest.splice(i+Number(after),0,...current);host.c=rest;
}
function installReorder(){
 const grip=$('grip'),line=$('drop-line');
 let hover,drag,frame;
 function reset(){
  cancelAnimationFrame(frame);
  if(drag)drag.source.removeAttribute('data-moving');
  line.removeAttribute?.('data-side');drag=null;hover=null;grip.hidden=line.hidden=true;
  document.body.classList.remove('moving-content');
 }
 function show(n){
  if(drag)return;
  const ctx=!preview&&!busy&&!companion&&moveGroup(n);
  if(!ctx){hover=null;grip.hidden=true;return}
  const item=ctx.current[0],node=target(n),r=node?.getBoundingClientRect();
  if(!r?.width||!r.height){grip.hidden=true;return}
  hover={n,ctx};
  grip.title=has(item,'tile')?'Drag project':item.t==='section'?'Drag section':has(item,'strip')||has(item,'photo-pair')?'Drag media row':'Drag to reorder';
  grip.setAttribute('aria-label',grip.title);
  grip.style.left=Math.max(1,r.left-29)+'px';
  grip.style.top=Math.max(studio.getBoundingClientRect().bottom,Math.min(r.bottom-23,r.top+Math.min(30,r.height/2)-14))+'px';
  grip.hidden=r.bottom<studio.getBoundingClientRect().bottom||r.top>innerHeight;
 }
 function hoverNode(e){
  if(drag||preview||busy||popup.open||e.target===grip)return;
  const el=e.target.closest('[data-pick],[data-selected]');
  if(el&&canvas.contains(el)){
   const n=list[+el.dataset.k];
   show((selected?.t==='section'||isRow(selected))&&target(selected)?.contains(el)?selected:n);
  }else if(hover){
   const r=grip.getBoundingClientRect();
   if(e.clientX<r.left-10||e.clientX>r.right+24||e.clientY<r.top-24||e.clientY>r.bottom+24)show(null);
  }
 }
 function update(){
  if(!drag)return;
  const {ctx,x,y}=drag,head=studio.getBoundingClientRect().bottom;
  const speed=y<head+42?-16:y>innerHeight-52?16:0;
  if(speed)window.scrollBy(0,speed);
  const hit=rowTarget(drag.n)&&sideHit(drag.n,x,y,true);
  if(hit){
   drag.drop={hit};markSide(line,hit);
   grip.style.left=(x-14)+'px';grip.style.top=(y-14)+'px';
   frame=requestAnimationFrame(update);return;
  }
  line.removeAttribute?.('data-side');
  const grid=(has(ctx.host,'photos')||isRow(ctx.host)||has(ctx.host,'grid'))&&(has(ctx.host,'photo-row')||getComputedStyle(target(ctx.host)).gridTemplateColumns.split(' ').length>1);
  let best=Infinity,drop;
  for(const row of ctx.sets){
   const bounds=row.map(k=>target(k)?.getBoundingClientRect()).filter(r=>r?.width&&r.height);
   if(!bounds.length)continue;
   const top=Math.min(...bounds.map(r=>r.top)),bottom=Math.max(...bounds.map(r=>r.bottom));
   const left=Math.min(...bounds.map(r=>r.left)),right=Math.max(...bounds.map(r=>r.right));
   const dx=Math.max(left-x,0,x-right),dy=Math.max(top-y,0,y-bottom);
   const distance=dx*dx+dy*dy;
   if(distance>=best)continue;
   best=distance;
   const after=grid?x>(left+right)/2:y>(top+bottom)/2;
   drop={row,after};
   Object.assign(line.style,{left:(grid?(after?right:left):left)+'px',top:(grid?top:(after?bottom:top))+'px',width:(grid?4:right-left)+'px',height:(grid?bottom-top:4)+'px'});
  }
  drag.drop=drop;line.hidden=!drop||drop.row===ctx.current;
  grip.style.left=Math.max(0,x-14)+'px';grip.style.top=y-14+'px';
  frame=requestAnimationFrame(update);
 }
 grip.onpointerdown=e=>{
  if(!hover||busy||preview||e.button!==0)return;
  e.preventDefault();grip.setPointerCapture(e.pointerId);
  drag={...hover,source:target(hover.ctx.current[0]),x:e.clientX,y:e.clientY};
  drag.source.setAttribute('data-moving','');document.body.classList.add('moving-content');
  update();
 };
 grip.onpointermove=e=>{if(drag){drag.x=e.clientX;drag.y=e.clientY}};
 grip.onpointerup=e=>{
  if(!drag)return;
  cancelAnimationFrame(frame);drag.x=e.clientX;drag.y=e.clientY;update();
  const {drop,ctx,n}=drag;reset();
  if(drop?.hit){change(()=>transferMedia(n,drop.hit.to,drop.hit.right),true);return}
  if(drop&&drop.row!==ctx.current)change(()=>{moveTo(ctx,drop.row,drop.after);return n},true);
 };
 grip.onpointercancel=grip.onlostpointercapture=reset;
 grip.onkeydown=e=>{
  if(!hover||!['ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();e.stopPropagation();
  const {ctx,n}=hover,after=e.key==='ArrowDown',dest=ctx.sets[ctx.sets.indexOf(ctx.current)+(after?1:-1)];
  if(dest){change(()=>{moveTo(ctx,dest,after);return n},true);grip.focus()}
 };
 document.addEventListener('pointermove',hoverNode);
 document.addEventListener('keydown',e=>{if(drag&&e.key==='Escape'){e.stopImmediatePropagation();reset()}},true);
 window.addEventListener('scroll',()=>{if(!drag)show(selected)},{passive:true});
 window.addEventListener('resize',()=>{if(!drag)show(selected)});
 window.addEventListener('blur',reset);
 return n=>{reset();show(n)};
}
let syncGrip;

// A shared caption stays with its two items. Individual captions and links travel with their media.
const rowCell=n=>pairOf(n)||unit(n);
const isRow=n=>has(n,'photo-row')||has(n,'strip');
function rowTarget(n){
 if(!isVisual(n)||!containing(n,'main')||group(n,'brand'))return false;
 const cell=rowCell(n);
 return all(cell).filter(isMedia).length===(has(cell,'photo-pair')?2:1);
}
function finishRow(row){
 if(!isRow(row))return;
 const cells=children(row),host=parent(row);
 if(!cells.length){detach(row);return}
 if(cells.length===1&&has(row,'photo-row')){
  if(has(row,'strip'))row.a.class=row.a.class.replace(/\s*photo-row\b/,'');
  else host.c[host.c.indexOf(row)]=cells[0];
 }
}
function beside(n,cells,right){
 const cell=rowCell(n),host=parent(cell);
 if(isRow(host)){
  if(!has(host,'photo-row'))host.a.class+=' photo-row';
  host.c.splice(host.c.indexOf(cell)+Number(right),0,...cells);
 }else{
  const row=el('div','photo-row',...(right?[cell,...cells]:[...cells,cell]));
  host.c[host.c.indexOf(cell)]=row;
 }
 return n;
}
function transferMedia(n,to,right){
 const cell=rowCell(n),old=parent(cell);
 if(cell===rowCell(to))return n;
 old.c.splice(old.c.indexOf(cell),1);
 beside(to,[cell],right);
 if(old!==parent(rowCell(to)))finishRow(old);
 return n;
}
function sideHit(n,x,y,edgesOnly){
 const img=document.elementsFromPoint(x,y).find(el=>el.matches('#canvas :is(img,video)[data-pick]'));
 if(!img)return;
 const to=list[+img.dataset.k];
 if(!rowTarget(to)||n&&rowCell(to)===rowCell(n))return;
 if(n&&(group(n,'photos')!==group(to,'photos')))return;
 const r=img.getBoundingClientRect(),fraction=(x-r.left)/r.width;
 if(edgesOnly&&fraction>.32&&fraction<.68)return;
 if(edgesOnly&&(y<r.top+r.height*.12||y>r.bottom-r.height*.12))return;
 return {to,right:fraction>=.5,r};
}
function markSide(line,{right,r}){
 Object.assign(line.style,{left:Math.max(0,(right?r.right:r.left)-2)+'px',top:r.top+'px',width:'4px',height:r.height+'px'});
 line.dataset.side=right?'Add right':'Add left';line.hidden=false;
}
function installMediaDrops(){
 const line=$('drop-line');
 let moving=null;
 function clear(){line.hidden=true;delete line.dataset.side;moving=null}
 canvas.addEventListener('dragstart',e=>{
  if(preview||busy)return;
  const img=e.target.closest(':is(img,video)[data-pick]');
  if(!img)return;
  const n=list[+img.dataset.k];
  if(!rowTarget(n))return;
  moving=n;e.dataTransfer.effectAllowed='move';
  e.dataTransfer.setData('application/x-editor-media','move');
 });
 for(const name of ['dragover','drop'])canvas.addEventListener(name,e=>{
  if(preview||busy||popup.open||!moving&&!Array.from(e.dataTransfer.types).includes('Files'))return;
  e.preventDefault();
  const hit=sideHit(moving,e.clientX,e.clientY,false);
  if(!hit){line.hidden=true;e.dataTransfer.dropEffect='none';return}
  if(name==='dragover'){
   e.dataTransfer.dropEffect=moving?'move':'copy';markSide(line,hit);return;
  }
  const from=moving;clear();
  if(from)change(()=>transferMedia(from,hit.to,hit.right),true);
  else{
   const items=Array.from(e.dataTransfer.files).filter(f=>/^(image|video)\//.test(f.type));
   if(!items.length)return notice('Drop photos or videos onto another photo or video.');
   select(hit.to);mediaDialog('media',hit.right?'right':'left',items);
  }
 });
 canvas.addEventListener('dragleave',e=>{if(!canvas.contains(e.relatedTarget))line.hidden=true});
 document.addEventListener('dragend',clear);
}
