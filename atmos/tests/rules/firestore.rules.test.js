// Runs against the Firestore emulator: npm run test:rules
import { readFileSync } from 'node:fs';
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, Timestamp } from 'firebase/firestore';

const DOMAIN = 'picklemanage.app', SUPER = 'ton.quinton@gmail.com';
let env;

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-pklmng',
    firestore: { rules: readFileSync(new URL('../../firebase/firestore.rules', import.meta.url), 'utf8') },
  });
});
afterAll(() => env && env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    const future = Timestamp.fromMillis(Date.now() + 864e5), past = Timestamp.fromMillis(Date.now() - 864e5);
    await setDoc(doc(db, 'pklmng-users/club'), { active: true, role: 'admin', validUntil: future });
    await setDoc(doc(db, 'pklmng-users/expired'), { active: true, role: 'admin', validUntil: past });
    await setDoc(doc(db, 'pklmng-users/off'), { active: false, role: 'admin' });
    await setDoc(doc(db, 'pklmng-users/boss'), { active: true, role: 'superadmin' });
    await setDoc(doc(db, 'pklmng-umpire-logins/courts'), { courts: { 1: { username: 'court1', pin: '123456', ver: 1 } } });
    await setDoc(doc(db, 'pklmng-participants/p1'), { name: 'A' });
  });
});

const anon = () => env.unauthenticatedContext().firestore();
const as = (uid, email, extra = {}) => env.authenticatedContext(uid, { email, ...extra }).firestore();
const club = () => as('club', 'club' + '@' + DOMAIN);
const court = n => as('court' + n, `court${n}@${DOMAIN}`);
const google = () => as('g', SUPER, { email_verified: true, firebase: { sign_in_provider: 'google.com' } });

describe('anonymous visitor (TV, OBS, public pages)', () => {
  it('can read display data', async () => {
    for (const c of ['pklmng-matches', 'pklmng-buckets', 'pklmng-session', 'pklmng-events', 'pklmng-playoffs',
      'pklmng-public-schedules', 'pklmng-public-status', 'pklmng-public-board', 'pklmng-umpire', 'pklmng-sponsor-shows'])
      await assertSucceeds(getDoc(doc(anon(), c, 'x')));
    await assertSucceeds(getDoc(doc(anon(), 'pklmng-sponsor-shows/main/sponsors/s1')));
  });
  it('cannot write anything', async () => {
    for (const c of ['pklmng-matches', 'pklmng-events', 'pklmng-umpire', 'pklmng-public-board', 'pklmng-sponsor-shows', 'pklmng-users'])
      await assertFails(setDoc(doc(anon(), c, '1'), { x: 1 }));
    await assertFails(setDoc(doc(anon(), 'pklmng-sponsor-shows/main/sponsors/s1'), { x: 1 }));
  });
  it('cannot read admin data or umpire PINs', async () => {
    await assertFails(getDoc(doc(anon(), 'pklmng-participants/p1')));
    await assertFails(getDoc(doc(anon(), 'pklmng-umpire-logins/courts')));
    await assertFails(getDoc(doc(anon(), 'pklmng-logs/x')));
    await assertFails(getDoc(doc(anon(), 'pklmng-checkin/x')));
  });
  it('unknown collections are denied', async () => {
    await assertFails(getDoc(doc(anon(), 'membershipApplications/x')));
    await assertFails(setDoc(doc(anon(), 'anything/x'), { x: 1 }));
  });
});

describe('licensed club account', () => {
  it('can read and write admin data', async () => {
    await assertSucceeds(getDoc(doc(club(), 'pklmng-participants/p1')));
    await assertSucceeds(setDoc(doc(club(), 'pklmng-participants/p2'), { name: 'B' }));
    await assertSucceeds(setDoc(doc(club(), 'pklmng-matches/m1'), { court: 1 }));
    await assertSucceeds(setDoc(doc(club(), 'pklmng-umpire/3'), { s1: 0 }));
    await assertSucceeds(getDoc(doc(club(), 'pklmng-umpire-logins/courts')));
  });
  it('unknown collection is denied even when licensed', async () => {
    await assertFails(setDoc(doc(club(), 'pkl-queue-matches/m1'), { x: 1 }));
  });
  it('cannot edit licenses', async () => {
    await assertSucceeds(getDoc(doc(club(), 'pklmng-users/club')));
    await assertFails(getDoc(doc(club(), 'pklmng-users/boss')));
    await assertFails(setDoc(doc(club(), 'pklmng-users/club'), { active: true, role: 'superadmin' }));
  });
});

describe('expired or inactive license', () => {
  it('expired license is denied', async () => {
    const db = as('expired', 'expired@' + DOMAIN);
    await assertFails(setDoc(doc(db, 'pklmng-participants/p3'), { name: 'C' }));
    await assertFails(getDoc(doc(db, 'pklmng-participants/p1')));
  });
  it('inactive license is denied', async () => {
    await assertFails(setDoc(doc(as('off', 'off@' + DOMAIN), 'pklmng-matches/m1'), { x: 1 }));
  });
  it('signed-in user without a profile is denied', async () => {
    await assertFails(setDoc(doc(as('nobody', 'nobody@' + DOMAIN), 'pklmng-matches/m1'), { x: 1 }));
  });
});

describe('umpire phones', () => {
  it('court umpire can write its own court', async () => {
    await assertSucceeds(setDoc(doc(court(2), 'pklmng-umpire/2'), { s1: 1, s2: 0 }));
  });
  it('court umpire cannot write another court', async () => {
    await assertFails(setDoc(doc(court(2), 'pklmng-umpire/1'), { s1: 11 }));
    await assertFails(setDoc(doc(court(12), 'pklmng-umpire/1'), { s1: 11 }));
  });
  it('court umpire cannot touch the queue, admin data or PINs', async () => {
    await assertFails(setDoc(doc(court(1), 'pklmng-matches/m1'), { status: 'done' }));
    await assertFails(getDoc(doc(court(1), 'pklmng-umpire-logins/courts')));
    await assertFails(getDoc(doc(court(1), 'pklmng-participants/p1')));
  });
  it('court umpire can beat its own presence doc only; the public cannot read presence', async () => {
    await assertSucceeds(setDoc(doc(court(2), 'pklmng-umpire-presence/2'), { court: 2, lastSeen: 1, ver: 1 }));
    await assertFails(setDoc(doc(court(2), 'pklmng-umpire-presence/1'), { court: 1, lastSeen: 1 }));
    await assertFails(getDoc(doc(anon(), 'pklmng-umpire-presence/2')));
    await assertSucceeds(getDoc(doc(club(), 'pklmng-umpire-presence/2')));
  });
  it('a look-alike email on another domain is not a court', async () => {
    await assertFails(setDoc(doc(as('x', 'court1@evil.test'), 'pklmng-umpire/1'), { s1: 11 }));
  });
});

describe('superadmin', () => {
  it('Google superadmin can manage licenses', async () => {
    await assertSucceeds(setDoc(doc(google(), 'pklmng-users/new'), { active: true, role: 'admin' }));
  });
  it('the superadmin email without Google sign-in is not superadmin', async () => {
    await assertFails(setDoc(doc(as('fake', SUPER, { email_verified: true, firebase: { sign_in_provider: 'password' } }), 'pklmng-users/new'), { active: true }));
  });
  it('passcode superadmin with a valid license can manage licenses', async () => {
    await assertSucceeds(setDoc(doc(as('boss', 'boss@' + DOMAIN), 'pklmng-users/new2'), { active: true, role: 'admin' }));
  });
});
