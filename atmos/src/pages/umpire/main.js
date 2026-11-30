import { db as __db, firebase } from '../../shared/firebase.js';
import { getAuth } from '../../shared/auth.js';
import { COL } from '../../shared/collections.js';
import { APP } from '../../shared/config.js';
import '../../shared/game-timer.js';
import '../../shared/umpire-logic.js';

/* Umpire app. Reads the match on this court (pklmng-*, read-only for us) and writes only pklmng-umpire/{court}.
   Sign-in is a real Firebase Auth login per court (court<N>@<login domain> + 6-digit PIN), so the rules allow
   this phone to write its own court only. Usernames and sign-out versions come from events/umpireCourts.
   The admin page (index.html) starts the game on startReq and records the result on endReq. */
const db = __db;
try { db.settings({ experimentalAutoDetectLongPolling: true, merge: true }); } catch (e) {}
const $ = id => document.getElementById(id);
const U = window.UmpireLogic, GT = window.GameTimer;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
const SESSION_KEY = 'pm-umpire-session';

let ds = null, logins = null, sessionState = {}, match = null, ud = null, udLoaded = false, buckets = {};
let me = (() => { try { return JSON.parse(localStorage.getItem(SESSION_KEY)) || null; } catch (e) { return null; } })();
let unsubMatch = null, unsubUd = null, watchedCourt = null, endSentAt = 0, lastMatchId = null;

function toast(msg, err){ const t = $('toast'); t.textContent = msg; t.classList.toggle('err', !!err); t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), err ? 4000 : 2200); }
function mobile(){ return Object.assign({ enabled:false, scoring:'sideout', tvScores:'both', pauseEnabled:false, timeoutSec:60, timeoutsPerTeam:2 }, (ds && ds.mobile) || {}); }
function timerCfg(){ return GT.normalize(ds && ds.gameTimer); }
function show(id){ document.querySelectorAll('.screen').forEach(s => s.classList.toggle('on', s.id === id)); keepAwake(id === 'scGame'); }
function saveMe(v){ me = v; try { v ? localStorage.setItem(SESSION_KEY, JSON.stringify(v)) : localStorage.removeItem(SESSION_KEY); } catch (e) {} }
const udRef = () => db.collection(COL.umpire).doc(String(me.court));
const flipKey = () => 'pm-umpire-flip-' + (me ? me.court : '');
let flipped = false;

/* ---------- phone: no pinch zoom on iPhone (Safari ignores user-scalable=no); double-tap zoom is off via touch-action ---------- */
['gesturestart', 'gesturechange', 'gestureend'].forEach(ev => document.addEventListener(ev, e => e.preventDefault(), { passive: false }));
document.addEventListener('touchmove', e => { if (e.touches.length > 1 || (e.scale && e.scale !== 1)) e.preventDefault(); }, { passive: false });

/* ---------- keep the screen on while the game screen is open ---------- */
let wakeLock = null, wakeWanted = false, wakeBusy = false;
async function keepAwake(on){
  wakeWanted = on;
  if (wakeBusy) return;
  wakeBusy = true;
  const target = wakeWanted;
  try {
    if (wakeWanted && !wakeLock && 'wakeLock' in navigator && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } else if (!wakeWanted && wakeLock) {
      const w = wakeLock; wakeLock = null; await w.release();
    }
  } catch (e) {}
  wakeBusy = false;
  if (wakeWanted !== target) keepAwake(wakeWanted);
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') keepAwake(wakeWanted); });

/* ---------- data ---------- */
db.collection(COL.events).doc('displaySettings').onSnapshot(d => { ds = d.exists ? d.data() : {}; route(); }, err => console.error(err));
db.collection(COL.events).doc('umpireCourts').onSnapshot(d => { logins = (d.exists && d.data().courts) || {}; route(); }, err => console.error(err));
const auth = getAuth();
let authUser, authReady = false;
auth.onAuthStateChanged(u => { authUser = u; authReady = true; route(); });
db.collection(COL.buckets).onSnapshot(snap => { buckets = {}; snap.forEach(d => { buckets[d.id] = d.data().name || ''; }); if (match) paint(); }, err => console.error(err));
db.collection(COL.session).doc('state').onSnapshot(d => { sessionState = d.exists ? d.data() : {}; route(); }, err => console.error(err));

function watchCourt(court){
  if (watchedCourt === court) return;
  if (unsubMatch) unsubMatch(); if (unsubUd) unsubUd();
  unsubMatch = unsubUd = null; watchedCourt = court; match = null; ud = null; udLoaded = false;
  if (!court) return;
  flipped = localStorage.getItem(flipKey()) === '1';
  unsubMatch = db.collection(COL.matches).where('court', '==', court).onSnapshot(snap => {
    const ms = snap.docs.map(d => Object.assign({ id: d.id }, d.data())).filter(m => m.status === 'assigned' || m.status === 'playing');
    match = ms[0] || null; route();
  }, err => console.error(err));
  unsubUd = db.collection(COL.umpire).doc(String(court)).onSnapshot(d => { ud = d.exists ? d.data() : null; udLoaded = true; route(); }, err => console.error(err));
}

/* ---------- which screen ---------- */
function signedInOk(){
  if (!me || !logins || !authUser) return false;
  if ((authUser.email || '').toLowerCase() !== APP.courtEmail(me.court)) return false;
  const L = logins[me.court];
  return !!L && L.ver === me.ver && me.court <= (Number(sessionState.courtCount) || 5);
}
function route(){
  if (!ds || !logins || !authReady) return show('scLoading');
  if (me && authUser && !signedInOk()) { saveMe(null); auth.signOut().catch(() => {}); }   // new PIN / signed out by the admin
  if (!mobile().enabled) { watchCourt(null); return show('scOff'); }
  if (me && !signedInOk()) { saveMe(null); toast('You were signed out by the admin.'); }
  if (!me) { watchCourt(null); return show('scLogin'); }
  watchCourt(me.court);
  document.querySelectorAll('.ctName').forEach(e => e.textContent = 'Court ' + me.court);
  if (!match) {
    if (lastMatchId && endSentAt) { toast('Result recorded. Court is free.'); endSentAt = 0; closeSheets(); }
    lastMatchId = null;
    $('idleBig').textContent = 'No match yet';
    $('idleSub').textContent = `Players will show here when the admin adds a match to Court ${me.court}.`;
    return show('scIdle');
  }
  lastMatchId = match.id;
  if (udLoaded) syncDoc();
  show('scGame'); paint();
}

/* keep pklmng-umpire/{court} pointing at the match on this court */
let syncing = false;
function freshDoc(firstServe){
  const st = U.initState(mobile().scoring, firstServe || 1);
  return Object.assign(st, { court: me.court, matchDocId: match.id, ver: me.ver, started: false, startReq: null, endReq: null, processing: null, pause: null, pausedMs: 0, timeouts: {}, lastSeen: Date.now(), updatedAt: Date.now() });
}
function write(next){
  ud = Object.assign({}, ud || {}, next, { updatedAt: Date.now(), lastSeen: Date.now() });
  paint();
  return udRef().set(ud).catch(err => toast('Could not save. Check the connection. (' + err.message + ')', true));
}
function syncDoc(){
  if (syncing || !match) return;
  if (!ud || ud.matchDocId !== match.id) { syncing = true; write(freshDoc(1)).finally(() => { syncing = false; }); return; }
  /* the game started: lock the scoring mode and unlock scoring */
  if (match.status === 'playing' && !ud.started) {
    const st = U.initState(mobile().scoring, ud.firstServe || 1);
    write(Object.assign(st, { started: true, startReq: null, pause: null, pausedMs: 0, timeouts: {} }));
  }
}

/* the pklmng-umpire doc for the match on this court, or null */
function scoringDoc(){ return ud && match && ud.matchDocId === match.id ? ud : null; }

/* ---------- feedback: banner, flash, vibrate, sound ---------- */
let muted = localStorage.getItem('pm-umpire-mute') === '1', actx = null;
function beep(kind){
  if (muted) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const tones = { point:[[880, .09]], server:[[660, .12]], side:[[520, .1], [780, .14]], undo:[[330, .08]] }[kind] || [[600, .08]];
    let t = actx.currentTime;
    tones.forEach(([f, d]) => { const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = f; o.type = 'sine';
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.25, t + .01); g.gain.exponentialRampToValueAtTime(.0001, t + d);
      o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + d + .02); t += d + .03; });
  } catch (e) {}
}
function buzz(p){ try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }
function cueShow(big, small, kind){
  const c = $('cue'), call = $('call');
  c.style.top = (call.offsetTop - 4) + 'px';
  c.className = 'cue ' + (kind || ''); c.innerHTML = (small ? `<small>${esc(small)}</small>` : '') + esc(big);
  void c.offsetWidth; c.classList.add('show');
  clearTimeout(cueShow.t); cueShow.t = setTimeout(() => c.classList.remove('show'), 1500);
}
/* rally result card at the top: keyword (biggest), then the existing line and detail */
function cueTop(key, big, small, kind){
  const c = $('cueTop');
  c.className = 'cue-top ' + (kind || '');
  c.innerHTML = `<span class="k">${esc(key)}</span><span class="m">${esc(big)}</span>` + (small ? `<span class="s">${esc(small)}</span>` : '');
  void c.offsetWidth; c.classList.add('show');
  clearTimeout(cueTop.t); cueTop.t = setTimeout(() => c.classList.remove('show'), 1500);
}
function flashTeam(t, pop){
  const el = $('teams').querySelector(`.tm[data-t="${t}"]`); if (!el) return;
  el.classList.remove('flash', 'pop'); void el.offsetWidth; el.classList.add('flash'); if (pop) el.classList.add('pop');
  $('call').classList.remove('bump'); void $('call').offsetWidth; $('call').classList.add('bump');
}
function feedback(before, after, winner){
  const nameOf = t => pairText(t === 1 ? match.team1 : match.team2);
  const scored = after.s1 !== before.s1 ? 1 : after.s2 !== before.s2 ? 2 : 0;
  if (scored) {
    const serveMoved = after.serving !== before.serving;
    cueTop(serveMoved ? 'POINT · SIDEOUT' : 'POINT', `+1 · ${nameOf(scored)}`, serveMoved ? `${nameOf(scored)} won the rally and serve now` : `${nameOf(scored)} won the rally`, 'point');
    flashTeam(scored, true); beep('point'); buzz(20);
  } else if (after.serving !== before.serving) {
    cueTop('SIDEOUT', `Side out → ${nameOf(after.serving)}`, `${nameOf(winner)} won the rally`, 'side'); flashTeam(after.serving); beep('side'); buzz([30, 40, 30]);
  } else if (after.num !== before.num) {
    cueTop('SECOND SERVE', `Server ${after.num}`, `${nameOf(winner)} won the rally · ${nameOf(after.serving)} keep the serve`); flashTeam(after.serving); beep('server'); buzz([25, 30, 25]);
  }
}
$('bMute').addEventListener('click', () => { muted = !muted; localStorage.setItem('pm-umpire-mute', muted ? '1' : '0'); $('bMute').textContent = muted ? '🔕' : '🔔'; if (!muted) beep('point'); });
$('bMute').textContent = muted ? '🔕' : '🔔';

/* ---------- painting ---------- */
const pairLines = t => (t || []).map(p => `<div>${esc(p.name)}</div>`).join('');
const pairText = t => (t || []).map(p => p.name).join(' & ');
function paint(){
  if (!match) return;
  const cfg = timerCfg(), playing = match.status === 'playing', st = ud && ud.matchDocId === match.id ? ud : freshDoc(1);
  const paused = !!(scoringDoc() && scoringDoc().pause && GT.pauseInfo(scoringDoc(), Date.now()).kind);
  const scoring = playing && st.started && !paused, endWaiting = !!(ud && ud.endReq);
  $('modeTag').textContent = (scoring ? st.mode : mobile().scoring) === 'rally' ? 'Rally' : 'Side-out';
  $('catLine').textContent = [buckets[match.bucket] || '', match.matchId || ''].filter(Boolean).join(' · ');
  /* panels, in the umpire's left/right order */
  const order = flipped ? [2, 1] : [1, 2];
  const panels = [...$('teams').children];
  panels.forEach((el, i) => {
    const t = order[i];
    el.dataset.t = t;
    el.querySelector('.side').textContent = i === 0 ? 'Left side' : 'Right side';
    el.querySelector('.who').innerHTML = pairLines(t === 1 ? match.team1 : match.team2);
    el.querySelector('.sc').textContent = t === 1 ? st.s1 : st.s2;
    const serving = st.serving === t;
    el.classList.toggle('serving', serving);
    el.querySelector('.srv').textContent = serving ? (st.mode === 'rally' ? '▶ Serving' : `▶ Serving · ${st.num}`) : '';
  });
  $('teams').classList.toggle('locked', !scoring || endWaiting);
  $('callNum').textContent = U.call(st);
  $('call').classList.toggle('off', !scoring);
  /* first server: only before the game starts */
  $('pick').style.display = playing ? 'none' : '';
  const pb = $('pick').querySelectorAll('.opts button');
  pb[0].innerHTML = pairLines(match.team1); pb[1].innerHTML = pairLines(match.team2);
  pb.forEach(b => b.classList.toggle('on', Number(b.dataset.first) === (st.firstServe || 1)));
  $('scGame').classList.toggle('pre', !playing);
  /* tools: before the game = Toss + Flip; during = Undo + Flip + Adjust */
  $('bUndo').style.display = playing ? '' : 'none';
  $('bAdjust').style.display = playing ? '' : 'none';
  $('tools').style.gridTemplateColumns = playing ? '1fr 1fr 1fr' : '1fr';
  $('bUndo').disabled = !scoring || endWaiting || !(st.hist && st.hist.length);
  $('bAdjust').disabled = !scoring || endWaiting;
  $('bStart').style.display = playing ? 'none' : '';
  $('bResume').style.display = playing && paused ? '' : 'none';
  $('playRow').style.display = playing && !paused ? '' : 'none';
  $('playRow').style.gridTemplateColumns = mobile().pauseEnabled ? '1fr 2fr' : '1fr';
  $('bPause').style.display = mobile().pauseEnabled ? '' : 'none';
  $('bPause').disabled = !scoring || endWaiting;
  $('bEnd').disabled = !scoring || endWaiting;
  tick();
}
function tick(){
  if (!match) return;
  const cfg = timerCfg(), live = scoringDoc(), ck = GT.clockFor(match, cfg, Date.now(), live), T = $('tmr');
  T.className = 'tmr';
  let num = '', sub = '', pct = 0;
  /* a timeout that ran out: resume (once) */
  if (live && live.pause && live.pause.kind === 'timeout' && Date.now() >= live.pause.until && !tick.resuming) {
    tick.resuming = true; write(U.resume(ud, live.pause.until)).finally(() => { tick.resuming = false; }); cueShow('Timeout over', 'Back to the game', 'point'); beep('side');
  }
  const pl = $('plabel');
  pl.classList.toggle('on', !!(ck.paused));
  if (ck.phase === 'warmup') { T.classList.add('warm'); num = GT.formatClock(ck.secs); sub = 'Warm-up'; pct = 100 - ck.secs / Math.max(1, cfg.warmupSec) * 100; }
  else if (ck.phase === 'ready') { T.classList.add('ready'); num = 'Ready'; sub = 'Warm-up done'; pct = 100; }
  else if (ck.phase === 'playing' && ck.paused) {
    const who = ck.pauseTeam === 2 ? pairText(match.team2) : pairText(match.team1);
    if (ck.paused === 'timeout') { T.classList.add('to'); num = GT.formatClock(ck.pauseLeft); sub = 'Timeout'; pct = 100 - ck.pauseLeft / Math.max(1, mobile().timeoutSec) * 100;
      pl.textContent = `Timeout · ${who} · game timer stopped at ${GT.formatClock(ck.secs)}`; }
    else { T.classList.add('pz'); num = GT.formatClock(ck.secs); sub = 'Paused'; pct = 0; pl.textContent = 'Game paused · the timer is stopped'; }
  }
  else if (ck.phase === 'playing') {
    num = GT.formatClock(ck.secs);
    if (cfg.enabled) { sub = 'of ' + GT.formatClock(cfg.gameMin * 60); pct = Math.min(100, ck.secs / (cfg.gameMin * 60) * 100);
      const lv = { warn1:'w1', warn2:'w2', final:'fin', over:'over' }[ck.level]; if (lv) T.classList.add(lv); }
    else sub = 'Playing';
  } else { num = '--:--'; sub = 'Waiting to start'; }
  $('tmrNum').textContent = num; $('tmrSub').textContent = sub; $('tmrBar').style.width = Math.max(0, pct) + '%';
  /* start button + hint */
  const starting = !!(ud && ud.startReq) && match.status === 'assigned';
  $('bStart').disabled = starting;
  $('bStart').textContent = starting ? 'Starting…' : (ck.phase === 'ready' ? '▶ Start game' : '▶ Start game now');
  $('bStart').classList.toggle('pulse', ck.phase === 'ready' && !starting);
  let hint = '';
  if (match.status === 'assigned') {
    if (starting && Date.now() - ud.startReq > 10000) hint = 'Waiting for the admin page to start the game.';
    else if (ck.phase === 'warmup') hint = cfg.autoStart ? 'Starts on its own when the warm-up ends' : 'Press Start game when the warm-up ends';
    else if (ck.phase === 'none') hint = 'Press Start game when the players are ready';
  } else if (ud && ud.endReq) {
    hint = Date.now() - (ud.endReq.at || 0) > 10000 ? 'Result sent — waiting for the admin page.' : 'Recording the result…';
  }
  if (ck.paused === 'timeout') hint = 'Resumes on its own at 0:00';
  $('hint').textContent = hint;
  if (!!ck.paused !== !!tick.wasPaused) { tick.wasPaused = !!ck.paused; paint(); }
}
setInterval(tick, 1000);

/* ---------- actions ---------- */
$('loginForm').addEventListener('submit', async e => {
  e.preventDefault();
  const u = $('inUser').value.trim().toLowerCase(), pin = $('inPin').value.trim();
  const courts = Number(sessionState.courtCount) || 5;
  const hit = Object.entries(logins || {}).find(([k, L]) => Number(k) <= courts && (L.username || '').toLowerCase() === u);
  if (!hit || !/^\d{6}$/.test(pin)) { $('loginErr').textContent = 'Username or PIN is wrong.'; return; }
  const btn = e.submitter || $('loginForm').querySelector('button[type=submit],button:not([type])');
  if (btn) btn.disabled = true;
  $('loginErr').textContent = '';
  try {
    await auth.signInWithEmailAndPassword(APP.courtEmail(hit[0]), pin);
    $('inPin').value = '';
    saveMe({ court: Number(hit[0]), ver: hit[1].ver, username: hit[1].username });
  } catch (err) {
    $('loginErr').textContent = err && err.code === 'auth/network-request-failed' ? 'No internet. Try again.' :
      err && err.code === 'auth/too-many-requests' ? 'Too many tries. Wait a minute and try again.' : 'Username or PIN is wrong.';
  } finally { if (btn) btn.disabled = false; }
  route();
});
document.querySelectorAll('[data-signout]').forEach(b => b.addEventListener('click', () => {
  if (!confirm('Sign out of this court?')) return;
  saveMe(null); auth.signOut().catch(() => {}); closeSheets(); route();
}));
$('pick').querySelectorAll('.opts button').forEach(b => b.addEventListener('click', () => {
  if (!match || match.status !== 'assigned') return;
  write(freshDoc(Number(b.dataset.first)));
}));
/* coin toss: random winner, then the winner chooses Serve or Receive */
let tossWinner = 0;
$('bToss').addEventListener('click', () => {
  if (!match || match.status !== 'assigned') return;
  const pk = $('pick'); pk.classList.remove('result'); pk.classList.add('tossing');
  $('coin').textContent = '?'; $('tossW').textContent = 'Tossing…'; buzz(15);
  const r = new Uint8Array(1); (window.crypto || {}).getRandomValues ? crypto.getRandomValues(r) : (r[0] = Math.random() * 256);
  tossWinner = (r[0] % 2) + 1;
  setTimeout(() => {
    pk.classList.remove('tossing'); pk.classList.add('result');
    $('coin').textContent = tossWinner === 1 ? 'A' : 'B';
    $('tossW').innerHTML = `Toss won by <b>${esc(pairText(tossWinner === 1 ? match.team1 : match.team2))}</b>`;
    beep('side');
  }, 1300);
});
document.querySelectorAll('[data-choose]').forEach(b => b.addEventListener('click', () => {
  if (!tossWinner || !match) return;
  const first = b.dataset.choose === 'serve' ? tossWinner : (tossWinner === 1 ? 2 : 1);
  write(freshDoc(first));
  $('pick').classList.remove('result', 'tossing');
  cueShow(`${pairText(first === 1 ? match.team1 : match.team2)} serve first`, 'Coin toss', 'point');
  $('bToss').textContent = '🪙 Toss again'; tossWinner = 0;
}));
$('bStart').addEventListener('click', () => { if (match && match.status === 'assigned') write({ startReq: Date.now() }); });
$('teams').querySelectorAll('.won').forEach(b => b.addEventListener('click', () => {
  if (!ud || !ud.started || ud.endReq) return;
  if (ud.pause && GT.pauseInfo(ud, Date.now()).kind) return;
  const t = Number(b.closest('.tm').dataset.t), before = ud, after = U.rally(ud, t);
  write(after);
  feedback(before, after, t);
}));
$('bUndo').addEventListener('click', () => { if (ud && ud.started && !ud.endReq) { write(U.undo(ud)); cueShow('Undone', 'Back to ' + U.call(U.undo(ud)), 'undo'); beep('undo'); } });
$('bFlip').addEventListener('click', () => { flipped = !flipped; localStorage.setItem(flipKey(), flipped ? '1' : '0'); paint(); });

/* sheets */
function openSheet(id){ $('dim').classList.add('on'); $(id).classList.add('on'); }
function closeSheets(){ $('dim').classList.remove('on'); document.querySelectorAll('.sheet').forEach(s => s.classList.remove('on')); holdReset(); }
$('dim').addEventListener('click', closeSheets);

/* adjust (manual override) */
let adj = null;
function paintAdj(){
  $('adjS1').textContent = adj.s1; $('adjS2').textContent = adj.s2;
  $('adjServing').querySelectorAll('button').forEach(b => b.classList.toggle('on', Number(b.dataset.v) === adj.serving));
  $('adjNum').querySelectorAll('button').forEach(b => b.classList.toggle('on', Number(b.dataset.v) === adj.num));
  $('adjNumRow').style.display = ud.mode === 'rally' ? 'none' : '';
}
$('bAdjust').addEventListener('click', () => {
  if (!ud || !ud.started || ud.endReq) return;
  adj = { s1: ud.s1, s2: ud.s2, serving: ud.serving, num: ud.num };
  $('adjN1').textContent = pairText(match.team1); $('adjN2').textContent = pairText(match.team2);
  const sb = $('adjServing').querySelectorAll('button');
  sb[0].textContent = pairText(match.team1); sb[1].textContent = pairText(match.team2);
  paintAdj(); openSheet('adjSheet');
});
document.querySelectorAll('[data-adj]').forEach(b => b.addEventListener('click', () => { adj[b.dataset.adj] = Math.max(0, adj[b.dataset.adj] + Number(b.dataset.d)); paintAdj(); }));
$('adjServing').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { adj.serving = Number(b.dataset.v); paintAdj(); }));
$('adjNum').querySelectorAll('button').forEach(b => b.addEventListener('click', () => { adj.num = Number(b.dataset.v); paintAdj(); }));
$('bAdjSave').addEventListener('click', () => { write(U.adjust(ud, adj)); closeSheets(); toast('Score updated.'); });
$('bAdjCancel').addEventListener('click', closeSheets);

/* end match: confirmation + press-and-hold (1.5 s) */
$('bEnd').addEventListener('click', () => {
  if (!ud || !ud.started) return;
  if (!U.canEnd(ud)) { toast("The score is tied. A match can't end on a tie.", true); return; }
  const w = ud.s1 > ud.s2 ? match.team1 : match.team2;
  $('endN1').textContent = pairText(match.team1); $('endN2').textContent = pairText(match.team2);
  $('endS').innerHTML = `${ud.s1}<em>–</em>${ud.s2}`;
  $('endWin').innerHTML = `Winner: <b>${esc(pairText(w))}</b>`;
  openSheet('endSheet');
});
$('bKeep').addEventListener('click', closeSheets);
const HOLD_MS = 1500;
let holdStart = 0, holdRaf = 0;
function holdReset(){ cancelAnimationFrame(holdRaf); holdStart = 0; $('bRecord').querySelector('i').style.width = '0'; $('bRecord').querySelector('span').textContent = 'Hold to record result'; }
function holdStep(){
  if (!holdStart) return;
  const p = Math.min(1, (performance.now() - holdStart) / HOLD_MS);
  $('bRecord').querySelector('i').style.width = (p * 100) + '%';
  if (p >= 1) { holdStart = 0; record(); return; }
  holdRaf = requestAnimationFrame(holdStep);
}
const rec = $('bRecord');
rec.addEventListener('pointerdown', e => { e.preventDefault(); rec.setPointerCapture && rec.setPointerCapture(e.pointerId); holdStart = performance.now(); rec.querySelector('span').textContent = 'Keep holding…'; holdRaf = requestAnimationFrame(holdStep); });
['pointerup','pointercancel','pointerleave'].forEach(ev => rec.addEventListener(ev, () => { if (holdStart) holdReset(); }));
rec.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && !holdStart) { e.preventDefault(); holdStart = performance.now(); holdRaf = requestAnimationFrame(holdStep); } });
rec.addEventListener('keyup', () => { if (holdStart) holdReset(); });
rec.addEventListener('contextmenu', e => e.preventDefault());
function record(){
  if (!ud || !U.canEnd(ud)) return closeSheets();
  endSentAt = Date.now();
  write({ endReq: { s1: ud.s1, s2: ud.s2, at: Date.now() } });
  closeSheets(); toast('Result sent.');
}

/* press-and-hold helper (Reset game timer) */
function makeHold(btn, label, done){
  let st = 0, raf = 0;
  const bar = btn.querySelector('i'), txt = btn.querySelector('span');
  const reset = () => { cancelAnimationFrame(raf); st = 0; bar.style.width = '0'; txt.textContent = label; };
  const step = () => { if (!st) return; const p = Math.min(1, (performance.now() - st) / HOLD_MS); bar.style.width = (p * 100) + '%'; if (p >= 1) { st = 0; reset(); done(); return; } raf = requestAnimationFrame(step); };
  btn.addEventListener('pointerdown', e => { e.preventDefault(); st = performance.now(); txt.textContent = 'Keep holding…'; raf = requestAnimationFrame(step); });
  ['pointerup','pointercancel','pointerleave'].forEach(ev => btn.addEventListener(ev, () => { if (st) reset(); }));
  btn.addEventListener('contextmenu', e => e.preventDefault());
  return reset;
}

/* pause / timeouts / reset (Tab 6 turns these on) */
$('bPause').addEventListener('click', () => {
  if (!ud || !ud.started || !mobile().pauseEnabled) return;
  const per = Number(mobile().timeoutsPerTeam) || 0;
  document.querySelectorAll('#pauseSheet [data-to]').forEach(b => {
    const t = Number(b.dataset.to), left = U.timeoutsLeft(ud, t, per);
    b.querySelector('span').textContent = `⏱ Timeout · ${pairText(t === 1 ? match.team1 : match.team2)}`;
    b.querySelector('small').textContent = `${left} of ${per} left`;
    b.disabled = left <= 0;
  });
  openSheet('pauseSheet');
});
document.querySelectorAll('#pauseSheet [data-to]').forEach(b => b.addEventListener('click', () => {
  const t = Number(b.dataset.to), m = mobile();
  write(U.startTimeout(ud, t, Date.now(), Number(m.timeoutSec) || 60, Number(m.timeoutsPerTeam) || 0));
  closeSheets(); cueShow(`Timeout · ${pairText(t === 1 ? match.team1 : match.team2)}`, `${m.timeoutSec} seconds`, ''); beep('side'); buzz([40, 40, 40]);
}));
$('bPausePlain').addEventListener('click', () => { write(U.startPause(ud, Date.now())); closeSheets(); cueShow('Game paused', 'The timer is stopped', 'undo'); beep('server'); });
$('bPauseCancel').addEventListener('click', closeSheets);
makeHold($('bReset'), '↺ Hold to reset the game timer to 00:00', () => {
  if (!ud || !match || !match.startedAt) return;
  write(U.resetClock(ud, Number(match.startedAt), Date.now())); closeSheets(); cueShow('Timer reset', 'Game timer is back to 00:00', 'point'); beep('point');
});
$('bResume').addEventListener('click', () => { if (ud && ud.pause) { write(U.resume(ud, Date.now())); cueShow('Game resumed', '', 'point'); beep('point'); buzz(20); } });

/* heartbeat, so Tab 6 shows this phone as signed in.
   It goes to its own doc (pklmng-umpire-presence), not the score doc: every TV, OBS and court screen listens to the score doc,
   so a beat there cost one read per screen every 20 s. Score taps still update lastSeen on the score doc. */
const BEAT_MS = 60000;
let lastBeat = 0;
function beat(){
  if (!(me && signedInOk() && mobile().enabled)) return;
  lastBeat = Date.now();
  db.collection(COL.umpirePresence).doc(String(me.court)).set({ court: me.court, lastSeen: lastBeat, ver: me.ver }).catch(() => {});
}
setInterval(beat, BEAT_MS);
setInterval(() => { if (Date.now() - lastBeat > BEAT_MS + 5000) beat(); }, 5000);   // first beat soon after sign-in

/* inline on*="…" handlers in the markup call these */
Object.assign(window, { toast, mobile, timerCfg, show, saveMe, keepAwake, watchCourt, signedInOk, route, freshDoc, write, syncDoc, scoringDoc, beep, buzz, cueShow, cueTop, flashTeam, feedback, paint, tick, openSheet, closeSheets, paintAdj, holdReset, holdStep, record, makeHold, $, esc, me, udRef, flipKey, pairLines, pairText });
