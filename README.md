# Sheets Email Automation

Open-source, event-driven Google Sheets email approval using Apps Script and MailApp. No hosting, polling, API key or external mail service. One installable edit trigger per installation.

## Status

V2.1 branch: private administrator web console plus the original sheet trigger. Test on a disposable spreadsheet before production. Never commit customer records, real spreadsheet IDs, OAuth credentials, company templates or deployment configuration.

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
- Never deploy as a public web app. The optional V2.1 console must be deployed with access restricted to the installer only. No GitHub Actions or remote runtime is required.

## License

MIT. Only publish code you are authorized to distribute.

## V2.1 private web console

- Upgrade the **same standalone Apps Script project**, not a second installation. Set MODE=OFF first, back up the workbook and configuration, and copy src/Code.gs, src/Manager.gs and src/Manager.html (HTML file named Manager). Keep the existing manifest and trigger configuration.
- Set WEB_ADMIN_EMAIL privately to the approved sender/installer account; that account must also be in APPROVER_EMAILS.
- Deploy as web app executing as yourself, with access **Only myself**. Never expose this console publicly. Verify active and effective account identity; if identity is unavailable, access fails closed.
- Dashboard loads summary only. Recipients, templates and history load 25 rows at a time. Recipients loads template keys only, with a 500-template cap; template bodies are retrieved by exact key for sending.
- Dropdown changes only the row's selected template. Checkbox approval requires an explicit confirmation on the web. Script writes do not fire the edit trigger; both approval routes call the same locked engine. A stale row snapshot, changed mode, existing reservation or sent timestamp blocks web approval. Refresh to see sheet edits; no background polling.
- Test both routes in DRY_RUN, then TEST with a controlled mailbox before enabling LIVE. Never install both old and new projects against the same workbook. Review SENDING/REVIEW_REQUIRED manually; never clear them automatically.
- The lock serializes script requests, not direct human edits or sorting in Google Sheets. Keep editing restricted to trusted staff and do not reorder or alter source rows during approvals. Deduplication remains per row within this installation, not across separate rows/campaigns.
- The signature editor is preview-only; HTML signatures, multi-workbook sending and bulk approval are not implemented.
- V2.1 validation: existing 16 pure helper checks and 10 simulated integration checks (mock Sheets, Session, Lock and MailApp) passed; client JavaScript parsed. No real email, Apps Script deployment or live spreadsheet was tested.
