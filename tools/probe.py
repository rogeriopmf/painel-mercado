import sys, os
sys.path.insert(0, os.getcwd())
import build as b
b.PREV = {}
b.BUDGET["txt"] = 40
r = b.section_radar()
for x in r["docs"][:25]:
    print("DOC", x["t"], "|", x["c"], "|", x.get("q"), "|", (x.get("r") or "")[:220].replace("\n", " "))
for x in r["offers"][:8]:
    print("OFF", x["n"], "|", x.get("d"), "|", x.get("q"), "|", (x.get("r") or "")[:160])
