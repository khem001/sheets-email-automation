'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const c=vm.runInNewContext(fs.readFileSync(path.join(__dirname,'DiscordCore.gs'),'utf8')+'\nCommunityDiscordCore();');
const now=Date.parse('2027-01-02T06:13:00Z');
const r={day:'2',docTitle:'2 / Activity / 13:15 / Topic',docId:'doc_1',imageId:'img_1'};
const i=c.row(r,now);
const cases=[
['January',()=>assert.equal(c.findTab(['Jan Cal+Data 27','Feb Cal+Data 27'],now),'Jan Cal+Data 27')],
['Bangkok rollover',()=>assert.equal(c.findTab(['Jan Cal+Data 27','Feb Cal+Data 27'],Date.parse('2027-01-31T17:00:00Z')),'Feb Cal+Data 27')],
['missing month',()=>assert.throws(()=>c.findTab([],now))],
['ambiguous month',()=>assert.throws(()=>c.findTab(['Jan Cal+Data 27','Jan Cal+Data27'],now))],
['scheduled time',()=>assert.equal(i.when,now+120000)],
['welcome',()=>assert.equal(c.row({...r,docTitle:'3 / Welcome / 13:15 / Hello',imageId:null},now).channel,'WELCOME')],
['bad channel',()=>assert.throws(()=>c.row({...r,docTitle:'2 / Other / 13:15 / Topic'},now))],
['bad day',()=>assert.throws(()=>c.row({...r,day:'32'},now))],
['missing image',()=>assert.throws(()=>c.row({...r,imageId:null},now))],
['preload on Saturday',()=>assert.equal(c.plan([i],{},now,true)[0].action,'PREPARE')],
['no early dispatch',()=>assert.equal(c.plan([i],{},now+119999,true)[0].action,'PREPARE')],
['due',()=>assert.equal(c.plan([i],{},now+120000,true)[0].action,'DISPATCH')],
['expired',()=>assert.equal(c.plan([i],{},now+420001,true)[0].action,'EXPIRED')],
['cancel',()=>assert.equal(c.plan([{...i,enabled:false}],{},now+120000,true).length,0)],
['off',()=>assert.equal(c.plan([i],{},now,false).length,0)],
['sent',()=>assert.equal(c.plan([i],{[i.key]:{state:'SENT'}},now+120000,true).length,0)],
['uncertain',()=>assert.equal(c.plan([i],{[i.key]:{state:'SENDING'}},now+120000,true).length,0)],
['duplicate',()=>assert.ok(c.plan([i,i],{},now,true).every(x=>x.action==='REVIEW_DUPLICATE'))],
['poll default',()=>assert.equal(c.poll('Question\n😀 = One\n😎 = Two').duration,24)],
['poll override',()=>assert.equal(c.poll('Question\n😀 = One\n😎 = Two',{hours:12,multiselect:true}).allow_multiselect,true)],
['invalid poll',()=>assert.throws(()=>c.poll('Question\n😀 = One'))],
['no invented mention',()=>assert.equal(c.payload(i,'Question\n😀 = One\n😎 = Two').message.allowed_mentions.parse.length,0)],
['explicit mention',()=>assert.equal(c.payload(i,'Question\n😀 = One\n😎 = Two\n@everyone').message.allowed_mentions.parse[0],'everyone')],
['429',()=>assert.equal(c.classify(429,null),'RETRY_LATER')],
['no receipt',()=>assert.equal(c.classify(200,null),'REVIEW_REQUIRED')],
['receipt',()=>assert.equal(c.classify(200,'1234'),'SENT')],
['unknown',()=>assert.equal(c.classify(503,null),'REVIEW_REQUIRED')]
];
for(const [name,run] of cases){run();console.log('PASS '+name);}
console.log(cases.length+'/'+cases.length+' passed');
