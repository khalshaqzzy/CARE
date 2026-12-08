import { Alert, Button, Textarea } from '@care/ui';
import { Camera, Info, X } from 'lucide-react';
import { useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { PhotoSourceSheet, usePhotoSource } from '../../../components/PhotoSource';
import { compressPhoto } from '../../../lib/compress-photo';
import { useTftPermissions } from '../home/TftLayout';
import type { TftActivityId } from '../home/tft-activities';
import { TFT_PATHS, isActivityId } from '../tft-routes';
import { RestrictedReport } from './TftReportDetailsPage';
import { PageHeading, ReportStepper } from './TftReportChrome';
import { TftReportForbiddenError } from './tft-authorization';
import { TftAccessError, adminReasonProblem } from './tft-records';
import { useTftReportDraft } from './TftReportDraft';
import { PHOTO_MAX, PHOTO_TYPES } from './tft-report-options';
import { useTftReportService } from './tft-report-service';
import {
  acceptPhotos,
  submittedFields,
  validateDetails,
  validatePhotos,
} from './tft-report-validation';

/** Step 2 (Dokumentasi) of a new report. */
export function TftReportPhotosPage() {
  const { activityId } = useParams();
  const { permissions } = useTftPermissions();
  if (!isActivityId(activityId)) return <Navigate to={TFT_PATHS.select} replace />;
  if (!permissions) return null;
  if (!permissions[activityId].allowed) return <RestrictedReport activityId={activityId} />;
  return <PhotosStep activityId={activityId} />;
}

/**
 * Step 2: 1 to PHOTO_MAX (3) photos, then submit. With `edit` it saves a
 * correction (Simpan Perubahan): stored photos stay unless removed, and
 * Admin correcting someone else's report must give a reason.
 */
export function PhotosStep({
  activityId,
  edit,
}: {
  activityId: TftActivityId;
  edit?: { id: string; adminCorrection: boolean };
}) {
  const { draft, addPhotos, removePhoto } = useTftReportDraft();
  const service = useTftReportService();
  const navigate = useNavigate();
  const galleryRef = useRef<HTMLInputElement>(null);
  const source = usePhotoSource(galleryRef);
  const [problems, setProblems] = useState<string[]>([]);
  const [photoError, setPhotoError] = useState<string>();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [adminReason, setAdminReason] = useState('');
  const [reasonError, setReasonError] = useState<string>();
  const { restrict } = useTftPermissions();

  // Step 2 needs a complete step 1 (a reload starts the report over).
  if (
    !draft ||
    draft.activityId !== activityId ||
    draft.recordId !== (edit?.id ?? null) ||
    Object.keys(validateDetails(draft)).length > 0
  )
    return <Navigate to={edit ? TFT_PATHS.edit(edit.id) : TFT_PATHS.details(activityId)} replace />;

  const onFiles = (files: File[]) => {
    const { accepted, problems: found } = acceptPhotos(draft.photos.length, files);
    if (accepted.length) {
      addPhotos(accepted);
      setPhotoError(undefined);
    }
    setProblems(found);
  };

  const submit = async () => {
    const error = validatePhotos(draft.photos.length);
    setPhotoError(error);
    const reasonProblem = edit?.adminCorrection ? adminReasonProblem(adminReason) : null;
    setReasonError(reasonProblem ?? undefined);
    const fields = submittedFields(draft);
    if (error || reasonProblem || !draft.unit || !fields.location) return;
    setSending(true);
    setSubmitError(null);
    try {
      const fresh = draft.photos.flatMap((photo) => (photo.file ? [photo.file] : []));
      const photos = await Promise.all(fresh.map((file) => compressPhoto(file)));
      const draftPhotos = draft.photos.flatMap((photo) => (photo.draftId ? [photo.draftId] : []));
      const common = {
        unit: draft.unit,
        ...fields,
        location: fields.location,
        summary: draft.summary.trim(),
        showSummaryInFeed: draft.showSummaryInFeed,
        ...(draftPhotos.length ? { draftPhotos } : {}),
      };
      const receipt = edit
        ? await service.updateReport(edit.id, {
            ...common,
            keptPhotos: draft.photos
              .filter((photo) => !photo.file && !photo.draftId)
              .map((photo) => photo.url),
            newPhotos: photos,
            ...(edit.adminCorrection ? { reason: adminReason.trim() } : {}),
          })
        : await service.submit({ activityId: draft.activityId, ...common, photos });
      // New topics join their catalog only now, with the accepted report.
      // TftLayout discards the draft once the success route is showing.
      void navigate(TFT_PATHS.success, { replace: true, state: { receipt } });
    } catch (failure) {
      setSending(false);
      // The server refused the activity for this user: explain, keep the draft.
      if (failure instanceof TftReportForbiddenError) restrict(failure.activityId);
      else if (failure instanceof TftAccessError) setSubmitError(failure.message);
      else setSubmitError('Periksa koneksi, lalu kirim lagi.');
    }
  };

  const full = draft.photos.length >= PHOTO_MAX;
  return (
    <div className="tft-v2-page tft-v2-page--form">
      <ReportStepper step={2} />
      <section aria-labelledby="tft-v2-photos" aria-describedby="tft-v2-photos-hint">
        <PageHeading id="tft-v2-photos">
          Foto Dokumentasi<span aria-hidden="true"> *</span>
        </PageHeading>
        <p className="tft-v2-subheading" id="tft-v2-photos-hint">
          Maksimal {PHOTO_MAX} foto (wajib minimal 1)
        </p>
        <ul
          className="tft-v2-photos"
          aria-label={`${draft.photos.length} dari ${PHOTO_MAX} foto dipilih`}
        >
          {draft.photos.map((photo, index) => (
            <li key={photo.id} className="tft-v2-photo">
              <img src={photo.url} alt={`Foto dokumentasi ${index + 1}`} />
              <button
                type="button"
                className="tft-v2-photo__remove"
                aria-label={`Hapus foto ${index + 1}`}
                disabled={sending}
                onClick={() => removePhoto(photo.id)}
              >
                <X size={16} strokeWidth={2.75} aria-hidden="true" />
              </button>
            </li>
          ))}
          {full ? null : (
            <li>
              <button
                type="button"
                id="tft-field-photos"
                className="tft-v2-photo-add"
                disabled={sending}
                aria-describedby={photoError ? 'tft-field-photos-error' : undefined}
                onClick={source.start}
              >
                <Camera size={26} aria-hidden="true" />
                <span>
                  Tambah Foto
                  <br />({draft.photos.length}/{PHOTO_MAX})
                </span>
              </button>
            </li>
          )}
        </ul>
        <input
          ref={galleryRef}
          type="file"
          accept={PHOTO_TYPES.join(',')}
          multiple
          hidden
          data-testid="tft-photo-input"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            event.currentTarget.value = '';
            if (files.length) onFiles(files);
          }}
        />
        <PhotoSourceSheet
          open={source.open}
          onOpenChange={source.setOpen}
          galleryRef={galleryRef}
          onFiles={onFiles}
        />
        {photoError ? (
          <p className="care-field__error" id="tft-field-photos-error" role="alert">
            {photoError}
          </p>
        ) : null}
        {problems.length ? (
          <Alert tone="warning" title="Sebagian foto tidak ditambahkan">
            {problems.join(' ')}
          </Alert>
        ) : null}
      </section>

      <div className="tft-v2-note tft-v2-note--list">
        <Info size={20} aria-hidden="true" />
        <div>
          <p>Pastikan foto menampilkan:</p>
          <ul>
            <li>Aktivitas sedang berlangsung</li>
            <li>Lingkungan kegiatan</li>
            <li>Minimal 1 foto yang jelas</li>
          </ul>
        </div>
      </div>

      {edit?.adminCorrection ? (
        <Textarea
          id="tft-field-admin-reason"
          label="Alasan perubahan (Admin)"
          required
          rows={2}
          value={adminReason}
          {...(reasonError ? { errorText: reasonError } : {})}
          onChange={(event) => setAdminReason(event.target.value)}
        />
      ) : null}

      {submitError ? (
        <Alert tone="danger" title={edit ? 'Perubahan belum tersimpan' : 'Laporan belum terkirim'}>
          {submitError}
        </Alert>
      ) : null}

      <Button
        type="button"
        className="tft-v2-primary"
        loading={sending}
        disabled={sending}
        onClick={() => void submit()}
      >
        {edit ? 'Simpan Perubahan' : 'Kirim Laporan'}
      </Button>
    </div>
  );
}
