import io
import os
import tempfile
import unittest
import zipfile
from unittest import mock

from synchub import atualizar as at


def zip_do_github(arquivos, raiz="synchub-abc123"):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for nome, conteudo in arquivos.items():
            z.writestr(f"{raiz}/{nome}", conteudo)
    return buf.getvalue()


class TestAtualizar(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.d = self.tmp.name
        for rel, txt in {
            "synchub/ponte.py": "antigo", ".venv/marcador": "venv local", "config/consultas.json": '{"netshoes_client_id": "meu"}',
            "dados/base.json": "dados do usuario", "Abrir N1 Toolbox.bat": "bat antigo", ".versao": "sha-antigo",
        }.items():
            os.makedirs(os.path.dirname(os.path.join(self.d, rel)) or self.d, exist_ok=True)
            with open(os.path.join(self.d, rel), "w", encoding="utf-8") as f:
                f.write(txt)
        self.novo = zip_do_github({
            "synchub/ponte.py": "novo", "n1toolbox/index.html": "<html>novo</html>", ".venv/marcador": "NAO",
            "config/consultas.json": '{"netshoes_client_id": ""}', "dados/base.json": "NAO", "Abrir N1 Toolbox.bat": "bat novo",
        })
        self.cfg = mock.patch.object(at, "ler_config", return_value=dict(at.PADRAO))
        self.cfg.start()
        self.livre = mock.patch.object(at, "app_em_uso", return_value=False)
        self.livre.start()
        self.versao = mock.patch.object(at, "versao_instalada", side_effect=lambda: open(os.path.join(self.d, ".versao")).read())
        self.versao.start()

    def tearDown(self):
        mock.patch.stopall()
        self.tmp.cleanup()

    def ler(self, rel):
        with open(os.path.join(self.d, rel), encoding="utf-8") as f:
            return f.read()

    def test_atualiza_preservando_o_que_e_local(self):
        with mock.patch.object(at, "ultimo_commit", return_value=("sha-novo", "msg")), mock.patch.object(at, "_get", return_value=self.novo):
            self.assertEqual(at.atualizar(self.d, saida=lambda *_: None), "atualizado")
        self.assertEqual(self.ler("synchub/ponte.py"), "novo")
        self.assertEqual(self.ler("n1toolbox/index.html"), "<html>novo</html>")
        self.assertEqual(self.ler(".venv/marcador"), "venv local")
        self.assertIn("meu", self.ler("config/consultas.json"))
        self.assertEqual(self.ler("dados/base.json"), "dados do usuario")
        self.assertEqual(self.ler(".versao"), "sha-novo")
        # o .bat em uso não é sobrescrito: vai como .novo para o próprio .bat trocar
        self.assertEqual(self.ler("Abrir N1 Toolbox.bat"), "bat antigo")
        self.assertEqual(self.ler("Abrir N1 Toolbox.bat.novo"), "bat novo")

    def test_em_dia_nao_baixa(self):
        with mock.patch.object(at, "ultimo_commit", return_value=("sha-antigo", "")), mock.patch.object(at, "_get") as get:
            self.assertEqual(at.atualizar(self.d), "em-dia")
            get.assert_not_called()

    def test_sem_conexao_segue(self):
        with mock.patch.object(at, "ultimo_commit", side_effect=OSError("sem rede")):
            self.assertEqual(at.atualizar(self.d), "sem-conexao")
        self.assertEqual(self.ler("synchub/ponte.py"), "antigo")

    def test_pacote_invalido_nao_aplica(self):
        ruim = zip_do_github({"README.md": "outro projeto"})
        with mock.patch.object(at, "ultimo_commit", return_value=("sha-x", "")), mock.patch.object(at, "_get", return_value=ruim):
            self.assertEqual(at.atualizar(self.d, saida=lambda *_: None), "falhou")
        self.assertEqual(self.ler(".versao"), "sha-antigo")

    def test_app_aberto_nao_atualiza(self):
        with mock.patch.object(at, "app_em_uso", return_value=True), mock.patch.object(at, "ultimo_commit") as uc:
            self.assertEqual(at.atualizar(self.d), "app-aberto")
            uc.assert_not_called()


if __name__ == "__main__":
    unittest.main()
