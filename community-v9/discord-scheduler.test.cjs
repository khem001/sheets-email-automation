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
console.log(n+'/'+n+' passed');
