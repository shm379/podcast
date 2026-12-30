"""Download just the Apple chart IDs and preserve rank positions for world.py."""
import argparse
import json
import time
import urllib.request
from pathlib import Path

MARKETS = """
ae af ag al am ao ar at au az ba bb bd be bf bg bh bj bn bo br bs bt bw by bz ca cd cg ch ci cl cm cn co cr cv
cy cz de dk dm do dz ec ee eg es et fi fj fm fr ga gb gd ge gh gm gr gt gy hk hn hr hu id ie il in iq is it jm
jo jp ke kg kh kn kr kw ky kz la lb lc lk lr lt lu lv ly ma md me mg mk ml mm mn mo mr mt mu mv mw mx my mz na
ne ng ni nl no np nz om pa pe pg ph pk pt pw py qa ro rs ru rw sa sb sc se sg si sk sl sn sr st sv sz td th tj
tn to tr tt tw tz ua ug us uy uz vc ve vg vn vu ye za zm zw
""".split()


def chart(country):
    for url in (
        f"https://rss.marketingtools.apple.com/api/v2/{country}/podcasts/top/100/podcasts.json",
        f"https://itunes.apple.com/{country}/rss/toppodcasts/limit=100/json",
    ):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "NabuCast/1.0 (https://cast.nabuxai.com)"})
            with urllib.request.urlopen(req, timeout=16) as response:
                feed = json.load(response)["feed"]
            if feed.get("results"):
                return [int(row["id"]) for row in feed["results"]]
            if feed.get("entry"):
                return [int(row["id"]["attributes"]["im:id"]) for row in feed["entry"]]
        except (OSError, ValueError, KeyError, TypeError):
            pass
        finally:
            time.sleep(0.75)
    print(f"{country} unavailable")
    return []


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("destination", type=Path)
    target = parser.parse_args().destination
    snapshot = {"asOf": int(time.time()), "markets": {}}
    for market in MARKETS:
        ids = chart(market)
        if ids:
            snapshot["markets"][market] = ids
    if len(snapshot["markets"]) < 140:
        raise RuntimeError("Too few charts returned to replace the snapshot")
    target.write_text(json.dumps(snapshot), encoding="utf8")
