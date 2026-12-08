import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest import mock
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from synchub import ponte


class CanalFalso(BaseHTTPRequestHandler):
    """Simula o aplicativo do canal: responde conforme o pedido."""

    def log_message(self, *args):
        pass

    def do_PUT(self):
        tamanho = int(self.headers.get("Content-Length") or 0)
        corpo = self.rfile.read(tamanho)
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps({"recebido": json.loads(corpo), "auth": self.headers.get("Authorization")}).encode())

    def do_GET(self):
        if self.path.startswith("/items/"):
            self.send_response(200 if "MLB1" in self.path else 404)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            dados = {"id": "MLB1", "title": "Camiseta", "status": "active", "auth": self.headers.get("Authorization"),
                     "pictures": [{"secure_url": "https://exemplo.com/foto.jpg"}]} if "MLB1" in self.path else {"message": "item not found"}
            self.wfile.write(json.dumps(dados).encode())
            return
        if self.path.endswith("/ERRO"):
            corpo, codigo = b'{"success": false, "message": "Pedido nao encontrado no canal"}', 200
        else:
            corpo, codigo = b'{"success": true, "message": "Pedido integrado"}', 200
        self.send_response(codigo)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(corpo)


class TestPonte(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.canal = ThreadingHTTPServer(("127.0.0.1", 0), CanalFalso)
        threading.Thread(target=cls.canal.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{cls.canal.server_port}"
        cls.rotas = {
            "Canal Teste": {"pedido": base + "/orders/{user_id}/{order_id}", "todos": base + "/orders/{user_id}"},
            "Loja": {"pedido": base + "/loja/{store_id}/{order_id}"},
        }
        cls.patch = mock.patch.object(ponte, "carregar_rotas", return_value=cls.rotas)
        cls.patch.start()
        C = ponte.mod_consultas
        token = C.Campo("token", "Token de acesso", segredo=True)
        cls.consultas = [
            C.Consulta("t_anuncio", "Mercado Livre", "Anúncio", "Teste", base + "/items/{anuncio}",
                       [token, C.Campo("anuncio", "ID do anúncio")], "bearer", resumo="meli_anuncio"),
            C.Consulta("t_estoque", "Mercado Livre", "Atualizar estoque", "Teste", base + "/items/{anuncio}",
                       [token, C.Campo("anuncio", "ID do anúncio"), C.Campo("quantidade", "Novo estoque", inteiro=True)],
                       "bearer", metodo="PUT", corpo={"available_quantity": "{quantidade}"}, altera_dados=True),
        ]
        cls.patch2 = mock.patch.object(ponte, "listar_consultas", return_value=cls.consultas)
        cls.patch2.start()
        cls.servidor = ponte.criar_servidor(0)
        threading.Thread(target=cls.servidor.serve_forever, daemon=True).start()
        cls.url = f"http://127.0.0.1:{cls.servidor.server_port}"

    @classmethod
    def tearDownClass(cls):
        cls.servidor.shutdown()
        cls.canal.shutdown()
        cls.patch.stop()
        cls.patch2.stop()

    def chamar(self, caminho, dados=None, origem="", metodo=None, host=None):
        corpo = json.dumps(dados).encode() if dados is not None else None
        req = Request(self.url + caminho, data=corpo, method=metodo)
        if corpo:
            req.add_header("Content-Type", "application/json")
        origem = origem if origem != "" else self.url
        if origem:
            req.add_header("Origin", origem)
        if host:
            req.add_header("Host", host)
        try:
            with urlopen(req, timeout=10) as r:
                return r.status, dict(r.headers), json.loads(r.read() or b"{}")
        except HTTPError as e:
            return e.code, dict(e.headers), json.loads(e.read() or b"{}")

    def test_status_e_cors(self):
        codigo, cab, dados = self.chamar("/api/status")
        self.assertEqual(codigo, 200)
        self.assertEqual(dados["app"], "synchub")
        self.assertEqual(cab.get("Access-Control-Allow-Origin"), self.url)

    def test_origem_externa_bloqueada(self):
        codigo, _, _ = self.chamar("/api/status", origem="https://site-qualquer.com")
        self.assertEqual(codigo, 403)
        codigo, _, _ = self.chamar("/api/integrar", {"canal": "Canal Teste", "modo": "pedido",
                                                     "ids": {"{user_id}": "1"}, "pedido": "9"},
                                   origem="https://site-qualquer.com")
        self.assertEqual(codigo, 403)

    def test_origem_null_bloqueada(self):
        # Qualquer site gera a origem "null" (iframe com sandbox): não pode ler o chamado nem a base de casos.
        for caminho in ("/api/status", "/api/caso", "/api/sf/base"):
            self.assertEqual(self.chamar(caminho, origem="null")[0], 403, caminho)
        codigo, _, _ = self.chamar("/api/integrar", {"canal": "Canal Teste", "modo": "pedido",
                                                     "ids": {"{user_id}": "1"}, "pedido": "9"}, origem="null")
        self.assertEqual(codigo, 403)

    def test_dns_rebinding_bloqueado(self):
        # Site que aponta o próprio domínio para 127.0.0.1: GET da mesma origem chega sem Origin, mas com o Host dele.
        porta = self.servidor.server_port
        for host in (f"evil.example:{porta}", "evil.example", f"127.0.0.1.evil.example:{porta}", f"127.0.0.1:{porta + 1}", ""):
            self.assertEqual(self.chamar("/api/caso", origem=None, host=host or " ")[0], 403, host)
        self.assertEqual(self.chamar("/api/status", origem=None, host=f"localhost:{porta}")[0], 200)
        self.assertEqual(self.chamar("/api/status", origem=None, host=f"127.0.0.1:{porta}")[0], 200)

    def test_corpo_que_nao_e_objeto_responde_400(self):
        # Antes a conexão caía sem resposta (AttributeError no meio do tratamento).
        for caminho in ("/api/sf/base", "/api/jira/token", "/api/investigacoes", "/api/kb/imagem", "/api/consultar"):
            codigo, _, dados = self.chamar(caminho, [1])
            self.assertEqual(codigo, 400, caminho)
            self.assertIn("erro", dados)

    def test_programa_local_sem_origin_continua_aceito(self):
        # O próprio app (ja_aberto) e a página da janela fazem GET sem Origin.
        self.assertEqual(self.chamar("/api/status", origem=None)[0], 200)

    def test_host_permitido(self):
        self.assertTrue(ponte.host_permitido("127.0.0.1:47615", 47615))
        self.assertTrue(ponte.host_permitido("LOCALHOST:47615", 47615))
        for host in (None, "", "127.0.0.1", "127.0.0.1:1", "[::1]:47615", "evil.com:47615", "127.0.0.1:47615x"):
            self.assertFalse(ponte.host_permitido(host, 47615), host)

    def test_extensao_so_ve_status(self):
        origem = ponte.ORIGEM_EXTENSAO  # só a extensão do N1 Toolbox (ID fixo); outras são barradas
        self.assertEqual(self.chamar("/api/status", origem=origem)[0], 200)
        self.assertEqual(self.chamar("/api/status", origem="chrome-extension://abcdefghijklmnop")[0], 403)
        self.assertEqual(self.chamar("/api/rotas", origem=origem)[0], 403)
        codigo, _, _ = self.chamar("/api/integrar", {"canal": "Canal Teste", "modo": "pedido", "ids": {"{user_id}": "1"}, "pedido": "9"}, origem=origem)
        self.assertEqual(codigo, 403)

    def test_integra_pedido(self):
        codigo, _, dados = self.chamar("/api/integrar", {"canal": "Canal Teste", "modo": "pedido",
                                                         "ids": {"{user_id}": "123"}, "pedido": "ABC-1"})
        self.assertEqual(codigo, 200)
        self.assertTrue(dados["ok"])
        self.assertEqual(dados["mensagem"], "Pedido integrado")
        self.assertTrue(dados["url"].endswith("/orders/123/ABC-1"))

    def test_erro_informado_pelo_canal(self):
        _, _, dados = self.chamar("/api/integrar", {"canal": "Canal Teste", "modo": "pedido",
                                                    "ids": {"{user_id}": "123"}, "pedido": "ERRO"})
        self.assertFalse(dados["ok"])
        self.assertIn("nao encontrado", dados["mensagem"])

    def test_todos_os_pedidos(self):
        _, _, dados = self.chamar("/api/integrar", {"canal": "Canal Teste", "modo": "todos",
                                                    "ids": {"{user_id}": "123"}})
        self.assertTrue(dados["url"].endswith("/orders/123"))

    def test_validacoes(self):
        casos = [
            ({"canal": "Inexistente", "modo": "pedido"}, "não existe"),
            ({"canal": "Loja", "modo": "todos"}, "não possui rota"),
            ({"canal": "Loja", "modo": "pedido", "ids": {}, "pedido": "1"}, "ID da loja"),
            ({"canal": "Canal Teste", "modo": "pedido", "ids": {"{user_id}": "1"}}, "Pedido não informado"),
        ]
        for dados, trecho in casos:
            codigo, _, resposta = self.chamar("/api/integrar", dados)
            self.assertEqual(codigo, 400)
            self.assertIn(trecho, resposta["erro"])

    def test_nao_aceita_url_pronta(self):
        codigo, _, _ = self.chamar("/api/integrar", {"url": "http://evil.example/x"})
        self.assertEqual(codigo, 400)


    # ---------- Consultas de API ----------
    def test_catalogo_sem_segredos(self):
        codigo, _, dados = self.chamar("/api/consultas")
        self.assertEqual(codigo, 200)
        self.assertEqual(dados["canais"], ["Mercado Livre"])
        campo_token = dados["consultas"][0]["campos"][0]
        self.assertTrue(campo_token["segredo"])
        self.assertEqual(campo_token["padrao"], "")

    def test_catalogo_real_completo(self):
        self.patch2.stop()
        try:
            catalogo = ponte.catalogo_consultas()
            self.assertEqual(len(catalogo["consultas"]), len(ponte.mod_consultas.CONSULTAS))
            self.assertIn("Plugg.to", catalogo["canais"])
        finally:
            self.patch2.start()

    def test_consulta_com_resumo_e_imagens(self):
        codigo, _, dados = self.chamar("/api/consultar", {"id": "t_anuncio", "valores": {"token": "abc", "anuncio": "MLB1"}})
        self.assertEqual(codigo, 200)
        self.assertTrue(dados["ok"])
        self.assertEqual(dados["dados"]["auth"], "Bearer abc")
        self.assertTrue(dados["resumo"])
        self.assertEqual(dados["imagens"], ["https://exemplo.com/foto.jpg"])

    def test_consulta_404_explica(self):
        _, _, dados = self.chamar("/api/consultar", {"id": "t_anuncio", "valores": {"token": "abc", "anuncio": "MLB9"}})
        self.assertFalse(dados["ok"])
        self.assertIn("404", dados["mensagem"])

    def test_consulta_campo_obrigatorio(self):
        codigo, _, dados = self.chamar("/api/consultar", {"id": "t_anuncio", "valores": {"anuncio": "MLB1"}})
        self.assertEqual(codigo, 400)
        self.assertIn("Token de acesso", dados["erro"])

    def test_alteracao_exige_confirmacao(self):
        pedido = {"id": "t_estoque", "valores": {"token": "abc", "anuncio": "MLB1", "quantidade": "6"}}
        codigo, _, dados = self.chamar("/api/consultar", pedido)
        self.assertEqual(codigo, 409)
        self.assertIn("ALTERA", dados["descricao"])
        codigo, _, dados = self.chamar("/api/consultar", {**pedido, "confirmado": True})
        self.assertEqual(codigo, 200)
        self.assertEqual(dados["dados"]["recebido"], {"available_quantity": 6})

    def test_consulta_inexistente(self):
        codigo, _, _ = self.chamar("/api/consultar", {"id": "nao_existe", "valores": {}})
        self.assertEqual(codigo, 400)


if __name__ == "__main__":
    unittest.main()


class TesteImagensKb(unittest.TestCase):
    def test_salva_e_valida_imagem(self):
        import base64
        import os
        import tempfile
        with tempfile.TemporaryDirectory() as pasta, mock.patch.dict(os.environ, {"LOCALAPPDATA": pasta}):
            png = b"\x89PNG\r\n\x1a\n" + b"0" * 20
            codigo, r = ponte.salvar_imagem_kb({"tipo": "image/png", "dados": base64.b64encode(png).decode()})
            self.assertEqual(codigo, 200)
            self.assertTrue(os.path.exists(ponte.arquivo_imagem_kb(r["nome"])))
            self.assertEqual(ponte.salvar_imagem_kb({"tipo": "image/png", "dados": base64.b64encode(b"<svg>").decode()})[0], 400)
            self.assertEqual(ponte.salvar_imagem_kb({"tipo": "text/html", "dados": ""})[0], 400)
            self.assertIsNone(ponte.arquivo_imagem_kb("../segredo.png"))


class TesteOrigem(unittest.TestCase):
    def test_so_a_porta_da_ponte(self):
        self.assertTrue(ponte.origem_permitida("http://127.0.0.1:47615", 47615))
        self.assertTrue(ponte.origem_permitida("http://localhost:47615", 47615))
        self.assertTrue(ponte.origem_permitida(None, 47615))
        self.assertFalse(ponte.origem_permitida("http://localhost:3000", 47615))
        self.assertFalse(ponte.origem_permitida("http://127.0.0.1", 47615))
        self.assertFalse(ponte.origem_permitida("http://127.0.0.1:abc", 47615))
        self.assertFalse(ponte.origem_permitida("null", 47615))
        self.assertFalse(ponte.origem_permitida("https://127.0.0.1:47615", 47615))


class TestePreferencias(unittest.TestCase):
    def test_guarda_so_chaves_conhecidas(self):
        import os
        import tempfile
        with tempfile.TemporaryDirectory() as pasta, mock.patch.dict(os.environ, {"LOCALAPPDATA": pasta}):
            self.assertEqual(ponte.ler_preferencias(), {})
            modo = "n1toolbox:experiencia.modo"
            self.assertEqual(ponte.salvar_preferencias({"prefs": {modo: '"avancado"'}})[0], 200)
            self.assertEqual(ponte.ler_preferencias(), {modo: '"avancado"'})
            self.assertEqual(ponte.salvar_preferencias({"prefs": {"n1toolbox:jira.token": "x"}})[0], 400)
            self.assertEqual(ponte.salvar_preferencias({"prefs": {modo: "x" * 3000}})[0], 400)
            self.assertEqual(ponte.salvar_preferencias({"prefs": {modo: 1}})[0], 400)
            self.assertEqual(ponte.salvar_preferencias({"prefs": []})[0], 400)
            self.assertEqual(ponte.salvar_preferencias({"prefs": {modo: None}})[0], 200)
            self.assertEqual(ponte.ler_preferencias(), {})


class TesteEmailsCasos(unittest.TestCase):
    def test_junta_lotes_e_limpa(self):
        import os
        import tempfile
        with tempfile.TemporaryDirectory() as pasta, mock.patch.dict(os.environ, {"LOCALAPPDATA": pasta}):
            self.assertEqual(ponte.ler_emails_casos()["conversas"], {})
            self.assertEqual(ponte.salvar_emails_casos({"conversas": {"100": {"pergunta": "a", "coletadoEm": "1"}}})[0], 200)
            codigo, r = ponte.salvar_emails_casos({"conversas": {"200": {"pergunta": "b", "coletadoEm": "2"}}})
            self.assertEqual((codigo, r["total"]), (200, 2))
            self.assertEqual(set(ponte.ler_emails_casos()["conversas"]), {"100", "200"})
            self.assertEqual(ponte.salvar_emails_casos({"conversas": [1]})[0], 400)
            self.assertEqual(ponte.salvar_emails_casos({"conversas": {"x": "texto"}})[0], 400)
            self.assertEqual(ponte.salvar_emails_casos({"acao": "limpar"})[0], 200)
            self.assertEqual(ponte.ler_emails_casos()["conversas"], {})

    def test_limite_tira_as_mais_antigas(self):
        import os
        import tempfile
        with tempfile.TemporaryDirectory() as pasta, mock.patch.dict(os.environ, {"LOCALAPPDATA": pasta}), \
                mock.patch.object(ponte, "MAXIMO_CONVERSAS", 2):
            ponte.salvar_emails_casos({"conversas": {"1": {"coletadoEm": "2026-01"}, "2": {"coletadoEm": "2026-03"}}})
            ponte.salvar_emails_casos({"conversas": {"3": {"coletadoEm": "2026-02"}}})
            self.assertEqual(set(ponte.ler_emails_casos()["conversas"]), {"2", "3"})
