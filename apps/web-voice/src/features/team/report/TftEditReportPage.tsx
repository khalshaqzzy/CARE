import { Button } from '@care/ui';
import { useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { useTftGo, useTftPermissions } from '../home/TftLayout';
import { PageHeading } from './TftReportChrome';
import { DetailsForm, RestrictedReport } from './TftReportDetailsPage';
import { useTftReportDraft } from './TftReportDraft';
import { PhotosStep } from './TftReportPhotosPage';
import { TFT_PATHS } from '../tft-routes';
import { recordAccess, type TftViewer } from './tft-records';
import { useTftReportService } from './tft-report-service';
import type { TftEditableRecord } from './tft-report-types';
import { useTftViewer } from './tft-viewer';

/** One record to correct: undefined while loading, null when missing or not visible. */
export function useEditableRecord(id: string | undefined) {
  const service = useTftReportService();
  const [record, setRecord] = useState<TftEditableRecord | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    setRecord(undefined);
    if (!id) {
      setRecord(null);
      return;
    }
    service.getEditable(id).then(
      (found) => active && setRecord(found),
      () => active && setRecord(null),
    );
    return () => {
      active = false;
    };
  }, [id, service]);
  return record;
}

/**
 * Who may correct `record` now: the owner inside the 24-hour window, or
 * Admin (a correction that needs a reason). The service checks it again.
 */
export function editAccess(record: TftEditableRecord, viewer: TftViewer | null, now = new Date()) {
  const owner = recordAccess('edit', record, viewer && { ...viewer, admin: false }, now);
  if (owner.allowed) return { allowed: true as const, adminCorrection: false };
  if (viewer?.admin) return { allowed: true as const, adminCorrection: true };
  return { allowed: false as const, reason: owner.reason };
}

export function Loading() {
  return (
    <div className="tft-v2-feed__loading" role="status" aria-busy="true" aria-label="Memuat" />
  );
}

/** Shown on a direct link the person may not use: says why, changes nothing. */
export function AccessDenied({ reason, recordId }: { reason: string; recordId: string | null }) {
  const go = useTftGo();
  return (
    <div className="tft-v2-page tft-v2-feed__empty" data-access="denied">
      <PageHeading>Tidak dapat diubah</PageHeading>
      <p>{reason}</p>
      <Button
        variant="ghost"
        onClick={() => go(recordId ? TFT_PATHS.activity(recordId) : TFT_PATHS.activities)}
      >
        {recordId ? 'Kembali ke Detail Aktivitas' : 'Kembali ke Aktivitas'}
      </Button>
    </div>
  );
}

/** Edit Laporan, either step, prefilled from the stored report. */
export function TftEditReportPage({ step }: { step: 'details' | 'photos' }) {
  const { reportId } = useParams();
  const record = useEditableRecord(reportId);
  const viewer = useTftViewer();
  const { permissions } = useTftPermissions();
  const { startEdit } = useTftReportDraft();
  const access = record ? editAccess(record, viewer) : null;
  const ready = Boolean(record && record.kind === 'report' && access?.allowed);

  useEffect(() => {
    if (ready && record) startEdit(record);
  }, [ready, record, startEdit]);

  if (record === undefined || !permissions) return <Loading />;
  if (record === null)
    return <AccessDenied reason="Laporan ini tidak tersedia atau sudah dihapus." recordId={null} />;
  if (record.kind === 'exception')
    return <Navigate to={TFT_PATHS.editException(record.id)} replace />;
  if (!access?.allowed) return <AccessDenied reason={access!.reason} recordId={record.id} />;
  // The owner still needs reporting authority for the activity; Admin corrects regardless.
  if (!access.adminCorrection && !permissions[record.activityId].allowed)
    return <RestrictedReport activityId={record.activityId} />;
  return step === 'details' ? (
    <DetailsForm activityId={record.activityId} editId={record.id} />
  ) : (
    <PhotosStep
      activityId={record.activityId}
      edit={{ id: record.id, adminCorrection: access.adminCorrection }}
    />
  );
}
