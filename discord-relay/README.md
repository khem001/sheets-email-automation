# SBR Discord Relay (QA candidate)

Discord API error 40333 means Cloudflare blocked the request. Discord API maintainers recommend supported Workers or a controlled IP rather than direct Google Apps Script requests. This candidate keeps Apps Script, Email, Sheets, Scheduler and durable delivery receipts unchanged. All four Discord network call sites use the same authenticated transport, with no direct fallback.

## Owner-only setup (no secrets in GitHub)

1. Create a **separate** Cloudflare Worker named `sbr-discord-relay` using a Workers free account if available. Replace the starter Worker code with `worker.mjs` and deploy. Do not change an existing SBR Hub Worker.
2. Generate a random 64-character lowercase hex secret locally (for example `openssl rand -hex 32` in Termux). Add a Worker **Secret** named `SBR_RELAY_KEY` with that value. Do not paste the key or Discord Bot Token in chat, GitHub, or Worker source. The Worker forwards the existing Bot Authorization from Apps Script only after checking the secret; it does not need a separate Bot Token binding.
3. In the existing Apps Script Project Settings → Script Properties add `DISCORD_RELAY_URL` = your exact HTTPS workers.dev origin (no trailing slash), and `DISCORD_RELAY_KEY` = the same secret. Do not delete existing properties. Deploy the updated QA package to the existing private deployment. Keep posting OFF.
4. In Discord Settings, load Server / rooms using the existing saved Bot Token, select the test server and four rooms. Check effective permissions. Use separate QA workbook/receipts, then test text, image, reaction and poll before real posting. No production sends are authorized by this package.

The Worker is not a general proxy: only fixed Discord bot endpoints and required methods are allowed, only after authentication; no redirect following or automatic retries. It passes Discord statuses and rate headers unchanged and keeps uncertain sends subject to the original receipt checks. No cron or storage is added. The worker URL, secret and actual Discord API reachability have not been verified by CI; real testing is required. If Discord still rejects requests, stop and contact support rather than attempting to evade restrictions.
