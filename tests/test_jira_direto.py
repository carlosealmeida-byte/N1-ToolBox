import json
import os
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from unittest import mock

from synchub import jira_direto

TOKEN = "TokenDeTeste1234567890abcdef"


class FalsoJira(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    chamadas = 0

    def do_GET(self):
        FalsoJira.chamadas += 1
        if self.headers.get("Authorization") == "Bearer TokenLimitado1234567890abcdef":
            self.send_response(429); self.send_header("Retry-After", "30"); self.send_header("X-RateLimit-Limit", "5")
            self.end_headers(); self.wfile.write(b"<html>Too many requests</html>"); return
        if self.headers.get("Authorization") != f"Bearer {TOKEN}":
            self.send_response(401); self.end_headers(); return
        if self.path.startswith("/rest/api/2/myself"):
            corpo = {"displayName": "Analista"}
        elif self.path.startswith("/rest/api/2/search"):
            corpo = {"issues": [{"key": "PLUGG-1", "fields": {"summary": "Notas Shopee não integram", "status": {"name": "Aberto"}}},
                                {"key": "PLUGG-2", "fields": {"summary": "Outro assunto", "status": {"name": "Fechado"}}}]}
        else:
            corpo = {"fields": {"summary": "Bug", "status": {"name": "Em andamento"}, "description": "a [link|http://x] b",
                                "comment": {"comments": [{"author": {"displayName": "Dev"}, "created": "2026", "body": "ok"}]}}}
        dados = json.dumps(corpo).encode()
        self.send_response(200); self.send_header("Content-Type", "application/json"); self.end_headers(); self.wfile.write(dados)


class TestJiraDireto(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = HTTPServer(("127.0.0.1", 0), FalsoJira)
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()
        cls.pasta = tempfile.mkdtemp()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()

    def setUp(self):
        self.p = [mock.patch.object(jira_direto, "JIRA", f"http://127.0.0.1:{self.srv.server_port}"),
                  mock.patch.dict(os.environ, {"LOCALAPPDATA": self.pasta})]
        for p in self.p:
            p.start()
        jira_direto.apagar_token()
        jira_direto._CACHE.clear()

    def tearDown(self):
        for p in self.p:
            p.stop()

    def test_token_guardado_lido_e_apagado(self):
        self.assertFalse(jira_direto.tem_token())
        jira_direto.salvar_token(TOKEN)
        self.assertEqual(jira_direto.ler_token(), TOKEN)
        jira_direto.apagar_token()
        self.assertFalse(jira_direto.tem_token())

    def test_token_invalido_recusado(self):
        with self.assertRaises(ValueError):
            jira_direto.salvar_token("curto")

    def test_busca_e_issue_com_token(self):
        jira_direto.salvar_token(TOKEN)
        self.assertEqual(jira_direto.testar(), {"usuario": "Analista"})
        r = jira_direto.atender("jiraSearch", {"termos": "notas shopee"})
        self.assertTrue(r["ok"])
        self.assertEqual(r["data"]["issues"][0]["key"], "PLUGG-1")
        i = jira_direto.atender("jiraIssue", {"key": "PLUGG-1"})["data"]
        self.assertEqual(i["descricao"], "a link b")
        self.assertEqual(i["comentarios"][0]["autor"], "Dev")

    def test_resposta_fora_do_formato_vira_erro(self):
        # Issue sem "key" na busca: antes o KeyError escapava e a janela ficava sem resposta.
        jira_direto.salvar_token(TOKEN)
        with mock.patch.object(jira_direto, "_get", return_value={"issues": [{"fields": {}}]}):
            r = jira_direto.atender("jiraSearch", {"termos": "notas shopee"})
        self.assertFalse(r["ok"])
        self.assertIn("inesperado", r["erro"])

    def test_token_recusado_explica(self):
        with self.assertRaises(RuntimeError) as e:
            jira_direto.testar("TokenErrado1234567890abcdefgh")
        self.assertIn("recusou o token", str(e.exception))

    def test_429_explica_e_nao_insiste(self):
        FalsoJira.chamadas = 0
        with self.assertRaises(RuntimeError) as e:
            jira_direto.testar("TokenLimitado1234567890abcdef")
        msg = str(e.exception)
        self.assertIn("limite de requisições (429)", msg)
        self.assertIn("esperar 30 s", msg)
        self.assertIn("X-RateLimit-Limit=5", msg)
        self.assertIn("Too many requests", msg)
        self.assertEqual(FalsoJira.chamadas, 1)

    def test_busca_repetida_usa_cache(self):
        jira_direto.salvar_token(TOKEN)
        FalsoJira.chamadas = 0
        jira_direto.buscar("notas shopee")
        jira_direto.buscar("notas shopee")
        self.assertEqual(FalsoJira.chamadas, 2)  # estrita + ampla, uma vez só

    def test_limite_zero_e_bloqueio_da_empresa(self):
        from urllib.error import HTTPError
        import email.message
        h = email.message.Message(); h["X-RateLimit-Limit"] = "0"; h["Retry-After"] = "9223372036854775807"
        erro = HTTPError("http://x", 429, "Too Many", h, None)
        with mock.patch.object(jira_direto, "urlopen", side_effect=erro):
            with self.assertRaises(RuntimeError) as e:
                jira_direto.testar("TokenQualquer1234567890abcdefgh")
        self.assertIn("bloqueia", str(e.exception))


class TestDetalheIssue(unittest.TestCase):
    """Formato ampliado da issue para o Motor de Investigação (igual ao da extensão)."""

    def test_campos_ampliados_links_e_historico_de_status(self):
        d = {"fields": {
            "summary": "Erro 500", "status": {"name": "Em Desenvolvimento", "statusCategory": {"key": "indeterminate"}},
            "priority": {"name": "Alta"}, "assignee": {"displayName": "Dev"}, "labels": ["ml"], "components": [{"name": "OrderSync"}],
            "created": "2026-12-08T10:00:00.000-0300", "updated": "2026-12-09T15:00:00.000-0300", "issuetype": {"name": "Bug"},
            "issuelinks": [{"type": {"name": "Relates", "outward": "relates to", "inward": "relates to"},
                            "outwardIssue": {"key": "PLUGG-2", "fields": {"status": {"name": "Done"}}}}],
            "comment": {"comments": [{"author": {"displayName": "Dev"}, "created": "2026-12-09", "body": "{code}x{code}ok"}]}},
            "changelog": {"histories": [{"author": {"displayName": "Dev"}, "created": "2026-12-09",
                                         "items": [{"field": "status", "fromString": "Aberto", "toString": "Em Desenvolvimento"},
                                                   {"field": "assignee", "fromString": "", "toString": "Dev"}]}]}}
        i = jira_direto.detalhe_issue("PLUGG-1", d)
        self.assertEqual(i["categoriaStatus"], "indeterminate")
        self.assertEqual((i["prioridade"], i["responsavel"], i["tipo"]), ("Alta", "Dev", "Bug"))
        self.assertEqual(i["componentes"], ["OrderSync"])
        self.assertEqual(i["links"], [{"key": "PLUGG-2", "tipo": "relates to", "direcao": "saida", "status": "Done"}])
        self.assertEqual(i["relacionadas"], ["PLUGG-2"])
        self.assertEqual(i["historico"], [{"autor": "Dev", "data": "2026-12-09", "campo": "status", "de": "Aberto", "para": "Em Desenvolvimento"}])
