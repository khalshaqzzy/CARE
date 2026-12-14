import { afterEach, describe, expect, it, vi } from 'vitest';
import { TftReportForbiddenError } from './report/tft-authorization';
import { TftAccessError, TftObligationTakenError } from './report/tft-records';
import { createTftApiService } from './tft-api-service';

type Call = { url: string; init: RequestInit };

function stubFetch(respond: (call: Call) => { status?: number; body?: unknown }) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit = {}) => {
      if (url === '/api/v1/auth/csrf') return Response.json({ token: 'csrf-1' });
      const call = { url, init };
      calls.push(call);
      const { status = 200, body = {} } = respond(call);
      return Response.json(body, { status });
    }),
  );
  return calls;
}

const unit = { id: 'u1', name: 'GA', level: 'Department' as const, divisionId: 'div-pad' };

describe('TFT API service', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('sends a report as multipart with CSRF and an idempotency key', async () => {
    const calls = stubFetch(() => ({ status: 201, body: { id: 'r1', status: 'COMPLETED' } }));
    const service = createTftApiService();
    const changed = vi.fn();
    service.subscribe(changed);
    const receipt = await service.submit({
      activityId: 'manager-lunch',
      unit,
      date: '2026-12-02',
      shift: null,
      location: { areaId: 'krw12', areaName: 'K', placeId: 'p1', placeName: 'Kantin' },
      topics: [],
      summary: 'Ringkas',
      showSummaryInFeed: true,
      photos: [new File(['x'], 'a.png', { type: 'image/png' })],
    });
    expect(receipt.id).toBe('r1');
    const [call] = calls;
    expect(call?.url).toBe('/api/v1/tft/reports');
    const headers = call?.init.headers as Record<string, string>;
    expect(headers['X-CSRF-Token']).toBe('csrf-1');
    expect(headers['Idempotency-Key']).toBeTruthy();
    const form = call?.init.body as FormData;
    expect(JSON.parse(form.get('data') as string)).toMatchObject({
      unitId: 'u1',
      location: { areaId: 'krw12', placeId: 'p1' },
    });
    expect(form.getAll('photos')).toHaveLength(1);
    expect(changed).toHaveBeenCalled();
  });

  it('maps server refusals to the errors the screens handle', async () => {
    const codes = [
      'TFT_REPORT_FORBIDDEN',
      'TFT_ACCESS_DENIED',
      'TFT_OBLIGATION_TAKEN',
      'TFT_REPORTING_NOT_STARTED',
    ];
    let index = 0;
    stubFetch(() => ({
      status: 403,
      body: { code: codes[index++], message: 'Ditolak', meta: { activityId: 'casual-talk' } },
    }));
    const service = createTftApiService();
    const input = { activityId: 'casual-talk' as const, unit, date: '2026-12-03', reason: 'x' };
    await expect(service.submitException(input)).rejects.toBeInstanceOf(TftReportForbiddenError);
    await expect(service.deleteRecord('r1')).rejects.toBeInstanceOf(TftAccessError);
    await expect(service.submitException(input)).rejects.toBeInstanceOf(TftObligationTakenError);
    // Before the effective start date the same popup opens, worded for it.
    await expect(service.submitException(input)).rejects.toBeInstanceOf(TftReportForbiddenError);
  });

  it('reads a missing record as null and passes monitoring filters as query', async () => {
    const calls = stubFetch(({ url }) =>
      url.startsWith('/api/v1/tft/feed/') ? { status: 404, body: { code: 'NOT_FOUND' } } : {},
    );
    const service = createTftApiService();
    expect(await service.getFeedItem('gone')).toBeNull();
    await service.getMonitoring({
      period: { kind: 'month', month: '2026-11' },
      unitId: 'div-pad',
      activities: ['casual-talk', 'jumat-bersih'],
    });
    expect(calls.at(-1)?.url).toBe(
      '/api/v1/tft/monitoring?period=month&month=2026-11&unitId=div-pad&activities=casual-talk%2Cjumat-bersih',
    );
  });

  it('leaves TFT Administration to CARE Admin', async () => {
    stubFetch(() => ({}));
    await expect(createTftApiService().listRecords()).rejects.toBeInstanceOf(TftAccessError);
  });
});
