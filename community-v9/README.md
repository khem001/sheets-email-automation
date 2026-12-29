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
