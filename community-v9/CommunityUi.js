/* Integrated UI candidate; preserves original Email RPCs and rendering. */
function installCommunityUiV9_(){
  'use strict';
  const originalShow=show,originalLoad=load,originalShowSetting=showSetting;
  const roots={dashboard:'Dashboard',recipients:'รายชื่อผู้รับ',editor:'Email Editor',settings:'Email Settings',dcCalendar:'ปฏิทิน',dcPosts:'โพสต์',dcHistory:'ประวัติการโพสต์',dcSettings:'Discord Settings'};
  const roleNames={WELCOME:'Welcome',GENERAL:'General',ACTIVITY:'Activity',AISNAP:'AI Snapshot'};
  const states={PENDING:'รอส่ง',SENT:'ส่งแล้ว',SENDING:'กำลังส่ง',PARTIAL:'ส่งบางส่วน',REVIEW_REQUIRED:'ต้องตรวจสอบ',RETRY_LATER:'รอส่งอีกครั้ง',REJECTED:'ส่งไม่สำเร็จ',EXPIRED:'หมดเวลาส่ง'};
  const make=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;};
  const btn=(text,fn,cls='secondary')=>{const b=make('button',cls,text);b.type='button';b.onclick=fn;return b;};
  const attach=(parent,...nodes)=>{parent.append(...nodes);return parent;};
  const date=v=>Number.isFinite(v)?new Date(v).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'}):'—';
  const sections={};let dcSeq=0,dcBusy=false,dcSettings=null,dcGroup='connection',emailGroup='connection',emailDialog=null;
  const style=make('style');style.textContent='.community-sub{margin-left:15px;font-size:13px}.community-mod{font-weight:700}.community-row{display:flex;align-items:center;gap:12px;justify-content:space-between;border-bottom:1px solid var(--line);padding:14px 0}.community-row .muted{display:block;margin-top:4px}.community-logo{width:26px;height:26px;object-fit:contain;flex:none}.community-service{display:flex;align-items:center;gap:10px}.community-setting-tabs{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px}.community-setting-tabs button.active{background:var(--soft);color:var(--purple)}.community-table{overflow:auto}.community-table td{vertical-align:middle}.community-setting-dialog{max-width:min(760px,95vw);width:680px}.community-setting-dialog .panel{border:0;box-shadow:none;padding:0}.community-field{display:block;margin:12px 0}.community-field input:not([type=checkbox]),.community-field select{width:100%}.community-note{margin:10px 0;white-space:normal}.collapsed .community-sub{display:none}.community-badge{color:var(--muted);font-size:12px}.community-metrics{display:flex;gap:24px;flex-wrap:wrap}';
  document.head.append(style);
  const brand=document.querySelector('.brandtext b');if(brand)brand.textContent='Community Manager';
  const version=document.querySelector('.brandtext small');if(version)version.textContent='Modular V9.2';
  const footer=document.querySelector('.version');if(footer)footer.textContent='V9.2';
  document.title='SBR Community Manager — V9.2';
  function logo(name){const n=make('span','community-logo');const svg=communityLogosV9_[name];if(svg){n.innerHTML=svg;n.querySelector('svg')?.setAttribute('width','26');n.querySelector('svg')?.setAttribute('height','26');}return n;}
  function nav(){const root=$('nav');root.replaceChildren();
    function item(key,label,click,cls,svg){const b=btn('',click,cls);b.title=label;b.setAttribute('aria-label',label);if(svg)b.append(logo(svg));else if(icons[key]){const s=make('span');s.innerHTML=icon(key);b.append(s);}else b.append(make('span','','·'));b.append(make('span','navtext',label));b.dataset.page=key;root.append(b);return b;}
    const email=['recipients','editor','settings'].includes(active),discord=active.startsWith('dc');
    item('dashboard','Dashboard',()=>show('dashboard'),active==='dashboard'?'active':'');
    item('email','Email',()=>show('recipients'),'community-mod'+(email?' active':''),'gmail');
    if(email)for(const key of ['recipients','editor','settings'])item(key,roots[key],()=>show(key),'community-sub'+(active===key?' active':''));
    item('discord','Discord',()=>show('dcCalendar'),'community-mod'+(discord?' active':''),'discord');
    if(discord)for(const key of ['dcCalendar','dcPosts','dcHistory','dcSettings'])item(key,roots[key],()=>show(key),'community-sub'+(active===key?' active':''));
  }
  for(const id of ['dcCalendar','dcPosts','dcHistory','dcSettings']){
    const page=make('section','page');page.id=id;page.hidden=true;
    const panel=make('article','panel');panel.append(make('h2','',roots[id]));const body=make('div');panel.append(body);page.append(panel);
    $('settings').parentNode.append(page);sections[id]=body;
  }
  const summary=make('article','panel');summary.style.marginTop='16px';summary.append(make('h2','','Discord'),make('p','muted','ยังไม่ได้อ่านประวัติ'));$('dashboard').append(summary);
  function renderSummary(data){summary.replaceChildren(make('h2','','Discord — ประวัติที่บันทึกไว้'));
    const m=make('div','community-metrics');for(const [label,n] of [['ส่งแล้ว',data.counts.sent],['ต้องตรวจสอบ',data.counts.review],['สถานะอื่น',data.counts.other]]){const box=make('div');box.append(make('span','muted',label),make('h2','',String(n)));m.append(box);}summary.append(m,make('p','muted',data.configured?'นับเฉพาะหลักฐานการส่งที่บันทึกไว้':'ยังไม่ได้เชื่อมปฏิทิน')); }
  const dialog=(title,body)=>{const d=make('dialog','community-setting-dialog');const header=make('div','dialoghead');header.append(make('h2','',title),btn('×',()=>{if(!dcBusy&&!working)d.close()}));const content=make('div','dialogbody');content.append(body);d.append(header,content);d.addEventListener('cancel',e=>{if(dcBusy||working)e.preventDefault()});d.addEventListener('close',()=>d.remove(),{once:true});document.body.append(d);d.showModal();return d;};
  function row(parent,label,sub,button,iconName){const r=make('div','community-row'),main=make('div','community-service'),text=make('div');if(iconName)main.append(logo(iconName));text.append(make('b','',label),make('span','muted',sub));main.append(text);r.append(main);if(button)r.append(button);parent.append(r);}
  function field(parent,label,input){const l=make('label','community-field');l.append(make('span','',label),input);parent.append(l);return input;}
  function run(button,fn){if(dcBusy||working)return;dcBusy=true;button.disabled=true;clearStatus();Promise.resolve().then(fn).catch(e=>err(e)).finally(()=>{dcBusy=false;if(button.isConnected)button.disabled=false});}
  const actionBtn=(label,fn,cls='')=>{const b=btn(label,()=>run(b,fn),cls);return b;};
  function sheetId(value){const s=value.trim();const m=s.match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]{10,180})(?:[/?#]|$)/);if(m)return m[1];if(/^[A-Za-z0-9_-]{10,180}$/.test(s))return s;throw Error('ลิงก์ Google Sheets ไม่ถูกต้อง');}
  async function refreshDc(){if(active.startsWith('dc'))await load(true,true);}
  function sourceModal(){const body=make('div'),input=field(body,'ลิงก์ Google Sheets',make('input'));input.value=dcSettings?.sheetId?'https://docs.google.com/spreadsheets/d/'+dcSettings.sheetId+'/edit':'';
    const d=dialog('Google Sheets',body);body.append(actionBtn('บันทึกการเชื่อมต่อ',async()=>{await call('discordSetCalendarSource',sheetId(input.value));d.close();toast('บันทึกชีตแล้ว · ยังไม่เปิดโพสต์');await refreshDc();}));}
  function botModal(){const body=make('div'),pass=field(body,'Bot Token',make('input'));pass.type='password';pass.autocomplete='off';pass.spellcheck=false;const d=dialog('Discord Bot / ห้อง',body);
    const status=make('p','muted',dcSettings?.configured?'เชื่อม Bot แล้ว · ไม่แสดง Token':'ยังไม่ได้เชื่อม Bot');body.append(status);
    const guild=field(body,'Server',make('select')),selects={};guild.append(new Option('เลือก Server',''));
    for(const [k,name] of Object.entries(roleNames)){selects[k]=field(body,name,make('select'));selects[k].append(new Option('เลือกห้อง',''));}
    let selected=dcSettings?.channels||{},changed=false;
    function fillServers(servers){const prior=dcSettings?.guildId||guild.value;guild.replaceChildren(new Option('เลือก Server',''),...servers.map(s=>new Option(s.name,s.id)));guild.value=prior;}
    async function rooms(){const id=guild.value;if(!id)throw Error('เลือก Server ก่อน');const list=await call('discordListRooms',id);if(!d.open||id!==guild.value)return;for(const [k,s] of Object.entries(selects)){s.replaceChildren(new Option('เลือกห้อง',''),...list.map(x=>new Option(x.name,x.id)));s.value=selected[k]||'';}}
    const connect=actionBtn('เชื่อม Bot',async()=>{const value=pass.value.trim();pass.value='';const result=await call('discordConnectBot',value);selected={};changed=true;dcSettings={...dcSettings,...result};fillServers(result.servers||[]);status.textContent='เชื่อม Bot แล้ว · ยังไม่เปิดโพสต์';for(const s of Object.values(selects))s.replaceChildren(new Option('เลือกห้อง',''));});
    const discover=actionBtn('โหลด Server / ห้อง',async()=>{const list=await call('discordListServers');fillServers(list);if(guild.value)await rooms();});
    guild.onchange=()=>{selected={};for(const s of Object.values(selects))s.replaceChildren(new Option('เลือกห้อง',''));run(discover,rooms);};
    const save=actionBtn('บันทึกห้อง',async()=>{const map=Object.fromEntries(Object.entries(selects).map(([k,s])=>[k,s.value]));if(!guild.value||Object.values(map).some(x=>!x)||new Set(Object.values(map)).size!==4)throw Error('เลือก 4 ห้องที่ไม่ซ้ำกัน');await call('discordSaveRooms',guild.value,map);changed=false;d.close();toast('บันทึกห้องแล้ว · ยังไม่เปิดโพสต์');await refreshDc();});
    const disconnect=actionBtn('ยกเลิกการเชื่อมต่อ',async()=>{if(!await ask('ยกเลิก Bot','หยุดการโพสต์และลบ Token ที่บันทึกไว้?'))return;await call('discordDisconnectBot');changed=false;d.close();toast('ยกเลิกการเชื่อมต่อแล้ว');await refreshDc();},'danger');
    body.append(attach(make('div','actions'),connect,discover,save,disconnect));d.addEventListener('close',()=>{pass.value='';if(changed&&active==='dcSettings')refreshDc();},{once:true});}
  function pollModal(){const body=make('div'),hours=field(body,'ระยะเวลา Poll (ชั่วโมง)',make('input')),reaction=field(body,'ระยะเวลาเก็บผล Reaction (ชั่วโมง)',make('input')),multi=make('input');
    for(const input of [hours,reaction]){input.type='number';input.min='1';input.max='168';input.step='1';input.required=true;}
    hours.value=dcSettings?.poll.hours||24;reaction.value=dcSettings?.reaction?.hours||24;multi.type='checkbox';multi.checked=!!dcSettings?.poll.multiselect;field(body,'เลือกหลายคำตอบใน Poll ',multi);
    body.append(make('p','muted','Poll ปิดเมื่อครบเวลา · Reaction ยังสามารถกดได้หลังครบเวลา · เมื่อมีทั้งสองอย่าง ระบบเก็บผลรวมครั้งเดียวหลังครบทั้งสองกำหนด'));
    body.append(make('p','muted','หยุดโพสต์อัตโนมัติก่อนเปลี่ยนค่า · มีผลกับโพสต์ใหม่เท่านั้น'));
    const d=dialog('Poll และ Reaction',body);body.append(actionBtn('บันทึก',async()=>{if(!hours.checkValidity()||!reaction.checkValidity())throw Error('ระบุจำนวนเต็ม 1–168 ชั่วโมง');await call('communityDiscordSetPoll',Number(hours.value),multi.checked,Number(reaction.value));d.close();toast('บันทึกค่ากิจกรรมแล้ว');await refreshDc();}));}
  function renderDcSettings(){const body=sections.dcSettings;body.replaceChildren();const tabs=make('div','community-setting-tabs');for(const [key,label] of [['connection','การเชื่อมต่อ'],['posting','การโพสต์']])tabs.append(btn(label,()=>{dcGroup=key;renderDcSettings()},'secondary'+(key===dcGroup?' active':'')));body.append(tabs);
    const s=dcSettings;if(!s){body.append(make('p','muted','ยังไม่ได้โหลดการตั้งค่า'));return;}
    if(dcGroup==='connection'){
      row(body,'Google Sheets',s.sheetId?'บันทึกแหล่งข้อมูลแล้ว':'ยังไม่เชื่อมต่อ',btn('จัดการ',sourceModal),'sheets');
      row(body,'Discord Bot / ห้อง',s.configured?(s.botName||'Bot')+' · '+Object.keys(s.channels).length+'/4 ห้อง':'ยังไม่เชื่อมต่อ',btn('จัดการ',botModal),'discord');
      row(body,'Apps Script Trigger',s.trigger.ready?'มี Trigger · '+date(s.trigger.nextAt):'ยังไม่พร้อม',null,'script');
    }else{
      const activation=actionBtn(s.enabled?'ปิดโพสต์อัตโนมัติ':'เปิดโพสต์อัตโนมัติ',async()=>{
        const next=!s.enabled;
        if(!await ask(next?'เปิดโพสต์อัตโนมัติ':'หยุดโพสต์อัตโนมัติ',next?'ระบบจะตรวจสิทธิ์ Bot และปฏิทิน แล้วติดตั้ง Trigger สำหรับโพสต์ที่เปิดไว้ รวมถึงรายการที่เพิ่งถึงเวลาไม่เกิน 5 นาที ยืนยัน Server และห้องที่ตั้งค่าแล้ว?':'หยุดการโพสต์และถอดเฉพาะ Trigger Discord โดยรักษา Email และประวัติไว้?'))return;
        await call('communityDiscordSetEnabled',next,true);toast(next?'เปิดการโพสต์แล้ว':'หยุดการโพสต์แล้ว');await refreshDc();
      },s.enabled?'danger':'');
      activation.disabled=!s.enabled&&(!s.configured||!s.sheetId||Object.keys(s.channels).length!==4);
      row(body,'โพสต์อัตโนมัติ',s.enabled?'เปิดอยู่':'ปิดอยู่',activation);
      if(s.schedulerError)body.append(make('p','community-note muted','ระบบต้องตรวจสอบ Trigger หรือข้อมูลปฏิทินก่อนเปิดอีกครั้ง'));
      row(body,'โพล',s.poll.hours+' ชั่วโมง · '+(s.poll.multiselect?'หลายคำตอบ':'คำตอบเดียว'),btn('จัดการ',pollModal));
      row(body,'Reaction',(s.reaction?.hours||24)+' ชั่วโมงก่อนเก็บผล');
    }
  }
  function table(parent,head){const scroll=make('div','community-table'),t=make('table'),h=make('thead'),r=make('tr'),b=make('tbody');for(const x of head)r.append(make('th','',x));h.append(r);t.append(h,b);scroll.append(t);parent.append(scroll);return b;}
  function renderCalendar(view,data){const body=sections[view];body.replaceChildren(make('p','muted',data.connected?data.tab:'ยังไม่ได้เชื่อมปฏิทิน'));
    if(!data.connected)return;
    if(data.errors.length)body.append(make('p','community-note',`มี ${data.errors.length} แถวที่อ่านไม่ได้ · ตรวจสอบ X–Z`));
    const items=view==='dcPosts'?data.items.filter(i=>i.when>=Date.now()-300000||i.state!=='PENDING'):data.items;
    if(!items.length){body.append(make('p','muted','ไม่มีรายการ'));return;}
    const b=table(body,['กำหนดการ','ห้อง / หัวข้อ','สถานะ','เปิดโพสต์']);
    for(const i of items){const tr=make('tr'),topic=make('td'),toggleCell=make('td'),toggle=make('input');topic.append(make('b','',i.title),make('div','muted',roleNames[i.channel]||i.channel));if(view==='dcCalendar'&&i.resultTarget){const t=i.resultTarget;topic.append(make('div','muted',t.status==='READY'?'ช่องผล: '+t.joiner+' / '+t.verified+' / '+t.percent+(t.joinerOccupied?' · มีผลเดิม':''):'ช่องผล: ต้องตรวจสอบ'));}if(view==='dcCalendar'&&i.resultJob){const j=i.resultJob;topic.append(make('div','muted',j.state==='READY'?'ผลที่เก็บอัตโนมัติ: '+j.participants+' คน · '+date(j.observedAt):j.state==='REVIEW'?'ผลกิจกรรม: ต้องตรวจสอบ': 'กำหนดเก็บผล: '+date(j.nextAt)));}if(view==='dcCalendar'&&i.channel==='ACTIVITY'&&i.state==='SENT'&&i.resultTarget?.status==='READY'){topic.append(actionBtn(i.resultJob?.state==='READY'?'ดูผลที่เก็บไว้':'อ่านผลกิจกรรม',async()=>{const r=await call('communityDiscordReadActivityResult',i.key);const body=make('div');if(r.status==='WAITING')body.append(make('p','muted','ยังไม่ถึงเวลาสรุปผล หรือโพลยังนับไม่เสร็จ'));else if(r.status==='NOT_APPLICABLE')body.append(make('p','muted','โพสต์นี้ไม่มีตัวเลือกโหวต'));else if(r.status==='READY'){body.append(make('h2','',String(r.participants)+' คน'),make('p','muted','Reaction '+r.reactionParticipants+' · Poll '+r.pollParticipants+' · ซ้ำ '+r.overlap),make('p','muted','ช่องเป้าหมาย '+r.tab+'!'+r.target.joiner),make('p','muted',r.source==='STORED'?'ใช้ผลที่เก็บไว้ ณ '+date(r.observedAt)+' · ไม่เรียก Discord ซ้ำ':'อ่านผลจาก Discord ล่าสุด'));const b=table(body,['ตัวเลือก','Reaction','Poll']);for(const x of r.reactions){const tr=make('tr'),a=r.answers.find(y=>y.emoji.replace(/\uFE0F/g,'')===x.emoji.replace(/\uFE0F/g,''));for(const v of [x.emoji+(a?' '+a.text:''),String(x.count),a?String(a.count):'—'])tr.append(make('td','',v));b.append(tr);}}else throw Error('ยังอ่านผลไม่ได้');if(r.status==='READY'&&!r.target.joinerOccupied){const qa=field(body,'ลิงก์ชีตสำเนาที่เชื่อมอยู่ (QA เท่านั้น)',make('input'));qa.placeholder='https://docs.google.com/spreadsheets/d/...';const msg=make('p','muted','ต้องหยุดการโพสต์ก่อนบันทึก · เขียนเฉพาะผู้ร่วมเล่น · ไม่เขียน Verified หรือสูตร');body.append(msg);const save=actionBtn('ยืนยันบันทึกลงชีตสำเนา',async()=>{const id=sheetId(qa.value),expected={participants:r.participants,when:r.when,sheetId:r.sheetId,tab:r.tab,joiner:r.target.joiner,verified:r.target.verified,percent:r.target.percent,snapshotId:r.snapshotId||null};const out=await call('communityDiscordSaveActivityQa',i.key,id,expected,true);if(out.status!=='SAVED')throw Error('ยังยืนยันการบันทึกไม่ได้');save.remove();qa.disabled=true;msg.textContent='บันทึกและตรวจสอบแล้ว '+out.tab+'!'+out.cell+' = '+out.participants;toast('บันทึกยอดผู้ร่วมเล่นแล้ว');await refreshDc();});body.append(save);}else if(r.status==='READY')body.append(make('p','muted','ช่องผู้ร่วมเล่นมีข้อมูลเดิมแล้ว · ไม่เขียนทับ'));dialog('ผลกิจกรรม — '+i.title,body);}));}toggle.type='checkbox';toggle.checked=i.enabled;toggle.disabled=i.locked;toggle.setAttribute('aria-label','เปิดโพสต์ '+i.title);
      toggle.onchange=()=>{const next=toggle.checked;toggle.checked=i.enabled;run(toggle,async()=>{const r=await call('discordSetPostEnabled',i.key,next);i.enabled=r.enabled;toggle.checked=i.enabled;if(r.postingPaused)err('บันทึกแล้ว แต่หยุดการโพสต์ชั่วคราวเพื่อตรวจ Trigger');else toast('บันทึกแล้ว');});};
      toggleCell.append(toggle);tr.append(make('td','',date(i.when)),topic,make('td','',states[i.state]||'ต้องตรวจสอบ'),toggleCell);b.append(tr);}
  }
  function renderHistory(data){const body=sections.dcHistory;body.replaceChildren(make('p','muted',`แสดง ${data.items.length} จาก ${data.total} หลักฐาน`));const b=table(body,['เวลา','สถานะ','Message ID','Poll ID','ผลกิจกรรม']);for(const i of data.items){const tr=make('tr');for(const v of [date(i.updatedAt),states[i.state]||'ต้องตรวจสอบ',i.messageId||'—',i.pollId||'—',i.resultJob?.state==='READY'?String(i.resultJob.participants)+' คน':i.resultJob?.state||'—'])tr.append(make('td','',v));b.append(tr);}}
  load=async function(force=false,quiet=false){
    const view=active,seq=++dcSeq;
    if(!view.startsWith('dc')){
      const task=originalLoad(force,quiet);
      if(view==='dashboard'){summary.replaceChildren(make('h2','','Discord'),make('p','muted','กำลังโหลดประวัติ…'));quietCall('communityDiscordGetState','dashboard',force===true).then(data=>{if(seq===dcSeq&&active===view)renderSummary(data)}).catch(()=>{if(seq===dcSeq&&active===view)summary.replaceChildren(make('h2','','Discord'),make('p','muted','อ่านประวัติไม่สำเร็จ'))});}
      return task;
    }
    const panel=$(view);panel.setAttribute('aria-busy','true');if(!quiet)clearStatus();
    try{const read=quiet?quietCall:call;const data=await read('communityDiscordGetState',view==='dcSettings'?'settings':view==='dcHistory'?'history':'calendar',force===true);if(seq!==dcSeq||active!==view)return;
      if(view==='dcSettings'){dcSettings=data;renderDcSettings();}else if(view==='dcHistory')renderHistory(data);else renderCalendar(view,data);
    }catch(e){if(seq===dcSeq&&active===view){sections[view].replaceChildren(make('p','muted','โหลดข้อมูลไม่สำเร็จ'));err(e);}}finally{if(seq===dcSeq||active!==view)panel.removeAttribute('aria-busy');}
  };
  show=function(k){
    if(!k.startsWith('dc')){originalShow(k);nav();return;}
    clearTimeout(searchTimer);token++;active=k;document.querySelectorAll('.page').forEach(p=>p.hidden=p.id!==k);$('title').textContent=roots[k];$('subtitle').textContent='Discord';nav();load();window.scrollTo(0,0);
  };
  // Preserve legacy Email handlers and DOM IDs; group existing settings in native dialogs.
  const settingNav=$('settingNav'),settingBody=$('settings').querySelector('.settingbody'),connection=make('article','panel');
  const emailStatus={};settingBody.prepend(connection);settingNav.replaceChildren();
  const emailDialogs={};
  for(const [id,title,iconName] of [['account','Gmail API','gmail'],['sheets','Google Sheets','sheets'],['trigger','Apps Script Trigger','script'],['system','การตั้งค่าขั้นสูง',null]]){
    const article=$(id),d=make('dialog','community-setting-dialog'),header=make('div','dialoghead'),body=make('div','dialogbody');header.append(make('h2','',title),btn('×',()=>{if(!working)d.close()}));body.append(article);d.append(header,body);document.body.append(d);
    d.addEventListener('cancel',e=>{if(working)e.preventDefault()});
    d.addEventListener('close',()=>{emailDialog=null;if(active==='settings'){setting='trigger';showSetting('trigger',true)}});
    emailDialogs[id]=d;
    const r=make('div','community-row'),main=make('div','community-service'),t=make('div');if(iconName)main.append(logo(iconName));const status=make('span','muted','—');t.append(make('b','',title),status);main.append(t);emailStatus[id]=status;r.append(main,btn('จัดการ',()=>{emailDialog=id;setting=id;article.hidden=false;d.showModal();originalShowSetting(id,true)}));connection.append(r);
  }
  const triggerRepair=btn('ตรวจและรักษา Trigger เดิม',()=>action(async()=>{if(!await ask('ตรวจและรักษา Trigger เดิม','เก็บ Trigger ที่ถูกต้องไว้ หากต้องซ่อม จะพักการส่งเฉพาะไฟล์ที่ได้รับผลกระทบ'))return;const r=await call('managerReconcileEmailTriggers');refreshAfterWrite();toast(r.workbooks.some(w=>w.state==='REVIEW_REQUIRED')?'บางรายการต้องตรวจสอบ':'ตรวจ Trigger แล้ว');}));
  $('trigger').append(triggerRepair);
  const connBtn=btn('การเชื่อมต่อ',()=>{emailGroup='connection';showSetting('trigger')});
  const sendBtn=btn('การส่งอีเมล',()=>{emailGroup='sending';showSetting('automation')});settingNav.append(connBtn,sendBtn);
  const origRenderSettings=renderSettings;
  renderSettings=function(){origRenderSettings();const r=readiness||{};emailStatus.account.textContent=r.senderReady?'ยืนยันแล้ว':'ยังไม่ยืนยัน';emailStatus.sheets.textContent=configs.length?new Set(configs.map(c=>c.id)).size+' ไฟล์ · '+configs.length+' แท็บ':'ยังไม่ได้เชื่อมต่อ';emailStatus.trigger.textContent=Array.isArray(r.tabs)?(r.tabs.length&&r.tabs.every(t=>t.triggerReady)?'พร้อม':'ยังไม่พร้อม'):'เปิดจัดการเพื่อตรวจสอบ';emailStatus.system.textContent='Backup / Migration';};
  showSetting=function(k,reload=true){
    if(emailDialog){originalShowSetting(k,reload);return;}
    emailGroup=k==='automation'?'sending':'connection';const isSending=emailGroup==='sending';
    connection.hidden=isSending;connBtn.classList.toggle('active',!isSending);sendBtn.classList.toggle('active',isSending);
    originalShowSetting(isSending?'automation':'trigger',false);
    for(const id of Object.keys(emailDialogs))$(id).hidden=true;
    if(reload)load();
  };
  nav();
}
installCommunityUiV9_();
