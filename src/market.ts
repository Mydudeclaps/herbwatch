import { list } from './categories';
export { list };
export type MarketItem = (typeof list)[number];
export type Quote = {
  t?: string | number;
  day?: string;
  min: number;
  high?: number;
  latest?: boolean;
};
export type Source =
  | 'community'
  | 'auction'
  | 'guild'
  | 'tsm'
  | 'publicTsm'
  | 'sync'
  | 'syncTsm';
export type PatchNote = {
  day: string;
  topic: number;
  post: number;
  kind: 'Hotfix' | 'Patch';
};
type Metrics = {
  minBuyout?: number;
  updatedAt: number;
  marketValue: number | null;
  historical: number | null;
  recent: number | null;
  avgSalePrice: number | null;
  saleRate: number | null;
  soldPerDay: number | null;
};
export type Stats = { realm: Metrics | null; us: Metrics | null };
export type Packet = {
  items: Record<string, Quote[] | null>;
  errors: string[];
  auctionFallback?: boolean;
  last?: number | null;
  stats?: Record<string, Stats>;
  patches?: PatchNote[];
};
export const sources = {
  community: 'AHledger',
  auction: 'Auction House',
  publicTsm: 'TSM public',
  sync: 'Guild · AH',
  syncTsm: 'Guild · TSM',
  guild: 'Local · AH',
  tsm: 'Local · TSM',
};
export const houses: Record<string, string> = {
  'forever.normal.alliance.us': 'us-2-111',
  'forever.normal.horde.us': 'us-2-114',
  'forever.pvp.alliance.us': 'us-2-110',
  'forever.pvp.horde.us': 'us-2-113',
};
export const markets: Record<string, string> = {
  'forever.normal.alliance.us': 'US Normal · Alliance',
  'forever.normal.horde.us': 'US Normal · Horde',
  'forever.pvp.alliance.us': 'US PvP · Alliance',
  'forever.pvp.horde.us': 'US PvP · Horde',
};
const et = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export const local = (t: string | number) => et.format(new Date(t));
export const today = () => local(Date.now()).slice(0, 10);
export const add = (day: string, days: number) =>
  new Date(Date.parse(day) + 86400000 * days).toISOString().slice(0, 10);
export const calendar = (
  day: string,
  opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric' },
) => new Date(day).toLocaleDateString('en-US', { timeZone: 'UTC', ...opts });
export const weekday = (day: string) => calendar(day, { weekday: 'short' });
export const dates = (end: string) =>
  Array.from({ length: 7 }, (_, i) => add(end, i - 6));
export function median(nums: number[]) {
  if (!nums.length) return 0;
  const a = nums.slice().sort((a, b) => a - b);
  return Math.round(
    (a[Math.floor((a.length - 1) / 2)]! + a[Math.floor(a.length / 2)]!) / 2,
  );
}
export const pct = (n: number, b: number) => (b ? (n / b - 1) * 100 : 0);
export function percent(n: number) {
  return (n > 0 ? '+' : '') + n.toFixed(1) + '%';
}
export const mini = (v: number) =>
  !v
    ? '—'
    : v >= 10000
      ? Number((v / 1e4).toFixed(2)) + 'g'
      : v >= 100
        ? Number((v / 100).toFixed(2)) + 's'
        : v + 'c';
export function precise(n: number) {
  return (
    [
      Math.floor(n / 10000) + 'g',
      (Math.floor(n / 100) % 100) + 's',
      (n % 100) + 'c',
    ]
      .filter((s) => s[0] != '0')
      .join(' ') || 'Not measured'
  );
}
export const palette = [
  '#117862',
  '#156659',
  '#1a514e',
  '#203f45',
  '#30384b',
  '#503441',
  '#703745',
  '#903949',
  '#ac424e',
];
export function analyze(
  item: MarketItem,
  raw: Quote[],
  days: string[],
  stat: string,
) {
  const all = raw
    .filter((p) => p.min > 0)
    .map((p) => {
      const time = p.day || local(p.t!);
      return {
        ...p,
        day: time.slice(0, 10),
        hour: p.day ? null : Number(time.slice(11, 13)),
        time,
      };
    })
    .sort((a, b) => a.time.localeCompare(b.time));
  const period = all.filter((p) => days.includes(p.day));
  // Keep the current exact quote for the headline without double weighting the current hour.
  const points = period.filter(
    (p) =>
      !p.latest ||
      !period.some((q) => !q.latest && q.day === p.day && p.hour === q.hour),
  );
  const cells = days.map((day) => {
    const group = points.filter((p) => p.day === day);
    const lows = group.map((p) => p.min);
    const low = group.length ? Math.min(...lows) : 0;
    const high = group.length
      ? Math.max(...group.map((p) => p.high || p.min))
      : 0;
    const price = stat === 'high' ? high : stat === 'low' ? low : median(lows);
    return { day, price, low, high, count: group.length, level: 0, color: '' };
  });
  const valid = cells.filter((c) => c.price);
  const values = valid.map((c) => c.price);
  const mid = median(values);
  const lo = Math.min(...values),
    hi = Math.max(...values);
  for (const c of cells) {
    const delta = c.price - mid;
    c.level = delta / (delta > 0 ? hi - mid : mid - lo || 1);
    c.color = c.price ? palette[4 + Math.round(4 * c.level)]! : '#1c2432';
  }
  const latest = period.at(-1);
  const buy = valid.find((c) => c.price === lo),
    sell = valid.find((c) => c.price === hi);
  const pre = points.filter(
    (p) => weekday(p.day) === 'Mon' && p.hour !== null && p.hour >= 18,
  );
  const baseline = points.filter((p) => !pre.includes(p) && p.hour !== null);
  const reset =
    pre.length >= 2 && baseline.length >= 6
      ? pct(median(pre.map((p) => p.min)), median(baseline.map((p) => p.min)))
      : null;

  return {
    ...item,
    points,
    cells,
    mid,
    latest,
    buy,
    sell,
    reset,

    preCount: pre.length,
  };
}
export type Row = ReturnType<typeof analyze>;

// Each hour has equal weight even when several guild members scan at once.
export function blocks(r: Row) {
  const result = r.cells.map(({ day }) =>
    Array.from({ length: 8 }, (_, block) => {
      const start = block * 3;
      const values = [0, 1, 2]
        .map((d) =>
          median(
            r.points
              .filter((p) => p.day === day && p.hour === start + d)
              .map((p) => p.min),
          ),
        )
        .filter(Boolean);
      return {
        day,
        start,
        price: values.length >= 2 ? median(values) : 0,
        n: values.length,
      };
    }),
  );
  const prices = result
    .flat()
    .map((b) => b.price)
    .filter(Boolean);
  const min = Math.min(...prices),
    max = Math.max(...prices);
  return result.map((group) =>
    group.map((b) => ({
      ...b,
      color: !b.price
        ? '#192330'
        : max === min
          ? palette[4]
          : palette[Math.round((8 * (b.price - min)) / (max - min))],
    })),
  );
}
