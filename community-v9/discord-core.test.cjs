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

['January single regional indicators and question marker',()=>{const s='คำถามโหวต: 💡 **เลือกอะไร?**\n🇦 = One\n🇧 = Two\n🇨 = Three\n🇩 = Four';const p=c.payload(i,s);assert.equal(p.poll.poll.question.text,'เลือกอะไร?');assert.equal(p.reactions.join(','),'🇦,🇧,🇨,🇩');assert.ok(!p.message.content.includes('คำถามโหวต:'));}],
['intro after marker and trailing education',()=>{const s='คำถามโหวต: งานอะไร?\nIntro\n\n📝 = Write\n📊 = Data\n\n1️⃣ Tip\nhttps://example.com';const p=c.payload(i,s);assert.equal(p.poll.poll.question.text,'งานอะไร?');assert.equal(p.reactions.length,2);assert.ok(p.message.content.includes('1️⃣ Tip'));}],
['type 1 explicit options gets reactions only',()=>{const p=c.payload({...i,format:1},'Question?\n☕ = Coffee\n🍵 = Tea');assert.equal(p.poll,null);assert.equal(p.reactions.join(','),'☕,🍵');}],
['type 1 decorative emojis get no reactions',()=>assert.equal(c.payload({...i,format:1},'Intro\n📚 อ่านหนังสือ\n1️⃣ Step').reactions.length,0)],
['type 2 no choices rejected',()=>assert.throws(()=>c.payload(i,'Question?\n📚 Read'))],
['duplicate emoji rejected',()=>assert.throws(()=>c.payload(i,'Question?\n☕ = Coffee\n☕ = Tea'))],
['variation duplicate rejected',()=>assert.throws(()=>c.payload(i,'Question?\n⚙ = One\n⚙️ = Two'))],
['type 1 long labels allowed',()=>assert.equal(c.payload({...i,format:1},'Question?\n😀 = '+('a'.repeat(80))+'\n😎 = Two').reactions.length,2)],
['type 2 long labels rejected',()=>assert.throws(()=>c.payload(i,'Question?\n😀 = '+('a'.repeat(80))+'\n😎 = Two'))],
['no invented reactions in General',()=>assert.equal(c.payload({...i,channel:'GENERAL',format:1},'Q\n😀 = One\n😎 = Two').reactions.length,0)],


['suppresses embeds in every room',()=>{for(const channel of ['WELCOME','GENERAL','ACTIVITY','AISNAP'])assert.equal(c.payload({...i,channel,format:3},'Hello').message.flags,4);}],
['bare URL wrapped once',()=>assert.equal(c.payload({...i,format:3},'เรียนต่อ https://example.com/course?a=1&b=2').message.content,'เรียนต่อ <https://example.com/course?a=1&b=2>')],
['already wrapped URL unchanged',()=>assert.equal(c.payload({...i,format:3},'<https://example.com/course>').message.content,'<https://example.com/course>')],
['masked link unchanged',()=>assert.equal(c.payload({...i,format:3},'[เรียนต่อ](https://example.com/course)').message.content,'[เรียนต่อ](https://example.com/course)')],
['existing rich Markdown not nested',()=>{const t='[เรียนต่อ](https://example.com/course)';assert.equal(c.payload({...i,format:3},t,{linkRuns:[{start:1,end:9,url:'https://example.com/course'}]}).message.content,t);}],
['Google Docs named hyperlink preserved',()=>{const t='เรียนต่อ\nสวัสดี';assert.equal(c.payload({...i,format:3},t,{linkRuns:[{start:0,end:8,url:'https://example.com/course'}]}).message.content,'[เรียนต่อ](https://example.com/course)\nสวัสดี');}],
['plain URL with same link attribute no nesting',()=>{const t='https://example.com/course';assert.equal(c.payload({...i,format:3},t,{linkRuns:[{start:0,end:t.length,url:t}]}).message.content,'<'+t+'>');}],
['code and punctuation preserved',()=>{const t='\x60https://example.com\x60\nดู (https://example.com/path).';assert.equal(c.payload({...i,format:3},t).message.content,t);}],
['poll text and options remain source text',()=>{const t='Question\n😀 = One\n😎 = Two';const out=c.payload(i,t,{linkRuns:[{start:0,end:8,url:'https://example.com'}]});assert.equal(out.poll.poll.question.text,'Question');assert.equal(out.poll.poll.answers[0].poll_media.text,'One');assert.equal(out.imageId,i.imageId);assert.equal(out.message.flags,4);}],
['transformed length validated',()=>assert.throws(()=>c.payload({...i,format:3},'x'.repeat(1999)+' https://example.com'))],
['formatting idempotent',()=>{const t='https://example.com\n[ชื่อ](https://example.com/a)\n<https://example.com/b>';const first=c.payload({...i,format:3},t).message.content;assert.equal(c.payload({...i,format:3},first).message.content,first);}],

['same-server Discord channel URL converts from plain, bracketed and masked forms',()=>{const guildId='123456789012345678',channel='223456789012345678',url='https://discord.com/channels/'+guildId+'/'+channel,mention='<#'+channel+'>';for(const raw of [url,'<'+url+'>','[ชื่อห้อง]('+url+')','[ชื่อห้อง](<'+url+'>)','https://discordapp.com/channels/'+guildId+'/'+channel+'/'])assert.equal(c.payload({...i,format:3},'เปิด '+raw,{guildId}).message.content,'เปิด '+mention);}],
['Google Docs Discord room hyperlink converts without touching a course hyperlink',()=>{const guildId='123456789012345678',channel='223456789012345678',url='https://discord.com/channels/'+guildId+'/'+channel,raw='Voice Room\nCourse';const out=c.payload({...i,format:3},raw,{guildId,linkRuns:[{start:0,end:10,url},{start:11,end:17,url:'https://example.com/course'}]});assert.equal(out.message.content,'<#'+channel+'>\n[Course](https://example.com/course)');assert.equal(out.message.flags,4);assert.equal(out.message.allowed_mentions.parse.length,0);}],
['no room guessing, cross-server mentions or conversion of message and invitation URLs',()=>{const guildId='123456789012345678',channel='223456789012345678',base='https://discord.com/channels/'+guildId+'/'+channel;for(const url of [base+'/323456789012345678','https://discord.com/channels/999999999999999999/'+channel,'https://discord.gg/test','https://discord.com.evil.test/channels/'+guildId+'/'+channel,base+'?x=1'])assert.equal(c.payload({...i,format:3},url,{guildId}).message.content,'<'+url+'>');assert.equal(c.payload({...i,format:3},base).message.content,'<'+base+'>');assert.equal(c.payload({...i,format:3},'Voice Room',{guildId}).message.content,'Voice Room');}],
['existing mentions and code preserved, conversion idempotent',()=>{const guildId='123456789012345678',channel='223456789012345678',url='https://discord.com/channels/'+guildId+'/'+channel,mention='<#'+channel+'>',raw=mention+'\n\x60'+url+'\x60\n\x60\x60\x60\n'+url+'\n\x60\x60\x60\n'+url;const first=c.payload({...i,format:3},raw,{guildId}).message.content;assert.equal(first,raw.slice(0,-url.length)+mention);assert.equal(c.payload({...i,format:3},first,{guildId}).message.content,first);}],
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
