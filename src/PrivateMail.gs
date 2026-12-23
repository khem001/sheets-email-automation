/** V4.11: private Drive template; legacy property templates remain readable. */
const PRIVATE_MAIL_KEY='DISCORD_LOCAL_MAIL_V44';
const LEGACY_PRIVATE_MAIL_KEY='DISCORD_PRIVATE_MAIL_V4';
const MAIL_CHUNK_PREFIX='DISCORD_LOCAL_MAIL_CHUNK:';
const MAIL_JSON_LIMIT=12*1024*1024, MAIL_ASSET_LIMIT=8*1024*1024;
function sha256Mail_(bytes){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes).map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('')}
function privateMailConfig_(){
 const p=props_(),raw=p.getProperty(PRIVATE_MAIL_KEY);
 return raw?JSON.parse(raw):p.getProperty(LEGACY_PRIVATE_MAIL_KEY)?{legacy:true}:null;
}
function validateLocalMail_(raw){
 if(typeof raw!=='string')throw Error('Select a portable JSON file.');
 const bytes=Utilities.newBlob(raw).getBytes();if(bytes.length>MAIL_JSON_LIMIT)throw Error('Template exceeds 12 MiB.');
 const m=JSON.parse(raw);
 if(!m||m.version!==1||typeof m.subject!=='string'||typeof m.body!=='string'||typeof m.htmlBody!=='string'||!m.htmlBody.trim()||!m.subject.trim()||!m.body.trim()||/[\r\n]/.test(m.subject))throw Error('Invalid portable template schema.');
 if(Utilities.newBlob(m.subject+m.body+m.htmlBody).getBytes().length>100*1024)throw Error('Email text exceeds 100 KiB.');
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
 if(loaded.reduce((n,x)=>n+x.size,0)>MAIL_ASSET_LIMIT)throw Error('Total assets exceed 8 MiB.');
 let followup=null;
 if(m.followup!==undefined&&m.followup!==null){
  const f=m.followup;
  if(!f||typeof f!=='object'||typeof f.body!=='string'||typeof f.htmlBody!=='string'||!f.body.trim()||!f.htmlBody.trim()||f.assets?.length||f.followup||m.plainSource===true)throw Error('Invalid reply template (HTML/text, no separate attachments).');
  if(Utilities.newBlob(f.body+f.htmlBody).getBytes().length>100*1024||/cid:/i.test(f.htmlBody))throw Error('Reply text exceeds 100 KiB or references unsupported inline asset.');
  fixedMailText_(f.body);fixedMailText_(f.htmlBody);
  followup={body:f.body,htmlBody:f.htmlBody};
 }
 return {privateHtml:true,subject:m.subject,body:m.body,htmlBody:m.htmlBody,assets:loaded,hash:sha256Mail_(bytes),plainSource:m.plainSource===true,...(followup?{followup}:{})};
}
function composePrivate_(m){
 const subject=fixedMailText_(m.subject).trim(),body=fixedMailText_(m.body),htmlBody=fixedMailText_(m.htmlBody);
 if(!subject||/[\r\n]/.test(subject)||!body.trim()||!htmlBody.trim())throw Error('Invalid private rendered email.');
 const msg={subject,body,htmlBody},attachments=[],inlineImages={};
 for(const x of m.assets){if(x.kind==='attachment')attachments.push(x.blob);else inlineImages[x.cid]=x.blob}
 if(attachments.length)msg.attachments=attachments;if(Object.keys(inlineImages).length)msg.inlineImages=inlineImages;return msg;
}
function privateMailRead_(cfg){
 if(!cfg||cfg.legacy)throw Error('Old Drive template must be imported or explicitly replaced.');
 if(cfg.storage==='drive')return readDriveMail_(cfg);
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
function assertMailPaused_(){if(tabs_().some(c=>c.mode!=='OFF'))throw Error('Pause all tabs before changing templates.')}
function readDriveMail_(cfg){
 if(!/^[a-zA-Z0-9_-]{10,200}$/.test(cfg.id||'')||!/^[a-f0-9]{64}$/.test(cfg.hash||''))throw Error('Invalid template metadata.');
 const file=DriveApp.getFileById(cfg.id);
 if(file.isTrashed())throw Error('Saved template unavailable or too large.');
 const size=file.getSize();if(size>MAIL_JSON_LIMIT)throw Error('Saved template unavailable or too large.');
 // Recheck Drive identity and revision on every recipient; reuse decoded bytes only within this execution.
 const revision=queueWorkerContext_&&typeof file.getLastUpdated==='function'?file.getLastUpdated().getTime():NaN;
 const key=Number.isFinite(revision)?JSON.stringify([cfg.id,cfg.hash,revision,size]):null;
 if(key&&queueMailCache_?.key===key)return queueMailCache_.mail;
 const m=validateLocalMail_(file.getBlob().getDataAsString('UTF-8'));
 if(m.hash!==cfg.hash)throw Error('Saved template integrity check failed.');
 if(key)queueMailCache_={key,mail:m};
 return m;
}
function retireDriveMail_(cfg){if(cfg&&cfg.storage==='drive')try{DriveApp.getFileById(cfg.id).setTrashed(true)}catch(_){}}
function saveDriveMail_(raw){
 const m=validateLocalMail_(raw);composePrivate_(m);
 const p=props_(),old=privateMailConfig_();
 const file=DriveApp.createFile(Utilities.newBlob(raw,'application/json','SBR-email-template-'+Utilities.getUuid()+'.json'));
 const cfg={storage:'drive',id:file.getId(),hash:m.hash};
 try{readDriveMail_(cfg);p.setProperty(PRIVATE_MAIL_KEY,JSON.stringify(cfg))}catch(e){try{file.setTrashed(true)}catch(_){}throw e}
 retireDriveMail_(old);try{p.deleteProperty(LEGACY_PRIVATE_MAIL_KEY);cleanupLocalMail_(null)}catch(_){}
 return true;
}
function managerUsePrivateTemplate(raw){admin_();return locked_(()=>{assertMailPaused_();return saveDriveMail_(raw)})}
function managerUsePlainTemplate(){
 admin_();return locked_(()=>{
  assertMailPaused_();const p=props_(),old=privateMailConfig_(),raw=p.getProperty(SEA.mail);if(raw)compose_(JSON.parse(raw));
  p.deleteProperty(LEGACY_PRIVATE_MAIL_KEY);p.deleteProperty(PRIVATE_MAIL_KEY);retireDriveMail_(old);cleanupLocalMail_(null);return true;
 });
}
function plainPortableMail_(m,assets){
 const msg=compose_(m),esc=x=>String(x).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
 return {version:1,subject:msg.subject,body:msg.body,htmlBody:'<div style="white-space:pre-wrap">'+esc(msg.body)+'</div>',plainSource:true,assets:assets||[]};
}
function portableFromSaved_(m){
 return {version:1,subject:m.subject,body:m.body,htmlBody:m.htmlBody,plainSource:m.plainSource===true,...(m.followup?{followup:m.followup}:{}),assets:m.assets.map(x=>({kind:x.kind,name:x.name,mimeType:x.blob.getContentType(),cid:x.cid,dataBase64:Utilities.base64Encode(x.blob.getBytes())}))};
}
function currentPortable_(){
 const cfg=privateMailConfig_();return cfg?portableFromSaved_(privateMailRead_(cfg)):plainPortableMail_(message_(),[]);
}
// Replace HTML without rebuilding its formatting or losing already saved attachments.
// Only retain inline assets actually referenced by the replacement document.
function managerSaveHtmlTemplate(input){
 admin_();return locked_(()=>{
  assertMailPaused_();
  if(!input||typeof input.subject!=='string'||typeof input.body!=='string'||typeof input.htmlBody!=='string')throw Error('Invalid HTML template.');
  const cfg=privateMailConfig_(),old=cfg?portableFromSaved_(privateMailRead_(cfg)):null;
  const referenced=new Set(Array.from(input.htmlBody.matchAll(/cid:([A-Za-z0-9_.@-]+)/gi),m=>m[1]));
  const assets=(old?old.assets:[]).filter(x=>x.kind==='attachment'||referenced.has(x.cid));
  const followup=input.followup===undefined?old?.followup:input.followup;const m={version:1,subject:input.subject,body:input.body,htmlBody:input.htmlBody,assets,...(followup?{followup}:{})};
  return saveDriveMail_(JSON.stringify(m));
 });
}
function managerAddMailAttachments(files){
 admin_();return locked_(()=>{
  assertMailPaused_();if(!Array.isArray(files)||!files.length||files.length>20)throw Error('Select 1–20 files.');
  const m=currentPortable_();
  for(const f of files){if(!f||typeof f!=='object')throw Error('Invalid file.');m.assets.push({kind:'attachment',name:f.name,mimeType:f.mimeType||'application/octet-stream',dataBase64:f.dataBase64})}
  return saveDriveMail_(JSON.stringify(m));
 });
}
function managerRemoveMailAttachment(name){
 admin_();return locked_(()=>{
  assertMailPaused_();const m=currentPortable_(),before=m.assets.length;
  m.assets=m.assets.filter(x=>x.kind!=='attachment'||x.name!==name);
  if(m.assets.length===before)throw Error('Attachment not found. Refresh the editor.');
  return saveDriveMail_(JSON.stringify(m));
 });
}
function managerDownloadMailAttachment(name){
 admin_();return locked_(()=>{
  const cfg=privateMailConfig_();if(!cfg)throw Error('Attachment not found.');
  const x=privateMailRead_(cfg).assets.find(a=>a.kind==='attachment'&&a.name===name);
  if(!x)throw Error('Attachment not found.');
  return {name:x.name,mimeType:x.blob.getContentType(),dataBase64:Utilities.base64Encode(x.blob.getBytes())};
 });
}
function managerEditorState_(){
 const cfg=privateMailConfig_();
 if(!cfg)return {message:JSON.parse(props_().getProperty(SEA.mail)||'{}'),privateActive:false};
 try{
  const m=privateMailRead_(cfg),msg=composePrivate_(m),images=new Map();
  for(const x of m.assets.filter(x=>x.kind==='inline'))images.set(x.cid,'data:'+x.blob.getContentType()+';base64,'+Utilities.base64Encode(x.blob.getBytes()));
  const preview=msg.htmlBody.replace(/cid:([A-Za-z0-9_.@-]+)/gi,(whole,cid)=>images.get(cid)||whole).replace(/<\s*(?:meta|base)\b[^>]*>/gi,'');
  return {privateActive:true,plainSource:m.plainSource,message:{subject:m.subject,body:m.body,signature:''},previewHtml:m.plainSource?'':preview,sourceHtml:m.htmlBody,followup:m.followup||null,assets:m.assets.map(x=>({name:x.name,kind:x.kind,size:x.size}))};
 }catch(e){return {privateActive:true,message:{},templateError:String(e.message||e)}}
}
