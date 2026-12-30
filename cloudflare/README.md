# Optional Global Discovery Worker (Free Cloudflare Workers + KV)

ChronoChess 5D works out of the box on GitHub Pages with **zero backend** (local discoveries, Move-Path Hashes, Base62 replays, and QR Save/Scan/Upload).

If you also want the **"World First Discovery!"** badge and short `#hash` lookups to work **globally and anonymously across all players** (still `$0` on Cloudflare's free tier: `100,000` requests/day, `1 GB` KV):

1. Log in to [dash.cloudflare.com](https://dash.cloudflare.com) (free account).
2. Go to **Storage & Databases → KV** and create a namespace (e.g. `CHRONOCHESS_DISCOVERIES`).
3. Go to **Workers & Pages → Create → Create Worker**, paste the contents of [discovery-worker.js](./discovery-worker.js), and click **Deploy**.
4. Under your Worker's **Settings → Bindings → Add → KV Namespace**:
   - Variable name: `DISCOVERIES`
   - Namespace: `CHRONOCHESS_DISCOVERIES`
5. Copy your Worker URL (e.g. `https://chronochess-discovery.<your-subdomain>.workers.dev`).
6. In your GitHub repository: **Settings → Secrets and variables → Actions → Variables → New repository variable**:
   - Name: `NEXT_PUBLIC_DISCOVERY_API_URL`
   - Value: `https://chronochess-discovery.<your-subdomain>.workers.dev`
7. Re-run the GitHub Actions deploy workflow—your site will now register and resolve hashes globally with zero personal user data stored.
