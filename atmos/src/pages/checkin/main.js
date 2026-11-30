import { db as __db, firebase } from '../../shared/firebase.js';
import { getAuth } from '../../shared/auth.js';
import { COL } from '../../shared/collections.js';
import { APP } from '../../shared/config.js';
import { startGate } from '../../shared/auth-gate.js';

(function(){
  'use strict';
  const CHECKIN = COL.checkin;
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const fmtTime = ms => ms ? new Date(ms).toLocaleTimeString([], { hour:'numeric', minute:'2-digit' }) : '';
  const PAY_LABEL = { cash:'Cash', gcash:'GCash', unpaid:'Unpaid' };

  const auth = getAuth(), db = __db;
  try { db.settings({ experimentalAutoDetectLongPolling: true, merge: true }); } catch (e) {}

  /* ================= auth gate (shared) ================= */
  let me = '';
  startGate({ ids: { gate: 'gate', msg: 'gateMsg', spin: 'gateSpin', back: 'gateBack' }, logoutBtn: 'btnLogout', onReady: begin });
  function begin(user, prof){
    me = (prof && (prof.displayName || prof.username)) || user.displayName || user.email || '';
    $('userTxt').textContent = me;
    startData();
  }

  /* ================= data ================= */
  let buckets = [], parts = [], checks = {}, sid = null, sessName = '', q = '';
  let gotB = false, gotP = false, unsubC = null;
  let collapsed = new Set();
  try { collapsed = new Set(JSON.parse(localStorage.getItem('pm-checkin-collapsed') || '[]')); } catch (e) {}
  const saveCollapsed = () => { try { localStorage.setItem('pm-checkin-collapsed', JSON.stringify([...collapsed])); } catch (e) {} };

  const syncHdr = () => document.documentElement.style.setProperty('--hdr', document.querySelector('header.top').offsetHeight + 'px');
  window.addEventListener('resize', syncHdr); syncHdr();

  function setLive(ok, t){ $('liveDot').classList.toggle('off', !ok); $('liveTxt').textContent = t; }
  function fail(what){ return err => { setLive(false, 'Offline'); toast(`Couldn't load ${what}: ${err && err.code === 'permission-denied' ? 'no permission' : (err.message || err)}`, true); }; }

  function startData(){
    db.collection(COL.buckets).onSnapshot(snap => {
      buckets = snap.docs.map(d => { const x = d.data(); return {
        key: d.id, label: x.name || 'Category', mode: x.mode,
        order: (x.order !== undefined && x.order !== null) ? Number(x.order) : (x.createdAtMs || 0), createdAtMs: x.createdAtMs || 0,
        teamNames: Array.isArray(x.teamNames) ? x.teamNames.slice(0, 2).map(n => String(n || '')) : [] }; })
        .sort((a, b) => a.order - b.order || a.createdAtMs - b.createdAtMs);
      gotB = true; render();
    }, fail('categories'));
    db.collection(COL.participants).onSnapshot(snap => {
      parts = snap.docs.map(d => ({ id: d.id, ...d.data() })); gotP = true; setLive(true, 'Live'); render();
    }, fail('players'));
    db.collection(COL.session).doc('state').onSnapshot(s => {
      const x = s.exists ? s.data() : {};
      const nid = x.currentSessionId || null; sessName = [x.currentSessionName, x.currentSessionDate].filter(Boolean).join(' · ');
      $('sessTxt').textContent = nid ? (sessName || 'Current session') : 'No active session';
      if (nid !== sid) { sid = nid; watchChecks(); }
      render();
    }, fail('session'));
  }
  function watchChecks(){
    if (unsubC) { unsubC(); unsubC = null; }
    checks = {};
    if (!sid) return;
    unsubC = db.collection(CHECKIN).where('sessionId', '==', sid).onSnapshot(snap => {
      checks = {}; snap.docs.forEach(d => { checks[d.id] = d.data(); }); render();
    }, fail('check-ins'));
  }

  /* ================= model ================= */
  function splitNames(n){
    const out = String(n || '').split(/\s+(?:and|&)\s+|\s*[\/+]\s*|\s*,\s*(?=\S)/i).map(s => s.trim()).filter(Boolean);
    return out.length ? out : [String(n || '').trim() || '(no name)'];
  }
  const keyOf = (pid, i) => `${sid || 'nosession'}__${pid}__${i}`;
  function splitCat(label){
    const i = label.indexOf('|');
    return i < 0 ? [label.trim(), ''] : [label.slice(0, i).trim(), label.slice(i + 1).trim()];
  }
  function teamNames(){
    const main = buckets.find(b => b.mode === 'battle' && (b.teamNames[0] || b.teamNames[1])) || {};
    const n = main.teamNames || [];
    return [n[0] || 'Team 1', n[1] || 'Team 2'];
  }
  // players per side -> [{ group, sub, bucket, entries:[{ pid, players:[{key,name}] }] }]
  function build(){
    const battle = buckets.filter(b => b.mode === 'battle'), bk = new Map(battle.map(b => [b.key, b]));
    const sides = { 1: [], 2: [], 0: [] };
    battle.forEach(b => {
      [1, 2, 0].forEach(side => {
        const ents = parts.filter(p => p.bucket === b.key && (side ? Number(p.battleTeam) === side : ![1, 2].includes(Number(p.battleTeam))))
          .sort((a, c) => String(a.name || '').localeCompare(String(c.name || '')))
          .map(p => ({ pid: p.id, players: splitNames(p.name).map((nm, i) => ({ key: keyOf(p.id, i), name: nm, pid: p.id, idx: i, entry: p.name, bucket: b.label, side })) }));
        if (ents.length) { const [g, s] = splitCat(b.label); sides[side].push({ group: g, sub: s, bucket: b, entries: ents }); }
      });
    });
    return { sides, hasBattle: battle.length > 0 };
  }
  const isIn = k => !!(checks[k] && checks[k].checkedIn);

  /* ================= render ================= */
  function matches(pl, toks){ if (!toks.length) return true; const n = norm(pl.name); return toks.every(t => n.includes(t)); }
  function chipHtml(pl, hit){
    const c = checks[pl.key] || {}, inn = !!c.checkedIn, pay = c.payment || '';
    const meta = inn ? `<span>✓ ${esc(fmtTime(c.checkedInAtMs))}</span>${pay ? `<span class="pay ${pay}">${PAY_LABEL[pay]}</span>` : ''}` : (pay && pay !== 'unpaid' ? `<span class="pay ${pay}">${PAY_LABEL[pay]}</span>` : '<span>Not here yet</span>');
    const note = c.notes ? '<span class="note-dot" title="Has a note">📝</span>' : '';
    return `<button type="button" class="chip${inn ? ' in' : ''}${hit ? ' hit' : ''}" data-k="${esc(pl.key)}" aria-label="${esc(pl.name)}, ${inn ? 'checked in at ' + esc(fmtTime(c.checkedInAtMs)) : 'not checked in'}"><span class="nm">${esc(pl.name)}</span><span class="meta">${meta}${note}</span></button>`;
  }
  function countOf(list){ let a = 0, t = 0; list.forEach(pl => { t++; if (isIn(pl.key)) a++; }); return [a, t]; }
  function bucketBtn(id, name, a, t, open, lvl){
    return `<button type="button" class="bhead" data-col="${esc(id)}" aria-expanded="${open}"><svg class="chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="bname">${esc(name)}</span><span class="bcount${t && a === t ? ' full' : ''}">${a}/${t}</span></button>`;
  }
  function renderSide(groups, side, toks){
    // cascade: group (e.g. "Mens") -> sub (e.g. "Novice") -> entries -> chips
    const order = [], byG = new Map();
    groups.forEach(x => { if (!byG.has(x.group)) { byG.set(x.group, []); order.push(x.group); } byG.get(x.group).push(x); });
    let html = '', all = [], shownAny = false;
    order.forEach(g => {
      const items = byG.get(g), gPlayers = [];
      let inner = '', gShown = false;
      items.forEach(it => {
        const pls = it.entries.flatMap(e => e.players); gPlayers.push(...pls);
        const vis = it.entries.filter(e => e.players.some(p => matches(p, toks)));
        if (!vis.length) return;
        gShown = true;
        const [a, t] = countOf(pls);
        const chips = `<div class="entries">${vis.map(e => `<div class="entry">${e.players.map(p => chipHtml(p, toks.length > 0 && matches(p, toks))).join('')}</div>`).join('')}</div>`;
        if (it.sub) {
          const id = `${side}|${it.bucket.key}`, open = toks.length > 0 || !collapsed.has(id);
          inner += `<div class="bucket lvl2">${bucketBtn(id, it.sub, a, t, open)}<div class="bbody"${open ? '' : ' hidden'}>${chips}</div></div>`;
        } else inner += chips;
      });
      all.push(...gPlayers);
      if (!gShown) return;
      shownAny = true;
      const [a, t] = countOf(gPlayers), id = `${side}|g|${g}`, open = toks.length > 0 || !collapsed.has(id);
      html += `<div class="bucket">${bucketBtn(id, g, a, t, open)}<div class="bbody"${open ? '' : ' hidden'}>${inner}</div></div>`;
    });
    if (!groups.length) html = '<div class="empty"><b>No players on this team yet</b>Assign players to this team in PickleManage.</div>';
    else if (!shownAny) html = '<div class="empty"><b>No match on this team</b>Try another spelling.</div>';
    return { html, count: countOf(all), shown: shownAny };
  }
  function render(){
    if (!gotB || !gotP) return;
    const { sides, hasBattle } = build(), names = teamNames(), toks = norm(q).split(' ').filter(Boolean);
    $('t1Name').textContent = names[0]; $('t2Name').textContent = names[1];
    const note = [];
    if (!hasBattle) note.push('No Team Battle category found. Set a category to "Team Battle (Dual Meet)" in PickleManage so players show here.');
    if (!sid) note.push('There is no active session, so check-ins can’t be saved yet. Start a session in PickleManage first.');
    $('notice').hidden = !note.length; $('notice').textContent = note.join(' ');
    [1, 2].forEach(s => {
      const r = renderSide(sides[s], String(s), toks);
      $('t' + s + 'Body').innerHTML = r.html;
      $('t' + s + 'Count').textContent = `${r.count[0]}/${r.count[1]}`;
      $('t' + s + 'Bar').style.width = r.count[1] ? (100 * r.count[0] / r.count[1]) + '%' : '0';
    });
    const ur = sides[0].length ? renderSide(sides[0], '0', toks) : null;
    $('unSec').hidden = !ur || (toks.length > 0 && !ur.shown);
    if (ur) { $('unBody').innerHTML = ur.html; $('unCount').textContent = `${ur.count[0]}/${ur.count[1]}`; }
    if (modalKey) refreshModalStatus();
  }

  /* ================= interactions ================= */
  document.addEventListener('click', e => {
    const h = e.target.closest('.bhead');
    if (h) {
      const id = h.dataset.col, open = h.getAttribute('aria-expanded') === 'true';
      h.setAttribute('aria-expanded', String(!open)); h.nextElementSibling.hidden = open;
      if (!q) { open ? collapsed.add(id) : collapsed.delete(id); saveCollapsed(); }
      return;
    }
    const c = e.target.closest('.chip');
    if (c) openModal(c.dataset.k, c);
  });
  let qt = null;
  $('q').addEventListener('input', () => { clearTimeout(qt); qt = setTimeout(() => { q = $('q').value.trim(); $('qClear').hidden = !q; render(); }, 120); });
  $('qClear').addEventListener('click', () => { $('q').value = ''; q = ''; $('qClear').hidden = true; render(); $('q').focus(); });
  document.addEventListener('keydown', e => { if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA' && !modalKey) { e.preventDefault(); $('q').focus(); } });

  /* ================= modal ================= */
  let modalKey = null, modalPl = null, pay = 'unpaid', lastFocus = null, busy = false;
  function findPlayer(k){
    const { sides } = build();
    for (const s of [1, 2, 0]) for (const g of sides[s]) for (const e of g.entries) for (const p of e.players) if (p.key === k) return { ...p, partners: e.players.filter(x => x.key !== k).map(x => x.name) };
    return null;
  }
  function setPay(v){ pay = v; document.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.pay === v))); }
  function refreshModalStatus(){
    const c = checks[modalKey] || {}, inn = !!c.checkedIn;
    $('mStatus').className = 'm-status' + (inn ? ' in' : '');
    $('mStatus').textContent = inn ? `Checked in at ${fmtTime(c.checkedInAtMs)}${c.checkedInBy ? ' by ' + c.checkedInBy : ''}` : 'Not checked in yet';
    $('mUndo').hidden = !inn;
    $('mSave').textContent = inn ? 'Save changes' : 'Check in';
  }
  function openModal(k, from){
    const pl = findPlayer(k); if (!pl) return;
    modalKey = k; modalPl = pl; lastFocus = from || document.activeElement;
    const c = checks[k] || {}, names = teamNames();
    $('mName').textContent = pl.name;
    $('mSub').textContent = [pl.bucket, pl.side ? names[pl.side - 1] : 'No team yet', pl.partners.length ? 'with ' + pl.partners.join(', ') : ''].filter(Boolean).join(' · ');
    setPay(c.payment || 'unpaid');
    $('mNotes').value = c.notes || '';
    refreshModalStatus();
    $('ov').classList.add('show'); $('ov').setAttribute('aria-hidden', 'false');
    setTimeout(() => (document.querySelector('.seg button[aria-pressed="true"]') || $('mSave')).focus(), 30);
  }
  function closeModal(){
    $('ov').classList.remove('show'); $('ov').setAttribute('aria-hidden', 'true');
    modalKey = null; modalPl = null;
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
    else if (lastFocus && lastFocus.dataset && lastFocus.dataset.k) { const el = document.querySelector(`.chip[data-k="${CSS.escape(lastFocus.dataset.k)}"]`); if (el) el.focus(); }
  }
  document.querySelectorAll('.seg button').forEach(b => b.addEventListener('click', () => setPay(b.dataset.pay)));
  $('mCancel').addEventListener('click', closeModal);
  $('ov').addEventListener('mousedown', e => { if (e.target === $('ov')) closeModal(); });
  document.addEventListener('keydown', e => {
    if (!modalKey) return;
    if (e.key === 'Escape') { e.preventDefault(); closeModal(); return; }
    if (e.key === 'Tab') { // keep focus inside the modal
      const f = [...document.querySelectorAll('.modal button:not([hidden]), .modal textarea')].filter(x => x.offsetParent !== null);
      if (!f.length) return; const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  async function write(data, okMsg){
    if (!sid) return toast('No active session. Start a session in PickleManage first.', true);
    if (busy) return; busy = true; $('mSave').disabled = $('mUndo').disabled = true;
    const pl = modalPl;
    try {
      await db.collection(CHECKIN).doc(modalKey).set({
        sessionId: sid, participantId: pl.pid, index: pl.idx, name: pl.name, entryName: pl.entry || '', category: pl.bucket, team: pl.side || 0,
        payment: pay, notes: $('mNotes').value.trim(), updatedBy: me, updatedAtMs: Date.now(),
        updatedAt: firebase.firestore.FieldValue.serverTimestamp(), ...data
      }, { merge: true });
      toast(okMsg); closeModal();
    } catch (err) {
      toast(err && err.code === 'permission-denied' ? 'Couldn’t save: your account has no permission to write check-ins.' : 'Couldn’t save. Check your connection and try again.', true);
    } finally { busy = false; $('mSave').disabled = $('mUndo').disabled = false; }
  }
  $('mSave').addEventListener('click', () => {
    const c = checks[modalKey] || {};
    if (c.checkedIn) write({}, `Saved ${modalPl.name}`);
    else write({ checkedIn: true, checkedInAtMs: Date.now(), checkedInBy: me }, `${modalPl.name} checked in`);
  });
  $('mUndo').addEventListener('click', () => {
    if (!confirm(`Undo check-in for ${modalPl.name}?`)) return;
    write({ checkedIn: false, checkedInAtMs: null, checkedInBy: null }, `Undid check-in for ${modalPl.name}`);
  });

  let tt = null;
  function toast(msg, err){ const t = $('toast'); t.textContent = msg; t.classList.toggle('err', !!err); t.classList.add('show'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('show'), err ? 4500 : 2200); }

})();
