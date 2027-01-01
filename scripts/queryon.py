"""Queryon (LicitaCon e Obras) + metadados CKAN, independentemente do SIAPC.

Listas completas por órgão, depois alterações incrementais com sobreposição
e reconciliação semanal. Detalhes têm orçamento próprio e fila persistente.
Jamais gravar respostas brutas, CPF, fiscais, endereços ou dados de terceiros.
"""
import argparse
import datetime as dt
import json
import math
import os
import re
from concurrent.futures import ThreadPoolExecutor, as_completed
from collections import deque
from pathlib import Path
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
from zoneinfo import ZoneInfo
from supplier import corporate_id
from detail import ORGS

BASE = "https://portal.tce.rs.gov.br/api/qonws/q/"
CKAN = "https://dados.tce.rs.gov.br/api/3/action/package_show?"
OUT = Path(__file__).resolve().parents[1] / "site/data/queryon.json"
BRA = ZoneInfo("America/Sao_Paulo")
MIN_YEAR = 2019
ORG_CODES = ("55600", "55601", "88224")
PAGE = 500
CONFIG = {
    "contratos": ("licitacon.contratos", "ANO_CONTRATO", "-ANO_CONTRATO,-NR_CONTRATO,TP_INSTRUMENTO",
                  "CD_ORGAO,NR_CONTRATO,ANO_CONTRATO,TP_INSTRUMENTO,DS_SITUACAO,DS_OBJETO,LINK_CIDADAO,DATA_ATUALIZACAO,EVALIDADOR_DATA_ULTIMA_REMESSA"),
    "licitacoes": ("licitacon.licitacoes", "ANO_LICITACAO", "-ANO_LICITACAO,-NR_LICITACAO,CD_TIPO_MODALIDADE,CD_CENTRAL_COMPRA",
                   "CD_ORGAO,CD_CENTRAL_COMPRA,NR_LICITACAO,ANO_LICITACAO,CD_TIPO_MODALIDADE,CD_TIPO_FASE_ATUAL,DS_SITUACAO,DS_OBJETO,LINK_CIDADAO,DATA_ATUALIZACAO,EVALIDADOR_DATA_ULTIMA_REMESSA"),
    "obras": ("licitacon_obras.obras_por_orgao", None, "ID_OBRA",
              "ID_OBRA,CD_ORGAO,DS_LICITACAO,DS_CONTRATO,DS_OBJETO,DS_TIPO_OBRA,DS_TP_SITUACAO_OBRA,NM_CONTRATADO,NR_DOC_CONTRATADO_FORMATADO,NR_DOC_CONTRATADO,DT_INICIO_EXECUCAO,DT_TERMINO_EXECUCAO,VL_INICIAL")
}
# Limites por execução: não esgotar o serviço público nem atrasar a coleta SIAPC.
DETAIL_LIMIT = {"contratos": 140, "licitacoes": 60, "obras": 30}
SENSITIVE = re.compile(r"\b(pacientes?|diagn[oó]stico|tratamento (?:m[eé]dico|fora)|viol[eê]ncia dom[eé]stica|menor de idade|benef[ií]cio assistencial|sigilos[oa]|segredo de justi[cç]a)\b", re.I)
PERSON_ID = re.compile(r"(?<!\d)\d{3}[. ]?\d{3}[. ]?\d{3}[- ]?\d{2}(?!\d)")
EMAIL = re.compile(r"[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}")
PHONE = re.compile(r"(?<!\d)\(?\d{2}\)?[ -]?\d{4,5}[- ]?\d{4}(?!\d)")

def stamp():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")

def http_json(url):
    with urlopen(Request(url,headers={"User-Agent":"RioGrandeEmNumeros/1.0 (public data)","Accept":"application/json"}),timeout=12) as r:
        raw=r.read(20_000_001)
    if len(raw)>20_000_000:
        raise ValueError("Resposta acima do limite")
    return json.loads(raw)

def api(endpoint, **params):
    return http_json(BASE+endpoint+".json?"+urlencode(params))

def text(v,limit=450):
    if not isinstance(v,(str,int)): return ""
    v=" ".join(str(v).split())
    if SENSITIVE.search(v):return "Descrição reservada neste portal; consulte a fonte oficial."
    # O conteúdo é oficial, mas não republicamos CPF, telefone ou email.
    for rx in (PERSON_ID,EMAIL,PHONE):
        v=rx.sub("[dado omitido]",v)
    return v[:limit]

def token(v):
    v=str(v if v is not None else "").strip()
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,32}",v):raise ValueError("Identificador inválido")
    return v

def year(v):
    n=int(v)
    if not 1990<=n<=2100:raise ValueError("Ano inválido")
    return n

def value(v):
    if not isinstance(v,(int,float)) or isinstance(v,bool) or not math.isfinite(v):return None
    return round(v,2)

def physical_progress(x):
    """Percentual físico oficial ou proxy ponderado por medições de quantidades.

    Não usar PERC_EXEC dos prazos de lotes: indica avanço de prazo, não
    execução física. Não copiar PC_FINANCEIRO_EXEC: inclui efeitos de preços.
    O PC_EXECUTADO da fonte é zero inclusive em obras recebidas definitivamente;
    zero isolado não comprova ausência de execução.
    """
    raw=value(x.get("PC_EXECUTADO"))
    result={"execucao_fisica_fonte":raw,"execucao_fisica":None,
            "execucao_fisica_estimada":None,"execucao_fisica_metodo":"indisponivel"}
    if raw is not None and 0 < raw <= 100:
        return {**result,"execucao_fisica":raw,"execucao_fisica_metodo":"oficial"}
    # Medições realizadas por quantidade a preços iniciais (MDP). Não
    # misturar reajustes, reequilíbrios, medições pendentes ou valores livres.
    measurements=x.get("MEDICOES")
    if not isinstance(measurements,list) or not measurements:return result
    seen=set(); amounts=[]
    for m in measurements:
        if not isinstance(m,dict):return result
        if m.get("TP_MEDICAO")!="MDP" or m.get("TP_SITUACAO")!="C":continue
        mid=m.get("ID_MEDICAO")
        amount=value(m.get("PRECO_MEDIDO"))
        if not isinstance(mid,(int,str)) or str(mid) in seen or m.get("TP_PREENCHIMENTO")!="Q" or amount is None or amount<0:return result
        seen.add(str(mid));amounts.append(amount)
    initial,added,removed=(value(x.get(k)) for k in ("VL_INICIAL","VL_ACRESCIMO","VL_SUPRESSAO"))
    if not amounts or initial is None or added is None or removed is None or initial<=0 or added<0 or removed>0:return result
    base=round(initial+added+removed,2)
    measured=round(math.fsum(amounts),2)
    if base<=0 or measured<=0:return result
    percent=100*measured/base
    if percent>100.01:return result  # não mascarar inconsistências de escopo
    return {**result,"execucao_fisica_estimada":round(min(percent,100),2),
            "execucao_fisica_metodo":"estimativa_medicoes","valor_base_execucao_fisica":base,
            "valor_medido_precos_iniciais":measured,"medicoes_realizadas_quantidade":len(amounts)}

def date(v):
    return v[:10] if isinstance(v,str) and re.match(r"^\d{4}-\d{2}-\d{2}",v) else ""

def link(v):
    if not isinstance(v,str):return ""
    p=urlparse(v)
    return v if p.scheme=="https" and p.hostname=="portal.tce.rs.gov.br" and p.path=="/aplicprod/f" else ""

def company(name,doc):
    # Não inferir CPF a partir de zeros: aceitar apenas CNPJ completo validado.
    raw=re.sub(r"[./ -]","",str(doc or ""))
    valid=corporate_id(raw) if len(raw)==14 else None
    return {"empresa":text(name,160),"cnpj":valid} if valid else {}

def normalize(kind,org,x):
    if not isinstance(x,dict) or str(x.get("CD_ORGAO"))!=org:raise ValueError("Órgão incorreto")
    d={"orgao":org,"objeto":text(x.get("DS_OBJETO"))}
    if kind=="contratos":
        n=token(x["NR_CONTRATO"]); y=year(x["ANO_CONTRATO"]); t=token(x["TP_INSTRUMENTO"])
        d.update(id=f"{org}:{y}:{t}:{n}",ano=y,numero=n,tipo=t,situacao=text(x.get("DS_SITUACAO"),80),link=link(x.get("LINK_CIDADAO")))
    elif kind=="licitacoes":
        n=token(x["NR_LICITACAO"]);y=year(x["ANO_LICITACAO"]);t=token(x["CD_TIPO_MODALIDADE"])
        d.update(id=f"{org}:{y}:{t}:{n}:{x.get('CD_CENTRAL_COMPRA') or 0}",ano=y,numero=n,tipo=t,situacao=text(x.get("DS_SITUACAO"),80),fase=text(x.get("CD_TIPO_FASE_ATUAL"),40),link=link(x.get("LINK_CIDADAO")))
    else:
        n=token(x["ID_OBRA"]);d.update(id=f"{org}:{n}",numero=n,ano=int(date(x.get("DT_INICIO_EXECUCAO"))[:4]) if date(x.get("DT_INICIO_EXECUCAO")) else None,tipo=text(x.get("DS_TIPO_OBRA"),80),situacao=text(x.get("DS_TP_SITUACAO_OBRA"),80),contrato=text(x.get("DS_CONTRATO"),80),licitacao=text(x.get("DS_LICITACAO"),80),inicio=date(x.get("DT_INICIO_EXECUCAO")),termino=date(x.get("DT_TERMINO_EXECUCAO")),valor_inicial=value(x.get("VL_INICIAL")),**company(x.get("NM_CONTRATADO"),x.get("NR_DOC_CONTRATADO_FORMATADO") or x.get("NR_DOC_CONTRATADO")))
    d["atualizado_fonte"]=text(x.get("DATA_ATUALIZACAO"),32)
    d["remessa"]=text(x.get("EVALIDADOR_DATA_ULTIMA_REMESSA"),32)
    return d

def age(v,now):
    try:return (now-dt.datetime.fromisoformat(v).astimezone(now.tzinfo)).days
    except (ValueError,TypeError):return 999

def retry_ready(v,now):
    # Permitir nova tentativa na contingência seguinte, não somente amanhã.
    try:return (now-dt.datetime.fromisoformat(v).astimezone(now.tzinfo)).total_seconds()>=7200
    except (ValueError,TypeError):return True

def needs_detail(kind,r,now):
    d=r.get("detalhe") or {}
    return not d or bool(d.get("desatualizado")) or (kind=="obras" and ("execucao_fisica_metodo" not in d or age(d.get("coletado_em"),now)>=7))

def collect_list(kind,org,old,now,fetch=api):
    endpoint,year_field,order,fields=CONFIG[kind]
    full=kind=="obras" or not old.get("full_at") or age(old["full_at"],now)>=7 or bool(year_field and old.get("ano_minimo")!=MIN_YEAR)
    params={"cd_orgao":org,"fields":fields,"order":order,"limit":PAGE}
    if kind!="obras":
        params.update(tp_situacao="ALL",origem="ALL")
        if not full:
            params["data_ultima_remessa"]=(dt.datetime.fromisoformat(old["coletado_em"]).astimezone(BRA).date()-dt.timedelta(days=3)).isoformat()
    previous={r["id"]:r for r in old.get("rows",[])}
    records={} if full else dict(previous); seen=set()
    for i in range(60):
        rows=fetch(endpoint,**params,offset=i*PAGE)
        if not isinstance(rows,list) or len(rows)>PAGE:raise ValueError("Lista inválida")
        # Validar o órgão e deduplicar; paginação não pode repetir páginas.
        page_ids=set()
        for x in rows:
            r=normalize(kind,org,x)
            if year_field and r["ano"]<MIN_YEAR:continue
            if r["id"] in seen or r["id"] in page_ids:raise ValueError("Chave duplicada na paginação")
            page_ids.add(r["id"]); prior=previous.get(r["id"],{})
            if prior.get("tentativa_detalhe"): r["tentativa_detalhe"]=prior["tentativa_detalhe"]
            if prior.get("detalhe"):
                r["detalhe"]=prior["detalhe"]
                if any(prior.get(k)!=r.get(k) for k in r if k not in {"detalhe","tentativa_detalhe"}):
                    r["detalhe"]={**prior["detalhe"],"desatualizado":True}
            records[r["id"]]=r
        seen.update(page_ids)
        if len(rows)<PAGE:break
        # Lista ordenada por exercício desc. Não buscar histórico anterior ao recorte configurado.
        if year_field and full and rows and all(year(x[year_field])<MIN_YEAR for x in rows):break
    else:raise ValueError("Limite de paginação atingido")
    # Uma lista completa vazia inesperada não pode apagar uma base existente.
    if full and previous and not records:raise ValueError("Lista completa vazia inesperada")
    return {"status":"ok","coletado_em":now.isoformat(),"full_at":now.isoformat() if full else old["full_at"],"modo":"completa" if full else "incremental",**({"ano_minimo":MIN_YEAR} if year_field else {}),"rows":list(records.values())}

def detail(kind,r,fetch=api):
    p={"cd_orgao":r["orgao"]}
    if kind=="contratos":
        x=fetch("licitacon.contrato",**p,tp_instrumento=r["tipo"],nr_contrato=r["numero"],ano_contrato=r["ano"])
    elif kind=="licitacoes":
        x=fetch("licitacon.licitacao",**p,cd_tipo_modalidade=r["tipo"],nr_licitacao=r["numero"],ano_licitacao=r["ano"])
    else:
        x=fetch("licitacon_obras.obra",id_obra=r["numero"])
    # Endpoints individuais retornam um objeto JSON, não uma lista. Campos
    # aninhados são deliberadamente descartados; fields gera erro nesse serviço.
    if not isinstance(x,dict) or str(x.get("CD_ORGAO"))!=r["orgao"]:raise ValueError("Detalhe sem identificação")
    if kind=="contratos":
        if (str(x.get("NR_CONTRATO")),x.get("ANO_CONTRATO"),x.get("TP_INSTRUMENTO"))!=(r["numero"],r["ano"],r["tipo"]):raise ValueError("Contrato divergente")
        d={"valor_inicial":value(x.get("VALOR_INICIAL")),"valor_atual":value(x.get("VALOR_ATUAL")),"assinatura":date(x.get("DT_ASSINATURA")),"inicio":date(x.get("DT_INICIO_VIGENCIA")),"termino":date(x.get("DT_FINAL_VIGENCIA")),"licitacao":text(x.get("LICITACAO_ORIGEM"),100),**company(x.get("CONTRATADO"),x.get("CPF_CNPJ_CONTRATADO"))}
    elif kind=="licitacoes":
        if (str(x.get("NR_LICITACAO")),x.get("ANO_LICITACAO"),x.get("CD_TIPO_MODALIDADE"))!=(r["numero"],r["ano"],r["tipo"]):raise ValueError("Licitação divergente")
        d={"modalidade":text(x.get("DS_TIPO_MODALIDADE"),100),"fase":text(x.get("DS_TIPO_FASE_ATUAL"),100),"resultado":text(x.get("DS_TP_RESULTADO_LICITACAO"),100),"abertura":date(x.get("DT_ABERTURA"))}
    else:
        if str(x.get("ID_OBRA"))!=r["numero"]:raise ValueError("Obra divergente")
        d={"valor_atual":value(x.get("VL_ATUAL")),"valor_medido":value(x.get("VL_TOTAL_MEDIDO")),**physical_progress(x),"execucao_financeira":value(x.get("PC_FINANCEIRO_EXEC")),"link_contrato":link(x.get("LINK_CIDADAO_CONTRATO")),"link_licitacao":link(x.get("LINK_CIDADAO_LICITACAO")),"nome":text(x.get("NOME"),160),"termino":date(x.get("DT_FIM_VIGENCIA"))}
    return {**d,"coletado_em":stamp()}

def catalog(slug,now,fetch=http_json):
    try:
        x=fetch(CKAN+urlencode({"id":slug}))
    except HTTPError as e:
        if e.code==404:return {"status":"sem_catalogo","consultado_em":now.isoformat()}
        raise
    if not isinstance(x,dict) or not x.get("success"):
        if isinstance(x,dict) and x.get("error",{}).get("__type")=="Not Found Error":return {"status":"sem_catalogo","consultado_em":now.isoformat()}
        raise ValueError("Catálogo inválido")
    r=x.get("result",{})
    if r.get("name")!=slug:raise ValueError("Conjunto incorreto")
    return {"status":"ok","consultado_em":now.isoformat(),"metadados_alterados_em":r.get("metadata_modified"),"formatos":sorted({str(x.get("format","")) for x in r.get("resources",[])})}

def select_detail_rows(kind,candidates,limit,current_year):
    """Completar o histórico sem deixar a coleta de 2026/2027 para trás."""
    def take(rows,n,by_year=False):
        queues={}
        for r in rows:
            key=(r["orgao"],r.get("ano") if by_year else None)
            queues.setdefault(key,deque()).append(r)
        picked=[]
        while len(picked)<n and any(queues.values()):
            for queue in queues.values():
                if queue and len(picked)<n:picked.append(queue.popleft())
        return picked
    if limit<=0:return []
    if kind=="obras":return take(candidates,limit)
    recent=[r for r in candidates if (r.get("ano") or 0)>=current_year-1]
    historic=[r for r in candidates if (r.get("ano") or 0)<current_year-1]
    # Reserve parte do orçamento para anos anteriores; alterna órgãos e anos.
    reserve=min(len(historic),limit//3)
    selected=take(recent,limit-reserve)
    selected+=take(historic,limit-len(selected),by_year=True)
    if len(selected)<limit:
        seen={r["id"] for r in selected}
        selected+=take([r for r in recent if r["id"] not in seen],limit-len(selected))
    return selected

def refresh_queryon(current_year, path=None, fetch=api, catalog_fetch=http_json, limits=None):
    path=path or OUT; limits=DETAIL_LIMIT if limits is None else limits
    now=dt.datetime.now(BRA)
    old=json.loads(path.read_text()) if path.exists() else {}
    data={"versao":1,"tentativa_em":now.isoformat(),"ano_minimo":MIN_YEAR,"grupos":{},"catalogo":{}}
    jobs=[(kind,org) for kind in CONFIG for org in ORG_CODES]
    old_groups=old.get("grupos",{})
    with ThreadPoolExecutor(max_workers=3) as pool:
        futures={pool.submit(collect_list,k,o,old_groups.get(f"{k}:{o}",{}),now,fetch):(k,o) for k,o in jobs}
        for future in as_completed(futures):
            k,o=futures[future]; key=f"{k}:{o}"
            try:
                data["grupos"][key]=future.result()
                print("Queryon",key,len(data["grupos"][key]["rows"]),"OK",flush=True)
            except Exception as e:
                data["grupos"][key]={**old_groups.get(key,{"rows":[]}),"status":"erro","motivo":type(e).__name__}
                print("Queryon",key,"erro",type(e).__name__,flush=True)
    # As listas e os detalhes utilizam endpoints distintos: uma falha na
    # primeira não deve impedir a complementação de registros já conhecidos.
    pending=[]
    for k in CONFIG:
        groups=[data["grupos"][f"{k}:{o}"] for o in ORG_CODES]
        rows=[r for g in groups for r in g["rows"]]
        candidates=[r for r in rows if needs_detail(k,r,now) and retry_ready(r.get("tentativa_detalhe"),now)]
        # Mais recentes primeiro, por número (não ordem lexicográfica do ID).
        candidates.sort(key=lambda r:(r.get("tentativa_detalhe",""),-(r.get("ano") or 0),-int(r["numero"]) if str(r["numero"]).isdigit() else 0,r["id"]))
        selected=select_detail_rows(k,candidates,limits.get(k,0),current_year)
        pending.extend((k,r) for r in selected)
    # Quando todas as listas de um tipo falharam, testar primeiro um detalhe
    # já conhecido. Se for falha de transporte, evitar dezenas de timeouts.
    failures=0; attempts=0; queue=[]
    for k in CONFIG:
        selected=[r for kind,r in pending if kind==k]
        if selected and not any(data["grupos"][f"{k}:{o}"]["status"]=="ok" for o in ORG_CODES):
            r=selected.pop(0); attempts+=1
            try:
                r["detalhe"]=detail(k,r,fetch);r.pop("tentativa_detalhe",None)
            except Exception as e:
                r["tentativa_detalhe"]=now.isoformat();failures+=1
                if isinstance(e,TimeoutError) or (isinstance(e,URLError) and not isinstance(e,HTTPError)):
                    print("Queryon detalhes",k,"fonte indisponível; próxima contingência",flush=True)
                    selected=[]
        queue.extend((k,r) for r in selected)
    with ThreadPoolExecutor(max_workers=3) as pool:
        futures={pool.submit(detail,k,r,fetch):(k,r) for k,r in queue}
        attempts+=len(futures)
        for f in as_completed(futures):
            k,r=futures[f]
            try:
                r["detalhe"]=f.result();r.pop("tentativa_detalhe",None)
            except Exception: r["tentativa_detalhe"]=now.isoformat();failures+=1
    # Metadados não são o horário de atualização do conteúdo dos CSVs.
    slugs=[f"{s}-{y}" for y in (current_year-1,current_year) for s in ("despesa-orcamentaria-por-empenhos","balancete-de-despesa-consolidado")]
    with ThreadPoolExecutor(max_workers=2) as pool:
        futures={pool.submit(catalog,s,now,catalog_fetch):s for s in slugs}
        for f in as_completed(futures):
            s=futures[f]
            try:data["catalogo"][s]=f.result()
            except Exception as e:data["catalogo"][s]={**old.get("catalogo",{}).get(s,{}),"status":"erro","motivo":type(e).__name__}
    all_ok=all(g["status"]=="ok" for g in data["grupos"].values())
    catalog_ok=all(v["status"]=="ok" or (s.endswith(f"-{current_year}") and v["status"]=="sem_catalogo") for s,v in data["catalogo"].items())
    contracts=[r for o in ORG_CODES for r in data["grupos"][f"contratos:{o}"]["rows"]]
    contracts_pending=sum(needs_detail("contratos",r,now) for r in contracts)
    summary={"status":"ok" if all_ok and catalog_ok and not contracts_pending else "parcial",
        "listas":{k:{"status":g["status"],"registros":len(g["rows"])} for k,g in data["grupos"].items()},
        "detalhes":{"consultados":attempts,"falhas":failures,
            "disponiveis":sum(bool(r.get("detalhe")) and not r["detalhe"].get("desatualizado") for g in data["grupos"].values() for r in g["rows"]),
            "contratos_disponiveis":len(contracts)-contracts_pending,"contratos_pendentes":contracts_pending},
        "catalogo":{k:v["status"] for k,v in data["catalogo"].items()}}
    data["resumo"]=summary
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_suffix(".tmp");tmp.write_text(json.dumps(data,ensure_ascii=False,separators=(",",":"))+"\n",encoding="utf-8");tmp.replace(path)
    print("Queryon resumo:",summary,flush=True)
    return summary

if __name__=="__main__":
    parser=argparse.ArgumentParser();parser.add_argument("--ano",type=int,default=dt.datetime.now(BRA).year);parser.add_argument("--sem-detalhes",action="store_true");args=parser.parse_args()
    refresh_queryon(args.ano,limits={} if args.sem_detalhes else None)
