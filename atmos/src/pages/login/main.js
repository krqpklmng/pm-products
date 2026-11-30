import { db as __db, firebase } from '../../shared/firebase.js';
import { getAuth } from '../../shared/auth.js';
import { COL } from '../../shared/collections.js';
import { APP } from '../../shared/config.js';

const EMAIL_DOMAIN = APP.emailSuffix;   // usernames become username@<VITE_LOGIN_EMAIL_DOMAIN> behind the scenes
const auth = getAuth(), fs = __db;

const $ = id => document.getElementById(id);
const alertEl = $('alert');
function showAlert(kind, title, text){
  alertEl.className = 'alert show ' + kind;
  alertEl.innerHTML = (title ? '<b></b>' : '') + '<span></span>';
  if (title) alertEl.querySelector('b').textContent = title;
  alertEl.querySelector('span').textContent = text || '';
}
function clearAlert(){ alertEl.className = 'alert'; alertEl.innerHTML = ''; }
function setBusy(on){
  $('btnLogin').disabled = on; $('btnGoogle').disabled = on;
  $('btnLogin').classList.toggle('loading', on);
  $('btnLoginTxt').textContent = on ? 'Signing in…' : 'Sign in';
}
$('eye').addEventListener('click', () => {
  const p = $('password'); const show = p.type === 'password';
  p.type = show ? 'text' : 'password';
  $('eye').setAttribute('aria-pressed', String(show));
  $('eye').setAttribute('aria-label', show ? 'Hide password' : 'Show password');
});

/* message coming from index.html / superadmin.html when a license is switched off or has run out */
(function(){
  const r = new URLSearchParams(location.search).get('reason');
  if (r === 'expired') showAlert('warn', 'License has expired', 'Your license is not valid anymore. Please contact your administrator.');
  else if (r === 'license') showAlert('warn', 'License is not valid', 'Your account is not active. Please contact your administrator.');
})();

let routing = false;
async function deny(kind, title, text){
  routing = true;
  try { await auth.signOut(); } catch (e) {}
  routing = false; setBusy(false);
  showAlert(kind, title, text);
}
async function route(user){
  if (routing) return;
  routing = true; setBusy(true);
  try {
    const isGoogle = user.providerData.some(p => p.providerId === 'google.com');
    if (isGoogle) {
      if (APP.isSuperEmail(user.email) && user.emailVerified) { location.replace('superadmin.html'); return; }
      routing = false; return deny('err', 'Not authorized', 'This Google account is not allowed to use ATMOS.');
    }
    const snap = await fs.collection(COL.users).doc(user.uid).get();
    const d = snap.exists ? snap.data() : null;
    if (!d || d.active !== true) { routing = false; return deny('err', 'License is not valid', 'Your account is not active. Please contact your administrator.'); }
    if (d.validUntil && d.validUntil.toMillis && d.validUntil.toMillis() < Date.now()) { routing = false; return deny('warn', 'License has expired', 'Your license is not valid anymore. Please contact your administrator.'); }
    location.replace(d.role === 'superadmin' ? 'superadmin.html' : 'index.html');
  } catch (err) {
    routing = false;
    if (err && err.code === 'permission-denied') return deny('err', 'License is not valid', 'Your account is not active. Please contact your administrator.');
    return deny('err', 'Could not verify your account', 'Check your internet connection and try again.');
  }
}
auth.onAuthStateChanged(u => { if (u) route(u); });

const USER_RE = /^[a-z0-9._-]{3,30}$/;
$('loginForm').addEventListener('submit', async e => {
  e.preventDefault(); clearAlert();
  const username = $('username').value.trim().toLowerCase(), password = $('password').value;
  if (!username || !password) { showAlert('err', '', 'Enter your username and password.'); return; }
  if (!USER_RE.test(username)) { showAlert('err', '', 'Incorrect username or password.'); return; }
  setBusy(true);
  try { await auth.signInWithEmailAndPassword(username + EMAIL_DOMAIN, password); }   // success continues in onAuthStateChanged
  catch (err) {
    setBusy(false);
    const c = err && err.code;
    if (c === 'auth/too-many-requests') showAlert('warn', 'Too many attempts', 'Please wait a few minutes and try again.');
    else if (c === 'auth/network-request-failed') showAlert('err', 'No connection', 'Check your internet connection and try again.');
    else if (c === 'auth/operation-not-allowed') showAlert('err', 'Setup needed', 'Email/Password sign-in is not enabled in Firebase yet.');
    else showAlert('err', '', 'Incorrect username or password.');
  }
});
$('btnGoogle').addEventListener('click', async () => {
  clearAlert(); setBusy(true);
  try { await auth.signInWithPopup(new firebase.auth.GoogleAuthProvider()); }
  catch (err) {
    setBusy(false);
    const c = err && err.code;
    if (c === 'auth/popup-closed-by-user' || c === 'auth/cancelled-popup-request') return;
    if (c === 'auth/popup-blocked') showAlert('warn', 'Pop-up blocked', 'Allow pop-ups for this page, then try again.');
    else if (c === 'auth/unauthorized-domain') showAlert('err', 'Setup needed', 'Add this website’s domain under Firebase → Authentication → Settings → Authorized domains.');
    else if (c === 'auth/operation-not-allowed') showAlert('err', 'Setup needed', 'Google sign-in is not enabled in Firebase yet.');
    else showAlert('err', 'Google sign-in failed', 'Please try again.');
  }
});

/* inline on*="…" handlers in the markup call these */
Object.assign(window, { showAlert, clearAlert, setBusy, deny, route, $ });
