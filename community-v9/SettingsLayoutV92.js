/* V9.2: unify Discord with Email settings, preserving existing offline handlers. */
function installSettingsLayoutV92(){
  const by=id=>document.getElementById(id);
  const connection=document.createElement('article');
  connection.id='discordConnection';connection.className='panel settingpage';connection.hidden=true;
  connection.innerHTML='<h2>การเชื่อมต่อ</h2>';
  by('source').before(connection);
  const serviceIcons=by('mailConnection').querySelectorAll('.service-symbol');
  function row(parent,label,status,buttonText,action,logo){
    const r=document.createElement('div');r.className='sectionrow mail-service';
    const main=document.createElement('div');main.className='service-main';
    if(logo){const box=document.createElement('span');box.className='service-symbol';box.append(logo);main.append(box);}
    const text=document.createElement('div'),b=document.createElement('b'),s=document.createElement('span');
    b.textContent=label;s.className='muted';s.textContent=status;text.append(b,s);main.append(text);
    const btn=document.createElement('button');btn.type='button';btn.className='secondary';btn.textContent=buttonText;btn.onclick=action;
    r.append(main,btn);parent.append(r);return s;
  }
  function modal(articleId,title,saveSelector,onOpen,canClose=()=>true){
    const article=by(articleId),save=article.querySelector(saveSelector),dialog=document.createElement('dialog');
    dialog.id='dcModal_'+articleId;
    dialog.innerHTML='<div class="dialoghead"><h2></h2><button type="button" class="secondary" aria-label="ปิด">×</button></div><div class="dialogbody"></div><div class="dialogfoot"><button type="button" class="secondary">ยกเลิก</button></div>';
    dialog.querySelector('h2').textContent=title;article.querySelector('h2').remove();
    const body=dialog.querySelector('.dialogbody'),foot=dialog.querySelector('.dialogfoot');
    save.remove();while(article.firstChild)body.append(article.firstChild);article.remove();foot.append(save);
    dialog.querySelectorAll('.dialoghead button,.dialogfoot button.secondary').forEach(b=>b.onclick=()=>dialog.close());
    const old=save.onclick;save.onclick=()=>{if(!canClose()){old?.call(save);return;}old?.call(save);dialog.close();refresh();};
    document.body.append(dialog);return ()=>{onOpen?.();dialog.showModal();};
  }
  const openSource=modal('source','Google Sheets','[data-save="source"]',()=>{by('sheetUrl').value=state.sheetUrl;});
  const openBot=modal('discord','Discord Bot / ห้อง','[data-save="discord"]',loadSettings,()=>{const ids=rooms.map((_,i)=>by('room'+i).value.trim());return !!by('guild').value.trim()&&ids.every(Boolean)&&new Set(ids).size===ids.length;});
  const openPoll=modal('pollSettings','โพล','#savePoll',()=>{by('pollDuration').value=String(state.pollDefaults.duration);by('pollMulti').checked=state.pollDefaults.multiple;});
  const tokenRow=Array.from(by('dcModal_discord').querySelectorAll('.sectionrow')).find(x=>x.textContent.includes('Bot Token'));
  if(tokenRow){const hint=document.createElement('span');hint.className='muted';hint.textContent='เชื่อมต่อผ่านเว็บแอปจริงเท่านั้น';tokenRow.firstElementChild.append(hint);}
  const sheetLogo=serviceIcons[1].querySelector('img,svg').cloneNode(true);
  const discordLogo=document.createElement('span');discordLogo.innerHTML=icon('discordLogo');
  const sourceStatus=row(connection,'Google Sheets','ยังไม่เชื่อมต่อ','จัดการ',openSource,sheetLogo);
  row(connection,'Discord Bot / ห้อง','ยังไม่เชื่อมต่อ','จัดการ',openBot,discordLogo);
  const pollStatus=row(by('automation'),'โพล','1 วัน · เลือกคำตอบเดียว','จัดการ',openPoll);
  function refresh(){sourceStatus.textContent=state.sheetUrl?'บันทึกลิงก์ในต้นแบบ · ยังไม่เชื่อมต่อ':'ยังไม่เชื่อมต่อ';const p=state.pollDefaults;pollStatus.textContent=(p.duration%24===0?p.duration/24+' วัน':p.duration+' ชั่วโมง')+' · '+(p.multiple?'เลือกหลายคำตอบ':'เลือกคำตอบเดียว');}
  modules.discord.settings=['discordConnection','automation'];moduleSettings.discordConnection='การเชื่อมต่อ';lastSetting.discord='discordConnection';refresh();
}
installSettingsLayoutV92();
