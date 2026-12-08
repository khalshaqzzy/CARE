import {
  Badge,
  Button,
  Card,
  EmptyState,
  IconButton,
  SegmentedControl,
  Skeleton,
  Stack,
  Tabs,
} from '@care/ui';
import { ArrowLeft, Bell, CheckCheck, ClipboardCheck, Mail, MailOpen } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { formatNotificationTime } from '../../../lib/formatters';
import { TftReportServiceProvider, useTftReportService } from '../report/tft-report-service';
import type { TftNotification } from '../report/tft-report-types';
import { TFT_LIVE_DATA } from '../tft-data-mode';
import { usePreviewTftService } from '../tft-preview-service';
import { TFT_PATHS } from '../tft-routes';
import { useTftNotifications } from './useTftNotifications';
import './tft-notifications.css';

const dayKey = (value: string) => new Date(value).toDateString();

function groupByDay(items: TftNotification[]) {
  const today = dayKey(new Date().toISOString());
  return [
    { label: 'Hari ini', items: items.filter((item) => dayKey(item.createdAt) === today) },
    { label: 'Sebelumnya', items: items.filter((item) => dayKey(item.createdAt) !== today) },
  ].filter((group) => group.items.length > 0);
}

/** The Time for Team tab: Semua / Belum Dibaca, read states and navigation. */
export function TftNotificationList() {
  const service = useTftReportService();
  const items = useTftNotifications();
  const navigate = useNavigate();
  const [filter, setFilter] = useState<'semua' | 'belum'>('semua');
  const unread = items?.filter((item) => item.readAt === null).length ?? 0;
  const shown = (items ?? []).filter((item) => filter === 'semua' || item.readAt === null);

  return (
    <Stack gap="md">
      <div className="tft-notif__head">
        <div>
          <p className="tft-notif__count">
            {unread ? `${unread} belum dibaca` : 'Semua notifikasi sudah dibaca'}
          </p>
          {TFT_LIVE_DATA ? null : <Badge tone="neutral">Simulasi</Badge>}
        </div>
        {unread ? (
          <Button
            variant="ghost"
            size="sm"
            className="notification-markall"
            onClick={() => void service.markAllNotificationsRead()}
          >
            <CheckCheck size={16} /> Tandai Semua Dibaca
          </Button>
        ) : null}
      </div>
      <SegmentedControl
        label="Saring notifikasi Time for Team"
        defaultValue="semua"
        value={filter}
        onValueChange={(value) => setFilter(value === 'belum' ? 'belum' : 'semua')}
        items={[
          { value: 'semua', label: 'Semua' },
          { value: 'belum', label: unread ? `Belum Dibaca (${unread})` : 'Belum Dibaca' },
        ]}
      />
      {items === null ? (
        <Skeleton label="Memuat notifikasi" />
      ) : shown.length === 0 ? (
        <Card padding="md">
          <EmptyState
            icon={<Bell size={24} />}
            title={filter === 'belum' ? 'Tidak ada yang belum dibaca' : 'Belum ada notifikasi'}
            description="Pengingat dan hasil peninjauan Time for Team muncul di sini."
          />
        </Card>
      ) : (
        groupByDay(shown).map((group) => (
          <section key={group.label} className="notification-group">
            <h2 className="notification-group__title">{group.label}</h2>
            <Card className="notification-group__card">
              <ul className="notification-group__list" role="list">
                {group.items.map((item) => {
                  const isRead = item.readAt !== null;
                  return (
                    <li
                      key={item.id}
                      className={isRead ? 'notification-row is-read' : 'notification-row is-unread'}
                    >
                      <span className="notification-row__dot" aria-hidden="true" />
                      <span
                        className="notification-row__icon"
                        data-tone={item.category === 'pengingat' ? 'warning' : 'info'}
                        aria-hidden="true"
                      >
                        {item.category === 'pengingat' ? <Bell /> : <ClipboardCheck />}
                      </span>
                      <div className="notification-row__main">
                        <h3 className="notification-row__title">
                          {isRead ? null : <span className="tft-v2-sr-only">Belum dibaca: </span>}
                          {item.title}
                        </h3>
                        <p className="notification-row__body">{item.body}</p>
                        <div className="tft-notif__actions">
                          {item.link ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="notification-row__open"
                              onClick={() => {
                                if (!isRead) void service.setNotificationRead(item.id, true);
                                void navigate(item.link!);
                              }}
                            >
                              Buka
                            </Button>
                          ) : null}
                          <Button
                            variant="ghost"
                            size="sm"
                            className="tft-notif__toggle"
                            onClick={() => void service.setNotificationRead(item.id, !isRead)}
                          >
                            {isRead ? <Mail size={16} /> : <MailOpen size={16} />}
                            {isRead ? 'Tandai belum dibaca' : 'Tandai dibaca'}
                          </Button>
                        </div>
                      </div>
                      <time className="notification-row__time" dateTime={item.createdAt}>
                        {formatNotificationTime(item.createdAt)}
                      </time>
                    </li>
                  );
                })}
              </ul>
            </Card>
          </section>
        ))
      )}
    </Stack>
  );
}

/**
 * One notification center with two tabs (while Time for Team is open). `care`
 * is the existing CARE notification page, unchanged; `?tab=tft` opens Time for
 * Team. With live data the TFT tab reads the CARE API (server reminders and
 * review results); in development sample mode the in-memory preview service,
 * where delivery is SIMULATED.
 */
export function TftNotificationCenter({ care }: { care: ReactNode }) {
  const service = usePreviewTftService();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  // Back to the previous page; a deep link has no in-app history, so it lands
  // on Time for Team (same pattern as the Voice detail page).
  const back = () => {
    if (window.history.length > 1 && location.key !== 'default') void navigate(-1);
    else void navigate(TFT_PATHS.home);
  };
  const tab = params.get('tab') === 'tft' ? 'tft' : 'care';
  return (
    <TftReportServiceProvider value={service}>
      <div className="tft-notif">
        <Tabs
          label="Sumber notifikasi"
          defaultValue="care"
          value={tab}
          onValueChange={(value) =>
            setParams(value === 'tft' ? { tab: 'tft' } : {}, { replace: true })
          }
          items={[
            { value: 'care', label: 'CARE', content: care },
            {
              value: 'tft',
              label: 'Time for Team',
              content: (
                <Stack gap="lg">
                  <IconButton
                    variant="ghost"
                    className="tft-notif__back"
                    aria-label="Kembali"
                    onClick={back}
                  >
                    <ArrowLeft size={20} aria-hidden="true" />
                  </IconButton>
                  <header className="page-intro page-intro--monitoring">
                    <div>
                      <p className="care-eyebrow">Notifikasi</p>
                      <h1>Time for Team</h1>
                    </div>
                  </header>
                  <TftNotificationList />
                </Stack>
              ),
            },
          ]}
        />
      </div>
    </TftReportServiceProvider>
  );
}
