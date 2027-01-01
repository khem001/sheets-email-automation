'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {build}=require('../scripts/build-community-v9.cjs');
const html=fs.readFileSync(path.join(build(),'Manager.html'),'utf8');
(async()=>{
 const browser=await chromium.launch({headless:true});
 const page=await browser.newPage({viewport:{width:1100,height:900}});
 page.setDefaultTimeout(8000);
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>route.request().url()==='https://community.test/'?route.fulfill({status:200,contentType:'text/html',body:html}):route.abort());
 await page.addInitScript(()=>{
  const guild='123456789012345678',roles=['WELCOME','GENERAL','ACTIVITY','AISNAP'],roomMap=Object.fromEntries(roles.map((r,i)=>[r,'22345678901234567'+i]));
  const f=window.fixture={calls:[],fail:null,delay:0,settings:{configured:true,botName:'Fixture Bot',guildId:guild,channels:roomMap,sheetId:'fixture_workbook',historySheetId:'fixture_workbook',enabled:false,poll:{hours:24,multiselect:false},reaction:{hours:24},trigger:{ready:false,nextAt:null}},items:[{key:'pending',title:'Future topic',when:Date.now()+3600000,channel:'GENERAL',format:1,enabled:true,state:'PENDING',locked:false},{key:'sent',title:'Sent topic',when:Date.now()-3600000,channel:'ACTIVITY',format:2,enabled:true,state:'SENT',locked:true,messageUrl:'https://discord.com/channels/'+guild+'/'+roomMap.ACTIVITY+'/323456789012345678'}]};
  const clone=x=>JSON.parse(JSON.stringify(x));
  const responses={
   managerState:(view)=>view==='dashboard'?{connected:false,tabs:[],usage:{accepted24h:0,checkedAt:Date.now()}}:view==='recipients'?{tabs:[],items:[],total:0,offset:0,size:50}:view==='editor'?{message:{subject:'Fixture Email',body:'Fixture content'},assets:[],attachments:[]}:{tabs:[],detached:[],readiness:{senderReady:true,account:'owner@example.invalid',tabs:[],queue:{pending:0}}},
   communityDiscordGetState:(view)=>view==='dashboard'?{configured:true,counts:{sent:1,review:0,other:0},plan:{configured:true,available:true,enabled:false,tab:'Fixture calendar',total:2,counts:{sent:1,pending:1,error:0,cancelled:0,review:0},rooms:[{role:'GENERAL',total:1,sent:0},{role:'ACTIVITY',total:1,sent:1}],next:f.items[0],errors:0}}:view==='settings'?f.settings:view==='history'?{total:1,items:[{state:'SENT',messageId:'323456789012345678',updatedAt:Date.now()}]}:{connected:!f.disconnected,tab:'Fixture calendar',errors:[],items:f.disconnected?[]:f.items},
   communityDiscordManagePreview:(key,action,input)=>({state:'EXISTS',paused:!f.settings.enabled,messageId:'323456789012345678',live:{content:'old text',ownReactions:[]},available:['EDIT_TEXT'],history:[],...(action==='INSPECT'?{}:{token:'a'.repeat(64),content:input.content})}),
   communityDiscordManageConfirm:(key,action,input,token,confirmed)=>{if(!confirmed||token!=='a'.repeat(64))throw Error('invalid confirmation');return {state:'APPLIED'};},
   discordSetPostEnabled:(key,enabled)=>{f.items.find(i=>i.key===key).enabled=enabled;return {key,enabled};},
   discordSetCalendarSource:(id)=>{f.settings.sheetId=id;f.settings.historySheetId=id;return {id};},
   discordRefreshSchedule:()=>({ok:true}),
   communityDiscordSetWelcomeDays:days=>{f.settings.welcomeDays=days;return {days,postingPaused:false};},
   communityDiscordSetPoll:(hours,multiselect,reactionHours)=>{f.settings.poll={hours,multiselect};f.settings.reaction={hours:reactionHours};return {...f.settings.poll,reactionHours};},
   communityDiscordSetEnabled:(enabled,confirmed)=>{if(!confirmed)throw Error('confirmation required');f.settings.enabled=enabled;f.settings.trigger={ready:enabled,nextAt:enabled?Date.now()+60000:null};return {enabled};},
   discordConnectBot:(token)=>{if(token!=='fixture-only-token')throw Error('unexpected fixture input');return {...f.settings,botName:'Updated Bot',servers:[{id:guild,name:'Fixture Server'}]};},
   discordListServers:()=>[{id:guild,name:'Fixture Server'}],
   discordListRooms:()=>roles.map(r=>({id:roomMap[r],name:r})),
   managerReconcileEmailTriggers:()=>({workbooks:[]})
  };
  function runner(success,failure){return new Proxy({}, {get(_,name){
   if(name==='withSuccessHandler')return h=>runner(h,failure);
   if(name==='withFailureHandler')return h=>runner(success,h);
   return (...args)=>{f.calls.push({name,args:name==='discordConnectBot'?['REDACTED']:clone(args)});const delay=f.delay||0;
    setTimeout(()=>{try{if(f.fail===name)throw Error('fixture rejected');if(!responses[name])throw Error('Unexpected RPC: '+name);const result=responses[name](...args);success?.(clone(result));}catch(e){failure?.({message:e.message});}},delay);
   };
  }});}
  window.google={script:{run:runner()}};
 });
 let n=0;const pass=name=>{console.log('PASS '+name);n++;};
 const nav=k=>page.locator('button[data-page="'+k+'"]');
 const visible=async s=>page.locator(s).waitFor({state:'visible'});
 const idle=async s=>page.waitForFunction(sel=>!document.querySelector(sel)?.hasAttribute('aria-busy'),s);
 const row=(section,label)=>page.locator(section+' .community-row').filter({has:page.getByText(label,{exact:true})});
 const dialog=()=>page.locator('dialog.community-setting-dialog[open]');
 const calls=()=>page.evaluate(()=>fixture.calls);
 const count=async name=>(await calls()).filter(c=>c.name===name).length;
 try{
  await page.goto('https://community.test/');
  await visible('#dashboard');await idle('#dashboard');await page.locator('#dcOverviewNext').getByText('Future topic',{exact:true}).waitFor();assert.equal(await page.locator('#dcOverviewMetrics .metric').count(),4);assert.equal(await page.locator('#dcOverviewRooms .tabbar').count(),4);assert.equal(await page.locator('#dcOverviewRate').textContent(),'50%');assert.equal(await page.locator('#dashboard .dashboard-module').count(),2);assert.equal(await page.locator('#dashboard .dashboard-module').nth(0).locator('.chartgrid>.panel').count(),2);assert.equal(await page.locator('#dashboard .dashboard-module').nth(1).locator('.chartgrid>.panel').count(),2);
  assert.equal(await nav('recipients').count(),0);assert.equal(await nav('dcCalendar').count(),0);pass('shared dashboard and collapsed module navigation');
  await nav('email').click();await visible('#recipients');await idle('#recipients');await page.locator('#recipients').getByText('ไม่พบรายชื่อ',{exact:true}).waitFor();
  assert.equal(await nav('dcCalendar').count(),0);assert.equal(await nav('editor').count(),1);pass('Email recipients uses legacy RPC and reveals Email submenu');
  await nav('editor').click();await idle('#editor');await page.getByText('Fixture Email',{exact:true}).waitFor();assert.equal(await page.locator('#editDialog').evaluate(d=>d.open),false);pass('Email editor remains closed until requested');
  await nav('settings').click();await idle('#settings');await row('#settings','Apps Script Trigger').getByRole('button',{name:'จัดการ'}).click();await idle('#settings');await dialog().waitFor();assert.ok(await page.locator('#trigger').isVisible());
  await dialog().getByRole('button',{name:'ตรวจและรักษา Trigger เดิม'}).click();await visible('#confirm[open]');await page.locator('#yes').click();await page.waitForFunction(()=>fixture.calls.some(c=>c.name==='managerReconcileEmailTriggers'));await idle('#settings');await page.waitForFunction(()=>!working);await dialog().getByRole('button',{name:'ปิด',exact:true}).click();await page.locator('#emailDialog-trigger[open]').waitFor({state:'detached'});await idle('#settings');pass('Email trigger dialog and confirmed legacy repair');
  await nav('discord').click();await idle('#dcCalendar');await page.locator('.community-calendar-grid').waitFor();assert.equal(await page.locator('#headerAccount').count(),0);assert.equal(await page.locator('#nav button[data-page="dcCalendar"] svg').count(),1);assert.equal(await nav('editor').count(),0);pass('approved monthly calendar layout');await nav('dcPosts').click();await idle('#dcPosts');await page.locator('#dcPosts').getByText('Future topic',{exact:true}).waitFor();await page.locator('#dcPosts input[placeholder="ชื่อโพสต์"]').fill('no-match');await page.locator('#dcPosts').getByText('ไม่มีรายการ',{exact:true}).waitFor();await page.locator('#dcPosts').getByRole('button',{name:'ล้างตัวกรอง'}).click();await page.locator('#dcPosts').getByText('Future topic',{exact:true}).waitFor();pass('post filters use live read model without extra writes');
  assert.equal(await page.getByRole('checkbox',{name:'เปิดโพสต์ Sent topic'}).isDisabled(),true);pass('Discord calendar locks previously sent posts');
  const sentRow=page.locator('#dcPosts tbody tr').filter({hasText:'Sent topic'});assert.equal(await sentRow.getByRole('button').count(),1);assert.equal(await sentRow.getByRole('link').count(),0);assert.equal(await page.locator('#dcPosts thead th').count(),5);
  await sentRow.getByRole('button',{name:'จัดการโพสต์ Sent topic'}).click();await dialog().getByRole('button',{name:'แก้ไข / จัดการโพสต์',exact:true}).waitFor();assert.equal(await count('communityDiscordManagePreview'),0);assert.equal(await dialog().getByRole('link',{name:'เปิดโพสต์ใน Discord'}).count(),1);await dialog().getByRole('button',{name:'แก้ไข / จัดการโพสต์',exact:true}).click();await dialog().locator('textarea').fill('updated text');await dialog().getByRole('button',{name:'บันทึกข้อความที่แก้',exact:true}).click();await dialog().getByText('updated text',{exact:true}).waitFor();assert.equal(await count('communityDiscordManageConfirm'),0);await dialog().getByRole('button',{name:'ยืนยันบันทึกข้อความที่แก้',exact:true}).click();await page.waitForFunction(()=>fixture.calls.some(c=>c.name==='communityDiscordManageConfirm'));await dialog().waitFor({state:'detached'});await idle('#dcPosts');assert.equal(await count('communityDiscordManageConfirm'),1);pass('one action per row, grouped post menu, edit preview requires explicit confirmation');
  const box=page.getByRole('checkbox',{name:'เปิดโพสต์ Future topic'});
  await box.click();await page.waitForFunction(()=>fixture.items[0].enabled===false);await page.waitForFunction(()=>!document.querySelector('[aria-label="เปิดโพสต์ Future topic"]').disabled);assert.equal(await box.isChecked(),false);
  await page.evaluate(()=>fixture.fail='discordSetPostEnabled');await box.click();await page.getByText('fixture rejected',{exact:true}).waitFor();assert.equal(await box.isChecked(),false);await page.evaluate(()=>fixture.fail=null);pass('checkbox waits for successful acknowledgement and rolls back failed save');
  await nav('dcHistory').click();await idle('#dcHistory');await page.locator('#dcHistory').getByText('323456789012345678',{exact:true}).waitFor();pass('Discord history renders message receipt');
  await nav('dcSettings').click();await idle('#dcSettings');await row('#dcSettings','Google Sheets — SBR Discord').getByRole('button',{name:'จัดการ'}).click();await dialog().locator('input').fill('https://docs.google.com/spreadsheets/d/fixture_workbook/edit');await dialog().getByRole('button',{name:'บันทึกการเชื่อมต่อ',exact:true}).click();await idle('#dcSettings');await row('#dcSettings','ประวัติและ Log').getByText('จัดเก็บในไฟล์ SBR Discord เดียวกัน',{exact:true}).waitFor();assert.equal(await count('discordSetCalendarSource'),1);assert.equal(await row('#dcSettings','ประวัติและ Log').getByRole('button',{name:'จัดการ'}).count(),0);pass('one SBR workbook connects schedule and durable history');await row('#dcSettings','Discord Bot / ห้อง').getByRole('button',{name:'จัดการ'}).click();await dialog().waitFor();assert.equal(await dialog().locator('input[type=password]').inputValue(),'');
  await dialog().getByRole('button',{name:'โหลด Server / ห้อง'}).click();await page.waitForFunction(()=>document.querySelector('dialog[open] select').options.length===2);await page.waitForFunction(()=>!Array.from(document.querySelectorAll('dialog[open] button')).some(b=>b.disabled));
  await dialog().getByRole('button',{name:'ปิด',exact:true}).click();pass('Bot dialog never prepopulates token and loads server choices on demand');
  await page.locator('#dcSettings').getByRole('button',{name:'การโพสต์',exact:true}).click();await row('#dcSettings','โพล').getByRole('button',{name:'จัดการ'}).click();await dialog().locator('input[type=number]').nth(0).fill('48');await dialog().locator('input[type=number]').nth(1).fill('6');await dialog().locator('input[type=checkbox]').check();await dialog().getByRole('button',{name:'บันทึก',exact:true}).click();await idle('#dcSettings');await page.locator('#dcSettings').getByText('48 ชั่วโมง · หลายคำตอบ',{exact:true}).waitFor();await page.locator('#dcSettings').getByText('6 ชั่วโมงก่อนเก็บผล',{exact:true}).waitFor();pass('independent Poll and Reaction settings persist after acknowledged write');
  await row('#dcSettings','วันส่งข้อความ Welcome').getByRole('button',{name:'จัดการ'}).click();await dialog().getByRole('button',{name:'วันหยุดสุดสัปดาห์',exact:true}).click();assert.equal(await dialog().locator('input[type=checkbox]:checked').count(),2);await dialog().getByRole('button',{name:'บันทึก',exact:true}).click();await idle('#dcSettings');await row('#dcSettings','วันส่งข้อความ Welcome').getByText('เสาร์–อาทิตย์',{exact:true}).waitFor();assert.equal(await count('communityDiscordSetWelcomeDays'),1);pass('Welcome weekdays picker and presets persist independently');
  const on=()=>page.locator('#dcSettings').getByRole('button',{name:'เปิดโพสต์อัตโนมัติ',exact:true});
  await on().click();await visible('#confirm[open]');await page.locator('#no').click();await page.waitForFunction(()=>!document.querySelector('#dcSettings .community-row button')?.disabled);assert.equal(await count('communityDiscordSetEnabled'),0);pass('cancelled activation never invokes backend');
  await on().click();await page.locator('#yes').click();await page.locator('#dcSettings').getByRole('button',{name:'ปิดโพสต์อัตโนมัติ',exact:true}).waitFor();assert.equal(await count('communityDiscordSetEnabled'),1);
  await page.locator('#dcSettings').getByRole('button',{name:'ปิดโพสต์อัตโนมัติ',exact:true}).click();await page.locator('#yes').click();await on().waitFor();assert.equal(await count('communityDiscordSetEnabled'),2);pass('confirmed activation and pause update status');
  await page.evaluate(()=>fixture.disconnected=true);await nav('dcCalendar').click();await idle('#dcCalendar');await page.locator('#dcCalendar').getByText('ยังไม่ได้เชื่อมปฏิทิน',{exact:true}).waitFor();assert.ok(await page.locator('.community-day').count()>=28);pass('calendar remains visible before connecting Sheets');await page.evaluate(()=>fixture.disconnected=false);await page.setViewportSize({width:777,height:1164});await nav('dcCalendar').click();await idle('#dcCalendar');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),true);pass('tablet portrait has no page-level horizontal overflow');
  await page.setViewportSize({width:1164,height:777});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+2),true);pass('tablet landscape has no page-level horizontal overflow');
  assert.deepEqual(errors,[]);console.log(n+'/'+n+' browser scenarios passed');
 }catch(e){console.error('Browser errors:',errors);throw e;}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
