
/** V4.12 private installer. Private settings never belong in the repository. */
const SBR_SETUP_KEY='SBR_SETUP_V48', SBR_ENABLE_KEY='SBR_ENABLE_TAB_V48';
function sbrSetupInput_(){
 const raw=props_().getProperty(SBR_SETUP_KEY)||props_().getProperty('SBR_SETUP_V47');
 if(!raw)throw Error('Set SBR_SETUP_V48 in Script Properties or connect from the Web App.');
 return {config:JSON.parse(raw)};
}
function sbrSetupPlan_(config){
 if(!config||typeof config.spreadsheetId!=='string'||!/^[A-Za-z0-9_-]+$/.test(config.spreadsheetId)||!Array.isArray(config.tabs)||!config.tabs.length)throw Error('Invalid workbook or tab configuration.');
 const ss=SpreadsheetApp.openById(config.spreadsheetId),names=new Set(),plans=[];
 // Additional workbooks are supported; existing mappings and history are retained.
 for(const t of config.tabs){
  if(!t||typeof t.sheet!=='string'||names.has(t.sheet))throw Error('Invalid or duplicate tab name.');
  names.add(t.sheet);
  const sh=ss.getSheets().find(s=>s.getName()===t.sheet);
  if(!sh)throw Error('Configured tab not found.');
  const h=headers_(sh),old=registeredTab_(ss.getId(),sh.getSheetId());
  const col=(value,label)=>{const n=Number(value);if(!Number.isInteger(n)||n<1||n>h.length||!h[n-1])throw Error('Invalid '+label+' column.');return n};
  const n=col(t.nameCol||(old&&old.nameCol),'name'),e=col(t.emailCol||(old&&old.emailCol),'email'),s=t.eligibilityCol?col(t.eligibilityCol,'customer status'):0;
  const p=props_(),record=p.getProperty('DISCORD_MAP:'+ss.getId()+':'+sh.getSheetId()),pair=mappedPair_(sh,h,record?JSON.parse(record):old);
  if(new Set([n,e,s]).size!==3||pair&&[pair.sendCol,pair.statusCol,pair.legacySentCol].some(x=>[n,e,s].includes(x)))throw Error('Mapped columns overlap.');
  const allowed=normalizeAllowedStatuses_(t.allowedStatuses||[]);if(allowed.length&&!s)throw Error('Map customer status before restricting sending.');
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
  managerConnect({url:'https://docs.google.com/spreadsheets/d/'+id+'/edit',gid,kind:'auto',headers:item.headers,nameCol:item.n,emailCol:item.e,eligibilityCol:item.s,allowedStatuses:item.allowed,...item.opts});
 }
 if(payload.template!==undefined)managerUsePrivateTemplate(JSON.stringify(payload.template));
 // Save only a compact reusable configuration, without email body/assets.
 const json=JSON.stringify(payload.config);if(Utilities.newBlob(json).getBytes().length<=7500)props_().setProperty(SBR_SETUP_KEY,json);
 return verifySheetSetup();
}
function verifySheetSetup(){
 admin_();const all=tabs_(),triggers=ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()===SEA.handler);
 let templateReady=false;try{compose_(message_());templateReady=true}catch(_){}
 const result={version:'4.24',templateReady,senderReady:senderReady_(),tabs:all.map(c=>({sheet:c.sheet,mode:c.mode,configured:!needsEligibility_(c)||eligibilityReady_(c),sendCol:c.sendCol,statusCol:c.statusCol,triggerReady:triggers.some(t=>t.getUniqueId()===c.uid)})),triggerCount:triggers.length};
 console.log(JSON.stringify(result));return result;
}
function enableSheetSending(){
 admin_();const name=props_().getProperty(SBR_ENABLE_KEY),all=tabs_(),named=all.filter(t=>t.sheet===name),c=selectTab_(all,name)||(named.length===1?named[0]:null);
 if(!c||(needsEligibility_(c)&&!eligibilityReady_(c)))throw Error('Set SBR_ENABLE_TAB_V48 to an explicitly reviewed configured tab.');
 return managerSetMode('ON',tabKey_(c));
}
function pauseSheetSending(){return managerPauseAll()}
