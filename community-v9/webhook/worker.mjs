// A private-purpose Discord bot transport, not a general-purpose forwarding service.
// No persistent state, cron, credential logging, redirect following or automatic retries.
const snow='\\d{15,22}';
const emoji='(?:%[0-9A-Fa-f]{2}|[0-9*])+';
const channel='/channels/'+snow, message=channel+'/messages/'+snow;
const getRoutes=[
  /^\/users\/@me$/,
  /^\/users\/@me\/guilds\?limit=200$/,
  new RegExp('^/guilds/'+snow+'/(?:channels|roles|members/'+snow+')$'),
  new RegExp('^/guilds/'+snow+'/members\\?limit=1000(?:&after='+snow+')?$'),
  new RegExp('^/guilds/'+snow+'/members/search\\?query=[a-z0-9_.]{2,32}&limit=100$'),
  new RegExp('^'+channel+'$'),
  new RegExp('^'+channel+'/messages\\?limit=100(?:&before='+snow+')?$'),
  new RegExp('^'+message+'$'),
  new RegExp('^'+message+'/reactions/'+emoji+'\\?type=[01]&limit=100(?:&after='+snow+')?$'),
  new RegExp('^'+channel+'/polls/'+snow+'/answers/\\d{1,3}\\?limit=100(?:&after='+snow+')?$')
];
const postRoute=new RegExp('^'+channel+'/messages$');
const manageMessageRoute=new RegExp('^'+message+'$');
const reactionRoute=new RegExp('^'+message+'/reactions/'+emoji+'/@me$');
const reply=(status,code)=>Response.json({code,message:'SBR Discord Relay'},{status,headers:{'Cache-Control':'no-store'}});
function equal(a,b){if(typeof a!=='string'||typeof b!=='string'||!(/^[a-f0-9]{64}$/.test(a)&&/^[a-f0-9]{64}$/.test(b)))return false;let diff=0;for(let i=0;i<64;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;}
export async function handleDiscordRelay(request,env,send=fetch){
  if(!equal(request.headers.get('X-SBR-Relay-Key'),env.SBR_RELAY_KEY))return reply(401,'RELAY_AUTH_REQUIRED');
  const url=new URL(request.url);
  if(!url.pathname.startsWith('/api/v10/'))return reply(404,'RELAY_ROUTE_DENIED');
  const route=url.pathname.slice('/api/v10'.length)+url.search;
  const method=request.method;
  const allowed=method==='GET'?getRoutes.some(r=>r.test(route)):method==='POST'?postRoute.test(route):method==='PUT'?reactionRoute.test(route):method==='PATCH'?manageMessageRoute.test(route):method==='DELETE'?(manageMessageRoute.test(route)||reactionRoute.test(route)):false;
  if(!allowed||route.length>1024)return reply(404,'RELAY_ROUTE_DENIED');
  const auth=request.headers.get('Authorization')||'';
  if(!/^Bot [A-Za-z0-9_.-]{30,256}$/.test(auth))return reply(401,'RELAY_BOT_AUTH_REQUIRED');
  const headers=new Headers({Authorization:auth,'User-Agent':'DiscordBot (https://github.com/khem001/sheets-email-automation, 9.2)'});
  let body;
  if(method==='POST'||method==='PATCH'){
    const type=request.headers.get('Content-Type')||'';
    if(!/^application\/json(?:;.*)?$/i.test(type)&&!/^multipart\/form-data;\s*boundary=.+$/i.test(type))return reply(415,'RELAY_CONTENT_TYPE');
    const max=10*1024*1024;
    if(Number(request.headers.get('Content-Length')||0)>max)return reply(413,'RELAY_BODY_TOO_LARGE');
    const reader=request.body?.getReader();if(!reader)return reply(400,'RELAY_BODY_REQUIRED');
    const chunks=[];let length=0;
    try{while(true){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;if(length>max){await reader.cancel();return reply(413,'RELAY_BODY_TOO_LARGE');}chunks.push(value);}}catch(_){return reply(400,'RELAY_BODY_INVALID');}
    if(!length)return reply(400,'RELAY_BODY_REQUIRED');
    body=new Uint8Array(length);let offset=0;for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.byteLength;}
    headers.set('Content-Type',type);
  }
  try{
    const upstream=await send('https://discord.com/api/v10'+route,{method,headers,body,redirect:'manual'});
    if(upstream.status>=300&&upstream.status<400)return reply(502,'RELAY_UPSTREAM_REDIRECT');
    const out=new Headers({'Cache-Control':'no-store'});
    for(const name of ['Content-Type','Retry-After','X-RateLimit-Limit','X-RateLimit-Remaining','X-RateLimit-Reset','X-RateLimit-Reset-After','X-RateLimit-Bucket','X-RateLimit-Global','X-RateLimit-Scope']){const value=upstream.headers.get(name);if(value!==null)out.set(name,value);}
    return new Response(upstream.body,{status:upstream.status,headers:out});
  }catch(_){return reply(502,'RELAY_UPSTREAM_UNCERTAIN');}
}

const hex=bytes=>Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
async function webhookMac(key,text){const enc=new TextEncoder(),k=await crypto.subtle.importKey('raw',enc.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',k,enc.encode(text)));}
export async function handleDriveWebhook(request,env,send=fetch,now=Date.now()){
  const h=request.headers,channel=h.get('X-Goog-Channel-ID'),resource=h.get('X-Goog-Resource-ID'),number=h.get('X-Goog-Message-Number'),state=h.get('X-Goog-Resource-State'),key=env.SBR_DRIVE_WEBHOOK_KEY;
  if(request.method!=='POST'||!/^[a-f0-9]{64}$/.test(key||'')||!/^[a-f0-9-]{36}$/.test(channel||'')||!/^[A-Za-z0-9_=-]{1,200}$/.test(resource||'')||!/^[1-9]\d{0,29}$/.test(number||'')||!equal(h.get('X-Goog-Channel-Token'),await webhookMac(key,'drive-channel-v1\n'+channel)))return new Response(null,{status:403});
  if(state==='sync')return new Response(null,{status:204});
  if(!['update','trash','untrash','remove','add','change'].includes(state))return new Response(null,{status:403});
  const target=env.SBR_DRIVE_CALLBACK_URL;
  if(!/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,200}\/exec$/.test(target||''))return new Response(null,{status:503});
  const event={ts:now,channel,resource,number,state};event.sig=await webhookMac(key,['drive-event-v1',now,channel,resource,number,state].join('\n'));
  try{
    let res=await send(target,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(event),redirect:'manual'});
    if([302,303].includes(res.status)){
      const dest=new URL(res.headers.get('Location')||'');
      if(dest.protocol!=='https:'||dest.hostname!=='script.googleusercontent.com'||dest.username||dest.password||dest.port)return new Response(null,{status:503});
      res=await send(dest.href,{method:'GET',redirect:'manual'});
    }
    if(!res.ok||!String(res.headers.get('Content-Type')||'').includes('application/json'))return new Response(null,{status:503});
    const body=await res.text();if(body.length>128||JSON.parse(body).ok!==true)return new Response(null,{status:503});
    return new Response(null,{status:204});
  }catch(_){return new Response(null,{status:503});}
}
export default {fetch(request,env){return new URL(request.url).pathname==='/sbr/drive-notify'?handleDriveWebhook(request,env):handleDiscordRelay(request,env);}};

