import { useState, type PointerEvent } from 'react';

import {
  calendar,
  local,
  mini,
  pct,
  percent,
  precise,
  weekday,
  type Quote,
} from './market';

const hour = 3_600_000;
export type Hours = 24 | 48;

// Filter by elapsed time, including through daylight saving transitions. Keep
// the newest actual quote per clock hour, leaving unobserved hours empty.
export function hourlyPoints(quotes: Quote[], hours: Hours, now: number) {
  const start = now - hours * hour;
  const buckets = new Map<number, { t: number; min: number }>();
  for (const { t: stamp, min } of quotes) {
    const t = typeof stamp === 'string' ? Date.parse(stamp) : stamp;
    if (!t || t < start || t > now || !Number.isSafeInteger(min) || min < 1)
      continue;
    const bucket = Math.floor(t / hour);
    if ((buckets.get(bucket)?.t ?? 0) <= t) buckets.set(bucket, { t, min });
  }
  return [...buckets.values()]
    .sort((a, b) => a.t - b.t)
    .map(({ t, min }, i, rows) => ({
      t,
      min,
      x: (100 * (t - start)) / (now - start),
      gap: !i || Math.floor(t / hour) - Math.floor(rows[i - 1]!.t / hour) > 1,
    }));
}

const stamp = (time: number) => {
  const et = local(time);
  return calendar(et.slice(0, 10)) + ' · ' + et.slice(11);
};

export default function Intraday({
  quotes,
  hours,
  now,
}: {
  quotes: Quote[] | null | undefined;
  hours: Hours;
  now: number;
}) {
  const [cursor, setCursor] = useState<number>();
  const points = hourlyPoints(quotes ?? [], hours, now);
  const first = points[0],
    last = points.at(-1);
  if (!first || !last)
    return (
      <div className="empty">
        {quotes === undefined
          ? 'Loading hourly prices…'
          : quotes === null
            ? 'Hourly history unavailable. Choose another source.'
            : 'No prices measured in the last ' +
              hours +
              ' hours. Try another source or a longer range.'}
      </div>
    );
  const low = points.reduce((a, b) => (a.min <= b.min ? a : b));
  const high = points.reduce((a, b) => (a.min >= b.min ? a : b));
  const selected = points.find((p) => p.t === cursor) ?? last;
  const y = (value: number) =>
    high.min === low.min
      ? 50
      : 90 - (80 * (value - low.min)) / (high.min - low.min);
  const path = points
    .map((p) => (p.gap ? 'M' : 'L') + p.x * 7 + ',' + y(p.min) * 2)
    .join(' ');
  const ticks = Array.from({ length: 5 }, (_, i) =>
    local(now - ((4 - i) * hours * hour) / 4),
  );
  const change = pct(selected.min, first.min);
  function inspect(e: PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = (100 * (e.clientX - rect.left)) / rect.width;
    setCursor(
      points.reduce((a, b) => (Math.abs(x - a.x) < Math.abs(x - b.x) ? a : b))
        .t,
    );
  }
  return (
    <div className="intraday">
      <div className="row intraSummary">
        {(
          [
            ['Latest', last],
            ['Low', low],
            ['High', high],
          ] as const
        ).map(([label, p]) => (
          <button
            key={label}
            onClick={() => setCursor(p.t)}
            className={label.toLowerCase()}
          >
            <span>{label}</span>
            <strong>{precise(p.min)}</strong>
            <small>{stamp(p.t)}</small>
          </button>
        ))}
      </div>
      <div className="row histcaption">
        <strong>
          {stamp(selected.t)} ET · {precise(selected.min)}
        </strong>
        {first !== last && (
          <span className="small">
            {percent(change)} since {stamp(first.t)}
          </span>
        )}
      </div>
      <div
        className="histplot intraPlot"
        role="slider"
        tabIndex={0}
        aria-label="Hourly minimum buyout"
        aria-valuemin={1}
        aria-valuemax={points.length}
        aria-valuenow={points.indexOf(selected) + 1}
        aria-valuetext={stamp(selected.t) + ' ET, ' + precise(selected.min)}
        onPointerDown={inspect}
        onPointerMove={inspect}
        onPointerLeave={(e) => {
          if (e.pointerType === 'mouse') setCursor(undefined);
        }}
        onKeyDown={(e) => {
          const i = points.indexOf(selected);
          const index =
            e.key === 'ArrowLeft' || e.key === 'ArrowDown'
              ? i - 1
              : e.key === 'ArrowRight' || e.key === 'ArrowUp'
                ? i + 1
                : e.key === 'Home'
                  ? 0
                  : e.key === 'End'
                    ? points.length - 1
                    : null;
          if (index !== null) {
            e.preventDefault();
            setCursor(
              points[Math.max(0, Math.min(points.length - 1, index))]!.t,
            );
          }
        }}
      >
        {[25, 50, 75].map((x) => (
          <i key={x} className="intraGrid" style={{ left: x + '%' }} />
        ))}
        <svg
          viewBox="0 0 700 200"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d={path}
            fill="none"
            stroke="#54e8bc"
            strokeWidth="2.5"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
          />
        </svg>
        {Array.from(
          new Set([high.min, Math.round((high.min + low.min) / 2), low.min]),
        ).map((price) => (
          <span
            key={price}
            className="histtick"
            style={{ top: y(price) + '%' }}
          >
            {mini(price)}
          </span>
        ))}
        <i className="intraCursor" style={{ left: selected.x + '%' }} />
        {points.map((p) => (
          <i
            key={p.t}
            className={'historyPoint ' + (p === selected ? 'highlight' : '')}
            style={{ left: p.x + '%', top: y(p.min) + '%' }}
          />
        ))}
      </div>
      <div className="intraAxis">
        {ticks.map((t, i) => (
          <span
            key={i}
            className={weekday(t.slice(0, 10)) === 'Tue' ? 'tue' : ''}
          >
            {t.slice(11)}
            <br />
            {calendar(t.slice(0, 10))}
          </span>
        ))}
      </div>
      <p>
        {points.length} {points.length === 1 ? 'observation' : 'observations'}{' '}
        in the last {hours} hours · Eastern time. Each point shows the last
        minimum buyout recorded in that hour. Gaps mark missing hours.
      </p>
    </div>
  );
}
