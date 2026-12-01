"""Preferências de cada usuário (ex.: tema), guardadas em %APPDATA%/SyncHub/preferencias.json."""

import json
import os


# Preferências do usuário (ex.: tema), guardadas fora da pasta do app para valerem após atualizações.
ARQUIVO_PREFERENCIAS = os.path.join(os.environ.get("APPDATA") or os.path.expanduser("~"), "SyncHub",
                                    "preferencias.json")


# Pasta usada quando o app se chamava OrderSync: lida só se a nova ainda não existir.
ARQUIVO_PREFERENCIAS_ANTIGO = os.path.join(os.path.dirname(os.path.dirname(ARQUIVO_PREFERENCIAS)), "OrderSync",
                                           "preferencias.json")


def ler_preferencias():
    for caminho in (ARQUIVO_PREFERENCIAS, ARQUIVO_PREFERENCIAS_ANTIGO):
        try:
            with open(caminho, encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            continue
    return {}


def salvar_preferencia(chave, valor):
    try:
        dados = ler_preferencias()
        dados[chave] = valor
        os.makedirs(os.path.dirname(ARQUIVO_PREFERENCIAS), exist_ok=True)
        with open(ARQUIVO_PREFERENCIAS, "w", encoding="utf-8") as f:
            json.dump(dados, f, ensure_ascii=False, indent=2)
    except Exception:
        pass  # sem permissão de gravação: o tema só não fica salvo
