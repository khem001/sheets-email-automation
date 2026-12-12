# SBR Email Manager V4.6 — isolated diagnosis only

This branch is not a production release. Production is preserved at feature/private-html-mail-v4 (V4.5, e5a39890bbbf5e050e7ed08166ed67e8c8975d2a). Do not deploy this branch as a new production version. On the same Apps Script project first run managerPauseAll in the previous full code and make sure no other deployment/installation can send. Keep Me / Only myself. A push changes HEAD, so installed triggers in this project may run the new no-op handler. No customer data is read or written, no mail is sent, no trigger is created/deleted, and no script properties are changed by diagnostic code. Existing production deployments should stay paused.

Baseline contains only a static HtmlService response and an inert existing-trigger handler; manifest has no explicit OAuth scopes. Google derives scopes from source. Test the private /dev URL and inspect the execution log. If baseline fails, do not add more services: the current production application code is no longer present in HEAD. Investigate project authorization / Google delivery, compare with the working minimal test project.

If baseline works, use one stage at a time:
```bash
node diagnostics/select-stage.cjs identity
clasp push
```
Open the same /dev URL. Then repeat with sheets, mail, trigger, stopping at the first failure. Each stage adds exactly one service group cumulatively. The probe functions do not run during doGet; in the editor run scopeProbe if Google requires authorization. The mail probe reads quota only, not sending; trigger probe lists only; Sheets probe checks whether there is an active spreadsheet without reading rows. The private sheet scope helper is not called by the page or probe. No values identifying a person or workbook are returned by the probes. A stage failure shows the added service group or authorization change is implicated, not necessarily that its API is defective.

When finished, preserve results, restore the diagnostic generated file with git restore src/Code.gs (only that generated file), switch back to feature/private-html-mail-v4, and push the original full source. Do not enable customer tabs until the web app works and safe delivery QA succeeds. All company template files stay local/private.

The baseline and stage builder were checked with a JavaScript mock; actual Apps Script behavior must be tested in the original project.
