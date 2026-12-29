function enhance(root,signal){
const document=root.ownerDocument||root,window=document.defaultView;
const matchMedia=window.matchMedia.bind(window);
root.querySelector('.print-page')?.addEventListener('click',()=>window.print());
for(const v of root.querySelectorAll('video'))v.addEventListener('click',e=>e.stopPropagation());
const tiles=[...root.querySelectorAll('.tile')];
let active;
function closePreview(){
 if(!active)return;
 active.classList.remove('open');
 active.style.height='';
 const button=active.querySelector('button');
 button.setAttribute('aria-expanded','false');
 button.replaceChildren(Object.assign(document.createElement('span'),{className:'cue'}));
 active=null;
}
function preview(tile){
 if(active===tile)return;
 closePreview();
 active=tile;
 tile.style.height=tile.offsetHeight+'px';
 tile.classList.add('open');
 const button=tile.querySelector('button');
 button.setAttribute('aria-expanded','true');
 button.textContent='Close';
}
for(const tile of tiles){
 const button=tile.querySelector('button');
 tile.addEventListener('pointerenter',e=>{
  if(e.pointerType==='mouse' && matchMedia('(hover:hover) and (min-width:721px)').matches)preview(tile);
 });
 tile.addEventListener('pointerleave',e=>{
  if(e.pointerType==='mouse' && active===tile)closePreview();
 });
 tile.querySelector('a').addEventListener('focus',e=>{
  if(e.target.matches(':focus-visible'))preview(tile);
 });
 tile.addEventListener('focusout',e=>{
  if(active===tile && !tile.contains(e.relatedTarget))closePreview();
 });
 button.addEventListener('click',()=>active===tile?closePreview():preview(tile));
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')closePreview()},{signal});
document.addEventListener('pointerdown',e=>{if(active&&!active.contains(e.target))closePreview()},{signal});
window.addEventListener('resize',closePreview,{signal});
for(const panel of root.querySelectorAll('.minor details')){
 const region=panel.closest('.minor');
 let transient=false;
 region.addEventListener('pointerenter',event=>{
  if(event.pointerType==='mouse' && !panel.open){
   transient=true;
   panel.open=true;
  }
 });
 region.addEventListener('pointerleave',()=>{
  if(transient)panel.open=false;
  transient=false;
 });
 panel.querySelector('summary').addEventListener('click',()=>{transient=false});
 panel.addEventListener('keydown',e=>{if(e.key==='Escape')panel.open=false});
}

}
