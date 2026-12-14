import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { careQueryKey, useAuth } from '@care/frontend-core';
import { Alert, Button, DataTable, Dialog, Input, Stack, Textarea } from '@care/ui';
import { useState } from 'react';
import { AdminSkeleton } from '../../components/AdminSkeleton';
import {
  formatDate,
  formatDateTime,
  tftAdminApi,
  type TftLaunchSettings,
  type TftLaunchUpdate,
} from './tft-admin-api';

type Change = 'open' | 'close' | 'start';
type HistoryRow = TftLaunchSettings['history'][number];

const LOCKED_REASON_MIN = 10;
const isMonday = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay() === 1;
const dateText = (iso: string | null | undefined) => (iso ? formatDate(iso) : '—');

function describe(row: HistoryRow) {
  if (row.action === 'TFT_ACCESS_OPENED') return 'Akses dibuka';
  if (row.action === 'TFT_ACCESS_CLOSED') return 'Akses ditutup';
  return `Tanggal mulai ${dateText(row.summary.from)} → ${dateText(row.summary.to)}`;
}

/**
 * Time for Team launch controls (INT-04). CARE Admin opens or closes employee
 * access and sets the effective start date, independently of each other; a
 * Division Admin only reads. Open without a reached start date is browse-only.
 */
export function TftLaunchPanel() {
  const { session } = useAuth();
  const [change, setChange] = useState<Change | null>(null);
  const q = useQuery({
    queryKey: careQueryKey(session?.sessionId ?? 'anon', 'tft', 'launch'),
    queryFn: tftAdminApi.launch,
    enabled: !!session,
  });
  if (q.isLoading) return <AdminSkeleton lines={3} label="Memuat peluncuran" />;
  if (q.error || !q.data)
    return (
      <Alert tone="danger" title="Gagal memuat">
        {(q.error as Error | null)?.message ?? ''}
      </Alert>
    );
  const launch = q.data;
  return (
    <Stack gap="md">
      <section className="admin-card" aria-label="Peluncuran" style={{ maxWidth: '40rem' }}>
        <div className="admin-kv">
          <div className="admin-kv__row">
            <span className="admin-kv__label">Akses karyawan</span>
            <span>
              <span className="admin-pill" data-tone={launch.open ? 'success' : 'neutral'}>
                {launch.open ? 'Dibuka' : 'Ditutup'}
              </span>
            </span>
          </div>
          <div className="admin-kv__row">
            <span className="admin-kv__label">Tanggal mulai</span>
            <span className="admin-nums">
              {launch.startDate ? formatDate(launch.startDate) : 'Belum ditetapkan'}
              {launch.launched ? (
                <>
                  {' '}
                  <span className="admin-pill" data-tone="warning">
                    Terkunci
                  </span>
                </>
              ) : null}
            </span>
          </div>
          <div className="admin-kv__row">
            <span className="admin-kv__label">Pelaporan</span>
            <span>
              <span
                className="admin-pill"
                data-tone={launch.reportingActive ? 'success' : 'neutral'}
              >
                {launch.reportingActive ? 'Aktif' : 'Belum aktif'}
              </span>
            </span>
          </div>
        </div>
        {launch.canEdit ? (
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginTop: '1rem' }}>
            <Button variant="secondary" onClick={() => setChange('start')}>
              {launch.startDate ? 'Ubah tanggal mulai' : 'Tetapkan tanggal mulai'}
            </Button>
            {launch.open ? (
              <Button variant="danger" onClick={() => setChange('close')}>
                Tutup akses
              </Button>
            ) : (
              <Button onClick={() => setChange('open')}>Buka akses</Button>
            )}
          </div>
        ) : null}
      </section>
      {launch.history.length ? (
        <section className="admin-table-card admin-card--lift" aria-label="Riwayat peluncuran">
          <DataTable
            caption="Riwayat peluncuran"
            rowKey={(row) => row.id}
            rows={launch.history}
            columns={[
              {
                key: 'at',
                header: 'Waktu',
                cell: (row: HistoryRow) => (
                  <span className="admin-nums" style={{ whiteSpace: 'nowrap' }}>
                    {formatDateTime(row.at)}
                  </span>
                ),
              },
              { key: 'change', header: 'Perubahan', cell: describe },
              { key: 'by', header: 'Oleh', cell: (row: HistoryRow) => row.by },
              { key: 'reason', header: 'Alasan', cell: (row: HistoryRow) => row.reason ?? '—' },
            ]}
          />
        </section>
      ) : null}
      {change ? (
        <ChangeDialog launch={launch} change={change} onClose={() => setChange(null)} />
      ) : null}
    </Stack>
  );
}

function ChangeDialog({
  launch,
  change,
  onClose,
}: {
  launch: TftLaunchSettings;
  change: Change;
  onClose: () => void;
}) {
  const { session } = useAuth();
  const qc = useQueryClient();
  const [startDate, setStartDate] = useState(launch.startDate ?? '');
  const [reason, setReason] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [touched, setTouched] = useState(false);
  const locked = change === 'start' && launch.launched;
  const save = useMutation({
    mutationFn: () => {
      const body: TftLaunchUpdate = {
        expectedVersion: launch.version,
        open: change === 'open' ? true : change === 'close' ? false : launch.open,
        startDate: change === 'start' ? startDate : launch.startDate,
      };
      if (reason.trim()) body.reason = reason.trim();
      if (locked) body.confirmation = confirmation.trim();
      return tftAdminApi.updateLaunch(body);
    },
    onSuccess: (next) => {
      const key = careQueryKey(session?.sessionId ?? 'anon', 'tft');
      qc.setQueryData(careQueryKey(session?.sessionId ?? 'anon', 'tft', 'launch'), next);
      void qc.invalidateQueries({ queryKey: key });
      onClose();
    },
  });
  const dateProblem =
    change !== 'start'
      ? null
      : !startDate
        ? 'Pilih tanggal.'
        : !isMonday(startDate)
          ? 'Tanggal mulai harus hari Senin.'
          : startDate === launch.startDate
            ? 'Tanggal sama dengan sebelumnya.'
            : null;
  const reasonProblem =
    locked && reason.trim().length < LOCKED_REASON_MIN
      ? `Alasan minimal ${LOCKED_REASON_MIN} karakter.`
      : null;
  const phraseProblem =
    locked && confirmation.trim() !== launch.startChangePhrase
      ? `Ketik ${launch.startChangePhrase}.`
      : null;
  const problem = dateProblem ?? reasonProblem ?? phraseProblem;
  const title =
    change === 'open'
      ? 'Buka akses Time for Team?'
      : change === 'close'
        ? 'Tutup akses Time for Team?'
        : 'Tanggal mulai';
  const description =
    change === 'open'
      ? launch.launched
        ? `Karyawan dapat memakai Time for Team. Dihitung mulai ${dateText(launch.startDate)}.`
        : launch.startDate
          ? `Karyawan dapat melihat Time for Team. Pelaporan mulai ${dateText(launch.startDate)}.`
          : 'Karyawan dapat melihat Time for Team. Pelaporan belum aktif sampai tanggal mulai ditetapkan.'
      : change === 'close'
        ? 'Karyawan tidak dapat membuka Time for Team dan pengingat berhenti. Data tetap tersimpan.'
        : 'Minggu sebelum tanggal ini tidak dihitung.';
  return (
    <Dialog
      open
      size="sm"
      onOpenChange={(next) => !next && onClose()}
      title={title}
      description={description}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button
            variant={change === 'close' ? 'danger' : 'primary'}
            loading={save.isPending}
            onClick={() => {
              setTouched(true);
              if (!problem) save.mutate();
            }}
          >
            {change === 'open' ? 'Buka akses' : change === 'close' ? 'Tutup akses' : 'Simpan'}
          </Button>
        </>
      }
    >
      <Stack gap="md">
        {change === 'start' ? (
          <Input
            label="Tanggal mulai (Senin)"
            type="date"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
            {...(touched && dateProblem ? { errorText: dateProblem } : {})}
          />
        ) : null}
        {locked ? (
          <>
            <Alert tone="warning" title="Time for Team sudah berjalan">
              Completion Rate dan Leaderboard akan dihitung ulang.
            </Alert>
            <Textarea
              label="Alasan"
              value={reason}
              maxLength={500}
              onChange={(event) => setReason(event.target.value)}
              {...(touched && reasonProblem ? { errorText: reasonProblem } : {})}
            />
            <Input
              label={`Ketik ${launch.startChangePhrase}`}
              value={confirmation}
              autoComplete="off"
              onChange={(event) => setConfirmation(event.target.value)}
              {...(touched && phraseProblem ? { errorText: phraseProblem } : {})}
            />
          </>
        ) : (
          <Textarea
            label="Catatan (opsional)"
            value={reason}
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
          />
        )}
        {save.error ? <Alert tone="danger" title={(save.error as Error).message} /> : null}
      </Stack>
    </Dialog>
  );
}
