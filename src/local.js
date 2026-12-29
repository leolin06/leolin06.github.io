// Only served by dev.js. Pages never falls back to a local write endpoint.
export const hosted=false;
export const mediaURL=v=>v;
async function api(path,body){
 const response=await fetch('/api/'+path,{
  method:body?'POST':'GET',body,cache:'no-store',redirect:'error',headers:{'X-Portfolio-Edit':'1'}
 });
 if(!response.ok){
  if(response.status===403)throw Error('Use the editor on localhost.');
  const message=await response.text();
  throw Error(message.length<200&&!message.includes('<')?message:'Local save failed. Check your dev server.');
 }
 return response.json();
}
export const load=()=>api('content');
export function save(version,{raw,uploads}){
 const form=new FormData();
 form.set('version',version);
 form.set('pages',raw);
 for(const [path,file] of uploads)form.append(path,file,'media');
 return api('save',form);
}
