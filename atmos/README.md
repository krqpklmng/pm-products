# PickleManage V2

Open-play queue, courts, playoffs, TV/OBS screens and umpire phones for one pickleball event at a time.
Vite multi-page site + Firebase (Firestore + Auth, Spark plan), hosted on Cloudflare.

## Pages

| URL | What it is | Login |
|---|---|---|
| `/login.html` | Sign in (username + password, or Google for the superadmin) | — |
| `/superadmin.html` | Create accounts, licenses and validity dates | superadmin |
| `/index.html` | Admin: participants, categories/pools, suggestions, queue & courts, playoffs, leaderboard, sponsors, mobile companion, OBS, logs | licensed |
| `/scheduler.html` | Final game order, scoresheets, publish the public schedule | licensed |
| `/checkin.html` | Check-in kiosk | licensed |
| `/display.html` | Venue TV (courts + up next) | none |
| `/court.html?court=N` | Full-screen scoreboard for one court | none |
| `/obs.html?court=N` | OBS browser source (1920×1080) | none |
| `/sponsors-tv.html` | Sponsors showcase (also played by the TV) | none |
| `/schedule.html`, `/scoreboard.html` | Public schedule and board | none |
| `/umpire.html` | Umpire phone for one court | court username + 6-digit PIN |

## Where things live

```
.env                     Firebase credentials + app settings (copy from .env.example; never committed)
src/shared/config.js     the only code that reads those settings
src/shared/collections.js  every Firestore collection name (all start with pklmng-)
src/shared/firebase.js   one Firestore init for every page;  auth.js = sign-in (only pages that log in load it)
src/shared/auth-gate.js  login + license check used by admin, scheduler, check-in
src/pages/<page>.html    page markup + styles;  src/pages/<page>/main.js = its code (admin: admin/app.js)
firebase/firestore.rules security rules (default deny); tests in tests/rules/
public/                  logo, umpire manifest, Cloudflare _headers and 404 page
```

## Run on your PC

Needs Node.js 20+.

```
npm install
copy .env.example .env      (then fill in the Firebase web config values)
npm run dev                 → http://localhost:5180/login.html
npm test                    unit tests
npm run check               no old collection names, no hardcoded config, no MPO text, inline handlers exposed
npm run test:rules          rules tests on the Firestore emulator (needs Java 11+)
npm run build               → dist/
```

## First-time Firebase setup (project `atmos-b31bf`)

1. Firebase console → **Build → Firestore Database → Create database** (production mode, `asia-southeast1`).
2. **Build → Authentication → Get started** → enable **Email/Password** and **Google**.
3. Authentication → Settings → **Authorized domains** → add your Cloudflare domain (e.g. `picklemanage.<you>.workers.dev` and any custom domain).
4. Deploy the rules (needs `npm install -g firebase-tools` and `firebase login` once):
   ```
   npm run deploy:rules
   ```
5. Open `/login.html` → **Sign in with Google** with the superadmin email → you land on `superadmin.html` → create the first club account.

## Deploy to Cloudflare

1. Push this folder to a GitHub repo.
2. Cloudflare dashboard → **Workers & Pages → Create → Import a repository** → pick the repo.
3. Build command `npm run build`, deploy command `npx wrangler deploy`.
4. **Settings → Build → Variables**: add every `VITE_*` line from `.env`.
5. Deploy. Every push to `main` rebuilds.

Only `dist/` is published; docs, tests and `.env` never reach the site.

## Move to another Firebase project

No code changes:

1. Create the new project and do steps 1–3 of *First-time Firebase setup*.
2. Put its web config into `.env` **and** the Cloudflare build variables (`VITE_FIREBASE_*`).
3. Point the CLI at it: edit `firebase/.firebaserc` (`"default": "<new-project-id>"`).
4. `npm run deploy:rules` (this also copies the superadmin email and login domain from `.env` into the rules).
5. Redeploy on Cloudflare, then sign in with Google as superadmin and create the accounts again.

Changing `VITE_SUPERADMIN_EMAIL` or `VITE_LOGIN_EMAIL_DOMAIN` also needs `npm run deploy:rules`.
`VITE_SUPERADMIN_EMAIL` can hold several Google accounts, comma-separated: `picklemanage@gmail.com,ton.quinton@gmail.com`.

## Several instances (atmos, atmos1, atmos2 …)

One repo, one Firebase project per instance, one Cloudflare Worker per instance. A fix pushed to GitHub rebuilds all of them.

For each instance:

1. Firebase: create the project, do *First-time Firebase setup*, and add the instance's domain (e.g. `atmos1.picklemanage.app`)
   under **Authentication → Settings → Authorized domains** (Google sign-in fails without it).
2. Rules and index: put the project's values in `.env`, then `npx firebase deploy --config firebase/firebase.json --only firestore --project <project-id>`
   after `npm run rules:sync` (or set `firebase/.firebaserc` and run `npm run deploy:rules`).
3. Cloudflare: **Import a repository** again (same repo), Worker name e.g. `atmos1`, deploy command `npx wrangler deploy --name atmos1`,
   build variables = that project's `VITE_*` values. Then **Settings → Domains & Routes → Custom domain** `atmos1.picklemanage.app`.

## Umpire phones

Each court has a real Firebase login, `court<N>@<VITE_LOGIN_EMAIL_DOMAIN>`, whose password is that court's 6-digit PIN.
The admin's **Mobile Companion** tab creates them and changes the password when you press **New PIN**.
The rules let that phone write only `pklmng-umpire/<N>`. PINs are stored in `pklmng-umpire-logins`, which only licensed users can read.

If a court login gets out of sync (the tab shows an error about an unknown PIN): Firebase console → Authentication → delete `court<N>@…`, then press **New PIN**.

## Collections

All defined in `src/shared/collections.js`:
`pklmng-buckets, -matches, -session, -events, -playoffs, -umpire, -public-schedules, -public-status, -public-board, -sponsor-shows` (public read),
`pklmng-umpire-presence` (umpire phone heartbeat: the court's phone and licensed users) and
`pklmng-participants, -checkin, -logs, -stats, -sessions, -snapshots, -umpire-logins, -users` (licensed only).
To rename them all, change `PREFIX` there and the names in `firebase/firestore.rules`.
