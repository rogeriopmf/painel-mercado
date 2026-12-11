"""Painel de mercado (versao nuvem): coleta os dados e grava site/data.json.

Roda no GitHub Actions a cada 30 min. So usa a biblioteca padrao do Python.
Fontes: Yahoo Finance (FIIs, IFIX), CVM Dados Abertos (P/VP, PL, alavancagem),
AwesomeAPI (cambio), Banco Central SGS (Selic, IPCA), Tesouro Transparente (NTN-B),
RSS de Brazil Journal, Metro Quadrado, Valor, Pipeline e Valor Investe,
FNET/B3 (documentos dos FIIs e ofertas). Alertas vao para o painel e para o ntfy.
Se uma fonte falhar, mantem a secao da ultima versao publicada.
"""
import base64, csv, gzip, hashlib, html, io, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request, zipfile
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from xml.etree import ElementTree as ET

BRT = timezone(timedelta(hours=-3))
UA = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"}
PUBLISHED = os.environ.get("PUBLISHED_URL", "https://rogeriopmf.github.io/painel-mercado/data.json")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "site", "data.json")

# ticker -> CNPJ na CVM
FUNDS = {
    "HGLG11": "11.728.688/0001-47", "XPLG11": "26.502.794/0001-85", "BTLG11": "11.839.593/0001-09",
    "VILG11": "24.853.044/0001-22", "ALZR11": "28.737.771/0001-85", "BRCO11": "20.748.515/0001-81",
    "GGRC11": "26.614.291/0001-00", "TRXF11": "28.548.288/0001-52", "TRBL11": "16.671.412/0001-93",
}
NTNB_YEARS = [2035, 2045]
# (fonte, url do RSS, passa pelo filtro de real estate?)
FEEDS = [
    ("Brazil Journal", "https://braziljournal.com/feed/", False),
    ("Metro Quadrado", "https://metroquadrado.com/rss", False),
    ("Valor", "https://valor.globo.com/rss/valor/empresas", True),
    ("Valor", "https://valor.globo.com/rss/valor/financas", True),
    ("Pipeline", "https://pipelinevalor.globo.com/rss/pipelinevalor", False),
    ("Valor Investe", "https://valorinveste.globo.com/rss/valorinveste", False),
]
NEWS_MAX = 30
FILTRO = re.compile(
    r"imobili|im[oó]ve(l|is)|galp(ão|ao|ões|oes)|condom[ií]nios? log|parques? log|centros? de distribui|"
    r"fundos? imobili|\bFIIs?\b|incorporador|construtora|shopping|lajes? corporativ|aluguel|"
    r"sale.?(and.?)?lease.?back|built.?to.?suit|\bCRIs?\b|MCMV|Minha Casa|real estate|data cent|"
    r"loteament|retrofit|multifamily|hotelaria", re.I)


def get(url, timeout=40, tries=3, headers=None):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={**UA, **(headers or {})})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                body = r.read()
            # alguns servidores (ex.: Pipeline) mandam gzip mesmo sem pedido
            return gzip.decompress(body) if body[:2] == b"\x1f\x8b" else body
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(2 + 3 * i)
    raise last


def get_json(url, **kw):
    return json.loads(get(url, **kw).decode("utf-8"))


PREV = {}  # ultima versao publicada (preenchida em main)


def num(x):
    try:
        return float(str(x).replace(",", "."))
    except (TypeError, ValueError):
        return 0.0


def log(msg):
    print(msg, file=sys.stderr, flush=True)


# ----------------------------------------------------------------- Yahoo
def yahoo(symbol, rng="1y", events=True):
    url = f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?range={rng}&interval=1d" + ("&events=div" if events else "")
    r = get_json(url)["chart"]["result"][0]
    m = r["meta"]
    price = float(m["regularMarketPrice"])
    last_day = datetime.fromtimestamp(m["regularMarketTime"], BRT).date()
    prev = None
    ts = r.get("timestamp") or []
    cl = (r.get("indicators", {}).get("quote") or [{}])[0].get("close") or []
    for t, c in sorted(zip(ts, cl), reverse=True):
        if c is not None and datetime.fromtimestamp(t, BRT).date() < last_day:
            prev = float(c)
            break
    if prev is None:
        prev = float(m.get("chartPreviousClose") or price)
    divs = sorted((r.get("events") or {}).get("dividends", {}).values(), key=lambda d: d["date"])
    return price, prev, m["regularMarketTime"], divs


# ----------------------------------------------------------------- CVM (informe mensal de FII)
def cvm_fundamentals():
    now = datetime.now(BRT)
    years = [now.year] + ([now.year - 1] if now.month <= 3 else [])
    want = set(FUNDS.values())
    comp, ap = {}, {}
    for y in years:
        z = zipfile.ZipFile(io.BytesIO(get(f"https://dados.cvm.gov.br/dados/FII/DOC/INF_MENSAL/DADOS/inf_mensal_fii_{y}.zip", timeout=120)))
        for name, store in ((f"inf_mensal_fii_complemento_{y}.csv", comp), (f"inf_mensal_fii_ativo_passivo_{y}.csv", ap)):
            with z.open(name) as fh:
                for row in csv.DictReader(io.TextIOWrapper(fh, encoding="latin-1"), delimiter=";"):
                    cn = row.get("CNPJ_Fundo_Classe")
                    if cn not in want:
                        continue
                    key = (cn, row["Data_Referencia"])
                    if key not in store or int(row.get("Versao") or 0) >= int(store[key].get("Versao") or 0):
                        store[key] = row
    out = {}
    for t, cn in FUNDS.items():
        refs = sorted(d for (c, d) in comp if c == cn)
        if not refs:
            continue
        ref = refs[-1]
        c = comp[(cn, ref)]
        a = ap.get((cn, ref))
        pl = num(c.get("Patrimonio_Liquido"))
        debt = (num(a.get("Obrigacoes_Aquisicao_Imoveis")) + num(a.get("Obrigacoes_Securitizacao_Recebiveis"))) if a else None
        out[t] = {
            "vp": num(c.get("Valor_Patrimonial_Cotas")),
            "pl": pl,
            "alav": round(debt / pl * 100, 1) if debt is not None and pl > 0 else None,
            "ref": datetime.strptime(ref, "%Y-%m-%d").strftime("%m/%y"),
        }
    return out


def section_fiis():
    try:
        fund = cvm_fundamentals()
    except Exception as e:  # noqa: BLE001
        log(f"cvm: {e}")
        fund = {}
    rows, latest = [], 0
    year_ago = time.time() - 365 * 86400
    for t in FUNDS:
        row = {"t": t, "p": None, "c": None, "pvp": None, "dy": None, "dyr": None, "pl": None, "alav": None, "ref": None}
        try:
            p, prev, mt, divs = yahoo(f"{t}.SA")
            divs = [d for d in divs if d["date"] >= year_ago]
            row["p"] = round(p, 2)
            row["c"] = round((p / prev - 1) * 100, 2) if prev else None
            if divs:
                row["dy"] = round(sum(d["amount"] for d in divs) / p * 100, 1)
                row["dyr"] = round(divs[-1]["amount"] * 12 / p * 100, 1)
            latest = max(latest, mt)
        except Exception as e:  # noqa: BLE001
            log(f"yahoo {t}: {e}")
        f = fund.get(t)
        if f:
            if row["p"] and f["vp"]:
                row["pvp"] = round(row["p"] / f["vp"], 2)
            row["pl"] = round(f["pl"] / 1e9, 2)
            row["alav"], row["ref"] = f["alav"], f["ref"]
        rows.append(row)
    if not any(r["p"] for r in rows):
        raise RuntimeError("Yahoo nao respondeu para nenhum FII")
    ifix = None
    try:
        p, prev, _, _ = yahoo("IFIX.SA", rng="5d", events=False)
        ifix = {"v": round(p), "c": round((p / prev - 1) * 100, 2)}
        r = get_json("https://query1.finance.yahoo.com/v8/finance/chart/IFIX.SA?range=2mo&interval=1d")["chart"]["result"][0]
        cl = [c for c in (r.get("indicators", {}).get("quote") or [{}])[0].get("close") or [] if c is not None]
        ifix["s"] = [round(c) for c in cl[-22:]]
    except Exception as e:  # noqa: BLE001
        log(f"ifix: {e}")
    upd = datetime.fromtimestamp(latest, BRT).strftime("%d/%m %H:%M") if latest else "-"
    return {"rows": rows, "ifix": ifix, "upd": upd}


# ----------------------------------------------------------------- Cambio, Selic, IPCA
def section_macro():
    # Cambio: o celular busca direto na AwesomeAPI (os servidores do GitHub costumam levar erro 429).
    # Aqui e so uma reserva, para o caso de o celular nao conseguir.
    out = {}
    try:
        fx = []
        last = get_json("https://economia.awesomeapi.com.br/json/last/USD-BRL,EUR-BRL,GBP-BRL", tries=1)
        for name, pair, key in (("USD/BRL", "USD-BRL", "USDBRL"), ("EUR/BRL", "EUR-BRL", "EURBRL"), ("GBP/BRL", "GBP-BRL", "GBPBRL")):
            q = last[key]
            hist = get_json(f"https://economia.awesomeapi.com.br/json/daily/{pair}/22", tries=1)
            fx.append({"n": name, "v": round(num(q["bid"]), 4), "c": round(num(q["pctChange"]), 2),
                       "s": [round(num(h["bid"]), 4) for h in reversed(hist)]})
        out["fx"] = fx
    except Exception as e:  # noqa: BLE001
        log(f"cambio (reserva) indisponivel: {e}")
    today = datetime.now(BRT).date()

    def sgs(code, start):
        url = (f"https://api.bcb.gov.br/dados/serie/bcdata.sgs.{code}/dados?formato=json"
               f"&dataInicial={start:%d/%m/%Y}&dataFinal={today:%d/%m/%Y}")
        return [(datetime.strptime(x["data"], "%d/%m/%Y").date(), num(x["valor"])) for x in get_json(url)]

    try:
        sel = [x for x in sgs(432, today - timedelta(days=400)) if x[0] <= today]
        one_year = today - timedelta(days=365)
        ago = [v for d, v in sel if d <= one_year]
        out["selic"] = {"v": sel[-1][1], "ago": ago[-1] if ago else None}
    except Exception as e:  # noqa: BLE001
        log(f"selic: {e}")
    try:
        ip = sgs(13522, today - timedelta(days=500))[-13:]
        out["ipca"] = {"v": ip[-1][1], "ago": ip[0][1], "ref": ip[-1][0].strftime("%m/%y")}
    except Exception as e:  # noqa: BLE001
        log(f"ipca: {e}")
    # IGP-M e INCC acumulados em 12 meses (variacao mensal %, SGS 189 e 192)
    def acc12(code):
        v = sgs(code, today - timedelta(days=430))[-12:]
        if len(v) < 12:
            raise RuntimeError(f"sgs {code}: so {len(v)} meses")
        prod = 1.0
        for _, x in v:
            prod *= 1 + x / 100
        log(f"sgs {code} ultimos meses: {[x for _, x in v[-4:]]} -> 12m {round((prod - 1) * 100, 2)}%")
        return round((prod - 1) * 100, 2), v[-1][0].strftime("%m/%y")
    for key, code in (("igpm", 189), ("incc", 192)):
        try:
            val, ref = acc12(code)
            out[key] = {"v": val, "ref": ref}
        except Exception as e:  # noqa: BLE001
            log(f"{key}: {e}")
    # Projecoes do Focus (mediana, ultimo relatorio) para os proximos 3 anos
    try:
        years = [today.year + 1, today.year + 2, today.year + 3]
        base = "https://olinda.bcb.gov.br/olinda/servico/Expectativas/versao/v1/odata/ExpectativasMercadoAnuais"
        proj, ref = {}, None
        for ind in ("Selic", "IPCA", "IGP-M", "INCC"):
            flt = urllib.parse.quote(f"Indicador eq '{ind}' and baseCalculo eq 0")
            url = f"{base}?$filter={flt}&$orderby=Data%20desc&$top=40&$format=json&$select=Indicador,Data,DataReferencia,Mediana"
            rows = get_json(url).get("value", [])
            if not rows:
                log(f"focus: sem dados para {ind}")
                continue
            last = rows[0]["Data"]
            proj[ind] = {int(r["DataReferencia"]): round(float(r["Mediana"]), 2) for r in rows if r["Data"] == last and str(r["DataReferencia"]).isdigit()}
            ref = ref or datetime.strptime(last, "%Y-%m-%d").strftime("%d/%m")
            log(f"focus {ind} ({last}): {proj[ind]}")
        out["focus"] = {"years": years, "ref": ref, "p": {k: {str(y): v.get(y) for y in years} for k, v in proj.items()}}
    except Exception as e:  # noqa: BLE001
        log(f"focus: {e}")
    if not out:
        raise RuntimeError("macro sem dados")
    return out


# ----------------------------------------------------------------- NTN-B (Tesouro IPCA+)
TESOURO = {}


def section_ntnb():
    url = ("https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3/"
           "resource/796d2059-14e9-44e3-80c9-2d9e30b405c1/download/PrecoTaxaTesouroDireto.csv")
    raw = get(url, timeout=180).decode("latin-1")
    TESOURO["csv"] = raw
    series = {y: [] for y in NTNB_YEARS}
    for line in raw.splitlines():
        if not line.startswith("Tesouro IPCA+;"):
            continue
        p = line.split(";")
        y = int(p[1][-4:])
        if y in series:
            series[y].append((datetime.strptime(p[2], "%d/%m/%Y"), num(p[3])))
    items, ref = [], None
    for y in NTNB_YEARS:
        s = sorted(series[y])
        if len(s) < 2:
            continue
        ref = s[-1][0].strftime("%d/%m")
        items.append({"y": y, "r": s[-1][1], "bp": round((s[-1][1] - s[-2][1]) * 100), "s": [v for _, v in s[-22:]]})
    if not items:
        raise RuntimeError("NTN-B sem dados")
    return {"items": items, "ref": ref}


# ----------------------------------------------------------------- Noticias (RSS)
def clean_desc(d):
    d = html.unescape(re.sub(r"<[^>]+>", " ", d or ""))
    d = re.sub(r"\s+", " ", d).strip()
    return d[:600] + ("…" if len(d) > 600 else "")


def section_news():
    items = []
    for name, url, filt in FEEDS:
        try:
            root = ET.fromstring(get(url, timeout=30))
        except Exception as e:  # noqa: BLE001
            log(f"rss {url}: {e}")
            continue
        for it in root.iter("item"):
            title = (it.findtext("title") or "").strip()
            desc = it.findtext("description") or ""
            link = (it.findtext("link") or "").strip()
            if not title or not link.startswith("https://"):
                continue
            if filt and not FILTRO.search(title + " " + desc):
                continue
            try:
                ts = int(parsedate_to_datetime(it.findtext("pubDate")).timestamp() * 1000)
            except Exception:  # noqa: BLE001
                ts = 0
            items.append({"t": title, "s": name, "l": link, "a": ts, "d": clean_desc(desc)})
    seen, out = set(), []
    for x in sorted(items, key=lambda x: -x["a"]):
        if x["t"] in seen:
            continue
        seen.add(x["t"])
        out.append(x)
    if not out:
        raise RuntimeError("nenhum feed respondeu")
    deals = deals_from(out)
    return {"items": [{k: v for k, v in x.items() if k != "d"} for x in out[:NEWS_MAX]], "deals": deals}



# ----------------------------------------------------------------- radar (FNET)
FNET = "https://fnet.bmfbovespa.com.br/fnet/publico/"
FNET_H = {"X-Requested-With": "XMLHttpRequest"}
# categoria FNET -> rotulo curto (o resto, como informes e rendimentos, fica de fora)
CATS = {"Fato Relevante": "Fato relevante", "Comunicado ao Mercado": "Comunicado",
        "Oferta Pública de Distribuição de Cotas": "Oferta", "Atos de Deliberação do Administrador": "Ato do administrador",
        "Laudo de Avaliação (Conclusão de Negócio)": "Laudo de avaliação", "Assembleia": "Assembleia",
        "Oferta Pública de Aquisição de Cotas": "OPA"}
LOGIS = re.compile(r"LOG|INDUSTR|GALP|ARMAZ", re.I)
DEAL = re.compile(
    r"galp(ão|ao|ões|oes)|log[ií]stic|sale.?(and.?)?lease.?back|\bSLB\b|built.?to.?suit|\bBTS\b|"
    r"condom[ií]nios? (log|industr)|centros? de distribui|armaz[eé]ns?\b|\bindustria(l|is)\b|data ?cent|"
    r"Cajamar|Extrema|Louveira|Jundia[ií]|Itapevi|Embu das|Hortol[aâ]ndia|Cabreúva|Arujá|"
    r"(compra|adquire|aquisi[cç][aã]o|vende|venda).{0,50}(galp|portf[oó]lio (imobili|log)|ativos imobili|im[oó]veis (comerciais|corporativ|log|industr))|"
    r"\bFIIs?\b.{0,50}(compra|adquir|vend|emiss|capta)", re.I)


OFFER_DOC = re.compile(r"In[ií]cio|Aviso ao Mercado|Encerramento|Prospecto|Modifica|Comunicado|Resultado|Suspens|Cancel", re.I)


def fnet(**params):
    q = {"d": 0, "s": 0, "o[0][dataEntrega]": "desc", "tipoFundo": 1, **params}
    j = get_json(FNET + "pesquisarGerenciadorDocumentosDados?" + urllib.parse.urlencode(q), headers=FNET_H, timeout=40)
    return j.get("data") or []


def fnet_ts(s):
    try:
        return int(datetime.strptime(s.strip(), "%d/%m/%Y %H:%M").replace(tzinfo=BRT).timestamp() * 1000)
    except Exception:  # noqa: BLE001
        return 0


def short_name(n):
    n = re.sub(r"\s+", " ", n or "").strip()
    n = re.sub(r"^(FUNDO DE INVESTIMENTO IMOBILI[AÁ]RIO|FDO\.? INV\.? IMOB\.?)\s*[-–]?\s*(FII\b)?\s*[-–]?\s*", "", n, flags=re.I)
    n = re.sub(r"\s*[-–]?\s*RESP(ONSABILIDADE|\.)? LIMITADA.*$|\s*[-–]\s*RL$", "", n, flags=re.I)
    m = re.split(r"\s*[-–]?\s*\b(FUNDO DE INVESTIMENTO|FII\b|FDO\b)", n, maxsplit=1, flags=re.I)
    return (m[0].strip(" -–") or n)[:48]



# ----------------------------------------------------------------- resumos dos documentos (FNET -> texto -> regras)
# Resumo extrativo (primeiras frases do comunicado) e rotulo curto por regras: sem IA externa e sem custo.
BUDGET = {"txt": 16}  # documentos lidos por execucao (roda a cada 30 min); o que ja foi resumido fica guardado
SUMMARY_VER = 5

RULES = [  # (rotulo, regex) na ordem de prioridade; {n} vira "galpão" ou "imóvel"
    ("Cessão de direitos", r"\bcess[aã]o (onerosa|de direitos|dos direitos)"),
    ("Ação judicial", r"\b(ação (judicial|indenizatória|de despejo)|processo judicial|foi citado)"),
    ("Venda {n}", r"\b(venda|alienação|alienar|vendeu|alienou)\b"),
    ("Aquisição {n}", r"\b(aquisição|adquiri\w*|comprou)\b"),
    ("Incorporação de fundo", r"\bincorporação\b.{0,80}\bfundo"),
    ("Distrato inquilino", r"\b(desocupaç|rescis[aã]o|distrato|denúncia do contrato|devolução d[oa] (im[oó]vel|área|galp))"),
    ("Inadimplência inquilino", r"\binadimpl"),
    ("Revisão de aluguel", r"\b(revisional|revis[aã]o d[oe] (valor do )?aluguel|renegocia)"),
    ("Nova locação", r"\b(nova locação|novo contrato de locação|celebr\w+ (um )?contrato de locação|locação d[aeo] (área|galp|im[oó]vel))"),
    ("Emissão de cotas", r"\b(emissão de (novas )?cotas|oferta pública|\d+ª emissão)"),
    ("Amortização de cotas", r"\bamortiza"),
    ("Pré-pagamento de dívida", r"\b(pré-pagamento|liquidação antecipada)"),
    ("Reavaliação de ativos", r"\b(laudo de avaliação|reavalia|valor justo)"),
    ("Troca de gestor", r"\b(substituição d[oa] (gestor|administrador)a?|novo (gestor|administrador))"),
    ("Desdobramento de cotas", r"\b(desdobramento|grupamento)\b"),
    ("Obra ou expansão", r"\b(expansão|ampliação|obras?|construção|built.to.suit)\b"),
    ("Rendimentos", r"\b(rendimentos?|distribuição)\b"),
    ("Assembleia", r"\bassembleia\b"),
    ("Apresentação de resultados", r"\b(apresentação|teleconferência|webcast|live)\b.{0,60}\bresultado"),
    ("Vídeo da gestora", r"\bvídeo\b"),
]
UFS = "AC AL AM AP BA CE DF ES GO MA MG MS MT PA PB PE PI PR RJ RN RO RR RS SC SE SP TO".split()


def fnet_text(doc_id):
    raw = get(FNET + f"exibirDocumento?id={doc_id}&cvm=true", headers=FNET_H, timeout=60).strip()
    b = raw
    if not (b[:4] == b"%PDF" or b[:1] == b"<"):
        try:
            b = base64.b64decode(raw)
        except Exception:  # noqa: BLE001
            b = raw
    if b[:4] == b"%PDF":
        from pypdf import PdfReader
        rd = PdfReader(io.BytesIO(b))
        txt = "\n".join((pg.extract_text() or "") for pg in rd.pages[:8])
    else:
        txt = html.unescape(re.sub(r"<[^>]+>", " ", b.decode("utf-8", "ignore")))
    return re.sub(r"\s+", " ", txt).strip()[:20000]


def money(t):
    """Primeiro valor em reais, em formato curto: 'R$ 410 mi', 'R$ 1,2 bi'."""
    m = re.search(r"R\$\s?([\d.]+(?:,\d+)?)\s*(milh\w*|bilh\w*|mil\b)?", t)
    if not m:
        return ""
    try:
        v = float(m.group(1).replace(".", "").replace(",", "."))
    except ValueError:
        return ""
    v *= {"m": 1e6, "b": 1e9}.get((m.group(2) or "x")[0], 1) if m.group(2) and m.group(2) != "mil" else (1e3 if m.group(2) == "mil" else 1)
    if v >= 1e9:
        return "R$ " + f"{v / 1e9:.1f}".rstrip("0").rstrip(".").replace(".", ",") + " bi"
    if v >= 1e6:
        return "R$ " + f"{v / 1e6:.0f}" + " mi"
    return ""


def rule_summary(txt):
    """Devolve (rotulo curto, resumo de 2 a 3 frases)."""
    body = txt
    r = re.search(r"\bRESUMO\b\s*", body[:1500])
    if r:  # alguns administradores ja trazem um resumo pronto
        body = body[r.end():]
    else:
        m = re.search(r"(vem,? (a público|por meio d\w+|pelo presente)|comunica\w*|informa\w*|torna público|esclarece)", body[:2500], re.I)
        if m:
            body = body[m.start():]
            q = re.search(r"(\bque\s*:?|em geral\s*:|seguinte\s*:)\s+", body[:260])
            if q:  # "vem a publico informar ... que o Fundo celebrou" -> "O Fundo celebrou"
                body = body[q.end():]
        else:  # pula o cabecalho em maiusculas (nome do fundo, CNPJ, titulo)
            h = re.match(r"(?:[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9\-–/.,:()º°ª\"“”]+\s+){5,}", body)
            if h:
                body = body[h.end():]
    body = body[:1].upper() + body[1:]
    # tira numeros por extenso entre parenteses: "R$ 35.931.641,15 (trinta e cinco milhoes, ...)" -> "R$ 35.931.641,15"
    body = re.sub(r"\s*\((?=[^)]{6,200}\))[^)0-9]*\b(mil|milh|bilh|reais|centavos|por cento|inteiros|metros|um|dois|três|cinco|dez|cem)\w*[^)0-9]*\)", "", body, flags=re.I)
    body = re.sub(r"\s+([,.;)])", r"\1", body)
    sents = re.split(r"(?<=[.;])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ(\"“])", body)
    keep, size = [], 0
    for sn in sents:
        sn = sn.strip()
        if len(sn) < 25 or (re.search(r"(CNPJ|inscrit\w+ no|Rua |Avenida |CEP |www\.|@)", sn) and len(sn) < 200):
            continue
        keep.append(sn[:380] + ("…" if len(sn) > 380 else ""))
        size += len(keep[-1])
        if len(keep) == 3 or size > 650:
            break
    resumo = " ".join(keep) or txt[:500]
    # rotulo: o fato citado primeiro no texto informativo (rendimentos e assembleia so se nao houver outro)
    focus = re.sub(r"compra e venda", "compromisso", body[:1800], flags=re.I)
    hits = []
    for i, (lb, rx) in enumerate(RULES):
        mm = re.search(rx, focus, re.I)
        if mm:
            hits.append((lb in ("Rendimentos", "Assembleia", "Obra ou expansão"), mm.start(), i, lb))
    label = min(hits)[3] if hits else ""
    noun = "galpão" if re.search(r"galp", focus, re.I) else "portfólio" if re.search(r"portf[oó]lio", focus[:600], re.I) else "imóvel"
    label = label.replace("{n}", noun)
    if label:
        ufs = []
        for u in re.findall(r"(?:[(/–-]\s*|\bde |\bem )(" + "|".join(UFS) + r")\b", resumo):
            if u not in ufs:
                ufs.append(u)
        val = money(resumo)
        tail = []
        base = label.split()[0]
        if ufs and base in ("Venda", "Aquisição", "Distrato", "Nova", "Obra"):
            tail.append(" e ".join(ufs[:2]))
        elif val and base in ("Venda", "Aquisição", "Emissão", "Pré-pagamento"):
            tail.append(val)
        label = (label + " " + " ".join(tail)).strip()
    return label, resumo


def summarize(items, old):
    """Preenche q (rotulo curto) e r (resumo). Reaproveita o que ja foi feito; le poucos documentos por execucao."""
    prev = {x["id"]: x for x in old if x.get("r") and x.get("sv") == SUMMARY_VER}
    for x in items:
        o = prev.get(x["id"])
        if o:
            x.update({k: o[k] for k in ("q", "r", "sv") if k in o})
            continue
        if BUDGET["txt"] <= 0:
            continue
        BUDGET["txt"] -= 1
        try:
            txt = fnet_text(x["id"])
        except Exception as e:  # noqa: BLE001
            log(f"texto {x['id']}: {e}")
            continue
        if len(txt) < 40:
            continue
        x["q"], x["r"] = rule_summary(txt)
        x["sv"] = SUMMARY_VER


def section_radar():
    now = int(time.time() * 1000)
    docs, ok = [], 0
    for t, cnpj in FUNDS.items():
        try:
            rows = fnet(l=25, cnpjFundo=re.sub(r"\D", "", cnpj))
            ok += 1
        except Exception as e:  # noqa: BLE001
            log(f"fnet {t}: {e}")
            continue
        for r in rows:
            cat = CATS.get((r.get("categoriaDocumento") or "").strip())
            tipo = (r.get("tipoDocumento") or "").strip()
            if not cat or r.get("status") != "AC":
                continue
            if cat == "Ato do administrador":
                if "Emiss" not in tipo:
                    continue
                cat, tipo = "Emissão de cotas", ""
            if tipo.startswith("Outros Comunicados"):
                tipo = ""
            a = fnet_ts(r.get("dataEntrega") or "")
            if a < now - 120 * 86400000:
                continue
            docs.append({"id": r["id"], "t": t, "c": cat, "d": tipo, "a": a,
                         "l": FNET + "visualizarDocumento?id=" + str(r["id"])})
    if not ok:
        raise RuntimeError("FNET nao respondeu")
    docs.sort(key=lambda x: -x["a"])

    offers = []
    try:
        seen = set()
        for r in fnet(l=150, idCategoriaDocumento=8):
            if r.get("status") != "AC" or not OFFER_DOC.search(r.get("tipoDocumento") or ""):
                continue
            name = (r.get("descricaoFundo") or "").strip()
            if name in seen:
                continue  # fica so o documento mais recente de cada fundo
            seen.add(name)
            a = fnet_ts(r.get("dataEntrega") or "")
            if a < now - 45 * 86400000:
                continue
            tk = re.sub(r"^FII\s+|;$", "", (r.get("informacoesAdicionais") or "").strip()).strip(" ;")
            offers.append({"id": r["id"], "n": short_name(name), "k": tk, "d": (r.get("tipoDocumento") or "").strip(),
                           "a": a, "g": bool(LOGIS.search(name)), "l": FNET + "visualizarDocumento?id=" + str(r["id"])})
    except Exception as e:  # noqa: BLE001
        log(f"fnet ofertas: {e}")
        offers = (PREV.get("radar") or {}).get("offers", [])
    docs, offers = docs[:40], offers[:40]
    pr = PREV.get("radar") or {}
    summarize(docs, pr.get("docs", []))
    summarize(offers, pr.get("offers", []))
    return {"docs": docs, "offers": offers}


def deals_from(items):
    """Noticias de negocio (galpao, SLB, BTS, logistica...), acumuladas por 21 dias."""
    now = int(time.time() * 1000)
    old = (PREV.get("news") or {}).get("deals", [])
    out, seen = [], set()
    for x in sorted(items + old, key=lambda x: -x["a"]):
        if x["l"] in seen or x["a"] < now - 21 * 86400000 or not DEAL.search(x["t"]):
            continue
        seen.add(x["l"])
        out.append(x)
    return out[:30]


# ----------------------------------------------------------------- radar de distress (RJ, falencia, credito, venda de imoveis)
DIST_Q = [
    '"recuperação judicial"', '"recuperação extrajudicial"', 'falência empresa', '"massa falida" imóvel',
    '"unidade produtiva isolada"', '"leilão judicial" galpão OR fábrica OR imóvel', '"venda de ativos" empresa',
    'desinvestimento imóveis', '"sale and leaseback" OR "sale-leaseback"', 'rebaixa rating empresa',
    'waiver covenant debêntures', '"reestruturação de dívida"', 'galpão OR fábrica "à venda" empresa dívida',
]
DIST_CAT = [  # (coluna, regex) - o primeiro que casar define a coluna
    ("leilao", r"leil[aã]o|\bUPIs?\b|unidade produtiva isolada|hasta p[uú]blica"),
    ("rj", r"recupera[cç][aã]o (judicial|extrajudicial)|\bRJ\b|fal[eê]ncia|massa falida|autofal[eê]ncia|convola"),
    ("venda", r"venda de ativos|desinvest|aliena[cç][aã]o d[eoa]s? (im[oó]ve|ativo|galp|f[aá]brica|unidade|planta|terreno)|sale.?(and.?)?lease.?back|\bSLB\b|desmobiliz|asset.?light|monetiz\w+ (de )?ativos|vend\w* (sua |seu |a |o |de )?(galp|f[aá]brica|im[oó]ve|planta|terreno|unidade|ativos)"),
    ("credito", r"rebaix\w*|rating|waiver|covenant|calote|default|inadimpl|reestrutura\w* d[ea] d[ií]vida|renegocia\w*|vencimento antecipado|credores|alavancagem"),
]
DIST_BASE = {"leilao": 40, "rj": 35, "venda": 35, "credito": 22}
DIST_IMOVEL = re.compile(r"galp(ão|ao|ões|oes)|armaz[eé]m|centros? de distribui|\bCDs?\b|f[aá]brica|plantas? (industrial|fabril)|\bplanta\b|im[oó]ve(l|is)|terrenos?|unidades? (industrial|fabril|produtiva)|frigor[ií]fico|usina|silos?|parque industrial|complexo industrial", re.I)
DIST_FOCO = re.compile(r"log[ií]stic|industr|frigor|transport|armaz|agro|fertiliz|sider|metal[uú]rg|qu[ií]mic|papel|celulose|cer[aâ]mic|t[eê]xti|autope|distribuidora|atacad|frio|cold|porto|portu[aá]ri|f[aá]brica|usina|cal[cç]ad|\bm[oó]veis\b|embalag|aliment|bebid|pl[aá]stic|madeir|minera", re.I)
DIST_SETOR = [("logística", r"log[ií]stic|transport|armaz|porto|portu[aá]ri|frio|cold"), ("indústria", r"industr|f[aá]brica|sider|metal[uú]rg|qu[ií]mic|papel|celulose|cer[aâ]mic|t[eê]xti|autope|pl[aá]stic|madeir|embalag"),
              ("agro e alimentos", r"agro|fertiliz|frigor|usina|aliment|bebid|gr[aã]os|cana"), ("varejo", r"varej|lojas?|supermerc|atacad|shopping"),
              ("saúde", r"hospital|sa[uú]de|cl[ií]nica|laborat"), ("educação", r"educa|faculdade|universidade|escola"), ("imobiliário", r"incorporador|construtora|imobili")]


DIST_NOISE = re.compile(r"\b(apartamento|casa|resid[eê]ncia|residencial|im[oó]ve(l|is) rura(l|is)|fazenda|ve[ií]culos?|carros?|motos?|joias)\b", re.I)
DIST_STAT = re.compile(r"pedidos de (recupera[cç][aã]o judicial|fal[eê]ncia).{0,50}(dispar|cresc|sobe|alta|recorde|aument|ca[ií]|recua|acumul)|(alta|aumento|recorde|n[uú]mero) (de|nos|dos) pedidos|empresas em recupera|serasa experian|indicador de", re.I)
DIST_DEBT = re.compile(r"d[ií]vidas?|endivid|alavanc|credores|reduzir (a )?d[ií]vida|desalavanc", re.I)


DIST_OFF = re.compile(r"fra[cç][oõ]es|grupamento|delegacia|pol[ií]cia|\bpres[oa]s?\b", re.I)


def dist_score(text):
    cat = next((c for c, rx in DIST_CAT if re.search(rx, text, re.I)), None)
    if not cat:
        return None
    why, sc = [], DIST_BASE[cat]
    why.append({"leilao": "Leilão ou UPI", "rj": "Recuperação judicial ou falência", "venda": "Estratégia de venda de ativos", "credito": "Pressão de crédito"}[cat])
    if DIST_STAT.search(text):  # estatistica do mercado, sem empresa especifica: so informativo
        return {"c": cat, "sc": 15, "f": False, "why": ["dado geral de mercado, sem empresa específica"], "st": ""}
    if DIST_OFF.search(text):  # leilao de fracoes de acoes, caso policial etc.: fica so como registro
        return {"c": cat, "sc": 10, "f": False, "why": ["não envolve venda de imóvel"], "st": ""}
    if cat == "leilao" and not DIST_IMOVEL.search(text):
        sc -= 15; why.append("leilão sem imóvel citado (peso menor)")
    if DIST_NOISE.search(text) and not DIST_FOCO.search(text):
        sc -= 20; why.append("ativo residencial, rural ou não imobiliário (peso menor)")
    if cat != "rj" and DIST_DEBT.search(text):
        sc += 10; why.append("menciona dívida ou credores")
    if DIST_IMOVEL.search(text):
        sc += 25; why.append("cita imóvel (" + DIST_IMOVEL.search(text).group(0).lower() + ")")
    foco = bool(DIST_FOCO.search(text))
    if foco:
        sc += 15; why.append("setor industrial ou logístico")
    m = money(text)
    if m and (" bi" in m or int(re.sub(r"\D", "", m.split(",")[0]) or 0) >= 100):
        sc += 10; why.append("valor relevante (" + m + ")")
    setor = next((n for n, rx in DIST_SETOR if re.search(rx, text, re.I)), "")
    return {"c": cat, "sc": max(5, min(100, sc)), "f": foco, "why": why, "st": setor}


def google_news(q):
    url = "https://news.google.com/rss/search?" + urllib.parse.urlencode({"q": q + " when:14d", "hl": "pt-BR", "gl": "BR", "ceid": "BR:pt-419"})
    root = ET.fromstring(get(url, timeout=30))
    out = []
    for it in root.iter("item"):
        t = (it.findtext("title") or "").strip()
        src = (it.find("source").text if it.find("source") is not None else "") or ""
        if src and t.endswith(" - " + src):
            t = t[: -len(src) - 3]
        try:
            a = int(parsedate_to_datetime(it.findtext("pubDate")).timestamp() * 1000)
        except Exception:  # noqa: BLE001
            a = int(time.time() * 1000)
        out.append({"t": t, "s": src or "Google Notícias", "l": (it.findtext("link") or "").strip(), "a": a, "d": clean_desc(it.findtext("description"))})
    return out


def cvm_ipe():
    """Fatos relevantes e comunicados de companhias abertas (CVM, dados abertos) dos ultimos 30 dias."""
    y = datetime.now(BRT).year
    z = zipfile.ZipFile(io.BytesIO(get(f"https://dados.cvm.gov.br/dados/CIA_ABERTA/DOC/IPE/DADOS/ipe_cia_aberta_{y}.zip", timeout=120)))
    rows = list(csv.DictReader(io.StringIO(z.read(z.namelist()[0]).decode("latin-1")), delimiter=";"))
    lim, out = datetime.now(BRT).date() - timedelta(days=30), []
    for r in rows:
        if r.get("Categoria") not in ("Fato Relevante", "Comunicado ao Mercado"):
            continue
        try:
            d = datetime.strptime(r["Data_Entrega"][:10], "%Y-%m-%d").date()
        except Exception:  # noqa: BLE001
            continue
        if d < lim:
            continue
        name = r.get("Nome_Companhia", "").strip()
        subj = (r.get("Assunto") or r.get("Tipo") or "").strip()
        out.append({"t": html.unescape(html.unescape(name + ": " + (subj or r["Categoria"]))), "s": "CVM · " + r["Categoria"], "l": r.get("Link_Download", ""),
                    "a": int(datetime(d.year, d.month, d.day, 12, tzinfo=BRT).timestamp() * 1000), "d": subj, "co": name})
    return out


def section_distress():
    now = int(time.time() * 1000)
    raw, ok = [], 0
    for q in DIST_Q:
        try:
            raw += google_news(q); ok += 1
        except Exception as e:  # noqa: BLE001
            log(f"google news {q}: {e}")
    try:
        raw += cvm_ipe(); ok += 1
    except Exception as e:  # noqa: BLE001
        log(f"cvm ipe: {e}")
    if not ok:
        raise RuntimeError("nenhuma fonte de distress respondeu")
    old = (PREV.get("distress") or {}).get("items", [])
    BAD_SRC = re.compile(r"instagram|facebook|youtube|tiktok|twitter|linkedin|threads|kwai", re.I)
    stop = set("de da do das dos e em a o as os para por com no na nos nas que um uma sua seu ao à".split())
    words = lambda t: {w for w in re.findall(r"\w{3,}", t.lower()) if w not in stop}
    seen, items, kept = set(), [], []
    for x in sorted(raw + old, key=lambda x: -x["a"]):
        key = re.sub(r"\W+", " ", x["t"].lower()).strip()[:90]
        if key in seen or x["a"] < now - 14 * 86400000 or BAD_SRC.search(x.get("s", "")):
            continue
        seen.add(key)
        # mesma noticia em varios veiculos: fica a primeira, com a contagem de fontes
        ws = words(x["t"])
        dup = next((k for k in kept if len(ws & k[0]) / max(1, min(len(ws), len(k[0]))) >= 0.6), None)
        if dup:
            dup[1]["n"] = dup[1].get("n", 1) + 1
            continue
        s = dist_score(x["t"] + " " + x.get("d", ""))  # sempre recalcula: mudanca de regra vale para o historico
        if not s:
            continue
        x.update(s)
        x["id"] = x.get("id") or hashlib.md5(key.encode("utf-8")).hexdigest()[:10]
        x["n"] = 1
        kept.append((ws, x))
        items.append(x)
    items.sort(key=lambda x: (-x["sc"], -x["a"]))
    return {"items": items[:160]}


# ----------------------------------------------------------------- alertas (painel + ntfy no celular)
NTFY_TOPIC = os.environ.get("NTFY_TOPIC", "").strip()


def ntfy(x):
    if not NTFY_TOPIC:
        return
    body = {"topic": NTFY_TOPIC, "title": x["t"], "message": x["m"], "tags": [x.get("i", "bell")],
            "priority": x.get("p", 3)}
    if x.get("l"):
        body["click"] = x["l"]
    try:
        req = urllib.request.Request("https://ntfy.sh/", data=json.dumps(body).encode("utf-8"),
                                     headers={"Content-Type": "application/json", **UA})
        urllib.request.urlopen(req, timeout=20).read()
    except Exception as e:  # noqa: BLE001
        log(f"ntfy: {e}")


def br(v, d=2):
    return "–" if v is None else f"{v:,.{d}f}".replace(",", "X").replace(".", ",").replace("X", ".")


def section_alerts(data):
    now = int(time.time() * 1000)
    pa = PREV.get("alerts")
    first = pa is None  # primeira execucao: so registra o estado, sem disparar uma enxurrada
    pa = pa or {}
    sent = {k: v for k, v in (pa.get("sent") or {}).items() if v > now - 10 * 86400000}
    items = [x for x in (pa.get("items") or []) if x["a"] > now - 7 * 86400000]
    new = []

    def add(key, t, m, l=None, i="bell", p=3):
        if key in sent:
            return
        sent[key] = now
        new.append({"t": t, "m": m, "l": l, "i": i, "p": p, "a": now})

    fi, pf = data.get("fiis") or {}, {r["t"]: r for r in (PREV.get("fiis") or {}).get("rows", [])}
    day = (fi.get("upd") or "")[:5]
    for r in fi.get("rows", []):
        t, c, v = r["t"], r.get("c"), r.get("pvp")
        if c is not None and c <= -3:
            add(f"queda:{t}:{day}", f"{t} cai {br(c)}%", f"Cota R$ {br(r.get('p'))} · P/VP {br(v)} · DY {br(r.get('dy'), 1)}%",
                i="chart_with_downwards_trend", p=4)
        o = (pf.get(t) or {}).get("pvp")
        if o is not None and v is not None and o >= 0.8 > v:
            add(f"pvp:{t}:{day}", f"{t} com P/VP abaixo de 0,80", f"P/VP {br(v)} (antes {br(o)}) · cota R$ {br(r.get('p'))}",
                i="mag")
    ix = fi.get("ifix") or {}
    if ix.get("c") is not None and ix["c"] <= -1.5:
        add(f"ifix:{day}", f"IFIX cai {br(ix['c'])}%", f"IFIX em {br(ix.get('v'), 0)} pontos", i="chart_with_downwards_trend", p=4)

    nt, pn = data.get("ntnb") or {}, {x["y"]: x for x in (PREV.get("ntnb") or {}).get("items", [])}
    for x in nt.get("items", []):
        o = (pn.get(x["y"]) or {}).get("r")
        if o is None or x.get("r") is None:
            continue
        if o < 7.5 <= x["r"]:
            add(f"ntnb:{x['y']}:{nt.get('ref')}:up", f"NTN-B {x['y']} passa de 7,50%", f"Taxa IPCA+ {br(x['r'])}% ({nt.get('ref')})", i="chart_with_upwards_trend")
        elif o >= 7.5 > x["r"]:
            add(f"ntnb:{x['y']}:{nt.get('ref')}:dn", f"NTN-B {x['y']} volta abaixo de 7,50%", f"Taxa IPCA+ {br(x['r'])}% ({nt.get('ref')})", i="chart_with_downwards_trend")

    rd, pr = data.get("radar") or {}, PREV.get("radar")
    if pr is not None:
        old_docs = {d["id"] for d in pr.get("docs", [])}
        for d in rd.get("docs", []):
            if d["id"] not in old_docs and d["c"] in ("Fato relevante", "Emissão de cotas", "Oferta", "Laudo de avaliação", "OPA"):
                add(f"doc:{d['id']}", f"{d['t']}: {d['c']}" + (f" · {d['q']}" if d.get("q") else ""), d.get("r") or d.get("d") or "Novo documento no FNET", d["l"], i="page_facing_up", p=4)
        old_off = {d["id"] for d in pr.get("offers", [])}
        for d in rd.get("offers", []):
            if d["id"] not in old_off and d.get("g"):
                add(f"of:{d['id']}", f"Oferta de FII logístico: {d['n']}", d.get("d") or "Oferta de cotas", d["l"], i="moneybag")

    pd = PREV.get("distress")
    if pd is not None:
        old_ids = {x.get("id") for x in pd.get("items", [])}
        for x in (data.get("distress") or {}).get("items", []):
            if x.get("sc", 0) >= 70 and x["id"] not in old_ids:
                add(f"dist:{x['id']}", f"Distress {x['sc']}: {x['t'][:80]}", " · ".join(x.get("why", [])) + " · " + x.get("s", ""), x.get("l"), i="rotating_light", p=4)
    if first or (NTFY_TOPIC and not pa.get("on")):  # 1a execucao, ou celular recem-conectado
        new = [x for x in new if first is False and x["t"] != "Painel conectado"] if not first else []
        new.insert(0, {"t": "Painel conectado", "m": "Os alertas do painel de mercado vão chegar aqui.", "l": None, "i": "white_check_mark", "p": 3, "a": now})
    for x in new[:8]:
        ntfy(x)
    if new:
        log(f"alertas novos: {len(new)}")
    return {"items": (new + items)[:40], "sent": sent, "on": bool(NTFY_TOPIC)}

# ----------------------------------------------------------------- main
# ----------------------------------------------------------------- historico (janelas dos quadros)
HIST_OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "site", "hist.json")
HIST_URL = PUBLISHED.rsplit("/", 1)[0] + "/hist.json"
HIST_START = date(2016, 1, 1)
HIST_VER = 2  # mudar refaz o historico na proxima coleta


def weekly(pts):
    """[(date, valor)] -> ultimo valor de cada semana, como [dias desde 1970, valor]."""
    out = {}
    for d, v in sorted(pts):
        if d >= HIST_START and v is not None:
            out[d.isocalendar()[:2]] = (d, v)
    return [[(d - date(1970, 1, 1)).days, round(v, 4)] for d, v in out.values()]


def monthly(pts):
    out = {}
    for d, v in sorted(pts):
        if d >= HIST_START and v is not None:
            out[(d.year, d.month)] = (d, v)
    return [[(d - date(1970, 1, 1)).days, round(v, 4)] for d, v in out.values()]


def sgs_range(code, start):
    """SGS limita consultas diarias a 10 anos: busca em janelas de 5 anos."""
    today = datetime.now(BRT).date()
    pts, a = [], start
    while a <= today:
        b = min(date(a.year + 5, 1, 1) - timedelta(days=1), today)
        url = (f"https://api.bcb.gov.br/dados/serie/bcdata.sgs.{code}/dados?formato=json"
               f"&dataInicial={a:%d/%m/%Y}&dataFinal={b:%d/%m/%Y}")
        pts += [(datetime.strptime(x["data"], "%d/%m/%Y").date(), num(x["valor"])) for x in get_json(url, timeout=60)]
        a = b + timedelta(days=1)
    return pts


def yahoo_hist(sym, rng, interval):
    r = get_json(f"https://query1.finance.yahoo.com/v8/finance/chart/{sym}?range={rng}&interval={interval}&events=div")["chart"]["result"][0]
    ts = r.get("timestamp") or []
    cl = (r.get("indicators", {}).get("quote") or [{}])[0].get("close") or []
    pts = [(datetime.fromtimestamp(t, BRT).date(), c) for t, c in zip(ts, cl) if c is not None]
    divs = [(datetime.fromtimestamp(d["date"], BRT).date(), d["amount"]) for d in (r.get("events") or {}).get("dividends", {}).values()]
    return pts, sorted(divs)


def b3_index(idx):
    """Fechamentos diarios de um indice da B3 (o Yahoo so tem o IFIX de hoje), ano a ano desde 2016."""
    pts = []
    for y in range(HIST_START.year, datetime.now(BRT).year + 1):
        q = base64.b64encode(json.dumps({"index": idx, "language": "pt-br", "year": str(y)}).encode()).decode()
        j = get_json("https://sistemaswebb3-listados.b3.com.br/indexStatisticsProxy/IndexCall/GetPortfolioDay/" + q, timeout=40)
        rows = next((v for v in j.values() if isinstance(v, list) and v and isinstance(v[0], dict) and "day" in v[0]), [])
        for r in rows:
            for m in range(1, 13):
                v = r.get(f"rateValue{m}")
                if v:
                    try:
                        pts.append((date(y, m, int(r["day"])), float(v.replace(".", "").replace(",", "."))))
                    except ValueError:
                        pass
    if len(pts) < 100:
        raise RuntimeError("B3 sem historico")
    return pts


def ifix_stats(data, h):
    """Completa o quadro do IFIX: variacao em 12 meses e no ano, maxima e minima de 52 semanas."""
    ix, pts = (data.get("fiis") or {}).get("ifix"), (h.get("s", {}).get("ifix") or {}).get("p") or []
    if not ix or len(pts) < 60:
        return
    today = (datetime.now(BRT).date() - date(1970, 1, 1)).days
    v, y = ix["v"], datetime.now(BRT).year
    a12 = min(pts, key=lambda x: abs(x[0] - (today - 365)))[1]
    ytd = [x for x in pts if x[0] < (date(y, 1, 1) - date(1970, 1, 1)).days]
    last52 = [x[1] for x in pts if x[0] >= today - 364] + [v]
    ix["m12"] = round((v / a12 - 1) * 100, 1)
    if ytd:
        ix["ytd"] = round((v / ytd[-1][1] - 1) * 100, 1)
    ix["hi"], ix["lo"] = round(max(last52)), round(min(last52))
    if len(ix.get("s") or []) < 5:  # Yahoo sem serie do IFIX: mini grafico com as ultimas 26 semanas da B3
        ix["s"] = [round(x[1]) for x in pts[-26:]] + [v]


def section_hist():
    """Historico desde 2016 (semanal; Selic e IPCA mensais) e 12 meses dos FIIs. Refeito 1 vez por dia."""
    try:
        old = get_json(HIST_URL + "?t=" + str(int(time.time())), tries=1)
    except Exception:  # noqa: BLE001
        old = {}
    if old.get("v") == HIST_VER and old.get("gen", 0) > (time.time() - 20 * 3600) * 1000 and old.get("s"):
        return old, "reaproveitado"
    s = dict(old.get("s") or {})
    jobs = {
        "usd": lambda: {"n": "Dólar (USD/BRL)", "u": "R$", "dec": 4, "p": weekly(sgs_range(1, HIST_START))},
        "eur": lambda: {"n": "Euro (EUR/BRL)", "u": "R$", "dec": 4, "p": weekly(sgs_range(21619, HIST_START))},
        "selic": lambda: {"n": "Selic meta", "u": "%", "dec": 2, "p": monthly(sgs_range(432, HIST_START))},
        "ipca": lambda: {"n": "IPCA 12 meses", "u": "%", "dec": 2, "p": monthly(sgs_range(13522, HIST_START))},
        "ifix": lambda: {"n": "IFIX", "u": "pts", "dec": 0, "p": weekly(b3_index("IFIX"))},
    }
    for y in NTNB_YEARS:
        def nt(y=y):
            raw = TESOURO.get("csv") or get("https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3/"
                                            "resource/796d2059-14e9-44e3-80c9-2d9e30b405c1/download/PrecoTaxaTesouroDireto.csv", timeout=180).decode("latin-1")
            pts = []
            for line in raw.splitlines():
                if line.startswith("Tesouro IPCA+;") and line.split(";")[1].endswith(str(y)):
                    p = line.split(";")
                    pts.append((datetime.strptime(p[2], "%d/%m/%Y").date(), num(p[3])))
            return {"n": f"NTN-B {y} (IPCA+)", "u": "%", "dec": 2, "p": weekly(pts)}
        jobs[f"ntnb{y}"] = nt
    for t in FUNDS:
        def fii(t=t):
            pts, divs = yahoo_hist(t + ".SA", "1y", "1d")
            return {"n": t, "u": "R$", "dec": 2, "p": [[(d - date(1970, 1, 1)).days, round(v, 2)] for d, v in pts],
                    "div": [[(d - date(1970, 1, 1)).days, round(v, 4)] for d, v in divs]}
        jobs["fii:" + t] = fii
    bad = []
    for k, fn in jobs.items():
        try:
            v = fn()
            if not v["p"]:
                raise RuntimeError("vazio")
            s[k] = v
        except Exception as e:  # noqa: BLE001
            bad.append(k)
            log(f"historico {k}: {e}")
    if not s:
        raise RuntimeError("nenhuma serie")
    return {"v": HIST_VER, "gen": int(time.time() * 1000) if len(bad) < len(jobs) else old.get("gen", 0), "s": s}, ("falhas: " + ",".join(bad) if bad else "ok")


def main():
    global PREV
    try:
        prev = get_json(PUBLISHED + "?t=" + str(int(time.time())), tries=1)
    except Exception:  # noqa: BLE001
        prev = {}
    PREV = prev
    data = {"generated": int(time.time() * 1000)}
    for key, fn in (("fiis", section_fiis), ("macro", section_macro), ("ntnb", section_ntnb), ("news", section_news), ("radar", section_radar), ("distress", section_distress)):
        t0 = time.time()
        try:
            data[key] = fn()
            for sub, val in (prev.get(key) or {}).items():
                data[key].setdefault(sub, val)
            data[key]["at"] = int(time.time() * 1000)
            log(f"ok {key} ({time.time() - t0:.1f}s)")
        except Exception as e:  # noqa: BLE001
            log(f"FALHOU {key}: {e} -> mantendo a versao anterior")
            if key in prev:
                data[key] = prev[key]
    try:
        data["alerts"] = section_alerts(data)
    except Exception as e:  # noqa: BLE001
        log(f"FALHOU alertas: {e}")
        if "alerts" in prev:
            data["alerts"] = prev["alerts"]
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    try:
        t0 = time.time()
        h, how = section_hist()
        with open(HIST_OUT, "w", encoding="utf-8") as fh:
            json.dump(h, fh, ensure_ascii=False, separators=(",", ":"))
        ifix_stats(data, h)
        log(f"historico {how} ({time.time() - t0:.1f}s)")
    except Exception as e:  # noqa: BLE001
        log(f"FALHOU historico: {e}")
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, separators=(",", ":"))
    log(f"gravado {OUT}")


if __name__ == "__main__":
    main()
