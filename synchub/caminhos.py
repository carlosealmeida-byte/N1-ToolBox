"""Onde ficam os arquivos do SyncHub, a partir da pasta raiz do projeto."""

import os
import sys


def pasta_raiz():
    """Pasta do projeto (onde ficam config/, assets/ e docs/). Num executável empacotado, a pasta do .exe."""
    if getattr(sys, "frozen", False):
        return os.path.dirname(sys.executable)
    return os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


RAIZ = pasta_raiz()
CAMINHO_ROTAS = os.path.join(RAIZ, "config", "rotas.json")
PASTA_LOGOS = os.path.join(RAIZ, "assets", "logos")
CAMINHO_ICONE = os.path.join(RAIZ, "assets", "icone.ico")
CAMINHO_MANUAL = os.path.join(RAIZ, "docs", "manual.md")
