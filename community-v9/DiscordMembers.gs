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
    const book=Sheets.Spreadsheets.get(v.id,{fields:'spreadsheetId,properties(title),sheets(properties(sheetId,title,gridProperties))'});
    const m=book.sheets?.find(s=>s.properties.sheetId===100&&s.properties.title==='Members'),r=book.sheets?.find(s=>s.properties.sheetId===200&&s.properties.title==='Roles');
    if(book.spreadsheetId!==v.id||book.properties?.title!=='SBR Discord Members'||book.sheets?.length!==2||!m||!r)throw Error('MEMBERS_BOOK_MISMATCH');
    const requests=[...DiscordMemberGridRequests_(m,data.members,12),...DiscordMemberGridRequests_(r,data.roles,5)];
    // One Sheets transaction; no clearing or replacing data until every Discord page was validated.
    Sheets.Spreadsheets.batchUpdate({requests},v.id);
    const last={id:v.id,guild,at:now,total:data.total,humans:data.humans,bots:data.bots,pending:data.pending};
    p.setProperty('DISCORD_MEMBERS_LAST',JSON.stringify(last));
    return {url:'https://docs.google.com/spreadsheets/d/'+v.id+'/edit',at:now,total:data.total,humans:data.humans,bots:data.bots,pending:data.pending,pages:snapshot.pages};
  }finally{lock.releaseLock();}
}
