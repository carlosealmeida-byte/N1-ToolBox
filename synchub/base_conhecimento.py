"""Base de Conhecimento guardada pelo motor (em vez do localStorage da janela, que tem ~5 MB).

Os artigos ficam em %LOCALAPPDATA%\\N1Toolbox\\kb.json (nunca no repositório). Antes de cada gravação, a
versão anterior vira kb.anterior.json, para dar para voltar se algo sair errado. A migração do
localStorage só é aceita quando ainda não existe base no motor, para nunca sobrescrever dados mais novos.
"""

import json
import os
import shutil
import threading

from .investigacoes import _pasta, _txt

MAX_ARTIGOS = 20_000
LIMITE_CORPO = 2_000_000
LIMITE_ARQUIVO = 60_000_000
CAMPOS = {"title": 500, "category": 200, "source": 40, "sourceName": 300, "url": 1000, "status": 40, "updatedAt": 40}
_trava = threading.Lock()


def arquivo():
    return os.path.join(_pasta(), "kb.json")


def existe():
    return os.path.exists(arquivo())


def ler():
    try:
        with open(arquivo(), encoding="utf-8") as f:
            dados = json.load(f)
        return dados if isinstance(dados, list) else []
    except (OSError, ValueError):
        return []


def validar(artigos):
    if not isinstance(artigos, list):
        raise ValueError("Lista de artigos inválida.")
    if len(artigos) > MAX_ARTIGOS:
        raise ValueError("Artigos demais para a Base de Conhecimento.")
    limpos, ids = [], set()
    for a in artigos:
        if not isinstance(a, dict):
            continue
        ident = _txt(a.get("id"), 100)
        if not ident or ident in ids:
            continue
        ids.add(ident)
        limpo = {"id": ident, "body": _txt(a.get("body"), LIMITE_CORPO)}
        for campo, limite in CAMPOS.items():
            if a.get(campo) not in (None, ""):
                limpo[campo] = _txt(a.get(campo), limite)
        if isinstance(a.get("redacted"), int) and a["redacted"] > 0:
            limpo["redacted"] = a["redacted"]
        limpos.append(limpo)
    return limpos


def substituir(artigos, so_se_vazio=False):
    """Grava a lista inteira. Com so_se_vazio (migração), recusa se a base do motor já existe."""
    limpos = validar(artigos)
    texto = json.dumps(limpos, ensure_ascii=False)
    if len(texto) > LIMITE_ARQUIVO:
        raise ValueError("A Base de Conhecimento passou do limite de 60 MB.")
    with _trava:
        caminho = arquivo()
        if so_se_vazio and os.path.exists(caminho):
            raise FileExistsError
        # Primeiro grava o novo; só depois guarda a cópia e troca. Antes, o kb.json era movido para
        # kb.anterior.json ANTES de gravar: se a gravação falhasse (disco cheio), a base aparecia vazia
        # e a migração do localStorage era aceita por cima.
        temporario = caminho + ".tmp"
        try:
            with open(temporario, "w", encoding="utf-8") as f:
                f.write(texto)
            if os.path.exists(caminho):
                shutil.copy2(caminho, os.path.join(_pasta(), "kb.anterior.json"))
            os.replace(temporario, caminho)
        finally:
            if os.path.exists(temporario):
                os.remove(temporario)
    return len(limpos)
