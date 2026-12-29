import {drawings} from './drawings.js';

// Shared by the build, the local server and the browser. Repository JSON and
// browser recovery records are data, never markup, code or arbitrary URLs.
const tags=new Set('header nav a img main section div h1 h2 h3 p span b strong small button figure figcaption article dl dt dd ul ol li footer details summary video'.split(' '));
const attrs=new Set('id class alt title href src poster width height loading controls muted loop playsinline preload aria-label aria-labelledby aria-describedby aria-hidden aria-expanded aria-current aria-controls data-doc data-slot'.split(' '));
export const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
function only(v,keys){
 return v!==null&&typeof v==='object'&&!Array.isArray(v)&&(!keys||Object.keys(v).every(k=>keys.includes(k)));
}
export const looksSecret=s=>/(?:github_pat_|gh[pousr]_)[a-z0-9_]{12,}/i.test(s);
export const draftID=s=>typeof s==='string'&&/^draft:[a-f0-9-]{36}$/.test(s);
export function linkOK(s){
 return typeof s==='string'&&!/[\x00-\x1f\x7f]/.test(s)&&(
  /^(?:https?:\/\/|mailto:|tel:)/i.test(s)||/^(?:[a-z0-9_-]+\.html)?(?:#[a-z0-9_-]+)?$/i.test(s)||mediaOK(s));
}
export function mediaOK(s){
 return typeof s==='string'&&(s==='Leo-Lin.svg'||s==='wordmark.svg'||
  /^(?:(?:media|uploads)\/)?[\w-]+\.(?:png|jpg|jpeg|webp|avif|gif|mp4|webm|mov)$/i.test(s));
}
export function render(page,key,mark,resolve,originals){
 let count=0;
 function node(n,depth=0){
  if(typeof n==='string')return esc(n);
  if(!only(n,['t','a','c','photo'])||depth>36||++count>16000||!Array.isArray(n.c)||!only(n.a))throw Error('Invalid block');
  if(n.t==='drawing'){
   if(n.photo!==undefined||n.c.length||Object.keys(n.a).length)throw Error('Invalid drawing');
   const svg=drawings[key]||drawings['index.html'];
   return resolve?svg.replace('href="31.png"',()=> 'href="'+esc(resolve('31.png'))+'"'):svg;
  }
  if(!tags.has(n.t))throw Error('Unknown element');
  if(n.photo!==undefined){
   const p=n.photo;
   if(n.t!=='img'||!only(p,['original','turns','box'])||!(mediaOK(p.original)||(resolve&&draftID(p.original)))||
      ![0,1,2,3].includes(p.turns)||!Array.isArray(p.box)||p.box.length!==4||
      !p.box.every(x=>Number.isFinite(x)&&x>=-1e-7&&x<=1.000001)||p.box[2]<=0||p.box[3]<=0)throw Error('Invalid crop');
   originals?.add(p.original);
  }
  let a=mark?' data-k="'+mark(n)+'"':'';
  for(let [k,v] of Object.entries(n.a)){
   if(!attrs.has(k)||typeof v!=='string')throw Error('Invalid property');
   if(k==='id'&&!/^[\w-]+$/.test(v))throw Error('Invalid element ID');
   if(['href','poster','src'].includes(k)){
    if(!(k==='href'?linkOK(v):mediaOK(v))&&!(resolve&&draftID(v)))throw Error('Invalid link or media');
    if(resolve)v=resolve(v);
   }
   a+=' '+k+'="'+esc(v)+'"';
  }
  if(n.t==='img'){
   if(n.c.length)throw Error('Invalid image');
   return '<img'+a+'>';
  }
  const row=n.a.class?.split(/\s+/).includes('photo-row');
  const body=n.c.map(v=>{
   const html=node(v,depth+1);
   return row&&v.t==='img'?'<span class="media-cell">'+html+'</span>':html;
  }).join('');
  return '<'+n.t+a+'>'+body+'</'+n.t+'>';
 }
 return page.body.map(v=>node(v)).join('');
}

// Validate every page before the editor walks even one of them. Only the two
// checked-in logos may be SVG. Draft references require an actual staged file.
export function inspect(pages,drafts){
 if(!only(pages)||!Object.hasOwn(pages,'index.html'))throw Error('Missing home page');
 const raw=JSON.stringify(pages,null,2)+'\n';
 if(looksSecret(raw))throw Error('Remove credentials from portfolio text before saving.');
 if(new TextEncoder().encode(raw).length>8000000)throw Error('Portfolio JSON exceeds 8 MB. Reduce content before saving.');
 const bodies={},assets=new Set(['Leo-Lin.svg']),originals=new Set();
 function check(v){
  if(draftID(v)&&!drafts.has(v))throw Error('Missing draft media. Reattach the file.');
  return v;
 }
 for(const [key,p] of Object.entries(pages)){
  if(!/^[\w-]+\.html$/.test(key)||key.toLowerCase()==='editor.html')throw Error('Invalid page name');
  if(!only(p,['title','description','body'])||typeof p.title!=='string'||typeof p.description!=='string'||!Array.isArray(p.body))throw Error('Invalid page');
  const body=render(p,key,null,drafts?check:null,originals);
  for(const [,url] of body.matchAll(/ (?:href|src|poster)="([^"]+)"/g)){
   if(mediaOK(url))assets.add(url);
   const dest=url.split('#')[0];
   if(/^[\w.-]+\.html$/i.test(dest)&&!Object.hasOwn(pages,dest))throw Error(key+' links to missing '+dest);
  }
  bodies[key]=body;
 }
 if(drafts)originals.forEach(check);
 return {bodies,assets,originals,raw};
}
// Older saved portfolios have a separate copy of the original header on each page.
export function includeAbout(pages){
 if(!pages['about.html'])return pages;
 for(const [key,page] of Object.entries(pages)){
  const nav=page.body.find(n=>n.t==='header')?.c.find(n=>n.t==='nav');
  if(!nav||nav.a['data-slot']==='custom-navigation'||nav.c.some(n=>n.a?.href==='about.html'))continue;
  const at=nav.c.findIndex(n=>n.a?.href==='#contact');
  const a={href:'about.html'};
  if(key==='about.html')a['aria-current']='page';
  nav.c.splice(at<0?nav.c.length:at,0,{t:'a',a,c:['About Me']});
 }
 return pages;
}
