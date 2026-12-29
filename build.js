import {readFileSync,writeFileSync,mkdirSync,cpSync,rmSync,realpathSync,lstatSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
import {esc,inspect} from './src/shared.js';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
export const read=f=>readFileSync(f,'utf8');
const js=names=>names.split(' ').map(x=>read('src/'+x)).join('\n');
const css=['style.css','fixture.css','content.css'].map(f=>read('src/'+f)).join('')+
 Array.from({length:91},(_,i)=>'.portfolio-width-'+(i+10)+'{--portfolio-width:'+(i+10)+'%}').join('');
const site=js('enhance.js');
function html(title,description,content){
 return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(description)}">
<link rel="icon" href="Leo-Lin.svg"><link rel="stylesheet" href="portfolio.css">

</head><body id="top">${content}<script defer src="portfolio.js"></script></body></html>`;
}

// A directory entry makes /editor, /editor/ and refresh work on GitHub Pages.
// Local and hosted bundles have different adapters. Only one is shipped.
export function editor(manifest){
 const hosted=!!manifest;
 const policy="default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob:; media-src 'self' blob:; "+
  "frame-src 'self'; worker-src 'none'; form-action 'none'; base-uri 'self'; connect-src "+(hosted?'https://api.github.com':"'self'");
 const index=`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="referrer" content="no-referrer"><meta name="robots" content="noindex,nofollow">
<meta name="viewport" content="width=device-width,initial-scale=1">
<base href="/"><title>Edit portfolio | Leo Lin</title>
<link rel="icon" href="/Leo-Lin.svg"><link rel="stylesheet" href="/portfolio.css">
<link rel="stylesheet" href="/editor/editor.css"></head><body id="top">
${hosted?read('src/connect.html'):''}${read('src/editor.html')}
<script type="module" src="/editor/editor.js"></script></body></html>`;
 const files={
  'editor/index.html':index,
  'editor/editor.css':read('src/editor.css'),
  'editor/editor.js':js('enhance.js photo-tools.js reorder.js editor.js'),
  'editor/backend.js':read(hosted?'src/hosted.js':'src/local.js')
 };
 for(const name of ['drawings.js','shared.js','file-kind.js','save.js',...(hosted?['github.js']:[])])
  files['editor/'+name]=read('src/'+name);
 if(hosted)files['editor/manifest.js']='export default '+JSON.stringify(manifest)+';\n';
 return files;
}

export function requireAsset(asset){
 const path='assets/'+asset;
 try{
  if(realpathSync(path)===resolve(path)&&lstatSync(path).isFile())return;
 }catch{}
 throw Error('Missing or unsafe media '+asset);
}
export function compile(pages,pending=new Set()){
 const {bodies,assets,originals}=inspect(pages);
 const files={'portfolio.css':css,'portfolio.js':site+'\nenhance(document);','.nojekyll':''};
 for(const [key,body] of Object.entries(bodies)){
  const {title,description}=pages[key];
  files[key]=html(title,description,body);
 }
 const required=new Set([...assets,...originals]);
 for(const path of required)if(!pending.has(path))requireAsset(path);
 return {files,assets,required};
}

export function build(pages=JSON.parse(read('portfolio.json'))){
 const {files,assets}=compile(pages);
 const manifest={};
 for(const path of assets){
  const bytes=readFileSync('assets/'+path);
  // Match deployed media against Git blob IDs, even if Actions is behind main.
  manifest[path]=createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');
 }
 Object.assign(files,editor(manifest));
 rmSync('dist',{recursive:true,force:true});
 mkdirSync('dist/editor',{recursive:true});
 for(const [name,body] of Object.entries(files))writeFileSync('dist/'+name,body);
 for(const asset of assets){
  mkdirSync(dirname('dist/'+asset),{recursive:true});
  cpSync('assets/'+asset,'dist/'+asset);
 }
 console.log(Object.keys(pages).length+' pages, editor and '+assets.size+' assets built in dist/');
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))build();
