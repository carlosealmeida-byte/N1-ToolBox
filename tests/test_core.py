"""Testes das regras do SyncHub (sem tela e sem rede).

Rodar na pasta do projeto:  .venv\\Scripts\\python.exe -m unittest discover tests
"""

import unittest

from synchub.core.integracao import interpretar_resposta
from synchub.core.pedidos import extrair_pedidos
from synchub.core.rotas import MODO_PEDIDO, MODO_TODOS, ROTAS_PADRAO, montar_url, normalizar_rotas


class ExtrairPedidos(unittest.TestCase):
    def test_qualquer_formato(self):
        texto = "Pedido: #2000001234567890, 2000001234567891\t2000001234567892; 702-1234567-1234567"
        self.assertEqual(extrair_pedidos(texto),
                         ["2000001234567890", "2000001234567891", "2000001234567892", "702-1234567-1234567"])

    def test_ignora_palavras_e_repetidos(self):
        self.assertEqual(extrair_pedidos("Total Pedido 123\n123\nABC"), ["123"])


class Rotas(unittest.TestCase):
    def test_rotas_padrao_validas(self):
        rotas = normalizar_rotas(ROTAS_PADRAO)
        self.assertIn(MODO_PEDIDO, rotas["Mercado Livre"])
        self.assertIn(MODO_TODOS, rotas["Dafiti"])

    def test_formato_antigo_convertido(self):
        rotas = normalizar_rotas({"X": "https://x/{user_id}/{order_id}",
                                  "X (todos os pedidos)": "https://x/{user_id}"})
        self.assertEqual(set(rotas["X"]), {MODO_PEDIDO, MODO_TODOS})

    def test_rota_pedido_sem_order_id_recusada(self):
        with self.assertRaises(ValueError):
            normalizar_rotas({"X": {MODO_PEDIDO: "https://x/{user_id}"}})

    def test_montar_url_codifica_valores(self):
        url = montar_url("https://x/{user_id}/{order_id}", {"{user_id}": "12 3"}, "A/B")
        self.assertEqual(url, "https://x/12%203/A%2FB")


class InterpretarResposta(unittest.TestCase):
    def test_falha_em_texto_com_200(self):
        ok, msg = interpretar_resposta(200, "Failed: Could not resolve host: api.mobly.com.br")
        self.assertFalse(ok)
        self.assertIn("não conseguiu acessar a API", msg)

    def test_lista_dafiti_resumida(self):
        ok, msg = interpretar_resposta(200, "Pagina:0 Order: 1 OrderNumber: 111 Status: pending "
                                            "Order: 2 OrderNumber: 222 Status: shipped")
        self.assertTrue(ok)
        self.assertTrue(msg.startswith("2 pedidos processados"))

    def test_dafiti_sem_pedidos(self):
        self.assertEqual(interpretar_resposta(200, "Pagina:0")[1], "Nenhum pedido encontrado para o seller no canal")

    def test_mensagem_generica_trocada_pela_do_codigo(self):
        ok, msg = interpretar_resposta(500, '{"message": "Server Error"}')
        self.assertFalse(ok)
        self.assertIn("Erro interno no aplicativo do canal (500)", msg)

    def test_json_com_sucesso_falso(self):
        ok, msg = interpretar_resposta(200, '{"success": false, "message": "Pedido não encontrado"}')
        self.assertFalse(ok)
        self.assertEqual(msg, "Pedido não encontrado")


if __name__ == "__main__":
    unittest.main()
