import { Check, X } from 'lucide-react';

/** The three rules people see; the API enforces the full policy (ADR-0089 §7). */
export const PASSWORD_RULES = [
  'Minimal 8 karakter, tanpa spasi',
  'Bukan password umum (contoh: 12345678, password)',
  'Bukan No. Reg, tanggal lahir, atau nama',
] as const;

// A small client-side hint list; the server checks a longer one.
const COMMON = new Set([
  '12345678',
  '123456789',
  '1234567890',
  '87654321',
  '11111111',
  '00000000',
  'password',
  'passw0rd',
  'p@ssw0rd',
  'qwerty',
  'qwerty123',
  'qwertyuiop',
  'asdfghjkl',
  'abcd1234',
  'abc12345',
  'iloveyou',
  'bismillah',
  'indonesia',
  'sayang',
  'sayangku',
  'rahasia',
  'toyota',
  'admin123',
  'welcome',
]);

function isCommon(value: string) {
  const lower = value.toLocaleLowerCase('en-US');
  const base = lower.replace(/[^a-z0-9]+$/u, '').replace(/[0-9]+$/u, '');
  if (COMMON.has(lower) || (base && COMMON.has(base))) return true;
  const chars = [...lower];
  if (new Set(chars).size <= 2) return true;
  const steps = chars.slice(1).map((c, i) => c.codePointAt(0)! - chars[i]!.codePointAt(0)!);
  return steps.length > 0 && (steps.every((s) => s === 1) || steps.every((s) => s === -1));
}

function hasPersonal(value: string, identifiers: string[], name: string | null | undefined) {
  const lower = value.toLocaleLowerCase('id-ID');
  if (identifiers.some((id) => id.length >= 4 && lower.includes(id.toLocaleLowerCase('id-ID'))))
    return true;
  return (name ?? '')
    .toLocaleLowerCase('id-ID')
    .split(/[^\p{L}]+/u)
    .some((part) => part.length >= 4 && lower.includes(part));
}

export type PasswordCheck = { rules: [boolean, boolean, boolean]; level: 0 | 1 | 2 | 3 };

/** Rule results and a 1–3 strength level (0 = nothing typed). Advisory only. */
export function checkPassword(
  value: string,
  identifiers: string[],
  name?: string | null,
): PasswordCheck {
  const rules: [boolean, boolean, boolean] = [
    [...value].length >= 8 && !/\s/u.test(value),
    value.length > 0 && !isCommon(value),
    value.length > 0 && !hasPersonal(value, identifiers, name),
  ];
  if (!value) return { rules, level: 0 };
  if (!rules.every(Boolean)) return { rules, level: 1 };
  const classes = [/[a-z]/u, /[A-Z]/u, /[0-9]/u, /[^A-Za-z0-9]/u].filter((r) =>
    r.test(value),
  ).length;
  const length = [...value].length;
  return { rules, level: length >= 12 || (length >= 10 && classes >= 3) ? 3 : 2 };
}

const LEVELS = ['', 'Lemah', 'Cukup', 'Kuat'] as const;

export function PasswordStrength({
  value,
  identifiers,
  name,
}: {
  value: string;
  identifiers: string[];
  name?: string | null;
}) {
  const { rules, level } = checkPassword(value, identifiers, name);
  return (
    <div className="password-strength" aria-live="polite">
      <div className={`password-strength__bar password-strength__bar--${level}`} aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      {level > 0 ? (
        <p className="password-strength__label">
          Kekuatan password: <strong>{LEVELS[level]}</strong>
        </p>
      ) : null}
      <ul className="password-rules">
        {PASSWORD_RULES.map((rule, index) => {
          const met = rules[index];
          return (
            <li key={rule} className={met ? 'is-met' : value ? 'is-unmet' : undefined}>
              {met ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
              {rule}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
