import { Field } from '@care/ui';
import { CalendarDays } from 'lucide-react';
import { useRef } from 'react';
import { displayDateToIso, isoToDisplayDate, maskDate } from './tft-datetime';

type FieldProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
  required?: boolean;
};

const describedBy = (id: string, error?: string) => (error ? `${id}-error` : undefined);

/**
 * Date typed as DD/MM/YYYY, whatever the device locale, with one calendar
 * button that opens the browser's own date picker.
 */
export function TftDateField({
  id,
  label,
  value,
  onChange,
  error,
  required,
  max,
}: FieldProps & { max?: string }) {
  const nativeRef = useRef<HTMLInputElement>(null);
  const openPicker = () => {
    const native = nativeRef.current;
    if (!native) return;
    try {
      native.showPicker();
    } catch {
      native.focus();
      native.click();
    }
  };
  return (
    <Field label={label} required={required} htmlFor={id} errorText={error}>
      <div className="care-input-shell tft-v2-datetime">
        <input
          id={id}
          className="care-input"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          placeholder="DD/MM/YYYY"
          maxLength={10}
          required={required}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy(id, error)}
          value={value}
          onChange={(event) => onChange(maskDate(event.target.value))}
        />
        <button
          type="button"
          className="tft-v2-datetime__picker"
          aria-label={`Pilih ${label.toLowerCase()} dari kalender`}
          onClick={openPicker}
        >
          <CalendarDays size={18} aria-hidden="true" />
        </button>
        <input
          ref={nativeRef}
          type="date"
          className="tft-v2-datetime__native"
          tabIndex={-1}
          aria-hidden="true"
          max={max}
          value={displayDateToIso(value) ?? ''}
          onChange={(event) => {
            if (event.target.value) onChange(isoToDisplayDate(event.target.value));
          }}
        />
      </div>
    </Field>
  );
}
