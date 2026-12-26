# Herbwatch

**[Open the live dashboard](https://wego.gg/herbwatch)** · [Security and privacy](SECURITY.md) · [Guild setup](#share-scans-with-your-guild)

Compare WoW Forever auction prices across the week, check what happened before Tuesday resets, and see which Blizzard updates landed near a price change. Start with public prices. A WoW installation is optional.

## Find an item

- Browse 219 items across herbs, enchanting materials, leather, cloth, consumables and hunter ammo. Pick US Normal or PvP and Alliance or Horde.
- Switch between the weekly heatmap and the interactive Three.js view. Each row uses its own color scale. Star items to compare them on one watchlist.
- Click an item to open **24H, 48H, 7D, 30D or 90D**. Hover, tap or use the arrow keys to inspect hourly buyouts. Select **Low** or **High** to jump to that observation.
- Follow a blue flag to Blizzard’s dated post. Markers cover recognized staff posts from the tracked US forums. A post date does not establish the exact deployment hour.

Weekly and hourly views use Eastern time. Longer charts use UTC daily closes. Prices are minimum asking prices per unit. A gap means that a reading is missing. Market history depends on how much each provider has collected.

## Run your own copy

Use Node.js 22.12+ and Python 3.11+ with SQLite 3.35+. The Python service uses the standard library. On Windows use `py` in place of `python3`.

```sh
git clone https://github.com/Mydudeclaps/herbwatch.git
cd herbwatch
npm ci --ignore-scripts
python3 server/release.py
npm run build
python3 server/web.py
```

Visit [your local dashboard](http://127.0.0.1:4173/herbwatch). The release script builds both downloadable ZIPs from source before Vite copies them into the site. Run it again after changing the item catalog or either client. The standalone UI uses local initials instead of game artwork.

Public charts work without an API key. To populate TSM reference prices and Blizzard markers, review the [TSM public data terms](https://tradeskillmaster.com/public-data) first, then run the collector from another terminal.

```sh
python3 server/collect.py
```

For continuous collection schedule that command hourly under the same OS account, with the same data directory. Use one collector per installation. It checks file versions and stores only the tracked items. Your own TSM and guild histories start when samples arrive. No market archive, private account or shared server is bundled.

## Share scans with your guild

1. Under **Guild scans**, download the addon. Extract the Herbwatch folder into `_forever_/Interface/AddOns` alongside Auctionator or TradeSkillMaster. Restart WoW.
2. Run a full Auctionator scan or use `/herbwatch tsm` to capture cached TSM values. Use `/reload` or log out to flush the addon save. Check status with `/herbwatch`.
3. For local use, import only the addon's `Herbwatch.lua` SavedVariables file. You can stop here. The prices stay in that browser.
4. For optional automatic sharing, use an instance run by someone you trust. The operator creates a separate, single-use invite per device on the server. Replace `example-guild` with a consistent guild label.

```sh
python3 server/service.py invite example-guild
python3 server/service.py devices example-guild
python3 server/service.py revoke example-guild DEVICE_ID
```

5. Give each member their invite privately. Download **Sync** from that instance. In the extracted folder run `python3 companion.py setup`. Confirm the server address independently. Setup enrolls the device, then watches for saved observations every 45 seconds. Resume later with `python3 companion.py watch`.
6. Run `python3 companion.py pair` in a second terminal. Enter the one-use code under **Guild scans**. Select the guild AH or TSM feed.

The built-in web server is for local use. Read [deployment notes](SECURITY.md#hosting) before making an instance accessible to others. The standalone companion needs its own enrollment and does not use accounts from the live dashboard.

## Other useful tools

- [WoWCraft](https://wowcraft.io/) helps plan profession leveling.
- [NoHitJerome’s WoW Forever consumables](https://nohitjerome.com/wow-forever/tools/consumes/) lets you browse by level, class and spec.

## Data and credits

- [Pricing data from TradeSkillMaster](https://tradeskillmaster.com) supplies market values, regional sale metrics and buyout snapshots.
- [AHledger](https://ahledger.com/developers) supplies public weekly price observations. [Auction House](https://auctionhouse.tk.gg/data/) supplies hourly and daily history and serves as the fallback for the weekly view.
- [Blizzard’s US forums](https://us.forums.blizzard.com/en/wow/) supply dated staff posts. Item names and identifiers are used to match market feeds.

Herbwatch is an independent fan project. World of Warcraft and associated marks belong to Blizzard Entertainment. The linked services have their own terms. No redistribution rights to their data or art are granted here.

## Checks

```sh
npm test
npm run build
npm audit
python3 -m unittest discover -s server -v
```

The tests use fixtures and temporary SQLite databases. The web client lives in `src/`. The service, collector, addon source, companion and release builder live in `server/`.
