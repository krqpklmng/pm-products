// Demo request form for picklemanage.app, /cms and /atmos.
// Usage: <div data-intake data-product="cms|atmos|both" data-theme="light|dark"></div>
//        <script type="module" src="/intake.js"></script>
// Saves to Firestore collection pm-leads in the marketing project (picklemanager-fc0e2).
// Rules: see cms/marketing-firestore-rules.txt (anyone can create, only the owner can read).
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getFirestore, collection, addDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const app = initializeApp({
  apiKey: 'AIzaSyDX1T0sFa9yWksFg-uxrCf0CtElB9GnFi4',
  authDomain: 'picklemanager-fc0e2.firebaseapp.com',
  projectId: 'picklemanager-fc0e2',
  storageBucket: 'picklemanager-fc0e2.firebasestorage.app',
  messagingSenderId: '77638250972',
  appId: '1:77638250972:web:f81ac71c2b3b08b66f9f19',
}, 'intake');
const db = getFirestore(app);

const NOW_OPTIONS = ['Paper and group chats', 'Excel or Google Sheets', 'Reclub only', 'Another system', 'Not open yet'];
let uid = 0;

function markup(id) {
  const f = (name) => `${id}-${name}`;
  return `
<form novalidate>
  <fieldset>
    <legend>What do you need?</legend>
    <div class="ik-choices">
      <label class="ik-choice"><input type="radio" name="product" value="cms"><span>CMS for my venue</span></label>
      <label class="ik-choice"><input type="radio" name="product" value="atmos"><span>ATMOS for an event</span></label>
      <label class="ik-choice"><input type="radio" name="product" value="both"><span>Both</span></label>
    </div>
  </fieldset>
  <div class="ik-row">
    <div><label for="${f('name')}">Your name</label><input id="${f('name')}" name="name" autocomplete="name" maxlength="80" required aria-describedby="${f('name')}-e"><p class="ik-err" id="${f('name')}-e" aria-live="polite"></p></div>
    <div><label for="${f('org')}" data-org-label>Venue name</label><input id="${f('org')}" name="org" autocomplete="organization" maxlength="120"></div>
  </div>
  <div class="ik-row">
    <div><label for="${f('mobile')}">Mobile number</label><input id="${f('mobile')}" name="mobile" type="tel" autocomplete="tel" inputmode="tel" maxlength="20" placeholder="09XX XXX XXXX" aria-describedby="${f('contact')}-e"></div>
    <div><label for="${f('email')}">Email</label><input id="${f('email')}" name="email" type="email" autocomplete="email" maxlength="120" aria-describedby="${f('contact')}-e"></div>
  </div>
  <p class="ik-note">A mobile number or an email is enough.</p>
  <p class="ik-err" id="${f('contact')}-e" aria-live="polite"></p>
  <div class="ik-row">
    <div><label for="${f('city')}">City or province</label><input id="${f('city')}" name="city" autocomplete="address-level2" maxlength="80"></div>
    <div><label for="${f('courts')}">Number of courts</label><input id="${f('courts')}" name="courts" type="number" min="1" max="99" inputmode="numeric"></div>
  </div>
  <div data-for="venue">
    <label for="${f('now')}">What do you use now?</label>
    <select id="${f('now')}" name="now"><option value="">Choose one</option>${NOW_OPTIONS.map((o) => `<option>${o}</option>`).join('')}</select>
  </div>
  <div class="ik-row" data-for="event">
    <div><label for="${f('date')}">Event date</label><input id="${f('date')}" name="eventDate" type="date"></div>
    <div><label for="${f('players')}">Expected players</label><input id="${f('players')}" name="players" type="number" min="1" max="2000" inputmode="numeric"></div>
  </div>
  <div><label for="${f('msg')}">Anything else? <span class="ik-opt">Optional</span></label><textarea id="${f('msg')}" name="message" maxlength="1000"></textarea></div>
  <div class="ik-hp" aria-hidden="true"><label for="${f('web')}">Website</label><input id="${f('web')}" name="website" tabindex="-1" autocomplete="off"></div>
  <p class="ik-err" data-form-error role="alert"></p>
  <button class="ik-send" type="submit">Request a free demo</button>
  <p class="ik-note" style="margin:0">We use your details only to set up your demo and reply to you.</p>
</form>
<div class="ik-done" role="status" tabindex="-1" hidden>
  <strong>Request sent</strong>
  <p>Thanks. We'll reply by text or email to set up your demo.</p>
</div>`;
}

function mount(root) {
  const id = `ik${++uid}`;
  root.classList.add('ik');
  root.innerHTML = markup(id);
  const form = root.querySelector('form');
  const done = root.querySelector('.ik-done');
  const btn = form.querySelector('.ik-send');
  const formErr = form.querySelector('[data-form-error]');
  const el = (n) => form.elements[n];
  const nameErr = root.querySelector(`#${id}-name-e`);
  const contactErr = root.querySelector(`#${id}-contact-e`);

  const start = ['cms', 'atmos', 'both'].includes(root.dataset.product) ? root.dataset.product : 'cms';
  form.querySelector(`input[name=product][value=${start}]`).checked = true;

  function syncProduct() {
    const p = form.querySelector('input[name=product]:checked').value;
    form.querySelector('[data-for=venue]').hidden = p === 'atmos';
    form.querySelector('[data-for=event]').hidden = p === 'cms';
    form.querySelector('[data-org-label]').textContent = p === 'atmos' ? 'Club or organization' : 'Venue name';
  }
  form.querySelectorAll('input[name=product]').forEach((r) => r.addEventListener('change', syncProduct));
  syncProduct();

  const checkName = () => {
    const bad = !el('name').value.trim();
    el('name').setAttribute('aria-invalid', String(bad));
    nameErr.textContent = bad ? 'Enter your name.' : '';
    return !bad;
  };
  const checkContact = () => {
    const mobile = el('mobile').value.trim();
    const email = el('email').value.trim();
    let msg = '';
    if (!mobile && !email) msg = 'Enter a mobile number or an email so we can reply.';
    else if (mobile && !/^[+0-9 ()-]{7,20}$/.test(mobile)) msg = 'Check the mobile number. Use digits only, like 0917 123 4567.';
    else if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) msg = 'Check the email address, like name@example.com.';
    el('mobile').setAttribute('aria-invalid', String(!!msg && (!email || !!mobile)));
    el('email').setAttribute('aria-invalid', String(!!msg && (!mobile || !!email)));
    contactErr.textContent = msg;
    return !msg;
  };
  // Validate on blur; clear an error as soon as the field is fixed.
  el('name').addEventListener('blur', checkName);
  el('name').addEventListener('input', () => { if (nameErr.textContent) checkName(); });
  ['mobile', 'email'].forEach((n) => {
    el(n).addEventListener('blur', () => { if (el('mobile').value || el('email').value || contactErr.textContent) checkContact(); });
    el(n).addEventListener('input', () => { if (contactErr.textContent) checkContact(); });
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    formErr.textContent = '';
    const okName = checkName();
    const okContact = checkContact();
    if (!okName || !okContact) {
      (okName ? (el('mobile').value ? el('mobile') : el('email')) : el('name')).focus();
      return;
    }
    if (el('website').value) { form.hidden = true; done.hidden = false; return; } // bot

    const product = form.querySelector('input[name=product]:checked').value;
    const num = (v, max) => { const n = parseInt(v, 10); return Number.isFinite(n) && n > 0 && n <= max ? n : null; };
    const lead = {
      product,
      name: el('name').value.trim(),
      org: el('org').value.trim(),
      mobile: el('mobile').value.trim(),
      email: el('email').value.trim(),
      city: el('city').value.trim(),
      courts: num(el('courts').value, 99),
      now: product === 'atmos' ? '' : el('now').value,
      eventDate: product === 'cms' ? '' : el('eventDate').value,
      players: product === 'cms' ? null : num(el('players').value, 2000),
      message: el('message').value.trim(),
      page: location.pathname.slice(0, 40),
      status: 'new',
      at: serverTimestamp(),
    };
    btn.disabled = true;
    btn.textContent = 'Sending…';
    try {
      await addDoc(collection(db, 'pm-leads'), lead);
      form.hidden = true;
      done.hidden = false;
      done.focus?.();
    } catch (err) {
      formErr.textContent = 'Your request did not go through. Check your connection and try again.';
      btn.disabled = false;
      btn.textContent = 'Request a free demo';
    }
  });
}

document.querySelectorAll('[data-intake]').forEach(mount);
