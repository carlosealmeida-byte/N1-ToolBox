"""Jira da Linx (jira.linx.com.br, projeto PLUGG) direto pelo motor, com o token de acesso pessoal do analista.

Alternativa à extensão: o analista cria um "Personal Access Token" no próprio Jira (perfil > Tokens de acesso
pessoal) e cola em Configurações. O token:
- fica só neste computador, protegido pelo Windows (DPAPI: só o mesmo usuário do Windows consegue ler);
- nunca volta para a tela, nunca vai para o repositório nem para outro serviço além do próprio Jira;
- é usado só para LER (buscar issues e abrir uma issue). Nada é escrito no Jira.
"""

import json
import os
import re
import sys
import time
import unicodedata
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

JIRA = "https://jira.linx.com.br"
PROJETO = "PLUGG"
TIMEOUT = 15
CAMPOS_BUSCA = "summary,status,issuetype,priority,updated,fixVersions,resolution"


def _arquivo():
    base = os.environ.get("LOCALAPPDATA") or os.path.join(os.path.expanduser("~"), ".local", "share")
    pasta = os.path.join(base, "N1Toolbox")
    os.makedirs(pasta, exist_ok=True)
    return os.path.join(pasta, "jira-token.bin")


# ----- proteção do token (DPAPI no Windows) -----
def _dpapi(dados, proteger):
    import ctypes
    from ctypes import wintypes

    class Blob(ctypes.Structure):
        _fields_ = [("cbData", wintypes.DWORD), ("pbData", ctypes.POINTER(ctypes.c_char))]

    buf = ctypes.create_string_buffer(dados, len(dados))
    entrada, saida = Blob(len(dados), ctypes.cast(buf, ctypes.POINTER(ctypes.c_char))), Blob()
    crypt32, kernel32 = ctypes.windll.crypt32, ctypes.windll.kernel32
    funcao = crypt32.CryptProtectData if proteger else crypt32.CryptUnprotectData
    if not funcao(ctypes.byref(entrada), None, None, None, None, 0x1, ctypes.byref(saida)):  # 0x1: sem janela
        raise OSError("Não foi possível proteger o token no Windows.")
    try:
        return ctypes.string_at(saida.pbData, saida.cbData)
    finally:
        kernel32.LocalFree(saida.pbData)


def salvar_token(token):
    token = str(token or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9+/=_\-.]{20,200}", token):
        raise ValueError("Token inválido. Copie o token inteiro gerado no Jira.")
    dados = token.encode("utf-8")
    if sys.platform.startswith("win"):
        dados = _dpapi(dados, True)
    caminho = _arquivo()
    with open(caminho, "wb") as f:
        f.write(dados)
    if not sys.platform.startswith("win"):
        os.chmod(caminho, 0o600)


def apagar_token():
    try:
        os.remove(_arquivo())
    except FileNotFoundError:
        pass


def ler_token():
    try:
        with open(_arquivo(), "rb") as f:
            dados = f.read()
    except OSError:
        return ""
    try:
        if sys.platform.startswith("win"):
            dados = _dpapi(dados, False)
        return dados.decode("utf-8")
    except (OSError, UnicodeDecodeError):
        return ""


def tem_token():
    return bool(ler_token())


# ----- chamadas ao Jira (somente leitura) -----
_CACHE = {}  # caminho -> (quando, resposta): evita repetir a mesma consulta e cair no limite do Jira
CACHE_SEGUNDOS = 120


def _detalhes_limite(e):
    """O que o Jira disse ao recusar por limite (429): espera pedida e limites, sem conteúdo sensível."""
    h = e.headers or {}
    partes = [f"{k}={h.get(k)}" for k in ("Retry-After", "X-RateLimit-Limit", "X-RateLimit-Remaining",
                                           "X-RateLimit-Interval-Seconds", "X-RateLimit-FillRate", "Server") if h.get(k)]
    try:
        corpo = e.read(200).decode("utf-8", "replace")
    except Exception:
        corpo = ""
    corpo = re.sub(r"<[^>]+>", " ", corpo)
    corpo = re.sub(r"\s+", " ", corpo).strip()[:120]
    return ", ".join(partes + ([f"resposta: {corpo}"] if corpo else []))


def _get(caminho, token=None):
    usar_cache = token is None
    if usar_cache and caminho in _CACHE and time.monotonic() - _CACHE[caminho][0] < CACHE_SEGUNDOS:
        return _CACHE[caminho][1]
    for tentativa in (1, 2):
        try:
            dados = _get_uma_vez(caminho, token)
            break
        except _Limite as limite:
            # Uma nova tentativa só se o Jira pedir pouca espera; nada de rajadas.
            if tentativa == 2 or limite.espera is None or limite.espera > 5:
                raise RuntimeError(limite.mensagem) from None
            time.sleep(max(1, limite.espera))
    if usar_cache:
        _CACHE[caminho] = (time.monotonic(), dados)
        if len(_CACHE) > 100:
            _CACHE.pop(next(iter(_CACHE)))
    return dados


class _Limite(Exception):
    def __init__(self, espera, mensagem):
        super().__init__(mensagem)
        self.espera, self.mensagem = espera, mensagem


def _get_uma_vez(caminho, token=None):
    token = token or ler_token()
    if not token:
        raise RuntimeError("Token do Jira não configurado.")
    req = Request(JIRA + caminho, headers={"Authorization": f"Bearer {token}", "Accept": "application/json",
                                           "User-Agent": "N1Toolbox"})
    try:
        with urlopen(req, timeout=TIMEOUT) as r:
            tipo = r.headers.get("Content-Type", "")
            corpo = r.read()
    except HTTPError as e:
        if e.code in (401, 403):
            raise RuntimeError("O Jira recusou o token (expirado ou sem permissão). Gere outro em Configurações.") from None
        if e.code == 429:
            try:
                espera = int(e.headers.get("Retry-After"))
            except (TypeError, ValueError):
                espera = None
            detalhes = _detalhes_limite(e)
            if (e.headers or {}).get("X-RateLimit-Limit") == "0":
                raise RuntimeError("A Linx bloqueia o acesso do Jira por token pessoal (limite da API = 0 para o seu "
                                   "usuário). Não precisa testar de novo: use a extensão, que pesquisa com a sua sessão "
                                   "do navegador. Você pode revogar o token no Jira.") from None
            raise _Limite(espera, "O Jira recusou por limite de requisições (429)"
                          + (f" e pediu para esperar {espera} s" if espera else "")
                          + ". Se acontece já no primeiro teste, o Jira da Linx provavelmente limita ou bloqueia o uso de "
                            "tokens pessoais pela API: confirme com o administrador do Jira. Enquanto isso, apague o token "
                            "e use a extensão. Detalhes: " + (detalhes or "nenhum")) from None
        raise RuntimeError(f"O Jira respondeu {e.code}.") from None
    except URLError as e:
        raise RuntimeError(f"Sem conexão com o jira.linx.com.br ({e.reason}). Confira a internet.") from None
    except TimeoutError:
        raise RuntimeError("O Jira não respondeu em 15 s. Confira se o jira.linx.com.br abre no navegador.") from None
    if "json" not in tipo:
        raise RuntimeError("O Jira não aceitou o token (pediu login). Confira se o token está certo.")
    try:
        return json.loads(corpo)
    except ValueError:
        raise RuntimeError("O Jira devolveu uma resposta incompleta. Tente de novo.") from None


def testar(token=None):
    eu = _get("/rest/api/2/myself", token)
    return {"usuario": eu.get("displayName") or eu.get("name") or ""}


def texto_jira(t):
    t = re.sub(r"\{(?:code|noformat|quote)[^}]*\}", "", str(t or ""))
    t = re.sub(r"\[([^|\]]+)\|[^\]]+\]", r"\1", t)
    t = re.sub(r"!([^!|\s]+)(\|[^!]*)?!", r"[imagem \1]", t)
    return t.replace("\r", "").strip()


def _norm(s):
    return "".join(c for c in unicodedata.normalize("NFD", str(s).lower()) if unicodedata.category(c) != "Mn")


def _resumo(i):
    f = i.get("fields") or {}
    nome = lambda campo: (f.get(campo) or {}).get("name", "")  # noqa: E731
    return {"key": i["key"], "titulo": f.get("summary", ""), "status": nome("status"), "tipo": nome("issuetype"),
            "prioridade": nome("priority"), "resolucao": nome("resolution"),
            "versoes": [v.get("name", "") for v in f.get("fixVersions") or []], "atualizado": f.get("updated", ""),
            "url": f"{JIRA}/browse/{i['key']}"}


def buscar(termos, maximo=15):
    """Mesma regra da extensão: busca estrita (3 termos) + ampla (qualquer um dos 6), ordenadas por parecença."""
    lista = list(dict.fromkeys(t for t in (re.sub(r'["\\~*?^(){}\[\]:!+&|-]', " ", x).strip()
                                           for x in str(termos or "").split()) if len(t) > 1))
    if not lista:
        return {"jql": "", "urlBusca": f"{JIRA}/projects/{PROJETO}/issues", "issues": []}
    estrita = f'project = {PROJETO} AND text ~ "{" ".join(lista[:3])}" ORDER BY updated DESC'
    ou = " OR ".join('text ~ "%s"' % t for t in lista[:6])
    ampla = f"project = {PROJETO} AND ({ou}) ORDER BY updated DESC"

    def consulta(jql, n):
        return _get(f"/rest/api/2/search?jql={quote(jql)}&maxResults={n}&fields={CAMPOS_BUSCA}")

    # Uma consulta de cada vez (o Jira limita requisições por usuário); a ampla só se a estrita trouxe pouco.
    a = consulta(estrita, maximo)
    b = consulta(ampla, 40) if len(a.get("issues") or []) < maximo else {"issues": []}
    vistos = {}
    for i in (a.get("issues") or []) + (b.get("issues") or []):
        vistos.setdefault(i["key"], i)
    estritas = {i["key"] for i in a.get("issues") or []}

    def pontos(i):
        titulo = _norm((i.get("fields") or {}).get("summary", ""))
        return sum(_norm(t) in titulo for t in lista) + (2 if i["key"] in estritas else 0)

    issues = sorted(vistos.values(), key=pontos, reverse=True)[:maximo]
    return {"jql": ampla, "urlBusca": f"{JIRA}/issues/?jql={quote(ampla)}", "issues": [_resumo(i) for i in issues]}


CAMPOS_ISSUE = ("summary,description,comment,status,resolution,fixVersions,issuelinks,issuetype,priority,assignee,labels,"
                "components,created,updated")


def detalhe_issue(key, d):
    """Issue completa para o Motor de Investigação (mesmo formato da extensão, background.js detalheIssue)."""
    f = d.get("fields") or {}
    nome = lambda campo: (f.get(campo) or {}).get("name", "")  # noqa: E731
    links = []
    for l in f.get("issuelinks") or []:
        outra = l.get("outwardIssue") or l.get("inwardIssue")
        if not outra or not outra.get("key"):
            continue
        tipo = l.get("type") or {}
        saida = bool(l.get("outwardIssue"))
        links.append({"key": outra["key"], "tipo": (tipo.get("outward") if saida else tipo.get("inward")) or tipo.get("name", ""),
                      "direcao": "saida" if saida else "entrada",
                      "status": ((outra.get("fields") or {}).get("status") or {}).get("name", "")})
    historico = [{"autor": (h.get("author") or {}).get("displayName", ""), "data": h.get("created", ""), "campo": "status",
                  "de": i.get("fromString") or "", "para": i.get("toString") or ""}
                 for h in ((d.get("changelog") or {}).get("histories") or []) for i in h.get("items") or [] if i.get("field") == "status"][-20:]
    status = f.get("status") or {}
    return {
        "key": key, "titulo": f.get("summary", ""), "status": status.get("name", ""),
        "categoriaStatus": (status.get("statusCategory") or {}).get("key", ""), "resolucao": nome("resolution"),
        "versoes": [v.get("name", "") for v in f.get("fixVersions") or []],
        "descricao": texto_jira(f.get("description")),
        "comentarios": [{"autor": (c.get("author") or {}).get("displayName", ""), "data": c.get("created", ""),
                         "texto": texto_jira(c.get("body"))} for c in ((f.get("comment") or {}).get("comments") or [])[-15:]],
        "relacionadas": [l["key"] for l in links], "links": links, "historico": historico,
        "tipo": nome("issuetype"), "prioridade": nome("priority"), "responsavel": (f.get("assignee") or {}).get("displayName", ""),
        "labels": list(f.get("labels") or []), "componentes": [c.get("name", "") for c in f.get("components") or []],
        "criado": f.get("created", ""), "atualizado": f.get("updated", ""),
        "url": f"{JIRA}/browse/{key}",
    }


def issue(key):
    if not re.fullmatch(r"[A-Z][A-Z0-9]+-\d+", str(key or "")):
        raise RuntimeError("Chave do Jira inválida.")
    return detalhe_issue(key, _get(f"/rest/api/2/issue/{key}?fields={CAMPOS_ISSUE}&expand=changelog"))


def atender(acao, payload):
    """Atende jiraSearch/jiraIssue no lugar da extensão. Devolve o mesmo formato do canal."""
    try:
        if acao == "jiraSearch":
            try:
                maximo = max(1, min(int(payload.get("max") or 15), 50))
            except (TypeError, ValueError):
                maximo = 15
            return {"ok": True, "data": buscar(payload.get("termos"), maximo)}
        return {"ok": True, "data": issue(payload.get("key"))}
    except RuntimeError as erro:
        return {"ok": False, "erro": f"Jira (token): {erro}"}
    except (KeyError, TypeError, AttributeError):  # resposta fora do formato esperado (issue sem chave etc.)
        return {"ok": False, "erro": "Jira (token): o Jira respondeu algo inesperado. Tente de novo."}
