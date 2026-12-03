import { describe, expect, it } from 'vitest';
import { createAccount, failedAttempt, FREE_TRIES, ITERATIONS, lockedFor, rehash, sanitizeAccount, sanitizeThrottle, verifyPassword } from '../src/core/account';
import { sanitizeAppData } from '../src/core/data';
import { createDemoData } from '../src/core/demo';

describe('local account', () => {
  it('hashes with a salt and verifies only the right password', async () => {
    const a = await createAccount('  Pat   Lee ', 'secret12', 100_000);
    expect(a.name).toBe('Pat Lee');
    expect(a.hash).not.toContain('secret');
    expect(await verifyPassword(a, 'secret12')).toBe(true);
    expect(await verifyPassword(a, 'secret13')).toBe(false);
    const b = await createAccount('Pat Lee', 'secret12', 100_000);
    expect(b.salt).not.toBe(a.salt);
    expect(b.hash).not.toBe(a.hash);
  });
  it('rejects weak input and invalid stored records', async () => {
    await expect(createAccount('P', 'secret12')).rejects.toThrow();
    await expect(createAccount('Pat', '123')).rejects.toThrow();
    const a = await createAccount('Pat Lee', 'secret12', 100_000);
    expect(sanitizeAccount(a)).toEqual(a);
    expect(sanitizeAccount({ ...a, iterations: 10 })).toBeUndefined();
    expect(sanitizeAccount({ ...a, hash: 'nope' })).toBeUndefined();
    expect(sanitizeAppData({ account: a }).account).toEqual(a);
    expect(sanitizeAppData({}).account).toBeUndefined();
  });
});

describe('demo data', () => {
  it('builds a complete fictional workspace that survives validation', () => {
    const d = createDemoData('2026-11-26');
    const ws = Object.values(d.workspaces)[0]!;
    expect(ws.people.length).toBe(9);
    expect(Object.keys(ws.attendance).length).toBeGreaterThan(5);
    expect(ws.announcements.length).toBe(2);
    const clean = sanitizeAppData(JSON.parse(JSON.stringify(d)));
    expect(Object.values(clean.workspaces)[0]!.people.length).toBe(9);
    expect(clean.account).toBeUndefined();
  });
});

describe('password hardening', () => {
  it('uses at least the OWASP PBKDF2-SHA256 iteration count', () => {
    expect(ITERATIONS).toBeGreaterThanOrEqual(600_000);
  });

  it('re-hashes with a new salt, keeping the name and creation time', async () => {
    const old = { ...(await createAccount('Pat Lee', 'secret12', 100_000)), createdAt: 1234 };
    const next = await rehash(old, 'new-pass-1', 120_000);
    expect(next).toMatchObject({ name: 'Pat Lee', createdAt: 1234, iterations: 120_000 });
    expect(next.salt).not.toBe(old.salt);
    expect(await verifyPassword(next, 'new-pass-1')).toBe(true);
    expect(await verifyPassword(next, 'secret12')).toBe(false);
    await expect(rehash(old, '123')).rejects.toThrow();
  });

  it('allows a few free tries, then locks for longer each time, capped at 15 minutes', () => {
    let t = { fails: 0, until: 0 };
    for (let i = 1; i < FREE_TRIES; i++) { t = failedAttempt(t, 0); expect(lockedFor(t, 0)).toBe(0); }
    t = failedAttempt(t, 0);
    expect(lockedFor(t, 0)).toBe(30_000);
    expect(lockedFor(t, 30_000)).toBe(0);
    t = failedAttempt(t, 0);
    expect(lockedFor(t, 0)).toBe(60_000);
    for (let i = 0; i < 20; i++) t = failedAttempt(t, 0);
    expect(lockedFor(t, 0)).toBe(15 * 60_000);
  });

  it('sanitises a stored throttle and never trusts a far-future lock beyond the cap', () => {
    expect(sanitizeThrottle(null)).toEqual({ fails: 0, until: 0 });
    expect(sanitizeThrottle({ fails: -3, until: 'soon' })).toEqual({ fails: 0, until: 0 });
    expect(lockedFor(sanitizeThrottle({ fails: 9, until: Number.MAX_SAFE_INTEGER }), 0)).toBe(15 * 60_000);
  });
});
