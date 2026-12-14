import { Alert, Button, Field, Textarea } from '@care/ui';
import { Info } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useTftPermissions } from '../home/TftLayout';
import { tftActivity, type TftActivityId } from '../home/tft-activities';
import { TFT_PATHS, isActivityId } from '../tft-routes';
import { AccessDenied, Loading, editAccess, useEditableRecord } from './TftEditReportPage';
import { ActivityBanner, PageHeading } from './TftReportChrome';
import { RestrictedReport } from './TftReportDetailsPage';
import { useTftReportDraft } from './TftReportDraft';
import { TftReportForbiddenError } from './tft-authorization';
import { TftDateField } from './TftDateTimeFields';
import { displayDateToIso, localToday } from './tft-datetime';
import {
  EXCEPTION_REASON_MAX,
  TftAccessError,
  TftObligationTakenError,
  adminReasonProblem,
  exceptionDateProblem,
  exceptionReasonProblem,
  latestExceptionDate,
} from './tft-records';
import { useTftReportService } from './tft-report-service';
import type { TftEditableRecord, TftUnitOption } from './tft-report-types';
import { useTftViewer } from './tft-viewer';

/** "Tidak Ada Kegiatan" for a new explanation (reached from the report form). */
export function TftExceptionPage() {
  const { activityId } = useParams();
  const { permissions } = useTftPermissions();
  if (!isActivityId(activityId)) return <Navigate to={TFT_PATHS.select} replace />;
  if (!permissions) return <Loading />;
  if (!permissions[activityId].allowed) return <RestrictedReport activityId={activityId} />;
  return <ExceptionForm activityId={activityId} />;
}

/** Correcting an explanation: owner within 24 hours and before Admin's review, or Admin. */
export function TftEditExceptionPage() {
  const { reportId } = useParams();
  const record = useEditableRecord(reportId);
  const viewer = useTftViewer();
  const { permissions } = useTftPermissions();
  if (record === undefined || !permissions) return <Loading />;
  if (record === null)
    return (
      <AccessDenied reason="Keterangan ini tidak tersedia atau sudah dihapus." recordId={null} />
    );
  if (record.kind === 'report') return <Navigate to={TFT_PATHS.edit(record.id)} replace />;
  const access = editAccess(record, viewer);
  if (!access.allowed) return <AccessDenied reason={access.reason} recordId={record.id} />;
  if (!access.adminCorrection && !permissions[record.activityId].allowed)
    return <RestrictedReport activityId={record.activityId} />;
  return (
    <ExceptionForm
      activityId={record.activityId}
      record={record}
      adminCorrection={access.adminCorrection}
    />
  );
}

type Errors = Partial<Record<'unit' | 'date' | 'reason' | 'admin', string>>;

function ExceptionForm({
  activityId,
  record,
  adminCorrection = false,
}: {
  activityId: TftActivityId;
  record?: TftEditableRecord;
  adminCorrection?: boolean;
}) {
  const activity = tftActivity(activityId);
  const service = useTftReportService();
  const navigate = useNavigate();
  const { exception: draft, startException, updateException } = useTftReportDraft();
  const [units, setUnits] = useState<TftUnitOption[] | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [adminReason, setAdminReason] = useState('');
  const [failure, setFailure] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    startException(activityId, record);
  }, [activityId, record, startException]);
  useEffect(() => {
    let active = true;
    void service.listUnits(activityId).then((items) => active && setUnits(items));
    return () => {
      active = false;
    };
  }, [activityId, service]);

  if (!draft || draft.activityId !== activityId || draft.recordId !== (record?.id ?? null))
    return null;

  const submit = async () => {
    const found: Errors = {};
    const date = displayDateToIso(draft.date);
    if (!draft.unit) found.unit = 'Pilih unit pelaksanaan.';
    const dateProblem = draft.date.trim()
      ? exceptionDateProblem(activityId, date, localToday())
      : 'Isi tanggal kegiatan.';
    if (dateProblem) found.date = dateProblem;
    const reasonProblem = exceptionReasonProblem(draft.reason);
    if (reasonProblem) found.reason = reasonProblem;
    const adminProblem = adminCorrection ? adminReasonProblem(adminReason) : null;
    if (adminProblem) found.admin = adminProblem;
    setErrors(found);
    const first = (['unit', 'date', 'reason', 'admin'] as const).find((field) => found[field]);
    if (first) {
      requestAnimationFrame(() => document.getElementById(`tft-exception-${first}`)?.focus());
      return;
    }
    setSending(true);
    setFailure(null);
    try {
      const fields = { unit: draft.unit!, date: date!, reason: draft.reason.trim() };
      const receipt = record
        ? await service.updateException(record.id, {
            ...fields,
            ...(adminCorrection ? { adminReason: adminReason.trim() } : {}),
          })
        : await service.submitException({ activityId, ...fields });
      void navigate(TFT_PATHS.success, { replace: true, state: { receipt } });
    } catch (error) {
      setSending(false);
      setFailure(
        error instanceof TftObligationTakenError || error instanceof TftAccessError
          ? error.message
          : error instanceof TftReportForbiddenError
            ? 'Anda tidak memiliki akses untuk kegiatan ini.'
            : 'Keterangan belum terkirim. Periksa koneksi, lalu coba lagi.',
      );
    }
  };

  const describedBy = (id: string, error: string | undefined) => ({
    'aria-invalid': Boolean(error) || undefined,
    'aria-describedby': error ? `${id}-error` : undefined,
  });

  return (
    <div className="tft-v2-page tft-v2-page--form">
      <ActivityBanner activity={activity} />
      <PageHeading hidden>
        {record ? 'Edit Keterangan' : 'Tidak Ada Kegiatan'} {activity.label}
      </PageHeading>
      <form
        className="tft-v2-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Field
          label="Unit pelaksanaan"
          required
          htmlFor="tft-exception-unit"
          {...(errors.unit ? { errorText: errors.unit } : {})}
        >
          <select
            id="tft-exception-unit"
            className="care-native-select"
            {...describedBy('tft-exception-unit', errors.unit)}
            value={draft.unit?.id ?? ''}
            disabled={!units}
            onChange={(event) =>
              updateException({
                unit: units?.find((item) => item.id === event.target.value) ?? null,
              })
            }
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
          id="tft-exception-date"
          label="Tanggal kegiatan"
          required
          max={latestExceptionDate(activityId, localToday())}
          value={draft.date}
          error={errors.date}
          onChange={(date) => updateException({ date })}
        />

        <Textarea
          id="tft-exception-reason"
          label="Alasan kegiatan tidak dilaksanakan"
          required
          rows={4}
          maxLength={EXCEPTION_REASON_MAX}
          counter={`${draft.reason.length}/${EXCEPTION_REASON_MAX}`}
          value={draft.reason}
          {...(errors.reason ? { errorText: errors.reason } : {})}
          onChange={(event) => updateException({ reason: event.target.value })}
        />

        {adminCorrection ? (
          <Textarea
            id="tft-exception-admin"
            label="Alasan perubahan (Admin)"
            required
            rows={2}
            value={adminReason}
            {...(errors.admin ? { errorText: errors.admin } : {})}
            onChange={(event) => setAdminReason(event.target.value)}
          />
        ) : null}

        <div className="tft-v2-note">
          <Info size={20} aria-hidden="true" />
          <p>Alasan akan ditinjau oleh Admin.</p>
        </div>

        {failure ? (
          <Alert
            tone="danger"
            title={record ? 'Perubahan belum tersimpan' : 'Keterangan belum terkirim'}
          >
            {failure}
          </Alert>
        ) : null}

        <Button type="submit" className="tft-v2-primary" loading={sending} disabled={sending}>
          {record ? 'Simpan Perubahan' : 'Kirim Keterangan'}
        </Button>
      </form>
    </div>
  );
}
