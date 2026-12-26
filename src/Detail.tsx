import { useState } from "react";

import { badge } from "./badge";

import { ArrowDownRight, ArrowUpRight, Star, RotateCcw, Clock3 } from "lucide-react";

import {
  calendar,
  sources,
  mini,
  weekday,
  percent,
  precise,
  pct,
  type Row,
  type Source,
} from "./market";

export function Money({ value }: { value: number }) {
  return (
    <span className="money" title={precise(value)}>
      {[Math.floor(value / 10000), Math.floor(value / 100) % 100, value % 100].map((n, i) =>
        n ? (
          <span key={i}>
            {n}
            <i className={["gold", "silver", "copper"][i]} />
          </span>
        ) : null,
      )}
    </span>
  );
}
export function Chart({ r }: { r: Row }) {
  const [idx, hover] = useState<number | null>(null);
  const days = r.cells.map((c) => c.day);
  const raw = r.points;
  if (!raw.length) return <p className="empty">No observations in this week.</p>;
  const values = raw.map((p) => p.min);
  const lo = Math.min(...values),
    hi = Math.max(...values);
  const unit = Math.pow(10, Math.floor(Math.log10(Math.max(1, hi - lo)))) / 2;
  const step = Math.max(1, Math.ceil((hi - lo) / 4 / unit) * unit);
  const bottom = Math.max(0, Math.floor(lo / step) * step);
  const num = Math.max(2, Math.ceil((hi - bottom) / step));
  const x = (i: number) => (100 * (days.indexOf(raw[i]!.day) + (raw[i]!.hour ?? 12) / 24)) / 7;
  const y = (v: number) => 95 - ((v - bottom) / (step * num)) * 90;
  const coords = raw.map((p, i): [number, number] => [x(i) * 3, y(p.min) * 1.35]);
  const sets: [number, number][][] = [];
  coords.forEach((p, i) => {
    if (!i || p[0] - coords[i - 1]![0] > 46) sets.push([]);
    sets.at(-1)!.push(p);
  });
  const tuesday = days.findIndex((d) => weekday(d) === "Tue");
  const selected = idx !== null ? raw[idx] : undefined;
  return (
    <div className="chart">
      <div
        className="plot"
        onPointerMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect(),
            pos = ((e.clientX - rect.left) / rect.width) * 100;
          hover(
            raw.reduce(
              (best, _, i) => (Math.abs(x(i) - pos) < Math.abs(x(best) - pos) ? i : best),
              0,
            ),
          );
        }}
        onPointerLeave={() => hover(null)}
      >
        {Array.from({ length: num + 1 }, (_, i) => bottom + i * step).map((v) => (
          <div key={v} className="guide" style={{ top: y(v) + "%" }}>
            <span>{v ? mini(v) : "0"}</span>
          </div>
        ))}
        <div className="resetline" style={{ left: (100 * (tuesday + 0.5)) / 7 + "%" }} />
        <svg width="100%" height="100%" viewBox="0 0 300 135" preserveAspectRatio="none">
          <defs>
            <linearGradient id="area" x2="0" y2="1">
              <stop stopColor="#47eab6" stopOpacity=".33" />
              <stop offset="1" stopColor="#47eab6" stopOpacity="0" />
            </linearGradient>
          </defs>
          {sets.map((a, i) => {
            const line = "M" + a.map((p) => p.join(",")).join(" L");
            return (
              <g key={i}>
                <path
                  d={line + " L" + a.at(-1)![0] + ",135 L" + a[0]![0] + ",135 Z"}
                  fill="url(#area)"
                />
                <path
                  d={line}
                  fill="none"
                  stroke="#58e9be"
                  strokeWidth="2.2"
                  vectorEffect="non-scaling-stroke"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </g>
            );
          })}
        </svg>
        {coords.map(([xx, yy], i) =>
          raw.length <= 10 || i === coords.length - 1 || i === idx ? (
            <i className="point" key={i} style={{ left: xx / 3 + "%", top: yy / 1.35 + "%" }} />
          ) : null,
        )}
        {selected && (
          <div className="quote bubble" style={{ left: Math.max(14, Math.min(83, x(idx!))) + "%" }}>
            {selected.time.slice(5)} {selected.hour !== null ? "ET" : ""}
            <b>{precise(selected.min)}</b>
          </div>
        )}
        <div className="axis">
          {days.map((day) => (
            <span key={day} className={weekday(day) === "Tue" ? "tue" : ""}>
              {weekday(day).slice(0, 2)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
export default function Detail({
  r,
  source,
  star,
  toggle,
  market,
  hours,
  history,
}: {
  history: (range: 24 | 48 | 90) => void;
  hours: () => void;
  r: Row;
  source: Source;
  star: boolean;
  toggle: () => void;
  market: string;
}) {
  const last = r.latest;
  const cached = ["tsm", "syncTsm"].includes(source);
  const vs = last ? pct(last.min, r.mid) : null;
  const link =
    "https://ahledger.com/items/" +
    r.id +
    "-" +
    r.name.toLowerCase().replaceAll(" ", "-").replaceAll("'", "") +
    "/" +
    market;
  return (
    <aside>
      <section className="panel details">
        <div className="row">
          <img width={49} height={49} src={badge(r)} alt="" className="largeicon" />
          <div className="grow">
            <h2>{r.name}</h2>
            <div className="small">
              {source === "auction" ? (
                <a href="https://auctionhouse.tk.gg/data/" rel="noreferrer" target="_blank">
                  Auction House ↗
                </a>
              ) : source === "community" ? (
                <a href={link} target="_blank" rel="nofollow noreferrer">
                  Prices from AHledger
                </a>
              ) : cached ? (
                "TSM · DBMinBuyout"
              ) : (
                sources[source]
              )}
            </div>
          </div>
          <button
            className={"icon star " + (star ? "saved" : "")}
            onClick={toggle}
            aria-label={star ? "Remove from watchlist" : "Add to watchlist"}
          >
            <Star size={20} />
          </button>
        </div>
        {last ? (
          <>
            <div className="small label">
              {cached ? "Last capture" : "Latest buyout"}
              <span title={last.time}>
                {calendar(last.day)}
                {" · " + last.time.slice(11) + " ET"}
              </span>
            </div>
            <div className="row priceline">
              <Money value={last.min} />
              {vs !== null && r.points.length > 1 && (
                <span
                  className={"badge " + (vs <= 0 ? "green" : "red")}
                  title="Compared with the median displayed day"
                >
                  {vs <= 0 ? <ArrowDownRight /> : <ArrowUpRight />}
                  {percent(vs)}
                </span>
              )}
            </div>
            <div className="small vs">vs. weekly median of {precise(r.mid)}</div>
            <Chart r={r} />
            <div className="windows">
              {[r.buy, r.sell].map((cell, i) => (
                <div key={i}>
                  <span className="small">
                    {i ? <ArrowUpRight className="red" /> : <ArrowDownRight className="green" />}
                    {i ? "Highest day" : "Lowest day"}
                  </span>
                  {cell && r.buy !== r.sell ? (
                    <>
                      <b>
                        {weekday(cell.day)}, {calendar(cell.day)}
                      </b>
                      <Money value={cell.price} />
                    </>
                  ) : (
                    <p>Not measured</p>
                  )}
                </div>
              ))}
            </div>
          </>
        ) : (
          <div className="empty">No observations for {r.name} this week.</div>
        )}
        <div className="historyLinks">
          <button className="more" onClick={() => history(90)}>
            Price history <ArrowUpRight size={15} />
          </button>
          {([24, 48] as const).map((hours) => (
            <button
              key={hours}
              onClick={() => history(hours)}
              aria-label={"Open " + hours + " hour chart"}
            >
              {hours}H
            </button>
          ))}
        </div>
      </section>
      <section className="panel insight">
        <div className="row">
          <RotateCcw size={18} />
          <h3>Tuesday reset</h3>
        </div>
        {cached ? (
          <p>TSM prices can be cached. Use timestamped guild scans or AHledger for reset timing.</p>
        ) : r.reset !== null ? (
          <p>
            Monday evening buyouts were{" "}
            <b className={r.reset > 0 ? "red" : "green"}>
              {Math.abs(r.reset).toFixed(1)}%{" "}
              {r.reset > 0 ? "above" : r.reset < 0 ? "below" : "away from"}
            </b>{" "}
            the rest of the week’s median.
          </p>
        ) : (
          <p>Not enough Monday evening observations to compare with the rest of this week.</p>
        )}
        {!cached && (
          <div className="small">
            <Clock3 size={13} /> Mon 6 PM – midnight ET · {r.preCount}{" "}
            {source === "community" || source === "auction" ? "hours" : "quotes"}
          </div>
        )}
        {last && !cached && (
          <button className="more" onClick={hours}>
            Compare hours <ArrowUpRight size={15} />
          </button>
        )}
      </section>
    </aside>
  );
}
