import unittest
from unittest import mock

from synchub import atualizar_app


class TestVerificar(unittest.TestCase):
    def test_versao_nova(self):
        with mock.patch.object(atualizar_app, "VERSAO_APP", "2026.12.3"), \
             mock.patch.object(atualizar_app, "ultima_release", return_value=("v2026.12.9", "https://x/N1Toolbox-Setup.exe")):
            r = atualizar_app.verificar()
        self.assertTrue(r["haNova"])
        self.assertEqual(r["publicada"], "v2026.12.9")
        self.assertTrue(r["pagina"].endswith("/releases/latest"))

    def test_ja_na_ultima(self):
        with mock.patch.object(atualizar_app, "VERSAO_APP", "2026.12.9"), \
             mock.patch.object(atualizar_app, "ultima_release", return_value=("v2026.12.9", "https://x/N1Toolbox-Setup.exe")):
            self.assertFalse(atualizar_app.verificar()["haNova"])

    def test_desenvolvimento_nunca_instala(self):
        with mock.patch.object(atualizar_app, "VERSAO_APP", "dev"), \
             mock.patch.object(atualizar_app, "ultima_release", return_value=("v2026.12.9", "https://x/N1Toolbox-Setup.exe")):
            r = atualizar_app.verificar()
            self.assertFalse(r["haNova"])
            self.assertFalse(r["podeInstalar"])
            self.assertFalse(atualizar_app.atualizar_agora())

    def test_atualizar_agora_confere_de_novo(self):
        with mock.patch.object(atualizar_app, "VERSAO_APP", "2026.12.3"), \
             mock.patch.object(atualizar_app, "pode_instalar", return_value=True), \
             mock.patch.object(atualizar_app, "ultima_release", return_value=("v2026.12.9", "https://x/N1Toolbox-Setup.exe")), \
             mock.patch.object(atualizar_app, "instalar", return_value=True) as instalar:
            self.assertTrue(atualizar_app.atualizar_agora())
            instalar.assert_called_once_with("https://x/N1Toolbox-Setup.exe")


if __name__ == "__main__":
    unittest.main()
