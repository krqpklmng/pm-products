import { db as __db, firebase } from '../../shared/firebase.js';
import { COL } from '../../shared/collections.js';
import { APP } from '../../shared/config.js';

(function(){
  const db = __db;
  try { db.settings({ experimentalAutoDetectLongPolling: true, merge: true }); } catch(e){}
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

  const DEFAULT_LOGO = document.getElementById('brandImg').src;
  let sched = null, status = {}, selCats = new Set(), query = '', events = [], curId = null, unsubS = null, unsubT = null;

  /* ---------- helpers ---------- */
  function fmtMin(m){ m = ((Math.round(m) % 1440) + 1440) % 1440; const h = Math.floor(m / 60), mm = m % 60; return `${h % 12 || 12}:${String(mm).padStart(2,'0')} ${h < 12 ? 'AM' : 'PM'}`; }
  const fmtMs = ms => new Date(ms).toLocaleTimeString([], { hour:'numeric', minute:'2-digit' });
  const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const words = s => fold(s).match(/[a-z0-9]+/g) || [];
  function lev(a, b){
    if (a === b) return 0; const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
    let prev = Array.from({ length:n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++){ const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j-1] + 1, prev[j-1] + (a[i-1] === b[j-1] ? 0 : 1)); prev = cur; }
    return prev[n];
  }
  function tokMatch(q, t){
    if (t.startsWith(q)) return true;
    if (q.length >= 3 && t.includes(q)) return true;
    const tol = q.length >= 7 ? 2 : q.length >= 4 ? 1 : 0; if (!tol) return false;
    return lev(q, t.slice(0, q.length)) <= tol || lev(q, t) <= tol;
  }
  const qTokens = () => words(query);
  function gameMatches(g, toks){
    if (!toks.length) return true;
    const ws = words([g.no, ...(g.t1 || []), ...(g.t2 || [])].join(' '));
    return toks.every(q => ws.some(t => tokMatch(q, t)));
  }
  function hl(text, toks){
    const s = String(text || ''); if (!toks.length) return esc(s);
    return s.split(/([A-Za-z0-9\u00C0-\u024F]+)/).map((p, i) => (i % 2 && toks.some(q => tokMatch(q, fold(p)))) ? `<mark>${esc(p)}</mark>` : esc(p)).join('');
  }

  /* ---------- load: the current session only ----------
     1) The live queue's session (pklmng-session/state), when this page is allowed to read it.
     2) Otherwise the schedule the scheduler marked isCurrent when it last published.
     Schedules from past or other sessions are never shown, even with an old ?e= link. */
  const urlId = new URLSearchParams(location.search).get('e');
  let unsubCur = null, noticeShown = false;
  function setLive(ok, txt){ $('liveDot').classList.toggle('off', !ok); $('liveTxt').textContent = txt; }
  function useCurrent(id){
    if (!id){ if (unsubS) unsubS(); if (unsubT) unsubT(); unsubS = unsubT = null; curId = null; sched = null; return emptyAll(); }
    if (urlId && urlId !== id && !noticeShown){ noticeShown = true; $('note').hidden = false; }
    if (id !== curId) open(id);
  }
  let unsubM = null;
  function watchMarked(){
    if (unsubM) return;
    unsubM = db.collection(COL.publicSchedules).where('isCurrent', '==', true).onSnapshot(snap => {
      const docs = snap.docs.slice().sort((a, b) => (b.data().updatedAtMs || 0) - (a.data().updatedAtMs || 0));
      useCurrent(docs.length ? docs[0].id : null);
    }, fail);
  }
  function init(){
    unsubCur = db.collection(COL.session).doc('state').onSnapshot(s => {
      const id = s.exists ? (s.data().currentSessionId || null) : null;
      if (id){ if (unsubM){ unsubM(); unsubM = null; } useCurrent(id); } else watchMarked();
    }, () => watchMarked());
  }
  function fail(err){
    setLive(false, 'Offline');
    $('evSub').textContent = '';
    $('table').innerHTML = `<div class="empty"><b>The schedule isn’t available right now</b>${err && err.code === 'permission-denied' ? 'It hasn’t been published yet.' : 'Check your connection and try again.'}</div>`;
  }
  function emptyAll(){
    setLive(false, 'No schedule yet'); $('evSub').textContent = ''; $('tools').hidden = true; $('stats').innerHTML = ''; $('upd').textContent = '';
    $('table').innerHTML = '<div class="empty"><b>No schedule for today’s session yet</b>Check back soon.</div>';
  }

  function open(id){
    if (unsubS) unsubS(); if (unsubT) unsubT();
    curId = id; sched = null; status = {}; selCats.clear();
    $('tabBoard').href = 'scoreboard.html?e=' + encodeURIComponent(id);
    try { history.replaceState(null, '', '?e=' + encodeURIComponent(id)); } catch(e){}
    unsubS = db.collection(COL.publicSchedules).doc(id).onSnapshot(s => {
      if (!s.exists){ sched = null; $('tools').hidden = true; $('stats').innerHTML = ''; $('table').innerHTML = '<div class="empty"><b>No schedule for today’s session yet</b>Check back soon. This page updates on its own.</div>'; $('upd').textContent = ''; setLive(false, 'Waiting for schedule'); return; }
      sched = s.data(); setLive(true, 'Live'); render();
    }, fail);
    unsubT = db.collection(COL.publicStatus).doc(id).onSnapshot(s => { status = s.exists ? (s.data().games || {}) : {}; render(); }, () => {});
  }

  /* ---------- render ---------- */
  function stateOf(g){ const s = status[g.no]; return s ? s.s : 'upcoming'; }
  function render(){
    if (!sched) return;
    const games = sched.games || [];
    document.title = (sched.eventName || 'Game schedule') + ' · Schedule';
    $('evTitle').textContent = sched.eventName || 'Game schedule';
    $('brandImg').src = sched.logo || DEFAULT_LOGO;
    $('evSub').textContent = [sched.dateText, sched.venue].filter(Boolean).join(' · ');
    $('tools').hidden = !games.length;
    const counts = { playing:0, done:0 }; games.forEach(g => { const s = stateOf(g); if (counts[s] !== undefined) counts[s]++; });
    const last = games.reduce((m, g) => Math.max(m, g.startMin + (sched.minutes || 0)), 0);
    $('stats').innerHTML = [[games.length, 'games'], [games.length ? fmtMin(games[0].startMin) : '–', 'first game'], [games.length ? fmtMin(last) : '–', 'est. finish'], [counts.playing, 'playing now'], [counts.done, 'finished']]
      .map(([v, l]) => `<div class="stat"><b>${esc(v)}</b><span>${l}</span></div>`).join('');

    // category chips
    const cats = {}; games.forEach(g => { cats[g.cat] = (cats[g.cat] || 0) + 1; });
    const names = Object.keys(cats).sort((a, b) => a.localeCompare(b));
    [...selCats].forEach(c => { if (!cats[c]) selCats.delete(c); });
    $('chips').innerHTML = `<button class="chip" data-cat="" aria-pressed="${selCats.size === 0}">All<span class="n">${games.length}</span></button>` +
      names.map(n => `<button class="chip" data-cat="${esc(n)}" aria-pressed="${selCats.has(n)}">${esc(n)}<span class="n">${cats[n]}</span></button>`).join('');

    const toks = qTokens();
    const shown = games.filter(g => (!selCats.size || selCats.has(g.cat)) && gameMatches(g, toks));
    const filtered = toks.length > 0 || selCats.size > 0;
    $('resTxt').textContent = filtered ? `${shown.length} of ${games.length} games` : '';
    $('clearAll').hidden = !filtered;

    if (!games.length){ $('table').innerHTML = '<div class="empty"><b>No games yet</b>The schedule is being prepared.</div>'; return; }
    if (!shown.length){ $('table').innerHTML = '<div class="empty"><b>No games found</b>Try a different spelling or clear the filters.</div>'; return; }

    let h = '<div class="ghead" role="row"><div role="columnheader">Game</div><div role="columnheader">Est. start</div><div role="columnheader">Category</div><div role="columnheader">Team 1</div><div role="columnheader">Team 2</div><div role="columnheader">Status</div><div role="columnheader" style="text-align:right">Score</div></div>';
    const brk = sched.break;
    shown.forEach(g => {
      if (!filtered && brk && brk.beforeNo === g.no) h += `<div class="brk"><span>Break · ${fmtMin(brk.atMin)} – ${fmtMin(brk.atMin + brk.minutes)}</span></div>`;
      const st = status[g.no] || {}, s = st.s || 'upcoming';
      const label = { upcoming:'Upcoming', called:'Called', playing:'Playing', done:'Done' }[s] || 'Upcoming';
      let when = '';
      if (s === 'playing' && st.st) when = 'Started ' + fmtMs(st.st);
      else if (s === 'done') when = (st.st ? fmtMs(st.st) : '') + (st.st && st.en ? ' – ' : '') + (st.en ? fmtMs(st.en) : '');
      const sc = s === 'done' && st.a != null && st.b != null ? `${esc(st.a)} – ${esc(st.b)}` : '';
      const w1 = s === 'done' && st.w === 'team1', w2 = s === 'done' && st.w === 'team2';
      h += `<div class="grow ${s}" role="row">
        <div class="gno" data-c="g" role="cell">${hl(g.no, toks)}</div>
        <div class="est" data-c="e" role="cell">${fmtMin(g.startMin)}<small>est.</small></div>
        <div class="cat" data-c="c" role="cell">${esc(g.cat)}</div>
        <div class="tm ${w1 ? 'win' : ''}" data-c="a" role="cell">${(g.t1 || []).map(n => hl(n, toks)).join(' &amp; ')}</div>
        <div class="tm ${w2 ? 'win' : ''}" data-c="b" role="cell">${(g.t2 || []).map(n => hl(n, toks)).join(' &amp; ')}</div>
        <div class="st" data-c="s" role="cell"><span class="badge ${s}">${label}</span>${when ? `<span class="when">${when}</span>` : ''}</div>
        <div class="wh" data-c="w" role="cell">${when}</div>
        <div class="score ${sc ? '' : 'none'}" data-c="sc" role="cell">${sc || '–'}</div></div>`;
    });
    $('table').innerHTML = h;
    const u = sched.updatedAtMs ? 'Schedule updated ' + new Date(sched.updatedAtMs).toLocaleString([], { month:'short', day:'numeric', hour:'numeric', minute:'2-digit' }) + '. Start times are estimates.' : 'Start times are estimates.';
    $('upd').textContent = u;
  }

  /* ---------- controls ---------- */
  $('chips').addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return; const c = b.dataset.cat;
    if (!c) selCats.clear(); else if (selCats.has(c)) selCats.delete(c); else selCats.add(c);
    render();
  });
  let qT = null;
  $('q').addEventListener('input', e => { query = e.target.value; $('searchBox').classList.toggle('has', !!query); clearTimeout(qT); qT = setTimeout(render, 120); });
  $('qClear').addEventListener('click', () => { $('q').value = ''; query = ''; $('searchBox').classList.remove('has'); render(); $('q').focus(); });
  $('clearAll').addEventListener('click', () => { $('q').value = ''; query = ''; $('searchBox').classList.remove('has'); selCats.clear(); render(); });

  init();
})();
