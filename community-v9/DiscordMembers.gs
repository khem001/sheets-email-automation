/** Manual, owner-only member snapshot. No role classification, posting, timers or master-sheet writes. */
function DiscordMemberSnapshot_(guild,botId,read){
  const valid=x=>typeof x==='string'&&/^\d{15,22}$/.test(x);
  const compare=(a,b)=>a.length-b.length||(a<b?-1:a>b?1:0);
  if(!valid(guild)||!valid(botId))throw Error('MEMBERS_CONFIG_REQUIRED');
  const base='/guilds/'+guild,rawRoles=read(base+'/roles');
  if(!Array.isArray(rawRoles)||!rawRoles.length)throw Error('MEMBERS_ROLES_INVALID');
  const roles=new Map();
  for(const r of rawRoles){if(!r||!valid(r.id)||typeof r.name!=='string'||roles.has(r.id))throw Error('MEMBERS_ROLES_INVALID');roles.set(r.id,r.name);}
  if(!roles.has(guild))throw Error('MEMBERS_ROLES_INVALID');
  const seen=new Set(),members=[];let after='',complete=false,pages=0;
  for(;pages<30;pages++){
    const list=read(base+'/members?limit=1000'+(after?'&after='+after:''));
    if(!Array.isArray(list)||list.length>1000)throw Error('MEMBERS_PAGE_INVALID');
    let max=after;
    for(const m of list){
      const u=m?.user,id=u?.id;
      if(!valid(id)||seen.has(id)||(after&&compare(id,after)<=0)||typeof u.username!=='string'||!u.username||typeof m.joined_at!=='string'||!Number.isFinite(Date.parse(m.joined_at))||!Array.isArray(m.roles)||new Set(m.roles).size!==m.roles.length||m.roles.some(x=>!roles.has(x)))throw Error('MEMBERS_PAGE_INVALID');
      seen.add(id);if(!max||compare(id,max)>0)max=id;
      const global=typeof u.global_name==='string'?u.global_name:'',nick=typeof m.nick==='string'?m.nick:'',display=nick||global||u.username;
      members.push({id,username:u.username,display,nick,global,joined:new Date(m.joined_at).toISOString(),bot:u.bot===true,pending:m.pending===true,roles:m.roles.slice(),roleNames:m.roles.map(x=>roles.get(x))});
    }
    if(list.length<1000){complete=true;pages++;break;}
    if(!max||max===after)throw Error('MEMBERS_CURSOR_INVALID');after=max;
  }
  if(!complete||!members.some(m=>m.id===botId&&m.bot))throw Error('MEMBERS_INCOMPLETE');
  members.sort((a,b)=>a.joined.localeCompare(b.joined)||compare(a.id,b.id));
  return {guild,pages,members,roles:[...roles].map(([id,name])=>({id,name}))};
}
function DiscordMemberSnapshotRows_(snapshot,now){
  const members=[['No','Name','Discord User ID','Joined At (UTC)','Username','Display Name','Server Nickname','Global Name','Bot','Pending','Role IDs','Role Names']];
  for(const [i,m] of snapshot.members.entries())members.push([i+1,m.display+' ('+m.username+')',m.id,m.joined,m.username,m.display,m.nick,m.global,m.bot,m.pending,JSON.stringify(m.roles),JSON.stringify(m.roleNames)]);
  const bots=snapshot.members.filter(m=>m.bot).length,pending=snapshot.members.filter(m=>m.pending&&!m.bot).length;
  const roles=[['Role ID','Role Name','','Snapshot','Value'],['','','','Guild ID',snapshot.guild],['','','','Captured At (UTC)',new Date(now).toISOString()],['','','','All accounts',snapshot.members.length],['','','','Human accounts',snapshot.members.length-bots],['','','','Bot accounts',bots],['','','','Pending humans',pending],['','','','Member pages',snapshot.pages]];
  snapshot.roles.forEach((r,i)=>{if(!roles[i+1])roles[i+1]=[];roles[i+1][0]=r.id;roles[i+1][1]=r.name;});
  return {members,roles,total:snapshot.members.length,bots,humans:snapshot.members.length-bots,pending};
}
/** String fields are literal stringValue, not formulas, including snowflakes and user-provided names. */
function DiscordMemberGridRequests_(sheet,rows,cols){
  const p=sheet.properties,g=p.gridProperties,sid=p.sheetId,n=Math.max(g.rowCount,rows.length,2),requests=[];
  if(g.columnCount<cols||g.rowCount<n)requests.push({updateSheetProperties:{properties:{sheetId:sid,gridProperties:{rowCount:n,columnCount:Math.max(cols,g.columnCount)}},fields:'gridProperties(rowCount,columnCount)'}});
  const value=x=>typeof x==='number'?{numberValue:x}:typeof x==='boolean'?{boolValue:x}:{stringValue:String(x??'')};
  requests.push({updateCells:{range:{sheetId:sid,startRowIndex:0,endRowIndex:n,startColumnIndex:0,endColumnIndex:cols},rows:rows.map(row=>({values:Array.from({length:cols},(_,i)=>({userEnteredValue:value(row[i])}))})),fields:'userEnteredValue'}});
  requests.push({repeatCell:{range:{sheetId:sid,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:cols},cell:{userEnteredFormat:{backgroundColor:{red:0.24,green:0.15,blue:0.39},textFormat:{bold:true,foregroundColor:{red:1,green:1,blue:1}},wrapStrategy:'WRAP'}},fields:'userEnteredFormat(backgroundColor,textFormat,wrapStrategy)'}});
  return requests;
}
function communityDiscordMembersSnapshotStatus(){
  discordCalendarOwner_();const p=PropertiesService.getScriptProperties(),guild=p.getProperty('DISCORD_GUILD_ID');
  let v;try{v=JSON.parse(p.getProperty('DISCORD_MEMBERS_BOOK')||'null');}catch(_){v=null;}
  if(!v||v.guild!==guild||!/^[A-Za-z0-9_-]{10,180}$/.test(v.id||''))return {configured:!!guild,available:false};
  let last;try{last=JSON.parse(p.getProperty('DISCORD_MEMBERS_LAST')||'null');}catch(_){last=null;}
  return {configured:true,available:!!(last&&last.id===v.id&&last.guild===guild),url:'https://docs.google.com/spreadsheets/d/'+v.id+'/edit',last:last&&last.id===v.id&&last.guild===guild?{at:last.at,total:last.total,humans:last.humans,bots:last.bots,pending:last.pending}:null};
}
function communityDiscordRefreshMembers(){
  discordCalendarOwner_();
  const p=PropertiesService.getScriptProperties(),lock=LockService.getUserLock();
  if(!lock.tryLock(1000))throw Error('MEMBERS_SYNC_BUSY');
  try{
    const guild=p.getProperty('DISCORD_GUILD_ID'),bot=p.getProperty('DISCORD_BOT_ID'),token=p.getProperty('DISCORD_BOT_TOKEN'),started=Date.now();
    if(!token)throw Error('MEMBERS_CONFIG_REQUIRED');
    const snapshot=DiscordMemberSnapshot_(guild,bot,path=>{
      if(Date.now()-started>90000)throw Error('MEMBERS_TIME_LIMIT');
      let r;try{r=discordRelayFetch_(path,{method:'get',headers:{Authorization:'Bot '+token}});}catch(_){throw Error('MEMBERS_RELAY_UNAVAILABLE');}
      const code=r.getResponseCode();if(code!==200)throw Error('MEMBERS_HTTP_'+code+(code===403?' (ตรวจ Server Members Intent และสิทธิ์ Bot)':''));
      try{return JSON.parse(r.getContentText());}catch(_){throw Error('MEMBERS_RESPONSE_INVALID');}
    });
    if(guild!==p.getProperty('DISCORD_GUILD_ID')||bot!==p.getProperty('DISCORD_BOT_ID')||token!==p.getProperty('DISCORD_BOT_TOKEN'))throw Error('MEMBERS_CONFIG_CHANGED');
    const now=Date.now(),data=DiscordMemberSnapshotRows_(snapshot,now),key='DISCORD_MEMBERS_BOOK';
    const raw=p.getProperty(key);let v;
    if(raw){try{v=JSON.parse(raw);}catch(_){throw Error('MEMBERS_BOOK_INVALID');}
      if(v?.guild!==guild||!/^[A-Za-z0-9_-]{10,180}$/.test(v.id||''))throw Error('MEMBERS_BOOK_INVALID');
    }else{
      const book=Sheets.Spreadsheets.create({properties:{title:'SBR Discord Members',locale:'en_US',timeZone:'Asia/Bangkok'},sheets:[{properties:{sheetId:100,title:'Members',gridProperties:{rowCount:Math.max(2000,data.members.length),columnCount:12,frozenRowCount:1,frozenColumnCount:2}}},{properties:{sheetId:200,title:'Roles',gridProperties:{rowCount:Math.max(100,data.roles.length),columnCount:5,frozenRowCount:1}}}]});
      v={id:book.spreadsheetId,guild};if(!/^[A-Za-z0-9_-]{10,180}$/.test(v.id||''))throw Error('MEMBERS_BOOK_INVALID');p.setProperty(key,JSON.stringify(v));
    }
    // Reject all other spreadsheets, including the calendar and master, even if a property was misconfigured.
    if([p.getProperty('DISCORD_SHEET_ID'),p.getProperty('DISCORD_HISTORY_SHEET_ID'),'1fmrPN4n7miR_e4zsFwoG4saCM75AfTA5U_IVGpWil4I'].includes(v.id))throw Error('MEMBERS_BOOK_FORBIDDEN');
    discordHistoryPrivateBook_(v.id);
    const book=Sheets.Spreadsheets.get(v.id,{fields:'spreadsheetId,properties(title),sheets(properties(sheetId,title,gridProperties))'});
    const m=book.sheets?.find(s=>s.properties.sheetId===100&&s.properties.title==='Members'),r=book.sheets?.find(s=>s.properties.sheetId===200&&s.properties.title==='Roles');
    if(book.spreadsheetId!==v.id||book.properties?.title!=='SBR Discord Members'||!book.sheets?.every(s=>[[100,'Members'],[200,'Roles'],[300,'Member History'],[400,'Introductions']].some(([id,title])=>s.properties.sheetId===id&&s.properties.title===title))||!m||!r)throw Error('MEMBERS_BOOK_MISMATCH');
    const requests=[...DiscordMemberGridRequests_(m,data.members,12),...DiscordMemberGridRequests_(r,data.roles,5)];
    // One Sheets transaction; no clearing or replacing data until every Discord page was validated.
    Sheets.Spreadsheets.batchUpdate({requests},v.id);
    const last={id:v.id,guild,at:now,total:data.total,humans:data.humans,bots:data.bots,pending:data.pending};
    p.setProperty('DISCORD_MEMBERS_LAST',JSON.stringify(last));
    return {url:'https://docs.google.com/spreadsheets/d/'+v.id+'/edit',at:now,total:data.total,humans:data.humans,bots:data.bots,pending:data.pending,pages:snapshot.pages};
  }finally{lock.releaseLock();}
}

/** Read-only source data, scoped to selected text channels and the designated notification bot. */
function DiscordMemberHistorySpec_(kind){
  if(kind==='history')return {id:300,title:'Member History',headers:['Event Key','Discord User ID','Username at leave','Joined At (UTC)','Left At (UTC)','Account Created (UTC)','Role Names at Leave','FutureSkill Link State','FutureSkill Email','Message ID','Source Link','Parse Status','Joined Raw','Left Raw','Created Raw'],meta:16};
  if(kind==='intro')return {id:400,title:'Introductions',headers:['Message ID','Discord User ID','Username','Posted At (UTC)','Source Link'],meta:6};
  throw Error('MEMBERS_HISTORY_KIND');
}
function DiscordMemberHistoryCompare_(a,b){return a.length-b.length||(a<b?-1:a>b?1:0);}
function DiscordMemberHistoryDate_(v){
  const t=String(v||'').trim(),m=t.match(/^<t:(\d{9,12})(?::[tTdDfFR])?>$/);
  if(m&&Number(m[1])>0&&Number(m[1])<4102444800)return new Date(Number(m[1])*1000).toISOString();
  if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(t)&&Number.isFinite(Date.parse(t)))return new Date(t).toISOString();
  return '';
}
function DiscordMemberLeaveRows_(msg,guild,channel,source){
  if(msg.author.id!==source||msg.author.bot!==true)return {rows:[],unknown:0};
  if(!Array.isArray(msg.embeds)||!msg.embeds.length)throw Error('MEMBERS_HISTORY_EMBEDS_UNAVAILABLE');
  const rows=[];let unknown=0;
  for(const [i,e] of msg.embeds.entries()){
    if(String(e.title||'').trim().toLowerCase()!=='member left server'){unknown++;continue;}
    const f=new Map();for(const x of e.fields||[]){const key=String(x.name||'').trim().toLowerCase();if(f.has(key))throw Error('MEMBERS_HISTORY_DUPLICATE_FIELD');f.set(key,String(x.value||'').trim());}
    const user=f.get('user')||'',ids=[...new Set(user.match(/\d{15,22}/g)||[])];
    if(ids.length!==1)throw Error('MEMBERS_HISTORY_USER_REVIEW');
    const joined=f.get('joined server')||'',left=f.get('left at')||'',created=f.get('account created')||'';
    const j=DiscordMemberHistoryDate_(joined),l=DiscordMemberHistoryDate_(left),c=DiscordMemberHistoryDate_(created);
    const account=f.get('futureskill account')||'',mail=account.replace(/^<|>$/g,'').trim(),email=/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(mail)&&mail.length<=254?mail:'';
    const linked=email?'LINKED':/^not linked$/i.test(account)?'NOT_LINKED':'UNKNOWN';
    const rawRoles=f.get('roles at leave')||'',roleNames=/^none$/i.test(rawRoles)?[]:rawRoles.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
    const username=String(e.description||'').match(/^(.+?) has left\b/i)?.[1]||'';
    rows.push([msg.id+':'+i,ids[0],username.slice(0,100),j,l,c,JSON.stringify(roleNames),linked,email,msg.id,'https://discord.com/channels/'+guild+'/'+channel+'/'+msg.id,j&&l&&c&&j<=l&&linked!=='UNKNOWN'&&rawRoles?'OK':'REVIEW',joined.slice(0,150),left.slice(0,150),created.slice(0,150)]);
  }
  return {rows,unknown};
}
function DiscordMemberHistoryScan_(kind,guild,channel,source,previous,read,limit,now){
  const valid=x=>typeof x==='string'&&/^\d{15,22}$/.test(x),cmp=DiscordMemberHistoryCompare_;
  if(!valid(guild)||!valid(channel)||kind==='history'&&!valid(source))throw Error('MEMBERS_HISTORY_CONFIG');
  DiscordMemberHistorySpec_(kind);
  if(previous&&(previous.guild!==guild||previous.channel!==channel||previous.source!==source||previous.kind!==kind||!['COMPLETE','CONTINUE'].includes(previous.state)))throw Error('MEMBERS_HISTORY_SOURCE_CHANGED');
  const ongoing=previous?.state==='CONTINUE',high=previous?.high||'',initial=!high;
  let before=ongoing?previous.before:'',top=ongoing?previous.top:'',scanned=ongoing?previous.scanned:0,matched=ongoing?previous.matched:0,unknown=ongoing?previous.unknown:0,done=false;
  if([high,before,top].some(v=>v&&!valid(v))||ongoing&&(!before||!top||cmp(before,top)>0))throw Error('MEMBERS_HISTORY_CURSOR');
  const rows=[],seen=new Set();let pages=0;
  for(;pages<limit;pages++){
    const list=read('/channels/'+channel+'/messages?limit=100'+(before?'&before='+before:''));
    if(!Array.isArray(list)||list.length>100)throw Error('MEMBERS_HISTORY_PAGE');
    const ordered=list.slice().sort((a,b)=>cmp(String(b?.id||''),String(a?.id||'')));
    if(!top&&ordered.length)top=ordered[0].id;
    for(const m of ordered){
      if(!valid(m?.id)||!valid(m?.author?.id)||m.channel_id!==channel||seen.has(m.id)||before&&cmp(m.id,before)>=0)throw Error('MEMBERS_HISTORY_PAGE');
      seen.add(m.id);
      if(high&&cmp(m.id,high)<=0){done=true;break;}
      scanned++;
      if(kind==='history'){const v=DiscordMemberLeaveRows_(m,guild,channel,source);rows.push(...v.rows);matched+=v.rows.length;unknown+=v.unknown;}
      else if(m.author.bot!==true&&!m.webhook_id&&[0,19].includes(m.type)&&Number.isFinite(Date.parse(m.timestamp||''))){
        rows.push([m.id,m.author.id,String(m.author.username||'').slice(0,100),new Date(m.timestamp).toISOString(),'https://discord.com/channels/'+guild+'/'+channel+'/'+m.id]);matched++;
      }
    }
    if(done||list.length<100){done=true;pages++;break;}
    before=ordered[ordered.length-1].id;
  }
  if(kind==='history'&&initial&&done&&matched===0)throw Error('MEMBERS_HISTORY_NO_LEAVE_EVIDENCE');
  const state={kind,guild,channel,source,high:done?(top||high):high,top:done?'':top,before:done?'':before,state:done?'COMPLETE':'CONTINUE',scanned,matched,unknown,at:now};
  return {rows,state,pages};
}
function DiscordMemberHistoryWrite_(spec,sheet,existing,newRows,state){
  if(existing.length&&JSON.stringify(existing[0])!==JSON.stringify(spec.headers))throw Error('MEMBERS_HISTORY_SCHEMA');
  const keys=new Set(existing.slice(1).map(x=>String(x[0]||'')));
  if(keys.has('')||keys.size!==Math.max(0,existing.length-1))throw Error('MEMBERS_HISTORY_DUPLICATE');
  for(const row of newRows){if(keys.has(row[0]))throw Error('MEMBERS_HISTORY_DUPLICATE');keys.add(row[0]);}
  const rows=existing.length?newRows:[spec.headers,...newRows],start=existing.length,n=Math.max(sheet.gridProperties.rowCount,start+rows.length,2),cols=Math.max(sheet.gridProperties.columnCount,spec.meta+1),req=[];
  if(n>sheet.gridProperties.rowCount||cols>sheet.gridProperties.columnCount)req.push({updateSheetProperties:{properties:{sheetId:spec.id,gridProperties:{rowCount:n,columnCount:cols}},fields:'gridProperties(rowCount,columnCount)'}});
  const cells=arr=>({values:arr.map(x=>({userEnteredValue:{stringValue:String(x??'')}}))});
  if(rows.length)req.push({updateCells:{range:{sheetId:spec.id,startRowIndex:start,endRowIndex:start+rows.length,startColumnIndex:0,endColumnIndex:spec.headers.length},rows:rows.map(cells),fields:'userEnteredValue'}});
  req.push({updateCells:{range:{sheetId:spec.id,startRowIndex:0,endRowIndex:2,startColumnIndex:spec.meta,endColumnIndex:spec.meta+1},rows:[cells(['Scan checkpoint — do not edit']),cells([JSON.stringify(state)])],fields:'userEnteredValue'}});
  if(!existing.length)req.push({repeatCell:{range:{sheetId:spec.id,startRowIndex:0,endRowIndex:1,startColumnIndex:0,endColumnIndex:spec.headers.length},cell:{userEnteredFormat:{backgroundColor:{red:0.24,green:0.15,blue:0.39},textFormat:{bold:true,foregroundColor:{red:1,green:1,blue:1}},wrapStrategy:'WRAP'}},fields:'userEnteredFormat(backgroundColor,textFormat,wrapStrategy)'}});
  return req;
}
function communityDiscordReadMemberHistory(kind,channel,source){
  discordCalendarOwner_();const spec=DiscordMemberHistorySpec_(kind),p=PropertiesService.getScriptProperties(),lock=LockService.getUserLock();
  if(!lock.tryLock(1000))throw Error('MEMBERS_SYNC_BUSY');
  try{
    const guild=p.getProperty('DISCORD_GUILD_ID'),token=p.getProperty('DISCORD_BOT_TOKEN'),started=Date.now();
    if(!token||!/^\d{15,22}$/.test(guild||'')||!/^\d{15,22}$/.test(channel||'')||kind==='history'&&!/^\d{15,22}$/.test(source||''))throw Error('MEMBERS_HISTORY_CONFIG');
    source=kind==='history'?source:'';
    let v;try{v=JSON.parse(p.getProperty('DISCORD_MEMBERS_BOOK')||'null');}catch(_){v=null;}
    if(!v||v.guild!==guild||!/^[A-Za-z0-9_-]{10,180}$/.test(v.id||'')||[p.getProperty('DISCORD_SHEET_ID'),p.getProperty('DISCORD_HISTORY_SHEET_ID'),'1fmrPN4n7miR_e4zsFwoG4saCM75AfTA5U_IVGpWil4I'].includes(v.id))throw Error('MEMBERS_SNAPSHOT_FIRST');
    discordHistoryPrivateBook_(v.id);
    const read=path=>{
      if(Date.now()-started>95000)throw Error('MEMBERS_HISTORY_TIME_LIMIT');
      let r;try{r=discordRelayFetch_(path,{method:'get',headers:{Authorization:'Bot '+token}});}catch(_){throw Error('MEMBERS_HISTORY_RELAY');}
      const status=r.getResponseCode();if(status!==200)throw Error('MEMBERS_HISTORY_HTTP_'+status);
      try{return JSON.parse(r.getContentText());}catch(_){throw Error('MEMBERS_HISTORY_RESPONSE');}
    };
    const ch=read('/channels/'+channel);
    if(ch.id!==channel||ch.guild_id!==guild||ch.type!==0||!(kind==='history'?/(?:^|[^a-z0-9])admin-notify$/i:/(?:^|[^a-z0-9])introduce-yourself$/i).test(ch.name||''))throw Error('MEMBERS_HISTORY_WRONG_CHANNEL');
    if(kind==='history'){
      const bot=read('/guilds/'+guild+'/members/'+source);
      if(bot?.user?.id!==source||bot.user.bot!==true)throw Error('MEMBERS_HISTORY_SOURCE_BOT');
    }
    const book=Sheets.Spreadsheets.get(v.id,{fields:'spreadsheetId,properties(title),sheets(properties(sheetId,title,gridProperties))'});
    if(book.spreadsheetId!==v.id||book.properties?.title!=='SBR Discord Members'||!book.sheets?.some(s=>s.properties.sheetId===100&&s.properties.title==='Members')||!book.sheets?.every(s=>[[100,'Members'],[200,'Roles'],[300,'Member History'],[400,'Introductions']].some(([id,title])=>s.properties.sheetId===id&&s.properties.title===title)))throw Error('MEMBERS_BOOK_MISMATCH');
    let tab=book.sheets.find(s=>s.properties.sheetId===spec.id)?.properties,existing=[],prev=null;
    if(tab){
      const letter=String.fromCharCode(65+spec.headers.length-1),meta=String.fromCharCode(65+spec.meta);
      const values=Sheets.Spreadsheets.Values.batchGet(v.id,{ranges:["'"+spec.title+"'!A1:"+letter+tab.gridProperties.rowCount,"'"+spec.title+"'!"+meta+"2"],valueRenderOption:'UNFORMATTED_VALUE'}).valueRanges;
      existing=values[0]?.values||[];const checkpoint=values[1]?.values?.[0]?.[0];
      if(checkpoint){try{prev=JSON.parse(checkpoint);}catch(_){throw Error('MEMBERS_HISTORY_CURSOR');}}
      if(existing.length&&!prev||prev&&!existing.length)throw Error('MEMBERS_HISTORY_CURSOR');
    }
    const scan=DiscordMemberHistoryScan_(kind,guild,channel,source,prev,read,8,Date.now());
    if(guild!==p.getProperty('DISCORD_GUILD_ID')||token!==p.getProperty('DISCORD_BOT_TOKEN'))throw Error('MEMBERS_CONFIG_CHANGED');
    discordHistoryPrivateBook_(v.id);
    const req=[];
    if(!tab){tab={sheetId:spec.id,title:spec.title,gridProperties:{rowCount:1000,columnCount:spec.meta+1,frozenRowCount:1,frozenColumnCount:2}};req.push({addSheet:{properties:tab}});}
    scan.state.total=Math.max(0,existing.length-1)+scan.rows.length;
    req.push(...DiscordMemberHistoryWrite_(spec,tab,existing,scan.rows,scan.state));
    Sheets.Spreadsheets.batchUpdate({requests:req},v.id);
    return {state:scan.state.state,added:scan.rows.length,total:Math.max(0,existing.length-1)+scan.rows.length,scanned:scan.state.scanned,unknown:scan.state.unknown,at:scan.state.at,pages:scan.pages,url:'https://docs.google.com/spreadsheets/d/'+v.id+'/edit#gid='+spec.id};
  }finally{lock.releaseLock();}
}

/** UI-only configuration: scoped to the currently connected guild. No secrets or triggers. */
function DiscordMemberSources_(raw,guild){
  const empty={historyChannel:'',sourceBot:'',introChannel:''};
  if(!guild)return empty;let v;try{v=JSON.parse(raw||'null');}catch(_){return empty;}
  if(!v||v.guild!==guild||!['historyChannel','sourceBot','introChannel'].every(k=>typeof v[k]==='string'&&/^\d{15,22}$/.test(v[k]))||v.historyChannel===v.introChannel)return empty;
  return {historyChannel:v.historyChannel,sourceBot:v.sourceBot,introChannel:v.introChannel};
}
function communityDiscordMemberSources(){
  discordCalendarOwner_();const p=PropertiesService.getScriptProperties();return DiscordMemberSources_(p.getProperty('DISCORD_MEMBER_SOURCES'),p.getProperty('DISCORD_GUILD_ID'));
}
function communityDiscordSaveMemberSources(input){
  discordCalendarOwner_();const p=PropertiesService.getScriptProperties(),l=LockService.getUserLock();if(!l.tryLock(1000))throw Error('MEMBERS_SYNC_BUSY');
  try{
    const guild=p.getProperty('DISCORD_GUILD_ID');
    if(!guild||!/^\d{15,22}$/.test(guild)||!input||!['historyChannel','sourceBot','introChannel'].every(k=>typeof input[k]==='string'&&/^\d{15,22}$/.test(input[k]))||input.historyChannel===input.introChannel)throw Error('MEMBERS_HISTORY_CONFIG');
    const v={guild,historyChannel:input.historyChannel,sourceBot:input.sourceBot,introChannel:input.introChannel};
    p.setProperty('DISCORD_MEMBER_SOURCES',JSON.stringify(v));return DiscordMemberSources_(JSON.stringify(v),guild);
  }finally{l.releaseLock();}
}
function communityDiscordMembersPage(){
  discordCalendarOwner_();const data=communityDiscordMembersSnapshotStatus(),sources=communityDiscordMemberSources(),history={};
  if(data.available&&data.url){
    const id=data.url.match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]+)\/edit$/)?.[1];
    if(!id)throw Error('MEMBERS_BOOK_INVALID');
    discordHistoryPrivateBook_(id);
    const book=Sheets.Spreadsheets.get(id,{fields:'spreadsheetId,properties(title),sheets(properties(sheetId,title))'});
    if(book.spreadsheetId!==id||book.properties?.title!=='SBR Discord Members')throw Error('MEMBERS_BOOK_MISMATCH');
    const guild=PropertiesService.getScriptProperties().getProperty('DISCORD_GUILD_ID');
    for(const kind of ['history','intro']){
      const spec=DiscordMemberHistorySpec_(kind);if(!book.sheets?.some(s=>s.properties.sheetId===spec.id&&s.properties.title===spec.title))continue;
      const col=String.fromCharCode(65+spec.meta),v=Sheets.Spreadsheets.Values.get(id,"'"+spec.title+"'!"+col+"2",{valueRenderOption:'UNFORMATTED_VALUE'}).values?.[0]?.[0];
      let s;try{s=JSON.parse(v||'null');}catch(_){throw Error('MEMBERS_HISTORY_CURSOR');}
      if(!s||s.kind!==kind||s.guild!==guild||!['COMPLETE','CONTINUE'].includes(s.state)||!Number.isSafeInteger(s.matched)||s.matched<0||!Number.isFinite(s.at))throw Error('MEMBERS_HISTORY_CURSOR');
      const total=Number.isSafeInteger(s.total)&&s.total>=0?s.total:null;
      history[kind]={state:s.state,total,at:s.at};
    }
  }
  return {...data,sources,history};
}
