'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const allow={
  "DiscordCore.gs": [
    "CommunityDiscordCore",
    "discordRoomMention_",
    "discordFormatLinks_",
    "discordChoiceEmoji_",
    "DiscordResolveUsernames_"
  ],
  "DiscordSettings.gs": [
    "DiscordRelayTransport_",
    "discordRelayFetch_"
  ],
  "DiscordCalendar.gs": [
    "DiscordCalendarReader_",
    "DiscordWelcomeHeaders_",
    "DiscordWelcomeDay_",
    "DiscordScheduleHeaders_",
    "DiscordScheduleMonth_",
    "DiscordScheduleWhen_",
    "DiscordSheetsRead_",
    "discordSheetsRead_",
    "discordCalendarReader_",
    "discordCalendarOptOutKey_",
    "DiscordCalendarTitleLoader_",
    "discordActivityColumn_",
    "DiscordActivityResultMapper_"
  ],
  "DiscordDelivery.gs": [
    "DiscordRecoveryMode_",
    "DiscordDelivery_",
    "discordDeliveryHash_",
    "discordDeliveryReceiptKey_",
    "DiscordAttachmentType_",
    "DiscordAttachmentPrepare_",
    "DiscordSourceReason_",
    "discordDeliveryService_",
    "discordDispatchDue_",
    "discordReadDocLinks_",
    "DiscordActivityResultReader_",
    "discordReadActivityResult_",
    "DiscordStoredActivitySnapshot_",
    "discordStoredActivityResult_",
    "DiscordActivityResultJob_",
    "discordCollectActivityDue_"
  ],
  "CommunityBridge.gs": [
    "DiscordWelcomeDays_",
    "DiscordHistoryLedger_",
    "discordHistoryHeaders_",
    "discordHistoryPrivateBook_",
    "discordHistoryTabs_",
    "DiscordScheduleProjection_",
    "DiscordScheduleProjectionVerify_",
    "DiscordHistoryReadPairs_",
    "discordHistoryReadPairs_",
    "discordHistoryStore_"
  ],
  "DiscordScheduler.gs": [
    "DiscordSchedulePlan_",
    "DiscordPendingResultJobs_",
    "DiscordTimerManager_",
    "discordSchedulerTimer_",
    "discordSchedulerLock_",
    "discordSchedulerSnapshot_",
    "DiscordPrepIdentity_",
    "DiscordSchedulerBuildSnapshot_",
    "discordSchedulerReplanV9_",
    "DiscordSchedulerErrorCode_",
    "discordSchedulerWakeV9_",
    "DiscordWebhookFingerprint_",
    "discordWebhookConfigured_",
    "discordWebhookNextAt_",
    "discordWebhookPlanTimer_",
    "DiscordWebhookFastEligible_",
    "discordWebhookFastWake_",
    "discordWebhookEnsureLocked_",
    "discordWebhookObserveLocked_",
    "discordWebhookProbeIdentity_"
  ]
};

// All source files contain only top-level function declarations and comments.
// Extract complete functions, ignoring trailing comments. Fail if source format changes.
function functions(source){
 const m=[...source.matchAll(/^function ([A-Za-z_$][\w$]*)\(/gm)],out={};
 for(let i=0;i<m.length;i++){
  const name=m[i][1],chunk=source.slice(m[i].index,i+1<m.length?m[i+1].index:source.length);
  if(out[name])throw Error('Duplicate declaration: '+name);
  new vm.Script(chunk);out[name]=chunk;
 }
 return out;
}
function assemble(read){
 const sections=[];
 for(const [file,names] of Object.entries(allow)){
  const all=functions(read(file));
  for(const name of names){if(!all[name])throw Error('Missing shared function '+file+':'+name);sections.push(all[name]);}
 }
 let code=sections.join('\n').replace(/\bCommunityDiscordCore\b/g,'CommunityDiscordCore_');
 // Callback already contains the shared HMAC/probe helpers; only one declaration per name.
 code+='\n'+read('webhook/Callback.gs');
 const publicNames=[...code.matchAll(/^function ([A-Za-z_$][\w$]*)\(/gm)].map(m=>m[1]).filter(n=>!n.endsWith('_')).sort();
 if(JSON.stringify(publicNames)!==JSON.stringify(['doGet','doPost']))throw Error('Unexpected public function '+publicNames.join(','));
 const names=[...code.matchAll(/^function ([A-Za-z_$][\w$]*)\(/gm)].map(m=>m[1]);
 if(new Set(names).size!==names.length)throw Error('Duplicate receiver function');
 if(/\b(?:GmailApp|Gmail|MailApp|HtmlService|google\.script\.run|admin_)\b/.test(code))throw Error('Forbidden Email/UI capability');
 new vm.Script(code);
 return code;
}
function build(sourceDir=path.resolve(__dirname,'..'),out=path.resolve(__dirname,'../../build/webhook-receiver')){
 const read=p=>fs.readFileSync(path.join(sourceDir,p),'utf8'),code=assemble(read),manifest=JSON.parse(read('webhook/appsscript.json'));
 if(manifest.webapp?.access!=='ANYONE_ANONYMOUS'||manifest.webapp?.executeAs!=='USER_DEPLOYING'||manifest.oauthScopes.some(s=>/gmail/i.test(s)))throw Error('Receiver manifest invalid');
 fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'Receiver.gs'),code);fs.writeFileSync(path.join(out,'appsscript.json'),JSON.stringify(manifest,null,2)+'\n');
 return out;
}
if(require.main===module)console.log(build(process.argv[2],process.argv[3]));
module.exports={assemble,build,allow};
