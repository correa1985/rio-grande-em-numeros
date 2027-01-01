"""Coleta do Tesouro Nacional/SICONFI; valores em reais, sem interpolação."""
import argparse
import datetime as dt
import json
import math
import os
import re
import sys
import time
from pathlib import Path
from zoneinfo import ZoneInfo
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from detail import refresh_detail
from supplier import refresh_suppliers
from queryon import refresh_queryon

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "site/data/dashboard.json"
BASE = "https://apidatalake.tesouro.gov.br/ords/cdwhprd/siconfi/tt/"
ENTE = 4315602
COLS = {"empenhada":"Despesas Empenhadas","liquidada":"Despesas Liquidadas","paga":"Despesas Pagas"}
last_call = 0.0

def fetch(endpoint, **params):
    global last_call
    rows, offset = [], 0
    while True:
        url = BASE + endpoint + "?" + urlencode(dict(params, id_ente=ENTE, offset=offset, limit=5000))
        for attempt in range(3):
            try:
                time.sleep(max(0, 1.1 - (time.monotonic()-last_call)))
                last_call = time.monotonic()
                with urlopen(Request(url, headers={"User-Agent":"RioGrandeEmNumeros/1.0 (public data)","Accept":"application/json"}), timeout=40) as response:
                    payload = json.load(response)
                batch = payload["items"]
                assert isinstance(batch, list)
                break
            except Exception:
                if attempt == 2: raise
                time.sleep(4*(attempt+1))
        rows.extend(batch)
        if not payload.get("hasMore"): break
        if not batch: raise ValueError("Paginação sem registros")
        offset += len(batch)
    if any(int(r.get("cod_ibge",r.get("id_ente",ENTE))) != ENTE for r in rows): raise ValueError("Município divergente")
    return rows

def value(rows, **fields):
    matches = [x for x in rows if all(x.get(k)==v for k,v in fields.items())]
    if len(matches)!=1: raise ValueError(f"Esperado um registro único: {fields}; {len(matches)} encontrados")
    x=matches[0]["valor"]
    if not isinstance(x,(int,float)) or not math.isfinite(x): raise ValueError("Valor inválido")
    return round(x,2)

def money_close(a,b):
    return abs(a-b)<=max(.10,abs(a)*1e-10)

def parse_rreo(rows,year,period):
    if not rows: return None
    rows=[x for x in rows if x["anexo"]=="RREO-Anexo 14" and x["coluna"]=="Até o Bimestre"]
    suffix="DemonstrativoSimplificadoBalancoOrcamentario"
    codes={"receita":"ReceitasRealizadas","previsao":"PrevisaoAtualizada","dotacao":"DotacaoAtualizada","empenhada":"DespesasEmpenhadas","liquidada":"DespesasLiquidadas","paga":"DespesasPagas"}
    p={"ano":year,"bimestre":period}
    for field,prefix in codes.items(): p[field]=value(rows,cod_conta=prefix+suffix)
    if min(p[k] for k in codes)<0 or p["paga"]>p["liquidada"]+.1 or p["liquidada"]>p["empenhada"]+.1:
        raise ValueError("Estágios/valores do RREO inconsistentes")
    # Diferença aritmética, não resultado primário nem caixa.
    p["receita_menos_liquidada"]=round(p["receita"]-p["liquidada"],2)
    return p

def parse_dca(rows,year):
    c=[x for x in rows if x.get("anexo") in ("DCA-Anexo I-C","Anexo I-C") and x.get("rotulo")=="Padrão"]
    e=[x for x in rows if x.get("anexo") in ("DCA-Anexo I-E","Anexo I-E") and x.get("rotulo")=="Total Geral da Despesa por Função"]
    if not c or not e:return None
    def gross(code): return value(c,cod_conta=code,coluna="Receitas Brutas Realizadas")
    gross_total=gross("ReceitasExcetoIntraOrcamentarias")
    deductions=round(sum(value(c,cod_conta="ReceitasExcetoIntraOrcamentarias",coluna=k) for k in ["Deduções - FUNDEB","Outras Deduções da Receita"]),2)
    categories=[]
    for x in c:
        if x.get("coluna")=="Receitas Brutas Realizadas" and re.fullmatch(r"RO[12]\.[1-9]\.0\.0\.00\.0\.0",x["cod_conta"]):
            categories.append({"nome":x["conta"].split(" - ",1)[-1],"valor":round(x["valor"],2)})
    if not money_close(sum(x["valor"] for x in categories),gross_total):raise ValueError("Categorias DCA I-C não conciliam com a receita bruta")
    totals={k:value(e,conta="Despesas Exceto Intraorçamentárias",coluna=v) for k,v in COLS.items()}
    functions={}
    for x in e:
        m=re.fullmatch(r"(\d{2}) - (.+)",x["conta"])
        if not m or x["coluna"] not in COLS.values(): continue
        field=next(k for k,v in COLS.items() if v==x["coluna"])
        d=functions.setdefault(m[1],{"codigo":m[1],"nome":m[2]})
        if field in d: raise ValueError("Duplicação de função")
        d[field]=round(x["valor"],2)
    # Células omitidas na API não representam automaticamente zero: validar
    # soma das funções em cada estágio antes de atribuir zero às omitidas.
    for field in COLS:
        if not money_close(sum(x.get(field,0) for x in functions.values()),totals[field]):raise ValueError("Funções DCA I-E não conciliam: "+field)
        for x in functions.values(): x.setdefault(field,0)
    return {"ano":year,"receita_bruta":gross_total,"deducoes":deductions,"receita_liquida":round(gross_total-deductions,2),**totals,"receitas":sorted(categories,key=lambda x:-x["valor"]),"funcoes":sorted(functions.values(),key=lambda x:-x["empenhada"])}

def parse_rgf(rows, year, period):
    a=[x for x in rows if x.get("anexo")=="RGF-Anexo 01"]
    b=[x for x in rows if x.get("anexo")=="RGF-Anexo 02"]
    if not a: return None
    d={"ano":year,"quadrimestre":period}
    for field,code,col in [
        ("pessoal","DespesaComPessoalTotal","Valor"),
        ("pessoal_pct","DespesaComPessoalTotal","% sobre a RCL Ajustada"),
        ("rcl_ajustada","ReceitaCorrenteLiquidaAjustada","Valor"),
        ("limite_pct","LimiteMaximoDespesaComPessoalTotal","% sobre a RCL Ajustada"),
        ("prudencial_pct","LimitePrudencialDespesaComPessoalTotal","% sobre a RCL Ajustada"),
        ("alerta_pct","LimiteDeAlertaDespesaComPessoalTotal","% sobre a RCL Ajustada")]:
        d[field]=value(a,cod_conta=code,coluna=col)
    if d["rcl_ajustada"]<=0 or abs(d["pessoal"]/d["rcl_ajustada"]*100-d["pessoal_pct"])>.02:
        raise ValueError("Percentual da despesa de pessoal não concilia")
    if b:
        try: d["divida_liquida"]=value(b,cod_conta="DividaConsolidadaLiquida",coluna=f"Até o {period}º Quadrimestre")
        except ValueError: pass
    return d

def new_data():
    return {"municipio":"Rio Grande","uf":"RS","ibge":ENTE,"atualizado_em":None,"rreo":{},"dca":{},"rgf":{},"avisos":[]}

BRASIL=ZoneInfo("America/Sao_Paulo")

def successful_run_today(data, now=None):
    """ID da última coleta operacionalmente completa de hoje, se existir."""
    now=now or dt.datetime.now(BRASIL)
    status=data.get("coleta_status",{})
    run_id=str(status.get("run_id",""))
    if not status.get("completa") or not run_id.isdigit():return ""
    try:
        stamp=dt.datetime.fromisoformat(status["tentativa_em"])
        return run_id if stamp.astimezone(BRASIL).date()==now.astimezone(BRASIL).date() else ""
    except (KeyError,TypeError,ValueError):return ""

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--historico",action="store_true",help="Busca anos anteriores desde 2017")
    ap.add_argument("--ano",type=int,default=dt.datetime.now(BRASIL).year)
    ap.add_argument("--verificar-coleta-hoje",action="store_true",help="Imprime ID da coleta completa de hoje, sem consultar APIs")
    args=ap.parse_args()
    data=json.loads(OUT.read_text()) if OUT.exists() else new_data()
    if args.verificar_coleta_hoje:
        print(successful_run_today(data));return
    started=dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    errors=[]; success=0
    # Independente do Tesouro e antes do ano novo: nunca bloqueia a busca de 2026.
    suppliers=refresh_suppliers(args.ano)
    def collect(key,ident,fn):
        nonlocal success
        try:
            result=fn()
            if result is not None:
                data[key][ident]=result;success+=1
                print(key,ident,"OK",flush=True)
            else: print(key,ident,"sem relatório",flush=True)
        except Exception as exc:
            msg=f"{key} {ident}: {type(exc).__name__}: {exc}"
            errors.append(msg);print(msg,file=sys.stderr,flush=True)
    years=range(args.ano-1,args.ano+1)
    # Reconsultar ano atual e anterior para capturar retificações.
    for y in years:
        for p in range(1,7):
            collect("rreo",f"{y}-{p}",lambda y=y,p=p:parse_rreo(fetch("rreo",an_exercicio=y,nr_periodo=p,co_tipo_demonstrativo="RREO",no_anexo="RREO-Anexo 14"),y,p))
    for y in years:
        if y==args.ano and dt.datetime.now(BRASIL).month<2: continue
        collect("dca",str(y),lambda y=y:parse_dca(fetch("dca",an_exercicio=y),y))
    for y in years:
        for p in range(1,4):
            collect("rgf",f"{y}-{p}",lambda y=y,p=p:parse_rgf(fetch("rgf",an_exercicio=y,nr_periodo=p,in_periodicidade="Q",co_tipo_demonstrativo="RGF",co_esfera="M",co_poder="E"),y,p))
    if args.historico:
        for y in range(2017,args.ano-1):
            collect("rreo",f"{y}-6",lambda y=y:parse_rreo(fetch("rreo",an_exercicio=y,nr_periodo=6,co_tipo_demonstrativo="RREO",no_anexo="RREO-Anexo 14"),y,6))
            collect("dca",str(y),lambda y=y:parse_dca(fetch("dca",an_exercicio=y),y))
    if not success and not OUT.exists():raise SystemExit("Nenhum relatório validado e não há base anterior.")
    details=refresh_detail(data,args.ano)
    try:
        procurement=refresh_queryon(args.ano)
    except Exception as exc:
        procurement={"status":"erro","motivo":type(exc).__name__}
        print("Queryon indisponível:",type(exc).__name__,flush=True)
    finished=dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    # O horário do Tesouro não muda quando todos os seus relatórios falham.
    if success:data["atualizado_em"]=finished
    prior_ok=suppliers.get(str(args.ano-1),{}).get("status")=="ok"
    current_ok=suppliers.get(str(args.ano),{}).get("status") in {"ok","sem_dados"}
    detail_ok=all(v.get("status")=="ok" for v in details.values())
    complete=bool(success and not errors and prior_ok and current_ok and detail_ok and procurement.get("status")=="ok")
    previous_complete=data.get("coleta_status",{}).get("ultima_completa_em")
    data["coleta_status"]={"tentativa_em":started,"finalizada_em":finished,
        "run_id":os.environ.get("GITHUB_RUN_ID",""),"completa":complete,
        "ultima_completa_em":finished if complete else previous_complete,
        "siconfi":{"relatorios_validados":success,"erros":len(errors)},
        "empenhos":suppliers,"detalhamento":details,"queryon":procurement}
    data["avisos"]=errors
    print("Coleta completa:",str(complete),"— empenhos:",{y:v["status"] for y,v in suppliers.items()},flush=True)
    OUT.parent.mkdir(parents=True,exist_ok=True)
    temp=OUT.with_suffix(".tmp");temp.write_text(json.dumps(data,ensure_ascii=False,indent=2)+"\n",encoding="utf-8");temp.replace(OUT)

if __name__=="__main__": main()

