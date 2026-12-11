import sys, os, json, base64
sys.path.insert(0, os.getcwd())
import build as b
for rng, iv in (("10y", "1d"), ("10y", "1wk"), ("max", "1mo"), ("5y", "1d")):
    try:
        pts, _ = b.yahoo_hist("IFIX.SA", rng, iv)
        print("YAHOO", rng, iv, len(pts), pts[:1], pts[-1:])
    except Exception as e:
        print("YAHOO", rng, iv, "ERR", e)
for y in (2016, 2023):
    q = base64.b64encode(json.dumps({"index": "IFIX", "language": "pt-br", "year": str(y)}).encode()).decode()
    for path in ("GetDownloadForYear", "GetPortfolioDay"):
        try:
            raw = b.get("https://sistemaswebb3-listados.b3.com.br/indexStatisticsProxy/IndexCall/" + path + "/" + q, timeout=40)
            print("B3", path, y, len(raw), raw[:300])
        except Exception as e:
            print("B3", path, y, "ERR", e)
