import {
  useEffect,
  useCallback,
  useState,
  useMemo,
  useRef,
  Suspense,
  lazy,
  type ReactNode,
} from "react";

import { badge } from "./badge";

import {
  Box,
  Hammer,
  FlaskConical,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Star,
  Users,
  RefreshCw,
  Settings2,
  Database,
  Grid2X2,
  CalendarDays,
  Info,
  Search,
  RotateCcw,
  Upload,
  Download,
  X,
  ChartNoAxesCombined,
  Shield,
  ArrowUpRight,
} from "lucide-react";

import { categories, categoryKeys, groupsFor, pathFor, type Category } from "./categories";
import Detail from "./Detail";
import History, { Marker, patchLink } from "./History";
import {
  list,
  add,
  dates,
  calendar,
  weekday,
  local,
  today,
  analyze,
  palette,
  precise,
  markets,
  sources,
  mini,
  type Packet,
  type PatchNote,
  type Source,
  type Row,
} from "./market";
import { getPrices, importSave } from "./prices";
import Sync from "./Sync";
import Windows from "./Windows";

const addon = "/assets/herbwatch/Herbwatch-0.2.zip";
const Terrain = lazy(() => import("./Terrain"));

function useStored<T>(key: string, init: T) {
  const [val, set] = useState<T>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("hw_" + key) ?? "null");
      if (key === "watch" && !Array.isArray(saved)) return init;
      if (key === "realm" && !Object.hasOwn(markets, saved)) return init;
      if (key === "source" && !Object.hasOwn(sources, saved)) return init;
      return saved ?? init;
    } catch {
      return init;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("hw_" + key, JSON.stringify(val));
    } catch {
      // Preferences still work in memory if the browser blocks storage.
    }
  }, [val, key]);
  return [val, set] as const;
}
function Select({
  value,
  options,
  change,
  children,
  label,
}: {
  value: string;
  options: Record<string, string>;
  change: (v: string) => void;
  children?: ReactNode;
  label: string;
}) {
  return (
    <label className="select">
      {children}
      {options[value]}
      <ChevronDown size={14} />
      <select aria-label={label} value={value} onChange={(e) => change(e.target.value)}>
        {Object.entries(options).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
    </label>
  );
}
function Popup({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      className={
        title.includes("hourly") ? "wide" : title.includes("price history") ? "historyDialog" : ""
      }
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <article>
        <div className="row">
          <h2 className="grow">{title}</h2>
          <button className="icon" onClick={close} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        {children}
      </article>
    </dialog>
  );
}
function Grid({
  rows,
  select,
  active,
  stars,
  toggle,
  days,
  query,
  search,
  busy,
  patches,
  source,
}: {
  rows: Row[];
  select: (s: string) => void;
  active: string;
  stars: string[];
  toggle: (s: string) => void;
  days: string[];
  query: string;
  search: (s: string) => void;
  busy: boolean;
  patches: PatchNote[];
  source: Source;
}) {
  return (
    <div className="scroll">
      <div className="grid">
        <div className="find">
          <Search size={16} />
          <input
            placeholder="Search items"
            aria-label="Search items"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {query && (
            <button onClick={() => search("")} aria-label="Clear search">
              <X size={14} />
            </button>
          )}
        </div>
        {days.map((d) => (
          <div
            key={d}
            className={"date " + (weekday(d) === "Tue" ? "tue" : "")}
            title={weekday(d) === "Tue" ? "Tuesday raid reset" : calendar(d)}
          >
            <b>
              {weekday(d) === "Tue" && <RotateCcw size={12} />}
              {weekday(d)}
              {patches
                .filter((p) => p.day === d)
                .map((p) => (
                  <Marker key={p.topic} patch={p} />
                ))}
            </b>
            {calendar(d)}
          </div>
        ))}
        {rows.map((r) => (
          <div className={"herb " + (active === r.id ? "active" : "")} key={r.id}>
            <div className="name">
              <button
                className={"star " + (stars.includes(r.id) ? "saved" : "")}
                aria-label={(stars.includes(r.id) ? "Unstar " : "Star ") + r.name}
                onClick={() => toggle(r.id)}
              >
                <Star size={15} />
              </button>
              <button className="item" aria-pressed={active === r.id} onClick={() => select(r.id)}>
                <img width={33} height={33} alt="" src={badge(r)} />
                {r.name}
              </button>
            </div>
            {r.cells.map((c, i) => (
              <button
                key={c.day}
                className={"cell " + (busy ? "loading" : "")}
                style={{ backgroundColor: c.color }}
                onClick={() => select(r.id)}
                aria-label={r.name + " " + calendar(c.day) + " " + precise(c.price)}
              >
                {busy ? "" : mini(c.price)}
                {!busy && (
                  <span
                    className={
                      "bubble " + (i === 6 ? "last" : "") + " " + (rows[0] === r ? "down" : "")
                    }
                  >
                    <b>
                      {r.name} · {calendar(c.day)}
                    </b>
                    {c.price ? (
                      <>
                        {precise(c.price)}
                        <br />
                        Range {precise(c.low)} – {precise(c.high)}
                        <br />
                        {c.count + (source === "community" ? " hourly buckets" : " quotes")}
                      </>
                    ) : (
                      "Not measured"
                    )}
                  </span>
                )}
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
function Guild({ show }: { show: (market?: string, source?: Source) => void }) {
  const [feed, setFeed] = useState<Source>("guild");
  const [msg, status] = useState(""),
    [target, setTarget] = useState("");
  async function load(file?: File) {
    if (!file) return;
    status("Reading guild quotes…");
    try {
      if (!/^Herbwatch.*\.lua$/i.test(file.name) || file.size > 20_000_000) {
        status("Choose a Herbwatch.lua save up to 20 MB.");
        return;
      }
      const { added, found, markets: ids, sources: feeds } = await importSave(await file.text());
      if (ids[0] && feeds[0]) {
        setTarget(ids[0]);
        setFeed(feeds[0]);
      }

      status(
        found
          ? added +
              " new quotes · " +
              (found - added) +
              " already saved · " +
              ids.map((i: string) => markets[i]).join(", ")
          : "No supported quotes in this file.",
      );
    } catch {
      status("Could not save quotes. Check available browser storage.");
    }
  }
  return (
    <section className="panel guild">
      <div className="row">
        <Users />
        <h2 className="grow">Guild scans</h2>
        <button className="select" onClick={() => show(target, feed)}>
          View heatmap <ArrowUpRight size={16} />
        </button>
      </div>
      <p>
        Choose private guild sync or import a file locally. The addon records item IDs, unit
        buyouts, markets and timestamps.
      </p>
      <h3>1. Install the companion addon</h3>
      <p>
        One addon covers all six markets. This standalone edition uses its own guild server and
        enrollment.
      </p>
      <p>
        Extract the Herbwatch folder into <code>_forever_/Interface/AddOns</code> alongside
        Auctionator or TSM. Restart WoW, then type <code>/herbwatch</code> to check recording.
      </p>
      <a className="action" href={addon} download>
        <Download size={16} />
        Download addon · v0.2 beta
      </a>
      <h3>2. Scan and save</h3>
      <p>
        Run a full Auctionator scan. Wait for the scan to finish, then type <code>/reload</code>.
        For a TSM snapshot, run <code>/herbwatch tsm</code> and then <code>/reload</code>. Only
        available DBMinBuyout values are saved. Find your save in{" "}
        <code>WTF/Account/…/SavedVariables/Herbwatch.lua</code>.
      </p>
      <Sync show={show} />
      <h3>Local import</h3>
      <p>
        Imports stay local. Duplicate quotes count once and each market stays separate. Choose the
        SavedVariables file. Never upload your account folder.
      </p>
      <label className="action">
        <Upload size={16} />
        Import Herbwatch.lua
        <input
          type="file"
          accept=".lua"
          onChange={(e) => {
            load(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      <p role="status">{msg}</p>
    </section>
  );
}
export default function Dashboard({ category }: { category: Category }) {
  const [group, setGroup] = useState("All");
  const groups = groupsFor(category);
  const title =
    category === "herbs"
      ? "Herb Market"
      : category === "enchanting"
        ? "Enchanting Materials"
        : categories[category];
  const [stars, setStars] = useStored<string[]>("watch", []);
  const [market, setMarket] = useStored("realm", "forever.normal.alliance.us");
  const [source, setSource] = useStored<Source>("source", "community");
  const [page, go] = useState(0),
    [query, search] = useState(""),
    [chosen, select] = useState(list.find((i) => i.category === category)!.id);
  const [tab, setTab] = useState("Market"),
    [view, setView] = useState("2D"),
    [modal, open] = useState("");
  const [initialRange, startAt] = useState<24 | 48 | 90>(90);
  const [stat, metric] = useState("mid"),
    [week, shift] = useState(0),
    [refresh, update] = useState(0);
  const [auto, setAuto] = useStored("auto", true);
  const [reply, receive] = useState<{ key: string; data: Packet }>();
  const [now, tick] = useState(Date.now());
  const watch = tab === "Watchlist";
  const visible = list.filter(
    (h) =>
      (watch
        ? stars.includes(h.id)
        : h.category === category && (group === "All" || h.group === group)) &&
      h.name.toLowerCase().includes(query.toLowerCase().trim()),
  );
  const current = Math.min(page, Math.max(0, Math.ceil(visible.length / 8) - 1));
  const chunk = visible.slice(current * 8, current * 8 + 8);
  const ids = chunk.map((h) => h.id).join(",");
  const key = [tab, market, source, ids, refresh].join("/");
  const packet = reply?.key === key ? reply.data : undefined;
  const displayed = packet?.auctionFallback ? "auction" : source;
  const [refs, setRefs] = useState<{ key: string; packet: Packet }>();
  const reference = source === "publicTsm" ? packet : refs?.key === key ? refs.packet : undefined;
  const inspect = useCallback((id: string) => {
    select(id);
    startAt(90);
    open("history");
  }, []);
  const synced = source === "sync" || source === "syncTsm";
  useEffect(() => {
    if (tab === "Guild scans" || !ids || source === "publicTsm") return;
    const ctrl = new AbortController();
    const delay = setTimeout(
      () => {
        getPrices("publicTsm", market, ids.split(","), ctrl.signal)
          .then((packet) => {
            if (!ctrl.signal.aborted) setRefs({ key, packet });
          })
          .catch(() => {
            if (!ctrl.signal.aborted) setRefs(undefined);
          });
      },
      query ? 220 : 0,
    );
    return () => {
      clearTimeout(delay);
      ctrl.abort();
    };
  }, [ids, key, market, query, source, tab]);
  const busy = tab !== "Guild scans" && !!ids && !packet;
  const end = add(today(), -7 * week);
  const days = useMemo(() => dates(end), [end]);
  const actual = stat;
  const rows = useMemo(
    () =>
      list
        .filter((h) => ids.split(",").includes(h.id))
        .map((h) => analyze(h, packet?.items[h.id] || [], days, actual)),
    [ids, packet, days, actual],
  );
  const active = rows.find((r) => r.id === chosen) || rows[0];
  const toggle = (id: string) =>
    setStars(stars.includes(id) ? stars.filter((s) => s !== id) : [...stars, id]);
  function switchTab(s: string) {
    setTab(s);
    go(0);
    search("");
    if (s === "Guild scans") update((v) => v + 1);
  }
  function switchSource(s: string) {
    setSource(s as Source);
    shift(0);
    metric("mid");
    if (tab === "Guild scans") switchTab("Market");
  }
  function reload() {
    update((v) => v + 1);
    tick(Date.now());
  }
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 60000);
    const sync = auto ? setInterval(reload, synced ? 60000 : 300000) : undefined;
    return () => {
      clearInterval(timer);
      clearInterval(sync);
    };
  }, [auto, synced]);
  useEffect(() => {
    receive(undefined);
    if (tab === "Guild scans" || !ids) return;
    const ctrl = new AbortController();

    const id = setTimeout(
      async () => {
        try {
          const result = await getPrices(source, market, ids.split(","), ctrl.signal);

          if (!ctrl.signal.aborted) receive({ key, data: result });
        } catch {
          if (!ctrl.signal.aborted)
            receive({
              key,
              data: {
                items: {},
                errors: [
                  "Could not read prices. Check your connection or browser storage and retry.",
                ],
              },
            });
        }
      },
      query ? 220 : 0,
    );
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
  }, [ids, source, market, key, query, tab]);
  const available = Object.values(packet?.items || {}).flatMap((a) => a || []);
  const lastTime = available.reduce((v, p) => (p.t ? Math.max(v, new Date(p.t).getTime()) : v), 0);
  const mostRecent = lastTime
    ? local(lastTime).slice(0, 10)
    : available
        .map((q) => q.day)
        .sort()
        .at(-1);
  const mins = Math.max(0, Math.floor((now - lastTime) / 60000));
  const ago =
    mins >= 1440
      ? Math.floor(mins / 1440) + "d ago"
      : mins >= 60
        ? Math.floor(mins / 60) + "h " + (mins % 60) + "m ago"
        : mins + "m ago";
  const previous = available.some((q) => (q.day || local(q.t!).slice(0, 10)) < days[0]!);
  const latestPatch = reference?.patches?.filter((p) => p.day <= end).at(-1);
  const choices: Record<string, string> = {
    mid: "Daily median",
    low: "Daily low",
    high: "Daily high",
  };

  return (
    <>
      <header>
        <div className="wrap bar">
          <a className="brand" href="/herbwatch">
            <img width={38} height={38} alt="" src="/assets/herbwatch/sprig.svg" />
            Herbwatch
          </a>
          <nav>
            {[ChartNoAxesCombined, Star, Users].map((Icon, i) => {
              const name = ["Market", "Watchlist", "Guild scans"][i]!;
              return (
                <button
                  key={name}
                  onClick={() => switchTab(name)}
                  className={tab === name ? "here" : ""}
                >
                  <Icon size={17} />
                  {name}
                </button>
              );
            })}
          </nav>
          <div className="tools">
            <a
              className="addon-link"
              download
              href={addon}
              aria-label="Download Herbwatch addon beta"
            >
              <Download size={16} />
              <span>Download addon · beta</span>
            </a>
            <Select value={source} options={sources} label="Price source" change={switchSource}>
              <Database size={15} />
            </Select>
            <button
              className="icon"
              title="Refresh prices"
              disabled={tab === "Guild scans"}
              onClick={reload}
            >
              <RefreshCw size={17} className={busy ? "spin" : ""} />
            </button>
            <button className="icon" title="Settings" onClick={() => open("Settings")}>
              <Settings2 size={19} />
            </button>
          </div>
        </div>
      </header>
      <div className="hero">
        <div className="wrap">
          <h1>{watch ? "Watchlist" : tab === "Market" ? title : "Guild scans"}</h1>
          <div className="row meta">
            <Select
              label="Auction house"
              value={market}
              options={markets}
              change={(v) => {
                setMarket(v);
                shift(0);
              }}
            >
              <Shield size={16} />
            </Select>
            <i />
            {tab === "Guild scans" ? (
              "WoW Forever"
            ) : busy ? (
              "Checking scans…"
            ) : mostRecent ? (
              <span title={lastTime ? local(lastTime) + " ET" : mostRecent}>
                <em />
                {source === "tsm" || source === "syncTsm" ? "Last capture" : "Last scan"} {ago}
              </span>
            ) : (
              "No scans available"
            )}
          </div>
        </div>
      </div>
      <main className="wrap">
        {tab === "Market" && (
          <div className="marketNav" role="navigation" aria-label="Market categories">
            {categoryKeys.map((slug) => {
              const items = list.filter((i) => i.category === slug);
              return (
                <a
                  key={slug}
                  href={pathFor(slug)}
                  aria-current={slug === category ? "page" : undefined}
                >
                  <img src={badge(items[0]!)} width={28} height={28} alt="" />
                  <span>{categories[slug]}</span>
                  <small>{items.length}</small>
                </a>
              );
            })}
          </div>
        )}
        {tab === "Guild scans" ? (
          <Guild
            show={(m, feed) => {
              if (m) setMarket(m);
              switchSource(feed || "guild");
            }}
          />
        ) : (
          <>
            {(source === "tsm" || source === "syncTsm") && (
              <p className="notice">
                DBMinBuyout may be older than its capture time. Use /herbwatch tsm and /reload in
                WoW to save available quotes.
              </p>
            )}
            {packet?.auctionFallback && (
              <p className="notice">
                AHledger temporarily unavailable · Showing{" "}
                <a href="https://auctionhouse.tk.gg/data/" target="_blank" rel="noreferrer">
                  Auction House hourly prices ↗
                </a>
              </p>
            )}
            {packet?.errors[0] && <div className="warning">{packet.errors[0]}</div>}
            <div className="layout">
              <section className="panel heat">
                <div className="top row">
                  <h2>Weekly heatmap</h2>
                  <button
                    className="icon"
                    title="How prices work"
                    onClick={() => open("Reading the heatmap")}
                  >
                    <Info size={16} />
                  </button>
                  <div className="right row">
                    <Select value={actual} options={choices} change={metric} label="Daily price" />
                    <div className="segment">
                      {["2D", "3D"].map((v, i) => (
                        <button
                          key={v}
                          onClick={() => setView(v)}
                          className={view === v ? "on" : ""}
                        >
                          {i ? <Box /> : <Grid2X2 />}
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
                {!watch && groups.length > 1 && (
                  <div className="itemGroups" role="group" aria-label="Item type">
                    {["All", ...groups].map((label) => (
                      <button
                        key={label}
                        aria-pressed={group === label}
                        onClick={() => {
                          setGroup(label);
                          go(0);
                          search("");
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
                {source !== "community" && source !== "auction" && (
                  <div className="week row">
                    <button
                      className="icon"
                      title="Previous week"
                      disabled={!previous}
                      onClick={() => shift((w) => w + 1)}
                    >
                      <ChevronLeft />
                    </button>
                    <CalendarDays size={15} />
                    {calendar(days[0]!)} – {calendar(end)}
                    <button
                      className="icon"
                      title="Next week"
                      disabled={!week}
                      onClick={() => shift((w) => w - 1)}
                    >
                      <ChevronRight />
                    </button>
                    {week > 0 && <button onClick={() => shift(0)}>Latest</button>}
                  </div>
                )}
                {view === "2D" || !rows.length ? (
                  <Grid
                    rows={rows}
                    select={inspect}
                    patches={reference?.patches ?? []}
                    active={active?.id ?? ""}
                    stars={stars}
                    toggle={toggle}
                    days={days}
                    query={query}
                    search={(s) => {
                      search(s);
                      go(0);
                    }}
                    busy={busy}
                    source={displayed}
                  />
                ) : (
                  <Suspense fallback={<p className="empty">Loading 3D…</p>}>
                    <Terrain rows={rows} choose={inspect} />
                  </Suspense>
                )}
                {!rows.length ? (
                  <div className="empty">
                    {query ? (
                      "No matching items."
                    ) : (
                      <>
                        Star items in the market to track them here.
                        <br />
                        <button className="action" onClick={() => switchTab("Market")}>
                          Browse market
                        </button>
                      </>
                    )}
                  </div>
                ) : !available.length && !busy ? (
                  <div className="notice">
                    No observations for this market.{" "}
                    <button
                      onClick={() =>
                        synced || source === "guild" || source === "tsm"
                          ? switchTab("Guild scans")
                          : open("Settings")
                      }
                    >
                      {synced || source === "guild" || source === "tsm"
                        ? synced
                          ? "Manage sync"
                          : "Import scans"
                        : "Change source"}
                    </button>
                  </div>
                ) : null}
                <div className="legend row">
                  <span>Low</span>
                  <div>
                    {palette.map((c) => (
                      <i key={c} style={{ background: c }} />
                    ))}
                  </div>
                  <span>High</span>
                  <span className="tue">
                    <RotateCcw size={13} /> Raid reset
                  </span>
                  <div className="pages">
                    <span>
                      {visible.length ? 1 + current * 8 : 0}–{current * 8 + chunk.length} of{" "}
                      {visible.length}
                    </span>
                    <button
                      aria-label="Previous items"
                      disabled={!current}
                      onClick={() => go(current - 1)}
                    >
                      <ChevronLeft />
                    </button>
                    <button
                      aria-label="More items"
                      disabled={(current + 1) * 8 >= visible.length}
                      onClick={() => go(current + 1)}
                    >
                      <ChevronRight />
                    </button>
                  </div>
                </div>
                {latestPatch && (
                  <div className="recentUpdate">
                    <Marker patch={latestPatch} />
                    <a href={patchLink(latestPatch)} target="_blank" rel="noreferrer">
                      Blizzard · {calendar(latestPatch.day)} {latestPatch.kind.toLowerCase()} ↗
                    </a>
                    <button className="more" onClick={() => inspect(active!.id)} disabled={!active}>
                      See update history
                    </button>
                  </div>
                )}
              </section>
              {active && !busy ? (
                <Detail
                  history={(range) => {
                    startAt(range);
                    open("history");
                  }}
                  hours={() => open("hours")}
                  key={active.id + end + source}
                  r={active}
                  market={market}
                  source={displayed}
                  star={stars.includes(active.id)}
                  toggle={() => toggle(active.id)}
                />
              ) : (
                <aside className="panel empty">
                  {busy ? "Loading prices…" : "Select an item to see its price history."}
                </aside>
              )}
            </div>
          </>
        )}
        <section className="panel usefulTools" aria-labelledby="useful-tools">
          <h2 id="useful-tools">Other useful tools</h2>
          <a href="https://wowcraft.io/" target="_blank" rel="noopener noreferrer">
            <Hammer size={20} />
            <span>
              WoWCraft<small>Plan your profession leveling</small>
            </span>
            <ArrowUpRight size={16} />
          </a>
          <a
            href="https://nohitjerome.com/wow-forever/tools/consumes/"
            target="_blank"
            rel="noopener noreferrer"
          >
            <FlaskConical size={20} />
            <span>
              NoHitJerome
              <small>Find consumables by level, class and spec</small>
            </span>
            <ArrowUpRight size={16} />
          </a>
        </section>
        <footer>
          <span>
            <a
              href="https://github.com/Mydudeclaps/herbwatch"
              rel="noopener noreferrer"
              target="_blank"
            >
              GitHub
            </a>{" "}
            <i>·</i> WoW Forever <i>·</i>{" "}
            {displayed === "auction" && tab !== "Guild scans" ? (
              <a href="https://auctionhouse.tk.gg/data/" rel="noreferrer" target="_blank">
                Auction House · Battle.net snapshots ↗
              </a>
            ) : displayed === "community" && tab !== "Guild scans" ? (
              <a href="https://ahledger.com/" rel="nofollow noreferrer" target="_blank">
                Prices from AHledger
              </a>
            ) : tab === "Guild scans" ? (
              "Herbwatch addon"
            ) : source === "publicTsm" ? (
              <a href="https://tradeskillmaster.com" target="_blank" rel="noreferrer">
                Pricing data from TradeSkillMaster
              </a>
            ) : (
              sources[source]
            )}
          </span>
          <span>
            Asking prices per unit <i>·</i> Eastern time (ET)
          </span>
        </footer>
      </main>
      {modal === "hours" && active && (
        <Popup title={active.name + " · hourly prices"} close={() => open("")}>
          <Windows r={active} />
          {displayed === "auction" && (
            <a href="https://auctionhouse.tk.gg/data/" target="_blank" rel="noreferrer">
              Auction House · Battle.net snapshots ↗
            </a>
          )}
          {displayed === "community" && (
            <a
              rel="nofollow noreferrer"
              target="_blank"
              href={
                "https://ahledger.com/items/" +
                active.id +
                "-" +
                active.name.toLowerCase().replaceAll("'", "").replaceAll(" ", "-") +
                "/" +
                market
              }
            >
              Prices from AHledger
            </a>
          )}
        </Popup>
      )}
      {modal === "history" && active && (
        <Popup title={active.name + " · price history"} close={() => open("")}>
          <History
            initialRange={initialRange}
            refresh={refresh}
            item={active}
            market={market}
            source={displayed}
            current={packet?.items[active.id] || []}
            reference={reference}
          />
        </Popup>
      )}
      {modal && modal !== "history" && modal !== "hours" && (
        <Popup title={modal} close={() => open("")}>
          {modal === "Settings" ? (
            <>
              <h3>Price source</h3>
              <Select
                value={source}
                options={sources}
                label="Choose source"
                change={switchSource}
              />
              <p>
                AHledger and Auction House provide seven days of hourly buyouts. If AHledger is
                unavailable, the whole page switches to Auction House for that request. Your
                imported Herbwatch files provide Auctionator observations and TSM snapshots. TSM
                shows DBMinBuyout at capture time. Imported quotes stay in this browser. Guild feeds
                require a paired browser. TSM public tracks published minimum buyouts.
              </p>
              <h3>Auction house</h3>
              <Select
                value={market}
                options={markets}
                label="Choose auction house"
                change={(s) => {
                  setMarket(s);
                  shift(0);
                }}
              />
              <p>
                <label>
                  <input
                    type="checkbox"
                    checked={auto}
                    onChange={(e) => setAuto(e.target.checked)}
                  />{" "}
                  Refresh every {synced ? "minute" : "five minutes"} while open
                </label>
              </p>
            </>
          ) : (
            <>
              <p>
                Each row compares one item with its own week. Teal means lower, red means higher.
                The middle color marks the median of the displayed days. A dash means no
                measurement.
              </p>
              <p>
                Each cell summarizes the cheapest unit buyout observed that day. Choose median, low
                or high where available. Hover for the observed range. The current day can be
                incomplete. In 3D, height follows the same scale as color.
              </p>
              <p>
                The latest quote is compared with the median displayed day. The chart shows observed
                buyouts per unit. Tuesday marks the reset day. Blue flags open Blizzard’s dated
                update posts. Click an item for up to 90 days of history.
              </p>
              <p>
                Monday evening compares the median from 6 PM to midnight ET with the remaining
                observations, with at least two and six samples respectively. One week cannot
                establish a recurring spike. Listed prices don’t prove sales. Check stock, fees and
                deposits before trading.
              </p>
            </>
          )}
        </Popup>
      )}
    </>
  );
}
