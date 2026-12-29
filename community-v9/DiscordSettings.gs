/** Isolated candidate; owner-only deployment required. No posting or trigger creation. */
function DiscordSettingsService_(p, request, lock, authorize) {
  const K={token:'DISCORD_BOT_TOKEN',bot:'DISCORD_BOT_ID',name:'DISCORD_BOT_NAME',guild:'DISCORD_GUILD_ID',map:'DISCORD_CHANNEL_MAP',enabled:'DISCORD_ENABLED'};
  const roles=['WELCOME','GENERAL','ACTIVITY','AISNAP'];
  const id=x=>typeof x==='string'&&/^\d{15,22}$/.test(x);
  function fail(message){throw new Error(message);}
  function guard(fn){authorize();return lock(fn);}
  function token(){const t=p.getProperty(K.token);if(!t)fail('ยังไม่ได้เชื่อม Bot');return t;}
  function read(){let map={};try{map=JSON.parse(p.getProperty(K.map)||'{}')||{};}catch(e){};return {configured:!!p.getProperty(K.token),botId:p.getProperty(K.bot)||'',botName:p.getProperty(K.name)||'',guildId:p.getProperty(K.guild)||'',channels:Object.fromEntries(roles.filter(r=>id(map[r])).map(r=>[r,map[r]])),enabled:p.getProperty(K.enabled)==='true'};}
  function guilds(t){const list=request(t,'/users/@me/guilds?limit=200');if(!Array.isArray(list))fail('ข้อมูล Server ไม่ถูกต้อง');return list.filter(g=>id(g.id)).map(g=>({id:g.id,name:String(g.name||'')}));}
  function channels(t,g){if(!id(g))fail('Server ID ไม่ถูกต้อง');const list=request(t,'/guilds/'+g+'/channels');if(!Array.isArray(list))fail('ข้อมูลห้องไม่ถูกต้อง');return list.filter(c=>id(c.id)&&[0,5].includes(c.type)).map(c=>({id:c.id,name:String(c.name||''),type:c.type}));}
  return {
    status(){authorize();return read();},
    connect(raw){return guard(()=>{const t=typeof raw==='string'?raw.trim():'';if(!/^[A-Za-z0-9_.-]{30,256}$/.test(t))fail('รูปแบบ Bot Token ไม่ถูกต้อง');const bot=request(t,'/users/@me');if(!bot||bot.bot!==true||!id(bot.id))fail('ต้องใช้ Bot Token');const servers=guilds(t);p.setProperties({[K.token]:t,[K.bot]:bot.id,[K.name]:String(bot.username||''),[K.guild]:'',[K.map]:'{}',[K.enabled]:'false'});return {...read(),servers};});},
    servers(){return guard(()=>guilds(token()));},
    rooms(g){return guard(()=>channels(token(),g));},
    save(g,map){return guard(()=>{if(!map||typeof map!=='object'||Array.isArray(map)||Object.keys(map).some(k=>!roles.includes(k))||roles.some(r=>!id(map[r])))fail('เลือกห้องให้ครบทั้งสี่ประเภท');const list=channels(token(),g),allowed=new Set(list.map(c=>c.id));if(roles.some(r=>!allowed.has(map[r])))fail('ห้องไม่อยู่ใน Server ที่เลือก');p.setProperties({[K.guild]:g,[K.map]:JSON.stringify(Object.fromEntries(roles.map(r=>[r,map[r]]))),[K.enabled]:'false'});return read();});},
    disconnect(){return guard(()=>{p.setProperty(K.enabled,'false');for(const key of [K.token,K.bot,K.name,K.guild,K.map])p.deleteProperty(key);return read();});}
  };
}

function discordSettingsService_(){
  const authorize=()=>{
    const active=Session.getActiveUser().getEmail();
    const effective=Session.getEffectiveUser().getEmail();
    if(!active||!effective||active.toLowerCase()!==effective.toLowerCase())throw new Error('ไม่มีสิทธิ์จัดการ Discord');
  };
  const lock=fn=>{const l=LockService.getScriptLock();if(!l.tryLock(5000))throw new Error('ระบบกำลังบันทึก กรุณาลองใหม่');try{return fn();}finally{l.releaseLock();}};
  const request=(token,path)=>{
    if(!/^\/(users\/@me(?:\/guilds\?limit=200)?|guilds\/\d{15,22}\/channels)$/.test(path))throw new Error('คำขอไม่ถูกต้อง');
    let response;try{response=UrlFetchApp.fetch('https://discord.com/api/v10'+path,{method:'get',headers:{Authorization:'Bot '+token},muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true});}catch(e){throw new Error('เชื่อมต่อ Discord ไม่สำเร็จ');}
    const code=response.getResponseCode();
    if(code===401)throw new Error('Bot Token ไม่ถูกต้องหรือหมดอายุ');
    if(code===403||code===404)throw new Error('Bot ไม่สามารถเข้าถึง Server นี้');
    if(code===429)throw new Error('Discord จำกัดคำขอ กรุณาลองใหม่ภายหลัง');
    if(code!==200)throw new Error('Discord ตอบกลับผิดปกติ');
    try{return JSON.parse(response.getContentText());}catch(e){throw new Error('ข้อมูล Discord ไม่ถูกต้อง');}
  };
  return DiscordSettingsService_(PropertiesService.getScriptProperties(),request,lock,authorize);
}
function discordGetSettings(){return discordSettingsService_().status();}
function discordConnectBot(token){const r=discordSettingsService_().connect(token);discordAutomationCleanupIfOff_();return r;}
function discordListServers(){return discordSettingsService_().servers();}
function discordListRooms(guildId){return discordSettingsService_().rooms(guildId);}
function discordSaveRooms(guildId,map){const r=discordSettingsService_().save(guildId,map);discordAutomationCleanupIfOff_();return r;}
function discordDisconnectBot(){const r=discordSettingsService_().disconnect();discordAutomationCleanupIfOff_();return r;}
