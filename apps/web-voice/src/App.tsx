import { admitsAccount, FrontendError, SessionGate, useAuth } from '@care/frontend-core';
import {
  Alert,
  AppShell,
  Avatar,
  BottomNav,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Loader,
  PasswordInput,
  Sidebar,
  Stack,
} from '@care/ui';
import { useIsMutating } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BookOpen,
  Bot,
  FileClock,
  Home,
  Lock,
  LockKeyhole,
  Plus,
  ScrollText,
  Settings,
  Shield,
  UserRound,
  UsersRound,
} from 'lucide-react';
import { Suspense, lazy, useEffect, useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ForgotPasswordPage } from './features/auth/ForgotPasswordPage';
import { AuthReveal } from './features/auth/AuthReveal';
import {
  BirthDateFields,
  birthDateIso,
  emptyBirthDate,
  type BirthDateValue,
} from './features/auth/BirthDateFields';
import { authFailureMessage } from './features/auth/messages';
import { normalizeLoginIdentifier } from './features/auth/normalize-identifier';
import authHeroAsset from './assets/auth-hero-asset.png';
import { registerCareServiceWorker } from './register-sw.js';
import { getBrowserCapabilities } from './lib/browser-capabilities';
import { setPushOptedOut } from './lib/push';
import { AccountPage } from './features/account/AccountPage';
import { AwayPage } from './features/account/AwayPage';
import { LogoutDialog } from './features/account/LogoutDialog';
import { WeakPasswordPrompt } from './features/account/WeakPasswordPrompt';
import { PasswordStrength } from './features/account/password-strength';
import { CreateVoicePage } from './features/create/CreateVoicePage';
import { DraftPreviewPage } from './features/create/DraftPreviewPage';
import { SubmittedVoicePage } from './features/create/SubmittedVoicePage';
import { GeneralBrowsePage } from './features/general/GeneralBrowsePage';
import { HistoryPage } from './features/history/HistoryPage';
import { HomePage } from './features/home/HomePage';
import { NotificationsPage } from './features/notifications/NotificationsPage';
import { AppBadgeSync } from './features/notifications/NotificationBell';
import { PushAutoEnable } from './features/notifications/use-web-push';
import { ConversationPage } from './features/voice/ConversationPage';
import { VoiceDetailPage } from './features/voice/VoiceDetailPage';
import { WorkItemsPage } from './features/work/WorkItemsPage';
import { desktopQuery, useMediaQuery } from './lib/use-media-query';
import { navigationForCapabilities } from './lib/navigation';
import { useTftAccess } from './features/team/tft-access';

// Time for Team loads on demand and opens only while CARE Admin has opened it
// (GET /tft/access, enforced again by the API); otherwise the Home card stays
// Coming Soon and /time-for-team shows that it is not available.
const TftApp = lazy(() =>
  import('./features/team/TftApp').then((module) => ({
    default: module.TftApp,
  })),
);
// While TFT is open the notification center gains a Time for Team tab; the
// CARE notification page itself is unchanged and stays the first tab.
const TftNotificationCenter = lazy(() =>
  import('./features/team/notifications/TftNotificationCenter').then((module) => ({
    default: module.TftNotificationCenter,
  })),
);

function TftRoute() {
  const access = useTftAccess();
  const navigate = useNavigate();
  if (!access) return <RouteLoader />;
  if (!access.open)
    return (
      <div style={{ padding: '1.5rem' }}>
        <EmptyState
          title="Time for Team belum tersedia"
          description="Fitur ini belum dibuka."
          action={
            <Button variant="secondary" onClick={() => void navigate('/', { replace: true })}>
              Kembali ke Beranda
            </Button>
          }
        />
      </div>
    );
  return (
    <Suspense fallback={<RouteLoader />}>
      <TftApp />
    </Suspense>
  );
}

function NotificationsRoute() {
  const access = useTftAccess();
  if (!access) return <RouteLoader />;
  if (!access.open) return <NotificationsPage />;
  return (
    <Suspense fallback={<RouteLoader />}>
      <TftNotificationCenter care={<NotificationsPage />} />
    </Suspense>
  );
}

export function App() {
  const [onlineOnly] = useState(() => !getBrowserCapabilities().serviceWorkerSupported);
  useEffect(() => {
    void registerCareServiceWorker();
  }, []);
  return (
    <>
      {onlineOnly ? (
        <div className="pwa-mode-notice">
          <Alert tone="info" title="CARE berjalan dalam mode online">
            Fitur utama tetap tersedia. Offline cache dan notifikasi push tidak didukung perangkat
            ini; Pusat notifikasi di dalam CARE tetap dapat digunakan.
          </Alert>
        </div>
      ) : null}
      <ServiceWorkerUpdatePrompt />
      <ServiceWorkerNavigation />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/change-password" element={<ChangePasswordPage />} />
        <Route
          path="/install"
          element={
            <Suspense fallback={<RouteLoader />}>
              <InstallPage />
            </Suspense>
          }
        />
        <Route
          path="*"
          element={
            <SessionGate
              app="voice"
              loading={<RouteLoader />}
              unauthenticated={<Navigate to="/login" replace />}
              passwordChange={<Navigate to="/change-password" replace />}
              wrongApp={<WrongApp />}
              unavailable={<SessionUnavailable />}
            >
              <WorkforceShell />
            </SessionGate>
          }
        >
          <Route index element={<HomePage />} />
          <Route path="dashboard" element={<HomePage />} />
          <Route path="voices/new" element={<CreateVoicePage />} />
          <Route path="drafts/:id/edit" element={<CreateVoicePage />} />
          <Route path="drafts/:id/preview" element={<DraftPreviewPage />} />
          <Route path="voices/submitted" element={<SubmittedVoicePage />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="work-items" element={<WorkItemsPage />} />
          <Route path="general" element={<GeneralRoute />} />
          <Route path="voices/:id" element={<VoiceDetailPage />} />
          <Route path="voices/:id/chat" element={<ConversationPage />} />
          <Route
            path="voices/:id/handover"
            element={
              <Suspense fallback={<RouteLoader />}>
                <HandoverPage />
              </Suspense>
            }
          />
          <Route
            path="voices/:id/handover-history"
            element={
              <Suspense fallback={<RouteLoader />}>
                <HandoverHistoryPage />
              </Suspense>
            }
          />
          <Route path="notifications" element={<NotificationsRoute />} />
          <Route path="account" element={<AccountPage />} />
          <Route path="account/away" element={<AwayPage />} />
          <Route
            path="panduan"
            element={
              <Suspense fallback={<RouteLoader />}>
                <GuidePage />
              </Suspense>
            }
          />
          <Route
            path="panduan/:id"
            element={
              <Suspense fallback={<RouteLoader />}>
                <GuideViewerPage />
              </Suspense>
            }
          />
          <Route path="time-for-team/*" element={<TftRoute />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </>
  );
}

/**
 * Routes to the deep link carried by a tapped push notification. The service
 * worker focuses the existing window and posts this message; without a
 * listener the tap only focused the app (or opened the default page) instead
 * of the Voice the notification was about.
 */
function ServiceWorkerNavigation() {
  const navigate = useNavigate();
  useEffect(() => {
    // Legacy browsers can expose the property while unsupporting the feature.
    const container = navigator.serviceWorker;
    if (typeof container?.addEventListener !== 'function') return;
    const onMessage = (event: MessageEvent) => {
      const payload = event.data as { type?: unknown; url?: unknown } | null;
      if (payload?.type !== 'NOTIFICATION_NAVIGATE' || typeof payload.url !== 'string') return;
      let target: URL;
      try {
        target = new URL(payload.url, window.location.origin);
      } catch {
        return;
      }
      if (target.origin !== window.location.origin) return;
      void navigate(`${target.pathname}${target.search}${target.hash}`);
    };
    container.addEventListener('message', onMessage);
    return () => container.removeEventListener('message', onMessage);
  }, [navigate]);
  return null;
}

function ServiceWorkerUpdatePrompt() {
  const mutationCount = useIsMutating();
  const [apply, setApply] = useState<null | (() => void)>(null);
  const [formActive, setFormActive] = useState(false);
  useEffect(() => {
    const update = () => setFormActive(Boolean(document.activeElement?.closest('form')));
    const ready = (event: Event) =>
      setApply(() => (event as CustomEvent<{ apply: () => void }>).detail.apply);
    document.addEventListener('focusin', update);
    document.addEventListener('focusout', update);
    window.addEventListener('care-sw-update-ready', ready);
    return () => {
      document.removeEventListener('focusin', update);
      document.removeEventListener('focusout', update);
      window.removeEventListener('care-sw-update-ready', ready);
    };
  }, []);
  if (!apply || mutationCount > 0 || formActive) return null;
  return (
    <div className="sw-update-prompt">
      <Alert
        tone="info"
        title="Pembaruan CARE tersedia"
        actions={
          <Button size="sm" onClick={apply}>
            Muat versi baru
          </Button>
        }
      >
        Simpan pekerjaan Anda, lalu muat versi terbaru.
      </Alert>
    </div>
  );
}

function RouteLoader() {
  return (
    <main className="route-loader">
      <Loader label="Memeriksa sesi" />
    </main>
  );
}

// A failed session check keeps the user signed in; it never sends them to login.
function SessionUnavailable() {
  const { refresh } = useAuth();
  return (
    <main className="route-loader">
      <ErrorState
        title="CARE belum terhubung"
        description="Periksa koneksi Anda, lalu coba lagi."
        onRetry={() => void refresh()}
      />
    </main>
  );
}

function LoginPage() {
  const { login, startLogin, logout, session } = useAuth();
  const location = useLocation();
  const initial = location.state as { noReg?: string; resetSuccess?: boolean } | null;
  const navigate = useNavigate();
  const [username, setUsername] = useState(initial?.noReg ?? '');
  const [expanded, setExpanded] = useState(false);
  // A never-activated account proves its birth date before it gets a session (ADR-0088).
  const [firstLogin, setFirstLogin] = useState<'birthDate' | 'admin' | null>(null);
  const [birthDate, setBirthDate] = useState<BirthDateValue>(emptyBirthDate);
  const requestVersion = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(
    () => () => {
      requestVersion.current += 1;
    },
    [],
  );
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (session && admitsAccount(session, 'voice'))
      void navigate(session.passwordChangeRequired ? '/change-password' : '/', { replace: true });
  }, [navigate, session]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    const identifier = normalizeLoginIdentifier(username);
    setUsername(identifier);
    setPending(true);
    setError('');
    const version = ++requestVersion.current;
    try {
      if (!expanded) {
        let date: string | undefined;
        if (firstLogin === 'birthDate') {
          date = birthDateIso(birthDate) ?? undefined;
          if (!date) {
            setError('Pilih tanggal lahir yang valid.');
            return;
          }
        }
        const result = await startLogin(identifier, date);
        if (version !== requestVersion.current) return;
        if (result.next === 'CHANGE_PASSWORD') {
          setPushOptedOut(result.session.account.id, false);
          void navigate('/change-password', { replace: true });
        } else if (result.next === 'BIRTH_DATE_REQUIRED') setFirstLogin('birthDate');
        else if (result.next === 'ADMIN_REQUIRED') setFirstLogin('admin');
        else {
          setFirstLogin(null);
          setExpanded(true);
        }
        return;
      }
      let result;
      try {
        result = await login(identifier, password);
      } catch (cause) {
        if (cause instanceof FrontendError && cause.code === 'FIRST_LOGIN_REQUIRED') {
          if (version !== requestVersion.current) return;
          setExpanded(false);
          setPassword('');
          setFirstLogin('birthDate');
          return;
        }
        throw cause;
      }
      if (!admitsAccount(result, 'voice')) {
        await logout();
        setError('Akun CARE Admin hanya dapat digunakan pada aplikasi Admin.');
        return;
      }
      // Every login starts with push on; a switch-off lasts only until logout.
      setPushOptedOut(result.account.id, false);
      void navigate(result.passwordChangeRequired ? '/change-password' : '/', { replace: true });
    } catch (cause) {
      if (version === requestVersion.current) setError(authFailureMessage(cause, 'login'));
    } finally {
      setPending(false);
    }
  }
  function editIdentifier() {
    requestVersion.current += 1;
    // Commit the collapse before focusing so the field is no longer read-only;
    // iOS/Safari only raises the keyboard when an editable input is focused
    // inside the gesture.
    flushSync(() => {
      setExpanded(false);
      setFirstLogin(null);
      setBirthDate(emptyBirthDate);
      setPassword('');
      setError('');
    });
    inputRef.current?.focus();
  }
  return (
    <main className="auth-layout auth-layout--login">
      <section className="auth-brand auth-brand--media">
        <div className="auth-brand__lockup">
          <div className="brand-mark">C</div>
          <strong>CARE</strong>
        </div>
        <h1>
          <span>Selamat datang</span> <span className="auth-brand__title-accent">di CARE</span>
        </h1>
        <img alt="" className="auth-brand__asset" height={768} src={authHeroAsset} width={1152} />
      </section>
      <Card variant="raised" className="auth-card">
        <Stack gap="lg">
          <h2>Masuk ke akun Anda</h2>
          {initial?.resetSuccess ? (
            <Alert tone="success" title="Password berhasil direset">
              Password Anda sudah direset, silakan masuk kembali.
            </Alert>
          ) : null}
          {error ? (
            <Alert tone="danger" title="Tidak dapat masuk">
              {error}
            </Alert>
          ) : null}
          <form onSubmit={submit} className="auth-form">
            <Input
              label="No. Reg"
              autoComplete="username"
              leading={<UserRound size={18} />}
              placeholder="Masukkan No. Reg Anda"
              ref={inputRef}
              readOnly={expanded || firstLogin !== null || pending}
              maxLength={64}
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              onBlur={() => setUsername((current) => normalizeLoginIdentifier(current))}
              required
            />
            {firstLogin !== null ? (
              <div className="auth-step-heading">
                <Button type="button" variant="ghost" disabled={pending} onClick={editIdentifier}>
                  Ubah No. Reg
                </Button>
              </div>
            ) : null}
            <AuthReveal open={firstLogin === 'birthDate'}>
              <BirthDateFields value={birthDate} onChange={setBirthDate} disabled={pending} />
            </AuthReveal>
            {firstLogin === 'admin' ? (
              <Alert tone="warning" title="Aktivasi belum tersedia">
                Tanggal lahir Anda belum tercatat. Hubungi Admin untuk aktivasi akun.
              </Alert>
            ) : null}
            <AuthReveal open={expanded}>
              <div className="auth-step-heading">
                <Button type="button" variant="ghost" disabled={pending} onClick={editIdentifier}>
                  Ubah No. Reg
                </Button>
              </div>
              <PasswordInput
                disabled={pending}
                label="Password"
                autoComplete="current-password"
                leading={<Lock size={18} />}
                placeholder="Password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
              <Link className="auth-forgot" to="/forgot-password" state={{ noReg: username }}>
                Lupa Password?
              </Link>
            </AuthReveal>
            {firstLogin !== 'admin' ? (
              <Button type="submit" className="auth-submit" loading={pending}>
                {expanded ? 'Masuk' : 'Lanjutkan'}
                <ArrowRight size={18} aria-hidden="true" />
              </Button>
            ) : null}
          </form>
        </Stack>
      </Card>
    </main>
  );
}

const passwordPolicyCodes = new Set([
  'PASSWORD_TOO_SHORT',
  'PASSWORD_TOO_LONG',
  'PASSWORD_HAS_WHITESPACE',
  'PASSWORD_TOO_COMMON',
  'PASSWORD_HAS_PERSONAL_DATA',
]);

function passwordChangeFailureMessage(cause: unknown) {
  if (typeof cause === 'object' && cause) {
    const failure = cause as { code?: unknown; kind?: unknown; message?: unknown };
    if (failure.code === 'CURRENT_PASSWORD_INVALID') return 'Password saat ini tidak sesuai.';
    if (failure.code === 'PASSWORD_REUSE')
      return 'Password baru tidak boleh sama dengan username atau password sebelumnya.';
    // Password policy codes (ADR-0089 §7) carry a short Indonesian message from the API.
    if (
      typeof failure.code === 'string' &&
      passwordPolicyCodes.has(failure.code) &&
      typeof failure.message === 'string'
    )
      return failure.message;
    if (failure.kind === 'rate-limited')
      return 'Terlalu banyak percobaan. Silakan coba lagi nanti.';
    if (failure.kind === 'offline' && typeof failure.message === 'string') return failure.message;
  }
  return 'Password tidak dapat diubah. Silakan coba lagi.';
}

function ChangePasswordPage() {
  const { session, transport, refresh, logout, loading } = useAuth();
  const navigate = useNavigate();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<{ title: string; message: string } | null>(null);
  const [pendingAction, setPendingAction] = useState<'back' | 'password' | null>(null);
  const pending = pendingAction !== null;
  if (loading) return <RouteLoader />;
  if (!session) return <Navigate to="/login" replace />;
  async function back() {
    if (pending) return;
    if (!session?.passwordChangeRequired) {
      void navigate('/account', { replace: true });
      return;
    }
    setPendingAction('back');
    try {
      await logout();
    } catch {
      /* Existing auth cleanup still removes local session. */
    } finally {
      void navigate('/login', { replace: true });
      setPendingAction(null);
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (newPassword !== confirm) {
      setError({ title: 'Periksa password', message: 'Konfirmasi password tidak sama.' });
      return;
    }
    setPendingAction('password');
    setError(null);
    try {
      await transport.changePassword(omitCurrent ? undefined : currentPassword, newPassword);
      await refresh();
      void navigate('/', { replace: true });
    } catch (cause) {
      setError({ title: 'Password belum diubah', message: passwordChangeFailureMessage(cause) });
    } finally {
      setPendingAction(null);
    }
  }
  // A required WORKFORCE change still on the initial No. Reg password needs no current password.
  const omitCurrent = session.passwordChangeRequired && session.account.accountKind === 'WORKFORCE';
  return (
    <main className="auth-layout auth-layout--password">
      <section className="auth-brand auth-brand--security">
        <span className="auth-brand__badge" aria-hidden="true">
          <LockKeyhole size={22} />
        </span>
        <h1>Keamanan akun</h1>
        <p>
          {session.passwordChangeRequired
            ? 'Buat password baru sebelum mulai.'
            : 'Perbarui password untuk menjaga keamanan akun Anda.'}
        </p>
        <Shield className="auth-brand__watermark" aria-hidden="true" />
      </section>
      <Card variant="raised" className="auth-card">
        <Stack gap="lg">
          <div>
            <Button
              variant="ghost"
              className={`auth-back${session.passwordChangeRequired ? ' auth-back--login' : ''}`}
              disabled={pending}
              onClick={() => void back()}
            >
              <ArrowLeft size={18} aria-hidden="true" />
              {session.passwordChangeRequired ? 'Kembali ke halaman masuk' : 'Kembali'}
            </Button>
            <h2>{session.passwordChangeRequired ? 'Buat password baru' : 'Ganti password'}</h2>
          </div>
          {error ? (
            <Alert tone="danger" title={error.title}>
              {error.message}
            </Alert>
          ) : null}
          <form onSubmit={submit} className="auth-form">
            {!omitCurrent ? (
              <PasswordInput
                label="Password saat ini"
                autoComplete="current-password"
                leading={<Lock size={18} />}
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                required
              />
            ) : null}
            <PasswordInput
              label="Password baru"
              autoComplete="new-password"
              leading={<Lock size={18} />}
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              minLength={8}
              maxLength={128}
              required
            />
            <PasswordStrength
              value={newPassword}
              identifiers={[session.account.username]}
              name={
                session.account.accountKind === 'WORKFORCE' ? session.account.displayName : null
              }
            />
            <PasswordInput
              label="Konfirmasi password baru"
              autoComplete="new-password"
              leading={<Lock size={18} />}
              value={confirm}
              onChange={(event) => setConfirm(event.target.value)}
              required
            />
            <Button
              type="submit"
              className="auth-submit"
              loading={pendingAction === 'password'}
              disabled={pending}
            >
              Simpan password
              <ArrowRight size={18} aria-hidden="true" />
            </Button>
          </form>
        </Stack>
      </Card>
    </main>
  );
}

function WrongApp() {
  const { logout } = useAuth();
  useEffect(() => {
    void logout();
  }, [logout]);
  return (
    <main className="centered-page">
      <EmptyState
        title="Gunakan CARE Admin"
        description="Akun Admin tidak tersedia di aplikasi workforce. Sesi pada host ini telah diakhiri."
      />
    </main>
  );
}

// Rarely opened pages load on demand to keep the workforce main bundle inside its
// compatibility budget (ADR-0026).
const GuidePage = lazy(() =>
  import('./features/guide/GuidePage').then((module) => ({ default: module.GuidePage })),
);
const GuideViewerPage = lazy(() =>
  import('./features/guide/GuideViewerPage').then((module) => ({
    default: module.GuideViewerPage,
  })),
);
const InstallPage = lazy(() =>
  import('./features/install/InstallPage').then((module) => ({ default: module.InstallPage })),
);
// Handover screens are a responder-only, occasional step.
const HandoverPage = lazy(() =>
  import('./features/voice/HandoverPage').then((module) => ({ default: module.HandoverPage })),
);
const HandoverHistoryPage = lazy(() =>
  import('./features/voice/HandoverHistoryPage').then((module) => ({
    default: module.HandoverHistoryPage,
  })),
);

/** Dock/route map so every mobile bottom-nav tap resolves to a real route. */
const NAV_ROUTES: Record<string, string> = {
  home: '/',
  create: '/voices/new',
  history: '/history',
  'work-items': '/work-items',
  private: '/work-items',
  general: '/general',
  notifications: '/notifications',
  guide: '/panduan',
  account: '/account',
};

function capabilityFor(session: ReturnType<typeof useAuth>['session']): {
  isMember: boolean;
  isResponder: boolean;
  isLeadership: boolean;
  isUnion: boolean;
  hasSectionHead: boolean;
} {
  const caps = session?.capabilities ?? [];
  return {
    isMember: caps.includes('MEMBER'),
    isResponder: caps.some((c) => ['MANAGER', 'SECTION_HEAD', 'GROUP_LEADER'].includes(c)),
    isLeadership: caps.some((c) => ['DIVISION_LEADERSHIP', 'DIRECTOR'].includes(c)),
    isUnion: caps.some((c) => ['UNION_HEAD', 'UNION_OFFICER'].includes(c)),
    hasSectionHead: caps.some((c) => ['SECTION_HEAD', 'GROUP_LEADER'].includes(c)),
  };
}

function GeneralRoute() {
  const { session } = useAuth();
  const isUnion = session?.capabilities.some((capability) =>
    ['UNION_HEAD', 'UNION_OFFICER'].includes(capability),
  );
  return isUnion ? <GeneralBrowsePage /> : <Navigate to="/work-items" replace />;
}

function resolveCurrent(pathname: string, isUnion: boolean): string {
  const p = pathname;
  if (p === '/') return 'home';
  if (p === '/voices/submitted') return 'submitted';
  if (p.startsWith('/voices/new') || p.startsWith('/drafts/')) return 'create';
  if (p.startsWith('/history')) return 'history';
  // Union reads the same operational inbox as "Private Voice".
  if (p.startsWith('/work-items')) return isUnion ? 'private' : 'work-items';
  if (p.startsWith('/general')) return 'general';
  if (p.startsWith('/voices/')) return 'voices';
  if (p.startsWith('/notifications')) return 'notifications';
  if (p.startsWith('/panduan/')) return 'guide-viewer';
  if (p.startsWith('/panduan')) return 'guide';
  if (p.startsWith('/account')) return 'account';
  if (p.startsWith('/time-for-team')) return 'tft';
  return 'home';
}

function WorkforceShell() {
  const { session } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const isDesktop = useMediaQuery(desktopQuery);
  const [confirmLogout, setConfirmLogout] = useState(false);
  if (!session) return null;
  const caps = capabilityFor(session);
  const current = resolveCurrent(location.pathname, caps.isUnion);
  // Time for Team brings its own header and five-item navigation, so on
  // mobile the CARE chrome steps aside, as it does for the submitted screen.
  if (current === 'submitted' || (current === 'tft' && !isDesktop))
    return (
      <>
        <PushAutoEnable />
        <AppBadgeSync />
        <Outlet />
      </>
    );
  const iconFor = (id: string) => {
    const Icon =
      {
        home: Home,
        private: Lock,
        general: ScrollText,
        'work-items': UsersRound,
        create: Plus,
        history: FileClock,
        notifications: Bell,
        guide: BookOpen,
        account: Settings,
      }[id] ?? Home;
    return <Icon size={20} />;
  };
  const withIcons = (desktop: boolean) =>
    navigationForCapabilities(session.capabilities, desktop).map((item) => ({
      ...item,
      icon: iconFor(item.id),
    }));
  const desktopNav = withIcons(true);
  const bottomNav = withIcons(false);
  const create = bottomNav.find((item) => item.id === 'create');
  if (create) {
    create.icon = (
      <span className="member-create-highlight">
        <Plus size={20} />
      </span>
    );
  }

  // The reference home leads with the hero identity, so the chrome topbar
  // yields on mobile; the voice detail and conversation surfaces carry their
  // own cobalt hero header (back control + CARE lockup + status) on every
  // breakpoint, so the shared topbar yields there entirely.
  // The guide viewer carries its own bar with Kembali, like the Voice detail.
  // On desktop TFT keeps the CARE sidebar (marked as Home, where TFT is
  // entered) and replaces the topbar with its own header (provisional).
  const showTopbar =
    !(!isDesktop && current === 'home') &&
    current !== 'voices' &&
    current !== 'guide-viewer' &&
    current !== 'tft';
  const navCurrent = current === 'guide-viewer' ? 'guide' : current === 'tft' ? 'home' : current;

  return (
    <AppShell
      density="roomy"
      {...(location.pathname.endsWith('/chat') ? { className: 'care-app-shell--chat' } : {})}
      {...(showTopbar
        ? {
            topbar: (
              <div className="workforce-topbar">
                <div className="brand-lockup">
                  <span>C</span>
                  <strong>CARE</strong>
                </div>
                <div>
                  <Avatar name={session.account.displayName} />
                  <Button variant="ghost" size="sm" onClick={() => setConfirmLogout(true)}>
                    Keluar
                  </Button>
                </div>
              </div>
            ),
          }
        : {})}
      {...(isDesktop
        ? {
            sidebar: (
              <Sidebar
                items={desktopNav}
                current={navCurrent}
                onNavigate={(id) => void navigate(NAV_ROUTES[id] ?? '/')}
                header={
                  <div className="workforce-sidebar-brand">
                    <Bot size={22} />
                    <span>
                      <strong>CARE</strong>
                      <small>Member Voice</small>
                    </span>
                  </div>
                }
                footer={
                  <Stack gap="sm">
                    <Button variant="ghost" size="sm" onClick={() => setConfirmLogout(true)}>
                      Keluar
                    </Button>
                  </Stack>
                }
              />
            ),
          }
        : {
            bottomNav: (
              <BottomNav
                items={bottomNav}
                current={navCurrent}
                onNavigate={(id) => void navigate(NAV_ROUTES[id] ?? '/')}
              />
            ),
          })}
    >
      <PushAutoEnable />
      <AppBadgeSync />
      <Outlet />
      {current === 'home' ? <WeakPasswordPrompt /> : null}
      <LogoutDialog open={confirmLogout} onOpenChange={setConfirmLogout} />
    </AppShell>
  );
}
