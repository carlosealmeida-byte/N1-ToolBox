"""Testes das consultas de API (sem rede e sem credenciais reais)."""

import json
import unittest

from synchub.core.consultas import (
    CONSULTAS,
    consultas_do_canal,
    descrever_alteracao,
    encontrar_imagens,
    filtrar_consultas,
    montar_corpo,
    montar_requisicao,
    resumo_generico,
    resumo_meli_anuncio,
    resumo_meli_campanhas,
    resumo_plugg_pedido,
)


def consulta(cid):
    return next(c for c in CONSULTAS if c.id == cid)


class Catalogo(unittest.TestCase):
    def test_ids_unicos_e_somente_https(self):
        ids = [c.id for c in CONSULTAS]
        self.assertEqual(len(ids), len(set(ids)))
        for c in CONSULTAS:
            self.assertTrue(c.url.startswith("https://"), c.id)

    def test_nenhuma_credencial_no_catalogo(self):
        for c in CONSULTAS:
            texto = c.url + str(c.query)
            self.assertNotIn("access_token=", texto, c.id)
            self.assertNotIn("apikey", texto.lower(), c.id)

    def test_meli_tem_aviso_de_vpn_quando_exige_rede_plugg(self):
        for c in CONSULTAS:
            if c.canal == "Mercado Livre" and not c.id.startswith("meli_categoria"):
                self.assertIn("VPN", c.aviso, c.id)


class MontarRequisicao(unittest.TestCase):
    def test_bearer_e_codificacao(self):
        url, h = montar_requisicao(consulta("amazon_listing"), {"token": "T", "seller": "A1", "sku": "AB C/1"})
        self.assertIn("/items/A1/AB%20C%2F1?marketplaceIds=A2Q3Y263D00KWC", url)
        self.assertEqual(h["x-amz-access-token"], "T")

    def test_token_na_query_plugg(self):
        url, h = montar_requisicao(consulta("plugg_pedido"), {"token": "T", "pedido": "abc"})
        self.assertTrue(url.endswith("/orders/abc?access_token=T"))
        self.assertNotIn("Authorization", h)

    def test_netshoes_headers(self):
        _, h = montar_requisicao(consulta("netshoes_pedido"), {"client_id": "C", "token": "T", "pedido": "1"})
        self.assertEqual((h["client_id"], h["access_token"]), ("C", "T"))

    def test_campo_obrigatorio_vazio(self):
        with self.assertRaises(ValueError):
            montar_requisicao(consulta("meli_pedido"), {"token": "", "pedido": "1"})

    def test_token_opcional(self):
        url, h = montar_requisicao(consulta("meli_categoria"), {"token": "", "categoria": "MLB5095"})
        self.assertNotIn("Authorization", h)
        self.assertTrue(url.endswith("/categories/MLB5095"))


class Escrita(unittest.TestCase):
    def test_corpo_com_inteiro(self):
        corpo = montar_corpo(consulta("meli_atualizar_estoque"), {"token": "T", "anuncio": "MLB1", "quantidade": "6"})
        self.assertEqual(json.loads(corpo), {"available_quantity": 6})

    def test_quantidade_invalida_recusada(self):
        with self.assertRaises(ValueError):
            montar_requisicao(consulta("meli_atualizar_estoque"), {"token": "T", "anuncio": "MLB1", "quantidade": "6,5"})

    def test_confirmacao_mostra_o_que_sera_enviado_sem_token(self):
        texto = descrever_alteracao(consulta("meli_atualizar_estoque"),
                                    {"token": "SEGREDO", "anuncio": "MLB1", "quantidade": "0"})
        self.assertIn("PUT https://api.mercadolibre.com/items/MLB1", texto)
        self.assertIn('"available_quantity": 0', texto)
        self.assertNotIn("SEGREDO", texto)

    def test_somente_estoque_altera_dados(self):
        self.assertEqual([c.id for c in CONSULTAS if c.altera_dados], ["meli_atualizar_estoque"])
        for c in CONSULTAS:
            if c.metodo != "GET" and not c.altera_dados:
                self.assertEqual(c.id, "meli_modos_envio")  # POST de consulta (não altera nada)

    def test_post_modos_de_envio(self):
        corpo = montar_corpo(consulta("meli_modos_envio"), {"token": "T", "usuario": "1", "categoria": "MLB5095"})
        self.assertEqual(json.loads(corpo), {"category_id": "MLB5095"})


class Busca(unittest.TestCase):
    def test_busca_campanha_sem_acento_e_maiuscula(self):
        achadas = [c.id for c in filtrar_consultas(consultas_do_canal("Mercado Livre"), "CAMPANHA")]
        self.assertEqual(achadas, ["meli_campanhas"])

    def test_busca_por_varias_palavras(self):
        achadas = [c.id for c in filtrar_consultas(consultas_do_canal("Mercado Livre"), "etiqueta pdf")]
        self.assertEqual(achadas, ["meli_etiqueta"])

    def test_campanha_logo_apos_anuncio(self):
        ids = [c.id for c in consultas_do_canal("Mercado Livre")]
        self.assertEqual(ids[:2], ["meli_anuncio", "meli_campanhas"])
        self.assertEqual(len(ids), 22)


class Resumos(unittest.TestCase):
    def test_meli_campanhas(self):
        dados = [{"type": "DEAL", "name": "Black Friday", "status": "started", "price": 90, "original_price": 100,
                  "start_date": "2026-11-20T00:00:00", "finish_date": "2026-11-30T23:59:59"},
                 {"type": "SMART", "status": "candidate"}]
        resumo = dict(resumo_meli_campanhas(dados))
        self.assertEqual(resumo["Em campanha"], "sim")
        self.assertEqual(resumo["Promoções encontradas"], "2 (1 ativa)")
        self.assertIn("preço 90 (de 100)", resumo["1. Black Friday"])
        self.assertEqual(dict(resumo_meli_campanhas([]))["Em campanha"], "não")

    def test_plugg_pedido(self):
        dados = {"Order": {"status": "approved", "id": "x1", "items": [{"sku": "A", "quantity": 2}],
                           "shipments": [{"status": "shipped", "track_code": "BR1"}]}}
        resumo = dict(resumo_plugg_pedido(dados))
        self.assertEqual(resumo["Status"], "approved")
        self.assertEqual(resumo["Itens"], "A × 2")
        self.assertEqual(resumo["Envio 1 · rastreio"], "BR1")

    def test_meli_anuncio_e_imagens(self):
        dados = {"title": "Capa", "status": "active", "pictures": [{"secure_url": "https://x/1.jpg"},
                                                                    {"secure_url": "https://x/2.jpg"}]}
        self.assertEqual(dict(resumo_meli_anuncio(dados))["Fotos"], "2")
        self.assertEqual(encontrar_imagens(dados), ["https://x/1.jpg", "https://x/2.jpg"])

    def test_generico_desembrulha_e_ignora_vazios(self):
        self.assertEqual(resumo_generico({"data": [{"a": 1}, {"a": 2}]})[0], ("Registros retornados", "2"))
        self.assertEqual(resumo_generico({"a": "", "b": 3}), [("b", "3")])

    def test_imagens_ignora_links_que_nao_sao_imagem(self):
        self.assertEqual(encontrar_imagens({"permalink": "https://x/p.html", "url": "https://x/a.png"}),
                         ["https://x/a.png"])


class FalhaDeConexao(unittest.TestCase):
    def test_conexao_derrubada_vira_resultado(self):
        # Antes: ConnectionResetError/RemoteDisconnected escapavam e derrubavam a ponte.
        import http.client
        from unittest import mock
        from synchub.core import consultas as mod
        for erro in (ConnectionResetError(), http.client.RemoteDisconnected("fechou")):
            with mock.patch.object(mod, "urlopen", side_effect=erro):
                r = mod.executar(consulta("meli_anuncio"), {"token": "x", "anuncio": "MLB1"})
            self.assertFalse(r.ok)
            self.assertIsNone(r.codigo)
            self.assertIn("fechou a conexão", r.mensagem)


if __name__ == "__main__":
    unittest.main()
