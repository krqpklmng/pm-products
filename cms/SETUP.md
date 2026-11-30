# PickleManage V2 — Setup

Do these once, in order. Everything is on free plans (Firebase Spark, Cloudflare Workers Free, Netlify Free).
Commands run from the `V2` folder unless a step says otherwise.

## 0. Install and test

```bash
cd V2
npm install
npm test          # shared, app, console, worker — all should pass
```

Install the Firebase CLI once: `npm install -g firebase-tools`, then `firebase login`.

## 1. Create the licensing project (`pm-licensing`)

In the [Firebase console](https://console.firebase.google.com):

1. **Add project** → name it `pm-licensing` (Analytics off).
2. **Build → Firestore Database** → Create → production mode → location `asia-southeast1`.
3. **Build → Realtime Database** → Create → location Singapore (`asia-southeast1`) → locked mode.
   Copy its URL (looks like `https://pm-licensing-default-rtdb.asia-southeast1.firebasedatabase.app`).
4. **Build → Authentication** → Get started → **Google** → Enable.
5. **Project settings → General → Your apps → Web (`</>`)** → register "Console" → copy the config values.
6. **Project settings → Service accounts → Generate new private key** → save the JSON file somewhere safe.
   Never commit it (the `.gitignore` already ignores `service-account*.json`).

## 2. PicklePOS project service account

In the existing `picklepos-1da7b` project: **Project settings → Service accounts → Generate new private key** → save the JSON.

(Recommended: also create `picklepos-dev` the same way for testing V2 without touching live data.)

## 3. Check and deploy security rules

First check that the rules compile on your laptop (the emulator needs Java):

```bash
cd firebase
cp .firebaserc.example .firebaserc
firebase emulators:start --only firestore --project demo-pm   # should say "All emulators ready"; Ctrl+C to stop
```

Then deploy the **licensing** rules (safe, new project):

```bash
firebase deploy --config firebase.licensing.json --project licensing --only firestore,database
```

Deploy the **PicklePOS** rules **only when you're ready to try V2**. They replace the V1 rules but keep V1 working
(a V1 staff account is still recognized by its staff document). Try them on `picklepos-dev` first:

```bash
firebase deploy --only firestore:rules --project pos-dev
# later, for live:
firebase deploy --only firestore:rules --project pos
```

## 4. Deploy the platform Worker

```bash
cd worker
npx wrangler login
npx wrangler secret put LICENSING_SA      # paste the WHOLE pm-licensing service-account JSON
npx wrangler secret put POS_SA            # paste the WHOLE picklepos service-account JSON
npx wrangler secret put OWNER_SETUP_KEY   # type any long random text (12+ characters) and remember it
```

Edit `worker/wrangler.toml`:
- `LICENSING_DB_URL` = the Realtime Database URL from step 1.3
- `PRODUCTS` → `projectId` = `picklepos-1da7b` (or `picklepos-dev` while testing)

```bash
npx wrangler deploy
```

Copy the Worker URL (`https://pm-platform.<you>.workers.dev`). Opening it should show `{"service":"pm-platform","ok":true}`.
The Worker also serves Reclub: `<worker-url>/reclub?url=https://reclub.co/m/XXXXXX`.

## 5. Start the Licensing Console and make yourself the owner

```bash
cp console/.env.example console/.env   # fill in step 1.5 values, the DB URL, the Worker URL
npm run dev -w console                 # opens http://localhost:5174
```

1. **Sign in with Google.**
2. You'll see **Finish owner setup** → type the `OWNER_SETUP_KEY` → **Confirm owner**.
3. Remove the key so nobody else can use it: `cd worker && npx wrangler secret delete OWNER_SETUP_KEY`.
4. **Products & modules → Add PicklePOS.**
5. **Packages → New package** (for example *POS Basic*: Core POS + Accounts; *POS Pro*: everything).
6. **Clients → New client** → for your own venue use venue code **`pkl`** (it must match the V1 company id).
7. Open the client → **Assign a package**. This writes the license into PicklePOS and updates every staff login.

For a **new** client, also press **Create first login** and send them: the app link, the venue code, the username and the password.

## 6. Run PicklePOS V2

```bash
cp app/.env.example app/.env   # picklepos web config, Worker URL, pm-licensing apiKey + DB URL
npm run dev -w app             # http://localhost:5173/pkl/login
```

Existing V1 staff sign in with the same username and password. On their first V2 sign-in the Worker activates
their account automatically (it checks their V1 staff record and the venue's license).

## 7. Put it online (Netlify)

Create **two** Netlify sites from the same GitHub repo:

| Site | Base directory | Config file used | Environment variables |
|---|---|---|---|
| PicklePOS V2 (`app.<domain>`) | `V2` | `V2/app/netlify.toml` → set *Package directory* to `app` | everything in `app/.env` |
| Licensing Console (`console.<domain>`) | `V2` | `V2/console/netlify.toml` → set *Package directory* to `console` | everything in `console/.env` |

If Netlify can't find the build, set these in **Site configuration → Build & deploy** instead: Base directory `V2`,
Build command `npm run build -w app` (or `-w console`), Publish directory `V2/app/dist` (or `V2/console/dist`).

Then:
- In **both** Firebase projects → Authentication → Settings → **Authorized domains** → add the Netlify domains.
- In `worker/wrangler.toml` set `ALLOWED_ORIGINS = "https://app.<domain>,https://console.<domain>"` and `npx wrangler deploy` again.
- Set `VITE_APP_URL` in the console site to the app's URL so client pages show each venue's sign-in link.

The old root `netlify.toml` (pointing to a missing `vite-app/` folder) still serves V1; leave it until cutover.

## Token monitoring

1. `cd worker`, then `npx wrangler secret put USAGE_SYNC_KEY` and enter long random text (24+ characters).
2. Run `npx wrangler deploy`, then publish the console.
3. Create `.env.usage` in the `V2` folder (git ignores it) with `PM_API_BASE=<worker-url>` and `PM_USAGE_KEY=<the same key>`.
4. Run `npm run usage:sync`. It sends daily token counts only. `npm run usage:preview` shows them without sending.
   Claude Code removes old logs, so sync regularly. Days already synced are kept.
5. For Firebase: in both Google Cloud projects, turn on the Cloud Monitoring API and give the Worker service account **Monitoring Viewer**.

Dollar values are usage at API list prices, not an invoice. Prices are in `packages/shared/src/usage.ts`.

## Limits to watch (free plans)

- **Devices & system** page: live device connections across all clients. The free plan allows **100**; upgrade only `pm-licensing` to Blaze before you reach it.
- PicklePOS Firestore free quota is shared by all clients (≈50k reads / 20k writes a day, resets ~4 PM Philippine time).
