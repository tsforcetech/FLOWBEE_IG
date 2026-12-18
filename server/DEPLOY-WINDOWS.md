# Run the flowbee server on a Windows machine with IIS

The Node app listens on `127.0.0.1:8787`. IIS is the public HTTPS front door and forwards requests to it.

```
Instagram / browser --HTTPS--> IIS (api.flowbee.io:443) --> Node app (127.0.0.1:8787) --> Firestore (Google)
```

## 1. Install (once)
1. **Node.js 20 LTS** — https://nodejs.org (Windows installer).
2. **Git** (optional, makes updates easy) — https://git-scm.com
3. IIS modules: **URL Rewrite** and **Application Request Routing (ARR)**.
   After installing ARR: IIS Manager → server node → *Application Request Routing Cache* → *Server Proxy Settings* → tick **Enable proxy** → Apply.

## 2. Get the code
```
cd C:\
git clone https://github.com/tsforcetech/FLOWBEE_IG.git
cd FLOWBEE_IG\server
npm install --omit=dev
```

## 3. Configure
1. Copy `.env.example` to `.env` and fill it in (`IG_APP_SECRET` = the **new** secret after you reset it, `IG_VERIFY_TOKEN` = a long random string, `API_URL` = your public https address).
2. Firebase console → Project settings → **Service accounts** → *Generate new private key*. Save the file as `C:\FLOWBEE_IG\server\service-account.json`. This file is a secret: never commit or share it.
3. Test: `npm start` → open `http://127.0.0.1:8787/health` → `{"ok":true}`. Stop it with Ctrl+C.

## 4. Keep it running (Windows service)
Use NSSM (https://nssm.cc): run as Administrator
```
nssm install flowbee "C:\Program Files\nodejs\node.exe" "--env-file=.env" "index.js"
nssm set flowbee AppDirectory C:\FLOWBEE_IG\server
nssm set flowbee Start SERVICE_AUTO_START
nssm start flowbee
```
It now starts on boot and restarts if it crashes.

## 5. IIS site
1. IIS Manager → add a site with host name e.g. `api.flowbee.io`, physical path `C:\inetpub\flowbee-api`, binding **https** with a valid certificate (win-acme / Let's Encrypt is free).
2. Copy `server\iis\web.config` into that physical path.
3. Port 443 must be reachable from the internet (router forward / firewall rule) and the DNS name must point to the office's public IP.
4. Check from outside the office network: `https://api.flowbee.io/health` → `{"ok":true}`.

## 6. Tell Meta and the app
- Meta app → Instagram Login → **Valid OAuth redirect URI**: `https://api.flowbee.io/api/ig/callback`
- Meta app → Webhooks (Instagram) → Callback URL `https://api.flowbee.io/api/webhook`, Verify token = your `IG_VERIFY_TOKEN`; subscribe to `comments`, `live_comments`, `messages`.
- In `public/firebase-config.js` set `apiUrl = 'https://api.flowbee.io'`, commit and push (GitHub Pages updates itself).

## Updating later
```
cd C:\FLOWBEE_IG && git pull && cd server && npm install --omit=dev && nssm restart flowbee
```

## Notes
- Data lives in Firestore (free Spark plan). The server needs internet to reach Google and Meta.
- The machine must stay on 24/7; DMs are not sent while it is off.
- Webhook events Meta could not deliver are retried by Meta for a while, so short restarts are safe.
