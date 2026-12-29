export function fileKind(bytes){
 const chars=(a,b)=>String.fromCharCode(...bytes.slice(a,b));
 if(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)return 'jpg';
 if(chars(0,8)==='\x89PNG\r\n\x1a\n'&&chars(12,16)==='IHDR')return 'png';
 if(/^GIF8[79]a$/.test(chars(0,6)))return 'gif';
 if(chars(0,4)==='RIFF'&&chars(8,12)==='WEBP')return 'webp';
 if(chars(4,8)==='ftyp'){
  if(/^(avif|avis)$/.test(chars(8,12)))return 'avif';
  if(chars(8,12)==='qt  ')return 'mov';
  if(/^(isom|iso\d|mp4.|M4V |avc1|dash|MSNV|3gp.)$/.test(chars(8,12)))return 'mp4';
 }
 if(chars(0,4)==='\x1a\x45\xdf\xa3')return 'webm';
}
