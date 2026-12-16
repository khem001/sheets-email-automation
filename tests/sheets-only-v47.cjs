const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=['Code.gs','ManagerBackend.gs','PrivateMail.gs','SheetsSetup.gs'].map(n=>fs.readFileSync(path.join(__dirname,'../src',n),'utf8')).join('\n');
new Function('assert',src+String.raw`
assert.deepEqual(findPair_(['Name','Email','ส่งอีเมลอัตโนมัติ','สถานะการส่ง']),{sendCol:3,statusCol:4});
assert.deepEqual(findPair_(['Name','Email','ส่งอีเมล Discord','สถานะการส่ง']),{sendCol:3,statusCol:4});
assert.throws(()=>findPair_(['ส่งอีเมล Discord','ส่งอีเมลอัตโนมัติ','สถานะการส่ง']));
assert.throws(()=>findPair_(['ส่งอีเมลอัตโนมัติ']));
assert.ok(retryable_('INELIGIBLE_STATUS | 2026-12-14'));
assert.equal(sameSnapshot_({eligibility:'A'},{eligibility:'B'}),false);
return true;
`)(assert);
console.log('V4.7 Sheets-only header and status checks passed.');

new Function('assert','console',src+String.raw`
let sends=0,values={2:'Demo',4:'qa@example.invalid',10:'not allowed',12:true,13:''};
const SpreadsheetApp={flush:()=>{}},Utilities={getUuid:()=> 'mock',formatDate:()=> 'mock-time'},MailApp={getRemainingDailyQuota:()=>100,sendEmail:()=>{sends++}};
const sh={getRange:(row,col)=>({getDisplayValue:()=>String(values[col]??''),getValue:()=>values[col],isChecked:()=>values[col]===true,setNote:()=>{},setValue:v=>{values[col]=v}})};
const c={id:'book',gid:7,localImportVersion:47,mode:'ON',approvers:['owner@example.invalid'],nameCol:2,emailCol:4,eligibilityCol:10,allowedStatuses:['allowed'],sendCol:12,statusCol:13};
message_=()=>({subject:'Demo',body:'Demo'});duplicateDelivery_=()=>false;admin_=()=> 'owner@example.invalid';gmailGate_=()=>'';gmailRaw_=()=> 'raw';gmailSendTransport_=()=>{sends++;return {id:'m',threadId:'t'}};
const run=()=>sendApprovedRow_(sh,c,2,'owner@example.invalid');
assert.equal(run(),'INELIGIBLE_STATUS');assert.equal(sends,0);assert.equal(values[12],false);
values[10]='allowed';values[12]=true;values[13]='';assert.equal(run(),'SENT');assert.equal(sends,1);
assert.equal(run(),'ALREADY_PROCESSED_OR_REVIEW');assert.equal(sends,1);
c.mode='OFF';values[13]='';values[12]=true;assert.equal(run(),'DISABLED');assert.equal(sends,1);
`)(assert,{log:()=>{}});
console.log('V4.7 mock status-gated delivery checks passed.');
