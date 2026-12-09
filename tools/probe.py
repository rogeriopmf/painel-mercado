import json, io, zipfile, csv, re, urllib.request, gzip, collections
UA={"User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36","X-Requested-With":"XMLHttpRequest"}
def get(u):
    with urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=90) as r: b=r.read()
    return gzip.decompress(b) if b[:2]==b"\x1f\x8b" else b
B="https://fnet.bmfbovespa.com.br/fnet/publico/pesquisarGerenciadorDocumentosDados?d=0&s=0&l=3&o%5B0%5D%5BdataEntrega%5D=desc&tipoFundo=1"
for c in range(1,16):
    try:
        j=json.loads(get(B+"&idCategoriaDocumento=%d"%c)); print("CAT",c,j.get("recordsTotal"),[ (r["categoriaDocumento"],r["tipoDocumento"]) for r in j["data"][:3]])
    except Exception as e: print("CAT",c,"ERR",e)
try:
    z=zipfile.ZipFile(io.BytesIO(get("https://dados.cvm.gov.br/dados/OFERTA/DISTRIB/DADOS/oferta_distribuicao.zip")))
    for n in z.namelist():
        t=z.read(n).decode("latin1"); rows=list(csv.DictReader(io.StringIO(t),delimiter=";"))
        print("FILE",n,len(rows)); print(list(rows[0].keys()))
        fii=[r for r in rows if re.search("imobili",(r.get("Tipo_Ativo","")+r.get("Valor_Mobiliario","")+r.get("Nome_Emissor","")),re.I)]
        print("fii rows",len(fii))
        k=[x for x in rows[0].keys() if "Data" in x]; print(k)
        for r in sorted(fii,key=lambda r:max(r.get(x) or "" for x in k),reverse=True)[:3]: print(json.dumps(r,ensure_ascii=False)[:2500])
except Exception as e: print("OFERTA ERR",e)
