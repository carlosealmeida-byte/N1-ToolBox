"""Canal entre a extensão e o aplicativo (sem abrir abas no navegador)."""
import json
import threading
import time
import unittest
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from synchub import canal_extensao, ponte
from synchub.atualizar_app import precisa_atualizar

EXT = ponte.ORIGEM_EXTENSAO


class TestCanal(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.servidor = ponte.criar_servidor(porta=0)
        threading.Thread(target=cls.servidor.serve_forever, daemon=True).start()
        cls.base = f"http://127.0.0.1:{cls.servidor.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.servidor.shutdown()
        cls.servidor.server_close()

    def req(self, caminho, corpo=None, origem=None, timeout=10):
        headers = {"Content-Type": "application/json"}
        if origem:
            headers["Origin"] = origem
        dados = None if corpo is None else json.dumps(corpo).encode()
        try:
            with urlopen(Request(self.base + caminho, data=dados, headers=headers, method="POST" if dados else "GET"), timeout=timeout) as r:
                return r.status, json.loads(r.read())
        except HTTPError as e:
            return e.code, json.loads(e.read())

    def test_get_da_extensao_sem_origin_e_aceito(self):
        # O Chrome não manda Origin nos GET da extensão; ela se identifica pelo cabeçalho X-N1-Extensao.
        with urlopen(Request(self.base + "/api/extensao/proximo", headers={"X-N1-Extensao": "9.9.9"}), timeout=40) as r:
            self.assertEqual(r.status, 200)
        self.assertEqual(self.servidor.canal.versao, "9.9.9")
        # Sem o cabeçalho (ou com Origin de site), continua bloqueado.
        self.assertEqual(self.req("/api/extensao/proximo")[0], 403)
        self.assertEqual(self.req("/api/extensao/proximo", origem="https://evil.example")[0], 403)

    def test_extensao_manda_caso_e_app_recebe_evento(self):
        inicio = self.req("/api/eventos?desde=-1")[1]["ultimo"]
        caso = {"id": "500AAA", "numero": "123", "unidadeNegocio": "PLUGG.TO", "comentarios": ["x" * 3000] * 30}
        self.assertEqual(self.req("/api/extensao/caso", {"caso": caso, "rota": "analysis"}, origem=EXT)[0], 200)
        _, ev = self.req(f"/api/eventos?desde={inicio}")
        self.assertEqual(ev["eventos"][-1]["rota"], "analysis")
        self.assertTrue(ev["eventos"][-1]["caso"])
        self.assertEqual(self.req("/api/caso")[1]["caso"]["numero"], "123")

    def test_outras_extensoes_e_paginas_sao_barradas(self):
        outra = "chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
        self.assertEqual(self.req("/api/extensao/caso", {"caso": {}, "rota": "analysis"}, origem=outra)[0], 403)
        self.assertEqual(self.req("/api/status", origem=outra)[0], 403)
        self.assertEqual(self.req("/api/caso", origem=EXT)[0], 403)  # extensão não lê de volta
        self.assertEqual(self.req("/api/extensao/caso", {"caso": {}, "rota": "analysis"})[0], 403)  # só a extensão manda caso
        self.assertEqual(self.req("/api/extensao/abrir", {"rota": "javascript:alert(1)"}, origem=EXT)[0], 400)

    def test_busca_no_jira_passa_pela_extensao(self):
        def extensao():
            _, r = self.req("/api/extensao/proximo", origem=EXT)
            p = r["pedido"]
            self.req("/api/extensao/resposta", {"id": p["id"], "ok": True, "data": {"termos": p["payload"]["termos"]}}, origem=EXT)
        self.req("/api/status", origem=EXT)
        self.servidor.canal.contato(self.servidor.canal.versao_esperada)
        threading.Thread(target=extensao, daemon=True).start()
        _, r = self.req("/api/extensao/pedir", {"acao": "jiraSearch", "payload": {"termos": "estoque"}})
        self.assertEqual(r, {"ok": True, "data": {"termos": "estoque"}})
        self.assertTrue(self.req("/api/extensao/status")[1]["conectada"])

    def test_status_informa_versao_da_extensao_do_app(self):
        _, s = self.req("/api/status", origem=EXT)
        self.assertRegex(s["extensao"], r"^\d+\.\d+\.\d+$")

    def test_instalar_extensao_so_pelo_app(self):
        self.assertEqual(self.req("/api/extensao/instalar", {}, origem=EXT)[0], 403)
        codigo, r = self.req("/api/extensao/instalar", {})
        self.assertEqual(codigo, 200)
        self.assertTrue(r["pasta"].endswith("extensao"))

    def test_acao_nao_permitida(self):
        _, r = self.req("/api/extensao/pedir", {"acao": "getCookies", "payload": {}})
        self.assertFalse(r["ok"])


class TestCanalSemExtensao(unittest.TestCase):
    def test_sem_extensao_responde_na_hora(self):
        c = canal_extensao.CanalExtensao()
        t = time.monotonic()
        r = c.pedir("jiraSearch", {"termos": "x"})
        self.assertFalse(r["ok"])
        self.assertLess(time.monotonic() - t, 1)


class TestJanelaNaoTrava(unittest.TestCase):
    def test_abrir_nao_espera_a_janela(self):
        """Clicar na extensão não pode esperar a janela (antes isso deixava o app "Não está respondendo")."""
        c = canal_extensao.CanalExtensao()
        c.ao_abrir = lambda: time.sleep(5)
        t = time.monotonic()
        c.abrir("analysis")
        self.assertLess(time.monotonic() - t, 0.5)


class TestVersaoApp(unittest.TestCase):
    def test_compara_versoes(self):
        self.assertTrue(precisa_atualizar("2026.12.7", "v2026.12.10"))
        self.assertFalse(precisa_atualizar("2026.12.10", "v2026.12.7"))
        self.assertFalse(precisa_atualizar("dev", "v2026.12.10"))


if __name__ == "__main__":
    unittest.main()


def test_busca_salesforce_pode_esperar_mais_que_o_jira():
    from synchub import canal_extensao as ce
    assert "sfBuscar" in ce.ACOES_PARA_EXTENSAO
    assert ce.TEMPO_POR_ACAO["sfBuscar"] > ce.TEMPO_RESPOSTA


def test_extensao_desatualizada_avisa_em_vez_de_esperar():
    from synchub.canal_extensao import CanalExtensao
    c = CanalExtensao()
    c.versao_esperada = "0.6.0"
    c.contato("0.4.0")
    r = c.pedir("jiraSearch", {"termos": "x"})
    assert not r["ok"] and "desatualizada" in r["erro"] and "0.4.0" in r["erro"]


def test_timeout_diz_se_a_extensao_pegou_o_pedido():
    import threading
    from synchub.canal_extensao import CanalExtensao
    c = CanalExtensao()
    c.contato("1.0.0")
    assert "não pegou" in c.pedir("jiraIssue", {"key": "PLUGG-1"}, espera=0.2)["erro"]
    threading.Thread(target=c.proximo_pedido, daemon=True).start()
    assert "não terminou" in c.pedir("jiraIssue", {"key": "PLUGG-1"}, espera=0.5)["erro"]
    assert len(c.status()["historico"]) == 2


def test_base_de_casos_fica_no_computador(tmp_path, monkeypatch):
    from synchub import ponte
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    assert ponte.ler_base_casos()["casos"] == []
    codigo, r = ponte.salvar_base_casos({"casos": [{"numero": "1", "assunto": "x"}], "atualizadoEm": "2026-12-02", "relatorio": "00O"})
    assert codigo == 200 and r["total"] == 1
    assert ponte.ler_base_casos()["casos"][0]["numero"] == "1"
    assert ponte.salvar_base_casos({"casos": "nao"})[0] == 400
