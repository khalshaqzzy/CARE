import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { careQueryKey, useAuth } from '@care/frontend-core';
import { Alert, Button, Dialog, Input, Select, Stack, Switch, Textarea } from '@care/ui';
import { ArrowLeft } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AdminSkeleton } from '../../components/AdminSkeleton';
import { StatusPill } from './TftAdminPage';
import {
  ACTIVITY_LABELS,
  HISTORY_LABELS,
  OUTCOME_EFFECTS,
  STATUS_LABELS,
  formatDate,
  formatDateTime,
  tftAdminApi,
  type TftAdminRecord,
  type TftOutcome,
} from './tft-admin-api';

const REASON_MIN = 5;
const reasonProblem = (reason: string) =>
  reason.trim().length < REASON_MIN ? `Alasan minimal ${REASON_MIN} karakter.` : null;

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="admin-kv__row">
      <span className="admin-kv__label">{label}</span>
      <span className="admin-kv__value">{children}</span>
    </div>
  );
}

type Action = 'nilai' | 'koreksi' | 'hapus' | null;

/** One TFT record for CARE Admin: details, photos, history, and the Admin actions. */
export function TftRecordPage() {
  const { id = '' } = useParams();
  const { session } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const careAdmin = session?.capabilities.includes('CARE_ADMIN') ?? false;
  const key = careQueryKey(session?.sessionId ?? 'anon', 'tft', 'record', id);
  const q = useQuery({ queryKey: key, queryFn: () => tftAdminApi.record(id), enabled: !!session });
  const [action, setAction] = useState<Action>(null);
  const done = (next: TftAdminRecord) => {
    qc.setQueryData(key, next);
    void qc.invalidateQueries({ queryKey: careQueryKey(session?.sessionId ?? 'anon', 'tft') });
    setAction(null);
  };

  if (q.isLoading) return <AdminSkeleton lines={6} label="Memuat catatan" />;
  if (q.error || !q.data)
    return (
      <Alert tone="danger" title="Catatan tidak ditemukan">
        {(q.error as Error | null)?.message ?? ''}
      </Alert>
    );
  const record = q.data;
  const explanation = record.kind === 'exception';
  const open = !record.deleted && careAdmin;

  return (
    <Stack gap="lg">
      <div>
        <Button variant="ghost" size="sm" onClick={() => void navigate(-1)}>
          <ArrowLeft size={16} /> Kembali
        </Button>
      </div>
      <div className="admin-pagehead">
        <div className="admin-pagehead__main">
          <p className="admin-pagehead__eyebrow">{explanation ? 'Keterangan' : 'Laporan'}</p>
          <h1 className="admin-pagehead__title">{ACTIVITY_LABELS[record.activityId]}</h1>
          <p className="admin-pagehead__desc">
            {record.unitName} · {formatDate(record.date)}
          </p>
        </div>
        <div className="admin-pagehead__side">
          <StatusPill record={record} />
          {open && explanation ? (
            <Button size="sm" onClick={() => setAction('nilai')}>
              {record.assessment ? 'Nilai ulang' : 'Nilai'}
            </Button>
          ) : null}
          {open ? (
            <Button variant="secondary" size="sm" onClick={() => setAction('koreksi')}>
              Koreksi
            </Button>
          ) : null}
          {open ? (
            <Button variant="danger" size="sm" onClick={() => setAction('hapus')}>
              Hapus
            </Button>
          ) : null}
        </div>
      </div>

      {record.deleted ? (
        <Alert tone="danger" title={`Dihapus oleh ${record.deleted.by}`}>
          {formatDateTime(record.deleted.at)}
          {record.deleted.reason ? ` · ${record.deleted.reason}` : ''}
        </Alert>
      ) : null}

      <div
        style={{
          display: 'grid',
          gap: '1.25rem',
          gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)',
        }}
      >
        <section className="admin-card" aria-label="Rincian">
          <div className="admin-kv">
            <Row label="Unit">{record.unitName}</Row>
            <Row label="Divisi">{record.divisionName}</Row>
            <Row label="Tanggal">{formatDate(record.date)}</Row>
            {record.shift ? (
              <Row label="Shift">{record.shift === 'siang' ? 'Shift Siang' : 'Shift Malam'}</Row>
            ) : null}
            {record.locationName ? <Row label="Lokasi">{record.locationName}</Row> : null}
            {record.topics.length ? <Row label="Topik">{record.topics.join(', ')}</Row> : null}
            <Row label="Pengirim">
              {record.owner.name}
              {record.owner.unitName ? ` · ${record.owner.unitName}` : ''}
            </Row>
            <Row label="Dikirim">{formatDateTime(record.submittedAt)}</Row>
            {record.editedAt ? <Row label="Diubah">{formatDateTime(record.editedAt)}</Row> : null}
          </div>
          {record.summary ? (
            <p style={{ marginTop: '1rem' }}>
              {record.summary}
              {record.showSummaryInFeed ? '' : ' (tidak ditampilkan di Aktivitas)'}
            </p>
          ) : null}
          {explanation ? (
            <div style={{ marginTop: '1rem' }}>
              <p className="admin-kv__label">Alasan</p>
              <p>{record.reason}</p>
            </div>
          ) : null}
          {record.assessment ? (
            <Alert tone="info" title={`Penilaian: ${STATUS_LABELS[record.assessment.outcome]}`}>
              {record.assessment.reason} · {record.assessment.by},{' '}
              {formatDateTime(record.assessment.at)}
            </Alert>
          ) : null}
        </section>

        <section className="admin-card" aria-label="Riwayat">
          <h2 className="admin-card__title">Riwayat</h2>
          <ol style={{ margin: 0, paddingLeft: '1.1rem', display: 'grid', gap: '0.75rem' }}>
            {[...record.history].reverse().map((entry, index) => (
              <li key={`${entry.at}-${index}`}>
                <strong>{HISTORY_LABELS[entry.action]}</strong> · {entry.actor.name}
                {entry.actor.admin ? ' (Admin)' : ''}
                <div className="admin-meta">{formatDateTime(entry.at)}</div>
                {entry.previous || entry.next ? (
                  <div>
                    {entry.previous ? `${entry.previous} → ` : ''}
                    {entry.next}
                  </div>
                ) : null}
                {entry.changes?.map((change) => (
                  <div key={change.field} className="admin-meta">
                    {change.field}: {change.from} → {change.to}
                  </div>
                ))}
                {entry.reason ? <div>Alasan: {entry.reason}</div> : null}
              </li>
            ))}
          </ol>
        </section>
      </div>

      {record.photos.length ? (
        <section className="admin-card" aria-label="Dokumentasi">
          <h2 className="admin-card__title">Dokumentasi</h2>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            {record.photos.map((url, index) => (
              <a key={url} href={url} target="_blank" rel="noreferrer">
                <img
                  src={url}
                  alt={`Foto ${index + 1}`}
                  style={{
                    width: '14rem',
                    height: '10.5rem',
                    objectFit: 'cover',
                    borderRadius: '0.5rem',
                  }}
                />
              </a>
            ))}
          </div>
        </section>
      ) : null}

      {action === 'nilai' ? (
        <AssessDialog record={record} onClose={() => setAction(null)} onDone={done} />
      ) : null}
      {action === 'koreksi' ? (
        <CorrectDialog record={record} onClose={() => setAction(null)} onDone={done} />
      ) : null}
      {action === 'hapus' ? (
        <DeleteDialog record={record} onClose={() => setAction(null)} onDone={done} />
      ) : null}
    </Stack>
  );
}

type DialogProps = {
  record: TftAdminRecord;
  onClose: () => void;
  onDone: (record: TftAdminRecord) => void;
};

function AssessDialog({ record, onClose, onDone }: DialogProps) {
  const [outcome, setOutcome] = useState<TftOutcome>(record.assessment?.outcome ?? 'pengecualian');
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const save = useMutation({
    mutationFn: () => tftAdminApi.assess(record.id, outcome, reason.trim()),
    onSuccess: onDone,
  });
  const problem = touched ? reasonProblem(reason) : null;
  return (
    <Dialog
      open
      onOpenChange={(next) => !next && onClose()}
      title={record.assessment ? 'Nilai ulang keterangan' : 'Nilai keterangan'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button
            loading={save.isPending}
            onClick={() => {
              setTouched(true);
              if (!reasonProblem(reason)) save.mutate();
            }}
          >
            Simpan
          </Button>
        </>
      }
    >
      <Stack gap="md">
        <Select
          label="Hasil"
          value={outcome}
          onValueChange={(value) => setOutcome(value as TftOutcome)}
          options={(['terlaksana', 'tidak-terlaksana', 'pengecualian'] as const).map((value) => ({
            value,
            label: STATUS_LABELS[value],
          }))}
          helperText={OUTCOME_EFFECTS[outcome]}
        />
        <Textarea
          label="Alasan"
          value={reason}
          maxLength={300}
          onChange={(event) => setReason(event.target.value)}
          {...(problem ? { errorText: problem } : {})}
        />
        {save.error ? <Alert tone="danger" title={(save.error as Error).message} /> : null}
      </Stack>
    </Dialog>
  );
}

function CorrectDialog({ record, onClose, onDone }: DialogProps) {
  const { session } = useAuth();
  const units = useQuery({
    queryKey: careQueryKey(session?.sessionId ?? 'anon', 'tft', 'units', record.activityId),
    queryFn: () => tftAdminApi.units(record.activityId),
  });
  const [unitId, setUnitId] = useState(record.unit.id);
  const [date, setDate] = useState(record.date);
  const [shift, setShift] = useState(record.shift);
  const [summary, setSummary] = useState(record.summary ?? '');
  const [show, setShow] = useState(record.showSummaryInFeed);
  const [text, setText] = useState(record.reason ?? '');
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const save = useMutation({
    mutationFn: () =>
      record.kind === 'report'
        ? tftAdminApi.correctReport(record.id, {
            unitId,
            date,
            shift,
            summary,
            showSummaryInFeed: show,
            reason: reason.trim(),
          })
        : tftAdminApi.correctExplanation(record.id, {
            unitId,
            date,
            reason: text,
            adminReason: reason.trim(),
          }),
    onSuccess: onDone,
  });
  const options = (units.data ?? []).map((unit) => ({ value: unit.id, label: unit.name }));
  if (!options.some((option) => option.value === record.unit.id))
    options.unshift({ value: record.unit.id, label: record.unit.name });
  const problem = touched ? reasonProblem(reason) : null;
  return (
    <Dialog
      open
      onOpenChange={(next) => !next && onClose()}
      title={record.kind === 'report' ? 'Koreksi laporan' : 'Koreksi keterangan'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button
            loading={save.isPending}
            onClick={() => {
              setTouched(true);
              if (!reasonProblem(reason)) save.mutate();
            }}
          >
            Simpan
          </Button>
        </>
      }
    >
      <Stack gap="md">
        <Select label="Unit" value={unitId} onValueChange={setUnitId} options={options} />
        <Input
          label="Tanggal"
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />
        {record.kind === 'report' && record.shift ? (
          <Select
            label="Shift"
            value={shift ?? 'siang'}
            onValueChange={(value) => setShift(value as 'siang' | 'malam')}
            options={[
              { value: 'siang', label: 'Shift Siang' },
              { value: 'malam', label: 'Shift Malam' },
            ]}
          />
        ) : null}
        {record.kind === 'report' ? (
          <>
            <Textarea
              label="Ringkasan"
              value={summary}
              maxLength={300}
              onChange={(event) => setSummary(event.target.value)}
            />
            <Switch
              label="Tampilkan ringkasan di Aktivitas"
              checked={show}
              onCheckedChange={setShow}
            />
          </>
        ) : (
          <Textarea
            label="Alasan kegiatan tidak dilaksanakan"
            value={text}
            maxLength={300}
            onChange={(event) => setText(event.target.value)}
          />
        )}
        {record.kind === 'exception' && record.assessment ? (
          <Alert tone="warning" title="Mengubah unit atau tanggal membatalkan penilaian." />
        ) : null}
        <Textarea
          label="Alasan koreksi"
          value={reason}
          maxLength={300}
          onChange={(event) => setReason(event.target.value)}
          {...(problem ? { errorText: problem } : {})}
        />
        {save.error ? <Alert tone="danger" title={(save.error as Error).message} /> : null}
      </Stack>
    </Dialog>
  );
}

function DeleteDialog({ record, onClose, onDone }: DialogProps) {
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const save = useMutation({
    mutationFn: () => tftAdminApi.remove(record.id, reason.trim()),
    onSuccess: onDone,
  });
  const problem = touched ? reasonProblem(reason) : null;
  return (
    <Dialog
      open
      onOpenChange={(next) => !next && onClose()}
      title={record.kind === 'report' ? 'Hapus laporan' : 'Hapus keterangan'}
      description="Catatan keluar dari Aktivitas dan Completion Rate; riwayat tetap tersimpan."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button
            variant="danger"
            loading={save.isPending}
            onClick={() => {
              setTouched(true);
              if (!reasonProblem(reason)) save.mutate();
            }}
          >
            Hapus
          </Button>
        </>
      }
    >
      <Stack gap="md">
        <Textarea
          label="Alasan"
          value={reason}
          maxLength={300}
          onChange={(event) => setReason(event.target.value)}
          {...(problem ? { errorText: problem } : {})}
        />
        {save.error ? <Alert tone="danger" title={(save.error as Error).message} /> : null}
      </Stack>
    </Dialog>
  );
}
