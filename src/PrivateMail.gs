/** V4.4: portable private JSON upload. No Drive service or external storage. */
const PRIVATE_MAIL_KEY='DISCORD_LOCAL_MAIL_V44';
const LEGACY_PRIVATE_MAIL_KEY='DISCORD_PRIVATE_MAIL_V4';
const MAIL_CHUNK_PREFIX='DISCORD_LOCAL_MAIL_CHUNK:';
const LOCAL_MAIL_LIMIT=120*1024, MAIL_CHUNK_SIZE=6000;
function sha256Mail_(bytes){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes).map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('')}
function privateMailConfig_(){
 const p=props_(),raw=p.getProperty(PRIVATE_MAIL_KEY);
 return raw?JSON.parse(raw):p.getProperty(LEGACY_PRIVATE_MAIL_KEY)?{legacy:true}:null;
}
function validateLocalMail_(raw){
 if(typeof raw!=='string')throw Error('Select a portable JSON file.');
 const bytes=Utilities.newBlob(raw).getBytes();if(bytes.length>LOCAL_MAIL_LIMIT)throw Error('Portable JSON limit: 120 KiB including base64 assets.');
 const m=JSON.parse(raw);
 if(!m||m.version!==1||typeof m.subject!=='string'||typeof m.body!=='string'||typeof m.htmlBody!=='string'||!m.htmlBody.trim()||!m.subject.trim()||!m.body.trim()||/[\r\n]/.test(m.subject))throw Error('Invalid portable template schema.');
 const assets=m.assets===undefined?[]:m.assets;
 if(!Array.isArray(assets)||assets.length>20)throw Error('Invalid assets list.');
 const names=new Set(),cids=new Set();
 const loaded=assets.map(x=>{
  if(!x||!['attachment','inline'].includes(x.kind)||typeof x.name!=='string'||!x.name.trim()||x.name.length>200||/[\r\n\\/]/.test(x.name)||typeof x.mimeType!=='string'||!/^[a-z0-9][a-z0-9.+-]*\/[a-z0-9][a-z0-9.+-]*$/i.test(x.mimeType)||typeof x.dataBase64!=='string'||!x.dataBase64||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(x.dataBase64))throw Error('Invalid portable asset; use embedded base64 bytes, not Drive IDs.');
  const data=Utilities.base64Decode(x.dataBase64);
  if(!data.length||Utilities.base64Encode(data)!==x.dataBase64)throw Error('Invalid asset base64.');
  if(x.sha256!==undefined&&(!/^[a-f0-9]{64}$/i.test(x.sha256)||sha256Mail_(data)!==x.sha256.toLowerCase()))throw Error('Asset hash mismatch.');
  if(x.kind==='inline'){
   if(!/^[A-Za-z0-9_.@-]{1,100}$/.test(x.cid||'')||['__proto__','prototype','constructor'].includes(x.cid)||cids.has(x.cid)||!m.htmlBody.includes('cid:'+x.cid)||!/^image\/(png|jpeg|gif|webp)$/i.test(x.mimeType))throw Error('Invalid inline image.');
   cids.add(x.cid);
  }else{if(names.has(x.name))throw Error('Duplicate attachment name.');names.add(x.name)}
  return {kind:x.kind,name:x.name,cid:x.cid||'',blob:Utilities.newBlob(data,x.mimeType,x.name),size:data.length};
 });
 for(const match of m.htmlBody.matchAll(/cid:([A-Za-z0-9_.@-]+)/gi))if(!cids.has(match[1]))throw Error('Missing inline image.');
 return {privateHtml:true,subject:m.subject,body:m.body,htmlBody:m.htmlBody,assets:loaded,hash:sha256Mail_(bytes)};
}
function composePrivate_(m){
 const subject=fixedMailText_(m.subject).trim(),body=fixedMailText_(m.body),htmlBody=fixedMailText_(m.htmlBody);
 if(!subject||/[\r\n]/.test(subject)||!body.trim()||!htmlBody.trim())throw Error('Invalid private rendered email.');
 const msg={subject,body,htmlBody},attachments=[],inlineImages={};
 for(const x of m.assets){if(x.kind==='attachment')attachments.push(x.blob);else inlineImages[x.cid]=x.blob}
 if(attachments.length)msg.attachments=attachments;if(Object.keys(inlineImages).length)msg.inlineImages=inlineImages;return msg;
}
function privateMailRead_(cfg){
 if(!cfg||cfg.legacy)throw Error('Old Drive template must be imported as portable JSON or explicitly replaced.');
 if(!/^[a-zA-Z0-9-]{1,80}$/.test(cfg.gen||'')||!Number.isInteger(cfg.count)||cfg.count<1||cfg.count>30||!/^[a-f0-9]{64}$/.test(cfg.hash||''))throw Error('Invalid saved template metadata.');
 const p=props_(),chunks=[];
 for(let i=0;i<cfg.count;i++){const part=p.getProperty(MAIL_CHUNK_PREFIX+cfg.gen+':'+i);if(!part)throw Error('Saved template incomplete. Re-import.');chunks.push(part)}
 const raw=Utilities.newBlob(Utilities.base64Decode(chunks.join(''))).getDataAsString('UTF-8'),m=validateLocalMail_(raw);
 if(m.hash!==cfg.hash)throw Error('Saved template integrity check failed.');
 return m;
}
function cleanupLocalMail_(keep){
 const p=props_();for(const k of Object.keys(p.getProperties()))if(k.startsWith(MAIL_CHUNK_PREFIX)&&(!keep||!k.startsWith(MAIL_CHUNK_PREFIX+keep+':')))p.deleteProperty(k);
}
function managerUsePrivateTemplate(raw){
 admin_();return locked_(()=>{
  if(tabs_().some(c=>c.mode!=='OFF'))throw Error('Pause all tabs before changing templates.');
  const m=validateLocalMail_(raw);composePrivate_(m);
  const p=props_(),old=privateMailConfig_();cleanupLocalMail_(old&&!old.legacy?old.gen:null);
  const gen=Utilities.getUuid(),encoded=Utilities.base64Encode(Utilities.newBlob(raw).getBytes()),entries={};
  for(let i=0;i<encoded.length;i+=MAIL_CHUNK_SIZE)entries[MAIL_CHUNK_PREFIX+gen+':'+(i/MAIL_CHUNK_SIZE)]=encoded.slice(i,i+MAIL_CHUNK_SIZE);
  const cfg={gen,count:Object.keys(entries).length,hash:m.hash};
  const existing=p.getProperties(),size=Object.entries({...existing,...entries,[PRIVATE_MAIL_KEY]:JSON.stringify(cfg)}).reduce((n,[k,v])=>n+Utilities.newBlob(k+v).getBytes().length,0);
  if(size>460*1024)throw Error('Private settings storage is full. Use a smaller template.');
  try{p.setProperties(entries);privateMailRead_(cfg);p.setProperty(PRIVATE_MAIL_KEY,JSON.stringify(cfg))}catch(e){for(const k of Object.keys(entries))p.deleteProperty(k);throw e}
  // Pointer is committed; obsolete data cleanup is best effort, never undo active data.
  try{p.deleteProperty(LEGACY_PRIVATE_MAIL_KEY);cleanupLocalMail_(gen)}catch(_){}
  return true;
 });
}
function managerUsePlainTemplate(){
 admin_();return locked_(()=>{
  if(tabs_().some(c=>c.mode!=='OFF'))throw Error('Pause all tabs first.');
  const p=props_(),raw=p.getProperty(SEA.mail);if(raw)compose_(JSON.parse(raw));
  // Explicit switch only. If no plain template exists, sending remains blocked until saved.
  p.deleteProperty(LEGACY_PRIVATE_MAIL_KEY);p.deleteProperty(PRIVATE_MAIL_KEY);cleanupLocalMail_(null);return true;
 });
}
function managerEditorState_(){
 const cfg=privateMailConfig_();
 if(!cfg)return {message:JSON.parse(props_().getProperty(SEA.mail)||'{}'),privateActive:false};
 try{
  const m=privateMailRead_(cfg),msg=composePrivate_(m),images=new Map();
  for(const x of m.assets.filter(x=>x.kind==='inline'))images.set(x.cid,'data:'+x.blob.getContentType()+';base64,'+Utilities.base64Encode(x.blob.getBytes()));
  const preview=msg.htmlBody.replace(/cid:([A-Za-z0-9_.@-]+)/gi,(whole,cid)=>images.get(cid)||whole).replace(/<\s*(?:meta|base)\b[^>]*>/gi,'');
  return {privateActive:true,message:{subject:m.subject,body:m.body,signature:''},previewHtml:preview,assets:m.assets.map(x=>({name:x.name,kind:x.kind,size:x.size}))};
 }catch(e){return {privateActive:true,message:{},templateError:String(e.message||e)}}
}
