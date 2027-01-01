/** Isolated read-only calendar candidate. Requires Advanced Sheets service before integration. No posting or trigger. */
function DiscordCalendarReader_(core, deps) {
  'use strict';
  const idPattern=/^[A-Za-z0-9_-]{10,180}$/;
  function idFromUrl(raw,kind) {
    const s=String(raw||'').trim();
    let m;
    if(kind==='doc')m=s.match(/^https:\/\/docs\.google\.com\/document\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]{10,180})(?:[/?#]|$)/);
    else m=s.match(/^https:\/\/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{10,180})(?:[/?#]|$)/)||s.match(/^https:\/\/drive\.google\.com\/open\?id=([A-Za-z0-9_-]{10,180})(?:[&#]|$)/);
    if(!m)throw Error(kind==='doc'?'INVALID_DOC_LINK':'INVALID_IMAGE_LINK');
    return m[1];
  }
  function cellLink(cell,kind) {
    const c=cell||{}, links=[];
    for(const r of c.chipRuns||[]){const u=r.chip&&r.chip.richLinkProperties&&r.chip.richLinkProperties.uri;if(u)links.push(u);}
    for(const r of c.textFormatRuns||[]){const u=r.format&&r.format.link&&r.format.link.uri;if(u)links.push(u);}
    if(c.hyperlink)links.push(c.hyperlink);
    if(c.userEnteredFormat&&c.userEnteredFormat.textFormat&&c.userEnteredFormat.textFormat.link)links.push(c.userEnteredFormat.textFormat.link.uri);
    const s=(c.userEnteredValue||{}).stringValue||c.formattedValue||'';
    if(/^https:\/\//.test(s.trim()))links.push(s.trim());
    const ids=[...new Set(links.filter(Boolean).map(u=>idFromUrl(u,kind)))];
    if(ids.length!==1)throw Error(ids.length?'MULTIPLE_FILE_LINKS':kind==='doc'?'MISSING_DOC_LINK':'MISSING_IMAGE_LINK');
    return ids[0];
  }
  function dayValue(c) {
    const n=c&&c.effectiveValue&&c.effectiveValue.numberValue;
    return n===undefined?String(c&&c.formattedValue||'').trim():String(n);
  }
  function has(c){return !!(c&&(c.formattedValue||c.hyperlink||(c.chipRuns||[]).length||(c.textFormatRuns||[]).length||c.userEnteredValue));}
  // A single recurring source row, immutable occurrence identity per Bangkok civil day.
  function readWelcome(workbook,now,selected,options={}){
    const result={items:[],errors:[]},err=code=>{result.errors.push({tab:'Welcome',row:2,code,blocking:false});return result;};
    if(!selected)return result;
    if(selected.gridProperties?.columnCount<9)return err('WELCOME_SETUP_REQUIRED');
    const grid=[];
    for(const block of deps.cells(workbook,'Welcome')){
      if((block.startColumn||0)!==0)return err('WELCOME_LAYOUT_INVALID');
      (block.rowData||[]).forEach((r,i)=>{grid[(block.startRow||0)+i]=r.values||[];});
    }
    const val=c=>String(c?.formattedValue??c?.userEnteredValue?.stringValue??'').trim(),row=grid[1]||[];
    if(DiscordWelcomeHeaders_().some((h,i)=>val(grid[0]?.[i])!==h)||grid.slice(2).some(r=>r?.slice(0,5).some(has)))return err('WELCOME_LAYOUT_INVALID');
    const title=val(row[0]),checked=row[4]?.userEnteredValue?.boolValue;
    const table=(selected.tables||[]).find(t=>{const g=t.range||{};return 1>(g.startRowIndex||0)&&1<g.endRowIndex&&4>=(g.startColumnIndex||0)&&4<g.endColumnIndex;});
    const typed=table?.columnProperties?.find(c=>(c.columnIndex||0)===4-(table.range.startColumnIndex||0));
    const checkboxKind=table?(typed?.columnType==='BOOLEAN'?'TABLE_BOOLEAN':'TABLE_INVALID'):'CELL';
    const valid=typeof checked==='boolean'&&(checkboxKind==='TABLE_BOOLEAN'||checkboxKind==='CELL'&&row[4]?.dataValidation?.condition?.type==='BOOLEAN'&&!(row[4].dataValidation.condition.values||[]).length);
    if(!title||!valid)return err('WELCOME_SETUP_REQUIRED');
    // Bangkok civil weekdays; retain today's occurrence and the next selected day, even across a week/month.
    const allowed=deps.welcomeDays?deps.welcomeDays():[1,2,3,4,5];
    const selectedDay=ms=>{const d=core.monthAt(ms);return allowed.includes(new Date(Date.UTC(d.year,d.month-1,d.day)).getUTCDay());};
    const days=[];
    if(selectedDay(now))days.push(now);
    if(!options.key)for(let offset=1;offset<=7;offset++){const ms=now+offset*86400000;if(selectedDay(ms)){days.push(ms);break;}}
    if(!days.length)return result;
    let docId=null,imageId=null,sourceError=null;
    try{docId=cellLink(row[2],'doc');imageId=cellLink(row[3],'image');}catch(e){sourceError=e.message;}
    const lastSent=val(row[6]),lastLink=val(row[7]),lastDay=lastSent.match(/^(\d{4}-\d{2}-\d{2})(?: |$)/)?.[1]||null;
    for(const ms of days){
      const m=core.monthAt(ms),day=DiscordWelcomeDay_(core,ms),key=workbook+'|WELCOME_'+day;
      if(options.key&&options.key!==key)continue;
      let when;
      try{when=DiscordScheduleWhen_({formattedValue:day},row[1],m);}catch(e){return err('WELCOME_TIME_REQUIRED');}
      const deliveryEvidence=!!((lastSent||lastLink)&&(!lastDay||lastDay>=day));
      result.items.push({key,row:2,sheetId:selected.sheetId,tab:'Welcome',when,channel:'WELCOME',format:1,title,docId,imageId,enabled:checked===true,sourceError,deliveryEvidence,existingMessage:lastDay===day?lastLink:'',lastDay,checkboxKind,table:true,recurring:true});
    }
    if(sourceError)err(sourceError);
    return result;
  }
  function readSchedule(workbook,now,options={}) {
    if(typeof workbook!=='string'||!idPattern.test(workbook))throw Error('INVALID_WORKBOOK');
    const metadata=deps.tabs(workbook),welcome=metadata.find(t=>t.title==='Welcome');
    if(options.key&&options.key.startsWith(workbook+'|WELCOME_')){
      const r=readWelcome(workbook,now,welcome,options);return {tab:'Welcome',...r};
    }
    const tab=DiscordScheduleMonth_(core,metadata.map(t=>t.title),now),selected=metadata.find(t=>t.title===tab);
    const blocks=deps.cells(workbook,tab),errors=[],items=[],ids=new Map(),month=core.monthAt(now);
    const val=c=>c?.formattedValue??c?.effectiveValue?.stringValue??String(c?.effectiveValue?.numberValue??'');
    const entered=c=>c?.userEnteredValue||{}, checkbox=c=>entered(c).boolValue;
    let header=false,checkboxCol=null;
    for(const block of blocks){
      if((block.startColumn||0)!==0)throw Error('UNEXPECTED_GRID_RANGE');
      (block.rowData||[]).forEach((r,index)=>{
        const row=(block.startRow||0)+index+1,v=r.values||[];
        if(row===1){
          const headers=DiscordScheduleHeaders_(),legacy=[...headers.slice(0,7),...headers.slice(8),headers[7]];
          const matches=hs=>hs.every((h,i)=>String(val(v[i])).trim()===h);
          checkboxCol=matches(headers)?7:matches(legacy)?12:null;
          if(checkboxCol===null)throw Error('SBR_TABLE_HEADER_REQUIRED');
          header=true;return;
        }
        if(checkboxCol===null)throw Error('SBR_TABLE_HEADER_REQUIRED');
        const statusCol=checkboxCol===7?8:7;
        if(!v.slice(0,7).some(has)&&!v.slice(statusCol,statusCol+5).some(has))return;
        const table=(selected.tables||[]).find(t=>{const g=t.range||{};return row-1>(g.startRowIndex||0)&&row-1<g.endRowIndex&&checkboxCol>=(g.startColumnIndex||0)&&checkboxCol<g.endColumnIndex;});
        const typedColumn=table?.columnProperties?.find(c=>(c.columnIndex||0)===checkboxCol-(table.range.startColumnIndex||0));
        const checkboxKind=table?(typedColumn?.columnType==='BOOLEAN'?'TABLE_BOOLEAN':'TABLE_INVALID'):'CELL';
        const enabled=checkbox(v[checkboxCol])===true, validCheckbox=typeof checkbox(v[checkboxCol])==='boolean'&&(checkboxKind==='TABLE_BOOLEAN'||checkboxKind==='CELL'&&v[checkboxCol]?.dataValidation?.condition?.type==='BOOLEAN'&&!(v[checkboxCol].dataValidation.condition.values||[]).length);
        let when=null,docId=null;
        try{
          docId=cellLink(v[5],'doc');ids.set(docId,(ids.get(docId)||0)+1);
          when=DiscordScheduleWhen_(v[0],v[1],month);
          const format=Number(val(v[4])),channel=core.channel(String(val(v[2]))),title=String(val(v[3])).trim();
          if(![1,2,3].includes(format)||!title)throw Error('INVALID_FORMAT_OR_TITLE');
          let imageId=null,sourceError=null;
          if(format!==3){try{imageId=cellLink(v[6],'image');}catch(e){sourceError=e.message;}}
          if(!validCheckbox)sourceError='CHECKBOX_REQUIRED';
          const status=String(val(v[statusCol])).trim();
          const deliveryEvidence=!!(status&&!['PENDING','รอส่ง','ยังไม่ส่ง','CANCELLED','ปิดใช้งาน'].includes(status))||v.slice(statusCol+1,statusCol+4).some(has);
          const item={key:workbook+'|'+docId,row,sheetId:selected.sheetId,tab,when,channel,format,title,docId,imageId,enabled:validCheckbox&&enabled,sourceError,deliveryEvidence,existingMessage:String(val(v[statusCol+2])).trim(),checkboxKind,checkboxCol,statusCol,table:true};
          if(channel==='ACTIVITY')item.resultTarget={status:'READY',kind:'SBR_TABLE',joiner:(statusCol===8?'L':'K')+row,joinerOccupied:has(v[statusCol+3])};
          items.push(item);
          if(sourceError)errors.push({row,code:sourceError,blocking:false});
        }catch(e){errors.push({row,code:String(e.message||'INVALID_ROW').slice(0,120),blocking:enabled&&(when===null||when+300000>=now)});}
      });
    }
    if(!header)throw Error('SBR_TABLE_HEADER_REQUIRED');
    const accepted=items.filter(i=>{
      if(ids.get(i.docId)!==1){errors.push({row:i.row,code:'DUPLICATE_DOC',blocking:i.enabled&&i.when+300000>=now});return false;}
      return !options.key||options.key===i.key;
    });
    if(!options.key&&welcome){const daily=readWelcome(workbook,now,welcome);accepted.push(...daily.items);errors.push(...daily.errors);}
    accepted.sort((a,b)=>a.when-b.when||a.row-b.row);
    return {tab,items:accepted,errors};
  }
  function read(workbook,now,options={}) {
    if(deps.scheduleTable)return readSchedule(workbook,now,options);
    if(typeof workbook!=='string'||!idPattern.test(workbook))throw Error('INVALID_WORKBOOK');
    const metadata=deps.tabs(workbook);
    const tab=core.findTab(metadata.map(t=>t.title),now);
    const selected=metadata.find(t=>t.title===tab);
    const blocks=deps.cells(workbook,tab);
    const raw=[],errors=[],ids=new Map(),titleCache=new Map();
    for(const block of blocks){
      if((block.startColumn||0)!==23)throw Error('UNEXPECTED_GRID_RANGE');
      (block.rowData||[]).forEach((r,index)=>{
        const row=(block.startRow||0)+index+1, v=r.values||[],x=v[0],y=v[1],z=v[2];
        if(!has(y)&&!has(z))return;
        const day=dayValue(x);
        if(/^(?:day|วันที่|วันที่ลง|วัน|date)$/i.test(day))return;
        if(/^[123]$/.test(day)&&!has(z)&&/^copy(?:\s*\+\s*รูป(?:\s*\+\s*โพล)?)?$/i.test(String(y&&y.formattedValue||'').trim())&&!(y.chipRuns||[]).length&&!y.hyperlink&&!(y.textFormatRuns||[]).length)return;
        try{
          const docId=cellLink(y,'doc');
          const entry={row,day,docId,z};
          raw.push(entry);
          ids.set(docId,(ids.get(docId)||0)+1);
        }catch(e){errors.push({row,code:e.message});}
      });
    }
    const items=[];
    for(const r of raw){
      if(options.key&&workbook+'|'+r.docId!==options.key)continue;
      if(ids.get(r.docId)!==1){errors.push({row:r.row,code:'DUPLICATE_DOC'});continue;}
      try{
        const d=core.monthAt(now), day=Number(r.day);
        if(!/^\d{1,2}$/.test(r.day)||day<1||day>new Date(Date.UTC(d.year,d.month,0)).getUTCDate())throw Error('INVALID_DAY');
        // Use actual Drive metadata, not a potentially stale chip label. Dispatch must recheck the title.
        if(!titleCache.has(r.docId))titleCache.set(r.docId,deps.docTitle(r.docId));
        const docTitle=titleCache.get(r.docId);
        const format=String(docTitle).match(/^\s*([123])\s*\//);
        if(!format)throw Error('INVALID_DOC_TITLE');
        const imageId=format[1]==='3'?null:cellLink(r.z,'image');
        const key=workbook+'|'+r.docId;
        const item=core.row({day:r.day,docTitle,docId:r.docId,imageId,enabled:deps.enabled(key)},now);
        items.push({...item,key,row:r.row,sheetId:selected.sheetId});
      }catch(e){errors.push({row:r.row,code:String(e.message||'INVALID_ROW').slice(0,120)});}
    }
    items.sort((a,b)=>a.when-b.when||a.row-b.row);
    // Result coordinates are advisory and resolved only on an explicit calendar preview.
    // Never add these reads to dispatch/scheduler or write cells during preview.
    if(deps.resultGrid&&items.some(i=>i.channel==='ACTIVITY')){
      let mapper=null;
      try{mapper=DiscordActivityResultMapper_(deps.resultGrid(workbook,selected),core.monthAt(now));}catch(e){}
      for(const item of items.filter(i=>i.channel==='ACTIVITY')){
        const day=core.monthAt(item.when).day;
        try{
          if(items.filter(i=>i.channel==='ACTIVITY'&&core.monthAt(i.when).day===day).length!==1)throw Error('MULTIPLE_ACTIVITY_POSTS');
          if(!mapper)throw Error('RESULT_LAYOUT_UNAVAILABLE');
          item.resultTarget=mapper.resolve(item);
        }catch(e){item.resultTarget={status:'REVIEW',reason:String(e.message||'RESULT_LAYOUT_UNAVAILABLE').slice(0,80)};}
      }
    }
    return {tab,items,errors};
  }
  return {idFromUrl,cellLink,read};
}

/** Native monthly SBR Discord table. Dates are Bangkok civil dates, not Doc-title guesses. */
function DiscordWelcomeHeaders_(){return ['หัวข้อ','เวลา','Link File Copy','Link File Pic','เปิดใช้งาน','สถานะการส่งล่าสุด','วันและเวลาที่ส่งล่าสุด','ลิงก์ข้อความล่าสุด','ข้อผิดพลาด'];}
function DiscordWelcomeDay_(core,ms){const d=core.monthAt(ms);return d.year+'-'+String(d.month).padStart(2,'0')+'-'+String(d.day).padStart(2,'0');}
function DiscordScheduleHeaders_(){return ['วันที่','เวลากำหนดส่ง','ห้อง','หัวข้อ','รูปแบบ','Link File Copy','Link File Pic','เปิดใช้งาน','สถานะ','เวลาส่งจริง','ลิงก์โพสต์ Discord','ผลโพล','ข้อผิดพลาด'];}
function DiscordScheduleMonth_(core,names,ms){
  const d=core.monthAt(ms),name=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.month-1]+' '+d.year;
  const found=names.filter(x=>x===name);if(found.length!==1)throw Error('SBR_MONTH_TAB_REQUIRED: '+name);return name;
}
function DiscordScheduleWhen_(dateCell,timeCell,month){
  const dv=dateCell?.effectiveValue?.numberValue,tv=timeCell?.effectiveValue?.numberValue;
  let y,m,d,h,min;
  if(Number.isInteger(dv)){
    const date=new Date(Date.UTC(1899,11,30)+dv*86400000);y=date.getUTCFullYear();m=date.getUTCMonth()+1;d=date.getUTCDate();
  }else{
    const s=String(dateCell?.formattedValue||'').trim(),iso=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/),thai=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if(iso){y=+iso[1];m=+iso[2];d=+iso[3];}else if(thai){d=+thai[1];m=+thai[2];y=+thai[3];}else throw Error('INVALID_SCHEDULE_DATE');
  }
  if(y!==month.year||m!==month.month||d<1||d>new Date(Date.UTC(y,m,0)).getUTCDate())throw Error('INVALID_SCHEDULE_DATE');
  if(typeof tv==='number'){
    const minutes=Math.round(tv*1440);
    if(tv<0||tv>=1||Math.abs(minutes-tv*1440)>0.00001)throw Error('INVALID_SCHEDULE_TIME');
    h=Math.floor(minutes/60);min=minutes%60;
  }else{
    const match=String(timeCell?.formattedValue||'').trim().match(/^(\d{1,2}):(\d{2})$/);
    if(!match)throw Error('INVALID_SCHEDULE_TIME');h=+match[1];min=+match[2];
  }
  if(h>23||min>59)throw Error('INVALID_SCHEDULE_TIME');
  return Date.UTC(y,m-1,d,h,min)-7*3600000;
}
function discordCalendarOwner_(){
  const a=Session.getActiveUser().getEmail(),b=Session.getEffectiveUser().getEmail();
  if(!a||!b||a.toLowerCase()!==b.toLowerCase())throw Error('ไม่มีสิทธิ์จัดการ Discord');
}
/** Use the current Google Sheets v4 REST schema for native tables and file chips.
 * Keep OAuth on Google's fixed API origin. No relay, no writes, no secret in diagnostics. */
function DiscordSheetsRead_(id,fields,ranges,stage,fetcher,token){
  if(typeof id!=='string'||!/^[A-Za-z0-9_-]{10,180}$/.test(id)||!['TABLE_METADATA','SCHEDULE_CELLS','WELCOME_CELLS','RECEIPT_READBACK'].includes(stage))throw Error('SBR_SHEETS_READ_INVALID');
  let depth=0;
  for(const ch of fields){if(ch==='(')depth++;else if(ch===')'&&--depth<0)throw Error('SBR_SHEETS_'+stage+'_FIELD_MASK_INVALID');}
  if(!fields||depth!==0)throw Error('SBR_SHEETS_'+stage+'_FIELD_MASK_INVALID');
  const url='https://sheets.googleapis.com/v4/spreadsheets/'+encodeURIComponent(id)+'?fields='+encodeURIComponent(fields)+(ranges||[]).map(r=>'&ranges='+encodeURIComponent(r)).join('');
  let response;try{response=fetcher(url,{method:'get',headers:{Authorization:'Bearer '+token},muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true});}catch(_){throw Error('SBR_SHEETS_'+stage+'_NETWORK');}
  const status=response.getResponseCode();
  let body;try{body=JSON.parse(response.getContentText());}catch(_){throw Error('SBR_SHEETS_'+stage+'_HTTP_'+status+'_INVALID_RESPONSE');}
  if(status!==200){
    const reason=String(body?.error?.status||'');
    const msg=String(body?.error?.message||'');
    const detail=/invalid field selection|invalid field mask|cannot find field|unknown field/i.test(msg)?'_FIELD_MASK':/unable to parse range|range exceeds grid limits|invalid range/i.test(msg)?'_RANGE':'';
    throw Error('SBR_SHEETS_'+stage+'_HTTP_'+status+(/^[A-Z_]{1,50}$/.test(reason)?'_'+reason:'')+detail);
  }
  if(!body||!Array.isArray(body.sheets))throw Error('SBR_SHEETS_'+stage+'_INVALID_RESPONSE');
  return body;
}
function discordSheetsRead_(id,fields,ranges,stage){
  return DiscordSheetsRead_(id,fields,ranges,stage,(url,opts)=>UrlFetchApp.fetch(url,opts),ScriptApp.getOAuthToken());
}
function discordCalendarReader_(options={}){
  return DiscordCalendarReader_(CommunityDiscordCore(),{
    scheduleTable:true,
    welcomeDays:()=>DiscordWelcomeDays_(PropertiesService.getScriptProperties().getProperty('DISCORD_WELCOME_DAYS')),
    tabs:id=>(discordSheetsRead_(id,'sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)),tables(range,columnProperties(columnIndex,columnType)))',[],'TABLE_METADATA').sheets||[]).map(s=>({...s.properties,tables:s.tables||[]})),
    cells:(id,tab)=>{
      const result=discordSheetsRead_(id,'sheets(data(startRow,startColumn,rowData(values(formattedValue,effectiveValue,userEnteredValue,hyperlink,chipRuns,textFormatRuns,userEnteredFormat(textFormat(link)),dataValidation))))',["'"+tab.replace(/'/g,"''")+"'!"+(tab==='Welcome'?'A:I':'A:M')],tab==='Welcome'?'WELCOME_CELLS':'SCHEDULE_CELLS');
      if(!result.sheets||result.sheets.length!==1)throw Error('MONTH_READ_FAILED');
      return result.sheets[0].data||[];
    }
  });
}
function discordCalendarOptOutKey_(key){
  return 'DC_OPT_OUT_'+Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,key,Utilities.Charset.UTF_8).map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('');
}
function discordReadCalendar(forceRefresh){
  discordCalendarOwner_();
  const id=PropertiesService.getScriptProperties().getProperty('DISCORD_SHEET_ID');
  if(!id)throw Error('ยังไม่ได้เชื่อมชีตปฏิทิน');
  try{return discordCalendarReader_({preview:true,refresh:forceRefresh===true}).read(id,Date.now());}catch(e){throw Error('ไม่สามารถอ่านปฏิทินเดือนปัจจุบันได้');}
}
function discordSetCalendarSource(id){
  discordCalendarOwner_();
  if(typeof id!=='string'||!/^[A-Za-z0-9_-]{10,180}$/.test(id))throw Error('INVALID_WORKBOOK');
  const data=discordSchedulerLock_(()=>{
    const p=PropertiesService.getScriptProperties();
    if(p.getProperty('DISCORD_ENABLED')==='true')throw Error('หยุดโพสต์ก่อนเปลี่ยนแหล่งข้อมูล');
    const prior=p.getProperty('DISCORD_SHEET_ID'),historyId=p.getProperty('DISCORD_HISTORY_SHEET_ID');
    if(prior!==historyId&&(prior||historyId))throw Error('HISTORY_MIGRATION_REQUIRED');
    if(prior&&prior!==id&&Object.keys(p.getProperties()).some(k=>k.startsWith('DC_RECEIPT_')))throw Error('RECEIPT_MIGRATION_REQUIRED');
    if(registeredTabs_(p.getProperties()).some(t=>t.id===id))throw Error('DISCORD_EMAIL_SOURCE_CONFLICT');
    const book=discordHistoryPrivateBook_(id);
    const result=discordCalendarReader_().read(id,Date.now());
    const changes=DiscordHistorySourceChange_(p,id,{
      hash:discordDeliveryHash_,
      verify:(source,proof)=>discordHistoryVerifyBook_(source,proof),
      initialize:()=>discordHistoryConnectTable_(p,id,book),
      clearTimers:discordAutomationClearTimers_
    });
    p.setProperties({...changes,DISCORD_SHEET_ID:id,DISCORD_HISTORY_SHEET_ID:id,DISCORD_SOURCE_LAYOUT:'SBR_TABLE_V1',DISCORD_ENABLED:'false'},false);
    return result;
  });
  discordAutomationCleanupIfOff_();return data;
}
function discordSetPostEnabled(key,enabled){
  discordCalendarOwner_();
  if(typeof enabled!=='boolean')throw Error('สถานะไม่ถูกต้อง');
  const state=discordSchedulerLock_(()=>{
    const p=PropertiesService.getScriptProperties(),id=p.getProperty('DISCORD_SHEET_ID');
    if(!id||p.getProperty('DISCORD_SOURCE_LAYOUT')!=='SBR_TABLE_V1')throw Error('เชื่อมไฟล์ SBR Discord ก่อน');
    if(typeof key!=='string'||!key.startsWith(id+'|')||! /^[A-Za-z0-9_-]{10,180}$/.test(key.slice(id.length+1)))throw Error('รหัสโพสต์ไม่ถูกต้อง');
    const receipt=discordHistoryStore_(p).read(key);
    if(receipt&&(receipt.messageId||receipt.pollId||['SENT','SENDING','REVIEW_REQUIRED','PARTIAL','REJECTED','EXPIRED'].includes(receipt.state)))throw Error('โพสต์นี้มีหลักฐานการส่งแล้วหรืออยู่ระหว่างตรวจสอบ');
    const now=Date.now(),all=discordCalendarReader_().read(id,now),item=all.items.find(i=>i.key===key);
    if(!item||item.deliveryEvidence&&!receipt)throw Error('ไม่พบโพสต์ที่แก้ไขได้');
    if(item.checkboxKind==='TABLE_INVALID')throw Error('SBR_CHECKBOX_COLUMN_TYPE_REQUIRED');
    const cell={userEnteredValue:{boolValue:enabled}};
    if(item.checkboxKind!=='TABLE_BOOLEAN')cell.dataValidation={condition:{type:'BOOLEAN'},strict:true,showCustomUi:true};
    const request={updateCells:{range:{sheetId:item.sheetId,startRowIndex:item.row-1,endRowIndex:item.row,startColumnIndex:item.recurring?4:item.checkboxCol,endColumnIndex:item.recurring?5:item.checkboxCol+1},rows:[{values:[cell]}],fields:item.checkboxKind==='TABLE_BOOLEAN'?'userEnteredValue':'userEnteredValue,dataValidation'}};
    Sheets.Spreadsheets.batchUpdate({requests:[request]},id);
    const confirmed=discordCalendarReader_().read(id,item.when,{key}).items.find(i=>i.key===key);
    if(!confirmed||confirmed.row!==item.row||confirmed.checkboxCol!==item.checkboxCol||confirmed.enabled!==enabled||confirmed.deliveryEvidence&&!receipt)throw Error('CHECKBOX_WRITE_REVIEW_REQUIRED');
    return receipt?.state||(confirmed.sourceError?'REVIEW_REQUIRED':enabled?'PENDING':'CANCELLED');
  });
  if(PropertiesService.getScriptProperties().getProperty('DISCORD_ENABLED')==='true'){
    try{discordSchedulerReplanV9_();}
    catch(e){discordAutomationFailClosed_('REPLAN_REQUIRED');return {key,enabled,state,postingPaused:true};}
  }
  return {key,enabled,state};
}
/** Explicit refresh after API-based plan imports (Google API edits do not invoke onEdit). */
function discordRefreshSchedule(){
  discordCalendarOwner_();
  if(PropertiesService.getScriptProperties().getProperty('DISCORD_ENABLED')==='true'){
    try{discordSchedulerReplanV9_();}catch(e){discordAutomationFailClosed_('REPLAN_REQUIRED');throw Error('หยุดการโพสต์ชั่วคราว · ตรวจสอบกำหนดการก่อนเปิดใหม่');}
  }
  return {ok:true};
}

/** Preview cache is advisory only: scheduling and dispatch never consume it. */
function DiscordCalendarTitleLoader_(d){
  return function(id){
    const key='dc_title_v9:'+id;
    if(d.cache&&!d.refresh){try{const value=d.cache.get(key);if(value!==null&&value!==undefined){const parsed=JSON.parse(value);if(typeof parsed==='string'&&parsed.length>0&&parsed.length<=2048)return parsed;}}catch(e){}}
    const title=d.load(id);
    if(typeof title!=='string'||!title.trim())throw Error('INVALID_DOC_TITLE');
    if(d.cache&&title.length<=2048){try{d.cache.put(key,JSON.stringify(title),d.ttl);}catch(e){}}
    return title;
  };
}


/** Dynamic, read-only mapping. Inputs are live grid cells, not stored A1 offsets.
 * A result target is advisory; a future writer must resolve again immediately before writing.
 */
function discordActivityColumn_(index){
  if(!Number.isInteger(index)||index<0)throw Error('INVALID_COLUMN');
  let s='',n=index+1;while(n){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26);}return s;
}
function DiscordActivityResultMapper_(blocks,month){
  const grid=[], maxRows=200,maxCols=80;
  for(const b of blocks||[]){
    const sr=b.startRow||0,sc=b.startColumn||0;
    for(let i=0;i<(b.rowData||[]).length&&sr+i<maxRows;i++){
      const row=grid[sr+i]||(grid[sr+i]=[]);
      const cells=b.rowData[i].values||[];
      for(let j=0;j<cells.length&&sc+j<maxCols;j++)row[sc+j]=cells[j]||{};
    }
  }
  const cell=(r,c)=>(grid[r]||[])[c]||{};
  const value=(r,c)=>String(cell(r,c).formattedValue??cell(r,c).effectiveValue?.numberValue??'').trim();
  const norm=s=>String(s).trim().toLowerCase().replace(/\s+/g,' ');
  const weekdays=['monday','tuesday','wednesday','thursday','friday','saturday','sunday'];
  const thai=['จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์','อาทิตย์'];
  function weekday(v){
    const n=norm(v).replace(/^วัน/,'');
    return weekdays.findIndex((w,i)=>n===w||n===w.slice(0,3)||n===thai[i]||n===thai[i]+' ('+w.slice(0,3)+')');
  }
  const headers=[];
  for(let r=0;r<grid.length;r++){
    const found=[];
    for(let c=0;c<(grid[r]||[]).length;c++){const w=weekday(value(r,c));if(w>=0)found.push({w,c});}
    if(found.length===7&&found.every((x,i)=>x.w===i&&(i===0||x.c-found[i-1].c>=3)))headers.push({r,cols:found.map(x=>x.c)});
  }
  if(headers.length!==1)throw Error('WEEKDAY_HEADER_AMBIGUOUS');
  const {r:headerRow,cols}=headers[0];
  if(!Number.isInteger(month.year)||!Number.isInteger(month.month)||month.month<1||month.month>12)throw Error('INVALID_MONTH');
  const first=(new Date(Date.UTC(month.year,month.month-1,1)).getUTCDay()+6)%7;
  const days=new Date(Date.UTC(month.year,month.month,0)).getUTCDate();
  const weeks=[];let previous=headerRow;
  for(let offset=-first+1;offset<=days;offset+=7){
    const expected=cols.map((_,i)=>offset+i>=1&&offset+i<=days?String(offset+i):'');
    const candidates=[];
    for(let r=previous+1;r<grid.length;r++){
      if(!cols.every((c,i)=>value(r,c)===expected[i]))continue;
      let extra=false;
      for(let c=cols[0];c<=cols[6]+2;c++)if(!cols.includes(c)&&value(r,c)){extra=true;break;}
      if(!extra)candidates.push(r);
    }
    if(candidates.length!==1)throw Error('DATE_ROW_AMBIGUOUS');
    previous=candidates[0];weeks.push({r:previous,expected});
  }
  const a1=(r,c)=>discordActivityColumn_(c)+(r+1);
  const joiner=v=>['ผู้ร่วมเล่น','joiner'].includes(norm(v));
  const verified=v=>['คนที่เห็นห้องนี้','verified member'].includes(norm(v));
  const percent=v=>['%','engagement %'].includes(norm(v));
  const activity=/^\s*[123]\s*\/\s*activity\s*\/\s*(\d{1,2})[:.](\d{2})(?:\s*\/|\s+|$)/i;
  function resolve(item){
    if(!item||item.channel!=='ACTIVITY'||!Number.isFinite(item.when))throw Error('NOT_ACTIVITY');
    const date=new Date(item.when+7*3600000);
    if(date.getUTCFullYear()!==month.year||date.getUTCMonth()+1!==month.month)throw Error('RESULT_MONTH_MISMATCH');
    const day=date.getUTCDate(),weekIndex=weeks.findIndex(w=>w.expected.includes(String(day)));
    if(weekIndex<0)throw Error('DATE_NOT_FOUND');
    const w=weeks[weekIndex],c=cols[w.expected.indexOf(String(day))],end=weeks[weekIndex+1]?.r??grid.length;
    const posts=[],resultHeaders=[];
    for(let r=w.r+1;r<end;r++){
      const m=value(r,c).match(activity);
      if(m)posts.push({r,h:Number(m[1]),min:Number(m[2])});
      if(joiner(value(r,c))&&verified(value(r,c+1))&&percent(value(r,c+2)))resultHeaders.push(r);
    }
    if(posts.length!==1)throw Error(posts.length?'MULTIPLE_ACTIVITY_POSTS':'ACTIVITY_NOT_FOUND');
    const post=posts[0];
    if(post.h!==date.getUTCHours()||post.min!==date.getUTCMinutes())throw Error('ACTIVITY_TIME_MISMATCH');
    // First matching result header below the sole activity; blank trailing template weeks are ignored.
    const h=resultHeaders.find(r=>r>post.r);
    if(h===undefined||resultHeaders.some(r=>r<post.r)||h+1>=end)throw Error('RESULT_HEADER_NOT_FOUND');
    // Within a dated week, two result rows are ambiguous. The last dated week may
    // have a trailing unused template, but only if the additional result cells are blank.
    for(const other of resultHeaders.filter(r=>r!==h)){
      if(weekIndex<weeks.length-1||other<=h+1||cell(other+1,c).userEnteredValue||cell(other+1,c+1).userEnteredValue)throw Error('RESULT_HEADER_AMBIGUOUS');
    }
    const r=h+1,j=a1(r,c),v=a1(r,c+1),p=a1(r,c+2);
    const f=String(cell(r,c+2).userEnteredValue?.formulaValue||'').replace(/[\s$]/g,'').toUpperCase();
    if(f!=='='+j+'/'+v+'*100'&&f!=='=('+j+'/'+v+')*100')throw Error('RESULT_FORMULA_MISMATCH');
    const existing=cell(r,c).userEnteredValue;
    return {status:'READY',day,joiner:j,verified:v,percent:p,joinerOccupied:!!existing,verifiedOccupied:!!cell(r,c+1).userEnteredValue};
  }
  return {resolve};
}
