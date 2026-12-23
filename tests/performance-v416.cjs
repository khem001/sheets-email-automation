const fs=require('node:fs'),assert=require('node:assert/strict'),zlib=require('node:zlib');
const src=fs.readFileSync('src/ManagerBackend.gs','utf8'),html=fs.readFileSync('src/Manager.html','utf8');
new Function(src);new Function(html.match(/<script>([\s\S]*?)<\/script>/)[1]);
const helper=src.slice(src.indexOf('const PERF_TTL='),src.indexOf('function recipientIndex_'));
new Function('assert','zlib',helper+String.raw`
const store={},cache={get:k=>store[k]||null,put:(k,v)=>{store[k]=v},putAll:o=>Object.assign(store,o),getAll:ks=>Object.fromEntries(ks.filter(k=>k in store).map(k=>[k,store[k]]))};
let id=0,rev=1;const Utilities={getUuid:()=>String(++id),newBlob:s=>({getBytes:()=>s,getDataAsString:()=>Buffer.from(s).toString('utf8')}),gzip:b=>({getBytes:()=>zlib.gzipSync(Buffer.from(b.getBytes()))}),ungzip:b=>({getDataAsString:()=>zlib.gunzipSync(Buffer.from(b.getBytes())).toString('utf8')}),base64Encode:b=>Buffer.from(b).toString('base64'),base64Decode:s=>Buffer.from(s,'base64')},DriveApp={getFileById:()=>({getLastUpdated:()=>new Date(rev)})};
const sha256Mail_=s=>s,tabKey_=c=>c.id+':'+c.gid;
const epoch=perfEpoch_(cache,false);assert.equal(perfEpoch_(cache,false),epoch);
const tabs=[{id:'A',gid:1}],key=perfKey_(epoch,'recipients',tabs,tabs,[]);
const data={selectedRows:[{name:'ท😀'.repeat(50000)}],packages:[],warnings:[],summary:{total:1}};
perfWrite_(cache,key,data);assert.deepEqual(perfRead_(cache,key),data);
const m=JSON.parse(store[key]);delete store[key+':'+m.nonce+':0'];assert.equal(perfRead_(cache,key),null);
perfWrite_(cache,key,data);const expired=JSON.parse(store[key]);expired.at=Date.now()-46000;store[key]=JSON.stringify(expired);assert.equal(perfRead_(cache,key),null);
rev++;assert.notEqual(perfKey_(epoch,'recipients',tabs,tabs,[]),key);
assert.notEqual(perfEpoch_(cache,true),epoch);assert.equal(perfRead_(null,key),null);
let reads=0;const sh={getRange:(row,col,n,w)=>({getDisplayValues:()=>{reads++;return Array.from({length:n},(_,i)=>Array.from({length:w},(_,j)=>String(row+i)+':'+(col+j)))}})};
const grouped=perfDisplayColumns_(sh,2,2,[1,3,4,0]);assert.equal(reads,1);assert.deepEqual(grouped.get(3),['2:3','3:3']);
reads=0;perfDisplayColumns_(sh,2,2,[1,99]);assert.equal(reads,2);
`)(assert,zlib);
assert.ok(html.includes("function refreshAfterWrite(scope='settings',localRow=false)"));
assert.ok(src.includes('if(view===\'editor\')return perfEditor_(options);'));
assert.ok(!html.includes('function show(k){if(working)return;'));
assert.ok(!html.includes('await load()'));
assert.ok(src.includes('const outcome=enqueueApproved_('));

// Exercise actual managerState with synthetic rows; never touch a real sheet or send mail.
new Function('assert','zlib',src+String.raw`
const store={},cache={get:k=>store[k]||null,put:(k,v)=>{store[k]=v},putAll:o=>Object.assign(store,o),getAll:ks=>Object.fromEntries(ks.filter(k=>k in store).map(k=>[k,store[k]]))};
let serial=0,rev=1,reads=0,jobs=[],audit=[],metadataUnavailable=false,previews=0;
const Utilities={getUuid:()=>String(++serial),newBlob:s=>({getBytes:()=>s}),gzip:b=>({getBytes:()=>zlib.gzipSync(Buffer.from(b.getBytes()))}),ungzip:b=>({getDataAsString:()=>zlib.gunzipSync(Buffer.from(b.getBytes())).toString('utf8')}),base64Encode:b=>Buffer.from(b).toString('base64'),base64Decode:s=>Buffer.from(s,'base64')};
const CacheService={getUserCache:()=>cache},DriveApp={getFileById:()=>({getLastUpdated:()=>{if(metadataUnavailable)throw Error('metadata');return new Date(rev)}})},SpreadsheetApp={openById:()=>({})},SEA={mail:'mail'};
const c={id:'A',gid:7,sheet:'07',mode:'ON'},tabKey_=c=>c.id+':'+c.gid,admin_=()=>{},registeredTabs_=()=>[c],tabLabel_=c=>c.sheet,sha256Mail_=s=>s,source_=()=>({}),readDeadline_=()=>Infinity,checkReadTime_=()=>{},validEmail_=s=>!!s.includes('@'),emailKey_=s=>s.toLowerCase(),retryable_=s=>!s,archivedOther_=()=>false,retryAudits_=()=>audit,queueJobs_=()=>jobs,queueActive_=()=>null,queueKey_=(c,row)=>tabKey_(c)+':'+row;
const props_=()=>({getProperties:()=>({})});
const privateMailConfig_=()=>({storage:'drive',id:'A'}),managerEditorState_=()=>({message:{subject:'test'},previewHtml:'preview '+(++previews)});
function publicTab_(c){return c}
function recipientIndex_(){reads++;return {rows:live.map(r=>({...r})),packages:[]}}
let live=Array.from({length:40},(_,i)=>({id:'A',gid:7,row:i+2,name:'Person '+i,email:'person'+i+'@example.invalid',eligibility:'',status:'',category:'pending'}));
const f={size:25},first=managerState('recipients',0,f);
assert.equal(first.total,40);assert.equal(first.items.length,25);assert.equal(reads,1);
const page=managerState('recipients',25,f);assert.equal(page.items.length,15);assert.equal(reads,1);
const found=managerState('recipients',0,{...f,q:'person 39'});assert.equal(found.total,1);assert.equal(reads,1);
jobs=[{key:'A:7:2',kind:'first'}];assert.equal(managerState('recipients',0,f).items[0].queueState,'pending');assert.equal(reads,1);
jobs=[];assert.equal(managerState('recipients',0,f).items[0].queueState,'');
live=live.slice(0,39);rev++;assert.equal(managerState('recipients',0,f).total,39);assert.equal(reads,2);
live=live.slice(0,38);assert.equal(managerState('recipients',0,f,{force:true}).total,38);assert.equal(reads,3);
audit=[{emailKey:'x'}];managerState('recipients',0,f);assert.equal(reads,4);
metadataUnavailable=true;managerState('recipients',0,f);managerState('recipients',0,f);assert.equal(reads,6);
metadataUnavailable=false;const preview=managerState('editor',0,null);
assert.equal(previews,1);const opts={editorRevision:preview.displayRevision,editorCheckedAt:preview.displayCheckedAt};
assert.deepEqual(managerState('editor',0,null,opts),{notModified:true});assert.equal(previews,1);
rev++;assert.equal(managerState('editor',0,null,opts).previewHtml,'preview 2');
assert.equal(managerState('editor',0,null,{...opts,force:true}).previewHtml,'preview 3');
`)(assert,zlib);

console.log('V4.16 display-cache, revision, missing/expired chunk, batch-read and nonblocking refresh checks passed.');
