// Local-only editor. No upload or editing endpoint is deployed to Pages.
import {fileURLToPath} from "node:url";
import {createServer} from 'node:http';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,existsSync,renameSync,mkdirSync,unlinkSync,realpathSync} from 'node:fs';
import {compile,editor,read,requireAsset} from './build.js';
import {resolve} from 'node:path';
import {mediaOK} from './src/shared.js';
import {extension,mediaTypes} from './src/save.js';

const types={css:'text/css',js:'text/javascript',svg:'image/svg+xml',...mediaTypes};
function snapshot(){
 const raw=read('portfolio.json');
 return {pages:JSON.parse(raw),version:createHash('sha256').update(raw).digest('hex')};
}
async function collect(req,limit){
 const chunks=[];let size=0;
 for await(const chunk of req){
  size+=chunk.length;
  if(size>limit)throw Error('File too large');
  chunks.push(chunk);
 }
 return Buffer.concat(chunks);
}
// Validate the complete multipart request before touching disk. Unique new
// files become reachable through a single JSON rename. Roll back I/O failures.
async function transaction(req){
 const bytes=await collect(req,180*1024*1024);
 const form=await new Response(bytes,{headers:{'Content-Type':req.headers['content-type']}}).formData();
 const pages=JSON.parse(form.get('pages')),version=form.get('version'),pending=new Map();
 for(const [path,file] of form){
  if(path==='pages'||path==='version')continue;
  if(!/^uploads\/[a-f0-9-]{36}\.[a-z0-9]+$/.test(path)||pending.has(path)||
     !path.endsWith('.'+await extension(file)))throw Error('Invalid media upload');
  pending.set(path,Buffer.from(await file.arrayBuffer()));
 }
 const {required}=compile(pages,pending);
 for(const path of pending.keys())if(!required.has(path))throw Error('Unreferenced media upload');
 if(version!==snapshot().version)return null;
 const temp='portfolio-'+randomUUID()+'.tmp',created=[];
 try{
  if(pending.size){
   mkdirSync('assets/uploads',{recursive:true});
   if(realpathSync('assets/uploads')!==resolve('assets/uploads'))throw Error('Unsafe uploads folder');
  }
  for(const [path,data] of pending){
   writeFileSync('assets/'+path,data,{flag:'wx'});
   created.push('assets/'+path);
  }
  writeFileSync(temp,JSON.stringify(pages,null,2)+'\n',{flag:'wx'});
  created.push(temp);
  renameSync(temp,'portfolio.json');
 }catch(e){
  for(const item of created)unlinkSync(item);
  throw e;
 }
 return snapshot().version;
}
export async function handle(req,res){
 const send=(status,value,type='text/plain')=>{
  res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY'});
  res.end(value);
 };
 const json=data=>send(200,JSON.stringify(data),'application/json');
 try{
  const host=req.headers.host;
  if(!/^(127\.0\.0\.1|localhost):\d+$/.test(host)||req.headers['sec-fetch-site']==='cross-site'||
     (req.headers.origin&&req.headers.origin!=='http://'+host))return send(403,'Local access only');
  let key=new URL(req.url,'http://'+host).pathname.slice(1)||'index.html';
  if(req.method==='POST'){
   if(req.headers['x-portfolio-edit']!=='1')return send(403,'Editor required');
   if(key==='api/save'){
    const version=await transaction(req);
    if(!version)return send(409,'The file changed. Copy your edits before reloading.');
    return json({version});
   }
  }
  if(!['GET','HEAD'].includes(req.method))return send(405,'Unsupported method');
  if(key==='api/content')return json(snapshot());
  if(['editor','editor/','editor.html'].includes(key))key='editor/index.html';
  if(mediaOK(key)&&existsSync('assets/'+key)){
   requireAsset(key);
   const bytes=readFileSync('assets/'+key),type=types[key.split('.').pop().toLowerCase()];
   res.setHeader('Accept-Ranges','bytes');
   const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'');
   if(range){
    const start=Number(range[1]),end=Math.min(Number(range[2]||bytes.length-1),bytes.length-1);
    if(start>end)return send(416,'Invalid range');
    res.setHeader('Content-Range',`bytes ${start}-${end}/${bytes.length}`);
    res.setHeader('Content-Length',end-start+1);
    return send(206,bytes.subarray(start,end+1),type);
   }
   res.setHeader('Content-Length',bytes.length);
   return send(200,bytes,type);
  }
  const files=key.startsWith('editor')?editor():compile(snapshot().pages).files;
  if(Object.hasOwn(files,key))return send(200,files[key],types[key.split('.').pop()]||'text/html; charset=utf-8');
  send(404,'Not found');
 }catch(e){
  send(400,e instanceof SyntaxError||e instanceof TypeError?'Invalid save request. Reload the editor.':e.message);
 }
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const port=Number(process.env.PORT||8080);
 createServer(handle).listen(port,'127.0.0.1',()=>console.log(`Portfolio http://127.0.0.1:${port}/\nEditor    http://127.0.0.1:${port}/editor`));
}
