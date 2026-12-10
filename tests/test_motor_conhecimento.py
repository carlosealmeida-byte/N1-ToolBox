import os
import tempfile
import unittest
from unittest import mock

from synchub import motor_conhecimento as mc


def entrada(**extra):
    base = {"id": "m00098765abc", "chamado": "00098765", "assunto": "Pedidos não integram", "causaConfirmada": "", "solucao": "",
            "resultado": "", "assinatura": {"http": ["http 500"]}, "versoes": [{"versao": 1, "em": "2026-12-10T12:00:00Z"}]}
    base.update(extra)
    return base


class TestMotorConhecimento(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.env = mock.patch.dict(os.environ, {"LOCALAPPDATA": self.tmp.name})
        self.env.start()

    def tearDown(self):
        self.env.stop()
        self.tmp.cleanup()

    def test_salva_le_e_apaga(self):
        mc.salvar(entrada())
        self.assertEqual(mc.ler()[0]["chamado"], "00098765")
        self.assertTrue(mc.apagar("m00098765abc"))
        self.assertEqual(mc.ler(), [])

    def test_valida_e_oculta_segredos(self):
        with self.assertRaises(ValueError):
            mc.salvar({"id": "../x", "versoes": []})
        with self.assertRaises(ValueError):
            mc.salvar({"id": "abcdef123"})
        limpa = mc.salvar(entrada(problema="Authorization: Bearer abcdefghijklmnop1234 e token=segredo123", **{"<script>": "x"}))
        self.assertNotIn("abcdefghijklmnop1234", limpa["problema"])
        self.assertNotIn("segredo123", limpa["problema"])
        self.assertNotIn("<script>", limpa)

    def test_nao_apaga_versoes_nem_conclusao(self):
        mc.salvar(entrada(solucao="Reautorizar a conta", versoes=[{"versao": 1}, {"versao": 2}]))
        with self.assertRaises(mc.Conflito):
            mc.salvar(entrada(solucao="Reautorizar a conta", versoes=[{"versao": 1}]))
        with self.assertRaises(mc.Conflito):
            mc.salvar(entrada(versoes=[{"versao": 1}, {"versao": 2}, {"versao": 3}]))
        mc.salvar(entrada(solucao="Reautorizar a conta", versoes=[{"versao": 1}, {"versao": 2}, {"versao": 3}]))
        self.assertEqual(len(mc.ler()[0]["versoes"]), 3)

    def test_um_chamado_uma_entrada(self):
        mc.salvar(entrada())
        status, corpo = mc.atender({"acao": "salvar", "entrada": entrada(id="moutroid123")})
        self.assertEqual(status, 409)
        self.assertIn("já tem uma investigação", corpo["erro"])
        self.assertEqual(len(mc.ler()), 1)

    def test_rota_do_motor(self):
        from synchub import ponte
        self.assertIs(ponte.motor_conhecimento, mc)
        status, _ = mc.atender({"acao": "salvar", "entrada": entrada()})
        self.assertEqual(status, 200)
        self.assertEqual(mc.atender({"acao": "apagar", "id": "m00098765abc"}), (200, {"ok": True}))


if __name__ == "__main__":
    unittest.main()
