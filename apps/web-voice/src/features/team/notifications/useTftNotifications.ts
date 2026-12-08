import { useEffect, useState } from 'react';
import { useTftReportService } from '../report/tft-report-service';
import type { TftNotification } from '../report/tft-report-types';

/**
 * The current person's TFT notifications, refreshed whenever the service
 * reports a change (a report, an assessment, a read state). Null while loading.
 */
export function useTftNotifications() {
  const service = useTftReportService();
  const [items, setItems] = useState<TftNotification[] | null>(null);
  useEffect(() => {
    let active = true;
    const load = () =>
      void service.listNotifications().then(
        (found) => active && setItems(found),
        () => active && setItems([]),
      );
    load();
    const unsubscribe = service.subscribe(load);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [service]);
  return items;
}

/** How many TFT notifications are unread (0 while loading). */
export function useTftUnread() {
  const items = useTftNotifications();
  return items?.filter((item) => item.readAt === null).length ?? 0;
}
