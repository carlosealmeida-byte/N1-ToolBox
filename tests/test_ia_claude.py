import json
import os
import tempfile
import types
import unittest
from unittest import mock

from synchub import ia_claude


class ClienteFalso:
    def __init__(self, saida, stop="end_turn"):
        self.pedidos = []
        bloco = types.SimpleNamespace(type="text", text=json.dumps(saida))
        resposta = types.SimpleNamespace(content=[bloco], stop_reason=stop, model="claude-opus-5-5",
                                         usage=types.SimpleNamespace(input_tokens=100, output_tokens=50))
        self.beta = types.SimpleNamespace(messages=types.SimpleNamespace(create=lambda **kw: (self.pedidos.append(kw), resposta)[1]))


SAIDA = {"problema": "p", "informado": "i", "encontrado": [], "testes": [], "hipoteses": [], "pendente": [],
         "proximos_passos": [], "resposta": "Olá, tudo bem?", "confianca": "media"}


class TesteIaClaude(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.env = mock.patch.dict(os.environ, {"LOCALAPPDATA": self.tmp.name})
        self.env.start()

    def tearDown(self):
        self.env.stop()
        self.tmp.cleanup()

    def test_desligada_por_padrao(self):
        st = ia_claude.status()
        self.assertFalse(st["ligada"])
        self.assertFalse(st["temChave"])
        self.assertEqual(st["modelo"], "claude-opus-5-5")
        with self.assertRaises(RuntimeError):
            ia_claude.analisar({"assunto": "x"}, cliente=ClienteFalso(SAIDA))

    def test_mascara_dados_pessoais_e_mantem_sku(self):
        t = ia_claude.mascarar("Contato joao@loja.com.br, (11) 98765-4321, CNPJ 12.345.678/0001-90, CPF 123.456.789-00, SKU DEMI064237, pedido 2501019876543")
        self.assertNotIn("joao@", t)
        self.assertNotIn("98765-4321", t)
        self.assertNotIn("12.345.678", t)
        self.assertNotIn("123.456.789", t)
        self.assertIn("DEMI064237", t)
        self.assertIn("2501019876543", t)

    def test_envio_corta_e_marca_jira(self):
        envio = ia_claude.montar_envio({"assunto": "Erro", "descricao": "a" * 9000,
                                        "jira": [{"key": "X-1", "titulo": "t", "status": "Done", "versoes": ["1.0"], "vinculada": False}]})
        self.assertIn("[…cortado]", envio)
        self.assertIn("achada pela busca", envio)

    def test_analisa_com_modelo_e_formato(self):
        ia_claude.salvar_chave("sk-ant-" + "a" * 40)
        ia_claude.salvar_config(ligada=True, modelo="claude-sonnet-5-5")
        cliente = ClienteFalso(SAIDA)
        r = ia_claude.analisar({"assunto": "Erro", "descricao": "contato x@y.com"}, cliente=cliente)
        self.assertEqual(r["resposta"], "Olá, tudo bem?")
        pedido = cliente.pedidos[0]
        self.assertEqual(pedido["model"], "claude-sonnet-5-5")
        self.assertEqual(pedido["output_config"]["format"]["type"], "json_schema")
        self.assertNotIn("x@y.com", pedido["messages"][0]["content"])

    def test_recusa_vira_erro(self):
        ia_claude.salvar_chave("sk-ant-" + "a" * 40)
        ia_claude.salvar_config(ligada=True)
        with self.assertRaises(RuntimeError):
            ia_claude.analisar({"assunto": "x"}, cliente=ClienteFalso(SAIDA, stop="refusal"))

    def test_chave_invalida_nao_salva(self):
        status, corpo = ia_claude.atender_config({"chave": "abc"})
        self.assertEqual(status, 400)
        self.assertFalse(ia_claude.status()["temChave"])

    def test_nao_liga_sem_chave(self):
        status, corpo = ia_claude.atender_config({"ligada": True})
        self.assertEqual(status, 400)
        self.assertFalse(ia_claude.status()["ligada"])

    def test_status_nunca_devolve_a_chave(self):
        ia_claude.salvar_chave("sk-ant-" + "b" * 40)
        self.assertNotIn("sk-ant-", json.dumps(ia_claude.status()))


if __name__ == "__main__":
    unittest.main()
