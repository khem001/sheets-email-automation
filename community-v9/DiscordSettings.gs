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

/** Never return upstream body, token, or arbitrary error messages. */
function DiscordSettingsHttpError_(status,body,path){
  let code=null;try{const j=JSON.parse(String(body||''));if(Number.isSafeInteger(j?.code)&&j.code>=0&&j.code<=999999)code=j.code;}catch(_){}
  const route=path==='/users/@me'?'BOT_IDENTITY':path.indexOf('/guilds?')>=0?'SERVER_LIST':'CHANNEL_LIST';
  const edge=(status===403&&(code===40333||code===1020||/\berror\s*code\s*[: ]\s*1020\b/i.test(String(body||''))||/cloudflare|access denied|please enable cookies/i.test(String(body||''))));
  const label=edge?'Discord ปฏิเสธคำขอจากเครือข่าย/API client':status===401?'Bot Token ไม่ถูกต้องหรือหมดอายุ':code===50001?'Bot ไม่มีสิทธิ์เข้าถึงทรัพยากร':code===50013?'Bot มีสิทธิ์ไม่เพียงพอ':code===10004?'Discord ไม่พบ Server':status===429?'Discord จำกัดคำขอ กรุณาลองใหม่ภายหลัง':status===403||status===404?'Discord ปฏิเสธการเข้าถึงหรือไม่พบทรัพยากร':'Discord ตอบกลับผิดปกติ';
  return label+' ['+route+' HTTP '+status+(code!==null?' / '+code:edge?' / EDGE_BLOCK':'')+']';
}
/** Dedicated authenticated transport. Never fall back to unsupported direct GAS calls. */
function DiscordRelayTransport_(properties,fetcher,path,opts){
  const base=String(properties.getProperty('DISCORD_RELAY_URL')||'').trim();
  const key=String(properties.getProperty('DISCORD_RELAY_KEY')||'').trim();
  if(!/^https:\/\/[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.workers\.dev$/.test(base)||!/^[a-f0-9]{64}$/.test(key))throw Error('DISCORD_RELAY_CONFIG_REQUIRED');
  if(typeof path!=='string'||!path.startsWith('/')||path.startsWith('//')||/[\r\n\\#]/.test(path))throw Error('DISCORD_RELAY_PATH_INVALID');
  const headers={...(opts.headers||{}),'X-SBR-Relay-Key':key};
  return fetcher(base+'/api/v10'+path,{...opts,headers,followRedirects:false,validateHttpsCertificates:true,escaping:false,muteHttpExceptions:true});
}
function discordRelayFetch_(path,opts){
  return DiscordRelayTransport_(PropertiesService.getScriptProperties(),(url,options)=>UrlFetchApp.fetch(url,options),path,opts);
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
    let response;try{response=discordRelayFetch_(path,{method:'get',headers:{Authorization:'Bot '+token},muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true});}catch(e){if(e?.message==='DISCORD_RELAY_CONFIG_REQUIRED')throw Error('ยังไม่ได้ตั้งค่า Discord Relay ใน Apps Script');throw new Error('เชื่อมต่อ Discord Relay ไม่สำเร็จ');}
    const code=response.getResponseCode();
    if(code!==200)throw new Error(DiscordSettingsHttpError_(code,response.getContentText(),path));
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
