const fs=require('node:fs'),assert=require('node:assert/strict');
const html=fs.readFileSync('src/Manager.html','utf8'),js=html.match(/<script>([\s\S]*?)<\/script>/)[1];new Function(js);
for(const id of ['toast','toastText','toastIcon','toastClose','registeredBook'])assert.equal((html.match(new RegExp('id="'+id+'"','g'))||[]).length,1);
const start=js.indexOf('const rpcLabels='),end=js.indexOf('function opts(');
const code=js.slice(start,end);
const elements=new Map(),get=id=>{if(!elements.has(id))elements.set(id,{hidden:true,dataset:{},setAttribute(){},matches(){return false}});return elements.get(id)};
const timers=new Map();let serial=0,resolveRpc,rejectRpc;
const run={withSuccessHandler(f){resolveRpc=f;return this},withFailureHandler(f){rejectRpc=f;return this},managerConnect(){},managerApprove(){}};
const test=new Function('$','google','setTimeout','clearTimeout','assert','resolve','reject','return (async()=>{let toastTimer,working=false,pendingQuery=false;const statusLabels={SENT:"sent",FIRST_SENT:"first"};'+code+'\n'+
'const p=call("managerConnect");assert.equal($("toast").dataset.state,"loading");assert.match($("toastText").textContent,/บันทึก/);resolve();await p;assert.equal($("toast").hidden,true);toast("ok");assert.equal($("toast").dataset.state,"success");err("failure");assert.equal($("toast").dataset.state,"error");toast("wrong");assert.equal($("toastText").textContent,"failure");clearStatus();assert.equal($("toast").hidden,true);sendOutcome("FIRST_SENT");assert.equal($("toast").dataset.state,"error");clearStatus();const q=call("managerApprove");reject(Error("bad"));try{await q;assert.fail()}catch(e){err(e)}assert.equal($("toast").dataset.state,"error");assert.equal($("toastText").textContent,"bad");})()');
test(get,{script:{run}},f=>{timers.set(++serial,f);return serial},id=>timers.delete(id),assert,()=>resolveRpc(),e=>rejectRpc(e)).then(()=>console.log('V4.12 floating status checks passed'),e=>{console.error(e);process.exitCode=1});
