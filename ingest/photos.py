"""Player headshots for the player cards: FotMob's cut-out photos, saved once under web/img/players/.

The site serves its own copies, so pages never hotlink. Already-saved photos are skipped.

    python -m ingest.photos          # every player on players.json
"""
import json
import time
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web" / "img" / "players"
URL = "https://images.fotmob.com/image_resources/playerimages/{}.png"


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    ids = [p["player_id"] for p in json.loads((ROOT / "web" / "data" / "players.json").read_text())["players"]]
    got = missing = 0
    for pid in ids:
        f = OUT / f"{pid}.png"
        if f.exists():
            continue
        r = requests.get(URL.format(pid), timeout=20, headers={"User-Agent": "Mozilla/5.0"})
        if r.status_code == 200 and r.headers.get("content-type", "").startswith("image") and len(r.content) > 1500:
            f.write_bytes(r.content)
            got += 1
        else:
            missing += 1
        time.sleep(0.25)                      # be polite to FotMob's image server
    print(f"{got} photos saved, {missing} not available, {len(list(OUT.glob('*.png')))} on disk")


if __name__ == "__main__":
    main()
