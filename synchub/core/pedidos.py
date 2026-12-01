"""Leitura dos números de pedido colados em qualquer formato."""

import re


MAX_PEDIDOS = 500


def extrair_pedidos(texto):
    """Acha os pedidos em qualquer texto colado (Excel, e-mail, lista, separado por espaço, vírgula etc.).

    Pedido = sequência de letras, números, "-" ou "_" com pelo menos um número
    (ex.: 2000001234567890, 240115ABCDEF12, 702-1234567-1234567). Palavras sem número,
    como "Pedido" ou "Total", são ignoradas. Repetidos entram uma vez só, na ordem em que aparecem.
    """
    pedidos = []
    for pedido in re.findall(r"[A-Za-z0-9_-]+", texto):
        pedido = pedido.strip("-_")
        if pedido and any(c.isdigit() for c in pedido) and pedido not in pedidos:
            pedidos.append(pedido)
    return pedidos
