"""Busca no Elastic (Ferramentas > Busca no Elastic), feita pelo motor e SOMENTE para ler.

A interface entende o texto do analista e monta a consulta (packages/core/elastic-busca.ts); o motor só a executa.
Regras do motor:
- Só chama `_search` (e `_field_caps` no teste), nos índices listados na Conexão. Não aceita URL pronta.
- Recusa consulta com script ou agregação, com mais de 200 resultados ou sem período (no máximo 31 dias).
- A credencial (API key ou senha) fica só neste computador, protegida pelo Windows (DPAPI), e nunca volta para a tela.
- Funciona direto no Elasticsearch ou pelo Kibana (console proxy, com o mesmo usuário).
"""

import base64
import json
import os
import re
import ssl
import sys
import threading
import time
from datetime import datetime, timedelta
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlparse
from urllib.request import Request, urlopen

from .jira_direto import _dpapi

TIMEOUT = 25
TAMANHO_MAXIMO = 200
PERIODO_MAXIMO = timedelta(days=31, hours=1)
CHAVES_PERMITIDAS = {"query", "size", "sort", "track_total_hits", "_source"}
PROIBIDAS = {"script", "script_score", "scripted_metric", "aggs", "aggregations", "runtime_mappings", "script_fields", "stored_fields"}
MODOS = ("elasticsearch", "kibana")
AUTENTICACOES = ("apikey", "basico", "nenhuma")
RE_INDICE = re.compile(r"^[a-z0-9][a-z0-9._*\-]*(:[a-z0-9][a-z0-9._*\-]*)?$")
RE_CAMPO = re.compile(r"^[A-Za-z0-9_.@\-]{1,120}$")
CAMPOS_PADRAO = {"tempo": "@timestamp", "mensagem": "message", "pedido": [], "seller": [], "sku": [], "nivel": "",
                 "url": "", "metodo": "", "sucesso": "", "canal": ""}
MAX_TEXTO = 20_000  # cada texto de um documento, para a janela não travar com payload gigante

_estado = {"sucessoEm": 0.0, "erroEm": 0.0, "erro": ""}
_trava = threading.Lock()


# ---------- arquivos ----------
def _pasta():
    base = os.environ.get("LOCALAPPDATA") or os.path.join(os.path.expanduser("~"), ".local", "share")
    pasta = os.path.join(base, "N1Toolbox")
    os.makedirs(pasta, exist_ok=True)
    return pasta


def _arquivo_config():
    return os.path.join(_pasta(), "elastic.json")


def _arquivo_credencial():
    return os.path.join(_pasta(), "elastic-cred.bin")


def ler_config():
    try:
        with open(_arquivo_config(), encoding="utf-8") as f:
            c = json.load(f)
        return c if isinstance(c, dict) and c.get("url") else None
    except (OSError, ValueError):
        return None


def _ler_credencial():
    try:
        with open(_arquivo_credencial(), "rb") as f:
            dados = f.read()
        if sys.platform.startswith("win"):
            dados = _dpapi(dados, False)
        c = json.loads(dados.decode("utf-8"))
        return c if isinstance(c, dict) else {}
    except (OSError, ValueError, UnicodeDecodeError):
        return {}


def _salvar_credencial(cred):
    dados = json.dumps(cred).encode("utf-8")
    if sys.platform.startswith("win"):
        dados = _dpapi(dados, True)
    caminho = _arquivo_credencial()
    with open(caminho, "wb") as f:
        f.write(dados)
    if not sys.platform.startswith("win"):
        os.chmod(caminho, 0o600)


def apagar():
    for caminho in (_arquivo_config(), _arquivo_credencial()):
        try:
            os.remove(caminho)
        except FileNotFoundError:
            pass
    with _trava:
        _estado.update(sucessoEm=0.0, erroEm=0.0, erro="")


def config_publica():
    """O que a tela pode ver: tudo menos a senha ou a API key."""
    c = ler_config()
    if not c:
        return {"configurado": False, "campos": CAMPOS_PADRAO}
    cred = _ler_credencial()
    return {"configurado": True, "url": c["url"], "modo": c["modo"], "indices": c["indices"], "autenticacao": c["autenticacao"],
            "usuario": c.get("usuario", ""), "temCredencial": bool(cred.get("apiKey") or cred.get("senha")),
            "campos": {**CAMPOS_PADRAO, **(c.get("campos") or {})}, "dataView": c.get("dataView", "")}


# ---------- validação ----------
def validar_url(url):
    url = str(url or "").strip()
    p = urlparse(url)
    if p.scheme not in ("http", "https") or not p.hostname:
        raise ValueError("Endereço inválido. Use o endereço completo, começando com https://.")
    if p.username or p.password:
        raise ValueError("Não coloque usuário ou senha no endereço: use os campos de login.")
    caminho = re.sub(r"/app(/.*)?$", "", p.path.rstrip("/"))  # endereço copiado do Discover
    return f"{p.scheme}://{p.netloc}{caminho}"


def validar_indices(texto):
    indices = [i.strip() for i in str(texto or "").split(",") if i.strip()]
    if not indices:
        raise ValueError("Informe ao menos um índice ou padrão (ex.: logs-*).")
    for i in indices:
        if not RE_INDICE.match(i) or set(i) <= {"*", "."}:
            raise ValueError(f"Índice inválido: {i[:60]}. Use letras minúsculas, números, ponto, hífen e * (ex.: logs-pedidos-*), e não só *.")
    return ",".join(indices)


def _nome_campo(v):
    v = str(v or "").strip()
    if v and not RE_CAMPO.match(v):
        raise ValueError(f"Nome de campo inválido: {v[:60]}")
    return v


def validar_campos(campos):
    campos = campos if isinstance(campos, dict) else {}
    saida = {}
    for chave, padrao in CAMPOS_PADRAO.items():
        valor = campos.get(chave, padrao)
        if isinstance(padrao, list):
            partes = valor if isinstance(valor, list) else str(valor or "").split(",")
            saida[chave] = [n for n in (_nome_campo(p) for p in partes) if n][:10]
        else:
            saida[chave] = _nome_campo(valor) or padrao
    return saida


def _procurar_proibidas(no):
    if isinstance(no, dict):
        for k, v in no.items():
            if k in PROIBIDAS:
                raise ValueError(f"A consulta tem \"{k}\", que não é permitido aqui (só leitura simples).")
            _procurar_proibidas(v)
    elif isinstance(no, list):
        for v in no:
            _procurar_proibidas(v)


def _data(texto):
    return datetime.fromisoformat(str(texto).replace("Z", "+00:00"))


def validar_consulta(consulta):
    if not isinstance(consulta, dict):
        raise ValueError("Consulta inválida.")
    extras = set(consulta) - CHAVES_PERMITIDAS
    if extras:
        raise ValueError(f"Consulta com partes não permitidas: {', '.join(sorted(extras))[:80]}.")
    _procurar_proibidas(consulta)
    tamanho = consulta.get("size", 50)
    if not isinstance(tamanho, int) or isinstance(tamanho, bool) or not 0 <= tamanho <= TAMANHO_MAXIMO:
        raise ValueError(f"Peça no máximo {TAMANHO_MAXIMO} resultados.")
    filtros = (((consulta.get("query") or {}).get("bool") or {}).get("filter")) or []
    periodo = None
    for f in filtros if isinstance(filtros, list) else [filtros]:
        faixa = f.get("range") if isinstance(f, dict) else None
        if isinstance(faixa, dict) and len(faixa) == 1:
            limites = next(iter(faixa.values()))
            if isinstance(limites, dict) and limites.get("gte") and limites.get("lte"):
                try:
                    periodo = _data(limites["lte"]) - _data(limites["gte"])
                except (ValueError, TypeError):
                    raise ValueError("Período com data inválida.") from None
    if periodo is None:
        raise ValueError("A consulta precisa de um período (de/até).")
    if periodo > PERIODO_MAXIMO or periodo.total_seconds() < 0:
        raise ValueError("O período passa de 31 dias. Diminua o intervalo.")
    return consulta


# ---------- chamadas ----------
def _cabecalhos(config, cred):
    h = {"Content-Type": "application/json", "Accept": "application/json", "User-Agent": "N1Toolbox"}
    if config["modo"] == "kibana":
        h["kbn-xsrf"] = "n1toolbox"
    if config["autenticacao"] == "apikey" and cred.get("apiKey"):
        h["Authorization"] = f"ApiKey {cred['apiKey']}"
    elif config["autenticacao"] == "basico" and cred.get("senha"):
        par = f"{config.get('usuario', '')}:{cred['senha']}".encode("utf-8")
        h["Authorization"] = "Basic " + base64.b64encode(par).decode("ascii")
    return h


class ErroElastic(RuntimeError):
    def __init__(self, mensagem, codigo=None):
        super().__init__(mensagem)
        self.codigo = codigo


def _endereco(config, caminho, metodo):
    """Caminho do Elasticsearch (ex.: /logs-*/_search). No Kibana, vai pelo console proxy com o mesmo caminho."""
    if config["modo"] == "kibana":
        return f"{config['url']}/api/console/proxy?path={quote(caminho, safe='')}&method={metodo}"
    return config["url"] + caminho


def _motivo(e):
    try:
        erro = json.loads(e.read(20_000).decode("utf-8", "replace"))
    except (ValueError, OSError):
        return ""
    info = erro.get("error") if isinstance(erro, dict) else None
    if isinstance(info, dict):
        causas = info.get("root_cause")
        causa = causas[0] if isinstance(causas, list) and causas and isinstance(causas[0], dict) else {}
        motivo = causa.get("reason") or info.get("reason") or info.get("type") or ""
    elif isinstance(erro, dict):
        motivo = erro.get("message") or info or ""
    else:
        motivo = ""
    return re.sub(r"\s+", " ", str(motivo))[:240]


def _chamar(config, cred, caminho, metodo="POST", corpo=None, endereco=None, extras=None):
    # O console proxy do Kibana sempre recebe POST; o método real vai no parâmetro.
    metodo_http = "POST" if config["modo"] == "kibana" else metodo
    dados = json.dumps(corpo).encode("utf-8") if corpo is not None else (b"" if metodo_http == "POST" else None)
    req = Request(endereco or _endereco(config, caminho, metodo), data=dados,
                  headers={**_cabecalhos(config, cred), **(extras or {})}, method=metodo_http)
    nome = "Kibana" if config["modo"] == "kibana" else "Elastic"
    try:
        with urlopen(req, timeout=TIMEOUT) as r:
            tipo = r.headers.get("Content-Type", "")
            bruto = r.read(40_000_000)
    except HTTPError as e:
        motivo = _motivo(e)
        detalhe = f" Detalhe: {motivo}" if motivo else ""
        if e.code == 401:
            raise ErroElastic(f"O {nome} recusou o login (usuário e senha ou API key). Confira a Conexão.", 401) from None
        if e.code == 403:
            raise ErroElastic(f"O {nome} aceitou o login, mas o usuário não tem permissão de leitura nesse índice.{detalhe}", 403) from None
        if e.code == 404:
            raise ErroElastic(f"Índice não encontrado. Confira o nome ou o padrão na Conexão.{detalhe}", 404) from None
        if e.code == 400:
            raise ErroElastic(f"O {nome} não aceitou a consulta.{detalhe}", 400) from None
        if e.code == 429:
            raise RuntimeError(f"O {nome} pediu para esperar (muitas buscas seguidas). Tente de novo em instantes.") from None
        raise ErroElastic(f"O {nome} respondeu {e.code}.{detalhe}", e.code) from None
    except URLError as e:
        if isinstance(e.reason, ssl.SSLError):
            raise RuntimeError(f"O certificado do {nome} não foi aceito por este computador ({e.reason}). "
                               "Fale com quem cuida do Elastic: o app não desliga a verificação de segurança.") from None
        raise RuntimeError(f"Sem conexão com o {nome} ({e.reason}). Confira o endereço e se a OpenVPN da empresa está conectada.") from None
    except TimeoutError:
        raise RuntimeError(f"O {nome} não respondeu em {TIMEOUT} s. Diminua o período ou deixe a busca mais específica.") from None
    if "json" not in tipo:
        raise RuntimeError(f"O {nome} respondeu com uma página em vez de dados: provavelmente pediu login pelo navegador (SSO). "
                           "Esse login não funciona pelo motor; use usuário e senha ou uma API key.")
    try:
        return json.loads(bruto)
    except ValueError:
        raise RuntimeError(f"O {nome} devolveu uma resposta incompleta. Tente de novo.") from None


def _registrar(erro=""):
    with _trava:
        if erro:
            _estado.update(erroEm=time.time(), erro=erro[:300])
        else:
            _estado.update(sucessoEm=time.time(), erro="")


def estado():
    with _trava:
        return dict(_estado)


def _cortar(valor, profundidade=0):
    if isinstance(valor, str):
        return valor if len(valor) <= MAX_TEXTO else valor[:MAX_TEXTO] + f"… (+{len(valor) - MAX_TEXTO} caracteres)"
    if profundidade > 30:
        return "…"
    if isinstance(valor, dict):
        return {k: _cortar(v, profundidade + 1) for k, v in valor.items()}
    if isinstance(valor, list):
        return [_cortar(v, profundidade + 1) for v in valor[:500]]
    return valor


def _escolher_indice(config, indice):
    indice = str(indice or "").strip()
    if not indice:
        return config["indices"]
    if indice not in config["indices"].split(","):
        raise ValueError("Esse índice não está na lista da Conexão.")
    return indice


def _total(hits):
    t = hits.get("total")
    if isinstance(t, dict):
        return t.get("value"), t.get("relation") == "gte"
    return t, False


def _pesquisar(config, cred, indice, corpo):
    """_search no índice. No Kibana, tenta o console proxy (Dev Tools); se o usuário não tiver acesso a ele
    (403/404), usa a mesma busca interna que o Discover usa, com as permissões de leitura do usuário."""
    try:
        return _chamar(config, cred, f"/{indice}/_search", "POST", corpo)
    except ErroElastic as erro:
        if config["modo"] != "kibana" or erro.codigo not in (403, 404):
            raise
    r = _chamar(config, cred, "", "POST", {"params": {"index": indice, "body": corpo}},
                endereco=f"{config['url']}/internal/search/es",
                extras={"x-elastic-internal-origin": "Kibana", "elastic-api-version": "1"})
    return (r.get("rawResponse") or {}) if isinstance(r, dict) else {}


def buscar(dados, config=None, cred=None):
    config = config or ler_config()
    if not config:
        raise ValueError("Elastic não configurado. Preencha a Conexão primeiro.")
    cred = _ler_credencial() if cred is None else cred
    indice = _escolher_indice(config, dados.get("indice"))
    consulta = validar_consulta(dados.get("consulta"))
    try:
        r = _pesquisar(config, cred, indice, {**consulta, "timeout": "20s"})
    except RuntimeError as erro:
        _registrar(str(erro))
        raise
    hits = (r.get("hits") or {}) if isinstance(r, dict) else {}
    total, mais_que = _total(hits)
    docs = [{"id": str(h.get("_id", "")), "indice": str(h.get("_index", "")), "fonte": _cortar(h.get("_source") or {})}
            for h in hits.get("hits") or [] if isinstance(h, dict)]
    _registrar()
    return {"total": total if isinstance(total, int) else len(docs), "maisQue": mais_que, "tempoMs": r.get("took"),
            "parcial": bool(r.get("timed_out")), "indice": indice, "documentos": docs}


def testar(config, cred):
    """Confere login e leitura no índice e traz os nomes dos campos, para ajudar a preencher a Conexão."""
    r = _pesquisar(config, cred, config["indices"], {"size": 0, "track_total_hits": True, "query": {"match_all": {}}})
    total, _ = _total((r.get("hits") or {}) if isinstance(r, dict) else {})
    campos = []
    try:
        caps = _chamar(config, cred, f"/{config['indices']}/_field_caps?fields=*", "GET")
        for nome, tipos in sorted((caps.get("fields") or {}).items()):
            if not nome.startswith("_"):
                campos.append({"nome": nome, "tipo": next(iter(tipos), "") if isinstance(tipos, dict) else ""})
    except RuntimeError:
        pass  # sem permissão de field_caps: a busca funciona do mesmo jeito
    _registrar()
    return {"documentos": total if isinstance(total, int) else None, "campos": campos[:800]}


def configurar(dados):
    """Conexão da busca: salvar (só depois de testar), testar a salva ou apagar. Nunca devolve a credencial."""
    acao = dados.get("acao")
    if acao == "apagar":
        apagar()
        return config_publica()
    if acao == "testar":
        config = ler_config()
        if not config:
            raise ValueError("Elastic não configurado.")
        try:
            return {**config_publica(), "teste": testar(config, _ler_credencial())}
        except RuntimeError as erro:
            _registrar(str(erro))
            raise
    modo = dados.get("modo")
    if modo not in MODOS:
        raise ValueError("Escolha se o endereço é do Kibana ou do Elasticsearch.")
    autenticacao = dados.get("autenticacao")
    if autenticacao not in AUTENTICACOES:
        raise ValueError("Escolha a forma de login.")
    config = {"url": validar_url(dados.get("url")), "modo": modo, "indices": validar_indices(dados.get("indices")),
              "autenticacao": autenticacao, "usuario": str(dados.get("usuario") or "").strip()[:200],
              "campos": validar_campos(dados.get("campos")), "dataView": str(dados.get("dataView") or "").strip()[:200]}
    if autenticacao == "basico" and not config["usuario"]:
        raise ValueError("Informe o usuário.")
    # A senha/chave salva só é reaproveitada no mesmo endereço: trocar o endereço não leva a credencial para outro servidor.
    salva = ler_config()
    anterior = _ler_credencial() if salva and salva.get("url") == config["url"] else {}
    if autenticacao == "apikey":
        chave = str(dados.get("apiKey") or "").strip() or anterior.get("apiKey", "")
        if not re.fullmatch(r"[A-Za-z0-9+/=_\-:.]{10,400}", chave):
            raise ValueError("API key inválida. Cole o valor \"encoded\" gerado no Kibana (Stack Management > API keys).")
        cred = {"apiKey": chave}
    elif autenticacao == "basico":
        senha = str(dados.get("senha") or "") or anterior.get("senha", "")
        if not senha:
            raise ValueError("Informe a senha.")
        cred = {"senha": senha[:500]}
    else:
        cred = {}
    try:
        teste = testar(config, cred)  # só guarda se o Elastic aceitar
    except RuntimeError as erro:
        _registrar(str(erro))
        raise
    with open(_arquivo_config(), "w", encoding="utf-8") as f:
        json.dump(config, f, ensure_ascii=False, indent=1)
    _salvar_credencial(cred)
    return {**config_publica(), "teste": teste}
