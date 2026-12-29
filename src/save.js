import {draftID, inspect} from './shared.js';
import {fileKind} from './file-kind.js';

export const maxUpload=40*1024*1024;
export const mediaTypes={
 jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',gif:'image/gif',webp:'image/webp',avif:'image/avif',
 mov:'video/quicktime',mp4:'video/mp4',webm:'video/webm'
};
export function checkFile(file){
 if(!(file instanceof Blob)||!Object.values(mediaTypes).includes(file.type)||!file.size||file.size>maxUpload)
  throw Error('Choose a JPG, PNG, WebP, AVIF, GIF, MP4, MOV or WebM up to 40 MiB.');
}
export async function extension(file){
 checkFile(file);
 const kind=fileKind(new Uint8Array(await file.slice(0,32).arrayBuffer()));
 if(!kind||mediaTypes[kind]!==file.type)throw Error('Unrecognized media or incorrect file type. Re-export and attach the file again.');
 return kind;
}

// Save a copy. Never rewrite a live draft, its undo history or its recovery
// record unless the entire save succeeds. Each referenced file is sent once.
export async function prepareSave(pages,files){
 const next=structuredClone(pages),refs=new Map(),uploads=new Map();
 function collect(obj,key){
  const id=obj[key];
  if(!draftID(id))return;
  if(!refs.has(id))refs.set(id,[]);
  refs.get(id).push([obj,key]);
 }
 function walk(n){
  if(typeof n==='string')return;
  for(const k of ['src','poster','href'])collect(n.a,k);
  if(n.photo)collect(n.photo,'original');
  n.c.forEach(walk);
 }
 inspect(next,files);
 for(const p of Object.values(next))p.body.forEach(walk);
 for(const [id,fields] of refs){
  const {file,stored}=files.get(id);
  const path=stored||'uploads/'+crypto.randomUUID()+'.'+await extension(file);
  if(!stored)uploads.set(path,file);
  for(const [obj,k] of fields)obj[k]=path;
 }
 const {raw,assets,originals}=inspect(next);
 const unpublishedOriginals=[...originals].filter(path=>uploads.has(path)&&!assets.has(path));
 return {next,raw,uploads,unpublishedOriginals,required:new Set([...assets,...originals]),
  remember(){for(const [id,[[obj,k]]] of refs)files.get(id).stored=obj[k]}};
}
