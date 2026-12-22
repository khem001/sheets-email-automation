# V4.19 — email-only immediate dispatch

Scope: email only. Discord posting, bot credentials, scheduled Discord posts and polls are excluded. Existing email template, attached files, recipient sheet mappings, permission checks, durable delivery receipts and manual approval remain unchanged. An approved queue may be started immediately by the installed Sheet edit handler or a single Web App request; the scheduled trigger remains a fallback, with no idle polling. Never automatically replay a claimed delivery. Offline tests do not establish live Gmail latency or deployment success.

# V4.16 — display performance only

Based on V4.15. No changes to Code.gs, PrivateMail.gs, SheetsSetup.gs, manifest, sending state machine, queue, status labels, row write operations or triggers. The display snapshot uses the private owner's ephemeral CacheService, revision hints from Drive modification times and registered configuration/audits, a fixed 45-second TTL, and bounded compressed ASCII chunks. Cache loss or inaccessible metadata falls back to a live read. Formula recalculation or API writes may not immediately update Drive modification time; use Refresh for a live read. The sender never trusts cached UI state. Explicit Refresh and post-mutation display refresh invalidate the cache generation. Batch reads preserve checkbox booleans. Browser navigation is no longer blocked by the write-action guard; mutually conflicting writes/confirmation dialogs remain serialized. After an acknowledged mutation the UI starts a separate quiet refresh rather than waiting for it to finish. Settings shares workbook/trigger reads within a request. The full editor preview stays in browser memory and can be reused when the template configuration and Drive modification timestamp match; after 45 seconds or on forced refresh its contents are revalidated. Dependent settings/template writes wait for their invalidated view to refresh, while navigation and independent reads remain available. No new persistent storage, scopes, polling or triggers.

Run npm test in Codespaces before clasp push. Record baseline and candidate timings for Dashboard, pagination, search, Settings, and saving; test formula/API edits, explicit Refresh, cache expiry, navigation during a write, and existing controlled two-message delivery with production tabs OFF. Never deploy simultaneous sender versions. Retain existing Script ID and private deployment. This branch is not a live deployment.

# V4.11 — two-message manual Discord sequence

Both Web App and Sheets use one shared locked send engine and the same two system columns. Existing tabs read OFF on upgrade. Pause old tabs and deployments before pushing. Use the existing Script ID and private deployment; authorize Gmail advanced service (gmail.send + gmail.metadata) in addition to existing scopes. Enable Gmail API in the linked standard Cloud project if necessary. Reauthorize and restore the existing single edit trigger if needed. Do not run obsolete deployed versions concurrently.

Import the approved private portable JSON while all tabs are paused. Version 1 remains compatible; optional `followup: {body, htmlBody}` adds a real Gmail reply, with no separate attachments. First-message files remain in `assets`. No company content or customer data in Git. Legacy single-message templates remain compatible and visibly marked; import the new pair separately.

The Gmail API accepts the first email, saves its ID/thread in the protected status cell note, reads the RFC Message-ID, then sends a reply with threadId, References and In-Reply-To. FIRST_SENT means first accepted, second not attempted: manually resume only the second using the same recipient, sender, row and template hash. FOLLOWUP_SENDING/FOLLOWUP_REVIEW/REVIEW_REQUIRED mean uncertain results: review Gmail, never retry automatically. Do not edit or sort rows/status notes during delivery. SENT means accepted by provider, not guaranteed inbox delivery. Historical SENT remains blocked; no retroactive followup. Gmail consumer aliases normalized for deduplication; custom domains untouched. No added trigger or polling. MailApp quota display is not an independent Gmail API quota guarantee.

Run npm test before npm run setup. Update the existing deployment and reauthorize. Test disposable recipients with both files, real same-thread reply, cross-channel/cross-tab alias duplicates, OFF and eligibility, and partial/uncertain states. Mocks cannot prove real Gmail delivery.

---

# V4.9.2 — SBR Email Automation

The current UI replaces the older Manager.html completely using the approved V4.9.1 offline design (CSS, layout, embedded SVGs). No Discord service card, simulated customer dataset, automatic modal opening, or duplicate Google Sheets navigation. The actual Web App uses google.script.run only. Dashboard aggregates registered sheets from live rows, with three charts and current quota (no assumed quota ceiling). Sent daily counts use known SENT timestamps; undated historical sends are noted separately. Pending means not yet sent, never "must send". Recipient table shows mapped customer status, package, and follow-up notes. Status restrictions are optional; a blank allow-list means manual selection without a status gate. Existing restrictions are preserved until explicitly cleared. Sender verification, row snapshot, explicit confirmation, single trigger, cross-tab duplicate detection, and uncertain-delivery review remain. Older configurations read OFF on upgrade.

Before upgrading: pause all tabs in old deployment, archive obsolete deployments, back up source and private config. Use existing .clasp.json and authorized account. In Codespaces: git fetch origin; git switch feature/ui-v492; git pull --ff-only; npm test; npm run setup. Update the existing private Apps Script deployment (execute as me, only myself) to a new version, then open in Brave. No sheet edits happen from git push. In Settings reconnect/select each desired tab using real headers, preserve existing system columns, and confirm sender. Use a controlled test recipient before enabling actual tabs. No automatic sending from setup. Historical property keys and old recognized headers remain for migration only. No actual Google Workspace delivery verification is represented by mock test results.


---

# V4.8 Unified — private Web App and Sheets

Use the same authorized sender account, same existing Apps Script ID, GitHub repository and workbook. No new project, login, polling or database. Restore full Web App. One send engine, one installable edit trigger, single-row explicit approval from either UI or Sheets. Both enforce exact allowed customer status, sender identity and cross-tab duplicate checks. Older configurations read OFF until reviewed. Existing columns and historical status/timestamps are retained. New checkbox header: ส่งอีเมลอัตโนมัติ. Existing recognized header is reused without rename. 

**Upgrade:** Pause all existing tabs and archive obsolete deployments other than the intended private deployment before pushing. Back up current source and private configuration. In Codespaces use this branch with existing ignored .clasp.json and clasp authorization under the approved account. Run npm test, then npm run setup (runs tests and clasp push). This updates HEAD only; in Apps Script edit the intended deployment to a new version with Execute as me / Only myself; retain URL. Test /dev or ?health=1; verify Brave has only the authorized account. No external or domain-wide deployment. Old immutable deployments may still be active unless explicitly archived.

In Google Sheets page choose a tab, map customer status and enter exact allowed statuses one per line. Existing mapping and history are reused; reconnect starts OFF. Optional setupSystem uses SBR_SETUP_V48 JSON in private Script Properties (same schema as previous, also reads V47 config); no private input embedded in source. Do not upload credentials or company template in code. In Email Editor retain existing approved template or import private portable JSON from device; verify original. Settings shows execution account, confirm sender explicitly, readiness, quota, per-tab OFF/ON. Choose only disposable controlled test tab first. Test one address through Sheets and a different controlled address through Web App, rejection of wrong status, and duplicates across channels. Pause afterward; enable actual tabs only following real QA. Do not sort or edit recipient identity during sending. Do not run old deployments or other sender triggers concurrently. Google may withhold sheet editor identity; such edits fail closed. No real mail sent or deployment changed by repository update.

Prior instructions below are historical; V4.8 supersedes V4.7's Sheets-only and local source-payload setup instructions.

---

# V4.7 — Sheets-only manual approval

Upgrade the same standalone Apps Script project and existing workbook. No new Web App deployment, login, polling, additional database or separate timestamp column. Archive old Web App deployments manually before using V4.7; old immutable deployments are not revoked by a source push. Back up the sheet and private settings first. This source update pauses previous tab versions; do not enable customer tabs before controlled QA.

In Codespaces retain the existing private .clasp.json (rootDir src). With clasp already authorized, create private/setup.json locally (never commit), for example:

```json
{"spreadsheetId":"YOUR_EXISTING_WORKBOOK_ID","tabs":[{"sheet":"EXACT_TAB_NAME","nameCol":2,"emailCol":4,"eligibilityCol":10,"allowedStatuses":["EXACT_ALLOWED_STATUS"]}]}
```

The sample column numbers and status are illustrative, not verified mappings. Use actual sheet headers and exact allowed status values. Existing registered optional mappings are retained unless explicitly replaced. To retain the existing template, do not add a template file. For a new template, put the original approved portable JSON in private/template.json. Never put real customer details or email content in Git. Run npm run setup, then open the existing Apps Script editor and run setupSystem and authorize if requested. Alternatively set SBR_SETUP_V47 in Script Properties to the same JSON config. The setup creates/reuses one checkbox and one status/timestamp column per tab, preserves existing history and existing old header, uses one installable edit trigger per workbook, validates explicit allowed status, and leaves all tabs OFF. It does not send mail. Existing old header ส่งอีเมล Discord is recognized; newly created columns use ส่งอีเมลอัตโนมัติ. No automatic column rename.

After setup, run npm run cleanup if you supplied local files: this removes the private helper from current Apps Script source; it does not erase historical versions or local private input files. Restrict script-editor access. Run verifySheetSetup and verify exact template separately. Set SBR_ENABLE_TAB_V47 to a reviewed disposable test tab name, then run enableSheetSending. Only click an individual checkbox containing an address you control and the explicitly allowed status. Verify real receipt, status/time, actor identity, wrong-status rejection and duplicate protection. Run pauseSheetSending after QA; enable a reviewed production tab only when ready. No automatic redirection of recipients, no sending on setup. Re-running setup pauses all tabs again. Existing checked rows are not replayed. The Google event actor may be unavailable; in that case sending fails closed. Retain status history and avoid concurrent sorting or row edits. Do not operate old deployments.

Historical notes below refer to the old Web App workflow; they are superseded by these instructions.

---

# V4.5 — Simplified private deployment and isolated page test

This version removes the redundant WEB_ADMIN_EMAIL and ActiveUser identity checks. The manifest explicitly configures MYSELF / USER_DEPLOYING. The web app MUST be deployed as Me and Only myself; never deploy to domain, anyone or anonymous. Archive any obsolete broadly accessible deployments. The backend uses the effective Google account for approval attribution and fails if it is unavailable; sheet trigger actor verification and per-tab approver lists remain. The normal doGet has no identity check or spreadsheet/file reads. Append ?health=1 to the private /dev URL to test a minimal HTML response without loading the app. It exposes no customer information and sends nothing. If both normal and health pages fail, inspect project/deployment authorization or Google HTML delivery; source changes cannot prove a fix. Existing tabs pause on upgrade again. No Drive scope, no new trigger, no automatic send. Preserve the same Script ID, mappings and history.

Run the existing tests plus node tests/private-web-v45.cjs. Check actual private deployment settings before opening or enabling any tab. No real Workspace deployment or mail delivery is performed by this source update.

---

# V4.4 — Local portable email template, no Drive access

Upgrade the same private Apps Script project, not a new installation. All existing tabs without the V4.4 configuration marker are treated OFF; reconnect or explicitly enable only after verifying settings and template. No automatic send, polling, new trigger or new spreadsheet. Existing delivery evidence is retained. The duplicate filename is fixed: ManagerBackend.gs and Manager.html. The editor's doGet returns Manager.html; it is not a diagnostic stub.

Manifest removes drive.readonly. Admin identity guard stays in place. Keep WEB_ADMIN_EMAIL set to the authorized Workspace account; execute as Me, Only myself. Test /dev first, then update the existing deployment to a new version. Removal of the Drive scope is a troubleshooting step, not proof that the Workspace URL issue is fixed.

In Email Editor, choose a portable UTF-8 JSON file from your device, import and inspect the preview before enabling sending. No Drive ID lookup. Never commit actual company content or credentials. Format:
```json
{"version":1,"subject":"Discord invitation","body":"Hello customer","htmlBody":"<p>Hello customer</p>","assets":[]}
```
Each optional asset: kind attachment or inline, name, mimeType, dataBase64 (actual original bytes as base64); inline also requires cid and corresponding cid: reference in HTML. Optional sha256 is verified. Old Drive-ID JSON must be converted locally by embedding original bytes; it will not silently send. Max 120 KiB UTF-8 JSON total including base64, up to 20 assets. Large templates require a different storage design; do not shrink or alter company assets without approval. Private Script Properties hold versioned chunks with an integrity hash; only approved script editors should have access. A single file is stored and reused for both manual send channels. Legacy Drive reference blocks sending until import or explicit switch to plain text. All tabs OFF required to edit. No old recipient data or merge variables. Verify actual email fidelity in a controlled mailbox.

Run node tests/manual-sending-v42.cjs, node tests/selftest.cjs and node tests/local-mail-v44.cjs. These are isolated tests, not actual Workspace delivery tests. Do not enable customer tabs until real QA. Only push src (clasp rootDir). If a local rename was staged in Codespaces, back up/stash it before pulling this commit; do not reapply the superseded rename.

---

## V4.3 — Fixed generic email

Use the same approved private email content for every manually selected recipient. Recipient name remains visible for identification in the recipient list, but neither name nor email address is merged into the message; only the actual recipient address is used for delivery. Blank names do not block delivery to a valid selected address. Remove any old merge placeholders and recipient-specific text from both plain and HTML templates while all tabs are OFF; templates containing legacy placeholders are rejected. Re-approve the private JSON and verify the exact preview. Keep the actual company template and assets in restricted Drive, never in this public repository. No actual email is sent by updating the repository.

# V4.2 — Manual Sending (OFF / ON)

Only two per-tab modes: OFF blocks all sends; ON permits a single explicit user checkbox approval in Sheets or confirmed Web App approval. The recipient is always the actual selected row's email, without redirection or a test subject prefix. Enabling ON does not send, scan or replay existing checked rows. All tabs with legacy mode values (LIVE, TEST, DRY_RUN or unknown) read as OFF on upgrade; reconnect or explicitly enable ON after reviewing. Old test mailbox configuration is ignored and removed from the tab configuration on save. Historical TEST_SENT and DRY_RUN_OK statuses remain readable and retryable on a fresh approval; SENT/SENDING/REVIEW_REQUIRED remain protected.

Both channels share one send engine and ScriptLock, one installable edit trigger per workbook, and the existing two columns. No polling, batch send, automatic retry, extra hosting, or additional database. Cross-tab exact email duplicate protection includes OFF tabs. Stale checkboxes may only be manually cleared in OFF, without erasing history. Do not edit or sort recipient identities during sending or operate multiple deployments. Uncertain mail requires mailbox reconciliation, never automatic retry.

Upgrade the same private Apps Script deployment with every tab OFF. Configure the private HTML template and inspect its preview. For real QA use a separate disposable tab in the same workbook, with synthetic names and email addresses you control; keep customer tabs OFF. Enable only the disposable tab, approve one row in Sheets and a different controlled address/alias in Web App (the duplicate guard intentionally blocks a repeated recipient). Check actual email, attachment, signature and status. No recipient override exists. Turn OFF again until ready. Do not deploy or send to customers before QA.

Run `node tests/manual-sending-v42.cjs` and `node tests/selftest.cjs`. Mock results do not prove Workspace runtime delivery. No actual email is sent by these tests.

The following historical notes retain the private template schema and prior setup details. Any references to former DRY_RUN, TEST and LIVE modes or test email configuration are obsolete; use the V4.2 instructions above.

---

# Private HTML template integration (V4 candidate)

This branch extends the V3.7 production source; it is NOT a recovery of the V3.9 offline UI. Do not deploy until a disposable spreadsheet and authorized mailbox pass QA. No real mail was sent during development.

Keep the private JSON and assets in restricted company Drive, accessible only to the approved sender. Never commit them. Remove all former recipient information from the source message. Use a fixed generic greeting with no recipient-specific variables. Create a UTF-8 JSON file with this schema:

```json
{
  "version": 1,
  "subject": "Discord invitation",
  "body": "Hello customer",
  "htmlBody": "<p>Hello customer</p>",
  "assets": []
}
```

Each asset is {"kind":"attachment" or "inline", "name":"filename.ext", "fileId":"private Drive file ID", "sha256":"64-character lowercase SHA-256 of original binary", "cid":"image1" (inline only)}. HTML references inline assets using src="cid:image1". Use exported original MIME files and their byte hashes, not a screenshot. JSON limit 512 KiB; total assets 18 MiB; max 30 assets. Original JSON schema from the offline template is not yet verified and may need conversion. HTML preview blocks remote resources; inline preview capped at 1 MiB, actual send uses the verified blobs. Exact appearance varies by email client. Review external URLs/tracking and confidential attachment content before approving.

Deploy the same private Apps Script project with src/PrivateMail.gs, Code.gs, Manager.gs, Manager.html and appsscript.json; authorize the added Drive read-only scope. Keep all tabs OFF first. In Email Editor select Edit and connect the restricted JSON. The JSON SHA-256 is pinned; each asset is verified against its declared SHA-256 on every composition. Changed, inaccessible, or invalid content fails closed, no silent fallback. Plain text template remains available only via explicit switch. Review the saved preview. Reuse existing 07/08 mapping, two columns and one trigger. DRY_RUN verifies composition without sending; TEST only to approved controlled mailbox; LIVE only after administrator verification. Click individual recipient checkboxes, never automatically send to all rows. No data changes on deployment alone; check actual behavior before enabling LIVE. Existing triggers may need reauthorization after adding scopes.

# SBR Discord Email Manager — V3.7 email-focused source update

The editable follow-up field introduced in V3.5 has been removed from the production recipient table, mapping UI and backend. The follow-up page reader and save RPC no longer exist. Existing spreadsheet data and column J remain untouched; legacy follow-up mapping properties are ignored and omitted from new configurations. The mail engine, per-tab configuration, duplicate protection and pagination are unchanged. Optional read-only recipient details remain available when mapped. No deployment or real Sheets edits were performed. V3.6 dashboard graphs and unified Settings, and V3.6.1 full-width sidebar toggle, currently belong to the offline preview and have not yet been ported to this production branch. Deploy only after integrating and testing the desired production UI.

---

# SBR Discord Email Manager V3.5 — editable follow-up

Adds SBR wordmark from InternFlow, an explicitly mapped editable follow-up text column and a per-row save/cancel UI. Verified source headers: 07 Call List and 08 All Skill Pass both use column J for ผลการติดตาม, B for name, D for email and F for package. Reconnect each registered tab and confirm mapping; do not hardcode workbook IDs. No new system columns or triggers. Follow-up reads are restricted to the current page; writes use literal text, verify row identity/header/previous value, and reject formulas, validation, merged or uneditable cells. Drafts stay in page memory only; no automatic send or save. ScriptLock serializes app writes but does not make concurrent manual Sheets edits atomic. Rich-text runs in a saved follow-up cell are replaced by plain text; cell formatting is retained. No actual sheet changes or real deployment in this revision. Offline preview uses synthetic data; browser interaction and mock write guard tests passed.

---

# Discord Email Manager V3.4 — scoped reads and persistent pagination

**Current behavior overrides older fixed-cap and pagination notes below.**

- Removed the application-defined maximum of 12 tabs, 20,000 rows per tab and 40,000 rows total. One registered Google Sheets workbook and one installable edit trigger remain. Google quotas, Script Properties capacity and runtime still apply.
- Normal single-tab list/search reads only the selected tab's mapped columns in batches of 2,000. All-tab views and Dashboard necessarily aggregate registered tabs. The explicit duplicate/review filters additionally scan only email/status/legacy evidence from other registered tabs. Ordinary selected-tab duplicate indicators are scoped to that tab and labeled accordingly.
- Every LIVE send still checks all registered tabs, including paused tabs, under ScriptLock. Uses Sheets TextFinder literal case-insensitive candidate lookup in the email column and verifies normalized full email equality before reading matching rows' status and legacy timestamp. No full-column array download for the live duplicate gate. Lookup failure stops sending; no cached results authorize sending.
- Read loops check a 240-second budget and reject incomplete results. This is a cooperative time guard, not a guarantee that a single Google service call cannot exceed its own runtime. Exact totals/search/sort still scan selected mapped columns; very large selections may time out or hit memory/service limits. No new background job, polling, cache or database.
- Recipients remembers offset when leaving for Settings, Sheets, Editor or Dashboard and returning; current search/package filters remain in the running page. Last unfiltered-by-text/package offset, tab, status, sort and page size persist locally, without storing names, emails, search strings or package values. Changing filters or page size resets page one. A shrinking result set clamps to the last available page.
- Numbered page buttons show first/last and nearby pages, with an explicit jump-to-page field. Still supports 25/50/100/200 per page. Refreshing re-reads source data, not stale cached customer data.
- Mock verification: 15 backend assertions (scoped reads, cross-tab audits, exact duplicate gate, >20,000 rows, deadline and clamping); six pager model assertions; client JS syntax and static ID checks. Browser/real Sheets TextFinder performance, live mail, and deployment remain untested.

---

# Discord Email Manager V3.3 — multi-tab

**Current instructions (supersede older single-tab sections below).** One workbook, up to 12 saved tabs (e.g. 07 and 08), one installable edit trigger for that workbook. Add each tab via Google Sheets → inspect workbook → choose tab → confirm mapping → save. Reuse existing system columns. Each tab starts OFF; reconnecting one pauses that tab, not other tabs unless trigger replacement is necessary. Configure each tab's mode independently in Settings; Dashboard stop pauses all. Editing the shared email requires all tabs OFF. Disconnect pauses all and removes this project's trigger, but retains mappings and sheet data. Reconnect to restore the trigger; do not connect a second workbook to this installation.

- V3.2 migration: previously configured tab remains visible but OFF until reconnected. Original properties and sheet history retained.
- Per-tab mapping stored in Script Properties; optional package, note, nickname, phone, purchase date read from source columns. Notes and detail-only fields are fetched only on opening detail, including attached Google Sheets cell note in the mapped note column. No editing notes from the web, no notes in emails, no duplicated customer database. No separate system spreadsheet created.
- Recipients can show all registered tabs or a selected tab, with search and filters. Tab ID plus row identify the record; 25/50/100/200 per page (default 100). Device-local preferences store tab ID, page size, status and sort only; no customer names, emails, search query, or package values stored locally.
- Duplicate warnings include paused registered tabs. Before each LIVE send (web or sheet), ScriptLock-protected guard checks current matching email statuses across those tabs and blocks prior SENT, SENDING, REVIEW_REQUIRED, legacy timestamp or unknown non-retryable status. Pending duplicates can receive only the first live send while historical evidence stays intact. This is NOT a permanent delivery ledger: removed/moved/overwritten history, unregistered tabs, other scripts or concurrent human edits are outside the guarantee. A dedicated durable private ledger is a separate future option.
- Limit 20,000 physical data rows per tab, 40,000 across saved tabs for scan/search; dashboard and search scan relevant mapped columns on the server. Notes are not scanned. No polling, no new trigger per tab, no separate database. Source/header or duplicate-check errors block live sends rather than bypass checks. Use trusted sheet editors and preserve status history.
- Mock integration: 22 assertions passed including 07/08 setup, one trigger, independent mode, tab and package filter, details + attached notes, duplicate delivery prevention, edit routing, pause/disconnect. JavaScript syntax checked. No real Sheets, Apps Script deployment, email or browser tests in this revision.

---

## Earlier release notes (historical)


Single Discord invitation email, Google Sheets + Apps Script + MailApp. No external hosting, polling, AI API, campaigns or template dropdown. Private administrator web app.

## Upgrade safely

1. Back up the spreadsheet and original script/configuration. Use the **same standalone Apps Script project**; never run multiple installations against the same workbook. Set the old MODE=OFF and disable/archive old web app deployments before replacing source.
2. Replace Code.gs, Manager.gs and the HTML file named Manager with the files in src/. Keep the manifest in src/appsscript.json. Remove superseded code from the project only; do not delete spreadsheet columns or old logs.
3. Set WEB_ADMIN_EMAIL in private Script Properties to the sender/installer's Google email. Optionally retain the existing APPROVER_EMAILS (comma-separated). Deploy as web app executing as yourself, access Only myself. Authorize Google permissions. Missing active identity fails closed.
4. Open Google Sheets in the private console, paste a sheet URL, choose a tab, confirm detected name/email columns. Choose automatic (default) or existing empty manual columns. Confirm connection. A connection starts OFF.
5. Save the real Discord email, link and plain-text signature in Email Editor (no customer data hardcoded in public code). No recipient variables. Save while OFF.
6. Test both web and sheet approvals in DRY_RUN; then TEST to a controlled mailbox. Confirm identity, checkboxes, statuses, and that repeated approval of a SENT row is blocked. Only then enable LIVE intentionally. No real delivery verified by this repository.
7. Disconnect stops this project's matching edit trigger and retains existing data and remembered column mapping. On reconnection mode starts OFF again.

## Sheet behavior

- Automatic adds only two headers after the last used column: ส่งอีเมล Discord and สถานะการส่ง. Existing pair is reused; partial/duplicate/conflicting layouts are rejected. Manual mode uses existing columns, initially empty below headers, or the recognized/remembered pair. Does not overwrite user data.
- Legacy V1/V2 sheets with Email Template / Approve Send / Email Status / Sent At reuse approval and status columns. Legacy Sent At remains checked by the guard. Old template, timestamp and logs are kept, not deleted. Legacy status values that are ambiguous block sending. Review old history before connecting; do not rename/remove old columns while upgrading.
- Status holds machine-readable code and Bangkok timestamp in one cell. SENT means MailApp accepted the send, not guaranteed inbox delivery. SENDING and REVIEW_REQUIRED require manual review, never automatically retry. Unknown nonempty status also blocks sending.
- One active source tab at a time; one matching edit trigger for the active workbook. Reconnecting the same workbook reuses its trigger, changing workbook removes this project's obsolete matching triggers. Other projects' triggers are not visible or managed.
- Trigger ignores unrelated edits before reading customer rows or invoking MailApp. Web approval calls the same locked engine directly. Refresh web to see external edits; no realtime polling. Checkbox selection from the web has a confirmation.
- Checkbox validation is applied across the current sheet grid, not by per-row triggers. When grid capacity grows beyond the configured range, reconnect to extend validation/protection. Manual columns require trusted administrator selection.
- Dashboard reads only summary, sheet inspection reads tab names then headers of selected tab, Recipients reads 25 rows and only required columns. No full customer-list loading.
- ScriptLock protects requests in this project; it cannot lock human edits, sorts, copies, or row moves. Restrict sheet editors to trusted staff, don't reorder/edit rows during sending, and never manually clear statuses. Repeated sends across different rows, copies, other projects or modified status cells are not covered.
- Status range and approval ranges are protected. Google may withhold edit actor identity; test on the actual sender/editor accounts. Sheet owners may bypass protections. Mode OFF pauses sends, not mail already accepted by MailApp. No automatic retries.
- Logs are status timestamps in the private sheet plus Apps Script execution log event ID, row and outcome; old log tabs retained. No new log tab or extra system columns for a fresh connection.
- One plain-text message and signature; HTML/image/signature fidelity, bulk sends and multi-workbook simultaneous activation are not implemented. No new email is sent until explicit approval and a valid mode.
- Validation in this revision: client JS syntax check, nine pure helper checks and simulated integration assertions for auto-append, reconnection, manual reuse, legacy detection, dry-run, test, duplicate protection and disconnect. No real Google runtime/deployment or mail tested.

MIT. Never commit real customer data, IDs, private email text or credentials.

## V3.1 visual refresh

- Design reference: [SBR InternFlow AdminV1043.html](https://github.com/khem001/sbr-internflow/blob/feature/v1043-v3-ui-live-sync-20261115/AdminV1043.html) and [modal refactor](https://github.com/khem001/sbr-internflow/blob/feature/v1043-v3-ui-live-sync-20261115/rebuild-v3/V3_MODAL_REFACTOR_TH.md). Reuse design tokens and native dialog patterns, not InternFlow's business logic.
- Embedded SVG assets from theSVG: [Gmail 2026](https://github.com/glincker/thesvg/blob/main/public/icons/gmail-2026/default.svg), [Sheets 2026](https://github.com/glincker/thesvg/blob/main/public/icons/google-sheets-2026/default.svg), [Apps Script](https://github.com/glincker/thesvg/blob/main/public/icons/google-apps-script/default.svg) (existing logo, no 2026 redesign verified), [Discord](https://github.com/glincker/thesvg/blob/main/public/icons/discord/default.svg). Brand trademarks remain their respective owners'. SVG IDs are namespaced; no external runtime CDN. Discord is a link destination, not a bot integration.
- Four native dialogs, collapsible sidebar, service cards, status badges, table retained while loading. No backend or trigger change. Static HTML/JS checks only; browser and authenticated Apps Script QA pending.

## V3.2 — recipient search and filters

- Existing connected source remains valid. To enable package filtering, reconnect the same tab and select the optional package column; connection returns to OFF. Existing two system columns and matching trigger are reused. Package data is read-only. No new system columns or triggers.
- Search name/email case-insensitively; combine exact package and status filters, 25/50 rows per page, sort by name or most recent V3 SENT timestamp. Packages in one cell may be separated by newline or semicolon; other delimiters are treated literally. Up to 500 distinct options, each at most 500 characters. Duplicate email flags (case-insensitive, trimmed) are warnings within the active tab, not cross-row send blocks; malformed recipients are disabled. Blank customer rows are excluded.
- Dashboard totals categorize records into sent, pending and review, with drill-down. No package reads for dashboard. Duplicate/invalid filters are separate. Review includes invalid data, unresolved/failed statuses or checked-but-unsent rows.
- Search uses 350 ms debounce, stale-response rejection, first-load skeleton, and partial row refresh after ordinary approvals. Status-filtered/recent-sorted views re-query after approval to preserve ordering and counts. The browser receives only one page plus bounded package options. Server scans mapped columns in chunks of 2,000 up to 20,000 rows per active tab; it does not fetch all spreadsheet columns or store customer records in persistent cache. Large tabs must be split/archive before using recipient search. No polling. Real-world speed depends on sheet size.
- One active tab, no simultaneous multi-tab sends, no bulk send, no extra phone/date data collection. The send engine and its existing per-row deduplication are unchanged. Web approval additionally verifies the mapped package before sending.
- Validation: 18 isolated mock assertions passed for filtering, counts, dedup warning, invalid recipients, ordering, bounds and optional mapping; client JavaScript parsed and IDs checked. Real Apps Script, browser interaction and live email not tested for this revision.
