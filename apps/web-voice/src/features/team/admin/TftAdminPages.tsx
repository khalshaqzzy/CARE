import { Alert, Button, Checkbox, Dialog, SegmentedControl, Textarea } from '@care/ui';
import { ChevronRight, ClipboardCheck, FileText, Pencil, ShieldCheck, Trash2 } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { formatLongDate, formatSubmitted } from '../aktivitas/tft-feed';
import { ExceptionStatus } from '../aktivitas/TftFeedParts';
import { useTftGo } from '../home/TftLayout';
import { tftActivity } from '../home/tft-activities';
import { Loading } from '../report/TftEditReportPage';
import { PageHeading } from '../report/TftReportChrome';
import {
  ASSESSMENT_EFFECTS,
  ASSESSMENT_LABELS,
  ASSESSMENT_OUTCOMES,
  EXCEPTION_REASON_MAX,
  HISTORY_LABELS,
  TftAccessError,
  adminReasonProblem,
  type TftAssessmentOutcome,
} from '../report/tft-records';
import { useTftReportService } from '../report/tft-report-service';
import type { TftAdminQuery, TftAdminRecord } from '../report/tft-report-types';
import { useTftViewer } from '../report/tft-viewer';
import { TFT_PATHS } from '../tft-routes';
import './tft-admin.css';

/*
 * TFT Administration, SIMULATED inside the TFT preview. The real home is CARE
 * Admin (apps/web-admin, its own sign-in and permissions); these screens show
 * the agreed behaviour only and are opened with `?simulasi-admin=ya`.
 */

function SimulationNote() {
  return (
    <p className="tft-admin__sim">
      <ShieldCheck size={16} aria-hidden="true" />
      Simulasi Admin. Akses sebenarnya mengikuti CARE Admin.
    </p>
  );
}

/** Admin screens refuse everyone without the (simulated) Admin flag, direct links included. */
export function TftAdminGate({ children }: { children: ReactNode }) {
  const viewer = useTftViewer();
  const go = useTftGo();
  if (!viewer?.admin)
    return (
      <div className="tft-v2-page tft-v2-feed__empty" data-access="denied">
        <PageHeading>Khusus Admin</PageHeading>
        <p>Halaman ini hanya dapat dibuka oleh Admin.</p>
        <Button variant="ghost" onClick={() => go(TFT_PATHS.home)}>
          Kembali ke Beranda
        </Button>
      </div>
    );
  return <>{children}</>;
}

/** Admin records for a query, refreshed after every change. */
function useAdminRecords(query: TftAdminQuery) {
  const service = useTftReportService();
  const [records, setRecords] = useState<TftAdminRecord[] | null>(null);
  const key = JSON.stringify(query);
  useEffect(() => {
    let active = true;
    const shown = JSON.parse(key) as TftAdminQuery;
    const load = () =>
      service.listRecords(shown).then(
        (found) => active && setRecords(found),
        () => active && setRecords([]),
      );
    void load();
    const unsubscribe = service.subscribe(() => void load());
    return () => {
      active = false;
      unsubscribe();
    };
  }, [key, service]);
  return records;
}

function RecordStatus({ record }: { record: TftAdminRecord }) {
  if (record.deleted)
    return (
      <span className="tft-v2-status" data-tone="deleted">
        Dihapus
      </span>
    );
  if (record.status) return <ExceptionStatus status={record.status} />;
  return record.editedAt ? <span className="tft-v2-status">Diubah</span> : null;
}

function RecordList({
  records,
  empty,
  from,
}: {
  records: TftAdminRecord[] | null;
  empty: string;
  from: 'admin' | 'review';
}) {
  const go = useTftGo();
  if (records === null) return <Loading />;
  if (!records.length) return <p className="tft-admin__empty">{empty}</p>;
  return (
    <ul className="tft-admin__list">
      {records.map((record) => (
        <li key={record.id}>
          <button
            type="button"
            className="tft-admin__row"
            onClick={() => go(TFT_PATHS.adminRecord(record.id), { state: { from } })}
          >
            <span className="tft-admin__row-icon" aria-hidden="true">
              {record.kind === 'exception' ? <ClipboardCheck size={20} /> : <FileText size={20} />}
            </span>
            <span className="tft-admin__row-main">
              <strong>
                {record.kind === 'exception' ? 'Tidak Ada Kegiatan · ' : ''}
                {tftActivity(record.activityId).label}
              </strong>
              <span>
                {record.unitName} · {formatLongDate(record.date)}
              </span>
              <span>
                {record.owner?.name ?? 'Tanpa pelapor'} · dikirim{' '}
                {formatSubmitted(record.submittedAt)}
              </span>
            </span>
            <RecordStatus record={record} />
            <ChevronRight size={18} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

type KindFilter = 'semua' | 'report' | 'exception';

/** Manajemen Laporan: every TFT record, deleted ones on request. */
export function TftAdminRecordsPage() {
  const go = useTftGo();
  const [kind, setKind] = useState<KindFilter>('semua');
  const [withDeleted, setWithDeleted] = useState(false);
  const records = useAdminRecords({
    ...(kind === 'semua' ? {} : { kind }),
    includeDeleted: withDeleted,
  });
  const pending = useAdminRecords({ review: 'menunggu' });
  return (
    <div className="tft-v2-page tft-admin">
      <PageHeading hidden>Manajemen Laporan</PageHeading>
      <SimulationNote />
      <button
        type="button"
        className="tft-admin__review-link"
        onClick={() => go(TFT_PATHS.adminReview)}
      >
        <ClipboardCheck size={20} aria-hidden="true" />
        <span>
          Peninjauan Kegiatan
          <small>
            {pending === null
              ? 'Memuat…'
              : pending.length
                ? `${pending.length} menunggu peninjauan`
                : 'Tidak ada yang menunggu'}
          </small>
        </span>
        <ChevronRight size={18} aria-hidden="true" />
      </button>
      <div className="tft-admin__filters">
        <SegmentedControl
          label="Jenis catatan"
          defaultValue="semua"
          value={kind}
          onValueChange={(value) => setKind(value as KindFilter)}
          items={[
            { value: 'semua', label: 'Semua' },
            { value: 'report', label: 'Laporan' },
            { value: 'exception', label: 'Keterangan' },
          ]}
        />
        <Checkbox
          label="Tampilkan yang dihapus"
          checked={withDeleted}
          onCheckedChange={setWithDeleted}
        />
      </div>
      <RecordList records={records} empty="Belum ada laporan." from="admin" />
    </div>
  );
}

/** Peninjauan Kegiatan: "Tidak Ada Kegiatan" explanations, awaiting first. */
export function TftAdminReviewPage() {
  const [review, setReview] = useState<'menunggu' | 'dinilai'>('menunggu');
  const records = useAdminRecords({ review });
  return (
    <div className="tft-v2-page tft-admin">
      <PageHeading hidden>Peninjauan Kegiatan</PageHeading>
      <SimulationNote />
      <SegmentedControl
        label="Status peninjauan"
        defaultValue="menunggu"
        value={review}
        onValueChange={(value) => setReview(value === 'dinilai' ? 'dinilai' : 'menunggu')}
        items={[
          { value: 'menunggu', label: 'Menunggu' },
          { value: 'dinilai', label: 'Sudah Dinilai' },
        ]}
      />
      <RecordList
        records={records}
        empty={
          review === 'menunggu'
            ? 'Tidak ada keterangan yang menunggu peninjauan.'
            : 'Belum ada keterangan yang dinilai.'
        }
        from="review"
      />
    </div>
  );
}

function AssessmentForm({ record }: { record: TftAdminRecord }) {
  const service = useTftReportService();
  const [outcome, setOutcome] = useState<TftAssessmentOutcome | null>(
    record.assessment?.outcome ?? null,
  );
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<{ outcome?: string; reason?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const save = () => {
    const found = {
      ...(outcome ? {} : { outcome: 'Pilih hasil penilaian.' }),
      ...(adminReasonProblem(reason) ? { reason: adminReasonProblem(reason)! } : {}),
    };
    setErrors(found);
    setSaved(false);
    if (!outcome || found.reason) return;
    setBusy(true);
    setFailure(null);
    service.assessException(record.id, { outcome, reason: reason.trim() }).then(
      () => {
        setBusy(false);
        setReason('');
        setSaved(true);
      },
      (error: unknown) => {
        setBusy(false);
        setFailure(error instanceof TftAccessError ? error.message : 'Penilaian belum tersimpan.');
      },
    );
  };
  return (
    <section className="tft-admin__panel" aria-labelledby="tft-admin-assess">
      <h3 id="tft-admin-assess">{record.assessment ? 'Ubah penilaian' : 'Penilaian Admin'}</h3>
      <fieldset
        className="tft-v2-fieldset tft-admin__outcomes"
        aria-describedby={errors.outcome ? 'tft-admin-outcome-error' : undefined}
      >
        <legend className="care-field__label">
          Hasil penilaian<span aria-hidden="true"> *</span>
        </legend>
        {ASSESSMENT_OUTCOMES.map((item, index) => (
          <label key={item} className="tft-admin__outcome">
            <input
              type="radio"
              name="tft-admin-outcome"
              id={index === 0 ? 'tft-admin-outcome' : undefined}
              checked={outcome === item}
              onChange={() => setOutcome(item)}
            />
            <span>
              <strong>{ASSESSMENT_LABELS[item]}</strong>
              <small>{ASSESSMENT_EFFECTS[item]}</small>
            </span>
          </label>
        ))}
        {errors.outcome ? (
          <p className="care-field__error" id="tft-admin-outcome-error" role="alert">
            {errors.outcome}
          </p>
        ) : null}
      </fieldset>
      <Textarea
        id="tft-admin-reason"
        label="Alasan penilaian"
        required
        rows={3}
        maxLength={EXCEPTION_REASON_MAX}
        value={reason}
        {...(errors.reason ? { errorText: errors.reason } : {})}
        onChange={(event) => setReason(event.target.value)}
      />
      {failure ? (
        <Alert tone="danger" title="Belum tersimpan">
          {failure}
        </Alert>
      ) : null}
      {saved ? (
        <p className="tft-v2-share__status" role="status">
          Penilaian tersimpan. Completion Rate diperbarui.
        </p>
      ) : null}
      <Button
        type="button"
        className="tft-v2-primary"
        loading={busy}
        disabled={busy}
        onClick={save}
      >
        Simpan Penilaian
      </Button>
    </section>
  );
}

function AdminDeleteDialog({
  record,
  open,
  onOpenChange,
}: {
  record: TftAdminRecord;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const service = useTftReportService();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const exception = record.kind === 'exception';
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={exception ? 'Hapus Keterangan?' : 'Hapus Laporan?'}
      description="Laporan ini akan dihapus dari Aktivitas dan dapat memengaruhi Completion Rate unit terkait."
      size="sm"
    >
      <Textarea
        id="tft-admin-delete-reason"
        label="Alasan penghapusan"
        required
        rows={2}
        value={reason}
        {...(error ? { errorText: error } : {})}
        onChange={(event) => setReason(event.target.value)}
      />
      <div className="dialog-actions">
        <Button variant="ghost" onClick={() => onOpenChange(false)}>
          Batal
        </Button>
        <Button
          variant="danger"
          loading={busy}
          disabled={busy}
          onClick={() => {
            const problem = adminReasonProblem(reason);
            if (problem) {
              setError(problem);
              return;
            }
            setBusy(true);
            service.deleteRecord(record.id, reason.trim()).then(
              () => {
                setBusy(false);
                onOpenChange(false);
              },
              (failure: unknown) => {
                setBusy(false);
                setError(failure instanceof TftAccessError ? failure.message : 'Belum terhapus.');
              },
            );
          }}
        >
          {exception ? 'Hapus Keterangan' : 'Hapus Laporan'}
        </Button>
      </div>
    </Dialog>
  );
}

/** One record: facts, Admin actions (correct, delete, assess) and the audit history. */
export function TftAdminRecordPage() {
  const { recordId } = useParams();
  const service = useTftReportService();
  const go = useTftGo();
  const [record, setRecord] = useState<TftAdminRecord | null | undefined>(undefined);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => {
    let active = true;
    const load = () =>
      service.getRecord(recordId ?? '').then(
        (found) => active && setRecord(found),
        () => active && setRecord(null),
      );
    void load();
    const unsubscribe = service.subscribe(() => void load());
    return () => {
      active = false;
      unsubscribe();
    };
  }, [recordId, service]);

  if (record === undefined) return <Loading />;
  if (record === null)
    return (
      <div className="tft-v2-page tft-v2-feed__empty">
        <PageHeading>Laporan tidak ditemukan</PageHeading>
        <Button variant="ghost" onClick={() => go(TFT_PATHS.admin)}>
          Kembali ke Manajemen Laporan
        </Button>
      </div>
    );
  const exception = record.kind === 'exception';
  return (
    <div className="tft-v2-page tft-admin">
      <PageHeading hidden>Detail Laporan</PageHeading>
      <SimulationNote />
      <section className="tft-admin__panel" aria-labelledby="tft-admin-record">
        <h3 id="tft-admin-record">
          {exception ? 'Tidak Ada Kegiatan · ' : ''}
          {tftActivity(record.activityId).label}
        </h3>
        <RecordStatus record={record} />
        <dl className="tft-admin__facts">
          <dt>Unit</dt>
          <dd>{record.unitName}</dd>
          <dt>{exception ? 'Tanggal kegiatan' : 'Tanggal'}</dt>
          <dd>{formatLongDate(record.date)}</dd>
          {record.locationName ? (
            <>
              <dt>Lokasi</dt>
              <dd>{record.locationName}</dd>
            </>
          ) : null}
          <dt>Pelapor</dt>
          <dd>{record.owner?.name ?? 'Tanpa pelapor'}</dd>
          <dt>Dikirim</dt>
          <dd>{formatSubmitted(record.submittedAt)}</dd>
          {exception ? (
            <>
              <dt>Alasan pelapor</dt>
              <dd>{record.reason}</dd>
            </>
          ) : null}
          {record.assessment ? (
            <>
              <dt>Penilaian</dt>
              <dd>
                {ASSESSMENT_LABELS[record.assessment.outcome]} — {record.assessment.reason}
              </dd>
            </>
          ) : null}
          {record.deleted ? (
            <>
              <dt>Dihapus</dt>
              <dd>
                {formatSubmitted(record.deleted.at)} oleh {record.deleted.by}
                {record.deleted.reason ? ` — ${record.deleted.reason}` : ''}
              </dd>
            </>
          ) : null}
        </dl>
        {record.deleted ? null : (
          <div className="tft-admin__actions">
            <Button
              variant="secondary"
              onClick={() =>
                go(exception ? TFT_PATHS.editException(record.id) : TFT_PATHS.edit(record.id), {
                  state: { from: 'admin' },
                })
              }
            >
              <Pencil size={16} /> Koreksi
            </Button>
            {exception ? null : (
              <Button variant="ghost" onClick={() => go(TFT_PATHS.activity(record.id))}>
                Lihat di Aktivitas
              </Button>
            )}
            <Button variant="danger" onClick={() => setDeleting(true)}>
              <Trash2 size={16} /> Hapus
            </Button>
          </div>
        )}
      </section>

      {exception && !record.deleted ? <AssessmentForm key={record.id} record={record} /> : null}

      <section className="tft-admin__panel" aria-labelledby="tft-admin-history">
        <h3 id="tft-admin-history">Riwayat perubahan</h3>
        <ol className="tft-admin__history">
          {[...record.history].reverse().map((entry, index) => (
            <li key={`${entry.at}-${index}`}>
              <strong>
                {HISTORY_LABELS[entry.action]}
                {entry.previous && entry.next
                  ? `: ${entry.previous} → ${entry.next}`
                  : entry.next
                    ? `: ${entry.next}`
                    : ''}
              </strong>
              <span>
                {formatSubmitted(entry.at)} · {entry.actor.name}
                {entry.actor.admin ? ' (Admin)' : ''}
              </span>
              {entry.changes?.length ? (
                <ul>
                  {entry.changes.map((change) => (
                    <li key={change.field}>
                      {change.field}: {change.from} → {change.to}
                    </li>
                  ))}
                </ul>
              ) : null}
              {entry.reason ? <span>Alasan: {entry.reason}</span> : null}
            </li>
          ))}
        </ol>
      </section>
      <AdminDeleteDialog record={record} open={deleting} onOpenChange={setDeleting} />
    </div>
  );
}

/** Home entry to TFT Administration, shown only with the simulated Admin flag. */
export function TftAdminEntry() {
  const viewer = useTftViewer();
  const go = useTftGo();
  if (!viewer?.admin) return null;
  return (
    <section className="tft-v2-section tft-admin-entry" aria-label="Administrasi Time for Team">
      <button type="button" className="tft-admin__review-link" onClick={() => go(TFT_PATHS.admin)}>
        <ShieldCheck size={20} aria-hidden="true" />
        <span>
          Administrasi TFT
          <small>Manajemen Laporan dan Peninjauan Kegiatan (simulasi)</small>
        </span>
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </section>
  );
}
