import json
from pathlib import Path
import unittest

DATA=json.loads((Path(__file__).resolve().parents[1]/"site/data/dashboard.json").read_text())
class DataTests(unittest.TestCase):
    def test_rreo(self):
        for v in DATA["rreo"].values():
            self.assertLessEqual(v["paga"],v["liquidada"]+.01)
            self.assertLessEqual(v["liquidada"],v["empenhada"]+.01)
            self.assertAlmostEqual(v["receita"]-v["liquidada"],v["receita_menos_liquidada"],places=2)
    def test_dca(self):
        for v in DATA["dca"].values():
            self.assertAlmostEqual(v["receita_bruta"]-v["deducoes"],v["receita_liquida"],places=2)
            self.assertAlmostEqual(sum(x["valor"] for x in v["receitas"]),v["receita_bruta"],places=2)
            for stage in ("empenhada","liquidada","paga"):
                self.assertAlmostEqual(sum(x[stage] for x in v["funcoes"]),v[stage],places=2)
    def test_rgf(self):
        for v in DATA["rgf"].values():
            self.assertAlmostEqual(v["pessoal"]/v["rcl_ajustada"]*100,v["pessoal_pct"],places=2)
if __name__ == "__main__": unittest.main()
