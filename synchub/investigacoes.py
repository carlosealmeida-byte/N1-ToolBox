"""Investigações (com evidências) e relatórios técnicos: guardados só neste computador, pelo motor.

Ficam em %LOCALAPPDATA%\\N1Toolbox\\investigacoes.json (nunca no repositório, nunca na nuvem). O motor
confere o formato e o tamanho de cada campo antes de gravar. Prints ficam como arquivos de imagem na mesma
pasta da Base de Conhecimento (kb-imagens) e a investigação guarda só o nome.
Relatórios exportados vão para Downloads\\N1 Toolbox.
"""

import json
import os
import re
import threading
from datetime import datetime

MAX_INVESTIGACOES = 2000
LIMITE_TEXTO = 20_000
LIMITE_ARQUIVO = 25_000_000
_trava = threading.Lock()

CLASSES = {"direta", "relacionada", "hipotese", "teste", "resultado"}
TIPOS = {"log", "api", "payload", "salesforce", "jira", "print", "pedido", "sku", "horario", "teste", "status", "outro"}
SITUACOES = {"aberta", "encaminhada", "concluida"}
CAMPOS_TEXTO = ("chamado", "seller", "marketplace", "problema", "categoria", "descricao", "passos", "esperado", "obtido",
                "hipoteses", "conclusao", "pendencias", "resposta", "identificadores")


def _pasta():
    base = os.environ.get("LOCALAPPDATA") or os.path.join(os.path.expanduser("~"), ".local", "share")
    pasta = os.path.join(base, "N1Toolbox")
    os.makedirs(pasta, exist_ok=True)
    return pasta


def arquivo():
    return os.path.join(_pasta(), "investigacoes.json")


def ler():
    try:
        with open(arquivo(), encoding="utf-8") as f:
            dados = json.load(f)
        return dados if isinstance(dados, list) else []
    except (OSError, ValueError):
        return []


def _gravar(lista):
    caminho = arquivo()
    temporario = caminho + ".tmp"
    with open(temporario, "w", encoding="utf-8") as f:
        json.dump(lista, f, ensure_ascii=False)
    os.replace(temporario, caminho)


def _txt(v, limite=LIMITE_TEXTO):
    return str(v)[:limite] if isinstance(v, (str, int, float)) else ""


def validar(inv):
    """Devolve a investigação só com campos conhecidos e tamanhos limitados, ou lança ValueError."""
    if not isinstance(inv, dict) or not re.fullmatch(r"[a-z0-9]{6,40}", str(inv.get("id") or "")):
        raise ValueError("Investigação inválida.")
    limpa = {"id": inv["id"], "criadaEm": _txt(inv.get("criadaEm"), 40), "atualizadaEm": datetime.now().astimezone().isoformat(timespec="seconds"),
             "situacao": inv.get("situacao") if inv.get("situacao") in SITUACOES else "aberta"}
    for campo in CAMPOS_TEXTO:
        limpa[campo] = _txt(inv.get(campo))
    evidencias = []
    for e in (inv.get("evidencias") or [])[:300]:
        if not isinstance(e, dict):
            continue
        imagem = _txt(e.get("imagem"), 60)
        if imagem and not re.fullmatch(r"kb-img:[0-9a-f]{24}\.(png|jpg|gif|webp)", imagem):
            imagem = ""
        evidencias.append({"id": _txt(e.get("id"), 40), "tipo": e.get("tipo") if e.get("tipo") in TIPOS else "outro",
                           "classe": e.get("classe") if e.get("classe") in CLASSES else "relacionada",
                           "titulo": _txt(e.get("titulo"), 300), "origem": _txt(e.get("origem"), 500), "link": _txt(e.get("link"), 500),
                           "conteudo": _txt(e.get("conteudo")), "em": _txt(e.get("em"), 40), "imagem": imagem})
    limpa["evidencias"] = evidencias
    versoes = [v for v in (inv.get("versoesResposta") or [])[-20:] if isinstance(v, dict)]
    limpa["versoesResposta"] = [{"texto": _txt(v.get("texto")), "em": _txt(v.get("em"), 40)} for v in versoes]
    return limpa


def salvar(inv):
    limpa = validar(inv)
    with _trava:
        lista = [i for i in ler() if isinstance(i, dict) and i.get("id") != limpa["id"]]
        lista.insert(0, limpa)
        lista = lista[:MAX_INVESTIGACOES]
        if len(json.dumps(lista, ensure_ascii=False)) > LIMITE_ARQUIVO:
            raise ValueError("O histórico de investigações está cheio. Apague investigações antigas.")
        _gravar(lista)
    return limpa


def apagar(identificador):
    with _trava:
        lista = ler()
        nova = [i for i in lista if not (isinstance(i, dict) and i.get("id") == identificador)]
        if len(nova) != len(lista):
            _gravar(nova)
        return len(nova) != len(lista)


def pasta_downloads():
    pasta = os.path.join(os.path.expanduser("~"), "Downloads", "N1 Toolbox")
    os.makedirs(pasta, exist_ok=True)
    return pasta


def exportar(nome, conteudo, extensao="md"):
    """Grava o arquivo em Downloads\\N1 Toolbox. O nome é montado aqui, não aceito como caminho."""
    base = re.sub(r"[^A-Za-z0-9._ -]+", "", str(nome or "")).strip(" .")[:80] or "relatorio"
    texto = _txt(conteudo, 2_000_000)
    if not texto.strip():
        raise ValueError("Relatório vazio.")
    extensao = extensao if extensao in ("md", "json") else "md"
    pasta = pasta_downloads()
    # Não sobrescreve um relatório exportado antes com o mesmo nome: "nome (2).md", "nome (3).md"...
    for n in range(1, 1000):
        caminho = os.path.join(pasta, f"{base}.{extensao}" if n == 1 else f"{base} ({n}).{extensao}")
        try:
            with open(caminho, "x", encoding="utf-8") as f:
                f.write(texto)
            return caminho
        except FileExistsError:
            continue
    raise OSError("Arquivos demais com o mesmo nome em Downloads\\N1 Toolbox.")
