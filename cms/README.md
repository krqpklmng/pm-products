# CMS — Court Management System

Multi-tenant POS and venue management for pickleball venues (formerly PicklePOS V2). One link for every venue, with modules licensed per client from a central Licensing Service.

**Everything (features, architecture, data, setup, deploy, onboarding a venue): [docs/CMS.md](docs/CMS.md).**
Working on the code with Claude: [CLAUDE.md](CLAUDE.md).

```bash
npm install
npm test                                   # all workspaces
npm run dev -w app                         # staff app on :5173 → /<venuecode>/login
npm run dev -w app -- --mode demo          # demo data, no Firebase
npm run dev -w console                     # Licensing Console on :5174
```
