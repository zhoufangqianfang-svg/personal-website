import gzip
import json
import os

path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "public", "dict", "ecdict.json.gz")
with gzip.open(path, "rt", encoding="utf-8") as handle:
    data = json.load(handle)

index = {entry["w"]: entry for entry in data}
for word in ["adventure", "window", "learning", "children", "strange", "photograph"]:
    print(word, "=>", index.get(word))

print("total:", len(data))
print("bytes:", os.path.getsize(path))
