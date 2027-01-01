import datetime as dt
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import queryon as q

NOW=dt.datetime(2027,1,1,12,tzinfo=q.BRA)
def source(n=1,org="55600",y=2026):
    return {"CD_ORGAO":org,"NR_CONTRATO":n,"ANO_CONTRATO":y,"TP_INSTRUMENTO":"C","DS_SITUACAO":"Vigente","DS_OBJETO":"Compra de materiais","DATA_ATUALIZACAO":"2026-12-31 00:00:00","LINK_CIDADAO":"https://portal.tce.rs.gov.br/aplicprod/f?p=50500:23"}

class QueryonTests(unittest.TestCase):
    def test_pagination_and_incremental(self):
        calls=[]
        def fetch(endpoint,**p):
            calls.append(p);return {0:[source(3),source(2)],2:[source(1)],4:[]}[p["offset"]]
        with patch.object(q,"PAGE",2):
            base=q.collect_list("contratos","55600",{},NOW,fetch)
        self.assertEqual(len(base["rows"]),3)
        self.assertEqual(calls[1]["offset"],2)
        def changed(endpoint,**p):
            self.assertIn("data_ultima_remessa",p)
            return [{**source(2),"DS_SITUACAO":"Encerrado"}]
        base["rows"][1]["detalhe"]={"valor_atual":123}
        new=q.collect_list("contratos","55600",base,NOW+dt.timedelta(days=1),changed)
        self.assertEqual(len(new["rows"]),3)
        r=next(r for r in new["rows"] if r["numero"]=="2")
        self.assertEqual(r["situacao"],"Encerrado")
        self.assertTrue(r["detalhe"]["desatualizado"])

    def test_empty_full_preserves_existing(self):
        base={"rows":[q.normalize("contratos","55600",source())],"full_at":"2026-12-01T00:00:00+00:00"}
        with self.assertRaises(ValueError):q.collect_list("contratos","55600",base,NOW,lambda *a,**k:[])

    def test_no_personal_data_or_unsafe_links(self):
        src={**source(),"DS_OBJETO":"Compra CPF 123.456.789-00 contato a@exemplo.com","LINK_CIDADAO":"javascript:alert(1)"}
        row=q.normalize("contratos","55600",src)
        self.assertNotIn("123.456.789",str(row));self.assertNotIn("a@exemplo.com",str(row));self.assertEqual(row["link"],"")
        def fetch(*a,**kw):
            return {**source(),"CONTRATADO":"Nome PF","CPF_CNPJ_CONTRATADO":"123.456.789-00","FISCAIS":[{"cpf":"12345678900"}],"VALOR_ATUAL":123}
        detail=q.detail("contratos",row,fetch)
        self.assertNotIn("Nome PF",str(detail));self.assertNotIn("cpf",str(detail));self.assertEqual(detail["valor_atual"],123)
        self.assertEqual(q.company("Empresa","11.222.333/0001-81")["cnpj"],"11222333000181")

    def test_catalog_metadata(self):
        s="despesa-orcamentaria-por-empenhos-2026"
        d=q.catalog(s,NOW,lambda url:{"success":True,"result":{"name":s,"metadata_modified":"2026-12-13T00:00:00","resources":[{"format":"ZIP"}]}})
        self.assertEqual(d["status"],"ok");self.assertEqual(d["formatos"],["ZIP"])
        self.assertEqual(q.catalog(s,NOW,lambda u:{"success":False,"error":{"__type":"Not Found Error"}})["status"],"sem_catalogo")

    def test_detail_can_recover_when_list_fails(self):
        with tempfile.TemporaryDirectory() as folder:
            p=Path(folder)/"queryon.json"
            old={"grupos":{"contratos:55600":{"rows":[q.normalize("contratos","55600",source(476)),q.normalize("contratos","55600",source(474))],"coletado_em":NOW.isoformat(),"full_at":NOW.isoformat()}}}
            p.write_text(json.dumps(old))
            def fetch(endpoint,**kw):
                if endpoint=="licitacon.contrato":
                    return {**source(int(kw["nr_contrato"])),"VALOR_ATUAL":476670.0,"DT_FINAL_VIGENCIA":"2027-02-15"}
                raise TimeoutError
            def missing(u):raise TimeoutError
            summary=q.refresh_queryon(2027,p,fetch=fetch,catalog_fetch=missing,limits={"contratos":2})
            rows=json.loads(p.read_text())["grupos"]["contratos:55600"]["rows"]
            self.assertEqual(summary["status"],"parcial")
            self.assertEqual(summary["detalhes"]["contratos_disponiveis"],2)
            self.assertEqual(summary["detalhes"]["contratos_pendentes"],0)
            self.assertTrue(all(r["detalhe"]["valor_atual"]==476670.0 for r in rows))

    def test_detail_probe_stops_on_transport_failure(self):
        with tempfile.TemporaryDirectory() as folder:
            p=Path(folder)/"queryon.json";p.write_text(json.dumps({"grupos":{"contratos:55600":{"rows":[q.normalize("contratos","55600",source(n)) for n in range(1,4)]}}}))
            probes=[]
            def fetch(endpoint,**params):
                if endpoint=="licitacon.contrato":probes.append(params["nr_contrato"])
                raise TimeoutError
            summary=q.refresh_queryon(2027,p,fetch=fetch,catalog_fetch=lambda u:None,limits={"contratos":3})
            self.assertEqual(probes,["3"])
            self.assertEqual(summary["detalhes"]["contratos_pendentes"],3)
            self.assertEqual(summary["detalhes"]["consultados"],1)

    def test_detail_retry_after_two_hours(self):
        self.assertFalse(q.retry_ready(NOW.isoformat(),NOW+dt.timedelta(hours=1)))
        self.assertTrue(q.retry_ready(NOW.isoformat(),NOW+dt.timedelta(hours=3)))

    def test_failure_preserves_previous_valid_group(self):
        with tempfile.TemporaryDirectory() as folder:
            p=Path(folder)/"queryon.json"
            old={"grupos":{"contratos:55600":{"rows":[q.normalize("contratos","55600",source())],"coletado_em":NOW.isoformat(),"full_at":NOW.isoformat()}}}
            p.write_text(json.dumps(old))
            def fail(*a,**k):raise TimeoutError
            summary=q.refresh_queryon(2027,p,fetch=fail,catalog_fetch=fail,limits={})
            saved=json.loads(p.read_text())
            self.assertEqual(summary["status"],"parcial")
            self.assertEqual(saved["grupos"]["contratos:55600"]["status"],"erro")
            self.assertEqual(saved["grupos"]["contratos:55600"]["rows"],old["grupos"]["contratos:55600"]["rows"])

    def test_physical_official_precedence(self):
        d=q.physical_progress({"PC_EXECUTADO":37.5,"PC_FINANCEIRO_EXEC":91.5})
        self.assertEqual(d["execucao_fisica"],37.5)
        self.assertEqual(d["execucao_fisica_metodo"],"oficial")
        self.assertIsNone(d["execucao_fisica_estimada"])

    def test_physical_zero_without_measurements_is_unknown(self):
        d=q.physical_progress({"PC_EXECUTADO":0,"PC_FINANCEIRO_EXEC":100,"PRAZO_EXECUCAO_LOTES":[{"PERC_EXEC":225}]})
        self.assertIsNone(d["execucao_fisica"])
        self.assertIsNone(d["execucao_fisica_estimada"])
        self.assertEqual(d["execucao_fisica_fonte"],0)
        self.assertEqual(d["execucao_fisica_metodo"],"indisponivel")

    def test_physical_initial_prices_and_quantity_measurements(self):
        m=lambda i,v,**kwargs:{"ID_MEDICAO":i,"TP_MEDICAO":"MDP","TP_SITUACAO":"C","TP_PREENCHIMENTO":"Q","PRECO_MEDIDO":v,**kwargs}
        d=q.physical_progress({"PC_EXECUTADO":0,"PC_FINANCEIRO_EXEC":65,"VL_INICIAL":1000,"VL_ACRESCIMO":200,"VL_SUPRESSAO":-100,
            "VL_REAJUSTE":500,"VL_REEQUILIBRIO":100,"MEDICOES":[m(1,220),m(2,330),{**m(3,300),"TP_MEDICAO":"REAJ"},{**m(4,550),"TP_SITUACAO":"P"}]})
        self.assertIsNone(d["execucao_fisica"])
        self.assertEqual(d["execucao_fisica_estimada"],50)
        self.assertEqual(d["valor_base_execucao_fisica"],1100)
        self.assertEqual(d["valor_medido_precos_iniciais"],550)
        self.assertEqual(d["medicoes_realizadas_quantidade"],2)
        self.assertEqual(d["execucao_fisica_metodo"],"estimativa_medicoes")

    def test_physical_rejects_inconsistent_or_nonquantity_measurements(self):
        m={"ID_MEDICAO":1,"TP_MEDICAO":"MDP","TP_SITUACAO":"C","TP_PREENCHIMENTO":"Q","PRECO_MEDIDO":50}
        x={"PC_EXECUTADO":0,"VL_INICIAL":100,"VL_ACRESCIMO":0,"VL_SUPRESSAO":0}
        for measurements in ([m,m],[{**m,"PRECO_MEDIDO":110}],[{**m,"TP_PREENCHIMENTO":"V"}],[{**m,"PRECO_MEDIDO":None}]):
            self.assertIsNone(q.physical_progress({**x,"MEDICOES":measurements})["execucao_fisica_estimada"])
        self.assertIsNone(q.physical_progress({**x,"VL_INICIAL":0,"MEDICOES":[m]})["execucao_fisica_estimada"])
        self.assertEqual(q.physical_progress({**x,"MEDICOES":[{**m,"PRECO_MEDIDO":100.004}]})["execucao_fisica_estimada"],100)

    def test_physical_legacy_rows_need_refresh(self):
        row={"detalhe":{"coletado_em":NOW.isoformat(),"execucao_fisica":0}}
        self.assertTrue(q.needs_detail("obras",row,NOW))
        row["detalhe"]["execucao_fisica_metodo"]="indisponivel"
        self.assertFalse(q.needs_detail("obras",row,NOW))

    def test_expanded_history_forces_full_despite_recent_snapshot(self):
        oldrow=q.normalize("contratos","55600",source(12,y=2026))
        oldrow["detalhe"]={"valor_atual":100,"coletado_em":NOW.isoformat()}
        old={"rows":[oldrow],"ano_minimo":2026,"coletado_em":NOW.isoformat(),"full_at":NOW.isoformat()}
        def fetch(endpoint,**params):
            self.assertNotIn("data_ultima_remessa",params)
            return [source(12,y=2026),source(2,y=2019),source(3,y=2018)]
        g=q.collect_list("contratos","55600",old,NOW,fetch)
        self.assertEqual(g["ano_minimo"],2019)
        self.assertEqual(g["modo"],"completa")
        self.assertEqual({r["ano"] for r in g["rows"]},{2019,2026})
        self.assertEqual(next(r for r in g["rows"] if r["ano"]==2026)["detalhe"]["valor_atual"],100)

    def test_history_queue_reserves_current_and_historical_budget(self):
        rows=[q.normalize("contratos","55600",source(n,y=y)) for y in (2027,2026,2025,2024,2019) for n in range(1,5)]
        selected=q.select_detail_rows("contratos",rows,6,2027)
        self.assertEqual(len(selected),6)
        self.assertEqual(sum(r["ano"]>=2026 for r in selected),4)
        self.assertEqual(len({r["ano"] for r in selected if r["ano"]<2026}),2)
        self.assertEqual(len({r["id"] for r in selected}),6)
        self.assertEqual(q.select_detail_rows("contratos",rows,0,2027),[])

if __name__=="__main__":unittest.main()
