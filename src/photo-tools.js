// Coordinates are fractions of the rotated original, so rotations never resample a previous edit.
function turnCrop([x,y,w,h],dir){
 return dir>0?[1-y-h,x,h,w]:[y,1-x-w,h,w];
}
function drawPhoto(ctx,picture,turns,box,width,height){
 const [x,y,w,h]=box,W=width/w,H=height/h;
 ctx.save();
 ctx.translate(W*(.5-x),H*(.5-y));
 ctx.rotate(turns*Math.PI/2);
 const a=turns%2?H:W,b=turns%2?W:H;
 ctx.drawImage(picture,-a/2,-b/2,a,b);
 ctx.restore();
}
function photoSource(n,src){
 const link=parent(n);
 if(link?.t==='a'&&link.a.href===n.a.src)link.a.href=src;
 n.a.src=src;
}
function photoDialog(n){
 const original=n.photo?.original||n.a.src;
 if(!mediaOK(original)&&!files.has(original))return notice('Original image unavailable.');
 const picture=new Image(),full=[0,0,1,1];
 let turns=n.photo?.turns||0,box=n.photo?.box?.slice()||full.slice(),drag;
 dialog('Crop & rotate',[],null,'Apply','Drag across the image to crop. Drag inside the selection to move it, or use its corners to resize.');
 const surface=document.createElement('canvas'),ctx=surface.getContext('2d');
 surface.className='crop-view';surface.setAttribute('aria-label','Crop selection');
 const bar=document.createElement('div'),size=document.createElement('output');
 bar.className='crop-actions';
 const width=()=>turns%2?picture.naturalHeight:picture.naturalWidth;
 const height=()=>turns%2?picture.naturalWidth:picture.naturalHeight;
 const dimensions=()=>[Math.max(1,Math.round(width()*box[2])),Math.max(1,Math.round(height()*box[3]))];
 const clamp=(x,hi=1)=>Math.min(hi,Math.max(0,x));
 function paint(){
  if(!picture.naturalWidth)return;
  const scale=Math.min(1400/width(),950/height());
  const W=surface.width=Math.max(1,Math.round(width()*scale)),H=surface.height=Math.max(1,Math.round(height()*scale));
  drawPhoto(ctx,picture,turns,full,W,H);
  const [x,y,w,h]=box.map((v,i)=>v*(i%2?H:W));
  ctx.fillStyle='#071a32a8';ctx.beginPath();ctx.rect(0,0,W,H);ctx.rect(x,y,w,h);ctx.fill('evenodd');
  ctx.strokeStyle='white';ctx.lineWidth=3;ctx.strokeRect(x,y,w,h);
  ctx.lineWidth=1;ctx.strokeStyle='#ffffff99';
  for(const f of [1/3,2/3]){
   ctx.beginPath();ctx.moveTo(x+w*f,y);ctx.lineTo(x+w*f,y+h);ctx.moveTo(x,y+h*f);ctx.lineTo(x+w,y+h*f);ctx.stroke();
  }
  ctx.fillStyle='white';
  for(const u of [x,x+w])for(const v of [y,y+h])ctx.fillRect(u-10,v-10,20,20);
  size.textContent=dimensions().join(' × ')+' px';
 }
 function rotate(dir){turns=(turns+dir+4)%4;box=turnCrop(box,dir);paint()}
 bar.append(button('↶ 90°',()=>rotate(-1)),button('↷ 90°',()=>rotate(1)),
  button('Clear crop',()=>{box=full.slice();paint()}),button('Reset original',()=>{turns=0;box=full.slice();paint()}),size);
 $('fields').append(surface,bar);
 function point(e){
  const r=surface.getBoundingClientRect();
  return [clamp((e.clientX-r.left)/r.width),clamp((e.clientY-r.top)/r.height)];
 }
 surface.onpointerdown=e=>{
  if(!picture.naturalWidth||drag||e.button!==0)return;
  const [u,v]=point(e),[x,y,w,h]=box,r=surface.getBoundingClientRect();
  const corner=[x,x+w].find(a=>Math.abs(a-u)*r.width<15),edge=[y,y+h].find(a=>Math.abs(a-v)*r.height<15);
  const resize=corner!==undefined&&edge!==undefined;
  const move=!resize&&(w<.99999||h<.99999)&&u>x&&u<x+w&&v>y&&v<y+h;
  drag={id:e.pointerId,u:resize?(corner===x?x+w:x):u,v:resize?(edge===y?y+h:y):v,move,box};
  surface.setPointerCapture(e.pointerId);
 };
 surface.onpointermove=e=>{
  if(!drag||drag.id!==e.pointerId)return;
  const [a,b]=point(e),{u,v,move,box:[x,y,w,h]}=drag;
  if(move)box=[clamp(x+a-u,1-w),clamp(y+b-v,1-h),w,h];
  else if(Math.abs(a-u)>.01&&Math.abs(b-v)>.01)box=[Math.min(a,u),Math.min(b,v),Math.abs(a-u),Math.abs(b-v)];
  paint();
 };
 surface.onpointerup=()=>drag=null;
 surface.onpointercancel=()=>{if(drag)box=drag.box;drag=null;paint()};
 $('apply').disabled=true;
 picture.onload=()=>{paint();$('apply').disabled=false};
 picture.onerror=()=>{$('errors').textContent='Could not load the original photo.'};
 picture.src=source(original);
 popup.addEventListener('close',()=>{picture.onload=picture.onerror=null;$('apply').disabled=false},{once:true});
 form.onsubmit=async e=>{
  e.preventDefault();if($('apply').disabled)return;
  if(!turns&&box.every((v,i)=>Math.abs(v-full[i])<1e-7)){
   change(()=>{photoSource(n,original);delete n.photo;return n});popup.close();return;
  }
  $('apply').disabled=true;$('errors').textContent='';
  const token=form.onsubmit,edit={original,turns,box:box.slice()};
  try{
   const out=document.createElement('canvas'),[w,h]=dimensions();
   out.width=w;out.height=h;
   drawPhoto(out.getContext('2d'),picture,turns,box,w,h);
   const blob=await new Promise(resolve=>out.toBlob(resolve,'image/webp',.97));
   if(!popup.open||form.onsubmit!==token)return;
   if(!blob)throw Error('Could not export this size. Try a smaller crop.');
   const src=stageFile(blob);
   change(()=>{n.photo=edit;photoSource(n,src);return n});
   popup.close();
  }catch(err){$('errors').textContent=err.message}
  finally{if(form.onsubmit===token)$('apply').disabled=false}
 };
}

// A pair occupies one grid row. Individual figures and zoom links stay intact.
let companion=null;
function pairOf(n){return group(n,'photo-pair')}
function pairItems(a,b){
 if(!a||!b||a===b||!isVisual(a)||!isVisual(b))return;
 const one=unit(a),two=unit(b),host=parent(one);
 if(!host||host!==parent(two)||one===two)return;
 if(pairOf(a))return [one,two];
 if(!['strip','photo-row','photos','custom-module','module-visual'].some(k=>has(host,k))&&!['main','article'].includes(host.t))return;
 const nodes=children(host),i=nodes.indexOf(one),j=nodes.indexOf(two);
 if(Math.abs(i-j)===1)return i<j?[one,two]:[two,one];
}
function unpair(pair){
 const host=parent(pair);
 host.c.splice(host.c.indexOf(pair),1,...children(pair).filter(c=>!has(c,'pair-caption')));
}
function setShared(a,b,value){
 const pair=pairOf(a),items=pairItems(a,b);
 if(!items)return;
 if(pair){
  if(value)byClass(pair,'pair-caption').c=[value];else unpair(pair);
 }else if(value){
  const host=parent(items[0]),first=host.c.indexOf(items[0]);
  host.c.splice(host.c.indexOf(items[1]),1);
  host.c[first]=el('div','photo-pair',...items,el('span','pair-caption',value));
 }
 return a;
}
function sharedDialog(a,b){
 const pair=pairOf(a);
 dialog('Shared caption',[['caption','Caption under both items','area',pair?text(byClass(pair,'pair-caption')):'']],d=>{
  change(()=>setShared(a,b,d.caption.trim()));
 },'Apply','Individual captions stay in place. Clear this field to remove the shared caption.');
 const examples=document.createElement('div');examples.className='pair-preview';
 for(const n of [a,b]){
  const item=document.createElement(n.t);
  if(n.t==='video'){
   item.controls=true;item.muted=true;item.playsInline=true;item.preload='metadata';
   if(n.a.poster)item.poster=source(n.a.poster);
   popup.addEventListener('close',()=>item.pause(),{once:true});
  }else item.alt=n.a.alt||'';
  item.src=source(n.a.src);examples.append(item);
 }
 $('fields').prepend(examples);
}
function togglePair(n){
 if(selected===n||companion===n){select(selected);return}
 if(!pairItems(selected,n))return notice('Choose adjacent photos or videos in the same gallery or section.');
 select(selected,n);
}
