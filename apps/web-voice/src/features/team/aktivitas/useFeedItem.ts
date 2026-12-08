import { useEffect, useState } from 'react';
import { useTftReportService } from '../report/tft-report-service';
import type { TftFeedItem } from '../report/tft-report-types';

/** One report by id: undefined while loading, null when missing or not visible. */
export function useFeedItem(id: string | undefined) {
  const service = useTftReportService();
  const [item, setItem] = useState<TftFeedItem | null | undefined>(undefined);
  useEffect(() => {
    let active = true;
    setItem(undefined);
    if (!id) {
      setItem(null);
      return;
    }
    const load = () =>
      service.getFeedItem(id).then(
        (found) => active && setItem(found),
        () => active && setItem(null),
      );
    void load();
    // An edit, deletion or assessment elsewhere refreshes the open item.
    const unsubscribe = service.subscribe(() => void load());
    return () => {
      active = false;
      unsubscribe();
    };
  }, [id, service]);
  return item;
}
