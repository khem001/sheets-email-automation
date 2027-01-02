/* Integrated UI candidate; preserves original Email RPCs and rendering. */
function installCommunityUiV9_(){
  'use strict';
  const roots={dashboard:'Dashboard',recipients:'Recipients',editor:'Email Editor',settings:'Email Settings',dcCalendar:'Calendar',dcPosts:'Posts',dcMembers:'Members',dcHistory:'History',dcSettings:'Discord Settings'};
  const roleNames={WELCOME:'Welcome',GENERAL:'General',ACTIVITY:'Activity',AISNAP:'AI Snapshot'};
  const states={CANCELLED:'ปิดใช้งาน',PENDING:'รอส่ง',SENT:'ส่งแล้ว',SENDING:'กำลังส่ง',PARTIAL:'ส่งบางส่วน',REVIEW_REQUIRED:'ต้องตรวจสอบ',RETRY_LATER:'รอส่งอีกครั้ง',REJECTED:'ส่งไม่สำเร็จ',EXPIRED:'หมดเวลาส่ง'};
  const make=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;};
  const btn=(text,fn,cls='secondary')=>{const b=make('button',cls,text);b.type='button';b.onclick=fn;return b;};
  const attach=(parent,...nodes)=>{parent.append(...nodes);return parent;};
  const date=v=>Number.isFinite(v)?new Date(v).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'}):'—';
  const sections={};let dcSeq=0,dcBusy=false,dcSettings=null,dcGroup='connection',emailGroup='connection',emailDialog=null;
  const style=make('style');style.textContent='.community-sub{font-size:13px}.community-mod{font-weight:700}.community-row{display:flex;align-items:center;gap:12px;justify-content:space-between;border-bottom:1px solid var(--line);padding:14px 0}.community-row .muted{display:block;margin-top:4px}.community-logo{width:26px;height:26px;object-fit:contain;flex:none}.community-service{display:flex;align-items:center;gap:10px}.community-setting-tabs{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px}.community-setting-tabs button.active{background:var(--soft);color:var(--purple)}.community-table{overflow:auto}.community-table td{vertical-align:middle}.community-setting-dialog{max-width:min(760px,95vw);width:680px}.community-setting-dialog .panel{border:0;box-shadow:none;padding:0}.community-field{display:block;margin:12px 0}.community-field input:not([type=checkbox]),.community-field select{width:100%}.community-note{margin:10px 0;white-space:normal}.community-badge{color:var(--muted);font-size:12px}.community-metrics{display:flex;gap:24px;flex-wrap:wrap}';
  style.textContent+=`
:root{--side:208px}html,body{height:100%;overflow:hidden}body{height:100dvh}aside{height:100%;overflow-y:auto;padding:19px 12px 14px}.brand{padding:0 4px 22px}.brand b{font-size:13px}.brand small{font-size:12px;color:var(--ink)}main{height:100%;min-height:0;display:flex;flex-direction:column;overflow:hidden}header{position:relative;top:auto;flex:0 0 auto;padding:12px 24px;min-height:64px;z-index:1}h1{font-size:21px}.content{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;width:100%;max-width:none;padding:20px 24px 28px;margin:0}.community-sub{margin-left:0}.community-divider{margin:10px 3px;border-top:1px solid var(--line)}.community-mod{font-weight:650}#nav button{min-height:40px;padding:10px 12px}.community-settings-layout{display:grid;grid-template-columns:175px minmax(0,1fr);gap:18px;align-items:start}.community-settings-layout .community-setting-tabs{display:grid;gap:5px;margin:0;position:sticky;top:0}.community-setting-tabs button{background:transparent;border:0;text-align:left;color:var(--muted)}.community-settings-layout .panel{margin:0}.community-row{padding:16px 0}.community-service{gap:12px}.community-row .muted{margin-top:7px}.community-setting-dialog{border-radius:16px;max-width:min(640px,95vw);width:640px}.community-setting-dialog .dialoghead{padding:16px 21px}.community-setting-dialog .dialogbody{padding:20px}.community-setting-dialog .dialogfoot{padding:16px 21px;display:flex;gap:10px;justify-content:flex-end;border-top:1px solid var(--line)}.community-calendar-grid{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:5px}.community-weekday{text-align:center;color:var(--muted);font-size:12px;padding:5px}.community-day{min-height:104px;border:1px solid var(--line);border-radius:8px;padding:8px;overflow:hidden}.community-day.other,.community-day.weekend{background:#faf9fc}.community-day b{font-size:12px}.community-event{display:block;width:100%;background:var(--soft);color:var(--purple);font-size:10px;text-align:left;padding:4px 6px;margin-top:5px;min-height:0;line-height:1.45;font-weight:550;border-radius:5px;overflow-wrap:anywhere}.community-event.sent{background:#eaf5f1;color:var(--green)}.community-home-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.community-home-grid .chartgrid{grid-template-columns:1fr}.community-home-grid .metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.dashboard-module{min-width:0;align-self:start}.module-head{display:flex;align-items:center;gap:10px;margin:0 0 14px}.module-head h2{margin:0;font-size:18px}.dashboard-module>.panel,.dashboard-module .chartgrid>.panel{margin-bottom:12px}.community-post-filters{display:grid;grid-template-columns:2fr 1fr 1fr auto;gap:10px;align-items:end;margin-bottom:15px}.community-post-filters .community-field{margin:0}.community-table td:nth-child(2){white-space:normal;min-width:160px;overflow-wrap:anywhere}.community-table table{min-width:620px}.community-event{white-space:normal}.community-home-grid .panel{margin-bottom:12px}.community-home-grid .gmail-summary{display:flex;flex-wrap:wrap}.community-settings-layout .community-setting-tabs button.active{background:var(--soft);color:var(--purple)}.community-home-grid .panel .panel{padding:14px}.community-home-grid .gmail-summary{margin-top:14px}.community-home-grid .community-metrics{gap:18px}
@media(max-width:1000px){:root{--side:190px}.community-settings-layout{grid-template-columns:145px minmax(0,1fr)}}@media(max-width:800px){.community-post-filters{grid-template-columns:1fr 1fr}.community-post-filters label:first-child{grid-column:1/-1}:root{--side:70px}aside{padding:18px 10px}.content{padding:16px}header{padding:15px 16px}.community-settings-layout{grid-template-columns:1fr}.community-settings-layout .community-setting-tabs{display:flex;position:static}.community-day{min-height:85px;padding:4px}.community-event{font-size:9px;padding:3px}.community-calendar-grid{gap:3px}}@media(max-width:450px){:root{--side:58px}aside{padding:15px 6px}.content{padding:10px}.community-day{min-height:64px}.community-event{font-size:8px}}

/* R2 dashboard: paired sections, equal card hierarchy, stable empty state. */
.community-home-grid{gap:16px;align-items:start}.dashboard-module{display:flex;flex-direction:column;gap:10px}.dashboard-module .module-head{margin:0 0 2px;min-height:42px;padding:0 3px}.dashboard-module .module-head h2{font-size:19px}.dashboard-module .module-flag{margin-left:auto;font-size:11px;color:var(--muted);text-align:right}.dashboard-module .metrics{grid-template-columns:repeat(4,minmax(0,1fr));gap:7px;margin:0}.dashboard-module .metric{min-width:0;padding:11px 9px;box-shadow:none;border:1px solid var(--line);background:white;border-radius:10px;opacity:1}.dashboard-module .metric .label{font-size:11px;white-space:normal;min-height:33px;align-items:flex-start}.dashboard-module .metric strong{font-size:24px;margin:0}.dashboard-module .metric small{display:none}.dashboard-module .chartgrid{grid-template-columns:1fr;gap:10px;margin:0}.dashboard-module .chartgrid>.panel{margin:0;min-height:0}.dashboard-module .chartgrid>.panel:first-child{min-height:225px}.dashboard-module .chartgrid>.panel:nth-child(2){min-height:192px}.dashboard-module .donutwrap{min-height:170px;gap:16px}.dashboard-module .donut{width:140px;height:140px}.dashboard-module .donutinner{width:100px;height:100px}.dashboard-module .legend{gap:7px;min-width:125px}.dashboard-module .legend div{font-size:11px}.dashboard-module .tabbar{grid-template-columns:minmax(85px,125px) minmax(0,1fr) 55px;gap:9px;margin:13px 0}.dashboard-module .tabbar>span:last-child{text-align:right}.dashboard-module .panelhead{margin-bottom:8px}.dashboard-module .panel{padding:14px;margin:0}.dashboard-module .panel h2{font-size:15px}.dashboard-module .dashboard-foot{min-height:150px;margin:0}.foot-summary{display:flex;align-items:baseline;gap:10px}.foot-summary .quota{font-size:29px;line-height:1.2}.dashboard-foot .bigtime{font-size:25px;font-weight:720;line-height:1.1;margin:3px 0}.dashboard-foot b{display:block;font-size:13px}.dashboard-module .donutinner strong{font-size:23px}.dashboard-module .module-head .community-logo{display:grid;place-items:center;width:38px;height:38px;background:#fff;border-radius:10px}.dashboard-module .module-head .community-logo svg{width:26px;height:26px}
@media(max-width:1150px){.dashboard-module .metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.dashboard-module .metric .label{min-height:0}.dashboard-module .metric strong{margin-top:4px}.dashboard-module .donutwrap{gap:10px}.dashboard-module .chartgrid>.panel:first-child{min-height:245px}}
@media(max-width:650px){.community-home-grid{grid-template-columns:1fr;gap:22px}.dashboard-module .chartgrid>.panel:first-child,.dashboard-module .chartgrid>.panel:nth-child(2),.dashboard-module .dashboard-foot{min-height:0}.dashboard-module .donutwrap{min-height:155px}}
`;document.head.append(style);
  let logoSerial=0;function logo(name){const n=make('span','community-logo');const svg=communityLogosV9_[name];if(svg){const suffix='-cm'+(++logoSerial);n.innerHTML=svg.replace(/\bid="([^"]+)"/g,(_,v)=>'id="'+v+suffix+'"').replace(/url\(#([^)]+)\)/g,(_,v)=>'url(#'+v+suffix+')');n.querySelector('svg')?.setAttribute('width','26');n.querySelector('svg')?.setAttribute('height','26');}return n;}
  const extraIcons={dcCalendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-13 4h2m4 0h2m-8 3h2m4 0h2"/>',dcPosts:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h5"/>',dcMembers:'<circle cx="9" cy="7" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 4a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v2"/>',dcHistory:'<path d="M3 12a9 9 0 1 0 3-7L3 8m0-5v5h5m4-1v5l4 2"/>',dcSettings:icons.settings};
  function nav(){
    const root=$('nav'),modules=$('moduleNav');root.replaceChildren();modules.replaceChildren();
    function item(parent,key,label,click,cls,svg){const b=btn('',click,cls);b.title=label;b.setAttribute('aria-label',label);if(svg)b.append(logo(svg));else {const s=make('span');s.innerHTML=icons[key]?icon(key):'<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+extraIcons[key]+'</svg>';b.append(s);}b.append(make('span','navtext',label));b.dataset.page=key;parent.append(b);}
    const email=['recipients','editor','settings'].includes(active),discord=active.startsWith('dc');$('moduleDivider').hidden=!email&&!discord;
    item(modules,'dashboard','Dashboard',()=>show('dashboard'),active==='dashboard'?'active':'');
    item(modules,'email','Email',()=>show('recipients'),'community-mod'+(email?' active':''),'gmail');
    item(modules,'discord','Discord',()=>show('dcCalendar'),'community-mod'+(discord?' active':''),'discord');
    if(email)for(const key of ['recipients','editor','settings'])item(root,key,key==='settings'?'Settings':roots[key],()=>show(key),'community-sub'+(active===key?' active':''));
    if(discord)for(const key of ['dcCalendar','dcPosts','dcMembers','dcSettings'])item(root,key,key==='dcSettings'?'Settings':roots[key],()=>show(key),'community-sub'+(active===key?' active':''));
  }
  for(const id of ['dcCalendar','dcPosts','dcMembers','dcHistory','dcSettings'])sections[id]=$(id+'Body');
  $('emailHomeLogo').append(logo('gmail'));$('discordHomeLogo').append(logo('discord'));
  const overviewLabels={sent:'ส่งสำเร็จ',pending:'รอโพสต์',error:'ผิดพลาด',cancelled:'ระงับโพสต์',review:'ต้องตรวจสอบ'};
  const overviewColors={sent:'#188466',pending:'#6941c6',error:'#ad4859',cancelled:'#b6b3c1',review:'#b87927'};
  function renderSummary(data,loading=false){
    const plan=data?.plan,known=!!plan?.available,counts=plan?.counts||{},total=known?plan.total:0;
    $('discordOverviewMode').textContent=loading?'กำลังโหลด…':!plan?.configured?'ยังไม่เชื่อมต่อ':plan.unavailable?'อ่านปฏิทินไม่สำเร็จ':plan.enabled?'เปิดโพสต์อัตโนมัติ':'ปิดโพสต์อัตโนมัติ';
    const metrics=$('dcOverviewMetrics');metrics.replaceChildren();
    for(const [label,n] of [['ทั้งหมด',total],['ส่งสำเร็จ',counts.sent],['รอโพสต์',counts.pending],['ต้องตรวจสอบ',(counts.error||0)+(counts.review||0)]]){
      const card=make('div','metric');card.append(make('span','label',label),make('strong','',known?String(n??0):'—'));metrics.append(card);
    }
    $('dcOverviewMonth').textContent=known?plan.tab:'';
    $('dcOverviewRate').textContent=known&&total?Math.round(counts.sent*100/total)+'%':'—';
    let offset=0;const segments=Object.keys(overviewLabels).map(k=>{const start=offset;offset+=total?(counts[k]||0)*100/total:0;return overviewColors[k]+' '+start+'% '+offset+'%';});
    $('dcOverviewDonut').style.background=known&&total?'conic-gradient('+segments.join(',')+')':'#eeeaf4';
    const legend=$('dcOverviewLegend');legend.replaceChildren();
    for(const [k,label] of Object.entries(overviewLabels)){const dot=make('i','dot');dot.style.background=overviewColors[k];const r=make('div');r.append(dot,make('span','',label),make('b','',known?String(counts[k]||0):'—'));legend.append(r);}
    const rooms=$('dcOverviewRooms');rooms.replaceChildren();
    for(const [role,label] of Object.entries(roleNames)){
      const room=plan?.rooms?.find(r=>r.role===role),line=make('div','tabbar'),track=make('div','track'),sent=make('i'),rest=make('i');sent.style.background=overviewColors.sent;sent.style.width=room?.total?room.sent*100/room.total+'%':'0%';rest.style.background='#e9e3fa';rest.style.width=room?.total?(room.total-room.sent)*100/room.total+'%':'0%';track.append(sent,rest);line.append(make('span','',label),track,make('span','',known?(room?.sent||0)+' / '+(room?.total||0):'— / —'));rooms.append(line);
    }
    const next=$('dcOverviewNext');next.replaceChildren();
    if(known&&plan.next){const v=plan.next;next.append(make('div','muted',roleNames[v.channel]||v.channel),make('div','bigtime',new Date(v.when).toLocaleTimeString('en-GB',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit'})),make('b','',v.title),make('span','muted',date(v.when)+(plan.enabled?' · ตามปฏิทิน':' · ยังไม่เปิดโพสต์อัตโนมัติ')));}
    else next.append(make('p','muted',loading?'กำลังโหลด…':known?'ไม่มีโพสต์ถัดไป':plan?.configured?'อ่านปฏิทินไม่สำเร็จ':'ยังไม่ได้เชื่อมปฏิทิน'));
    $('dcOverviewNote').textContent=known&&plan.errors?'มี '+plan.errors+' แถวที่อ่านไม่ได้ · ยอดแสดงเฉพาะรายการที่อ่านได้':'';
  }
  const dialog=(title,body)=>{const d=make('dialog','community-setting-dialog');const header=make('div','dialoghead');const close=btn('×',()=>{if(!dcBusy&&!working)d.close()});close.setAttribute('aria-label','ปิด');header.append(make('h2','',title),close);const content=make('div','dialogbody');content.append(body);d.append(header,content);d.addEventListener('cancel',e=>{if(dcBusy||working)e.preventDefault()});d.addEventListener('close',()=>d.remove(),{once:true});document.body.append(d);d.showModal();return d;};
  function row(parent,label,sub,button,iconName){const r=make('div','community-row'),main=make('div','community-service'),text=make('div');if(iconName)main.append(logo(iconName));text.append(make('b','',label),make('span','muted',sub));main.append(text);r.append(main);if(button)r.append(button);parent.append(r);}
  function field(parent,label,input){const l=make('label','community-field');l.append(make('span','',label),input);parent.append(l);return input;}
  function run(button,fn){if(dcBusy||working)return;dcBusy=true;button.disabled=true;clearStatus();Promise.resolve().then(fn).catch(e=>err(e)).finally(()=>{dcBusy=false;if(button.isConnected)button.disabled=false});}
  const actionBtn=(label,fn,cls='')=>{const b=btn(label,()=>run(b,fn),cls);return b;};
  function sheetId(value){const s=value.trim();const m=s.match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]{10,180})(?:[/?#]|$)/);if(m)return m[1];if(/^[A-Za-z0-9_-]{10,180}$/.test(s))return s;throw Error('ลิงก์ Google Sheets ไม่ถูกต้อง');}
  async function refreshDc(){if(active.startsWith('dc'))await load(true,true);}
  function sourceModal(){const body=make('div'),input=field(body,'ลิงก์ Google Sheets',make('input'));input.value=dcSettings?.sheetId?'https://docs.google.com/spreadsheets/d/'+dcSettings.sheetId+'/edit':'';
    body.append(make('p','muted','ใช้ไฟล์ SBR Discord ไฟล์เดียวสำหรับกำหนดการ A–M, Checkbox, ประวัติ และ Log · ต้องเป็นไฟล์ส่วนตัวของเจ้าของระบบ'));const d=dialog('Google Sheets — SBR Discord',body);body.append(actionBtn('บันทึกการเชื่อมต่อ',async()=>{await call('discordSetCalendarSource',sheetId(input.value));d.close();toast('บันทึกชีตแล้ว · ยังไม่เปิดโพสต์');await refreshDc();}));}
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
  const welcomeDayLabels={1:'จันทร์',2:'อังคาร',3:'พุธ',4:'พฤหัสบดี',5:'ศุกร์',6:'เสาร์',0:'อาทิตย์'},welcomeDayOrder=[1,2,3,4,5,6,0];
  function welcomeDaysSummary(days){const a=Array.isArray(days)?days:[1,2,3,4,5];return !a.length?'พัก Welcome':a.length===7?'ทุกวัน':a.length===5&&[1,2,3,4,5].every(x=>a.includes(x))?'จันทร์–ศุกร์':a.length===2&&a.includes(0)&&a.includes(6)?'เสาร์–อาทิตย์':welcomeDayOrder.filter(x=>a.includes(x)).map(x=>welcomeDayLabels[x]).join(' · ');}
  function welcomeDaysModal(){
    const body=make('div'),selected=new Set(Array.isArray(dcSettings?.welcomeDays)?dcSettings.welcomeDays:[1,2,3,4,5]),boxes=new Map();
    body.append(make('p','muted','เลือกวันส่งข้อความ Welcome ตามเวลาในแท็บ Welcome (เวลาไทย) · ไม่กระทบโพสต์กิจกรรมอื่น'));
    const presets=make('div','actions'),grid=make('div','community-welcome-days');
    function preset(days){for(const [day,box] of boxes)box.checked=days.includes(day);}
    for(const [title,days] of [['ทุกวัน',[0,1,2,3,4,5,6]],['วันทำงาน',[1,2,3,4,5]],['วันหยุดสุดสัปดาห์',[0,6]],['ไม่เลือกวัน',[]]])presets.append(btn(title,()=>preset(days)));
    body.append(presets,grid);
    for(const day of welcomeDayOrder){const label=make('label'),box=make('input');box.type='checkbox';box.checked=selected.has(day);boxes.set(day,box);label.append(box,make('span','',welcomeDayLabels[day]));grid.append(label);}
    body.append(make('p','muted','หากไม่เลือกวัน ระบบจะพักเฉพาะ Welcome · ยังต้องเปิด Checkbox ในชีต Welcome เพื่อส่ง · โพสต์ที่ส่งแล้วจะไม่ส่งซ้ำ'));
    const d=dialog('วันส่งข้อความ Welcome',body);
    body.append(actionBtn('บันทึก',async()=>{const days=[...boxes].filter(([,box])=>box.checked).map(([day])=>day);const r=await call('communityDiscordSetWelcomeDays',days);d.close();toast(r.postingPaused?'บันทึกแล้ว · ระบบโพสต์พักเพื่อให้ตรวจสอบ Scheduler':'บันทึกวันส่ง Welcome แล้ว');await refreshDc();}));
  }
  style.textContent+='.community-welcome-days{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:12px 0}.community-welcome-days label{display:flex;align-items:center;gap:8px;border:1px solid var(--line);border-radius:8px;padding:10px}.community-welcome-days input{width:auto;margin:0}';
  function memberSettingsModal(){
    const body=make('div'),admin=field(body,'Channel ID — admin-notify',make('input')),source=field(body,'Bot User ID — FS SkillPass Bot',make('input')),intro=field(body,'Channel ID — introduce-yourself',make('input')),note=make('p','muted','กดโหลดค่าที่บันทึกไว้ก่อนแก้ไข');
    for(const i of [admin,source,intro]){i.inputMode='numeric';i.placeholder='Discord ID';i.maxLength=22;i.disabled=true;}
    const d=dialog('ตั้งค่า Members',body);
    const fill=r=>{admin.value=r.historyChannel||'';source.value=r.sourceBot||'';intro.value=r.introChannel||'';};
    const save=actionBtn('บันทึก',async()=>{const v={historyChannel:admin.value.trim(),sourceBot:source.value.trim(),introChannel:intro.value.trim()};if(!Object.values(v).every(x=>/^\d{15,22}$/.test(x))||v.historyChannel===v.introChannel)throw Error('ระบุ ID ทั้งสามรายการให้ถูกต้อง');await call('communityDiscordSaveMemberSources',v);d.close();toast('บันทึกการตั้งค่า Members แล้ว');});
    save.disabled=true;const fetchSaved=actionBtn('โหลดการตั้งค่า',async()=>{save.disabled=true;for(const i of [admin,source,intro])i.disabled=true;fill(await call('communityDiscordMemberSources'));note.textContent='บันทึกแล้วจะตรวจสอบห้องและบอทจริงเมื่ออ่านประวัติ';for(const i of [admin,source,intro])i.disabled=false;save.disabled=false;});
    body.append(note,fetchSaved,save);
  }
  function renderMembers(data){
    const root=sections.dcMembers;root.replaceChildren();
    const overview=make('article','panel'),metrics=make('div','community-metrics'),last=data.last,config=data.sources||{};
    const link=(parent,text,url,gid)=>{if(!/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[A-Za-z0-9_-]+\/edit$/.test(url||''))return;const a=make('a','secondary',text);a.href=url+(gid?'#gid='+gid:'');a.target='_blank';a.rel='noopener noreferrer';parent.append(a);};
    overview.append(make('h2','','ภาพรวมสมาชิก'),metrics,make('p','muted',last?'อัปเดตล่าสุด '+date(last.at):'ยังไม่ได้ดึงข้อมูลสมาชิกจริง'),make('p','muted','Verified / ลูกค้า / ทีมงาน: รอการยืนยัน Role ไม่แสดงยอดประมาณการ'));
    for(const [label,n] of [['บัญชีทั้งหมด',last?.total],['สมาชิก (ไม่รวมบอท)',last?.humans],['บอท',last?.bots],['Pending',last?.pending]]){const card=make('div','metric');card.append(make('span','label',label),make('strong','',Number.isFinite(n)?String(n):'—'));metrics.append(card);}
    root.append(overview);
    const refresh=actionBtn('ดึงรายชื่อจาก Discord',async()=>{if(!await ask('ดึงรายชื่อสมาชิก','อ่านรายชื่อและ Role จาก Server เดิมลงชีตส่วนตัว ไม่เปลี่ยนข้อมูล Discord หรือ Community (Data) ยืนยันหรือไม่?'))return;const r=await call('communityDiscordRefreshMembers');toast('บันทึกรายชื่อ '+r.total+' บัญชีแล้ว');if(active==='dcMembers')await load(true,true);});
    const members=make('article','panel'),actions=make('div','actions');members.append(make('h2','','Members'),make('p','muted','รายชื่อปัจจุบันและ Role · เก็บข้อมูลจริงใน Google Sheets แยก'));actions.append(refresh);if(data.available){link(actions,'เปิดรายชื่อสมาชิก',data.url,100);link(actions,'เปิดรายการ Role',data.url,200);}members.append(actions);root.append(members);
    for(const [kind,title,desc,gid] of [['history','Member History','ประวัติออกจาก Server และหลักฐานการเชื่อมบัญชี',300],['intro','Introductions','ประวัติการส่งข้อความในห้องแนะนำตัว (ไม่นับเนื้อหาเป็นการยืนยัน)',400]]){
      const card=make('article','panel'),a=make('div','actions'),state=data.history?.[kind],configured=kind==='history'?!!(config.historyChannel&&config.sourceBot):!!config.introChannel;
      const label=state?.state==='CONTINUE'?'อ่านต่อ':state?.state==='COMPLETE'?'อัปเดตข้อความใหม่':'อ่านประวัติ';
      card.append(make('h2','',title),make('p','muted',desc),make('p','muted',state?((Number.isFinite(state.total)?'บันทึก '+state.total+' รายการ':'มีข้อมูลในชีต')+' · '+(state.state==='COMPLETE'?'อ่านครบตามขอบเขต':'ยังอ่านไม่ครบ')+' · '+date(state.at)):'ยังไม่มีข้อมูล'));
      const b=actionBtn(label,async()=>{if(!await ask('อ่านประวัติ Discord','อ่านเฉพาะห้องที่กำหนด บันทึกในชีตส่วนตัว ไม่ส่งข้อความหรือแก้ชีตหลัก ยืนยันหรือไม่?'))return;const r=await call('communityDiscordReadMemberHistory',kind,kind==='history'?config.historyChannel:config.introChannel,kind==='history'?config.sourceBot:'');toast((r.state==='COMPLETE'?'อ่านถึงจุดสิ้นสุดแล้ว':'อ่านบางส่วนแล้ว · กดอ่านต่อ')+' · เพิ่ม '+r.added+' รายการ');if(active==='dcMembers')await load(true,true);});
      b.disabled=!configured||!data.available;a.append(b);if(state)link(a,'เปิดข้อมูลในชีต',data.url,gid);
      if(!configured)a.append(btn('ตั้งค่าห้อง',()=>show('dcSettings')));card.append(a);root.append(card);
    }
    const footer=make('div','actions');footer.append(actionBtn('ตรวจสอบข้อมูลล่าสุด',async()=>load(true,true)));root.append(footer);
  }


  function webhookControls(card,s){
    const w=s.webhook;if(!w)return;
    const requested=w.requested??w.active;
    const requestedOf=x=>x.webhook?.requested??x.webhook?.active??false;
    const identity=x=>JSON.stringify([x.sheetId,x.historySheetId,x.guildId,...['WELCOME','GENERAL','ACTIVITY','AISNAP'].map(k=>x.channels?.[k])]);
    const fresh=()=>call('communityDiscordGetState','settings',true);
    const pending=p=>['ARMED','CALLBACK_ACCEPTED'].includes(p.state);
    const toggle=actionBtn(requested?'ปิด Webhook':'เปิด Webhook',async()=>{
      const current=await fresh();
      if(requestedOf(current)!==requested||current.enabled!==s.enabled||identity(current)!==identity(s)){await refreshDc();throw Error('สถานะเปลี่ยนแล้ว · กรุณากดอีกครั้ง');}
      if(requested){
        if(!await ask('ปิด Webhook','หยุดซิงก์กำหนดการเท่านั้น ไม่เปลี่ยนการโพสต์อัตโนมัติหรือ Email'))return;
        await call('communityDiscordWebhookStop');await refreshDc();toast('ปิด Webhook แล้ว');return;
      }
      let probe=await call('communityDiscordWebhookProbeStatus');
      const wasEnabled=current.enabled;
      const detail=!wasEnabled?'ระบบจะตรวจ Receiver และเมื่อผ่านจึงเปิดโพสต์อัตโนมัติพร้อม Webhook · อาจส่งรายการที่เพิ่งถึงเวลาไม่เกิน 5 นาที':!probe.ready?'ต้องพักโพสต์อัตโนมัติชั่วคราวเพื่อตรวจ Receiver แล้วเปิดกลับเมื่อผ่าน · หากไม่ผ่านจะคงสถานะพักไว้':'ผลตรวจยังใช้ได้ · เปิด Webhook เดิมโดยไม่พักโพสต์';
      if(!await ask('เปิด Webhook',detail+' · ยืนยันหรือไม่?'))return;
      const body=make('div'),status=make('p','community-note','ตรวจสอบสถานะล่าสุด'),note=make('p','muted','เปิดหน้านี้ไว้จนเสร็จ · ไม่เพิ่ม Trigger สำหรับการตรวจผล');
      body.append(status,note);const d=dialog('กำลังเปิด Webhook',body);
      let paused=false,enabledHere=false,starting=false;
      const same=async expectedEnabled=>{const a=await fresh();if(requestedOf(a)||identity(a)!==identity(current)||a.enabled!==expectedEnabled)throw Error('WEBHOOK_STATE_CHANGED');};
      try{
        await same(wasEnabled);
        if(!probe.ready){
          if(wasEnabled){status.textContent='พักโพสต์อัตโนมัติ';await call('communityDiscordSetEnabled',false,true);paused=true;}
          status.textContent='ตรวจการเชื่อมต่อ Receiver';
          if(!pending(probe)){try{probe=await call('communityDiscordWebhookPreflight');}catch(e){if(!String(e?.message||e).includes('WEBHOOK_PROBE_IN_PROGRESS'))throw e;probe=await call('communityDiscordWebhookProbeStatus');}}
          const deadline=Date.now()+305000;
          while(!probe.ready&&pending(probe)&&Date.now()<deadline){
            status.textContent=probe.state==='CALLBACK_ACCEPTED'?'ได้รับการตอบกลับแล้ว · กำลังตรวจ Receiver':'กำลังตรวจการเชื่อมต่อ';
            await new Promise(resolve=>setTimeout(resolve,3000));
            probe=await call('communityDiscordWebhookProbeStatus');
          }
          if(!probe.ready)throw Error('WEBHOOK_PREFLIGHT_'+(pending(probe)?'TIMEOUT':String(probe.state||'FAILED')));
          status.textContent='ตรวจ Receiver สำเร็จ';
        }
        const expected=wasEnabled&&!paused;
        await same(expected);
        if(!expected){status.textContent='เปิดโพสต์อัตโนมัติ';const r=await call('communityDiscordSetEnabled',true,true);if(!r.enabled)throw Error('WEBHOOK_POSTING_ENABLE_FAILED');enabledHere=true;}
        status.textContent='เปิด Webhook';
        starting=true;const r=await call('communityDiscordWebhookStart');if(!r.active)throw Error('WEBHOOK_START_NOT_CONFIRMED');
        d.close();await refreshDc();toast('เปิด Webhook แล้ว · ตรวจสถานะ Watch ในหน้านี้');
      }catch(e){
        // A failed preflight never resumes posting; on a partial start attempt, use existing stop/pause RPCs only.
        let cleanupFailed=false;
        if(starting){try{await call('communityDiscordWebhookStop');}catch(_){cleanupFailed=true;}}
        if(enabledHere){try{await call('communityDiscordSetEnabled',false,true);}catch(_){cleanupFailed=true;}}
        d.close();await refreshDc();
        throw Error(String(e?.message||e)+(cleanupFailed?' · ตรวจสถานะระบบก่อนใช้งาน':paused||enabledHere||!wasEnabled?' · โพสต์อัตโนมัติยังพักอยู่':''));
      }
    },requested?'danger':'');
    toggle.disabled=!requested&&(!s.configured||!s.sheetId||s.sheetId!==s.historySheetId||Object.keys(s.channels||{}).length!==4);
    const state=!requested?'ปิดอยู่':!w.active?'ตั้งค่าไม่ตรงกับชีตปัจจุบัน · ปิดแล้วตรวจใหม่':!s.enabled?'เปิดอยู่ · พักตามสถานะโพสต์':w.error?'ต้องตรวจสอบ · '+w.error:w.expiresAt&&w.expiresAt>Date.now()?'เปิดอยู่ · Watch ลงทะเบียนแล้ว':'เปิดอยู่ · รอลงทะเบียน Watch';
    row(card,'ซิงก์กำหนดการผ่าน Webhook',state+(w.lastSync?' · ซิงก์ล่าสุด '+date(w.lastSync):''),toggle,'script');
  }
  function renderDcSettings(){const body=sections.dcSettings;body.replaceChildren();const tabs=make('div','community-setting-tabs');for(const [key,label] of [['connection','การเชื่อมต่อ'],['posting','การโพสต์']])tabs.append(btn(label,()=>{dcGroup=key;renderDcSettings()},'secondary'+(key===dcGroup?' active':'')));const layout=make('div','community-settings-layout'),card=make('article','panel');layout.append(tabs,card);body.append(layout);card.append(make('h2','',dcGroup==='connection'?'การเชื่อมต่อ':'การโพสต์'));
    const s=dcSettings;if(!s){card.append(make('p','muted','ยังไม่ได้โหลดการตั้งค่า'));return;}
    if(dcGroup==='connection'){
      row(card,'Google Sheets — SBR Discord',s.sheetId&&s.sheetId===s.historySheetId?'เชื่อมไฟล์แล้ว · กำหนดการและประวัติ':'ยังไม่เชื่อมไฟล์ SBR Discord',btn('จัดการ',sourceModal),'sheets');
      row(card,'Discord Bot / ห้อง',s.configured?(s.botName||'Bot')+' · '+Object.keys(s.channels).length+'/4 ห้อง':'ยังไม่เชื่อมต่อ',btn('จัดการ',botModal),'discord');
      row(card,'Members — ตั้งค่าห้อง','admin-notify / introduce-yourself / FS SkillPass Bot',btn('จัดการ',memberSettingsModal),'discord');
      row(card,'ประวัติและ Log',s.sheetId&&s.sheetId===s.historySheetId?'จัดเก็บในไฟล์ SBR Discord เดียวกัน':'เชื่อมไฟล์ SBR Discord ก่อน',btn('ดูประวัติ',()=>show('dcHistory')),'sheets');
    }else{
      const activation=actionBtn(s.enabled?'ปิดโพสต์อัตโนมัติ':'เปิดโพสต์อัตโนมัติ',async()=>{
        const next=!s.enabled;
        if(!await ask(next?'เปิดโพสต์อัตโนมัติ':'หยุดโพสต์อัตโนมัติ',next?'ระบบจะตรวจสิทธิ์ Bot และปฏิทิน แล้วติดตั้ง Trigger สำหรับโพสต์ที่เปิดไว้ รวมถึงรายการที่เพิ่งถึงเวลาไม่เกิน 5 นาที ยืนยัน Server และห้องที่ตั้งค่าแล้ว?':'หยุดการโพสต์และถอดเฉพาะ Trigger Discord โดยรักษา Email และประวัติไว้?'))return;
        await call('communityDiscordSetEnabled',next,true);toast(next?'เปิดการโพสต์แล้ว':'หยุดการโพสต์แล้ว');await refreshDc();
      },s.enabled?'danger':'');
      activation.disabled=!s.enabled&&(!s.configured||!s.sheetId||s.sheetId!==s.historySheetId||Object.keys(s.channels).length!==4);
      row(card,'โพสต์อัตโนมัติ',s.enabled?'เปิดอยู่':'ปิดอยู่',activation);
      row(card,'Scheduler',s.trigger.ready?'มี Trigger · '+date(s.trigger.nextAt):'ยังไม่พร้อม',null,'script');
      webhookControls(card,s);
      if(s.schedulerError)card.append(make('p','community-note muted','ระบบต้องตรวจสอบ Trigger หรือข้อมูลปฏิทินก่อนเปิดอีกครั้ง'+(s.schedulerErrorCode?' · '+s.schedulerErrorCode:'')));
      row(card,'วันส่งข้อความ Welcome',welcomeDaysSummary(s.welcomeDays),btn('จัดการ',welcomeDaysModal));
      row(card,'โพล',s.poll.hours+' ชั่วโมง · '+(s.poll.multiselect?'หลายคำตอบ':'คำตอบเดียว'),btn('จัดการ',pollModal));
      row(card,'Reaction',(s.reaction?.hours||24)+' ชั่วโมงก่อนเก็บผล',btn('จัดการ',pollModal));
    }
  }

  style.textContent+= '.community-post-table table{min-width:475px;table-layout:auto}.community-post-table td,.community-post-table th{padding:10px 8px;vertical-align:middle}.community-post-table td:nth-child(2){min-width:140px;width:100%;white-space:normal;overflow-wrap:anywhere}.community-post-table th:nth-child(3),.community-post-table th:nth-child(4),.community-post-table th:nth-child(5),.community-post-time{white-space:nowrap}.community-post-table .community-post-toggle,.community-post-table .community-post-actions{text-align:center}.community-post-toggle input{margin:0;vertical-align:middle}.community-post-topic b{display:block;font-weight:600;font-size:13px;line-height:1.5}.community-post-topic small,.community-post-time small,.community-post-issue{display:block;font-size:11px;line-height:1.4;margin-top:3px}.community-post-state{font-size:12px;white-space:nowrap}.community-post-state.sent{color:var(--green)}.community-post-issue{color:var(--muted);white-space:normal;max-width:140px}.community-post-more{min-width:40px;min-height:36px;padding:4px 10px;font-size:22px;line-height:1}.community-post-summary{padding:12px 14px;border:1px solid var(--line);border-radius:9px;margin:0 0 12px;line-height:1.5}.community-post-summary span{display:block;margin-top:3px}.community-post-actionlist{display:grid;gap:7px;margin:8px 0 12px}.community-post-actionlist button,.community-post-link{display:block;text-align:left;width:100%;box-sizing:border-box;min-height:40px;padding:10px 12px;line-height:1.4;border-radius:7px}.community-post-link{border:1px solid var(--line);color:var(--ink);text-decoration:none}.community-post-details{border-top:1px solid var(--line);padding:10px 0}.community-post-details>summary{cursor:pointer;font-weight:600;padding:3px 0}.community-post-detailbody{padding:8px 0 0}.community-post-detailbody p{margin:4px 0 8px}.community-post-danger{color:#b42318!important}.community-post-menu textarea{resize:vertical;box-sizing:border-box}.community-post-menu .community-field{margin:7px 0}.community-post-menu .community-post-actionlist:last-child{margin-bottom:0}@media(max-width:600px){.community-post-table table{min-width:435px}.community-post-table td,.community-post-table th{padding:8px 5px}.community-post-table td:nth-child(2){min-width:115px}.community-post-more{min-width:34px}.community-post-state{font-size:11px}}';
  function table(parent,head){const scroll=make('div','community-table'),t=make('table'),h=make('thead'),r=make('tr'),b=make('tbody');for(const x of head)r.append(make('th','',x));h.append(r);t.append(h,b);scroll.append(t);parent.append(scroll);return b;}
  let postFilter={q:'',room:'',state:''};
  function renderCalendar(view,data){
    const body=sections[view],card=make('article','panel');body.replaceChildren(card);
    const head=make('div','panelhead'),text=make('div');text.append(make('h2','',view==='dcCalendar'?new Date().toLocaleDateString('th-TH-u-ca-gregory',{timeZone:'Asia/Bangkok',month:'long',year:'numeric'}):'รายการโพสต์'),make('span','muted',data.connected?data.tab:'ยังไม่ได้เชื่อมปฏิทิน'));
    head.append(text);if(view==='dcPosts')head.append(actionBtn('ตรวจสอบรายการ',async()=>{await call('discordRefreshSchedule');await load(true)},'secondary'));card.append(head);
    if(data.errors?.length)card.append(make('p','community-note','มี '+data.errors.length+' แถวที่ข้อมูลไม่พร้อม · ตรวจสอบ A–M หรือ Welcome A–I ในไฟล์ SBR Discord'));
    const items=data.items||[];
    if(view==='dcCalendar'){renderMonth(card,items);return;}
    const filters=make('div','community-post-filters'),q=field(filters,'ค้นหา',make('input')),room=field(filters,'ห้อง',make('select')),status=field(filters,'สถานะ',make('select'));
    q.placeholder='ชื่อโพสต์';q.value=postFilter.q;room.append(new Option('ทุกห้อง',''),...Object.entries(roleNames).map(([k,v])=>new Option(v,k)));room.value=postFilter.room;status.append(new Option('ทั้งหมด',''),...Object.entries(states).map(([k,v])=>new Option(v,k)));status.value=postFilter.state;
    const list=make('div'),count=make('p','muted');
    function apply(){postFilter={q:q.value,room:room.value,state:status.value};const found=items.filter(i=>(!postFilter.q||i.title.toLocaleLowerCase().includes(postFilter.q.toLocaleLowerCase()))&&(!postFilter.room||i.channel===postFilter.room)&&(!postFilter.state||i.state===postFilter.state));list.replaceChildren();renderPostRows(list,found,'dcPosts');count.textContent=found.length+' รายการ';}
    q.oninput=room.onchange=status.onchange=apply;filters.append(btn('ล้างตัวกรอง',()=>{q.value=room.value=status.value='';apply();}));card.append(filters,list,count);apply();
  }
  function renderMonth(body,items){
    const current=new Date(Date.now()+7*3600000),year=current.getUTCFullYear(),month=current.getUTCMonth(),offset=(new Date(Date.UTC(year,month,1)).getUTCDay()+6)%7,days=new Date(Date.UTC(year,month+1,0)).getUTCDate();
    const grid=make('div','community-calendar-grid');for(const day of ['จ.','อ.','พ.','พฤ.','ศ.','ส.','อา.'])grid.append(make('div','community-weekday',day));
    for(let i=0;i<Math.ceil((offset+days)/7)*7;i++){const day=i-offset+1,outside=day<1||day>days,cell=make('div','community-day'+(outside?' other':i%7>4?' weekend':''));cell.append(make('b','',outside?'':String(day)));
      if(!outside)for(const item of items){const v=new Date(item.when+7*3600000);if(v.getUTCFullYear()!==year||v.getUTCMonth()!==month||v.getUTCDate()!==day)continue;
        const time=String(v.getUTCHours()).padStart(2,'0')+':'+String(v.getUTCMinutes()).padStart(2,'0');const label=time+' · '+(roleNames[item.channel]||item.channel)+' — '+item.title;const ev=btn(label,()=>{const content=make('div');renderPostRows(content,[item],'dcCalendar');dialog(item.title,content);},'community-event'+(item.state==='SENT'?' sent':''));ev.title=item.title;ev.setAttribute('aria-label',item.title);cell.append(ev);
      }grid.append(cell);
    }body.append(grid);
  }
  async function recoveryModal(i){
    const p=await call('communityDiscordRecoveryPreview',i.key,i.when);
    if(!p.token)throw Error(p.state==='BUSY'?'ระบบกำลังทำงาน ลองใหม่อีกครั้ง':'ยังไม่สามารถกู้โพสต์ได้');
    const body=make('div'),label=p.mode==='RESUME'?'ดำเนินการต่อ':'ส่งโพสต์นี้ใหม่';
    body.append(make('p','muted','ห้อง '+(roleNames[p.channel]||p.channel)+' · Server '+p.guildId+' · Channel '+p.channelId),make('p','muted','กำหนดเดิม '+date(p.when)+' · ส่งเมื่อยืนยันเท่านั้น · ไม่เปิด Scheduler อัตโนมัติ'));
    if(p.mode==='RESUME')body.append(make('p','community-note','คงข้อความเดิมไว้ · Reaction ที่สำเร็จ '+p.done.length+' ตัว · ทำต่อเฉพาะส่วนที่ยังขาด'));
    const preview=make('pre','',p.content);preview.style.whiteSpace='pre-wrap';preview.style.overflowWrap='anywhere';body.append(preview);
    if(p.imageId){if(/^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(p.imagePreview||'')){const image=make('img');image.src=p.imagePreview;image.alt='รูปโพสต์';image.style.maxWidth='100%';image.style.maxHeight='320px';body.append(image);}const link=make('a','','เปิดรูปต้นฉบับ');link.href='https://drive.google.com/file/d/'+encodeURIComponent(p.imageId)+'/view';link.target='_blank';link.rel='noopener noreferrer';body.append(link);}
    if(p.poll){body.append(make('h3','','Poll: '+p.poll.question.text));for(const answer of p.poll.answers||[])body.append(make('p','',answer.poll_media?.text||''));}
    if(p.mentions?.length)body.append(make('p','muted','แท็กสมาชิก '+p.mentions.length+' คน: '+p.mentions.map(m=>'@'+m.username).join(', ')));
    if(p.reactions?.length)body.append(make('p','muted','Reaction: '+p.reactions.join(' ')));
    const modal=dialog(label+' — '+i.title,body);
    body.append(actionBtn('ยืนยัน'+label,async()=>{const r=await call('communityDiscordRecoveryConfirm',i.key,i.when,p.token,true);modal.close();toast(r.state==='SENT'?'ดำเนินการสำเร็จ':'สถานะ '+(states[r.state]||r.state)+(r.reason?' · '+r.reason:''));await refreshDc();}));
  }
  async function managePost(i){
    const p=await call('communityDiscordManagePreview',i.key,'INSPECT',{});
    if(!p||p.state==='BUSY')throw Error('ระบบกำลังทำงาน กรุณาลองใหม่');
    const body=make('div'),status=p.pending?'มีการจัดการที่ยังยืนยันผลไม่ได้ ต้องตรวจสอบก่อน':p.state==='DELETED'?'ไม่พบโพสต์เดิมใน Discord':'พบโพสต์เดิมใน Discord';
    body.classList.add('community-post-menu');body.append(make('p','community-post-summary',status));
    if(!p.paused)body.append(make('p','community-note','ปิดโพสต์อัตโนมัติชั่วคราวก่อนแก้ไขหรือส่งใหม่ แล้วเปิดกลับเมื่อเสร็จ'));
    if(p.pollLocked||p.resultLocked)body.append(make('p','community-note','รักษาโพลและผลกิจกรรมเดิม: ไม่อนุญาตให้ลบ ส่งใหม่ หรือแก้ชุด Reaction ที่เก็บผลอยู่'));
    const input=make('textarea');input.value=p.live?.content||'';input.rows=8;input.style.width='100%';input.maxLength=2000;
    const emoji=make('input');emoji.placeholder='เช่น 🎯';
    const sections={};
    const groups=[['เนื้อหา',['EDIT_TEXT','EDIT_FROM_DOC']],['รูปภาพ',['REPLACE_IMAGE']],['Reaction',['ADD_REACTION','REMOVE_REACTION']],['ส่งใหม่',['REPOST']],['ลบโพสต์',['DELETE']]];
    if(p.paused)for(const [title,actions] of groups){const allowed=actions.filter(a=>p.available?.includes(a));if(!allowed.length)continue;const block=make('details','community-post-details');block.append(make('summary','',title));const inner=make('div','community-post-detailbody');block.append(inner);body.append(block);if(title==='เนื้อหา'){block.open=true;if(allowed.includes('EDIT_TEXT'))field(inner,'ข้อความปัจจุบัน / แก้เฉพาะใน Discord',input);}if(title==='Reaction'){field(inner,'Reaction ของบอท',emoji);inner.append(make('p','muted','Reaction ของบอท: '+(p.live?.ownReactions||[]).join(' ')));}const controls=make('div','community-post-actionlist');inner.append(controls);for(const a of allowed)sections[a]=controls;}
    const modal=dialog('จัดการโพสต์ — '+i.title,body);
    const labels={EDIT_TEXT:'บันทึกข้อความที่แก้',EDIT_FROM_DOC:'อัปเดตข้อความจาก Doc',REPLACE_IMAGE:'เปลี่ยนรูปจากชีต',ADD_REACTION:'เพิ่ม Reaction',REMOVE_REACTION:'ลบ Reaction ของบอท',DELETE:'ลบโพสต์',REPOST:'ส่งใหม่แทนโพสต์ที่ถูกลบ'};
    if(p.paused)for(const action of p.available||[]){
      if(!sections[action])continue;
      const control=actionBtn(labels[action],async()=>{
        const data=action==='EDIT_TEXT'?{content:input.value}:['ADD_REACTION','REMOVE_REACTION'].includes(action)?{emoji:emoji.value.trim()}:{};
        const v=await call('communityDiscordManagePreview',i.key,action,data);
        if(!v?.token)throw Error('ยังไม่สามารถยืนยันรายการได้');
        modal.close();
        const detail=make('div');
        detail.append(make('p','community-note',action==='DELETE'?'การลบไม่สามารถกู้ข้อความและ Reaction เดิมได้':action==='REPOST'?'ข้อความใหม่จะมี Message ID ใหม่ และไม่แท็กซ้ำอัตโนมัติ':'แก้ข้อความเดิมโดยไม่สร้างโพสต์ซ้ำ'));
        const text=make('pre','',v.content||'');text.style.whiteSpace='pre-wrap';text.style.overflowWrap='anywhere';detail.append(text);
        if(v.mentions?.length)detail.append(make('p','muted','สมาชิกที่อ้างถึง (ไม่แจ้งเตือนซ้ำ): '+v.mentions.map(m=>'@'+m.username).join(', ')));
        if(v.emoji)detail.append(make('p','','Reaction: '+v.emoji));
        if(['REPLACE_IMAGE','REPOST'].includes(action)&&v.imageId){
          if(/^data:image\/(?:png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/.test(v.imagePreview||'')){const img=make('img');img.src=v.imagePreview;img.alt='ภาพที่ยืนยัน';img.style.maxWidth='100%';detail.append(img);}
          const link=make('a','','เปิดรูปต้นฉบับ');link.href='https://drive.google.com/file/d/'+encodeURIComponent(v.imageId)+'/view';link.target='_blank';link.rel='noopener noreferrer';detail.append(link);
        }
        const confirm=dialog('ยืนยัน — '+labels[action],detail);
        detail.append(actionBtn('ยืนยัน'+labels[action],async()=>{
          const out=await call('communityDiscordManageConfirm',i.key,action,data,v.token,true);
          if(out?.state!=='APPLIED')throw Error('ยังยืนยันผลไม่ได้ ห้ามส่งซ้ำ');
          confirm.close();toast('จัดการโพสต์สำเร็จ');await refreshDc();
        }));
      },action==='DELETE'?'secondary community-post-danger':'secondary');sections[action].append(control);
    }
    const history=make('details','community-post-details');history.append(make('summary','','ประวัติและข้อมูลโพสต์'));const historyBody=make('div','community-post-detailbody');historyBody.append(make('p','muted','Message ID '+p.messageId));history.append(historyBody);body.append(history);
    if(p.history?.length){
      for(const h of p.history.slice().reverse()){
        const row=make('details');row.append(make('summary','',date(h.at)+' · '+(labels[h.action]||h.action)+' · '+h.outcome));
        const pre=make('pre','',JSON.stringify({ก่อน:h.before,หลัง:h.after,ข้อความเดิม:h.previousMessageId,ข้อความใหม่:h.newMessageId},null,2));pre.style.whiteSpace='pre-wrap';pre.style.overflowWrap='anywhere';row.append(pre);historyBody.append(row);
      }
    }
  }
  async function showActivityResult(i){const r=await call('communityDiscordReadActivityResult',i.key);const body=make('div');if(r.status==='WAITING')body.append(make('p','muted','ยังไม่ถึงเวลาสรุปผล หรือโพลยังนับไม่เสร็จ'));else if(r.status==='NOT_APPLICABLE')body.append(make('p','muted','โพสต์นี้ไม่มีตัวเลือกโหวต'));else if(r.status==='READY'){body.append(make('h2','',String(r.participants)+' คน'),make('p','muted','Reaction '+r.reactionParticipants+' · Poll '+r.pollParticipants+' · ซ้ำ '+r.overlap),make('p','muted','ช่องเป้าหมาย '+r.tab+'!'+r.target.joiner),make('p','muted',r.source==='STORED'?'ใช้ผลที่เก็บไว้ ณ '+date(r.observedAt)+' · ไม่เรียก Discord ซ้ำ':'อ่านผลจาก Discord ล่าสุด'));const b=table(body,['ตัวเลือก','Reaction','Poll']);for(const x of r.reactions){const tr=make('tr'),a=r.answers.find(y=>y.emoji.replace(/\uFE0F/g,'')===x.emoji.replace(/\uFE0F/g,''));for(const v of [x.emoji+(a?' '+a.text:''),String(x.count),a?String(a.count):'—'])tr.append(make('td','',v));b.append(tr);}}else throw Error('ยังอ่านผลไม่ได้');if(r.status==='READY'&&r.target.kind==='SBR_TABLE'){body.append(make('p','muted','ผลอัตโนมัติจะจัดเก็บในช่องผลกิจกรรม '+r.target.joiner+' ของไฟล์ SBR Discord เมื่อเก็บผลครบ'));}else if(r.status==='READY'&&!r.target.joinerOccupied){const qa=field(body,'ลิงก์ชีตสำเนาที่เชื่อมอยู่ (QA เท่านั้น)',make('input'));qa.placeholder='https://docs.google.com/spreadsheets/d/...';const msg=make('p','muted','ต้องหยุดการโพสต์ก่อนบันทึก · เขียนเฉพาะผู้ร่วมเล่น · ไม่เขียน Verified หรือสูตร');body.append(msg);const save=actionBtn('ยืนยันบันทึกลงชีตสำเนา',async()=>{const id=sheetId(qa.value),expected={participants:r.participants,when:r.when,sheetId:r.sheetId,tab:r.tab,joiner:r.target.joiner,verified:r.target.verified,percent:r.target.percent,snapshotId:r.snapshotId||null};const out=await call('communityDiscordSaveActivityQa',i.key,id,expected,true);if(out.status!=='SAVED')throw Error('ยังยืนยันการบันทึกไม่ได้');save.remove();qa.disabled=true;msg.textContent='บันทึกและตรวจสอบแล้ว '+out.tab+'!'+out.cell+' = '+out.participants;toast('บันทึกยอดผู้ร่วมเล่นแล้ว');await refreshDc();});body.append(save);}else if(r.status==='READY')body.append(make('p','muted','ช่องผู้ร่วมเล่นมีข้อมูลเดิมแล้ว · ไม่เขียนทับ'));dialog('ผลกิจกรรม — '+i.title,body);}

  const postFormat=i=>({1:'ข้อความ + รูป',2:'ข้อความ + รูป + โพล',3:'ข้อความ'})[i.format]||'—';
  const postIssue=i=>i.managementState==='DELETED'?'โพสต์ถูกลบแล้ว':i.managementState==='UNCERTAIN'?'รอตรวจสอบการจัดการ':i.sourceError?({MISSING_IMAGE_LINK:'ยังไม่มีลิงก์รูป',INVALID_IMAGE_LINK:'ลิงก์รูปไม่ถูกต้อง',CHECKBOX_REQUIRED:'ยังไม่ได้ตั้ง Checkbox',MULTIPLE_FILE_LINKS:'มีลิงก์มากกว่าหนึ่งไฟล์'}[i.sourceError]||'ข้อมูลไม่พร้อม'):i.reason?'ต้องตรวจสอบรายละเอียด':null;
  const validMessage=i=>typeof i.messageUrl==='string'&&/^https:\/\/discord\.com\/channels\/\d+\/\d+\/\d+$/.test(i.messageUrl);
  const resultAvailable=i=>i.channel==='ACTIVITY'&&i.state==='SENT'&&i.resultTarget?.status==='READY';
  function postLink(label,url){const link=make('a','community-post-link',label);link.href=url;link.target='_blank';link.rel='noopener noreferrer';return link;}
  function postStatus(cell,i){
    cell.replaceChildren(make('span','community-post-state'+(i.state==='SENT'?' sent':''),states[i.state]||'ต้องตรวจสอบ'));
    const issue=postIssue(i);if(issue)cell.append(make('small','community-post-issue',issue));
  }
  function postActions(i){
    const body=make('div','community-post-menu');
    const summary=make('div','community-post-summary');
    summary.append(make('b','',states[i.state]||'ต้องตรวจสอบ'),make('span','muted',date(i.when)+' · '+(roleNames[i.channel]||i.channel)+' · '+postFormat(i)));
    body.append(summary);
    const list=make('div','community-post-actionlist');body.append(list);
    const modal=dialog(i.title,body);
    const open=(label,fn)=>list.append(actionBtn(label,async()=>{modal.close();await fn();},'secondary'));
    if(i.state==='SENT'&&validMessage(i))open('แก้ไข / จัดการโพสต์',()=>managePost(i));
    if(validMessage(i))list.append(postLink('เปิดโพสต์ใน Discord',i.messageUrl));
    if(i.recovery)open(i.recovery==='RESUME'?'ดำเนินการต่อ':i.recovery==='MISSED'?'ส่งรายการที่เลยเวลา':'ลองส่งใหม่',()=>recoveryModal(i));
    if(resultAvailable(i))open(i.resultJob?.state==='READY'?'ดูผลกิจกรรม':'อ่านผลกิจกรรม',()=>showActivityResult(i));
    if(i.sheetId)list.append(postLink(i.state==='PENDING'?'แก้กำหนดการในชีต':'เปิดชีตบอท','https://docs.google.com/spreadsheets/d/'+encodeURIComponent(i.sheetId)+'/edit'));
    if(!list.children.length)list.append(make('p','muted','ไม่มีคำสั่งเพิ่มเติม'));
    const details=make('details','community-post-details');details.append(make('summary','','รายละเอียด'));
    const info=make('div','community-post-detailbody');
    if(i.recurring)info.append(make('p','muted','Welcome · ใช้ Checkbox เดียวกันและวันส่งจาก Settings'));
    if(i.sourceError)info.append(make('p','muted','ข้อมูลไม่พร้อม: '+(postIssue(i)||i.sourceError)+' ('+i.sourceError+')'));
    if(i.reason)info.append(make('p','muted','เหตุผล: '+i.reason));
    if(i.managementState)info.append(make('p','muted',postIssue(i)));
    if(i.resultTarget){const t=i.resultTarget;info.append(make('p','muted',t.status==='READY'?'ช่องผล: '+t.joiner+(t.kind==='SBR_TABLE'?'':' / '+t.verified+' / '+t.percent)+(t.joinerOccupied?' · มีผลเดิม':''):'ช่องผล: ต้องตรวจสอบ'));}
    if(i.resultJob){const j=i.resultJob;info.append(make('p','muted',j.state==='READY'?'ผลที่เก็บอัตโนมัติ: '+j.participants+' คน · '+date(j.observedAt):j.state==='REVIEW'?'ผลกิจกรรม: ต้องตรวจสอบ':'กำหนดเก็บผล: '+date(j.nextAt)));}
    if(!info.children.length)info.append(make('p','muted','ไม่มีรายละเอียดเพิ่มเติม'));
    details.append(info);body.append(details);
  }
  function renderPostRows(body,items,view){
    const b=table(body,['วันที่ / เวลา','โพสต์','เปิดใช้งาน','สถานะ','จัดการ']);
    b.closest('.community-table').classList.add('community-post-table');
    if(!items.length){const tr=make('tr'),td=make('td','empty','ไม่มีรายการ');td.colSpan=5;tr.append(td);b.append(tr);}
    for(const i of items){
      const tr=make('tr'),topic=make('td','community-post-topic'),toggleCell=make('td','community-post-toggle'),toggle=make('input'),statusCell=make('td','community-post-status'),actions=make('td','community-post-actions'),time=make('td','community-post-time');
      const when=new Date(i.when);time.append(make('span','',Number.isFinite(i.when)?when.toLocaleDateString('th-TH',{timeZone:'Asia/Bangkok',day:'numeric',month:'short'}):'—'),make('small','muted',Number.isFinite(i.when)?when.toLocaleTimeString('th-TH',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}):''));
      topic.append(make('b','',i.title),make('small','muted',(roleNames[i.channel]||i.channel)+' · '+postFormat(i)));
      toggle.type='checkbox';toggle.checked=i.enabled;toggle.disabled=i.locked;toggle.setAttribute('aria-label','เปิดโพสต์ '+i.title);
      toggle.onchange=()=>{const next=toggle.checked;toggle.checked=i.enabled;run(toggle,async()=>{const r=await call('discordSetPostEnabled',i.key,next);i.enabled=r.enabled;toggle.checked=i.enabled;if(r.state){i.state=r.state;postStatus(statusCell,i);}if(r.postingPaused)err('บันทึกแล้ว แต่หยุดการโพสต์ชั่วคราวเพื่อตรวจ Trigger');else toast('บันทึกแล้ว');if(i.recurring)await load(true);});};
      toggleCell.append(toggle);postStatus(statusCell,i);
      const manage=btn('⋯',()=>postActions(i),'secondary community-post-more');manage.setAttribute('aria-label','จัดการโพสต์ '+i.title);manage.title='จัดการโพสต์';actions.append(manage);
      tr.append(time,topic,toggleCell,statusCell,actions);b.append(tr);
    }
  }
  function renderHistory(data){const root=sections.dcHistory,body=make('article','panel');root.replaceChildren(body);body.append(make('h2','','ประวัติการทำงาน'),make('p','muted',`แสดง ${data.items.length} จาก ${data.total} หลักฐาน`));const b=table(body,['เวลา','สถานะ','Message ID','Poll ID','ผลกิจกรรม']);for(const i of data.items){const tr=make('tr');for(const v of [date(i.updatedAt),states[i.state]||'ต้องตรวจสอบ',i.messageId||'—',i.pollId||'—',i.resultJob?.state==='READY'?String(i.resultJob.participants)+' คน':i.resultJob?.state||'—'])tr.append(make('td','',v));b.append(tr);}}
  async function loadCommunity(force=false,quiet=false){
    const view=active,seq=++dcSeq;
    if(!view.startsWith('dc')){
      const task=loadEmailView(force,quiet);
      if(view==='dashboard')quietCall('communityDiscordGetState','dashboard',force===true).then(data=>{if(seq===dcSeq&&active===view)renderSummary(data)}).catch(()=>{if(seq===dcSeq&&active===view)renderSummary({plan:{configured:true,unavailable:true}})});
      return task;
    }
    const panel=$(view);panel.setAttribute('aria-busy','true');if(!quiet)clearStatus();
    try{const read=quiet?quietCall:call;const data=view==='dcMembers'?await read('communityDiscordMembersPage'):await read('communityDiscordGetState',view==='dcSettings'?'settings':view==='dcHistory'?'history':'calendar',force===true);if(seq!==dcSeq||active!==view)return;
      if(view==='dcMembers')renderMembers(data);else if(view==='dcSettings'){dcSettings=data;renderDcSettings();}else if(view==='dcHistory')renderHistory(data);else renderCalendar(view,data);
    }catch(e){if(seq===dcSeq&&active===view){sections[view].replaceChildren(make('p','muted','โหลดข้อมูลไม่สำเร็จ'));err(e);}}finally{if(seq===dcSeq||active!==view)panel.removeAttribute('aria-busy');}
  };
  function showCommunity(k){
    if(!roots[k]||!$(k))return;
    clearTimeout(searchTimer);token++;active=k;document.querySelectorAll('.page').forEach(p=>p.hidden=p.id!==k);$('title').textContent=roots[k];
    if(k==='settings')showEmailSetting(setting,false);nav();load();document.querySelector('.content').scrollTop=0;
  }
  const settingNav=$('settingNav'),connection=$('emailConnection'),emailStatus={},emailDialogs={};
  for(const [id,title,iconName] of [['account','Gmail API','gmail'],['sheets','Google Sheets','sheets'],['trigger','Apps Script Trigger','script'],['system','ตั้งค่าขั้นสูง',null]]){
    const d=$('emailDialog-'+id);emailDialogs[id]=d;
    d.querySelector('[data-email-close]').onclick=()=>{if(!working)d.close()};
    d.addEventListener('cancel',e=>{if(working)e.preventDefault()});
    d.addEventListener('close',()=>{emailDialog=null;if(active==='settings')showEmailSetting('trigger',true)});
    const r=make('div','community-row'),main=make('div','community-service'),t=make('div');if(iconName)main.append(logo(iconName));const status=make('span','muted','—');t.append(make('b','',title),status);main.append(t);emailStatus[id]=status;
    r.append(main,btn('จัดการ',()=>{emailDialog=id;setting=id;d.showModal();load(true)}));$('emailConnectionRows').append(r);
  }
  const triggerRepair=btn('ตรวจและรักษา Trigger เดิม',()=>action(async()=>{if(!await ask('ตรวจและรักษา Trigger เดิม','เก็บ Trigger ที่ถูกต้องไว้ หากต้องซ่อม จะพักการส่งเฉพาะไฟล์ที่ได้รับผลกระทบ'))return;const r=await call('managerReconcileEmailTriggers');refreshAfterWrite();toast(r.workbooks.some(w=>w.state==='REVIEW_REQUIRED')?'บางรายการต้องตรวจสอบ':'ตรวจ Trigger แล้ว');}));
  $('trigger').append(triggerRepair);
  const connBtn=btn('การเชื่อมต่อ',()=>{emailGroup='connection';showSetting('trigger')});
  const sendBtn=btn('การส่งอีเมล',()=>{emailGroup='sending';showSetting('automation')});settingNav.append(connBtn,sendBtn);
  function renderEmailStatus(){const r=readiness||{};emailStatus.account.textContent=r.senderReady?'ยืนยันแล้ว':'ยังไม่ยืนยัน';emailStatus.sheets.textContent=configs.length?new Set(configs.map(c=>c.id)).size+' ไฟล์ · '+configs.length+' แท็บ':'ยังไม่ได้เชื่อมต่อ';emailStatus.trigger.textContent=Array.isArray(r.tabs)?(r.tabs.length&&r.tabs.every(t=>t.triggerReady)?'พร้อม':'ยังไม่พร้อม'):'เปิดจัดการเพื่อตรวจสอบ';emailStatus.system.textContent='Backup / Migration';}
  function showEmailSetting(k,reload=true){
    if(emailDialog){setting=k;if(reload)load();return;}
    emailGroup=k==='automation'?'sending':'connection';const isSending=emailGroup==='sending';
    connection.hidden=isSending;$('automation').hidden=!isSending;connBtn.classList.toggle('active',!isSending);sendBtn.classList.toggle('active',isSending);setting=isSending?'automation':'trigger';
    if(reload)load();
  }
  renderSummary(null,true);
  return {show:showCommunity,load:loadCommunity,showEmailSetting,renderEmailStatus};
}
const communityUi=installCommunityUiV9_();
function load(force=false,quiet=false){return communityUi.load(force,quiet)}
