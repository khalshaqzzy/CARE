import { AccountKind } from '@prisma/client';
import { describe, expect, it } from 'vitest';
import { passwordPolicyViolation } from '../../src/auth/password-policy';

const member = {
  accountKind: AccountKind.WORKFORCE,
  username: '00990001',
  noReg: '00990001',
  employeeName: 'Budi Santoso',
  birthDate: new Date('1990-02-28T00:00:00Z'),
};

describe('password policy (ADR-0089 §7)', () => {
  it('accepts long, uncommon passwords without composition rules', () => {
    for (const password of ['kopipagiline3', 'Mawar-Biru-77', 'tenangsaja', 'x9!Qm#2LpZ'])
      expect(passwordPolicyViolation(password, member)).toBeNull();
  });

  it('needs 8 characters for members and 12 for Admin app accounts', () => {
    expect(passwordPolicyViolation('kopi7an', member)).toBe('PASSWORD_TOO_SHORT');
    expect(passwordPolicyViolation('kopi7ang', member)).toBeNull();
    for (const accountKind of [AccountKind.CARE_ADMIN, AccountKind.DIVISION_ADMIN]) {
      const admin = { accountKind, username: 'care-admin' };
      expect(passwordPolicyViolation('kopipagi7ang', admin)).toBeNull();
      expect(passwordPolicyViolation('kopipagi7an', admin)).toBe('PASSWORD_TOO_SHORT');
    }
    expect(passwordPolicyViolation('k'.repeat(64) + 'q'.repeat(65), member)).toBe(
      'PASSWORD_TOO_LONG',
    );
  });

  it('refuses any whitespace', () => {
    for (const password of ['kopi pagi line3', 'kopipagi ', ' kopipagi', 'kopi\tpagi7'])
      expect(passwordPolicyViolation(password, member)).toBe('PASSWORD_HAS_WHITESPACE');
  });

  it('refuses common passwords, their digit/symbol variants and trivial patterns', () => {
    for (const password of [
      '12345678',
      'password',
      'Password123!',
      'P@ssw0rd2026',
      'Toyota123',
      'bismillah1',
      'qwerty123',
      'aaaaaaaa',
      '12121212',
      'abcdefgh',
      '98765432',
    ])
      expect(passwordPolicyViolation(password, member)).toBe('PASSWORD_TOO_COMMON');
  });

  it('refuses the No. Reg, the birth date in common formats and the name', () => {
    for (const password of [
      'xx00990001',
      'lahir28021990',
      'lahir1990-02-28',
      'tgl280290x',
      'santoso2026',
      'Budiiii#77',
      'B0di$antoso1',
    ])
      expect(passwordPolicyViolation(password, member), password).toBe(
        'PASSWORD_HAS_PERSONAL_DATA',
      );
  });
});
