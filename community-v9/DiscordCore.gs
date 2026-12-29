/** Discord candidate pure core; not wired to production. No API calls or triggers. */
function CommunityDiscordCore() {
  'use strict';
  const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const tz=7*3600000, pad=n=>String(n).padStart(2,'0');
  function monthAt(ms){const d=new Date(ms+tz);return {year:d.getUTCFullYear(),month:d.getUTCMonth()+1,day:d.getUTCDate()};}
  function findTab(names,ms){const d=monthAt(ms);const rx=new RegExp('^\\s*'+months[d.month-1]+'\\s*Cal\\+Data\\s*'+String(d.year).slice(-2)+'\\s*$','i');const a=names.filter(n=>rx.test(n));if(a.length!==1)throw Error(a.length?'Ambiguous month tab':'Missing month tab');return a[0];}
  function channel(s){const n=s.trim().toLowerCase();if(n==='general')return 'GENERAL';if(n==='activity')return 'ACTIVITY';if(n==='welcome')return 'WELCOME';if(n==='ai snapshot'||n==='futureskill-ai-snap'||n==='🎮│futureskill-ai-snap')return 'AISNAP';throw Error('Unknown channel');}
  function row(r,ms){
    const d=monthAt(ms), raw=String(r.day).trim(), m=String(r.docTitle).match(/^\s*([123])\s*\/\s*([^/]+?)\s*\/\s*(\d{1,2})[:.](\d{2})\s*\/\s*(\S.*?)\s*$/);
    if(!m)throw Error('Invalid Doc title');if(!/^\d{1,2}$/.test(raw))throw Error('Invalid day');const day=Number(raw),h=Number(m[3]),min=Number(m[4]),format=Number(m[1]);
    if(day<1||day>new Date(Date.UTC(d.year,d.month,0)).getUTCDate()||h>23||min>59)throw Error('Invalid date/time');
    if(!/^[A-Za-z0-9_-]+$/.test(r.docId||''))throw Error('Missing Doc ID');
    if(format!==3&&!/^[A-Za-z0-9_-]+$/.test(r.imageId||''))throw Error('Missing image ID');
    const date=d.year+'-'+pad(d.month)+'-'+pad(day);
    return {key:date+'|'+r.docId,when:Date.UTC(d.year,d.month-1,day,h,min)-tz,channel:channel(m[2]),format,title:m[5],docId:r.docId,imageId:format===3?null:r.imageId,enabled:r.enabled!==false};
  }
  function poll(text,opts={}){
    const lines=String(text).split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    const q=lines[0]||'', a=lines.slice(1).filter(x=>x!=='@everyone').map(x=>{const m=x.match(/^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*)\s*=\s*(.+)$/u);if(!m)throw Error('Invalid poll option');if(m[2].length>55)throw Error('Poll option too long');return {poll_media:{emoji:{name:m[1]},text:m[2]}};});
    if(!q||q.length>300||a.length<2||a.length>10)throw Error('Invalid poll');
    const duration=opts.hours===undefined?24:opts.hours;if(!Number.isInteger(duration)||duration<1||duration>168)throw Error('Invalid poll duration');
    return {question:{text:q},answers:a,duration,allow_multiselect:opts.multiselect===true};
  }
  function plan(items,receipts,now,active){
    if(!active)return [];
    const seen=new Set(),duplicate=new Set();
    for(const i of items){if(seen.has(i.key))duplicate.add(i.key);seen.add(i.key);}
    return items.flatMap(i=>{
      if(duplicate.has(i.key))return [{key:i.key,action:'REVIEW_DUPLICATE'}];
      const s=receipts[i.key]||{};
      if(!i.enabled||['SENT','SENDING','REVIEW_REQUIRED','CANCELLED'].includes(s.state))return [];
      const delta=i.when-now;if(delta< -300000)return [{key:i.key,action:'EXPIRED'}];
      if(delta>120000)return [];
      if(delta>0)return s.state==='PREPARED'?[]:[{key:i.key,action:'PREPARE'}];
      return [{key:i.key,action:'DISPATCH'}];
    });
  }
  function payload(item,content,opts={}){
    const text=String(content).trim();if(!text||text.length>2000)throw Error('Invalid message length');
    const mentions=/(^|\s)@everyone(\s|$)/.test(text)?['everyone']:[];
    const msg={content:text,allowed_mentions:{parse:mentions}};
    return {message:msg,poll:item.format===2?{poll:poll(text,opts),allowed_mentions:{parse:[]}}:null,imageId:item.imageId};
  }
  function classify(status,messageId){
    if(status>=200&&status<300&&/^\d+$/.test(String(messageId||'')))return 'SENT';
    if(status===429)return 'RETRY_LATER';
    if(status>=400&&status<500)return 'REJECTED';
    return 'REVIEW_REQUIRED';
  }
  return {monthAt,findTab,row,poll,plan,payload,classify};
}
