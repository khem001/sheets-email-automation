const fs=require('node:fs'),assert=require('node:assert/strict');
const src=['Code.gs','ManagerBackend.gs','PrivateMail.gs','SheetsSetup.gs'].map(n=>fs.readFileSync('src/'+n,'utf8')).join('\n');
new Function('assert','console',src+String.raw`
const c={id:'A',gid:1,mode:'ON',approvers:['owner@example.invalid'],nameCol:2,emailCol:4,sendCol:5,statusCol:6};
let values={2:'QA',4:'qa@example.invalid',5:true,6:'REVIEW_REQUIRED | old'},note='{"id":"old-receipt"}',store={},failStore=false,serial=0,sends=0;
const p={getProperty:k=>store[k]??null,getProperties:()=>({...store}),setProperty:(k,v)=>{if(failStore)throw Error('quota');store[k]=v}};
const sh={getLastRow:()=>2,getRange:(row,col)=>({getDisplayValue:()=>String(values[col]??''),getValue:()=>values[col],isChecked:()=>values[col]===true,setValue:v=>{values[col]=v},getNote:()=>note,clearNote:()=>{note=''}})};
const Utilities={getUuid:()=>String(++serial),newBlob:s=>({getBytes:()=>({length:s.length})}),formatDate:()=> 'mock'};
const SpreadsheetApp={flush:()=>{}},MailApp={sendEmail:()=>{sends++}};
admin_=()=> 'owner@example.invalid';senderReady_=()=>true;locked_=f=>f();tab_=()=>c;source_=()=>sh;props_=()=>p;
const req=()=>({snapshot:{...snapshot_(sh,c,2),id:c.id,gid:c.gid,mode:c.mode},confirmed:true});
assert.throws(()=>managerResetDelivery({...req(),confirmed:false}));assert.equal(values[5],true);
failStore=true;assert.throws(()=>managerResetDelivery(req()));assert.equal(values[6],'REVIEW_REQUIRED | old');assert.equal(note,'{"id":"old-receipt"}');
failStore=false;const stale=req();assert.equal(managerResetDelivery(req()).outcome,'RETRY_READY');assert.equal(values[5],false);assert.equal(statusCode_(values[6]),'RETRY_READY');assert.equal(note,'');assert.equal(sends,0);
const audits=retryAudits_();assert.equal(audits.length,1);assert.equal(audits[0].receipt,'{"id":"old-receipt"}');assert.equal(archivedOther_(audits,c,2,values[4]),false);assert.equal(archivedOther_(audits,{id:'B',gid:1},2,values[4]),true);assert.equal(archivedOther_(audits,c,3,values[4]),true);assert.equal(retryable_(values[6]),true);assert.throws(()=>managerResetDelivery(stale));
values[6]='SENDING | old';assert.throws(()=>managerResetDelivery(req()));
`)(assert,{log:()=>{}});
console.log('V4.12.1 reset audit, no-send, stale request and cross-row evidence checks passed.');
