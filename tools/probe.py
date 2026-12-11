import sys, os
sys.path.insert(0, os.getcwd())
import build as b
p = b.b3_index("IFIX"); w = b.weekly(p)
print("IFIX", len(p), p[:2], p[-2:], "semanal", len(w), w[:1], w[-1:])
