'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx=vm.createContext({});vm.runInContext(fs.readFileSync(path.join(__dirname,'DiscordScheduler.gs'),'utf8'),ctx);
const plan=vm.runInContext('DiscordSchedulePlan_',ctx),timer=vm.runInContext('DiscordTimerManager_',ctx);
const now=Date.parse('2027-01-02T06:00:00Z'),monthEnd=Date.parse('2027-01-31T17:00:00Z'),key='fixture',i={key,when:now+600000,enabled:true};
let n=0;function test(name,fn){fn();n++;console.log('PASS '+name);}
const p=(items=[i],receipts={},time=now,active=true,throttle=0,prepared={})=>plan(items,receipts,time,active,throttle,prepared);
test('disabled no timer',()=>assert.equal(p([i],{},now,false).at,null));
test('empty calendar only rollover',()=>assert.equal(p([]).at,monthEnd));
test('future wake at T minus two minutes',()=>assert.equal(p().at,i.when-120000));
test('prepare then schedule due time',()=>{const r=p([i],{},i.when-120000);assert.equal(r.actions[0].action,'PREPARE');assert.equal(r.at,i.when);});
test('prepared not repeated',()=>{const r=p([i],{},i.when-60000,true,0,{[key]:i.when});assert.equal(r.actions.length,0);assert.equal(r.at,i.when);});
test('reschedule invalidates preparation stamp',()=>assert.equal(p([{...i,when:now+60000}],{},now,true,0,{[key]:i.when}).actions[0].action,'PREPARE'));
test('due dispatch',()=>assert.equal(p([i],{},i.when).actions[0].action,'DISPATCH'));
test('unchecked ignored',()=>assert.equal(p([{...i,enabled:false}]).at,monthEnd));
test('duplicate blocked',()=>assert.equal(p([i,i]).at,monthEnd));
test('sent ignored',()=>assert.equal(p([i],{[key]:{state:'SENT'}}).at,monthEnd));
test('review and rejected ignored',()=>{for(const state of ['REVIEW_REQUIRED','REJECTED','EXPIRED','CANCELLED'])assert.equal(p([i],{[key]:{state}}).at,monthEnd);});
test('retry time respected',()=>{const t=i.when+30000;const r=p([i],{[key]:{state:'RETRY_LATER',nextAt:t}},i.when);assert.equal(r.at,t);assert.equal(r.actions.length,0);});
test('global cooldown respected',()=>assert.equal(p([i],{},i.when,true,i.when+20000).at,i.when+20000));
test('old unsent not dispatched',()=>assert.equal(p([i],{},i.when+300001).actions.length,0));
test('late partial sent for review',()=>assert.equal(p([i],{[key]:{state:'PARTIAL'}},i.when+300001).actions[0].action,'DISPATCH'));
test('uncertain sending sent for review',()=>assert.equal(p([i],{[key]:{state:'SENDING'}},i.when).actions[0].action,'DISPATCH'));
test('earliest wake chosen',()=>assert.equal(p([i,{...i,key:'earlier',when:now+300000}]).at,now+180000));
function fixture(){const f={now,record:null,triggers:[{id:'email',handler:'runEmailQueue',type:'CLOCK'},{id:'edit',handler:'emailOnEdit',type:'OTHER'}],removed:[],created:0,fail:false};f.t=timer({now:()=>f.now,list:()=>f.triggers.slice(),get:()=>f.record,save:r=>{if(f.fail)throw Error('save');f.record=r;},clear:()=>{f.record=null;},create:(handler,at)=>{const t={id:'dc'+(++f.created),handler,type:'CLOCK',at};f.triggers.push(t);return t;},remove:t=>{f.removed.push(t.id);f.triggers=f.triggers.filter(x=>x.id!==t.id);}});return f;}
test('create one timer without touching Email',()=>{const f=fixture();f.t.reconcile(now+30000);assert.equal(f.triggers.length,3);assert.equal(f.created,1);assert.equal(f.removed.length,0);});
test('same target idempotent',()=>{const f=fixture();f.t.reconcile(now+30000);f.t.reconcile(now+30000);assert.equal(f.created,1);});
test('replace old Discord timer only',()=>{const f=fixture();f.t.reconcile(now+30000);f.t.reconcile(now+60000);assert.deepEqual(f.removed,['dc1']);assert.equal(f.triggers.length,3);});
test('disable preserves existing Email triggers',()=>{const f=fixture();f.t.reconcile(now+30000);f.t.reconcile(null);assert.deepEqual(f.triggers.map(t=>t.id),['email','edit']);assert.equal(f.record,null);});
test('failed save preserves previous timer',()=>{const f=fixture();f.t.reconcile(now+30000);f.fail=true;assert.throws(()=>f.t.reconcile(now+60000));assert.equal(f.record.id,'dc1');assert.ok(f.triggers.some(t=>t.id==='dc1'));assert.ok(!f.triggers.some(t=>t.id==='dc2'));});
test('duplicate timers repaired without changing current id',()=>{const f=fixture();f.t.reconcile(now+30000);f.triggers.push({id:'duplicate',handler:'discordSchedulerWakeV9_',type:'CLOCK'});f.t.reconcile(now+30000);assert.deepEqual(f.removed,['duplicate']);assert.equal(f.created,1);});
test('missing old timer recreated',()=>{const f=fixture();f.t.reconcile(now+30000);f.triggers=f.triggers.filter(t=>t.id!=='dc1');f.t.reconcile(now+30000);assert.equal(f.created,2);});
const relevant=vm.runInContext('DiscordCalendarEditRelevant_',ctx),event={workbookId:'w',tab:'Jan',firstColumn:1,lastColumn:7};
test('calendar edit triggers replan',()=>assert.equal(relevant(event,'w','Jan'),true));
test('unrelated columns ignored',()=>assert.equal(relevant({...event,firstColumn:9,lastColumn:12},'w','Jan'),false));
test('other workbook ignored',()=>assert.equal(relevant(event,'other','Jan'),false));
test('other month ignored',()=>assert.equal(relevant(event,'w','Feb'),false));
test('checkbox edit and mixed ranges replan, receipt columns ignored',()=>{assert.equal(relevant({...event,firstColumn:8,lastColumn:8},'w','Jan'),true);assert.equal(relevant({...event,firstColumn:13,lastColumn:13},'w','Jan'),true);assert.equal(relevant({...event,firstColumn:8,lastColumn:13},'w','Jan'),true);});
test('invalid source and untrusted existing delivery evidence never schedule',()=>{assert.equal(p([{...i,sourceError:'MISSING_IMAGE_LINK'}]).at,monthEnd);assert.equal(p([{...i,deliveryEvidence:true}]).at,monthEnd);});

const pending=vm.runInContext('DiscordPendingResultJobs_',ctx);
test('result job uses same earliest wake without idle polling',()=>{const r=plan([],{},now,true,0,{},[{key:'result',at:now+60000}]);assert.equal(r.at,now+60000);assert.equal(r.actions.length,0);});
test('due posting has priority over result collection',()=>{const r=plan([i],{},i.when,true,0,{},[{key:'result',at:i.when}]);assert.equal(r.actions.map(a=>a.action).join(','),'DISPATCH,COLLECT_RESULT');});
test('result job also respects disabled flag and rate limit',()=>{assert.equal(plan([],{},now,false,0,{},[{key:'r',at:now}]).at,null);const r=plan([],{},now,true,now+60000,{},[{key:'r',at:now}]);assert.equal(r.at,now+60000);assert.equal(r.actions.length,0);});
test('pending delivered jobs survive month rollover, not other workbook or ready receipts',()=>{const receipts={DC_RECEIPT_1:JSON.stringify({state:'SENT',key:'sheet|dec',resultJob:{state:'PENDING',dueAt:now}}),DC_RECEIPT_2:JSON.stringify({state:'SENT',key:'sheet|jan',resultJob:{state:'READING',leaseUntil:now+1000}}),DC_RECEIPT_3:JSON.stringify({state:'SENT',key:'other|dec',resultJob:{state:'PENDING',dueAt:now}}),DC_RECEIPT_4:JSON.stringify({state:'SENT',key:'sheet|done',resultJob:{state:'READY',dueAt:now}}),DC_RECEIPT_5:'invalid'};const j=pending(receipts,'sheet');assert.equal(j.map(x=>x.key).join(','),'sheet|dec,sheet|jan');assert.equal(j[1].at,now+1000);});

const buildSnapshot=vm.runInContext('DiscordSchedulerBuildSnapshot_',ctx);
test('scheduler resolves all receipts and preparation stamps from one property snapshot',()=>{
 const data={items:Array.from({length:49},(_,i)=>({key:'sheet|doc'+i}))};
 const props={DISCORD_SHEET_ID:'sheet',DC_RECEIPT_doc0:JSON.stringify({key:'sheet|doc0',state:'SENT',resultJob:{state:'PENDING',dueAt:now}}),DC_PREP_doc1:String(now)};
 const r=buildSnapshot(data,props,'sheet',k=>'DC_RECEIPT_'+k.split('|')[1],k=>k.split('|')[1]);
 assert.equal(r.receipts['sheet|doc0'].state,'SENT');assert.equal(r.prepared['sheet|doc1'],now);
 assert.equal(r.resultJobs.length,1);assert.equal(r.data.items.length,49);
});
test('daily terminal receipt still schedules next occurrence on same timer',()=>{const a={key:'sheet|WELCOME_2027-01-02',when:now,enabled:true,recurring:true},b={...a,key:'sheet|WELCOME_2027-01-03',when:now+86400000};const r=p([a,b],{[a.key]:{state:'SENT'}},now);assert.equal(r.at,b.when-120000);assert.equal(r.actions.length,0);const prep=vm.runInContext('DiscordPrepIdentity_',ctx);assert.equal(prep(a),prep(b));});
test('Welcome source edits replan but latest receipt columns do not',()=>{assert.equal(relevant({...event,tab:'Welcome',firstColumn:5,lastColumn:5},'w','Jan'),true);assert.equal(relevant({...event,tab:'Welcome',firstColumn:6,lastColumn:9},'w','Jan'),false);});
test('scheduler diagnostic preserves known code without leaking raw error contents',()=>{const errorCode=vm.runInContext('DiscordSchedulerErrorCode_',ctx);assert.equal(errorCode('DISPATCH',Error('HISTORY_INTEGRITY_REVIEW')),'DISPATCH_HISTORY_INTEGRITY_REVIEW');assert.equal(errorCode('REPLAN',Error('SBR_SHEETS_SCHEDULE_CELLS_HTTP_400_INVALID_ARGUMENT')),'REPLAN_SBR_SHEETS_SCHEDULE_CELLS_HTTP_400_INVALID_ARGUMENT');assert.equal(errorCode('REPLAN',Error('secret token value')),'REPLAN_UNEXPECTED_ERROR');});
const fp=vm.runInContext('DiscordWebhookFingerprint_',ctx),dirty=vm.runInContext('DiscordWebhookDirty_',ctx),nextWake=vm.runInContext('discordWebhookNextAt_',ctx),eventValid=vm.runInContext('DiscordWebhookEventValid_',ctx);
test('webhook fingerprint ignores presentation and receipt projection but detects scheduling changes',()=>{const d={tab:'Jan 2027',items:[{...i,channel:'GENERAL',format:1,docId:'doc',imageId:'pic'}],errors:[]};const hash=s=>require('node:crypto').createHash('sha256').update(s).digest('hex');const a=fp(d,hash);assert.equal(fp({...d,items:[{...d.items[0],title:'new',deliveryEvidence:true,existingMessage:'url',row:3}]},hash),a);for(const change of [{when:i.when+1},{enabled:false},{imageId:'pic2'},{docId:'doc2'},{channel:'ACTIVITY'},{format:3}])assert.notEqual(fp({...d,items:[{...d.items[0],...change}]},hash),a);});
test('webhook debounce maximum thirty seconds and earlier posting wake retained',()=>{const a=dirty(null,now),b=dirty(a,now+9000),c=dirty(b,now+25000);assert.equal(a.at,now+10000);assert.equal(b.at,now+19000);assert.equal(c.at,now+30000);const p={DISCORD_WEBHOOK_ACTIVE:'true',DISCORD_WEBHOOK_SHEET_ID:'fixture',DISCORD_SHEET_ID:'fixture',DISCORD_WEBHOOK_DIRTY:JSON.stringify(c),DISCORD_WEBHOOK_RENEW_AT:String(now+3600000)};const props={getProperty:k=>p[k]??null};assert.equal(nextWake(props,now,now+5000),now+5000);assert.equal(nextWake(props,now,now+60000),now+30000);p.DISCORD_WEBHOOK_ACTIVE='false';assert.equal(nextWake(props,now,now+60000),now+60000);});
test('webhook authentication rejects replay window and invalid signature',()=>{const key='a'.repeat(64),sig='b'.repeat(64),x={ts:now,channel:'12345678-1234-1234-1234-123456789012',resource:'resource_1',number:'2',state:'update',sig};assert.equal(eventValid(x,key,now,()=>sig),true);assert.equal(eventValid({...x,ts:now-300001},key,now,()=>sig),false);assert.equal(eventValid({...x,sig:'c'.repeat(64)},key,now,()=>sig),false);assert.equal(eventValid({...x,number:'01'},key,now,()=>sig),false);});
test('callback-only version has no UI or mail/discord client and private manifest remains private',()=>{const cb=fs.readFileSync(path.join(__dirname,'webhook','Callback.gs'),'utf8'),manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'webhook','appsscript.json'),'utf8'));assert.ok(!/GmailApp|Gmail\.|HtmlService\.|SpreadsheetApp|DriveApp|UrlFetchApp|discordDispatchDue_/.test(cb));assert.equal(manifest.webapp.access,'ANYONE_ANONYMOUS');assert.ok(!manifest.oauthScopes.some(x=>/gmail/i.test(x)));assert.equal(JSON.parse(fs.readFileSync(path.join(__dirname,'../src/appsscript.json'),'utf8')).webapp.access,'MYSELF');new vm.Script(cb);});
const eligible=vm.runInContext('DiscordWebhookFastEligible_',ctx);
test('unchanged webhook fast path forbidden near delivery or renewal and without baseline',()=>{const v={DISCORD_WEBHOOK_ACTIVE:'true',DISCORD_WEBHOOK_SHEET_ID:'s',DISCORD_SHEET_ID:'s',DISCORD_WEBHOOK_DIRTY:JSON.stringify({at:now}),DISCORD_WEBHOOK_NORMAL_AT:String(now+120000),DISCORD_WEBHOOK_RENEW_AT:String(now+3600000),DISCORD_WEBHOOK_FINGERPRINT:'baseline'},p={getProperty:k=>v[k]??null};assert.equal(eligible(p,now),true);v.DISCORD_WEBHOOK_NORMAL_AT=String(now+60000);assert.equal(eligible(p,now),false);v.DISCORD_WEBHOOK_NORMAL_AT=String(now+120000);v.DISCORD_WEBHOOK_RENEW_AT=String(now+50000);assert.equal(eligible(p,now),false);v.DISCORD_WEBHOOK_RENEW_AT='STOP';delete v.DISCORD_WEBHOOK_FINGERPRINT;assert.equal(eligible(p,now),false);});
test('callback validates actual HMAC, coalesces and rejects duplicate and paused notifications',()=>{
 const crypto=require('node:crypto'),key='a'.repeat(64),channel='12345678-1234-1234-1234-123456789012',resource='resource_1',t=Date.now(),p={DISCORD_WEBHOOK_KEY:key,DISCORD_WEBHOOK_ACTIVE:'true',DISCORD_ENABLED:'true',DISCORD_SHEET_ID:'fixture',DISCORD_WEBHOOK_SHEET_ID:'fixture',DISCORD_WEBHOOK_WATCH:JSON.stringify({sheet:'fixture',current:{id:channel,resource,expires:t+3600000,number:'0'}})},triggers=[];
 const mac=(k,v)=>crypto.createHmac('sha256',k).update(v).digest('hex');let creates=0,serial=0;
 const prop={getProperty:k=>p[k]??null,setProperty:(k,v)=>{p[k]=v;}};
 const cb=vm.createContext({PropertiesService:{getScriptProperties:()=>prop},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},Utilities:{Charset:{UTF_8:'UTF-8'},computeHmacSha256Signature:(v,k)=>Array.from(crypto.createHmac('sha256',k).update(v).digest())},ContentService:{MimeType:{JSON:'json'},createTextOutput:s=>({value:s,setMimeType(){return this;}})},ScriptApp:{EventType:{CLOCK:'clock'},getProjectTriggers:()=>triggers.slice(),deleteTrigger:x=>{triggers.splice(triggers.indexOf(x),1);},newTrigger:()=>({timeBased(){return this;},at(){return this;},create(){creates++;const id='timer'+(++serial),x={getUniqueId:()=>id,getHandlerFunction:()=> 'discordSchedulerWakeV9_',getEventType:()=> 'clock'};triggers.push(x);return x;}})}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'webhook','Callback.gs'),'utf8'),cb);cb.discordWebhookProbeIdentity_=()=> 'fixture-identity';p.DISCORD_WEBHOOK_PROBE=JSON.stringify({state:'RECEIVER_VERIFIED',identity:'fixture-identity'});const post=vm.runInContext('doPost',cb);
 function event(number,signed=true){const x={ts:Date.now(),channel,resource,number,state:'update'};x.sig=signed?mac(key,['drive-event-v1',x.ts,channel,resource,number,'update'].join('\n')):'b'.repeat(64);return JSON.parse(post({postData:{contents:JSON.stringify(x)}}).value).ok;}
 assert.equal(event('1',false),false);assert.equal(creates,0);assert.equal(event('2'),true);assert.equal(creates,1);assert.equal(event('2'),true);assert.equal(event('1'),true);assert.equal(creates,1);assert.equal(event('3'),true);assert.equal(creates,1);p.DISCORD_ENABLED='false';assert.equal(event('4'),true);assert.equal(JSON.parse(p.DISCORD_WEBHOOK_WATCH).current.number,'3');assert.equal(creates,1);
});
test('preflight proof requires receiver runtime, exact trigger, paused automation and unchanged identity',()=>{
 const finish=vm.runInContext('DiscordWebhookProbeFinish_',ctx),ready=vm.runInContext('DiscordWebhookProbeReady_',ctx);
 const v={DISCORD_ENABLED:'false',DISCORD_WEBHOOK_PROBE:JSON.stringify({state:'CALLBACK_ACCEPTED',triggerId:'probe',expires:now+300000,identity:'identity'})},p={getProperty:k=>v[k]??null,setProperty:(k,x)=>{v[k]=x;}};
 assert.equal(ready(p,now,'identity'),false);assert.equal(finish(p,{triggerUid:'wrong'},now,'RECEIVER_VERIFIED'),false);
 assert.equal(finish(p,{triggerUid:'probe'},now,'RECEIVER_VERIFIED'),true);assert.equal(ready(p,now,'identity'),true);
 assert.equal(ready(p,now,'changed'),false);assert.equal(ready(p,now+86400001,'identity'),false);
 v.DISCORD_WEBHOOK_PROBE=JSON.stringify({state:'CALLBACK_ACCEPTED',triggerId:'probe',expires:now+300000,identity:'identity'});
 assert.equal(finish(p,{triggerUid:'probe'},now,'CALLBACK_VERSION_EXECUTED'),true);assert.equal(ready(p,now,'identity'),false);
 v.DISCORD_ENABLED='true';v.DISCORD_WEBHOOK_PROBE=JSON.stringify({state:'CALLBACK_ACCEPTED',triggerId:'probe',expires:now+300000,identity:'identity'});
 finish(p,{triggerUid:'probe'},now,'RECEIVER_VERIFIED');assert.equal(JSON.parse(v.DISCORD_WEBHOOK_PROBE).state,'PAUSE_REQUIRED');
});
test('preflight HMAC domain separated and expires',()=>{
 const valid=vm.runInContext('DiscordWebhookProbeValid_',ctx),key='a'.repeat(64),sig='b'.repeat(64),x={kind:'probe',ts:now,nonce:'12345678-1234-1234-1234-123456789012',sig};
 assert.equal(valid(x,key,now,()=>sig),true);assert.equal(valid({...x,kind:'update'},key,now,()=>sig),false);assert.equal(valid({...x,sig:'c'.repeat(64)},key,now,()=>sig),false);assert.equal(valid(x,key,now+300001,()=>sig),false);
});
test('receiver bundle is compiled from shared modules and has no public management RPC',()=>{
 const {assemble}=require('./webhook/build-receiver.cjs'),code=assemble(p=>fs.readFileSync(path.join(__dirname,p),'utf8'));
 const receiver=vm.createContext({});vm.runInContext(code,receiver);
 assert.equal(typeof receiver.discordSchedulerWakeV9_,'function');assert.equal(typeof receiver.discordDispatchDue_,'function');assert.equal(typeof receiver.discordCollectActivityDue_,'function');assert.equal(typeof receiver.discordHistoryStore_,'function');
 for(const name of ['communityDiscordSetEnabled','communityDiscordRecoveryConfirm','discordConnectBot','discordSetCalendarSource','communityDiscordWebhookStart','admin_','doGetHtml'])assert.equal(typeof receiver[name],'undefined');
 assert.equal(typeof receiver.doPost,'function');assert.equal(typeof receiver.doGet,'function');
 const plan=vm.runInContext('DiscordSchedulePlan_',receiver);assert.deepEqual(JSON.parse(JSON.stringify(plan([i],{},now,true,0,{},[]))),JSON.parse(JSON.stringify(p([i],{},now,true,0,{},[]))));
});
test('receiver probe verifies actual shared snapshot and refuses failed access',()=>{
 const {assemble}=require('./webhook/build-receiver.cjs'),code=assemble(p=>fs.readFileSync(path.join(__dirname,p),'utf8'));
 const v={DISCORD_ENABLED:'false'},prop={getProperty:k=>v[k]??null,setProperty:(k,x)=>{v[k]=x;}},t=Date.now();
 const context=vm.createContext({PropertiesService:{getScriptProperties:()=>prop},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},ScriptApp:{getProjectTriggers:()=>[]}});
 vm.runInContext(code,context);context.discordWebhookProbeIdentity_=()=> 'id';
 const reset=()=>{v.DISCORD_WEBHOOK_PROBE=JSON.stringify({state:'CALLBACK_ACCEPTED',triggerId:'p',expires:t+300000,identity:'id'});};
 reset();context.discordSchedulerSnapshot_=()=>({data:{items:[]},receipts:{}});context.discordWebhookProbeWake_({triggerUid:'p'});assert.equal(JSON.parse(v.DISCORD_WEBHOOK_PROBE).state,'RECEIVER_VERIFIED');
 reset();context.discordSchedulerSnapshot_=()=>{throw Error('SHEETS_ACCESS');};context.discordWebhookProbeWake_({triggerUid:'p'});assert.equal(JSON.parse(v.DISCORD_WEBHOOK_PROBE).state,'RECEIVER_ACCESS_FAILED');
});
require('node:child_process').execFileSync(process.execPath,[path.join(__dirname,'webhook','worker.test.mjs')],{stdio:'inherit'});
console.log(n+'/'+n+' passed');
