'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8');
const context=vm.createContext({});
vm.runInContext(read('DiscordCore.gs')+'\n'+read('DiscordCalendar.gs'),context);
const core=vm.runInContext('CommunityDiscordCore()',context),factory=vm.runInContext('DiscordCalendarReader_',context);
const workbook='fixture_workbook',doc='fixture_doc_0001',img='fixture_image_0001',doc2='fixture_doc_0002';
const now=Date.parse('2027-01-03T10:00:00Z');
const docUrl=id=>'https://docs.google.com/document/d/'+id+'/edit';
const imgUrl='https://drive.google.com/file/d/'+img+'/view';
const chip=uri=>({formattedValue:'@',chipRuns:[{chip:{richLinkProperties:{uri}}}]});
const day=n=>({effectiveValue:{numberValue:n}});
const row=(n,y,z)=>({values:[day(n),y,z]});
const data=rows=>[{startRow:2,startColumn:23,rowData:rows}];
let rows=[],calls=[],disabled=new Set(),titles={[doc]:'2 / Activity / 18:30 / Topic',[doc2]:'3 / General / 19:30 / Text'};
const c=factory(core,{tabs:id=>{calls.push('tabs');return [{title:'Jan Cal+Data 27',sheetId:1},{title:'Feb Cal+Data 27',sheetId:2}]},cells:(id,tab)=>{calls.push(tab);return data(rows)},docTitle:id=>{calls.push(id);if(!titles[id])throw Error('DOC_ACCESS_OR_TYPE_ERROR');return titles[id]},enabled:key=>!disabled.has(key)});
let n=0;function test(name,fn){calls=[];fn();n++;console.log('PASS '+name);}
test('smart-chip URI',()=>assert.equal(c.cellLink(chip(docUrl(doc)),'doc'),doc));
test('plain URL',()=>assert.equal(c.cellLink({userEnteredValue:{stringValue:docUrl(doc)}},'doc'),doc));
test('rich text',()=>assert.equal(c.cellLink({textFormatRuns:[{format:{link:{uri:docUrl(doc)}}}]},'doc'),doc));
test('HYPERLINK resolved',()=>assert.equal(c.cellLink({hyperlink:imgUrl},'image'),img));
test('reject non-Google URL',()=>assert.throws(()=>c.idFromUrl('https://evil.invalid/file/d/'+img,'image')));
test('reject multiple links',()=>assert.throws(()=>c.cellLink({chipRuns:[{chip:{richLinkProperties:{uri:docUrl(doc)}}},{chip:{richLinkProperties:{uri:docUrl(doc2)}}}]},'doc')));
test('deduplicate identical link representations',()=>assert.equal(c.cellLink({...chip(docUrl(doc)),hyperlink:docUrl(doc)},'doc'),doc));
test('month only and metadata only',()=>{rows=[row(3,chip(docUrl(doc)),chip(imgUrl))];const r=c.read(workbook,now);assert.equal(r.tab,'Jan Cal+Data 27');assert.equal(r.items[0].row,3);assert.equal(r.items[0].key,workbook+'|'+doc);assert.equal(r.items[0].when,Date.parse('2027-01-03T11:30:00Z'));assert.deepEqual(calls,['tabs','Jan Cal+Data 27',doc]);});
test('Bangkok rollover',()=>{rows=[];assert.equal(c.read(workbook,Date.parse('2027-01-31T17:00:00Z')).tab,'Feb Cal+Data 27');});
test('no fallback',()=>{assert.throws(()=>c.read(workbook,Date.parse('2027-03-01T00:00:00Z')));assert.deepEqual(calls,['tabs']);});
test('text only no image required',()=>{rows=[row(3,chip(docUrl(doc2)),{})];assert.equal(c.read(workbook,now).items[0].imageId,null);});
test('malformed row isolated',()=>{rows=[row(3,chip(docUrl(doc)),{}),row(3,chip(docUrl(doc2)),{})];const r=c.read(workbook,now);assert.equal(r.items.length,1);assert.equal(r.errors[0].code,'MISSING_IMAGE_LINK');});
test('duplicate doc blocked before Drive lookup',()=>{rows=[row(3,chip(docUrl(doc)),chip(imgUrl)),row(4,chip(docUrl(doc)),chip(imgUrl))];const r=c.read(workbook,now);assert.equal(r.items.length,0);assert.equal(r.errors.length,2);assert.equal(r.errors[0].code,'DUPLICATE_DOC');assert.equal(calls.length,2);});
test('stable identity across date and row changes',()=>{rows=[row(4,chip(docUrl(doc)),chip(imgUrl))];const first=c.read(workbook,now).items[0];rows=[{values:[]},row(5,chip(docUrl(doc)),chip(imgUrl))];const second=c.read(workbook,now).items[0];assert.equal(first.key,second.key);assert.notEqual(first.when,second.when);assert.notEqual(first.row,second.row);});
test('opt out retained after reschedule',()=>{disabled.add(workbook+'|'+doc);rows=[row(6,chip(docUrl(doc)),chip(imgUrl))];assert.equal(c.read(workbook,now).items[0].enabled,false);disabled.clear();assert.equal(c.read(workbook,now).items[0].enabled,true);});
test('empty rows and header ignored',()=>{rows=[{values:[]},{values:[{formattedValue:'วันที่'},{formattedValue:'Doc'},{formattedValue:'Image'}]}];const r=c.read(workbook,now);assert.equal(r.items.length,0);assert.equal(r.errors.length,0);assert.equal(calls.length,2);});
test('invalid date does not load Drive metadata',()=>{rows=[row(32,chip(docUrl(doc)),chip(imgUrl))];assert.equal(c.read(workbook,now).errors[0].code,'INVALID_DAY');assert.equal(calls.length,2);});
test('target dispatch loads only target metadata',()=>{rows=[row(3,chip(docUrl(doc)),chip(imgUrl)),row(3,chip(docUrl(doc2)),{})];const r=c.read(workbook,now,{key:workbook+'|'+doc2});assert.equal(r.items.length,1);assert.equal(r.items[0].docId,doc2);assert.deepEqual(calls,['tabs','Jan Cal+Data 27',doc2]);});
test('target dispatch still rejects duplicate identity',()=>{rows=[row(3,chip(docUrl(doc)),chip(imgUrl)),row(4,chip(docUrl(doc)),chip(imgUrl))];const r=c.read(workbook,now,{key:workbook+'|'+doc});assert.equal(r.items.length,0);assert.equal(r.errors.length,2);assert.equal(calls.length,2);});
test('target missing does not load unrelated metadata',()=>{rows=[row(3,chip(docUrl(doc)),chip(imgUrl))];const r=c.read(workbook,now,{key:workbook+'|'+doc2});assert.equal(r.items.length,0);assert.equal(calls.length,2);});
const loader=vm.runInContext('DiscordCalendarTitleLoader_',context);
function cacheFixture(){const values=new Map(),f={title:'old',loads:0,ttl:0,values};f.cache={get:k=>values.has(k)?values.get(k):null,put:(k,v,ttl)=>{values.set(k,v);f.ttl=ttl;}};f.load=()=>{f.loads++;return f.title;};return f;}
test('preview cache avoids repeated Drive call',()=>{const f=cacheFixture(),l=loader({cache:f.cache,load:f.load,ttl:120});assert.equal(l(doc),'old');assert.equal(l(doc),'old');assert.equal(f.loads,1);assert.equal(f.ttl,120);});
test('cache miss reloads updated title',()=>{const f=cacheFixture(),l=loader({cache:f.cache,load:f.load,ttl:120});l(doc);f.title='new';f.values.clear();assert.equal(l(doc),'new');assert.equal(f.loads,2);});
test('fresh read bypasses stale preview cache',()=>{const f=cacheFixture();loader({cache:f.cache,load:f.load,ttl:120})(doc);f.title='new';assert.equal(loader({cache:null,load:f.load})(doc),'new');assert.equal(f.loads,2);});
test('cache unavailable falls back to fresh read',()=>{const f=cacheFixture(),bad={get:()=>{throw Error('cache');},put:()=>{throw Error('cache');}};assert.equal(loader({cache:bad,load:f.load,ttl:120})(doc),'old');assert.equal(f.loads,1);});
test('failed metadata reads are not cached',()=>{const f=cacheFixture();assert.throws(()=>loader({cache:f.cache,load:()=>{throw Error('denied');},ttl:120})(doc));assert.equal(f.values.size,0);});
test('corrupt cache ignored',()=>{const f=cacheFixture();f.values.set('dc_title_v9:'+doc,'{bad');assert.equal(loader({cache:f.cache,load:f.load,ttl:120})(doc),'old');assert.equal(f.loads,1);});
test('explicit refresh replaces cached value',()=>{const f=cacheFixture(),l=loader({cache:f.cache,load:f.load,ttl:120});l(doc);f.title='new';assert.equal(loader({cache:f.cache,refresh:true,load:f.load,ttl:120})(doc),'new');assert.equal(l(doc),'new');assert.equal(f.loads,2);});

test('Thai actual header and format legend are skipped',()=>{rows=[row(1,{formattedValue:'Copy + รูป'},{}),row(2,{formattedValue:'Copy + รูป + โพล'},{}),row(3,{formattedValue:'Copy '},{}),{values:[{formattedValue:'วันที่ลง'},{formattedValue:'Link File Copy'},{formattedValue:'Link File Pic'}]},row(3,chip(docUrl(doc)),chip(imgUrl))];const r=c.read(workbook,now);assert.equal(r.items.length,1);assert.equal(r.errors.length,0);});
const mapper=vm.runInContext('DiscordActivityResultMapper_',context);
const col=vm.runInContext('discordActivityColumn_',context);
function gridFixture(year,month,shift,headerRows,legacy=false){
  const grid=[],cols=Array.from({length:7},(_,i)=>shift+i*3);
  const set=(r,c,x)=>{const a=grid[r]||(grid[r]=[]);a[c]=typeof x==='string'?{formattedValue:x,userEnteredValue:{stringValue:x}}:x;};
  const weekdays=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
  cols.forEach((c,i)=>set(2,c,weekdays[i]));
  const first=(new Date(Date.UTC(year,month-1,1)).getUTCDay()+6)%7,days=new Date(Date.UTC(year,month,0)).getUTCDate();
  let dateRow=3,week=0,targets={};
  for(let offset=1-first;offset<=days;offset+=7){
    const h=headerRows[week++];
    cols.forEach((c,i)=>{
      const d=offset+i;
      set(h,c,legacy?'Joiner':'ผู้ร่วมเล่น');set(h,c+1,legacy?'Verified Member':'คนที่เห็นห้องนี้');set(h,c+2,'%');
      const a=col(c)+(h+2),b=col(c+1)+(h+2);
      set(h+1,c+2,{userEnteredValue:{formulaValue:'='+a+'/'+b+'*100'},formattedValue:'#DIV/0!'});
      if(d>=1&&d<=days){
        set(dateRow,c,String(d));set(h-1,c,'2 / Activity / 10:50 / Fixture');
        targets[d]={r:h+1,c,dateRow,h,post:h-1,joiner:a,verified:b,percent:col(c+2)+(h+2)};
      }
    });
    dateRow=h+2;
  }
  return {targets,set,blocks:()=>[{startRow:0,startColumn:0,rowData:Array.from({length:grid.length},(_,i)=>({values:grid[i]||[]}))}]};
}
function activityItem(y,m,d){return {channel:'ACTIVITY',when:Date.UTC(y,m-1,d,3,50)};}
function target(f,y,m,d){return mapper(f.blocks(),{year:y,month:m}).resolve(activityItem(y,m,d));}
test('October historical labels and weekday shift',()=>{const f=gridFixture(2026,10,0,[6,11,16,21,26],true);assert.equal(target(f,2026,10,22).joiner,'J23');});
test('December column shift',()=>{const f=gridFixture(2026,12,1,[9,15,21,27,33]);assert.equal(target(f,2026,12,29).joiner,'E35');assert.equal(target(f,2026,12,29).verified,'F35');});
test('January irregular week heights',()=>{const f=gridFixture(2027,1,0,[7,13,19,30,36]);assert.equal(target(f,2027,1,4).joiner,'A15');assert.equal(target(f,2027,1,22).joiner,'M32');assert.equal(target(f,2027,1,29).joiner,'M38');});
test('November one-day first week',()=>{const f=gridFixture(2026,11,0,[6,11,16,21,26,31]);assert.equal(target(f,2026,11,1).joiner,'S8');assert.equal(target(f,2026,11,30).joiner,'A33');});
test('shifted columns beyond Z',()=>{const f=gridFixture(2027,1,27,[7,13,19,30,36]);assert.equal(target(f,2027,1,4).joiner,'AB15');});
test('wrong percentage formula fails closed',()=>{const f=gridFixture(2027,1,0,[7,13,19,30,36]),t=f.targets[4];f.set(t.r,t.c+2,{userEnteredValue:{formulaValue:'=A14/B14*100'}});assert.throws(()=>target(f,2027,1,4),/RESULT_FORMULA_MISMATCH/);});
test('missing Activity does not map',()=>{const f=gridFixture(2027,1,0,[7,13,19,30,36]),t=f.targets[4];f.set(t.post,t.c,'1 / General / 10:50 / Other');assert.throws(()=>target(f,2027,1,4),/ACTIVITY_NOT_FOUND/);});
test('multiple activities on same date require review',()=>{const f=gridFixture(2027,1,0,[7,13,19,30,36]),t=f.targets[4];f.set(t.post-1,t.c,'1 / Activity / 12:00 / Other');assert.throws(()=>target(f,2027,1,4),/MULTIPLE_ACTIVITY_POSTS/);});
test('wrong activity time rejected',()=>{const f=gridFixture(2027,1,0,[7,13,19,30,36]),t=f.targets[4];f.set(t.post,t.c,'2 / Activity / 11:00 / Other');assert.throws(()=>target(f,2027,1,4),/ACTIVITY_TIME_MISMATCH/);});
test('populated result identified without altering value',()=>{const f=gridFixture(2027,1,0,[7,13,19,30,36]),t=f.targets[4];f.set(t.r,t.c,{formattedValue:'0',userEnteredValue:{numberValue:0}});f.set(t.r,t.c+1,{formattedValue:'741',userEnteredValue:{numberValue:741}});const r=target(f,2027,1,4);assert.equal(r.joinerOccupied,true);assert.equal(r.verifiedOccupied,true);});
test('extra blank template header below last week is ignored',()=>{const f=gridFixture(2027,1,0,[7,13,19,30,36]);f.set(41,12,'ผู้ร่วมเล่น');f.set(41,13,'คนที่เห็นห้องนี้');f.set(41,14,'%');assert.equal(target(f,2027,1,29).joiner,'M38');});
test('missing date row fails closed',()=>{const f=gridFixture(2027,1,0,[7,13,19,30,36]);const t=f.targets[4];f.set(t.dateRow,t.c,'99');assert.throws(()=>target(f,2027,1,4),/DATE_ROW_AMBIGUOUS/);});
test('mapping is optional and read-only in calendar preview',()=>{let reads=0;const f=gridFixture(2027,1,0,[7,13,19,30,36]);const rd=factory(core,{tabs:()=>[{title:'Jan Cal+Data 27',sheetId:1}],cells:()=>data([row(4,chip(docUrl(doc)),chip(imgUrl))]),docTitle:()=> '2 / Activity / 10:50 / Fixture',enabled:()=>true,resultGrid:()=>{reads++;return f.blocks();}});const item=rd.read(workbook,now).items[0];assert.equal(item.resultTarget.joiner,'A15');assert.equal(reads,1);});
console.log(n+'/'+n+' passed');
