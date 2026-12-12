# Discord Email Manager V3

Single Discord invitation email, Google Sheets + Apps Script + MailApp. No external hosting, polling, AI API, campaigns or template dropdown. Private administrator web app.

## Upgrade safely

1. Back up the spreadsheet and original script/configuration. Use the **same standalone Apps Script project**; never run multiple installations against the same workbook. Set the old MODE=OFF and disable/archive old web app deployments before replacing source.
2. Replace Code.gs, Manager.gs and the HTML file named Manager with the files in src/. Keep the manifest in src/appsscript.json. Remove superseded code from the project only; do not delete spreadsheet columns or old logs.
3. Set WEB_ADMIN_EMAIL in private Script Properties to the sender/installer's Google email. Optionally retain the existing APPROVER_EMAILS (comma-separated). Deploy as web app executing as yourself, access Only myself. Authorize Google permissions. Missing active identity fails closed.
4. Open Google Sheets in the private console, paste a sheet URL, choose a tab, confirm detected name/email columns. Choose automatic (default) or existing empty manual columns. Confirm connection. A connection starts OFF.
5. Save the real Discord email, link and plain-text signature in Email Editor (no customer data hardcoded in public code). Variables: {{name}}, {{email}}. Save while OFF.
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
