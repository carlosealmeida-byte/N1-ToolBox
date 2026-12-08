import json
import os
import tempfile
import threading
import unittest
from unittest import mock
from urllib.request import Request, urlopen

from synchub import investigacoes as inv, ponte


class TestInvestigacoes(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.env = mock.patch.dict(os.environ, {"LOCALAPPDATA": self.tmp.name})
        self.env.start()

    def tearDown(self):
        self.env.stop()
        self.tmp.cleanup()

    def test_salva_le_e_apaga(self):
        inv.salvar({"id": "abc123", "chamado": "06980828", "marketplace": "Shopee",
                    "evidencias": [{"id": "e1", "tipo": "log", "classe": "direta", "origem": "Kibana", "conteudo": "estoque=0"}]})
        lista = inv.ler()
        self.assertEqual(lista[0]["chamado"], "06980828")
        self.assertEqual(lista[0]["evidencias"][0]["classe"], "direta")
        self.assertTrue(inv.apagar("abc123"))
        self.assertEqual(inv.ler(), [])

    def test_valida_campos(self):
        with self.assertRaises(ValueError):
            inv.salvar({"id": "../x"})
        limpa = inv.validar({"id": "abc123", "situacao": "hackeada", "extra": "x",
                             "evidencias": [{"tipo": "virus", "classe": "certeza", "imagem": "http://evil/x.png"}, "lixo"]})
        self.assertEqual(limpa["situacao"], "aberta")
        self.assertNotIn("extra", limpa)
        e = limpa["evidencias"]
        self.assertEqual(len(e), 1)
        self.assertEqual((e[0]["tipo"], e[0]["classe"], e[0]["imagem"]), ("outro", "relacionada", ""))

    def test_salvar_de_novo_substitui_e_mais_recente_primeiro(self):
        inv.salvar({"id": "aaaaaa", "problema": "1"})
        inv.salvar({"id": "bbbbbb", "problema": "2"})
        inv.salvar({"id": "aaaaaa", "problema": "1b"})
        self.assertEqual([(i["id"], i["problema"]) for i in inv.ler()], [("aaaaaa", "1b"), ("bbbbbb", "2")])

    def test_exportar_nao_aceita_caminho(self):
        with mock.patch.object(inv, "pasta_downloads", return_value=self.tmp.name):
            caminho = inv.exportar("../../Windows/x", "# Relatório")
        self.assertEqual(os.path.dirname(caminho), self.tmp.name)
        self.assertTrue(caminho.endswith("Windowsx.md"))
        with self.assertRaises(ValueError):
            inv.exportar("x", "   ")

    def test_exportar_json(self):
        with mock.patch.object(inv, "pasta_downloads", return_value=self.tmp.name):
            self.assertTrue(inv.exportar("x", "[]", "json").endswith("x.json"))
            self.assertTrue(inv.exportar("x", "a", "exe").endswith("x.md"))

    def test_exportar_nao_sobrescreve(self):
        with mock.patch.object(inv, "pasta_downloads", return_value=self.tmp.name):
            primeiro = inv.exportar("rel", "um")
            segundo = inv.exportar("rel", "dois")
        self.assertTrue(segundo.endswith("rel (2).md"))
        with open(primeiro, encoding="utf-8") as f:
            self.assertEqual(f.read(), "um")

    def test_rotas(self):
        servidor = ponte.criar_servidor(0)
        threading.Thread(target=servidor.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{servidor.server_port}"
        try:
            corpo = json.dumps({"acao": "salvar", "investigacao": {"id": "abc123", "chamado": "1"}}).encode()
            with urlopen(Request(base + "/api/investigacoes", data=corpo, headers={"Content-Type": "application/json"}), timeout=5) as r:
                self.assertEqual(json.loads(r.read())["investigacao"]["chamado"], "1")
            with urlopen(base + "/api/investigacoes", timeout=5) as r:
                self.assertEqual(len(json.loads(r.read())["investigacoes"]), 1)
        finally:
            servidor.shutdown()
            servidor.server_close()


if __name__ == "__main__":
    unittest.main()
