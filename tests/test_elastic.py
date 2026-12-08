import json
import os
import tempfile
import threading
import unittest
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest import mock
from urllib.parse import parse_qs, urlparse

from synchub import elastic, saude

CHAVE = "Y2hhdmUtZGUtdGVzdGU6c2VncmVkbw=="  # FICTÍCIA


def consulta(horas=24, **extra):
    de = datetime(2026, 11, 1, 12, tzinfo=timezone.utc)
    base = {"size": 10, "query": {"bool": {"filter": [{"range": {"@timestamp": {
        "gte": de.isoformat(), "lte": (de + timedelta(hours=horas)).isoformat().replace("+00:00", "Z")}}}]}}}
    base.update(extra)
    return base


class FalsoElastic(BaseHTTPRequestHandler):
    """Responde como Elasticsearch em /logs-*/_search e como Kibana em /kbn/api/console/proxy."""
    pedidos = []

    def log_message(self, *a):
        pass

    def _responder(self, codigo, corpo, tipo="application/json"):
        dados = corpo if isinstance(corpo, bytes) else json.dumps(corpo).encode()
        self.send_response(codigo); self.send_header("Content-Type", tipo); self.end_headers(); self.wfile.write(dados)

    def _tratar(self, metodo):
        tamanho = int(self.headers.get("Content-Length") or 0)
        corpo = json.loads(self.rfile.read(tamanho) or b"null") if tamanho else None
        u = urlparse(self.path)
        caminho = u.path
        if caminho == "/semconsole/api/console/proxy":
            return self._responder(403, {"message": "sem acesso ao Console"})
        if caminho == "/semconsole/internal/search/es":
            if self.headers.get("x-elastic-internal-origin") != "Kibana":
                return self._responder(400, {"message": "origem"})
            FalsoElastic.pedidos.append({"metodo": "POST", "caminho": "interna:" + corpo["params"]["index"], "corpo": corpo["params"]["body"], "auth": self.headers.get("Authorization")})
            tam = corpo["params"]["body"].get("size")
            hits = {"total": {"value": 5, "relation": "eq"}, "hits": [] if tam == 0 else [{"_id": "b1", "_index": "logs-x", "_source": {"url": "https://x"}}]}
            return self._responder(200, {"rawResponse": {"took": 3, "hits": hits}})
        if caminho == "/sso/api/console/proxy":
            return self._responder(200, b"<html>login</html>", "text/html")
        if caminho == "/kbn/api/console/proxy":
            if self.headers.get("kbn-xsrf") != "n1toolbox":
                return self._responder(400, {"message": "missing kbn-xsrf"})
            q = parse_qs(u.query)
            caminho, metodo = q["path"][0], q["method"][0]
        FalsoElastic.pedidos.append({"metodo": metodo, "caminho": caminho, "corpo": corpo, "auth": self.headers.get("Authorization")})
        if self.headers.get("Authorization") != f"ApiKey {CHAVE}":
            return self._responder(401, {"error": {"type": "security_exception", "reason": "unable to authenticate"}})
        if caminho.startswith("/nao-existe"):
            return self._responder(404, {"error": {"root_cause": [{"reason": "no such index [nao-existe]"}]}})
        if caminho.endswith("/_field_caps") or "_field_caps" in caminho:
            return self._responder(200, {"fields": {"@timestamp": {"date": {}}, "message": {"text": {}}, "_id": {"_id": {}}}})
        if caminho.endswith("/_search"):
            if corpo.get("size") == 0:
                return self._responder(200, {"hits": {"total": {"value": 1234, "relation": "eq"}, "hits": []}})
            return self._responder(200, {"took": 7, "timed_out": False, "hits": {"total": {"value": 10000, "relation": "gte"}, "hits": [
                {"_id": "a1", "_index": "logs-2026.12.06", "_source": {"@timestamp": "2026-12-06T13:00:00Z", "message": "x" * 30000}}]}})
        return self._responder(404, {})

    def do_GET(self):
        self._tratar("GET")

    def do_POST(self):
        self._tratar("POST")


class TestElastic(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = HTTPServer(("127.0.0.1", 0), FalsoElastic)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.url = f"http://127.0.0.1:{cls.srv.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()

    def setUp(self):
        self.pasta = tempfile.mkdtemp()
        self.p = mock.patch.dict(os.environ, {"LOCALAPPDATA": self.pasta})
        self.p.start()
        elastic.apagar()
        FalsoElastic.pedidos = []

    def tearDown(self):
        self.p.stop()

    def salvar(self, **extra):
        dados = {"url": self.url, "modo": "elasticsearch", "indices": "logs-*", "autenticacao": "apikey", "apiKey": CHAVE}
        dados.update(extra)
        return elastic.configurar(dados)

    def test_salvar_testa_antes_e_nao_devolve_a_chave(self):
        r = self.salvar(campos={"pedido": "order_id, pedido", "nivel": "log.level"})
        self.assertTrue(r["configurado"])
        self.assertEqual(r["teste"]["documentos"], 1234)
        self.assertEqual([c["nome"] for c in r["teste"]["campos"]], ["@timestamp", "message"])
        self.assertEqual(r["campos"]["pedido"], ["order_id", "pedido"])
        self.assertNotIn(CHAVE, json.dumps(r))
        self.assertNotIn(CHAVE, json.dumps(elastic.config_publica()))
        with open(os.path.join(self.pasta, "N1Toolbox", "elastic.json"), encoding="utf-8") as f:
            self.assertNotIn(CHAVE, f.read())

    def test_chave_recusada_nao_salva(self):
        with self.assertRaisesRegex(RuntimeError, "recusou o login"):
            self.salvar(apiKey="OutraChaveQualquer123")
        self.assertFalse(elastic.config_publica()["configurado"])
        self.assertIn("recusou", saude.item_elastic({"modo": "elasticsearch", "indices": "logs-*"}, elastic.estado())["erroRecente"])

    def test_busca_valida_e_corta_textos_grandes(self):
        self.salvar()
        r = elastic.buscar({"consulta": consulta()})
        self.assertEqual(r["total"], 10000)
        self.assertTrue(r["maisQue"])
        self.assertEqual(r["documentos"][0]["id"], "a1")
        self.assertLess(len(r["documentos"][0]["fonte"]["message"]), 20_100)
        ultimo = FalsoElastic.pedidos[-1]
        self.assertEqual(ultimo["caminho"], "/logs-*/_search")
        self.assertEqual(ultimo["corpo"]["timeout"], "20s")
        self.assertEqual(saude.item_elastic()["estado"], "ok")

    def test_kibana_pelo_console_proxy(self):
        self.salvar(url=self.url + "/kbn/app/discover#/view/123", modo="kibana")
        self.assertEqual(elastic.config_publica()["url"], self.url + "/kbn")
        elastic.buscar({"consulta": consulta()})
        self.assertEqual(FalsoElastic.pedidos[-1]["caminho"], "/logs-*/_search")

    def test_kibana_sem_console_usa_busca_interna(self):
        self.salvar(url=self.url + "/semconsole", modo="kibana", campos={"seller": "user_id", "url": "url", "metodo": "method", "sucesso": "success"})
        self.assertEqual(elastic.config_publica()["campos"]["sucesso"], "success")
        r = elastic.buscar({"consulta": consulta()})
        self.assertEqual(r["documentos"][0]["id"], "b1")
        self.assertEqual(FalsoElastic.pedidos[-1]["caminho"], "interna:logs-*")

    def test_kibana_com_sso_explica(self):
        with self.assertRaisesRegex(RuntimeError, "SSO"):
            self.salvar(url=self.url + "/sso", modo="kibana")

    def test_regras_da_consulta(self):
        self.salvar()
        casos = [
            ({"consulta": consulta(size=500)}, "máximo 200"),
            ({"consulta": consulta(aggs={"x": {}})}, "não permitidas"),
            ({"consulta": {**consulta(), "query": {"bool": {"filter": [], "must": [{"script": {"script": "1"}}]}}}}, "script"),
            ({"consulta": {"size": 1, "query": {"match_all": {}}}}, "período"),
            ({"consulta": consulta(horas=24 * 40)}, "31 dias"),
            ({"consulta": consulta(), "indice": "outro-*"}, "lista da Conexão"),
            ({"consulta": "texto"}, "inválida"),
        ]
        for dados, msg in casos:
            with self.subTest(msg=msg):
                with self.assertRaisesRegex(ValueError, msg):
                    elastic.buscar(dados)
        self.assertFalse([p for p in FalsoElastic.pedidos if p["corpo"] and p["corpo"].get("size") != 0])  # nada recusado chegou ao Elastic

    def test_validacoes_da_conexao(self):
        for extra, msg in [({"url": "ftp://x"}, "Endereço"), ({"url": "https://u:s@x"}, "usuário ou senha"),
                           ({"indices": "*"}, "Índice inválido"), ({"indices": "logs/../x"}, "Índice inválido"),
                           ({"modo": "outro"}, "Kibana ou do Elasticsearch"), ({"campos": {"tempo": "a b"}}, "campo inválido"),
                           ({"autenticacao": "basico", "usuario": ""}, "usuário")]:
            with self.subTest(msg=msg):
                with self.assertRaisesRegex(ValueError, msg):
                    self.salvar(**extra)

    def test_chave_salva_nao_vai_para_outro_endereco(self):
        self.salvar()
        with self.assertRaisesRegex(ValueError, "API key inválida"):
            self.salvar(url="http://127.0.0.1:1", apiKey="")
        self.salvar(apiKey="")  # mesmo endereço: reaproveita
        self.assertTrue(elastic.config_publica()["temCredencial"])

    def test_indice_inexistente(self):
        self.salvar()
        with mock.patch.object(elastic, "ler_config", return_value={**elastic.ler_config(), "indices": "nao-existe"}):
            with self.assertRaisesRegex(RuntimeError, "Índice não encontrado"):
                elastic.buscar({"consulta": consulta()})

    def test_apagar(self):
        self.salvar()
        self.assertFalse(elastic.configurar({"acao": "apagar"})["configurado"])
        self.assertEqual(saude.item_elastic()["estado"], "inativo")


if __name__ == "__main__":
    unittest.main()
