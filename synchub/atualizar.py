"""Atualização automática do N1 Toolbox a partir do GitHub.

Rodado pelo "Abrir N1 Toolbox.bat" antes de abrir o app:
    python -m synchub.atualizar

1. Pergunta ao GitHub qual é o último commit do branch configurado (config/atualizacao.json).
2. Se for diferente da versão instalada (arquivo .versao), baixa o zip desse commit e substitui os arquivos.
3. Preserva o que é local: .venv, .versao, dados/ e os arquivos listados em "preservar".
Sem internet, GitHub bloqueado ou qualquer erro: não muda nada e o app abre com a versão atual.
"""

import io
import json
import os
import shutil
import socket
import sys
import tempfile
import zipfile
from urllib.request import Request, urlopen

from .caminhos import RAIZ

CAMINHO_CONFIG = os.path.join(RAIZ, "config", "atualizacao.json")
CAMINHO_VERSAO = os.path.join(RAIZ, ".versao")
PADRAO = {"ativo": True, "repositorio": "carlosealmeida-byte/N1-ToolBox", "branch": "main",
          "preservar": ["config/consultas.json"]}
SEMPRE_PRESERVAR = {".venv", ".versao", "dados", ".git"}
TIMEOUT = 8
PORTA_APP = 47615
LAUNCHER = "Abrir N1 Toolbox.bat"   # não pode ser sobrescrito enquanto roda: vai como .novo e o .bat se troca


def ler_config():
    config = dict(PADRAO)
    try:
        with open(CAMINHO_CONFIG, encoding="utf-8") as f:
            config.update(json.load(f))
    except (OSError, ValueError):
        pass
    return config


def versao_instalada():
    try:
        with open(CAMINHO_VERSAO, encoding="utf-8") as f:
            return f.read().strip()
    except OSError:
        return ""


def _get(url, timeout=TIMEOUT):
    req = Request(url, headers={"User-Agent": "N1Toolbox-Atualizador", "Accept": "application/vnd.github+json"})
    with urlopen(req, timeout=timeout) as r:
        return r.read()


def ultimo_commit(repositorio, branch):
    dados = json.loads(_get(f"https://api.github.com/repos/{repositorio}/commits/{branch}"))
    return dados["sha"], (dados.get("commit", {}).get("message") or "").split("\n")[0]


def app_em_uso():
    """Não atualiza com o app aberto (arquivos em uso no Windows)."""
    with socket.socket() as s:
        s.settimeout(0.3)
        return s.connect_ex(("127.0.0.1", PORTA_APP)) == 0


def _protegido(relativo, preservar):
    partes = relativo.replace("\\", "/").split("/")
    return partes[0] in SEMPRE_PRESERVAR or relativo.replace("\\", "/") in preservar


def aplicar_zip(conteudo, destino, preservar):
    """Extrai o zip do GitHub (pasta raiz "repo-sha/") por cima de destino, sem tocar no que é local."""
    with zipfile.ZipFile(io.BytesIO(conteudo)) as z, tempfile.TemporaryDirectory() as tmp:
        z.extractall(tmp)
        raizes = [os.path.join(tmp, n) for n in os.listdir(tmp)]
        origem = raizes[0] if len(raizes) == 1 and os.path.isdir(raizes[0]) else tmp
        if not os.path.exists(os.path.join(origem, "synchub", "ponte.py")):
            raise ValueError("O pacote baixado não parece ser o N1 Toolbox.")
        copiados = 0
        for pasta, _dirs, arquivos in os.walk(origem):
            for nome in arquivos:
                abs_origem = os.path.join(pasta, nome)
                rel = os.path.relpath(abs_origem, origem)
                if _protegido(rel, preservar):
                    continue
                alvo = os.path.join(destino, rel)
                if rel == LAUNCHER and os.path.exists(alvo):
                    with open(abs_origem, "rb") as a, open(alvo, "rb") as b:
                        if a.read() == b.read():
                            continue
                    alvo += ".novo"
                os.makedirs(os.path.dirname(alvo), exist_ok=True)
                shutil.copy2(abs_origem, alvo)
                copiados += 1
        return copiados


def atualizar(destino=RAIZ, saida=print):
    config = ler_config()
    if not config.get("ativo", True):
        return "desativado"
    if app_em_uso():
        return "app-aberto"
    try:
        sha, mensagem = ultimo_commit(config["repositorio"], config["branch"])
    except Exception:
        return "sem-conexao"
    atual = versao_instalada()
    if sha == atual:
        return "em-dia"
    saida(f"Atualizando o N1 Toolbox para a versão {sha[:7]}: {mensagem}")
    try:
        conteudo = _get(f"https://codeload.github.com/{config['repositorio']}/zip/{sha}", timeout=60)
        aplicar_zip(conteudo, destino, set(config.get("preservar", [])))
    except Exception as erro:
        saida(f"Não foi possível atualizar agora ({erro}). Abrindo a versão atual.")
        return "falhou"
    with open(os.path.join(destino, ".versao"), "w", encoding="utf-8") as f:
        f.write(sha)
    return "atualizado"


def main():
    resultado = atualizar()
    if resultado == "atualizado":
        print("N1 Toolbox atualizado.")
    sys.exit(0)  # nunca impede o app de abrir


if __name__ == "__main__":
    main()
