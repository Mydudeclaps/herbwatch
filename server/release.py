"""Build both downloadable clients from the same tracked item list."""

from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from catalog import ITEM_IDS, ROOT

OUT = ROOT.parent / "public/assets/herbwatch"


def package(name, files):
    with ZipFile(OUT / name, "w") as archive:
        for path, content in files.items():
            archive.writestr(ZipInfo(path), content, compress_type=ZIP_DEFLATED)


if __name__ == "__main__":
    ids = sorted(ITEM_IDS)
    prefix = "local items = {" + ",".join(f"[{i}]=true" for i in ids) + "}\n"
    package(
        "Herbwatch-0.2.zip",
        {
            "Herbwatch/Herbwatch.toc": (ROOT / "Herbwatch.toc").read_text(),
            "Herbwatch/Herbwatch.lua": prefix + (ROOT / "Herbwatch.lua").read_text(),
        },
    )
    # A standalone companion keeps setup independent of the website checkout.
    companion = (
        (ROOT / "companion.py")
        .read_text()
        .replace(
            "from catalog import ITEM_IDS",
            "ITEM_IDS = {" + ", ".join(map(str, ids)) + "}",
        )
    )
    package(
        "Herbwatch-Sync-1.2.zip",
        {"companion.py": companion, "README.txt": (ROOT / "README.txt").read_text()},
    )
