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
  function choices(text,required=false){
    const lines=String(text).split(/\r?\n/), marker=/^\s*คำถามโหวต:\s*/;
    const marks=lines.map((l,i)=>marker.test(l)?i:-1).filter(i=>i>=0);
    if(marks.length>1)throw Error('Multiple poll questions');
    const a=[],positions=[];
    for(let i=0;i<lines.length;i++){
      const m=lines[i].trim().match(/^(\S+)\s*=\s*(.+)$/u);
      if(!m||!discordChoiceEmoji_(m[1]))continue;
      a.push({emoji:m[1],text:m[2].trim()});positions.push(i);
    }
    // No inference from decorative icons or ordinary lists.
    if(!a.length&&!required&&!marks.length)return {question:'',answers:[]};
    if(a.length<2||a.length>10||new Set(a.map(x=>x.emoji.replace(/\uFE0F/g,''))).size!==a.length)throw Error('Invalid poll options');
    if(positions.some((p,i)=>i&&lines.slice(positions[i-1]+1,p).some(x=>x.trim())))throw Error('Multiple option groups');
    const first=positions[0];
    let q;
    if(marks.length){if(marks[0]>=first)throw Error('Invalid poll question position');q=lines[marks[0]].replace(marker,'').trim();}
    else{q=lines.slice(0,first).map(x=>x.trim()).filter(Boolean).pop()||'';}
    q=q.replace(/\*\*/g,'').trim();
    const firstToken=q.split(/\s+/)[0];
    if(discordChoiceEmoji_(firstToken))q=q.slice(firstToken.length).trim();
    if(!q||q.length>300)throw Error('Invalid poll question');
    return {question:q,answers:a};
  }
  function poll(text,opts={}){
    const parsed=choices(text,true);
    const a=parsed.answers.map(x=>{if(x.text.length>55)throw Error('Poll option too long');return {poll_media:{emoji:{name:x.emoji},text:x.text}};});
    const duration=opts.hours===undefined?24:opts.hours;if(!Number.isInteger(duration)||duration<1||duration>168)throw Error('Invalid poll duration');
    return {question:{text:parsed.question},answers:a,duration,allow_multiselect:opts.multiselect===true};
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
    const raw=String(content), parsed=(item.channel==='ACTIVITY'||item.format===2)?choices(raw,item.format===2):{answers:[]};
    const text=discordFormatLinks_(raw,opts.linkRuns||[],opts.guildId).replace(/^([ \t]*)คำถามโหวต:[ \t]*/gm,'$1').trim();if(!text||text.length>2000)throw Error('Invalid message length');
    const mentions=/(^|\s)@everyone(\s|$)/.test(raw)?['everyone']:[];
    const msg={content:text,flags:4,allowed_mentions:{parse:mentions}}; // SUPPRESS_EMBEDS
    return {message:msg,poll:item.format===2?{poll:poll(raw.trim(),opts),allowed_mentions:{parse:[]}}:null,imageId:item.imageId,reactions:parsed.answers.map(a=>a.emoji)};
  }
  function classify(status,messageId){
    if(status>=200&&status<300&&/^\d+$/.test(String(messageId||'')))return 'SENT';
    if(status===429)return 'RETRY_LATER';
    if(status>=400&&status<500)return 'REJECTED';
    return 'REVIEW_REQUIRED';
  }
  return {monthAt,findTab,channel,row,poll,plan,payload,classify};
}


/** Convert only a canonical room URL belonging to the configured server.
 * Message links, invite links, other servers and unknown targets stay URLs.
 * No network lookup or inferred room name is needed. */
function discordRoomMention_(url,guildId){
  const m=/^https:\/\/(?:discord\.com|discordapp\.com)\/channels\/(\d{15,22})\/(\d{15,22})\/?$/i.exec(url);
  return m&&m[1]===guildId?'<#'+m[2]+'>':null;
}
/** Preserve explicit Discord markup and suppress website previews. */
function discordFormatLinks_(source,runs,guildId){
  const protectedParts=/\x60{3}[\s\S]*?(?:\x60{3}|$)|\x60[^\x60\r\n]*\x60|<#\d{15,22}>|<https?:\/\/[^\s<>]+>|\[(?:\\.|[^\]\\\r\n])+\]\((?:<https?:\/\/[^\s<>]+>|https?:\/\/(?:[^\s()<>]+|\([^()\s]*\))+)\)/gi;
  const parts=text=>Array.from(text.matchAll(new RegExp(protectedParts.source,'gi')),m=>[m.index,m.index+m[0].length]);
  const overlaps=(ranges,a,b)=>ranges.some(r=>a<r[1]&&b>r[0]);
  const safeUrl=url=>/^https?:\/\/[^\s<>"\\\x60]+$/i.test(url);
  let text=String(source);
  const protectedRanges=parts(text);
  for(const run of (runs||[]).slice().sort((a,b)=>b.start-a.start)){
    const {start,end,url}=run;
    if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<=start||end>source.length)throw Error('INVALID_LINK_RUN');
    if(typeof url!=='string'||!safeUrl(url))continue; // Preserve non-web link text, never invent a target.
    if(overlaps(protectedRanges,start,end))continue;
    const label=text.slice(start,end);
    if(label.trim()===url)continue; // Bare URL pass handles this without duplicating it.
    const replacement=label.split(/(\r?\n)/).map(line=>{
      if(/^\s*$/.test(line))return line;
      const m=line.match(/^(\s*)(.*?)(\s*)$/);
      const escaped=m[2].replace(/([\\\[\]])/g,'\\$1');
      // For an ambiguous destination keep its exact URL instead of breaking Markdown.
      const linked=discordRoomMention_(url,guildId)||(/[()]/.test(url)?m[2]+' <'+url+'>':'['+escaped+']('+url+')');
      return m[1]+linked+m[3];
    }).join('');
    text=text.slice(0,start)+replacement+text.slice(end);
  }
  // Recognize explicit Markdown/angle-wrapped room URLs, but never rewrite code.
  text=text.replace(new RegExp(protectedParts.source,'gi'),(part,offset)=>{
    if(part.charCodeAt(0)===96||offset>0&&text[offset-1]==='\\')return part;
    const angle=/^<(https?:\/\/[^\s<>]+)>$/i.exec(part);
    const masked=/\]\(<?(https?:\/\/[^\s<>()]+)>?\)$/i.exec(part);
    return discordRoomMention_(angle?.[1]||masked?.[1]||'',guildId)||part;
  });
  const spans=parts(text);
  return text.replace(/https?:\/\/[^\s<>]+/gi,(url,offset)=>{
    if(overlaps(spans,offset,offset+url.length))return url;
    // Avoid changing punctuation, markdown delimiters, or uncertain URL boundaries.
    if(offset>0&&!/\s/.test(text[offset-1]))return url;
    if(!safeUrl(url)||/[\[\]{}*|]/.test(url)||/[.,;:!?)}'"]$/.test(url))return url;
    return discordRoomMention_(url,guildId)||'<'+url+'>';
  });
}

/** Unicode only: single/pair regional indicators, keycap and pictographic graphemes. */
function discordChoiceEmoji_(s){
  return /^(?:\p{Regional_Indicator}{1,2}|[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{Emoji_Modifier}?)*)$/u.test(s);
}
