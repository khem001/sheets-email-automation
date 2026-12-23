const fs=require('node:fs'),assert=require('node:assert/strict');
const src=['Code.gs','ManagerBackend.gs','PrivateMail.gs'].map(n=>fs.readFileSync('src/'+n,'utf8')).join('\n');
new Function('assert','console',src+String.raw`
const store={},p={getProperty:k=>store[k]??null,getProperties:()=>({...store}),setProperty:(k,v)=>{store[k]=v},deleteProperty:k=>delete store[k]};
let seq=0,timers=[],sent=[],held=false,fail=false,gate='',template='T',mutate=false,notes={},failTimer=false;
const c={id:'book',gid:7,mode:'ON',uid:'edit',approvers:['owner@example.invalid'],nameCol:2,emailCol:4,sendCol:12,statusCol:13};
const rows={2:{2:'A',4:'a@example.invalid',12:true,13:''},3:{2:'B',4:'b@example.invalid',12:true,13:''},4:{2:'C',4:'c@example.invalid',12:true,13:''},5:{2:'D',4:'d@example.invalid',12:true,13:''}};
const sh={getSheetId:()=>7,getLastRow:()=>5,getRange:(row,col)=>({getDisplayValue:()=>String(rows[row][col]??''),getValue:()=>rows[row][col],isChecked:()=>rows[row][col]===true,getNote:()=>notes[row]||'',setNote:v=>{notes[row]=v},setValue:v=>{rows[row][col]=v}})};
const Utilities={getUuid:()=>String(++seq).padStart(6,'0'),formatDate:()=> '2026-12-16 12:00:00',newBlob:s=>({getBytes:()=>({length:s.length})})};
const SpreadsheetApp={flush:()=>{}};
const ScriptApp={EventType:{CLOCK:'clock'},getProjectTriggers:()=>timers.slice(),deleteTrigger:t=>{timers=timers.filter(x=>x!==t)},newTrigger:name=>({timeBased:()=>({after:ms=>({create:()=>{if(failTimer)throw Error('trigger quota');const id='timer'+(++seq),t={getUniqueId:()=>id,getHandlerFunction:()=>name,getEventType:()=> 'clock'};timers.push(t);return t}})})})};
const LockService={getScriptLock:()=>({waitLock:()=>{assert.equal(held,false);held=true},releaseLock:()=>{held=false}})};
props_=()=>p;admin_=()=>c.approvers[0];senderReady_=()=>true;tab_=()=>c;registeredTab_=()=>c;source_=()=>sh;gmailGate_=()=>gate;queueTemplateToken_=()=>template;
const realSend=sendApprovedRow_,realFinish=finishSequence_,realBatchContinue=queueBatchContinue_,realKick=kickEmailQueue_;
// Keep the established deferred-delivery scenarios; enable the real fast-start below.
kickEmailQueue_=()=>({processed:0});
// Preserve the legacy single-job scenarios; exercise real batching separately below.
queueBatchContinue_=()=>false;
sendApprovedRow_=(sheet,config,row,actor,s)=>{
 assert.equal(held,false);assert.ok(queueActive_());
 if(fail){rows[row][13]='SENDING';throw Error('uncertain')}
 sent.push(row);rows[row][13]='SENT';return 'SENT';
};
const add=row=>queueLock_(()=>enqueueApproved_(sh,c,row,c.approvers[0],snapshot_(sh,c,row)));
const wake=()=>{const uid=timers[0].getUniqueId();timers=timers.slice(1);return runEmailQueue({triggerUid:uid})};
assert.equal(add(2),'QUEUED');assert.equal(add(3),'QUEUED');assert.equal(add(2),'QUEUED');assert.equal(queueJobs_().length,2);assert.equal(timers.length,1);assert.equal(sent.length,0);
wake();assert.deepEqual(sent,[2]);assert.equal(queueJobs_().length,1);assert.equal(timers.length,1);assert.equal(queueActive_(),null);
const snap={...snapshot_(sh,c,3),id:c.id,gid:c.gid,mode:c.mode};assert.equal(managerResetPendingCheckbox(snap),true);assert.equal(rows[3][12],false);assert.equal(statusCode_(rows[3][13]),'QUEUE_CANCELLED');assert.equal(timers.length,0);
add(4);rows[4][4]='new@example.invalid';wake();assert.deepEqual(sent,[2]);assert.equal(queueJobs_().length,0);assert.equal(statusCode_(rows[4][13]),'QUEUE_CANCELLED');
rows[4]={2:'C',4:'c@example.invalid',12:true,13:''};add(4);add(5);fail=true;wake();assert.equal(statusCode_(rows[4][13]),'REVIEW_REQUIRED');assert.equal(queueJobs_().length,1);assert.deepEqual(sent,[2]);
fail=false;gate='GMAIL_LIMIT';wake();assert.equal(timers.length,0);assert.equal(queueJobs_().length,1);
gate='';managerWakeQueue();wake();assert.deepEqual(sent,[2,5]);assert.equal(timers.length,0);
rows[3]={2:'B',4:'b@example.invalid',12:true,13:''};add(3);const j=queueLock_(()=>queueClaim_({triggerUid:timers[0].getUniqueId()}));assert.equal(j.row,3);assert.throws(()=>queueLock_(()=>queueCancelPending_(c,3)));assert.equal(queueJobs_().length,1);
p.setProperty(QUEUE_ACTIVE,JSON.stringify({key:j.key,token:j.token,until:Date.now()-1}));wake();assert.equal(statusCode_(rows[3][13]),'REVIEW_REQUIRED');assert.deepEqual(sent,[2,5]);assert.equal(queueJobs_().length,0);assert.equal(timers.length,0);
rows[2]={2:'A',4:'a@example.invalid',12:false,13:''};
rows[3]={2:'B',4:'b@example.invalid',12:true,13:''};
const web={...snapshot_(sh,c,2),id:c.id,gid:c.gid,mode:c.mode};
assert.equal(managerApprove(web).outcome,'QUEUED');
const edit={source:{getId:()=>c.id},triggerUid:c.uid,value:'TRUE',oldValue:'FALSE',user:{getEmail:()=>c.approvers[0]},range:{getSheet:()=>sh,getNumRows:()=>1,getNumColumns:()=>1,getColumn:()=>12,getRow:()=>3}};
assert.equal(handleApprovalEdit(edit),'QUEUED');assert.equal(queueJobs_().length,2);
const timer=timers[0].getUniqueId();runEmailQueue({triggerUid:'stale'});assert.equal(timers[0].getUniqueId(),timer);assert.deepEqual(sent,[2,5]);
wake();assert.deepEqual(sent,[2,5,2]);wake();assert.deepEqual(sent,[2,5,2,3]);assert.equal(timers.length,0);
const ev=(row,value)=>({...edit,value,oldValue:value==='TRUE'?'FALSE':'TRUE',range:{...edit.range,getRow:()=>row}});
rows[2]={2:'A',4:'a@example.invalid',12:true,13:''};assert.equal(handleApprovalEdit(ev(2,'TRUE')),'QUEUED');
rows[2][12]=false;assert.equal(handleApprovalEdit(ev(2,'FALSE')),'QUEUE_CANCELLED');assert.equal(queueJobs_().length,0);assert.equal(timers.length,0);
rows[2][12]=true;assert.equal(handleApprovalEdit(ev(2,'TRUE')),'QUEUED');
const activeJob=queueLock_(()=>queueClaim_({triggerUid:timers[0].getUniqueId()}));rows[2][12]=false;
assert.equal(handleApprovalEdit(ev(2,'FALSE')),'QUEUE_CANCEL_REQUESTED');assert.equal(queueActive_().cancelled,true);
rows[2][12]=true;assert.equal(handleApprovalEdit(ev(2,'TRUE')),'QUEUE_CANCEL_REQUESTED');assert.equal(queueMayContinue_(c,2),false);
assert.equal(queueProcess_(activeJob),'QUEUE_CANCELLED');queueLock_(()=>queueFinish_(activeJob));assert.equal(timers.length,0);
rows[2]={2:'A',4:'a@example.invalid',12:true,13:'ส่งฉบับแรกแล้ว (FIRST_SENT) | old'};
template='private:hash';notes[2]=JSON.stringify({version:1,id:'m',threadId:'thread',email:'a@example.invalid',sender:c.approvers[0],templateHash:'hash',workbook:c.id,gid:c.gid,row:2});
assert.equal(handleApprovalEdit(ev(2,'TRUE')),'QUEUED');assert.equal(queueJobs_()[0].kind,'reply');
rows[2][12]=false;assert.equal(handleApprovalEdit(ev(2,'FALSE')),'QUEUE_CANCELLED');assert.equal(statusCode_(rows[2][13]),'FIRST_SENT');assert.ok(notes[2].includes('thread'));
rows[2][12]=true;assert.equal(handleApprovalEdit(ev(2,'TRUE')),'QUEUED');
message_=()=>({hash:'hash'});let replies=0;finishSequence_=(sheet,config,row,m,r)=>{assert.equal(r.id,'m');replies++;rows[row][13]=statusValue_('SENT');return 'SENT'};
wake();assert.equal(replies,1);assert.deepEqual(sent,[2,5,2,3]);assert.equal(handleApprovalEdit(ev(2,'TRUE')),'ALREADY_PROCESSED_OR_REVIEW');
rows[2][13]='FIRST_SENT | old';notes[2]=JSON.stringify({...JSON.parse(notes[2]),replyId:'already'});assert.throws(()=>handleApprovalEdit(ev(2,'TRUE')));assert.equal(queueJobs_().length,0);
assert.equal(statusCode_('SENT | old'),'SENT');assert.equal(statusCode_(statusValue_('SENT')),'SENT');
 // Real delivery engine, with a fake Gmail endpoint. Cancel during the first in-flight message.
sendApprovedRow_=realSend;finishSequence_=realFinish;duplicateDelivery_=()=>false;
rows[2]={2:'A',4:'a@example.invalid',12:true,13:''};notes[2]='';
message_=()=>({subject:'Hello',body:'First',followup:{body:'Second',htmlBody:'<p>Second</p>'},hash:'hash'});
gmailRaw_=(msg,email,sender,parent)=>({email,parent});let deliveries=[],cancelDuringFirst=true;
const Gmail={Users:{Messages:{get:()=>({id:'first-id',threadId:'thread',labelIds:['SENT'],payload:{headers:[{name:'Message-ID',value:'<first@example.invalid>'},{name:'To',value:'a@example.invalid'}]}})}}};
gmailSendTransport_=(raw,thread)=>{
 assert.equal(held,false);deliveries.push(thread||'first');
 if(!thread&&cancelDuringFirst){rows[2][12]=false;assert.equal(handleApprovalEdit(ev(2,'FALSE')),'QUEUE_CANCEL_REQUESTED');}
 return {id:thread?'reply-id':'first-id',threadId:'thread'};
};
assert.equal(handleApprovalEdit(ev(2,'TRUE')),'QUEUED');wake();
assert.deepEqual(deliveries,['first']);assert.equal(statusCode_(rows[2][13]),'FIRST_SENT');assert.equal(JSON.parse(notes[2]).id,'first-id');assert.equal(timers.length,0);
cancelDuringFirst=false;rows[2][12]=true;assert.equal(handleApprovalEdit(ev(2,'TRUE')),'QUEUED');wake();
assert.deepEqual(deliveries,['first','thread']);assert.equal(statusCode_(rows[2][13]),'SENT');assert.equal(JSON.parse(notes[2]).replyId,'reply-id');
rows[2][12]=false;handleApprovalEdit(ev(2,'FALSE'));rows[2][12]=true;assert.equal(handleApprovalEdit(ev(2,'TRUE')),'ALREADY_PROCESSED_OR_REVIEW');assert.equal(timers.length,0);
 // One trigger now drains multiple explicitly approved FIFO jobs.
 queueBatchContinue_=realBatchContinue;
 let batch=[],batchWatchdogs=[],batchDeadlines=[];
 sendApprovedRow_=(sheet,config,row)=>{assert.equal(held,false);assert.ok(queueActive_());batch.push(row);batchWatchdogs.push(timers[0].getUniqueId());batchDeadlines.push(queueActive_().until);rows[row][13]='SENT';return 'SENT'};
 for(const row of [2,3,4,5]){rows[row]={2:'Batch '+row,4:'batch'+row+'@example.invalid',12:true,13:''};add(row)}
 assert.equal(timers.length,1);wake();assert.deepEqual(batch,[2,3,4,5]);assert.equal(new Set(batchWatchdogs).size,1);assert.equal(new Set(batchDeadlines).size,1);assert.equal(queueJobs_().length,0);assert.equal(timers.length,0);assert.equal(queueActive_(),null);assert.equal(queueMailCache_,null);assert.equal(queueMimeAssets_,null);
 // A gate reached between recipients stops the batch, leaving the next job durable.
 for(const row of [2,3]){rows[row]={2:'Gate '+row,4:'gate'+row+'@example.invalid',12:true,13:''};add(row)}
 sendApprovedRow_=(sheet,config,row)=>{batch.push(row);rows[row][13]='SENT';gate='GMAIL_LIMIT';return 'SENT'};
 wake();assert.equal(queueJobs_().length,1);assert.equal(queueJobs_()[0].row,3);assert.equal(timers.length,0);
 gate='';sendApprovedRow_=(sheet,config,row)=>{batch.push(row);rows[row][13]='SENT';return 'SENT'};managerWakeQueue();wake();assert.equal(queueJobs_().length,0);
 assert.equal(queueBatchContinue_(Date.now(),QUEUE_BATCH_MAX,1),false);
 assert.equal(queueBatchContinue_(Date.now()-QUEUE_BATCH_SOFT_MS,1,1),false);
 assert.equal(queueBatchContinue_(Date.now(),1,1),true);
 // A live approval starts the worker immediately, with no scheduled wake needed.
 kickEmailQueue_=realKick;
 rows[2]={2:'Fast',4:'fast@example.invalid',12:true,13:''};
 let fastSent=0;
 sendApprovedRow_=(sheet,config,row)=>{assert.equal(held,false);assert.ok(queueActive_());fastSent++;rows[row][13]='SENT';return 'SENT'};
 assert.equal(handleApprovalEdit(ev(2,'TRUE')),'QUEUED');assert.equal(fastSent,1);assert.equal(statusCode_(rows[2][13]),'SENT');assert.equal(timers.length,0);
 // Concurrent fast-start preserves the active lease and its watchdog.
 rows[3]={2:'Concurrent',4:'concurrent@example.invalid',12:true,13:''};add(3);
 const claimed=queueLock_(()=>queueClaim_({triggerUid:timers[0].getUniqueId()})),fastWatchdog=timers[0].getUniqueId();
 assert.equal(managerStartApprovedQueue().active,true);assert.equal(timers[0].getUniqueId(),fastWatchdog);
 assert.equal(queueLock_(()=>queueClaim_(null,true)),null);assert.equal(timers[0].getUniqueId(),fastWatchdog);assert.equal(queueActive_().token,claimed.token);
 assert.equal(queueProcess_(claimed),'SENT');queueLock_(()=>queueFinish_(claimed));assert.equal(fastSent,2);
 // An old scheduled trigger cannot replay a completed fast-start.
 runEmailQueue({triggerUid:fastWatchdog});assert.equal(fastSent,2);assert.equal(timers.length,0);
 // A pending approved job can be kicked by the web without approving any new recipient.
 rows[4]={2:'Web',4:'web@example.invalid',12:true,13:''};add(4);
 assert.equal(managerStartApprovedQueue().processed,1);assert.equal(fastSent,3);assert.equal(queueJobs_().length,0);
 // A failed watchdog replacement must not delete the already-armed fallback.
 rows[5]={2:'Fallback',4:'fallback@example.invalid',12:true,13:''};add(5);
 const fallback=timers[0].getUniqueId();failTimer=true;
 assert.equal(managerStartApprovedQueue().deferred,true);
 assert.equal(queueActive_(),null);assert.equal(queueJobs_().length,1);
 assert.equal(timers.length,1);assert.equal(timers[0].getUniqueId(),fallback);
 assert.equal(props_().getProperty(QUEUE_TIMER),fallback);assert.equal(fastSent,3);
 failTimer=false;wake();assert.equal(fastSent,4);assert.equal(queueJobs_().length,0);assert.equal(timers.length,0);
 // A failed next-batch wake preserves the current watchdog and the next durable job.
 rows[2]={2:'Batch A',4:'a@example.invalid',12:true,13:''};add(2);
 rows[3]={2:'Batch B',4:'b@example.invalid',12:true,13:''};add(3);
 const claimedAgain=queueLock_(()=>queueClaim_(null,true)),oldWatchdog=timers[0].getUniqueId();
 queueProcess_(claimedAgain);failTimer=true;
 assert.throws(()=>queueLock_(()=>queueFinish_(claimedAgain,false)),/trigger quota/);
 assert.equal(queueActive_(),null);assert.equal(queueJobs_().length,1);assert.equal(timers[0].getUniqueId(),oldWatchdog);
 failTimer=false;wake();assert.equal(queueJobs_().length,0);assert.equal(timers.length,0);
 // Initial scheduling failure must not falsely reject an already durable approval.
 rows[4]={2:'Wake failure',4:'wake@example.invalid',12:true,13:''};failTimer=true;
 assert.equal(add(4),'QUEUED');assert.equal(statusCode_(rows[4][13]),'QUEUED');
 assert.equal(queueJobs_().length,1);assert.equal(timers.length,0);
 assert.equal(managerStartApprovedQueue().deferred,true);assert.equal(queueActive_(),null);
 const beforeRecovery=fastSent;failTimer=false;
 assert.equal(managerStartApprovedQueue().processed,1);
 assert.equal(fastSent,beforeRecovery+1);assert.equal(queueJobs_().length,0);assert.equal(timers.length,0);
 assert.equal(managerStartApprovedQueue().processed,0);assert.equal(fastSent,beforeRecovery+1);

`)(assert,{log:()=>{}});
console.log('V4.14 FIFO, no idle timer, cancellation, quota pause and expired claim tests passed.');
