import { db as __db, firebase } from '../../shared/firebase.js';
import { COL } from '../../shared/collections.js';
import { APP } from '../../shared/config.js';
import '../../shared/game-timer.js';
import '../../shared/umpire-logic.js';

/* Full-screen live scoreboard for one court: court.html?court=N (default 1). Event title/logo come from the
   admin's TV header settings (displaySettings.tvHeader + events/tvLogo).
   Reads only (no login), same sources as obs.html: the match on this court (pklmng-matches), the umpire's
   pklmng-umpire/{court} doc (score, serve, timeouts, pauses), displaySettings (team colours, scoring, timer) and winner events. */
const P = new URLSearchParams(location.search), COURT = Math.max(1, Math.min(9, Number(P.get('court')) || 1)), DEMO = P.get('demo') === '1';
const $ = id => document.getElementById(id), GT = window.GameTimer, U = window.UmpireLogic;
let ds = {}, buckets = {}, match = null, live = null, winTimer = 0;

/* ---- fit the 1920×1080 stage to the window ---- */
function fit(){ const s = Math.min(innerWidth / 1920, innerHeight / 1080), st = $('stage');
  st.style.transform = `translate(${(innerWidth - 1920 * s) / 2}px,${(innerHeight - 1080 * s) / 2}px) scale(${s})`; }
addEventListener('resize', fit); fit();
$('courtTxt').textContent = 'Court ' + COURT; $('idleT').textContent = 'Court ' + COURT;

const BALL = `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" fill="#e4f53a" stroke="#b8c81c" stroke-width="2"/>
  <g fill="#9aa814"><circle cx="20" cy="9" r="2.6"/><circle cx="11" cy="15" r="2.6"/><circle cx="29" cy="15" r="2.6"/><circle cx="20" cy="20" r="2.6"/>
  <circle cx="12" cy="26" r="2.6"/><circle cx="28" cy="26" r="2.6"/><circle cx="20" cy="31" r="2.6"/></g></svg>`;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const names = t => (t || []).map(p => `<div>${esc(p.name)}</div>`).join('');
const plain = t => (t || []).map(p => p.name).join(' & ');
function brand(){
  const h = ds.tvHeader || {};
  $('evTitle').textContent = h.title || 'ATMOS';
  if (h.sub) $('sub').textContent = h.sub;
  document.title = (h.title ? h.title + ' · ' : '') + 'Court ' + COURT;
}
function look(){ return Object.assign({ colorA:'#1f6fd6', colorB:'#e5484d' }, ds.obs || {}); }
function mob(){ return Object.assign({ enabled:false, timeoutSec:60, timeoutsPerTeam:2 }, ds.mobile || {}); }
function liveFor(m){ return live && m && live.matchDocId === m.id ? live : null; }

/* ---- timeout log for the timeline: pklmng-umpire only keeps the current pause, so this screen notes each
   timeout it sees (team + game time) per match in localStorage. A timeout that happened while this screen
   was closed still counts in the dots, it just has no mark on the timeline. ---- */
const logKey = id => 'pm-court-to-' + id;
function readLog(id){ try { return JSON.parse(localStorage.getItem(logKey(id)) || '[]'); } catch (e) { return []; } }
function noteTimeout(id, at, team, secs){
  const log = readLog(id); if (log.some(x => x.at === at)) return;
  log.push({ at, team, secs }); try { localStorage.setItem(logKey(id), JSON.stringify(log)); } catch (e) {}
}

/* ---- data ---- */
if (DEMO) startDemo(); else {
  const db = __db;
  try { db.settings({ experimentalAutoDetectLongPolling: true, merge: true }); } catch (e) {}
  db.collection(COL.events).doc('displaySettings').onSnapshot(d => { ds = d.exists ? d.data() : {}; brand(); paint(); }, err);
  db.collection(COL.events).doc('tvLogo').onSnapshot(d => {
    const L = d.exists ? d.data() : null, img = $('evLogo');
    img.style.display = ''; img.src = L && L.url ? L.url : '/atmos-mark.svg';
  }, err);
  db.collection(COL.buckets).onSnapshot(s => { buckets = {}; s.forEach(d => { buckets[d.id] = d.data().name || ''; }); paint(); }, err);
  db.collection(COL.matches).where('court', '==', COURT).onSnapshot(s => {
    const ms = s.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(m => m.status === 'assigned' || m.status === 'playing');
    match = ms[0] || null; paint();
  }, err);
  db.collection(COL.umpire).doc(String(COURT)).onSnapshot(d => { live = d.exists ? d.data() : null; paint(); }, err);
  let seen = null;
  /* winner banner: new 'winner' events for this court. Range on createdAt only (single-field index, built in by Firestore),
     court filtered here, so no composite index has to be deployed. Reads only events made after the page opened. */
  const since = firebase.firestore.Timestamp.fromMillis(Date.now() - 10 * 60000);
  db.collection(COL.events).where('createdAt', '>=', since).onSnapshot(s => {
    const docs = s.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(e => Number(e.court) === COURT);
    if (seen === null) { seen = new Set(docs.map(d => d.id)); return; }
    docs.forEach(e => {
      if (seen.has(e.id)) return; seen.add(e.id);
      const c = e.createdAt, at = c && c.toMillis ? c.toMillis() : c && c.seconds ? c.seconds * 1000 : Date.now();
      if (e.type === 'winner' && Date.now() - at < 60000) showWinner(e);
    });
  }, err);
}
function err(e){ $('st').textContent = 'Connection problem: ' + (e && (e.code || e.message)); $('st').style.display = 'block'; }

/* ---- paint (on every data change) ---- */
function paint(){
  const L = look(), st = $('stage');
  st.style.setProperty('--a', L.colorA); st.style.setProperty('--b', L.colorB);
  $('sideA').style.setProperty('--c', L.colorA); $('sideB').style.setProperty('--c', L.colorB);
  st.classList.toggle('noMatch', !match);
  $('courtTag').classList.toggle('idle', !match || match.status !== 'playing');
  if (!match) { $('sub').textContent = 'Live scoreboard'; $('toCard').classList.remove('show'); return; }
  $('sub').textContent = [match.playoff ? '🏆 ' + (match.playoff.label || 'Playoffs') : '', buckets[match.bucket] || ''].filter(Boolean).join(' · ') || 'Live scoreboard';
  $('nA').innerHTML = names(match.team1); $('nB').innerHTML = names(match.team2);

  const u = liveFor(match), m = mob(), scoring = !!(u && u.started && match.status === 'playing');
  ['A', 'B'].forEach((k, i) => {
    const t = i + 1, sc = $('c' + k);
    sc.textContent = scoring ? (t === 1 ? u.s1 : u.s2) : '–'; sc.classList.toggle('none', !scoring);
    const serving = scoring && u.serving === t;
    $('side' + k).classList.toggle('serve', serving);
    /* 1 ball = first server, 2 balls = second server; rally scoring always 1 */
    $('balls' + k).innerHTML = serving ? BALL.repeat(u.mode === 'rally' ? 1 : (u.num === 1 ? 1 : 2)) : '';
    /* timeout dots: filled = used */
    const per = Number(m.timeoutsPerTeam) || 0, used = u ? Number((u.timeouts || {})[t]) || 0 : 0;
    $('ft' + k).innerHTML = per > 0 ? 'Timeouts ' + Array.from({ length: per }, (_, j) => `<span class="tdot${j < used ? ' used' : ''}"></span>`).join('') + `<span class="tag" id="tag${k}"></span>` : '';
  });
  $('call').textContent = scoring ? U.call(u) : '';
  tick();
}

/* ---- tick (every second): clock, timeline, timeout card ---- */
function tick(){
  if (!match) return;
  const cfg = GT.normalize(ds.gameTimer), u = liveFor(match), ck = GT.clockFor(match, cfg, Date.now(), u);
  const c = $('clk'), L = look(), card = $('toCard');
  c.className = 'clk'; $('clkL').textContent = 'Time elapsed';
  ['tagA', 'tagB'].forEach(id => { const e = $(id); if (e) e.textContent = ''; });
  let onTimeout = false;
  if (ck.phase === 'warmup') { c.classList.add('warm'); $('clkL').textContent = 'Warm-up'; c.textContent = GT.formatClock(ck.secs); }
  else if (ck.phase === 'ready') { c.classList.add('warm'); $('clkL').textContent = 'Get ready'; c.textContent = '00:00'; }
  else if (ck.phase === 'playing') {
    c.textContent = GT.formatClock(ck.secs);
    if (ck.paused === 'timeout') {
      onTimeout = true; c.classList.add('to');
      noteTimeout(match.id, u.pause.at, ck.pauseTeam, ck.secs);
      const who = ck.pauseTeam === 2 ? match.team2 : match.team1, tg = $(ck.pauseTeam === 2 ? 'tagB' : 'tagA');
      if (tg) tg.textContent = 'On timeout';
      card.style.borderColor = ck.pauseTeam === 2 ? L.colorB : L.colorA;
      $('toWho').textContent = plain(who);
      $('toN').textContent = GT.formatClock(ck.pauseLeft).replace(/^0/, '');
      $('toS').textContent = 'Game timer stopped at ' + GT.formatClock(ck.secs);
    } else if (ck.paused) { c.classList.add('pz'); $('clkL').textContent = 'Paused'; }
    else if (cfg.enabled) { const lv = { warn1:'w1', warn2:'w2', final:'fin', over:'over' }[ck.level]; if (lv) c.classList.add(lv); }
  } else c.textContent = '00:00';
  card.classList.toggle('show', onTimeout);

  /* timeline: scale = game length when the timer is on, else grows in 5-minute steps (min 15:00) */
  const secs = ck.phase === 'playing' ? ck.secs : 0;
  const span = cfg.enabled ? cfg.gameMin * 60 : Math.max(900, Math.ceil((secs + 1) / 300) * 300);
  $('tlEnd').textContent = GT.formatClock(span);
  $('fill').style.width = Math.min(100, secs / span * 100) + '%';
  const tl = $('tl'); tl.querySelectorAll('.mk').forEach(e => e.remove());
  readLog(match.id).forEach(x => {
    const mk = document.createElement('div'), col = x.team === 2 ? L.colorB : L.colorA;
    mk.className = 'mk' + (onTimeout && u.pause.at === x.at ? ' live' : '');
    mk.style.left = Math.min(100, x.secs / span * 100) + '%'; mk.style.setProperty('--c', col);
    mk.innerHTML = `<b>T${x.team} · ${GT.formatClock(x.secs)}</b>`; tl.appendChild(mk);
  });
}
setInterval(tick, 1000);

function showWinner(e){
  const w = e.winner === 'team2' ? 2 : 1;
  $('wN').textContent = ((w === 1 ? e.team1 : e.team2) || []).join(' & ');
  $('wS').textContent = `${e.score1} – ${e.score2}`;
  clearTimeout(winTimer); $('win').classList.add('show');
  winTimer = setTimeout(() => { $('win').classList.remove('show'); winTimer = 0; paint(); }, 15000);
}

/* ---- ?demo=1: sample game that plays by itself (score, serve, one timeout) ---- */
function startDemo(){
  const t0 = Date.now() - 402000;
  ds = { obs: { colorA:'#1f6fd6', colorB:'#e5484d' }, mobile: { enabled:true, timeoutSec:60, timeoutsPerTeam:2 }, gameTimer: { enabled:true, gameMin:15, warn1Min:12, warn2Min:14, finalSec:20 } };
  buckets = { b1: 'Men’s Open' };
  match = { id:'demo', court:COURT, status:'playing', startedAt:t0, bucket:'b1', team1:[{ name:'J. Reyes' }, { name:'M. Cruz' }], team2:[{ name:'A. Santos' }, { name:'R. Lim' }] };
  let s = Object.assign(U.initState('sideout', 1), { matchDocId:'demo', started:true, pausedMs:0, timeouts:{} });
  try { localStorage.removeItem(logKey('demo')); } catch (e) {}
  for (let i = 0; i < 13; i++) s = U.rally(s, i % 3 === 2 ? 2 : 1);
  live = s; paint();
  let step = 0;
  setInterval(() => {
    step++;
    if (step === 4) live = U.startTimeout(live, 2, Date.now(), 12, 2);       // short 12s timeout for the demo
    else if (live.pause && Date.now() >= live.pause.until) live = U.resume(live, live.pause.until);
    else if (!live.pause) live = U.rally(live, Math.random() < .55 ? 1 : 2);
    paint();
  }, 3000);
}

/* inline on*="…" handlers in the markup call these */
Object.assign(window, { fit, look, mob, liveFor, readLog, noteTimeout, err, paint, tick, showWinner, startDemo, $, esc, names, plain, logKey });
