'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
const make=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'CommunityBridge.gs'),'utf8')+'\nCommunityDiscordReadModel_;');
const bot='123456789012345678',channel='223456789012345678',message='323456789012345678',doc='fixture_workbook|fixture_doc_0001';
function fixture(){
 const p={DISCORD_BOT_TOKEN:'fixture-secret-never-return',DISCORD_BOT_NAME:'fixture bot',DISCORD_GUILD_ID:bot,DISCORD_CHANNEL_MAP:JSON.stringify({GENERAL:channel,EXTRA:'never-return-extra'}),DISCORD_SHEET_ID:'fixture_workbook',DISCORD_POLL_HOURS:'24',DISCORD_SCHEDULER_TIMER_V9:JSON.stringify({id:'timer',at:1700000100000}),DC_RECEIPT_1:JSON.stringify({key:doc,state:'SENT',messageId:message,channelId:channel,updatedAt:1700000000000,internal:'never-return-internal',signature:'never-return-signature'}),DC_RECEIPT_2:JSON.stringify({state:'PARTIAL',messageId:message,reason:'HTTP_403',updatedAt:1700000000001}),DISCORD_MESSAGE_V3:'never-return-email-template'};
 const f={p,allowed:true,calls:[],timers:['timer']};
 f.model=make({authorize:()=>{if(!f.allowed)throw Error('denied');},properties:()=>{f.calls.push('properties');return p;},timers:()=>{f.calls.push('timers');return f.timers;},calendar:force=>{f.calls.push(['calendar',force]);return {tab:'Jan Cal+Data 27',errors:[],items:[{key:doc,title:'Topic',when:1700000000000,channel:'GENERAL',format:1,enabled:true},{key:'pending',title:'Pending',when:1700000000001,channel:'ACTIVITY',format:3,enabled:false}]};},receiptKey:key=>key===doc?'DC_RECEIPT_1':'none'});
 return f;
}
let n=0;function test(label,fn){fn();n++;console.log('PASS '+label);}
test('owner check precedes all data reads',()=>{const f=fixture();f.allowed=false;assert.throws(()=>f.model.read('settings'));assert.equal(f.calls.length,0);});
test('settings scoped to configuration and own clock',()=>{const f=fixture(),s=f.model.read('settings');assert.equal(s.configured,true);assert.equal(s.channels.GENERAL,channel);assert.equal(s.trigger.ready,true);assert.equal(s.poll.hours,24);assert.deepEqual(f.calls,['properties','timers']);assert.ok(!JSON.stringify(s).includes('never-return'));});
test('missing or duplicate clock reports not ready',()=>{const f=fixture();f.timers=['timer','duplicate'];assert.equal(f.model.read('settings').trigger.ready,false);f.timers=[];assert.equal(f.model.read('settings').trigger.nextAt,null);});
test('dashboard keeps historical receipts separate from current calendar overview',()=>{const f=fixture(),r=f.model.read('dashboard');assert.equal(r.counts.sent,1);assert.equal(r.counts.review,1);assert.equal(r.plan.total,2);assert.equal(r.plan.counts.sent,1);assert.equal(r.plan.counts.cancelled,1);assert.equal(r.plan.rooms.find(x=>x.role==='GENERAL').sent,1);assert.equal(r.plan.next,null);assert.deepEqual(f.calls,['properties',['calendar',false]]);assert.ok(!JSON.stringify(r).includes('never-return'));});
test('unconnected dashboard has no fabricated counts and no calendar read',()=>{const f=fixture();delete f.p.DISCORD_SHEET_ID;const r=f.model.read('dashboard');assert.equal(r.plan.available,false);assert.equal(r.plan.counts,null);assert.deepEqual(f.calls,['properties']);});
test('history excludes private properties and internal signatures',()=>{const f=fixture(),r=f.model.read('history');assert.equal(r.total,2);assert.equal(r.items[0].state,'PARTIAL');assert.ok(!JSON.stringify(r).includes('never-return'));assert.deepEqual(f.calls,['properties']);});
test('calendar locks delivered receipts and returns pending state',()=>{const f=fixture(),r=f.model.read('calendar',true);assert.equal(r.items[0].locked,true);assert.equal(r.items[1].locked,false);assert.equal(r.items[1].enabled,false);assert.equal(r.items[1].state,'PENDING');assert.deepEqual(f.calls,['properties',['calendar',true]]);});
test('calendar without source makes no sheet reads',()=>{const f=fixture();delete f.p.DISCORD_SHEET_ID;assert.equal(f.model.read('calendar').connected,false);assert.deepEqual(f.calls,['properties']);});
test('malformed stored configuration falls back to safe settings',()=>{const f=fixture();f.p.DISCORD_CHANNEL_MAP='{bad';f.p.DISCORD_POLL_HOURS='999';assert.equal(Object.keys(f.model.read('settings').channels).length,0);assert.equal(f.model.read('settings').poll.hours,24);});
test('unknown view rejected',()=>assert.throws(()=>fixture().model.read('allProperties')));
test('candidate build includes legacy and new files without changing src',()=>{
 const src=path.join(root,'src'),baseline=fs.readFileSync(path.join(src,'Manager.html'),'utf8'),manifestOriginal=fs.readFileSync(path.join(src,'appsscript.json'),'utf8');
 const out=require('../scripts/build-community-v9.cjs').build();
 const html=fs.readFileSync(path.join(out,'Manager.html'),'utf8'),manifest=JSON.parse(fs.readFileSync(path.join(out,'appsscript.json'),'utf8'));
 assert.equal(fs.readFileSync(path.join(src,'Manager.html'),'utf8'),baseline);assert.equal(fs.readFileSync(path.join(src,'appsscript.json'),'utf8'),manifestOriginal);
 assert.equal(manifest.webapp.access,'MYSELF');assert.equal(manifest.webapp.executeAs,'USER_DEPLOYING');
 assert.ok(manifest.dependencies.enabledAdvancedServices.some(s=>s.serviceId==='sheets'));assert.ok(manifest.oauthScopes.includes('https://www.googleapis.com/auth/documents'));
 for(const id of ['dashboard','recipients','editor','settings','saveEdit','saveHtml','saveSheet','restoreTrigger','wakeQueue','migrationFile'])assert.ok(html.includes('id="'+id+'"'),id);
 for(const rpc of ['managerApprove','managerSaveHtmlTemplate','managerRestoreTrigger','managerReconcileEmailTriggers','communityDiscordGetState','discordSetCalendarSource','discordConnectBot','discordSetPostEnabled'])assert.ok(html.includes(rpc),rpc);
 assert.ok(html.includes('const communityUi=installCommunityUiV9_();'));assert.ok(!html.includes("localStorage.setItem"));for(const dead of ['id="headerAccount"','>PRIVATE</span>','const originalShow=','originalShowSetting','origRenderSettings','settingpage"'])assert.ok(!html.includes(dead),dead);for(const id of ['moduleNav','moduleDivider','dcOverviewMetrics','dcOverviewRooms','dcOverviewNext','dcCalendarBody','emailDialog-account','emailDialog-trigger'])assert.equal(html.split('id="'+id+'"').length,2,id);
 for(const file of ['Code.gs','PrivateMail.gs','ManagerBackend.gs','SheetsSetup.gs','DiscordCore.gs','DiscordCalendar.gs','DiscordDelivery.gs','DiscordScheduler.gs','CommunityBridge.gs'])assert.ok(fs.existsSync(path.join(out,file)),file);
 // Parse all server files together to detect duplicate lexical declarations and invalid syntax.
 new vm.Script(fs.readdirSync(out).filter(f=>f.endsWith('.gs')).map(f=>fs.readFileSync(path.join(out,f),'utf8')).join('\n'));
});

test('Reaction settings default to 24 and remain separate from Poll',()=>{const f=fixture();assert.equal(f.model.read('settings').reaction.hours,24);f.p.DISCORD_REACTION_HOURS='3';f.p.DISCORD_POLL_HOURS='72';assert.equal(f.model.read('settings').reaction.hours,3);assert.equal(f.model.read('settings').poll.hours,72);f.p.DISCORD_REACTION_HOURS='0';assert.equal(f.model.read('settings').reaction.hours,24);});
function settingsFixture(){const f={p:{DISCORD_REACTION_HOURS:'24',DISCORD_POLL_HOURS:'24',DISCORD_ENABLED:'false'},allowed:true,writes:0};const ctx=vm.createContext({discordCalendarOwner_:()=>{if(!f.allowed)throw Error('denied');},discordSchedulerLock_:fn=>fn(),PropertiesService:{getScriptProperties:()=>({getProperty:k=>f.p[k]||null,setProperties:v=>{f.writes++;Object.assign(f.p,v);}})}});vm.runInContext(fs.readFileSync(path.join(__dirname,'CommunityBridge.gs'),'utf8'),ctx);f.save=vm.runInContext('communityDiscordSetPoll',ctx);return f;}
test('independent duration save is atomic and preserves previous client compatibility',()=>{const f=settingsFixture();const r=f.save(48,true,6);assert.equal(r.reactionHours,6);assert.equal(f.p.DISCORD_POLL_HOURS,'48');assert.equal(f.p.DISCORD_REACTION_HOURS,'6');assert.equal(f.writes,1);f.save(12,false);assert.equal(f.p.DISCORD_REACTION_HOURS,'6');});
test('invalid durations, unauthorized caller and active posting all reject before write',()=>{const f=settingsFixture();for(const h of [0,169,1.5,null])assert.throws(()=>f.save(24,false,h));f.p.DISCORD_ENABLED='true';assert.throws(()=>f.save(24,false,1));f.p.DISCORD_ENABLED='false';f.allowed=false;assert.throws(()=>f.save(24,false,1));assert.equal(f.writes,0);});

const makeLedger=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'CommunityBridge.gs'),'utf8')+'\nDiscordHistoryLedger_;');
function ledgerFixture(){
 const hash=x=>require('node:crypto').createHash('sha256').update(x).digest('hex'),keyOf=k=>'DC_RECEIPT_'+hash(k);
 const f={rows:[],props:{},proof:hash('[]'),fail:false,writes:0};
 f.open=()=>makeLedger({rows:()=>JSON.parse(JSON.stringify(f.rows)),hash,keyOf,proof:()=>f.proof,setProof:x=>{if(f.failProof)throw Error('proof failed');f.proof=x;},legacy:k=>f.props[k],write:(row,pair)=>{if(f.fail)throw Error('write failed');f.writes++;f.rows[row-2]=pair;}});
 f.key='sheet|doc_000001';f.receipt={key:f.key,state:'SENDING',signature:'sig'};f.keyOf=keyOf;return f;
}
test('ledger creates and updates one durable row without duplicating history',()=>{const f=ledgerFixture();let s=f.open();s.write(f.key,f.receipt);s.write(f.key,{...f.receipt,state:'SENT',messageId:'123456789012345678'});assert.equal(f.rows.length,1);assert.equal(f.open().read(f.key).state,'SENT');assert.equal(JSON.parse(f.open().snapshot({})[f.keyOf(f.key)]).state,'SENT');});
test('legacy receipts preserved and compatible upgrades visible to scheduler',()=>{const f=ledgerFixture();f.props[f.keyOf(f.key)]=JSON.stringify(f.receipt);const s=f.open();assert.equal(s.read(f.key).state,'SENDING');s.write(f.key,{...f.receipt,state:'SENT',messageId:'123456789012345678'});assert.equal(f.open().read(f.key).state,'SENT');assert.equal(JSON.parse(f.props[f.keyOf(f.key)]).state,'SENDING');});
test('ledger detects edit or removed row instead of treating as unsent',()=>{const f=ledgerFixture();f.open().write(f.key,f.receipt);f.rows=[];assert.throws(f.open,/HISTORY_INTEGRITY_REVIEW/);});
test('ledger proof write failure blocks subsequent delivery',()=>{const f=ledgerFixture();f.failProof=true;assert.throws(()=>f.open().write(f.key,f.receipt),/proof failed/);assert.throws(f.open,/HISTORY_INTEGRITY_REVIEW/);});
test('ledger failed initial write leaves no evidence of a send',()=>{const f=ledgerFixture();f.fail=true;assert.throws(()=>f.open().write(f.key,f.receipt),/write failed/);assert.equal(f.open().read(f.key),null);});
test('ledger rejects conflicts with existing sent receipt',()=>{const f=ledgerFixture();f.props[f.keyOf(f.key)]=JSON.stringify({...f.receipt,state:'SENT',messageId:'123456789012345678'});assert.throws(()=>f.open().write(f.key,f.receipt),/HISTORY_LEGACY_CONFLICT/);assert.equal(f.writes,0);});
test('history settings exposes only configured sheet id',()=>{const f=fixture();f.p.DISCORD_HISTORY_SHEET_ID='fixture_history_sheet';assert.equal(f.model.read('settings').historySheetId,'fixture_history_sheet');});
console.log(n+'/'+n+' passed');
