import {
  houses,
  list,
  markets,
  type Packet,
  type Quote,
  type Source,
} from './market';

type Sample = {
  source: 'guild' | 'tsm';
  market: string;
  id: string;
  t: number;
  min: number;
};

const itemIds = new Set(list.map((h) => h.id));

export function parseSave(text: string) {
  // Only match the addon's literal records. No Lua execution or account metadata.
  const records = new Map<string, Sample>();
  const pattern =
    /"(HW1|TS1):(forever\.(?:normal|pvp)\.(?:alliance|horde)\.us):(\d{10}):(\d{1,8}):(\d{1,12})"/g;
  const now = Date.now();
  for (const match of text.matchAll(pattern)) {
    const [, kind, market, stamp, id, price] = match;
    const t = Number(stamp) * 1000;
    if (
      !id ||
      !market ||
      !itemIds.has(id) ||
      Number(price) < 1 ||
      t > now + 300000 ||
      t < Date.UTC(2026, 0)
    )
      continue;
    records.set(match[0], {
      source: kind === 'HW1' ? 'guild' : 'tsm',
      market,
      id,
      t,
      min: Number(price),
    });
  }
  return [...records.values()];
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('herbwatch', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('quotes', {
        keyPath: ['source', 'market', 'id', 't', 'min'],
      });
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

export async function importSave(text: string) {
  const rows = parseSave(text);
  const db = await openDatabase();
  try {
    const added = await new Promise<number>((resolve, reject) => {
      const tx = db.transaction('quotes', 'readwrite');
      const store = tx.objectStore('quotes');
      const before = store.count();
      for (const row of rows) store.put(row);
      const after = store.count();
      tx.oncomplete = () => resolve(after.result - before.result);
      tx.onabort = () => reject(tx.error);
    });
    return {
      added,
      found: rows.length,
      markets: [...new Set(rows.map((r) => r.market))],
      sources: [...new Set(rows.map((r) => r.source))],
    };
  } finally {
    db.close();
  }
}

async function readQuotes(source: Source, market: string, ids: string[]) {
  const db = await openDatabase();
  try {
    const store = db.transaction('quotes').objectStore('quotes');
    return await Promise.all(
      ids.map(
        (id) =>
          new Promise<Quote[]>((resolve, reject) => {
            const prefix = [source, market, id];
            const req = store.getAll(
              IDBKeyRange.bound(prefix, [...prefix, []]),
            );
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
          }),
      ),
    );
  } finally {
    db.close();
  }
}

// Honor AHledger's cooldown across category pages. Never mix two feeds in a row.
function coolingDown() {
  try {
    return Number(sessionStorage.getItem('hw_retry')) > Date.now();
  } catch {
    return false;
  }
}
export function auctionSeries(times: unknown, asks: unknown): Quote[] {
  if (!Array.isArray(times) || !Array.isArray(asks))
    throw Error('Hourly history unavailable');
  const points: Quote[] = [];
  for (const [i, t] of times.entries()) {
    const min = asks[i];
    if (
      Number.isSafeInteger(t) &&
      t > 0 &&
      t <= Date.now() + 300000 &&
      Number.isSafeInteger(min) &&
      min > 0
    )
      points.push({ t, min });
  }
  return points;
}
async function auctionPrices(
  market: string,
  ids: string[],
  signal: AbortSignal,
): Promise<Packet> {
  const items: Packet['items'] = {};
  const key = houses[market];
  // Bound concurrent item requests when someone changes pages quickly.
  const queue = [...ids];
  async function worker() {
    while (queue.length && !signal.aborted) {
      const id = queue.shift()!;
      try {
        const res = await fetch(
          'https://auctionhouse.tk.gg/api/m/' +
            key +
            '/item/' +
            id +
            '?hours=168',
          {
            credentials: 'omit',
            redirect: 'error',
            referrerPolicy: 'no-referrer',
            signal: AbortSignal.any([signal, AbortSignal.timeout(9000)]),
          },
        );
        if (!res.ok) throw Error();
        const { house, item, series } = await res.json();
        if (house.key !== key || String(item.id) !== id) throw Error();
        items[id] = auctionSeries(series.t, series.ask);
      } catch {
        items[id] = null;
      }
    }
  }
  await Promise.all([worker(), worker()]);
  return {
    items,
    errors: Object.values(items).includes(null)
      ? [
          'Some Auction House prices are unavailable. Choose another source or retry.',
        ]
      : [],
  };
}
export async function getPrices(
  source: Source,
  market: string,
  ids: string[],
  signal: AbortSignal,
): Promise<Packet> {
  if (
    !Object.hasOwn(markets, market) ||
    ids.length > 8 ||
    ids.some((id) => !itemIds.has(id))
  )
    throw Error('Invalid market selection');
  const items: Packet['items'] = {};
  if (source === 'publicTsm' || source === 'sync' || source === 'syncTsm') {
    const query = new URLSearchParams({
      market,
      ids: ids.join(','),
      source:
        source === 'publicTsm' ? 'tsm' : source === 'sync' ? 'HW1' : 'TS1',
    });
    const response = await fetch('/api/herbwatch?' + query, {
      signal,
      cache: 'no-store',
      redirect: 'error',
    });
    if (response.status === 401)
      return {
        items,
        errors: ['Pair this browser under Guild scans to view synced prices.'],
      };
    if (!response.ok) throw Error('Feed unavailable');
    const packet: Packet = await response.json();
    for (const [id, row] of Object.entries(packet.stats ?? {})) {
      const last = packet.items[id]?.at(-1);
      if (row.realm && last && last.t === row.realm.updatedAt)
        row.realm.minBuyout = last.min;
    }
    return packet;
  }
  if (source === 'auction') return auctionPrices(market, ids, signal);
  if (source !== 'community') {
    const data = await readQuotes(source, market, ids);
    ids.forEach((id, index) => {
      items[id] = data[index] ?? [];
    });
    return { items, errors: [] };
  }
  if (coolingDown())
    return {
      ...(await auctionPrices(market, ids, signal)),
      auctionFallback: true,
    };
  // Public seven-day series only. Let the browser honor AHledger's HTTP cache headers.
  await Promise.all(
    ids.map(async (id) => {
      try {
        const response = await fetch(
          'https://api.ahledger.com/v1/prices/' +
            market +
            '/' +
            id +
            '?range=7d',
          {
            credentials: 'omit',
            referrerPolicy: 'no-referrer',
            redirect: 'error',
            signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
          },
        );
        if (response.status === 429) {
          const seconds = Number(response.headers?.get('Retry-After')) || 60;
          try {
            sessionStorage.setItem(
              'hw_retry',
              String(Date.now() + Math.max(60, seconds) * 1000),
            );
          } catch {
            /* Storage may be disabled. */
          }
        }
        if (!response.ok) throw Error('Prices unavailable');
        const {
          market: returned,
          item,
          series,
          latest,
        } = await response.json();
        if (
          returned !== market ||
          String(item.id) !== id ||
          !Array.isArray(series)
        )
          throw Error('Unexpected item');
        const quotes: Quote[] = [];
        for (const p of series) {
          if (
            Number.isSafeInteger(p.min) &&
            p.min > 0 &&
            Number.isFinite(Date.parse(p.t))
          )
            quotes.push({ t: p.t, min: p.min });
        }
        if (
          Number.isSafeInteger(latest?.minBuyout) &&
          latest.minBuyout > 0 &&
          Number.isFinite(Date.parse(latest.observedAt))
        ) {
          quotes.push({
            t: latest.observedAt,
            min: latest.minBuyout,
            latest: true,
          });
        }
        items[id] = quotes;
      } catch {
        items[id] = null;
      }
    }),
  );
  if (!signal.aborted && Object.values(items).includes(null)) {
    const fallback = await auctionPrices(market, ids, signal);
    if (
      Object.values(fallback.items).filter(Boolean).length >=
      Object.values(items).filter(Boolean).length
    )
      return { ...fallback, auctionFallback: true };
    return {
      items,
      errors: [
        'Some AHledger prices are unavailable. Choose another source or retry.',
      ],
    };
  }
  return { items, errors: [] };
}
