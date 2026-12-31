/** Drive webhook v1; domain-separated MAC, no credentials in responses. */
function DiscordWebhookHex_(bytes){return bytes.map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('');}
function DiscordWebhookMac_(key,text){return DiscordWebhookHex_(Utilities.computeHmacSha256Signature(text,key,Utilities.Charset.UTF_8));}
function DiscordWebhookEqual_(a,b){if(typeof a!=='string'||typeof b!=='string'||!(/^[a-f0-9]{64}$/.test(a)&&/^[a-f0-9]{64}$/.test(b)))return false;let n=0;for(let i=0;i<64;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0;}
function DiscordWebhookJson_(value){try{return JSON.parse(value)||null;}catch(_){return null;}}
function DiscordWebhookEventText_(x){return ['drive-event-v1',x.ts,x.channel,x.resource,x.number,x.state].join('\n');}
function DiscordWebhookEventValid_(x,key,now,mac){return !!x&&/^[a-f0-9]{64}$/.test(key||'')&&Number.isSafeInteger(x.ts)&&Math.abs(now-x.ts)<=300000&&/^[a-f0-9-]{36}$/.test(x.channel||'')&&/^[A-Za-z0-9_=-]{1,200}$/.test(x.resource||'')&&typeof x.number==='string'&&/^[1-9]\d{0,29}$/.test(x.number)&&['update','trash','untrash','remove','add','change'].includes(x.state)&&DiscordWebhookEqual_(x.sig,mac(key,DiscordWebhookEventText_(x)));}
function DiscordWebhookNewer_(a,b){b=b||'0';return a.length>b.length||a.length===b.length&&a>b;}
function DiscordWebhookDirty_(old,now){const first=old&&Number.isSafeInteger(old.first)&&old.first<=now?old.first:now;return {first,last:now,at:Math.min(first+30000,now+10000)};}

/** Callback-only deployment, not the private manager deployment. */
function doGet(){return ContentService.createTextOutput('SBR Drive notification receiver v2');}
function doPost(e){
  const reply=ok=>ContentService.createTextOutput(JSON.stringify({ok})).setMimeType(ContentService.MimeType.JSON),raw=e?.postData?.contents;
  if(typeof raw!=='string'||raw.length>2048)return reply(false);
  const x=DiscordWebhookJson_(raw),p=PropertiesService.getScriptProperties(),now=Date.now();
  const key=p.getProperty('DISCORD_WEBHOOK_KEY'),probe=x?.kind==='probe';
  if(probe?!DiscordWebhookProbeValid_(x,key,now,DiscordWebhookMac_):!DiscordWebhookEventValid_(x,key,now,DiscordWebhookMac_))return reply(false);
  const l=LockService.getScriptLock();if(!l.tryLock(5000))return reply(false);
  try{
    if(probe)return reply(discordWebhookProbeAccept_(p,x,now));
    if(!discordReceiverProofMatches_(p))return reply(false);
    const watch=DiscordWebhookJson_(p.getProperty('DISCORD_WEBHOOK_WATCH'));
    if(p.getProperty('DISCORD_WEBHOOK_ACTIVE')!=='true'||p.getProperty('DISCORD_ENABLED')!=='true'||!watch||watch.sheet!==p.getProperty('DISCORD_SHEET_ID')||watch.sheet!==p.getProperty('DISCORD_WEBHOOK_SHEET_ID'))return reply(true);
    const entry=[watch.current,watch.previous].find(w=>w&&w.id===x.channel&&w.resource===x.resource&&w.expires>now);
    if(!entry||!DiscordWebhookNewer_(x.number,entry.number))return reply(true);
    const dirty=DiscordWebhookDirty_(DiscordWebhookJson_(p.getProperty('DISCORD_WEBHOOK_DIRTY')),now);
    p.setProperty('DISCORD_WEBHOOK_DIRTY',JSON.stringify(dirty));
    const saved=DiscordWebhookJson_(p.getProperty('DISCORD_SCHEDULER_TIMER_V9'));
    const own=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='discordSchedulerWakeV9_'&&t.getEventType()===ScriptApp.EventType.CLOCK);
    // Keep existing earlier delivery/result wake; never install a recurring timer.
    if(!saved||!Number.isFinite(saved.at)||saved.at>dirty.at||!own.some(t=>t.getUniqueId()===saved.id)){
      const t=ScriptApp.newTrigger('discordSchedulerWakeV9_').timeBased().at(new Date(Math.max(now+1000,dirty.at))).create();
      try{p.setProperty('DISCORD_SCHEDULER_TIMER_V9',JSON.stringify({id:t.getUniqueId(),at:dirty.at}));}catch(err){ScriptApp.deleteTrigger(t);throw err;}
      for(const old of own)try{ScriptApp.deleteTrigger(old);}catch(_){}
    }
    entry.number=x.number;p.setProperty('DISCORD_WEBHOOK_WATCH',JSON.stringify(watch));return reply(true);
  }catch(_){return reply(false);}finally{l.releaseLock();}
}
/** Scheduler handler is supplied by build-receiver.cjs from the same shared source. */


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

function discordWebhookProbeAccept_(p,x,now){
  const probe=DiscordWebhookJson_(p.getProperty('DISCORD_WEBHOOK_PROBE'));
  if(p.getProperty('DISCORD_ENABLED')!=='false'||!probe||probe.state!=='ARMED'||probe.nonce!==x.nonce||probe.expires<now)return false;
  if(ScriptApp.getProjectTriggers().some(t=>t.getHandlerFunction()==='discordWebhookProbeWake_'))return false;
  const t=ScriptApp.newTrigger('discordWebhookProbeWake_').timeBased().at(new Date(now+10000)).create();
  try{p.setProperty('DISCORD_WEBHOOK_PROBE',JSON.stringify({...probe,state:'CALLBACK_ACCEPTED',triggerId:t.getUniqueId()}));}
  catch(e){ScriptApp.deleteTrigger(t);throw e;}
  return true;
}
// The deployed receiver is expected to execute its own clock. Verify actual read access without sending.
function discordWebhookProbeWake_(e){
  const l=LockService.getScriptLock();if(!l.tryLock(5000))return;
  try{
    const p=PropertiesService.getScriptProperties(),probe=DiscordWebhookJson_(p.getProperty('DISCORD_WEBHOOK_PROBE')),now=Date.now();
    if(!probe||probe.state!=='CALLBACK_ACCEPTED'||String(e?.triggerUid)!==probe.triggerId)return;
    let state='RECEIVER_ACCESS_FAILED';
    if(p.getProperty('DISCORD_ENABLED')==='false'&&probe.expires>=now){
      try{
        if(probe.identity!==discordWebhookProbeIdentity_(p))throw Error('WEBHOOK_IDENTITY_CHANGED');
        const s=discordSchedulerSnapshot_(p,now);
        if(!s||!Array.isArray(s.data?.items)||!s.receipts)throw Error('WEBHOOK_SNAPSHOT_INVALID');
        state='RECEIVER_VERIFIED';
      }catch(_){}
    }
    DiscordWebhookProbeFinish_(p,e,Date.now(),state);
  }
  finally{try{for(const t of ScriptApp.getProjectTriggers())if(t.getHandlerFunction()==='discordWebhookProbeWake_'&&String(e?.triggerUid)===t.getUniqueId())ScriptApp.deleteTrigger(t);}finally{l.releaseLock();}}
}

// Proof is bound to the configured workbook, secret and receiver URL. Its 24h age limit
// applies to activation, not to routine delivery after a successful activation.
function discordReceiverProofMatches_(p){
  try{const x=DiscordWebhookJson_(p.getProperty('DISCORD_WEBHOOK_PROBE'));
    return !!x&&x.state==='RECEIVER_VERIFIED'&&x.identity===discordWebhookProbeIdentity_(p);
  }catch(_){return false;}
}
