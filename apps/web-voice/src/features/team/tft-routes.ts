import type { TftActivityId } from './home/tft-activities';
import { TFT_ACTIVITIES } from './home/tft-activities';

/** Absolute TFT paths (preview build only; see the route gate in App.tsx). */
export const TFT_PATHS = {
  home: '/time-for-team',
  select: '/time-for-team/lapor',
  details: (activity: TftActivityId) => `/time-for-team/lapor/${activity}`,
  photos: (activity: TftActivityId) => `/time-for-team/lapor/${activity}/dokumentasi`,
  success: '/time-for-team/lapor/berhasil',
  activities: '/time-for-team/aktivitas',
  activity: (id: string) => `/time-for-team/aktivitas/${encodeURIComponent(id)}`,
  gallery: (id: string) => `/time-for-team/aktivitas/${encodeURIComponent(id)}/dokumentasi`,
  monitoring: '/time-for-team/monitoring',
  monitoringUnit: (id: string) => `/time-for-team/monitoring/${encodeURIComponent(id)}`,
  trend: '/time-for-team/monitoring/tren',
  leaderboard: '/time-for-team/leaderboard',
  /** Edit Laporan: the two reporting steps, prefilled. */
  edit: (id: string) => `/time-for-team/ubah/${encodeURIComponent(id)}`,
  editPhotos: (id: string) => `/time-for-team/ubah/${encodeURIComponent(id)}/dokumentasi`,
  /** Correcting a "Tidak Ada Kegiatan" explanation. */
  editException: (id: string) => `/time-for-team/ubah-keterangan/${encodeURIComponent(id)}`,
  exception: (activity: TftActivityId) => `/time-for-team/lapor/${activity}/tidak-ada-kegiatan`,
  /** TFT Administration (SIMULATED inside TFT; belongs in CARE Admin). */
  admin: '/time-for-team/admin',
  adminReview: '/time-for-team/admin/peninjauan',
  adminRecord: (id: string) => `/time-for-team/admin/${encodeURIComponent(id)}`,
  /** The CARE notification center, opened on its Time for Team tab. */
  notifications: '/notifications?tab=tft',
} as const;

export function isActivityId(value: string | undefined): value is TftActivityId {
  return TFT_ACTIVITIES.some((activity) => activity.id === value);
}

/** The activity whose report form (either step) `pathname` shows, if any. */
export function formActivity(pathname: string): TftActivityId | null {
  const match = /^\/time-for-team\/lapor\/([^/]+)(?:\/dokumentasi)?\/?$/.exec(pathname);
  return match && isActivityId(match[1]) ? match[1] : null;
}

/** The record an edit route corrects, and which step or form it shows. */
export function editRoute(
  pathname: string,
): { id: string; step: 'details' | 'photos' | 'exception' } | null {
  const report = /^\/time-for-team\/ubah\/([^/]+)(\/dokumentasi)?\/?$/.exec(pathname);
  if (report?.[1])
    return { id: decodeURIComponent(report[1]), step: report[2] ? 'photos' : 'details' };
  const exception = /^\/time-for-team\/ubah-keterangan\/([^/]+)\/?$/.exec(pathname);
  return exception?.[1] ? { id: decodeURIComponent(exception[1]), step: 'exception' } : null;
}

/** The activity whose "Tidak Ada Kegiatan" form `pathname` shows, if any. */
export function exceptionActivity(pathname: string): TftActivityId | null {
  const match = /^\/time-for-team\/lapor\/([^/]+)\/tidak-ada-kegiatan\/?$/.exec(pathname);
  return match && isActivityId(match[1]) ? match[1] : null;
}

/**
 * Which form, if any, `pathname` shows: a new report (`new:<activity>`), a
 * new explanation (`exception:<activity>`) or a correction (`edit:<id>`).
 * A draft belongs to exactly one key and is discarded when the person leaves it.
 */
export function formKey(pathname: string): string | null {
  const activity = formActivity(pathname);
  if (activity) return `new:${activity}`;
  const exception = exceptionActivity(pathname);
  if (exception) return `exception:${exception}`;
  const edit = editRoute(pathname);
  return edit ? `edit:${edit.id}` : null;
}

/** The TFT Administration page `pathname` shows, if any. */
export function adminRoute(
  pathname: string,
): { page: 'home' | 'review' | 'record'; id?: string } | null {
  const path = pathname.replace(/\/$/, '');
  if (path === TFT_PATHS.admin) return { page: 'home' };
  if (path === TFT_PATHS.adminReview) return { page: 'review' };
  const match = /^\/time-for-team\/admin\/([^/]+)$/.exec(path);
  return match?.[1] ? { page: 'record', id: decodeURIComponent(match[1]) } : null;
}

/** The report a detail or gallery `pathname` shows, and which of the two. */
export function feedRoute(pathname: string): { id: string; gallery: boolean } | null {
  const match = /^\/time-for-team\/aktivitas\/([^/]+)(\/dokumentasi)?\/?$/.exec(pathname);
  return match?.[1] ? { id: decodeURIComponent(match[1]), gallery: Boolean(match[2]) } : null;
}

/** True on the Aktivitas feed and on any report's detail or gallery. */
export function inActivities(pathname: string) {
  return pathname.replace(/\/$/, '').startsWith(TFT_PATHS.activities);
}

/** True on Monitoring, its drill-down pages and the trend. */
export function inMonitoring(pathname: string) {
  return pathname.replace(/\/$/, '').startsWith(TFT_PATHS.monitoring);
}

/** The page title the TFT header shows instead of "Time for Team", if any. */
export function headerTitle(pathname: string): string | null {
  if (pathname.replace(/\/$/, '') === TFT_PATHS.trend) return 'Tren Completion Rate';
  const edit = editRoute(pathname);
  if (edit) return edit.step === 'exception' ? 'Edit Keterangan' : 'Edit Laporan';
  if (exceptionActivity(pathname)) return 'Tidak Ada Kegiatan';
  const admin = adminRoute(pathname);
  if (admin)
    return admin.page === 'home'
      ? 'Manajemen Laporan'
      : admin.page === 'review'
        ? 'Peninjauan Kegiatan'
        : 'Detail Laporan';
  const route = feedRoute(pathname);
  if (!route) return null;
  return route.gallery ? 'Dokumentasi' : 'Detail Aktivitas';
}

/** Desktop text link back to `target` ("Kembali ke Aktivitas"). */
export function backLinkLabel(target: string): string {
  const path = target.split('?')[0]!.replace(/\/$/, '');
  if (path === '' || path === '/') return 'Kembali ke CARE';
  if (path === TFT_PATHS.activities) return 'Kembali ke Aktivitas';
  if (feedRoute(path)) return 'Kembali ke Detail Aktivitas';
  if (inMonitoring(path)) return 'Kembali ke Monitoring';
  if (path === TFT_PATHS.leaderboard) return 'Kembali ke Leaderboard';
  if (path === TFT_PATHS.admin) return 'Kembali ke Manajemen Laporan';
  if (path === TFT_PATHS.adminReview) return 'Kembali ke Peninjauan Kegiatan';
  if (editRoute(path)) return 'Kembali ke Edit Laporan';
  if (formActivity(path)) return 'Kembali ke Formulir';
  return 'Kembali ke Beranda';
}

/** Where the TFT header's back arrow leads from `pathname`. */
export function backTarget(pathname: string, from?: string): string {
  const path = pathname.replace(/\/$/, '');
  if (path === TFT_PATHS.home) return '/';
  const activity = formActivity(path);
  if (activity && path.endsWith('/dokumentasi')) return TFT_PATHS.details(activity);
  if (activity) return from === 'select' ? TFT_PATHS.select : TFT_PATHS.home;
  const edit = editRoute(path);
  if (edit?.step === 'photos') return TFT_PATHS.edit(edit.id);
  if (edit) return from === 'admin' ? TFT_PATHS.adminRecord(edit.id) : TFT_PATHS.activity(edit.id);
  const exception = exceptionActivity(path);
  if (exception) return TFT_PATHS.details(exception);
  const admin = adminRoute(path);
  if (admin?.page === 'record') return from === 'review' ? TFT_PATHS.adminReview : TFT_PATHS.admin;
  if (admin?.page === 'review') return TFT_PATHS.admin;
  const report = feedRoute(path);
  if (report?.gallery) return TFT_PATHS.activity(report.id);
  if (report) return from === 'home' ? TFT_PATHS.home : TFT_PATHS.activities;
  // Monitoring pages set their exact parent with useTftBack; this is the fallback.
  if (inMonitoring(path) && path !== TFT_PATHS.monitoring) return TFT_PATHS.monitoring;
  return TFT_PATHS.home;
}
