import { db as __db, firebase } from '../../shared/firebase.js';
import { COL } from '../../shared/collections.js';
import { APP } from '../../shared/config.js';
import '../../shared/game-timer.js';
import '../../shared/umpire-logic.js';

/* One court's score bug for OBS. Reads only (no login needed): the match on the court, the umpire's
   pklmng-umpire doc (score, serve, pauses), settings (Tab 7 look, TV title/logo, game timer) and winner events. */
const P = new URLSearchParams(location.search), COURT = Math.max(1, Math.min(5, Number(P.get('court')) || 1));
const db = __db;
try { db.settings({ experimentalAutoDetectLongPolling: true, merge: true }); } catch (e) {}
const $ = id => document.getElementById(id), GT = window.GameTimer, U = window.UmpireLogic;
let ds = {}, logo = null, buckets = {}, match = null, live = null, sessionName = '', winTimer = 0;

if (P.get('preview') === '1') { document.body.classList.add('preview'); const fitP = () => document.body.style.transform = `scale(${innerWidth / 1920})`; addEventListener('resize', fitP); fitP(); }

function look(){ return Object.assign({ bg:'transparent', colorA:'#1f6fd6', colorB:'#e5484d', pos:'bl' }, ds.obs || {}); }
/* one-liner: { on, text } per court in displaySettings.obs.lines; the Tab 7 preview can send unsaved typing */
let linePreview = null;
function lineFor(){
  const l = linePreview || (((ds.obs || {}).lines || {})[String(COURT)]) || {};
  return l.on ? String(l.text || '').trim().slice(0, 60) : '';
}
if (P.get('preview') === '1') addEventListener('message', e => {
  const m = e.data || {};
  if (e.origin !== location.origin || m.type !== 'pm-obs-line' || Number(m.court) !== COURT) return;
  linePreview = { on: !!m.on, text: m.text }; paint();
});
const names = t => (t || []).map(p => p.name).join(' / ');

db.collection(COL.events).doc('displaySettings').onSnapshot(d => { ds = d.exists ? d.data() : {}; linePreview = null; paint(); }, err);
db.collection(COL.events).doc('tvLogo').onSnapshot(d => { logo = d.exists ? d.data() : null; paint(); }, err);
db.collection(COL.session).doc('state').onSnapshot(d => { sessionName = (d.exists && d.data().currentSessionName) || ''; paint(); }, err);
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
  if (seen === null) { seen = new Set(docs.map(d => d.id)); return; }      // ignore old results on load
  docs.forEach(e => {
    if (seen.has(e.id)) return; seen.add(e.id);
    const c = e.createdAt, at = c && c.toMillis ? c.toMillis() : c && c.seconds ? c.seconds * 1000 : Date.now();
    if (e.type === 'winner' && Date.now() - at < 60000) showWinner(e);      // only fresh results
  });
}, err);
function err(e){ $('st').textContent = 'Connection problem: ' + (e && (e.code || e.message)); $('st').style.display = 'block'; }

function liveFor(m){ return live && m && live.matchDocId === m.id ? live : null; }

function paint(){
  const L = look();
  document.body.classList.toggle('green', L.bg === 'green');
  ['bug','win'].forEach(id => { $(id).classList.remove('pos-bl','pos-br','pos-tl','pos-tr'); $(id).classList.add('pos-' + (L.pos || 'bl')); });
  document.documentElement.style.setProperty('--a', L.colorA); document.documentElement.style.setProperty('--b', L.colorB);
  $('rowA').style.setProperty('--c', L.colorA); $('rowB').style.setProperty('--c', L.colorB);
  const th = ds.tvHeader || {};
  $('title').textContent = (th.title || '').trim() || (th.sub || '').trim() || sessionName || 'ATMOS';
  if (logo && logo.url) { $('lg').src = logo.url; $('lg').hidden = false; } else $('lg').hidden = true;
  const bug = $('bug');
  if (!match || winTimer) { bug.classList.add('hide'); return; }
  $('sub').textContent = ['Court ' + COURT, buckets[match.bucket] || ''].filter(Boolean).join(' · ');
  $('nA').textContent = names(match.team1); $('nB').textContent = names(match.team2);
  /* playoff game: gold tab with the round, and for a Best of 3/5 the game number and series score (top team – bottom team) */
  const po = match.playoff;
  $('po').innerHTML = !po ? '' : `<span class="r">🏆 ${esc(po.label || po.round || 'Playoffs')}</span>${po.bestOf > 1
    ? `<span class="g">GAME ${Number(po.game) || 1} OF ${po.bestOf}<i>·</i><span class="ss"><span class="sa">${Number(po.seriesA) || 0}</span>–<span class="sb">${Number(po.seriesB) || 0}</span></span></span>` : ''}`;
  const u = liveFor(match), mob = ds.mobile || {}, scoring = !!(u && u.started && mob.enabled && match.status === 'playing');
  bug.classList.toggle('noscore', !scoring);
  if (scoring) {
    $('cA').textContent = u.s1; $('cB').textContent = u.s2;
    $('sA').classList.toggle('on', u.serving === 1); $('sB').classList.toggle('on', u.serving === 2);
    $('call').textContent = U.call(u);
  } else $('call').textContent = '';
  const ln = lineFor();
  $('line').textContent = ln; bug.classList.toggle('hasline', !!ln);
  bug.classList.remove('hide');
  tick();
}
function tick(){
  if (!match) return;
  const cfg = GT.normalize(ds.gameTimer), u = liveFor(match), ck = GT.clockFor(match, cfg, Date.now(), u), c = $('clk');
  c.className = 'clk'; $('tagA').textContent = ''; $('tagB').textContent = '';
  if (ck.phase === 'warmup') { c.classList.add('warm'); c.innerHTML = '<small>WARM-UP</small>' + GT.formatClock(ck.secs); }
  else if (ck.phase === 'ready') { c.classList.add('warm'); c.textContent = 'READY'; }
  else if (ck.phase === 'playing' && ck.paused) {
    if (ck.paused === 'timeout') { c.classList.add('to'); c.innerHTML = '<small>TIMEOUT</small>' + GT.formatClock(ck.pauseLeft); $(ck.pauseTeam === 2 ? 'tagB' : 'tagA').textContent = 'TIMEOUT'; }
    else { c.classList.add('pz'); c.innerHTML = '<small>PAUSED</small>' + GT.formatClock(ck.secs); }
  }
  else if (ck.phase === 'playing') {
    const lv = cfg.enabled ? { warn1:'w1', warn2:'w2', final:'fin', over:'over' }[ck.level] : '';
    if (lv) c.classList.add(lv);
    c.textContent = GT.formatClock(ck.secs);
  } else c.textContent = '';
}
setInterval(tick, 1000);

function showWinner(e){
  const L = look(), w = e.winner === 'team2' ? 2 : 1;
  $('wBar').style.background = w === 1 ? L.colorA : L.colorB;
  $('wN').innerHTML = `${esc(((w === 1 ? e.team1 : e.team2) || []).join(' / '))}<small>${esc(['Court ' + COURT, buckets[e.bucket] || ''].filter(Boolean).join(' · '))}</small>`;
  $('wS').textContent = `${e.score1}–${e.score2}`;
  clearTimeout(winTimer); $('bug').classList.add('hide'); $('win').classList.remove('hide');
  winTimer = setTimeout(() => { $('win').classList.add('hide'); winTimer = 0; paint(); }, 12000);
}
function esc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c])); }

/* inline on*="…" handlers in the markup call these */
Object.assign(window, { look, lineFor, err, liveFor, paint, tick, showWinner, esc, $, names });
