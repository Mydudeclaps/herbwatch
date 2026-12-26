import { useEffect, useState } from "react";

import { Download } from "lucide-react";

import { type Source } from "./market";
import { getPrices } from "./prices";

export async function redeem(code?: string) {
  const response = await fetch("/api/herbwatch", {
    method: "POST",
    redirect: "error",
    headers: code
      ? { "x-herbwatch-action": "pair", "x-herbwatch-code": code }
      : { "x-herbwatch-action": "disconnect" },
  });
  if (!response.ok) throw Error("Pairing failed");
}

export default function Sync({ show }: { show: (market?: string, source?: Source) => void }) {
  const [linked, connect] = useState<boolean>();
  const [msg, status] = useState("Checking browser…");
  const [code, input] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const ctrl = new AbortController();
    getPrices("sync", "forever.normal.alliance.us", ["13463"], ctrl.signal)
      .then((packet) => {
        if (ctrl.signal.aborted) return;
        const paired = !packet.errors.length;
        connect(paired);
        status(
          paired
            ? "Paired · " +
                (packet.last
                  ? "Last device upload " + new Date(packet.last * 1000).toLocaleString()
                  : "Waiting for this device’s first upload.")
            : "Enter a fresh 10-minute code from the companion’s pair command.",
        );
      })
      .catch(() => {
        if (!ctrl.signal.aborted) {
          connect(false);
          status("Guild sync unavailable. Try again shortly.");
        }
      });
    return () => ctrl.abort();
  }, []);
  async function change() {
    setBusy(true);
    try {
      await redeem(linked ? undefined : code.trim());
      input("");
      connect(!linked);
      status(linked ? "Browser disconnected." : "Browser paired.");
      if (!linked) show(undefined, "sync");
    } catch {
      status(
        linked ? "Could not disconnect. Retry." : "Could not pair. Request a fresh code and retry.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="syncBox">
      <h3>3. Automatic guild sync</h3>
      <p>
        Confirm this site's address with your guild owner, then use a private invite. With Python
        3.11 or newer, unzip the companion and run <code>py companion.py setup</code> (use{" "}
        <code>python3</code> on Linux or Mac). Leave it running to sync saved quotes every 45
        seconds. Restart with <code>py companion.py watch</code>.
      </p>
      <a className="action" download href="/assets/herbwatch/Herbwatch-Sync-1.2.zip">
        <Download size={16} />
        Download sync · v1.2
      </a>
      <p>
        Only item IDs, source, market, prices and timestamps go to your private guild. The save
        stays on your computer. Use <code>py companion.py pair</code> and enter the code to pair
        this browser for 30 days of read-only access.
      </p>
      <p role="status">{msg}</p>
      {linked ? (
        <div className="row">
          <button className="action" onClick={() => show(undefined, "sync")}>
            Guild AH
          </button>
          <button className="action" onClick={() => show(undefined, "syncTsm")}>
            Guild TSM
          </button>
          <button disabled={busy} onClick={change}>
            Disconnect browser
          </button>
        </div>
      ) : (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            if (!busy && code.trim()) void change();
          }}
        >
          <input
            aria-label="Pairing code"
            type="password"
            autoComplete="off"
            placeholder="Pairing code"
            required
            value={code}
            onChange={(e) => input(e.target.value)}
          />
          <button className="action" disabled={linked === undefined || busy || !code.trim()}>
            Pair browser
          </button>
        </form>
      )}
    </div>
  );
}
