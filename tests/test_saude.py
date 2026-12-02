import json
import threading
import time
import unittest
from urllib.request import urlopen

from synchub import ponte, saude, status_plugg


def por_chave(r):
    return {i["chave"]: i for i in r["itens"]}


class TestSaude(unittest.TestCase):
    def setUp(self):
        saude._teste_jira.update(em=0.0, resultado=None)
        self.servidor = ponte.criar_servidor(0)
        self.servidor.status_plugg = status_plugg.StatusPlugg(lambda: {"servicos": []})
        self.base = lambda: {"casos": [], "atualizadoEm": None}

    def tearDown(self):
        self.servidor.server_close()

    def verificar(self, token=False, testar=lambda: {"usuario": "Ana"}):
        return por_chave(saude.verificar(self.servidor, self.base, "dev", tem_token=lambda: token, testar=testar))

    def test_tudo_inativo_ao_abrir(self):
        r = self.verificar()
        self.assertEqual(r["motor"]["estado"], "ok")
        self.assertEqual(r["extensao"]["estado"], "inativo")
        self.assertEqual(r["jira"]["estado"], "inativo")
        self.assertEqual(r["salesforce"]["estado"], "inativo")
        self.assertEqual(r["status"]["estado"], "inativo")
        self.assertEqual(r["ia"]["estado"], "inativo")

    def test_extensao_conectada_e_desatualizada(self):
        canal = self.servidor.canal
        canal.contato("1.0")
        self.assertEqual(self.verificar()["extensao"]["estado"], "ok")
        canal.versao_esperada = "2.0"
        e = self.verificar()["extensao"]
        self.assertEqual(e["estado"], "atencao")
        self.assertIn("Recarregar", e["orientacao"])

    def test_extensao_que_sumiu(self):
        canal = self.servidor.canal
        canal.contato("1.0")
        canal.ultimo_contato = time.monotonic() - 600
        self.assertEqual(self.verificar()["extensao"]["estado"], "erro")

    def test_jira_token_testado_de_verdade(self):
        chamadas = []

        def testar():
            chamadas.append(1)
            return {"usuario": "Ana"}
        r = self.verificar(token=True, testar=testar)
        self.assertEqual(r["jira"]["estado"], "ok")
        self.assertIn("Ana", r["jira"]["resumo"])
        self.verificar(token=True, testar=testar)
        self.assertEqual(len(chamadas), 1)  # não testa a cada clique

    def test_jira_token_recusado(self):
        def testar():
            raise RuntimeError("O Jira recusou o token (401).")
        j = self.verificar(token=True, testar=testar)["jira"]
        self.assertEqual(j["estado"], "erro")
        self.assertIn("401", j["erroRecente"])

    def test_erro_recente_pela_extensao_e_recuperacao(self):
        canal = self.servidor.canal
        canal.contato("1.0")
        canal._resultado("jiraSearch", False, "Sem conexão com o Jira")
        self.assertEqual(self.verificar()["jira"]["estado"], "erro")
        time.sleep(0.01)
        canal._resultado("jiraSearch", True)
        j = self.verificar()["jira"]
        self.assertEqual(j["estado"], "ok")
        self.assertEqual(j["erroRecente"], "")  # erro antigo não aparece depois de um sucesso

    def test_salesforce_com_base_antiga(self):
        self.base = lambda: {"casos": [{"numero": "1"}] * 3, "atualizadoEm": "2020-01-01T00:00:00Z"}
        s = self.verificar()["salesforce"]
        self.assertEqual(s["estado"], "atencao")
        self.assertIn("3 casos", s["resumo"])

    def test_status_da_plugg_reflete_o_cache(self):
        self.servidor.status_plugg.obter()
        self.assertEqual(self.verificar()["status"]["estado"], "ok")

    def test_rota(self):
        threading.Thread(target=self.servidor.serve_forever, daemon=True).start()
        try:
            with urlopen(f"http://127.0.0.1:{self.servidor.server_port}/api/saude", timeout=10) as r:
                d = json.loads(r.read())
            self.assertEqual(d["itens"][0]["chave"], "motor")
            self.assertTrue(d["verificadoEm"])
        finally:
            self.servidor.shutdown()


if __name__ == "__main__":
    unittest.main()
