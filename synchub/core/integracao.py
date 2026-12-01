"""Chamada direta às rotas dos canais e tradução da resposta em mensagem para o usuário."""

import json
import re
import socket
from html import unescape
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


CHAMADAS_SIMULTANEAS = 4   # quantos pedidos são integrados ao mesmo tempo
TIMEOUT_PEDIDO = 60        # segundos de espera por pedido
TIMEOUT_SELLER = 180       # rota que puxa todos os pedidos do seller costuma demorar mais
MENSAGEM_POR_CODIGO = {
    200: "Solicitação aceita pelo canal (sem mensagem de retorno)",
    401: "Acesso não autorizado (401)",
    403: "Acesso não autorizado (403)",
    404: "Rota ou pedido não localizado (404)",
    429: "Limite de requisições excedido. Aguarde e tente novamente (429)",
    500: "Erro interno no aplicativo do canal (500). Verifique o identificador do seller e o número do pedido, "
         "quando houver",
    502: "Aplicativo do canal indisponível ou sem resposta (502)",
    503: "Aplicativo do canal temporariamente indisponível (503)",
    504: "Tempo de resposta do aplicativo do canal excedido (504)",
}
STATUS_PEDIDO = {
    "pending": "pendente",
    "ready_to_ship": "pronto para envio",
    "shipped": "enviado",
    "delivered": "entregue",
    "canceled": "cancelado",
    "cancelled": "cancelado",
    "failed": "com falha",
    "returned": "devolvido",
    "return_shipped_by_customer": "devolução enviada pelo cliente",
    "return_waiting_for_approval": "devolução aguardando aprovação",
}


def resumir_lista_de_pedidos(texto):
    """Resposta em texto que lista pedidos (ex.: Dafiti: "Pagina:0 Order: 1 OrderNumber: 2 Status: pending ...").
    Devolve a mensagem resumida, ou None se o texto não estiver nesse formato."""
    numeros = re.findall(r"OrderNumber:\s*(\S+)", texto)
    if not numeros and not re.match(r"\s*Pagina:\s*\d+\s*$", texto):
        return None
    if not numeros:
        return "Nenhum pedido encontrado para o seller no canal"
    contagem = {}
    for status in re.findall(r"Status:\s*(\S+)", texto):
        nome = STATUS_PEDIDO.get(status, status)
        contagem[nome] = contagem.get(nome, 0) + 1
    detalhe = ", ".join(f"{n} {s}" for s, n in sorted(contagem.items(), key=lambda item: -item[1]))
    total = len(set(numeros))
    return f"{total} pedido{'s' if total > 1 else ''} processado{'s' if total > 1 else ''} pelo canal" + (
        f" ({detalhe})" if detalhe else "")


def extrair_mensagem(texto):
    """Pega a mensagem útil da resposta. Devolve (mensagem, sucesso_informado), onde sucesso_informado é
    True/False quando o próprio canal diz se deu certo, ou None quando não diz."""
    texto = texto.strip()
    if not texto:
        return "", None
    try:
        dados = json.loads(texto)
    except ValueError:
        dados = None

    if dados is not None:
        sucesso = None
        if isinstance(dados, dict):
            for chave in ("success", "sucesso", "status"):
                if isinstance(dados.get(chave), bool):
                    sucesso = dados[chave]
            if dados.get("error") or dados.get("erro"):
                sucesso = False if sucesso is None else sucesso
            for chave in ("messages", "message", "mensagem", "msg", "error", "erro", "errors"):
                if dados.get(chave):
                    dados = dados[chave]
                    break
        if isinstance(dados, list):
            return " | ".join(str(item) for item in dados if item), sucesso
        if isinstance(dados, (str, int, float)):
            return str(dados), sucesso
        return json.dumps(dados, ensure_ascii=False), sucesso

    lista = resumir_lista_de_pedidos(texto)
    if lista:
        return lista, None
    if "<html" in texto[:500].lower() or "<!doctype" in texto[:500].lower():
        return "", None  # página de erro genérica: a mensagem padrão do código explica melhor
    texto = unescape(re.sub(r"\s+", " ", texto))
    # Alguns aplicativos devolvem a falha em texto com código 200 (ex.: Mobly: "Failed: Could not resolve host").
    falha = re.match(r"(?i)(failed|failure|error|erro|exception|falha)\b[\s:.-]*(.*)", texto)
    if falha:
        em_portugues = falha.group(1).lower() in ("erro", "falha")
        detalhe = texto if em_portugues or not falha.group(2).strip() else falha.group(2).strip()
        if "could not resolve host" in detalhe.lower():
            detalhe += " (o aplicativo da Plugg.to não conseguiu acessar a API do marketplace)"
        return f"Falha informada pelo canal: {detalhe}", False
    return texto, None


# Mensagens padrão do servidor que não explicam nada: são trocadas pela explicação do código HTTP.
MENSAGENS_GENERICAS = {"server error", "not found", "unauthenticated.", "unauthorized", "forbidden",
                       "too many requests", "service unavailable", "bad gateway", "gateway timeout"}


def interpretar_resposta(codigo, corpo):
    """Transforma a resposta HTTP em (ok, mensagem)."""
    mensagem, sucesso = extrair_mensagem(corpo)
    if mensagem.strip().lower() in MENSAGENS_GENERICAS:
        mensagem = ""
    ok = 200 <= codigo < 300 if sucesso is None else sucesso
    if not mensagem:
        mensagem = MENSAGEM_POR_CODIGO.get(codigo, f"Resposta HTTP {codigo}")
    if len(mensagem) > 220:
        mensagem = mensagem[:217] + "..."
    return ok, mensagem


MENSAGEM_TEMPO_ESGOTADO = ("Tempo limite de {} s excedido. O canal pode ainda estar processando a solicitação; "
                           "confirme no painel antes de reenviar")


def chamar_rota(url, timeout=TIMEOUT_PEDIDO):
    """Chama a rota do canal direto (sem navegador). Devolve (codigo_http ou None, ok, mensagem)."""
    pedido = Request(url, headers={"User-Agent": "SyncHub", "Accept": "application/json, text/html;q=0.9"})
    try:
        with urlopen(pedido, timeout=timeout) as resposta:
            codigo = resposta.status
            corpo = resposta.read(50_000).decode(resposta.headers.get_content_charset() or "utf-8", "replace")
    except HTTPError as erro:
        codigo = erro.code
        try:
            corpo = erro.read(50_000).decode("utf-8", "replace")
        except Exception:
            corpo = ""
    except (socket.timeout, TimeoutError):
        return None, False, MENSAGEM_TEMPO_ESGOTADO.format(timeout)
    except URLError as erro:
        motivo = erro.reason
        if isinstance(motivo, (socket.timeout, TimeoutError)):
            return None, False, MENSAGEM_TEMPO_ESGOTADO.format(timeout)
        return None, False, f"Falha de conexão com o canal: {motivo}"
    except Exception as erro:
        return None, False, f"Falha na requisição: {erro}"
    ok, mensagem = interpretar_resposta(codigo, corpo)
    return codigo, ok, mensagem
