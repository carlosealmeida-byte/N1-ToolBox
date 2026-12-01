"""Rotas dos canais: formato do config/rotas.json, validação e montagem das URLs."""

import json
import os
from urllib.parse import quote

from ..caminhos import CAMINHO_ROTAS


# Cada canal tem até dois modos:
#   "pedido" = integra os pedidos informados, um por um (a rota tem {order_id});
#   "todos"  = puxa todos os pedidos do seller de uma vez (a rota não tem {order_id}).
MODO_PEDIDO = "pedido"
MODO_TODOS = "todos"
NOMES_MODO = {MODO_PEDIDO: "Pedidos específicos", MODO_TODOS: "Todos os pedidos do seller"}
ROTAS_PADRAO = {
    "Shopee": {
        MODO_PEDIDO: "https://shopee.plugg.to/jobs/check-shopee-orders/{user_id}/{order_id}",
        MODO_TODOS: "https://shopee.plugg.to/jobs/check-shopee-orders/{user_id}",
    },
    "Magazine Luiza": {
        MODO_PEDIDO: "https://magalu.plugg.to/debug/orders/{user_id}/{order_id}",
        MODO_TODOS: "https://magalu.plugg.to/debug/orders/{user_id}",
    },
    "Mercado Livre": {
        MODO_PEDIDO: "https://mercadolivre.plugg.to/mercadolivre/getOneOrder/{store_id}/{order_id}",
    },
    "Amazon": {
        MODO_PEDIDO: "https://amazonv2.plugg.to/admin/orders/import-one-order/{user_id}/{order_id}",
    },
    "Amazon FBA (shipping ID)": {
        MODO_PEDIDO: "https://amazonv2.plugg.to/admin/orders/fba-import-one-order/{user_id}/{order_id}",
    },
    "Netshoes": {
        MODO_PEDIDO: "https://netshoes.plugg.to/netshoes/getOneOrder/{user_id}/0000000000000000/{order_id}",
    },
    "TikTok Shop": {
        MODO_PEDIDO: "https://tiktok.plugg.to/tiktok/order/{user_id}/{order_id}",
    },
    "Dafiti": {
        # getuserorders/{user_id} retorna erro 500 mesmo com pedidos existentes (validado com seller real);
        # getorder/{user_id}/0 processa os pedidos do seller e lista cada um (OrderNumber e Status).
        MODO_TODOS: "https://dafitiv2.plugg.to/dafiti/cron/getorder/{user_id}/0",
    },
    "Mobly": {
        MODO_TODOS: "https://mobly.plugg.to/mobly/cron/getuserorders/{user_id}",
    },
}
# Que ID cada rota pede: {user_id} = ID Plugg do seller; {store_id} = ID da loja no canal
# (ex.: Mercado Livre, que fica nas configurações da integração no painel).
CAMPOS_ID = {
    "{user_id}": "ID Plugg",
    "{store_id}": "ID da loja",
}


def ids_da_rota(url):
    return [campo for campo in CAMPOS_ID if campo in url]


def rota_por_seller(url):
    return "{order_id}" not in url


SUFIXO_TODOS_ANTIGO = " (todos os pedidos)"


def normalizar_rotas(bruto):
    """Aceita o formato novo {"Canal": {"pedido": url, "todos": url}} e o antigo {"Canal": url},
    em que "Canal (todos os pedidos)" virava uma entrada separada. Devolve sempre o formato novo."""
    if not isinstance(bruto, dict) or not bruto:
        raise ValueError('O arquivo rotas.json deve conter ao menos um canal, no formato '
                         '{"Canal": {"pedido": "url", "todos": "url"}}.')
    rotas = {}
    for nome, valor in bruto.items():
        if isinstance(valor, str):  # formato antigo
            modo = MODO_TODOS if rota_por_seller(valor) else MODO_PEDIDO
            canal = nome[:-len(SUFIXO_TODOS_ANTIGO)] if nome.endswith(SUFIXO_TODOS_ANTIGO) else nome
            rotas.setdefault(canal, {})[modo] = valor
        elif isinstance(valor, dict):
            rotas.setdefault(nome, {}).update(valor)
        else:
            raise ValueError(f'A rota do canal "{nome}" deve ser um endereço ou um bloco no formato '
                             '{"pedido": "url", "todos": "url"}.')

    for canal, modos in rotas.items():
        desconhecidos = set(modos) - {MODO_PEDIDO, MODO_TODOS}
        if desconhecidos:
            raise ValueError(f'Canal "{canal}": são aceitas apenas as chaves "pedido" e "todos" '
                             f'(encontrado: {", ".join(sorted(desconhecidos))}).')
        if not modos:
            raise ValueError(f'O canal "{canal}" deve possuir ao menos uma rota ("pedido" ou "todos").')
        for modo, url in modos.items():
            if not isinstance(url, str) or not ids_da_rota(url):
                raise ValueError(f'A rota "{modo}" do canal "{canal}" deve conter {{user_id}} (ID Plugg) '
                                 f'ou {{store_id}} (ID da loja).')
            if modo == MODO_PEDIDO and rota_por_seller(url):
                raise ValueError(f'A rota "pedido" do canal "{canal}" deve conter {{order_id}}.')
            if modo == MODO_TODOS and not rota_por_seller(url):
                raise ValueError(f'A rota "todos" do canal "{canal}" não deve conter {{order_id}}.')
    return rotas


def carregar_rotas(caminho=CAMINHO_ROTAS):
    if not os.path.exists(caminho):
        try:
            with open(caminho, "w", encoding="utf-8") as f:
                json.dump(ROTAS_PADRAO, f, ensure_ascii=False, indent=2)
        except OSError:
            pass
        return normalizar_rotas(ROTAS_PADRAO)

    with open(caminho, encoding="utf-8") as f:
        return normalizar_rotas(json.load(f))


def montar_url(url_base, ids, pedido=""):
    url = url_base
    for campo, valor in ids.items():
        url = url.replace(campo, quote(valor, safe=""))
    return url.replace("{order_id}", quote(pedido, safe=""))
