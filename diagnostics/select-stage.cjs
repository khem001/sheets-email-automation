const fs=require('node:fs'),path=require('node:path');
const stages=['baseline','identity','sheets','mail','trigger'];
const stage=process.argv[2]||'baseline',i=stages.indexOf(stage);
if(i<0)throw Error('Choose baseline, identity, sheets, mail, or trigger.');
const body=[
  "function doGet() { return HtmlService.createHtmlOutput('SBR V4.6 "+stage.toUpperCase()+" OK'); }",
  "function handleApprovalEdit(e) {}"
];
const probes=[];
if(i>=1)probes.push("identity: Boolean(Session.getEffectiveUser().getEmail())");
if(i>=2){
 probes.push("activeSheetPresent: Boolean(SpreadsheetApp.getActiveSpreadsheet())");
 body.push("function scopeProbeSheet_(id) { return Boolean(SpreadsheetApp.openById(id)); }");
}
if(i>=3)probes.push("mailQuotaAccessible: typeof MailApp.getRemainingDailyQuota() === 'number'");
if(i>=4)probes.push("triggerListAccessible: Array.isArray(ScriptApp.getProjectTriggers())");
if(probes.length)body.push("function scopeProbe() { return {"+probes.join(",")+"}; }");
const code="/** Diagnostic only. No sends or edits. */\n"+body.join("\n")+"\n";
new Function(code);
fs.writeFileSync(path.join(__dirname,'../src/Code.gs'),code);
console.log('Selected '+stage+'. Push only src, test /dev; never deploy this diagnostic.');
