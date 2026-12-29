import {render,inspect,includeAbout,linkOK,mediaOK,draftID,looksSecret} from './shared.js';
import {prepareSave,checkFile} from './save.js';
import * as backend from './backend.js';

// Bind trusted controls once, before inserting any portfolio elements.
const ui=new Map(Array.from(document.querySelectorAll('[id]'),node=>[node.id,node]));
const $=id=>ui.get(id);
const canvas=$('canvas'), studio=$('studio'), popup=$('popup'), form=$('form');
let pages,version,page='index.html',saved='',preview=false,selected=null,controller,busy=false;
let list=[], parents=new Map(),clipboard,noticeTimer,expanded=new Set();
const undo=[],redo=[],files=new Map();
const text=n=>typeof n==='string'?n:n?.t==='drawing'?'':(n?.c||[]).map(text).join('').trim();
const has=(n,cls)=>n?.a?.class?.split(' ').includes(cls);
const isVisual=n=>['img','video'].includes(n?.t);
const isMedia=n=>isVisual(n)||has(n,'drawing');
const children=n=>(n?.c||[]).filter(x=>typeof x==='object');
const all=n=>[n,...children(n).flatMap(all)];
const find=(n,tag)=>all(n).find(v=>v.t===tag);
const byClass=(n,c)=>all(n).find(v=>has(v,c));
const tree=k=>({c:pages[k].body});
const el=(t,attrs={},...c)=>({t,a:typeof attrs==='string'?{class:attrs}:attrs,c:c.filter(v=>v!==null)});
const parent=n=>parents.get(n);
function closest(n,check){while(n){if(check(n))return n;n=parent(n)}}
const group=(n,cls)=>closest(n,v=>has(v,cls));
const containing=(n,t)=>closest(n,v=>v.t===t);
const target=n=>canvas.querySelector('[data-k="'+list.indexOf(n)+'"]');
const source=v=>files.get(v)?.url||backend.mediaURL(v);
const optionsForPage=()=>['index.html','experience.html',...Object.keys(pages).filter(k=>!['index.html','experience.html','about.html'].includes(k)),'about.html'].filter(k=>pages[k]);
const pageName=k=>k==='index.html'?'Projects':k==='experience.html'?'Résumé & Experience':k==='about.html'?'About':text(find(tree(k),'h1'))||pages[k].title.split(' | ')[0];
const navSnapshot=()=>({page,y:window.scrollY,data:JSON.stringify(pages),
 open:all(tree(page)).flatMap((n,i)=>expanded.has(n)?[i]:[])});
const dirty=()=>pages&&JSON.stringify(pages)!==saved;
function notice(t,link=false){
 clearTimeout(noticeTimer);const area=$('notice');area.hidden=false;area.textContent=t;
 if(link){const a=document.createElement('a');a.href='/'+page;a.target='_blank';a.rel='noopener';a.textContent='View page';area.append(a)}
 noticeTimer=setTimeout(()=>area.hidden=true,link?7000:4500);
}
function error(e){notice(e.message||String(e))}
function mark(n){list.push(n);return list.length-1}
function mapNodes(root){
 for(const n of children(root)){parents.set(n,root);mapNodes(n)}
}
function pickable(n){
 if(has(n,'portfolio-rule'))return true;
 if(group(n,'editor-callout'))return has(n,'editor-callout');
 if(isMedia(n))return !group(n,'brand');
 if(containing(n,'nav')||['button','summary','video','nav'].includes(n.t)||containing(n,'video'))return false;
 if(has(n,'explore'))return true;
 if(group(n,'explore')||group(n,'drawing'))return false;
 return !has(n,'projectlink')&&n.c.some(v=>typeof v==='string'&&v.trim())&&
  (['p','div','strong','b','small','span','li','a','figcaption','h1','h2','h3','dt','dd'].includes(n.t));
}
function renderCanvas(focus=null,reveal=false){
 controller?.abort();controller=new AbortController();list=[];parents=new Map();mapNodes(tree(page));
 selected=null;
 $('pages').replaceChildren(...optionsForPage().map(k=>new Option(pageName(k),k,false,k===page)));
 studio.classList.toggle('viewing',preview);
 $('preview').textContent=preview?'Back to edit':'Preview';
 $('preview').setAttribute('aria-pressed',String(preview));
 canvas.className=preview?'':'editing';
 canvas.innerHTML=mobile?'':render(pages[page],page,preview?null:mark,source);
 phoneView();
 if(preview){if(!mobile)enhance(canvas,controller.signal)}
 else{
  for(const tag of canvas.querySelectorAll('[data-k]')){
   const n=list[+tag.dataset.k];
   if(pickable(n)){
    tag.dataset.pick='';tag.tabIndex=0;
    if(tag.tagName==='VIDEO'){tag.controls=false;tag.draggable=true}
   }
   if(has(n,'tile')){
    const b=tag.querySelector('button.peek');if(!b)continue;
    const open=expanded.has(n);tag.classList.toggle('open',open);
    b.textContent=open?'Show summary':'Edit hover';
    b.setAttribute('aria-expanded',String(open));
   }
   if(n.t==='details'){
    tag.open=expanded.has(n);
    if(has(parent(n),'minor')){
     const b=button(tag.open?'Show summary':'Edit details',ev=>{ev.stopPropagation();togglePanel(n)});
     b.className='edit-details';
     b.setAttribute('aria-expanded',String(tag.open));
     tag.before(b);
    }
   }
  }
 }
 select(focus&&list.includes(focus)?focus:null);
 if(reveal&&selected)target(selected)?.scrollIntoView({block:'center',behavior:'instant'});
 releaseFiles();
}
function togglePanel(n){
 if(expanded.has(n))expanded.delete(n);else expanded.add(n);
 renderCanvas(find(n,has(n,'tile')?'h3':'strong'));
}
function button(text,fn){
 const b=document.createElement('button');b.type='button';b.textContent=text;b.addEventListener('click',fn);return b
}
let toolController;
function select(n,other=null){
 companion=other;
 canvas.querySelector('[data-companion]')?.removeAttribute('data-companion');
 if(other)target(other)?.setAttribute('data-companion','');
 canvas.querySelector('[data-selected]')?.removeAttribute('data-selected');
 selected=n;const hint=$('hint');
 hint.textContent='Select text or media to edit it. New content goes after your selection.';
 if(n){
  target(n)?.setAttribute('data-selected','');
  hint.textContent=(isRow(n)?'Media row':has(n,'portfolio-rule')?'Divider':has(n,'editor-callout')?'Callout':isMedia(n)?'Media':n.t==='section'?'Module':'Text')+' selected. ';
  const tile=group(n,'tile'),mod=group(n,'custom-module')||group(n,'stage');
  const row=closest(n,isRow);
  if(row&&row!==n&&children(row).length>1)hint.append(button('Select row',()=>select(row)));
  if(n.t==='video')hint.append(button('Play video',()=>playVideo(n)));
  if(has(mod,'custom-module'))hint.append(button('Layout',()=>layoutDialog(mod)));
  if(companion){
   hint.textContent='Two media items selected. ';
   hint.append(button('Caption',()=>sharedDialog(n,other)));
   if(n.t==='img'&&other.t==='img'){
    const both=mode=>change(()=>{for(const photo of [n,other])setWidth(photo,100,mode);return n});
    hint.append(button('Match width',()=>both('natural')),button('Fit both 4:3',()=>both('fit')),button('Fill both 4:3 (crop)',()=>both('fill')));
   }
  }else if(isVisual(n)){
   if(rowTarget(n))hint.append(button('+ Left',()=>mediaDialog('media','left')),button('+ Right',()=>mediaDialog('media','right')));
   if(n.t==='img')hint.append(button('Crop & rotate',()=>photoDialog(n)));
   const pair=pairOf(n);
   if(pair)hint.append(button('Shared caption',()=>sharedDialog(n,all(pair).find(v=>isVisual(v)&&v!==n))));
   else if(children(parent(unit(n))).some(v=>v!==unit(n)&&pairItems(n,all(v).find(isVisual)))){
    hint.append(' Ctrl/⌘-click an adjacent photo or video to share a caption. ');
   }
  }
  if(isMedia(n)&&!companion)hint.append(button('Caption',()=>mediaEdit(n,true)));
  const card=tile||group(n,'minor');
  if(card)hint.append(isExpanded(card)?' Adding to hover only. ':' New media also appears on hover. ');
  if(tile)hint.append(button('Open project',()=>go(find(tile,'a').a.href)));
  if(mod&&mod!==n)hint.append(button('Select module',()=>select(mod)));
  if(group(n,'minor'))hint.append(button('Remove project',()=>removeMinor(group(n,'minor'))));
  hint.append(button('Deselect',()=>select(null)));
 }
 toolController?.abort();toolController=new AbortController();mediaTools();syncGrip?.(companion?null:n);
 controls();
}
// Apply layout to the visible block, keeping captions and media together.
function layoutTarget(n){
 if(!n||!containing(n,'main')||group(n,'next')||group(n,'brand'))return;
 if(isVisual(n)||containing(n,'figcaption')||has(n,'pair-caption')){
  const row=closest(n,isRow);
  if(row)return row;
  if(group(n,'photos'))return group(n,'photos');
  return pairOf(n)||containing(n,'figure')||unit(n);
 }
 if(isRow(n)||has(n,'custom-module')||has(n,'stage')||has(n,'portfolio-rule')||has(n,'label'))return n;
 if(group(n,'design-note'))return group(n,'design-note');
 return closest(n,v=>['h1','h2','h3','p','li'].includes(v.t));
}
const blockWidth=n=>n?.a.class?.match(/\bblock-(standard|full|narrow)\b/)?.[1]||'auto';
const indentLevel=n=>Number(n?.a.class?.match(/\bblock-indent-([1-5])\b/)?.[1])||0;
function blockLayout(n,width,depth){
 const classes=(n.a.class||'').split(/\s+/).filter(c=>c&&!/^block-(standard|full|narrow|default|indent-[1-5])$/.test(c));
 if(width!=='auto')classes.push('block-'+width);
 else if(depth)classes.push('block-default');
 if(depth)classes.push('block-indent-'+depth);
 if(classes.length)n.a.class=classes.join(' ');else delete n.a.class;
}
function layoutControls(){
 const block=layoutTarget(selected),off=!block||busy||preview||!!companion;
 const depth=indentLevel(block);
 $('blockWidth').value=blockWidth(block);
 $('blockWidth').disabled=off;
 $('outdent').disabled=off||!depth;
 $('indent').disabled=off||depth>=5;
 $('depth').textContent=depth?String(depth):'';
}
function adjustLayout(width,step=0){
 const n=selected,block=layoutTarget(n);
 if(!block||companion)return;
 const depth=Math.min(5,Math.max(0,indentLevel(block)+step));
 const preset=width||blockWidth(block);
 change(()=>{
  blockLayout(block,preset,width==='auto'?0:depth);
  return n;
 });
}
$('blockWidth').onchange=e=>adjustLayout(e.target.value);
$('outdent').onclick=()=>adjustLayout(null,-1);
$('indent').onclick=()=>adjustLayout(null,1);

function controls(){
 layoutControls();
 const changed=dirty();
 $('state').textContent=busy?'Saving…':changed?(localState||'Unsaved changes'):'Saved';
 $('save').disabled=busy||!changed;
 $('save').textContent=busy?'Saving…':changed?'Save':'Saved';
 $('undo').disabled=busy||!undo.length||preview;
 $('redo').disabled=busy||!redo.length||preview;
 $('edit').disabled=!selected||isRow(selected)||has(selected,'portfolio-rule')||(selected.t==='section'&&!has(selected,'custom-module'));
 for(const id of ['copy','cut','remove','up','down'])$(id).disabled=!selected||!!companion;
 if(isRow(selected))$('copy').disabled=$('cut').disabled=$('remove').disabled=true;
 $('paste').disabled=false;
}
function isExpanded(card){
 return expanded.has(has(card,'minor')?find(card,'details'):card);
}
function activeGallery(card){
 return isExpanded(card)&&byClass(card,'hover-photos')||byClass(card,'photos');
}
// A legacy card uses one gallery until its first media edit. Snapshot only the
// affected galleries, and compare node identity so moving a photo never copies it.
function gallerySnapshots(){
 if(page!=='index.html')return [];
 const snapshots=[];
 for(const card of all(tree(page)).filter(n=>has(n,'tile')||has(n,'minor'))){
  const gallery=activeGallery(card),hover=byClass(card,'hover-photos');
  if(!gallery||gallery===hover)continue;
  snapshots.push({gallery,hover,host:parent(gallery),editingHover:isExpanded(card),
   before:hover?null:JSON.stringify(gallery),existing:new Set(all(gallery).filter(isVisual))});
 }
 return snapshots;
}
function syncGalleries(snapshots){
 for(const {gallery,hover,host,editingHover,before,existing} of snapshots){
  if(!host?.c.includes(gallery))continue;
  const added=n=>all(n).some(v=>isVisual(v)&&!existing.has(v));
  if(!hover){
   if(JSON.stringify(gallery)===before)continue;
   const copy=JSON.parse(before);
   const summary=editingHover?copy:gallery,detail=editingHover?gallery:copy;
   summary.a.class+=' summary-photos';
   detail.a.class+=' hover-photos';
   host.c.splice(host.c.indexOf(gallery),1,summary,detail);
   if(!editingHover&&added(gallery))detail.c=structuredClone(gallery.c);
   continue;
  }
  // Preserve existing hover order, edits and removals. A new row can be
  // copied whole, while an addition beside an old photo copies only itself.
  function mirror(node){
   if(!added(node))return;
   if(all(node).some(v=>existing.has(v)))children(node).forEach(mirror);
   else hover.c.push(structuredClone(node));
  }
  children(gallery).forEach(mirror);
 }
}
function change(action,reveal=false){
 if(busy||preview)return;
 const prev=navSnapshot();
 let next;
 try{
  const galleries=gallerySnapshots();
  const origin=group(selected,'photos')&&(group(selected,'tile')||group(selected,'minor'));
  next=action();
  syncGalleries(galleries);
  if(looksSecret(JSON.stringify(pages)))throw Error('Credentials cannot be pasted into portfolio content.');
  if(origin&&!next)next=find(origin,has(origin,'tile')?'h3':'strong');
 }
 catch(e){pages=JSON.parse(prev.data);page=prev.page;renderCanvas();throw e}
 if(prev.data!==JSON.stringify(pages)){
  undo.push(prev);if(undo.length>45)undo.shift();redo.length=0;checkpoint();
 }
 renderCanvas(next,reveal);
}
function restore(from,to){
 if(!from.length||busy||preview)return;
 to.push(navSnapshot());const prev=from.pop();
 pages=JSON.parse(prev.data);page=prev.page;
 const nodes=all(tree(page));
 expanded=new Set(prev.open.map(i=>nodes[i]));
 checkpoint();renderCanvas();window.scrollTo(0,prev.y);
}
function go(path){
 const [p,hash]=path.split('#');
 if(p&&!Object.hasOwn(pages,p))return;
 if(p&&p!==page){page=p;expanded.clear();renderCanvas()}
 if(hash){
  const dest=document.getElementById(hash);
  if(dest&&canvas.contains(dest))window.scrollBy(0,dest.getBoundingClientRect().top-studio.offsetHeight-12);
 }else window.scrollTo(0,0)
}
canvas.addEventListener('click',ev=>{
 const node=ev.target.closest('[data-pick]'),a=ev.target.closest('a'),peek=ev.target.closest('.peek');
 if(busy){ev.preventDefault();return}
 if(preview){
  if(a&&!ev.target.closest('video')){
   const url=a.getAttribute('href');
   if(url.startsWith('#')||Object.hasOwn(pages,url.split('#')[0])){ev.preventDefault();go(url)}
   else if(!url.startsWith('mailto:')){ev.preventDefault();window.open(a.href,'_blank','noopener')}
  }
  return;
 }
 ev.preventDefault();
 if(peek)return togglePanel(list[+peek.closest('.tile').dataset.k]);
 if(a&&(a.closest('nav,.next')||a.matches('.back')||ev.target.closest('.explore'))&&!ev.target.closest('.brand img')){
  const url=a.getAttribute('href');if(url.startsWith('#')||pages[url.split('#')[0]])return go(url)
 }
 if(node){
  const n=list[+node.dataset.k];
  if((ev.ctrlKey||ev.metaKey)&&isVisual(selected)&&isVisual(n))togglePair(n);
  else select(n);
  return;
 }
 const details=ev.target.closest('details');
 if(details)return togglePanel(list[+details.dataset.k]);
 select(null);
});
canvas.addEventListener('dblclick',ev=>{if(!preview&&selected&&ev.target.closest('[data-pick]'))edit()});
canvas.addEventListener('keydown',ev=>{
 if(!preview&&ev.key==='Enter'&&ev.target.hasAttribute('data-pick')){
  ev.preventDefault();select(list[+ev.target.dataset.k]);edit();
 }
});
$('pages').onchange=e=>go(e.target.value);
$('preview').onclick=()=>setPreview(preview?'':'desktop');
$('mobile').onclick=()=>setPreview(mobile?'desktop':'mobile');
$('undo').onclick=()=>restore(undo,redo);
$('redo').onclick=()=>restore(redo,undo);
$('cancel').onclick=()=>popup.close();
function dialog(title,spec,run,ok='Apply',info=''){
 $('dialogTitle').textContent=title;$('fields').replaceChildren();$('errors').textContent='';
 $('apply').hidden=!ok;$('apply').style.display=ok?'':'none';$('apply').textContent=ok;$('apply').classList.toggle('red',ok==='Delete');
 if(info){const p=document.createElement('p');p.textContent=info;$('fields').append(p)}
 const inputs={};
 for(const [name,label,kind='text',value='',required=false] of spec){
  const wrap=document.createElement('label');wrap.textContent=label;
  const input=document.createElement(kind==='area'?'textarea':kind==='select'?'select':'input');
  if(kind==='select')for(const [key,t] of value)input.add(new Option(t,key));
  else if(kind==='photo'||kind==='video'||kind==='media'){
   input.type='file';input.accept=kind==='photo'?'image/*':kind==='video'?'video/*':'image/*,video/*';
  }else{
   if(kind==='area')input.rows=Math.max(3,Math.min(10,Math.ceil(value.length/45)+1));
   input.value=value;
  }
  input.name=name;input.required=required;inputs[name]=input;wrap.append(input);$('fields').append(wrap);
 }
 form.onsubmit=e=>{
  e.preventDefault();if(!ok)return;
  try{
   const data={};for(const [k,v] of Object.entries(inputs))data[k]=v.type==='file'?v.files[0]:v.value;
   run(data);popup.close();
  }catch(e){$('errors').textContent=e.message}
 };
 if(!popup.open)popup.showModal();inputs[Object.keys(inputs)[0]]?.focus();
 return inputs;
}
function choices(title,items){
 dialog(title,[],null,'');
 for(const [name,action] of items){
  const b=button(name,()=>{popup.close();action()});b.className='choice';if(name.startsWith('Delete'))b.classList.add('danger');$('fields').append(b)
 }
}
function updateText(n,t){
 const idx=n.c.findIndex(c=>typeof c==='string'&&!!c.trim());
 if(idx>=0)n.c[idx]=t;
 else n.c=[t];
}
function stageFile(file){
 checkFile(file);
 const id='draft:'+crypto.randomUUID();
 files.set(id,{file,url:URL.createObjectURL(file)});
 return id
}
function releaseFiles(){
 if(!files.size)return;
 const current=JSON.stringify(pages),clip=JSON.stringify(clipboard||{});
 for(const [id,record] of files){
  if(current.includes(id)||clip.includes(id)||undo.some(v=>v.data.includes(id))||redo.some(v=>v.data.includes(id)))continue;
  URL.revokeObjectURL?.(record.url);files.delete(id);
 }
}
function makeMedia(src,alt,video){
 return video?el('video',{src,'aria-label':alt||'Project video',controls:'',muted:'',loop:'',playsinline:'',preload:'metadata'}):el('img',{src,alt:alt||'',loading:'lazy'});
}
function fromFile(f,alt){return makeMedia(stageFile(f),alt,f.type.startsWith('video/'))}
function mediaEdit(n,focusCaption=false){
 const figure=containing(n,'figure'),caption=children(figure).find(c=>c.t==='figcaption'&&!children(c).length);
 const specs=[['file','Replace photo or video (optional)','media'],['alt','Description for screen readers','text',n.a.alt||n.a['aria-label']||'']];
 if(!figure||!find(figure,'figcaption')||caption)specs.push(['caption','Caption (optional)','area',text(caption)]);
 let pasted=null;
 const inputs=dialog('Edit media',specs,data=>{
  if(pasted)data.file=pasted;
  const fresh=data.file?fromFile(data.file,data.alt):null;
  change(()=>{
   const old=n.a.src;
   if(fresh){
    const wrap=parent(n);
    if(wrap.t==='a'&&wrap.a.href===old){
     if(fresh.t==='video'){const outer=parent(wrap);outer.c[outer.c.indexOf(wrap)]=n}
     else wrap.a.href=fresh.a.src;
    }
    if(n.t==='img'&&fresh.t==='img'&&n.a.class)fresh.a.class=n.a.class;
    delete n.photo;Object.assign(n,fresh);
   }else if(n.t!=='div')n.a[n.t==='img'?'alt':'aria-label']=data.alt;
   if(data.caption!==undefined&&data.caption!==text(caption)){
    const value=data.caption.trim();
    if(caption&&!value){
     detach(caption);
     if(has(figure,'captioned-media')&&figure.c.length===1){
      const outer=parent(figure);
      outer.c[outer.c.indexOf(figure)]=figure.c[0];
     }
    }else if(caption)caption.c=[value];
    else if(value){
     const label=el('figcaption',{},value);
     if(figure)figure.c.push(label);
     else{
      // Keep a zoom link and its image together in one grid cell.
      const wrap=parent(n),linked=wrap.t==='a'&&!has(wrap,'projectlink');
      const outer=linked?parent(wrap):wrap;
      const item=linked&&outer.c.includes(wrap)?wrap:n;
      outer.c[outer.c.indexOf(item)]=el('figure','captioned-media',item,label);
     }
    }
   }
   return n;
  })
 });
 const view=document.createElement('div');$('fields').prepend(view);
 if(n.t==='img'&&!focusCaption&&$('fields').append){
  const open=button('Crop & rotate',()=>{
   popup.addEventListener('close',()=>photoDialog(n),{once:true});popup.close();
  });
  open.className='choice';
  for(const input of Object.values(inputs))input.addEventListener('input',()=>{open.disabled=true;open.textContent='Apply changes before cropping'});
  view.after(open);
 }
 if(focusCaption)inputs.caption?.focus();
 function show(src,video){
  const m=document.createElement(video?'video':'img');m.src=src;if(video)m.controls=true;view.replaceChildren(m)
 }
 if(n.a.src)show(source(n.a.src),n.t==='video');
 let previewURL;
 function release(){if(previewURL)URL.revokeObjectURL?.(previewURL);previewURL=null;view.replaceChildren()}
 popup.addEventListener('close',release,{once:true});
 function previewReplacement(f){
  release();
  if(f){previewURL=URL.createObjectURL(f);show(previewURL,f.type.startsWith('video/'))}
  else if(n.a.src)show(source(n.a.src),n.t==='video');
 }
 inputs.file.onchange=()=>{pasted=null;previewReplacement(inputs.file.files[0])};
 if(n.t==='img'||n.t==='video'){
  const panel=document.createElement('div');panel.className='paste-photos';
  const reset=button('Keep original',()=>{
   pasted=null;inputs.file.value='';previewReplacement(null);reset.remove();
  });
  inputs.file.parentElement.after(panel);
  pasteImages(panel,images=>{
   if(images.length!==1){$('errors').textContent='Paste one replacement photo at a time.';return}
   const f=images[0];
   if(!validPhoto(f))return;
   inputs.file.value='';pasted=f;previewReplacement(f);
   inputs.file.dispatchEvent(new Event('input'));panel.append(reset);
  });
 }
}
function edit(){
 const n=selected;if(!n||busy||isRow(n)||has(n,'portfolio-rule'))return;
 if(has(n,'custom-module'))return layoutDialog(n);
 if(n.t==='section')return;
 if(companion)return sharedDialog(n,companion);
 if(has(n,'pair-caption'))return sharedDialog(...all(pairOf(n)).filter(isVisual));
 if(isMedia(n))return mediaEdit(n);
 if(has(n,'editor-callout'))return calloutDialog(n);
 const original=n.c.find(c=>typeof c==='string'&&c.trim())||'';
 const spec=[['body','Text','area',original,true]];
 const style=textStyle(n);
 if(style)spec.unshift(styleField(style));
 if(n.t==='a')spec.push(['url','Destination (link or mailto: address)','text',n.a.href,true]);
 dialog(n.t==='a'?'Edit link':'Edit text',spec,data=>{
  if(data.url&&!linkOK(data.url))throw Error('Use an https://, mailto: or local page link.');
  change(()=>{
   const inFooter=!!containing(n,'footer'),tile=group(n,'tile');
   let peers=[n];
   if(inFooter)peers=Object.keys(pages).flatMap(k=>all(find(tree(k),'footer')).filter(x=>x.t===n.t&&text(x)===text(n)&&x.a.href===n.a.href));
   for(const v of peers){updateText(v,data.body);if(data.url)v.a.href=data.url}
   if(tile&&n===find(tile,'h3')&&has(parent(n),'projectlink'))rename(find(tile,'a').a.href,data.body);
   if(style&&data.kind&&data.kind!==style){
    const updated=textBlock(data.kind,data.body);
    blockLayout(updated,blockWidth(n),indentLevel(n));n.t=updated.t;n.a.class=updated.a.class;
   }
   if(n.t==='h1'&&isProject(page))rename(page,data.body);
   if(has(n,'lead')||has(n,'introtext')||n.t==='p'&&group(n,'intro'))pages[page].description=data.body;
   return n;
  })
 },'Apply',containing(n,'footer')?'Footer changes apply across the site.':'');
}
$('edit').onclick=edit;
function spliceAfter(container,ref,node){
 const i=container.c.indexOf(ref);
 container.c.splice(i<0?container.c.length:i+1,0,node);
}
function mainArea(){
 const main=find(tree(page),'main');
 return has(main,'fixture')?find(main,'article'):main;
}
function position(n){
 const area=mainArea();
 if(n&&containing(n,'main')){
  const module=group(n,'custom-module');
  if(module&&module!==n)return [module,closest(n,k=>parent(k)===module)];
  const panel=activePanel(n);
  if(panel)return [panel,closest(n,k=>parent(k)===panel)];
  const row=closest(n,v=>parent(v)===area);
  if(row&&!has(row,'next'))return [area,row];
 }
 const end=children(area).filter(v=>!has(v,'next')).at(-1);
 return [area,end];
}
function activePanel(n){
 const card=group(n,'tile')||group(n,'minor');
 if(!card)return null;
 return byClass(card,isExpanded(card)?'more':'brief');
}
function insertBlock(item,n=selected){
 if(item.t==='section'&&group(n,'tile')){
  page=find(group(n,'tile'),'a').a.href;
  n=null;
 }
 let [container,ref]=position(n);
 if(page==='about.html'&&container.t==='main'&&blockWidth(item)==='auto')blockLayout(item,'standard',0);
 if(has(container,'split')&&item.t!=='section'){
  const lane=byClass(container,item.t==='figure'||has(item,'photo-row')?'module-visual':'module-copy');
  ref=closest(n,k=>parent(k)===lane);container=lane;
 }
 if(item.t==='section'&&has(container,'custom-module'))spliceAfter(parent(container),container,item);
 else spliceAfter(container,ref,item);
 return item;
}
function figure(m,cap,cls='portfolio-media'){
 return el('figure',cls,m,cap?el('figcaption',{},cap):null);
}
function addMedia(m,caption='',n=selected){
 const card=group(n,'tile')||group(n,'minor');
 const gallery=card&&activeGallery(card);
 if(gallery){
  const item=has(card,'tile')?figure(m,caption,'fit'):caption?figure(m,caption,'captioned-media'):m;
  spliceAfter(gallery,closest(n,k=>parent(k)===gallery),item);
 }else insertBlock(figure(m,caption),n);
 return m;
}
function validPhoto(file){
 if(/^image\/(jpeg|png|gif|webp|avif)$/.test(file.type)&&file.size>0&&file.size<=40*1024*1024)return true;
 $('errors').textContent='Choose a JPG, PNG, WebP, AVIF or GIF up to 40 MB.';return false;
}
function pasteImages(panel,accept,cleanup){
 function add(files){
  const images=Array.from(files).filter(f=>f.type.startsWith('image/'));
  if(!images.length)return false;
  $('errors').textContent='';accept(images);return true;
 }
 const hint=document.createElement('span');
 hint.textContent='Press Ctrl+V or ⌘V anywhere in this dialog.';
 panel.append(hint);
 let closed=false;
 if(navigator.clipboard?.read){
  const paste=button('Paste image',async()=>{
   paste.disabled=true;
   try{
    const files=[];
    for(const item of await navigator.clipboard.read()){
     const type=item.types.find(t=>t.startsWith('image/'));
     if(type)files.push(await item.getType(type));
    }
    if(!closed&&!add(files))$('errors').textContent='Copy an image or screenshot first.';
   }catch{if(!closed)$('errors').textContent='Press Ctrl+V or ⌘V to paste directly.'}
   finally{paste.disabled=false}
  });
  panel.prepend(paste);
 }
 function onPaste(e){
  if(popup.open&&add(e.clipboardData?.files||[]))e.preventDefault();
 }
 popup.addEventListener('paste',onPaste);
 popup.addEventListener('close',()=>{
  closed=true;popup.removeEventListener('paste',onPaste);cleanup?.();
 },{once:true});
}
function mediaQueue(input,initial,kind){
 const queue=[],panel=document.createElement('div'),previews=document.createElement('div');
 panel.className='paste-photos';previews.className='photo-previews';
 previews.setAttribute('aria-live','polite');
 function add(files){
  $('errors').textContent='';
  for(const file of files){
   const video=file.type.startsWith('video/');
   if(video){
    if(kind==='photo'||!/^video\/(mp4|quicktime|webm)$/.test(file.type)||!file.size||file.size>40*1024*1024){
     $('errors').textContent='Choose an MP4, MOV or WebM up to 40 MB.';continue;
    }
   }else if(!validPhoto(file))continue;
   const row=document.createElement('div'),img=document.createElement(video?'video':'img');
   if(video){img.controls=true;img.muted=true;img.playsInline=true;img.preload='metadata'}
   const entry={file,url:URL.createObjectURL(file)};
   queue.push(entry);img.src=entry.url;img.alt=file.name||'Pasted image';
   const remove=button('Remove',()=>{
    queue.splice(queue.indexOf(entry),1);URL.revokeObjectURL(entry.url);row.remove();
    $('errors').textContent='';input.focus();
   });
   row.append(img,remove);previews.append(row);
  }
 }
 const cleanup=()=>{
  for(const video of previews.querySelectorAll?.('video')||[]){video.pause();video.removeAttribute('src');video.load()}
  for(const entry of queue)URL.revokeObjectURL(entry.url);
 };
 if(kind==='video')popup.addEventListener('close',cleanup,{once:true});
 else pasteImages(panel,add,cleanup);
 panel.append(previews);input.parentElement.after(panel);
 input.required=false;
 input.onchange=()=>{add(input.files);input.value=''};
 if(initial.length)add(initial);
 return queue;
}
function mediaDialog(kind,side='normal',initial=[]){
 const anchor=rowTarget(selected)?selected:null;
 const placements=[['normal','Default placement'],['left','Same row · left of selected item'],['right','Same row · right of selected item']];
 if(!anchor)placements.length=1;
 placements.push(['row','New row · side by side']);
 if(side!=='normal')placements.unshift(placements.splice(placements.findIndex(v=>v[0]===side),1)[0]);
 let queue;
 const gallery=group(selected,'tile')||group(selected,'minor');
 const inputs=dialog(kind==='media'?'Add photos or videos':kind==='photo'?'Add photo':'Add video',[
 ['file',kind==='media'?'Choose photos or videos':kind==='photo'?'Choose a photo':'Choose a video',kind],
 ['side','Placement','select',placements],
 ['alt','Description for screen readers'],
 ['caption','Caption (optional)']
 ],data=>{
  const chosen=queue.map(entry=>entry.file);
  if(!chosen.length)throw Error(kind==='video'?'Choose a video first.':kind==='media'?'Choose photos or videos first.':'Choose or paste a photo first.');
  const items=chosen.map(f=>fromFile(f,data.alt));
  change(()=>{
   if(data.side==='row'&&items.length>1){
    const row=el('div','photo-row',...items.map(m=>figure(m,data.caption,gallery?'fit':'portfolio-media')));
    const photos=gallery&&activeGallery(gallery);
    if(photos)spliceAfter(photos,closest(selected,k=>parent(k)===photos),row);
    else insertBlock(row);
    return items[0];
   }
   if(anchor&&['left','right'].includes(data.side)){
    beside(anchor,items.map(m=>figure(m,data.caption,gallery?'fit':'portfolio-media')),data.side==='right');
    return items[0];
   }
   const insertAfter=gallery?group(selected,'photos'):containing(selected,'main');
   const order=insertAfter?[...items].reverse():items;
   for(const item of order)addMedia(item,data.caption);
   return items[0];
  },true)
 },'Add', (gallery?(isExpanded(gallery)?'Add to hover only. ':'Add to both summary and hover. '):anchor?'Choose where to place the new media. ':selected?'Insert after this block. ':'Add at the end of this page. ')+'Select one or more files, up to 40 MB each.');
 inputs.file.multiple=true;
 queue=mediaQueue(inputs.file,initial,kind);
}
function calloutDialog(note){
 dialog(note?'Edit callout':'Add callout',[
  ['title','Heading (optional)','text',note?text(find(note,'h3')):''],
  ['body','Note or quote','area',note?text(find(note,'p')):'',true]
 ],d=>{
  if(!d.body.trim())throw Error('Enter a note or quote.');
  change(()=>{
   const block=el('div','design-note editor-callout editor-text',
    d.title.trim()?el('h3',{},d.title.trim()):null,el('p',{},d.body.trim()));
   if(note){note.c=block.c;return note}
   return insertBlock(block);
  },true);
 },note?'Apply':'Add');
}
const textStyles=[['p','Paragraph'],['h2','Heading'],['h3','Subheading'],['label','Subheader (blue label)']];
function textStyle(n){
 if(!containing(n,'main')||children(n).length||group(n,'design-note')||group(n,'projectlink')&&!has(n,'editor-text'))return;
 if(n.t==='div'&&has(n,'label'))return 'label';
 if(['p','h2','h3'].includes(n.t)&&(!n.a.class||has(n,'editor-text')||n.a.class.split(/\s+/).every(c=>c.startsWith('block-'))))return n.t;
}
function styleField(current,bullet=false){
 const options=bullet?[['li','Bullet'],...textStyles]:[...textStyles];
 return ['kind','Text style','select',options.sort((a,b)=>Number(b[0]===current)-Number(a[0]===current))];
}
function textBlock(kind,value){
 return kind==='label'?el('div','editor-text label',value):el(kind,'editor-text',value);
}
function addText(){
 const n=selected;
 const li=n?.t==='li'?n:null;
 dialog('Add text',[styleField(li?'li':'p',!!li),['body','Text','area','',true]],d=>{
  change(()=>{
   const item=textBlock(d.kind,d.body);
   if(d.kind==='li')spliceAfter(parent(li),li,item);
   else insertBlock(item);
   return item;
  },true)
 },'Add');
}
function moduleDialog(){
 const tile=group(selected,'tile');
 const location=tile?'Add a section to the end of “'+text(find(tile,'h3'))+'” and open its project page.':
  group(selected,'minor')?'Add a section to this short project.':'A section with a heading, text and optional media. Select an existing section first to insert it there.';
 dialog('Add module',[layoutField('stack'),['title','Heading','text','',true],['body','Text','area'],['file','Photo or video (optional)','media'],['caption','Media caption (optional)']],d=>{
  const m=d.file?fromFile(d.file,d.caption):null;
  change(()=>{
   const h=el('h2',{},d.title),section=el('section','custom-module',h,d.body?el('p',{},d.body):null,m?figure(m,d.caption):null);
   formatModule(section,d.layout);insertBlock(section);
   return h;
  },true)
 },'Add module',location);
}
function projectCards(){return all(tree('index.html')).filter(v=>has(v,'tile'))}
function cardFor(key){return projectCards().find(c=>find(c,'a')?.a.href===key)}
function isProject(k){return !!cardFor(k)}
function rename(k,title){
 const card=cardFor(k);if(!card||!pages[k])return;
 find(card,'h3').c=[title];find(card,'button').a['aria-label']='Preview '+title;
 const head=find(tree(k),'h1');if(head)head.c=[title];
 pages[k].title=title+' | Leo Lin';
 for(const name of Object.keys(pages)){
  for(const a of all(tree(name)).filter(v=>v.t==='a'&&v.a.href===k&&!has(v,'projectlink'))){
   if(!children(a).length)a.c=[(text(a).startsWith('Next project')?'Next project · ':'')+title];
  }
 }
}
function projectDialog(){
 dialog('Add project',[
 ['title','Project name','text','',true],['date','Team or organization and date'],['summary','Short summary','area','',true],['more','Hover details (optional)','area'],['cover','Cover photo (optional)','photo']
 ],d=>{
  const media=d.cover?fromFile(d.cover,d.title):null;
  change(()=>{
   const slug=d.title.trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,55).replace(/^-|-$/g,'')||'project';
   let key=slug+'.html',i=2;
   while(pages[key]||key==='editor.html')key=slug+'-'+(i++)+'.html';
   const id='more-'+key.slice(0,-5);
   const photos=el('div','photos',media?figure(media,'','fill'):null);
   const card=el('article','tile',
    el('a',{class:'projectlink',href:key},photos,d.date?el('small',{},d.date):el('small',{},''),
     el('h3',{},d.title),el('div','brief',el('p',{},d.summary)),el('div',{class:'more',id},el('p',{},d.more||d.summary)),
     el('strong','explore','View full project ',el('span',{'aria-hidden':'true'},'→'))),
    el('button',{class:'peek','aria-expanded':'false','aria-controls':id,'aria-label':'Preview '+d.title},el('span','cue')));
   const home=tree('index.html');byClass(home,'grid').c.push(card);
   const header=structuredClone(find(home,'header'));
   for(const item of all(header))delete item.a['aria-current'];
   const detail=el('main','wrap story',el('a',{class:'back',href:'index.html#projects'},'All projects'),
    d.date?el('small',{},d.date):null,el('h1',{},d.title),el('p','lead',d.summary),
    media?figure(structuredClone(media),''):null,el('div','next',el('a',{href:'index.html#projects'},'All projects')));
   pages[key]={title:d.title+' | Leo Lin',description:d.summary,body:[header,detail,structuredClone(find(home,'footer'))]};
   page=key;
  });
  window.scrollTo(0,0);notice('Project added to your draft. Add modules here or select Projects to edit its card.');
 },'Create project','Creates a homepage card and a full project page. You can add sections and media next.');
}
function detach(n,root=tree(page)){
 const p=parent(n)||all(root).find(k=>k.c.includes(n));
 if(!p)return;
 p.c.splice(p.c.indexOf(n),1);
}
function removeProject(k){
 dialog('Delete project?',[],()=>change(()=>{
  const c=cardFor(k);detach(c,tree('index.html'));
  delete pages[k];
  for(const name of Object.keys(pages)){
   const root=tree(name);
   for(const item of all(root).filter(v=>v.t==='a'&&v.a.href.split('#')[0]===k))detach(item,root)
  }
  page='index.html';expanded.clear();window.scrollTo(0,0);
 }),'Delete','Remove “'+pageName(k)+'”, its card and links to it? You can undo before or after saving in this tab.');
}
function removeMinor(n){
 dialog('Delete this project?',[],()=>change(()=>{
  const id=find(n,'details').a.id;
  detach(n);
  for(const name of Object.keys(pages)){
   const root=tree(name);
   for(const link of all(root).filter(v=>v.t==='a'&&v.a.href==='index.html#'+id))detach(link,root)
  }
 }),'Delete','Remove the short project from the homepage?');
}
function navFor(key){return find(find(tree(key),'header'),'nav')}
function topLinks(key){
 return children(navFor(key)).filter(v=>v.t==='a'&&!has(v,'brand')).map(v=>({
  label:text(v),href:v.a.href==='#projects'?'index.html#projects':v.a.href,outline:has(v,'contact')
 }));
}
function setTopLinks(links){
 for(const {label,href} of links){
  if(!label.trim()||!href||!linkOK(href))throw Error('Enter a label and a valid link for every item.');
  const [key,hash]=href.split('#');
  if(/^https?:\/\//i.test(href)){new URL(href);continue}
  if(/^(mailto:|tel:)/i.test(href))continue;
  const keys=key?[key]:Object.keys(pages);
  for(const k of keys){
   if(!Object.hasOwn(pages,k)||hash&&hash!=='top'&&!all(tree(k)).some(n=>n.a?.id===hash))throw Error('Destination unavailable for “'+label+'”.');
  }
 }
 for(const key of Object.keys(pages)){
  const nav=navFor(key),brand=byClass(nav,'brand');
  nav.a['data-slot']='custom-navigation';
  nav.c=brand?[brand]:[];
  for(const {label,href,outline} of links){
   const attrs={href:key==='index.html'&&href==='index.html#projects'?'#projects':href};
   if(outline)attrs.class='contact';
   if(href===key||key==='index.html'&&href==='index.html#projects')attrs['aria-current']='page';
   nav.c.push(el('a',attrs,label));
  }
 }
}
function editTopBar(){
 const links=topLinks(page);
 const targets=[['index.html','Home'],['index.html#projects','Projects section'],['#contact','Contact section'],
  ...optionsForPage().filter(k=>k!=='index.html').map(k=>[k,pageName(k)]),['custom','Custom link…']];
 dialog('Edit top bar',[],()=>{
  const result=links.map(v=>({...v,label:v.label.trim(),href:v.href.trim()}));
  change(()=>{setTopLinks(result);return null});
 },'Apply','Changes apply to every page. The logo stays linked to Home.');
 const rows=document.createElement('div');rows.className='nav-rows';
 const add=button('+ Add link',()=>{links.push({label:'',href:'index.html',outline:false});draw();rows.lastChild.querySelector('input').focus()});
 add.className='choice';$('fields').append(rows,add);
 function draw(){
  rows.replaceChildren();
  links.forEach((link,i)=>{
   const row=document.createElement('div');row.className='nav-edit-row';
   const label=document.createElement('input'),destination=document.createElement('select'),url=document.createElement('input');
   label.value=link.label;label.placeholder='Link label';label.required=true;label.setAttribute('aria-label','Link label '+(i+1));
   label.oninput=()=>link.label=label.value;
   for(const [k,name] of targets)destination.add(new Option(name,k));
   destination.setAttribute('aria-label','Destination '+(i+1));
   destination.value=targets.some(([k])=>k===link.href)?link.href:'custom';
   url.placeholder='https://… or mailto:…';url.setAttribute('aria-label','Custom destination '+(i+1));
   url.hidden=destination.value!=='custom';url.value=url.hidden?'':link.href;
   url.oninput=()=>link.href=url.value;
   destination.onchange=()=>{
    url.hidden=destination.value!=='custom';
    link.href=url.hidden?destination.value:url.value;
    if(!url.hidden)url.focus();
   };
   const tools=document.createElement('div'),outline=document.createElement('label'),box=document.createElement('input');
   box.type='checkbox';box.checked=link.outline;box.onchange=()=>link.outline=box.checked;
   outline.append(box,'Outline');tools.append(outline);
   for(const step of [-1,1]){
    const b=button(step<0?'↑':'↓',()=>{swap(links,link,links[i+step]);draw()});
    b.disabled=!links[i+step];b.setAttribute('aria-label',(step<0?'Move earlier ':'Move later ')+link.label);tools.append(b);
   }
   const remove=button('Remove',()=>{links.splice(i,1);draw()});remove.className='danger';tools.append(remove);
   row.append(label,destination,url,tools);rows.append(row);
  });
 }
 draw();
}
$('topbar').onclick=editTopBar;
function manage(){
 const k=group(selected,'tile')?find(group(selected,'tile'),'a').a.href:page;
 const choicesList=[];
 if(isProject(k)){
  choicesList.push(['Edit project name and date',()=>{
   const card=cardFor(k),sm=find(card,'small');
   dialog('Project details',[['title','Name','text',pageName(k),true],['when','Organization and date','text',text(sm)]],d=>change(()=>{
    rename(k,d.title);
    const main=find(tree(k),'main'),link=find(card,'a');
    if(sm)sm.c=[d.when];else spliceAfter(link,byClass(link,'photos'),el('small',{},d.when));
    const date=children(main).find(v=>v.t==='small');
    if(date)date.c=[d.when];
    else if(d.when&&!has(main,'fixture'))spliceAfter(main,byClass(main,'back'),el('small',{},d.when));
   }))
  }],['Move card earlier',()=>moveCard(k,-1)],['Move card later',()=>moveCard(k,1)],['Delete project',()=>removeProject(k)])
 }else if(page==='index.html') choicesList.push(['Add a new project',projectDialog]);
 choicesList.push(['Open saved page in a new tab',()=>window.open('/'+k,'_blank','noopener')],['Discard unsaved edits',()=>{
  dialog('Discard edits?',[],()=>{pages=JSON.parse(saved);if(!pages[page])page='index.html';undo.length=redo.length=0;checkpoint();renderCanvas()},'Discard','Restore your last saved version on all pages?');
 }]);
 choices(pageName(k),choicesList);
}
function moveCard(k,delta){
 const cards=projectCards(),c=cardFor(k),other=cards[cards.indexOf(c)+delta];
 if(!other)return notice('Already at the end in that direction.');
 change(()=>{
  const a=byClass(tree('index.html'),'grid').c;
  swap(a,c,other);page='index.html';return find(c,'h3')
 },true);
}
function swap(arr,left,right){
 const a=arr.indexOf(left),b=arr.indexOf(right);if(a<0||b<0)return;
 [arr[a],arr[b]]=[arr[b],arr[a]];
}
function unit(n){
 if(isMedia(n)){
  if(has(parent(n),'project-thumbnail'))return parent(n);
  const fig=containing(n,'figure');
  if(fig&&(!has(fig,'demo')||!has(n,'drawing')))return fig;
  if(parent(n).t==='a'&&!has(parent(n),'projectlink'))return parent(n)
 }
 return n
}
function move(delta){
 if(!selected||companion)return;
 const ctx=moveGroup(selected);
 if(ctx){
  const dest=ctx.sets[ctx.sets.indexOf(ctx.current)+delta];
  if(!dest)return notice('No adjacent block to move past.');
  return change(()=>{moveTo(ctx,dest,delta>0);return selected},true);
 }
 let n=pairOf(selected)||unit(selected);
 const card=group(n,'tile');
 if(card&&!group(n,'photos')&&n.t!=='li'&&!has(n,'editor-text'))return moveCard(find(card,'a').a.href,delta);
 if(has(parent(n),'strip')&&children(parent(n)).length===1)n=parent(n);
 let p=parent(n);if(!p)return;
 const peers=children(p).filter(item=>!has(item,'next')&&!has(item,'back')&&!['dt','dd'].includes(item.t));
 const other=peers[peers.indexOf(n)+delta];
 if(!other||!peers.includes(n))return notice('No adjacent block to move past.');
 change(()=>{swap(p.c,n,other);return selected},true);
}
function removeNode(n){
 const item=unit(n),p=parent(item),pair=pairOf(n);
 if(pair&&(has(n,'pair-caption')||isMedia(n))){
  const host=parent(pair);unpair(pair);
  if(isMedia(n))host.c.splice(host.c.indexOf(item),1);
  finishRow(host);
  return;
 }
 if(item.t==='section'&&item.a.id){
  for(const link of all(tree(page)).filter(l=>l.t==='a'&&l.a.href==='#'+item.a.id)){
   detach(parent(link).t==='li'?parent(link):link);
  }
 }
 if(['dt','dd'].includes(item.t)){
  const siblings=children(p);const matching=siblings[siblings.indexOf(item)+(item.t==='dt'?1:-1)];
  if(matching)detach(matching);
 }
 detach(item);
 if(isRow(p)){finishRow(p);return}
 if(p.t==='ul'&&!children(p).length){
  if(p.t==='ul'&&parent(p).t==='dd')removeNode(parent(p));else detach(p);
 }
}
function protect(n){
 if(n?.t==='h1'||(n?.t==='h3'&&has(parent(n),'projectlink'))||has(n,'explore')){notice('Use Edit to rename this title or Page options to delete its project.');return true}
 return false;
}
function remove(){
 const n=selected;if(!n||companion||isRow(n)||protect(n))return;
 const field=fieldPair(n);
 const info=field?'Remove “'+text(field[0])+'” and its description, including all bullets?':'This only affects the draft until you save.';
 dialog('Delete '+(has(n,'portfolio-rule')?'divider':has(n,'editor-callout')?'callout':isMedia(n)?'media':n.t==='section'?'module':field?'field':'text')+'?',[],()=>change(()=>removeNode(n)),'Delete',info);
}
$('manage').onclick=manage;
$('up').onclick=()=>move(-1);$('down').onclick=()=>move(1);$('remove').onclick=remove;
for(const b of document.querySelectorAll('[data-add]'))b.onclick=()=>{
 const kind=b.dataset.add;
 if(kind==='divider')change(()=>insertBlock(el('div',{class:'portfolio-rule editor-text','aria-label':'Section divider'})),true);
 else if(kind==='callout')calloutDialog();else if(kind==='text')addText();else if(kind==='module')moduleDialog();else if(kind==='project')projectDialog();else mediaDialog(kind);
};
function fieldPair(n){
 if(n?.t!=='dt'&&n?.t!=='dd')return;
 const siblings=children(parent(n)),i=siblings.indexOf(n)-(n.t==='dd'?1:0);
 if(siblings[i]?.t==='dt'&&siblings[i+1]?.t==='dd')return siblings.slice(i,i+2);
}
function copySelection(cut=false,e){
 const n=selected;if(!n||companion||isRow(n)||busy||preview||cut&&protect(n))return;
 const field=fieldPair(n);
 if(field&&(cut||n.t==='dt')){
  const bullets=all(field[1]).filter(v=>v.t==='li');
  const body=bullets.length?bullets.map(v=>'• '+text(v)).join('\n'):text(field[1]);
  clipboard={field:structuredClone(field),value:text(field[0])+'\n'+body};
 }else if(isMedia(n)){
  const fig=containing(n,'figure');
  clipboard={media:structuredClone(n),caption:fig?text(find(fig,'figcaption')):''};
 }else if(n.t==='section'||has(n,'editor-callout')||has(n,'portfolio-rule'))clipboard={block:structuredClone(n)};
 else clipboard={value:text(n),tag:has(n,'label')?'label':n.t,width:blockWidth(n),indent:indentLevel(n)};
 const raw=clipboard.value??(clipboard.media?.a.src?new URL(source(clipboard.media.a.src),document.baseURI).href:text(n));
 clipboard.raw=raw;
 if(e?.clipboardData){
  e.preventDefault();e.clipboardData.setData('text/plain',raw);
  e.clipboardData.setData('application/x-leo-block','internal')
 }else if(clipboard.value)navigator.clipboard?.writeText(raw).catch(()=>{});
 if(cut){
  const ref=field?.[0]||unit(n),seq=children(parent(ref)),i=seq.indexOf(ref);
  const prev=field?(seq[i-2]||seq[i+2]||find(group(n,'tile')||group(n,'minor'),'h3')):seq[i-1];
  change(()=>{removeNode(n);return prev&&pickable(prev)?prev:null});
 }
 notice(cut?'Cut. Select a destination and paste.':'Copied. Select a destination and paste.');
}
function pasteBlock(clip){
 if(!clip||busy||preview||!pages)return;
 if(looksSecret(clip.value))return notice('Clear your clipboard before pasting portfolio text.');
 change(()=>{
  if(clip.media)return addMedia(structuredClone(clip.media),clip.caption);
  if(clip.field){
   const [label,body]=structuredClone(clip.field);
   const panel=activePanel(selected);
   if(panel){
    let dl=find(panel,'dl');
    if(!dl){dl=el('dl');panel.c.push(dl)}
    const after=fieldPair(containing(selected,'dd')||selected)?.[1];
    spliceAfter(dl,after,label);spliceAfter(dl,label,body);
    return label;
   }
   return insertBlock(el('div','editor-field',el('h3',{},text(label)),el('div',{},...body.c)));
  }
  if(clip.block){
   const block=structuredClone(clip.block);
   for(const n of all(block))delete n.a.id;
   return insertBlock(block);
  }
  if(clip.value){
   const n=selected;
   if(n?.t==='li'){const item=el('li',{},clip.value);spliceAfter(parent(n),n,item);return item}
   const item=textBlock(['h2','h3','label'].includes(clip.tag)?clip.tag:'p',clip.value);
   if(clip.width)blockLayout(item,clip.width,clip.indent);
   return insertBlock(item)
  }
 },true);
}
function pasteFile(f){
 try{const m=fromFile(f,'');change(()=>addMedia(m),true)}catch(e){error(e)}
}
async function pasteExternal(){
 try{
  if(navigator.clipboard?.read){
   for(const item of await navigator.clipboard.read()){
    const mime=item.types.find(t=>t.startsWith('image/'));
    if(mime)return pasteFile(await item.getType(mime));
    if(item.types.includes('text/plain'))return pasteBlock({value:await (await item.getType('text/plain')).text()});
   }
  }else if(navigator.clipboard?.readText)return pasteBlock({value:await navigator.clipboard.readText()});
 }catch{}
 notice('Press Ctrl+V or ⌘V to paste, or use + Photo.');
}
$('copy').onclick=()=>copySelection();$('cut').onclick=()=>copySelection(true);
$('paste').onclick=()=>{
 if(!clipboard)return pasteExternal();
 if(!navigator.clipboard?.read&&!navigator.clipboard?.readText)return pasteBlock(clipboard);
 const kind=clipboard.media?'media':clipboard.block?'module':clipboard.field?'field':'text';
 choices('Paste',[['Paste '+kind+' copied in the editor',()=>pasteBlock(clipboard)],['Paste from device clipboard',pasteExternal]]);
};
for(const name of ['copy','cut'])document.addEventListener(name,e=>{
 if(!popup.open&&!preview&&selected&&window.getSelection().isCollapsed)copySelection(name==='cut',e)
});
document.addEventListener('paste',e=>{
 if(looksSecret(e.clipboardData?.getData('text/plain'))){
  e.preventDefault();notice('Use the connection dialog for credentials. Clear your clipboard.');return;
 }
 if(popup.open||preview||busy||!pages)return;
 const file=e.clipboardData?.files[0],s=e.clipboardData?.getData('text/plain');
 e.preventDefault();
 if(file)pasteFile(file);
 else if(clipboard&&(s===clipboard.raw||e.clipboardData?.getData('application/x-leo-block')))pasteBlock(clipboard);
 else if(s)pasteBlock({value:s});
});
document.addEventListener('keydown',e=>{
 if(popup.open||preview||busy||!pages)return;
 const k=e.key.toLowerCase();
 if(e.target.matches('input,textarea,select')&&!e.ctrlKey&&!e.metaKey)return;
 if(e.altKey&&selected&&['arrowup','arrowdown'].includes(k)&&!e.target.matches('input,select,textarea')){
  e.preventDefault();move(k==='arrowup'?-1:1);return;
 }
 if(e.ctrlKey||e.metaKey){
  if(k==='s'){e.preventDefault();saveDraft()}
  if(k==='z'||k==='y'){e.preventDefault();(k==='y'||e.shiftKey?$('redo'):$('undo')).click()}
 }else if(k==='escape')select(null);
 else if(k==='delete'&&selected)remove();
});
function status(text){$('state').textContent=text;$('save').textContent=text}
const failure=$('save-error');
$('dismiss').onclick=()=>failure.hidden=true;
async function saveDraft(){
 if(!dirty()||busy)return;
 failure.hidden=true;
 busy=true;controls();canvas.inert=true;studio.inert=true;studio.setAttribute('aria-busy','true');
 try{
  const plan=await prepareSave(pages,files);
  const result=await backend.save(version,plan,status);
  version=result.version;
  plan.remember();
  pages=plan.next;saved=JSON.stringify(pages);checkpoint();expanded.clear();renderCanvas();
  if(backend.hosted)notice('Committed '+version.slice(0,7)+' to main. Check Actions for deployment. Pages may still show the previous version.',true);
  else notice('Saved. Refresh the portfolio to see your changes.',true);
 }catch(e){
  failure.querySelector('span').textContent=e.message;
  failure.hidden=false;
 }
 finally{busy=false;canvas.inert=false;studio.inert=false;studio.removeAttribute('aria-busy');controls()}
}
$('save').onclick=saveDraft;
window.addEventListener('beforeunload',e=>{if(dirty()){e.preventDefault();e.returnValue=''}});
let mobile=false;
function setPreview(mode){
 mobile=mode==='mobile';preview=!!mode;renderCanvas();window.scrollTo(0,0);
}
function phoneView(){
 const phone=$('phone'),frame=phone.querySelector('iframe');
 phone.hidden=!mobile;canvas.hidden=mobile;
 $('mobile').setAttribute('aria-pressed',String(mobile));
 $('mobile').textContent=mobile?'Desktop':'Mobile';
 if(!mobile){frame.onload=null;frame.removeAttribute('srcdoc');return}
 frame.onload=()=>{
  const doc=frame.contentDocument;
  if(!doc?.body?.children.length)return;
  enhance(doc,controller.signal);
  doc.addEventListener('click',e=>{
   const a=e.target.closest('a');if(!a||e.target.closest('video'))return;
   const path=a.getAttribute('href'),[key,hash]=path.split('#');
   e.preventDefault();
   if(!key||Object.hasOwn(pages,key)){
    if(key&&key!==page){
     if(hash)frame.addEventListener('load',()=>frame.contentDocument.getElementById(hash)?.scrollIntoView(),{once:true});
     page=key;expanded.clear();renderCanvas();return
    }
    if(hash)doc.getElementById(hash)?.scrollIntoView();else frame.contentWindow.scrollTo(0,0);
   }else window.open(a.href,'_blank','noopener');
  });
 };
 frame.srcdoc='<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="stylesheet" href="/portfolio.css"></head><body id="top">'+render(pages[page],page,null,source)+'</body></html>';
}
function playVideo(n){
 select(n);dialog('Video preview',[],null,'');
 const v=document.createElement('video');
 v.className='video-player';v.src=source(n.a.src);v.controls=true;v.playsInline=true;
 $('fields').append(v);$('cancel').textContent='Close';
 popup.addEventListener('close',()=>{v.pause();v.removeAttribute('src');v.load();$('cancel').textContent='Cancel'},{once:true});
 v.play().catch(()=>{});
}
const imageWidth=n=>Number(n.a.class?.match(/\bportfolio-width-(\d+)\b/)?.[1])||0;
function frameMode(n){
 return has(n,'frame-fill')?'fill':has(n,'frame-fit')?'fit':'natural';
}
function setWidth(n,value,mode=frameMode(n)){
 const cls=(n.a.class||'').split(/\s+/).filter(c=>c&&c!=='portfolio-sized'&&!/^portfolio-width-\d+$/.test(c)&&!/^frame-(fit|fill)$/.test(c));
 if(value){
  cls.push('portfolio-sized','portfolio-width-'+value);
  if(mode==='fit'||mode==='fill')cls.push('frame-'+mode);
 }
 if(cls.length)n.a.class=cls.join(' ');else delete n.a.class;
}
function frameChoice(n,apply){
 const choice=document.createElement('select');
 choice.className='frame-choice';choice.setAttribute('aria-label','Image frame');
 for(const [value,title] of [['natural','Natural proportions'],['fit','4:3 · Fit whole image'],['fill','4:3 · Fill and crop']]){
  const option=document.createElement('option');option.value=value;option.textContent=title;choice.append(option);
 }
 choice.value=frameMode(n);choice.onchange=()=>apply(choice.value);
 return choice;
}
// Measure the actual full-width slot, including grid gaps and nested link wrappers.
function fullSlot(img){
 const original=img.className,temp={a:{class:original}};
 setWidth(temp,100);
 img.className=temp.a.class;
 const width=img.getBoundingClientRect().width;
 img.className=original;
 return width||img.parentElement.clientWidth||1;
}
function mediaTools(){
 const layer=$('media-tools');layer.replaceChildren();
 if(preview)return;
 let measure;
 const anchors=[];
 const observer=new ResizeObserver(place);
 toolController.signal.addEventListener('abort',()=>observer.disconnect(),{once:true});
 function place(){
  measure?.();
  for(const [node,control,resize] of anchors){
   const r=node.getBoundingClientRect();
   control.hidden=!r.width||!r.height||getComputedStyle(node).visibility==='hidden';
   const x=resize?r.right:r.left+6,y=resize?r.top+r.height/2:r.top+6;
   control.style.left=(scrollX+Math.min(x,document.documentElement.clientWidth-(resize?46:115)))+'px';
   control.style.top=(scrollY+y)+'px';
  }
 }
 function anchor(node,control,resize=false){
  anchors.push([node,control,resize]);layer.append(control);observer.observe(node);
 }
 observer.observe(canvas);observer.observe(studio);
 canvas.addEventListener('load',place,{capture:true,signal:toolController.signal});
 window.addEventListener('resize',place,{signal:toolController.signal});
 for(const v of canvas.querySelectorAll('video[data-pick]')){
  const n=list[+v.dataset.k];anchor(v,button('▶ Play video',()=>playVideo(n)));
 }
 const n=selected;
 if(n?.t==='img'&&!companion){
  const img=target(n),handle=button('↔',()=>slider.focus()),slider=document.createElement('input');
  handle.className='resize-photo';handle.title='Drag to resize image';handle.setAttribute('aria-label',handle.title);
  anchor(img,handle,true);
  slider.type='range';slider.min=10;slider.max=100;slider.setAttribute('aria-label','Image width in percent');
  const label=document.createElement('span');label.className='size-readout';
  const limit=x=>Math.min(100,Math.max(10,Math.round(x)));
  const startWidth=base=>imageWidth(n)||limit(100*img.clientWidth/base);
  const original=img.className;
  let showing=imageWidth(n);
  slider.value=startWidth(fullSlot(img));
  const choice=frameChoice(n,mode=>commit(imageWidth(n)||100,mode));
  $('hint').append(slider,label,button('100%',()=>commit(100)),choice,button('Reset size',()=>commit(0)));
  measure=()=>{
   const r=img.getBoundingClientRect();
   const size=Math.round(r.width)+' × '+Math.round(r.height)+' px';
   const next=(showing?showing+'%':'Auto')+' · '+size;
   if(label.textContent!==next)label.textContent=next;
  };
  function show(value){
   const temp={a:{class:original}};setWidth(temp,value);img.className=temp.a.class||'';
   showing=value;handle.textContent=value+'%';slider.value=value;place();
  }
  function commit(value,mode){change(()=>{setWidth(n,value,mode);return n})}
  slider.oninput=()=>show(+slider.value);
  slider.onchange=()=>{commit(+slider.value);$('hint').querySelector('input')?.focus()};
  let drag;
  handle.onpointerdown=e=>{
   if(e.button!==0)return;
   handle.setPointerCapture(e.pointerId);
   const base=fullSlot(img);
   drag={x:e.clientX,width:startWidth(base),base};
  };
  handle.onpointermove=e=>{
   if(!drag||!handle.hasPointerCapture(e.pointerId))return;
   const dx=e.clientX-drag.x;
   if(Math.abs(dx)>2||drag.moved){drag.moved=true;show(limit(drag.width+200*dx/drag.base))}
  };
  handle.onpointerup=()=>{if(drag?.moved)commit(+slider.value);drag=null};
  handle.onpointercancel=()=>{drag=null;img.className=original;select(n)};
 }
 place();
 return observer;
}
const layouts=[['stack','Stacked'],['right','Two columns · media right'],['left','Two columns · media left']];
function layoutField(current){
 return ['layout','Layout','select',[...layouts].sort((a,b)=>Number(b[0]===current)-Number(a[0]===current))];
}
function formatModule(mod,layout){
 const nodes=mod.c.flatMap(n=>has(n,'module-copy')||has(n,'module-visual')?n.c:[n]);
 const visual=nodes.filter(n=>n.t==='figure'||has(n,'photo-row')||has(n,'photo-pair')||isMedia(n));
 const copy=nodes.filter(n=>!visual.includes(n));
 mod.a.class=(mod.a.class||'').split(' ').filter(c=>!['split','visual-first'].includes(c)).join(' ');
 mod.c=nodes;
 if(layout!=='stack'&&layout){
  mod.a.class+=' split'+(layout==='left'?' visual-first':'');
  mod.c=[el('div','module-copy',...copy),el('div','module-visual',...visual)];
 }
}
function layoutDialog(mod){
 dialog('Module layout',[layoutField(has(mod,'visual-first')?'left':has(mod,'split')?'right':'stack')],d=>{
  change(()=>{formatModule(mod,d.layout);return mod},true)
 },'Apply','Two columns stack on phones. Add a photo or video to show the media column.');
}
$('keys').onclick=()=>{
 dialog('Keyboard shortcuts',[],null,'');
 const help=document.createElement('p');help.className='key-list';
 help.textContent=['Ctrl / ⌘ + S    Save','Ctrl / ⌘ + Z    Undo','Ctrl / ⌘ + Shift + Z    Redo','Ctrl / ⌘ + X, C, V    Cut, copy, paste','Ctrl / ⌘ + click    Select adjacent photos or videos','Drag a photo or video onto another    Place left or right','Drag the six dots    Reorder content','Alt + ↑ / ↓    Move selection','Enter    Edit focused content','Delete    Remove selection','Esc    Deselect or close'].join('\n');
 $('fields').append(help);
};
// Keep a recovery snapshot for this browser. The live version remains authoritative.
let draftDB,draftKey,localState='',writeNumber=0;
function draftError(){
 localState='Local backup unavailable';controls();
 notice('Browser storage unavailable. Save your changes before closing.');
}
function checkpoint(){
 if(!draftDB||!pages)return;
 const id=++writeNumber;
 try{
  const tx=draftDB.transaction('drafts','readwrite'),store=tx.objectStore('drafts');
  const changed=dirty(),raw=JSON.stringify(pages);
  if(changed){
   const media=[...files].filter(([key])=>raw.includes(key)).map(([key,r])=>[key,r.file]);
   store.put({version,page,raw,media,time:Date.now()},draftKey);
  }else store.delete(draftKey);
  localState=changed?'Backing up…':'';
  tx.oncomplete=()=>{if(id===writeNumber){localState=changed?'Draft saved locally':'';controls()}};
  tx.onabort=()=>{if(id===writeNumber)draftError()};
 }catch{draftError()}
}
async function recoverDraft(){
 try{
  draftKey=crypto.randomUUID();
  draftDB=await new Promise((resolve,reject)=>{
   const req=indexedDB.open(backend.hosted?'portfolio-editor-main':'portfolio-editor',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('drafts');
   req.onsuccess=()=>resolve(req.result);req.onerror=req.onblocked=reject;
  });
  const options=await new Promise((resolve,reject)=>{
   const req=draftDB.transaction('drafts','readwrite').objectStore('drafts').openCursor(),rows=[];
   req.onerror=reject;req.onsuccess=()=>{
    const c=req.result;if(!c)return resolve(rows);
    if(c.value.version===version&&c.value.raw!==saved)rows.push([c.key,c.value]);
    else if(c.value.time<Date.now()-7*86400000)c.delete();
    c.continue();
   };
  });
  if(!options.length)return;
  options.sort((a,b)=>b[1].time-a[1].time);
  choices('Unsaved work on this device',[
   ...options.map(([key,d])=>['Restore draft · '+new Date(d.time).toLocaleString(),()=>{
    try{
     const next=JSON.parse(d.raw),media=new Map(d.media);
     inspect(next,media);
     if(typeof d.page!=='string'||!Object.hasOwn(next,d.page))throw Error();
     for(const [id,file] of media){
      if(!draftID(id))throw Error();
      checkFile(file);
     }
     for(const [id,file] of media)files.set(id,{file,url:URL.createObjectURL(file)});
     undo.push(navSnapshot());draftKey=key;pages=includeAbout(next);page=d.page;localState='Draft saved locally';renderCanvas();
    }catch{notice('This recovery record is invalid. Reopen the latest saved version.')}
   }]),
   ['Keep editing the saved version',()=>{}],
   ['Delete local drafts',()=>{
    const store=draftDB.transaction('drafts','readwrite').objectStore('drafts');
    for(const [key] of options)store.delete(key);
   }]
  ]);
 }catch{draftError()}
}

async function start(){
 syncGrip=installReorder();installMediaDrops();
 studio.inert=true;
 try{
  const data=await backend.load();
  inspect(data.pages);
  pages=data.pages;version=data.version;saved=JSON.stringify(pages);
  renderCanvas();await recoverDraft();studio.inert=false;
 }catch(e){$('state').textContent='Unavailable';$('hint').textContent=e.message||'Could not open your portfolio. Refresh to try again.'}
}
start();
