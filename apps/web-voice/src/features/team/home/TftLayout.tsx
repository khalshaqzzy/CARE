import { Button, Dialog } from '@care/ui';
import {
  ArrowLeft,
  Bell,
  CalendarDays,
  ChevronLeft,
  ChartNoAxesColumnIncreasing,
  House,
  Plus,
  Trophy,
  type LucideIcon,
} from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { TftLogo } from '../TftLogo';
import { desktopQuery, useMediaQuery } from '../../../lib/use-media-query';
import { useTftReportDraft } from '../report/TftReportDraft';
import type { TftReportingPermissions } from '../report/tft-authorization';
import { useTftReportService } from '../report/tft-report-service';
import {
  TFT_PATHS,
  adminRoute,
  backLinkLabel,
  backTarget,
  formKey,
  headerTitle,
  inActivities,
  inMonitoring,
} from '../tft-routes';
import { useTftUnread } from '../notifications/useTftNotifications';
import { TftRestrictedDialog } from './TftRestrictedDialog';
import type { TftActivityId } from './tft-activities';
import { TFT_NAV_ITEMS, type TftIntent, type TftNavItem } from './tft-intents';
import './tft-home.css';
import './tft-desktop.css';

type GoOptions = { state?: unknown; replace?: boolean };
type BackOverride = { path: string; to: string } | null;
type TftNavigation = {
  dispatch: (intent: TftIntent) => void;
  /** Navigates, first asking to discard an unsent report when it would leave it. */
  go: (to: string, options?: GoOptions) => void;
  /** Lets a page whose parent depends on loaded data set the back arrow. */
  setBack: (override: BackOverride) => void;
  back: BackOverride;
};

const NavigationContext = createContext<TftNavigation>({
  dispatch: () => undefined,
  go: () => undefined,
  setBack: () => undefined,
  back: null,
});

/** Sends a TFT intent to the layout, which decides where it leads. */
export function useTftIntent() {
  return useContext(NavigationContext).dispatch;
}

type TftPermissionsApi = {
  /** Null while loading. */
  permissions: TftReportingPermissions | null;
  /** Shows the access popup for an activity the user may not report. */
  restrict: (activityId: TftActivityId) => void;
};

const PermissionsContext = createContext<TftPermissionsApi>({
  permissions: null,
  restrict: () => undefined,
});

/** Reporting permissions for guards on the report routes and submit. */
export function useTftPermissions() {
  return useContext(PermissionsContext);
}

/** TFT navigation that protects an unsent report. */
export function useTftGo() {
  return useContext(NavigationContext).go;
}

/** Points the header's back arrow at `to` while the current page shows. */
export function useTftBack(to: string | null) {
  const { setBack } = useContext(NavigationContext);
  const { pathname } = useLocation();
  useEffect(() => {
    if (to === null) return;
    setBack({ path: pathname, to });
    return () => setBack(null);
  }, [pathname, setBack, to]);
}

const NAV_ICONS: Record<TftNavItem['id'], LucideIcon> = {
  home: House,
  activities: CalendarDays,
  report: Plus,
  monitoring: ChartNoAxesColumnIncreasing,
  leaderboard: Trophy,
};

/** The official TFT logo; the title beside it names the page. */
function TftMark() {
  return <TftLogo className="tft-v2-mark" size={28} />;
}

/** Where "back" leads from the current page, and a function that goes there. */
function useBackTarget() {
  const location = useLocation();
  const { go, back } = useContext(NavigationContext);
  const state = location.state as { from?: string; feedSearch?: string } | null;
  const override = back && back.path === location.pathname ? back.to : null;
  const parent = backTarget(location.pathname, state?.from);
  // Back to the feed keeps the month and filter it was opened from.
  const target =
    override ??
    (parent === TFT_PATHS.activities && state?.feedSearch ? parent + state.feedSearch : parent);
  const goBack = () =>
    go(target, override || target === TFT_PATHS.select ? undefined : { state: location.state });
  return { target, goBack };
}

function TftHeader({ desktop }: { desktop: boolean }) {
  const location = useLocation();
  const { dispatch } = useContext(NavigationContext);
  const { target, goBack } = useBackTarget();
  const title = headerTitle(location.pathname);
  const unread = useTftUnread();
  // Desktop always shows the TFT mark; a page title moves into the page (TftPageTitle).
  const Brand = desktop && title ? 'p' : 'h1';
  return (
    <header className="tft-v2-header">
      <button
        type="button"
        className="tft-v2-header__icon"
        aria-label={target === '/' ? 'Kembali ke CARE' : 'Kembali'}
        onClick={goBack}
      >
        <ArrowLeft size={26} strokeWidth={2.25} aria-hidden="true" />
      </button>
      {title && !desktop ? (
        <h1 className="tft-v2-header__title tft-v2-header__title--page">{title}</h1>
      ) : (
        <Brand className="tft-v2-header__title">
          <TftMark />
          <span>Time for Team</span>
        </Brand>
      )}
      {/* Opens the CARE notification center on its Time for Team tab. */}
      <button
        type="button"
        className="tft-v2-header__icon tft-v2-bell"
        aria-label={unread ? `Notifikasi, ${unread} belum dibaca` : 'Notifikasi'}
        onClick={() => dispatch({ kind: 'notifications' })}
      >
        <Bell size={26} strokeWidth={2} aria-hidden="true" />
        {unread ? <span className="tft-v2-bell__dot" aria-hidden="true" /> : null}
      </button>
    </header>
  );
}

/** Which navigation item the current page belongs to. */
function useCurrentNav() {
  const { pathname } = useLocation();
  const onHome = pathname.replace(/\/$/, '') === TFT_PATHS.home;
  const inReport = pathname.startsWith(`${TFT_PATHS.select}`);
  const inBoard = pathname.replace(/\/$/, '') === TFT_PATHS.leaderboard;
  const inAdmin = adminRoute(pathname) !== null;
  return {
    onHome,
    isCurrent: (id: TftNavItem['id']) =>
      (id === 'home' && (onHome || inAdmin)) ||
      (id === 'report' && inReport) ||
      (id === 'activities' && inActivities(pathname)) ||
      (id === 'monitoring' && inMonitoring(pathname)) ||
      (id === 'leaderboard' && inBoard),
  };
}

/**
 * Desktop: TFT's horizontal navigation under the header (Option A), with the
 * report action on the right. The CARE sidebar stays beside the column.
 */
function TftTopNav() {
  const { dispatch, go } = useContext(NavigationContext);
  const { onHome, isCurrent } = useCurrentNav();
  return (
    <nav className="tft-v2-tabs" aria-label="Navigasi Time for Team">
      <ul className="tft-v2-tabs__list">
        {TFT_NAV_ITEMS.filter((item) => item.id !== 'report').map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className="tft-v2-tabs__item"
              aria-current={isCurrent(item.id) ? 'page' : undefined}
              onClick={() => {
                if (item.intent) dispatch(item.intent);
                else if (onHome) window.scrollTo({ top: 0 });
                else go(TFT_PATHS.home);
              }}
            >
              {item.label}
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="tft-v2-tabs__report"
        aria-current={isCurrent('report') ? 'page' : undefined}
        onClick={() => dispatch({ kind: 'report' })}
      >
        <Plus size={18} strokeWidth={2.75} aria-hidden="true" />
        Lapor Kegiatan
      </button>
    </nav>
  );
}

/** Desktop: a text link back, then the page title (Detail Aktivitas V0.2). */
function TftPageTitle() {
  const { pathname } = useLocation();
  const { target, goBack } = useBackTarget();
  const title = headerTitle(pathname);
  if (!title) return null;
  return (
    <div className="tft-v2-pagetitle">
      <button type="button" className="tft-v2-pagetitle__back" onClick={goBack}>
        <ChevronLeft size={16} aria-hidden="true" />
        {backLinkLabel(target)}
      </button>
      <h1 className="tft-v2-pagetitle__title">{title}</h1>
    </div>
  );
}

function TftBottomNav() {
  const { dispatch, go } = useContext(NavigationContext);
  const { onHome, isCurrent } = useCurrentNav();
  return (
    <nav className="tft-v2-nav" aria-label="Navigasi Time for Team">
      {TFT_NAV_ITEMS.map((item) => {
        const Icon = NAV_ICONS[item.id];
        const current = isCurrent(item.id);
        return (
          <button
            type="button"
            key={item.id}
            className={item.iconOnly ? 'tft-v2-nav__item tft-v2-nav__action' : 'tft-v2-nav__item'}
            aria-current={current ? 'page' : undefined}
            aria-label={item.iconOnly ? item.label : undefined}
            onClick={() => {
              if (item.intent) dispatch(item.intent);
              else if (onHome) window.scrollTo({ top: 0 });
              else go(TFT_PATHS.home);
            }}
          >
            <span className="tft-v2-nav__icon" aria-hidden="true">
              <Icon size={item.iconOnly ? 34 : 26} strokeWidth={item.iconOnly ? 2.75 : 2} />
            </span>
            {item.iconOnly ? null : <span className="tft-v2-nav__label">{item.label}</span>}
          </button>
        );
      })}
    </nav>
  );
}

/**
 * TFT's contextual shell: its own header and five-item bottom navigation.
 * On mobile the CARE chrome steps aside for TFT routes. On desktop (CARE's
 * 1280 px breakpoint) TFT sits inside the CARE shell next to the existing
 * sidebar, with horizontal TFT navigation instead of the bottom bar.
 */
export function TftLayout({ children }: { children: ReactNode }) {
  const isDesktop = useMediaQuery(desktopQuery);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const draft = useTftReportDraft();
  const [pendingLeave, setPendingLeave] = useState<{ to: string; options?: GoOptions } | null>(
    null,
  );

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pathname]);

  // A draft only lives on its own form (both steps of a report or a
  // correction). Router navigations run as transitions, so the draft is
  // cleared after the new route shows, never before. A sent form deletes its
  // server draft; leaving any other way keeps it for next time (BL-13).
  const { key: openKey, reset, discard } = draft;
  const discardOnLeave = useRef(false);
  useEffect(() => {
    if (!openKey || formKey(pathname) === openKey) return;
    if (pathname === TFT_PATHS.success || discardOnLeave.current) discard();
    else reset();
    discardOnLeave.current = false;
  }, [openKey, pathname, reset, discard]);

  const go = useCallback(
    (to: string, options?: GoOptions) => {
      const current = formKey(pathname);
      const leavesForm =
        current !== null && formKey(to.split('?')[0]!) !== current && to !== TFT_PATHS.success;
      if (leavesForm && draft.dirty) {
        setPendingLeave({ to, ...(options ? { options } : {}) });
        return;
      }
      void navigate(to, options);
    },
    [draft.dirty, navigate, pathname],
  );

  const service = useTftReportService();
  const [permissions, setPermissions] = useState<TftReportingPermissions | null>(null);
  const [restricted, setRestricted] = useState<{
    activityId: TftActivityId | null;
    open: boolean;
  }>({ activityId: null, open: false });
  useEffect(() => {
    let active = true;
    void service.getReportingPermissions().then((found) => active && setPermissions(found));
    return () => {
      active = false;
    };
  }, [service]);
  const restrict = useCallback(
    (activityId: TftActivityId) => setRestricted({ activityId, open: true }),
    [],
  );
  const permissionsApi = useMemo(() => ({ permissions, restrict }), [permissions, restrict]);

  const dispatch = useCallback(
    (intent: TftIntent) => {
      if (intent.kind === 'report') {
        // Cards on Home and on the `+` selection both arrive here; the report
        // routes check again for direct links, and the server on submit.
        if (intent.activity && permissions && !permissions[intent.activity].allowed) {
          restrict(intent.activity);
          return;
        }
        if (intent.activity)
          go(TFT_PATHS.details(intent.activity), { state: { from: intent.from ?? 'home' } });
        else go(TFT_PATHS.select);
        return;
      }
      if (intent.kind === 'activities') {
        // After a report, the feed replaces the one-time success screen.
        go(
          TFT_PATHS.activities,
          intent.highlight ? { replace: true, state: { highlight: intent.highlight } } : {},
        );
        return;
      }
      if (intent.kind === 'monitoring' || intent.kind === 'leaderboard') {
        go(intent.kind === 'monitoring' ? TFT_PATHS.monitoring : TFT_PATHS.leaderboard);
        return;
      }
      if (intent.kind === 'activity') {
        go(TFT_PATHS.activity(intent.reportId), {
          state: { from: intent.from ?? 'feed', feedSearch: intent.feedSearch ?? '' },
        });
        return;
      }
      go(TFT_PATHS.notifications);
    },
    [go, permissions, restrict],
  );

  const [back, setBack] = useState<BackOverride>(null);
  const leaveCopy = openKey?.startsWith('edit:')
    ? {
        title: 'Batalkan perubahan?',
        text: 'Perubahan yang belum disimpan akan hilang.',
        confirm: 'Batalkan perubahan',
      }
    : openKey?.startsWith('exception:')
      ? {
          title: 'Batalkan keterangan?',
          text: 'Keterangan yang belum dikirim akan dihapus.',
          confirm: 'Batalkan keterangan',
        }
      : {
          title: 'Batalkan laporan?',
          text: 'Isian dan foto yang belum dikirim akan dihapus.',
          confirm: 'Batalkan laporan',
        };
  const navigation = useMemo(() => ({ dispatch, go, setBack, back }), [dispatch, go, back]);

  return (
    <PermissionsContext.Provider value={permissionsApi}>
      <NavigationContext.Provider value={navigation}>
        <div className="tft-v2" data-desktop={isDesktop || undefined}>
          <TftHeader desktop={isDesktop} />
          {/* On desktop the CARE shell already provides the <main> landmark. */}
          {isDesktop ? (
            <>
              <TftTopNav />
              <div className="tft-v2__main">
                <TftPageTitle />
                {children}
              </div>
            </>
          ) : (
            <>
              <main className="tft-v2__main">{children}</main>
              <TftBottomNav />
            </>
          )}
        </div>
        <TftRestrictedDialog
          activityId={restricted.activityId}
          permissions={permissions}
          open={restricted.open}
          onOpenChange={(open) => setRestricted((current) => ({ ...current, open }))}
        />
        <Dialog
          open={pendingLeave !== null}
          onOpenChange={(open) => {
            if (!open) setPendingLeave(null);
          }}
          title={leaveCopy.title}
          description={leaveCopy.text}
          size="sm"
        >
          <div className="dialog-actions">
            <Button variant="ghost" onClick={() => setPendingLeave(null)}>
              Lanjutkan mengisi
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                const target = pendingLeave;
                setPendingLeave(null);
                // "Batalkan": the person chose to throw the draft away.
                discardOnLeave.current = true;
                if (target) void navigate(target.to, target.options);
              }}
            >
              {leaveCopy.confirm}
            </Button>
          </div>
        </Dialog>
      </NavigationContext.Provider>
    </PermissionsContext.Provider>
  );
}
