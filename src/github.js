import {inspect} from './shared.js';
import {mediaTypes,extension} from './save.js';

const root='https://api.github.com/repos/leolin06/leolin06.github.io/git/';
const conflict='main changed since you opened the editor. Your draft is still here. Open /editor/ in a new tab and reapply your edits to the latest version.';
const uncertain='GitHub did not confirm the update. Check the latest commit on main and Actions before retrying. Your draft is still here.';
const invalid='Unexpected GitHub response. Check the repository and reload the editor.';
function oid(value){
 if(typeof value!=='string'||!/^[0-9a-f]{40}$/.test(value))throw Error(invalid);
 return value;
}
function failure(response,updating){
 const code=response.status;
 let message;
 if(code===401)message='GitHub rejected the token. Use an unexpired fine-grained token and try again.';
 else if(code===429||code===403&&response.headers.get('x-ratelimit-remaining')==='0')
  message='GitHub rate limit reached. Wait for the limit to reset before retrying.';
 else if(code===403||code===404)message='Check access to leolin06/leolin06.github.io, Contents read and write, and the rules for main. GitHub may also temporarily limit requests.';
 else if(code===413)message='GitHub rejected the upload size. Compress the files or add them locally.';
 else if(updating&&(code===409||code===422))message=conflict+' If main is unchanged, check branch rules and direct push access.';
 else if(updating&&code>=500)message=uncertain;
 else if(code===409||code===422)message='GitHub rejected the change. Check the source, upload sizes and repository rules.';
 else message='GitHub request failed. Check the repository and try again later.';
 return Object.assign(Error('GitHub '+code+' · '+message),{status:code});
}
function base64(bytes){
 // Multiples of three avoid intermediate padding. Avoid spreading large files.
 let result='';
 for(let i=0;i<bytes.length;i+=24576)result+=btoa(String.fromCharCode(...bytes.subarray(i,i+24576)));
 return result;
}

// The credential stays in this closure. No credential, server error body,
// repository-supplied URL or API request object is passed back to the UI.
export function github(){
 let credential='',controller=new AbortController();
 function disconnect(){
  credential='';
  controller.abort();
  controller=new AbortController();
 }
 function connect(value){
  disconnect();
  if(!/^github_pat_[A-Za-z0-9_]{20,255}$/.test(value))throw Error('Enter a GitHub fine-grained personal access token.');
  credential=value;
 }
 async function request(path,{method='GET',body,raw=false}={}){
  if(!credential)throw Error('Connect to GitHub before saving.');
  const updating=method==='PATCH';
  const headers={
   Accept:raw?'application/vnd.github.raw+json':'application/vnd.github+json',
   Authorization:'Bearer '+credential,'X-GitHub-Api-Version':'2022-11-28'
  };
  if(body)headers['Content-Type']='application/json';
  let response;
  try{
   response=await fetch(root+path,{
    method,headers,body:body?JSON.stringify(body):undefined,redirect:'error',
    cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',
    signal:AbortSignal.any([controller.signal,AbortSignal.timeout(180000)])
   });
  }catch{throw Error(updating?uncertain:'Cannot reach GitHub. Check your connection and retry.')}
  if(!response.ok){
   if([401,403,404].includes(response.status))disconnect();
   throw failure(response,updating);
  }
  try{return raw?await response.arrayBuffer():await response.json()}
  catch{throw Error(updating?uncertain:invalid)}
 }
 async function head(){
  const ref=await request('ref/heads/main');
  return oid(ref?.object?.sha);
 }
 async function snapshot(){
  const version=await head();
  const commit=await request('commits/'+version);
  const base=oid(commit?.tree?.sha);
  const listing=await request('trees/'+base+'?recursive=1');
  if(listing?.truncated||!Array.isArray(listing?.tree))throw Error('Cannot read the complete repository tree. Check repository size and try again.');
  const entries=new Map(listing.tree.map(item=>[item.path,item]));
  const blob=path=>{
   const item=entries.get(path);
   if(item?.type!=='blob'||!['100644','100755'].includes(item.mode))
    throw Error('Missing source file '+path+'. Verify the migration on main.');
   return oid(item.sha);
  };
  return {version,base,entries,blob};
 }
 async function load(manifest){
  const current=await snapshot();
  const raw=await request('blobs/'+current.blob('portfolio.json'),{raw:true});
  let pages;
  try{pages=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw))}
  catch{throw Error('Invalid portfolio.json on main. Fix the file and reload.')}
  const {assets,originals}=inspect(pages);
  const media=new Map();
  // Published paths use the normal site cache. Fetch changed media and
  // undeployed originals from the same pinned tree as the editable JSON.
  for(const path of new Set([...assets,...originals])){
   const sha=current.blob('assets/'+path);
   if(manifest[path]===sha)continue;
   const type=mediaTypes[path.split('.').pop().toLowerCase()];
   if(!type)throw Error('Logo changed on main. Wait for deployment and refresh the editor.');
   const bytes=await request('blobs/'+sha,{raw:true});
   const file=new Blob([bytes],{type});
   await extension(file);
   media.set(path,file);
  }
  return {version:current.version,pages,media};
 }
 async function save(version,{raw,uploads,required},progress=()=>{}){
  const current=await snapshot();
  if(current.version!==version)throw Error(conflict);
  current.blob('portfolio.json');
  for(const path of required)if(!uploads.has(path))current.blob('assets/'+path);
  for(const [path,file] of uploads){
   if(!required.has(path)||!/^uploads\/[a-f0-9-]{36}\.[a-z0-9]+$/.test(path)||
      !path.endsWith('.'+await extension(file))||current.entries.has('assets/'+path))
    throw Error('Unsafe upload path or overlapping filename. Reattach the file.');
  }
  const tree=[];
  async function add(path,bytes){
   const result=await request('blobs',{method:'POST',body:{encoding:'base64',content:base64(bytes)}});
   tree.push({path,mode:'100644',type:'blob',sha:oid(result?.sha)});
  }
  for(const [path,file] of uploads){
   progress('File '+(tree.length+1)+' of '+uploads.size);
   await add('assets/'+path,new Uint8Array(await file.arrayBuffer()));
  }
  progress('Saving…');
  await add('portfolio.json',new TextEncoder().encode(raw));
  const result=await request('trees',{method:'POST',body:{base_tree:current.base,tree}});
  const commit=await request('commits',{method:'POST',body:{
   message:'Update portfolio from the editor',tree:oid(result?.sha),parents:[version]
  }});
  const sha=oid(commit?.sha);
  // Only this final operation can change main. Recheck after any long uploads.
  // Non-fast-forward rejection also closes the race with a concurrent push.
  if(await head()!==version)throw Error(conflict);
  const updated=await request('refs/heads/main',{method:'PATCH',body:{sha,force:false}});
  if(updated?.object?.sha!==sha)throw Error(uncertain);
  return {version:sha};
 }
 return {connect,disconnect,connected:()=>!!credential,load,save};
}
