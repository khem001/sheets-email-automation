'use strict';
const fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),src=path.join(root,'src'),candidate=path.join(root,'community-v9'),out=path.join(root,'build','community-v9');
const names=['DiscordCore.gs','DiscordSettings.gs','DiscordCalendar.gs','DiscordDelivery.gs','DiscordScheduler.gs','CommunityBridge.gs','DiscordAutomation.gs'];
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
 fs.writeFileSync(path.join(out,'appsscript.json'),JSON.stringify(manifest,null,2)+'\n');
 let html=fs.readFileSync(path.join(src,'Manager.html'),'utf8');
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
