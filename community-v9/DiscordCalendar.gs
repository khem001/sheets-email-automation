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
  function read(workbook,now,options={}) {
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
        if(/^day$|^วันที่$|^วัน$|^date$/i.test(day))return;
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
    return {tab,items,errors};
  }
  return {idFromUrl,cellLink,read};
}

function discordCalendarOwner_(){
  const a=Session.getActiveUser().getEmail(),b=Session.getEffectiveUser().getEmail();
  if(!a||!b||a.toLowerCase()!==b.toLowerCase())throw Error('ไม่มีสิทธิ์จัดการ Discord');
}
function discordCalendarReader_(options={}){
  const properties=PropertiesService.getScriptProperties(),snapshot=properties.getProperties();
  let cache=null;
  if(options.preview){try{cache=CacheService.getScriptCache();}catch(e){}}
  const loadTitle=DiscordCalendarTitleLoader_({cache,refresh:options.refresh===true,ttl:120,load:id=>{
    try{const f=DriveApp.getFileById(id);if(f.getMimeType()!=='application/vnd.google-apps.document')throw Error('INVALID_DOC_TYPE');return f.getName();}catch(e){throw Error('DOC_ACCESS_OR_TYPE_ERROR');}
  }});
  return DiscordCalendarReader_(CommunityDiscordCore(),{
    tabs:id=>(Sheets.Spreadsheets.get(id,{fields:'sheets(properties(sheetId,title))'}).sheets||[]).map(s=>s.properties),
    cells:(id,tab)=>{
      const result=Sheets.Spreadsheets.get(id,{ranges:["'"+tab.replace(/'/g,"''")+"'!X:Z"],fields:'sheets(data(startRow,startColumn,rowData(values(formattedValue,effectiveValue,userEnteredValue,hyperlink,chipRuns,textFormatRuns,userEnteredFormat(textFormat(link)))))'});
      if(!result.sheets||result.sheets.length!==1)throw Error('MONTH_READ_FAILED');
      return result.sheets[0].data||[];
    },
    docTitle:loadTitle,
    enabled:key=>snapshot[discordCalendarOptOutKey_(key)]!=='1'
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
  const l=LockService.getScriptLock();if(!l.tryLock(5000))throw Error('ระบบกำลังบันทึก');
  let data;
  try{
    data=discordCalendarReader_().read(id,Date.now());
    PropertiesService.getScriptProperties().setProperties({DISCORD_SHEET_ID:id,DISCORD_ENABLED:'false'});
  }catch(e){throw Error('ไม่สามารถเชื่อมชีตหรืออ่านแท็บเดือนปัจจุบันได้');}finally{l.releaseLock();}
  discordAutomationCleanupIfOff_();return data;
}
function discordSetPostEnabled(key,enabled){
  discordCalendarOwner_();
  if(typeof enabled!=='boolean')throw Error('สถานะไม่ถูกต้อง');
  const l=LockService.getScriptLock();if(!l.tryLock(5000))throw Error('ระบบกำลังบันทึก');
  try{
    const p=PropertiesService.getScriptProperties(), id=p.getProperty('DISCORD_SHEET_ID');
    if(!id)throw Error('ยังไม่ได้เชื่อมชีต');
    // Owner-only opt-out mutation. No Sheets/Drive calls on each checkbox click.
    // Durable receipt states lock items that may already have been delivered.
    if(typeof key!=='string'||!key.startsWith(id+'|')||! /^[A-Za-z0-9_-]{10,180}$/.test(key.slice(id.length+1)))throw Error('รหัสโพสต์ไม่ถูกต้อง');
    const raw=p.getProperty(discordDeliveryReceiptKey_(key));
    if(raw){const receipt=JSON.parse(raw);if(receipt.messageId||receipt.pollId||['SENT','SENDING','REVIEW_REQUIRED','PARTIAL'].includes(receipt.state))throw Error('โพสต์นี้มีหลักฐานการส่งแล้วหรืออยู่ระหว่างตรวจสอบ');}
    const k=discordCalendarOptOutKey_(key);
    if(enabled)p.deleteProperty(k);else p.setProperty(k,'1');
  }finally{l.releaseLock();}
  // Disabling is already enforced by the live dispatch gate. Enabling may advance the next wake.
  if(enabled&&PropertiesService.getScriptProperties().getProperty('DISCORD_ENABLED')==='true'){
    try{discordSchedulerReplanV9_();}
    catch(e){discordAutomationFailClosed_('REPLAN_REQUIRED');return {key,enabled,postingPaused:true};}
  }
  return {key,enabled};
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
