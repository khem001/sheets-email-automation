'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const src=fs.readFileSync(path.join(__dirname,'DiscordDelivery.gs'),'utf8')+'\n'+fs.readFileSync(path.join(__dirname,'DiscordCore.gs'),'utf8');
const factory=vm.runInNewContext(src+'\nDiscordPostManagement_;');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex'),id=n=>'10000000000000000'+n,clone=x=>JSON.parse(JSON.stringify(x));
function fixture(){
 const key='fixture_sheet|fixture_doc',cfg={sheetId:'fixture_sheet',manualReady:true,enabled:false,token:'fixture',botId:id(1),guildId:id(2),channels:{ACTIVITY:id(3)}};
 const f={key,cfg,now:100000,record:{key,when:1000,format:1,channelRole:'ACTIVITY',state:'SENT',guildId:id(2),channelId:id(3),messageId:id(4),signature:'old'},live:{id:id(4),channel_id:id(3),author:{id:id(1)},content:'original',attachments:[{id:id(5),filename:'old.png'}],reactions:[]},calls:[],writes:[]};
 const d={lock:fn=>fn(),config:()=>cfg,read:()=>clone(f.record),write:(k,r)=>{f.record=clone(r);f.writes.push(clone(r));},resolve:()=>({key,when:1000,format:1,channel:'ACTIVITY',table:true,title:'fixture',docId:'doc',imageId:'image'}),channel:()=>({id:id(3),guild_id:id(2),type:0}),hash,now:()=>++f.now,canReplace:()=>true,prepare:()=>({message:{content:'updated',allowed_mentions:{parse:['everyone']}},image:{},digest:'new',reactions:[]}),request:(c,route,method,payload,image)=>{
   f.calls.push({route,method,payload});
   if(method==='get')return f.live?{status:200,body:clone(f.live)}:{status:404,body:{code:f.unknownCode??10008}};
   assert.ok(f.record.postManagement.pending);
   if(f.fail)throw Error('transport');
   if(method==='patch'){if(payload.content!==undefined)f.live.content=payload.content;if(image)f.live.attachments=[{id:id(6),filename:'new.png'}];return {status:200,body:clone(f.live)};}
   if(method==='post'){f.live={id:id(7),channel_id:id(3),author:{id:id(1)},content:payload.content,attachments:image?[{id:id(8),filename:'new.png'}]:[],reactions:[]};return {status:200,body:clone(f.live)};}
   if(route.includes('/reactions/')){f.live.reactions=method==='put'?[{emoji:{name:'🎯'},me:true}]:[];return {status:204};}
   if(method==='delete'){f.live=null;return {status:204};}
 }};
 f.run=(a,input={},token=null)=>factory(d).run(key,a,input,token);f.confirm=(a,input={})=>{const p=f.run(a,input);return f.run(a,input,p.token);};return f;
}
let count=0;function test(name,fn){fn();count++;console.log('PASS '+name);}
test('edit preserves original ID and attachment, disables re-ping',()=>{const f=fixture();f.confirm('EDIT_TEXT',{content:'new @everyone'});assert.equal(f.record.messageId,id(4));assert.equal(f.live.attachments[0].id,id(5));assert.equal(f.live.content,'new @everyone');assert.equal(f.calls.find(x=>x.method==='patch').payload.allowed_mentions.parse.length,0);assert.equal(f.record.state,'SENT');});
test('image replacement keeps message content',()=>{const f=fixture();f.confirm('REPLACE_IMAGE');assert.equal(f.live.content,'original');assert.equal(f.live.attachments[0].id,id(6));});
test('preview is read only, changed message blocks confirmation',()=>{const f=fixture();const p=f.run('EDIT_FROM_DOC');assert.equal(f.writes.length,0);f.live.content='concurrent';assert.throws(()=>f.run('EDIT_FROM_DOC',{},p.token),/PREVIEW_CHANGED/);assert.equal(f.writes.length,0);});
test('auto posting must be paused for mutation',()=>{const f=fixture();f.cfg.enabled=true;f.cfg.manualReady=false;assert.throws(()=>f.run('EDIT_FROM_DOC'),/PAUSE_REQUIRED/);assert.equal(f.writes.length,0);});
test('cannot edit another author',()=>{const f=fixture();f.live.author.id=id(9);assert.throws(()=>f.run('INSPECT'),/OWNER_MISMATCH/);});
test('repost only when specific Unknown Message is returned',()=>{const f=fixture();assert.throws(()=>f.run('REPOST'),/NOT_SAFE/);f.live=null;f.unknownCode=50001;assert.throws(()=>f.run('REPOST'),/READ_FAILED/);f.unknownCode=10008;f.confirm('REPOST');assert.equal(f.record.messageId,id(7));assert.equal(f.record.postManagement.history[0].previousMessageId,id(4));assert.throws(()=>f.run('REPOST'),/NOT_SAFE/);assert.equal(f.calls.filter(x=>x.method==='post').length,1);});
test('tracked poll or result cannot be destroyed',()=>{const f=fixture();f.record.pollId=id(9);assert.throws(()=>f.run('DELETE'),/NOT_SAFE/);assert.throws(()=>f.run('REMOVE_REACTION',{emoji:'🎯'}),/NOT_SAFE/);f.live=null;assert.throws(()=>f.run('REPOST'),/NOT_SAFE/);});
test('delete verifies missing and preserves sent receipt',()=>{const f=fixture();f.confirm('DELETE');assert.equal(f.live,null);assert.equal(f.record.state,'SENT');assert.equal(f.record.messageId,id(4));assert.equal(f.run('INSPECT').state,'DELETED');});
test('reaction management only touches own reaction',()=>{const f=fixture();f.confirm('ADD_REACTION',{emoji:'🎯'});f.confirm('REMOVE_REACTION',{emoji:'🎯'});assert.equal(f.live.reactions.length,0);assert.ok(f.calls.filter(x=>x.route.includes('/reactions/')).every(x=>x.route.endsWith('/@me')));});
test('uncertain mutation persists intent and blocks repeat',()=>{const f=fixture();f.live=null;f.fail=true;assert.throws(()=>f.confirm('REPOST'),/UNCERTAIN/);assert.ok(f.record.postManagement.pending);assert.throws(()=>f.run('REPOST'),/NOT_SAFE/);assert.equal(f.calls.filter(x=>x.method==='post').length,1);});
console.log('Post management fixture tests: '+count);
