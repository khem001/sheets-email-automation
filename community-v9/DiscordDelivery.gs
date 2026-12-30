/** Candidate delivery engine. No public send RPC or installed trigger. */
function DiscordDelivery_(core,d){
  'use strict';
  const snow=x=>typeof x==='string'&&/^\d{15,22}$/.test(x);
  const terminal=['SENT','REVIEW_REQUIRED','REJECTED','EXPIRED'];
  function dispatch(key){
    return d.lock(()=>{
      let receipt=d.read(key);
      if(receipt&&receipt.key!==key)throw Error('RECEIPT_KEY_MISMATCH');
      if(receipt&&terminal.includes(receipt.state))return receipt;
      const persist=(state,extra={})=>{
        receipt={...receipt,...extra,key,state,updatedAt:d.now()};
        d.write(key,receipt);return receipt;
      };
      if(receipt&&receipt.state==='SENDING')return persist('REVIEW_REQUIRED',{reason:'UNCERTAIN_PREVIOUS_SEND'});
      if(receipt&&!['RETRY_LATER','PARTIAL'].includes(receipt.state))throw Error('INVALID_RECEIPT');
      const now=d.now();
      const config=d.config();
      if(!config.enabled)return {key,state:'DISABLED'};
      if(!snow(config.guildId)||!snow(config.botId)||!config.token)throw Error('BOT_NOT_CONFIGURED');
      const item=d.resolve(key);
      if(!item||item.key!==key||!item.enabled)return {key,state:'DISABLED_OR_MISSING'};
      if(!Number.isFinite(item.when))throw Error('INVALID_SCHEDULE');
      if(now<item.when)return {key,state:'NOT_DUE',nextAt:item.when};
      if(now>item.when+300000)return persist(receipt&&receipt.messageId?'REVIEW_REQUIRED':'EXPIRED',{reason:'DELIVERY_WINDOW_ENDED'});
      if(receipt&&receipt.nextAt>now)return receipt;
      const throttle=d.throttleUntil();
      if(throttle>now)return {key,state:'THROTTLED',nextAt:throttle};
      const channelId=config.channels[item.channel];
      if(!snow(channelId))throw Error('ROOM_NOT_CONFIGURED');
      let prepared;
      try{
        prepared=d.prepare(item,config);
        if(!prepared||!prepared.message||!prepared.digest||((item.format===2)!==!!prepared.poll)||((item.format!==3)!==!!prepared.image))throw Error('INVALID_PAYLOAD');
      }catch(e){return persist(receipt&&receipt.messageId?'REVIEW_REQUIRED':'REJECTED',{reason:'SOURCE_INVALID_OR_UNAVAILABLE'});}
      const signature=d.hash(JSON.stringify([key,item.when,item.format,channelId,config.guildId,config.botId,prepared.digest]));
      if(receipt&&receipt.signature!==signature)return persist('REVIEW_REQUIRED',{reason:'SOURCE_OR_DESTINATION_CHANGED'});
      if(!receipt)receipt={key,signature,channelId,when:item.when,format:item.format,attempts:{message:0,poll:0}};
      if(receipt.channelId!==channelId||!receipt.attempts||typeof receipt.attempts!=='object')throw Error('INVALID_RECEIPT');
      let channel;
      try{channel=d.channel(config,channelId);}catch(e){
        if(e.status===401){d.pause();return persist(receipt.messageId?'REVIEW_REQUIRED':'REJECTED',{reason:'PREFLIGHT_401'});}
        if([403,404].includes(e.status))return persist(receipt.messageId?'REVIEW_REQUIRED':'REJECTED',{reason:'PREFLIGHT_'+e.status});
        if(e.status===429&&typeof e.retryAfter==='number'&&Number.isFinite(e.retryAfter)&&e.retryAfter>0&&e.retryAfter<=86400){
          const nextAt=d.now()+Math.max(1000,Math.ceil(e.retryAfter*1000));d.setThrottle(nextAt);
          const preflightAttempts=(receipt.preflightAttempts||0)+1;
          return persist(preflightAttempts>=3||nextAt>item.when+300000?(receipt.messageId?'REVIEW_REQUIRED':'EXPIRED'):'RETRY_LATER',{reason:'PREFLIGHT_RATE_LIMIT',nextAt,preflightAttempts});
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
            if(d.now()>item.when+300000)return persist('REVIEW_REQUIRED',{reason:'REACTION_WINDOW_ENDED'});
            if(d.throttleUntil()>d.now())return persist('RETRY_LATER',{nextAt:d.throttleUntil(),reason:'RATE_LIMIT'});
            const attempts={...receipt.attempts},k='reaction:'+emoji;
            attempts[k]=(attempts[k]||0)+1;
            if(attempts[k]>3)return persist('REVIEW_REQUIRED',{reason:'REACTION_RETRY_LIMIT'});
            // PUT @me is idempotent. Preserve the known main-message receipt before each request.
            persist('PARTIAL',{phase:'reactions',attempts,reactionsDone:done.slice(),nextAt:0});
            let response;
            try{response=d.react(config,channelId,receipt.messageId,emoji);}
            catch(e){response={status:503};}
            if(response?.status===204){done.push(emoji);persist('PARTIAL',{reactionsDone:done.slice(),reason:null,nextAt:0});continue;}
            if(response?.status===401)d.pause();
            if(response?.status===429){
              const sec=response.retryAfter;
              if(typeof sec!=='number'||!Number.isFinite(sec)||sec<=0||sec>86400)return persist('REVIEW_REQUIRED',{reason:'INVALID_RATE_LIMIT_RESPONSE'});
              const nextAt=d.now()+Math.max(1000,Math.ceil(sec*1000));d.setThrottle(nextAt);
              return persist(nextAt>item.when+300000||attempts[k]>=3?'REVIEW_REQUIRED':'RETRY_LATER',{reason:'REACTION_RATE_LIMIT',nextAt});
            }
            if(response?.status>=500&&attempts[k]<3){
              const nextAt=d.now()+2000;
              return persist(nextAt>item.when+300000?'REVIEW_REQUIRED':'RETRY_LATER',{reason:'REACTION_RETRY',nextAt});
            }
            return persist('REVIEW_REQUIRED',{reason:'REACTION_HTTP_'+(Number.isInteger(response?.status)?response.status:0)});
          }
          continue;
        }
        const field=phase==='message'?'messageId':'pollId';
        if(receipt[field]){if(!snow(receipt[field]))throw Error('INVALID_MESSAGE_ID');continue;}
        if(!d.enabled(key,config))return {key,state:'DISABLED',messageId:receipt.messageId||null};
        if(d.now()>item.when+300000)return persist(receipt.messageId?'REVIEW_REQUIRED':'EXPIRED',{reason:'DELIVERY_WINDOW_ENDED'});
        if(d.throttleUntil()>d.now())return persist('RETRY_LATER',{nextAt:d.throttleUntil(),reason:'RATE_LIMIT'});
        const attempts={...receipt.attempts,[phase]:(receipt.attempts[phase]||0)+1};
        if(attempts[phase]>3)return persist('REVIEW_REQUIRED',{reason:'RETRY_LIMIT'});
        const nonce=d.hash(key+'|'+phase).slice(0,25);
        const body={...(phase==='message'?prepared.message:prepared.poll),nonce,enforce_nonce:true};
        persist('SENDING',{phase,attempts,nextAt:0});
        let result;
        try{result=d.send(config,channelId,body,phase==='message'?prepared.image:null);}
        catch(e){return persist('REVIEW_REQUIRED',{reason:'TRANSPORT_UNCERTAIN'});}
        if(!result||!Number.isInteger(result.status))return persist('REVIEW_REQUIRED',{reason:'INVALID_RESPONSE'});
        const s=result.status;
        if(s>=200&&s<300){
          if(!snow(result.id)||result.channelId!==channelId||result.authorId!==config.botId||(phase==='message'&&prepared.image&&result.attachmentCount!==1)||(phase==='poll'&&result.hasPoll!==true))return persist('REVIEW_REQUIRED',{reason:'RECEIPT_NOT_VERIFIED'});
          persist(phase==='poll'||(!prepared.poll&&!reactions.length)?'SENT':'PARTIAL',{[field]:result.id,reason:null,nextAt:0});
          continue;
        }
        if(s===429){
          const sec=result.retryAfter;
          if(typeof sec!=='number'||!Number.isFinite(sec)||sec<=0||sec>86400)return persist('REVIEW_REQUIRED',{reason:'INVALID_RATE_LIMIT_RESPONSE'});
          const nextAt=d.now()+Math.max(1000,Math.ceil(sec*1000));
          d.setThrottle(nextAt);
          if(nextAt>item.when+300000||attempts[phase]>=3)return persist(receipt.messageId?'REVIEW_REQUIRED':'EXPIRED',{reason:'RATE_LIMIT_WINDOW',nextAt});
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
function discordDeliveryService_(){
  const p=PropertiesService.getScriptProperties(),core=CommunityDiscordCore();
  function config(){
    return {enabled:p.getProperty('DISCORD_ENABLED')==='true',token:p.getProperty('DISCORD_BOT_TOKEN'),botId:p.getProperty('DISCORD_BOT_ID'),guildId:p.getProperty('DISCORD_GUILD_ID'),channels:JSON.parse(p.getProperty('DISCORD_CHANNEL_MAP')||'{}'),sheetId:p.getProperty('DISCORD_SHEET_ID')};
  }
  function call(c,path,method,payload,image){
    const regular=/^\/channels\/\d{15,22}(\/messages)?$/.test(path);
    const reaction=method==='put'&&/^\/channels\/\d{15,22}\/messages\/\d{15,22}\/reactions\/(?:%[0-9A-F]{2}|[0-9*])+\/@me$/i.test(path);
    if(!regular&&!reaction)throw Error('INVALID_PATH');
    const opts={method,headers:{Authorization:'Bot '+c.token},muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true};
    if(payload){
      if(image){opts.payload={payload_json:JSON.stringify({...payload,attachments:[{id:0,filename:image.getName()}]}),'files[0]':image};}
      else {opts.contentType='application/json';opts.payload=JSON.stringify(payload);}
    }
    const response=UrlFetchApp.fetch('https://discord.com/api/v10'+path,opts);
    const status=response.getResponseCode();let body={};
    try{body=JSON.parse(response.getContentText())||{};}catch(e){}
    const headers=response.getAllHeaders(),retryKey=Object.keys(headers).find(k=>k.toLowerCase()==='retry-after');
    let retryAfter=typeof body.retry_after==='number'?body.retry_after:null;
    if(retryKey&&Number.isFinite(Number(headers[retryKey])))retryAfter=Math.max(retryAfter||0,Number(headers[retryKey]));
    if(method==='get'){if(status!==200){const error=new Error('CHANNEL_PREFLIGHT_FAILED');error.status=status;error.retryAfter=retryAfter;throw error;}return body;}
    return {status,id:body.id,channelId:body.channel_id,authorId:body.author&&body.author.id,retryAfter,attachmentCount:Array.isArray(body.attachments)?body.attachments.length:0,hasPoll:!!body.poll};
  }
  return DiscordDelivery_(core,{
    lock:fn=>{const l=LockService.getScriptLock();if(!l.tryLock(5000))return {state:'BUSY'};try{return fn();}finally{l.releaseLock();}},
    now:()=>Date.now(),
    config,
    enabled:(key,c)=>p.getProperty('DISCORD_ENABLED')==='true'&&p.getProperty('DISCORD_BOT_ID')===c.botId&&p.getProperty('DISCORD_GUILD_ID')===c.guildId&&p.getProperty('DISCORD_SHEET_ID')===c.sheetId&&key.startsWith(c.sheetId+'|')&&p.getProperty(discordCalendarOptOutKey_(key))!=='1',
    resolve:key=>{const id=p.getProperty('DISCORD_SHEET_ID');if(!id||!key.startsWith(id+'|'))return null;return discordCalendarReader_().read(id,Date.now(),{key}).items.find(i=>i.key===key)||null;},
    read:key=>{const raw=p.getProperty(discordDeliveryReceiptKey_(key));return raw?JSON.parse(raw):null;},
    write:(key,r)=>p.setProperty(discordDeliveryReceiptKey_(key),JSON.stringify(r)),
    throttleUntil:()=>Number(p.getProperty('DISCORD_THROTTLE_UNTIL')||0),
    setThrottle:until=>p.setProperty('DISCORD_THROTTLE_UNTIL',String(until)),
    pause:()=>p.setProperty('DISCORD_ENABLED','false'),
    hash:discordDeliveryHash_,
    channel:(c,id)=>call(c,'/channels/'+id,'get'),
    prepare:(item,c)=>{
      const source=discordReadDocLinks_(DocumentApp.openById(item.docId).getBody());
      const hours=Number(p.getProperty('DISCORD_POLL_HOURS')||24),multiselect=p.getProperty('DISCORD_POLL_MULTI')==='true';
      const out=core.payload(item,source.text,{hours,multiselect,linkRuns:source.linkRuns});
      let image=null,imageHash='';
      if(out.imageId){
        const f=DriveApp.getFileById(out.imageId),type=f.getMimeType(),ext={'image/png':'png','image/jpeg':'jpg','image/gif':'gif','image/webp':'webp'}[type];
        if(!ext||f.getSize()<=0||f.getSize()>8*1024*1024)throw Error('IMAGE_TYPE_OR_SIZE');
        image=f.getBlob().setName('attachment.'+ext);
        const bytes=image.getBytes();if(bytes.length===0||bytes.length>8*1024*1024||image.getContentType()!==type)throw Error('INVALID_IMAGE');
        const sig=bytes.slice(0,12).map(x=>(x+256)%256);
        const valid=type==='image/png'?sig.slice(0,8).join(',')==='137,80,78,71,13,10,26,10':type==='image/jpeg'?sig[0]===255&&sig[1]===216&&sig[2]===255:type==='image/gif'?['GIF87a','GIF89a'].includes(String.fromCharCode.apply(null,sig.slice(0,6))):String.fromCharCode.apply(null,sig.slice(0,4))==='RIFF'&&String.fromCharCode.apply(null,sig.slice(8,12))==='WEBP';
        if(!valid)throw Error('IMAGE_SIGNATURE_INVALID');
        imageHash=discordDeliveryHash_(bytes);
      }
      return {message:out.message,poll:out.poll,image,reactions:out.reactions,digest:discordDeliveryHash_(JSON.stringify([out.message,out.poll,imageHash,out.reactions]))};
    },
    send:(c,id,body,image)=>call(c,'/channels/'+id+'/messages','post',body,image),
    react:(c,id,messageId,emoji)=>{if(!discordChoiceEmoji_(emoji))throw Error('INVALID_REACTION');return call(c,'/channels/'+id+'/messages/'+messageId+'/reactions/'+encodeURIComponent(emoji)+'/@me','put');}
  });
}
// Private entry only; never expose as a browser RPC or install a trigger until integration review.
function discordDispatchDue_(key){return discordDeliveryService_().dispatch(key);}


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
