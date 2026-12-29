# Community Modular V9 — isolated candidate

Based on feature/email-only-v424. Do not deploy. This directory is deliberately outside src/ and has no production entry point. Existing Gmail source, UI, manifest, triggers and delivery history are unchanged. The approved offline V9 design is the UI target, not a connected web app yet.

## Current implementation
Pure Discord planning, strict month/tab and title parsing, Bangkok dates, four room aliases, default 24h single-choice polls, payload construction, explicit mentions only, prepare at T-2 min, dispatch at/after due, five-minute late window, conservative response classification. Day-of-week restrictions removed. The pure core takes caller-supplied records and receipt states; it does not persist them or call APIs. Duplicate keys are reviewed; the final stable identity and reschedule reconciliation must be implemented before real sending.

## Run checks
`npm test` (existing Email regression)
`node community-v9/discord-core.test.cjs` (isolated candidate)

## Integration gates
1. Inspect V4.24 live RPC contracts and V9 UI; preserve actual Gmail engine, explicit manual send, mapping and receipts. No demo-success paths. Keep one Dashboard; Email settings connection + per-tab manual enable; Discord settings source, bot, automation, poll.
2. Add private owner-only configuration and real Sheets smart-chip reader (X/Y/Z), fetch only active monthly tab; persist opt-outs independently of refresh, resolve stable post identity including rescheduling, reject bad rows without blocking others.
3. Add REST adapter, guild/channel validation and permission checks, real image validation, durable per-message/poll receipts, uncertain delivery review and safe retry for confirmed rejection. Never log tokens or publish private content. Add narrowly required manifest scopes and authorize only during controlled rollout.
4. Add dynamic scheduling with no idle minute polling, on-change replan and recovery, targeted trigger management; verify no collision with email triggers. Avoid sleeping to target time. Re-read current authorization and content before dispatch. Poll expiry managed by Discord.
5. Test in isolated Discord server and controlled Sheets data. Verify existing Email regression, actual Gmail delivery with controlled recipients, real Discord delivery, cancellation, month rollover, partial failures and API/runtime metrics. Disable legacy scheduler before cutover. Never deploy concurrently to live recipients or guild.

## Bot settings candidate
`DiscordSettings.gs` and `DiscordBotSettings.html` are isolated server and HtmlService form candidates. `discord-settings.test.cjs` mocks property storage, authorization and Discord. Status reads use no Discord calls. Connect validates the Bot and lists guilds before persisting; credential rotation and room changes disable posting. Disconnect clears credential keys; no API requests. Actual channel send/view/attachment/poll permissions still require verification; a listed text channel is not proof of permission. The guild list is limited to the first 200 results. Before moving files into src, preserve MYSELF deployment access, add script.external_request to manifest, and inspect all existing backup/migration/debug/property export RPCs to exclude DISCORD_BOT_TOKEN and prevent accidental exposure. Script Properties are readable by script editors; limit editor access. Do not use the existing V9 offline form to enter real credentials. No scheduler, live verification, integration or deployment yet.

## Calendar reader candidate
`DiscordCalendar.gs` reads month metadata and only X:Z of the selected Bangkok month using Advanced Sheets v4 (must be enabled at integration). Supports richLinkProperties smart chips, hyperlinks, plain URLs and rich-text links; retrieves actual Docs file titles, not body or image blobs. Validates rows independently. Stable post identity is workbook ID + Doc ID, preserving opt-outs across date/row moves. Assumes one unique Doc per post across the workbook; intentional reposts require a new Doc or an explicit future occurrence identity. Duplicate Docs in the active tab are rejected. Checkbox updates are owner-only, validate key shape and workbook, and use Script Properties without rereading the calendar; durable sent-state checks and opt-out retention/cleanup are required before enabling posting. No live Sheets calls verified; fixture tests only. Refresh still performs per-unique-Doc metadata calls, which need bounded caching/invalidation before scheduler integration. No manifest changes or live trigger.
