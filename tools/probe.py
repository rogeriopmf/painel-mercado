import sys, os, collections
sys.path.insert(0, os.getcwd())
import build as b
b.PREV = {}
d = b.section_distress()["items"]
print("TOTAL", len(d), collections.Counter(x["c"] for x in d), "foco", sum(x["f"] for x in d), "alta", sum(x["sc"] >= 70 for x in d))
for x in d[:30]:
    print("TOP", x["sc"], x["c"], "F" if x["f"] else "-", x["st"], "|", x["t"][:110], "|", x["s"])
