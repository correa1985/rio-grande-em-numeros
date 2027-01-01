"""Testa a virada de exercício e o critério de contingência sem acessar a rede."""
import datetime as dt
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
import supplier
import update

class RetryTests(unittest.TestCase):
    def test_previous_year_always_first(self):
        with patch.object(supplier,"refresh_supplier_year",side_effect=[{"status":"ok"},{"status":"erro"}]) as fetch:
            result=supplier.refresh_suppliers(2027)
        self.assertEqual([c.args[0] for c in fetch.call_args_list],[2026,2027])
        self.assertEqual(result["2026"]["status"],"ok")
        self.assertEqual(result["2027"]["status"],"erro")

    def test_failed_previous_does_not_stop_current(self):
        with patch.object(supplier,"refresh_supplier_year",side_effect=[{"status":"erro"},{"status":"ok"}]) as fetch:
            result=supplier.refresh_suppliers(2027)
        self.assertEqual(fetch.call_count,2)
        self.assertEqual(result["2027"]["status"],"ok")

    def test_contingency_only_skips_complete_today(self):
        now=dt.datetime(2027,1,1,12,tzinfo=update.BRASIL)
        status={"completa":True,"run_id":"12345","tentativa_em":"2027-01-01T09:17:00+00:00"}
        self.assertEqual(update.successful_run_today({"coleta_status":status},now),"12345")
        self.assertEqual(update.successful_run_today({"coleta_status":{**status,"completa":False}},now),"")
        self.assertEqual(update.successful_run_today({"coleta_status":{**status,"tentativa_em":"2027-01-01T00:31:00+00:00"}},now),"")
        self.assertEqual(update.successful_run_today({},now),"")
        self.assertEqual(update.successful_run_today({"coleta_status":{**status,"run_id":"bad"}},now),"")

if __name__=="__main__":unittest.main()
