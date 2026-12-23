const fs=require('node:fs'),assert=require('node:assert/strict');
const h=fs.readFileSync('src/Manager.html','utf8'),b=fs.readFileSync('src/ManagerBackend.gs','utf8');
new Function(h.match(/<script>([\s\S]*?)<\/script>/)[1]);new Function(b);
const client=h.slice(h.indexOf('const stateRequests='),h.indexOf('function toast('));
const readiness=b.slice(b.indexOf('function readiness_('),b.indexOf('function managerPinSender('));
const index=b.slice(b.indexOf('function recipientIndex_('),b.indexOf('function filterRows_('));
new Function('assert',readiness+String.raw`
let template=0,sources=0,trigger=0,queue=0;
const admin_=()=> 'owner',props_=()=>({getProperty:()=> 'owner'}),senderReady_=()=>true,message_=()=>{template++;return {}},compose_=()=>{},managedTriggers_=()=>{trigger++;return []},SpreadsheetApp={openById:()=>({})},source_=()=>{sources++},gmailAuthorizationReady_=()=>true,gmailBlock_=()=>null,migrationStatus_=()=>null,queueStatus_=()=>{queue++;return {}},needsEligibility_=()=>false;
const c=[{id:'A',gid:1,sheet:'07'}];
for(const k of ['account','sheets','automation'])assert.equal(readiness_(c,k).senderReady,true);
assert.deepEqual([template,sources,trigger,queue],[0,0,0,0]);
readiness_(c,'trigger');assert.deepEqual([template,sources,trigger,queue],[0,0,1,1]);
assert.equal(readiness_(c).templateReady,true);assert.deepEqual([template,sources,trigger,queue],[1,1,2,2]);
`)(assert);
new Function('assert',index+String.raw`
let seen=[];
const rows={1:['Name',''],2:['a@example.invalid',''],3:['SENT',''],4:['irrelevant',''],5:['note',''],6:['eligibility','']};
const sh={getLastRow:()=>3,getRange:()=>({getValues:()=>[[true],[false]]})},perfDisplayColumns_=(sh,r,n,cols)=>{seen=cols;return new Map(cols.filter(Boolean).map(c=>[c,rows[c]]))},readDeadline_=()=>Infinity,checkReadTime_=()=>{},emailKey_=s=>s,validEmail_=s=>s.includes('@'),rowCategory_=r=>r.status==='SENT'?'sent':'pending';
const result=recipientIndex_(sh,{id:'A',gid:7,nameCol:1,emailCol:2,statusCol:3,packageCol:4,noteCol:5,eligibilityCol:6,sendCol:7},Infinity,true);
assert.deepEqual(seen,[1,2,3,undefined]);assert.equal(result.rows.length,1);assert.equal(result.rows[0].category,'sent');assert.equal(result.rows[0].note,undefined);assert.equal(result.rows[0].name,undefined);assert.deepEqual(result.packages,[]);
`)(assert);
(async()=>{
await new Function('assert',client+String.raw`
return (async()=>{
 let clock=100,calls=0;const Date={now:()=>clock};
 const call=()=>Promise.resolve({items:[{name:'Row'}],serial:++calls}),quietCall=call;
 const f={tab:'all',q:''};
 const p=readViewState(false,'recipients',0,f,{}),q=readViewState(true,'recipients',0,f,{});assert.equal(p,q);
 const first=await p;first.items[0].name='mutated';
 assert.equal((await readViewState(false,'recipients',0,f,{})).items[0].name,'Row');assert.equal(calls,1);
 await readViewState(false,'recipients',25,f,{});assert.equal(calls,2);
 await readViewState(false,'recipients',0,f,{});assert.equal(calls,2);
 viewRevision.set('recipients',1);await readViewState(false,'recipients',0,f,{});assert.equal(calls,3);
 clock+=15001;await readViewState(false,'recipients',0,f,{});assert.equal(calls,4);
 await readViewState(false,'recipients',0,f,{force:true});assert.equal(calls,5);
 for(let i=0;i<12;i++)await readViewState(false,'recipients',i*25,f,{});
 assert.ok(viewResults.size<=8);
 await readViewState(false,'settings',0,null,{settingsScope:'account'});const before=calls;
 await readViewState(false,'settings',0,null,{settingsScope:'account'});assert.equal(calls,before);
 await readViewState(false,'settings',0,null,{settingsScope:'trigger'});await readViewState(false,'settings',0,null,{settingsScope:'trigger'});assert.equal(calls,before+2);
})()
`)(assert);
console.log('V4.24 scoped readiness, compact dashboard, bounded browser cache and invalidation passed.');
})().catch(e=>{console.error(e);process.exitCode=1});
