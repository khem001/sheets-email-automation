
/** V4.7 Sheets-only installer. Private settings never belong in the repository. */
const SBR_SETUP_KEY='SBR_SETUP_V47', SBR_ENABLE_KEY='SBR_ENABLE_TAB_V47';
function sbrSetupInput_(){
 const raw=props_().getProperty(SBR_SETUP_KEY);
 if(typeof sbrLocalSetupPayload_==='function')return sbrLocalSetupPayload_();
 if(!raw)throw Error('Provide private/setup.json in Codespaces or SBR_SETUP_V47 in Script Properties.');
 return {config:JSON.parse(raw)};
}
function sbrSetupPlan_(config){
 if(!config||typeof config.spreadsheetId!=='string'||!/^[A-Za-z0-9_-]+$/.test(config.spreadsheetId)||!Array.isArray(config.tabs)||!config.tabs.length)throw Error('Invalid workbook or tab configuration.');
 const ss=SpreadsheetApp.openById(config.spreadsheetId),names=new Set(),plans=[];
 if(tabs_().some(c=>c.id!==config.spreadsheetId))throw Error('Use the existing registered workbook; do not create a second installation.');
 for(const t of config.tabs){
  if(!t||typeof t.sheet!=='string'||names.has(t.sheet))throw Error('Invalid or duplicate tab name.');
  names.add(t.sheet);
  const sh=ss.getSheets().find(s=>s.getName()===t.sheet);
  if(!sh)throw Error('Configured tab not found.');
  const h=headers_(sh),old=tab_(ss.getId(),sh.getSheetId());
  const col=(value,label)=>{const n=Number(value);if(!Number.isInteger(n)||n<1||n>h.length||!h[n-1])throw Error('Invalid '+label+' column.');return n};
  const n=col(t.nameCol||(old&&old.nameCol),'name'),e=col(t.emailCol||(old&&old.emailCol),'email'),s=col(t.eligibilityCol,'customer status');
  const p=props_(),record=p.getProperty('DISCORD_MAP:'+ss.getId()+':'+sh.getSheetId()),pair=record?JSON.parse(record):findPair_(h);
  if(new Set([n,e,s]).size!==3||pair&&[pair.sendCol,pair.statusCol,pair.legacySentCol].some(x=>[n,e,s].includes(x)))throw Error('Mapped columns overlap.');
  if(!Array.isArray(t.allowedStatuses)||!t.allowedStatuses.length||t.allowedStatuses.some(x=>typeof x!=='string'||!x.trim()))throw Error('Explicit allowed customer statuses required.');
  const allowed=[...new Set(t.allowedStatuses.map(x=>x.trim()))];
  const opts={};for(const k of ['package','note','nickname','phone','purchase'])opts[k+'Col']=t[k+'Col']===undefined?((old&&old[k+'Col'])||0):t[k+'Col'];
  plans.push({sh,headers:h,n,e,s,allowed,opts});
 }
 return {ss,plans};
}
function setupSystem(){
 admin_();
 const payload=sbrSetupInput_(),plan=sbrSetupPlan_(payload.config);
 // Validate any supplied template before touching a sheet. An existing template is retained otherwise.
 if(payload.template!==undefined)composePrivate_(validateLocalMail_(JSON.stringify(payload.template)));
 managerPauseAll();
 for(const item of plan.plans){
  const sh=item.sh,id=plan.ss.getId(),gid=sh.getSheetId();
  managerConnect({url:'https://docs.google.com/spreadsheets/d/'+id+'/edit',gid,kind:'auto',headers:item.headers,nameCol:item.n,emailCol:item.e,...item.opts});
  locked_(()=>{const c=tab_(id,gid);if(!c||[c.sendCol,c.statusCol,c.legacySentCol].includes(item.s))throw Error('Status column overlaps system columns.');
   if(header_(sh,item.s)!==item.headers[item.s-1])throw Error('Customer status header changed.');
   saveTab_({...c,eligibilityCol:item.s,eligibilityHeader:item.headers[item.s-1],allowedStatuses:item.allowed,mode:'OFF',legacyUpgrade:false});
  });
 }
 if(payload.template!==undefined)managerUsePrivateTemplate(JSON.stringify(payload.template));
 // Save only a compact reusable configuration, without email body/assets.
 const json=JSON.stringify(payload.config);if(Utilities.newBlob(json).getBytes().length<=7500)props_().setProperty(SBR_SETUP_KEY,json);
 return verifySheetSetup();
}
function verifySheetSetup(){
 admin_();const all=tabs_(),triggers=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()===SEA.handler);
 let templateReady=false;try{compose_(message_());templateReady=true}catch(_){}
 const result={version:'4.7',templateReady,tabs:all.map(c=>({sheet:c.sheet,mode:c.mode,configured:!!c.eligibilityCol,sendCol:c.sendCol,statusCol:c.statusCol,triggerReady:triggers.some(t=>t.getUniqueId()===c.uid)})),triggerCount:triggers.length};
 console.log(JSON.stringify(result));return result;
}
function enableSheetSending(){
 admin_();const name=props_().getProperty(SBR_ENABLE_KEY),c=tabs_().find(t=>t.sheet===name);
 if(!c||!c.eligibilityCol||!c.allowedStatuses||!c.allowedStatuses.length)throw Error('Set SBR_ENABLE_TAB_V47 to an explicitly reviewed configured tab.');
 return managerSetMode('ON',c.gid);
}
function pauseSheetSending(){return managerPauseAll()}
