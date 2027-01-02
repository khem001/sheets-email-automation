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
    const watch=parse(get(p,'DISCORD_WEBHOOK_WATCH')),webhook={requested:get(p,'DISCORD_WEBHOOK_ACTIVE')==='true',active:get(p,'DISCORD_WEBHOOK_ACTIVE')==='true'&&!!get(p,'DISCORD_SHEET_ID')&&get(p,'DISCORD_WEBHOOK_SHEET_ID')===get(p,'DISCORD_SHEET_ID'),expiresAt:Number.isFinite(watch.current?.expires)?watch.current.expires:null,lastSync:Number(get(p,'DISCORD_WEBHOOK_LAST_SYNC'))||null,lastChanged:get(p,'DISCORD_WEBHOOK_LAST_CHANGED')==='true',error:/^(?:WATCH_HTTP_\d{3}|WATCH_SETUP_FAILED)$/.test(get(p,'DISCORD_WEBHOOK_ERROR'))?get(p,'DISCORD_WEBHOOK_ERROR'):null};
    return {welcomeDays:DiscordWelcomeDays_(p.DISCORD_WELCOME_DAYS),webhook,configured:!!get(p,'DISCORD_BOT_TOKEN'),botName:get(p,'DISCORD_BOT_NAME').slice(0,100),guildId:isId(get(p,'DISCORD_GUILD_ID'))?get(p,'DISCORD_GUILD_ID'):'',channels,sheetId:/^[A-Za-z0-9_-]{10,180}$/.test(get(p,'DISCORD_SHEET_ID'))?get(p,'DISCORD_SHEET_ID'):'',historySheetId:/^[A-Za-z0-9_-]{10,180}$/.test(get(p,'DISCORD_HISTORY_SHEET_ID'))?get(p,'DISCORD_HISTORY_SHEET_ID'):'',enabled:get(p,'DISCORD_ENABLED')==='true',schedulerError:!!get(p,'DISCORD_SCHEDULER_ERROR'),schedulerErrorCode:/^(?:SNAPSHOT|PREPARE|DISPATCH|RESULT|REPLAN|EDIT|UNKNOWN)_(?:(?:HISTORY|SBR|DISCORD|SCHEDULER|CALENDAR|MONTH|SHEET|TRIGGER|INVALID|RECEIPT|MISSING|MULTIPLE|WELCOME|RESULT|BOT|ROOM)_[A-Z0-9_]{1,100}|UNEXPECTED_ERROR)$/.test(get(p,'DISCORD_SCHEDULER_ERROR'))?get(p,'DISCORD_SCHEDULER_ERROR'):null,poll:{hours:Number.isInteger(hours)&&hours>=1&&hours<=168?hours:24,multiselect:get(p,'DISCORD_POLL_MULTI')==='true'},reaction:{hours:Number.isInteger(reactionHours)&&reactionHours>=1&&reactionHours<=168?reactionHours:24},trigger:{count:timers.length,ready:timers.length===1&&timers[0]===timer.id,nextAt:Number.isFinite(timer.at)&&timers.includes(timer.id)?timer.at:null}};
  }
  function history(p){
    return Object.keys(p).filter(k=>k.startsWith('DC_RECEIPT_')).map(k=>receipt(p[k])).filter(Boolean).sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
  }
  // Read-only projection of the current calendar; history counters remain independent.
  function overview(p,force){
    const configured=!!get(p,'DISCORD_SHEET_ID'),enabled=get(p,'DISCORD_ENABLED')==='true',now=Date.now();
    const empty={configured,enabled,available:false,tab:'',counts:null,rooms:[],next:null,errors:0};
    if(!configured)return empty;
    let data;try{data=d.calendar(force===true);}catch(e){return {...empty,unavailable:true};}
    const counts={sent:0,pending:0,ready:0,error:0,cancelled:0,review:0},byRoom=Object.fromEntries(roles.map(role=>[role,{role,total:0,sent:0}]));let next=null;
    for(const item of data.items){
      const r=receipt(p[d.receiptKey(item.key)]),state=r?.state||(item.deliveryEvidence||item.sourceError?'REVIEW_REQUIRED':'PENDING');let k;
      if(state==='SENT')k='sent';else if(['SENDING','PARTIAL','REVIEW_REQUIRED'].includes(state))k='review';
      else if(['REJECTED','EXPIRED'].includes(state))k='error';
      else if(state==='RETRY_LATER')k='pending';
      else if(!item.enabled)k='cancelled';else if(item.when<now-300000)k='error';else k='pending';
      counts[k]++;
      const room=byRoom[item.channel];if(room){room.total++;if(k==='sent')room.sent++;}
      // Next planned post, not a guarantee of trigger or delivery.
      if(item.enabled&&state==='PENDING'&&item.when>=now&&(!next||item.when<next.when))next={title:item.title,when:item.when,channel:item.channel};
    }
    return {configured,enabled,available:true,tab:data.tab,counts,rooms:Object.values(byRoom),next,errors:data.errors.length,total:data.items.length};
  }
  function read(view,force){
    d.authorize();
    const p=d.properties();
    if(view==='settings')return state(p);
    if(view==='dashboard'||view==='history'){
      const rows=history(p),counts={sent:0,review:0,other:0};
      for(const r of rows){if(r.state==='SENT')counts.sent++;else if(['SENDING','PARTIAL','REVIEW_REQUIRED'].includes(r.state))counts.review++;else counts.other++;}
      return view==='dashboard'?{counts,total:rows.length,configured:!!get(p,'DISCORD_SHEET_ID'),plan:overview(p,force)}:{items:rows.slice(0,100),total:rows.length};
    }
    if(view==='calendar'){
      if(!get(p,'DISCORD_SHEET_ID'))return {connected:false,items:[],errors:[]};
      const data=d.calendar(force===true);
      return {connected:true,tab:data.tab,errors:data.errors,items:data.items.map(i=>{
        const raw=parse(p[d.receiptKey(i.key)]),r=receipt(p[d.receiptKey(i.key)]);
        const recovery=typeof DiscordRecoveryMode_==='function'?DiscordRecoveryMode_(i,r?raw:null,Date.now()):null;
        return {recovery,managementState:raw.postManagement?.pending?'UNCERTAIN':raw.postManagement?.history?.slice(-1)[0]?.action==='DELETE'&&raw.postManagement.history.slice(-1)[0].outcome==='APPLIED'?'DELETED':null,reason:r?.reason||null,messageUrl:r?.messageId&&isId(raw.guildId)&&r.channelId?'https://discord.com/channels/'+raw.guildId+'/'+r.channelId+'/'+r.messageId:null,sheetId:get(p,'DISCORD_SHEET_ID'),key:i.key,when:i.when,channel:i.channel,format:i.format,title:i.title,enabled:i.enabled,state:r?r.state:i.deliveryEvidence||i.sourceError?'REVIEW_REQUIRED':i.table&&!i.enabled?'CANCELLED':'PENDING',locked:!!(r&&(r.messageId||r.pollId||['SENT','SENDING','PARTIAL','REVIEW_REQUIRED','REJECTED','EXPIRED'].includes(r.state))||!r&&i.deliveryEvidence),sourceError:i.sourceError||null,recurring:i.recurring===true,resultTarget:i.channel==='ACTIVITY'&&i.resultTarget?i.resultTarget:null,resultJob:i.channel==='ACTIVITY'&&r?r.resultJob:null};
      })};
    }
    throw Error('UNKNOWN_VIEW');
  }
  return {read};
}

function communityDiscordGetState(view,force){
  return CommunityDiscordReadModel_({
    authorize:discordCalendarOwner_,
    properties:()=>{const p=PropertiesService.getScriptProperties();return view==='settings'?p.getProperties():discordHistoryStore_(p).snapshot();},
    timers:()=>discordSchedulerTimer_().own().map(t=>t.id),
    calendar:refresh=>discordReadCalendar(refresh),
    receiptKey:discordDeliveryReceiptKey_
  }).read(view,force);
}
/** Sunday=0, Monday=1. Missing legacy setting defaults to weekdays; corrupt data fails closed. */
function DiscordWelcomeDays_(raw){
  if(raw===null||raw===undefined)return [1,2,3,4,5];
  try{const a=JSON.parse(raw);return Array.isArray(a)&&a.every(x=>Number.isInteger(x)&&x>=0&&x<=6)&&new Set(a).size===a.length?a.slice().sort((x,y)=>x-y):[];}catch(_){return [];}
}
function communityDiscordSetWelcomeDays(days){
  discordCalendarOwner_();
  if(!Array.isArray(days)||days.some(x=>!Number.isInteger(x)||x<0||x>6)||new Set(days).size!==days.length)throw Error('วันส่ง Welcome ไม่ถูกต้อง');
  const saved=days.slice().sort((a,b)=>a-b),p=PropertiesService.getScriptProperties();
  const changed=discordSchedulerLock_(()=>{const value=JSON.stringify(saved);if(p.getProperty('DISCORD_WELCOME_DAYS')===value)return false;p.setProperties({DISCORD_WELCOME_DAYS:value},false);return true;});
  if(changed&&p.getProperty('DISCORD_ENABLED')==='true'){
    try{discordSchedulerReplanV9_();}catch(e){discordAutomationFailClosed_('REPLAN_REQUIRED');return {days:saved,postingPaused:true};}
  }
  return {days:saved,postingPaused:false};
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


/** One authoritative Discord ledger. Existing property receipts remain readable.
 * No automatic deletion, no resend on storage failure, no token/member identities.
 * All callers that write are already serialized by the script lock. */
function DiscordHistoryLedger_(d){
  const rows=d.rows(),max=10000,keyOf=d.keyOf;
  if(!Array.isArray(rows)||rows.length>max)throw Error('HISTORY_CAPACITY_REVIEW');
  const index=new Map();
  function decode(pair){
    if(!Array.isArray(pair)||typeof pair[0]!=='string'||typeof pair[1]!=='string'||pair[1].length>45000)throw Error('HISTORY_ROW_INVALID');
    let r;try{r=JSON.parse(pair[1]);}catch(e){throw Error('HISTORY_ROW_INVALID');}
    if(!r||typeof r.key!=='string'||keyOf(r.key)!==pair[0]||!['SENT','SENDING','PARTIAL','REVIEW_REQUIRED','RETRY_LATER','REJECTED','EXPIRED'].includes(r.state))throw Error('HISTORY_ROW_INVALID');
    return r;
  }
  function proof(list){return d.hash(JSON.stringify(list));}
  if(d.proof()!==proof(rows))throw Error('HISTORY_INTEGRITY_REVIEW');
  for(let i=0;i<rows.length;i++){
    decode(rows[i]);if(index.has(rows[i][0]))throw Error('HISTORY_DUPLICATE_KEY');index.set(rows[i][0],i);
  }
  function compatible(old,r){
    if(!old)return;
    const pending=old.postManagement?.pending,last=r.postManagement?.history?.slice(-1)[0];
    const replacement=old.state==='SENT'&&r.state==='SENT'&&pending?.action==='REPOST'&&pending.previousMessageId===old.messageId&&last?.action==='REPOST'&&last.outcome==='APPLIED'&&last.token===pending.token&&last.previousMessageId===old.messageId&&last.newMessageId===r.messageId&&r.postManagement.pending===null&&JSON.stringify(r.postManagement.history.slice(0,-1))===JSON.stringify(old.postManagement.history||[])&&!old.pollId&&!old.resultJob&&/^\d{15,22}$/.test(r.messageId||'');
    if(old.key!==r.key||['signature','pollId'].some(k=>old[k]&&old[k]!==r[k])||old.messageId&&old.messageId!==r.messageId&&!replacement||old.state==='SENT'&&r.state!=='SENT')throw Error('HISTORY_LEGACY_CONFLICT');
  }
  function read(key){
    const k=keyOf(key),i=index.get(k),legacy=d.legacy(k);
    if(i===undefined)return legacy?JSON.parse(legacy):null;
    const r=decode(rows[i]);compatible(legacy?JSON.parse(legacy):null,r);return r;
  }
  function snapshot(props){
    const out={...props};
    for(const [k,i] of index){
      const r=decode(rows[i]);compatible(out[k]?JSON.parse(out[k]):null,r);out[k]=rows[i][1];
    }
    return out;
  }
  function write(key,r){
    const k=keyOf(key),pair=[k,JSON.stringify(r)];decode(pair);
    compatible(read(key),r);
    let i=index.get(k);
    if(i===undefined){i=rows.length;if(i>=max)throw Error('HISTORY_CAPACITY_REVIEW');}
    d.write(i+2,pair,r);
    // The proof is advanced only after an acknowledged and verified Sheets write.
    // If execution stops between these operations, the next read fails closed.
    const next=rows.slice();next[i]=pair;
    d.setProof(proof(next));
    rows[i]=pair;index.set(k,i);
  }
  return {read,snapshot,write};
}
function discordHistoryHeaders_(){
  return {
    'Discord History':['Receipt Key','Receipt JSON','Updated At','Status','Server ID','Channel ID','Message ID','Poll ID'],
    'Activity Results':['Receipt Key','Observed At','Participants','Reaction','Poll','Overlap','Result JSON'],
    'System Logs':['Receipt Key','Updated At','State','Reason']
  };
}
function discordHistoryPrivateBook_(id){
  const f=DriveApp.getFileById(id),owner=f.getOwner(),me=Session.getEffectiveUser().getEmail();
  if(!owner||!me||owner.getEmail().toLowerCase()!==me.toLowerCase()||f.getSharingAccess()!==DriveApp.Access.PRIVATE||f.getEditors().some(u=>u.getEmail().toLowerCase()!==me.toLowerCase())||f.getViewers().length)throw Error('HISTORY_PRIVATE_FILE_REQUIRED');
  return SpreadsheetApp.openById(id);
}
function discordHistoryTabs_(book,create){
  const tabs={},headers=discordHistoryHeaders_();
  for(const name of Object.keys(headers)){
    let tab=book.getSheetByName(name);
    if(!tab&&create){tab=book.insertSheet(name);tab.getRange(1,1,1,headers[name].length).setValues([headers[name]]);tab.setFrozenRows(1);}
    if(!tab||JSON.stringify(tab.getRange(1,1,1,headers[name].length).getValues()[0])!==JSON.stringify(headers[name]))throw Error('HISTORY_SCHEMA_REVIEW');
    tabs[name]=tab;
  }
  return tabs;
}
/** Project only verified status columns, never the Boolean control or source. */
function DiscordScheduleProjection_(r,item,formatTime){
  if(!item||item.key!==r.key||item.when!==r.when||item.format!==r.format||r.channelRole&&item.channel!==r.channelRole)return null;
  const link=r.messageId&&r.guildId&&r.channelId?'https://discord.com/channels/'+r.guildId+'/'+r.channelId+'/'+r.messageId:'';
  if(item.existingMessage&&item.existingMessage!==link){
    const last=r.postManagement?.history?.slice(-1)[0];
    if(last?.action!=='REPOST'||last.outcome!=='APPLIED'||last.newMessageId!==r.messageId||item.existingMessage!=='https://discord.com/channels/'+r.guildId+'/'+r.channelId+'/'+last.previousMessageId)return null;
  }
  if(item.recurring){
    const day=item.key.slice(-10);
    if(!r.recurring||item.docId!==r.docId||item.imageId!==r.imageId||item.lastDay&&item.lastDay>day)return null;
    const fields=[{col:5,value:r.state},{col:8,value:r.reason||''}];
    if(link&&r.sentAt)fields.push({col:6,value:formatTime(r.sentAt)},{col:7,value:link});
    return fields.map(({col,value})=>({updateCells:{range:{sheetId:item.sheetId,startRowIndex:item.row-1,endRowIndex:item.row,startColumnIndex:col,endColumnIndex:col+1},rows:[{values:[{userEnteredValue:{stringValue:String(value)}}]}],fields:'userEnteredValue'}}));
  }
  const snap=r.resultJob?.state==='READY'?r.resultJob.snapshot:null;
  const result=snap?['ผู้ร่วมกิจกรรม '+snap.participants+' คน','Reaction '+snap.reactionParticipants+' · Poll '+snap.pollParticipants+' · ซ้ำ '+snap.overlap,...(snap.answers||[]).map(a=>a.emoji+' '+a.text+': '+a.count),...(snap.reactions||[]).map(a=>a.emoji+' Reaction: '+a.count)].join('\n'):null;
  const reason=r.resultJob?.state==='REVIEW'?r.resultJob.reason:r.reason;
  const start=item.statusCol;
  if(!((start===8&&item.checkboxCol===7)||(start===7&&item.checkboxCol===12)))return null;
  const fields=[{col:start,value:r.state},{col:start+4,value:reason||''}];
  if(link){fields.push({col:start+2,value:link});if(r.sentAt)fields.push({col:start+1,value:formatTime(r.sentAt)});}
  if(result!==null)fields.push({col:start+3,value:result});
  return fields.map(({col,value})=>({updateCells:{range:{sheetId:item.sheetId,startRowIndex:item.row-1,endRowIndex:item.row,startColumnIndex:col,endColumnIndex:col+1},rows:[{values:[{userEnteredValue:{stringValue:String(value)}}]}],fields:'userEnteredValue'}}));
}
/** Check the exact original document identity and every projected value after the atomic batch. */
function DiscordScheduleProjectionVerify_(item,requests,block,linkOf){
  const start=item.recurring?2:5;
  if(!block||(block.startRow||0)!==item.row-1||(block.startColumn||0)!==start)throw Error('SBR_PROJECTION_VERIFY_REQUIRED');
  const cells=block.rowData?.[0]?.values||[];
  if(linkOf(cells[0],'doc')!==item.docId||item.recurring&&linkOf(cells[1],'image')!==item.imageId)throw Error('SBR_PROJECTION_IDENTITY_CHANGED');
  for(const request of requests){
    const u=request.updateCells,col=u.range.startColumnIndex,expected=u.rows[0].values[0].userEnteredValue.stringValue;
    const actual=cells[col-start]?.userEnteredValue?.stringValue??cells[col-start]?.formattedValue??'';
    if(actual!==expected)throw Error('SBR_PROJECTION_VERIFY_REQUIRED');
  }
}
/** Read the same authoritative A:B values used by the receipt write verification.
 * Avoid mixing SpreadsheetApp's cached grid with Sheets API writes in one execution. */
function DiscordHistoryReadPairs_(id,read){
  const result=read(id,"'Discord History'!A2:B",{valueRenderOption:'UNFORMATTED_VALUE'});
  const rows=result?.values??[];
  if(!Array.isArray(rows)||rows.length>10000)throw Error('HISTORY_CAPACITY_REVIEW');
  if(rows.some(row=>!Array.isArray(row)||row.length!==2||typeof row[0]!=='string'||typeof row[1]!=='string'))throw Error('HISTORY_ROW_INVALID');
  return rows;
}
function discordHistoryReadPairs_(id){
  return DiscordHistoryReadPairs_(id,(book,range,opts)=>Sheets.Spreadsheets.Values.get(book,range,opts));
}
function discordHistoryStore_(p){
  const id=p.getProperty('DISCORD_HISTORY_SHEET_ID'),legacy=k=>p.getProperty(k);
  if(!id)return {read:key=>JSON.parse(legacy(discordDeliveryReceiptKey_(key))||'null'),write:(key,r)=>p.setProperty(discordDeliveryReceiptKey_(key),JSON.stringify(r)),snapshot:()=>p.getProperties()};
  let ledger;
  function get(){
    if(p.getProperty('DISCORD_HISTORY_SHEET_ID')!==id)throw Error('HISTORY_SOURCE_CHANGED');
    if(ledger)return ledger;
    const book=discordHistoryPrivateBook_(id),tabs=discordHistoryTabs_(book,false);
    ledger=DiscordHistoryLedger_({
      rows:()=>discordHistoryReadPairs_(id),
      hash:discordDeliveryHash_,keyOf:discordDeliveryReceiptKey_,legacy,proof:()=>p.getProperty('DISCORD_HISTORY_PROOF_V1'),setProof:v=>p.setProperty('DISCORD_HISTORY_PROOF_V1',v),
      write:(row,pair,r)=>{
        const snap=r.resultJob?.state==='READY'?r.resultJob.snapshot:null,reason=r.resultJob?.state==='REVIEW'?r.resultJob.reason:r.reason;
        const projections={
          'Discord History':[...pair,r.updatedAt||0,r.state,r.guildId||r.resultSpec?.guildId||'',r.channelId||'',r.messageId||'',r.pollId||''],
          'Activity Results':snap?[pair[0],snap.observedAt,snap.participants,snap.reactionParticipants,snap.pollParticipants,snap.overlap,JSON.stringify(snap)]:[],
          'System Logs':reason?[pair[0],r.updatedAt||0,r.resultJob?.state==='REVIEW'?'RESULT_REVIEW':r.state,String(reason).slice(0,100)]:[]
        };
        const requests=[];let projected=null;
        if(p.getProperty('DISCORD_SOURCE_LAYOUT')==='SBR_TABLE_V1'&&r.key.startsWith(id+'|')&&Number.isFinite(r.when)){
          let project=null,item=null;
          try{item=discordCalendarReader_().read(id,r.when,{key:r.key}).items.find(i=>i.key===r.key);project=DiscordScheduleProjection_(r,item,t=>Utilities.formatDate(new Date(t),'Asia/Bangkok','yyyy-MM-dd HH:mm:ss'));}
          catch(e){}
          if(project){requests.push(...project);projected={item,requests:project};}
          else projections['System Logs']=[pair[0],r.updatedAt||0,r.state,'TABLE_ROW_REVIEW'+(reason?' / '+String(reason).slice(0,65):'')];
        }
        for(const [name,tab] of Object.entries(tabs)){
          if(tab.getMaxRows()<row)requests.push({appendDimension:{sheetId:tab.getSheetId(),dimension:'ROWS',length:Math.max(100,row-tab.getMaxRows())}});
          const width=discordHistoryHeaders_()[name].length,values=Array.from({length:width},(_,i)=>{const v=projections[name][i];return v===undefined?{}:{userEnteredValue:typeof v==='number'?{numberValue:v}:{stringValue:String(v)}};});
          requests.push({updateCells:{range:{sheetId:tab.getSheetId(),startRowIndex:row-1,endRowIndex:row,startColumnIndex:0,endColumnIndex:width},rows:[{values}],fields:'userEnteredValue'}});
        }
        Sheets.Spreadsheets.batchUpdate({requests},id);
        const checked=Sheets.Spreadsheets.Values.get(id,"'Discord History'!A"+row+":B"+row,{valueRenderOption:'UNFORMATTED_VALUE'}).values?.[0];
        if(JSON.stringify(checked)!==JSON.stringify(pair))throw Error('HISTORY_WRITE_VERIFY_REQUIRED');
        if(projected){
          const item=projected.item,range="'"+item.tab.replace(/'/g,"''")+"'!"+(item.recurring?'C'+item.row+':I'+item.row:'F'+item.row+':M'+item.row);
          const checkedRow=discordSheetsRead_(id,'sheets(properties(sheetId),data(startRow,startColumn,rowData(values(formattedValue,userEnteredValue,hyperlink,chipRuns,textFormatRuns,userEnteredFormat(textFormat(link))))))',[range],'RECEIPT_READBACK');
          if(checkedRow.sheets?.length!==1||checkedRow.sheets[0].properties.sheetId!==item.sheetId)throw Error('SBR_PROJECTION_VERIFY_REQUIRED');
          DiscordScheduleProjectionVerify_(item,projected.requests,checkedRow.sheets[0].data?.[0],discordCalendarReader_().cellLink);
        }
      }
    });
    return ledger;
  }
  const scoped=key=>typeof key==='string'&&key.startsWith(id+'|');
  return {read:key=>scoped(key)?get().read(key):null,write:(key,r)=>{if(!scoped(key)||r.key!==key)throw Error('HISTORY_SOURCE_CHANGED');return get().write(key,r);},snapshot:()=>get().snapshot(p.getProperties())};
}
/** Verify an inactive workbook using its archived proof, without touching its receipts. */
function discordHistoryVerifyBook_(id,proof){
  const book=discordHistoryPrivateBook_(id);discordHistoryTabs_(book,false);
  const ledger=DiscordHistoryLedger_({rows:()=>discordHistoryReadPairs_(id),hash:discordDeliveryHash_,keyOf:discordDeliveryReceiptKey_,proof:()=>proof,legacy:()=>null});
  const snapshot=ledger.snapshot({});
  if(Object.values(snapshot).some(raw=>!JSON.parse(raw).key.startsWith(id+'|')))throw Error('HISTORY_SOURCE_CHANGED');
  return snapshot;
}
/** Prepare one atomic property update. Each workbook retains its own proof and receipts. */
function DiscordHistorySourceChange_(p,id,d){
  if(p.getProperty('DISCORD_ENABLED')==='true')throw Error('HISTORY_PAUSE_REQUIRED');
  const prior=p.getProperty('DISCORD_HISTORY_SHEET_ID'),active=p.getProperty('DISCORD_HISTORY_PROOF_V1');
  const archive=k=>'DISCORD_HISTORY_ARCHIVE_'+d.hash(k);
  const changes={};
  if(prior){
    if(!/^[a-f0-9]{64}$/.test(active||''))throw Error('HISTORY_INTEGRITY_REVIEW');
    const snapshot=d.verify(prior,active);
    if(prior===id)return {DISCORD_HISTORY_PROOF_V1:active};
    if(Object.values(snapshot).some(raw=>{const r=JSON.parse(raw);return ['SENDING','PARTIAL','RETRY_LATER'].includes(r.state)||r.resultJob?.state==='READING';}))throw Error('HISTORY_PENDING_REVIEW');
    changes[archive(prior)]=active;
  }
  const saved=p.getProperty(archive(id));
  if(saved){
    if(!/^[a-f0-9]{64}$/.test(saved))throw Error('HISTORY_INTEGRITY_REVIEW');
    d.verify(id,saved);
  }
  const proof=saved||d.initialize();
  if(!/^[a-f0-9]{64}$/.test(proof||''))throw Error('HISTORY_INTEGRITY_REVIEW');
  if(prior){
    d.clearTimers();
    // Never carry the selected destination into another workbook.
    changes.DISCORD_GUILD_ID='';
    changes.DISCORD_CHANNEL_MAP='{}';
  }
  changes.DISCORD_HISTORY_PROOF_V1=proof;
  return changes;
}
/** First connection only: refuse unknown receipts, never reset a proof. */
function discordHistoryConnectTable_(p,id,book){
  for(const [name,header] of Object.entries(discordHistoryHeaders_())){
    const t=book.getSheetByName(name);
    if(t&&(t.getLastRow()>1||JSON.stringify(t.getRange(1,1,1,header.length).getValues()[0])!==JSON.stringify(header)))throw Error('HISTORY_SCHEMA_REVIEW');
  }
  discordHistoryTabs_(book,true);SpreadsheetApp.flush();
  return discordDeliveryHash_('[]');
}
