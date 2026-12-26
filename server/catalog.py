"""Single allowlist shared by the website, service and downloadable builds."""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
herbs = json.loads((ROOT.parent / "src" / "herbs.json").read_text())
materials = json.loads((ROOT.parent / "src" / "materials.json").read_text())
items = herbs + [
    row
    for category in materials.values()
    for group in category.values()
    for row in group
]
ITEM_IDS = {i for i, _ in items}
if len(ITEM_IDS) != len(items) or any(type(i) is not int or i < 1 for i in ITEM_IDS):
    raise ValueError("Invalid or duplicate item IDs")
