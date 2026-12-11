import { useQuery } from '@tanstack/react-query';
import { careQueryKey, useAuth } from '@care/frontend-core';
import { Alert, DataTable, Select, Stack, Switch, Tabs } from '@care/ui';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AdminEmpty } from '../../components/AdminEmpty';
import { AdminPageHeader } from '../../components/AdminPageHeader';
import { AdminSkeleton } from '../../components/AdminSkeleton';
import { TftLaunchPanel } from './TftLaunchPanel';
import {
  ACTIVITY_LABELS,
  STATUS_LABELS,
  formatDate,
  formatDateTime,
  tftAdminApi,
  type TftAdminQuery,
  type TftAdminRecord,
} from './tft-admin-api';

const STATUS_TONE: Record<string, string> = {
  menunggu: 'warning',
  terlaksana: 'success',
  'tidak-terlaksana': 'danger',
  pengecualian: 'neutral',
};

export function StatusPill({ record }: { record: TftAdminRecord }) {
  if (record.deleted)
    return (
      <span className="admin-pill" data-tone="danger">
        Dihapus
      </span>
    );
  if (record.kind === 'report')
    return (
      <span className="admin-pill" data-tone="success">
        Laporan
      </span>
    );
  const status = record.status ?? 'menunggu';
  return (
    <span className="admin-pill" data-tone={STATUS_TONE[status]}>
      {STATUS_LABELS[status]}
    </span>
  );
}

function RecordTable({ query, empty }: { query: TftAdminQuery; empty: string }) {
  const { session } = useAuth();
  const navigate = useNavigate();
  const q = useQuery({
    queryKey: careQueryKey(session?.sessionId ?? 'anon', 'tft', 'records', JSON.stringify(query)),
    queryFn: () => tftAdminApi.records(query),
    enabled: !!session,
  });
  if (q.isLoading) return <AdminSkeleton lines={4} label="Memuat catatan" />;
  if (q.error)
    return (
      <Alert tone="danger" title="Gagal memuat">
        {(q.error as Error).message}
      </Alert>
    );
  const rows = q.data ?? [];
  if (!rows.length) return <AdminEmpty title={empty} description="" />;
  return (
    <section className="admin-table-card admin-card--lift" aria-label="Catatan Time for Team">
      <DataTable
        caption="Catatan Time for Team"
        rowKey={(row) => row.id}
        rows={rows}
        columns={[
          {
            key: 'activity',
            header: 'Kegiatan',
            cell: (row: TftAdminRecord) => (
              <button
                type="button"
                className="care-link"
                onClick={() => void navigate(`/tft/records/${row.id}`)}
              >
                {ACTIVITY_LABELS[row.activityId]}
              </button>
            ),
          },
          { key: 'unit', header: 'Unit', cell: (row: TftAdminRecord) => row.unitName },
          { key: 'division', header: 'Divisi', cell: (row: TftAdminRecord) => row.divisionName },
          {
            key: 'date',
            header: 'Tanggal',
            cell: (row: TftAdminRecord) => (
              <span className="admin-nums">{formatDate(row.date)}</span>
            ),
          },
          { key: 'owner', header: 'Pengirim', cell: (row: TftAdminRecord) => row.owner.name },
          {
            key: 'submitted',
            header: 'Dikirim',
            cell: (row: TftAdminRecord) => (
              <span className="admin-nums" style={{ whiteSpace: 'nowrap' }}>
                {formatDateTime(row.submittedAt)}
              </span>
            ),
          },
          {
            key: 'status',
            header: 'Status',
            cell: (row: TftAdminRecord) => <StatusPill record={row} />,
          },
        ]}
      />
    </section>
  );
}

/**
 * CARE Admin: Time for Team. Peninjauan Kegiatan assesses "Tidak Ada
 * Kegiatan" explanations; Manajemen Laporan lists every record, deleted ones
 * on request; Peluncuran holds the launch controls. A Division Admin sees its
 * division only, read-only.
 */
export function TftAdminPage() {
  const [params, setParams] = useSearchParams();
  const requested = params.get('tab');
  const tab = requested === 'laporan' || requested === 'peluncuran' ? requested : 'peninjauan';
  const review = params.get('status') === 'dinilai' ? 'dinilai' : 'menunggu';
  const kind = params.get('jenis');
  const includeDeleted = params.get('terhapus') === 'ya';
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  return (
    <Stack gap="lg">
      <AdminPageHeader
        eyebrow="Time for Team"
        title="Time for Team"
        description="Peninjauan keterangan dan pengelolaan laporan kegiatan."
      />
      <Tabs
        label="Time for Team"
        value={tab}
        defaultValue="peninjauan"
        onValueChange={(value) => set('tab', value === 'peninjauan' ? null : value)}
        items={[
          {
            value: 'peninjauan',
            label: 'Peninjauan Kegiatan',
            content: (
              <Stack gap="md">
                <div style={{ maxWidth: '16rem' }}>
                  <Select
                    label="Status"
                    value={review}
                    onValueChange={(value) => set('status', value === 'menunggu' ? null : value)}
                    options={[
                      { value: 'menunggu', label: 'Menunggu Peninjauan' },
                      { value: 'dinilai', label: 'Sudah dinilai' },
                    ]}
                  />
                </div>
                <RecordTable
                  query={{ review }}
                  empty={
                    review === 'menunggu' ? 'Tidak ada keterangan menunggu' : 'Belum ada penilaian'
                  }
                />
              </Stack>
            ),
          },
          {
            value: 'laporan',
            label: 'Manajemen Laporan',
            content: (
              <Stack gap="md">
                <div
                  style={{ display: 'flex', gap: '1rem', alignItems: 'flex-end', flexWrap: 'wrap' }}
                >
                  <div style={{ minWidth: '14rem' }}>
                    <Select
                      label="Jenis"
                      value={kind ?? 'semua'}
                      onValueChange={(value) => set('jenis', value === 'semua' ? null : value)}
                      options={[
                        { value: 'semua', label: 'Semua' },
                        { value: 'report', label: 'Laporan' },
                        { value: 'exception', label: 'Keterangan' },
                      ]}
                    />
                  </div>
                  <Switch
                    label="Tampilkan yang dihapus"
                    checked={includeDeleted}
                    onCheckedChange={(checked) => set('terhapus', checked ? 'ya' : null)}
                  />
                </div>
                <RecordTable
                  query={{
                    ...(kind === 'report' || kind === 'exception' ? { kind } : {}),
                    includeDeleted,
                  }}
                  empty="Belum ada catatan"
                />
              </Stack>
            ),
          },
          { value: 'peluncuran', label: 'Peluncuran', content: <TftLaunchPanel /> },
        ]}
      />
    </Stack>
  );
}
