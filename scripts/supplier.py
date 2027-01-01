"""Empenhos do TCE-RS: classificação detalhada, PJ e agregados sem identificação."""
import argparse,csv,datetime as dt,io,json,re,unicodedata,zipfile
from collections import Counter,defaultdict
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlparse
from urllib.request import Request,urlopen
from urllib.error import HTTPError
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
# Rótulos dos elementos mais comuns. O código original é mantido em todos.
ELEMENT_NAMES={"01":"Aposentadorias e reformas","03":"Pensões","04":"Contratação por tempo determinado","08":"Outros benefícios assistenciais","11":"Vencimentos e vantagens fixas — pessoal civil","13":"Obrigações patronais","14":"Diárias — civil","16":"Outras despesas variáveis — pessoal civil","18":"Auxílio financeiro a estudantes","30":"Material de consumo","31":"Premiações","32":"Material, bem ou serviço para distribuição gratuita","33":"Passagens e despesas com locomoção","35":"Serviços de consultoria","36":"Outros serviços de terceiros — pessoa física","37":"Locação de mão de obra","39":"Outros serviços de terceiros — pessoa jurídica","40":"Serviços de tecnologia da informação e comunicação — PJ","41":"Contribuições","42":"Auxílios","43":"Subvenções sociais","46":"Auxílio-alimentação","47":"Obrigações tributárias e contributivas","48":"Outros auxílios financeiros a pessoas físicas","49":"Auxílio-transporte","51":"Obras e instalações","52":"Equipamentos e material permanente","61":"Aquisição de imóveis","71":"Principal da dívida contratual resgatado","91":"Sentenças judiciais","92":"Despesas de exercícios anteriores","93":"Indenizações e restituições"}
# Apenas termos de vocabulário controlado; nunca replicar texto livre, nomes,
# documentos, endereços, diagnósticos ou outros dados pessoais do histórico.
TOPICS=[
 ("Diárias",r"\bdiarias?\b"),("Passagem aérea",r"\bpassagen[sm]\s+aereas?\b"),
 ("Passagem rodoviária",r"\bpassagen[sm]\s+rodoviarias?\b"),("Deslocamento",r"\b(deslocamentos?|locomocao|viagem|viagens)\b"),
 ("Curso / capacitação",r"\b(cursos?|capacitacao|treinamentos?)\b"),("Congresso",r"\bcongressos?\b"),
 ("Seminário",r"\bseminarios?\b"),("Palestra",r"\bpalestras?\b"),("Inscrição em evento",r"\b(taxa de inscricao|inscricao em|inscricao para)\b"),
 ("Reunião",r"\b(reuniao|reunioes)\b"),("Audiência",r"\baudiencias?\b"),("Visita técnica",r"\bvisitas? tecnicas?\b"),
 ("Hospedagem",r"\b(hospedagem|hotel|hoteis)\b"),("Alimentação",r"\b(alimentacao|refeicoes|refeicao)\b"),
 ("Combustível",r"\b(combustiveis?|gasolina|diesel)\b"),("Manutenção",r"\bmanutencao\b"),("Material de expediente",r"\bmaterial de expediente\b"),
 ("Material de limpeza",r"\bmaterial de limpeza\b"),("Obras / reforma",r"\b(obras?|reformas?)\b"),("Locação",r"\blocacao\b"),
 ("Energia elétrica",r"\benergia eletrica\b"),("Água / esgoto",r"\b(agua e esgoto|abastecimento de agua)\b"),
 ("Serviço de transporte",r"\b(servico de transporte|transporte escolar)\b"),("Serviços de limpeza",r"\b(servicos? de limpeza|limpeza urbana)\b"),
 ("Equipamentos",r"\bequipamentos?\b"),("Material de consumo",r"\bmaterial de consumo\b"),
]
TOPIC_PATTERNS=[re.compile(p) for _,p in TOPICS]
@lru_cache(maxsize=50000)
def history_topics(raw):
    if not raw:return ()
    plain="".join(c for c in unicodedata.normalize("NFD",raw.lower()) if not unicodedata.combining(c))
    return tuple(i for i,pattern in enumerate(TOPIC_PATTERNS) if pattern.search(plain))
def element_label(code):
    word=ELEMENT_NAMES.get(code.split(".")[-1])
    return code+" — "+word if word else code+" — elemento"
def diary_identity(x):
    # Somente diárias civis de funções Legislativa e Administração, já públicas
    # na fonte. Exclui contextos de atendimento individual/sensível.
    if x["tp_pessoa"]!="PF" or x["cd_elemento"]!="3.3.90.14" or clean(x["cd_funcao"]).zfill(2) not in {"01","04"}:return None
    name=clean(x["nm_credor"])
    doc=clean(x["cnpj_cpf"])
    if not name or len(name)>160 or len(name.split())<2 or not all(c.isalpha() or c in " -.'’" for c in name):return None
    if not re.fullmatch(r"\d{1,14}",doc):return None
    d=doc.zfill(14)
    if not d.startswith("000") or len(set(d[3:]))==1:return None
    cpf=d[3:]
    if any(int(cpf[n])!=((sum(int(cpf[i])*(n+1-i) for i in range(n))*10)%11)%10 for n in (9,10)):return None
    context=" ".join(x.get(k,"") or "" for k in ("historico","nm_projeto","ds_rubrica","ds_subfuncao"))
    plain="".join(c for c in unicodedata.normalize("NFD",context.lower()) if not unicodedata.combining(c))
    if re.search(r"\b(pacientes?|tratamento fora|menor de idade|criancas?|adolescentes?|beneficio assistencial|acolhimento|violencia domestica|doenca|diagnostico|sigilo|sigiloso)\b",plain):return None
    # Documento apenas em memória durante a coleta: separa homônimos.
    # Nenhum CPF, derivação do CPF ou texto livre entra no JSON público.
    return cpf,name

def collect(year,read,links=None):
    links=links or {}; keys=("areas","subfuncoes","secretarias","grupos","rubricas","projetos","links","elementos","programas")
    dictionaries={k:[] for k in keys}; indexes={k:{} for k in keys}
    def idx(k,v):
        if v not in indexes[k]:indexes[k][v]=len(dictionaries[k]);dictionaries[k].append(v)
        return indexes[k][v]
    sources=[]; totals=defaultdict(lambda:[0,0,0]); records={}; anonymous={}; diaries={}; names=defaultdict(Counter); diary_names=defaultdict(Counter)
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
            rub=idx("rubricas",(clean(x["cd_rubrica"]),clean(x["ds_rubrica"]) or "Rubrica não informada"))
            proj=idx("projetos",clean(x["nm_projeto"]) or "Ação não informada")
            el=idx("elementos",(elem,element_label(elem)))
            prog=idx("programas",(clean(x.get("cd_programa")),clean(x.get("ds_programa")) or "Programa não informado"))
            totals[oi,a,sub,sec,gp,el,rub,prog,proj][op]+=v
            c=corporate_id(x["cnpj_cpf"]) if x["tp_pessoa"]=="PJ" and g!="pessoal" else None
            name=clean(x["nm_credor"]) if c else ""
            nr=clean(x["nr_empenho"])
            if c and name:
                names[c][name]+=1
                key=(c,oi,a,sub,sec,gp,rub,proj,nr,el,prog)
                r=records.setdefault(key,["",set(),set(),[0,0,0],set()])
            elif (identity:=diary_identity(x)):
                private_doc,person_name=identity
                diary_names[private_doc][person_name]+=1
                key=(private_doc,oi,a,sub,sec,gp,rub,proj,nr,el,prog)
                r=diaries.setdefault(key,["",set(),set(),[0,0,0],set()])
            else:
                # Pessoal permanece apenas nos totais. Para demais despesas
                # sem CNPJ, registros são agregados sem nome, CPF ou endereço.
                # Diárias/locomoção conservam referência do empenho e data,
                # sem divulgar o beneficiário; outros itens são agregados.
                if g=="pessoal":continue
                nr=nr if g=="viagens" else ""
                key=(-1,oi,a,sub,sec,gp,rub,proj,nr,el,prog)
                r=anonymous.setdefault(key,["",set(),set(),[0,0,0],set()])
            date=x["dt_empenho"]
            if nr and re.fullmatch(r"\d{4}-\d{2}-\d{2}",date) and (not r[0] or date<r[0]):r[0]=date
            r[3][op]+=v
            # Classificação do histórico apenas para empenhos e descrições
            # efetivamente identificadas; valores não são estimados.
            r[4].update(history_topics(x.get("historico","")))
            if not (c and name):continue
            if meaningful(x["nr_contrato"]) and meaningful(x["ano_contrato"]):
                link=links.get((contract_key(org,x),c))
                r[1].add((number(x["nr_contrato"]),number(x["ano_contrato"]),idx("links",link) if link else -1))
            if meaningful(x["nr_licitacao"]) and meaningful(x["ano_licitacao"]):
                r[2].add((number(x["nr_licitacao"]),number(x["ano_licitacao"]),clean(x["mod_licitacao"])))
        if not count or len(months)!=1 or len(receipts)!=1 or not months<=set(range(1,13)):raise ValueError("Remessa incompleta ou múltipla "+org)
        sources.append({"codigo":org,"nome":ORGS[org],"mes":next(iter(months)),"url":f"{BASE}/{year}/{org}.csv.zip"})
    # Se alguma operação do mesmo empenho não passou no recorte de privacidade,
    # mantém todo o empenho sem nome (incluindo operações de liquidação/pagamento).
    anon_diary_keys={k[1:] for k in anonymous if k[8]}
    for key in list(diaries):
        if key[1:] in anon_diary_keys:
            r=diaries.pop(key)
            k=(-1,*key[1:]);target=anonymous.setdefault(k,["",set(),set(),[0,0,0],set()])
            if r[0] and (not target[0] or r[0]<target[0]):target[0]=r[0]
            for j in range(3):target[3][j]+=r[3][j]
            target[4].update(r[4])
    ids={c:i for i,c in enumerate(sorted(names))}
    retained={k[0] for k,r in diaries.items() if any(r[3])}
    diary_ids=sorted(retained,key=lambda k:(diary_names[k].most_common(1)[0][0].casefold(), k))
    diary_lookup={k:i for i,k in enumerate(diary_ids)}
    def row(key,r):
        company=ids[key[0]] if key[0]!=-1 else -1
        return [company,*key[1:9],r[0],[list(x) for x in sorted(r[1])],[list(x) for x in sorted(r[2])],*r[3],key[9],key[10],sorted(r[4])]
    rows=[row(key,r) for key,r in records.items() if any(r[3])]
    others=[row(key,r) for key,r in anonymous.items() if any(r[3])]
    daily=[row((-1,*key[1:]),r)+[diary_lookup[key[0]]] for key,r in diaries.items() if any(r[3])]
    totalrows=[[*key[:5],*v,*key[5:]] for key,v in totals.items() if any(v)]
    out={"versao":3,"ano":year,"coletado_em":dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),"fontes":sources,"empresas":[[c,names[c].most_common(1)[0][0]] for c in ids],**dictionaries,"assuntos":[t for t,p in TOPICS],"registros":rows,"anonimos":others,"diarias":daily,"beneficiarios_diarias":[diary_names[k].most_common(1)[0][0] for k in diary_ids],"totais":totalrows}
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
def refresh_supplier_year(y, links):
    """Consulta um exercício sem afetar o resultado dos demais."""
    path=ROOT/f"fornecedores-{y}.json"
    try:
        files={o:download(f"{BASE}/{y}/{o}.csv.zip") for o in orgs(y)}
        if links[0] is None:
            links[0]=contract_map(lambda o:download(f"{CONTRACTS}/{o}.csv.zip"))
        d=collect(y,lambda yr,o:files[o],links[0])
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
        return {"status":"ok","coletado_em":d["coletado_em"]}
    except Exception as exc:
        print("fornecedores",y,"sem atualização; mantendo última versão:",type(exc).__name__,str(exc),flush=True)
        # O exercício recém-iniciado pode ainda não ter arquivos públicos.
        missing=isinstance(exc,HTTPError) and exc.code==404 and not path.exists()
        return {"status":"sem_dados" if missing else "erro","motivo":type(exc).__name__}

def refresh_suppliers(current_year):
    """Sempre tenta o exercício anterior primeiro, mesmo sem base do atual."""
    links=[None]
    return {str(y):refresh_supplier_year(y,links) for y in (current_year-1,current_year)}

if __name__=="__main__":
    ap=argparse.ArgumentParser();ap.add_argument("--local",type=Path,required=True);ap.add_argument("--anos",type=int,nargs="+",default=list(range(2019,2027)));args=ap.parse_args()
    links=contract_map(lambda o:(args.local/f"contratos-{o}.zip").read_bytes())
    print("Contratos validados:",len(links),flush=True)
    for y in args.anos:
        d=collect(y,lambda yr,o:(args.local/f"{yr}-{o}.zip").read_bytes(),links);save(ROOT/f"fornecedores-{y}.json",d)
    make_index()
