const fs=require('node:fs'),assert=require('node:assert/strict');
const src=['Code.gs','ManagerBackend.gs','PrivateMail.gs'].map(n=>fs.readFileSync('src/'+n,'utf8')).join('\n');
new Function('assert','console',src+String.raw`
let release=0,run=0,active=null;
const LockService={getScriptLock:()=>({waitLock:ms=>assert.equal(ms,30000),releaseLock:()=>{release++}})};
queueActive_=()=>active;
assert.equal(locked_(()=>++run),1);assert.equal(release,1);
active={key:'job'};assert.throws(()=>locked_(()=>++run));assert.equal(run,1);assert.equal(release,2);
assert.equal(queueLock_(()=>++run),2);assert.equal(release,3);
assert.throws(()=>queueLock_(()=>{throw Error('failure')}));assert.equal(release,4);
`)(assert,{log:()=>{}});
console.log('V4.14 short lock and active-worker mutation guard checks passed.');
