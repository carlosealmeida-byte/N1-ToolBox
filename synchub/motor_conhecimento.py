"""Base de conhecimento do Motor de Investigação: guardada só neste computador, pelo motor.

Fica em %LOCALAPPDATA%\\N1Toolbox\\conhecimento-motor.json (nunca no repositório, nunca na nuvem).
Uma entrada por chamado, com as versões das análises (packages/core/motor/conhecimento.ts).

Regras do armazenamento:
- valida formato e tamanho (estrutura genérica, mas com limites de profundidade, listas e textos);
- oculta de novo segredos que escapem da interface (defesa em profundidade);
- não aceita gravação que apague versões já guardadas nem que apague a causa/solução registradas pelo
  analista (devolve conflito: a interface recarrega e tenta de novo);
- não deixa duas entradas para o mesmo chamado.
"""

import json
import os
import re
import threading

MAX_ENTRADAS = 3000
LIMITE_ARQUIVO = 40_000_000
LIMITE_ENTRADA = 400_000
LIMITE_TEXTO = 8000
LIMITE_LISTA = 300
PROFUNDIDADE = 6
CONCLUSOES = ("causaConfirmada", "solucao", "resultado")
_trava = threading.Lock()


class Conflito(ValueError):
    """A gravação apagaria versões ou conclusões já guardadas."""


_SEGREDOS = [
    (re.compile(r"(?i)\b(authorization|proxy-authorization|cookie|set-cookie|x-api-key|api-key)(\s*[:=]\s*)[^\n\r]+"), r"\1\2[oculto]"),
    (re.compile(r"\b(Bearer|Basic)\s+[A-Za-z0-9\-._~+/]{12,}=*"), r"\1 [oculto]"),
    (re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b"), "[jwt oculto]"),
    (re.compile(r"(?i)([?&](?:access_token|refresh_token|token|api_key|apikey|secret|client_secret|password|senha)=)[^&\s#\"']+"), r"\1[oculto]"),
    (re.compile(r"(?i)(?<![?&\w])((?:password|senha|pwd|secret|client_secret|access_token|token)\s*[:=]\s*)(?!\[oculto\])[^\s\"']{4,}"), r"\1[oculto]"),
    (re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----"), "[chave privada oculta]"),
]


def redigir(texto):
    for padrao, troca in _SEGREDOS:
        texto = padrao.sub(troca, texto)
    return texto


def _pasta():
    base = os.environ.get("LOCALAPPDATA") or os.path.join(os.path.expanduser("~"), ".local", "share")
    pasta = os.path.join(base, "N1Toolbox")
    os.makedirs(pasta, exist_ok=True)
    return pasta


def arquivo():
    return os.path.join(_pasta(), "conhecimento-motor.json")


def ler():
    try:
        with open(arquivo(), encoding="utf-8") as f:
            dados = json.load(f)
        return [e for e in dados if isinstance(e, dict)] if isinstance(dados, list) else []
    except (OSError, ValueError):
        return []


def _gravar(lista):
    caminho = arquivo()
    temporario = caminho + ".tmp"
    with open(temporario, "w", encoding="utf-8") as f:
        json.dump(lista, f, ensure_ascii=False)
    os.replace(temporario, caminho)


def _limpar(valor, nivel=0):
    """Cópia só com tipos JSON simples, limites de tamanho e segredos ocultos."""
    if nivel > PROFUNDIDADE:
        return None
    if isinstance(valor, str):
        return redigir(valor[:LIMITE_TEXTO])
    if isinstance(valor, bool) or valor is None:
        return valor
    if isinstance(valor, (int, float)):
        return valor if abs(valor) < 1e15 else 0
    if isinstance(valor, list):
        return [_limpar(v, nivel + 1) for v in valor[:LIMITE_LISTA]]
    if isinstance(valor, dict):
        return {str(k): _limpar(v, nivel + 1) for k, v in list(valor.items())[:LIMITE_LISTA]
                if re.fullmatch(r"[A-Za-z0-9_\-:. ]{1,80}", str(k))}
    return None


def validar(entrada):
    if not isinstance(entrada, dict) or not re.fullmatch(r"[a-z0-9]{6,40}", str(entrada.get("id") or "")):
        raise ValueError("Entrada inválida.")
    if not isinstance(entrada.get("versoes"), list):
        raise ValueError("Entrada sem versões.")
    limpa = _limpar(entrada)
    limpa["chamado"] = re.sub(r"[^A-Za-z0-9-]", "", str(entrada.get("chamado") or ""))[:40]
    if len(json.dumps(limpa, ensure_ascii=False)) > LIMITE_ENTRADA:
        raise ValueError("Investigação grande demais para guardar.")
    return limpa


def salvar(entrada):
    limpa = validar(entrada)
    with _trava:
        lista = ler()
        atual = next((e for e in lista if e.get("id") == limpa["id"]), None)
        outra = next((e for e in lista if limpa["chamado"] and e.get("chamado") == limpa["chamado"] and e.get("id") != limpa["id"]), None)
        if outra:
            raise Conflito(f"O chamado {limpa['chamado']} já tem uma investigação guardada. Recarregue e tente de novo.")
        if atual:
            if len(limpa.get("versoes") or []) < len(atual.get("versoes") or []):
                raise Conflito("Esta gravação apagaria versões já guardadas. Recarregue e tente de novo.")
            for campo in CONCLUSOES:
                if str(atual.get(campo) or "").strip() and not str(limpa.get(campo) or "").strip():
                    raise Conflito("Esta gravação apagaria a conclusão registrada pelo analista. Recarregue e tente de novo.")
        lista = ([limpa] + [e for e in lista if e.get("id") != limpa["id"]])[:MAX_ENTRADAS]
        if len(json.dumps(lista, ensure_ascii=False)) > LIMITE_ARQUIVO:
            raise ValueError("A base de investigações do motor está cheia. Apague investigações antigas.")
        _gravar(lista)
    return limpa


def apagar(identificador):
    with _trava:
        lista = ler()
        nova = [e for e in lista if e.get("id") != identificador]
        if len(nova) != len(lista):
            _gravar(nova)
        return len(nova) != len(lista)


def atender(dados):
    """POST /api/motor/conhecimento: {"acao": "salvar", "entrada": {...}} ou {"acao": "apagar", "id": "..."}."""
    try:
        if dados.get("acao") == "apagar":
            return 200, {"ok": apagar(str(dados.get("id") or ""))}
        return 200, {"entrada": salvar(dados.get("entrada"))}
    except Conflito as erro:
        return 409, {"erro": str(erro)}
    except ValueError as erro:
        return 400, {"erro": str(erro)}
    except OSError:
        return 500, {"erro": "Não foi possível gravar no computador."}
