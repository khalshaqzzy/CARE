import { NativeSelect } from '@care/ui';
import { CalendarDays } from 'lucide-react';
import { daysInMonth, keepDay } from './birth-date';

const months = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];
const pad = (value: number) => String(value).padStart(2, '0');

export type BirthDateValue = { day: string; month: string; year: string };
export const emptyBirthDate: BirthDateValue = { day: '', month: '', year: '' };

/** ISO calendar date for a complete, real, non-future pick; otherwise null. */
export function birthDateIso({ day, month, year }: BirthDateValue) {
  const date = `${year}-${month}-${day}`;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === date &&
    date <= new Date().toISOString().slice(0, 10)
    ? date
    : null;
}

export function BirthDateFields({
  value,
  onChange,
  disabled,
}: {
  value: BirthDateValue;
  onChange: (value: BirthDateValue) => void;
  disabled?: boolean;
}) {
  const { day, month, year } = value;
  const currentYear = new Date().getFullYear();
  const days = daysInMonth(month, year);
  return (
    <fieldset className="auth-birth-date" disabled={disabled}>
      <legend>
        <CalendarDays size={18} aria-hidden="true" />
        Tanggal lahir
      </legend>
      <p>Sesuai data kepegawaian.</p>
      <div className="auth-date-fields">
        <NativeSelect
          label="Tanggal"
          required
          value={day}
          onChange={(event) => onChange({ ...value, day: event.target.value })}
        >
          {[
            { value: '', label: 'Tanggal' },
            ...Array.from({ length: days }, (_, i) => ({
              value: pad(i + 1),
              label: String(i + 1),
            })),
          ].map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          label="Bulan"
          required
          value={month}
          onChange={(event) =>
            onChange({
              ...value,
              month: event.target.value,
              day: keepDay(day, event.target.value, year),
            })
          }
        >
          {[
            { value: '', label: 'Bulan' },
            ...months.map((label, i) => ({ value: pad(i + 1), label })),
          ].map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          label="Tahun"
          required
          value={year}
          onChange={(event) =>
            onChange({
              ...value,
              year: event.target.value,
              day: keepDay(day, month, event.target.value),
            })
          }
        >
          {[
            { value: '', label: 'Tahun' },
            ...Array.from({ length: currentYear - 1899 }, (_, i) => ({
              value: String(currentYear - i),
              label: String(currentYear - i),
            })),
          ].map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </NativeSelect>
      </div>
    </fieldset>
  );
}
