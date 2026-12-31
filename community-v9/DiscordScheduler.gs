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
function discordSchedulerReplanV9_(reuse,expectedTimer,seenDirty){
  return discordSchedulerLock_(()=>{
    const p=PropertiesService.getScriptProperties(),timer=discordSchedulerTimer_();
    if(p.getProperty('DISCORD_ENABLED')!=='true')return timer.reconcile(null);
    if(reuse&&p.getProperty('DISCORD_SCHEDULER_TIMER_V9')!==expectedTimer)return {superseded:true};
    const now=Date.now();
    // Register the watch before reading its baseline, closing the startup gap.
    if(discordWebhookEnsureLocked_(p,now))reuse=null;
    const s=reuse||discordSchedulerSnapshot_(p,now);
    discordWebhookObserveLocked_(p,s,now,reuse?seenDirty:undefined);
    const plan=DiscordSchedulePlan_(s.data.items,s.receipts,now,true,Number(p.getProperty('DISCORD_THROTTLE_UNTIL')||0),s.prepared,s.resultJobs);
    return discordWebhookPlanTimer_(p,timer,now,plan.actions.length?now:plan.at);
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
  let expectedTimer;
  const claimed=discordSchedulerLock_(()=>{
    const raw=p.getProperty('DISCORD_SCHEDULER_TIMER_V9'),saved=raw?JSON.parse(raw):null;
    if(!saved||!e||String(e.triggerUid)!==String(saved.id))return false;
    const timer=discordSchedulerTimer_();
    if(p.getProperty('DISCORD_ENABLED')!=='true'){timer.reconcile(null);return false;}
    // Install a bounded crash-recovery wake before executing work, not a recurring idle poll.
    timer.reconcile(Date.now()+360000);
    expectedTimer=p.getProperty('DISCORD_SCHEDULER_TIMER_V9');
    return p.getProperty('DISCORD_SHEET_ID');
  });
  if(!claimed)return;
  let stage='SNAPSHOT';
  try{
    if(p.getProperty('DISCORD_SHEET_ID')!==claimed)return;
    if(discordWebhookConfigured_(p)&&discordWebhookFastWake_(p,claimed,expectedTimer))return;
    const seenDirty=p.getProperty('DISCORD_WEBHOOK_DIRTY');
    const now=Date.now(),s=discordSchedulerSnapshot_(p,now);
    const plan=DiscordSchedulePlan_(s.data.items,s.receipts,now,true,Number(p.getProperty('DISCORD_THROTTLE_UNTIL')||0),s.prepared,s.resultJobs);
    if(!plan.actions.length&&discordWebhookConfigured_(p)){discordSchedulerReplanV9_(s,expectedTimer,seenDirty);return;}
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

/** Drive webhook v1; domain-separated MAC, no credentials in responses. */
function DiscordWebhookHex_(bytes){return bytes.map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('');}
function DiscordWebhookMac_(key,text){return DiscordWebhookHex_(Utilities.computeHmacSha256Signature(text,key,Utilities.Charset.UTF_8));}
function DiscordWebhookEqual_(a,b){if(typeof a!=='string'||typeof b!=='string'||!(/^[a-f0-9]{64}$/.test(a)&&/^[a-f0-9]{64}$/.test(b)))return false;let n=0;for(let i=0;i<64;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0;}
function DiscordWebhookJson_(value){try{return JSON.parse(value)||null;}catch(_){return null;}}
function DiscordWebhookEventText_(x){return ['drive-event-v1',x.ts,x.channel,x.resource,x.number,x.state].join('\n');}
function DiscordWebhookEventValid_(x,key,now,mac){return !!x&&/^[a-f0-9]{64}$/.test(key||'')&&Number.isSafeInteger(x.ts)&&Math.abs(now-x.ts)<=300000&&/^[a-f0-9-]{36}$/.test(x.channel||'')&&/^[A-Za-z0-9_=-]{1,200}$/.test(x.resource||'')&&typeof x.number==='string'&&/^[1-9]\d{0,29}$/.test(x.number)&&['update','trash','untrash','remove','add','change'].includes(x.state)&&DiscordWebhookEqual_(x.sig,mac(key,DiscordWebhookEventText_(x)));}
function DiscordWebhookNewer_(a,b){b=b||'0';return a.length>b.length||a.length===b.length&&a>b;}
function DiscordWebhookDirty_(old,now){const first=old&&Number.isSafeInteger(old.first)&&old.first<=now?old.first:now;return {first,last:now,at:Math.min(first+30000,now+10000)};}

function DiscordWebhookFingerprint_(data,hash){
  const inputs=(data.items||[]).map(i=>JSON.stringify([i.key,i.when,i.channel,i.format,i.docId||'',i.imageId||'',!!i.enabled,i.sourceError||'',i.checkboxKind||''])).sort();
  const errors=(data.errors||[]).map(e=>JSON.stringify([e.tab||data.tab,e.row,e.code,!!e.blocking])).sort();
  return hash(JSON.stringify([data.tab,inputs,errors]));
}
function discordWebhookConfigured_(p){return p.getProperty('DISCORD_WEBHOOK_ACTIVE')==='true'&&!!p.getProperty('DISCORD_SHEET_ID')&&p.getProperty('DISCORD_WEBHOOK_SHEET_ID')===p.getProperty('DISCORD_SHEET_ID');}
function discordWebhookNextAt_(p,now,normal){
  if(!discordWebhookConfigured_(p))return normal;
  const dirty=DiscordWebhookJson_(p.getProperty('DISCORD_WEBHOOK_DIRTY')),watch=DiscordWebhookJson_(p.getProperty('DISCORD_WEBHOOK_WATCH')),retry=p.getProperty('DISCORD_WEBHOOK_RENEW_AT');
  const renewal=retry==='STOP'?null:retry!==null&&Number.isFinite(Number(retry))?Number(retry):watch?.current?.expires?watch.current.expires-3600000:now;
  const times=[normal,dirty?.at,renewal].filter(Number.isFinite);
  return times.length?Math.min(...times):normal;
}
function discordWebhookPlanTimer_(p,timer,now,normal){
  const r=timer.reconcile(discordWebhookNextAt_(p,now,normal));
  if(discordWebhookConfigured_(p)&&Number.isFinite(normal))p.setProperty('DISCORD_WEBHOOK_NORMAL_AT',String(normal));
  return r;
}
/** A dirty-only wake may skip the history ledger entirely if the canonical schedule is unchanged.
 * Do not skip when a normal post/result/renewal is near due, the source changed, or the baseline is missing. */
function DiscordWebhookFastEligible_(p,now){
  if(!discordWebhookConfigured_(p))return false;
  const dirty=DiscordWebhookJson_(p.getProperty('DISCORD_WEBHOOK_DIRTY')),normal=Number(p.getProperty('DISCORD_WEBHOOK_NORMAL_AT')),renew=p.getProperty('DISCORD_WEBHOOK_RENEW_AT');
  return !!dirty&&Number.isFinite(dirty.at)&&Number.isFinite(normal)&&normal>now+60000&&!!p.getProperty('DISCORD_WEBHOOK_FINGERPRINT')&&(renew==='STOP'||renew!==null&&Number(renew)>now+60000);
}
function discordWebhookFastWake_(p,sheet,expectedTimer){
  return discordSchedulerLock_(()=>{
    if(p.getProperty('DISCORD_ENABLED')!=='true'||p.getProperty('DISCORD_SHEET_ID')!==sheet||p.getProperty('DISCORD_SCHEDULER_TIMER_V9')!==expectedTimer)return true;
    const now=Date.now();
    if(!DiscordWebhookFastEligible_(p,now))return false;
    const dirty=DiscordWebhookJson_(p.getProperty('DISCORD_WEBHOOK_DIRTY')),normal=Number(p.getProperty('DISCORD_WEBHOOK_NORMAL_AT')),timer=discordSchedulerTimer_();
    if(dirty.at>now){discordWebhookPlanTimer_(p,timer,now,normal);return true;}
    const data=discordCalendarReader_().read(sheet,now),fingerprint=DiscordWebhookFingerprint_(data,discordDeliveryHash_);
    if(fingerprint!==p.getProperty('DISCORD_WEBHOOK_FINGERPRINT'))return false;
    p.setProperties({DISCORD_WEBHOOK_LAST_SYNC:String(now),DISCORD_WEBHOOK_LAST_CHANGED:'false'});
    p.deleteProperty('DISCORD_WEBHOOK_DIRTY');
    discordWebhookPlanTimer_(p,timer,now,normal);
    return true;
  });
}
function discordWebhookEnsureLocked_(p,now){
  if(!discordWebhookConfigured_(p))return false;
  const watch=DiscordWebhookJson_(p.getProperty('DISCORD_WEBHOOK_WATCH')),retry=p.getProperty('DISCORD_WEBHOOK_RENEW_AT');
  if(retry==='STOP'||retry!==null&&Number(retry)>now||retry===null&&watch?.current?.expires-3600000>now)return false;
  try{
    const key=p.getProperty('DISCORD_WEBHOOK_KEY'),sheet=p.getProperty('DISCORD_WEBHOOK_SHEET_ID'),base=p.getProperty('DISCORD_RELAY_URL');
    if(!/^[a-f0-9]{64}$/.test(key||'')||!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(base||''))throw Error('CONFIG');
    const id=Utilities.getUuid().toLowerCase(),expiration=now+23*3600000,token=DiscordWebhookMac_(key,'drive-channel-v1\n'+id);
    const response=UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(sheet)+'/watch?supportsAllDrives=true',{method:'post',headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},contentType:'application/json',payload:JSON.stringify({id,type:'web_hook',address:base+'/sbr/drive-notify',token,expiration:String(expiration)}),muteHttpExceptions:true,followRedirects:false});
    if(response.getResponseCode()!==200)throw Error('WATCH_HTTP_'+response.getResponseCode());
    const x=JSON.parse(response.getContentText()),expires=Number(x.expiration);
    if(x.id!==id||!/^[A-Za-z0-9_=-]{1,200}$/.test(x.resourceId||'')||!Number.isSafeInteger(expires)||expires<=now+3600000||expires>expiration+60000)throw Error('WATCH_RESPONSE');
    p.setProperties({DISCORD_WEBHOOK_WATCH:JSON.stringify({sheet,current:{id,resource:x.resourceId,expires,number:'0'},previous:watch?.sheet===sheet&&watch.current?.expires>now?watch.current:null}),DISCORD_WEBHOOK_RENEW_AT:String(expires-3600000),DISCORD_WEBHOOK_RENEW_FAILURES:'0',DISCORD_WEBHOOK_ERROR:''});
  }catch(e){
    const failures=Math.min(3,Number(p.getProperty('DISCORD_WEBHOOK_RENEW_FAILURES')||0)+1),code=/^WATCH_HTTP_\d{3}$/.test(String(e?.message))?e.message:'WATCH_SETUP_FAILED';
    p.setProperties({DISCORD_WEBHOOK_ERROR:code,DISCORD_WEBHOOK_RENEW_FAILURES:String(failures),DISCORD_WEBHOOK_RENEW_AT:failures>=3?'STOP':String(now+900000)});
  }
  return true;
}
function discordWebhookObserveLocked_(p,s,now,seen){
  if(!discordWebhookConfigured_(p))return;
  const raw=p.getProperty('DISCORD_WEBHOOK_DIRTY'),dirty=DiscordWebhookJson_(raw);
  if(seen!==undefined&&seen!==raw||dirty&&dirty.at>now)return;
  const fingerprint=DiscordWebhookFingerprint_(s.data,discordDeliveryHash_),prior=p.getProperty('DISCORD_WEBHOOK_FINGERPRINT');
  p.setProperties({DISCORD_WEBHOOK_FINGERPRINT:fingerprint,DISCORD_WEBHOOK_LAST_SYNC:String(now),DISCORD_WEBHOOK_LAST_CHANGED:prior===fingerprint?'false':'true'});
  if(dirty)p.deleteProperty('DISCORD_WEBHOOK_DIRTY');
}
function communityDiscordWebhookStart(){
  discordCalendarOwner_();const p=PropertiesService.getScriptProperties();
  discordSchedulerLock_(()=>{
    if(p.getProperty('DISCORD_ENABLED')!=='true'||!p.getProperty('DISCORD_SHEET_ID')||!/^[a-f0-9]{64}$/.test(p.getProperty('DISCORD_WEBHOOK_KEY')||''))throw Error('WEBHOOK_SETUP_REQUIRED');
    if(!DiscordWebhookProbeReady_(p,Date.now(),discordWebhookProbeIdentity_(p)))throw Error('WEBHOOK_PREFLIGHT_REQUIRED');
    p.setProperties({DISCORD_WEBHOOK_ACTIVE:'true',DISCORD_WEBHOOK_SHEET_ID:p.getProperty('DISCORD_SHEET_ID'),DISCORD_WEBHOOK_RENEW_AT:String(Date.now()),DISCORD_WEBHOOK_RENEW_FAILURES:'0'});
  });discordSchedulerReplanV9_();return communityDiscordWebhookStatus();
}
function communityDiscordWebhookStop(){
  discordCalendarOwner_();const p=PropertiesService.getScriptProperties();
  discordSchedulerLock_(()=>{p.setProperty('DISCORD_WEBHOOK_ACTIVE','false');p.deleteProperty('DISCORD_WEBHOOK_DIRTY');});
  discordSchedulerReplanV9_();return {active:false};
}
function communityDiscordWebhookStatus(){
  discordCalendarOwner_();const p=PropertiesService.getScriptProperties(),w=DiscordWebhookJson_(p.getProperty('DISCORD_WEBHOOK_WATCH'));
  return {active:discordWebhookConfigured_(p),expiresAt:w?.current?.expires||null,lastSync:Number(p.getProperty('DISCORD_WEBHOOK_LAST_SYNC'))||null,lastChanged:p.getProperty('DISCORD_WEBHOOK_LAST_CHANGED')==='true',error:p.getProperty('DISCORD_WEBHOOK_ERROR')||null};
}


function DiscordWebhookProbeText_(x){return ['drive-probe-v1',x.ts,x.nonce].join('\n');}
function DiscordWebhookProbeValid_(x,key,now,mac){
  return !!x&&x.kind==='probe'&&/^[a-f0-9]{64}$/.test(key||'')&&Number.isSafeInteger(x.ts)&&Math.abs(now-x.ts)<=300000&&/^[a-f0-9-]{36}$/.test(x.nonce||'')&&DiscordWebhookEqual_(x.sig,mac(key,DiscordWebhookProbeText_(x)));
}
function DiscordWebhookProbeFinish_(p,e,now,state){
  const probe=DiscordWebhookJson_(p.getProperty('DISCORD_WEBHOOK_PROBE'));
  if(!probe||probe.state!=='CALLBACK_ACCEPTED'||!e||String(e.triggerUid)!==probe.triggerId)return false;
  const result=p.getProperty('DISCORD_ENABLED')!=='false'?'PAUSE_REQUIRED':probe.expires<now?'EXPIRED':state;
  p.setProperty('DISCORD_WEBHOOK_PROBE',JSON.stringify({...probe,state:result,completedAt:now}));
  return true;
}

function discordWebhookProbeIdentity_(p){
  const sheet=p.getProperty('DISCORD_SHEET_ID'),key=p.getProperty('DISCORD_WEBHOOK_KEY'),url=p.getProperty('DISCORD_WEBHOOK_CALLBACK_URL');
  if(!sheet||p.getProperty('DISCORD_HISTORY_SHEET_ID')!==sheet||!/^[a-f0-9]{64}$/.test(key||'')||!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,200}\/exec$/.test(url||''))throw Error('WEBHOOK_SETUP_REQUIRED');
  return discordDeliveryHash_(JSON.stringify(['receiver-v2',sheet,key,url]));
}
function DiscordWebhookProbeReady_(p,now,identity){
  const x=DiscordWebhookJson_(p.getProperty('DISCORD_WEBHOOK_PROBE'));
  return !!x&&x.state==='RECEIVER_VERIFIED'&&x.identity===identity&&Number.isFinite(x.completedAt)&&x.completedAt<=now&&now-x.completedAt<=86400000;
}
function discordWebhookProbeFetch_(url,method,body){
  const opts={method,muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true};
  if(method==='post'){opts.contentType='application/json';opts.payload=JSON.stringify(body);}
  let r=UrlFetchApp.fetch(url,opts);
  if([302,303].includes(r.getResponseCode())){
    const headers=r.getAllHeaders(),name=Object.keys(headers).find(k=>k.toLowerCase()==='location'),loc=name?headers[name]:'';
    if(typeof loc!=='string'||!/^https:\/\/script\.googleusercontent\.com\/[^\s#]*$/.test(loc))throw Error('WEBHOOK_CALLBACK_REDIRECT');
    r=UrlFetchApp.fetch(loc,{method:'get',muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true});
  }
  if(r.getResponseCode()!==200)throw Error('WEBHOOK_CALLBACK_UNREACHABLE');
  const text=r.getContentText();if(text.length>256)throw Error('WEBHOOK_CALLBACK_RESPONSE');
  return text;
}
/** Explicit QA preflight: no posts, no email, no watch registration, and no recurring polling. */
function communityDiscordWebhookPreflight(){
  discordCalendarOwner_();const p=PropertiesService.getScriptProperties();
  const armed=discordSchedulerLock_(()=>{
    if(p.getProperty('DISCORD_ENABLED')!=='false'||p.getProperty('DISCORD_WEBHOOK_ACTIVE')==='true')throw Error('WEBHOOK_PAUSE_REQUIRED');
    const identity=discordWebhookProbeIdentity_(p),now=Date.now(),sheet=p.getProperty('DISCORD_SHEET_ID');
    // Verify the already configured file and Drive API before any external callback.
    let metadata;try{metadata=Drive.Files.get(sheet,{fields:'id,mimeType,trashed,capabilities(canEdit)',supportsAllDrives:true});}catch(_){throw Error('WEBHOOK_DRIVE_API_REQUIRED');}
    if(metadata.id!==sheet||metadata.mimeType!=='application/vnd.google-apps.spreadsheet'||metadata.trashed===true||metadata.capabilities?.canEdit!==true)throw Error('WEBHOOK_DRIVE_FILE_INVALID');
    const old=DiscordWebhookJson_(p.getProperty('DISCORD_WEBHOOK_PROBE'));
    if(old&&['ARMED','CALLBACK_ACCEPTED'].includes(old.state)&&old.expires>now)throw Error('WEBHOOK_PROBE_IN_PROGRESS');
    for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==='discordWebhookProbeWake_')ScriptApp.deleteTrigger(t);
    const probe={state:'ARMED',nonce:Utilities.getUuid().toLowerCase(),identity,expires:now+300000};
    p.setProperty('DISCORD_WEBHOOK_PROBE',JSON.stringify(probe));
    return {probe,url:p.getProperty('DISCORD_WEBHOOK_CALLBACK_URL'),key:p.getProperty('DISCORD_WEBHOOK_KEY')};
  });
  try{
    if(discordWebhookProbeFetch_(armed.url,'get')!=='SBR Drive notification receiver v2')throw Error('WEBHOOK_CALLBACK_NOT_ISOLATED');
    if(DiscordWebhookJson_(discordWebhookProbeFetch_(armed.url,'post',{kind:'probe'}))?.ok!==false)throw Error('WEBHOOK_CALLBACK_AUTH_FAILED');
    const x={kind:'probe',ts:Date.now(),nonce:armed.probe.nonce};x.sig=DiscordWebhookMac_(armed.key,DiscordWebhookProbeText_(x));
    if(DiscordWebhookJson_(discordWebhookProbeFetch_(armed.url,'post',x))?.ok!==true)throw Error('WEBHOOK_CALLBACK_REJECTED');
  }catch(e){
    discordSchedulerLock_(()=>{const current=DiscordWebhookJson_(p.getProperty('DISCORD_WEBHOOK_PROBE'));if(current?.nonce===armed.probe.nonce&&current.state==='ARMED')p.setProperty('DISCORD_WEBHOOK_PROBE',JSON.stringify({...current,state:'CALLBACK_FAILED'}));});
    throw Error(/^WEBHOOK_[A-Z_]+$/.test(e?.message||'')?e.message:'WEBHOOK_CALLBACK_FAILED');
  }
  return communityDiscordWebhookProbeStatus();
}
function discordWebhookProbeWake_(e){
  return discordSchedulerLock_(()=>{
    const p=PropertiesService.getScriptProperties();
    try{DiscordWebhookProbeFinish_(p,e,Date.now(),'UNEXPECTED_HEAD_EXECUTION');}
    finally{for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==='discordWebhookProbeWake_'&&String(e?.triggerUid)===t.getUniqueId())ScriptApp.deleteTrigger(t);}
  });
}
function communityDiscordWebhookProbeStatus(){
  discordCalendarOwner_();const p=PropertiesService.getScriptProperties(),x=DiscordWebhookJson_(p.getProperty('DISCORD_WEBHOOK_PROBE')),now=Date.now();
  if(!x)return {state:'NOT_TESTED',ready:false};
  let ready=false;try{ready=DiscordWebhookProbeReady_(p,now,discordWebhookProbeIdentity_(p));}catch(_){}
  return {state:['ARMED','CALLBACK_ACCEPTED'].includes(x.state)&&x.expires<now?'EXPIRED':x.state,ready,completedAt:x.completedAt||null};
}
