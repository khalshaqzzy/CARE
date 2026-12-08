import { Button } from '@care/ui';
import completionArt from '../assets/TFT_Report_Completion.png';
import { Navigate, useLocation } from 'react-router-dom';
import { useTftIntent } from '../home/TftLayout';
import { TFT_PATHS } from '../tft-routes';
import { PageHeading } from './TftReportChrome';
import type { TftReportReceipt } from './tft-report-types';

/**
 * Shown once after a report is accepted. "Lihat Aktivitas" opens the Aktivitas
 * feed with the new report at the top, marked as just sent.
 */
export function TftReportSuccessPage() {
  const location = useLocation();
  const dispatch = useTftIntent();
  const receipt = (location.state as { receipt?: TftReportReceipt } | null)?.receipt;
  // Without a fresh submission (e.g. after a reload) there is nothing to confirm.
  if (!receipt) return <Navigate to={TFT_PATHS.home} replace />;
  const exception = receipt.kind === 'exception';
  const copy = exception
    ? receipt.edited
      ? { title: 'Keterangan diperbarui', text: 'Status: Menunggu Peninjauan Admin.' }
      : {
          title: 'Keterangan terkirim',
          text: 'Status: Menunggu Peninjauan. Admin akan meninjau alasan Anda.',
        }
    : receipt.edited
      ? { title: 'Perubahan tersimpan', text: 'Laporan Anda sudah diperbarui.' }
      : {
          title: 'Laporan berhasil dikirim!',
          text: 'Terima kasih telah berpartisipasi dalam Time for Team.',
        };
  if (exception && receipt.status !== 'PENDING_REVIEW')
    copy.text = 'Keterangan Anda sudah diperbarui.';
  return (
    <div className="tft-v2-page tft-v2-page--form tft-v2-success" data-receipt={receipt.id}>
      <img className="tft-v2-success__art" src={completionArt} alt="" width={1536} height={1024} />
      <PageHeading>{copy.title}</PageHeading>
      <p className="tft-v2-success__text">{copy.text}</p>
      <Button
        type="button"
        className="tft-v2-primary"
        onClick={() =>
          exception || receipt.edited
            ? dispatch({
                kind: 'activity',
                reportId: receipt.id,
                from: 'feed',
                feedSearch: '?tab=saya',
              })
            : dispatch({ kind: 'activities', highlight: receipt.id })
        }
      >
        {exception ? 'Lihat Keterangan' : receipt.edited ? 'Lihat Laporan' : 'Lihat Aktivitas'}
      </Button>
    </div>
  );
}
