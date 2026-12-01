# PrintMart Unofficial WhatsApp Gateway (Render)

Node.js service using `@whiskeysockets/baileys` (no Chromium required) to pair a WhatsApp account via QR code shown inside **Admin -> WhatsApp & Alerts** and dispatch hardware alerts, 7-hour guarantee notices, custom messages, and refund confirmations.

## Deploying on Render (Free Tier Supported)

1. Push this repository to GitHub.
2. On [Render](https://render.com), create a **New Web Service** connected to your repo (or use `render.yaml` Blueprint):
   - **Root Directory**: `services/whatsapp-server`
   - **Runtime**: `Node`
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Health Check Path**: `/health`
3. Add Environment Variables in Render:
   - `API_SECRET` — any strong secret token (paste the same token in **Admin -> WhatsApp & Alerts**)
   - `FIREBASE_DATABASE_URL` — `https://printmart-bd9da-default-rtdb.asia-southeast1.firebasedatabase.app` (backs up your WhatsApp auth session across free-tier restarts so you don't need to re-scan the QR code!)
4. Copy your Render URL (e.g. `https://printmart-whatsapp.onrender.com`):
   - Paste it into **Admin -> WhatsApp & Alerts -> Render Server URL** and save.
   - Add GitHub Repository Variable `RENDER_WHATSAPP_URL` = your Render URL (or replace the fallback URL in `.github/workflows/keep-render-awake.yml`) so the GitHub Action pings it every 10 minutes.
