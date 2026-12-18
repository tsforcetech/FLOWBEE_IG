# flowbee.io · Instagram DM Automation — Project Plan

**Goal:** a reliable, official-API Instagram automation product for flowbee.io: reply to comments, story replies, lives and DMs automatically; capture leads; manage content; and report on account health.
**Out of scope:** Store, Agents.
**Stack:** static ES-module frontend (Firebase Hosting / GitHub Pages demo), Firebase Functions v2 (Node 20), Firestore (locked rules), Firebase Auth (Google), Instagram API with Instagram Login, Stripe for billing.

Legend: ✅ done · 🔨 in progress · ⬜ planned · Effort in focused working days (1 developer).

## Phase overview

| # | Phase | Outcome | Effort | Status |
|---|-------|---------|--------|--------|
| P0 | Foundation | Repo, CI, demo mode, auth, DM engine, rules, design system | — | ✅ |
| P1 | Content & polish | Posts & Reels previews, new original UI, popups standard | — | ✅ |
| P2 | Go-live | Real Firebase project, Meta app, tokens, reliability | 5 | ⬜ |
| P3 | Comments manager | See / reply / hide comments, convert to leads | 6 | ⬜ |
| P4 | Inbox | Shared inbox, manual replies, bot hand-off | 8 | ⬜ |
| P5 | Leads v2 | Contact profiles, tags, notes, custom segments, export | 5 | ⬜ |
| P6 | Scheduler | Plan and auto-publish posts/reels with AutoDM attached | 8 | ⬜ |
| P7 | Audit report | Account and automation health report (PDF/share link) | 6 | ⬜ |
| P8 | Billing | Stripe plans, limits enforcement, invoices | 5 | ⬜ |
| P9 | Scale & Meta review | App Review, monitoring, load, support tooling | 6 | ⬜ |

Critical path: **P2 → P8 → P9** (can launch to paying users after P2+P8, other phases ship incrementally). P3–P7 depend only on P2.

---

## P0 · Foundation ✅
- [x] GitHub repo, Pages workflow with cache-busting, README
- [x] Firebase layout: hosting rewrites, Firestore rules + indexes, Functions
- [x] Instagram OAuth (signed state), long-lived token storage in server-only `secrets/`
- [x] Webhook with signature check, dedupe, matching, button-template payloads
- [x] Triggers: comment, story reply, IG Live comment, incoming DM
- [x] Demo mode (localStorage) so the UI runs without a backend
- [x] Unit tests (match, payload, route)

## P1 · Content & polish ✅
- [x] Original flowbee design system (warm light theme, hexagon motif, yellow accents) — top navigation, no dark sidebar
- [x] Home: stats, setup steps, recent activity, top automations
- [x] AutoDM: flow cards (trigger → DM), tabs per trigger, activity log
- [x] Posts & Reels: grid, reel/post filter, full preview, "Automate this reel"
- [x] Leads: segment cards, searchable contacts, CSV export
- [x] Settings page: profile, billing, payments, connected tools, integrations, notifications, security
- [x] Command palette (⌘K), styled dialogs/toasts only (`UI_STANDARDS.md`)
- [x] Playwright e2e (~45 checks) at desktop and mobile

## P2 · Go-live ⬜ (5 d)
**Needs from owner:** Firebase project ID, Meta app ID/secret, verify token, production domain.
- [ ] Create Firebase project; enable Auth (Google), Firestore, Hosting, Functions (Blaze)
- [ ] Fill `firebase-config.js`, `.firebaserc`; set secrets (`META_APP_SECRET`, `META_VERIFY_TOKEN`, `STATE_SECRET`)
- [ ] Meta app: Instagram Login product, redirect URI, webhook (`comments`, `live_comments`, `messages`)
- [ ] Deploy rules, indexes, functions, hosting; connect custom domain
- [ ] **Token refresh** scheduled function (60-day tokens, refresh at day 45, alert on failure)
- [ ] **Queue + retries** for sends (Cloud Tasks), rate limits (750/h per account), backoff
- [ ] Privacy policy, Terms, data-deletion callback, deauthorize callback
- [ ] Error alerts (failed DMs, expired token) via email
- **Exit:** a real test account comments a keyword and receives the DM within 5 s; token refresh verified; rules tests green.

## P3 · Comments manager ⬜ (6 d)
- [ ] Ingest all comments (webhook + backfill) into `comments/`
- [ ] Comments page: filter by post, status (new / replied / hidden), search
- [ ] Reply, hide/unhide, delete from the UI
- [ ] Spam keyword auto-hide rules
- [ ] "Send DM" quick action and "Add to leads"
- **Exit:** 1,000 comments render fast; reply/hide round-trips verified.

## P4 · Inbox ⬜ (8 d)
- [ ] Conversation list + thread view (real-time)
- [ ] Manual replies inside the 24 h window; window timer + "expired" state
- [ ] Bot hand-off: pause automations per conversation, resume
- [ ] Assign, tag, mark done, unread counts
- [ ] Quick replies / saved snippets
- **Exit:** a support person can run a full conversation without leaving the Inbox.

## P5 · Leads v2 ⬜ (5 d)
- [ ] Persistent `contacts/` (not derived from logs), profile drawer with timeline
- [ ] Tags, notes, custom fields
- [ ] Custom segments (rules builder) alongside the built-in dynamic ones
- [ ] Export CSV with filters; webhook / Google Sheets push
- **Exit:** every triggered user becomes one contact, deduped; segments update live.

## P6 · Scheduler ⬜ (8 d)
- [ ] Calendar (month/week) with drafts and scheduled posts
- [ ] Composer: image, carousel, reel upload (Storage), caption, first comment
- [ ] Publish via Content Publishing API with status polling and retry
- [ ] Attach an AutoDM to a scheduled post (armed on publish)
- [ ] Best-time suggestions from audit data
- **Exit:** a scheduled reel publishes on time and its automation is live.

## P7 · Audit report ⬜ (6 d)
- [ ] Account snapshot: followers, reach, engagement by content type
- [ ] Automation health: trigger → send funnel, failures by reason, response time
- [ ] Content insights: top reels/posts, keyword performance
- [ ] Recommendations (rule-based first) and a shareable/PDF report
- **Exit:** a user opens one page and knows what to fix this week.

## P8 · Billing ⬜ (5 d)
- [ ] Stripe products (Free / Pro / Scale — **final pricing to be set by owner**)
- [ ] Checkout + customer portal; webhook writes `users/{uid}.plan` (server-only)
- [ ] Enforce limits (automations, accounts) in Functions and rules
- [ ] Invoices list in Billing; dunning emails; trial
- **Exit:** upgrade, downgrade and cancel work end to end in live mode.

## P9 · Scale & Meta review ⬜ (6 d)
- [ ] Meta App Review: permissions, screencasts, test accounts, business verification
- [ ] Monitoring (logs-based alerts, uptime), cost dashboards
- [ ] Load test webhook (burst of comments on a viral reel), idempotency audit
- [ ] Support tooling: admin view, impersonation (read-only), GDPR export/delete
- [ ] Docs / help center, onboarding emails
- **Exit:** approved for advanced access; 99.9 % webhook success over 14 days.

---

## Cross-cutting standards
- **UI:** `UI_STANDARDS.md` — no native dialogs, toasts for feedback, Esc closes layers, desktop and mobile checks on every release.
- **Security:** secrets only in Secret Manager / server-only collections; rules whitelist writable fields; webhook signature always verified.
- **Quality gate per phase:** unit tests for logic, Playwright e2e for flows, no console errors, deployed preview verified.

## Risks
| Risk | Mitigation |
|------|-----------|
| Meta App Review delays | Start review prep in P2; keep demo mode and test users working meanwhile |
| API limits (private replies once/comment, 7 days; 750/h) | Queue + clear UI messages, per-account rate limiter |
| Token expiry | Scheduled refresh + reconnect banner + email alerts |
| Policy changes | Official API only; no scraping; feature flags per trigger |
| Pricing undecided | Plans are placeholders until owner confirms (P8) |
