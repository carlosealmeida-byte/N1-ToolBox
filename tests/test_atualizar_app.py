import unittest
from unittest import mock

from synchub import atualizar_app


class TestVerificar(unittest.TestCase):
    def test_versao_nova(self):
        with mock.patch.object(atualizar_app, "VERSAO_APP", "2026.12.3"), \
             mock.patch.object(atualizar_app, "ultima_release", return_value=("v2026.12.9", "https://x/N1Toolbox-Setup.exe", "a" * 64)):
            r = atualizar_app.verificar()
        self.assertTrue(r["haNova"])
        self.assertEqual(r["publicada"], "v2026.12.9")
        self.assertTrue(r["pagina"].endswith("/releases/latest"))

    def test_ja_na_ultima(self):
        with mock.patch.object(atualizar_app, "VERSAO_APP", "2026.12.9"), \
             mock.patch.object(atualizar_app, "ultima_release", return_value=("v2026.12.9", "https://x/N1Toolbox-Setup.exe", "a" * 64)):
            self.assertFalse(atualizar_app.verificar()["haNova"])

    def test_desenvolvimento_nunca_instala(self):
        with mock.patch.object(atualizar_app, "VERSAO_APP", "dev"), \
             mock.patch.object(atualizar_app, "ultima_release", return_value=("v2026.12.9", "https://x/N1Toolbox-Setup.exe", "a" * 64)):
            r = atualizar_app.verificar()
            self.assertFalse(r["haNova"])
            self.assertFalse(r["podeInstalar"])
            self.assertFalse(atualizar_app.atualizar_agora())

    def test_atualizar_agora_confere_de_novo(self):
        with mock.patch.object(atualizar_app, "VERSAO_APP", "2026.12.3"), \
             mock.patch.object(atualizar_app, "pode_instalar", return_value=True), \
             mock.patch.object(atualizar_app, "ultima_release", return_value=("v2026.12.9", "https://x/N1Toolbox-Setup.exe", "a" * 64)), \
             mock.patch.object(atualizar_app, "instalar", return_value=True) as instalar:
            self.assertTrue(atualizar_app.atualizar_agora())
            instalar.assert_called_once_with("https://x/N1Toolbox-Setup.exe", "a" * 64)


class TestInstalador(unittest.TestCase):
    EXE = b"MZ" + b"\x00" * 100

    def release(self, url="https://github.com/o/r/releases/download/v1/N1Toolbox-Setup.exe", digest=None):
        import hashlib
        import json
        asset = {"name": "N1Toolbox-Setup.exe", "browser_download_url": url,
                 "digest": digest if digest is not None else "sha256:" + hashlib.sha256(self.EXE).hexdigest()}
        return json.dumps({"tag_name": "v2026.12.9", "assets": [asset]}).encode()

    def test_le_hash_e_recusa_outro_endereco(self):
        with mock.patch.object(atualizar_app, "_get", return_value=self.release()):
            tag, url, sha = atualizar_app.ultima_release("o/r")
        self.assertEqual(len(sha), 64)
        self.assertTrue(url)
        with mock.patch.object(atualizar_app, "_get", return_value=self.release(url="https://evil/N1Toolbox-Setup.exe")):
            self.assertEqual(atualizar_app.ultima_release("o/r")[1], "")
        with mock.patch.object(atualizar_app, "_get", return_value=self.release(digest="")):
            self.assertEqual(atualizar_app.ultima_release("o/r")[2], "")

    def test_so_executa_com_hash_igual(self):
        import hashlib
        certo = hashlib.sha256(self.EXE).hexdigest()
        with mock.patch.object(atualizar_app, "_get", return_value=self.EXE), \
             mock.patch.object(atualizar_app.subprocess, "Popen") as popen, \
             mock.patch("builtins.open", mock.mock_open()):
            self.assertFalse(atualizar_app.instalar("u", ""))
            self.assertFalse(atualizar_app.instalar("u", "0" * 64))
            popen.assert_not_called()
            self.assertTrue(atualizar_app.instalar("u", certo))
            popen.assert_called_once()


if __name__ == "__main__":
    unittest.main()
