/** Private Drive HTML mail. No customer records or actual template in Git. */
const PRIVATE_MAIL_KEY='DISCORD_PRIVATE_MAIL_V4';
const PRIVATE_JSON_LIMIT=512*1024, PRIVATE_ATTACHMENT_LIMIT=18*1024*1024;
function sha256Mail_(bytes){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,bytes).map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('')}
function mailFileId_(v){const s=String(v||'').trim();const m=s.match(/^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)(?:\/[^?#]*)?(?:[?#].*)?$/);const id=m?m[1]:s;if(!/^[A-Za-z0-9_-]{10,150}$/.test(id))throw Error('Invalid Drive file ID.');return id}
function mailEscape_(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function privateMailConfig_(){const raw=props_().getProperty(PRIVATE_MAIL_KEY);return raw?JSON.parse(raw):null}
function privateMailRead_(id,pin){
 const f=DriveApp.getFileById(mailFileId_(id));if(f.getSize()>PRIVATE_JSON_LIMIT)throw Error('Template JSON is too large.');
 const b=f.getBlob(),bytes=b.getBytes();if(bytes.length>PRIVATE_JSON_LIMIT)throw Error('Template JSON is too large.');
 const hash=sha256Mail_(bytes);if(pin&&hash!==pin)throw Error('Private template changed; pause and re-approve.');
 const m=JSON.parse(b.getDataAsString('UTF-8'));
 if(m.version!==1||typeof m.subject!=='string'||typeof m.body!=='string'||typeof m.htmlBody!=='string'||!m.htmlBody.trim()||!m.subject.trim()||!m.body.trim()||/[\r\n]/.test(m.subject))throw Error('Invalid private template schema.');
 const assets=m.assets===undefined?[]:m.assets;if(!Array.isArray(assets)||assets.length>30)throw Error('Invalid assets list.');
 const names=new Set(),cids=new Set();let total=0;
 const loaded=assets.map(x=>{
  if(!x||!['attachment','inline'].includes(x.kind)||typeof x.name!=='string'||!x.name.trim()||x.name.length>200||/[\r\n\\/]/.test(x.name)||!/^[a-f0-9]{64}$/i.test(x.sha256||''))throw Error('Invalid asset descriptor.');
  if(x.kind==='inline'){if(!/^[A-Za-z0-9_.@-]{1,100}$/.test(x.cid||'')||['__proto__','prototype','constructor'].includes(x.cid)||cids.has(x.cid)||!m.htmlBody.includes('cid:'+x.cid))throw Error('Invalid inline image CID.');cids.add(x.cid)}
  else {if(names.has(x.name))throw Error('Duplicate attachment name.');names.add(x.name)}
  const file=DriveApp.getFileById(mailFileId_(x.fileId));total+=file.getSize();if(total>PRIVATE_ATTACHMENT_LIMIT)throw Error('Attachment size budget exceeded.');
  const blob=file.getBlob(),data=blob.getBytes();if(data.length!==file.getSize()||sha256Mail_(data)!==x.sha256.toLowerCase())throw Error('Asset bytes changed or unavailable.');
  if(x.kind==='inline'&&!/^image\/(png|jpeg|gif|webp)$/i.test(blob.getContentType()))throw Error('Unsupported inline image type.');
  return {kind:x.kind,name:x.name,cid:x.cid||'',blob:blob.setName(x.name),size:data.length};
 });
 for(const match of m.htmlBody.matchAll(/cid:([A-Za-z0-9_.@-]+)/gi)){if(!cids.has(match[1]))throw Error('Missing inline image.')}
 return {privateHtml:true,subject:m.subject,body:m.body,htmlBody:m.htmlBody,assets:loaded,hash};
}
function composePrivate_(m,v){
 const subject=render_(m.subject,v).trim(),body=render_(m.body,v),htmlBody=render_(m.htmlBody,{name:mailEscape_(v.name),email:mailEscape_(v.email)});
 if(!subject||/[\r\n]/.test(subject)||!body.trim()||!htmlBody.trim())throw Error('Invalid private rendered email.');
 const msg={subject,body,htmlBody},attachments=[],inlineImages={};
 for(const x of m.assets){if(x.kind==='attachment')attachments.push(x.blob);else inlineImages[x.cid]=x.blob}
 if(attachments.length)msg.attachments=attachments;if(Object.keys(inlineImages).length)msg.inlineImages=inlineImages;return msg;
}
function managerUsePrivateTemplate(input){
 admin_();return locked_(()=>{
  if(tabs_().some(c=>c.mode!=='OFF'))throw Error('Pause all tabs before changing templates.');
  const id=mailFileId_(input),m=privateMailRead_(id,'');
  composePrivate_(m,{name:'Test User',email:'test@example.invalid'});
  props_().setProperty(PRIVATE_MAIL_KEY,JSON.stringify({id,hash:m.hash}));return true;
 });
}
function managerUsePlainTemplate(){
 admin_();return locked_(()=>{if(tabs_().some(c=>c.mode!=='OFF'))throw Error('Pause all tabs first.');const raw=props_().getProperty(SEA.mail);if(!raw)throw Error('No saved plain template.');compose_(JSON.parse(raw),{name:'Test User',email:'test@example.invalid'});props_().deleteProperty(PRIVATE_MAIL_KEY);return true});
}
function managerEditorState_(){
 const cfg=privateMailConfig_();
 if(!cfg)return {message:JSON.parse(props_().getProperty(SEA.mail)||'{}'),privateActive:false};
 // No silent fallback to the old plain message on a revoked or modified file.
 try{
  const m=privateMailRead_(cfg.id,cfg.hash),msg=composePrivate_(m,{name:'Test User',email:'test@example.invalid'});
  let preview=msg.htmlBody,budget=0;const previewImages=new Map();
  for(const x of m.assets.filter(x=>x.kind==='inline')){budget+=x.size;if(budget<=1024*1024){const uri='data:'+x.blob.getContentType()+';base64,'+Utilities.base64Encode(x.blob.getBytes());previewImages.set(x.cid,uri)}}
  preview=preview.replace(/cid:([A-Za-z0-9_.@-]+)/gi,(whole,cid)=>previewImages.get(cid)||whole);
  return {privateActive:true,message:{subject:m.subject,body:m.body,signature:''},previewHtml:preview,assets:m.assets.map(x=>({name:x.name,kind:x.kind,size:x.size}))};
 }catch(e){return {privateActive:true,message:{},templateError:String(e.message||e)}}
}
