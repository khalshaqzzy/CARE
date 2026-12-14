import { Button, Checkbox, Field, Textarea } from '@care/ui';
import { useEffect, useState } from 'react';
import { Navigate, useLocation, useParams } from 'react-router-dom';
import { useTftGo, useTftPermissions } from '../home/TftLayout';
import { tftActivity, type TftActivityId } from '../home/tft-activities';
import { TFT_PATHS, isActivityId } from '../tft-routes';
import { TftDateField } from './TftDateTimeFields';
import { ActivityBanner, PageHeading, ReportStepper } from './TftReportChrome';
import { useTftReportDraft } from './TftReportDraft';
import { TftTopicField } from './TftTopicField';
import { localToday } from './tft-datetime';
import {
  PLACE_LABEL,
  groupPlaces,
  placeKind,
  placeOptions,
  type TftLocationCatalog,
} from './tft-locations';
import { SUMMARY_MAX, needsCategory } from './tft-report-options';
import { useTftReportService } from './tft-report-service';
import type { TftTopicCatalog, TftUnitOption } from './tft-report-types';
import { validateDetails, type DetailErrors, type DetailField } from './tft-report-validation';
import { SHIFT_LABELS, needsShift, type TftShift } from './tft-shift';

/** `errorText` only when set (exactOptionalPropertyTypes). */
const errorProp = (text: string | undefined) => (text ? { errorText: text } : {});

const FIELD_ORDER: DetailField[] = ['unit', 'date', 'shift', 'area', 'place', 'topics', 'summary'];
const SHIFTS: TftShift[] = ['siang', 'malam'];

/** Opens the access popup and returns to TFT Home (direct links included). */
export function RestrictedReport({ activityId }: { activityId: TftActivityId }) {
  const { restrict } = useTftPermissions();
  useEffect(() => restrict(activityId), [activityId, restrict]);
  return <Navigate to={TFT_PATHS.home} replace />;
}

/** Step 1 (Jenis Kegiatan): when, where and what the activity was. */
export function TftReportDetailsPage() {
  const { activityId } = useParams();
  const { permissions } = useTftPermissions();
  if (!isActivityId(activityId)) return <Navigate to={TFT_PATHS.select} replace />;
  if (!permissions) return null;
  if (!permissions[activityId].allowed) return <RestrictedReport activityId={activityId} />;
  return <DetailsForm activityId={activityId} />;
}

const selectProps = (id: string, error: string | undefined) => ({
  id,
  className: 'care-native-select',
  'aria-invalid': Boolean(error) || undefined,
  'aria-describedby': error ? `${id}-error` : undefined,
});

/**
 * The step-1 form. With `editId` it corrects a sent report (Edit Laporan):
 * the draft was prefilled by the edit route, and "Tidak Ada Kegiatan" is not
 * offered.
 */
export function DetailsForm({
  activityId,
  editId,
}: {
  activityId: TftActivityId;
  editId?: string;
}) {
  const activity = tftActivity(activityId);
  const service = useTftReportService();
  const { draft, start, update } = useTftReportDraft();
  const go = useTftGo();
  const location = useLocation();
  const [units, setUnits] = useState<TftUnitOption[] | null>(null);
  const [catalog, setCatalog] = useState<TftLocationCatalog | null>(null);
  const [topics, setTopics] = useState<TftTopicCatalog | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const today = localToday();
  const hasTopics = needsCategory(activityId);
  const hasShift = needsShift(activityId);
  const kind = placeKind(activityId);
  const placeLabel = PLACE_LABEL[kind];

  useEffect(() => {
    if (!editId) start(activityId);
  }, [activityId, editId, start]);

  useEffect(() => {
    let active = true;
    void service.listUnits(activityId).then((items) => active && setUnits(items));
    void service.getLocationCatalog().then((found) => active && setCatalog(found));
    if (hasTopics) void service.listTopics(activityId).then((items) => active && setTopics(items));
    return () => {
      active = false;
    };
  }, [activityId, hasTopics, service]);

  if (!draft || draft.activityId !== activityId || draft.recordId !== (editId ?? null)) return null;

  const errors: DetailErrors = showErrors ? validateDetails(draft, today) : {};
  const options = catalog
    ? placeOptions(catalog, activityId, draft.area?.id ?? null, draft.unit?.divisionId ?? null)
    : null;
  const places = options?.status === 'ready' ? options.places : [];
  const missing = Boolean(draft.area) && options?.status === 'missing';

  const next = () => {
    const found = validateDetails(draft, today);
    const first = FIELD_ORDER.find((field) => found[field]);
    if (first) {
      setShowErrors(true);
      requestAnimationFrame(() => document.getElementById(`tft-field-${first}`)?.focus());
      return;
    }
    go(editId ? TFT_PATHS.editPhotos(editId) : TFT_PATHS.photos(activityId), {
      state: location.state,
    });
  };

  const placeHelper = missing
    ? `Data ${placeLabel.toLowerCase()} untuk ${draft.area?.name ?? 'area ini'} belum tersedia.`
    : options?.status === 'ready' && options.restrictedToPad
      ? 'Khusus PAD: PAD Office atau Common Area.'
      : options?.status === 'ready' && options.source === 'development'
        ? `Daftar ${placeLabel.toLowerCase()} sementara (menunggu data resmi).`
        : undefined;

  return (
    <div className="tft-v2-page tft-v2-page--form">
      <ReportStepper step={1} />
      <ActivityBanner activity={activity} />
      <PageHeading hidden>
        {editId ? `Edit Laporan ${activity.label}` : `Isi kegiatan ${activity.label}`}
      </PageHeading>
      <form
        className="tft-v2-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          next();
        }}
      >
        <Field label="Unit pelaksanaan" required htmlFor="tft-field-unit" errorText={errors.unit}>
          <select
            {...selectProps('tft-field-unit', errors.unit)}
            value={draft.unit?.id ?? ''}
            disabled={!units}
            onChange={(event) => {
              const unit = units?.find((item) => item.id === event.target.value) ?? null;
              // A different division can change which places apply (PAD).
              const sameDivision = unit?.divisionId === draft.unit?.divisionId;
              update(sameDivision ? { unit } : { unit, place: null });
            }}
          >
            <option value="">{units ? 'Pilih unit' : 'Memuat…'}</option>
            {units?.map((unit) => (
              <option key={unit.id} value={unit.id}>
                {unit.name}
              </option>
            ))}
          </select>
        </Field>

        <TftDateField
          id="tft-field-date"
          label="Tanggal"
          required
          max={today}
          value={draft.date}
          error={errors.date}
          onChange={(date) => update({ date })}
        />

        {hasShift ? (
          <fieldset
            className="tft-v2-fieldset"
            aria-describedby={errors.shift ? 'tft-field-shift-error' : 'tft-field-shift-hint'}
          >
            <legend className="care-field__label">
              Shift<span aria-hidden="true"> *</span>
            </legend>
            <div className="tft-v2-shift">
              {SHIFTS.map((shift, index) => (
                <label key={shift} className="tft-v2-shift__option">
                  <input
                    type="radio"
                    name="tft-shift"
                    id={index === 0 ? 'tft-field-shift' : undefined}
                    checked={draft.shift === shift}
                    onChange={() => update({ shift })}
                  />
                  <span>{SHIFT_LABELS[shift]}</span>
                </label>
              ))}
            </div>
            {errors.shift ? (
              <p className="care-field__error" id="tft-field-shift-error" role="alert">
                {errors.shift}
              </p>
            ) : (
              <p className="care-field__helper" id="tft-field-shift-hint">
                {draft.shift && draft.shift === draft.defaults.shift
                  ? 'Dipilih otomatis sesuai jam perangkat. Ubah bila perlu.'
                  : 'Dipilih manual.'}
              </p>
            )}
          </fieldset>
        ) : null}

        <Field label="Area" required htmlFor="tft-field-area" {...errorProp(errors.area)}>
          <select
            {...selectProps('tft-field-area', errors.area)}
            value={draft.area?.id ?? ''}
            disabled={!catalog}
            onChange={(event) => {
              const area = catalog?.areas.find((item) => item.id === event.target.value) ?? null;
              // A new area always clears the chosen place.
              update({ area, place: null });
            }}
          >
            <option value="">{catalog ? 'Pilih area' : 'Memuat…'}</option>
            {catalog?.areas.map((area) => (
              <option key={area.id} value={area.id}>
                {area.name}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label={placeLabel}
          required
          htmlFor="tft-field-place"
          {...errorProp(errors.place)}
          {...(placeHelper && !errors.place ? { helperText: placeHelper } : {})}
        >
          <select
            {...selectProps('tft-field-place', errors.place)}
            aria-describedby={
              errors.place
                ? 'tft-field-place-error'
                : placeHelper
                  ? 'tft-field-place-helper'
                  : undefined
            }
            value={draft.place?.id ?? ''}
            disabled={!draft.area || places.length === 0}
            onChange={(event) =>
              update({ place: places.find((item) => item.id === event.target.value) ?? null })
            }
          >
            <option value="">
              {!draft.area
                ? 'Pilih area terlebih dahulu'
                : missing
                  ? 'Belum ada data'
                  : `Pilih ${placeLabel.toLowerCase()}`}
            </option>
            {groupPlaces(places).map((group) =>
              group.name ? (
                // An area spanning plants (Karawang 1 & 2) keeps each plant's
                // canteens apart; same names stay distinct by their ids.
                <optgroup key={group.name} label={group.name}>
                  {group.places.map((place) => (
                    <option key={place.id} value={place.id}>
                      {place.name}
                    </option>
                  ))}
                </optgroup>
              ) : (
                group.places.map((place) => (
                  <option key={place.id} value={place.id}>
                    {place.name}
                  </option>
                ))
              ),
            )}
          </select>
        </Field>
        {missing && errors.place ? (
          <p className="care-field__helper tft-v2-form__note">{placeHelper}</p>
        ) : null}

        {hasTopics ? (
          <TftTopicField
            catalog={topics}
            selected={draft.topics}
            error={errors.topics}
            onChange={(next) => update({ topics: next })}
          />
        ) : null}

        <Textarea
          id="tft-field-summary"
          label="Ringkasan kegiatan (opsional)"
          rows={3}
          maxLength={SUMMARY_MAX}
          counter={`${draft.summary.length}/${SUMMARY_MAX}`}
          value={draft.summary}
          {...errorProp(errors.summary)}
          onChange={(event) => update({ summary: event.target.value })}
        />

        <div className="tft-v2-checkbox">
          <Checkbox
            label="Tampilkan ringkasan kegiatan di feed Aktivitas"
            checked={draft.showSummaryInFeed}
            onCheckedChange={(checked) => update({ showSummaryInFeed: checked })}
          />
        </div>

        <Button type="submit" className="tft-v2-primary">
          Lanjut ke Dokumentasi
        </Button>
      </form>
      {editId ? null : (
        // Deliberately quiet: reporting the activity stays the main path.
        <button
          type="button"
          className="tft-v2-quiet-link"
          onClick={() => go(TFT_PATHS.exception(activityId), { state: location.state })}
        >
          Tidak Ada Kegiatan
        </button>
      )}
    </div>
  );
}
