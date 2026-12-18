# flowbee.io · Instagram DM Automation — Project Plan

**Goal:** a SuperProfile-style Instagram growth tool inside flowbee.io: automate DMs from comments/stories/lives/DMs, manage comments and the inbox, capture leads, schedule content and report on account health.
**Out of scope (decided):** Store / digital products, AI agents.  **Stack:** Firebase (Hosting, Auth, Firestore, Functions v2, Storage) + official Meta Instagram API. **UI rules:** see `UI_STANDARDS.md`.

Legend: ✅ built · 🔨 next · ⬜ planned

## 1. Feature list (initial scope)

### Foundation
- ✅ Google sign-in, per-user data isolation (Firestore rules)
- ✅ Connect / disconnect Instagram (OAuth, long-lived token, webhook subscription)
- ✅ Settings: profile, billing (preview plans), payments (Stripe soon), connected tools, integrations (locked), notifications, security (sign out of all devices)
- ✅ Command palette (⌘K), toasts, styled dialogs, mobile layout
- ⬜ Token auto-refresh (60-day tokens), reconnect prompts
- ⬜ Meta compliance: privacy policy, terms, data-deletion callback, App Review assets

### AutoDM
- ✅ Triggers: post/reel comment, story reply, IG Live comment, incoming DM
- ✅ Keywords (contains / exact), per-post targeting, `{{name}}`, up to 3 link buttons, public comment replies, duplicate protection, delivery log, live phone preview
- ⬜ Test-send to yourself · edit existing automation · duplicate automation
- ⬜ Follow-gate ("follow me first, then get the link") · collect email/phone in chat
- ⬜ Multi-step flows with quick replies · random reply variants · delays
- ⬜ Per-automation analytics (triggered, delivered, clicked, converted)
- ⬜ Send-queue with retries and the 750/hour private-reply limit

### Posts & Reels
- ✅ Grid of recent posts and reels with thumbnails, type badge, likes/comments, filters
- ✅ Large preview (video playback for reels, caption, stats, linked automations)
- ✅ "Automate this post" and a post/reel picker inside the automation builder
- ⬜ Insights per post (reach, saves, shares, plays) · carousel children · sort by performance
- ⬜ "Which posts have no automation?" nudge

### Comments (manager)
- ⬜ All comments across posts in one list, filter: unanswered / questions / has keyword
- ⬜ Reply, like, hide, delete; bulk actions
- ⬜ Spam rules: auto-hide by keyword/links/abuse
- ⬜ Turn a commenter into a lead; show which comments triggered a DM

### Inbox
- ⬜ Conversation list + thread view (bot and human messages), search, unread
- ⬜ Manual replies inside the 24-hour window; canned responses
- ⬜ Labels, assignment, notes; pause the bot / hand over to a person
- ⬜ Real-time updates (Firestore listeners)

### Leads
- ✅ Auto-captured contacts, dynamic segments (comment / story / live / DM), search, sort, CSV export
- ⬜ Tags, notes, custom fields, email/phone captured in flows
- ⬜ Lead timeline (every message and automation), merge duplicates
- ⬜ Push to Google Sheets / Zapier / webhooks

### Scheduler
- ⬜ Content calendar (month/week), drafts, status (scheduled / published / failed)
- ⬜ Upload media (Firebase Storage), caption, first comment, schedule for later
- ⬜ Publish via Instagram Content Publishing API (container → media_publish), retries
- ⬜ **Arm an AutoDM on a post before it goes live**
- ⬜ Best-time suggestions from your own audit data

### Audit report
- ⬜ Account health score (0–100) with a prioritised fix list
- ⬜ Profile checks (bio, link, category, contact button), posting cadence, reel-vs-post mix
- ⬜ Top / bottom content by engagement, best days and hours, caption-length and CTA patterns
- ⬜ Automation health: delivery rate, failures, response time, comment→DM conversion, token expiry
- ⬜ Comment and audience insights (unanswered comments, response time)
- ⬜ Shareable report page + PDF export + weekly email

### Billing & limits
- ⬜ Stripe checkout + customer portal, plan limits enforced server-side, usage meter, invoices
- ⬜ Multi-account and team seats (higher plans)

### Reliability & ops
- ⬜ Error alerts (email/Slack), structured logs, uptime check, backups, CI tests on every push

## 2. Phases

| Phase | Outcome | Exit criteria |
|---|---|---|
| **P0 Foundation** ✅ | App shell, auth, connect flow, AutoDM v1, settings | Demo works end to end; rules locked down |
| **P1 Content** 🔨 | Posts & Reels (done), insights, post health nudges | Real media loads from a connected account |
| **P2 Go live** | Firebase project, Meta app in dev mode, token refresh, queue + retries, privacy/ToS, data-deletion URL | Real comment → real DM on a tester account |
| **P3 Comments** | Comment manager + spam rules | Reply/hide/delete work on real comments |
| **P4 Inbox** | Conversations, manual replies, handover, labels | Human reply inside 24h window works |
| **P5 Leads v2** | Tags, notes, fields, email capture, integrations | Lead captured in-chat appears with fields |
| **P6 Scheduler** | Calendar + publishing + armed AutoDM | Scheduled reel publishes and its AutoDM fires |
| **P7 Audit report** | Score, insights, shareable/PDF report | Report generated from a real account |
| **P8 Billing** | Stripe plans, limits, portal | Upgrade changes limits without redeploy |
| **P9 Scale** | Multi-account, teams, Meta App Review, hardening | App Review approved for live accounts |

Order rationale: P2 comes early because Comments, Inbox, Scheduler and Audit all need real Meta data and the same webhook pipeline. Comments and Inbox share one event store, so they follow each other.

## 3. Architecture
```
Browser (Hosting, vanilla ES modules) ── Auth ── Firestore (realtime)
        │                                              ▲
        └── callable Functions ── Meta Graph API ──────┤
Meta webhooks (comments, live_comments, messages) ──► `webhook` Function ► dedupe ► match ► send ► log
Scheduler/cron Functions: token refresh · scheduled publishing · weekly reports · retry queue (Cloud Tasks)
```
Collections: `accounts` (public profile) · `secrets` (tokens, server-only) · `automations` · `logs` · `users` (prefs; plan is server-written) · `processed` (idempotency) · planned: `contacts`, `conversations/{id}/messages`, `comments`, `posts` (cache + insights), `schedule`, `audits`, `usage`.

Meta permissions: `instagram_business_basic`, `…_manage_messages`, `…_manage_comments` (requested today) · add `…_content_publish` (Scheduler) and `…_manage_insights` (Audit, Posts insights) — each needs App Review.

## 4. Key constraints and risks
- Comment → DM uses a one-time **private reply** (7 days, 750/hour per account); free chat only opens after the user replies (24-hour window).
- Live-comment replies only work during the broadcast.
- Until App Review passes, only app testers can use it — plan P2 around tester accounts.
- Instagram tokens expire in 60 days — refresh job is required before launch.
- Pricing in the UI is a **placeholder**; limits are not yet enforced.

## 5. Definition of done (every feature)
Works in demo mode and live mode · Firestore rules updated and tested · styled dialogs/toasts only · desktop (1440) and mobile (390) checked · unit tests for pure logic · no console errors · README/PLAN updated.

## 6. Decisions needed from you
1. Final plan names, prices and limits.  2. Scope: Instagram only for now, or also Facebook Messenger/WhatsApp in this app?  3. Email provider for alerts and reports.  4. Production domain (flowbee.io subdomain?).  5. Firebase project ID and Meta app ID to start P2.
