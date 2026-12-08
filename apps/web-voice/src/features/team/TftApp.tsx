import { useAuth } from '@care/frontend-core';
import { Navigate, Route, Routes } from 'react-router-dom';
import {
  TftAdminGate,
  TftAdminRecordPage,
  TftAdminRecordsPage,
  TftAdminReviewPage,
} from './admin/TftAdminPages';
import { TftActivityDetailPage } from './aktivitas/TftActivityDetailPage';
import { TftActivityFeedPage } from './aktivitas/TftActivityFeedPage';
import { TftActivityGalleryPage } from './aktivitas/TftActivityGalleryPage';
import './aktivitas/tft-aktivitas.css';
import { TftHomePage } from './home/TftHomePage';
import { TftLayout } from './home/TftLayout';
import { TftLeaderboardPage } from './leaderboard/TftLeaderboardPage';
import './leaderboard/tft-leaderboard.css';
import { TftMonitoringPage } from './monitoring/TftMonitoringPage';
import { TftTrendPage } from './monitoring/TftTrendPage';
import './monitoring/tft-monitoring.css';
import { TftActivitySelectPage } from './report/TftActivitySelectPage';
import { TftEditReportPage } from './report/TftEditReportPage';
import { TftEditExceptionPage, TftExceptionPage } from './report/TftExceptionPage';
import { TftReportDetailsPage } from './report/TftReportDetailsPage';
import { TftReportDraftProvider } from './report/TftReportDraft';
import { TftReportPhotosPage } from './report/TftReportPhotosPage';
import { TftReportSuccessPage } from './report/TftReportSuccessPage';
import type { TftViewer } from './report/tft-records';
import { TftReportServiceProvider } from './report/tft-report-service';
import type { TftReportService } from './report/tft-report-types';
import { TftViewerProvider } from './report/tft-viewer';
import './report/tft-report.css';
import { previewViewer, usePreviewTftService } from './tft-preview-service';

function TftRoutes({ service, viewer }: { service: TftReportService; viewer: TftViewer | null }) {
  return (
    <TftReportServiceProvider value={service}>
      <TftViewerProvider value={viewer}>
        <TftReportDraftProvider>
          <TftLayout>
            <Routes>
              <Route index element={<TftHomePage />} />
              <Route path="lapor" element={<TftActivitySelectPage />} />
              <Route path="lapor/berhasil" element={<TftReportSuccessPage />} />
              <Route path="lapor/:activityId" element={<TftReportDetailsPage />} />
              <Route path="lapor/:activityId/dokumentasi" element={<TftReportPhotosPage />} />
              <Route path="lapor/:activityId/tidak-ada-kegiatan" element={<TftExceptionPage />} />
              <Route path="ubah/:reportId" element={<TftEditReportPage step="details" />} />
              <Route
                path="ubah/:reportId/dokumentasi"
                element={<TftEditReportPage step="photos" />}
              />
              <Route path="ubah-keterangan/:reportId" element={<TftEditExceptionPage />} />
              <Route path="aktivitas" element={<TftActivityFeedPage />} />
              <Route path="aktivitas/:reportId" element={<TftActivityDetailPage />} />
              <Route path="aktivitas/:reportId/dokumentasi" element={<TftActivityGalleryPage />} />
              <Route path="monitoring" element={<TftMonitoringPage />} />
              <Route path="monitoring/tren" element={<TftTrendPage />} />
              <Route path="monitoring/:unitId" element={<TftMonitoringPage />} />
              <Route path="leaderboard" element={<TftLeaderboardPage />} />
              <Route
                path="admin"
                element={
                  <TftAdminGate>
                    <TftAdminRecordsPage />
                  </TftAdminGate>
                }
              />
              <Route
                path="admin/peninjauan"
                element={
                  <TftAdminGate>
                    <TftAdminReviewPage />
                  </TftAdminGate>
                }
              />
              <Route
                path="admin/:recordId"
                element={
                  <TftAdminGate>
                    <TftAdminRecordPage />
                  </TftAdminGate>
                }
              />
              <Route path="*" element={<Navigate to="/time-for-team" replace />} />
            </Routes>
          </TftLayout>
        </TftReportDraftProvider>
      </TftViewerProvider>
    </TftReportServiceProvider>
  );
}

/**
 * The preview's in-memory service for the signed-in account (sample
 * Aktivitas reports marked "Contoh", demo records, a simulated role and the
 * simulated Admin flag). It is shared with the CARE notification center.
 */
function PreviewTft() {
  const { session } = useAuth();
  const service = usePreviewTftService();
  return <TftRoutes service={service} viewer={previewViewer(session)} />;
}

/**
 * Time for Team, mounted at `/time-for-team/*` in preview builds only.
 * `service` defaults to the in-memory mock; a CARE API client can be passed
 * here once the backend exists, with `viewer` from the CARE session.
 */
export function TftApp({
  service,
  viewer = null,
}: {
  service?: TftReportService;
  viewer?: TftViewer | null;
}) {
  if (service) return <TftRoutes service={service} viewer={viewer} />;
  return <PreviewTft />;
}
