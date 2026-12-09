import json, io, zipfile, csv, re, urllib.request, gzip
UA={"User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36","X-Requested-With":"XMLHttpRequest"}
def get(u):
    with urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=60) as r: b=r.read()
    return gzip.decompress(b) if b[:2]==b"\x1f\x8b" else b
for u in ["https://fnet.bmfbovespa.com.br/fnet/publico/pesquisarGerenciadorDocumentosDados?d=0&s=0&l=15&o%5B0%5D%5BdataEntrega%5D=desc&tipoFundo=1&cnpjFundo=11728688000147",
          "https://fnet.bmfbovespa.com.br/fnet/publico/pesquisarGerenciadorDocumentosDados?d=0&s=0&l=5&o%5B0%5D%5BdataEntrega%5D=desc&tipoFundo=1&idCategoriaDocumento=6"]:
    try:
        j=json.loads(get(u)); print("FNET total",j.get("recordsTotal")); 
        for r in j["data"][:15]: print({k:r.get(k) for k in ("id","descricaoFundo","categoriaDocumento","tipoDocumento","especieDocumento","dataEntrega","dataReferencia","status","informacoesAdicionais")})
    except Exception as e: print("FNET ERR",u,e)
try:
    d=get("https://dados.cvm.gov.br/dados/OFERTA/DISTRIB/DADOS/").decode("latin1"); print(re.findall(r'href="([^"]+\.(?:zip|csv))"',d))
except Exception as e: print("DIR ERR",e)
try:
    z=zipfile.ZipFile(io.BytesIO(get("https://dados.cvm.gov.br/dados/OFERTA/DISTRIB/DADOS/oferta_resolucao_160.zip")))
    for n in z.namelist():
        t=z.read(n).decode("latin1"); rows=list(csv.DictReader(io.StringIO(t),delimiter=";"))
        print("FILE",n,len(rows)); print(list(rows[0].keys()))
        fii=[r for r in rows if re.search("imobili",json.dumps(r,ensure_ascii=False),re.I)]
        print("fii rows",len(fii))
        for r in sorted(fii,key=lambda r:r.get("Data_Registro") or r.get("Data_requerimento") or "",reverse=True)[:4]: print(json.dumps(r,ensure_ascii=False)[:1500])
except Exception as e: print("OFERTA ERR",e)
