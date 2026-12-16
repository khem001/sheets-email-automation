const fs=require('node:fs'),assert=require('node:assert/strict');
const src=fs.readFileSync('src/Code.gs','utf8');
assert.ok(!src.includes('MailApp.sendEmail'));assert.ok(!src.includes('MailApp.getRemainingDailyQuota'));
new Function('assert',src+String.raw`
const data={},p={getProperty:k=>data[k]??null,setProperty:(k,v)=>{data[k]=v},getProperties:()=>({...data}),deleteProperty:k=>delete data[k]};
props_=()=>p;
const now=Date.UTC(2026,11,16,4,0,30);
recordGmailAccepted_(now-1000);recordGmailAccepted_(now-60000);recordGmailAccepted_(now-24*3600000);
let u=gmailUsage_(now);assert.equal(u.accepted24h,2);assert.equal(u.remaining,null);assert.equal(u.daily['2026-12-16'],2);
assert.equal(gmailFailureKind_(Error('403 insufficient permission')),'AUTH');
assert.equal(recordGmailFailure_(Error('429 mail sending limit'),now),'DAILY_LIMIT');assert.equal(gmailBlock_(now).kind,'DAILY_LIMIT');assert.equal(gmailBlock_(now+3600001),null);
assert.equal(recordGmailFailure_(Error('503 unavailable'),now),'UNCERTAIN');
let calls=[];const Gmail={Users:{Messages:{send:(...args)=>{calls.push(args);return {id:'m',threadId:'t'}}}}};
const Utilities={base64DecodeWebSafe:()=>[1,2,3],newBlob:(bytes,type)=>({bytes,type})};
gmailSendTransport_('small');gmailSendTransport_('x'.repeat(GMAIL_RAW_JSON_LIMIT+1),'t');
assert.equal(calls[0][0].raw,'small');assert.equal(calls[1][2].type,'message/rfc822');assert.equal(calls[1][0].threadId,'t');
`)(assert);
console.log('V4.13 Gmail transport, usage, and limit tests passed.');
