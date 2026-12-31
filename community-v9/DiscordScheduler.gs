/** Isolated scheduler candidate; do not install before integration. */
function DiscordSchedulePlan_(items,receipts,now,active,throttle,prepared,resultJobs){
  'use strict';
  resultJobs=resultJobs||[];
  if(!active)return {at:null,actions:[]};
  const terminal=new Set(['SENT','REVIEW_REQUIRED','REJECTED','EXPIRED','CANCELLED']);
  const counts=new Map();for(const i of items)counts.set(i.key,(counts.get(i.key)||0)+1);
  const tz=7*3600000,d=new Date(now+tz);
  const monthEnd=Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1)-tz;
  let at=monthEnd;const actions=[];
  for(const i of items){
    if(!i.enabled||i.sourceError||i.deliveryEvidence&&!receipts[i.key]||counts.get(i.key)!==1||!Number.isFinite(i.when))continue;
    const r=receipts[i.key]||{};
    if(terminal.has(r.state))continue;
    if(r.state==='SENDING'){actions.push({key:i.key,action:'DISPATCH'});continue;}
    if(i.when+300000<now){if(r.state==='PARTIAL'||r.state==='RETRY_LATER')actions.push({key:i.key,action:'DISPATCH'});continue;}
    const due=Math.max(i.when,r.nextAt||0,throttle||0);
    if(due>i.when+300000){at=Math.min(at,i.when+300001);continue;}
    if(due<=now){actions.push({key:i.key,action:'DISPATCH'});continue;}
    const stamp=prepared[i.key];
    if(now>=i.when-120000&&now<i.when&&stamp!==i.when){actions.push({key:i.key,action:'PREPARE'});at=Math.min(at,due);continue;}
    at=Math.min(at,now<i.when-120000&&stamp!==i.when?i.when-120000:due);
  }
  // Jobs belong to delivered receipts, including the preceding month. Posting actions retain priority.
  for(const j of resultJobs){
    const wake=Math.max(j.at,throttle||0);
    if(!Number.isFinite(wake))continue;
    if(wake<=now)actions.push({key:j.key,action:'COLLECT_RESULT'});else at=Math.min(at,wake);
  }
  return {at,actions};
}
function DiscordPendingResultJobs_(properties,sheetId){
  const jobs=[];
  for(const k of Object.keys(properties)){
    if(!k.startsWith('DC_RECEIPT_'))continue;
    let r;try{r=JSON.parse(properties[k]);}catch(e){continue;}
    const j=r?.resultJob;
    if(r?.state!=='SENT'||typeof r.key!=='string'||!r.key.startsWith(sheetId+'|')||!j||!['PENDING','RETRY','READING'].includes(j.state))continue;
    const at=j.state==='READING'?j.leaseUntil:j.nextAt??j.dueAt;
    if(Number.isFinite(at))jobs.push({key:r.key,at});
  }
  return jobs.sort((a,b)=>a.at-b.at||a.key.localeCompare(b.key));
}
function DiscordTimerManager_(d){
  'use strict';
  const handler='discordSchedulerWakeV9_';
  function own(){return d.list().filter(t=>t.handler===handler&&t.type==='CLOCK');}
  function reconcile(at){
    const old=own(),saved=d.get();
    if(at===null){
      for(const t of old)d.remove(t);
      d.clear();return {active:false};
    }
    if(!Number.isFinite(at))throw Error('INVALID_WAKE_TIME');
    if(saved&&saved.at===at&&old.some(t=>t.id===saved.id)){
      for(const t of old)if(t.id!==saved.id)d.remove(t);
      return saved;
    }
    const created=d.create(handler,Math.max(at,d.now()+1000));
    const record={id:created.id,at};
    try{d.save(record);}catch(e){try{d.remove(created);}catch(_){}throw e;}
    for(const t of old)if(t.id!==created.id){try{d.remove(t);}catch(_){}}
    return record;
  }
  return {reconcile,own};
}

function discordSchedulerTimer_(){
  const p=PropertiesService.getScriptProperties(),key='DISCORD_SCHEDULER_TIMER_V9';
  return DiscordTimerManager_({
    now:()=>Date.now(),
    list:()=>ScriptApp.getProjectTriggers().map(t=>({id:t.getUniqueId(),handler:t.getHandlerFunction(),type:t.getEventType()===ScriptApp.EventType.CLOCK?'CLOCK':'OTHER',native:t})),
    get:()=>{const s=p.getProperty(key);return s?JSON.parse(s):null;},
    save:r=>p.setProperty(key,JSON.stringify(r)),
    clear:()=>p.deleteProperty(key),
    create:(handler,at)=>{const t=ScriptApp.newTrigger(handler).timeBased().at(new Date(at)).create();return {id:t.getUniqueId(),native:t};},
    remove:t=>ScriptApp.deleteTrigger(t.native)
  });
}
function discordSchedulerLock_(fn){
  const l=LockService.getScriptLock();if(!l.tryLock(5000))throw Error('SCHEDULER_BUSY');
  try{return fn();}finally{l.releaseLock();}
}
function discordSchedulerSnapshot_(p,now){
  const id=p.getProperty('DISCORD_SHEET_ID');if(!id||p.getProperty('DISCORD_SOURCE_LAYOUT')!=='SBR_TABLE_V1'||p.getProperty('DISCORD_HISTORY_SHEET_ID')!==id)throw Error('SBR_TABLE_CONNECTION_REQUIRED');
  const data=discordCalendarReader_().read(id,now),snapshot=discordHistoryStore_(p).snapshot();
  if(snapshot.DISCORD_SHEET_ID!==id)throw Error('SHEET_CONFIGURATION_CHANGED');
  return DiscordSchedulerBuildSnapshot_(data,snapshot,id,discordDeliveryReceiptKey_,discordDeliveryHash_);
}
function DiscordPrepIdentity_(i){return i.recurring?i.key.replace(/WELCOME_\d{4}-\d{2}-\d{2}$/,'WELCOME_DAILY'):i.key;}
function DiscordSchedulerBuildSnapshot_(data,snapshot,id,receiptKey,hash){
  const receipts={},prepared={};
  for(const i of data.items){
    const r=snapshot[receiptKey(i.key)];if(r)receipts[i.key]=JSON.parse(r);
    const stamp=snapshot['DC_PREP_'+hash(DiscordPrepIdentity_(i))];if(stamp)prepared[i.key]=Number(stamp);
  }
  return {data,receipts,prepared,resultJobs:DiscordPendingResultJobs_(snapshot,id)};
}
// Private candidate entry. No public enable/install RPC until the integration review.
function discordSchedulerReplanV9_(){
  return discordSchedulerLock_(()=>{
    const p=PropertiesService.getScriptProperties(),timer=discordSchedulerTimer_();
    if(p.getProperty('DISCORD_ENABLED')!=='true')return timer.reconcile(null);
    const now=Date.now(),s=discordSchedulerSnapshot_(p,now);
    const plan=DiscordSchedulePlan_(s.data.items,s.receipts,now,true,Number(p.getProperty('DISCORD_THROTTLE_UNTIL')||0),s.prepared,s.resultJobs);
    return timer.reconcile(plan.actions.length?now:plan.at);
  });
}
/** Diagnostics expose only known internal codes, never arbitrary API text, URLs or credentials. */
function DiscordSchedulerErrorCode_(stage,error){
  const safeStage=['SNAPSHOT','PREPARE','DISPATCH','RESULT','REPLAN','EDIT'].includes(stage)?stage:'UNKNOWN';
  const message=String(error?.message||'');
  const code=/^(?:(?:HISTORY|SBR|DISCORD|SCHEDULER|CALENDAR|MONTH|SHEET|TRIGGER|INVALID|RECEIPT|MISSING|MULTIPLE|WELCOME|RESULT|BOT|ROOM)_[A-Z0-9_]{1,100})$/.test(message)?message:'UNEXPECTED_ERROR';
  return safeStage+'_'+code;
}
function discordSchedulerWakeV9_(e){
  const p=PropertiesService.getScriptProperties();
  const claimed=discordSchedulerLock_(()=>{
    const raw=p.getProperty('DISCORD_SCHEDULER_TIMER_V9'),saved=raw?JSON.parse(raw):null;
    if(!saved||!e||String(e.triggerUid)!==String(saved.id))return false;
    const timer=discordSchedulerTimer_();
    if(p.getProperty('DISCORD_ENABLED')!=='true'){timer.reconcile(null);return false;}
    // Install a bounded crash-recovery wake before executing work, not a recurring idle poll.
    timer.reconcile(Date.now()+360000);
    return p.getProperty('DISCORD_SHEET_ID');
  });
  if(!claimed)return;
  let stage='SNAPSHOT';
  try{
    if(p.getProperty('DISCORD_SHEET_ID')!==claimed)return;
    const now=Date.now(),s=discordSchedulerSnapshot_(p,now);
    const plan=DiscordSchedulePlan_(s.data.items,s.receipts,now,true,Number(p.getProperty('DISCORD_THROTTLE_UNTIL')||0),s.prepared,s.resultJobs);
    for(const a of plan.actions){
      if(p.getProperty('DISCORD_ENABLED')!=='true'||p.getProperty('DISCORD_SHEET_ID')!==claimed)break;
      if(Date.now()-now>180000)break;
      stage=a.action==='PREPARE'?'PREPARE':a.action==='COLLECT_RESULT'?'RESULT':'DISPATCH';
      if(a.action==='PREPARE'){
        const i=s.data.items.find(x=>x.key===a.key);
        // Metadata-only preparation: body and image remain deferred until dispatch.
        if(i&&i.enabled)p.setProperty('DC_PREP_'+discordDeliveryHash_(DiscordPrepIdentity_(i)),String(i.when));
      }else if(a.action==='COLLECT_RESULT'){
        try{discordCollectActivityDue_(a.key);}catch(e){return;} // retain bounded recovery wake; result failures cannot pause posting.
      }else{
        const result=discordDispatchDue_(a.key);
        if(result&&result.state==='BUSY')return; // retain recovery wake; avoid tight retries.
      }
    }
    stage='REPLAN';
    if(p.getProperty('DISCORD_SHEET_ID')===claimed)discordSchedulerReplanV9_();
  }catch(e){
    // Fail closed: do not retry indefinitely on an invalid calendar/configuration.
    discordSchedulerLock_(()=>{if(p.getProperty('DISCORD_SHEET_ID')!==claimed)return;p.setProperty('DISCORD_SCHEDULER_ERROR',DiscordSchedulerErrorCode_(stage,e));p.setProperty('DISCORD_ENABLED','false');discordSchedulerTimer_().reconcile(null);});
  }
}

/** Sheet-edit filter. Do not rescan on edits unrelated to the calendar source columns. */
function DiscordCalendarEditRelevant_(event,workbookId,monthName){
  return !!event&&event.workbookId===workbookId&&Number.isInteger(event.firstColumn)&&Number.isInteger(event.lastColumn)&&
    (event.tab==='Welcome'?event.firstColumn<=5&&event.lastColumn>=1:event.tab===monthName&&((event.firstColumn<=8&&event.lastColumn>=1)||(event.firstColumn<=13&&event.lastColumn>=13)));
}
function discordSchedulerEditV9_(e){
  if(!e||!e.source||!e.range)return;
  const p=PropertiesService.getScriptProperties();
  if(p.getProperty('DISCORD_ENABLED')!=='true'||String(e.triggerUid||'')!==p.getProperty('DISCORD_SCHEDULER_EDIT_UID_V9'))return;
  const workbookId=p.getProperty('DISCORD_SHEET_ID'),now=Date.now(),sheet=e.range.getSheet();
  let monthName;
  try{monthName=sheet.getName()==='Welcome'?'Welcome':DiscordScheduleMonth_(CommunityDiscordCore(),[sheet.getName()],now);}catch(_){return;}
  if(!DiscordCalendarEditRelevant_({workbookId:e.source.getId(),tab:sheet.getName(),firstColumn:e.range.getColumn(),lastColumn:e.range.getLastColumn()},workbookId,monthName))return;
  try{discordSchedulerReplanV9_();}catch(e){discordAutomationFailClosed_(DiscordSchedulerErrorCode_('EDIT',e));}
}
