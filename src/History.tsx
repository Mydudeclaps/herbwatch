import { useEffect, useState } from 'react';

import { ArrowUpRight, Flag } from 'lucide-react';

import Intraday, { type Hours } from './Intraday';
import {
  houses,
  local,
  add,
  calendar,
  mini,
  precise,
  percent,
  pct,
  weekday,
  sources,
  type MarketItem,
  type Quote,
  type Packet,
  type PatchNote,
  type Source,
  type Stats,
} from './market';
import { auctionSeries } from './prices';

type Closes = Record<string, number>;
const utc = (stamp: number | string) =>
  new Date(stamp).toISOString().slice(0, 10);
export function dailyCloses(points: Quote[]) {
  const result: Closes = {};
  for (const point of points)
    if (point.t && point.min > 0) result[utc(point.t)] = point.min;
  return result;
}
export function patchLink(p: PatchNote) {
  return 'https://us.forums.blizzard.com/en/wow/t/-/' + p.topic + '/' + p.post;
}
export function Marker({ patch }: { patch: PatchNote }) {
  return (
    <a
      className="blueMark"
      target="_blank"
      rel="noreferrer"
      href={patchLink(patch)}
      title={calendar(patch.day) + ' · Blizzard ' + patch.kind}
      aria-label={'Blizzard ' + patch.kind + ' ' + patch.day}
    >
      <Flag size={12} />
    </a>
  );
}
export function TsmValues({ stats }: { stats?: Stats }) {
  if (!stats?.realm && !stats?.us) return null;
  const { realm, us } = stats;
  return (
    <div className="tsmValues">
      <div className="row">
        <strong>TradeSkillMaster</strong>
        <a
          target="_blank"
          rel="noreferrer"
          href="https://tradeskillmaster.com/public-data"
        >
          Source <ArrowUpRight size={13} />
        </a>
      </div>
      <div className="refgrid">
        <span>
          Market value<b>{mini(realm?.marketValue || 0)}</b>
        </span>
        <span>
          Min buyout<b>{mini(+(realm?.minBuyout || 0))}</b>
        </span>
        <span>
          Historical<b>{mini(realm?.historical || 0)}</b>
        </span>
        <span>
          US avg. sale<b>{mini(us?.avgSalePrice || 0)}</b>
        </span>
        <span>
          US sale rate
          <b>
            {us?.saleRate == null ? '—' : (us.saleRate * 100).toFixed(1) + '%'}
          </b>
        </span>
        <span>
          US sold / day
          <b>
            {us?.soldPerDay == null
              ? '—'
              : us.soldPerDay.toLocaleString('en-US', {
                  maximumFractionDigits: 1,
                })}
          </b>
        </span>
      </div>
      <small>
        Realm{' '}
        {realm
          ? new Date(realm.updatedAt)
              .toISOString()
              .slice(5, 16)
              .replace('T', ' ')
          : '—'}{' '}
        · US{' '}
        {us
          ? new Date(us.updatedAt).toISOString().slice(5, 16).replace('T', ' ')
          : '—'}{' '}
        UTC
      </small>
      <a
        className="credit"
        href="https://tradeskillmaster.com"
        rel="noreferrer"
        target="_blank"
      >
        Pricing data from TradeSkillMaster
      </a>
    </div>
  );
}

export default function History({
  item,
  market,
  source,
  current,
  reference,
  initialRange,
  refresh,
}: {
  item: MarketItem;
  market: string;
  source: Source;
  current: Quote[];
  reference?: Packet;
  initialRange: Hours | 90;
  refresh: number;
}) {
  const [range, setRange] = useState<Hours | 7 | 30 | 90>(initialRange);
  const hourly = range === 24 || range === 48;
  const now = Date.now();
  const [feed, setFeed] = useState('auction');
  const [auction, setAuction] = useState<{
    daily: Closes;
    hourly: Quote[] | null;
  } | null>();
  const [hover, focus] = useState<string>();
  const key = houses[market];
  useEffect(() => {
    const ctrl = new AbortController();

    fetch(
      'https://auctionhouse.tk.gg/api/m/' +
        key +
        '/item/' +
        item.id +
        '?hours=48',
      {
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        redirect: 'error',
        signal: AbortSignal.any([ctrl.signal, AbortSignal.timeout(15000)]),
      },
    )
      .then(async (res) => {
        if (!res.ok) throw Error();
        const { daily, series, house, item: returned } = await res.json();
        if (house.key !== key || String(returned.id) !== item.id) throw Error();
        const d = daily.f.indexOf('d'),
          c = daily.f.indexOf('close');
        if (d < 0 || c < 0) throw Error();
        const data: Closes = {};
        for (const row of daily.rows)
          if (
            Number.isSafeInteger(row[d]) &&
            Number.isSafeInteger(row[c]) &&
            row[c] > 0
          )
            data[utc(row[d])] = row[c];
        if (!ctrl.signal.aborted)
          setAuction({
            daily: data,
            hourly:
              Array.isArray(series?.t) && Array.isArray(series?.ask)
                ? auctionSeries(series.t, series.ask)
                : null,
          });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setAuction(null);
      });
    return () => ctrl.abort();
  }, [item.id, key, refresh]);
  const quotes =
    feed === 'auction'
      ? auction && auction.hourly
      : feed === 'publicTsm'
        ? (reference?.items[item.id] ?? null)
        : current;
  const data =
    feed === 'auction' ? auction && auction.daily : dailyCloses(quotes ?? []);
  const days = hourly
    ? []
    : Array.from({ length: range }, (_, i) => add(utc(now), i - range + 1));
  const measured = days.filter((d) => data?.[d]);
  const values = measured.map((d) => data![d]!);
  const low = Math.min(...values),
    high = Math.max(...values);
  const start = measured[0],
    end = measured.at(-1);
  const selected = hover || end;
  const x = (day: string) => ((days.indexOf(day) + 0.5) / days.length) * 100;
  const y = (price: number) =>
    high === low ? 50 : 90 - (80 * (price - low)) / (high - low);
  const firstDay = local(now - range * 3600000).slice(0, 10);
  const lastDay = local(now).slice(0, 10);
  const events =
    reference?.patches?.filter((p) =>
      hourly ? p.day >= firstDay && p.day <= lastDay : days.includes(p.day),
    ) ?? [];
  const [updates, setUpdates] = useState(true);
  const resets = measured.filter(
    (day) =>
      day !== days.at(-1) && weekday(day) === 'Tue' && data?.[add(day, -1)],
  );
  const path = days
    .map((d, i) =>
      data?.[d]
        ? (i && data[days[i - 1]!] ? 'L' : 'M') +
          x(d) * 7 +
          ',' +
          y(data[d]!) * 2
        : '',
    )
    .join(' ');
  return (
    <div className="history">
      <div className="histtools row">
        <select
          aria-label="Historical source"
          value={feed}
          onChange={(e) => {
            focus(undefined);
            setFeed(e.target.value);
          }}
        >
          <option value="auction">
            Auction House · {hourly ? 'hourly' : 'daily'}
          </option>
          <option value="publicTsm">TSM public</option>
          {source !== 'publicTsm' &&
            (source !== 'auction' || feed === 'selected') && (
              <option value="selected">{sources[source]}</option>
            )}
        </select>
        <div className="segment">
          {([24, 48, 7, 30, 90] as const).map((n) => (
            <button
              key={n}
              aria-pressed={range === n}
              className={range === n ? 'on' : ''}
              onClick={() => {
                setRange(n);
                focus(undefined);
              }}
            >
              {n}
              {n === 24 || n === 48 ? 'H' : 'D'}
            </button>
          ))}
        </div>
      </div>
      {hourly ? (
        <Intraday key={range + feed} quotes={quotes} hours={range} now={now} />
      ) : (
        <>
          <div className="histcaption row">
            <strong>
              {selected ? calendar(selected) : 'Daily close'} ·{' '}
              {selected && data?.[selected] ? precise(data[selected]!) : '—'}
            </strong>
            {start && end && start !== end && (
              <span className="small">
                {percent(pct(data![end]!, data![start]!))} since{' '}
                {calendar(start)}
              </span>
            )}
          </div>
          <div
            className={'histplot ' + (range === 90 ? 'quarter' : '')}
            onPointerLeave={() => focus(undefined)}
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              focus(
                days[
                  Math.max(
                    0,
                    Math.min(
                      range - 1,
                      Math.floor(
                        ((e.clientX - rect.left) / rect.width) * range,
                      ),
                    ),
                  )
                ],
              );
            }}
          >
            {days.map((d) =>
              weekday(d) === 'Tue' ? (
                <i
                  className="tuesdayLine"
                  key={d}
                  style={{ left: x(d) + '%' }}
                />
              ) : null,
            )}
            {updates &&
              events.map((p, i) => (
                <div
                  key={p.day + p.topic}
                  className="patchLine"
                  style={
                    {
                      left: x(p.day) + '%',
                      top: -20 * (1 + (i % (range === 90 ? 3 : 2))),
                      '--lane':
                        -20 *
                          (1 +
                            (i % (range === 90 ? 7 : range === 30 ? 3 : 2))) +
                        'px',
                    } as React.CSSProperties
                  }
                >
                  <Marker patch={p} />
                </div>
              ))}
            <svg viewBox="0 0 700 200" preserveAspectRatio="none">
              <path
                d={path}
                fill="none"
                stroke="#54e8bc"
                strokeWidth="2.5"
                vectorEffect="non-scaling-stroke"
                strokeLinejoin="round"
              />
            </svg>
            {measured.map((d) => (
              <i
                className={
                  'historyPoint ' + (d === selected ? 'highlight' : '')
                }
                key={d}
                style={{ left: x(d) + '%', top: y(data![d]!) + '%' }}
              />
            ))}
            {measured.length > 0 &&
              [high, low].map((price, i) =>
                i && high === low ? null : (
                  <span
                    key={i}
                    className="histtick"
                    style={{ top: y(price) + '%' }}
                  >
                    {mini(price)}
                  </span>
                ),
              )}
            {!measured.length && (
              <div className="empty">
                {data === undefined
                  ? 'Loading history…'
                  : data === null
                    ? 'Auction House unavailable. Choose another source.'
                    : 'No measured closes in this period.'}
              </div>
            )}
          </div>
          <div className="histaxis">
            {[0, 0.25, 0.5, 0.75, 1].map((f) => (
              <span key={f}>
                {calendar(days[Math.round(f * (range - 1))]!)}
              </span>
            ))}
          </div>
          <div className="row histlegend">
            <label>
              <input
                type="checkbox"
                checked={updates}
                onChange={(e) => setUpdates(e.target.checked)}
              />{' '}
              <Flag size={13} /> Blizzard updates ({events.length})
            </label>
            <span className="tue">┆ Tuesdays</span>
          </div>
          <p>
            {measured.length} of {range} days measured
            {start ? ' since ' + calendar(start) : ''}. Each point is the last
            observed minimum buyout that UTC day. Today is partial.{' '}
            {resets.length > 0 && (
              <>
                <strong>
                  {resets.filter((d) => data![d]! > data![add(d, -1)]!).length}{' '}
                  of {resets.length}{' '}
                </strong>
                measured Tuesdays closed above Monday.
              </>
            )}
          </p>
        </>
      )}
      {hourly && events.length > 0 && (
        <div className="intraEvents">
          {events.map((p) => (
            <a
              key={p.day + p.topic}
              href={patchLink(p)}
              target="_blank"
              rel="noreferrer"
            >
              <Flag size={13} />
              {calendar(p.day)} · Blizzard {p.kind} ↗
            </a>
          ))}
        </div>
      )}
      {!hourly && updates && (
        <details>
          <summary>Blizzard posts by update date</summary>
          <div className="patchList">
            {events
              .slice()
              .reverse()
              .map((p) => (
                <a
                  key={p.day + p.topic}
                  target="_blank"
                  rel="noreferrer"
                  href={patchLink(p)}
                >
                  {calendar(p.day)} · {p.kind} ↗
                </a>
              ))}
            {!events.length && (
              <span>
                {reference?.patches
                  ? 'No dated updates found.'
                  : 'Update feed unavailable.'}
              </span>
            )}
          </div>
        </details>
      )}
      <div className="historycredit">
        {feed === 'auction' || (feed === 'selected' && source === 'auction') ? (
          <a
            href="https://auctionhouse.tk.gg/data/"
            target="_blank"
            rel="noreferrer"
          >
            Auction House · Battle.net snapshots ↗
          </a>
        ) : feed === 'selected' && source === 'community' ? (
          <a
            href={
              'https://ahledger.com/items/' +
              item.id +
              '-' +
              item.name.toLowerCase().replaceAll("'", '').replaceAll(' ', '-') +
              '/' +
              market
            }
            target="_blank"
            rel="nofollow noreferrer"
          >
            Prices from AHledger
          </a>
        ) : null}
      </div>
      <TsmValues stats={reference?.stats?.[item.id]} />
    </div>
  );
}
