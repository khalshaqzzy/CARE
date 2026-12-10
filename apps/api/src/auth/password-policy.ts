import { AccountKind } from '@prisma/client';

/**
 * Password policy for new passwords (ADR-0089 §7): length, no whitespace,
 * no common passwords, no personal data and no trivial patterns. There are no
 * composition rules; length and the blocklist carry the strength.
 */
export const PASSWORD_MIN_LENGTH = 8;
export const ADMIN_PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

export type PasswordPolicyViolation =
  | 'PASSWORD_TOO_SHORT'
  | 'PASSWORD_TOO_LONG'
  | 'PASSWORD_HAS_WHITESPACE'
  | 'PASSWORD_TOO_COMMON'
  | 'PASSWORD_HAS_PERSONAL_DATA';

export type PasswordOwner = {
  accountKind: AccountKind;
  username: string;
  noReg?: string | null;
  employeeName?: string | null;
  birthDate?: Date | null;
};

// Most common passwords worldwide and in Indonesia, lower-cased. The check
// also catches these words followed by digits or symbols (see `baseWord`).
const COMMON_PASSWORDS = new Set([
  '123456',
  '1234567',
  '12345678',
  '123456789',
  '1234567890',
  '12345678910',
  '0123456789',
  '987654321',
  '9876543210',
  '87654321',
  '7654321',
  '654321',
  '111111',
  '1111111',
  '11111111',
  '000000',
  '00000000',
  '112233',
  '11223344',
  '121212',
  '123123',
  '12341234',
  '123321',
  '1234554321',
  '123qwe',
  '1q2w3e',
  '1q2w3e4r',
  '1q2w3e4r5t',
  'qwerty',
  'qwerty1',
  'qwerty12',
  'qwerty123',
  'qwertyui',
  'qwertyuiop',
  'asdfgh',
  'asdfghjk',
  'asdfghjkl',
  'zxcvbn',
  'zxcvbnm',
  'qazwsx',
  'qazwsxedc',
  '1qaz2wsx',
  'abc123',
  'abcd1234',
  'abcdefg',
  'abcdefgh',
  'aa123456',
  'a1b2c3d4',
  'password',
  'password1',
  'passw0rd',
  'p@ssw0rd',
  'p@ssword',
  'pass1234',
  'admin',
  'admin123',
  'administrator',
  'root',
  'welcome',
  'welcome1',
  'letmein',
  'login',
  'master',
  'secret',
  'sunshine',
  'princess',
  'dragon',
  'monkey',
  'football',
  'baseball',
  'iloveyou',
  'loveyou',
  'trustno1',
  'starwars',
  'whatever',
  'superman',
  'batman',
  'shadow',
  'michael',
  'charlie',
  'jessica',
  'freedom',
  'computer',
  'internet',
  'samsung',
  'google',
  'android',
  'iphone',
  'changeme',
  'default',
  'guest',
  'test',
  'test123',
  'testing',
  'user',
  'user123',
  'bismillah',
  'alhamdulillah',
  'assalamualaikum',
  'indonesia',
  'merdeka',
  'jakarta',
  'bandung',
  'surabaya',
  'karawang',
  'bekasi',
  'cikarang',
  'sayang',
  'sayangku',
  'cinta',
  'cintaku',
  'kasih',
  'rahasia',
  'rahasiaku',
  'katasandi',
  'sandi',
  'kunci',
  'masuk',
  'karyawan',
  'pegawai',
  'pabrik',
  'toyota',
  'avanza',
  'innova',
  'kijang',
  'fortuner',
  'yaris',
  'honda',
  'yamaha',
  'suzuki',
  'persib',
  'persija',
  'arema',
  'garuda',
  'mamah',
  'mamaku',
  'papah',
  'bapak',
  'ibu',
  'anakku',
  'keluarga',
  'allah',
  'muhammad',
  'care',
  'care123',
  'satucare',
  'serikat',
  'komite',
]);

const LEET: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  $: 's',
};

/** The word part of passwords like `Toyota123!` or `P@ssw0rd2026`. */
function baseWord(lower: string) {
  return lower.replace(/[^a-z0-9@$]+$/u, '').replace(/[0-9]+$/u, '');
}

function deLeet(value: string) {
  return value.replace(/[013457@$]/gu, (char) => LEET[char] ?? char);
}

function isTrivialPattern(value: string) {
  const chars = [...value];
  if (new Set(chars).size <= 2) return true; // aaaaaaaa, 12121212, abababab
  const codes = chars.map((char) => char.codePointAt(0)!);
  const steps = codes.slice(1).map((code, index) => code - codes[index]!);
  return steps.every((step) => step === 1) || steps.every((step) => step === -1); // abcdefgh, 98765432
}

function isCommon(password: string) {
  const lower = password.toLocaleLowerCase('en-US');
  const candidates = new Set([lower, baseWord(lower), deLeet(lower), baseWord(deLeet(lower))]);
  return [...candidates].some((candidate) => candidate && COMMON_PASSWORDS.has(candidate));
}

/** Birth date in the formats people type: 28021990, 1990-02-28, 280290, 28/02/1990, ... */
function birthDateForms(date: Date) {
  const iso = date.toISOString().slice(0, 10);
  const [yyyy, mm, dd] = iso.split('-') as [string, string, string];
  const yy = yyyy.slice(2);
  return [
    `${dd}${mm}${yyyy}`,
    `${yyyy}${mm}${dd}`,
    `${mm}${dd}${yyyy}`,
    `${dd}${mm}${yy}`,
    `${yy}${mm}${dd}`,
  ];
}

function hasPersonalData(password: string, owner: PasswordOwner) {
  const lower = password.toLocaleLowerCase('en-US');
  const digits = password.replace(/\D/gu, '');
  const identifiers = [owner.username, owner.noReg]
    .filter((value): value is string => !!value && value.length >= 4)
    .map((value) => value.toLocaleLowerCase('en-US'));
  if (identifiers.some((value) => lower.includes(value))) return true;
  if (owner.birthDate && digits.length >= 6) {
    if (birthDateForms(owner.birthDate).some((form) => digits.includes(form))) return true;
  }
  const nameParts = [owner.employeeName]
    .filter((value): value is string => !!value)
    .flatMap((value) => value.toLocaleLowerCase('id-ID').split(/[^\p{L}]+/u))
    .filter((part) => part.length >= 4);
  const letters = deLeet(lower);
  return nameParts.some((part) => letters.includes(part));
}

/** The first rule the password breaks, or null when it meets the policy. */
export function passwordPolicyViolation(
  password: string,
  owner: PasswordOwner,
): PasswordPolicyViolation | null {
  const adminApp =
    owner.accountKind === AccountKind.CARE_ADMIN ||
    owner.accountKind === AccountKind.DIVISION_ADMIN;
  const minimum = adminApp ? ADMIN_PASSWORD_MIN_LENGTH : PASSWORD_MIN_LENGTH;
  if (/\s/u.test(password)) return 'PASSWORD_HAS_WHITESPACE';
  if ([...password].length < minimum) return 'PASSWORD_TOO_SHORT';
  if ([...password].length > PASSWORD_MAX_LENGTH) return 'PASSWORD_TOO_LONG';
  if (isCommon(password) || isTrivialPattern(password)) return 'PASSWORD_TOO_COMMON';
  if (hasPersonalData(password, owner)) return 'PASSWORD_HAS_PERSONAL_DATA';
  return null;
}

export const passwordPolicyMessages: Record<PasswordPolicyViolation, string> = {
  PASSWORD_TOO_SHORT: 'Password terlalu pendek.',
  PASSWORD_TOO_LONG: 'Password terlalu panjang.',
  PASSWORD_HAS_WHITESPACE: 'Password tidak boleh mengandung spasi.',
  PASSWORD_TOO_COMMON: 'Password terlalu mudah ditebak.',
  PASSWORD_HAS_PERSONAL_DATA: 'Password tidak boleh memuat No. Reg, tanggal lahir, atau nama.',
};
