Herbwatch Sync 1.2 | Standalone guild edition

Install Herbwatch in _forever_/Interface/AddOns alongside Auctionator or TSM.
Restart WoW. Run a full Auctionator scan or /herbwatch tsm, then /reload.

Use Python 3.11+ and run "python3 companion.py setup" in this folder.
On Windows replace python3 with py. Enter the full _forever_/WTF path, the
trusted HTTPS origin supplied by your guild and your private single-use invite.
Use http://127.0.0.1:4173 only for local testing on the same computer.
Verify the server address before entering the code. This edition is separate
from any existing hosted enrollment.

The companion shares existing and future tracked observations in the addon save
with that guild. It sends item IDs, source, market, prices and timestamps.
Your server operator can see your network address and submitted prices.
The queue and device key are private. Never send your profile or WTF folder.

Keep setup running. To restart, use "python3 companion.py watch".
Use "python3 companion.py pair" in a second terminal to get a single-use code.
Enter it in Guild scans within ten minutes. Pair only your own browser.
Access is read-only for 30 days. Disconnect on shared devices.
Run "python3 companion.py status" to check the last upload.
