"""Agregação de empenhos do TCE-RS, sem publicar CPFs ou histórico livre."""
import argparse,csv,datetime as dt,io,json,re,zipfile
from collections import Counter,defaultdict
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import Request,urlopen
from detail import ORGS,GROUPS,category,cents,orgs

ROOT=Path(__file__).resolve().parents[1]/"site"
BASE="https://dados.tce.rs.gov.br/dados/municipal/empenhos"
CONTRACTS="https://dados.tce.rs.gov.br/dados/licitacon/contrato/orgao"
OPS={"E":0,"L":1,"P":2}
FIELDS=["vl_empenho","vl_liquidacao","vl_pagamento"]
def download(url):
    with urlopen(Request(url,headers={"User-Agent":"RioGrandeEmNumeros/1.0 (public data)"}),timeout=15) as r:
        raw=r.read(35_000_001)
    if len(raw)>35_000_000:raise ValueError("Arquivo acima do limite")
    return raw
def read_rows(raw,name=None):
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        member=z.getinfo(name or z.namelist()[0])
        if member.file_size>180_000_000:raise ValueError("CSV acima do limite")
        with io.TextIOWrapper(z.open(member),encoding="utf-8-sig",newline="") as f:
            yield from csv.DictReader(f)
@lru_cache(maxsize=150000)
def corporate_id(raw):
    if not raw or not re.fullmatch(r"\d{1,14}",raw):return None
    s=raw.zfill(14)
    if len(set(s))==1:return None
    for pos,weights in [(12,[5,4,3,2,9,8,7,6,5,4,3,2]),(13,[6,5,4,3,2,9,8,7,6,5,4,3,2])]:
        val=sum(int(a)*b for a,b in zip(s,weights))%11
        if int(s[pos])!=(0 if val<2 else 11-val):return None
    return s
def clean(x):return " ".join((x or "").split())
def number(x):return str(int(x)) if x and x.isdecimal() else clean(x)
def meaningful(x):return x and x.strip("0 ")
def contract_key(org,x,upper=False):
    fields=("NR_CONTRATO","ANO_CONTRATO","NR_LICITACAO","ANO_LICITACAO","TP_INSTRUMENTO") if upper else ("nr_contrato","ano_contrato","nr_licitacao","ano_licitacao","tp_instrumento_contratual")
    return (org,*(number(x.get(k,"")) for k in fields))
def contract_map(read):
    matches=defaultdict(set)
    for org in ORGS:
        try:
            for x in read_rows(read(org),"contrato.csv"):
                if x["CD_ORGAO"]!=org or x["TP_DOCUMENTO"]!="J":continue
                c=corporate_id(x["NR_DOCUMENTO"]);link=x["LINK_LICITACON_CIDADAO"];p=urlparse(link)
                if c and p.scheme=="https" and p.hostname=="portal.tce.rs.gov.br" and p.path=="/aplicprod/f":
                    matches[(contract_key(org,x,True),c)].add(link)
        except Exception as exc:print("contratos",org,"indisponíveis:",type(exc).__name__,flush=True)
    return {k:next(iter(v)) for k,v in matches.items() if len(v)==1}
def collect(year,read,links=None):
    links=links or {}; keys=("areas","subfuncoes","secretarias","grupos","rubricas","projetos","links")
    dictionaries={k:[] for k in keys}; indexes={k:{} for k in keys}
    def idx(k,v):
        if v not in indexes[k]:indexes[k][v]=len(dictionaries[k]);dictionaries[k].append(v)
        return indexes[k][v]
    sources=[]; totals=defaultdict(lambda:[0,0,0]); records={}; names=defaultdict(Counter)
    for oi,org in enumerate(orgs(year)):
        months=set();receipts=set();count=0
        for x in read_rows(read(year,org)):
            count+=1
            if x["cd_orgao"]!=org or x["ano_recebimento"]!=str(year):raise ValueError("Ano ou órgão incorreto "+org)
            months.add(int(x["mes_recebimento"]));receipts.add(x["cd_recebimento"])
            if x["ano_empenho"]!=str(year) or x["ano_operacao"]!=str(year):continue
            elem=x["cd_elemento"]
            if not re.fullmatch(r"\d\.\d\.\d{2}\.\d{2}",elem):raise ValueError("Natureza inválida")
            if elem.split(".")[2]=="91":continue
            op=OPS.get(x["tipo_operacao"])
            if op is None:raise ValueError("Operação inválida")
            v=cents(x[FIELDS[op]] or "0")
            if not v:continue
            g=category(elem)
            a=idx("areas",(clean(x["cd_funcao"]).zfill(2),clean(x["ds_funcao"])))
            sub=idx("subfuncoes",(clean(x["cd_subfuncao"]).zfill(3),clean(x["ds_subfuncao"])))
            sec=idx("secretarias",clean(x["nome_orgao_orcamentario"]) or ORGS[org])
            gp=idx("grupos",(g,GROUPS[g]))
            totals[oi,a,sub,sec,gp][op]+=v
            c=corporate_id(x["cnpj_cpf"]) if x["tp_pessoa"]=="PJ" and g!="pessoal" else None
            if not c:continue
            name=clean(x["nm_credor"])
            if not name:continue
            names[c][name]+=1
            rub=idx("rubricas",(clean(x["cd_rubrica"]),clean(x["ds_rubrica"])))
            proj=idx("projetos",clean(x["nm_projeto"]));nr=clean(x["nr_empenho"])
            key=(c,oi,a,sub,sec,gp,rub,proj,nr)
            r=records.setdefault(key,["",set(),set(),[0,0,0]])
            date=x["dt_empenho"]
            if re.fullmatch(r"\d{4}-\d{2}-\d{2}",date) and (not r[0] or date<r[0]):r[0]=date
            r[3][op]+=v
            if meaningful(x["nr_contrato"]) and meaningful(x["ano_contrato"]):
                link=links.get((contract_key(org,x),c))
                r[1].add((number(x["nr_contrato"]),number(x["ano_contrato"]),idx("links",link) if link else -1))
            if meaningful(x["nr_licitacao"]) and meaningful(x["ano_licitacao"]):
                r[2].add((number(x["nr_licitacao"]),number(x["ano_licitacao"]),clean(x["mod_licitacao"])))
        if not count or len(months)!=1 or len(receipts)!=1 or not months<=set(range(1,13)):raise ValueError("Remessa incompleta ou múltipla "+org)
        sources.append({"codigo":org,"nome":ORGS[org],"mes":next(iter(months)),"url":f"{BASE}/{year}/{org}.csv.zip"})
    ids={c:i for i,c in enumerate(sorted(names))}
    rows=[[ids[key[0]],*key[1:],r[0],[list(x) for x in sorted(r[1])],[list(x) for x in sorted(r[2])],*r[3]] for key,r in records.items() if any(r[3])]
    totalrows=[[*key,*v] for key,v in totals.items() if any(v)]
    out={"ano":year,"coletado_em":dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),"fontes":sources,"empresas":[[c,names[c].most_common(1)[0][0]] for c in ids],**dictionaries,"registros":rows,"totais":totalrows}
    print(year,len(rows),"registros PJ",len(ids),"credores", "totais:",[sum(r[5+s] for r in totalrows)/100 for s in range(3)],"PJ:",[sum(r[12+s] for r in rows)/100 for s in range(3)],flush=True)
    return out
def save(path,obj):
    tmp=path.with_suffix(".tmp");tmp.write_text(json.dumps(obj,ensure_ascii=False,separators=(",",":")),encoding="utf-8");tmp.replace(path)
def make_index():
    years=[];history={}
    for path in sorted(ROOT.glob("fornecedores-[0-9][0-9][0-9][0-9].json")):
        d=json.loads(path.read_text(encoding="utf-8"));y=str(d["ano"])
        years.append({"ano":d["ano"],"mes":min(f["mes"] for f in d["fontes"]),"coletado_em":d["coletado_em"]})
        for r in d["registros"]:
            c=d["empresas"][r[0]][0];values=history.setdefault(c,{}).setdefault(y,[0,0,0])
            for j in range(3):values[j]+=r[12+j]
    save(ROOT/"fornecedores-indice.json",{"anos":years,"historico":history})
def refresh_suppliers(current_year):
    # Mais recente alternado com anterior; mantém as versões publicadas em caso de erro.
    y=current_year-(dt.date.today().toordinal()%2)
    if not (ROOT/f"fornecedores-{current_year}.json").exists():y=current_year
    path=ROOT/f"fornecedores-{y}.json"
    try:
        files={o:download(f"{BASE}/{y}/{o}.csv.zip") for o in orgs(y)}
        links=contract_map(lambda o:download(f"{CONTRACTS}/{o}.csv.zip"))
        d=collect(y,lambda yr,o:files[o],links)
        if path.exists():
            old=json.loads(path.read_text(encoding="utf-8"))
            previous={f["codigo"]:f["mes"] for f in old["fontes"]}
            if any(f["mes"]<previous.get(f["codigo"],0) for f in d["fontes"]):raise ValueError("Remessa anterior à publicada")
            # Quando o LicitaCon está indisponível, preserva links unívocos já validados.
            saved=defaultdict(set)
            for r in old["registros"]:
                for n,a,i in r[10]:
                    if i>=0:saved[(old["empresas"][r[0]][0],old["fontes"][r[1]]["codigo"],r[8],n,a)].add(old["links"][i])
            for r in d["registros"]:
                for ref in r[10]:
                    m=saved.get((d["empresas"][r[0]][0],d["fontes"][r[1]]["codigo"],r[8],ref[0],ref[1]),set())
                    if ref[2]<0 and len(m)==1:
                        link=next(iter(m))
                        if link not in d["links"]:d["links"].append(link)
                        ref[2]=d["links"].index(link)
        save(path,d);make_index()
    except Exception as exc:print("fornecedores",y,"sem atualização; mantendo última versão:",type(exc).__name__,str(exc),flush=True)
if __name__=="__main__":
    ap=argparse.ArgumentParser();ap.add_argument("--local",type=Path,required=True);ap.add_argument("--anos",type=int,nargs="+",default=list(range(2019,2027)));args=ap.parse_args()
    links=contract_map(lambda o:(args.local/f"contratos-{o}.zip").read_bytes())
    print("Contratos validados:",len(links),flush=True)
    for y in args.anos:
        d=collect(y,lambda yr,o:(args.local/f"{yr}-{o}.zip").read_bytes(),links);save(ROOT/f"fornecedores-{y}.json",d)
    make_index()
