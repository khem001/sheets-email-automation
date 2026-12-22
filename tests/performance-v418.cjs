const fs=require('node:fs'),assert=require('node:assert/strict');
const code=fs.readFileSync('src/Code.gs','utf8'),back=fs.readFileSync('src/ManagerBackend.gs','utf8'),html=fs.readFileSync('src/Manager.html','utf8');
new Function(code);new Function(back);new Function(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
new Function('assert',code+String.raw`
let reads=0,checks=0,rawReads=0,opens=0;
const SpreadsheetApp={openById:id=>({id,open:++opens})};
const c={nameCol:2,emailCol:4,eligibilityCol:8,sendCol:12,statusCol:13,legacySentCol:14};
const row={2:'Name',4:'a@example.invalid',8:' OK ',12:true,13:'QUEUED',14:''};
const sh={getRange:(r,c,n,w)=>({getDisplayValues:()=>{reads++;return [Array.from({length:w},(_,i)=>String(row[c+i]??''))]},getDisplayValue:()=>{reads++;return String(row[c]??'')},isChecked:()=>{checks++;return row[c]===true},getValue:()=>{rawReads++;return row[c]}})};
assert.deepEqual(snapshot_(sh,c,2),{row:2,name:'Name',email:'a@example.invalid',eligibility:'OK',checked:true,status:'QUEUED',legacySent:false});
assert.equal(reads,1);assert.equal(checks,1);assert.equal(rawReads,1);
row[12]=false;row[13]='SENT';row[14]=0;assert.equal(snapshot_(sh,c,2).checked,false);assert.equal(snapshot_(sh,c,2).status,'SENT');assert.equal(snapshot_(sh,c,2).legacySent,true);
queueWorkerContext_=true;queueBooks_=new Map();assert.equal(deliveryBook_('A'),deliveryBook_('A'));assert.equal(opens,1);assert.notEqual(deliveryBook_('A'),deliveryBook_('B'));assert.equal(opens,2);
queueWorkerContext_=false;assert.notEqual(deliveryBook_('A'),deliveryBook_('A'));
`)(assert);
const epoch=back.slice(back.indexOf('function perfEpoch_'),back.indexOf('function perfKey_'));
new Function('assert',epoch+String.raw`
const state={},cache={get:k=>state[k],put:(k,v)=>state[k]=v};let seq=0;const Utilities={getUuid:()=>String(++seq)};
const a=perfEpoch_(cache,false,'dashboard'),b=perfEpoch_(cache,false,'recipients');assert.notEqual(a,b);
assert.notEqual(perfEpoch_(cache,true,'recipients'),b);assert.equal(perfEpoch_(cache,false,'dashboard'),a);
`)(assert);
const read=html.slice(html.indexOf('const stateRequests='),html.indexOf('function toast('));
const refresh=html.slice(html.indexOf('function refreshAfterWrite('),html.indexOf('function dashboard('));
new Function('assert',read+refresh+String.raw`
const dirtyViews=new Set(),loads=[];let active='recipients',token=0,page=0,current={size:25,total:50},calls=0;const el={removeAttribute:()=>{},disabled:false},$=()=>el;
const load=(...a)=>loads.push(a),call=()=>{calls++;return Promise.resolve({})},quietCall=call;
const a=readViewState(false,'recipients',0,{},{}),b=readViewState(true,'recipients',0,{},{});assert.equal(a,b);assert.equal(calls,1);
refreshAfterWrite('delivery',true);assert.equal(loads.length,0);assert.equal(dirtyViews.has('editor'),false);
assert.notEqual(readViewState(false,'recipients',0,{},{}),a);assert.equal(calls,2);
dirtyViews.clear();active='editor';refreshAfterWrite('template');assert.equal(dirtyViews.has('dashboard'),false);assert.equal(dirtyViews.has('editor'),true);assert.equal(loads.length,1);
`)(assert);
console.log('V4.18 batch snapshot, execution handles, scoped refresh and request coalescing tests passed.');
