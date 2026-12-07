import json
import os
import tempfile
import threading
import unittest
from unittest import mock
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from synchub import base_conhecimento as kb, ponte

ARTIGO = {"id": "a1", "title": "Estoque", "body": "texto ![](kb-img:0123456789abcdef01234567.png)", "category": "Integrações",
          "source": "docx", "sourceName": "Doc do time", "status": "aprovado", "updatedAt": "2026-12-02T00:00:00Z", "redacted": 2}


class TestBaseConhecimento(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.env = mock.patch.dict(os.environ, {"LOCALAPPDATA": self.tmp.name})
        self.env.start()

    def tearDown(self):
        self.env.stop()
        self.tmp.cleanup()

    def test_migra_uma_vez_e_preserva_o_corpo(self):
        self.assertFalse(kb.existe())
        self.assertEqual(kb.substituir([ARTIGO, {"id": "a1"}, "lixo", {"sem": "id"}], so_se_vazio=True), 1)
        self.assertEqual(kb.ler(), [ARTIGO])  # corpo, kb-img: e campos iguais
        with self.assertRaises(FileExistsError):
            kb.substituir([], so_se_vazio=True)  # migração nunca sobrescreve

    def test_guarda_a_versao_anterior(self):
        kb.substituir([ARTIGO])
        kb.substituir([])
        self.assertEqual(kb.ler(), [])
        with open(os.path.join(self.tmp.name, "N1Toolbox", "kb.anterior.json"), encoding="utf-8") as f:
            self.assertEqual(json.load(f), [ARTIGO])

    def test_gravacao_que_falha_nao_some_com_a_base(self):
        # Antes: o kb.json era movido antes de gravar; com disco cheio a base aparecia vazia
        # e a migração do localStorage era aceita por cima.
        kb.substituir([ARTIGO])
        abrir = open

        def disco_cheio(caminho, *a, **k):
            if str(caminho).endswith(".tmp"):
                raise OSError(28, "No space left on device")
            return abrir(caminho, *a, **k)
        with mock.patch("builtins.open", side_effect=disco_cheio), self.assertRaises(OSError):
            kb.substituir([])
        self.assertTrue(kb.existe())
        self.assertEqual(kb.ler(), [ARTIGO])
        with self.assertRaises(FileExistsError):
            kb.substituir([], so_se_vazio=True)
        self.assertFalse(os.path.exists(kb.arquivo() + ".tmp"))

    def test_rotas(self):
        servidor = ponte.criar_servidor(0)
        threading.Thread(target=servidor.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{servidor.server_port}/api/kb/artigos"

        def post(corpo):
            return urlopen(Request(base, data=json.dumps(corpo).encode(), headers={"Content-Type": "application/json"}), timeout=5)
        try:
            with urlopen(base, timeout=5) as r:
                self.assertEqual(json.loads(r.read()), {"existe": False, "artigos": []})
            with post({"acao": "migrar", "artigos": [ARTIGO]}) as r:
                self.assertEqual(json.loads(r.read())["gravados"], 1)
            with self.assertRaises(HTTPError) as e:
                post({"acao": "migrar", "artigos": []})
            self.assertEqual(e.exception.code, 409)
            with urlopen(base, timeout=5) as r:
                self.assertEqual(json.loads(r.read())["artigos"], [ARTIGO])
        finally:
            servidor.shutdown()
            servidor.server_close()


if __name__ == "__main__":
    unittest.main()
