# Cirus Security — Full Project

This project contains the Encrypt X-style frontend and the Cloudflare Worker backend powered by the included AZT Luau obfuscation engine.

## Files

- `web/index.html` — obfuscator page and API documentation
- `web/style.css` — dark red responsive styling
- `web/app.js` — upload, custom ID, API request, loader copy/download, and live API status check (30-second refresh)
- `src/worker.js` — Cloudflare Worker API
- `src/engine/` — AZT engine modules
- `wrangler.jsonc` — Worker and KV configuration
- `ENGINE-LICENSE` — engine license notice

## 1. Configure Cloudflare KV

From this project folder run:

```bash
npm install
npx wrangler login
npx wrangler kv namespace create SCRIPTS
```

Copy the namespace ID printed by Wrangler into `wrangler.jsonc`, replacing `REPLACE_WITH_YOUR_KV_NAMESPACE_ID`.

## 2. Deploy the backend

```bash
npx wrangler deploy
```

The Worker name is `cirus-security`. The frontend is preconfigured to use your deployed Worker. It checks `GET /health` on page load and every 30 seconds. A 404 status means the deployed Worker does not currently contain the health route; deploy this project's latest `src/worker.js`.

- Base URL: `https://cirus-security.cirus.workers.dev`
- Health check: `https://cirus-security.cirus.workers.dev/health`
- Obfuscate API: `https://cirus-security.cirus.workers.dev/obfuscate`

The `API_BASE` setting is at the top of `web/app.js`. Change it only if you move the Worker to another URL.

## 3. Publish the frontend

Upload the contents of the `web/` folder to your static host (for example, GitHub Pages). Keep `index.html`, `style.css`, and `app.js` together in the same folder.

## API endpoints

### POST `/obfuscate?Id=OPTIONAL_CUSTOM_ID`

JSON body:

```json
{
  "script": "print('Hello, Luau!')",
  "options": {
    "enableAntiTamper": true,
    "enableAntiHook": true,
    "enableAntiDump": true
  }
}
```

Returns plain-text loader code. If `Id` is omitted, a random 13-character ID is generated. Custom IDs are 1–13 letters, numbers, underscores, or hyphens. Existing IDs are not overwritten.

### GET `/script/:id`

Returns the raw obfuscated script stored under that ID. The generated loader requests this endpoint.

### PUT `/edit?Id=SCRIPT_ID`

Owner-only script replacement. The request must include `X-Cirus-Admin` with the private secret configured below. The JSON body is `{ "script": "..." }`.

Set the secret using:

```bash
npx wrangler secret put EDIT_SECRET
```

Do not put this secret in `web/app.js`, HTML, or any public frontend code. The public page does not expose the edit function.

### GET `/health`

Returns the Worker health status.

## Important notes

- The backend has no end-user key or HWID system. The edit secret is only an owner-side safeguard for the update endpoint.
- The public `/obfuscate` endpoint can be used by anyone who can reach it. Consider Cloudflare rate limiting before sharing it widely.
- Anyone who knows a Script ID can fetch that script. Do not treat a Script ID as a private license key.
- The generated loader uses `game:HttpGet` and `loadstring`, which are executor-provided functions. It is not intended for ordinary Roblox LocalScripts.
- Test with a small script first. Engine compatibility depends on the exact Luau syntax and runtime features in the source.
- Preserve the AZT engine license notice when redistributing this project.
