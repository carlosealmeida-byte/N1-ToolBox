"""Atualização automática do aplicativo (N1 Toolbox.exe) pelas Releases do GitHub.

Ao abrir, a tela pergunta ao motor qual é a última versão publicada. Se for mais nova que a instalada,
mostra "Versão X disponível" e, se o analista aceitar, baixa o instalador "N1Toolbox-Setup.exe", confere o
SHA-256 e o executa em modo silencioso; o instalador fecha o app, instala por cima (mantendo os dados do
usuário) e abre o app de novo. Sem internet ou GitHub bloqueado: o app segue com a versão atual.
Versões de desenvolvimento (sem número de build) nunca se atualizam.
Em Configurações, o botão "Verificar atualização" usa verificar() e atualizar_agora() pela ponte.
"""

import hashlib
import json
import os
import re
import subprocess
import sys
import ssl
import tempfile
from urllib.error import HTTPError, URLError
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
    """(tag, url do instalador, sha256). Sem hash, o instalador não é usado.

    Tenta a API do GitHub e, se ela recusar (limite de 60 consultas por hora por IP, comum em rede de
    empresa) ou falhar, lê a mesma Release pelo site github.com, que não tem esse limite.
    """
    try:
        return _ultima_pela_api(repositorio)
    except Exception as erro_api:
        try:
            return _ultima_pelo_site(repositorio)
        except Exception:
            raise erro_api from None


def _ultima_pela_api(repositorio):
    dados = json.loads(_get(f"https://api.github.com/repos/{repositorio}/releases/latest"))
    asset = next((a for a in dados.get("assets", []) if a.get("name") == ARQUIVO_INSTALADOR), None) or {}
    url = asset.get("browser_download_url", "")
    if not url.startswith(f"https://github.com/{repositorio}/releases/download/"):
        url = ""  # só baixa do próprio repositório
    digest = str(asset.get("digest") or "")
    sha = digest[7:].lower() if digest.startswith("sha256:") and re.fullmatch(r"[0-9a-fA-F]{64}", digest[7:]) else ""
    return dados.get("tag_name", ""), url, sha


def _url_final(url, timeout=TIMEOUT):
    req = Request(url, headers={"User-Agent": "N1Toolbox-Atualizador"}, method="HEAD")
    with urlopen(req, timeout=timeout) as r:
        return r.geturl()


def _ultima_pelo_site(repositorio):
    """github.com/<repo>/releases/latest redireciona para .../releases/tag/<tag>. O hash vem do arquivo
    N1Toolbox-Setup.exe.sha256 publicado junto na Release; sem ele, avisa da versão mas não instala."""
    final = _url_final(f"https://github.com/{repositorio}/releases/latest")
    prefixo = f"https://github.com/{repositorio}/releases/tag/"
    if not final.lower().startswith(prefixo.lower()):
        raise ValueError("Resposta inesperada do GitHub.")
    tag = final[len(prefixo):].strip("/")
    if not re.fullmatch(r"v?\d+(\.\d+){1,3}", tag):
        raise ValueError("Versão publicada fora do padrão.")
    url = f"https://github.com/{repositorio}/releases/download/{tag}/{ARQUIVO_INSTALADOR}"
    try:
        texto = _get(url + ".sha256").decode("ascii", "replace")
        achado = re.match(r"\s*([0-9a-fA-F]{64})\b", texto)
        sha = achado.group(1).lower() if achado else ""
    except Exception:
        sha = ""
    return tag, (url if sha else ""), sha


def motivo(erro):
    """Explica em uma frase por que o GitHub não respondeu (mostrado em Configurações)."""
    if isinstance(erro, HTTPError):
        if erro.code in (403, 429):
            return "o GitHub limitou as consultas desta rede por enquanto. Tente de novo em alguns minutos."
        return f"o GitHub respondeu com erro {erro.code}."
    razao = getattr(erro, "reason", erro)
    if isinstance(razao, ssl.SSLError) or isinstance(erro, ssl.SSLError):
        return "o certificado do GitHub não foi aceito neste computador (antivírus ou proxy da empresa inspecionando HTTPS)."
    if isinstance(razao, TimeoutError) or "timed out" in str(razao).lower():
        return "o GitHub demorou demais para responder."
    if isinstance(erro, URLError):
        return "sem conexão com o GitHub (internet, proxy ou firewall)."
    return "resposta inesperada do GitHub."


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
    tag, url, sha = ultima_release(config["repositorio"])
    return {
        "instalada": VERSAO_APP,
        "publicada": tag,
        "haNova": precisa_atualizar(VERSAO_APP, tag),
        "podeInstalar": bool(url and sha) and pode_instalar(),
        "pagina": pagina_releases(config["repositorio"]),
    }


def instalar(url, sha256):
    """Baixa o instalador, confere o SHA-256 publicado pelo GitHub e o executa em modo silencioso.

    Devolve True se o instalador foi iniciado. Arquivo diferente do publicado (corrompido no caminho,
    trocado) nunca é executado.
    """
    if not sha256:
        return False
    destino = os.path.join(tempfile.gettempdir(), ARQUIVO_INSTALADOR)
    conteudo = _get(url, timeout=120)
    if not conteudo.startswith(b"MZ"):  # precisa ser um executável do Windows
        return False
    if hashlib.sha256(conteudo).hexdigest() != sha256.lower():
        return False
    with open(destino, "wb") as f:
        f.write(conteudo)
    subprocess.Popen([destino, "/VERYSILENT", "/SUPPRESSMSGBOXES", "/NORESTART", "/ATUALIZACAO=1"], close_fds=True)
    return True


def atualizar_agora():
    """Botão "Atualizar agora": confere de novo no GitHub (não confia em URL vinda da tela) e instala."""
    if not pode_instalar():
        return False
    tag, url, sha = ultima_release(ler_config()["repositorio"])
    if not url or not precisa_atualizar(VERSAO_APP, tag):
        return False
    return instalar(url, sha)
