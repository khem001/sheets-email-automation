/** Conservative manual recovery classification. Never infer that an attempted POST failed. */
function DiscordRecoveryMode_(item,r,now){
  if(!item||!item.table||!item.enabled||item.sourceError||!Number.isFinite(item.when)||item.when>now)return null;
  if(item.recurring&&new Date(item.when+25200000).toISOString().slice(0,10)!==new Date(now+25200000).toISOString().slice(0,10))return null;
  if(!r)return !item.deliveryEvidence&&now>item.when+300000?'MISSED':null;
  if(r.key!==item.key||r.when!==item.when||r.format!==item.format||r.channelRole&&r.channelRole!==item.channel||r.resultJob||r.recoveryHistory&&(!Array.isArray(r.recoveryHistory)||r.recoveryHistory.length>=10))return null;
  const attempts=r.attempts||{},zero=k=>attempts[k]===undefined||attempts[k]===0;
  if(!r.messageId&&!r.pollId&&!item.existingMessage&&Object.values(attempts).every(n=>n===0)&&['REJECTED','EXPIRED'].includes(r.state))return 'RETRY';
  if(/^\d{15,22}$/.test(r.messageId||'')&&!r.pollId&&r.signature&&attempts.message===1&&zero('poll')&&
     ['PARTIAL','RETRY_LATER','REVIEW_REQUIRED'].includes(r.state)&&
     (!r.reason||['DELIVERY_WINDOW_ENDED','REACTION_WINDOW_ENDED','REACTIONS_PAUSED','DISABLED_BEFORE_SEND','REACTION_RETRY','REACTION_RATE_LIMIT','RATE_LIMIT'].includes(r.reason))&&
     (!item.existingMessage||item.existingMessage==='https://discord.com/channels/'+r.guildId+'/'+r.channelId+'/'+r.messageId))return 'RESUME';
  return null;
}
/** Scheduled and explicit owner-confirmed recovery use the same delivery engine. */
function DiscordDelivery_(core,d){
  'use strict';
  const snow=x=>typeof x==='string'&&/^\d{15,22}$/.test(x);
  const terminal=['SENT','REVIEW_REQUIRED','REJECTED','EXPIRED'];
  function dispatch(key,recovery){
    return d.lock(()=>{
      const initial=d.config();
      if(initial.sheetId&&!key.startsWith(initial.sheetId+'|'))return {key,state:'DISABLED'};
      let receipt=d.read(key),item=null;
      if(receipt&&receipt.key!==key)throw Error('RECEIPT_KEY_MISMATCH');
      if(!recovery&&receipt&&terminal.includes(receipt.state))return receipt;
      const persist=(state,extra={})=>{
        receipt={...(item?{when:item.when,format:item.format,channelRole:item.channel,...(item.recurring?{recurring:true,docId:item.docId,imageId:item.imageId}: {})}:{}),...receipt,...extra,key,state,updatedAt:d.now()};
        if(state==='SENT'&&!receipt.resultJob){
          const spec=receipt.resultSpec;
          if(spec&&Number.isInteger(spec.hours)&&spec.hours>=1&&spec.hours<=168&&(spec.poll||spec.emojis?.length)){
            const reactionHours=spec.emojis?.length?(spec.reactionHours??(spec.poll?0:spec.hours)):0;
            const wait=Math.max(spec.poll?spec.hours*3600000+60000:0,reactionHours*3600000);
            receipt.resultJob={state:'PENDING',dueAt:receipt.updatedAt+wait,attempts:0};
          }
        }
        d.write(key,receipt);return receipt;
      };
      if(!recovery&&receipt&&receipt.state==='SENDING')return persist('REVIEW_REQUIRED',{reason:'UNCERTAIN_PREVIOUS_SEND'});
      if(!recovery&&receipt&&!['RETRY_LATER','PARTIAL'].includes(receipt.state))throw Error('INVALID_RECEIPT');
      const now=d.now();
      const config=d.config();
      if(recovery){if(config.enabled||config.manualReady!==true)throw Error('RECOVERY_PAUSE_REQUIRED');config.manual=true;}
      else if(!config.enabled)return {key,state:'DISABLED'};
      if(!snow(config.guildId)||!snow(config.botId)||!config.token)throw Error('BOT_NOT_CONFIGURED');
      item=d.resolve(key);
      if(!item||item.key!==key||!item.enabled||item.sourceError||item.deliveryEvidence&&!receipt){if(recovery)throw Error('RECOVERY_SOURCE_REQUIRED');return {key,state:'DISABLED_OR_MISSING'};}
      if(!Number.isFinite(item.when))throw Error('INVALID_SCHEDULE');
      const mode=recovery?DiscordRecoveryMode_(item,receipt,now):null;
      if(recovery&&(!mode||item.when!==recovery.when))throw Error('RECOVERY_NOT_SAFE');
      const deadline=(recovery?now:item.when)+300000;
      if(now<item.when)return {key,state:'NOT_DUE',nextAt:item.when};
      if(!recovery&&now>deadline)return persist(receipt&&receipt.messageId?'REVIEW_REQUIRED':'EXPIRED',{reason:'DELIVERY_WINDOW_ENDED'});
      if(receipt&&receipt.nextAt>now){if(recovery)throw Error('RECOVERY_RATE_LIMIT');return receipt;}
      const throttle=d.throttleUntil();
      if(throttle>now){if(recovery)throw Error('RECOVERY_RATE_LIMIT');return {key,state:'THROTTLED',nextAt:throttle};}
      const channelId=config.channels[item.channel];
      if(!snow(channelId))throw Error('ROOM_NOT_CONFIGURED');
      let prepared;
      try{
        prepared=d.prepare(item,config);
        if(!prepared||!prepared.message||!prepared.digest||((item.format===2)!==!!prepared.poll)||((item.format!==3)!==!!prepared.image))throw Error('INVALID_PAYLOAD');
      }catch(e){if(recovery)throw Error(DiscordSourceReason_(e));return persist(receipt&&receipt.messageId?'REVIEW_REQUIRED':'REJECTED',{reason:DiscordSourceReason_(e)});}
      const signature=d.hash(JSON.stringify([key,item.when,item.format,channelId,config.guildId,config.botId,prepared.digest]));
      if(receipt&&(!recovery||receipt.signature)&&receipt.signature!==signature){if(recovery)throw Error('RECOVERY_SOURCE_OR_DESTINATION_CHANGED');return persist('REVIEW_REQUIRED',{reason:'SOURCE_OR_DESTINATION_CHANGED'});}
      if(recovery){
        if(mode==='RESUME'&&(receipt.channelId!==channelId||receipt.guildId!==config.guildId||receipt.resultSpec?.reactionHours!==undefined&&receipt.resultSpec.reactionHours!==(prepared.reactionHours??24)))throw Error('RECOVERY_SOURCE_OR_DESTINATION_CHANGED');
        const token=d.hash(JSON.stringify([key,item.when,item.row,item.sheetId,item.title,item.docId,item.imageId,signature,prepared.reactionHours,receipt,mode]));
        if(recovery.preview===true)return {mode,token,title:item.title,when:item.when,channel:item.channel,channelId,guildId:config.guildId,content:prepared.message.content,mentions:prepared.mentions||[],poll:prepared.poll?.poll||null,reactions:prepared.reactions||[],done:receipt?.reactionsDone||[],messageId:receipt?.messageId||null,imageId:item.imageId||null,imagePreview:prepared.image&&d.previewImage?d.previewImage(prepared.image):null};
        if(recovery.confirmed!==true||recovery.token!==token)throw Error('RECOVERY_PREVIEW_CHANGED');
        if(!d.enabled(key,config))throw Error('RECOVERY_SOURCE_CHANGED');
        if(mode==='RESUME'&&(!d.verifyMain||!d.verifyMain(config,receipt,prepared)))throw Error('RECOVERY_MESSAGE_NOT_VERIFIED');
        const previous=receipt||{},audit={at:now,mode,previousState:previous.state||'PENDING',previousReason:previous.reason||null,previousUpdatedAt:previous.updatedAt||null,attempts:previous.attempts||{},messageId:previous.messageId||null,pollId:previous.pollId||null};
        const history=[...(previous.recoveryHistory||[]),audit];
        if(mode==='RESUME')receipt={...previous,recoveryHistory:history};
        else receipt=null;
        recovery.audit=history;
      }
      if(!receipt)receipt={key,signature,channelId,guildId:config.guildId,when:item.when,format:item.format,channelRole:item.channel,attempts:{message:0,poll:0},resultSpec:item.channel==='ACTIVITY'&&Array.isArray(prepared.reactions)?{version:1,emojis:prepared.reactions.slice(),poll:!!prepared.poll,hours:prepared.poll?prepared.poll.poll?.duration:(prepared.reactionHours??24),reactionHours:prepared.reactionHours??24,botId:config.botId,guildId:config.guildId}:null};
      if(recovery){receipt.recoveryHistory=recovery.audit;if(mode!=='RESUME')receipt.manualMessageAt=now;}
      if(receipt.channelId!==channelId||!receipt.attempts||typeof receipt.attempts!=='object')throw Error('INVALID_RECEIPT');
      let channel;
      try{channel=d.channel(config,channelId);}catch(e){
        if(e.status===401){d.pause();return persist(receipt.messageId?'REVIEW_REQUIRED':'REJECTED',{reason:'PREFLIGHT_401'});}
        if([403,404].includes(e.status))return persist(receipt.messageId?'REVIEW_REQUIRED':'REJECTED',{reason:'PREFLIGHT_'+e.status});
        if(e.status===429&&typeof e.retryAfter==='number'&&Number.isFinite(e.retryAfter)&&e.retryAfter>0&&e.retryAfter<=86400){
          const nextAt=d.now()+Math.max(1000,Math.ceil(e.retryAfter*1000));d.setThrottle(nextAt);
          const preflightAttempts=(receipt.preflightAttempts||0)+1;
          return persist(preflightAttempts>=3||nextAt>deadline?(receipt.messageId?'REVIEW_REQUIRED':'EXPIRED'):'RETRY_LATER',{reason:'PREFLIGHT_RATE_LIMIT',nextAt,preflightAttempts});
        }
        return persist('REVIEW_REQUIRED',{reason:'PREFLIGHT_FAILED'});
      }
      if(!channel||channel.id!==channelId||channel.guild_id!==config.guildId||![0,5].includes(channel.type))return persist('REJECTED',{reason:'DESTINATION_MISMATCH'});
      const reactions=prepared.reactions||[];
      if(!Array.isArray(reactions)||reactions.length>10||new Set(reactions).size!==reactions.length||reactions.some(x=>typeof x!=='string'||!x||x.length>64)||reactions.length&&typeof d.react!=='function')return persist('REVIEW_REQUIRED',{reason:'INVALID_REACTIONS'});
      const phases=['message',...(reactions.length?['reactions']:[]),...(prepared.poll?['poll']:[])];
      for(const phase of phases){
        if(phase==='reactions'){
          if(!snow(receipt.messageId))return persist('REVIEW_REQUIRED',{reason:'REACTION_MESSAGE_MISSING'});
          const done=Array.isArray(receipt.reactionsDone)?receipt.reactionsDone.slice():[];
          if(done.some(x=>!reactions.includes(x))||new Set(done).size!==done.length)return persist('REVIEW_REQUIRED',{reason:'INVALID_REACTION_RECEIPT'});
          for(const emoji of reactions){
            if(done.includes(emoji))continue;
            if(!d.enabled(key,config))return persist('PARTIAL',{reason:'REACTIONS_PAUSED'});
            if(d.now()>deadline)return persist('REVIEW_REQUIRED',{reason:'REACTION_WINDOW_ENDED'});
            if(d.throttleUntil()>d.now())return persist('RETRY_LATER',{nextAt:d.throttleUntil(),reason:'RATE_LIMIT'});
            const attempts={...receipt.attempts},k='reaction:'+emoji;
            attempts[k]=(attempts[k]||0)+1;
            if(attempts[k]>3)return persist('REVIEW_REQUIRED',{reason:'REACTION_RETRY_LIMIT'});
            // PUT @me is idempotent. Preserve the known main-message receipt before each request.
            persist('PARTIAL',{phase:'reactions',attempts,reactionsDone:done.slice(),nextAt:0});
            if(!d.enabled(key,config))return persist('PARTIAL',{reason:'REACTIONS_PAUSED',attempts:{...attempts,[k]:attempts[k]-1}});
            let response;
            try{response=d.react(config,channelId,receipt.messageId,emoji);}
            catch(e){response={status:503};}
            if(response?.status===204){done.push(emoji);persist('PARTIAL',{reactionsDone:done.slice(),reason:null,nextAt:0});continue;}
            if(response?.status===401)d.pause();
            if(response?.status===429){
              const sec=response.retryAfter;
              if(typeof sec!=='number'||!Number.isFinite(sec)||sec<=0||sec>86400)return persist('REVIEW_REQUIRED',{reason:'INVALID_RATE_LIMIT_RESPONSE'});
              const nextAt=d.now()+Math.max(1000,Math.ceil(sec*1000));d.setThrottle(nextAt);
              return persist(nextAt>deadline||attempts[k]>=3?'REVIEW_REQUIRED':'RETRY_LATER',{reason:'REACTION_RATE_LIMIT',nextAt});
            }
            if(response?.status>=500&&attempts[k]<3){
              const nextAt=d.now()+2000;
              return persist(nextAt>deadline?'REVIEW_REQUIRED':'RETRY_LATER',{reason:'REACTION_RETRY',nextAt});
            }
            return persist('REVIEW_REQUIRED',{reason:'REACTION_HTTP_'+(Number.isInteger(response?.status)?response.status:0)});
          }
          continue;
        }
        const field=phase==='message'?'messageId':'pollId';
        if(receipt[field]){if(!snow(receipt[field]))throw Error('INVALID_MESSAGE_ID');continue;}
        if(!d.enabled(key,config))return {key,state:'DISABLED',messageId:receipt.messageId||null};
        if(d.now()>deadline)return persist(receipt.messageId?'REVIEW_REQUIRED':'EXPIRED',{reason:'DELIVERY_WINDOW_ENDED'});
        if(d.throttleUntil()>d.now())return persist('RETRY_LATER',{nextAt:d.throttleUntil(),reason:'RATE_LIMIT'});
        const attempts={...receipt.attempts,[phase]:(receipt.attempts[phase]||0)+1};
        if(attempts[phase]>3)return persist('REVIEW_REQUIRED',{reason:'RETRY_LIMIT'});
        const nonce=d.hash(key+'|'+phase).slice(0,25);
        const body={...(phase==='message'?prepared.message:prepared.poll),nonce,enforce_nonce:true};
        persist('SENDING',{phase,attempts,nextAt:0});
        // Re-read the authoritative checkbox after durable pre-send storage, before any request.
        if(!d.enabled(key,config))return persist(receipt.messageId?'PARTIAL':'RETRY_LATER',{reason:'DISABLED_BEFORE_SEND',attempts:{...attempts,[phase]:attempts[phase]-1},nextAt:0});
        let result;
        try{result=d.send(config,channelId,body,phase==='message'?prepared.image:null);}
        catch(e){return persist('REVIEW_REQUIRED',{reason:'TRANSPORT_UNCERTAIN'});}
        if(!result||!Number.isInteger(result.status))return persist('REVIEW_REQUIRED',{reason:'INVALID_RESPONSE'});
        const s=result.status;
        if(s>=200&&s<300){
          if(!snow(result.id)||result.channelId!==channelId||result.authorId!==config.botId||(phase==='message'&&prepared.image&&result.attachmentCount!==1)||(phase==='poll'&&result.hasPoll!==true))return persist('REVIEW_REQUIRED',{reason:'RECEIPT_NOT_VERIFIED'});
          persist(phase==='poll'||(!prepared.poll&&!reactions.length)?'SENT':'PARTIAL',{[field]:result.id,...(phase==='message'?{sentAt:d.now()}:{}),reason:null,nextAt:0});
          continue;
        }
        if(s===429){
          const sec=result.retryAfter;
          if(typeof sec!=='number'||!Number.isFinite(sec)||sec<=0||sec>86400)return persist('REVIEW_REQUIRED',{reason:'INVALID_RATE_LIMIT_RESPONSE'});
          const nextAt=d.now()+Math.max(1000,Math.ceil(sec*1000));
          d.setThrottle(nextAt);
          if(nextAt>deadline||attempts[phase]>=3)return persist(receipt.messageId?'REVIEW_REQUIRED':'EXPIRED',{reason:'RATE_LIMIT_WINDOW',nextAt});
          return persist('RETRY_LATER',{reason:'RATE_LIMIT',nextAt});
        }
        if(s===401)d.pause();
        if([400,401,403,404,413,422].includes(s))return persist(receipt.messageId?'REVIEW_REQUIRED':'REJECTED',{reason:'HTTP_'+s});
        return persist('REVIEW_REQUIRED',{reason:'HTTP_'+s});
      }
      return receipt.state==='SENT'?receipt:persist('SENT',{reason:null,nextAt:0});
    });
  }
  return {dispatch};
}

function discordDeliveryHash_(value){
  const digest=typeof value==='string'?Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,value,Utilities.Charset.UTF_8):Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,value);
  return digest.map(b=>('0'+((b+256)%256).toString(16)).slice(-2)).join('');
}
function discordDeliveryReceiptKey_(key){return 'DC_RECEIPT_'+discordDeliveryHash_(key);}
/** Detect supported raster formats from the actual bytes, not the Drive label. */
function DiscordAttachmentType_(bytes){
  if(!bytes||!Number.isInteger(bytes.length)||bytes.length<=0||bytes.length>8*1024*1024)throw Error('IMAGE_SIZE_INVALID');
  const sig=Array.from(bytes.slice(0,16),x=>(x+256)%256);
  const ascii=(a,b)=>String.fromCharCode.apply(null,sig.slice(a,b));
  if(sig.length>=8&&sig.slice(0,8).join(',')==='137,80,78,71,13,10,26,10')return {type:'image/png',ext:'png'};
  if(sig.length>=3&&sig[0]===255&&sig[1]===216&&sig[2]===255)return {type:'image/jpeg',ext:'jpg'};
  if(['GIF87a','GIF89a'].includes(ascii(0,6)))return {type:'image/gif',ext:'gif'};
  if(ascii(0,4)==='RIFF'&&ascii(8,12)==='WEBP'&&['VP8 ','VP8L','VP8X'].includes(ascii(12,16)))return {type:'image/webp',ext:'webp'};
  throw Error('IMAGE_SIGNATURE_INVALID');
}
function DiscordAttachmentPrepare_(file){
  let size,blob,bytes;
  try{size=file.getSize();}catch(e){throw Error('IMAGE_READ_FAILED');}
  if(!Number.isFinite(size)||size<=0||size>8*1024*1024)throw Error('IMAGE_SIZE_INVALID');
  try{blob=file.getBlob();bytes=blob.getBytes();}catch(e){throw Error('IMAGE_READ_FAILED');}
  const detected=DiscordAttachmentType_(bytes);
  // Only the local attachment metadata is changed, never the source Drive file or bytes.
  try{blob=blob.setContentType(detected.type).setName('attachment.'+detected.ext);
    if(blob.getContentType()!==detected.type||blob.getName()!=='attachment.'+detected.ext)throw Error('metadata');
  }catch(e){throw Error('IMAGE_ATTACHMENT_INVALID');}
  return {blob,bytes};
}
/** Only controlled error codes may leave the preparation path. */
function DiscordSourceReason_(e){
  const code=String(e?.message||'');
  return ['DOC_READ_FAILED','DOC_LINK_OFFSET_MISMATCH','INVALID_LINK_RUN','PAYLOAD_INVALID','INVALID_PAYLOAD','INVALID_REACTION_DURATION','IMAGE_READ_FAILED','IMAGE_SIZE_INVALID','IMAGE_SIGNATURE_INVALID','IMAGE_ATTACHMENT_INVALID','MENTION_PAYLOAD_INVALID','MENTION_USERNAME_INVALID','MENTION_LIMIT_EXCEEDED','MENTION_LOOKUP_INVALID','MENTION_USERNAME_NOT_FOUND','MENTION_USERNAME_AMBIGUOUS','MENTION_MEMBER_INVALID','MENTION_MESSAGE_TOO_LONG','MENTION_LOOKUP_FAILED','MENTION_RATE_LIMIT'].includes(code)?code:'SOURCE_INVALID_OR_UNAVAILABLE';
}
function discordDeliveryService_(management){
  const p=PropertiesService.getScriptProperties(),core=CommunityDiscordCore(),history=discordHistoryStore_(p);
  function config(){
    const ready=!!p.getProperty('DISCORD_SHEET_ID')&&p.getProperty('DISCORD_SOURCE_LAYOUT')==='SBR_TABLE_V1'&&p.getProperty('DISCORD_HISTORY_SHEET_ID')===p.getProperty('DISCORD_SHEET_ID');
    return {enabled:ready&&p.getProperty('DISCORD_ENABLED')==='true',manualReady:ready&&p.getProperty('DISCORD_ENABLED')==='false',token:p.getProperty('DISCORD_BOT_TOKEN'),botId:p.getProperty('DISCORD_BOT_ID'),guildId:p.getProperty('DISCORD_GUILD_ID'),channels:JSON.parse(p.getProperty('DISCORD_CHANNEL_MAP')||'{}'),sheetId:p.getProperty('DISCORD_SHEET_ID')};
  }
  function call(c,path,method,payload,image){
    const regular=/^\/channels\/\d{15,22}(\/messages)?$/.test(path);
    const reaction=method==='put'&&/^\/channels\/\d{15,22}\/messages\/\d{15,22}\/reactions\/(?:%[0-9A-F]{2}|[0-9*])+\/@me$/i.test(path);
    const readMessage=method==='get'&&/^\/channels\/\d{15,22}\/messages\/\d{15,22}$/.test(path);
    const memberSearch=method==='get'&&/^\/guilds\/\d{15,22}\/members\/search\?query=[a-z0-9_.]{2,32}&limit=100$/.test(path)&&path.startsWith('/guilds/'+c.guildId+'/');
    if(!regular&&!reaction&&!readMessage&&!memberSearch)throw Error('INVALID_PATH');
    const opts={method,headers:{Authorization:'Bot '+c.token},muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true};
    if(payload){
      if(image){opts.payload={payload_json:JSON.stringify({...payload,attachments:[{id:0,filename:image.getName()}]}),'files[0]':image};}
      else {opts.contentType='application/json';opts.payload=JSON.stringify(payload);}
    }
    const response=discordRelayFetch_(path,opts);
    const status=response.getResponseCode();let body={};
    try{body=JSON.parse(response.getContentText())||{};}catch(e){}
    const headers=response.getAllHeaders(),retryKey=Object.keys(headers).find(k=>k.toLowerCase()==='retry-after');
    let retryAfter=typeof body.retry_after==='number'?body.retry_after:null;
    if(retryKey&&Number.isFinite(Number(headers[retryKey])))retryAfter=Math.max(retryAfter||0,Number(headers[retryKey]));
    if(method==='get'){if(status!==200){const error=new Error('CHANNEL_PREFLIGHT_FAILED');error.status=status;error.retryAfter=retryAfter;throw error;}return body;}
    return {status,id:body.id,channelId:body.channel_id,authorId:body.author&&body.author.id,retryAfter,attachmentCount:Array.isArray(body.attachments)?body.attachments.length:0,hasPoll:!!body.poll};
  }
  function resolveMentions(c,message){
    return DiscordResolveUsernames_(message,username=>{
      if(!/^\d{15,22}$/.test(c.guildId||'')||p.getProperty('DISCORD_GUILD_ID')!==c.guildId||p.getProperty('DISCORD_BOT_TOKEN')!==c.token||p.getProperty('DISCORD_SHEET_ID')!==c.sheetId)throw Error('MENTION_LOOKUP_FAILED');
      if(Number(p.getProperty('DISCORD_THROTTLE_UNTIL')||0)>Date.now())throw Error('MENTION_RATE_LIMIT');
      try{return call(c,'/guilds/'+c.guildId+'/members/search?query='+encodeURIComponent(username)+'&limit=100','get');}
      catch(e){
        if(e.status===429){
          const sec=e.retryAfter;
          if(typeof sec==='number'&&Number.isFinite(sec)&&sec>0&&sec<=86400)p.setProperty('DISCORD_THROTTLE_UNTIL',String(Math.max(Number(p.getProperty('DISCORD_THROTTLE_UNTIL')||0),Date.now()+Math.max(1000,Math.ceil(sec*1000)))));
          throw Error('MENTION_RATE_LIMIT');
        }
        throw Error('MENTION_LOOKUP_FAILED');
      }
    });
  }
  let resolved=null;
  const dependencies={
    lock:fn=>{const l=LockService.getScriptLock();if(!l.tryLock(5000))return {state:'BUSY'};try{return fn();}finally{l.releaseLock();}},
    now:()=>Date.now(),
    config,
    enabled:(key,c)=>{
      if(p.getProperty('DISCORD_ENABLED')!==(c.manual?'false':'true')||p.getProperty('DISCORD_BOT_ID')!==c.botId||p.getProperty('DISCORD_BOT_TOKEN')!==c.token||p.getProperty('DISCORD_GUILD_ID')!==c.guildId||p.getProperty('DISCORD_SHEET_ID')!==c.sheetId||p.getProperty('DISCORD_HISTORY_SHEET_ID')!==c.sheetId||!resolved||JSON.parse(p.getProperty('DISCORD_CHANNEL_MAP')||'{}')[resolved.channel]!==c.channels[resolved.channel])return false;
      const latest=discordCalendarReader_().read(c.sheetId,resolved.when,{key}).items.find(i=>i.key===key);
      return !!(latest&&latest.enabled&&!latest.sourceError&&latest.when===resolved.when&&latest.channel===resolved.channel&&latest.format===resolved.format&&latest.imageId===resolved.imageId&&latest.docId===resolved.docId);
    },
    resolve:(key,when)=>{const id=p.getProperty('DISCORD_SHEET_ID');if(!id||!key.startsWith(id+'|'))return null;return resolved=(management===true?discordCalendarReader_({preview:true,refresh:true}):discordCalendarReader_()).read(id,Number.isFinite(when)?when:Date.now(),{key}).items.find(i=>i.key===key)||null;},
    read:key=>history.read(key),
    write:(key,r)=>history.write(key,r),
    throttleUntil:()=>Number(p.getProperty('DISCORD_THROTTLE_UNTIL')||0),
    setThrottle:until=>p.setProperty('DISCORD_THROTTLE_UNTIL',String(until)),
    pause:()=>p.setProperty('DISCORD_ENABLED','false'),
    hash:discordDeliveryHash_,
    channel:(c,id)=>call(c,'/channels/'+id,'get'),
    verifyMain:(c,r,prepared)=>{const msg=call(c,'/channels/'+r.channelId+'/messages/'+r.messageId,'get');return msg.id===r.messageId&&msg.channel_id===r.channelId&&msg.author?.id===c.botId&&msg.content===prepared.message.content&&(!prepared.image||msg.attachments?.length===1);},
    previewImage:blob=>{const bytes=blob.getBytes();return bytes.length<=1024*1024?'data:'+blob.getContentType()+';base64,'+Utilities.base64Encode(bytes):null;},
    resolveMentions,
    prepare:(item,c)=>{
      let body;try{body=DocumentApp.openById(item.docId).getBody();}catch(e){throw Error('DOC_READ_FAILED');}
      let source;try{source=discordReadDocLinks_(body);}catch(e){if(e?.message==='DOC_LINK_OFFSET_MISMATCH')throw e;throw Error('DOC_READ_FAILED');}
      const hours=Number(p.getProperty('DISCORD_POLL_HOURS')||24),multiselect=p.getProperty('DISCORD_POLL_MULTI')==='true';
      const reactionHours=Number(p.getProperty('DISCORD_REACTION_HOURS')||24);
      if(!Number.isInteger(reactionHours)||reactionHours<1||reactionHours>168)throw Error('INVALID_REACTION_DURATION');
      let out;try{out=core.payload(item,source.text,{hours,multiselect,linkRuns:source.linkRuns,guildId:c.guildId});}catch(e){if(e?.message==='INVALID_LINK_RUN')throw e;throw Error('PAYLOAD_INVALID');}
      const resolvedMentions=resolveMentions(c,out.message);out.message=resolvedMentions.message;
      let image=null,imageHash='';
      if(out.imageId){
        let file;try{file=DriveApp.getFileById(out.imageId);}catch(e){throw Error('IMAGE_READ_FAILED');}
        const attachment=DiscordAttachmentPrepare_(file);
        image=attachment.blob;
        imageHash=discordDeliveryHash_(attachment.bytes);
      }
      return {message:out.message,poll:out.poll,image,reactions:out.reactions,reactionHours,mentions:resolvedMentions.mentions,digest:discordDeliveryHash_(JSON.stringify([out.message,out.poll,imageHash,out.reactions]))};
    },
    send:(c,id,body,image)=>call(c,'/channels/'+id+'/messages','post',body,image),
    react:(c,id,messageId,emoji)=>{if(!discordChoiceEmoji_(emoji))throw Error('INVALID_REACTION');return call(c,'/channels/'+id+'/messages/'+messageId+'/reactions/'+encodeURIComponent(emoji)+'/@me','put');}
  };
  return management===true?dependencies:DiscordDelivery_(core,dependencies);
}
// Private entry only; never expose as a browser RPC or install a trigger until integration review.
function discordDispatchDue_(key){return discordDeliveryService_().dispatch(key);}
function communityDiscordRecoveryPreview(key,when){
  discordCalendarOwner_();if(typeof key!=='string'||key.length>400||!Number.isSafeInteger(when))throw Error('RECOVERY_INVALID_REQUEST');
  return discordDeliveryService_().dispatch(key,{preview:true,when});
}
function communityDiscordRecoveryConfirm(key,when,token,confirmed){
  discordCalendarOwner_();if(typeof key!=='string'||key.length>400||!Number.isSafeInteger(when)||typeof token!=='string'||!(/^[a-f0-9]{64}$/).test(token)||confirmed!==true)throw Error('RECOVERY_INVALID_REQUEST');
  const r=discordDeliveryService_().dispatch(key,{when,token,confirmed:true});
  return {state:r.state,reason:r.reason||null,messageId:r.messageId||null,pollId:r.pollId||null};
}


/** Read hyperlink runs without modifying the source Google Doc. */
function discordReadDocLinks_(body){
  const text=body.getText(), rich=body.editAsText(), flat=rich.getText(), runs=[];
  if(flat.length){
    const starts=rich.getTextAttributeIndices();
    for(let i=0;i<starts.length;i++){
      const start=starts[i],end=i+1<starts.length?starts[i+1]:flat.length,url=rich.getLinkUrl(start);
      if(!url)continue;
      const last=runs[runs.length-1];
      if(last&&last.end===start&&last.url===url)last.end=end;
      else runs.push({start,end,url});
    }
  }
  // Never apply offsets to a different text representation.
  if(runs.length&&flat!==text)throw Error('DOC_LINK_OFFSET_MISMATCH');
  return {text,linkRuns:runs};
}


/** Owner preview of one delivered Activity; read-only. Aggregate unique humans, never persist voter IDs. */
function DiscordActivityResultReader_(d){
  const snow=x=>typeof x==='string'&&/^\d{15,22}$/.test(x);
  const int=x=>Number.isSafeInteger(x)&&x>=0;
  const emojiKey=x=>String(x).replace(/\uFE0F/g,'');
  function collect(receipt,botId,now){
    if(!receipt||receipt.state!=='SENT'||!snow(receipt.messageId)||!snow(receipt.channelId)||!snow(botId))throw Error('RESULT_RECEIPT_REQUIRED');
    const spec=receipt.resultSpec;
    if(!spec||spec.version!==1||!Array.isArray(spec.emojis)||spec.emojis.length>10||spec.emojis.some(e=>typeof e!=='string'||!e||e.length>64)||new Set(spec.emojis.map(emojiKey)).size!==spec.emojis.length||typeof spec.poll!=='boolean'||spec.poll!==(receipt.format===2))throw Error('RESULT_SPEC_REQUIRED');
    if(!spec.emojis.length&&!spec.poll)return {status:'NOT_APPLICABLE'};
    // Old receipts preserve their original behavior. New receipts freeze the
    // independent Reaction duration at delivery, not the current UI setting.
    if(spec.reactionHours!==undefined&&(!Number.isInteger(spec.reactionHours)||spec.reactionHours<1||spec.reactionHours>168))throw Error('RESULT_REACTION_DURATION_INVALID');
    if(spec.poll&&!snow(receipt.pollId))throw Error('RESULT_POLL_REQUIRED');
    const main=d.message(receipt.channelId,receipt.messageId);
    function verify(msg,id){
      if(!msg||msg.id!==id||msg.channel_id!==receipt.channelId||msg.author?.id!==botId)throw Error('RESULT_MESSAGE_MISMATCH');
    }
    verify(main,receipt.messageId);
    const posted=Date.parse(main.timestamp);
    const originalWindow=receipt.manualMessageAt??receipt.when;
    if(!Number.isFinite(posted)||!Number.isFinite(originalWindow)||posted<originalWindow-1000||posted>originalWindow+300000)throw Error('RESULT_MESSAGE_TIME_MISMATCH');
    let pollMsg=null,poll=null;
    if(spec.poll){
      pollMsg=d.message(receipt.channelId,receipt.pollId);verify(pollMsg,receipt.pollId);
      poll=pollMsg.poll;
      if(!poll||!Array.isArray(poll.answers)||poll.answers.length<2||poll.answers.length>10)throw Error('RESULT_POLL_UNAVAILABLE');
      const expiry=Date.parse(poll.expiry);
      if(!Number.isFinite(expiry))throw Error('RESULT_POLL_EXPIRY_UNKNOWN');
      const reactionEnd=spec.emojis.length&&spec.reactionHours!==undefined?posted+spec.reactionHours*3600000:posted;
      const notBefore=Math.max(expiry,reactionEnd);
      if(now<notBefore||poll.results?.is_finalized!==true)return {status:'WAITING',notBefore};
    }else{
      const notBefore=posted+(spec.reactionHours??24)*3600000;
      if(now<notBefore)return {status:'WAITING',notBefore};
    }
    const union=new Set(),reactionUsers=new Set(),pollUsers=new Set(),reactions=[],answers=[];
    let requests=0;
    function people(load,expected){
      if(!int(expected)||expected>2000)throw Error('RESULT_COUNT_LIMIT');
      const all=new Set(),humans=new Set();let after='';
      while(all.size<expected){
        if(++requests>80)throw Error('RESULT_REQUEST_LIMIT');
        const page=load(after);
        if(!Array.isArray(page)||page.length>100||!page.length)throw Error('RESULT_PAGE_INCOMPLETE');
        let last=after;
        for(const u of page){
          if(!snow(u?.id)||all.has(u.id)||after&&BigInt(u.id)<=BigInt(after)||u.bot!==undefined&&typeof u.bot!=='boolean')throw Error('RESULT_PAGE_INVALID');
          all.add(u.id);
          if(!last||BigInt(u.id)>BigInt(last))last=u.id;
          if(u.bot!==true&&u.id!==botId)humans.add(u.id);
        }
        if(all.size>expected||page.length<100&&all.size<expected||last===after)throw Error('RESULT_COUNT_CHANGED');
        after=last;
      }
      return humans;
    }
    const raw=main.reactions===undefined?[]:main.reactions;
    if(!Array.isArray(raw))throw Error('RESULT_REACTIONS_UNAVAILABLE');
    function reactionShape(msg){
      const list=msg.reactions===undefined?[]:msg.reactions;
      if(!Array.isArray(list))throw Error('RESULT_REACTIONS_UNAVAILABLE');
      return spec.emojis.map(emoji=>{
        const matches=list.filter(x=>!x.emoji?.id&&emojiKey(x.emoji?.name)===emojiKey(emoji));
        if(matches.length>1)throw Error('RESULT_REACTION_AMBIGUOUS');
        if(!matches.length)return {emoji,name:emoji,normal:0,burst:0};
        const x=matches[0],normal=x.count_details?.normal,burst=x.count_details?.burst;
        if(!int(normal)||!int(burst)||!int(x.count)||normal+burst!==x.count)throw Error('RESULT_REACTION_COUNT_UNKNOWN');
        return {emoji,name:x.emoji.name,normal,burst};
      });
    }
    const shape=reactionShape(main);
    for(const r of shape){
      const selected=new Set();
      for(const [type,n] of [[0,r.normal],[1,r.burst]]){
        for(const id of people(after=>d.reactors(receipt.channelId,receipt.messageId,r.name,type,after),n))selected.add(id);
      }
      selected.forEach(id=>{reactionUsers.add(id);union.add(id);});
      reactions.push({emoji:r.emoji,count:selected.size});
    }
    if(poll){
      const counts=poll.results.answer_counts;
      if(!Array.isArray(counts)||counts.some(x=>!Number.isInteger(x?.id)||!int(x.count))||new Set(counts.map(x=>x.id)).size!==counts.length)throw Error('RESULT_POLL_COUNTS_UNKNOWN');
      const ids=poll.answers.map(a=>a.answer_id);
      if(ids.some(x=>!Number.isInteger(x)||x<=0)||new Set(ids).size!==ids.length||counts.some(x=>!ids.includes(x.id)))throw Error('RESULT_POLL_ANSWERS_INVALID');
      for(const a of poll.answers){
        const n=counts.find(x=>x.id===a.answer_id)?.count||0;
        const voters=people(after=>d.voters(receipt.channelId,receipt.pollId,a.answer_id,after),n);
        voters.forEach(id=>{pollUsers.add(id);union.add(id);});
        answers.push({answerId:a.answer_id,text:String(a.poll_media?.text||'').slice(0,55),emoji:String(a.poll_media?.emoji?.name||'').slice(0,64),count:voters.size});
      }
    }
    // A changed reaction tally invalidates this snapshot; do not convert failure to zero.
    const finalMain=d.message(receipt.channelId,receipt.messageId);verify(finalMain,receipt.messageId);
    if(JSON.stringify(reactionShape(finalMain))!==JSON.stringify(shape))throw Error('RESULT_COUNT_CHANGED');
    return {status:'READY',participants:union.size,reactionParticipants:reactionUsers.size,pollParticipants:pollUsers.size,overlap:reactionUsers.size+pollUsers.size-union.size,reactions,answers,observedAt:d.now()};
  }
  return {collect};
}
function communityDiscordReadActivityResult(key){
  discordCalendarOwner_();
  const stored=discordStoredActivityResult_(key);
  return stored||discordReadActivityResult_(key,false);
}
function discordReadActivityResult_(key,automatic){
  const p=PropertiesService.getScriptProperties(),sheet=p.getProperty('DISCORD_SHEET_ID');
  if(!sheet||typeof key!=='string'||!key.startsWith(sheet+'|')||!/^[A-Za-z0-9_-]{10,180}$/.test(key.slice(sheet.length+1)))throw Error('RESULT_INVALID_KEY');
  const receipt=discordHistoryStore_(p).read(key);
  if(!receipt||receipt.key!==key||receipt.state!=='SENT'||!Number.isFinite(receipt.when)||!receipt.resultSpec)throw Error('RESULT_RECEIPT_REQUIRED');
  const token=p.getProperty('DISCORD_BOT_TOKEN'),botId=p.getProperty('DISCORD_BOT_ID'),channelId=JSON.parse(p.getProperty('DISCORD_CHANNEL_MAP')||'{}').ACTIVITY;
  if(!token||!/^\d{15,22}$/.test(botId||'')||channelId!==receipt.channelId)throw Error('RESULT_DESTINATION_CHANGED');
  const guildId=p.getProperty('DISCORD_GUILD_ID');
  if(automatic&&(p.getProperty('DISCORD_ENABLED')!=='true'||receipt.resultSpec.botId!==botId||receipt.resultSpec.guildId!==guildId))throw Error('RESULT_DESTINATION_CHANGED');
  // Automatic collection reads only the delivered Discord messages. Mapping is resolved separately at manual save.
  let calendar=null,item=null;
  if(!automatic){
    calendar=discordCalendarReader_({preview:true,refresh:true}).read(sheet,receipt.when);
    item=calendar.items.find(i=>i.key===key);
    if(!item||item.channel!=='ACTIVITY'||item.when!==receipt.when||item.format!==receipt.format||item.resultTarget?.status!=='READY')throw Error('RESULT_LAYOUT_REVIEW_REQUIRED');
  }
  const start=Date.now();
  function get(path){
    if(Date.now()-start>45000)throw Error('RESULT_READ_TIMEOUT');
    if(Number(p.getProperty('DISCORD_THROTTLE_UNTIL')||0)>Date.now())throw Error('RESULT_RATE_LIMIT');
    if(p.getProperty('DISCORD_BOT_ID')!==botId||p.getProperty('DISCORD_BOT_TOKEN')!==token||p.getProperty('DISCORD_SHEET_ID')!==sheet||p.getProperty('DISCORD_GUILD_ID')!==guildId||JSON.parse(p.getProperty('DISCORD_CHANNEL_MAP')||'{}').ACTIVITY!==channelId||automatic&&p.getProperty('DISCORD_ENABLED')!=='true')throw Error('RESULT_CONFIGURATION_CHANGED');
    const r=discordRelayFetch_(path,{method:'get',headers:{Authorization:'Bot '+token},muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true});
    let body;try{body=JSON.parse(r.getContentText());}catch(e){}
    const code=r.getResponseCode();
    if(code===429){
      const headers=r.getAllHeaders(),h=Object.keys(headers).find(k=>k.toLowerCase()==='retry-after');
      const sec=Math.max(Number(body?.retry_after)||0,h?Number(headers[h])||0:0);
      if(Number.isFinite(sec)&&sec>0&&sec<=86400)p.setProperty('DISCORD_THROTTLE_UNTIL',String(Math.max(Number(p.getProperty('DISCORD_THROTTLE_UNTIL')||0),Date.now()+Math.ceil(sec*1000))));
      throw Error('RESULT_RATE_LIMIT');
    }
    if(code!==200||!body)throw Error('RESULT_HTTP_'+code);
    return body;
  }
  const prefix=(ch,msg)=>'/channels/'+ch+'/messages/'+msg;
  const page=after=>'limit=100'+(after?'&after='+after:'');
  const reader=DiscordActivityResultReader_({
    now:()=>Date.now(),
    message:(ch,msg)=>get(prefix(ch,msg)),
    reactors:(ch,msg,emoji,type,after)=>get(prefix(ch,msg)+'/reactions/'+encodeURIComponent(emoji)+'?type='+type+'&'+page(after)),
    voters:(ch,msg,id,after)=>get('/channels/'+ch+'/polls/'+msg+'/answers/'+id+'?'+page(after)).users
  });
  const result=reader.collect(receipt,botId,Date.now());
  // No sheet writes, no triggers, no member sync or persistent identities.
  return automatic?result:{...result,tab:calendar.tab,sheetId:item.sheetId,when:item.when,target:item.resultTarget};
}


/** Reuse a completed, server-owned snapshot, not browser-supplied participant counts. */
function DiscordStoredActivitySnapshot_(r,config,hash){
  if(!r||r.resultJob?.state!=='READY')return null;
  const s=r.resultJob.snapshot,spec=r.resultSpec;
  if(r.state!=='SENT'||!spec||spec.botId!==config.botId||spec.guildId!==config.guildId||r.channelId!==config.channelId||
     !config.botId||!config.guildId||!config.channelId||!Number.isSafeInteger(r.when)||!r.signature||
     !/^\d{15,22}$/.test(r.messageId||'')||(spec.poll&&!/^\d{15,22}$/.test(r.pollId||'')))throw Error('RESULT_SNAPSHOT_IDENTITY_CHANGED');
  const count=x=>Number.isSafeInteger(x)&&x>=0&&x<=20000;
  if(!s||![s.participants,s.reactionParticipants,s.pollParticipants,s.overlap].every(count)||
     s.overlap>Math.min(s.reactionParticipants,s.pollParticipants)||
     s.participants!==s.reactionParticipants+s.pollParticipants-s.overlap||
     !Number.isSafeInteger(s.observedAt)||s.observedAt<r.when||
     !Array.isArray(s.reactions)||!Array.isArray(s.answers)||s.reactions.length>10||s.answers.length>10||
     s.reactions.some(x=>typeof x.emoji!=='string'||!count(x.count))||
     s.answers.some(x=>!Number.isInteger(x.answerId)||typeof x.emoji!=='string'||typeof x.text!=='string'||!count(x.count)))throw Error('RESULT_SNAPSHOT_INVALID');
  const snapshot={participants:s.participants,reactionParticipants:s.reactionParticipants,pollParticipants:s.pollParticipants,overlap:s.overlap,observedAt:s.observedAt,
    reactions:s.reactions.map(x=>({emoji:x.emoji,count:x.count})),
    answers:s.answers.map(x=>({answerId:x.answerId,emoji:x.emoji,text:x.text,count:x.count}))};
  return {...snapshot,status:'READY',source:'STORED',snapshotId:hash(JSON.stringify([r.key,r.signature,r.messageId,r.pollId||null,snapshot]))};
}
function discordStoredActivityResult_(key){
  const p=PropertiesService.getScriptProperties(),sheet=p.getProperty('DISCORD_SHEET_ID');
  if(!sheet||typeof key!=='string'||!key.startsWith(sheet+'|')||!/^[A-Za-z0-9_-]{10,180}$/.test(key.slice(sheet.length+1)))throw Error('RESULT_INVALID_KEY');
  const r=discordHistoryStore_(p).read(key);
  if(!r||r.key!==key)throw Error('RESULT_RECEIPT_REQUIRED');
  const result=DiscordStoredActivitySnapshot_(r,{botId:p.getProperty('DISCORD_BOT_ID'),guildId:p.getProperty('DISCORD_GUILD_ID'),channelId:JSON.parse(p.getProperty('DISCORD_CHANNEL_MAP')||'{}').ACTIVITY},discordDeliveryHash_);
  if(!result)return null;
  const cal=discordCalendarReader_({preview:true,refresh:true}).read(sheet,r.when);
  const item=cal.items.find(i=>i.key===key);
  if(!item||item.channel!=='ACTIVITY'||item.when!==r.when||item.format!==r.format||item.resultTarget?.status!=='READY')throw Error('RESULT_LAYOUT_REVIEW_REQUIRED');
  return {...result,tab:cal.tab,sheetId:item.sheetId,when:item.when,target:item.resultTarget};
}

/** Explicit QA-only single-cell save. No auto write, no Verified, no formula or layout changes. */
function DiscordActivityQaWriter_(d){
  const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{10,180}$/.test(x);
  const coord=x=>typeof x==='string'&&/^[A-Z]{1,3}[1-9]\d{0,4}$/.test(x);
  function validate(expected){
    if(!expected||!Number.isSafeInteger(expected.participants)||expected.participants<0||expected.participants>20000||
       !Number.isSafeInteger(expected.when)||!Number.isInteger(expected.sheetId)||expected.sheetId<0||
       typeof expected.tab!=='string'||!coord(expected.joiner)||!coord(expected.verified)||!coord(expected.percent)||
       expected.snapshotId!=null&&(typeof expected.snapshotId!=='string'||! /^[a-f0-9]{64}$/.test(expected.snapshotId)))throw Error('RESULT_PREVIEW_INVALID');
  }
  function match(target,expected){
    return target&&target.status==='READY'&&target.joiner===expected.joiner&&target.verified===expected.verified&&target.percent===expected.percent;
  }
  function save(key,qaId,expected,confirmed){
    d.authorize();
    if(confirmed!==true||!validId(qaId)||typeof key!=='string'||!key.startsWith(qaId+'|')||!validId(key.slice(qaId.length+1)))throw Error('RESULT_QA_CONFIRM_REQUIRED');
    validate(expected);
    d.guard(qaId);
    // Stored results are immutable snapshots; live results still require a fresh Discord read.
    const fresh=d.read(key);
    if(fresh.status!=='READY'||fresh.participants!==expected.participants||fresh.when!==expected.when||fresh.sheetId!==expected.sheetId||fresh.tab!==expected.tab||!match(fresh.target,expected)||(fresh.snapshotId||null)!==(expected.snapshotId||null))throw Error('RESULT_PREVIEW_CHANGED');
    if(fresh.target.joinerOccupied)throw Error('RESULT_CELL_OCCUPIED');
    return d.lock(()=>{
      d.guard(qaId);
      if(fresh.snapshotId&&(!d.snapshotId||d.snapshotId(key)!==fresh.snapshotId))throw Error('RESULT_SNAPSHOT_CHANGED');
      // Do not reuse cached A1 coordinates or write after the calendar has changed.
      const item=d.resolve(qaId,key,expected.when);
      if(!item||item.sheetId!==expected.sheetId||item.tab!==expected.tab||item.when!==expected.when||!match(item.target,expected))throw Error('RESULT_LAYOUT_CHANGED');
      if(item.target.joinerOccupied)throw Error('RESULT_CELL_OCCUPIED');
      const before=d.cells(qaId,item);
      if(!before||before.joiner?.userEnteredValue||before.joiner?.effectiveValue||before.joiner?.formattedValue)throw Error('RESULT_CELL_OCCUPIED');
      if(!d.formulaValid(before.percent,item.target))throw Error('RESULT_FORMULA_MISMATCH');
      const value=fresh.participants;
      // The only writable field is the selected participant cell's userEnteredValue.
      d.write(qaId,item,value);
      const after=d.cells(qaId,item);
      if(after?.joiner?.userEnteredValue?.numberValue!==value||
         JSON.stringify(after?.verified?.userEnteredValue??null)!==JSON.stringify(before.verified?.userEnteredValue??null)||
         JSON.stringify(after?.percent?.userEnteredValue??null)!==JSON.stringify(before.percent?.userEnteredValue??null))throw Error('RESULT_WRITE_VERIFY_REQUIRED');
      return {status:'SAVED',participants:value,tab:item.tab,cell:item.target.joiner};
    });
  }
  return {save};
}
function communityDiscordSaveActivityQa(key,qaId,expected,confirmed){
  if(PropertiesService.getScriptProperties().getProperty('DISCORD_SOURCE_LAYOUT')==='SBR_TABLE_V1')throw Error('ผลกิจกรรมจะเก็บในไฟล์ SBR Discord เท่านั้น');
  const p=PropertiesService.getScriptProperties();
  const guard=id=>{
    if(p.getProperty('DISCORD_SHEET_ID')!==id||p.getProperty('DISCORD_ENABLED')!=='false')throw Error('RESULT_QA_SOURCE_OR_PAUSE_REQUIRED');
    const m=Sheets.Spreadsheets.get(id,{fields:'spreadsheetId,properties(title)'});
    // A user-supplied, exact connected copy ID is required as well as a copy-style title.
    // This is an additional QA guard, not evidence of a Drive copy operation.
    if(m.spreadsheetId!==id||!/(?:สำเนา(?:\s.*)?$|^Copy of\s)/i.test(String(m.properties?.title||'').trim()))throw Error('RESULT_QA_COPY_REQUIRED');
  };
  function cells(id,item){
    const t=item.target,range="'"+item.tab.replace(/'/g,"''")+"'!"+t.joiner+':'+t.percent;
    const out=Sheets.Spreadsheets.get(id,{ranges:[range],fields:'sheets(properties(sheetId),data(startRow,startColumn,rowData(values(userEnteredValue,effectiveValue,formattedValue))))'});
    if(out.sheets?.length!==1||out.sheets[0].properties?.sheetId!==item.sheetId)throw Error('RESULT_SHEET_CHANGED');
    const b=out.sheets[0].data?.[0],v=b?.rowData?.[0]?.values||[];
    const m=t.joiner.match(/^([A-Z]+)(\d+)$/),col=[...m[1]].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1,row=Number(m[2])-1;
    if(!b||(b.startRow||0)!==row||(b.startColumn||0)!==col||discordActivityColumn_(col+1)+(row+1)!==t.verified||discordActivityColumn_(col+2)+(row+1)!==t.percent)throw Error('RESULT_SHEET_CHANGED');
    return {joiner:v[0]||{},verified:v[1]||{},percent:v[2]||{},row,col};
  }
  const writer=DiscordActivityQaWriter_({
    authorize:discordCalendarOwner_,
    guard,
    read:communityDiscordReadActivityResult,
    snapshotId:k=>{const r=discordHistoryStore_(p).read(k);if(!r||r.key!==k)return null;return DiscordStoredActivitySnapshot_(r,{botId:p.getProperty('DISCORD_BOT_ID'),guildId:p.getProperty('DISCORD_GUILD_ID'),channelId:JSON.parse(p.getProperty('DISCORD_CHANNEL_MAP')||'{}').ACTIVITY},discordDeliveryHash_)?.snapshotId||null;},
    lock:fn=>{const l=LockService.getScriptLock();if(!l.tryLock(5000))throw Error('RESULT_QA_BUSY');try{return fn();}finally{l.releaseLock();}},
    resolve:(id,k,when)=>{
      const receipt=discordHistoryStore_(p).read(k);
      if(!receipt||receipt.key!==k||receipt.state!=='SENT'||receipt.when!==when||!receipt.resultSpec)throw Error('RESULT_RECEIPT_REQUIRED');
      const cal=discordCalendarReader_({preview:true,refresh:true}).read(id,when);
      const item=cal.items.find(i=>i.key===k);
      if(!item||item.channel!=='ACTIVITY'||item.format!==receipt.format)return null;
      return {tab:cal.tab,sheetId:item.sheetId,when:item.when,target:item.resultTarget};
    },
    cells,
    formulaValid:(cell,t)=>{
      const f=String(cell?.userEnteredValue?.formulaValue||'').replace(/[\s$]/g,'').toUpperCase();
      return f==='='+t.joiner+'/'+t.verified+'*100'||f==='=('+t.joiner+'/'+t.verified+')*100';
    },
    write:(id,item,value)=>{
      const m=item.target.joiner.match(/^([A-Z]+)(\d+)$/),col=[...m[1]].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1,row=Number(m[2])-1;
      Sheets.Spreadsheets.batchUpdate({requests:[{updateCells:{range:{sheetId:item.sheetId,startRowIndex:row,endRowIndex:row+1,startColumnIndex:col,endColumnIndex:col+1},rows:[{values:[{userEnteredValue:{numberValue:value}}]}],fields:'userEnteredValue'}}]},id);
    }
  });
  return writer.save(key,qaId,expected,confirmed);
}


/** Bounded read-only scheduled result job. No new triggers and no sheet writes. */
function DiscordActivityResultJob_(d){
  const due=j=>j?.state==='READING'?j.leaseUntil:j?.nextAt??j?.dueAt;
  const terminal=j=>!j||!['PENDING','RETRY','READING'].includes(j.state);
  const cleanReason=e=>{const s=String(e?.message||e||'RESULT_READ_FAILED');return /^RESULT_[A-Z0-9_]{1,70}$/.test(s)?s:'RESULT_READ_FAILED';};
  const maxAttempts=5,deadline=86400000,delays=[300000,900000,1800000,3600000];
  function run(key){
    const claim=d.lock(()=>{
      if(!d.active(key))return null;
      const r=d.read(key),j=r?.resultJob,now=d.now();
      if(r?.state!=='SENT'||terminal(j)||!Number.isFinite(due(j))||due(j)>now)return null;
      const commit=job=>d.write(key,{...r,resultJob:job});
      if(!d.matches(r)){commit({...j,state:'REVIEW',reason:'RESULT_DESTINATION_CHANGED'});return null;}
      if(!Number.isFinite(j.dueAt)||now>j.dueAt+deadline||!Number.isInteger(j.attempts)||j.attempts>=maxAttempts){commit({...j,state:'REVIEW',reason:'RESULT_RETRY_LIMIT'});return null;}
      const token=d.token();
      const job={...j,state:'READING',attempts:j.attempts+1,claim:token,leaseUntil:now+360000};
      commit(job);
      return {token,signature:r.signature,messageId:r.messageId,pollId:r.pollId};
    });
    if(!claim)return {state:'SKIPPED'};
    let result=null,reason=null;
    try{result=d.collect(key);}catch(e){reason=cleanReason(e);}
    return d.lock(()=>{
      const r=d.read(key),j=r?.resultJob,now=d.now();
      if(!r||j?.state!=='READING'||j.claim!==claim.token||r.signature!==claim.signature||r.messageId!==claim.messageId||r.pollId!==claim.pollId)return {state:'SUPERSEDED'};
      if(!d.active(key))return {state:'PAUSED'};
      const base={dueAt:j.dueAt,attempts:j.attempts};
      let job;
      if(!d.matches(r))job={...base,state:'REVIEW',reason:'RESULT_DESTINATION_CHANGED'};
      else if(result?.status==='READY'&&Number.isSafeInteger(result.participants)&&result.participants>=0&&result.participants<=20000){
        // Project only aggregate output fields; never store participant identities.
        const snapshot={participants:result.participants,reactionParticipants:result.reactionParticipants,pollParticipants:result.pollParticipants,overlap:result.overlap,observedAt:result.observedAt,
          reactions:(result.reactions||[]).map(x=>({emoji:String(x.emoji).slice(0,64),count:x.count})),
          answers:(result.answers||[]).map(x=>({answerId:x.answerId,emoji:String(x.emoji).slice(0,64),text:String(x.text).slice(0,55),count:x.count}))};
        job={...base,state:'READY',snapshot};
      }else{
        reason=reason||(result?.status==='WAITING'?'RESULT_WAITING_FINALIZATION':'RESULT_UNAVAILABLE');
        const retry=result?.status==='WAITING'||/^(RESULT_RATE_LIMIT|RESULT_READ_TIMEOUT|RESULT_COUNT_CHANGED|RESULT_PAGE_INCOMPLETE|RESULT_READ_FAILED|RESULT_HTTP_5\d\d)$/.test(reason);
        const nextAt=Math.max(now+(delays[j.attempts-1]||3600000),Number.isFinite(result?.notBefore)?result.notBefore+60000:0,d.throttleUntil()||0);
        job=retry&&j.attempts<maxAttempts&&nextAt<=j.dueAt+deadline?{...base,state:'RETRY',nextAt,reason}:{...base,state:'REVIEW',reason};
      }
      d.write(key,{...r,resultJob:job});
      return {state:job.state};
    });
  }
  return {run};
}
function discordCollectActivityDue_(key){
  const p=PropertiesService.getScriptProperties();
  return DiscordActivityResultJob_({
    now:()=>Date.now(),token:()=>Utilities.getUuid(),
    lock:discordSchedulerLock_,
    active:k=>p.getProperty('DISCORD_ENABLED')==='true'&&!!p.getProperty('DISCORD_SHEET_ID')&&k.startsWith(p.getProperty('DISCORD_SHEET_ID')+'|'),
    matches:r=>r.resultSpec?.botId===p.getProperty('DISCORD_BOT_ID')&&r.resultSpec?.guildId===p.getProperty('DISCORD_GUILD_ID')&&r.channelId===JSON.parse(p.getProperty('DISCORD_CHANNEL_MAP')||'{}').ACTIVITY,
    read:k=>discordHistoryStore_(p).read(k),
    write:(k,r)=>discordHistoryStore_(p).write(k,r),
    collect:k=>discordReadActivityResult_(k,true),
    throttleUntil:()=>Number(p.getProperty('DISCORD_THROTTLE_UNTIL')||0)
  }).run(key);
}


/** Owner-only manual management of known bot-authored messages. The scheduled path never calls this. */
function DiscordPostManagement_(d){
  const snow=x=>typeof x==='string'&&/^\d{15,22}$/.test(x);
  const actions=['INSPECT','EDIT_TEXT','EDIT_FROM_DOC','REPLACE_IMAGE','ADD_REACTION','REMOVE_REACTION','DELETE','REPOST'];
  const bad=c=>{throw Error(c);};
  const path=(r,id=r.messageId)=>'/channels/'+r.channelId+'/messages/'+id;
  const summarize=m=>m?{id:m.id,content:String(m.content||'').slice(0,2000),attachments:(m.attachments||[]).map(a=>({id:a.id,name:String(a.filename||'').slice(0,100)})),ownReactions:(m.reactions||[]).filter(x=>x.me===true&&typeof x.emoji?.name==='string'&&!x.emoji.id).map(x=>x.emoji.name).sort()}:null;
  function get(c,r,id=r.messageId){
    const x=d.request(c,path(r,id),'get');
    if(x.status===404&&x.body?.code===10008)return null; // Unknown Message, not an arbitrary 404.
    if(x.status!==200)bad('POST_MANAGEMENT_READ_FAILED');
    const m=x.body;
    if(!m||m.id!==id||m.channel_id!==r.channelId||m.author?.id!==c.botId||!Array.isArray(m.attachments))bad('POST_MANAGEMENT_OWNER_MISMATCH');
    return summarize(m);
  }
  function run(key,action,input={},confirmation=null){
    if(typeof key!=='string'||key.length>400||!actions.includes(action)||!input||typeof input!=='object'||Array.isArray(input))bad('POST_MANAGEMENT_INVALID');
    return d.lock(()=>{
      const c=d.config(),r=d.read(key);
      if(!c.sheetId||!key.startsWith(c.sheetId+'|')||!r||r.key!==key||r.state!=='SENT'||!snow(r.messageId)||!snow(r.channelId)||!snow(c.botId)||!snow(c.guildId)||!c.token||r.guildId!==c.guildId||c.channels[r.channelRole]!==r.channelId)bad('POST_MANAGEMENT_RECEIPT_REQUIRED');
      if(action!=='INSPECT'&&(!c.manualReady||c.enabled))bad('POST_MANAGEMENT_PAUSE_REQUIRED');
      const item=d.resolve(key,r.when);
      if(!item||item.key!==key||item.when!==r.when||item.channel!==r.channelRole||item.format!==r.format||!item.table)bad('POST_MANAGEMENT_SOURCE_CHANGED');
      const url='https://discord.com/channels/'+r.guildId+'/'+r.channelId+'/'+r.messageId;
      if(item.existingMessage&&item.existingMessage!==url)bad('POST_MANAGEMENT_SOURCE_CHANGED');
      const channel=d.channel(c,r.channelId);
      if(!channel||channel.id!==r.channelId||channel.guild_id!==r.guildId||![0,5].includes(channel.type))bad('POST_MANAGEMENT_DESTINATION_CHANGED');
      const live=get(c,r),pm=r.postManagement||{},audit=Array.isArray(pm.history)?pm.history:[];
      const tracked=!!(r.pollId||r.resultJob||r.resultSpec?.poll||r.resultSpec?.emojis?.length||item.resultTarget?.joinerOccupied);
      const allowed=pm.pending||audit.length>=10||JSON.stringify(r).length>30000?[]:live?['EDIT_TEXT','EDIT_FROM_DOC',...(item.format!==3?['REPLACE_IMAGE']:[]),...(!tracked?['ADD_REACTION','REMOVE_REACTION','DELETE']:[])]:(!tracked&&!item.recurring&&d.canReplace(key)?['REPOST']:[]);
      const common={state:live?'EXISTS':'DELETED',title:item.title,channelId:r.channelId,messageId:r.messageId,live,imageId:item.imageId||null,paused:c.manualReady===true,pollLocked:!!r.pollId,resultLocked:tracked,pending:pm.pending?true:false,available:allowed,history:audit.map(a=>({at:a.at,action:a.action,outcome:a.outcome,previousMessageId:a.previousMessageId,newMessageId:a.newMessageId||null,before:a.before||null,after:a.after||null}))};
      if(action==='INSPECT')return common;
      if(!allowed.includes(action))bad('POST_MANAGEMENT_NOT_SAFE');
      let prepared=null,payload=null,image=null,emoji=null,mentions=[];
      if(['EDIT_FROM_DOC','REPLACE_IMAGE','REPOST'].includes(action)){
        if(item.sourceError)bad('POST_MANAGEMENT_SOURCE_INVALID');
        prepared=d.prepare(item,c);
        if(!prepared?.message||!prepared.digest)bad('POST_MANAGEMENT_SOURCE_INVALID');
      }
      if(action==='EDIT_TEXT'||action==='EDIT_FROM_DOC'){
        const content=action==='EDIT_TEXT'?input.content:prepared.message.content;
        if(typeof content!=='string'||!content.trim()||content.length>2000)bad('POST_MANAGEMENT_TEXT_INVALID');
        payload={content,allowed_mentions:{parse:[]}};
        if(action==='EDIT_TEXT'&&d.resolveMentions){const resolved=d.resolveMentions(c,payload);payload={...resolved.message,allowed_mentions:{parse:[]}};mentions=resolved.mentions;}
        if(action==='EDIT_FROM_DOC')mentions=prepared.mentions||[];
      }
      if(action==='REPLACE_IMAGE'){
        if(!prepared.image)bad('POST_MANAGEMENT_IMAGE_REQUIRED');
        image=prepared.image;payload={allowed_mentions:{parse:[]}};
      }
      if(action==='REPOST'){
        // A separate poll and tracked reactions cannot safely be reconstructed from a deleted message.
        if(prepared.poll||prepared.reactions?.length)bad('POST_MANAGEMENT_TRACKED_REPOST_UNSUPPORTED');
        payload={...prepared.message,allowed_mentions:{parse:[]}};image=prepared.image||null;mentions=prepared.mentions||[];
      }
      if(action==='ADD_REACTION'||action==='REMOVE_REACTION'){
        emoji=input.emoji;
        if(typeof emoji!=='string'||emoji.length>64||!discordChoiceEmoji_(emoji))bad('POST_MANAGEMENT_EMOJI_INVALID');
        const normalized=x=>x.replace(/\uFE0F/g,'');
        const exists=live.ownReactions.some(x=>normalized(x)===normalized(emoji));
        if(exists===(action==='ADD_REACTION'))bad('POST_MANAGEMENT_REACTION_UNCHANGED');
        if(exists)emoji=live.ownReactions.find(x=>normalized(x)===normalized(emoji));
      }
      const token=d.hash(JSON.stringify([key,r,action,live,item.docId,item.imageId,payload,prepared?.digest||null,emoji]));
      const preview={...common,action,token,content:payload?.content??live?.content??'',mentions,emoji,imagePreview:image&&d.previewImage?d.previewImage(image):null};
      if(confirmation===null)return preview;
      if(confirmation!==token)bad('POST_MANAGEMENT_PREVIEW_CHANGED');
      const intent={at:d.now(),action,token,previousMessageId:r.messageId,before:live};
      // Durable intent before any external mutation. An uncertain response cannot be retried.
      const pending={...r,updatedAt:d.now(),postManagement:{...pm,history:audit,pending:intent}};
      d.write(key,pending);
      const fresh=d.config();
      if(!fresh.manualReady||fresh.enabled||fresh.sheetId!==c.sheetId||fresh.botId!==c.botId||fresh.guildId!==c.guildId||fresh.token!==c.token||fresh.channels[r.channelRole]!==r.channelId)bad('POST_MANAGEMENT_CONFIGURATION_CHANGED');
      let result,after=null,newId=r.messageId;
      try{
        if(action==='DELETE')result=d.request(c,path(r),'delete');
        else if(action==='ADD_REACTION'||action==='REMOVE_REACTION')result=d.request(c,path(r)+'/reactions/'+encodeURIComponent(emoji)+'/@me',action==='ADD_REACTION'?'put':'delete');
        else if(action==='REPOST'){
          result=d.request(c,'/channels/'+r.channelId+'/messages','post',{...payload,nonce:d.hash('post-management|'+token).slice(0,25),enforce_nonce:true},image);
        }else result=d.request(c,path(r),'patch',payload,image);
      }catch(_){bad('POST_MANAGEMENT_UNCERTAIN');}
      if(!result||!Number.isInteger(result.status))bad('POST_MANAGEMENT_UNCERTAIN');
      const finish=(outcome,after,newId)=>{
        const entry={...intent,outcome,after,newMessageId:newId};
        const management={history:[...audit,entry],pending:null};
        // Keep terminal SENT so the scheduler can never re-send this row.
        const next={...r,updatedAt:d.now(),postManagement:management};
        if(outcome==='APPLIED'&&action==='REPOST'){next.messageId=newId;next.sentAt=d.now();}
        d.write(key,next);
        return {state:outcome,action,messageId:next.messageId,history:management.history.length};
      };
      if([400,401,403,404,413,422,429].includes(result.status)){
        finish('REJECTED',null,r.messageId);bad('POST_MANAGEMENT_HTTP_'+result.status);
      }
      if(result.status<200||result.status>=300)bad('POST_MANAGEMENT_UNCERTAIN');
      if(action==='REPOST'){
        if(!snow(result.body?.id)||result.body.id===r.messageId||result.body.channel_id!==r.channelId||result.body.author?.id!==c.botId)bad('POST_MANAGEMENT_UNCERTAIN');
        newId=result.body.id;after=get(c,r,newId);
        if(!after||after.content!==payload.content||after.attachments.length!==(image?1:0))bad('POST_MANAGEMENT_UNCERTAIN');
      }else{
        after=get(c,r);
        if(action==='DELETE'){if(after)bad('POST_MANAGEMENT_UNCERTAIN');}
        else if(!after)bad('POST_MANAGEMENT_UNCERTAIN');
        else if(action==='EDIT_TEXT'||action==='EDIT_FROM_DOC'){
          if(after.content!==payload.content||JSON.stringify(after.attachments)!==JSON.stringify(live.attachments))bad('POST_MANAGEMENT_UNCERTAIN');
        }else if(action==='REPLACE_IMAGE'){
          if(after.content!==live.content||after.attachments.length!==1||live.attachments.some(a=>a.id===after.attachments[0].id))bad('POST_MANAGEMENT_UNCERTAIN');
        }else{
          const has=after.ownReactions.some(x=>x.replace(/\uFE0F/g,'')===emoji.replace(/\uFE0F/g,''));
          if(has!==(action==='ADD_REACTION'))bad('POST_MANAGEMENT_UNCERTAIN');
        }
      }
      return finish('APPLIED',after,newId);
    });
  }
  return {run};
}
function discordPostManagementService_(){
  const p=PropertiesService.getScriptProperties(),d=discordDeliveryService_(true);
  d.canReplace=key=>!p.getProperty(discordDeliveryReceiptKey_(key));
  d.request=(c,path,method,payload,image)=>{
    if(!/^(?:\/channels\/\d{15,22}\/messages(?:\/\d{15,22})?|\/channels\/\d{15,22}\/messages\/\d{15,22}\/reactions\/(?:%[0-9A-F]{2}|[0-9*])+\/@me)$/i.test(path))throw Error('POST_MANAGEMENT_PATH');
    if(d.throttleUntil()>d.now())throw Error('POST_MANAGEMENT_RATE_LIMIT');
    const opts={method,headers:{Authorization:'Bot '+c.token},muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true};
    if(payload){
      if(image)opts.payload={payload_json:JSON.stringify({...payload,attachments:[{id:0,filename:image.getName()}]}),'files[0]':image};
      else {opts.contentType='application/json';opts.payload=JSON.stringify(payload);}
    }
    const res=discordRelayFetch_(path,opts),status=res.getResponseCode();let body={};
    try{body=JSON.parse(res.getContentText())||{};}catch(_){}
    if(status===429){
      const headers=res.getAllHeaders(),k=Object.keys(headers).find(k=>k.toLowerCase()==='retry-after'),sec=Math.max(Number(body.retry_after)||0,k?Number(headers[k])||0:0);
      if(Number.isFinite(sec)&&sec>0&&sec<=86400)d.setThrottle(Math.max(d.throttleUntil(),d.now()+Math.ceil(sec*1000)));
    }
    return {status,body};
  };
  return DiscordPostManagement_(d);
}
function communityDiscordManagePreview(key,action,input){
  discordCalendarOwner_();
  return discordPostManagementService_().run(key,action,input||{},null);
}
function communityDiscordManageConfirm(key,action,input,token,confirmed){
  discordCalendarOwner_();
  if(confirmed!==true||typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token)||action==='INSPECT')throw Error('POST_MANAGEMENT_CONFIRM_REQUIRED');
  return discordPostManagementService_().run(key,action,input||{},token);
}
