/* PickleManage login gate, shared by every signed-in page (admin, scheduler, check-in).
   The page's code runs only after the user is signed in AND their license in pklmng-users/{uid} is valid.
   Firestore rules enforce the same license on every write; this gate only decides what the page shows. */
import { db } from './firebase.js';
import { getAuth } from './auth.js';
import { COL } from './collections.js';
import { APP } from './config.js';

export function isGoogleSuper(u) {
  return !!u && APP.isSuperEmail(u.email)
    && u.emailVerified === true && u.providerData.some(p => p.providerId === 'google.com');
}

/** { ok:true } or { ok:false, why:'license'|'expired' } */
export function licenseState(d, now = Date.now()) {
  if (!d || d.active !== true) return { ok: false, why: 'license' };
  if (d.validUntil && d.validUntil.toMillis && d.validUntil.toMillis() < now) return { ok: false, why: 'expired' };
  return { ok: true };
}

/**
 * @param {object} o
 * @param {{gate:string,msg:string,spin:string,back:string}} o.ids  element ids of the gate overlay
 * @param {string} [o.logoutBtn]  id of the "Log out" button
 * @param {(user, profile, isSuper:boolean) => void} o.onReady  called once
 */
export function startGate({ ids, logoutBtn, onReady }) {
  const auth = getAuth();
  const $ = id => document.getElementById(id);
  let started = false, bouncing = false, profile = null, unsub = null;

  function gateMsg(text, failed) {
    $(ids.gate).style.display = 'flex';
    $(ids.msg).textContent = text;
    $(ids.spin).style.display = failed ? 'none' : '';
    $(ids.back).style.display = failed ? '' : 'none';
  }
  function leave(url) {
    if (bouncing) return; bouncing = true;
    if (unsub) { try { unsub(); } catch (e) {} }
    auth.signOut().catch(() => {}).then(() => location.replace(url));
  }
  const bounce = reason => leave('login.html' + (reason ? '?reason=' + reason : ''));
  function begin(user, prof, isSuper) {
    if (started) return; started = true;
    $(ids.gate).style.display = 'none';
    onReady(user, prof, isSuper);
  }

  const back = $(ids.back);
  if (back && back.tagName !== 'A') back.addEventListener('click', () => location.replace('login.html'));
  if (logoutBtn && $(logoutBtn)) $(logoutBtn).addEventListener('click', () => {
    if (!confirm('Log out of PickleManage?')) return;
    leave('login.html');
  });

  auth.onAuthStateChanged(user => {
    if (bouncing) return;
    if (!user) { location.replace('login.html'); return; }
    if (unsub) { try { unsub(); } catch (e) {} unsub = null; }
    if (isGoogleSuper(user)) { begin(user, { displayName: 'Superadmin' }, true); return; }
    unsub = db.collection(COL.users).doc(user.uid).onSnapshot(snap => {
      if (!snap.exists && snap.metadata.fromCache) { gateMsg('Waiting for a connection to verify your license…'); return; }
      profile = snap.exists ? snap.data() : null;
      const st = licenseState(profile);
      if (!st.ok) { bounce(st.why); return; }
      begin(user, profile, profile.role === 'superadmin');
    }, err => {
      if (err && err.code === 'permission-denied') bounce('license');
      else gateMsg("Can't verify your license right now. Check your internet connection and refresh.", true);
    });
  });

  /* the license can run out while the page stays open */
  setInterval(() => {
    if (started && profile && !isGoogleSuper(auth.currentUser) && !licenseState(profile).ok) bounce(licenseState(profile).why);
  }, 60000);

  return { signOut: () => leave('login.html') };
}
