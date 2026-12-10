import { describe, expect, it } from 'vitest';
import { checkPassword } from './password-strength';

const ids = ['00990001'];
const name = 'Budi Santoso';

describe('password strength hint', () => {
  it('shows nothing until the user types', () => {
    expect(checkPassword('', ids, name)).toEqual({ rules: [false, false, false], level: 0 });
  });

  it('is weak while any rule fails', () => {
    expect(checkPassword('kopi7an', ids, name).level).toBe(1);
    expect(checkPassword('kopi pagi line3', ids, name).rules[0]).toBe(false);
    expect(checkPassword('Password123', ids, name).rules[1]).toBe(false);
    expect(checkPassword('12345678', ids, name).rules[1]).toBe(false);
    expect(checkPassword('reg00990001', ids, name).rules[2]).toBe(false);
    expect(checkPassword('santoso#77', ids, name).rules[2]).toBe(false);
  });

  it('grades passing passwords by length and variety', () => {
    expect(checkPassword('kopipagi', ids, name).level).toBe(2);
    expect(checkPassword('Kopi-pagi7', ids, name).level).toBe(3);
    expect(checkPassword('kopipagiline', ids, name).level).toBe(3);
  });
});
