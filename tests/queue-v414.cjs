const fs=require('node:fs'),assert=require('node:assert/strict');
const src=['Code.gs','ManagerBackend.gs','PrivateMail.gs'].map(n=>fs.readFileSync('src/'+n,'utf8')).join('\n');
new Function('assert','console',src+String.raw`
const store={},p={getProperty:k=>store[k]??null,getProperties:()=>({...store}),setProperty:(k,v)=>{store[k]=v},deleteProperty:k=>delete store[k]};
let seq=0,timers=[],sent=[],held=false,fail=false,gate='',template='T',mutate=false;
const c={id:'book',gid:7,mode:'ON',uid:'edit',approvers:['owner@example.invalid'],nameCol:2,emailCol:4,sendCol:12,statusCol:13};
const rows={2:{2:'A',4:'a@example.invalid',12:true,13:''},3:{2:'B',4:'b@example.invalid',12:true,13:''},4:{2:'C',4:'c@example.invalid',12:true,13:''},5:{2:'D',4:'d@example.invalid',12:true,13:''}};
const sh={getSheetId:()=>7,getLastRow:()=>5,getRange:(row,col)=>({getDisplayValue:()=>String(rows[row][col]??''),getValue:()=>rows[row][col],isChecked:()=>rows[row][col]===true,setValue:v=>{rows[row][col]=v}})};
const Utilities={getUuid:()=>String(++seq).padStart(6,'0'),formatDate:()=> '2026-12-16 12:00:00',newBlob:s=>({getBytes:()=>({length:s.length})})};
const SpreadsheetApp={flush:()=>{}};
const ScriptApp={EventType:{CLOCK:'clock'},getProjectTriggers:()=>timers.slice(),deleteTrigger:t=>{timers=timers.filter(x=>x!==t)},newTrigger:name=>({timeBased:()=>({after:ms=>({create:()=>{const id='timer'+(++seq),t={getUniqueId:()=>id,getHandlerFunction:()=>name,getEventType:()=> 'clock'};timers.push(t);return t}})})})};
const LockService={getScriptLock:()=>({waitLock:()=>{assert.equal(held,false);held=true},releaseLock:()=>{held=false}})};
props_=()=>p;admin_=()=>c.approvers[0];senderReady_=()=>true;tab_=()=>c;registeredTab_=()=>c;source_=()=>sh;gmailGate_=()=>gate;queueTemplateToken_=()=>template;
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
`)(assert,{log:()=>{}});
console.log('V4.14 FIFO, no idle timer, cancellation, quota pause and expired claim tests passed.');
