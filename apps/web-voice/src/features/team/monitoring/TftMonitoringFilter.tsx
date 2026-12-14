import { Button, Checkbox, Dialog } from '@care/ui';
import { CalendarRange } from 'lucide-react';
import { useState } from 'react';
import { monthOf } from '../aktivitas/tft-feed';
import { TFT_ACTIVITIES, type TftActivityId } from '../home/tft-activities';
import { TftDateField } from '../report/TftDateTimeFields';
import { displayDateToIso, isoToDisplayDate, localToday } from '../report/tft-datetime';
import { TftPeriodFields, partsOf, periodOf, type PeriodParts } from './TftPeriodSelect';
import type { TftOrgUnit, TftPeriod } from './tft-monitoring-types';

export type FilterValue = {
  period: TftPeriod;
  /** Monitoring's organization scope; null is all of TMMIN. */
  unitId: string | null;
  /** Empty means all three activities. */
  activities: TftActivityId[];
};

const ALL = TFT_ACTIVITIES.map(({ id }) => id);

/** The chain Divisi → Departemen → Section leading to `unitId`. */
function chain(units: readonly TftOrgUnit[], unitId: string | null) {
  const path: TftOrgUnit[] = [];
  let current = units.find((unit) => unit.id === unitId);
  while (current) {
    path.unshift(current);
    const parentId: string | null = current.parentId;
    current = units.find((unit) => unit.id === parentId);
  }
  return path;
}

type FilterProps = {
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: FilterValue;
  onApply: (next: FilterValue) => void;
  /** Divisi → Departemen → Section selects (Monitoring only). */
  units?: readonly TftOrgUnit[] | undefined;
  /** The "Rentang Tanggal" option (Monitoring and Aktivitas). */
  dateRange?: boolean;
};

/**
 * The TFT filter sheet shared by Aktivitas, Monitoring and Leaderboard:
 * Periode (Bulan, Tahun and, for Monitoring and Aktivitas, Rentang Tanggal), Organisasi
 * (Monitoring) and Jenis Aktivitas, with Terapkan Filter and Reset.
 */
export function TftFilterDialog(props: FilterProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange} title={props.title} size="sm">
      {/* Mounted per opening, so it always starts from the applied filter. */}
      {props.open ? <FilterForm {...props} /> : null}
    </Dialog>
  );
}

/** First and last day of a month, or of the year for "Semua". */
function boundsOf({ month, year }: PeriodParts): [string, string] {
  const first = new Date(year, (month ?? 1) - 1, 1);
  const last = month === null ? new Date(year, 11, 31) : new Date(year, month, 0);
  return [localToday(first), localToday(last)];
}

type RangeErrors = { from?: string; to?: string };

/** Both dates present and real, start not after end. */
export function checkRange(fromText: string, toText: string) {
  const from = displayDateToIso(fromText);
  const to = displayDateToIso(toText);
  const errors: RangeErrors = {};
  if (!fromText.trim()) errors.from = 'Isi tanggal mulai.';
  else if (!from) errors.from = 'Tanggal mulai tidak valid.';
  if (!toText.trim()) errors.to = 'Isi tanggal akhir.';
  else if (!to) errors.to = 'Tanggal akhir tidak valid.';
  if (from && to && from > to) errors.from = 'Tanggal mulai tidak boleh setelah tanggal akhir.';
  const period: TftPeriod | null =
    from && to && !errors.from && !errors.to ? { kind: 'range', from, to } : null;
  return { errors, period };
}

function FilterForm({ onOpenChange, units, value, onApply, dateRange = false }: FilterProps) {
  const { period } = value;
  const [parts, setParts] = useState<PeriodParts>(() => partsOf(period));
  const [rangeOn, setRangeOn] = useState(period.kind === 'range');
  const [from, setFrom] = useState(() =>
    isoToDisplayDate(period.kind === 'range' ? period.from : boundsOf(partsOf(period))[0]),
  );
  const [to, setTo] = useState(() =>
    isoToDisplayDate(period.kind === 'range' ? period.to : boundsOf(partsOf(period))[1]),
  );
  const [rangeErrors, setRangeErrors] = useState<RangeErrors>({});
  const [path, setPath] = useState<(string | null)[]>(() => {
    const ids = chain(units ?? [], value.unitId).map((unit) => unit.id);
    return [ids[0] ?? null, ids[1] ?? null, ids[2] ?? null];
  });
  const [picked, setPicked] = useState<TftActivityId[]>(
    value.activities.length ? value.activities : ALL,
  );

  const all = units ?? [];
  const divisions = all.filter((unit) => unit.level === 'Divisi');
  const departments = all.filter((unit) => path[0] && unit.parentId === path[0]);
  const sections = all.filter((unit) => path[1] && unit.parentId === path[1]);

  // Choosing a parent clears every level below it.
  const setLevel = (level: number, id: string) =>
    setPath((current) =>
      current.map((item, index) => (index < level ? item : index === level ? id || null : null)),
    );

  const apply = (next: FilterValue) => {
    onApply(next);
    onOpenChange(false);
  };

  const startRange = () => {
    const [first, last] = boundsOf(parts);
    setFrom(isoToDisplayDate(first));
    setTo(isoToDisplayDate(last));
    setRangeErrors({});
    setRangeOn(true);
  };

  const submit = () => {
    let chosen = periodOf(parts);
    if (rangeOn) {
      const checked = checkRange(from, to);
      setRangeErrors(checked.errors);
      if (!checked.period) return;
      chosen = checked.period;
    }
    apply({
      period: chosen,
      unitId: [...path].reverse().find((id) => id !== null) ?? null,
      activities: picked.length === ALL.length ? [] : picked,
    });
  };

  return (
    <div className="tft-v2-mfilter">
      <fieldset>
        <legend className="care-field__label">Periode</legend>
        <TftPeriodFields value={parts} onChange={setParts} disabled={rangeOn} />
        {dateRange && rangeOn ? (
          <div className="tft-v2-mfilter__range">
            <TftDateField
              id="tft-filter-from"
              label="Tanggal Mulai"
              value={from}
              error={rangeErrors.from}
              onChange={(next) => {
                setFrom(next);
                setRangeErrors({});
              }}
            />
            <TftDateField
              id="tft-filter-to"
              label="Tanggal Akhir"
              value={to}
              error={rangeErrors.to}
              onChange={(next) => {
                setTo(next);
                setRangeErrors({});
              }}
            />
            <Button
              variant="ghost"
              onClick={() => {
                setRangeOn(false);
                setRangeErrors({});
              }}
            >
              Batalkan Rentang Tanggal
            </Button>
          </div>
        ) : dateRange ? (
          <Button variant="secondary" className="tft-v2-mfilter__range-toggle" onClick={startRange}>
            <CalendarRange size={18} aria-hidden="true" />
            Rentang Tanggal
          </Button>
        ) : null}
      </fieldset>

      {units ? (
        <fieldset>
          <legend className="care-field__label">Organisasi</legend>
          {(
            [
              ['Divisi', 'Semua Divisi', divisions],
              ['Departemen', 'Semua Departemen', departments],
              ['Section', 'Semua Section', sections],
            ] as const
          ).map(([label, allLabel, options], level) => (
            <label key={label} className="tft-v2-mfilter__select">
              <span>{label}</span>
              <select
                className="care-native-select"
                value={path[level] ?? ''}
                disabled={level > 0 && !path[level - 1]}
                onChange={(event) => setLevel(level, event.target.value)}
              >
                <option value="">{allLabel}</option>
                {options.map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </fieldset>
      ) : null}

      <fieldset>
        <legend className="care-field__label">Jenis Aktivitas</legend>
        {TFT_ACTIVITIES.map((activity) => (
          <Checkbox
            key={activity.id}
            label={activity.label}
            checked={picked.includes(activity.id)}
            onCheckedChange={(on) =>
              setPicked((current) =>
                ALL.filter((id) => (id === activity.id ? on : current.includes(id))),
              )
            }
          />
        ))}
        {picked.length === 0 ? (
          <p className="care-field__error" role="alert">
            Pilih minimal 1 jenis aktivitas.
          </p>
        ) : null}
      </fieldset>

      <div className="tft-v2-filter__actions">
        <Button className="tft-v2-primary" disabled={picked.length === 0} onClick={submit}>
          Terapkan Filter
        </Button>
        <Button
          variant="ghost"
          onClick={() =>
            apply({ period: { kind: 'month', month: monthOf() }, unitId: null, activities: [] })
          }
        >
          Reset
        </Button>
      </div>
    </div>
  );
}
