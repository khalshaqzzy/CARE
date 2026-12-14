import { careQueryKey, useAuth } from '@care/frontend-core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { TFT_LIVE_DATA } from './tft-data-mode';

/**
 * Whether employees may use Time for Team, decided at runtime by CARE Admin
 * (Time for Team > Peluncuran) and enforced by the API (INT-04). Kept small:
 * the Home card imports it into the main bundle.
 */
export type TftAccess = {
  open: boolean;
  startDate: string | null;
  /** Open and the start date has arrived; before it TFT is browse-only. */
  reportingActive: boolean;
};

const CLOSED: TftAccess = { open: false, startDate: null, reportingActive: false };

/** Development sample data opens only with `VITE_TFT_PREVIEW=true`. */
const PREVIEW = import.meta.env.DEV && import.meta.env.VITE_TFT_PREVIEW === 'true';
const SAMPLE: TftAccess = { open: PREVIEW, startDate: null, reportingActive: PREVIEW };

/** Closed when the API is unreachable or answers anything but the access state. */
export async function fetchTftAccess(): Promise<TftAccess> {
  if (!TFT_LIVE_DATA) return SAMPLE;
  try {
    const response = await fetch('/api/v1/tft/access', {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return CLOSED;
    const body = (await response.json()) as Partial<TftAccess>;
    return {
      open: body.open === true,
      startDate: body.startDate ?? null,
      reportingActive: body.reportingActive === true,
    };
  } catch {
    return CLOSED;
  }
}

const key = (sessionId: string) => careQueryKey(sessionId, 'tft', 'access');

/** Cached access state; `undefined` while the first answer is loading. */
export function useTftAccess() {
  const { session } = useAuth();
  const q = useQuery({
    queryKey: key(session?.sessionId ?? 'anon'),
    queryFn: fetchTftAccess,
    enabled: !!session,
    staleTime: 60_000,
    retry: false,
  });
  return q.data;
}

/** Asks the API again (e.g. on tapping the Home card) so a launch shows at once. */
export function useCheckTftAccess() {
  const { session } = useAuth();
  const qc = useQueryClient();
  return useCallback(
    () =>
      qc.fetchQuery({
        queryKey: key(session?.sessionId ?? 'anon'),
        queryFn: fetchTftAccess,
        staleTime: 0,
      }),
    [qc, session?.sessionId],
  );
}
