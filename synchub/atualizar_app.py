"""Atualização automática do aplicativo (N1 Toolbox.exe) pelas Releases do GitHub.

Ao abrir, o app pergunta ao GitHub qual é a última versão publicada. Se for mais nova que a instalada,
baixa o instalador "N1Toolbox-Setup.exe" e o executa em modo silencioso; o instalador fecha o app,
instala por cima (mantendo os dados do usuário) e abre o app de novo.
Sem internet, GitHub bloqueado ou qualquer erro: não faz nada e o app abre com a versão atual.
Versões de desenvolvimento (sem número de build) nunca se atualizam.
Em Configurações, o botão "Verificar atualização" usa verificar() e atualizar_agora() pela ponte.
"""

import json
import os
import subprocess
import sys
import tempfile
from urllib.request import Request, urlopen

from .atualizar import ler_config

ARQUIVO_INSTALADOR = "N1Toolbox-Setup.exe"
TIMEOUT = 6

try:
    from ._versao_app import VERSAO_APP  # gerado no build (GitHub Actions)
except ImportError:
    VERSAO_APP = "dev"


def numero(versao):
    """'v2026.12.7' -> (2026, 12, 7). Qualquer coisa fora do padrão vira ()."""
    partes = str(versao).lstrip("vV").split(".")
    try:
        return tuple(int(p) for p in partes)
    except ValueError:
        return ()


def _get(url, timeout=TIMEOUT):
    req = Request(url, headers={"User-Agent": "N1Toolbox-Atualizador", "Accept": "application/vnd.github+json"})
    with urlopen(req, timeout=timeout) as r:
        return r.read()


def ultima_release(repositorio):
    dados = json.loads(_get(f"https://api.github.com/repos/{repositorio}/releases/latest"))
    asset = next((a for a in dados.get("assets", []) if a.get("name") == ARQUIVO_INSTALADOR), None)
    return dados.get("tag_name", ""), (asset or {}).get("browser_download_url", "")


def precisa_atualizar(instalada, publicada):
    atual, nova = numero(instalada), numero(publicada)
    return bool(atual) and bool(nova) and nova > atual


def pagina_releases(repositorio):
    return f"https://github.com/{repositorio}/releases/latest"


def pode_instalar():
    """Só o app instalado (.exe no Windows) troca a si mesmo; em desenvolvimento, nunca."""
    return getattr(sys, "frozen", False) and sys.platform.startswith("win")


def verificar():
    """Consulta a última Release no GitHub. Usado pelo botão "Verificar atualização" em Configurações.

    Levanta exceção se o GitHub não responder (sem internet, bloqueado...).
    """
    config = ler_config()
    tag, url = ultima_release(config["repositorio"])
    return {
        "instalada": VERSAO_APP,
        "publicada": tag,
        "haNova": precisa_atualizar(VERSAO_APP, tag),
        "podeInstalar": bool(url) and pode_instalar(),
        "pagina": pagina_releases(config["repositorio"]),
    }


def instalar(url):
    """Baixa o instalador e o executa em modo silencioso. Devolve True se o instalador foi iniciado."""
    destino = os.path.join(tempfile.gettempdir(), ARQUIVO_INSTALADOR)
    conteudo = _get(url, timeout=120)
    if not conteudo.startswith(b"MZ"):  # precisa ser um executável do Windows
        return False
    with open(destino, "wb") as f:
        f.write(conteudo)
    subprocess.Popen([destino, "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/ATUALIZACAO=1"], close_fds=True)
    return True


def atualizar_se_houver():
    """Devolve True se iniciou o instalador da nova versão (o app deve fechar em seguida)."""
    config = ler_config()
    if not config.get("ativo", True) or not pode_instalar():
        return False
    tag, url = ultima_release(config["repositorio"])
    if not url or not precisa_atualizar(VERSAO_APP, tag):
        return False
    return instalar(url)


def atualizar_agora():
    """Botão "Atualizar agora": confere de novo no GitHub (não confia em URL vinda da tela) e instala."""
    if not pode_instalar():
        return False
    tag, url = ultima_release(ler_config()["repositorio"])
    if not url or not precisa_atualizar(VERSAO_APP, tag):
        return False
    return instalar(url)
