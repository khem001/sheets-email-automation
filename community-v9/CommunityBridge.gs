/** Owner-only read models; do not expose credentials or raw properties. */
function CommunityDiscordReadModel_(d){
  const isId=x=>typeof x==='string'&&/^\d{15,22}$/.test(x);
  const roles=['WELCOME','GENERAL','ACTIVITY','AISNAP'];
  const get=(p,k)=>typeof p[k]==='string'?p[k]:'';
  function parse(s){try{return JSON.parse(s)||{}}catch(_){return {}}}
  function receipt(raw){
    const r=parse(raw);
    if(!['SENT','SENDING','PARTIAL','REVIEW_REQUIRED','RETRY_LATER','REJECTED','EXPIRED'].includes(r.state))return null;
    return {resultJob:r.resultJob&&['PENDING','RETRY','READING','READY','REVIEW'].includes(r.resultJob.state)?{state:r.resultJob.state,participants:Number.isSafeInteger(r.resultJob.snapshot?.participants)?r.resultJob.snapshot.participants:null,observedAt:Number.isFinite(r.resultJob.snapshot?.observedAt)?r.resultJob.snapshot.observedAt:null,nextAt:Number.isFinite(r.resultJob.nextAt??r.resultJob.dueAt)?(r.resultJob.nextAt??r.resultJob.dueAt):null}:null,state:r.state,when:Number.isFinite(r.when)?r.when:null,updatedAt:Number.isFinite(r.updatedAt)?r.updatedAt:null,messageId:isId(r.messageId)?r.messageId:null,pollId:isId(r.pollId)?r.pollId:null,channelId:isId(r.channelId)?r.channelId:null,reason:/^[A-Z0-9_]{1,80}$/.test(r.reason||'')?r.reason:null};
  }
  function state(p){
    const map=parse(get(p,'DISCORD_CHANNEL_MAP')),channels={};
    for(const role of roles)if(isId(map[role]))channels[role]=map[role];
    const hours=Number(get(p,'DISCORD_POLL_HOURS')||24),reactionHours=Number(get(p,'DISCORD_REACTION_HOURS')||24);
    const timer=parse(get(p,'DISCORD_SCHEDULER_TIMER_V9'));
    const timers=d.timers();
    return {configured:!!get(p,'DISCORD_BOT_TOKEN'),botName:get(p,'DISCORD_BOT_NAME').slice(0,100),guildId:isId(get(p,'DISCORD_GUILD_ID'))?get(p,'DISCORD_GUILD_ID'):'',channels,sheetId:/^[A-Za-z0-9_-]{10,180}$/.test(get(p,'DISCORD_SHEET_ID'))?get(p,'DISCORD_SHEET_ID'):'',enabled:get(p,'DISCORD_ENABLED')==='true',schedulerError:!!get(p,'DISCORD_SCHEDULER_ERROR'),poll:{hours:Number.isInteger(hours)&&hours>=1&&hours<=168?hours:24,multiselect:get(p,'DISCORD_POLL_MULTI')==='true'},reaction:{hours:Number.isInteger(reactionHours)&&reactionHours>=1&&reactionHours<=168?reactionHours:24},trigger:{count:timers.length,ready:timers.length===1&&timers[0]===timer.id,nextAt:Number.isFinite(timer.at)&&timers.includes(timer.id)?timer.at:null}};
  }
  function history(p){
    return Object.keys(p).filter(k=>k.startsWith('DC_RECEIPT_')).map(k=>receipt(p[k])).filter(Boolean).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
  }
  function read(view,force){
    d.authorize();
    const p=d.properties();
    if(view==='settings')return state(p);
    if(view==='dashboard'||view==='history'){
      const rows=history(p),counts={sent:0,review:0,other:0};
      for(const r of rows){if(r.state==='SENT')counts.sent++;else if(['SENDING','PARTIAL','REVIEW_REQUIRED'].includes(r.state))counts.review++;else counts.other++;}
      return view==='dashboard'?{counts,total:rows.length,configured:!!get(p,'DISCORD_SHEET_ID')}:{items:rows.slice(0,100),total:rows.length};
    }
    if(view==='calendar'){
      if(!get(p,'DISCORD_SHEET_ID'))return {connected:false,items:[],errors:[]};
      const data=d.calendar(force===true);
      return {connected:true,tab:data.tab,errors:data.errors,items:data.items.map(i=>{
        const r=receipt(p[d.receiptKey(i.key)]);
        return {key:i.key,when:i.when,channel:i.channel,format:i.format,title:i.title,enabled:i.enabled,state:r?r.state:'PENDING',locked:!!(r&&(r.messageId||r.pollId||['SENT','SENDING','PARTIAL','REVIEW_REQUIRED'].includes(r.state))),resultTarget:i.channel==='ACTIVITY'&&i.resultTarget?i.resultTarget:null,resultJob:i.channel==='ACTIVITY'&&r?r.resultJob:null};
      })};
    }
    throw Error('UNKNOWN_VIEW');
  }
  return {read};
}

function communityDiscordGetState(view,force){
  return CommunityDiscordReadModel_({
    authorize:discordCalendarOwner_,
    properties:()=>PropertiesService.getScriptProperties().getProperties(),
    timers:()=>discordSchedulerTimer_().own().map(t=>t.id),
    calendar:refresh=>discordReadCalendar(refresh),
    receiptKey:discordDeliveryReceiptKey_
  }).read(view,force);
}
function communityDiscordSetPoll(hours,multiselect,reactionHours){
  discordCalendarOwner_();
  const valid=x=>Number.isInteger(x)&&x>=1&&x<=168;
  if(!valid(hours)||typeof multiselect!=='boolean'||reactionHours!==undefined&&!valid(reactionHours))throw Error('ค่าตั้งเวลา Poll หรือ Reaction ไม่ถูกต้อง');
  return discordSchedulerLock_(()=>{
    const p=PropertiesService.getScriptProperties();
    if(p.getProperty('DISCORD_ENABLED')==='true')throw Error('หยุดการโพสต์ก่อนเปลี่ยนค่า Poll หรือ Reaction');
    const updates={DISCORD_POLL_HOURS:String(hours),DISCORD_POLL_MULTI:String(multiselect)};
    // Older clients may omit the new argument; never reset their saved duration.
    if(reactionHours!==undefined)updates.DISCORD_REACTION_HOURS=String(reactionHours);
    p.setProperties(updates,false);
    const saved=Number(p.getProperty('DISCORD_REACTION_HOURS')||24);
    return {hours,multiselect,reactionHours:valid(saved)?saved:24};
  });
}
