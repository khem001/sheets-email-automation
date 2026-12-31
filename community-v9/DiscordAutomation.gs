/** Explicit owner activation and effective Discord permission checks. */
function DiscordPermissionCheck_(guildId,botId,roles,member,channels,map,now){
  'use strict';
  const id=x=>typeof x==='string'&&/^\d{15,22}$/.test(x);
  const bits=x=>{if(typeof x!=='string'||!/^\d{1,40}$/.test(x))throw Error('INVALID_PERMISSION_DATA');return BigInt(x);};
  if(!id(guildId)||!id(botId)||!Array.isArray(roles)||!Array.isArray(channels)||!Array.isArray(member?.roles)||member.user?.id!==botId)throw Error('INVALID_PERMISSION_DATA');
  if(member.communication_disabled_until&&(!Number.isFinite(Date.parse(member.communication_disabled_until))||Date.parse(member.communication_disabled_until)>now))throw Error('BOT_TIMED_OUT');
  const byId=new Map(roles.map(r=>[r.id,r])),own=new Set(member.roles);
  if(!byId.has(guildId))throw Error('MISSING_EVERYONE_ROLE');
  let base=bits(byId.get(guildId).permissions);
  for(const role of own){if(!byId.has(role))throw Error('MISSING_BOT_ROLE');base|=bits(byId.get(role).permissions);}
  const required={VIEW_CHANNEL:BigInt(1)<<BigInt(10),SEND_MESSAGES:BigInt(1)<<BigInt(11),ATTACH_FILES:BigInt(1)<<BigInt(15),SEND_POLLS:BigInt(1)<<BigInt(49),ADD_REACTIONS:BigInt(1)<<BigInt(6),READ_MESSAGE_HISTORY:BigInt(1)<<BigInt(16)};
  const roomKeys=['WELCOME','GENERAL','ACTIVITY','AISNAP'],selected=roomKeys.map(k=>map?.[k]);
  if(selected.some(x=>!id(x))||new Set(selected).size!==4)throw Error('INVALID_ROOM_MAPPING');
  return roomKeys.map(role=>{
    const c=channels.find(x=>x.id===map[role]);
    if(!c||c.guild_id!==guildId||![0,5].includes(c.type)||!Array.isArray(c.permission_overwrites))return {role,ready:false,missing:['CHANNEL_NOT_ACCESSIBLE']};
    let p=base;
    if(!(base&BigInt(8))){
      const overwrites=c.permission_overwrites;
      const apply=o=>{if(o)p=(p&~bits(o.deny))|bits(o.allow);};
      apply(overwrites.find(o=>o.id===guildId&&o.type===0));
      let deny=BigInt(0),allow=BigInt(0);
      for(const o of overwrites)if(o.type===0&&o.id!==guildId&&own.has(o.id)){deny|=bits(o.deny);allow|=bits(o.allow);}
      p=(p&~deny)|allow;
      apply(overwrites.find(o=>o.type===1&&o.id===botId));
    }
    const missing=(base&BigInt(8))?[]:Object.entries(required).filter(([,v])=>(p&v)!==v).map(([k])=>k);
    return {role,ready:missing.length===0,missing};
  });
}
function DiscordAutomationService_(d){
  function change(enabled,confirmed){
    d.authorize();
    if(typeof enabled!=='boolean'||(enabled&&confirmed!==true))throw Error('CONFIRM_REQUIRED');
    return d.lock(()=>{
      if(!enabled){d.setEnabled(false);d.clearTimers();return {enabled:false};}
      const c=d.config();
      if(c.enabled)return {enabled:true,unchanged:true};
      if(!c.sheetId||!c.token||!c.botId||!c.guildId)throw Error('CONFIG_REQUIRED');
      const check=d.permissions(c);
      if(check.length!==4||check.some(x=>!x.ready))throw Error('BOT_PERMISSION_REQUIRED: '+check.filter(x=>!x.ready).map(x=>x.role+':'+x.missing.join(',')).join('; '));
      const now=d.now(),s=d.snapshot(now);
      if(s.data.errors.some(e=>e.blocking!==false))throw Error('CALENDAR_ROWS_REQUIRE_REVIEW');
      const plan=d.plan(s,now);
      try{
        d.installEdit(c.sheetId);
        d.installClock(plan.actions.length?now:plan.at);
        d.setEnabled(true);
        return {enabled:true,nextAt:plan.actions.length?now:plan.at};
      }catch(e){
        d.setEnabled(false);
        try{d.clearTimers();}catch(_){}
        throw Error('TRIGGER_SETUP_FAILED');
      }
    });
  }
  return {change};
}

function discordAutomationPermissionRead_(c){
  const get=path=>{
    let r;
    try{r=discordRelayFetch_(path,{method:'get',headers:{Authorization:'Bot '+c.token},muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true});}catch(_){throw Error('DISCORD_CONNECTION_FAILED');}
    if(r.getResponseCode()!==200)throw Error('DISCORD_PERMISSION_CHECK_HTTP_'+r.getResponseCode());
    try{return JSON.parse(r.getContentText());}catch(_){throw Error('INVALID_PERMISSION_DATA');}
  };
  if(!/^\d{15,22}$/.test(c.guildId)||!/^\d{15,22}$/.test(c.botId))throw Error('INVALID_BOT_CONFIGURATION');
  const bot=get('/users/@me');
  if(bot.id!==c.botId||bot.bot!==true)throw Error('BOT_ID_CHANGED');
  const roles=get('/guilds/'+c.guildId+'/roles'),member=get('/guilds/'+c.guildId+'/members/'+c.botId);
  const channels=get('/guilds/'+c.guildId+'/channels');
  return DiscordPermissionCheck_(c.guildId,c.botId,roles,member,channels,c.channels,Date.now());
}
function discordAutomationOwnEdits_(){
  return ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='discordSchedulerEditV9_'&&t.getEventType()===ScriptApp.EventType.ON_EDIT);
}
function discordAutomationInstallEdit_(id){
  const p=PropertiesService.getScriptProperties(),all=discordAutomationOwnEdits_(),prior=p.getProperty('DISCORD_SCHEDULER_EDIT_UID_V9');
  const keep=all.find(t=>t.getTriggerSourceId()===id&&t.getUniqueId()===prior)||all.find(t=>t.getTriggerSourceId()===id)||ScriptApp.newTrigger('discordSchedulerEditV9_').forSpreadsheet(id).onEdit().create();
  const uid=keep.getUniqueId();
  p.setProperty('DISCORD_SCHEDULER_EDIT_UID_V9',uid);
  for(const t of all)if(t.getUniqueId()!==uid)ScriptApp.deleteTrigger(t);
}
function discordAutomationClearTimers_(){
  discordSchedulerTimer_().reconcile(null);
  for(const t of discordAutomationOwnEdits_())ScriptApp.deleteTrigger(t);
  const p=PropertiesService.getScriptProperties();p.deleteProperty('DISCORD_SCHEDULER_EDIT_UID_V9');p.deleteProperty('DISCORD_WEBHOOK_DIRTY');p.deleteProperty('DISCORD_WEBHOOK_NORMAL_AT');
}
function communityDiscordSetEnabled(enabled,confirmed){
  const p=PropertiesService.getScriptProperties();
  return DiscordAutomationService_({
    authorize:discordCalendarOwner_,lock:discordSchedulerLock_,now:()=>Date.now(),
    config:()=>({enabled:p.getProperty('DISCORD_ENABLED')==='true',sheetId:p.getProperty('DISCORD_SHEET_ID'),token:p.getProperty('DISCORD_BOT_TOKEN'),botId:p.getProperty('DISCORD_BOT_ID'),guildId:p.getProperty('DISCORD_GUILD_ID'),channels:JSON.parse(p.getProperty('DISCORD_CHANNEL_MAP')||'{}')}),
    permissions:discordAutomationPermissionRead_,
    snapshot:now=>discordSchedulerSnapshot_(p,now),
    plan:(s,now)=>DiscordSchedulePlan_(s.data.items,s.receipts,now,true,Number(p.getProperty('DISCORD_THROTTLE_UNTIL')||0),s.prepared,s.resultJobs),
    installEdit:discordAutomationInstallEdit_,
    installClock:at=>discordWebhookPlanTimer_(p,discordSchedulerTimer_(),Date.now(),at),
    clearTimers:discordAutomationClearTimers_,
    setEnabled:v=>{p.setProperty('DISCORD_ENABLED',String(v));if(v)p.deleteProperty('DISCORD_SCHEDULER_ERROR');}
  }).change(enabled,confirmed);
}

function discordAutomationFailClosed_(reason){
  return discordSchedulerLock_(()=>{
    const p=PropertiesService.getScriptProperties();
    p.setProperty('DISCORD_ENABLED','false');
    p.setProperty('DISCORD_SCHEDULER_ERROR',reason);
    try{discordAutomationClearTimers_();}catch(_){}
  });
}
function discordAutomationCleanupIfOff_(){
  return discordSchedulerLock_(()=>{
    const p=PropertiesService.getScriptProperties();
    if(p.getProperty('DISCORD_ENABLED')==='true')return;
    try{discordAutomationClearTimers_();}catch(_){p.setProperty('DISCORD_SCHEDULER_ERROR','TRIGGER_CLEANUP_REQUIRED');}
  });
}
