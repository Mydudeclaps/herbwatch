import { afterEach, describe, expect, it, vi } from 'vitest';

import { dailyCloses, patchLink } from './History';
import { hourlyPoints } from './Intraday';
import { analyze, dates, list, local } from './market';
import { auctionSeries, getPrices, parseSave } from './prices';

describe('Herbwatch', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('uses unique item IDs across all six categories and imports ammo alongside herbs', () => {
    expect(new Set(list.map((i) => i.id)).size).toEqual(list.length);
    expect(new Set(list.map((i) => i.category))).toEqual(
      new Set([
        'herbs',
        'enchanting',
        'leather',
        'cloth',
        'consumables',
        'ammo',
      ]),
    );
    const samples = parseSave(
      [13463, 16204, 8170, 14047, 13444, 15997, 18042]
        .map(
          (id) => '"HW1:forever.normal.alliance.us:1767225601:' + id + ':100"',
        )
        .join(','),
    );
    expect(samples).toHaveLength(7);
  });
  it('shows a consistent source across the page when AHledger is throttled', async () => {
    vi.stubGlobal('sessionStorage', { getItem: () => null, setItem: vi.fn() });
    const fetch = vi.fn(async (url: string) => {
      if (url.includes('api.ahledger.com')) {
        if (url.includes('/15997?')) return new Response(null, { status: 429 });
        return Response.json({
          market: 'forever.normal.alliance.us',
          item: { id: 18042 },
          series: [{ t: '2026-01-01T12:00:00Z', min: 9 }],
        });
      }
      const id = url.includes('/15997?') ? 15997 : 18042;
      return Response.json({
        house: { key: 'us-2-111' },
        item: { id },
        series: { t: [1767225601000], ask: [21] },
      });
    });
    vi.stubGlobal('fetch', fetch);
    const data = await getPrices(
      'community',
      'forever.normal.alliance.us',
      ['15997', '18042'],
      new AbortController().signal,
    );
    expect(data.auctionFallback).toBe(true);
    expect(data.items['15997']?.[0]?.min).toBe(21);
    expect(data.items['18042']?.[0]?.min).toBe(21);
  });
  it('reads only supported numeric herb records and keeps feeds distinct', () => {
    const time = Math.floor(Date.now() / 1000) - 10;
    const row = 'HW1:forever.normal.alliance.us:' + time + ':13463:1200';
    const samples = parseSave(
      [
        row,
        row,
        row.replace('HW1', 'TS1'),
        row.replace('13463', '999'),
        row.replace('us', 'xx'),
        row.replace(':1200', ':0'),
        '<script>',
        'private data',
      ]
        .map((v) => '"' + v + '"')
        .join(','),
    );
    expect(samples.map((r) => r.source)).toEqual(['guild', 'tsm']);
    expect(samples[0]).toEqual({
      id: '13463',
      market: 'forever.normal.alliance.us',
      source: 'guild',
      t: time * 1000,
      min: 1200,
    });
  });
  it('only sends allowlisted market and item IDs to the public price service', async () => {
    const fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        item: { id: 13463 },
        market: 'forever.normal.alliance.us',
        series: [{ t: '2026-12-21T12:00:00Z', min: 450 }],
      }),
    });
    vi.stubGlobal('fetch', fetch);
    const signal = new AbortController().signal;
    await expect(
      getPrices('community', 'example.com', ['13463'], signal),
    ).rejects.toThrow();
    await expect(
      getPrices('community', 'forever.normal.alliance.us', ['999'], signal),
    ).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
    const result = await getPrices(
      'community',
      'forever.normal.alliance.us',
      ['13463'],
      signal,
    );
    expect(result.items['13463']).toHaveLength(1);
    expect(fetch).toHaveBeenCalledWith(
      'https://api.ahledger.com/v1/prices/forever.normal.alliance.us/13463?range=7d',
      expect.objectContaining({
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
      }),
    );
  });
  it('links a dated update to the corresponding Blizzard staff reply', () => {
    expect(
      patchLink({
        topic: 2403040,
        post: 29,
        kind: 'Hotfix',
        day: '2026-12-18',
      }),
    ).toBe('https://us.forums.blizzard.com/en/wow/t/-/2403040/29');
  });
  it('keeps the latest observation in each hour and shows gaps within rolling windows', () => {
    const now = Date.parse('2026-12-20T12:30:00Z');
    const h = 3600000;
    const quotes = [
      { t: now - h, min: 10 },
      { t: now - 24 * h, min: 15 },
      { t: now - 24 * h - 1, min: 17 },
      { t: now + 1, min: 3 },
      { t: '2026-12-20T11:12:00Z', min: 19 },
      { t: now, min: 20 },
      { t: now - 48 * h, min: 5 },
      { t: now - 48 * h - 1, min: 12 },
      { day: '2026-12-20', min: 1 },
    ];
    const points = hourlyPoints(quotes, 24, now);
    expect(points.map((p) => p.min)).toEqual([15, 10, 20]);
    expect(points.map((p) => p.gap)).toEqual([true, true, false]);
    expect(points[0]?.x).toBe(0);
    expect(points.at(-1)?.x).toBe(100);
    expect(hourlyPoints(quotes, 48, now).map((p) => p.min)).toEqual([
      5, 15, 10, 20,
    ]);
  });
  it('keeps repeated Eastern clock hours separate when daylight saving ends', () => {
    const dates = ['2026-11-01T05:15:00Z', '2026-11-01T06:15:00Z'];
    expect(local(dates[0]!)).toBe(local(dates[1]!));
    const points = hourlyPoints(
      dates.map((t, i) => ({ t, min: i + 1 })),
      24,
      Date.parse(dates[1]!),
    );
    expect(points.map((p) => p.min)).toEqual([1, 2]);
    expect(points[1]?.gap).toBe(false);
  });
  it('preserves missing hourly asks and rejects invalid values', () => {
    const now = Date.now();
    expect(
      auctionSeries(
        [now - 1000, now - 500, now, now + 600000],
        [3, null, 0, 100],
      ),
    ).toEqual([{ t: now - 1000, min: 3 }]);
    expect(hourlyPoints([], 48, now)).toEqual([]);
  });
  it('groups closes by UTC date and preserves missing days', () => {
    expect(
      dailyCloses([
        { t: '2026-12-20T00:00:00Z', min: 1 },
        { t: '2026-12-20T22:30:00Z', min: 2 },
        { t: '2026-12-22T02:30:00Z', min: 3 },
      ]),
    ).toEqual({ '2026-12-20': 2, '2026-12-22': 3 });
  });
  it('keeps private data out of unpaired browsers and stale buyouts out of TSM stats', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce({ status: 401 })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          items: { 13463: [{ t: 1, min: 150 }] },
          stats: { 13463: { realm: { updatedAt: 2 } } },
          errors: [],
        }),
      });
    vi.stubGlobal('fetch', fetch);
    const signal = new AbortController().signal;
    expect(
      (await getPrices('sync', 'forever.normal.alliance.us', ['13463'], signal))
        .errors[0],
    ).toMatch(/Pair/);
    const data = await getPrices(
      'publicTsm',
      'forever.normal.alliance.us',
      ['13463'],
      signal,
    );
    expect(data.stats?.['13463']?.realm?.minBuyout).toBeUndefined();
    expect(fetch.mock.calls.map((c) => c[0].split('source=')[1])).toEqual([
      'HW1',
      'tsm',
    ]);
  });
  it('keeps missing days blank and does not invent a reset spike', () => {
    const r = analyze(
      list[0]!,
      [{ t: '2026-12-22T03:00:00Z', min: 1200 }],
      dates('2026-12-26'),
      'mid',
    );
    expect(local('2026-12-22T03:00:00Z')).toBe('2026-12-21 22:00');
    expect(r.cells[1]?.price).toBe(1200);
    expect(r.cells[2]?.price).toBe(0);
    expect(r.reset).toBeNull();
  });
});
