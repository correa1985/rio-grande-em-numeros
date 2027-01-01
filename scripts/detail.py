"""Detalhamento dos balancetes de despesa do TCE-RS, por função e natureza.

Usa somente o balancete de dezembro do próprio exercício. Exclui modalidade
91 (operações intraorçamentárias). Não estima a distribuição de divergências.
"""
import csv
import datetime as dt
import io
import json
import re
from collections import defaultdict
from decimal import Decimal
from pathlib import Path
from urllib.request import Request, urlopen

BASE = "https://dados.tce.rs.gov.br/dados/municipal/balancete-despesa"
STAGES = {"empenhada":"VL_EMPENHADO","liquidada":"VL_LIQUIDADO","paga":"VL_PAGO"}
ORGS = {"55600":"Prefeitura", "55601":"Câmara Municipal",
        "88224":"PREVIRG", "55602":"DATC"}
GROUPS = {
    "pessoal":"Pessoal e encargos",
    "materiais":"Materiais de consumo e insumos",
    "servicos":"Serviços contratados e terceirização",
    "obras":"Obras e instalações",
    "equipamentos":"Equipamentos e bens permanentes",
    "transferencias":"Transferências a outras entidades",
    "distribuicao":"Distribuição gratuita de materiais, bens ou serviços",
    "beneficios":"Benefícios e auxílios",
    "divida":"Juros e amortização da dívida",
    "viagens":"Diárias, passagens e locomoção",
    "investimentos_financeiros":"Inversões financeiras",
    "anteriores":"Despesas de exercícios anteriores",
    "outros":"Outras despesas",
}

def category(code):
    c,g,m,e=code.split(".")
    if g=="1": return "pessoal"
    if g in {"2","6"}: return "divida"
    if g=="5": return "investimentos_financeiros"
    if e=="92": return "anteriores"
    if m in {"20","22","30","31","32","35","36","40","41","42","45","46","50","60","67","70","71","72","73","74","75","76","80"} or e in {"41","42","43","45","70","85"}: return "transferencias"
    if e=="30": return "materiais"
    if e=="32": return "distribuicao"
    if e in {"34","35","36","37","39","40"}: return "servicos"
    if e=="51": return "obras"
    if e=="52": return "equipamentos"
    if e in {"08","18","46","48","49","59"}: return "beneficios"
    if e in {"14","33"}: return "viagens"
    return "outros"

def cents(v):
    d=Decimal(v)
    if not d.is_finite() or d*100!=int(d*100): raise ValueError("Valor monetário inválido")
    return int(d*100)

def orgs(year):
    # DATC possui balancetes de 2019–2023; o arquivo de 2024 retorna 404
    # (os demais órgãos conciliam com SICONFI em 2024). Para outros
    # exercícios, publicar somente o que foi de fato obtido.
    return ["55600","55601","88224"]+(["55602"] if year<=2023 else [])

def read_remote(year,org):
    url=f"{BASE}/{year}/{org}.csv"
    # Sem várias tentativas demoradas: a próxima coleta diária tentará
    # novamente, preservando a última base válida quando a API estiver fora.
    with urlopen(Request(url,headers={"User-Agent":"RioGrandeEmNumeros/1.0 (public data)","Accept":"text/csv"}),timeout=10) as r:
        raw=r.read(25_000_001)
    if len(raw)>25_000_000: raise ValueError("Arquivo acima do limite")
    return raw.decode("utf-8-sig")

def collect(year, read=read_remote):
    by=defaultdict(lambda:defaultdict(lambda:{s:0 for s in STAGES}))
    sources=[]
    for org in orgs(year):
        raw=read(year,org)
        rows=list(csv.DictReader(io.StringIO(raw.lstrip("\ufeff"))))
        if not rows: raise ValueError(f"Balancete vazio: {org}")
        if not all(x.get("ANO")==str(year) and x.get("MES")=="12" and
                   x.get("CD_ORGAO")==org and x.get("COD_MUNICIPIO")=="156" and
                   x.get("NOME_MUNICIPIO","").strip().upper()=="RIO GRANDE" for x in rows):
            raise ValueError(f"Ano, mês ou município não corresponde ao balancete anual: {org}")
        if len({x["CD_RECEBIMENTO"] for x in rows})!=1: raise ValueError("Mais de uma remessa")
        sources.append({"nome":ORGS[org],"url":f"{BASE}/{year}/{org}.csv"})
        for x in rows:
            code=x["CD_ELEMENTO"]
            if not re.fullmatch(r"\d\.\d\.\d{2}\.\d{2}",code): raise ValueError("Natureza inválida: "+code)
            if code.split(".")[2]=="91":continue
            func=x["CD_FUNCAO"].zfill(2)
            if not re.fullmatch(r"\d{2}",func): raise ValueError("Função inválida")
            vals={s:cents(x[k]) for s,k in STAGES.items()}
            if not any(vals.values()):continue
            dest=by[func][category(code)]
            for s,v in vals.items(): dest[s]+=v
    functions={}
    for func,groups in sorted(by.items()):
        totals={s:sum(vals[s] for vals in groups.values()) for s in STAGES}
        functions[func]={"total":{s:v/100 for s,v in totals.items()},
          "grupos":[{"id":key,"nome":GROUPS[key],**{s:v/100 for s,v in values.items()}} for key,values in sorted(groups.items())]}
    return {"ano":year,"mes":12,"fonte":"TCE-RS / SIAPC","fontes":sources,
            "coletado_em":dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
            "funcoes":functions}

def refresh_detail(data,current_year,read=read_remote):
    details=data.setdefault("detalhamento",{})
    seed=Path(__file__).resolve().parents[1]/"site/detalhamento-base.json"
    if seed.exists():
        for year,record in json.loads(seed.read_text(encoding="utf-8")).items():
            details.setdefault(year,record)
    # Reconsulta ambos os exercícios quando a DCA estiver disponível;
    # uma eventual lacuna histórica não impede as atualizações recentes.
    recent=[str(y) for y in (current_year-1,current_year) if str(y) in data["dca"]]
    older=[key for key in sorted(data["dca"],reverse=True)
           if int(key)<current_year-1 and key not in details]
    eligible=recent+older[:1]
    results={}
    for key in eligible:
        year=int(key)
        if key in details and year<current_year-1:continue
        try:
            detail=collect(year,read)
            # Validar que os grupos não duplicam nem omitem elementos. A
            # conciliação com SICONFI é feita por função e estágio no painel,
            # pois retificações e recortes entre fontes podem divergir.
            for f in detail["funcoes"].values():
                for s in STAGES:
                    if sum(cents(str(x[s])) for x in f["grupos"])!=cents(str(f["total"][s])):
                        raise ValueError("Grupos não conciliam com total TCE-RS")
            details[key]=detail
            results[key]={"status":"ok","coletado_em":detail["coletado_em"]}
            print("detalhamento",key,"OK",flush=True)
        except Exception as exc:
            results[key]={"status":"erro","motivo":type(exc).__name__}
            print("detalhamento",key,"sem atualização; mantendo última versão:",type(exc).__name__,exc,flush=True)
    return results
