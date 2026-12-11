# Sheets Email Automation

Open-source, event-driven Google Sheets email approval using Apps Script and MailApp. No hosting, polling, API key or external mail service. One installable edit trigger per installation.

## Status

V1 source implementation. Test on a disposable spreadsheet before production. Never commit customer records, real spreadsheet IDs, OAuth credentials, company templates or deployment configuration.

## Install (standalone project)

1. Sign in as the approved sender account at https://script.google.com/ and create a standalone project. Keep edit access restricted to the trusted administrator. If needed, share viewer access with the approved editors so the trigger can run; verify with a test. Do not use a container-bound project when ordinary sheet editors must not modify the sending code.
2. Copy [src/Code.gs](src/Code.gs) into Code.gs. Enable the manifest in Project Settings and copy [src/appsscript.json](src/appsscript.json) into appsscript.json.
3. In Project Settings > Script properties, create the following values privately. Example columns are 1-based; row 1 contains headers. Do not commit these properties.

| Property | Example / purpose |
|---|---|
| SPREADSHEET_ID | Your spreadsheet ID (required) |
| TARGET_SHEET | Your data tab name (required) |
| NAME_COLUMN | 2 |
| EMAIL_COLUMN | 4 |
| NAME_HEADER | Exact existing name header |
| EMAIL_HEADER | Exact existing email header |
| APPROVAL_START_COLUMN | 11 (K:N, must be unused initially) |
| TEMPLATES_SHEET | Email Templates |
| LOGS_SHEET | Email Logs |
| APPROVER_EMAILS | Comma-separated approved Google account emails |
| MODE | OFF |
| TEST_EMAIL | Mailbox you control, required for TEST |

4. Run runSelfTests() and check its result. Run setupAutomation() as the approved sender and grant Google permissions. Setup adds four columns and the two auxiliary tabs, installs one matching trigger, and protects approval/output/template/log ranges. Existing incompatible headers or occupied destination columns cause setup to stop. A failed setup can leave partial changes; inspect them before retrying. Back up the sheet first.
5. Add approved template rows (unique key, plain-text subject, plain-text body). Supported placeholders: {{name}}, {{email}}. Replace or remove the example template before production.
6. Set MODE=DRY_RUN, choose the template on a disposable row, and tick the approval checkbox. Expect DRY_RUN_OK; no mail is sent. The checkbox resets. Confirm the editor's identity is available. If APPROVER_NOT_VERIFIED appears, do not bypass the check; test with an appropriate Workspace account and permission setup.
7. Set MODE=TEST and TEST_EMAIL to an authorized test mailbox. Tick a disposable row; only that mailbox receives an email, with dummy name/email substitution and [TEST] in the subject. Templates themselves must not contain actual customer information. Confirm TEST_SENT.
8. Only after successful checks, set MODE=LIVE with administrator approval. Choose a template and tick a single checkbox. SENT indicates MailApp accepted the request, not delivery to inbox. The date is recorded and the checkbox remains checked.

## Safety and operational limits

- OFF by default. An unknown or unlisted editor identity fails closed. Google may withhold the event user identity in some configurations, so actual multi-user compatibility must be tested.
- Only a single-cell FALSE/blank-to-TRUE edit is accepted. Bulk paste and API/script edits do not send mail. The trigger runs as its installer, not as the editor.
- ScriptLock serializes this project's sends. SENDING, SENT, REVIEW_REQUIRED or a populated Sent At field prevent another send from the same row. A crash after reservation can leave SENDING; do not clear it automatically. No cross-project or cross-row deduplication; only one installation per workbook is supported.
- If sending or recording its outcome fails, inspect the sender's sent mail and logs before considering a manual retry. Exactly-once delivery cannot be guaranteed by MailApp.
- Protect the workbook and restrict editors of customer email/name/template selection to trusted staff. Concurrent user edits are not locked by ScriptLock; do not edit, sort, insert, delete or move rows during approval. Do not manually clear output cells. Workbook owners can bypass sheet protections.
- For a new installation, share script viewer access only as needed; source editor access is administrator-only. Script Properties are not a secret vault for untrusted project editors.
- Logs contain row numbers, template keys, event IDs and outcomes; retain them only in the private spreadsheet. Do not include sensitive details in template keys. Manage retention according to your organization.
- Check remainingEmailQuota() before high-volume activity. No scheduled retry, polling or external API. Google quotas apply to the sender.
- disableAutomation() sets OFF. uninstallAutomation() removes only this project's matching triggers and leaves sheet data/protections in place. These calls cannot cancel mail already in flight.
- Do not deploy as a public web app. No GitHub Actions or remote runtime is required.

## License

MIT. Only publish code you are authorized to distribute.
