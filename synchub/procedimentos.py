"""Procedimentos de diagnóstico guiado: passo a passo que o próprio time escreve, por marketplace e categoria.

O app não traz procedimentos prontos (nada inventado): começa vazio, e o time cria, importa de um artigo
da Base de Conhecimento ou de um arquivo exportado por um colega. Ficam em
%LOCALAPPDATA%\\N1Toolbox\\procedimentos.json, conferidos pelo motor antes de gravar.
"""

import json
import os
import re
import threading
from datetime import datetime

from .investigacoes import _pasta, _txt

MAX_PROCEDIMENTOS = 500
MAX_PASSOS = 60
_trava = threading.Lock()


def arquivo():
    return os.path.join(_pasta(), "procedimentos.json")


def ler():
    try:
        with open(arquivo(), encoding="utf-8") as f:
            dados = json.load(f)
        return dados if isinstance(dados, list) else []
    except (OSError, ValueError):
        return []


def _gravar(lista):
    caminho = arquivo()
    with open(caminho + ".tmp", "w", encoding="utf-8") as f:
        json.dump(lista, f, ensure_ascii=False)
    os.replace(caminho + ".tmp", caminho)


def validar(p):
    if not isinstance(p, dict) or not re.fullmatch(r"[a-z0-9]{6,40}", str(p.get("id") or "")):
        raise ValueError("Procedimento inválido.")
    titulo = _txt(p.get("titulo"), 200).strip()
    if not titulo:
        raise ValueError("Dê um título ao procedimento.")
    passos = []
    for s in (p.get("passos") or [])[:MAX_PASSOS]:
        if isinstance(s, dict) and _txt(s.get("texto"), 1000).strip():
            passos.append({"id": _txt(s.get("id"), 40), "texto": _txt(s.get("texto"), 1000).strip(),
                           "orientacao": _txt(s.get("orientacao"), 4000), "link": _txt(s.get("link"), 500)})
    if not passos:
        raise ValueError("O procedimento precisa de ao menos um passo.")
    return {"id": p["id"], "titulo": titulo, "marketplace": _txt(p.get("marketplace"), 80), "categoria": _txt(p.get("categoria"), 80),
            "quando": _txt(p.get("quando"), 2000), "fonte": _txt(p.get("fonte"), 300), "autor": _txt(p.get("autor"), 120),
            "criadoEm": _txt(p.get("criadoEm"), 40), "atualizadoEm": datetime.now().astimezone().isoformat(timespec="seconds"), "passos": passos}


def salvar(p):
    limpo = validar(p)
    with _trava:
        lista = [i for i in ler() if isinstance(i, dict) and i.get("id") != limpo["id"]]
        if len(lista) >= MAX_PROCEDIMENTOS:
            raise ValueError("Limite de procedimentos atingido. Apague os que não usa mais.")
        lista.insert(0, limpo)
        _gravar(lista)
    return limpo


def importar(lista_nova):
    """Junta procedimentos de um arquivo exportado: o mesmo id é substituído. Devolve quantos entraram."""
    if not isinstance(lista_nova, list):
        raise ValueError("Arquivo de procedimentos inválido.")
    validos = []
    for p in lista_nova[:MAX_PROCEDIMENTOS]:
        try:
            validos.append(validar(p))
        except ValueError:
            continue
    if not validos:
        raise ValueError("Nenhum procedimento válido no arquivo.")
    ids = {p["id"] for p in validos}
    with _trava:
        lista = validos + [i for i in ler() if isinstance(i, dict) and i.get("id") not in ids]
        _gravar(lista[:MAX_PROCEDIMENTOS])
    return len(validos)


def apagar(identificador):
    with _trava:
        lista = ler()
        nova = [i for i in lista if not (isinstance(i, dict) and i.get("id") == identificador)]
        if len(nova) != len(lista):
            _gravar(nova)
        return len(nova) != len(lista)
