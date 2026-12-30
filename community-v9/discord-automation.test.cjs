'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const ctx=vm.createContext({});vm.runInContext(fs.readFileSync(path.join(__dirname,'DiscordAutomation.gs'),'utf8'),ctx);
const check=vm.runInContext('DiscordPermissionCheck_',ctx),service=vm.runInContext('DiscordAutomationService_',ctx);
const guild='123456789012345678',bot='223456789012345678',roleA='323456789012345678',roleB='423456789012345678';
const roles=['WELCOME','GENERAL','ACTIVITY','AISNAP'],map=Object.fromEntries(roles.map((r,i)=>[r,'52345678901234567'+i]));
const view=1n<<10n,send=1n<<11n,attach=1n<<15n,poll=1n<<49n,react=1n<<6n,history=1n<<16n,all=view|send|attach|poll|react|history,now=1700000000000;
function permFixture(){
 const f={roles:[{id:guild,permissions:String(view|send|react|history)},{id:roleA,permissions:String(attach|poll)},{id:roleB,permissions:'0'}],member:{user:{id:bot},roles:[roleA,roleB]},channels:roles.map(k=>({id:map[k],guild_id:guild,type:0,permission_overwrites:[]})),map:{...map}};
 f.run=()=>check(guild,bot,f.roles,f.member,f.channels,f.map,now);return f;
}
let n=0;function test(label,fn){fn();n++;console.log('PASS '+label);}
test('all four rooms require view send attach poll without admin',()=>assert.ok(permFixture().run().every(r=>r.ready)));
test('missing reaction and history permission detected',()=>{const f=permFixture();f.roles[0].permissions=String(view|send);assert.ok(f.run().every(r=>r.missing.includes('ADD_REACTIONS')&&r.missing.includes('READ_MESSAGE_HISTORY')));});
test('missing poll bit above 32 bits is detected',()=>{const f=permFixture();f.roles[1].permissions=String(attach);assert.ok(f.run().every(r=>r.missing.includes('SEND_POLLS')));});
test('everyone channel deny applies',()=>{const f=permFixture();f.channels[0].permission_overwrites=[{id:guild,type:0,deny:String(send),allow:'0'}];assert.equal(f.run()[0].ready,false);});
test('role allow overrides other role deny',()=>{const f=permFixture();f.channels[0].permission_overwrites=[{id:roleA,type:0,deny:String(poll),allow:'0'},{id:roleB,type:0,deny:'0',allow:String(poll)}];assert.equal(f.run()[0].ready,true);});
test('member deny overrides role allow',()=>{const f=permFixture();f.channels[0].permission_overwrites=[{id:roleA,type:0,deny:'0',allow:String(poll)},{id:bot,type:1,deny:String(poll),allow:'0'}];assert.equal(f.run()[0].missing[0],'SEND_POLLS');});
test('administrator bypasses overwrites',()=>{const f=permFixture();f.roles[1].permissions='8';f.channels[0].permission_overwrites=[{id:bot,type:1,deny:String(all),allow:'0'}];assert.equal(f.run()[0].ready,true);});
test('wrong guild or missing overwrite data blocked',()=>{const f=permFixture();f.channels[0].guild_id=bot;delete f.channels[1].permission_overwrites;assert.equal(f.run()[0].ready,false);assert.equal(f.run()[1].ready,false);});
test('duplicate room map rejected',()=>{const f=permFixture();f.map.GENERAL=f.map.WELCOME;assert.throws(f.run);});
test('invalid role permissions and missing roles fail closed',()=>{const f=permFixture();f.roles[1].permissions='bad';assert.throws(f.run);f.roles.pop();assert.throws(f.run);});
test('wrong member and timed out bot fail closed',()=>{const f=permFixture();f.member.user.id=guild;assert.throws(f.run);f.member.user.id=bot;f.member.communication_disabled_until=new Date(now+60000).toISOString();assert.throws(f.run);});
function activation(){
 const f={enabled:false,calls:[],allowed:true,config:{sheetId:'fixture_sheet',token:'fixture',botId:bot,guildId:guild},checks:roles.map(role=>({role,ready:true,missing:[]})),errors:[],fail:false,actions:[]};
 f.api=service({authorize:()=>{if(!f.allowed)throw Error('denied');},lock:fn=>fn(),now:()=>now,config:()=>({...f.config,enabled:f.enabled}),permissions:()=>{f.calls.push('permissions');return f.checks;},snapshot:()=>{f.calls.push('snapshot');return {data:{errors:f.errors}};},plan:()=>({at:now+120000,actions:f.actions}),installEdit:()=>f.calls.push('edit'),installClock:at=>{f.calls.push(['clock',at]);if(f.fail)throw Error('failed');},clearTimers:()=>f.calls.push('clear'),setEnabled:v=>{f.calls.push(['enabled',v]);f.enabled=v;}});
 return f;
}
test('explicit confirmation required before configuration reads',()=>{const f=activation();assert.throws(()=>f.api.change(true,false));assert.equal(f.calls.length,0);});
test('unauthorized mutation blocked',()=>{const f=activation();f.allowed=false;assert.throws(()=>f.api.change(false,true));assert.equal(f.calls.length,0);});
test('activation checks then installs timers before setting enabled',()=>{const f=activation();assert.equal(f.api.change(true,true).enabled,true);assert.deepEqual(f.calls,['permissions','snapshot','edit',['clock',now+120000],['enabled',true]]);});
test('already enabled does not create duplicates',()=>{const f=activation();f.api.change(true,true);const n=f.calls.length;assert.equal(f.api.change(true,true).unchanged,true);assert.equal(f.calls.length,n);});
test('disable clears only scoped timers after flag off',()=>{const f=activation();f.enabled=true;assert.equal(f.api.change(false).enabled,false);assert.deepEqual(f.calls,[['enabled',false],'clear']);});
test('missing config prevents requests',()=>{const f=activation();delete f.config.token;assert.throws(()=>f.api.change(true,true));assert.equal(f.calls.length,0);});
test('insufficient permission never installs triggers',()=>{const f=activation();f.checks[0]={role:'WELCOME',ready:false,missing:['SEND_POLLS']};assert.throws(()=>f.api.change(true,true),/SEND_POLLS/);assert.deepEqual(f.calls,['permissions']);});
test('invalid calendar prevents activation',()=>{const f=activation();f.errors=[{row:2}];assert.throws(()=>f.api.change(true,true));assert.deepEqual(f.calls,['permissions','snapshot']);});
test('install failure leaves posting off and cleans candidate timers',()=>{const f=activation();f.fail=true;assert.throws(()=>f.api.change(true,true));assert.equal(f.enabled,false);assert.deepEqual(f.calls.slice(-2),[['enabled',false],'clear']);});
test('due items schedule wake now rather than sending from UI',()=>{const f=activation();f.actions=[{key:'fixture',action:'DISPATCH'}];assert.equal(f.api.change(true,true).nextAt,now);assert.deepEqual(f.calls[3],['clock',now]);});
console.log(n+'/'+n+' passed');
