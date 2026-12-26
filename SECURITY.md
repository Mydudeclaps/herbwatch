# Herbwatch security and privacy

## Report a problem

Use the repository’s **Security** tab to report a vulnerability privately. Never paste device keys, invites, pairing codes, cookies, database files or game saves in public issues. Include the affected version and a minimal example using invented data.

## What leaves your computer

- The dashboard requests the selected item IDs and market from public providers. They can see your network address. Watchlists and manual imports are kept in your browser.
- The addon records supported items from Auctionator price updates or an explicit TSM snapshot. It does not upload files or automate gameplay.
- Opting into the companion sends existing and new matching item IDs, market, source, timestamps and prices to the server you chose. It reads only the dedicated addon save and parses literal records without executing Lua. The server can associate a device with a guild and see incoming network addresses.
- Guild members can submit inaccurate prices. Check the chosen feed before trading. Public and guild feeds stay separate.

## Access and storage

Invites expire after 24 hours and pairing codes after 10 minutes. Both are single-use. Browser sessions last up to 30 days and are read-only. Disconnecting invalidates the browser session. Operators revoke lost devices with the local management command. Revocation disables future access and preserves existing quotes.

The server stores its SQLite database in `~/.local/share/herbwatch-server` by default. Set `HERBWATCH_DATA` to an absolute private directory outside the checkout and web root to override it. The client uses `herbwatch-community` under the OS local data folder or `~/.local/share`. Protect that folder and its backups. It contains a plaintext bearer key, game path and local queue. The server stores credential digests. Neither prices nor backups are encrypted by this software. Use OS-level access controls and disk encryption where appropriate.

## Hosting

The bundled runner listens only at `http://127.0.0.1:4173`. Keep it local. For an internet-facing deployment, use a maintained production WSGI server behind an HTTPS reverse proxy.

- Run as an unprivileged user. Build the clients and initialize the database first by running the collector or issuing an invite under that account.
- Set `HERBWATCH_ORIGIN` to the exact trusted HTTPS origin, with no path. Start the WSGI application `web:app` from the `server` directory. Bind it to a private socket or loopback. Preserve the public Host header and forward only requests for that host.
- Serve only the application. Keep source, credentials, SQLite files, queues, logs and backups outside the document root. Do not enable debug output, directory listing or permissive CORS.
- Apply rate limits, request timeouts and a 32 KiB request body limit at the edge. Disable caching on the API. Exclude authorization headers, cookies, pairing headers and bodies from logs.
- Keep the OS, browsers, Node.js, Python and dependencies patched. Test device revocation and backup restoration before inviting others.

This repository contains source and tests. Its release checks do not constitute an independent security audit.
