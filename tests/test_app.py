"""Abertura do aplicativo (synchub/app.py): um app só, mesmo com dois cliques seguidos no atalho."""

import sys
import types
import unittest
from unittest import mock

from synchub import app


class AberturaDoApp(unittest.TestCase):
    def setUp(self):
        # pywebview só existe no Windows/no .exe: um módulo falso basta para testar a ordem da abertura.
        self.webview = types.SimpleNamespace(create_window=mock.Mock(), start=mock.Mock())
        self.patch = mock.patch.dict(sys.modules, {"webview": self.webview})
        self.patch.start()

    def tearDown(self):
        self.patch.stop()

    def test_segundo_clique_durante_a_abertura_nao_quebra(self):
        # Antes: o segundo app passava por ja_aberto() enquanto o primeiro consultava o GitHub e quebrava com
        # OSError ao abrir a mesma porta (janela de erro do PyInstaller para o analista).
        with mock.patch.object(app, "ja_aberto", side_effect=[False, True]), \
                mock.patch.object(app, "criar_servidor", side_effect=OSError("porta em uso")):
            self.assertIsNone(app.main())
        self.webview.start.assert_not_called()

    def test_porta_ocupada_por_outro_programa_continua_avisando(self):
        with mock.patch.object(app, "ja_aberto", return_value=False), \
                mock.patch.object(app, "criar_servidor", side_effect=OSError("porta em uso")):
            with self.assertRaises(OSError):
                app.main()

    def test_porta_e_ocupada_antes_de_consultar_atualizacao(self):
        ordem = []
        servidor = mock.Mock()
        servidor.serve_forever = lambda: None

        def criar():
            ordem.append("porta")
            return servidor

        def atualizar():
            ordem.append("github")
            return True  # instalador iniciado: o app fecha e libera a porta

        with mock.patch.object(app, "ja_aberto", return_value=False), \
                mock.patch.object(app, "criar_servidor", side_effect=criar), \
                mock.patch("synchub.atualizar_app.atualizar_se_houver", side_effect=atualizar):
            app.main()
        self.assertEqual(ordem, ["porta", "github"])
        servidor.server_close.assert_called_once()
        self.webview.start.assert_not_called()


if __name__ == "__main__":
    unittest.main()
