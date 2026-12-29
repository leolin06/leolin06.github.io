import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,cpSync,readFileSync,rmSync,existsSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {compile,build,read} from './build.js';
import {handle} from './dev.js';
import {inspect,linkOK,mediaOK} from './src/shared.js';
import {prepareSave,extension} from './src/save.js';
import {github} from './src/github.js';

const input=()=>JSON.parse(read('portfolio.json'));
const draft=()=>'draft:'+crypto.randomUUID();
const minimal=()=>({'index.html':{title:'Test',description:'',body:[]}});
const png=()=>new Blob([readFileSync('assets/31.png')],{type:'image/png'});
function addImage(pages,path){
 const image={t:'img',a:{src:path,alt:'Photo'},c:[]};
 pages['index.html'].body.push(image);
 return image;
}
async function isolated(fn){
 const cwd=process.cwd(),tmp=mkdtempSync(join(tmpdir(),'portfolio-test-'));
 try{
  for(const file of ['portfolio.json','assets','src'])cpSync(file,join(tmp,file),{recursive:true});
  process.chdir(tmp);
  return await fn();
 }finally{process.chdir(cwd);rmSync(tmp,{recursive:true,force:true})}
}

test('static links, unlisted directory editor, minimal artifact and no local adapter',()=>isolated(()=>{
 const pages=input();
 const {files,assets}=compile(pages);
 const known=new Set([...Object.keys(files),...assets]);
 for(const [key,s] of Object.entries(files)){
  if(!key.endsWith('.html'))continue;
  assert.ok(s.includes('name="viewport"'));
  assert.doesNotMatch(s, /href="\/?editor\b/);
  for(const [,url] of s.matchAll(/ (?:src|href|poster)="([^"]+)"/g)){
   if(/^(https?:|mailto:|tel:|#)/.test(url))continue;
   assert.ok(known.has(url.split('#')[0]),key+' → '+url);
  }
 }
 writeFileSync('assets/private-test.png','unused');
 build();
 assert.match(read('dist/editor/index.html'),/noindex,nofollow/);
 assert.match(read('dist/editor/index.html'),/connect-src https:\/\/api.github.com/);
 assert.doesNotMatch(read('dist/editor/backend.js'),/\/api\/save/);
 for(const f of ['portfolio.json','dev.js','assets','private-test.png','src','.github'])assert.ok(!existsSync('dist/'+f));
 const original=addImage(pages,'31.png');
 original.photo={original:'private-test.png',turns:1,box:[0,0,1,1]};
 build(pages);
 assert.ok(!existsSync('dist/private-test.png'));
 original.photo.original='missing.png';
 assert.throws(()=>compile(pages),/Missing/);
}));

test('untrusted content, hidden fields and injection restricted before rendering',()=>{
 const p=minimal(),page=p['index.html'];
 const text='</title><script>bad()</script><img src=x onerror=bad()>';
 page.title=text;
 page.body=[{t:'p',a:{title:'" onfocus="bad()'},c:[text]}];
 const output=compile(p).files['index.html'];
 assert.ok(!output.includes(text)&&!output.includes('title="" onfocus='));
 assert.match(output,/&lt;script&gt;/);
 for(const bad of ['javascript:alert(1)','data:text/html,x','//attacker.invalid','java\tscript:x','blob:bad','../a.png','/editor/','uploads/bad.svg','draft:x']){
  assert.equal(linkOK(bad),false);
  assert.equal(mediaOK(bad),false);
 }
 for(const n of [
  {t:'script',a:{},c:[]},{t:'img',a:{onerror:'bad()'},c:[]},{t:'img',a:{src:'https://attacker.invalid/a'},c:[]},
  {t:'a',a:{href:'javascript:bad()'},c:[]},{t:'img',a:{src:draft()},c:[]},
  {t:'img',a:{},c:[],photo:{original:'../private.png',turns:0,box:[0,0,1,1]}},
  {t:'drawing',a:{},c:['hidden']},{t:'div',a:{},c:[],notes:'hidden'},
  {t:'iframe',a:{srcdoc:text},c:[]}
 ]){
  page.body=[n];assert.throws(()=>inspect(p));
 }
 page.body=[];page.draft='unpublished';assert.throws(()=>inspect(p));
 delete page.draft;page.title=sentinel();assert.throws(()=>inspect(p),/credentials/);
 assert.throws(()=>inspect({...p,'../index.html':page}));
});

test('media validation and one staged file per reference including originals, links and posters',async()=>{
 await assert.rejects(extension(new Blob(['<svg/>'],{type:'image/png'})));
 await assert.rejects(extension(new Blob(['<svg/>'],{type:'image/svg+xml'})));
 const p=minimal(),a=draft(),b=draft(),unused=draft();
 const image=addImage(p,a);
 image.photo={original:b,turns:2,box:[0,0,1,1]};
 p['index.html'].body.push({t:'a',a:{href:a},c:[]},{t:'video',a:{poster:a},c:[]});
 const files=new Map([a,b,unused].map(id=>[id,{file:png()}]));
 const plan=await prepareSave(p,files);
 assert.equal(plan.uploads.size,2);
 assert.equal(plan.unpublishedOriginals.length,1);
 const [photo,anchor,video]=plan.next['index.html'].body;
 assert.equal(photo.a.src,anchor.a.href);assert.equal(video.a.poster,anchor.a.href);
 assert.ok(plan.uploads.has(photo.photo.original));
 assert.doesNotMatch(plan.raw,/draft:/);
 assert.equal(image.a.src,a);assert.equal(files.get(a).stored,undefined);
 plan.remember();assert.equal((await prepareSave(p,files)).uploads.size,0);
});

test('local loopback editor validates uploads and rejects concurrent or foreign writes',()=>isolated(async()=>{
 const server=createServer(handle).listen(0,'127.0.0.1');
 await once(server,'listening');
 const origin='http://127.0.0.1:'+server.address().port;
 const get=(path,options)=>fetch(origin+path,options);
 try{
  assert.equal((await get('/editor')).status,200);
  assert.match(await (await get('/editor/backend.js')).text(),/hosted=false/);
  const {pages,version}=await (await get('/api/content')).json();
  pages['index.html'].title='Saved ✓';
  const id=draft();
  addImage(pages,id);
  const plan=await prepareSave(pages,new Map([[id,{file:png()}]]));
  const path=[...plan.uploads.keys()][0];
  function send(file,headers={}){
   const form=new FormData();
   form.set('version',version);form.set('pages',plan.raw);form.append(path,file,'media');
   return get('/api/save',{method:'POST',body:form,headers:{'X-Portfolio-Edit':'1',...headers}});
  }
  assert.equal((await send(png(),{origin:'https://example.org'})).status,403);
  assert.equal((await send(png(),{'X-Portfolio-Edit':'0'})).status,403);
  assert.equal((await send(new Blob(['bad'],{type:'image/png'}))).status,400);
  assert.ok(!existsSync('assets/'+path));
  assert.equal((await (await get('/api/content')).json()).version,version);
  const pair=await Promise.all([send(png()),send(png())]);
  assert.deepEqual(pair.map(x=>x.status).sort(),[200,409]);
  const res=await get('/'+path,{headers:{range:'bytes=0-19'}});
  assert.equal(res.status,206);
  assert.deepEqual(Buffer.from(await res.arrayBuffer()),readFileSync('assets/31.png').subarray(0,20));
  assert.match(await (await get('/')).text(),/<title>Saved ✓<\/title>/);
 }finally{server.close()}
}));

// Deliberately not a credential. No test sends a request to GitHub.
function sentinel(){return ['github','pat','unit_test_marker_only'].join('_')}
const oid=n=>n.toString(16).padStart(40,'0');
function mockGit(t){
 const api='https://api.github.com/repos/leolin06/leolin06.github.io/git/';
 const state={head:oid(1),writes:[],blobs:[],requests:0};
 const listing=[{path:'portfolio.json',sha:oid(3)},{path:'assets/Leo-Lin.svg',sha:oid(4)}];
 const json=data=>Response.json(data);
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  state.requests++;
  if(!url.startsWith(api)||url.includes(sentinel())||options.body?.includes(sentinel())||
     options.headers.Authorization!=='Bearer '+sentinel()||options.credentials!=='omit'||
     options.redirect!=='error'||options.cache!=='no-store'||options.referrerPolicy!=='no-referrer')state.leak=true;
  const endpoint=url.slice(api.length);
  const body=options.body&&JSON.parse(options.body);
  if(options.method!=='GET')state.writes.push({endpoint,body});
  if(state.fail)return new Response(sentinel(),{status:state.fail});
  if(endpoint==='ref/heads/main')return json({object:{sha:state.head}});
  if(endpoint==='commits/'+state.head)return json({tree:{sha:oid(2)}});
  if(endpoint==='trees/'+oid(2)+'?recursive=1')return json({tree:listing.map(v=>({...v,type:'blob',mode:'100644'}))});
  if(endpoint==='blobs/'+oid(3))return json(minimal());
  if(endpoint==='blobs'){
   state.blobs.push(Buffer.from(body.content,'base64'));
   if(state.failUpload&&state.blobs.length===2)return new Response(null,{status:413});
   return json({sha:oid(10+state.blobs.length)});
  }
  if(endpoint==='trees')return json({sha:oid(5)});
  if(endpoint==='commits'){
   if(state.moveDuringUpload)state.head=oid(7);
   return json({sha:oid(6)});
  }
  if(endpoint==='refs/heads/main'&&options.method==='PATCH'){
   if(state.race){state.head=oid(8);return new Response(null,{status:422})}
   state.head=body.sha;return json({object:{sha:state.head}});
  }
  throw Error('Unexpected endpoint');
 });
 t.after(()=>assert.ok(!state.leak));
 return state;
}
async function scenario(t){
 const state=mockGit(t),client=github();
 client.connect(sentinel());
 const {version,pages}=await client.load({'Leo-Lin.svg':oid(4)});
 pages['index.html'].title='Résumé ✓';
 const id=draft();
 addImage(pages,id);
 const plan=await prepareSave(pages,new Map([[id,{file:png()}]]));
 return {state,client,version,plan};
}
test('GitHub pinned source, UTF-8, binary media and one non-force branch update',async t=>{
 const {state,client,version,plan}=await scenario(t);
 const result=await client.save(version,plan);
 assert.equal(result.version,oid(6));
 assert.deepEqual(state.writes.map(x=>x.endpoint),['blobs','blobs','trees','commits','refs/heads/main']);
 const [, ,tree,commit,ref]=state.writes;
 assert.equal(tree.body.base_tree,oid(2));
 assert.deepEqual(tree.body.tree.map(i=>i.path),['assets/'+[...plan.uploads.keys()][0],'portfolio.json']);
 assert.deepEqual(commit.body.parents,[version]);
 assert.deepEqual(ref.body,{sha:oid(6),force:false});
 assert.deepEqual(state.blobs[0],readFileSync('assets/31.png'));
 assert.equal(state.blobs[1].toString(),plan.raw);
 client.disconnect();
 const count=state.requests;
 await assert.rejects(client.save(result.version,plan),/Connect/);
 assert.equal(state.requests,count);
});
test('missing or rejected credentials fail closed, response bodies never reflected',async t=>{
 const state=mockGit(t),client=github();
 assert.throws(()=>client.connect('invalid'));
 await assert.rejects(client.load({}),/Connect/);assert.equal(state.requests,0);
 for(const code of [401,403,404,429]){
  state.fail=code;client.connect(sentinel());
  await assert.rejects(client.load({}),e=>!e.message.includes(sentinel())&&e.status===code);
  if(code!==429)assert.equal(client.connected(),false);
 }
 assert.equal(state.writes.length,0);
});
for(const mode of ['stale','moveDuringUpload','race','failUpload']){
 test('GitHub save stops safely on '+mode,async t=>{
  const {state,client,version,plan}=await scenario(t);
  if(mode==='stale')state.head=oid(9);else state[mode]=true;
  await assert.rejects(client.save(version,plan),mode==='failUpload'?/413/:/main changed/);
  assert.equal(state.head,oid({stale:9,moveDuringUpload:7,race:8,failUpload:1}[mode]));
  if(mode==='stale')assert.equal(state.writes.length,0);
  if(mode!=='race')assert.ok(!state.writes.some(w=>w.endpoint==='refs/heads/main'));
  assert.equal(plan.uploads.size,1);
 });
}
