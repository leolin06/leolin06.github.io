import {github} from './github.js';
import manifest from './manifest.js';

export const hosted=true;
const client=github();
const urls=new Map();
export const mediaURL=v=>urls.get(v)||v;
const prompt=document.getElementById('connection');
const field=document.getElementById('access-key');
const submit=document.getElementById('connect');
const leave=document.getElementById('leave');
const message=document.getElementById('connection-error');
const session=document.createElement('button');
session.type='button';
session.id='disconnect';
session.textContent='Disconnect';
document.querySelector('#studio .top').append(session);

function disconnect(){
 field.value='';
 client.disconnect();
 session.hidden=true;
}
session.onclick=()=>{
 disconnect();
 document.getElementById('state').textContent='Disconnected · reconnect on save';
};
window.addEventListener('pagehide',disconnect);
window.addEventListener('pageshow',event=>{if(event.persisted)location.reload()});
disconnect();

function trusted(){
 if(location.origin!=='https://leolin06.github.io'||window.top!==window.self||
    !window.isSecureContext||navigator.serviceWorker?.controller)
  throw Error('Open https://leolin06.github.io/editor/ directly in a trusted browser without a service worker.');
}
for(const event of ['keydown','copy','cut','paste','drop']){
 prompt.addEventListener(event,e=>e.stopPropagation());
}
field.addEventListener('keydown',e=>{
 if(e.key==='Enter'){e.preventDefault();submit.click()}
});

// There is no form submission, URL parameter, storage key or clipboard read.
function withConnection(action,opening){
 trusted();
 if(client.connected())return action().finally(()=>{session.hidden=!client.connected()});
 return new Promise((resolve,reject)=>{
  message.textContent='';
  field.value='';
  prompt.showModal();
  field.focus();
  prompt.oncancel=e=>{e.preventDefault();leave.click()};
  leave.onclick=()=>{
   disconnect();
   prompt.close();
   if(opening)location.replace('/');
   reject(Error('Connection cancelled. Your changes have not been submitted.'));
  };
  submit.onclick=async()=>{
   submit.disabled=field.disabled=leave.disabled=true;
   submit.textContent=opening?'Opening…':'Saving…';
   message.textContent='';
   try{
    try{client.connect(field.value.trim())}finally{field.value=''}
    const result=await action();
    session.hidden=false;
    prompt.close();
    resolve(result);
   }catch(e){
    if(opening||!client.connected()){
     disconnect();
     message.textContent=e.message;
    }else{
     session.hidden=false;
     prompt.close();
     reject(e);
    }
   }finally{
    submit.disabled=field.disabled=leave.disabled=false;
    submit.textContent='Connect';
    if(prompt.open)field.focus();
   }
  };
 });
}
function cache(media){
 for(const [path,file] of media)urls.set(path,URL.createObjectURL(file));
}
export async function load(){
 const data=await withConnection(()=>client.load(manifest),true);
 cache(data.media);
 return data;
}
export async function save(version,plan,progress){
 if(plan.unpublishedOriginals.length&&!window.confirm(
  'This save includes '+plan.unpublishedOriginals.length+' uncropped original(s) for Reset original. '+
  'The full files and their metadata will be public in GitHub history, even where the site shows a crop. '+
  'Cancel and replace with an already cropped file if anything is private. Continue?'
 ))throw Error('Save cancelled before upload. Replace sensitive originals with pre-cropped files.');
 const result=await withConnection(()=>client.save(version,plan,progress),false);
 cache(plan.uploads);
 return result;
}
