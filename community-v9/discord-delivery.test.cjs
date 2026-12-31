'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const factory=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'DiscordDelivery.gs'),'utf8')+'\nDiscordDelivery_;');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const id=n=>'10000000000000000'+n;
function fixture(format=2){
 const key='fixture_sheet|fixture_doc',when=1700000000000,botId=id(1),guildId=id(2),channelId=id(3);
 const f={now:when,key,item:{key,when,format,channel:'ACTIVITY',enabled:true},config:{enabled:true,token:'fixture',botId,guildId,channels:{ACTIVITY:channelId}},record:null,sends:[],writes:[],responses:[],throttle:0,source:'v1',loads:0,checks:0,paused:false,lock:true,canSend:true};
 f.prepare=()=>({message:{content:'fixture'},poll:format===2?{poll:{question:{text:'fixture'}}}:null,image:format===3?null:{file:'fixture'},digest:hash(f.source)});
 f.good=(n=4)=>({status:200,id:id(n),channelId,authorId:botId,attachmentCount:1,hasPoll:true});
 const d={lock:fn=>f.lock?fn():{state:'BUSY'},read:()=>f.record&&JSON.parse(JSON.stringify(f.record)),write:(k,r)=>{if(f.failWrite&&f.failWrite(r))throw Error('write failed');f.record=JSON.parse(JSON.stringify(r));f.writes.push(f.record);},now:()=>f.now,config:()=>f.config,throttleUntil:()=>f.throttle,setThrottle:n=>f.throttle=n,resolve:()=>f.item,enabled:()=>f.canSend,hash,prepare:()=>{f.loads++;return f.prepare();},channel:()=>{f.checks++;if(f.channelError)throw f.channelError;return f.channelOverride||{id:channelId,guild_id:guildId,type:0};},pause:()=>{f.paused=true;f.config.enabled=false;},send:(c,ch,b,img)=>{assert.equal(f.record.state,'SENDING');assert.equal(b.enforce_nonce,true);assert.ok(b.nonce.length<=25);f.sends.push({ch,b,img});const r=f.responses.shift();if(r instanceof Error)throw r;return r||f.good(f.sends.length+3);}};
 f.reacts=[];f.reactionResponses=[];d.react=(c,ch,msg,emoji)=>{assert.equal(f.record.state,'PARTIAL');f.reacts.push({ch,msg,emoji});const x=f.reactionResponses.shift();if(x instanceof Error)throw x;return x||{status:204};};
 d.verifyMain=()=>f.verifyMain!==false;f.run=recovery=>factory({},d).dispatch(key,recovery);return f;
}
let n=0;function test(name,fn){fn();console.log('PASS '+name);n++;}
test('type 3 only text',()=>{const f=fixture(3);assert.equal(f.run().state,'SENT');assert.equal(f.sends.length,1);assert.equal(f.sends[0].img,null);});
test('type 1 attaches image',()=>{const f=fixture(1);assert.equal(f.run().state,'SENT');assert.ok(f.sends[0].img);});
test('type 2 stores both real receipts',()=>{const f=fixture();const r=f.run();assert.equal(r.state,'SENT');assert.equal(r.messageId,id(4));assert.equal(r.pollId,id(5));assert.equal(f.sends.length,2);assert.ok(f.sends[0].img);assert.equal(f.sends[1].img,null);assert.notEqual(f.sends[0].b.nonce,f.sends[1].b.nonce);assert.ok(f.writes.some(r=>r.state==='PARTIAL'));});
test('sent never posts again',()=>{const f=fixture();f.run();f.run();assert.equal(f.sends.length,2);assert.equal(f.loads,1);});
test('before due no Docs or Discord call',()=>{const f=fixture();f.now--;assert.equal(f.run().state,'NOT_DUE');assert.equal(f.loads,0);assert.equal(f.checks,0);});
test('expired no content fetch',()=>{const f=fixture();f.now+=300001;assert.equal(f.run().state,'EXPIRED');assert.equal(f.loads,0);});
test('global disabled no calls',()=>{const f=fixture();f.config.enabled=false;assert.equal(f.run().state,'DISABLED');assert.equal(f.loads,0);});
test('unchecked item no calls',()=>{const f=fixture();f.item.enabled=false;assert.equal(f.run().state,'DISABLED_OR_MISSING');assert.equal(f.loads,0);});
test('opt-out rechecked before send',()=>{const f=fixture();f.canSend=false;assert.equal(f.run().state,'DISABLED');assert.equal(f.sends.length,0);});
test('wrong guild blocked',()=>{const f=fixture();f.channelOverride={id:id(3),guild_id:id(9),type:0};assert.equal(f.run().state,'REJECTED');assert.equal(f.sends.length,0);});
test('invalid source no send',()=>{const f=fixture();f.prepare=()=>{throw Error('bad doc');};assert.equal(f.run().state,'REJECTED');assert.equal(f.sends.length,0);});
test('429 respects delay and only retries poll',()=>{const f=fixture();f.responses=[f.good(),{status:429,retryAfter:2.5}];const r=f.run();assert.equal(r.state,'RETRY_LATER');assert.equal(r.messageId,id(4));assert.equal(r.nextAt,f.now+2500);f.run();assert.equal(f.sends.length,2);f.now+=2500;assert.equal(f.run().state,'SENT');assert.equal(f.sends.length,3);assert.equal(f.sends[1].b.nonce,f.sends[2].b.nonce);});
test('shared cooldown avoids content and requests',()=>{const f=fixture();f.throttle=f.now+5000;assert.equal(f.run().state,'THROTTLED');assert.equal(f.loads,0);});
test('rate limit beyond window never retries',()=>{const f=fixture(1);f.responses=[{status:429,retryAfter:400}];assert.equal(f.run().state,'EXPIRED');f.now+=400000;f.run();assert.equal(f.sends.length,1);});
test('invalid 429 response requires review',()=>{const f=fixture();f.responses=[{status:429}];assert.equal(f.run().state,'REVIEW_REQUIRED');f.run();assert.equal(f.sends.length,1);});
test('transport uncertainty never resends',()=>{const f=fixture();f.responses=[new Error('timeout')];assert.equal(f.run().state,'REVIEW_REQUIRED');f.run();assert.equal(f.sends.length,1);});
test('5xx ambiguous outcome never retries',()=>{const f=fixture();f.responses=[{status:503}];assert.equal(f.run().state,'REVIEW_REQUIRED');f.run();assert.equal(f.sends.length,1);});
test('partial forbidden retains first message',()=>{const f=fixture();f.responses=[f.good(),{status:403}];assert.equal(f.run().state,'REVIEW_REQUIRED');assert.equal(f.record.messageId,id(4));f.run();assert.equal(f.sends.length,2);});
test('invalid token pauses automation',()=>{const f=fixture();f.responses=[{status:401}];assert.equal(f.run().state,'REJECTED');assert.equal(f.paused,true);});
test('success without verified receipt blocks retry',()=>{const f=fixture();f.responses=[{status:200,id:id(4),channelId:id(9),authorId:id(1)}];assert.equal(f.run().state,'REVIEW_REQUIRED');f.run();assert.equal(f.sends.length,1);});
test('crash before receipt save does not resend',()=>{const f=fixture();f.failWrite=r=>r.state==='PARTIAL';assert.throws(()=>f.run());assert.equal(f.record.state,'SENDING');f.failWrite=null;assert.equal(f.run().state,'REVIEW_REQUIRED');assert.equal(f.sends.length,1);});
test('durable write required before network send',()=>{const f=fixture();f.failWrite=r=>r.state==='SENDING';assert.throws(()=>f.run());assert.equal(f.sends.length,0);});
test('changed source after partial delivery blocks retry',()=>{const f=fixture();f.responses=[f.good(),{status:429,retryAfter:1}];f.run();f.now+=1000;f.source='v2';assert.equal(f.run().state,'REVIEW_REQUIRED');assert.equal(f.sends.length,2);});
test('changed channel after partial delivery blocks retry',()=>{const f=fixture();f.responses=[f.good(),{status:429,retryAfter:1}];f.run();f.now+=1000;f.config.channels.ACTIVITY=id(9);assert.equal(f.run().state,'REVIEW_REQUIRED');assert.equal(f.sends.length,2);});
test('busy lock prevents calls',()=>{const f=fixture();f.lock=false;assert.equal(f.run().state,'BUSY');assert.equal(f.sends.length,0);});
test('retry cap bounds requests',()=>{const f=fixture(1);f.responses=Array.from({length:3},()=>({status:429,retryAfter:1}));f.run();f.now+=1000;f.run();f.now+=1000;assert.equal(f.run().state,'EXPIRED');f.now+=1000;f.run();assert.equal(f.sends.length,3);});
test('preflight 429 cooldown without posting',()=>{const f=fixture();f.channelError=Object.assign(new Error('limited'),{status:429,retryAfter:2});const r=f.run();assert.equal(r.state,'RETRY_LATER');assert.equal(f.throttle,f.now+2000);assert.equal(f.sends.length,0);f.now+=2000;f.channelError=null;assert.equal(f.run().state,'SENT');});
test('preflight 401 disables automation',()=>{const f=fixture();f.channelError=Object.assign(new Error('unauthorized'),{status:401});assert.equal(f.run().state,'REJECTED');assert.equal(f.paused,true);assert.equal(f.sends.length,0);});
test('preflight failure does not loop',()=>{const f=fixture();f.channelError=new Error('timeout');assert.equal(f.run().state,'REVIEW_REQUIRED');f.run();assert.equal(f.checks,1);assert.equal(f.sends.length,0);});
test('missing attachment receipt requires review',()=>{const f=fixture(1);f.responses=[{...f.good(),attachmentCount:0}];assert.equal(f.run().state,'REVIEW_REQUIRED');f.run();assert.equal(f.sends.length,1);});
test('missing poll receipt preserves first message',()=>{const f=fixture();f.responses=[f.good(),{...f.good(5),hasPoll:false}];assert.equal(f.run().state,'REVIEW_REQUIRED');assert.equal(f.record.messageId,id(4));f.run();assert.equal(f.sends.length,2);});

const readLinks=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'DiscordDelivery.gs'),'utf8')+'\nDiscordDelivery_; discordReadDocLinks_;');
test('Docs adapter joins consecutive rich runs of same URL without losing line breaks',()=>{
 const t='Learn now\nHello',u='https://example.com/course';
 const out=readLinks({getText:()=>t,editAsText:()=>({getText:()=>t,getTextAttributeIndices:()=>[0,5,9,10],getLinkUrl:i=>i<9?u:null})});
 assert.equal(out.text,t);assert.equal(out.linkRuns.length,1);assert.equal(out.linkRuns[0].start,0);assert.equal(out.linkRuns[0].end,9);assert.equal(out.linkRuns[0].url,u);
});
test('Docs adapter rejects unsafe offset mismatch',()=>{
 assert.throws(()=>readLinks({getText:()=> 'a\nb',editAsText:()=>({getText:()=> 'ab',getTextAttributeIndices:()=>[0],getLinkUrl:()=> 'https://example.com'})}),/DOC_LINK_OFFSET_MISMATCH/);
});
test('Docs adapter preserves plain source text',()=>{
 const t='Hello\n😀';const out=readLinks({getText:()=>t,editAsText:()=>({getText:()=>t,getTextAttributeIndices:()=>[0],getLinkUrl:()=>null})});
 assert.equal(out.text,t);assert.equal(out.linkRuns.length,0);
});
test('delivery forwards suppression flag and attached image',()=>{
 const f=fixture(1);const prep=f.prepare;f.prepare=()=>({...prep(),message:{content:'<https://example.com>',flags:4}});
 assert.equal(f.run().state,'SENT');assert.equal(f.sends[0].b.flags,4);assert.ok(f.sends[0].img);assert.equal(f.sends[0].b.content,'<https://example.com>');
});


function reactionFixture(format=2){const f=fixture(format),old=f.prepare;f.prepare=()=>({...old(),reactions:['🇦','🇧']});return f;}
test('reactions only on main post before poll',()=>{const f=reactionFixture(),r=f.run();assert.equal(r.state,'SENT');assert.equal(r.reactionsDone.join(','),'🇦,🇧');assert.equal(f.sends.length,2);assert.ok(f.reacts.every(x=>x.msg===r.messageId));});
test('type1 reactions completed before sent',()=>{const f=reactionFixture(1);assert.equal(f.run().state,'SENT');assert.equal(f.sends.length,1);assert.equal(f.reacts.length,2);});
test('reaction 429 resumes remaining options without duplicate main',()=>{const f=reactionFixture();f.reactionResponses=[{status:204},{status:429,retryAfter:1}];assert.equal(f.run().state,'RETRY_LATER');assert.equal(f.sends.length,1);f.now+=1000;assert.equal(f.run().state,'SENT');assert.equal(f.sends.length,2);assert.equal(f.reacts.map(x=>x.emoji).join(','),'🇦,🇧,🇧');});
test('reaction timeout idempotent retry',()=>{const f=reactionFixture();f.reactionResponses=[new Error('timeout')];assert.equal(f.run().state,'RETRY_LATER');f.now+=2000;assert.equal(f.run().state,'SENT');assert.equal(f.sends.length,2);assert.equal(f.reacts.map(x=>x.emoji).join(','),'🇦,🇦,🇧');});
test('reaction forbidden preserves main and stops poll',()=>{const f=reactionFixture();f.reactionResponses=[{status:403}];assert.equal(f.run().state,'REVIEW_REQUIRED');assert.equal(f.record.messageId,id(4));f.run();assert.equal(f.sends.length,1);});
test('reaction receipt crash reuses original message',()=>{const f=reactionFixture();f.failWrite=r=>r.reactionsDone?.length===1;assert.throws(()=>f.run());f.failWrite=null;assert.equal(f.run().state,'SENT');assert.equal(f.sends.length,2);assert.equal(f.reacts.map(x=>x.emoji).join(','),'🇦,🇦,🇧');});

const makeResult=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'DiscordDelivery.gs'),'utf8')+'\nDiscordActivityResultReader_;');
function resultFixture(){
 const when=1700000000000,bot=id(1),channel=id(3),mainId=id(4),pollId=id(5),u=id(6),v=id(7),w=id(8),otherBot=id(9);
 const f={now:when+86400001,receipt:{state:'SENT',messageId:mainId,pollId,channelId:channel,when,format:2,resultSpec:{version:1,emojis:['🇦','🇧'],poll:true}},reactCalls:[],voteCalls:[],reads:0};
 f.main={id:mainId,channel_id:channel,author:{id:bot},timestamp:new Date(when).toISOString(),reactions:[{emoji:{name:'🇦'},count:3,count_details:{normal:2,burst:1}},{emoji:{name:'🇧'},count:2,count_details:{normal:2,burst:0}}]};
 f.poll={id:pollId,channel_id:channel,author:{id:bot},poll:{expiry:new Date(when+86400000).toISOString(),answers:[{answer_id:11,poll_media:{emoji:{name:'🇦'},text:'A'}},{answer_id:22,poll_media:{emoji:{name:'🇧'},text:'B'}}],results:{is_finalized:true,answer_counts:[{id:11,count:2},{id:22,count:1}]}}};
 f.people={'🇦:0':[{id:bot,bot:true},{id:u}],'🇦:1':[{id:u}],'🇧:0':[{id:v},{id:otherBot,bot:true}]};
 f.votes={11:[{id:u},{id:w}],22:[{id:v}]};
 f.reader=makeResult({now:()=>f.now,message:(c,m)=>{f.reads++;return m===mainId?f.main:f.poll;},reactors:(c,m,e,type,after)=>{f.reactCalls.push([m,e,type,after]);return f.people[e+':'+type]||[];},voters:(c,m,a,after)=>{f.voteCalls.push([m,a,after]);return f.votes[a]||[];}});
 f.run=()=>f.reader.collect(f.receipt,bot,f.now);return f;
}
test('result counts unique humans across normal burst options and poll',()=>{const f=resultFixture(),r=f.run();assert.equal(r.status,'READY');assert.equal(r.participants,3);assert.equal(r.reactionParticipants,2);assert.equal(r.pollParticipants,3);assert.equal(r.overlap,2);assert.equal(r.reactions[0].count,1);assert.equal(r.answers[0].answerId,11);assert.ok(f.reactCalls.every(x=>x[0]===f.receipt.messageId));assert.ok(f.voteCalls.every(x=>x[0]===f.receipt.pollId));assert.ok(!JSON.stringify(r).includes(id(6)));});
test('unfinalized poll does not count as zero',()=>{const f=resultFixture();f.poll.poll.results.is_finalized=false;assert.equal(f.run().status,'WAITING');assert.equal(f.reactCalls.length,0);});
test('missing poll counts wait or fail closed',()=>{const f=resultFixture();delete f.poll.poll.results;assert.equal(f.run().status,'WAITING');});
test('receipt without known options cannot silently count',()=>{const f=resultFixture();delete f.receipt.resultSpec;assert.throws(f.run,/RESULT_SPEC_REQUIRED/);});
test('foreign message blocked',()=>{const f=resultFixture();f.main.author.id=id(9);assert.throws(f.run,/RESULT_MESSAGE_MISMATCH/);});
test('incomplete reaction page is not accepted',()=>{const f=resultFixture();f.people['🇦:0']=[{id:id(6)}];assert.throws(f.run,/RESULT_COUNT_CHANGED/);});
test('missing reaction detail rejected',()=>{const f=resultFixture();delete f.main.reactions[0].count_details;assert.throws(f.run,/RESULT_REACTION_COUNT_UNKNOWN/);});
test('reaction only waits 24 hours',()=>{const f=resultFixture();f.receipt.format=1;f.receipt.resultSpec.poll=false;f.now=f.receipt.when+100;assert.equal(f.run().status,'WAITING');f.now=f.receipt.when+86400000;assert.equal(f.run().participants,2);assert.equal(f.voteCalls.length,0);});
test('plain non-voting activity remains not applicable',()=>{const f=resultFixture();f.receipt.format=1;f.receipt.resultSpec={version:1,emojis:[],poll:false};assert.equal(f.run().status,'NOT_APPLICABLE');assert.equal(f.reads,0);});
test('confirmed zero distinct from unavailable',()=>{const f=resultFixture();f.main.reactions=[];f.poll.poll.results.answer_counts=[];const r=f.run();assert.equal(r.status,'READY');assert.equal(r.participants,0);});
test('pagination reads remaining users using actual last ID',()=>{const f=resultFixture(),bot=id(1),users=Array.from({length:101},(_,i)=>({id:String(200000000000000000n+BigInt(i))}));f.receipt.format=1;f.receipt.resultSpec={version:1,emojis:['🇦'],poll:false};f.main.reactions=[{emoji:{name:'🇦'},count:101,count_details:{normal:101,burst:0}}];let cursors=[];const r=makeResult({now:()=>f.now,message:()=>f.main,reactors:(c,m,e,t,a)=>{cursors.push(a);return a?users.slice(100):users.slice(0,100);},voters:()=>{throw Error('unexpected');}}).collect(f.receipt,bot,f.now);assert.equal(r.participants,101);assert.equal(cursors[1],users[99].id);});

const makeWriter=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'DiscordDelivery.gs'),'utf8')+'\nDiscordActivityQaWriter_;');
function qaFixture(){
 const id='fixture_qa_sheet',key=id+'|fixture_doc_0001',when=1700000000000;
 const target={status:'READY',joiner:'M32',verified:'N32',percent:'O32',joinerOccupied:false};
 const f={id,key,expected:{participants:3,when,sheetId:7,tab:'Jan Cal+Data 27',joiner:'M32',verified:'N32',percent:'O32'},calls:[],allowed:true,paused:true,copy:true,writes:0};
 f.fresh={status:'READY',participants:3,when,sheetId:7,tab:'Jan Cal+Data 27',target:{...target}};
 f.item={when,sheetId:7,tab:'Jan Cal+Data 27',target:{...target}};
 f.grid={joiner:{},verified:{userEnteredValue:{numberValue:741}},percent:{userEnteredValue:{formulaValue:'=M32/N32*100'}}};
 const deps={authorize:()=>{f.calls.push('auth');if(!f.allowed)throw Error('denied');},guard:id=>{f.calls.push('guard');if(id!==f.id||!f.paused||!f.copy)throw Error('QA_REQUIRED');},read:()=>{f.calls.push('read');return f.fresh;},snapshotId:()=>f.latestSnapshotId,lock:fn=>{f.calls.push('lock');return fn();},resolve:()=>{f.calls.push('resolve');return f.item;},cells:()=>{f.calls.push('cells');return JSON.parse(JSON.stringify(f.grid));},formulaValid:(c,t)=>c.userEnteredValue?.formulaValue==='='+t.joiner+'/'+t.verified+'*100',write:(id,item,value)=>{f.calls.push('write');f.writes++;f.grid.joiner={userEnteredValue:{numberValue:value}};if(f.corrupt)f.grid.percent.userEnteredValue.formulaValue='=1';}};
 f.run=(expected=f.expected,confirmed=true)=>makeWriter(deps).save(key,id,expected,confirmed);
 return f;
}
test('QA writes only the confirmed live participant cell and verifies readback',()=>{const f=qaFixture(),r=f.run();assert.equal(r.status,'SAVED');assert.equal(r.cell,'M32');assert.equal(r.participants,3);assert.equal(f.grid.verified.userEnteredValue.numberValue,741);assert.equal(f.grid.percent.userEnteredValue.formulaValue,'=M32/N32*100');assert.deepEqual(f.calls,['auth','guard','read','lock','guard','resolve','cells','write','cells']);});
test('QA explicit confirmation and owner required before reads',()=>{let f=qaFixture();assert.throws(()=>f.run(f.expected,false),/CONFIRM/);assert.deepEqual(f.calls,['auth']);f=qaFixture();f.allowed=false;assert.throws(()=>f.run(),/denied/);assert.equal(f.writes,0);});
test('QA copy and posting pause checked before result fetch',()=>{for(const k of ['paused','copy']){const f=qaFixture();f[k]=false;assert.throws(()=>f.run(),/QA_REQUIRED/);assert.equal(f.calls.includes('read'),false);}});
test('QA fresh count different from preview blocks write',()=>{const f=qaFixture();f.fresh.participants=4;assert.throws(()=>f.run(),/RESULT_PREVIEW_CHANGED/);assert.equal(f.writes,0);});
test('QA invalid count rejected',()=>{const f=qaFixture();assert.throws(()=>f.run({...f.expected,participants:-1}),/RESULT_PREVIEW_INVALID/);assert.equal(f.writes,0);});
test('QA waiting result is never written as zero',()=>{const f=qaFixture();f.fresh.status='WAITING';assert.throws(()=>f.run(),/RESULT_PREVIEW_CHANGED/);assert.equal(f.writes,0);});
test('QA moved target after preview blocks write',()=>{const f=qaFixture();f.item.target.joiner='M33';assert.throws(()=>f.run(),/RESULT_LAYOUT_CHANGED/);assert.equal(f.writes,0);});
test('QA existing zero protected',()=>{const f=qaFixture();f.grid.joiner={userEnteredValue:{numberValue:0},formattedValue:'0'};assert.throws(()=>f.run(),/RESULT_CELL_OCCUPIED/);assert.equal(f.writes,0);});
test('QA pre-existing formula protected even when it displays blank',()=>{const f=qaFixture();f.grid.joiner={userEnteredValue:{formulaValue:'=""'}};assert.throws(()=>f.run(),/RESULT_CELL_OCCUPIED/);assert.equal(f.writes,0);});
test('QA changed percentage formula blocks write',()=>{const f=qaFixture();f.grid.percent.userEnteredValue.formulaValue='=1';assert.throws(()=>f.run(),/RESULT_FORMULA_MISMATCH/);assert.equal(f.writes,0);});
test('QA repeat never overwrites an already saved number',()=>{const f=qaFixture();f.run();assert.throws(()=>f.run(),/RESULT_CELL_OCCUPIED/);assert.equal(f.writes,1);});
test('QA failed readback requires review rather than retry',()=>{const f=qaFixture();f.corrupt=true;assert.throws(()=>f.run(),/RESULT_WRITE_VERIFY_REQUIRED/);assert.equal(f.writes,1);});

test('successful reaction activity schedules result from actual completion',()=>{const f=reactionFixture(1);const r=f.run();assert.equal(r.resultJob.state,'PENDING');assert.equal(r.resultJob.dueAt,f.now+86400000);assert.equal(r.resultSpec.botId,f.config.botId);});
test('poll result uses sent duration, not later setting',()=>{const f=reactionFixture(),old=f.prepare;f.prepare=()=>({...old(),poll:{poll:{duration:12}},reactionHours:1});const r=f.run();assert.equal(r.resultJob.dueAt,f.now+12*3600000+60000);});
test('no result job without explicit options',()=>{const f=fixture(1);const old=f.prepare;f.prepare=()=>({...old(),reactions:[]});assert.equal(f.run().resultJob,undefined);});
test('failed reaction does not schedule result',()=>{const f=reactionFixture(1);f.reactionResponses=[{status:403}];assert.equal(f.run().resultJob,undefined);});
const makeJob=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'DiscordDelivery.gs'),'utf8')+'\nDiscordActivityResultJob_;');
function jobFixture(){
 const f={now:1700000000000,active:true,match:true,reads:0,collects:0,throttle:0,tokens:0};
 f.r={state:'SENT',key:'fixture_sheet|fixture_doc',signature:'sig',messageId:id(4),pollId:id(5),resultJob:{state:'PENDING',dueAt:f.now,attempts:0}};
 f.result={status:'READY',participants:3,reactionParticipants:2,pollParticipants:2,overlap:1,observedAt:f.now,reactions:[{emoji:'🇦',count:2,users:['private']}],answers:[{answerId:1,emoji:'🇦',text:'A',count:2,users:['private']}],users:['private']};
 f.run=()=>makeJob({now:()=>f.now,token:()=>String(++f.tokens),lock:fn=>fn(),active:()=>f.active,matches:()=>f.match,read:()=>{f.reads++;return JSON.parse(JSON.stringify(f.r));},write:(k,r)=>{f.r=JSON.parse(JSON.stringify(r));},collect:()=>{f.collects++;if(f.error)throw Error(f.error);if(f.mutate)f.mutate();return f.result;},throttleUntil:()=>f.throttle}).run(f.r.key);
 return f;
}
test('automatic job stores only aggregates once and never resends',()=>{const f=jobFixture();assert.equal(f.run().state,'READY');assert.equal(f.r.resultJob.snapshot.participants,3);assert.ok(!JSON.stringify(f.r).includes('private'));f.run();assert.equal(f.collects,1);});
test('not due and paused jobs do not fetch',()=>{const f=jobFixture();f.now--;assert.equal(f.run().state,'SKIPPED');f.now++;f.active=false;f.run();assert.equal(f.collects,0);});
test('unfinalized result retries later rather than writing zero',()=>{const f=jobFixture();f.result={status:'WAITING',notBefore:f.now};assert.equal(f.run().state,'RETRY');assert.equal(f.r.resultJob.nextAt,f.now+300000);f.run();assert.equal(f.collects,1);f.now+=300000;f.result={status:'READY',participants:0,reactions:[],answers:[]};assert.equal(f.run().state,'READY');assert.equal(f.r.resultJob.snapshot.participants,0);});
test('rate limit respects shared throttle',()=>{const f=jobFixture();f.error='RESULT_RATE_LIMIT';f.throttle=f.now+600000;f.run();assert.equal(f.r.resultJob.nextAt,f.throttle);});
test('destination change stops collection',()=>{const f=jobFixture();f.match=false;f.run();assert.equal(f.r.resultJob.state,'REVIEW');assert.equal(f.collects,0);});
test('permanent HTTP failure is review, not a false zero',()=>{const f=jobFixture();f.error='RESULT_HTTP_403';assert.equal(f.run().state,'REVIEW');assert.equal(f.r.resultJob.snapshot,undefined);});
test('retry cap prevents recurring polling',()=>{const f=jobFixture();f.error='RESULT_RATE_LIMIT';for(let i=0;i<5;i++){f.run();f.now=f.r.resultJob.nextAt||f.now;}assert.equal(f.r.resultJob.state,'REVIEW');assert.equal(f.collects,5);f.run();assert.equal(f.collects,5);});
test('interrupted read reclaims only after lease expires',()=>{const f=jobFixture();f.r.resultJob={...f.r.resultJob,state:'READING',attempts:1,claim:'old',leaseUntil:f.now+360000};f.run();assert.equal(f.collects,0);f.now+=360000;assert.equal(f.run().state,'READY');assert.equal(f.r.resultJob.attempts,2);});
test('changed receipt during network read cannot be overwritten',()=>{const f=jobFixture();f.mutate=()=>{f.r.signature='new';};assert.equal(f.run().state,'SUPERSEDED');assert.equal(f.r.signature,'new');});

const stored=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'DiscordDelivery.gs'),'utf8')+'\nDiscordStoredActivitySnapshot_;');
function storedFixture(){
 const f=jobFixture();f.r.when=f.now-86400000;f.r.channelId=id(3);f.r.resultSpec={botId:id(1),guildId:id(2),poll:true};f.run();
 f.config={botId:id(1),guildId:id(2),channelId:id(3)};
 return f;
}
test('stored result returns aggregate and stable digest without Discord reads',()=>{const f=storedFixture(),r=stored(f.r,f.config,hash);assert.equal(r.source,'STORED');assert.equal(r.participants,3);assert.equal(r.snapshotId,stored(f.r,f.config,hash).snapshotId);assert.ok(!JSON.stringify(r).includes('private'));});
test('stored result preserves genuine zero',()=>{const f=storedFixture();Object.assign(f.r.resultJob.snapshot,{participants:0,reactionParticipants:0,pollParticipants:0,overlap:0});assert.equal(stored(f.r,f.config,hash).participants,0);});
test('stored result rejects changed bot destination or invalid count',()=>{const f=storedFixture();assert.throws(()=>stored(f.r,{...f.config,botId:id(9)},hash),/RESULT_SNAPSHOT_IDENTITY_CHANGED/);f.r.resultJob.snapshot.participants=99;assert.throws(()=>stored(f.r,f.config,hash),/RESULT_SNAPSHOT_INVALID/);});
test('pending result falls back to live reader',()=>{const f=storedFixture();f.r.resultJob.state='RETRY';assert.equal(stored(f.r,f.config,hash),null);});
test('QA uses matching stored snapshot and checks it under lock',()=>{const f=qaFixture(),snap='a'.repeat(64);f.fresh.snapshotId=snap;f.expected.snapshotId=snap;f.latestSnapshotId=snap;assert.equal(f.run().status,'SAVED');assert.equal(f.writes,1);});
test('QA stale snapshot digest blocks save despite identical count',()=>{const f=qaFixture();f.fresh.snapshotId='a'.repeat(64);f.expected.snapshotId='b'.repeat(64);assert.throws(()=>f.run(),/RESULT_PREVIEW_CHANGED/);assert.equal(f.writes,0);});
test('QA snapshot replacement during confirmation blocks save',()=>{const f=qaFixture();f.fresh.snapshotId=f.expected.snapshotId='a'.repeat(64);f.latestSnapshotId='b'.repeat(64);assert.throws(()=>f.run(),/RESULT_SNAPSHOT_CHANGED/);assert.equal(f.writes,0);});

test('reaction only uses configured duration frozen in receipt',()=>{const f=reactionFixture(1),old=f.prepare;f.prepare=()=>({...old(),reactionHours:3});const r=f.run();assert.equal(r.resultSpec.reactionHours,3);assert.equal(r.resultJob.dueAt,f.now+3*3600000);f.prepare=()=>({...old(),reactionHours:8});assert.equal(f.run().resultJob.dueAt,r.resultJob.dueAt);});
test('combined activity waits for later Reaction deadline',()=>{const f=reactionFixture(),old=f.prepare;f.prepare=()=>({...old(),poll:{poll:{duration:1}},reactionHours:6});const r=f.run();assert.equal(r.resultJob.dueAt,f.now+6*3600000);assert.equal(r.resultSpec.hours,1);assert.equal(r.resultSpec.reactionHours,6);});
test('equal durations allow poll finalization buffer',()=>{const f=reactionFixture(),old=f.prepare;f.prepare=()=>({...old(),poll:{poll:{duration:2}},reactionHours:2});assert.equal(f.run().resultJob.dueAt,f.now+2*3600000+60000);});
test('reaction-only result gates against frozen duration',()=>{const f=resultFixture();f.receipt.format=1;f.receipt.resultSpec.poll=false;f.receipt.resultSpec.reactionHours=2;f.now=f.receipt.when+2*3600000-1;assert.equal(f.run().status,'WAITING');f.now++;assert.equal(f.run().participants,2);});
test('finalized poll cannot bypass longer Reaction duration',()=>{const f=resultFixture();f.receipt.resultSpec.reactionHours=48;const r=f.run();assert.equal(r.status,'WAITING');assert.equal(r.notBefore,f.receipt.when+48*3600000);assert.equal(f.reactCalls.length,0);f.now=r.notBefore;assert.equal(f.run().participants,3);});
test('shorter Reaction duration cannot bypass actual poll expiry',()=>{const f=resultFixture();f.receipt.resultSpec.reactionHours=1;f.now=f.receipt.when+2*3600000;assert.equal(f.run().notBefore,f.receipt.when+86400000);});
test('invalid saved Reaction duration fails closed',()=>{const f=resultFixture();f.receipt.resultSpec.reactionHours=0;assert.throws(f.run,/RESULT_REACTION_DURATION_INVALID/);assert.equal(f.reads,0);});
test('legacy combined receipt keeps original poll-only deadline',()=>{const f=resultFixture();f.now=f.receipt.when+3600000;f.poll.poll.expiry=new Date(f.now).toISOString();assert.equal(f.run().participants,3);});
test('checkbox rechecked after durable SENDING before network; no send on opt-out',()=>{const f=fixture(3);f.failWrite=r=>{if(r.state==='SENDING')f.canSend=false;return false;};const result=f.run();assert.equal(result.state,'RETRY_LATER');assert.equal(result.reason,'DISABLED_BEFORE_SEND');assert.equal(f.sends.length,0);assert.equal(f.record.attempts.message,0);});
test('Welcome receipt retains source identity and does not schedule activity result',()=>{const f=fixture(1);f.item.channel='WELCOME';f.item.recurring=true;f.item.docId='welcome_doc';f.item.imageId='welcome_image';f.config.channels.WELCOME=f.config.channels.ACTIVITY;const r=f.run();assert.equal(r.state,'SENT');assert.equal(r.recurring,true);assert.equal(r.docId,'welcome_doc');assert.equal(r.imageId,'welcome_image');assert.equal(r.resultJob,undefined);f.run();assert.equal(f.sends.length,1);});
const imageHelpers=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'DiscordDelivery.gs'),'utf8')+'\n({type:DiscordAttachmentType_,prepare:DiscordAttachmentPrepare_});');
function imageFixture(bytes,label='image/png'){
  const original=bytes.slice(),blob={type:label,name:'wrong.png',getBytes:()=>bytes.slice(),getContentType(){return this.type;},getName(){return this.name;},setContentType(t){this.type=t;return this;},setName(n){this.name=n;return this;}};
  return {file:{getSize:()=>bytes.length,getBlob:()=>blob,getMimeType:()=>label},original,blob};
}
test('real WebP signature mislabeled PNG is sent as WebP without changing source bytes',()=>{const bytes=[82,73,70,70,122,68,2,0,87,69,66,80,86,80,56,88,10,0,0,0,32,0,0,0,255,5].map(x=>x>127?x-256:x);const f=imageFixture(bytes);const x=imageHelpers.prepare(f.file);assert.equal(x.blob.getContentType(),'image/webp');assert.equal(x.blob.getName(),'attachment.webp');assert.deepEqual(Array.from(x.bytes),f.original);assert.equal(f.file.getMimeType(),'image/png');});
test('PNG JPEG GIF and WebP variants use canonical attachment labels',()=>{for(const [bytes,mime,ext] of [[[137,80,78,71,13,10,26,10],'image/png','png'],[[255,216,255,224],'image/jpeg','jpg'],[Array.from(Buffer.from('GIF87a')),'image/gif','gif'],[Array.from(Buffer.from('GIF89a')),'image/gif','gif'],[Array.from(Buffer.from('RIFF0000WEBPVP8 ')),'image/webp','webp'],[Array.from(Buffer.from('RIFF0000WEBPVP8L')),'image/webp','webp']]){const x=imageHelpers.prepare(imageFixture(bytes,'application/octet-stream').file);assert.equal(x.blob.getContentType(),mime);assert.equal(x.blob.getName(),'attachment.'+ext);}});
test('unknown image or malformed WebP rejected; oversized source blocked before blob read',()=>{for(const bytes of [Array.from(Buffer.from('<svg>')),Array.from(Buffer.from('RIFF0000WEBP')),Array.from(Buffer.from('RIFF0000WEBPFAKE'))])assert.throws(()=>imageHelpers.prepare(imageFixture(bytes).file),/IMAGE_SIGNATURE_INVALID/);assert.throws(()=>imageHelpers.prepare({getSize:()=>8*1024*1024+1,getBlob:()=>assert.fail('must not read')}),/IMAGE_SIZE_INVALID/);assert.throws(()=>imageHelpers.prepare({getSize:()=>12,getBlob:()=>{throw Error('private');}}),/IMAGE_READ_FAILED/);});
test('prepare failure records controlled detail and never sends or leaks raw errors',()=>{for(const code of ['IMAGE_SIGNATURE_INVALID','DOC_READ_FAILED','PAYLOAD_INVALID','private URL or secret']){const f=fixture(1);f.prepare=()=>{throw Error(code);};const r=f.run();assert.equal(r.state,'REJECTED');assert.equal(r.reason,code.startsWith('private')?'SOURCE_INVALID_OR_UNAVAILABLE':code);assert.equal(f.sends.length,0);}});
function manualFixture(format=1){const f=fixture(format);f.item.table=true;f.config.manualReady=true;return f;}
function previewRecovery(f){f.config.enabled=false;return f.run({preview:true,when:f.item.when});}
function confirmRecovery(f,p){return f.run({confirmed:true,when:f.item.when,token:p.token});}
test('manual retry of pre-send source rejection preserves old evidence and sends only on confirmation',()=>{const f=manualFixture();const prepare=f.prepare;f.prepare=()=>{throw Error('IMAGE_SIGNATURE_INVALID');};assert.equal(f.run().state,'REJECTED');f.prepare=prepare;f.now+=600000;const p=previewRecovery(f);assert.equal(p.mode,'RETRY');assert.equal(f.sends.length,0);assert.equal(f.record.state,'REJECTED');const r=confirmRecovery(f,p);assert.equal(r.state,'SENT');assert.equal(r.recoveryHistory[0].previousReason,'IMAGE_SIGNATURE_INVALID');assert.equal(r.when,f.item.when);assert.equal(f.config.enabled,false);assert.equal(f.sends.length,1);assert.throws(()=>confirmRecovery(f,p),/RECOVERY_NOT_SAFE/);assert.equal(f.sends.length,1);});
test('manual resume after all reactions skips main and reactions and creates only missing poll',()=>{const f=reactionFixture();f.item.table=true;f.config.manualReady=true;f.failWrite=r=>r.phase==='poll';assert.throws(()=>f.run());assert.equal(f.record.state,'PARTIAL');assert.equal(f.record.reactionsDone.length,2);f.failWrite=null;f.now+=600000;const p=previewRecovery(f);assert.equal(p.mode,'RESUME');assert.equal(f.sends.length,1);const r=confirmRecovery(f,p);assert.equal(r.state,'SENT');assert.equal(f.sends.length,2);assert.equal(f.sends[1].img,null);assert.equal(f.reacts.length,2);assert.equal(r.messageId,id(4));assert.equal(r.recoveryHistory[0].mode,'RESUME');});
test('manual recovery refuses uncertain send, active automation, changed preview, disabled row, and missing main verification',()=>{const f=manualFixture();f.now+=600000;assert.throws(()=>f.run({preview:true,when:f.item.when}),/RECOVERY_PAUSE_REQUIRED/);const p=previewRecovery(f);f.source='changed';assert.throws(()=>confirmRecovery(f,p),/RECOVERY_PREVIEW_CHANGED/);assert.equal(f.sends.length,0);f.item.enabled=false;assert.throws(()=>previewRecovery(f),/RECOVERY_SOURCE_REQUIRED/);const g=reactionFixture();g.item.table=true;g.config.manualReady=true;g.failWrite=r=>r.phase==='poll';assert.throws(()=>g.run());g.failWrite=null;g.now+=600000;const q=previewRecovery(g);g.verifyMain=false;assert.throws(()=>confirmRecovery(g,q),/RECOVERY_MESSAGE_NOT_VERIFIED/);assert.equal(g.sends.length,1);g.record.state='SENDING';assert.throws(()=>previewRecovery(g),/RECOVERY_NOT_SAFE/);g.record.state='PARTIAL';g.record.attempts.poll=1;assert.throws(()=>previewRecovery(g),/RECOVERY_NOT_SAFE/);});
test('manual missed item preserves original schedule, requires no prior delivery evidence',()=>{const f=manualFixture(3);f.now+=600000;const p=previewRecovery(f);assert.equal(p.mode,'MISSED');const r=confirmRecovery(f,p);assert.equal(r.state,'SENT');assert.equal(r.when,f.item.when);assert.equal(r.manualMessageAt,f.now);assert.equal(f.sends.length,1);const g=manualFixture(3);g.now+=600000;g.item.deliveryEvidence=true;assert.throws(()=>previewRecovery(g),/RECOVERY_SOURCE_REQUIRED/);});
test('manual resume refuses changed frozen reaction duration, and unchanged default duration is accepted',()=>{const f=reactionFixture();f.item.table=true;f.config.manualReady=true;f.failWrite=r=>r.phase==='poll';assert.throws(()=>f.run());f.failWrite=null;f.now+=600000;const old=f.prepare;f.prepare=()=>({...old(),reactionHours:3});assert.throws(()=>previewRecovery(f),/RECOVERY_SOURCE_OR_DESTINATION_CHANGED/);f.prepare=old;const p=previewRecovery(f);assert.equal(p.mode,'RESUME');assert.equal(confirmRecovery(f,p).state,'SENT');});
console.log(n+'/'+n+' passed');
