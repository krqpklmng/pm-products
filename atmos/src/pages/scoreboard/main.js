import { db as __db, firebase } from '../../shared/firebase.js';
import { COL } from '../../shared/collections.js';
import { APP } from '../../shared/config.js';

(function(){
  const db = __db;
  try { db.settings({ experimentalAutoDetectLongPolling: true, merge: true }); } catch(e){}
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const DEFAULT_LOGO = $('brandImg').src;

  let sched = null, board = null, status = {}, selCats = new Set(), query = '', events = [], curId = null, unsubs = [];

  /* ---------- fuzzy search (same rules as the schedule page) ---------- */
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
  const nameMatches = (name, toks) => { if (!toks.length) return true; const ws = words(name); return toks.every(q => ws.some(t => tokMatch(q, t))); };
  function hl(text, toks){
    const s = String(text || ''); if (!toks.length) return esc(s);
    return s.split(/([A-Za-z0-9\u00C0-\u024F]+)/).map((p, i) => (i % 2 && toks.some(q => tokMatch(q, fold(p)))) ? `<mark>${esc(p)}</mark>` : esc(p)).join('');
  }

  /* ---------- load ---------- */
  const urlId = new URLSearchParams(location.search).get('e');
  function setLive(ok, txt){ $('liveDot').classList.toggle('off', !ok); $('liveTxt').textContent = txt; }
  function fail(err){
    setLive(false, 'Offline'); $('evSub').textContent = '';
    $('board').innerHTML = `<div class="empty"><b>The scoreboard isn’t available right now</b>${err && err.code === 'permission-denied' ? 'It hasn’t been published yet.' : 'Check your connection and try again.'}</div>`;
  }
  async function init(){
    try {
      const snap = await db.collection(COL.publicSchedules).orderBy('updatedAtMs', 'desc').limit(30).get();
      events = snap.docs.map(d => ({ id:d.id, title:(d.data().eventName || 'Event'), date:d.data().dateText || '' }));
    } catch (err) { events = []; if (!urlId) return fail(err); }
    if (!events.length && !urlId){ setLive(false, 'Not published yet'); $('evSub').textContent = ''; $('board').innerHTML = '<div class="empty"><b>No scoreboard has been published yet</b>Check back soon.</div>'; return; }
    renderEvents(); open(urlId || events[0].id);
  }
  function renderEvents(){
    const box = $('events'); if (events.length < 2){ box.hidden = true; return; }
    box.hidden = false;
    box.innerHTML = events.map(e => `<button class="ev" data-id="${esc(e.id)}" aria-pressed="${e.id === curId}">${esc(e.title)}${e.date ? ' · ' + esc(e.date) : ''}</button>`).join('');
  }
  $('events').addEventListener('click', e => { const b = e.target.closest('.ev'); if (b) open(b.dataset.id); });

  function open(id){
    unsubs.forEach(u => u()); unsubs = [];
    curId = id; sched = null; board = null; status = {}; selCats.clear(); renderEvents();
    $('tabSched').href = 'schedule.html?e=' + encodeURIComponent(id);
    try { history.replaceState(null, '', '?e=' + encodeURIComponent(id)); } catch(e){}
    unsubs.push(db.collection(COL.publicSchedules).doc(id).onSnapshot(s => {
      if (!s.exists){ sched = null; $('tools').hidden = true; $('board').innerHTML = '<div class="empty"><b>This scoreboard isn’t published</b>Check the link or ask the organizers.</div>'; setLive(false, 'Not found'); return; }
      sched = s.data(); setLive(true, 'Live'); render();
    }, fail));
    unsubs.push(db.collection(COL.publicBoard).doc(id).onSnapshot(s => { board = s.exists ? s.data() : null; render(); }, () => {}));
    unsubs.push(db.collection(COL.publicStatus).doc(id).onSnapshot(s => { status = s.exists ? (s.data().games || {}) : {}; render(); }, () => {}));
  }

  /* ---------- render ---------- */
  function groups(){
    const out = ((board && board.groups) || []).map(g => ({ name:g.name, kind:g.kind || 'Player', rows:g.rows || [] }));
    const have = new Set(out.map(g => g.name));
    ((sched && sched.games) || []).forEach(g => { if (!have.has(g.cat)){ have.add(g.cat); out.push({ name:g.cat, kind:'Team', rows:[] }); } });
    return out;
  }
  function progress(cat){
    const gs = ((sched && sched.games) || []).filter(g => g.cat === cat); if (!gs.length) return null;
    const done = gs.filter(g => status[g.no] && status[g.no].s === 'done').length;
    return { done, total: gs.length };
  }
  function render(){
    if (!sched) return;
    document.title = (sched.eventName || 'Scoreboard') + ' · Scoreboard';
    $('evTitle').textContent = sched.eventName || 'Scoreboard';
    $('brandImg').src = sched.logo || DEFAULT_LOGO;
    $('evSub').textContent = [sched.dateText, sched.venue].filter(Boolean).join(' · ');
    const all = groups();
    $('tools').hidden = !all.length; $('legend').hidden = !all.length;
    [...selCats].forEach(c => { if (!all.some(g => g.name === c)) selCats.delete(c); });
    $('chips').innerHTML = `<button class="chip" data-cat="" aria-pressed="${selCats.size === 0}">All<span class="n">${all.length}</span></button>` +
      all.map(g => `<button class="chip" data-cat="${esc(g.name)}" aria-pressed="${selCats.has(g.name)}">${esc(g.name)}</button>`).join('');
    const toks = words(query), filtered = toks.length > 0 || selCats.size > 0;
    const shown = all.filter(g => !selCats.size || selCats.has(g.name)).map(g => ({ ...g, view: g.rows.filter(r => nameMatches(r.n, toks)) })).filter(g => !toks.length || g.view.length);
    $('resTxt').textContent = filtered ? `${shown.length} of ${all.length} categories` : '';
    $('clearAll').hidden = !filtered;
    if (!all.length){ $('board').innerHTML = '<div class="empty"><b>No categories yet</b>Results will appear here once games are played.</div>'; return; }
    if (!shown.length){ $('board').innerHTML = '<div class="empty"><b>No one found</b>Try a different spelling or clear the filters.</div>'; return; }
    $('board').innerHTML = '<div class="grid">' + shown.map(g => {
      const pg = progress(g.name), noun = g.kind.toLowerCase() + (g.rows.length === 1 ? '' : 's');
      const body = g.view.length ? g.view.map(r => `<tr class="${r.r === 1 ? 'top1' : ''}"><td><span class="rk ${r.r <= 3 ? 'r' + r.r : ''}">${esc(r.r)}</span></td><td class="nm">${hl(r.n, toks)}</td><td class="hide-s">${esc(r.gp)}</td><td class="w">${esc(r.w)}</td><td>${esc(r.l)}</td><td class="hide-s">${esc(r.pf)}</td><td class="${r.pd > 0 ? 'pos' : r.pd < 0 ? 'neg' : ''}">${r.pd > 0 ? '+' : ''}${esc(r.pd)}</td></tr>`).join('') : '';
      return `<section class="card"><div class="card-h"><h2>${esc(g.name)}</h2><span class="meta">${g.rows.length ? g.rows.length + ' ' + noun : 'No results yet'}${pg ? ' · ' + pg.done + '/' + pg.total + ' games' : ''}</span></div>
        ${pg ? `<div class="prog" aria-hidden="true"><i style="width:${Math.round(pg.done / pg.total * 100)}%"></i></div>` : ''}
        ${g.view.length ? `<table><thead><tr><th>#</th><th class="nm">${esc(g.kind)}</th><th class="hide-s">GP</th><th>W</th><th>L</th><th class="hide-s">PF</th><th>+/-</th></tr></thead><tbody>${body}</tbody></table>` : '<div class="none">Standings will show after the first game is finished.</div>'}</section>`;
    }).join('') + '</div>';
    const when = (board && board.updatedAtMs) || sched.updatedAtMs;
    $('upd').textContent = when ? 'Updated ' + new Date(when).toLocaleString([], { month:'short', day:'numeric', hour:'numeric', minute:'2-digit' }) + '.' : '';
  }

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
