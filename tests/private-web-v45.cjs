const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=['Code.gs','ManagerBackend.gs','PrivateMail.gs'].map(n=>fs.readFileSync(path.join(__dirname,'../src',n),'utf8')).join('\n');
const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'../src/appsscript.json'),'utf8'));
assert.deepEqual(manifest.webapp,{access:'MYSELF',executeAs:'USER_DEPLOYING'});
assert.ok(manifest.oauthScopes.includes('https://www.googleapis.com/auth/drive'));
const result=new Function('Session','HtmlService','assert',src+String.raw`
props_=()=>({getProperty:()=>null});
assert.equal(admin_(),'owner@example.invalid');
assert.equal(doGet().value,'Manager');
assert.ok(doGet({parameter:{health:'1'}}).value.includes('SBR V4.13.1 OK'));
assert.throws(()=>{Session.getEffectiveUser=()=>({getEmail:()=>''});admin_()});
return 'Private web checks passed';
`)({getEffectiveUser:()=>({getEmail:()=> 'OWNER@example.invalid'}),getActiveUser:()=>{throw Error('must not call ActiveUser')}},{createHtmlOutputFromFile:value=>({value,setTitle(){return this}}),createHtmlOutput:value=>({value,setTitle(){return this}})},assert);
console.log(result);
