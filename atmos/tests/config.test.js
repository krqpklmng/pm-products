import { describe, it, expect } from 'vitest';
import { assertConfig, buildConfig, REQUIRED_KEYS } from '../src/shared/config.js';
import { COL, PREFIX } from '../src/shared/collections.js';

describe('config', () => {
  it('assertConfig lists missing keys', () => {
    expect(assertConfig({})).toEqual(REQUIRED_KEYS);
    expect(REQUIRED_KEYS).toHaveLength(6);
    const full = Object.fromEntries(REQUIRED_KEYS.map(k => [k, 'x']));
    expect(assertConfig(full)).toEqual([]);
    expect(assertConfig({ ...full, VITE_FIREBASE_APP_ID: '  ' })).toEqual(['VITE_FIREBASE_APP_ID']);
  });

  it('builds court emails and suffix from the login domain', () => {
    const { APP, firebaseConfig } = buildConfig({ VITE_LOGIN_EMAIL_DOMAIN: '@club.test', VITE_FIREBASE_PROJECT_ID: 'p1', VITE_SUPERADMIN_EMAIL: 'A@B.com' });
    expect(APP.courtEmail(3)).toBe('court3@club.test');
    expect(APP.emailSuffix).toBe('@club.test');
    expect(APP.superadminEmail).toBe('a@b.com');
    expect(APP.isSuperEmail('a@b.com')).toBe(true);
    expect(firebaseConfig.projectId).toBe('p1');
  });

  it('accepts several superadmin emails', () => {
    const { APP } = buildConfig({ VITE_SUPERADMIN_EMAIL: ' One@x.com, two@y.com ' });
    expect(APP.superadminEmails).toEqual(['one@x.com', 'two@y.com']);
    expect(APP.isSuperEmail('TWO@y.com')).toBe(true);
    expect(APP.isSuperEmail('three@z.com')).toBe(false);
    expect(APP.isSuperEmail('')).toBe(false);
  });
});

describe('collections', () => {
  it('every collection starts with pklmng-', () => {
    expect(PREFIX).toBe('pklmng-');
    for (const v of Object.values(COL)) expect(v.startsWith('pklmng-')).toBe(true);
  });
  it('names are unique', () => {
    const v = Object.values(COL);
    expect(new Set(v).size).toBe(v.length);
  });
});
