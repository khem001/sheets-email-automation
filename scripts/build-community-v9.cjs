'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),src=path.join(root,'src'),candidate=path.join(root,'community-v9'),out=path.join(root,'build','community-v9');
const names=['DiscordCore.gs','DiscordSettings.gs','DiscordCalendar.gs','DiscordDelivery.gs','DiscordScheduler.gs','CommunityBridge.gs','DiscordAutomation.gs','DiscordMembers.gs'];
function composeCommunityShell_(html){
 const rep=(s,a,b)=>{if(s.split(a).length!==2)throw Error('Community shell anchor '+a.slice(0,80));return s.replace(a,()=>b);};
 html=rep(html,'SBR Email Automation — V4.24','SBR Community Manager — V9.5');
 html=rep(html,'<div class="brandtext"><b>Email Automation</b><small>V4.24</small></div>','<div class="brandtext"><b>FutureSkill<br>Community Manager</b></div>');
 html=rep(html,'<nav id="nav"></nav>','<nav id="moduleNav" aria-label="เลือกโมดูล"></nav><div id="moduleDivider" class="community-divider" hidden></div><nav id="nav" aria-label="เมนูของโมดูล"></nav>');
 html=rep(html,'<div class="version">V4.24</div>','');
 html=rep(html,'<div class="headmeta" id="subtitle">ภาพรวมการส่งอีเมล</div>','');
 html=rep(html,'<span class="offline">PRIVATE</span><div class="account"><span class="avatar">G</span><span class="muted" id="headerAccount">Google account</span></div>','');
 const home=html.match(/<section class="page" id="dashboard">([\s\S]*?)<\/section>/);
 if(!home)throw Error('Missing Email dashboard components');
 html=rep(html,home[0],'<section class="page" id="dashboard"><div class="community-home-grid"><section class="dashboard-module" aria-label="Email"><div class="module-head"><span id="emailHomeLogo"></span><h2>Email</h2><span class="module-flag" id="emailOverviewMode"></span></div>'+home[1].replace('สถานะการส่ง</h2>','สถานะการส่งอีเมล</h2>').replace(/<article class="panel gmail-summary">[\s\S]*?<\/article>/,'<article class="panel dashboard-foot"><div class="panelhead"><h2>Gmail API</h2><span class="muted">24 ชม.ล่าสุด</span></div><div class="foot-summary"><strong class="quota" id="quota">—</strong><span class="muted">อีเมลที่ Gmail ตอบรับ</span></div><div class="muted" id="dashboardSender">—</div><div class="muted" id="quotaText"></div><div class="muted" id="quotaChecked"></div></article>')+'</section><section class="dashboard-module" aria-label="Discord"><div class="module-head"><span id="discordHomeLogo"></span><h2>Discord</h2><span class="module-flag" id="discordOverviewMode"></span></div><div class="metrics" id="dcOverviewMetrics"></div><div class="chartgrid"><article class="panel"><div class="panelhead"><h2>สถานะการโพสต์</h2><span class="muted" id="dcOverviewMonth"></span></div><div class="donutwrap"><div class="donut" id="dcOverviewDonut"><div class="donutinner"><strong id="dcOverviewRate">—</strong><span class="muted">ส่งสำเร็จ</span></div></div><div class="legend" id="dcOverviewLegend"></div></div><span class="muted" id="dcOverviewNote"></span></article><article class="panel"><div class="panelhead"><h2>แยกตามห้อง</h2><span class="muted">ส่งแล้ว / ทั้งหมด</span></div><div id="dcOverviewRooms"></div></article></div><article class="panel dashboard-foot"><div class="panelhead"><h2>รอบถัดไป</h2></div><div id="dcOverviewNext"></div></article></section></div></section>');
 const legacy=html.match(/<section class="page" id="settings" hidden>[\s\S]*?<\/section><\/div><\/main>/);
 if(!legacy)throw Error('Missing Email settings');
 const panels={};for(const id of ['account','sheets','automation','trigger','system']){
   const match=legacy[0].match(new RegExp('<article class="panel settingpage" id="'+id+'"[^>]*>([\\s\\S]*?)<\\/article>'));
   if(!match)throw Error('Missing Email panel '+id);
   let content=match[1].replace(/^<h2>[^<]+<\/h2>/,'');
   if(id==='system')content=content.replace('<div class="sectionrow"><div><b>เวอร์ชัน</b><span class="muted">V4.24</span></div></div>','');
   panels[id]=content;
 }
 const dialogs=['account','sheets','trigger','system'].map(id=>'<dialog id="emailDialog-'+id+'" class="community-setting-dialog"><div class="dialoghead"><h2>'+({account:'Gmail API',sheets:'Google Sheets',trigger:'Apps Script Trigger',system:'ตั้งค่าขั้นสูง'}[id])+'</h2><button class="secondary" data-email-close="'+id+'" type="button" aria-label="ปิด">×</button></div><div class="dialogbody" id="'+id+'">'+panels[id]+'</div></dialog>').join('');
 const dc=['dcCalendar','dcPosts','dcMembers','dcHistory','dcSettings'].map(id=>'<section class="page" id="'+id+'" hidden><div id="'+id+'Body"></div></section>').join('');
 html=rep(html,legacy[0],'<section class="page" id="settings" hidden><div class="settinglayout"><nav class="settingnav" id="settingNav"></nav><div class="settingbody"><article class="panel" id="emailConnection"><h2>การเชื่อมต่อ</h2><div id="emailConnectionRows"></div></article><article class="panel" id="automation" hidden><h2>การส่งอีเมล</h2>'+panels.automation+'</article></div></div></section>'+dc+'</div></main>'+dialogs);
 const nav=html.match(/for\(const \[k,v\] of Object\.entries\(titles\)\)\{[^\n]+\}/);
 if(!nav)throw Error('Missing legacy navigation initializer');
 html=rep(html,nav[0],'');
 html=html.replace(/const titles=\{[^\n]+\};/,'').replace(/const settings=\{[^;\n]+\};(?=const serviceIcons)/,'');
 const oldShow=html.match(/function show\(k\)\{[^\n]+\}/),oldSetting=html.match(/function showSetting\(k,reload=true\)\{[^\n]+\}/);
 if(!oldShow||!oldSetting)throw Error('Missing legacy navigation functions');
 html=rep(html,oldShow[0],'function show(k){communityUi.show(k)}');
 html=rep(html,oldSetting[0],'function showSetting(k,reload=true){communityUi.showEmailSetting(k,reload)}');
 html=rep(html,'async function load(force=false,quiet=false){','async function loadEmailView(force=false,quiet=false){');
 html=rep(html,"$('headerAccount').textContent=r.account?'Google account':'—';",'');
 html=rep(html,"function dashboard(data){const known=!!data&&data.connected,","function dashboard(data){$('emailOverviewMode').textContent=data?.connected?'เชื่อมต่อแล้ว':'ยังไม่เชื่อมต่อ';const known=!!data&&data.connected,");
 html=rep(html,"$('saveSheet').disabled=!inspected||!headers.length\n}","$('saveSheet').disabled=!inspected||!headers.length;communityUi.renderEmailStatus();\n}");
 html=html.replace(/\.headright \.account\{[^}]*\}/g,'').replace(/\.offline\{[^}]*\}/g,'').replace(/\.account\{[^}]*\}/g,'').replace(/\.avatar\{[^}]*\}/g,'').replace(/\.headmeta\{[^}]*\}/g,'').replace(/\.version\{[^}]*\}/g,'').replace(/\.settingnav button\[data-setting="automation"\] svg,\.settingnav button\[data-setting="system"\] svg\{[^}]*\}/g,'');
 return html;
}
function build(){
 fs.rmSync(out,{recursive:true,force:true});fs.mkdirSync(out,{recursive:true});
 // Copy only source files, never local setup files, credentials, or clasp configuration.
 const legacy=['Code.gs','ManagerBackend.gs','PrivateMail.gs','SheetsSetup.gs','Manager.html'];
 const extra=fs.readdirSync(src).filter(f=>/\.(gs|html)$/.test(f)&&!legacy.includes(f));
 if(extra.length)throw Error('Unreviewed source files: '+extra.join(', '));
 for(const f of legacy)fs.copyFileSync(path.join(src,f),path.join(out,f));
 for(const f of names)fs.copyFileSync(path.join(candidate,f),path.join(out,f));
 // Apps Script's upload parser rejects BigInt numeric literal syntax even with V8 enabled.
 for(const f of [...legacy,...names].filter(n=>n.endsWith('.gs'))){
  const code=fs.readFileSync(path.join(out,f),'utf8');
  if(/\b(?:0[xX][\da-fA-F]+|0[bB][01]+|0[oO][0-7]+|\d+)n\b/.test(code))throw Error('Apps Script incompatible BigInt literal: '+f);
 }
 const manifest=JSON.parse(fs.readFileSync(path.join(src,'appsscript.json'),'utf8'));
 if(manifest.webapp?.access!=='MYSELF'||manifest.webapp?.executeAs!=='USER_DEPLOYING')throw Error('Private deployment required');
 for(const scope of ['https://www.googleapis.com/auth/script.external_request','https://www.googleapis.com/auth/documents'])if(!manifest.oauthScopes.includes(scope))manifest.oauthScopes.push(scope);
 const services=manifest.dependencies.enabledAdvancedServices;
 if(!services.some(x=>x.serviceId==='sheets'))services.push({userSymbol:'Sheets',serviceId:'sheets',version:'v4'});
 // Default Apps Script Cloud project enables Drive API through the advanced service; existing Drive scope stays unchanged.
 if(!services.some(x=>x.serviceId==='drive'))services.push({userSymbol:'Drive',serviceId:'drive',version:'v3'});
 fs.writeFileSync(path.join(out,'appsscript.json'),JSON.stringify(manifest,null,2)+'\n');
 let html=composeCommunityShell_(fs.readFileSync(path.join(src,'Manager.html'),'utf8'));
 const marker="show('dashboard');";
 if(html.split(marker).length!==2||!html.endsWith('</script></body></html>\n')&&!html.endsWith('</script></body></html>'))throw Error('Legacy UI startup contract changed');
 html=html.replace(marker,'/* Startup deferred until Community module initialization. */');
 const logos={
  sheets:fs.readFileSync(path.join(candidate,'assets/google-sheets-2026.svg'),'utf8'),
  script:fs.readFileSync(path.join(candidate,'assets/google-apps-script.svg'),'utf8'),
  discord:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 127.14 96.36"><path fill="#5865f2" d="M107.7 8.07A105.15 105.15 0 0081.47 0a72.06 72.06 0 00-3.36 6.83 97.68 97.68 0 00-29.11 0A72.37 72.37 0 0045.64 0 105.89 105.89 0 0019.38 8.09C2.79 32.65-1.71 56.6.54 80.21a105.73 105.73 0 0032.17 16.15 77.7 77.7 0 006.89-11.13 68.42 68.42 0 01-10.85-5.18c.91-.66 1.8-1.35 2.66-2.07 20.92 9.82 43.6 9.82 64.28 0 .87.72 1.76 1.41 2.66 2.07a68.68 68.68 0 01-10.87 5.19 77.7 77.7 0 006.89 11.13 105.25 105.25 0 0032.18-16.15c2.64-27.38-4.51-51.11-18.85-72.15zM42.45 65.69c-6.28 0-11.43-5.75-11.43-12.8s5.04-12.81 11.43-12.81c6.44 0 11.54 5.8 11.43 12.81 0 7.05-5.05 12.8-11.43 12.8zm42.24 0c-6.28 0-11.43-5.75-11.43-12.8s5.04-12.81 11.43-12.81c6.44 0 11.54 5.8 11.43 12.81 0 7.05-4.99 12.8-11.43 12.8z"/></svg>'
 };
 const extension=fs.readFileSync(path.join(candidate,'CommunityUi.js'),'utf8');
 if(/<\/script/i.test(extension)||Object.values(logos).some(s=>/<script|<\/script/i.test(s)))throw Error('Unsafe inline asset');
 const injected='\nconst communityLogosV9_={...'+JSON.stringify(logos)+',gmail:serviceIcons.account};\n'+extension+'\nshow("dashboard");\n';
 html=html.replace('</script></body></html>',()=>injected+'</script></body></html>');
 const script=html.match(/<script>([\s\S]*?)<\/script>/);
 if(!script)throw Error('Missing UI script');
 new Function(script[1]);fs.writeFileSync(path.join(out,'Manager.html'),html);
 console.log('Built isolated Community V9 candidate: '+path.relative(root,out));
 return out;
}
if(require.main===module)build();
module.exports={build};
