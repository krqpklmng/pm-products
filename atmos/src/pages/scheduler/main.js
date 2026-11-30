import { db as __db, firebase } from '../../shared/firebase.js';
import { COL } from '../../shared/collections.js';
import { APP } from '../../shared/config.js';

import { startGate } from '../../shared/auth-gate.js';
import { enableOffline } from '../../shared/firebase.js';

enableOffline();
startGate({
  ids: { gate: 'pmGate', msg: 'pmGateMsg', spin: 'pmSpin', back: 'pmGateBack' },
  logoutBtn: 'btnLogout',
  onReady(user, prof) {
    document.getElementById('pmUser').textContent = '👤 ' + ((prof && (prof.displayName || prof.username)) || user.displayName || user.email || '');
    startApp(__db);
  },
});

/* ================= Scheduler app ================= */
function startApp(db){
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const LS_SET = 'pm-scheduler-settings', LS_DRAFT = 'pm-scheduler-draft';

  /* ---- theme (shared with index.html) ---- */
  const html = document.documentElement;
  function applyTheme(t){ html.setAttribute('data-theme', t); $('themeKnob').textContent = t === 'dark' ? '🌙' : '☀️'; try { localStorage.setItem('pkl-theme', t); } catch(e){} }
  applyTheme((function(){ try { return localStorage.getItem('pkl-theme'); } catch(e){ return null; } })() || 'light');
  $('themeToggle').addEventListener('click', () => applyTheme(html.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'));

  let toastT = null;
  function toast(text, err){ const t = $('toast'); t.textContent = text; t.className = 'toast show' + (err ? ' error' : ''); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), err ? 5000 : 2800); }

  /* ================= Settings ================= */
  const PAPERS = {
    short:  { l:'Short bond, ¼ page (4.25 × 5.5 in)', w:107.95, h:139.7 },
    long:   { l:'Long bond, ¼ page (4.25 × 6.5 in)',  w:107.95, h:165.1 },
    a4:     { l:'A4, ¼ page (105 × 148.5 mm)',        w:105,    h:148.5 },
    custom: { l:'Custom size', w:107.95, h:139.7 }
  };
  const DEF = {
    sheetTitle:'OFFICIAL GAME SCORESHEET', eventName:'DUAL MEET', matchTitle:'{team1} x {team2}',
    dateText:'August 16, 2026', venue:'Paloo 4Ecom Center',
    team1:'Team 1', team2:'Team 2', autoTeams:true, color1:'#0b4f9c', color2:'#111111', teamPrefix:'TEAM',
    gameNoLabel:'GAME NO', playerLabel:'PLAYER NAME', scoreLabel:'SCORE',
    footer:'PickleManage © 2026',
    prefix:'G-', digits:3, start:1,
    publicTitle:'', pubLogo:'', startTime:'09:00', minutes:20, courts:4, delayMin:0, delayFrom:1, breakOn:false, breakAt:'12:00', breakMin:60,
    paper:'short', widthMm:107.95, heightMm:139.7, showCat:true, cutBorder:true
  };
  const SCHEMA = [
    { sec:'Sheet text' },
    { k:'sheetTitle', l:'Sheet title' }, { k:'eventName', l:'Event name' },
    { k:'matchTitle', l:'Match title', h:'Use {team1} and {team2} for the team names.' }, { k:'footer', l:'Footer' },
    { k:'dateText', l:'Date' }, { k:'venue', l:'Venue' },
    { sec:'Teams' },
    { k:'team1', l:'Team 1 name' }, { k:'team2', l:'Team 2 name' },
    { k:'color1', l:'Team 1 color', t:'color' }, { k:'color2', l:'Team 2 color', t:'color' },
    { k:'teamPrefix', l:'Text before team name' },
    { k:'autoTeams', l:'Use the category’s team names when it has them', t:'check', full:true },
    { sec:'Labels' },
    { k:'gameNoLabel', l:'Game number label' }, { k:'playerLabel', l:'Player label' },
    { k:'scoreLabel', l:'Score label' },
    { sec:'Organize' },
    { k:'courts', l:'Number of courts (minimum 4 for the rest rule)', t:'number', min:1, max:50 },
    { sec:'Game numbers' },
    { k:'prefix', l:'Prefix' }, { k:'digits', l:'Digits', t:'number', min:1, max:6 },
    { k:'start', l:'Start at', t:'number', min:0, max:99999 },
    { sec:'Paper' },
    { k:'paper', l:'Paper size', t:'select' },
    { k:'widthMm', l:'Custom width (mm)', t:'number', min:50, max:300, step:'0.1' }, { k:'heightMm', l:'Custom height (mm)', t:'number', min:50, max:400, step:'0.1' },
    { k:'showCat', l:'Show the category on each sheet', t:'check', full:true },
    { k:'cutBorder', l:'Draw a thin dashed cut line around each sheet', t:'check', full:true }
  ];
  const PUB_SCHEMA = [
    { sec:'Page' },
    { k:'publicTitle', l:'Page title', h:'Shown at the top of the public page. Leave blank to use the event name.' },
    { sec:'Timing' },
    { k:'startTime', l:'First game starts at', t:'time' }, { k:'minutes', l:'Minutes per game', t:'number', min:1, max:240 },
    { k:'courts', l:'Number of courts', t:'number', min:1, max:50 },
    { k:'delayMin', l:'Delay (minutes)', t:'number', min:0, max:600, h:'Pushes games back from the game position below. Use it when the day runs late, then publish again.' },
    { k:'delayFrom', l:'Delay starts at game position', t:'number', min:1, max:9999 },
    { k:'breakOn', l:'Add a break', t:'check', full:true },
    { k:'breakAt', l:'Break begins at or after', t:'time' }, { k:'breakMin', l:'Break length (minutes)', t:'number', min:1, max:600 },
  ];
  let S = loadSettings();
  function loadSettings(){ try { const o = Object.assign({}, DEF, JSON.parse(localStorage.getItem(LS_SET) || '{}')); if (o.footer === 'Powered by: PickleManage 2026') o.footer = DEF.footer; return o; } catch(e){ return Object.assign({}, DEF); } }
  function saveSettings(){ try { localStorage.setItem(LS_SET, JSON.stringify(S)); } catch(e){} }

  function buildForm(schema, prefix, target){
    let h = '', open = false;
    schema.forEach(f => {
      if (f.sec){ if (open) h += '</div>'; h += `<div class="set-sec">${esc(f.sec)}</div><div class="set-grid">`; open = true; return; }
      const v = S[f.k], id = prefix + f.k;
      if (f.t === 'check') h += `<div class="field check" style="${f.full ? 'grid-column:1/-1' : ''}"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}><label for="${id}">${esc(f.l)}</label></div>`;
      else if (f.t === 'time') h += `<div class="field"><label for="${id}">${esc(f.l)}</label><input type="time" id="${id}" value="${esc(v)}"></div>`;
      else if (f.t === 'color') h += `<div class="field"><label for="${id}">${esc(f.l)}</label><input type="color" id="${id}" value="${esc(v)}"></div>`;
      else if (f.t === 'select') h += `<div class="field"><label for="${id}">${esc(f.l)}</label><select id="${id}">${Object.keys(PAPERS).map(k => `<option value="${k}" ${v === k ? 'selected' : ''}>${esc(PAPERS[k].l)}</option>`).join('')}</select></div>`;
      else if (f.t === 'number') h += `<div class="field"><label for="${id}">${esc(f.l)}</label><input type="number" id="${id}" value="${esc(v)}" min="${f.min}" max="${f.max}" step="${f.step || 1}"></div>`;
      else h += `<div class="field"><label for="${id}">${esc(f.l)}</label><input type="text" id="${id}" value="${esc(v)}">${f.h ? `<div class="helper">${esc(f.h)}</div>` : ''}</div>`;
    });
    if (open) h += '</div>';
    $(target).innerHTML = h;
  }
  function readForm(schema, prefix){
    const out = Object.assign({}, S);
    schema.forEach(f => {
      if (!f.k) return; const el = $(prefix + f.k); if (!el) return;
      if (f.t === 'check') out[f.k] = el.checked;
      else if (f.t === 'number') { const n = parseFloat(el.value); out[f.k] = isFinite(n) ? n : DEF[f.k]; }
      else out[f.k] = el.value;
    });
    out.digits = Math.max(1, Math.min(6, Math.round(out.digits)));
    out.start = Math.max(0, Math.round(out.start));
    out.minutes = Math.max(1, Math.round(out.minutes)); out.courts = Math.max(1, Math.round(out.courts)); out.delayMin = Math.max(0, Math.round(out.delayMin));
    out.delayFrom = Math.max(1, Math.round(out.delayFrom)); out.breakMin = Math.max(1, Math.round(out.breakMin));
    if (!/^\d{1,2}:\d{2}$/.test(out.startTime)) out.startTime = DEF.startTime; if (!/^\d{1,2}:\d{2}$/.test(out.breakAt)) out.breakAt = DEF.breakAt;
    return out;
  }
  function buildSettingsForm(){ buildForm(SCHEMA, 'set_', 'setForm'); }
  function readSettingsForm(){ return readForm(SCHEMA, 'set_'); }
  function buildPubForm(){ buildForm(PUB_SCHEMA, 'pub_', 'pubForm'); }
  function readPubForm(){ return readForm(PUB_SCHEMA, 'pub_'); }
  $('btnSettings').addEventListener('click', () => { buildSettingsForm(); $('setOverlay').classList.add('show'); });
  $('btnSetCancel').addEventListener('click', () => $('setOverlay').classList.remove('show'));
  $('btnSetSave').addEventListener('click', () => { S = readSettingsForm(); saveSettings(); $('setOverlay').classList.remove('show'); renderAll(); toast('Settings saved.'); });
  $('btnSetReset').addEventListener('click', () => { if (!confirm('Reset all scoresheet settings to the defaults?')) return; S = Object.assign({}, DEF); buildSettingsForm(); });
  $('setOverlay').addEventListener('mousedown', e => { if (e.target === $('setOverlay')) $('setOverlay').classList.remove('show'); });

  /* ================= State ================= */
  let byId = new Map();     // docId -> match
  let left = [], right = []; // arrays of docIds
  let locked = false;
  let catOff = new Set();   // hidden categories (left filter)
  let loadedAt = '';

  function saveDraft(){
    const matches = {}; [...left, ...right].forEach(id => { if (byId.has(id)) { const m = byId.get(id); matches[id] = Object.assign({}, m, { keys: [...m.keys] }); } });
    try { localStorage.setItem(LS_DRAFT, JSON.stringify({ left, right, locked, catOff:[...catOff], loadedAt, matches })); } catch(e){}
  }
  function restoreDraft(){
    try {
      const d = JSON.parse(localStorage.getItem(LS_DRAFT) || 'null'); if (!d) return;
      const mm = d.matches || {};
      Object.keys(mm).forEach(id => { mm[id].keys = new Set(mm[id].keys || []); byId.set(id, mm[id]); });
      left = (d.left || []).filter(id => byId.has(id)); right = (d.right || []).filter(id => byId.has(id));
      locked = !!d.locked && right.length > 0; catOff = new Set(d.catOff || []); loadedAt = d.loadedAt || '';
    } catch(e){ console.warn('Draft not restored', e); }
  }
  /* ================= Load queue from Firebase ================= */
  function buildMatch(id, x, buckets, pmap){
    const b = buckets[x.bucket] || { label: x.bucketName || 'Removed category', teamNames:[], pools:[] };
    let poolId = x.pool;
    if (!poolId || !b.pools.some(q => q.id === poolId)){ const e = x.team1 && x.team1[0]; const lp = e && pmap[e.participantId]; poolId = lp && lp.pool; }
    const pn = (b.pools.find(q => q.id === poolId) || {}).name || '';
    const cat = b.label + (pn ? ' | ' + pn : '');
    const t1 = (x.team1 || []), t2 = (x.team2 || []);
    const side = (arr, fb) => { const bt = Number(arr[0] && arr[0].battleTeam); return (bt === 1 || bt === 2) && b.teamNames[bt - 1] ? b.teamNames[bt - 1] : ''; };
    // Player keys: the participant id, plus every exact player name (case and punctuation ignored).
    // A name in another category counts as the same player, so double entries are caught.
    // Team names typed as one string ("Tara & Joan", "Tara and Joan", "Tara/Joan") are split into each player.
    const keys = new Set(), kn = {};
    const addName = raw => { const k = norm(raw); if (k.length < 2) return; keys.add('n:' + k); if (!kn['n:' + k]) kn['n:' + k] = String(raw).trim(); };
    [...t1, ...t2].forEach(p => {
      if (p.participantId) keys.add('id:' + p.participantId);
      if (!p.name) return;
      addName(p.name);
      const parts = String(p.name).split(/\s*(?:&|\/|\+|\band\b)\s*/i).filter(s => s && s.trim());
      if (parts.length > 1) parts.forEach(addName);
    });
    return { id, matchId: x.matchId || '', status: x.status || 'waiting', order: Number(x.order) || 0, cat,
      t1: t1.map(p => p.name || ''), t2: t2.map(p => p.name || ''), sideNames: [side(t1), side(t2)], keys, kn };
  }
  async function loadQueue(){
    const btn = $('btnLoad'); btn.disabled = true; btn.textContent = 'Loading…';
    try {
      const [bs, ms, ps] = await Promise.all([ db.collection(COL.buckets).get(), db.collection(COL.matches).get(), db.collection(COL.participants).get() ]);
      const buckets = {}; bs.docs.forEach(d => { const x = d.data(); buckets[d.id] = { label: x.name || 'Category', teamNames: Array.isArray(x.teamNames) ? x.teamNames.slice(0,2).map(n => String(n || '')) : [], pools: Array.isArray(x.pools) ? x.pools.filter(q => q && q.id).map(q => ({ id:String(q.id), name:String(q.name || 'Pool') })) : [] }; });
      const pmap = {}; ps.docs.forEach(d => { pmap[d.id] = d.data(); });
      const list = ms.docs.map(d => buildMatch(d.id, d.data(), buckets, pmap)).sort((a, b) => a.order - b.order);
      const nm = new Map(list.map(m => [m.id, m]));
      right = right.filter(id => nm.has(id));
      const rset = new Set(right);
      const prevLeft = left.filter(id => nm.has(id) && !rset.has(id)); const lset = new Set(prevLeft);
      left = prevLeft.concat(list.filter(m => !lset.has(m.id) && !rset.has(m.id)).map(m => m.id));
      byId = nm; if (!right.length) locked = false;
      loadedAt = new Date().toLocaleTimeString();
      saveDraft(); renderAll(); toast(`Loaded ${list.length} game${list.length === 1 ? '' : 's'} from the queue.`);
    } catch (err) { toast('Could not load the queue: ' + err.message, true); }
    btn.disabled = false; btn.textContent = '↻ Load queue';
  }
  $('btnLoad').addEventListener('click', loadQueue);
  $('btnResetOrder').addEventListener('click', () => { left.sort((a, b) => byId.get(a).order - byId.get(b).order); saveDraft(); renderAll(); toast('Queue list back in live queue order.'); });

  /* ================= Organize (deterministic) =================
     Games are played in waves: with C courts, games 1–C start together, then the next C, and so on.
     A player (or a same-name double entry in another category) must not be in the same wave
     or the next wave, so they always sit out at least one full round. With 4 courts: G-001 → G-009 at the earliest. */
  const HARD = 10000, REST2 = 40, CATADJ = 300;
  const courtsN = () => Math.max(4, Math.round(Number(S.courts)) || 4);
  const memo = new Map();
  function sharesM(a, b){
    const k = a.id < b.id ? a.id + '|' + b.id : b.id + '|' + a.id;
    let r = memo.get(k); if (r !== undefined) return r;
    r = false; for (const x of a.keys){ if (b.keys.has(x)) { r = true; break; } }
    memo.set(k, r); return r;
  }
  function sharedNames(a, b){
    const out = [];
    a.keys.forEach(k => { if (k.startsWith('n:') && b.keys.has(k)) out.push((a.kn && a.kn[k]) || (b.kn && b.kn[k]) || k.slice(2)); });
    // Drop a whole team string when its single players are already listed ("Tara & Joan" next to "Tara").
    const lc = out.map(s => s.toLowerCase());
    const res = out.filter((s, i) => !lc.some((t, j) => j !== i && t.length < lc[i].length && lc[i].includes(t)));
    return [...new Set(res)];
  }
  // Cost of having game a at position pa and game b at position pb (pa < pb).
  function pairCost(a, pa, b, pb, C){
    let c = 0; const d = Math.floor(pb / C) - Math.floor(pa / C);
    if (d <= 2 && sharesM(a, b)) c += d <= 1 ? HARD : REST2;
    if (pb - pa === 1 && a.cat === b.cat) c += CATADJ;
    return c;
  }
  // Every cost that involves position p.
  function costAt(seq, p, C){
    const w = Math.floor(p / C), lo = Math.max(0, (w - 2) * C), hi = Math.min(seq.length - 1, (w + 3) * C - 1);
    let c = 0;
    for (let q = lo; q <= hi; q++){ if (q === p) continue; c += q < p ? pairCost(seq[q], q, seq[p], p, C) : pairCost(seq[p], p, seq[q], q, C); }
    return c;
  }
  // Earlier games that break the rest rule for position p.
  function restHits(seq, p, C){
    const w = Math.floor(p / C), lo = Math.max(0, (w - 1) * C), out = [];
    for (let q = lo; q < p; q++) if (sharesM(seq[q], seq[p])) out.push(q);
    return out;
  }
  function countRest(seq, C, from){ let n = 0; for (let p = from || 0; p < seq.length; p++) if (restHits(seq, p, C).length) n++; return n; }

  // ctx = games already in the final list; the new games are placed after them (that is where Transfer puts them).
  function organizeList(items, ctx){
    memo.clear();
    const C = courtsN(), seq = ctx.slice(), base = ctx.length, rem = items.slice(), cnt = {};
    rem.forEach(m => { cnt[m.cat] = (cnt[m.cat] || 0) + 1; });
    while (rem.length){
      const p = seq.length, w = Math.floor(p / C), lo = Math.max(0, (w - 2) * C);
      let best = 0, bs = Infinity;
      rem.forEach((m, i) => {
        let s = 0;
        for (let q = lo; q < p; q++) s += pairCost(seq[q], q, m, p, C);
        s -= cnt[m.cat] * 10; s += i * 0.001;
        if (s < bs){ bs = s; best = i; }
      });
      const m = rem.splice(best, 1)[0]; cnt[m.cat]--; seq.push(m);
    }
    // Clean-up: swap pairs of new games whenever it lowers the total cost.
    const n = seq.length, maxPass = n > 250 ? 2 : 5; let passes = 0, improved = true;
    while (improved && passes < maxPass){
      improved = false; passes++;
      for (let i = base; i < n; i++){
        for (let j = i + 1; j < n; j++){
          const before = costAt(seq, i, C) + costAt(seq, j, C); if (before === 0) continue;
          [seq[i], seq[j]] = [seq[j], seq[i]];
          const after = costAt(seq, i, C) + costAt(seq, j, C);
          if (after < before - 1e-9) improved = true; else [seq[i], seq[j]] = [seq[j], seq[i]];
        }
      }
    }
    repairSearch(seq, base, C, 900, false);
    return seq.slice(base);
  }
  // Targeted search on the games that still break the rest rule. Seeded, so the same list always gives the same result.
  // Swaps that keep the cost equal are allowed too, which lets it walk out of dead ends.
  function repairSearch(seq, base, C, budgetMs, keepFixed){
    const n = seq.length; if (n - base < 2) return;
    let seed = n * 7919 + base; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const total = () => { let c = 0; for (let p = base; p < n; p++) c += costAt(seq, p, C); return c; };
    let cur = total(), best = cur, bestSeq = seq.slice(); const t0 = Date.now();
    for (let it = 0; it < 200000 && cur >= HARD / 2; it++){
      if ((it & 255) === 0 && Date.now() - t0 > budgetMs) break;
      const bad = []; for (let p = base; p < n; p++) if (restHits(seq, p, C).length) bad.push(p);
      if (!bad.length) break;
      const x = bad[Math.floor(rnd() * bad.length)];
      const k = base + Math.floor(rnd() * (n - base)); if (k === x || (keepFixed && (isFixed(seq[k]) || isFixed(seq[x])))) continue;
      const before = costAt(seq, x, C) + costAt(seq, k, C);
      [seq[x], seq[k]] = [seq[k], seq[x]];
      const delta = costAt(seq, x, C) + costAt(seq, k, C) - before;
      if (delta <= 0 || rnd() < 0.002){ cur += delta; if (cur < best){ best = cur; bestSeq = seq.slice(); } }
      else [seq[x], seq[k]] = [seq[k], seq[x]];
    }
    for (let i = 0; i < n; i++) seq[i] = bestSeq[i];
  }
  function visibleLeft(){ return left.filter(id => !catOff.has(byId.get(id).cat)); }
  $('btnOrganize').addEventListener('click', () => {
    const vis = visibleLeft(); if (vis.length < 2) return toast('Nothing to organize. Load the queue or tick more categories.', true);
    const C = courtsN(), ctx = right.map(id => byId.get(id)), items = vis.map(id => byId.get(id)); memo.clear();
    const before = countRest(ctx.concat(items), C, ctx.length);
    const out = organizeList(items, ctx), after = countRest(ctx.concat(out), C, ctx.length);
    const pos = []; left.forEach((id, i) => { if (!catOff.has(byId.get(id).cat)) pos.push(i); });
    pos.forEach((p, k) => { left[p] = out[k].id; });
    saveDraft(); renderAll();
    const how = `${C} courts: a player sits out at least one round`;
    toast(after === 0 ? `Organized ${out.length} games (${how}). No rest conflicts.` : `Organized ${out.length} games (${how}). ${after} rest conflict${after === 1 ? '' : 's'} could not be avoided (was ${before}).`, after > 0);
  });
  $('btnTransfer').addEventListener('click', () => {
    if (locked) return toast('The final list is locked. Unlock it first.', true);
    const vis = visibleLeft(); if (!vis.length) return toast('No games shown to transfer.', true);
    const vs = new Set(vis); left = left.filter(id => !vs.has(id)); right = right.concat(vis);
    saveDraft(); renderAll(); toast(`Transferred ${vis.length} game${vis.length === 1 ? '' : 's'} to the final list.`);
  });
  $('btnClearRight').addEventListener('click', () => {
    if (locked) return toast('The final list is locked. Unlock it first.', true);
    if (!right.length) return;
    if (!confirm('Send all games in the final list back to the queue list?')) return;
    left = left.concat(right); right = []; saveDraft(); renderAll();
  });

  /* ================= Final list helpers ================= */
  const gameNo = i => S.prefix + String(S.start + i).padStart(S.digits, '0');
  // Flags for row i of the final list: rest-rule hits (same player or same-name double entry) and same category as the row before.
  function conflictsAt(i, seq){
    if (i === 0) return null; const C = courtsN();
    const hits = restHits(seq, i, C).map(q => {
      const a = seq[q], b = seq[i];
      return { q, names: sharedNames(a, b), dbl: a.cat !== b.cat };
    });
    return { hits, cat: seq[i-1].cat === seq[i].cat };
  }

  /* ---- Final list Organize: small moves only, to clear the flags before finalizing ---- */
  const isFixed = m => m.status === 'assigned' || m.status === 'playing';
  function tidyRight(){
    memo.clear();
    const C = courtsN(), seq = right.map(id => byId.get(id)), n = seq.length, maxShift = 2 * C, moved = new Set();
    for (let iter = 0; iter < 300; iter++){
      const cand = new Set();
      for (let p = 1; p < n; p++){ const h = restHits(seq, p, C); if (h.length){ cand.add(p); h.forEach(q => cand.add(q)); } }
      if (!cand.size) break;
      let best = null;
      cand.forEach(x => {
        if (isFixed(seq[x])) return;
        for (let k = Math.max(0, x - maxShift); k <= Math.min(n - 1, x + maxShift); k++){
          if (k === x || isFixed(seq[k])) continue;
          const before = costAt(seq, x, C) + costAt(seq, k, C);
          [seq[x], seq[k]] = [seq[k], seq[x]];
          const delta = costAt(seq, x, C) + costAt(seq, k, C) - before;
          [seq[x], seq[k]] = [seq[k], seq[x]];
          if (delta > -HARD / 2) continue;               // only accept swaps that clear a rest conflict
          const score = delta + Math.abs(k - x) * 200;   // prefer the shortest move
          if (!best || score < best.score) best = { x, k, score };
        }
      });
      if (!best) break;
      [seq[best.x], seq[best.k]] = [seq[best.k], seq[best.x]];
      moved.add(seq[best.x].id); moved.add(seq[best.k].id);
    }
    right = seq.map(m => m.id);
    return { moved, left: countRest(seq, C, 0) };
  }
  let movedIds = new Set(), movedT = null;
  $('btnTidy').addEventListener('click', () => {
    if (locked) return toast('The final list is locked. Unlock it first.', true);
    if (right.length < 2) return toast('Add games to the final list first.', true);
    memo.clear(); const C = courtsN(), before = countRest(right.map(id => byId.get(id)), C, 0);
    if (!before) return toast(`No rest conflicts to fix (${C} courts).`);
    const r = tidyRight(); movedIds = r.moved; saveDraft(); renderAll();
    clearTimeout(movedT); movedT = setTimeout(() => { movedIds = new Set(); renderAll(); }, 6000);
    toast(r.left === 0 ? `Fixed ${before} rest conflict${before === 1 ? '' : 's'} by moving ${r.moved.size} games a few spots.` : `Moved ${r.moved.size} games. ${r.left} conflict${r.left === 1 ? '' : 's'} still need a manual move (highlighted in red).`, r.left > 0);
  });
  $('btnFinalize').addEventListener('click', async () => {
    if (!right.length) return toast('Transfer games to the final list first.', true);
    const items = right.map(id => byId.get(id));
    const live = items.filter(m => m.status === 'assigned' || m.status === 'playing').length;
    if (!confirm(`Finalize ${items.length} games?\n\nEach game gets its Game No (${gameNo(0)} to ${gameNo(items.length-1)}) and the live queue order is updated to match.` + (live ? `\n\nNote: ${live} of these are already on a court.` : ''))) return;
    const btn = $('btnFinalize'); btn.disabled = true;
    try {
      const orders = items.map(m => m.order).sort((a, b) => a - b);
      const unique = new Set(orders).size === orders.length && orders.every(o => o > 0);
      const base = orders.find(o => o > 0) || Date.now();
      for (let i = 0; i < items.length; i += 400){
        const batch = db.batch();
        items.slice(i, i + 400).forEach((m, k) => { batch.update(db.collection(COL.matches).doc(m.id), { matchId: gameNo(i + k), order: unique ? orders[i + k] : base + i + k }); });
        await batch.commit();
      }
      items.forEach((m, i) => { m.matchId = gameNo(i); m.order = unique ? orders[i] : base + i; });
      locked = true; saveDraft(); renderAll(); toast('Finalized. Game numbers saved to the live queue.');
    } catch (err) { toast('Could not finalize: ' + err.message, true); }
    btn.disabled = false;
  });
  $('btnUnlock').addEventListener('click', () => { locked = false; saveDraft(); renderAll(); toast('Unlocked. Finalize again to save changes to the queue.'); });

  /* ================= Rendering ================= */
  const teamText = arr => arr.join(' & ');
  const STATUS = { onhold:'On hold', assigned:'Assigned', playing:'Playing' };
  function renderFilter(){
    const cats = {}; byId.forEach(m => { if (left.includes(m.id) || right.includes(m.id)) cats[m.cat] = cats[m.cat] || 0; });
    left.forEach(id => { const c = byId.get(id).cat; cats[c] = (cats[c] || 0) + 1; });
    const names = Object.keys(cats).sort((a, b) => a.localeCompare(b));
    if (!names.length){ $('filterBar').innerHTML = ''; return; }
    $('filterBar').innerHTML = `<span class="helper" style="margin-right:4px;">Categories:</span>` +
      names.map(n => `<label class="chip ${catOff.has(n) ? '' : 'on'}"><input type="checkbox" data-cat="${esc(n)}" ${catOff.has(n) ? '' : 'checked'}>${esc(n)} <span class="n">${cats[n]}</span></label>`).join('') +
      `<button class="linkbtn" data-all="1">All</button><button class="linkbtn" data-all="0">None</button>`;
  }
  $('filterBar').addEventListener('change', e => { const c = e.target.dataset && e.target.dataset.cat; if (c === undefined) return; if (e.target.checked) catOff.delete(c); else catOff.add(c); saveDraft(); renderAll(); });
  $('filterBar').addEventListener('click', e => {
    const a = e.target.dataset && e.target.dataset.all; if (a === undefined) return;
    if (a === '1') catOff.clear(); else left.forEach(id => catOff.add(byId.get(id).cat));
    saveDraft(); renderAll();
  });
  function leftRow(m){
    return `<div class="row" draggable="true" data-id="${m.id}" data-side="left">
      <span class="grip" title="Drag to reorder or to the final list">⠿</span>
      <span class="qid">${esc(m.matchId)}</span>
      <div class="teams">${esc(teamText(m.t1))} <span class="vs">vs</span> ${esc(teamText(m.t2))}</div>
      <div class="tags">${STATUS[m.status] ? `<span class="badge ${m.status}">${STATUS[m.status]}</span>` : ''}<span class="meta">${esc(m.cat)}</span></div>
      <div class="acts"><button class="btn-icon" title="Move to final list" data-act="to-right" ${locked ? 'disabled' : ''}>→</button></div></div>`;
  }
  function rightRow(m, i, seq){
    const c = conflictsAt(i, seq);
    const flags = c ? c.hits.map(h => {
      const who = h.names.length ? h.names.join(', ') : 'Same player';
      const tip = `${h.dbl ? 'Double entry: same name in another category. ' : ''}Also in ${gameNo(h.q)} (${seq[h.q].cat}). A player must sit out one round (${courtsN()} courts).`;
      return `<span class="cf" title="${esc(tip)}">${h.dbl ? 'Double entry' : 'Same player'}: ${esc(who)} · ${esc(gameNo(h.q))}</span>`;
    }).join('') : '';
    const bad = c && c.hits.length;
    return `<div class="row ${locked ? 'locked' : ''} ${bad ? 'flagged' : ''} ${movedIds.has(m.id) ? 'moved' : ''}" draggable="${locked ? 'false' : 'true'}" data-id="${m.id}" data-side="right">
      ${locked ? '' : '<span class="grip" title="Drag to reorder or back to the queue list">⠿</span>'}
      <span class="gno ${locked ? 'final' : ''}">${esc(gameNo(i))}</span>
      <div class="teams">${esc(teamText(m.t1))} <span class="vs">vs</span> ${esc(teamText(m.t2))}</div>
      <div class="tags">${flags}${c && c.cat ? '<span class="cf cat" title="Same category as the previous game">Same category</span>' : ''}${STATUS[m.status] ? `<span class="badge ${m.status}">${STATUS[m.status]}</span>` : ''}<span class="meta">${esc(m.cat)}</span></div>
      <div class="acts"><button class="btn-icon" title="Move up" data-act="up" ${locked || i === 0 ? 'disabled' : ''}>▲</button><button class="btn-icon" title="Move down" data-act="down" ${locked || i === right.length - 1 ? 'disabled' : ''}>▼</button><button class="btn-icon" title="Back to queue list" data-act="to-left" ${locked ? 'disabled' : ''}>←</button></div></div>`;
  }
  function renderAll(){
    renderFilter();
    const vis = visibleLeft();
    $('leftCount').textContent = `${vis.length} shown · ${left.length} total` + (loadedAt ? ` · loaded ${loadedAt}` : '');
    $('listLeft').innerHTML = left.length
      ? (vis.length ? vis.map(id => leftRow(byId.get(id))).join('') : '<div class="empty">No games match the ticked categories.</div>')
      : '<div class="empty">The queue list is empty. Press “Load queue” to bring in the games from the live queue.</div>';
    memo.clear();
    const seq = right.map(id => byId.get(id)), C = courtsN();
    let nrest = 0, ndbl = 0;
    for (let i = 1; i < seq.length; i++){ const c = conflictsAt(i, seq); if (c && c.hits.length){ nrest++; if (c.hits.some(h => h.dbl)) ndbl++; } }
    $('rightCount').textContent = `${right.length} game${right.length === 1 ? '' : 's'} · ${C} courts` + (nrest ? ` · ⚠ ${nrest} rest conflict${nrest === 1 ? '' : 's'}` + (ndbl ? ` (${ndbl} double entry)` : '') : '');
    $('listRight').innerHTML = right.length ? seq.map((m, i) => rightRow(m, i, seq)).join('') : '<div class="empty">Blank for now. Organize the queue list, then press “Transfer” or drag games here.</div>';
    $('btnTidy').disabled = locked || right.length < 2;
    $('btnFinalize').style.display = locked ? 'none' : ''; $('btnUnlock').style.display = locked ? '' : 'none';
    $('lockBar').classList.toggle('show', locked);
    $('btnPublishOpen').disabled = !locked; $('btnPublishOpen').title = locked ? 'Set the timing and publish the public schedule' : 'Finalize the schedule first';
    ['btnClearRight'].forEach(id => $(id).disabled = locked);
    $('btnTransfer').disabled = locked;
    ['btnCsv','btnPrintList','btnSheets'].forEach(id => $(id).disabled = !right.length);
  }

  /* ================= Drag & drop, row buttons ================= */
  let drag = null;
  function moveTo(id, toSide, refId, after){
    left = left.filter(x => x !== id); right = right.filter(x => x !== id);
    const arr = toSide === 'left' ? left : right; let idx = arr.length;
    if (refId){ const i = arr.indexOf(refId); if (i >= 0) idx = after ? i + 1 : i; }
    arr.splice(idx, 0, id);
  }
  function clearMarks(){ document.querySelectorAll('.row.drop-before,.row.drop-after').forEach(r => r.classList.remove('drop-before','drop-after')); document.querySelectorAll('.plist.dropzone').forEach(p => p.classList.remove('dropzone')); }
  [['listLeft','left'], ['listRight','right']].forEach(([lid, side]) => {
    const el = $(lid);
    el.addEventListener('dragstart', e => {
      const row = e.target.closest && e.target.closest('.row'); if (!row) return;
      if (row.dataset.side === 'right' && locked){ e.preventDefault(); return; }
      drag = { id: row.dataset.id, from: row.dataset.side };
      e.dataTransfer.setData('text/plain', drag.id); e.dataTransfer.effectAllowed = 'move'; row.style.opacity = '.5';
    });
    el.addEventListener('dragend', e => { const row = e.target.closest && e.target.closest('.row'); if (row) row.style.opacity = ''; drag = null; clearMarks(); });
    el.addEventListener('dragover', e => {
      if (!drag || (side === 'right' && locked)) return; e.preventDefault(); clearMarks();
      const row = e.target.closest('.row');
      if (row && row.dataset.id !== drag.id){ const r = row.getBoundingClientRect(); row.classList.add(e.clientY > r.top + r.height / 2 ? 'drop-after' : 'drop-before'); }
      else if (!row) el.classList.add('dropzone');
    });
    el.addEventListener('dragleave', e => { if (!el.contains(e.relatedTarget)) clearMarks(); });
    el.addEventListener('drop', e => {
      if (!drag || (side === 'right' && locked)) return; e.preventDefault();
      const row = e.target.closest('.row'); let ref = null, after = false;
      if (row && row.dataset.id !== drag.id){ ref = row.dataset.id; after = row.classList.contains('drop-after'); }
      const id = drag.id; clearMarks(); drag = null;
      moveTo(id, side, ref, after); saveDraft(); renderAll();
    });
    el.addEventListener('click', e => {
      const btn = e.target.closest('button[data-act]'); if (!btn) return;
      const id = btn.closest('.row').dataset.id, act = btn.dataset.act;
      if (locked && act !== 'x') return;
      if (act === 'to-right'){ left = left.filter(x => x !== id); right.push(id); }
      else if (act === 'to-left'){ right = right.filter(x => x !== id); left.unshift(id); }
      else { const i = right.indexOf(id), j = act === 'up' ? i - 1 : i + 1; if (j < 0 || j >= right.length) return; [right[i], right[j]] = [right[j], right[i]]; }
      saveDraft(); renderAll();
    });
  });

  /* ================= Exports ================= */
  function rightItems(){ return right.map(id => byId.get(id)); }
  $('btnCsv').addEventListener('click', () => {
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = [['Game No','Category','Team 1','Team 2','Status']];
    rightItems().forEach((m, i) => rows.push([gameNo(i), m.cat, teamText(m.t1), teamText(m.t2), STATUS[m.status] || 'Waiting']));
    const blob = new Blob(['\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n')], { type:'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'game-schedule.csv'; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  });
  function doPrint(htmlStr, pageCss){
    $('printRoot').innerHTML = htmlStr; $('pageStyle').textContent = pageCss; document.body.classList.add('printing');
    const done = () => { document.body.classList.remove('printing'); $('printRoot').innerHTML = ''; window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => window.print(), 150);
  }
  $('btnPrintList').addEventListener('click', () => {
    const items = rightItems(); if (!items.length) return;
    const rows = items.map((m, i) => `<tr><td><b>${esc(gameNo(i))}</b></td><td>${esc(m.cat)}</td><td>${esc(teamText(m.t1))}</td><td>${esc(teamText(m.t2))}</td></tr>`).join('');
    doPrint(`<div class="sched-print"><h1>${esc(S.eventName)} · Game schedule</h1><div class="sm">${esc([S.dateText, S.venue].filter(Boolean).join(' | '))}</div><table><thead><tr><th>${esc(S.gameNoLabel)}</th><th>Category</th><th>Team 1</th><th>Team 2</th></tr></thead><tbody>${rows}</tbody></table><div class="sm" style="margin-top:14px;text-align:center;">${esc(S.footer)}</div></div>`, '@page{size:auto;margin:12mm;}');
  });

  const lum = hex => { const n = parseInt(String(hex).replace('#',''), 16) || 0; const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255; return (0.299 * r + 0.587 * g + 0.114 * b) / 255; };
  function paperSize(){ const p = PAPERS[S.paper] || PAPERS.short; return S.paper === 'custom' ? { w: S.widthMm, h: S.heightMm } : { w: p.w, h: p.h }; }
  function sheetHtml(m, i){
    const pz = paperSize();
    const n1 = S.autoTeams && m.sideNames[0] ? m.sideNames[0] : S.team1, n2 = S.autoTeams && m.sideNames[1] ? m.sideNames[1] : S.team2;
    const title = S.matchTitle.replace(/\{team1\}/gi, n1).replace(/\{team2\}/gi, n2);
    const tl = title.length, tsz = tl <= 12 ? 9.5 : tl <= 16 ? 8 : tl <= 22 ? 6.4 : tl <= 30 ? 5.2 : 4.4;
    const meta = [S.dateText, S.venue].filter(Boolean).join(' | ');
    const pn = arr => { const rows = arr.length ? arr : ['']; return rows.map(n => { const l = n.length, z = l <= 14 ? 6.6 : l <= 22 ? 5.4 : l <= 32 ? 4.4 : 3.6; return `<div class="prow"><div class="pl">${esc(S.playerLabel)}</div><div class="pn" style="font-size:calc(var(--u) * ${z})">${esc(n)}</div></div>`; }).join(''); };
    const team = (cls, name, arr, col) => `<div class="sh-team" style="--tc:${esc(col)};--tt:${lum(col) > 0.6 ? '#111' : '#fff'}"><div class="th">${esc((S.teamPrefix ? S.teamPrefix + ' ' : '') + name)}</div><div class="tb"><div class="players">${pn(arr)}</div><div class="score">${esc(S.scoreLabel)}</div></div></div>`;
    return `<div class="sheet ${S.cutBorder ? 'cut' : ''}" style="--pw:${pz.w}mm;--ph:${pz.h}mm">
      <div class="sh-top"><div class="sh-head"><div class="sh-kicker">${esc(S.sheetTitle)}</div><div class="sh-title" style="font-size:calc(var(--u) * ${tsz})">${esc(title)}</div><div class="sh-event">${esc(S.eventName)}</div>${meta ? `<div class="sh-meta">${esc(meta)}</div>` : ''}</div>
      <div class="sh-no"><div class="lbl">${esc(S.gameNoLabel)}</div><div class="val">${esc(gameNo(i))}</div></div></div>
      ${S.showCat ? `<div class="sh-cat">${esc(m.cat)}</div>` : ''}
      ${team('t1', n1, m.t1, S.color1)}${team('t2', n2, m.t2, S.color2)}
      <div class="sh-foot">${esc(S.footer)}</div></div>`;
  }
  let sheetsHtml = '';
  $('btnSheets').addEventListener('click', () => {
    const items = rightItems(); if (!items.length) return;
    const pz = paperSize(); sheetsHtml = items.map((m, i) => sheetHtml(m, i)).join('');
    $('prevPages').innerHTML = sheetsHtml;
    $('prevSub').textContent = `${items.length} sheet${items.length === 1 ? '' : 's'} · ${pz.w} × ${pz.h} mm each (¼ page)` + (locked ? '' : ' · not finalized yet, numbers are a preview');
    $('prevOverlay').classList.add('show');
  });
  $('btnPrevClose').addEventListener('click', () => $('prevOverlay').classList.remove('show'));
  $('prevOverlay').addEventListener('mousedown', e => { if (e.target === $('prevOverlay')) $('prevOverlay').classList.remove('show'); });
  $('btnPrevPrint').addEventListener('click', () => { const pz = paperSize(); $('prevOverlay').classList.remove('show'); doPrint(sheetsHtml, `@page{size:${pz.w}mm ${pz.h}mm;margin:0;}`); });


  /* ================= Generate schedule / publish ================= */
  const toMin = t => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t)); return m ? (+m[1]) * 60 + (+m[2]) : 540; };
  const fmtMin = m => { m = ((Math.round(m) % 1440) + 1440) % 1440; const h = Math.floor(m / 60), mm = m % 60; return `${h % 12 || 12}:${String(mm).padStart(2,'0')} ${h < 12 ? 'AM' : 'PM'}`; };
  function computeSchedule(){
    const items = rightItems(), C = Math.max(1, S.courts), D = Math.max(1, S.minutes);
    const delayAt = Math.floor((Math.max(1, S.delayFrom) - 1) / C) * C;
    let t = toMin(S.startTime), used = false, brk = null; const games = [];
    for (let i = 0; i < items.length; i += C){
      if (S.delayMin && i === delayAt) t += S.delayMin;
      if (S.breakOn && !used && i > 0 && t >= toMin(S.breakAt)){ brk = { atMin:t, minutes:S.breakMin, beforeNo: locked ? items[i].matchId : gameNo(i) }; t += S.breakMin; used = true; }
      for (let j = i; j < Math.min(i + C, items.length); j++) games.push({ idx:j, startMin:t });
      t += D;
    }
    return { items, games, brk, endMin: t };
  }
  function renderSchedPreview(){
    const sc = computeSchedule();
    $('schedPrevSub').textContent = `${sc.items.length} games · ${S.courts} court${S.courts === 1 ? '' : 's'} · ${S.minutes} min per game · ${fmtMin(sc.games[0].startMin)} to ${fmtMin(sc.endMin)} (estimated finish)` + (locked ? '' : ' · not finalized yet');
    let h = '<thead><tr><th>Game No</th><th>Est. start</th><th>Category</th><th>Team 1</th><th>Team 2</th></tr></thead><tbody>';
    sc.games.forEach(g => {
      const m = sc.items[g.idx];
      if (sc.brk && sc.brk.beforeNo === (locked ? m.matchId : gameNo(g.idx))) h += `<tr class="brk"><td colspan="5">Break · ${fmtMin(sc.brk.atMin)} to ${fmtMin(sc.brk.atMin + sc.brk.minutes)}</td></tr>`;
      h += `<tr><td><b>${esc(locked ? m.matchId : gameNo(g.idx))}</b></td><td>${fmtMin(g.startMin)}</td><td>${esc(m.cat)}</td><td>${esc(teamText(m.t1))}</td><td>${esc(teamText(m.t2))}</td></tr>`;
    });
    $('schedPrevTable').innerHTML = h + '</tbody>';
    $('schedOverlay').classList.add('show');
  }
  function applyFormSettings(){ S = readPubForm(); saveSettings(); renderAll(); }
  $('btnSchedPreview').addEventListener('click', () => {
    if (!right.length) return toast('The final list is empty. Transfer games first.', true);
    applyFormSettings(); renderSchedPreview();
  });
  $('btnSchedPrevClose').addEventListener('click', () => $('schedOverlay').classList.remove('show'));
  $('schedOverlay').addEventListener('mousedown', e => { if (e.target === $('schedOverlay')) $('schedOverlay').classList.remove('show'); });
  const LS_PUB = 'pm-scheduler-published';
  function pubLink(id){ return new URL('schedule.html', location.href).href.split('?')[0] + '?e=' + encodeURIComponent(id); }
  function showLink(){ try { const p = JSON.parse(localStorage.getItem(LS_PUB) || 'null'); if (p && p.id){ $('schedLink').value = pubLink(p.id); $('schedLinkBox').style.display = ''; return; } } catch(e){} $('schedLinkBox').style.display = 'none'; }
  $('btnPublishOpen').addEventListener('click', () => { if (!locked) return toast('Finalize the schedule first.', true); buildPubForm(); refreshLogoPrev(); showLink(); $('pubOverlay').classList.add('show'); });

  /* ---- public page logo ---- */
  const DEFAULT_LOGO = document.querySelector('header.top .brand-logo').src;
  function refreshLogoPrev(){ $('pubLogoPrev').src = S.pubLogo || DEFAULT_LOGO; $('btnLogoRemove').style.display = S.pubLogo ? '' : 'none'; }
  $('pubLogoFile').addEventListener('change', e => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    if (!/^image\//.test(f.type)) return toast('Choose an image file.', true);
    if (f.size > 8 * 1024 * 1024) return toast('That image is too large. Use one under 8 MB.', true);
    const url = URL.createObjectURL(f), img = new Image();
    img.onload = () => {
      const max = 160, r = Math.min(1, max / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * r)), h = Math.max(1, Math.round(img.height * r));
      const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(img, 0, 0, w, h);
      let out = c.toDataURL('image/png'); if (out.length > 200000) out = c.toDataURL('image/jpeg', 0.85);
      URL.revokeObjectURL(url); S.pubLogo = out; saveSettings(); refreshLogoPrev(); toast('Logo ready. Publish to apply it.');
    };
    img.onerror = () => { URL.revokeObjectURL(url); toast('Could not read that image.', true); };
    img.src = url;
  });
  $('btnLogoRemove').addEventListener('click', () => { S.pubLogo = ''; saveSettings(); refreshLogoPrev(); });
  function closePub(){ S = readPubForm(); saveSettings(); $('pubOverlay').classList.remove('show'); renderAll(); }
  $('btnPubClose').addEventListener('click', closePub);
  $('pubOverlay').addEventListener('mousedown', e => { if (e.target === $('pubOverlay')) closePub(); });
  $('btnCopyLink').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('schedLink').value); toast('Link copied.'); } catch(e){ $('schedLink').select(); } });
  async function currentSession(){
    const d = await db.collection(COL.session).doc('state').get(); const x = d.exists ? d.data() : {};
    if (!x.currentSessionId) throw new Error('No active session found in the queue.');
    return { id: x.currentSessionId, name: x.currentSessionName || '', date: x.currentSessionDate || '' };
  }
  $('btnSchedPublish').addEventListener('click', async () => {
    if (!right.length) return toast('The final list is empty. Transfer games first.', true);
    if (!locked) return toast('Finalize the schedule first, then publish.', true);
    applyFormSettings();
    const btn = $('btnSchedPublish'); btn.disabled = true;
    try {
      const sess = await currentSession(), sc = computeSchedule();
      const games = sc.games.map(g => { const m = sc.items[g.idx]; return { no: m.matchId, cat: m.cat, t1: m.t1, t2: m.t2, startMin: g.startMin }; });
      await db.collection(COL.publicSchedules).doc(sess.id).set({
        sessionId: sess.id, eventName: (S.publicTitle || '').trim() || S.eventName, dateText: S.dateText, venue: S.venue, footer: S.footer,
        logo: S.pubLogo || '', startMin: toMin(S.startTime), minutes: S.minutes, courts: S.courts, break: sc.brk || null, games,
        isCurrent: true, updatedAtMs: Date.now(), updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      });
      // Only this session is current: clear the mark on schedules from earlier sessions.
      try {
        const old = await db.collection(COL.publicSchedules).where('isCurrent', '==', true).get();
        const b = db.batch(); let n = 0;
        old.docs.forEach(d => { if (d.id !== sess.id){ b.update(d.ref, { isCurrent: false }); n++; } });
        if (n) await b.commit();
      } catch (e) { console.warn('Could not clear older schedules:', e); }
      try { localStorage.setItem(LS_PUB, JSON.stringify({ id: sess.id, at: Date.now() })); } catch(e){}
      showLink(); toast(`Published ${games.length} games. Est. finish ${fmtMin(sc.endMin)}.`);
    } catch (err) { toast('Could not publish: ' + err.message, true); }
    btn.disabled = false;
  });
  $('btnSchedUnpub').addEventListener('click', async () => {
    let id = null; try { const p = JSON.parse(localStorage.getItem(LS_PUB) || 'null'); id = p && p.id; } catch(e){}
    try { if (!id) id = (await currentSession()).id; } catch(e){ return toast(e.message, true); }
    if (!confirm('Take the public schedule offline? The link will stop working.')) return;
    try {
      await db.collection(COL.publicSchedules).doc(id).delete(); await db.collection(COL.publicStatus).doc(id).delete().catch(() => {}); await db.collection(COL.publicBoard).doc(id).delete().catch(() => {});
      try { localStorage.removeItem(LS_PUB); } catch(e){} showLink(); toast('Public schedule removed.');
    } catch (err) { toast('Could not unpublish: ' + err.message, true); }
  });

  document.addEventListener('keydown', e => { if (e.key === 'Escape') document.querySelectorAll('.overlay.show').forEach(o => o.classList.remove('show')); });

  /* ---- go ---- */
  restoreDraft(); renderAll(); loadQueue();
}

/* inline on*="…" handlers in the markup call these */
Object.assign(window, { startApp });
