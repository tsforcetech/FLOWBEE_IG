# Instagram DM Automation (step 1: comment/DM keyword → auto DM)

Firebase Hosting + Cloud Functions (v2) + Firestore + Auth (Google).

## Try the UI now (no setup)
`python3 -m http.server 8123 -d public` → open http://localhost:8123 (demo mode, localStorage only).

## Go live
1. `firebase init`-free: just set your project: `firebase use <project-id>` (Blaze plan needed for Functions).
2. Console → Authentication → enable **Google**. Firestore → create database.
3. Paste web config into `public/firebase-config.js`.
4. Functions config:
   ```
   firebase functions:secrets:set IG_APP_SECRET
   firebase functions:secrets:set IG_VERIFY_TOKEN     # any random string
   echo "IG_APP_ID=<instagram app id>\nAPP_URL=https://<project>.web.app" > functions/.env
   cd functions && npm install && cd ..
   firebase deploy
   ```
5. Meta developer app → **Instagram API with Instagram login**:
   - OAuth redirect URI: `https://<project>.web.app/api/ig/callback`
   - Webhooks: callback `https://<project>.web.app/api/webhook`, verify token = IG_VERIFY_TOKEN, subscribe **comments** and **messages**
   - Permissions: `instagram_business_basic`, `instagram_business_manage_messages`, `instagram_business_manage_comments`
   - Until App Review passes, only app roles (testers) accounts work.

## How it works
- Comment trigger → Meta *private reply* (`recipient.comment_id`), allowed once per comment within 7 days; optional public reply.
- DM trigger → normal reply inside the 24h window.
- Tokens live in `secrets/{igUserId}` (server-only). Dedupe in `processed/`. Activity in `logs/`.

## Buttons
An automation can add up to 3 link buttons (Instagram *button template*: text ≤ 640 chars, button title ≤ 20). Without buttons it sends plain text.

## Triggers
`comment` (post/reel comments → private reply), `story` (story replies), `live` (IG Live comments, only while broadcasting), `dm` (incoming DMs).
Subscribe webhook fields: `comments`, `live_comments`, `messages`.

## Plan
See [`PLAN.md`](PLAN.md) for the full feature list, phases and architecture, and [`UI_STANDARDS.md`](UI_STANDARDS.md) for UI rules.

## Roadmap (short)
2. Quick replies / postback buttons · 3. Follow-gate · 4. Story-reply & Live triggers · 5. Multi-step flows
6. Scheduled token refresh (60-day tokens) · 7. Stripe plans · 8. Flowbee theme swap (edit CSS vars at top of `style.css`)
