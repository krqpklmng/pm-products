import { db as __db, firebase } from '../../shared/firebase.js';
import { COL } from '../../shared/collections.js';
import { APP } from '../../shared/config.js';
import '../../shared/game-timer.js';
/* ATMOS mark, shown small at the right end of the TV header */
const ATMOS_WORD = '<div class="atmos-word"><svg width="16" height="16" viewBox="0 0 44 44" fill="none" aria-hidden="true"><circle cx="22" cy="22" r="19" stroke="#6CC144" stroke-width="3"/><circle cx="22" cy="22" r="11" stroke="#6CC144" stroke-opacity=".55" stroke-width="2.5"/><circle cx="38" cy="14" r="5" fill="#6CC144"/></svg>ATMOS</div>';

/* ================= Firebase ================= */
const db = __db;

/* ================= helpers ================= */
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nm = a => (a || []).map(p => esc(p.name)).join(' &amp; ');
const fmt = sec => { sec = Math.max(0, Math.floor(sec)); const h = Math.floor(sec/3600), m = Math.floor(sec%3600/60), s = sec%60, p = n => String(n).padStart(2,'0'); return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`; };

/* Themes: dark, light. The admin can pin one (📺 TV header → TV theme); otherwise the corner switch cycles them on this TV. */
const THEMES = ['dark','light'], THEME_ICON = { dark:'🌙', light:'☀️' };
let localTheme = THEMES.includes(localStorage.getItem('pkl-tv-theme')) ? localStorage.getItem('pkl-tv-theme') : 'dark';
function applyTheme(){
  let pinned = '';
  try { if (ds.tvHeader && THEMES.includes(ds.tvHeader.theme)) pinned = ds.tvHeader.theme; } catch (e) { /* settings not loaded yet */ }
  const t = pinned || localTheme;
  document.documentElement.setAttribute('data-theme', t); $('#tk').textContent = THEME_ICON[t];
  $('#tg').title = pinned ? 'Theme is set from the admin (TV header)' : 'Change theme';
}
applyTheme();
$('#tg').addEventListener('click', () => { localTheme = THEMES[(THEMES.indexOf(localTheme) + 1) % THEMES.length]; localStorage.setItem('pkl-tv-theme', localTheme); applyTheme(); });

/* ================= live data ================= */
let ms = [], bk = {}, bkCourts = {}, ses = {}, ds = {}, tvLogo = null, prevOn = null, umpLive = {};
let COURTS = Number(localStorage.getItem('pkl-tv-courts')) || 4;
if (COURTS < 1 || COURTS > 5) COURTS = 4;

db.collection(COL.matches).onSnapshot(snap => {
  ms = snap.docs.map(d => ({ id:d.id, ...d.data() })).sort((a,b) => (a.order || 0) - (b.order || 0));
  R();
}, err => console.error(err));
db.collection(COL.buckets).onSnapshot(snap => {
  bk = {}; bkCourts = {}; snap.docs.forEach(d => { bk[d.id] = d.data().name || ''; bkCourts[d.id] = Array.isArray(d.data().courts) ? d.data().courts.map(Number) : []; });
  R();
}, err => console.error(err));
db.collection(COL.session).doc('state').onSnapshot(doc => {
  ses = doc.exists ? doc.data() : {};
  const cc = Number(ses.courtCount), n = (cc >= 1 && cc <= 5) ? Math.floor(cc) : 4;
  if (n !== COURTS) { COURTS = n; localStorage.setItem('pkl-tv-courts', String(n)); }
  R();
}, err => console.error(err));
/* The admin app publishes the meet score (and the show-queue / leaderboard switches) here */
db.collection(COL.events).doc('displaySettings').onSnapshot(doc => {
  ds = doc.exists ? doc.data() : {};
  applyTheme(); R(); renderLB(); renderSponsors(); renderImage();
}, err => console.error(err));

/* ================= render ================= */
function R(){
  /* 'meet' = current admin; 'battle' = written by an outdated admin, ignored once 'meet' exists */
  const bt = ('meet' in ds ? ds.meet : ds.battle) || null, n = COURTS, showQ = ds.showQueue !== false;
  const bset = new Set(bt ? String(bt.buckets || bt.bucket || '').split(',').filter(Boolean) : []);
  const swp = new Set(bt ? String(bt.swap || '').split(',').filter(Boolean) : []);
  const isB = m => bset.has(m.bucket);
  const cls = (m, n) => 'i' + (swp.has(m.bucket) ? 3 - n : n);   // a category that lists the teams the other way round keeps each club's colour
  const on = ms.filter(m => m.status === 'playing' || m.status === 'assigned');
  const q = ms.filter(m => m.status === 'waiting' || m.status === 'onhold');
  const sessionName = ses.currentSessionName || '';

  let head;
  if (bt) {
    const p1 = Number(bt.p1) || 0, p2 = Number(bt.p2) || 0;
    /* new admin: total = meet points in play (points per win × matches, all Team Battle categories); old admin: count games */
    const N = bt.totalIsPoints ? Math.max(Number(bt.total) || 0, p1 + p2) : Math.max(Number(bt.total) || 0, ms.length + p1 + p2), W = Math.floor(N / 2) + 1;
    const fin = N && (p1 >= W || p2 >= W);
    const allDone = N && p1 + p2 >= N;
    const lead = !N ? 'Waiting for matches'
      : fin ? `${esc(p1 >= W ? bt.name1 : bt.name2)} wins the meet!`
      : (allDone && p1 === p2) ? 'The meet ends in a tie'
      : p1 === p2 ? `Tied · ${W} points to win`
      : `${esc(p1 > p2 ? bt.name1 : bt.name2)} leads by ${Math.abs(p1 - p2)} · ${W} points to win`;
    head = `<h1>Dual Meet: ${esc(bt.name1)} vs ${esc(bt.name2)}</h1>${sessionName ? `<div class="sub">${esc(sessionName)}</div>` : ''}
      <div class="sc"><div class="tm"><b style="border-color:var(--c1)">${esc(bt.name1)}</b></div>
        <div class="n"><span style="color:var(--c1)">${p1}</span><em>:</em><span style="color:var(--c2)">${p2}</span></div>
        <div class="tm r"><b style="border-color:var(--c2)">${esc(bt.name2)}</b></div></div>
      <div class="tug"><i class="f1" style="width:${N ? p1 / N * 100 : 0}%"></i><i class="f2" style="width:${N ? p2 / N * 100 : 0}%"></i></div>
      <div class="lead">${lead}</div>`;
    document.title = `${bt.name1} vs ${bt.name2} — ATMOS`;
  } else {
    const th = ds.tvHeader || {}, title = (th.title || '').trim() || 'ATMOS', sub = (th.sub || '').trim() || sessionName;
    head = `<div><h1>${esc(title)}</h1>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</div><div class="now" id="nowClk"></div>${ATMOS_WORD}`;
    document.title = sub ? `${sub} — ${title}` : title;
  }

  poHead = { title: ((ds.tvHeader || {}).title || '').trim() || 'ATMOS', sub: ((ds.tvHeader || {}).sub || '').trim() || sessionName };
  /* a match newly on a court gets the "called" moment (not on first load) */
  const called = new Set();
  const onNow = {}; on.forEach(m => { onNow[m.court] = m.id; });
  if (prevOn) Object.keys(onNow).forEach(c => { if (prevOn[c] !== onNow[c]) called.add(onNow[c]); });
  prevOn = onNow;

  const cfg = tvTimer(), split = n === 4;
  const pair = a => (a || []).map(p => esc(p.name)).join('<span class="amp">&amp;</span>');
  const court = c => {
    const m = on.find(x => x.court === c), num = `<div class="num"><small>Court</small>${c}</div>`;
    if (!m) return split
      ? `<div class="crt open"><div class="chead">${num}</div><div class="open-txt">Open</div></div>`
      : `<div class="crt open">${num}<div class="open-txt">Open</div><div></div></div>`;
    const tb = isB(m), t1 = tb ? ' ' + cls(m, 1) : '', t2 = tb ? ' ' + cls(m, 2) : '';
    const clock = `<div class="clock" data-mid="${m.id}"><b></b><span></span></div>`, prog = `<div class="prog"><i></i></div>`;
    const c0 = (called.has(m.id) ? ' called' : '') + (m.playoff ? ' po-crt' : '');
    const pt = m.playoff ? `<span class="ptag">🏆 ${esc(m.playoff.label)}${m.playoff.bestOf > 1 ? ' · Game ' + m.playoff.game : ''}</span>` : '';
    /* live score (umpire app): shown when Tab 6 says so and the game is on */
    const tvMode = (ds.mobile && ds.mobile.enabled && (ds.mobile.tvScores || 'both')) || 'off', U0 = umpLive[String(c)];
    const L = U0 && U0.matchDocId === m.id && U0.started && m.status === 'playing' ? U0 : null;
    const showSc = !!L && (tvMode === 'score' || tvMode === 'both'), showSv = !!L && (tvMode === 'serve' || tvMode === 'both');
    const sc = k => showSc ? `<div class="lsc${(k === 1 ? L.s1 > L.s2 : L.s2 > L.s1) ? ' ahead' : ''}">${k === 1 ? L.s1 : L.s2}</div>` : '';
    const ballOf = k => showSv || showSc ? `<i class="ball${showSv && L.serving === k ? ' on' : ''}"></i>` : '';
    if (!split) return `<div class="crt${c0}" data-mid="${m.id}">${num}<div class="teams">${pt}<div class="tline">${ballOf(1)}<div class="team${t1}">${pair(m.team1)}</div>${sc(1)}</div><div class="tline">${ballOf(2)}<div class="team${t2}">${pair(m.team2)}</div>${sc(2)}</div></div>${clock}${prog}</div>`;
    const one = (p, k) => `<div class="team${k}">${esc(p.name)}</div>`;
    const block = (k, ps, cl) => `<div class="tblock">${ballOf(k)}<div class="names">${(ps || []).map(p => one(p, cl)).join('')}</div>${sc(k)}</div>`;
    return `<div class="crt${c0}" data-mid="${m.id}"><div class="chead">${num}${clock}</div><div class="teams">${pt}${block(1, m.team1, t1)}<div class="vs">vs</div>${block(2, m.team2, t2)}</div>${prog}</div>`;
  };

  /* estimated start (admin: TV header → Show estimated time), time only */
  const showEta = cfg.enabled && !!(ds.tvHeader && ds.tvHeader.showEta);
  const est = showEta ? GameTimer.estimateStarts({ courts: Array.from({ length:n }, (_, i) => i + 1), active: on, queue: q, cfg, now: Date.now(),
    allowsCourt: (b, c) => { const l = (bkCourts[b] || []).filter(x => x <= n); return !l.length || l.includes(c); } }) : {};
  const etaTxt = m => {
    if (m.status === 'onhold') return 'On hold';
    const e = est[m.id]; if (!e) return '';
    const mins = Math.round((e.startAt - Date.now()) / 60000);
    return mins < 1 ? 'Now' : `~${mins} min`;
  };
  const queue = showQ ? `<aside class="next"><h2>Up next <em>${q.length} waiting</em></h2><div class="q" id="ql">${q.map((m, k) => {
      const tb = isB(m), eta = showEta || m.status === 'onhold' ? etaTxt(m) : '';
      return `<div class="qi${k === 0 && m.status !== 'onhold' ? ' first' : ''}${m.status === 'onhold' ? ' hold' : ''}"><div class="qpos">${k + 1}</div>
        <div class="who">${m.playoff || (Object.keys(bk).length > 1 && bk[m.bucket]) ? `<div class="cat">${m.playoff ? `<span class="ptag">🏆 ${esc(m.playoff.code)}${m.playoff.bestOf > 1 ? ' G' + m.playoff.game : ''}</span>` : ''}${esc(bk[m.bucket] || '')}</div>` : ''}<div class="t${tb ? ' ' + cls(m, 1) : ''}">${pair(m.team1)}</div><div class="t${tb ? ' ' + cls(m, 2) : ''}">${pair(m.team2)}</div></div>${eta ? `<div class="eta">${eta}</div>` : '<div></div>'}</div>`;
    }).join('') || '<div class="q-empty">Queue is empty</div>'}</div></aside>` : '';

  const rowsSz = { 1:['10vh','14vh'], 2:['7.4vh','10vh'], 3:['5.8vh','8vh'], 5:['4.5vh','6.6vh'] }[n] || ['4.5vh','6.6vh'];   // one name size per layout
  const body = split
    ? `<div class="main split${showQ ? '' : ' noq'}"><div class="col" style="grid-template-rows:repeat(2,minmax(0,1fr))">${court(1)}${court(2)}</div>${queue}<div class="col" style="grid-template-rows:repeat(2,minmax(0,1fr))">${court(3)}${court(4)}</div></div>`
    : `<div class="main rows${showQ ? '' : ' noq'}" style="--nsz:${rowsSz[0]};--csz:${rowsSz[1]}"><div class="col" style="grid-template-rows:repeat(${n},minmax(0,1fr))">${Array.from({ length:n }, (_, i) => court(i + 1)).join('')}</div>${queue}</div>`;

  $('#o').innerHTML = `<header class="top${bt ? '' : ' plain'}">${tvLogo && tvLogo.url ? `<img class="logo" alt="" src="${tvLogo.url}">` : ''}${head}</header>${body}`;
  fitNames(); fitQ(); tick();
  renderPO();
}
function tvTimer(){ return GameTimer.normalize(ds.gameTimer); }
/* clocks + progress line, every second, computed here from warmupEndsAt / startedAt */
let lastPh = {};
function tick(){
  const cfg = tvTimer(), now = Date.now(), G = cfg.gameMin * 60, F = GameTimer.formatClock;
  let rerender = false;
  document.querySelectorAll('.crt[data-mid]').forEach(row => {
    const id = row.dataset.mid, m = ms.find(x => x.id === id), ul = m && umpLive[String(m.court)], live = ul && ul.matchDocId === id ? ul : undefined;
    const ck = m ? GameTimer.clockFor(m, cfg, now, live) : { phase:'none' };
    if (lastPh[id] && lastPh[id] !== ck.phase) rerender = true;
    lastPh[id] = ck.phase;
    const b = row.querySelector('.clock b'), sp = row.querySelector('.clock span'), bar = row.querySelector('.prog i');
    ['w1','w2','fin','over','warm','to','pz'].forEach(c => row.classList.remove(c));
    if (ck.phase === 'warmup') {
      row.classList.add('warm'); b.textContent = F(ck.secs); sp.textContent = 'Warm-up';
      bar.style.width = Math.max(0, 100 - ck.secs / Math.max(1, cfg.warmupSec) * 100) + '%';
    } else if (ck.phase === 'ready') {
      row.classList.add('warm'); b.textContent = 'Ready'; sp.textContent = 'Warm-up done'; bar.style.width = '100%';
    } else if (ck.phase === 'playing' && ck.paused) {
      /* umpire called a timeout or paused: the game timer stands still */
      const who = (ck.pauseTeam === 2 ? m.team2 : m.team1 || []).map(p => p.name).join(' & ');
      if (ck.paused === 'timeout') { row.classList.add('to'); b.textContent = F(ck.pauseLeft); sp.textContent = 'Timeout · ' + who; }
      else { row.classList.add('pz'); b.textContent = F(ck.secs); sp.textContent = 'Paused'; }
      bar.style.width = cfg.enabled ? Math.min(100, ck.secs / G * 100) + '%' : '0%';
    } else if (ck.phase === 'playing') {
      const lv = cfg.enabled ? ck.level : 'normal';
      if (lv !== 'normal') row.classList.add(lv === 'warn1' ? 'w1' : lv === 'warn2' ? 'w2' : lv === 'final' ? 'fin' : 'over');
      b.textContent = F(ck.secs);                       // keeps counting past the game length; red = over
      sp.textContent = cfg.enabled ? 'of ' + F(G) : 'Playing';
      bar.style.width = cfg.enabled ? Math.min(100, ck.secs / G * 100) + '%' : '0%';
    } else { b.textContent = ''; sp.textContent = 'Waiting to start'; bar.style.width = '0%'; }
  });
  const nc = document.getElementById('nowClk');
  if (nc) nc.textContent = new Date().toLocaleTimeString([], { hour:'numeric', minute:'2-digit' });
  const pc = document.getElementById('poClk');
  if (pc) pc.textContent = new Date().toLocaleTimeString([], { hour:'numeric', minute:'2-digit' });
  if (rerender) R();
}
setInterval(tick, 1000);
/* names: one size for every court (set by the layout); a name that doesn't fit is cut with … */
function fitNames(){}
/* the queue shows as many items as fit; the rest are hidden */
function fitQ(){
  const l = document.getElementById('ql'); if (!l) return;
  const kids = [...l.children]; kids.forEach(k => k.style.display = '');
  const H = l.clientHeight;
  kids.forEach(k => { if (k.offsetTop - l.offsetTop + k.offsetHeight > H + 1) k.style.display = 'none'; });
}
addEventListener('resize', () => { fitNames(); fitQ(); });
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { fitNames(); fitQ(); });

/* ================= leaderboard popup (admin: "Show leaderboard") ================= */
function renderLB(){
  const ov = $('#lbOv'), lb = ds.leaderboard;
  if (!lb || !lb.show) { ov.classList.remove('show'); return; }
  const buckets = (lb.buckets || []).slice(0, 3);
  $('#lbSub').textContent = (lb.sessionName ? lb.sessionName + ' · ' : '') + 'Top 5 per category';
  const cols = $('#lbCols');
  cols.style.gridTemplateColumns = `repeat(${Math.max(1, buckets.length)}, 1fr)`;
  cols.innerHTML = buckets.map(b => `<div class="lb-col"><h3>${esc(b.name)}</h3>${(b.rows && b.rows.length)
    ? b.rows.map(r => `<div class="lb-row"><div class="lb-rank">${r.rank}</div><div class="lb-name">${esc(r.name)}</div><div class="lb-stat"><b>${r.w}</b> W<br>${r.pf} pts</div></div>`).join('')
    : '<div class="lb-empty">No results yet</div>'}</div>`).join('');
  ov.classList.add('show');
}

/* ================= static image (admin: "Show Image") ================= */
let tvImg = null;
/* live scores from the umpire app (open collection pklmng-umpire, one doc per court) */
db.collection(COL.umpire).onSnapshot(snap => { umpLive = {}; snap.forEach(d => { umpLive[d.id] = d.data(); }); R(); }, err => console.warn(err));
/* TV header logo (uploaded in the admin: 📺 TV header) */
db.collection(COL.events).doc('tvLogo').onSnapshot(d => { tvLogo = d.exists ? d.data() : null; R(); }, err => console.error(err));
db.collection(COL.events).doc('tvImage').onSnapshot(d => { tvImg = d.exists ? d.data() : null; renderImage(); }, err => console.error(err));
function renderImage(){
  const s = ds.tvImage || {}, ov = $('#imgOv'), im = $('#imgTv');
  const on = !!(s.show && tvImg && tvImg.url);
  if (on && im.getAttribute('src') !== tvImg.url) im.src = tvImg.url;
  ov.classList.toggle('show', on);
}

/* ================= sponsor showcase (admin: "Show Sponsors") =================
   Plays sponsors-tv.html once over everything, then hides itself and tells the admin it's done. */
const SP_DONE_KEY = 'pkl-tv-sponsor-done';
let spPlaying = 0;
function stopSponsors(){ spPlaying = 0; const ov = $('#spOv'); ov.classList.remove('show'); ov.innerHTML = ''; }
function renderSponsors(){
  const s = ds.sponsorShow || {}, id = Number(s.playId) || 0;
  if (!s.show || !id) { if (spPlaying) stopSponsors(); return; }
  if (id === spPlaying) return;
  if (String(id) === localStorage.getItem(SP_DONE_KEY)) return;   // this TV already played it (e.g. page was reloaded)
  if (Date.now() - id > 30 * 60 * 1000) return;                     // left on from long ago
  spPlaying = id;
  const ov = $('#spOv'), f = document.createElement('iframe');
  f.src = 'sponsors-tv.html?once=1&t=' + id; f.allow = 'autoplay; fullscreen';
  ov.innerHTML = ''; ov.appendChild(f); ov.classList.add('show');
}
addEventListener('message', e => {
  const f = document.querySelector('#spOv iframe');
  if (!f || e.source !== f.contentWindow || !e.data || e.data.type !== 'sponsorShowDone') return;
  const id = spPlaying; if (!id) return;
  try { localStorage.setItem(SP_DONE_KEY, String(id)); } catch (err) {}
  stopSponsors();
  /* flip the admin button back to "Show Sponsors" (only if no newer showcase was started) */
  const ref = db.collection(COL.events).doc('displaySettings');
  db.runTransaction(async t => {
    const d = await t.get(ref), cur = ((d.exists && d.data()) || {}).sponsorShow || {};
    if (cur.show && Number(cur.playId) === id) t.set(ref, { sponsorShow: { show: false, playId: id } }, { merge: true });
  }).catch(err => console.warn('Could not reset Show Sponsors:', err.message));
});


/* ================= Playoffs bracket (admin: Tab 4 → "Show bracket on TV") =================
   The admin publishes the bracket (names and scores) in displaySettings.playoffs; which games are
   on a court or in the queue comes live from pklmng-matches (m.playoff), scores from the umpire app. */
const PO_ROUNDS = { 16:['Round of 16','Quarterfinals','Semifinals','Final'], 8:['Quarterfinals','Semifinals','Final'], 4:['Semifinals','Final'] };
const PO_SHORT = { 'Round of 16':'R16', 'Quarterfinals':'QF', 'Semifinals':'SF', 'Final':'F' };
let poHead = { title:'', sub:'' };
function poCode(size, r, i){ const c = PO_SHORT[PO_ROUNDS[size][r]]; return c === 'F' ? 'Final' : c + (c === 'R16' ? '-' : '') + (i + 1); }
function renderPO(){
  const ov = $('#poOv'), P = ds.playoffs;
  if (!P || !P.show || !PO_ROUNDS[P.size] || !P.matches) { ov.classList.remove('show'); ov.innerHTML = ''; return; }
  const R = PO_ROUNDS[P.size], nR = R.length, bo = P.bestOf || [];
  const liveOf = key => ms.find(m => m.playoff && m.playoff.bucket === P.bucket && m.playoff.key === key && ['waiting','onhold','assigned','playing'].includes(m.status));
  const K = (r, i) => r < 0 ? '3rd' : r + '-' + i, M = (r, i) => P.matches[K(r, i)] || {};
  const names = t => t === 'BYE' ? '<span class="bye">BYE</span>' : (t || []).map(n => `<span>${esc(n)}</span>`).join('');
  const card = (r, i, fin) => {
    const m = M(r, i), q = liveOf(K(r, i)), onCourt = q && (q.status === 'assigned' || q.status === 'playing');
    const U = onCourt ? umpLive[String(q.court)] : null, L = U && U.matchDocId === q.id && U.started && q.status === 'playing' ? U : null;
    const games = (m.games || []).map(g => [g.s1, g.s2]);
    if (L) games.push([Number(L.s1) || 0, Number(L.s2) || 0]);
    let tag = '';
    if (onCourt) tag = `<span class="tag live">● ${q.status === 'playing' ? 'LIVE' : 'ON'} · CT ${q.court}</span>`;
    else if (q) tag = `<span class="tag q">${q.status === 'onhold' ? 'ON HOLD' : 'IN QUEUE'}</span>`;
    const row = k => {
      const t = m[k];
      if (!t) return `<div class="row"><div class="nm tbd">${r < 0 ? 'Loser of ' + poCode(P.size, nR - 2, k === 'b' ? 1 : 0) : 'Winner of ' + (r ? poCode(P.size, r - 1, i * 2 + (k === 'b' ? 1 : 0)) : '—')}</div></div>`;
      const cls = m.winner && !m.bye ? (m.winner === k ? 'win' : 'lose') : (m.bye && m.winner === k ? 'win' : '');
      const sc = games.map((g, x) => { const me = k === 'a' ? g[0] : g[1], op = k === 'a' ? g[1] : g[0], cur = L && x === games.length - 1;
        return `<i class="${cur ? 'cur' : me > op ? 'w' : ''}">${me}</i>`; }).join('');
      const ball = L ? `<span class="ball ${(k === 'a' ? 1 : 2) === Number(L.serving) ? 'on' : ''}"></span>` : '';
      return `<div class="row ${cls}">${ball}<div class="nm">${names(t)}</div><div class="sc">${sc}</div></div>`;
    };
    const b = r < 0 ? (P.thirdBo || 1) : (bo[r] || 1);
    let series = '';
    if ((fin || r < 0) && b > 1) {
      const wa = (m.games || []).filter(g => g.s1 > g.s2).length, wb = (m.games || []).filter(g => g.s2 > g.s1).length, need = Math.ceil(b / 2);
      series = `<div class="po-series"><b>BEST OF ${b}</b>${Array.from({ length: b }, (_, x) => `<i class="${x < wa + wb ? 'on' : ''}"></i>`).join('')}</div>`;
      if (wa >= need || wb >= need) series = `<div class="po-series"><b>WON ${Math.max(wa, wb)}–${Math.min(wa, wb)}</b></div>`;
    }
    return `<div class="po-m ${onCourt ? 'live' : ''} ${r < 0 ? 'third' : ''}"><div class="mh"><span>${r < 0 ? '3rd Place' : poCode(P.size, r, i)}${b > 1 ? ' · Best of ' + b : ''}</span>${tag}</div>${row('a')}${row('b')}${series}</div>`;
  };
  const half = side => {
    let h = `<div class="po-half ${side}">`;
    for (let r = 0; r < nR - 1; r++){
      const cnt = P.size / 2 ** (r + 1) / 2, st = side === 'left' ? 0 : cnt;
      const lbl = P.size === 16 ? R[r].replace('Quarterfinals', 'Quarters').replace('Semifinals', 'Semis') : R[r];
      h += `<div class="po-rcol ${r ? 'inner' : ''}"><div class="po-rhead">${lbl} <small>· Bo${bo[r] || 1}</small></div><div class="po-rbody">`;
      for (let p = 0; p < cnt; p += 2){
        h += `<div class="po-pair ${cnt - p < 2 ? 'single' : ''}">`;
        for (let j = p; j < Math.min(p + 2, cnt); j++) h += `<div class="po-sw">${card(r, st + j)}</div>`;
        h += `</div>`;
      }
      h += `</div></div>`;
    }
    return h + `</div>`;
  };
  const f = M(nR - 1, 0), champ = f.winner && Array.isArray(f[f.winner]) ? f[f.winner].join(' & ') : '';
  /* the stage: the earliest round that still has a match without a winner */
  let stage = '';
  for (let r = 0; r < nR && !stage; r++) for (let i = 0; i < P.size / 2 ** (r + 1); i++) if (!M(r, i).winner) { stage = R[r]; break; }
  const stTxt = champ ? 'Champion decided' : (stage === 'Final' ? 'Final' : (stage || R[0]) + ' in progress');
  /* ticker: this bracket's games on court, then in the queue */
  const mine = ms.filter(m => m.playoff && m.playoff.bucket === P.bucket);
  const nm2 = a => (a || []).map(p => esc(p.name)).join(' &amp; ');
  const it = [
    ...mine.filter(m => m.status === 'playing' || m.status === 'assigned').map(m => { const U = umpLive[String(m.court)], L = U && U.matchDocId === m.id && U.started ? U : null;
      return `<span class="it"><em>Court ${m.court} · ${esc(m.playoff.label)}</em>${nm2(m.team1)} ${L ? `<b>${Number(L.s1) || 0} – ${Number(L.s2) || 0}</b>` : 'vs'} ${nm2(m.team2)}</span>`; }),
    ...mine.filter(m => m.status === 'waiting').map(m => `<span class="it"><em>In queue · ${esc(m.playoff.label)}</em>${nm2(m.team1)} vs ${nm2(m.team2)}</span>`)
  ];
  ov.className = 'n' + P.size + ' show';
  ov.innerHTML = `<header class="top plain">${tvLogo && tvLogo.url ? `<img class="logo" alt="" src="${tvLogo.url}">` : ''}<div><h1>${esc(poHead.title)}</h1>${poHead.sub ? `<div class="sub">${esc(poHead.sub)}</div>` : ''}</div><div class="now" id="poClk"></div>${ATMOS_WORD}</header>
    <div class="po"><div class="po-title"><span class="k">Playoffs</span><span class="cat">${esc(P.bucketName || '')}</span><span class="st">${stTxt}</span></div>
    <div class="po-br">${half('left')}
      <div class="po-center ${nR === 1 ? 'solo' : ''}"><div class="ft">🏆 Final</div><div class="fb">Best of ${bo[nR - 1] || 1}</div><div class="po-sw">${card(nR - 1, 0, true)}</div>
        <div class="po-champ"><div class="ck">Champion</div><div class="cb ${champ ? 'on' : ''}">${champ ? esc(champ) : 'To be decided'}</div></div>
        ${P.third && P.matches['3rd'] ? `<div class="po-third"><div class="tk">🥉 Battle for 3rd${(P.thirdBo || 1) > 1 ? ' · Best of ' + P.thirdBo : ''}</div><div class="po-sw">${card(-1, 0)}</div></div>` : ''}</div>
      ${half('right')}</div>
    ${it.length ? `<div class="po-ticker"><span class="lbl">Now</span>${it.join('<span class="sep">|</span>')}</div>` : ''}</div>`;
  const c = document.getElementById('poClk'); if (c) c.textContent = new Date().toLocaleTimeString([], { hour:'numeric', minute:'2-digit' });
}
function showChampion(d){
  const p = d.playoff, w = d.winner === 'team1' ? d.team1 : d.team2, l = d.winner === 'team1' ? d.team2 : d.team1;
  const sa = p.seriesA || 0, sb = p.seriesB || 0;
  const cols = ['#ffc43d','#2ef59a','#4fb4ff','#ff8a1f','#fff'];
  $('#champOv').innerHTML = `<div class="conf">${Array.from({ length: 44 }, (_, i) => `<i style="left:${(i * 37) % 100}%;background:${cols[i % 5]};animation-duration:${3 + (i % 5) * .7}s;animation-delay:-${((i * .31) % 4).toFixed(2)}s"></i>`).join('')}</div>
    <div class="pop"><div class="tro">🏆</div><div class="k">Champions</div><div class="cb">${esc(p.bucketName || '')} · Playoffs</div>
      <div class="cw">${esc(w.join(' & '))}</div>
      <div class="cd">def. <b>${esc(l.join(' & '))}</b>${(p.bestOf || 1) > 1 ? ` · won ${Math.max(sa, sb)}–${Math.min(sa, sb)}` : ''}</div>
      <div class="cg">${(p.games || [{ s1: d.score1, s2: d.score2 }]).map(g => `<span>${d.winner === 'team1' ? g.s1 : g.s2}–${d.winner === 'team1' ? g.s2 : g.s1}</span>`).join('')}</div></div>`;
  const ov = $('#champOv'); ov.classList.add('show'); setTimeout(() => ov.classList.remove('show'), 12000);
}

/* ================= call / winner popups ================= */
let evReady = false, lastEv = null;
db.collection(COL.events).orderBy('createdAt', 'desc').limit(1).onSnapshot(snap => {
  if (snap.empty) { evReady = true; return; }
  const doc = snap.docs[0], d = doc.data();
  if (!d.createdAt) return;                       // server timestamp still pending
  if (!evReady) { evReady = true; lastEv = doc.id; return; }
  if (doc.id === lastEv) return;
  lastEv = doc.id;
  if (Date.now() - d.createdAt.toMillis() > 15000) return;
  if (d.type === 'call') {
    $('#callCourt').textContent = `Court ${d.court}`;
    $('#callTeams').innerHTML = `${esc(d.team1.join(' & '))}<br><span style="color:var(--m);font-size:.6em;">vs</span><br>${esc(d.team2.join(' & '))}`;
    const ov = $('#callOv'); ov.classList.add('show'); setTimeout(() => ov.classList.remove('show'), 5000);
  } else if (d.type === 'winner' && d.playoff && d.playoff.champion) {
    showChampion(d);
  } else if (d.type === 'winner') {
    const t1 = d.team1.join(' & '), t2 = d.team2.join(' & ');
    const wp = $('#winPath'), P = d.playoff;
    if (P) {
      const nxt = P.nextRound === 'Final' ? 'the Final' : 'the ' + P.nextRound;
      const sa = d.winner === 'team1' ? P.seriesA : P.seriesB, sb = d.winner === 'team1' ? P.seriesB : P.seriesA;
      wp.innerHTML = P.decided && P.thirdPlace ? `<span class="from">${esc(P.label)}</span><span class="arr">➜</span><span class="to">🥉 3rd Place</span>`
        : P.decided ? `<span class="from">${esc(P.label)}</span><span class="arr">➜</span><span class="to">Advances to ${esc(nxt)}</span>`
        : `<span class="from">${esc(P.label)} · Game ${P.game}</span><span class="arr">➜</span><span class="to">Series ${sa}–${sb}</span>`;
      wp.classList.add('show');
    } else { wp.classList.remove('show'); wp.innerHTML = ''; }
    $('#winCourt').textContent = `Court ${d.court}`;
    $('#winTeams').innerHTML = `${esc(t1)} <span style="color:var(--m);font-size:.5em;">vs</span> ${esc(t2)}`;
    $('#winScore').textContent = `${d.score1} – ${d.score2}`;
    $('#winName').textContent = d.winner === 'team1' ? t1 : t2;
    const ov = $('#winOv'); ov.classList.add('show'); setTimeout(() => ov.classList.remove('show'), 5000);
  }
}, err => console.error(err));

R();

/* inline on*="…" handlers in the markup call these */
Object.assign(window, { applyTheme, R, tvTimer, tick, fitNames, fitQ, renderLB, renderImage, stopSponsors, renderSponsors, poCode, renderPO, showChampion, $, esc, nm, fmt });
