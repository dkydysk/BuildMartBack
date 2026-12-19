import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../src/modules/auth/password';

describe('password hashing (bcrypt)', () => {
  it('stores a salted bcrypt hash instead of the password', async () => {
    const first = await hashPassword('Secret123!');
    const second = await hashPassword('Secret123!');

    expect(first).toMatch(/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/);
    expect(first).not.toContain('Secret123!');
    // A new random salt every time: the same password gives different hashes.
    expect(first).not.toBe(second);
  });

  it('verifies passwords against the stored hash', async () => {
    const hash = await hashPassword('Secret123!');

    expect(await verifyPassword('Secret123!', hash)).toBe(true);
    expect(await verifyPassword('secret123!', hash)).toBe(false);
  });
});
