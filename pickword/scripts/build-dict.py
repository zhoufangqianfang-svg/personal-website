"""从 ECDICT 全量 CSV 里裁出常用词，生成前端用的压缩词典。

用法：python scripts/build-dict.py
输出：public/dict/ecdict.json.gz
"""

import csv
import gzip
import json
import os
import re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCE = os.path.join(ROOT, "data", "ecdict.csv")
TARGET = os.path.join(ROOT, "public", "dict", "ecdict.json.gz")

WORD_RE = re.compile(r"^[A-Za-z][A-Za-z'\-]*$")
LIMIT = 45000

entries = {}

with open(SOURCE, encoding="utf-8", newline="") as handle:
    reader = csv.DictReader(handle)
    for row in reader:
        word = (row.get("word") or "").strip()
        translation = (row.get("translation") or "").strip()
        if not word or not translation:
            continue
        if not WORD_RE.match(word):
            continue

        def rank(value):
            try:
                number = int(value or 0)
            except ValueError:
                number = 0
            return number if number > 0 else 10**9

        bnc = rank(row.get("bnc"))
        frq = rank(row.get("frq"))
        best = min(bnc, frq)
        oxford = (row.get("oxford") or "") == "1"
        try:
            collins = int(row.get("collins") or 0)
        except ValueError:
            collins = 0

        if best == 10**9 and not oxford and collins == 0:
            continue

        key = word.lower()
        previous = entries.get(key)
        if previous and previous["rank"] <= best:
            continue

        entries[key] = {
            "rank": best,
            "oxford": oxford,
            "collins": collins,
            "w": key,
            "p": (row.get("phonetic") or "").strip(),
            "t": translation.replace("\r", ""),
            "f": (row.get("exchange") or "").strip(),
        }

ordered = sorted(
    entries.values(),
    key=lambda item: (not item["oxford"], item["rank"], -item["collins"]),
)[:LIMIT]

payload = [
    {
        "w": item["w"],
        "p": item["p"],
        "t": item["t"],
        "f": item["f"],
    }
    for item in ordered
]

os.makedirs(os.path.dirname(TARGET), exist_ok=True)
with gzip.open(TARGET, "wt", encoding="utf-8", compresslevel=9) as handle:
    json.dump(payload, handle, ensure_ascii=False, separators=(",", ":"))
    handle.write("\n")

print("entries:", len(payload))
print("size:", os.path.getsize(TARGET))
