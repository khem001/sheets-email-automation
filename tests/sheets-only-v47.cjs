const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=['Code.gs','ManagerBackend.gs','PrivateMail.gs','SheetsSetup.gs'].map(n=>fs.readFileSync(path.join(__dirname,'../src',n),'utf8')).join('\n');
new Function('assert',src+String.raw`
assert.deepEqual(findPair_(['Name','Email','ส่งอีเมลอัตโนมัติ','สถานะการส่ง']),{sendCol:3,statusCol:4});
assert.deepEqual(findPair_(['Name','Email','ส่งอีเมล Discord','สถานะการส่ง']),{sendCol:3,statusCol:4});
assert.throws(()=>findPair_(['ส่งอีเมล Discord','ส่งอีเมลอัตโนมัติ','สถานะการส่ง']));
assert.throws(()=>findPair_(['ส่งอีเมลอัตโนมัติ']));
assert.ok(retryable_('INELIGIBLE_STATUS | 2026-12-14'));
assert.equal(sameSnapshot_({eligibility:'A'},{eligibility:'B'}),false);
return true;
`)(assert);
console.log('V4.7 Sheets-only header and status checks passed.');
