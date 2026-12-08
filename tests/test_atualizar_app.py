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


class TestPeloSite(unittest.TestCase):
    """API do GitHub recusando (limite por IP): a Release é lida pelo github.com, com o hash do .sha256."""

    def test_cai_para_o_site_quando_a_api_recusa(self):
        from urllib.error import HTTPError
        sha = "b" * 64
        recusa = HTTPError("u", 403, "rate limit", {}, None)

        def get(url, timeout=None):
            if "api.github.com" in url:
                raise recusa
            self.assertTrue(url.endswith("/releases/download/v2026.12.101/N1Toolbox-Setup.exe.sha256"))
            return f"{sha}  N1Toolbox-Setup.exe".encode()
        with mock.patch.object(atualizar_app, "_get", side_effect=get), \
             mock.patch.object(atualizar_app, "_url_final", return_value="https://github.com/o/r/releases/tag/v2026.12.101"):
            tag, url, h = atualizar_app.ultima_release("o/r")
        self.assertEqual(tag, "v2026.12.101")
        self.assertEqual(url, "https://github.com/o/r/releases/download/v2026.12.101/N1Toolbox-Setup.exe")
        self.assertEqual(h, sha)

    def test_sem_hash_avisa_mas_nao_instala(self):
        def get(url, timeout=None):
            raise OSError("sem api")
        with mock.patch.object(atualizar_app, "_get", side_effect=get), \
             mock.patch.object(atualizar_app, "_url_final", return_value="https://github.com/o/r/releases/tag/v2026.12.101"):
            self.assertEqual(atualizar_app.ultima_release("o/r"), ("v2026.12.101", "", ""))

    def test_redirecionamento_estranho_mantem_o_erro_da_api(self):
        from urllib.error import HTTPError
        with mock.patch.object(atualizar_app, "_get", side_effect=HTTPError("u", 403, "x", {}, None)), \
             mock.patch.object(atualizar_app, "_url_final", return_value="https://evil.example/releases/tag/v9"):
            with self.assertRaises(HTTPError):
                atualizar_app.ultima_release("o/r")

    def test_motivo_legivel(self):
        import ssl
        from urllib.error import HTTPError, URLError
        self.assertIn("limitou", atualizar_app.motivo(HTTPError("u", 403, "x", {}, None)))
        self.assertIn("certificado", atualizar_app.motivo(URLError(ssl.SSLError("bad"))))
        self.assertIn("demorou", atualizar_app.motivo(URLError(TimeoutError("timed out"))))
        self.assertIn("sem conexão", atualizar_app.motivo(URLError("getaddrinfo failed")))


if __name__ == "__main__":
    unittest.main()
