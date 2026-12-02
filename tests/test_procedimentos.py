import json
import os
import tempfile
import threading
import unittest
from unittest import mock
from urllib.request import Request, urlopen

from synchub import investigacoes, ponte, procedimentos as proc


def exemplo(i="abc123", **extra):
    return {"id": i, "titulo": "Estoque não atualiza", "marketplace": "Shopee", "categoria": "Estoque",
            "passos": [{"id": "p1", "texto": "Conferir o SKU no painel"}, {"id": "p2", "texto": "   "}], **extra}


class TestProcedimentos(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.env = mock.patch.dict(os.environ, {"LOCALAPPDATA": self.tmp.name})
        self.env.start()

    def tearDown(self):
        self.env.stop()
        self.tmp.cleanup()

    def test_comeca_vazio(self):
        self.assertEqual(proc.ler(), [])

    def test_salva_valida_e_apaga(self):
        p = proc.salvar(exemplo(extra_desconhecido=1))
        self.assertEqual([s["texto"] for s in p["passos"]], ["Conferir o SKU no painel"])  # passo vazio sai
        self.assertNotIn("extra_desconhecido", p)
        with self.assertRaises(ValueError):
            proc.salvar(exemplo(titulo=" "))
        with self.assertRaises(ValueError):
            proc.salvar(exemplo(passos=[]))
        self.assertTrue(proc.apagar("abc123"))
        self.assertEqual(proc.ler(), [])

    def test_importar_junta_e_ignora_invalidos(self):
        proc.salvar(exemplo("aaaaaa"))
        n = proc.importar([exemplo("aaaaaa", titulo="Novo"), exemplo("bbbbbb"), {"id": "../x"}])
        self.assertEqual(n, 2)
        self.assertEqual(sorted(p["titulo"] for p in proc.ler()), ["Estoque não atualiza", "Novo"])
        with self.assertRaises(ValueError):
            proc.importar("lixo")

    def test_exportar_json(self):
        with mock.patch.object(investigacoes, "pasta_downloads", return_value=self.tmp.name):
            self.assertTrue(investigacoes.exportar("procs", "[]", "json").endswith("procs.json"))
            self.assertTrue(investigacoes.exportar("x", "a", "exe").endswith("x.md"))

    def test_rotas(self):
        servidor = ponte.criar_servidor(0)
        threading.Thread(target=servidor.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{servidor.server_port}"
        try:
            corpo = json.dumps({"acao": "salvar", "procedimento": exemplo()}).encode()
            with urlopen(Request(base + "/api/procedimentos", data=corpo, headers={"Content-Type": "application/json"}), timeout=5) as r:
                self.assertEqual(json.loads(r.read())["procedimento"]["titulo"], "Estoque não atualiza")
            with urlopen(base + "/api/procedimentos", timeout=5) as r:
                self.assertEqual(len(json.loads(r.read())["procedimentos"]), 1)
        finally:
            servidor.shutdown()
            servidor.server_close()


if __name__ == "__main__":
    unittest.main()
