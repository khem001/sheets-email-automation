const fs=require('node:fs'),path=require('node:path'),{spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'..'),local=path.join(root,'src','SbrLocalSetup.gs');
process.chdir(root);
const clasp=JSON.parse(fs.readFileSync('.clasp.json','utf8'));
if(typeof clasp.scriptId!=='string'||!clasp.scriptId||path.resolve(root,clasp.rootDir||'.')!==path.join(root,'src'))throw Error('Use the existing .clasp.json with rootDir src; never create a new project.');
if(process.argv.includes('--cleanup')){
 if(fs.existsSync(local))fs.unlinkSync(local);
}else if(fs.existsSync('private/setup.json')){
 const config=JSON.parse(fs.readFileSync('private/setup.json','utf8'));
 const payload={config};
 if(fs.existsSync('private/template.json'))payload.template=JSON.parse(fs.readFileSync('private/template.json','utf8'));
 fs.writeFileSync(local,'function sbrLocalSetupPayload_(){return JSON.parse('+JSON.stringify(JSON.stringify(payload))+')}\n',{mode:0o600});
 console.log('Prepared private setup (not tracked by Git).');
}else if(fs.existsSync(local)){
 throw Error('A previous local setup helper exists. Review private/setup.json or run cleanup.');
}else if(fs.existsSync('private/template.json')){
 throw Error('Provide private/setup.json along with the template.');
}else{
 console.log('No local setup file; the installer will use private Script Properties.');
}
const check=spawnSync('git',['check-ignore','src/SbrLocalSetup.gs'],{stdio:'ignore'});
if(check.status!==0)throw Error('Private setup helper is not ignored by Git. Stop.');
const result=spawnSync('clasp',['push'],{stdio:'inherit'});
if(result.error)throw result.error;if(result.status!==0)process.exit(result.status||1);
console.log(process.argv.includes('--cleanup')?'Private helper removed from current source.':'Open the existing Apps Script editor and run setupSystem once. All tabs remain OFF. No mail was sent by this command.');
