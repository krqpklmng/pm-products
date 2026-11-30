import { db as __db, firebase } from '../../shared/firebase.js';
import { getAuth, secondaryAuth } from '../../shared/auth.js';
import { COL } from '../../shared/collections.js';
import { APP } from '../../shared/config.js';

const EMAIL_DOMAIN = APP.emailSuffix;   // usernames become username@<VITE_LOGIN_EMAIL_DOMAIN> behind the scenes
const auth = getAuth(), fs = __db, FV = firebase.firestore.FieldValue, TS = firebase.firestore.Timestamp;
const USERS = COL.users;
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

/* ---- theme (same key as the admin app) ---- */
const htmlEl = document.documentElement;
function applyTheme(t){ htmlEl.setAttribute('data-theme', t); $('themeKnob').textContent = t === 'dark' ? '🌙' : '☀️'; localStorage.setItem('ccpc-theme', t); }
applyTheme(localStorage.getItem('ccpc-theme') || 'light');
$('themeToggle').addEventListener('click', () => applyTheme(htmlEl.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'));

let toastT = null;
function toast(m, err){ const t = $('toast'); t.textContent = m; t.className = 'toast show' + (err ? ' error' : ''); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 3200); }

/* ---- access gate: Google (VITE_SUPERADMIN_EMAIL) OR a passcode account with role "superadmin" ---- */
let me = null, started = false, bouncing = false, myUnsub = null;
function isGoogleSuper(u){ return !!u && APP.isSuperEmail(u.email) && u.emailVerified === true && u.providerData.some(p => p.providerId === 'google.com'); }
function gateFail(text){ $('gate').style.display = 'flex'; $('gateSpin').style.display = 'none'; $('gateMsg').textContent = text; $('gateBack').style.display = ''; }
function leave(url){ if (bouncing) return; bouncing = true; if (myUnsub) { try { myUnsub(); } catch (e) {} } auth.signOut().catch(() => {}).then(() => location.replace(url)); }
function licenseOk(d){ return !!d && d.active === true && !(d.validUntil && d.validUntil.toMillis && d.validUntil.toMillis() < Date.now()); }
function startApp(user, label){
  if (started) return; started = true; me = user;
  $('who').textContent = '👤 ' + label;
  $('gate').style.display = 'none'; $('app').style.display = '';
  listen();
}
$('btnLogout').addEventListener('click', () => { bouncing = true; auth.signOut().catch(() => {}).then(() => location.replace('login.html')); });
auth.onAuthStateChanged(user => {
  if (bouncing) return;
  if (!user) { location.replace('login.html'); return; }
  if (myUnsub) { try { myUnsub(); } catch (e) {} myUnsub = null; }
  if (isGoogleSuper(user)) { startApp(user, 'Superadmin (' + user.email + ')'); return; }
  myUnsub = fs.collection(USERS).doc(user.uid).onSnapshot(snap => {
    const d = snap.exists ? snap.data() : null;
    if (!d && snap.metadata.fromCache) { $('gateMsg').textContent = 'Waiting for a connection…'; return; }
    if (!licenseOk(d)) { leave('login.html?reason=license'); return; }
    if (d.role !== 'superadmin') { bouncing = true; location.replace('index.html'); return; }   // club users belong in the admin app
    startApp(user, (d.displayName || d.username) + ' (superadmin)');
  }, err => { if (err && err.code === 'permission-denied') leave('login.html?reason=license'); else gateFail("Can't verify your access. Check your internet connection and refresh."); });
});

/* ---- list ---- */
let users = [];
function statusOf(u){
  if (u.active !== true) return 'inactive';
  if (u.validUntil && u.validUntil.toMillis && u.validUntil.toMillis() < Date.now()) return 'expired';
  return 'active';
}
const STATUS_TXT = { active:'Active', inactive:'Inactive', expired:'Expired' };
function fmtDate(ts){ try { return ts && ts.toDate ? ts.toDate().toLocaleDateString([], { year:'numeric', month:'short', day:'numeric' }) : '—'; } catch (e) { return '—'; } }
function dateInputValue(ts){
  if (!ts || !ts.toDate) return '';
  const d = ts.toDate(), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function listen(){
  fs.collection(USERS).orderBy('createdAt', 'desc').onSnapshot(snap => {
    users = snap.docs.map(d => ({ id:d.id, ...d.data() }));
    render();
  }, err => toast('Could not load accounts: ' + err.message, true));
  setInterval(render, 60000);   // keeps "Expired" up to date
}
function render(){
  const q = $('search').value.trim().toLowerCase();
  const st = users.map(statusOf);
  $('tTotal').textContent = users.length;
  $('tActive').textContent = st.filter(x => x === 'active').length;
  $('tInactive').textContent = st.filter(x => x === 'inactive').length;
  $('tExpired').textContent = st.filter(x => x === 'expired').length;
  const list = users.filter(u => !q || (u.displayName || '').toLowerCase().includes(q) || (u.username || '').toLowerCase().includes(q));
  $('rows').innerHTML = list.length ? list.map(u => {
    const s = statusOf(u), mine = me && u.id === me.uid;
    return `<tr>
      <td><b>${esc(u.displayName || u.username)}</b>${mine ? '<span class="you">(you)</span>' : ''}</td>
      <td class="username">${esc(u.username)}</td>
      <td><span class="badge role">${u.role === 'superadmin' ? 'Superadmin' : 'Club user'}</span></td>
      <td><span class="badge ${s}">${STATUS_TXT[s]}</span></td>
      <td><div class="row-actions"><input type="date" value="${dateInputValue(u.validUntil)}" onchange="setValidUntil('${u.id}', this.value)" title="Leave empty for no expiry">
        ${u.validUntil ? `<button class="btn btn-ghost btn-sm" title="Remove the expiry date" onclick="setValidUntil('${u.id}','')">✕</button>` : '<span class="note">no expiry</span>'}</div></td>
      <td>${fmtDate(u.createdAt)}</td>
      <td><div class="row-actions">
        <button class="btn btn-sm ${u.active === true ? 'btn-danger' : 'btn-primary'}" ${mine ? 'disabled title="You can’t deactivate your own account"' : ''} onclick="toggleActive('${u.id}')">${u.active === true ? 'Deactivate' : 'Activate'}</button>
        <button class="btn btn-ghost btn-sm" title="Rename" onclick="renameUser('${u.id}')">✎</button>
      </div></td></tr>`;
  }).join('') : `<tr><td colspan="7" class="empty">${users.length ? 'No match.' : 'No accounts yet. Add the first one above.'}</td></tr>`;
}
$('search').addEventListener('input', render);

async function toggleActive(id){
  const u = users.find(x => x.id === id); if (!u) return;
  const next = u.active !== true;
  if (!next && !confirm(`Deactivate ${u.displayName || u.username}? They will no longer be able to log in.`)) return;
  try { await fs.collection(USERS).doc(id).update({ active: next, updatedAt: FV.serverTimestamp() }); toast(next ? 'Account activated.' : 'Account deactivated.'); }
  catch (err) { toast('Could not update: ' + err.message, true); }
}
async function setValidUntil(id, val){
  try {
    const ts = val ? TS.fromDate(new Date(val + 'T23:59:59')) : null;   // valid through the end of that day (local time)
    await fs.collection(USERS).doc(id).update({ validUntil: ts, updatedAt: FV.serverTimestamp() });
    toast(val ? 'Validity date saved.' : 'Expiry removed.');
  } catch (err) { toast('Could not update: ' + err.message, true); }
}
async function renameUser(id){
  const u = users.find(x => x.id === id); if (!u) return;
  const name = (prompt('Name', u.displayName || u.username) || '').trim();
  if (!name || name === u.displayName) return;
  try { await fs.collection(USERS).doc(id).update({ displayName: name, updatedAt: FV.serverTimestamp() }); toast('Name updated.'); }
  catch (err) { toast('Could not update: ' + err.message, true); }
}

/* ---- add account ---- */
const USER_RE = /^[a-z0-9._-]{3,30}$/;
$('btnGen').addEventListener('click', () => {
  const abc = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789', a = new Uint32Array(10);
  crypto.getRandomValues(a);
  $('fPass').value = Array.from(a, n => abc[n % abc.length]).join('');
});
function addMsg(kind, text){ const m = $('addMsg'); m.className = 'msg ' + kind; m.textContent = text; }

/* A second Firebase app is used to create the login, so the superadmin stays signed in on the main one. */
async function createLogin(username, password){
  const sec = secondaryAuth('pm-create-' + Date.now()), app = { auth: () => sec.auth, delete: sec.dispose };
  try {
    const a = app.auth();
    try { return (await a.createUserWithEmailAndPassword(username + EMAIL_DOMAIN, password)).user.uid; }
    catch (err) {
      if (err.code !== 'auth/email-already-in-use') throw err;
      // the login exists already (for example an earlier attempt stopped half way): reuse it if the password matches
      try { return (await a.signInWithEmailAndPassword(username + EMAIL_DOMAIN, password)).user.uid; }
      catch (e2) { const x = new Error('That username is already taken.'); x.code = 'pm/taken'; throw x; }
    } finally { try { await a.signOut(); } catch (e) {} }
  } finally { try { await app.delete(); } catch (e) {} }
}
$('addForm').addEventListener('submit', async e => {
  e.preventDefault(); addMsg('', '');
  const name = $('fName').value.trim(), username = $('fUser').value.trim().toLowerCase(), password = $('fPass').value;
  const role = $('fRole').value, until = $('fUntil').value, active = $('fActive').checked;
  if (!name) return addMsg('err', 'Enter a name.');
  if (!USER_RE.test(username)) return addMsg('err', 'Username must be 3–30 characters: a–z, 0–9, dot, dash or underscore.');
  if (password.length < 6) return addMsg('err', 'Password must be at least 6 characters.');
  if (users.some(u => (u.username || '').toLowerCase() === username)) return addMsg('err', 'That username already exists.');
  const btn = $('btnAdd'); btn.disabled = true; addMsg('', 'Creating…');
  try {
    const uid = await createLogin(username, password);
    if (users.some(u => u.id === uid)) throw Object.assign(new Error('That username is already taken.'), { code:'pm/taken' });
    await fs.collection(USERS).doc(uid).set({
      displayName: name, username, role, active,
      validUntil: until ? TS.fromDate(new Date(until + 'T23:59:59')) : null,
      createdAt: FV.serverTimestamp(), createdBy: me.email || me.uid
    });
    addMsg('ok', `Account “${username}” created${active ? ' and activated' : ' (inactive)'}. Give them the username and password.`);
    $('addForm').reset(); $('fActive').checked = true;
  } catch (err) {
    const c = err && err.code;
    if (c === 'pm/taken') addMsg('err', 'That username is already taken. Pick another one.');
    else if (c === 'auth/weak-password') addMsg('err', 'Password is too weak. Use at least 6 characters.');
    else if (c === 'auth/operation-not-allowed') addMsg('err', 'Enable Email/Password sign-in in Firebase → Authentication → Sign-in method.');
    else if (c === 'permission-denied') addMsg('err', 'Firestore rules blocked this. Publish the provided firestore.rules.');
    else addMsg('err', 'Could not create the account: ' + (err.message || err));
  } finally { btn.disabled = false; }
});

/* inline on*="…" handlers in the markup call these */
Object.assign(window, { applyTheme, toast, isGoogleSuper, gateFail, leave, licenseOk, startApp, statusOf, fmtDate, dateInputValue, listen, render, toggleActive, setValidUntil, renameUser, addMsg, createLogin, $, esc });
