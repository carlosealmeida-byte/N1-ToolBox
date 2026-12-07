"""Consultas de API (estilo Postman) prontas para o suporte: catálogo, execução e resumo para o N2.

Regras:
- Somente leitura (GET). Nenhuma consulta altera pedido, produto ou cadastro.
- Nenhuma credencial fica no código: o token é informado na hora por quem consulta e não é salvo.
- Valores fixos de aplicação (ex.: client_id da Netshoes) ficam em config/consultas.json, mantido pelo responsável.
- Rotas validadas em 30/11/2026 sem credenciais reais (respostas 401/403 = rota existente que exige token).
"""

import http.client
import json
import os
import socket
import time
from dataclasses import dataclass, field
from urllib.error import HTTPError, URLError
from urllib.parse import quote, urlencode
from urllib.request import Request, urlopen

from ..caminhos import RAIZ

CAMINHO_CONFIG_CONSULTAS = os.path.join(RAIZ, "config", "consultas.json")
TIMEOUT_CONSULTA = 30
LIMITE_RESPOSTA = 5_000_000  # bytes lidos da resposta (evita travar com respostas enormes)
MAX_IMAGENS = 12

AVISO_VPN_MELI = ("A API do Mercado Livre só aceita chamadas da rede da Plugg.to. O ideal é estar com a VPN ativa; "
                  "sem ela, a resposta costuma ser 403 (\"PolicyAgent\").")


@dataclass
class Campo:
    chave: str
    rotulo: str
    dica: str = ""
    segredo: bool = False       # token: digitado com máscara e nunca salvo
    padrao_config: str = ""     # chave em config/consultas.json que preenche o campo, quando existir
    obrigatorio: bool = True
    inteiro: bool = False       # valor numérico inteiro (ex.: quantidade em estoque)


@dataclass
class Consulta:
    id: str
    canal: str
    nome: str
    descricao: str
    url: str                    # com {chave} dos campos; valores entram codificados
    campos: list
    autenticacao: str = "nenhuma"   # nenhuma | bearer | query_access_token | netshoes
    query: dict = field(default_factory=dict)  # parâmetros fixos ou com {chave}
    resumo: str = "generico"
    aviso: str = ""
    metodo: str = "GET"
    corpo: dict = None          # corpo JSON, com "{chave}" dos campos (campos inteiros viram número)
    altera_dados: bool = False  # True = operação de escrita: a tela pede confirmação antes de enviar
    arquivo: str = ""           # "pdf" = a resposta é um arquivo (ex.: etiqueta), salvo e aberto


TOKEN = Campo("token", "Token de acesso", "Token do seller (não fica salvo)", segredo=True)
TOKEN_OPCIONAL = Campo("token", "Token de acesso", "Opcional: esta consulta é pública", segredo=True, obrigatorio=False)
TOKEN_AMAZON = Campo("token", "Access token (LWA)", "Token LWA do seller, começa com Atza| (vale 1 hora)", segredo=True)
MARKETPLACE_AMAZON_BR = "A2Q3Y263D00KWC"
TOKEN_PLUGG = Campo("token", "Access token", "access_token da API Plugg.to do seller (não fica salvo)", segredo=True)

CONSULTAS = [
    # ---------- Plugg.to (api.plugg.to) ----------
    Consulta("plugg_pedido", "Plugg.to", "Pedido",
             "Status, itens, envio, nota fiscal e valores do pedido na Plugg.to.",
             "https://api.plugg.to/orders/{pedido}", [TOKEN_PLUGG, Campo("pedido", "ID do pedido", "ID Plugg do pedido")],
             "query_access_token", resumo="plugg_pedido"),
    Consulta("plugg_sku", "Plugg.to", "Produto por SKU",
             "Nome, estoque, preço, fotos e variações do produto na Plugg.to.",
             "https://api.plugg.to/skus/{sku}", [TOKEN_PLUGG, Campo("sku", "SKU", "SKU do produto ou da variação")],
             "bearer", resumo="plugg_produto"),
    Consulta("plugg_historico", "Plugg.to", "Histórico de alterações",
             "Registro de alterações feitas no pedido ou produto (logs da Plugg.to).",
             "https://api.plugg.to/logs/history/{registro}",
             [TOKEN_PLUGG, Campo("registro", "ID do registro", "ID Plugg do pedido ou produto")],
             "query_access_token"),
    Consulta("plugg_frete", "Plugg.to", "Simular frete",
             "Cotação de frete da Plugg.to para um SKU e CEP (apenas consulta).",
             "https://api.plugg.to/shipping",
             [TOKEN_PLUGG, Campo("cep", "CEP", "Somente números"), Campo("sku", "SKU", "SKU do produto"),
              Campo("quantidade", "Quantidade", "Ex.: 1")],
             "bearer", query={"postalcode": "{cep}", "country": "BRA", "skus": "{sku}:{quantidade}"}),
    Consulta("plugg_alterados_por", "Plugg.to", "Produtos alterados por aplicação",
             "Produtos modificados por uma aplicação (client_id) específica.",
             "https://api.plugg.to/products", [TOKEN_PLUGG, Campo("client_id", "Client ID", "client_id da aplicação")],
             "bearer", query={"modified_by": "{client_id}"}),
    Consulta("plugg_etiqueta", "Plugg.to", "Etiqueta do pedido",
             "Etiqueta de envio disponível para o pedido na Plugg.to.",
             "https://api.plugg.to/labels", [TOKEN_PLUGG, Campo("pedido", "ID do pedido", "ID Plugg do pedido")],
             "bearer", query={"orders": "{pedido}"}),
    Consulta("plugg_aplicacao", "Plugg.to", "Nome da aplicação",
             "Mostra a qual aplicação pertence um client_id da Plugg.to.",
             "https://api.plugg.to/clientinfo/{client_id}", [Campo("client_id", "Client ID", "client_id da aplicação")]),

    # ---------- Mercado Livre (api.mercadolibre.com) ----------
    Consulta("meli_anuncio", "Mercado Livre", "Anúncio",
             "Título, status, preço, estoque, fotos e variações do anúncio.",
             "https://api.mercadolibre.com/items/{anuncio}", [TOKEN, Campo("anuncio", "ID do anúncio", "Ex.: MLB1234567890")],
             "bearer", resumo="meli_anuncio", aviso=AVISO_VPN_MELI),
    Consulta("meli_pedido", "Mercado Livre", "Pedido",
             "Status, itens, pagamento e envio do pedido no Mercado Livre.",
             "https://api.mercadolibre.com/orders/{pedido}", [TOKEN, Campo("pedido", "ID do pedido", "Número do pedido no ML")],
             "bearer", resumo="meli_pedido", aviso=AVISO_VPN_MELI),
    Consulta("meli_pack", "Mercado Livre", "Pack (carrinho)",
             "Pedidos que compõem um pack (compra com vários itens).",
             "https://api.mercadolibre.com/packs/{pack}", [TOKEN, Campo("pack", "ID do pack", "pack_id do pedido")],
             "bearer", aviso=AVISO_VPN_MELI),
    Consulta("meli_usuario", "Mercado Livre", "Conta do seller",
             "Apelido, situação da conta e reputação do seller.",
             "https://api.mercadolibre.com/users/{usuario}", [TOKEN, Campo("usuario", "ID do usuário", "ID do seller no ML")],
             "bearer", resumo="meli_usuario", aviso=AVISO_VPN_MELI),
    Consulta("meli_infracoes", "Mercado Livre", "Infrações (moderação)",
             "Infrações e moderações aplicadas aos anúncios do seller.",
             "https://api.mercadolibre.com/moderations/infractions/{usuario}",
             [TOKEN, Campo("usuario", "ID do usuário", "ID do seller no ML")], "bearer", aviso=AVISO_VPN_MELI),
    Consulta("meli_custos_envio", "Mercado Livre", "Custos do envio",
             "Quanto o comprador e o seller pagaram pelo frete de um envio.",
             "https://api.mercadolibre.com/shipments/{envio}/costs",
             [TOKEN, Campo("envio", "ID do envio", "shipment_id do pedido")], "bearer", aviso=AVISO_VPN_MELI),
    Consulta("meli_campanhas", "Mercado Livre", "Ver se o anúncio está em campanha",
             "Mostra se o anúncio participa de campanhas/promoções, com tipo, status, preço e período.",
             "https://api.mercadolibre.com/seller-promotions/items/{anuncio}",
             [TOKEN, Campo("anuncio", "ID do anúncio", "Ex.: MLB1234567890")], "bearer",
             query={"app_version": "v2"}, resumo="meli_campanhas", aviso=AVISO_VPN_MELI),
    Consulta("meli_atributos", "Mercado Livre", "Atributos obrigatórios da categoria",
             "Ficha técnica exigida pela categoria (ajuda em erros de cadastro).",
             "https://api.mercadolibre.com/categories/{categoria}/technical_specs/input",
             [TOKEN, Campo("categoria", "ID da categoria", "Ex.: MLB5095")], "bearer", aviso=AVISO_VPN_MELI),
    Consulta("meli_erros_imagem", "Mercado Livre", "Erros de imagem",
             "Motivo de recusa de uma imagem enviada ao Mercado Livre.",
             "https://api.mercadolibre.com/pictures/{imagem}/errors",
             [TOKEN, Campo("imagem", "ID da imagem", "Ex.: 12345-MLB678_012021")], "bearer", aviso=AVISO_VPN_MELI),
    Consulta("meli_envio", "Mercado Livre", "Envio (shipment)",
             "Status, modo de envio, rastreio e prazos do envio.",
             "https://api.mercadolibre.com/shipments/{envio}", [TOKEN, Campo("envio", "ID do envio", "shipment_id")],
             "bearer", aviso=AVISO_VPN_MELI),
    Consulta("meli_envio_historico", "Mercado Livre", "Histórico do envio",
             "Linha do tempo de status do envio.",
             "https://api.mercadolibre.com/shipments/{envio}/history", [TOKEN, Campo("envio", "ID do envio", "shipment_id")],
             "bearer", aviso=AVISO_VPN_MELI),
    Consulta("meli_envio_fiscal", "Mercado Livre", "Dados fiscais do envio",
             "Dados de nota fiscal vinculados ao envio.",
             "https://api.mercadolibre.com/shipments/{envio}/invoice_data",
             [TOKEN, Campo("envio", "ID do envio", "shipment_id")], "bearer", query={"siteId": "MLB"},
             aviso=AVISO_VPN_MELI),
    Consulta("meli_frete_gratis", "Mercado Livre", "Frete grátis do anúncio",
             "Opções e custo de frete grátis do anúncio para o seller.",
             "https://api.mercadolibre.com/users/{usuario}/shipping_options/free",
             [TOKEN, Campo("usuario", "ID do usuário", "ID do seller no ML"), Campo("anuncio", "ID do anúncio", "MLB...")],
             "bearer", query={"item_id": "{anuncio}"}, aviso=AVISO_VPN_MELI),
    Consulta("meli_eu", "Mercado Livre", "Dono do token (users/me)",
             "Mostra a qual conta do Mercado Livre o token pertence.",
             "https://api.mercadolibre.com/users/me", [TOKEN], "bearer", resumo="meli_usuario", aviso=AVISO_VPN_MELI),
    Consulta("meli_modos_envio", "Mercado Livre", "Modos de envio para a categoria",
             "Modos de envio (me1, me2, custom...) que o seller pode usar na categoria. Apenas consulta.",
             "https://api.mercadolibre.com/users/{usuario}/shipping_modes",
             [TOKEN, Campo("usuario", "ID do usuário", "ID do seller no ML"),
              Campo("categoria", "ID da categoria", "Ex.: MLB5095")],
             "bearer", metodo="POST", corpo={"category_id": "{categoria}"}, aviso=AVISO_VPN_MELI),
    Consulta("meli_preferencias_envio_categoria", "Mercado Livre", "Envio aceito pela categoria",
             "Modos de envio que a categoria aceita (shipping_preferences).",
             "https://api.mercadolibre.com/categories/{categoria}/shipping_preferences",
             [TOKEN, Campo("categoria", "ID da categoria", "Ex.: MLB5095")], "bearer", aviso=AVISO_VPN_MELI),
    Consulta("meli_lojas", "Mercado Livre", "Lojas e locais de estoque",
             "Lojas / locais de estoque cadastrados pelo seller (substitui a consulta antiga stores/{id}).",
             "https://api.mercadolibre.com/users/{usuario}/stores/search",
             [TOKEN, Campo("usuario", "ID do usuário", "ID do seller no ML")], "bearer",
             query={"tags": "stock_location"}, aviso=AVISO_VPN_MELI),
    Consulta("meli_estoque_user_product", "Mercado Livre", "Estoque por user product (multiorigem)",
             "Estoque por local para contas multiorigem (user_product_id começa com MLBU).",
             "https://api.mercadolibre.com/user-products/{user_product}/stock",
             [TOKEN, Campo("user_product", "User product ID", "Ex.: MLBU1234567890")], "bearer", aviso=AVISO_VPN_MELI),
    Consulta("meli_etiqueta", "Mercado Livre", "Etiqueta do envio (PDF)",
             "Baixa a etiqueta do envio em PDF e abre no leitor (envio precisa estar ready_to_ship).",
             "https://api.mercadolibre.com/shipment_labels",
             [TOKEN, Campo("envio", "ID do envio", "shipment_id (somente números)")], "bearer",
             query={"shipment_ids": "{envio}", "response_type": "pdf"}, arquivo="pdf", aviso=AVISO_VPN_MELI),
    Consulta("meli_atualizar_estoque", "Mercado Livre", "Atualizar estoque do anúncio  [altera dados]",
             "ALTERA o estoque (available_quantity) do anúncio. Pede confirmação antes de enviar. "
             "Em contas multiorigem o ML ignora esta alteração: use o estoque por local.",
             "https://api.mercadolibre.com/items/{anuncio}",
             [TOKEN, Campo("anuncio", "ID do anúncio", "Ex.: MLB1234567890"),
              Campo("quantidade", "Novo estoque", "Número inteiro (0 pausa o anúncio)", inteiro=True)],
             "bearer", metodo="PUT", corpo={"available_quantity": "{quantidade}"}, altera_dados=True,
             aviso=AVISO_VPN_MELI),
    Consulta("meli_categoria", "Mercado Livre", "Categoria",
             "Nome e caminho completo de uma categoria (consulta pública).",
             "https://api.mercadolibre.com/categories/{categoria}",
             [TOKEN_OPCIONAL, Campo("categoria", "ID da categoria", "Ex.: MLB5095")], "bearer"),
    Consulta("meli_categoria_atributos", "Mercado Livre", "Atributos da categoria",
             "Todos os atributos da categoria, indicando os obrigatórios (consulta pública).",
             "https://api.mercadolibre.com/categories/{categoria}/attributes",
             [TOKEN_OPCIONAL, Campo("categoria", "ID da categoria", "Ex.: MLB5095")], "bearer"),

    # ---------- Magazine Luiza (api.magalu.com) ----------
    Consulta("magalu_sku", "Magazine Luiza", "SKU (com imagens)",
             "Cadastro do SKU na Magalu: título, situação e imagens publicadas.",
             "https://api.magalu.com/seller/v1/portfolios/skus/{sku}", [TOKEN, Campo("sku", "SKU", "SKU do seller na Magalu")],
             "bearer"),
    Consulta("magalu_pedidos", "Magazine Luiza", "Pedidos recentes",
             "Lista dos pedidos mais recentes do seller na Magalu.",
             "https://api.magalu.com/seller/v1/orders", [TOKEN], "bearer"),

    # ---------- Netshoes (api-marketplace.netshoes.com.br) ----------
    Consulta("netshoes_pedido", "Netshoes", "Pedido",
             "Status, itens e entregas do pedido na Netshoes.",
             "https://api-marketplace.netshoes.com.br/api/v1/orders/{pedido}",
             [Campo("client_id", "Client ID", "client_id da aplicação Plugg.to", padrao_config="netshoes_client_id"),
              Campo("token", "Access token", "access_token do seller (não fica salvo)", segredo=True),
              Campo("pedido", "Número do pedido", "Pedido na Netshoes")], "netshoes"),
    Consulta("netshoes_produto", "Netshoes", "Produto (com imagens)",
             "Cadastro do produto na Netshoes, incluindo as imagens.",
             "https://api-marketplace.netshoes.com.br/api/v2/products/{sku}",
             [Campo("client_id", "Client ID", "client_id da aplicação Plugg.to", padrao_config="netshoes_client_id"),
              Campo("token", "Access token", "access_token do seller (não fica salvo)", segredo=True),
              Campo("sku", "SKU", "SKU do produto na Netshoes")], "netshoes", query={"expands-images": ""}),

    # ---------- Dafiti (api.sellercenter.com.br) ----------
    Consulta("dafiti_pedido", "Dafiti", "Pedido por ID",
             "Dados do pedido na Dafiti pelo ID interno do Seller Center.",
             "https://api.sellercenter.com.br/v2/orders/{pedido}", [TOKEN, Campo("pedido", "ID do pedido", "ID no Seller Center")],
             "bearer"),
    Consulta("dafiti_pedido_numero", "Dafiti", "Pedido pelo número",
             "Busca o pedido pelo número exibido ao seller/comprador.",
             "https://api.sellercenter.com.br/v2/orders", [TOKEN, Campo("numero", "Número do pedido", "OrderNumber")],
             "bearer", query={"limit": "10", "offset": "0", "orderNumbers[]": "{numero}"}),
    Consulta("dafiti_produtos", "Dafiti", "Produtos (busca)",
             "Busca produtos por SKU ou palavra-chave, com imagens.",
             "https://api.sellercenter.com.br/v2/product-sets", [TOKEN, Campo("busca", "SKU ou palavra-chave", "")],
             "bearer", query={"limit": "20", "offset": "0", "keyword": "{busca}"}),
    Consulta("dafiti_qualidade", "Dafiti", "Status de qualidade do produto",
             "Situação de aprovação (quality control) de um product set.",
             "https://api.sellercenter.com.br/v2/product-set/quality-control-status",
             [TOKEN, Campo("product_set", "ID do product set", "")], "bearer", query={"productSetIds[]": "{product_set}"}),

    # ---------- Amazon (Selling Partner API, região NA, que atende o Brasil) ----------
    Consulta("amazon_pedido", "Amazon", "Pedido",
             "Status, datas, canal de envio (FBA/FBM) e valor do pedido na Amazon.",
             "https://sellingpartnerapi-na.amazon.com/orders/v0/orders/{pedido}",
             [TOKEN_AMAZON, Campo("pedido", "Número do pedido", "Ex.: 702-1234567-1234567")], "amazon"),
    Consulta("amazon_itens", "Amazon", "Itens do pedido",
             "SKU, ASIN, quantidade e preço de cada item do pedido.",
             "https://sellingpartnerapi-na.amazon.com/orders/v0/orders/{pedido}/orderItems",
             [TOKEN_AMAZON, Campo("pedido", "Número do pedido", "Ex.: 702-1234567-1234567")], "amazon"),
    Consulta("amazon_listing", "Amazon", "Anúncio por SKU (com imagem e pendências)",
             "Situação do anúncio, imagem principal, ofertas e pendências (issues) do SKU.",
             "https://sellingpartnerapi-na.amazon.com/listings/2021-08-01/items/{seller}/{sku}",
             [TOKEN_AMAZON, Campo("seller", "Seller ID", "Merchant token do seller (ex.: A1B2C3...)"),
              Campo("sku", "SKU", "SKU do seller")], "amazon",
             query={"marketplaceIds": MARKETPLACE_AMAZON_BR, "includedData": "summaries,issues,offers,fulfillmentAvailability"}),
]

CANAIS_CONSULTA =list(dict.fromkeys(c.canal for c in CONSULTAS))


# Ordem de exibição do Mercado Livre, agrupada por assunto (anúncio > pedido/envio > conta > categoria).
ORDEM_MELI = [
    "meli_anuncio", "meli_campanhas", "meli_frete_gratis", "meli_erros_imagem", "meli_estoque_user_product",
    "meli_atualizar_estoque",
    "meli_pedido", "meli_pack", "meli_envio", "meli_envio_historico", "meli_custos_envio", "meli_envio_fiscal",
    "meli_etiqueta",
    "meli_usuario", "meli_eu", "meli_infracoes", "meli_lojas", "meli_modos_envio",
    "meli_categoria", "meli_categoria_atributos", "meli_atributos", "meli_preferencias_envio_categoria",
]


def consultas_do_canal(canal):
    lista = [c for c in CONSULTAS if c.canal == canal]
    return sorted(lista, key=lambda c: ORDEM_MELI.index(c.id) if c.id in ORDEM_MELI else len(ORDEM_MELI))


def filtrar_consultas(consultas, termo):
    """Busca por nome ou descrição, sem diferenciar maiúsculas nem acentos."""
    import unicodedata

    def normal(texto):
        return "".join(ch for ch in unicodedata.normalize("NFD", texto.lower()) if unicodedata.category(ch) != "Mn")

    termo = normal(termo.strip())
    if not termo:
        return list(consultas)
    return [c for c in consultas if all(p in normal(c.nome + " " + c.descricao) for p in termo.split())]


def ler_config_consultas():
    try:
        with open(CAMINHO_CONFIG_CONSULTAS, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def montar_requisicao(consulta, valores):
    """Monta (url, headers) da consulta. Valores entram codificados; nenhum é guardado."""
    faltando = [c.rotulo for c in consulta.campos if c.obrigatorio and not str(valores.get(c.chave, "")).strip()]
    if faltando:
        raise ValueError("Preencha: " + ", ".join(faltando) + ".")
    limpos = {k: str(v).strip() for k, v in valores.items()}
    for campo in consulta.campos:
        if campo.inteiro and not limpos.get(campo.chave, "").isdigit():
            raise ValueError(f"{campo.rotulo}: informe um número inteiro (ex.: 6).")
    url = consulta.url
    for chave, valor in limpos.items():
        url = url.replace("{" + chave + "}", quote(valor, safe=""))
    query = {}
    for chave, modelo in consulta.query.items():
        valor = modelo
        for k, v in limpos.items():
            valor = valor.replace("{" + k + "}", v)
        query[chave] = valor
    headers = {"Accept": "application/json", "User-Agent": "SyncHub"}
    if consulta.autenticacao == "bearer" and limpos.get("token"):
        headers["Authorization"] = f"Bearer {limpos['token']}"
    elif consulta.autenticacao == "amazon":
        headers["x-amz-access-token"] = limpos["token"]
    elif consulta.autenticacao == "query_access_token":
        query["access_token"] = limpos["token"]
    elif consulta.autenticacao == "netshoes":
        headers["client_id"] = limpos["client_id"]
        headers["access_token"] = limpos["token"]
    if query:
        url += "?" + urlencode(query, safe=":[],")
    return url, headers


def montar_corpo(consulta, valores):
    """Corpo JSON (bytes) da consulta, ou None. Campos marcados como inteiros entram como número."""
    if consulta.corpo is None:
        return None
    inteiros = {c.chave for c in consulta.campos if c.inteiro}

    def preencher(valor):
        if isinstance(valor, dict):
            return {k: preencher(v) for k, v in valor.items()}
        if isinstance(valor, str) and valor.startswith("{") and valor.endswith("}") and valor[1:-1] in valores:
            chave = valor[1:-1]
            texto = str(valores[chave]).strip()
            return int(texto) if chave in inteiros else texto
        return valor

    return json.dumps(preencher(consulta.corpo)).encode("utf-8")


def descrever_alteracao(consulta, valores):
    """Texto da confirmação de uma operação que altera dados (mostra exatamente o que será enviado)."""
    url, _ = montar_requisicao(consulta, valores)  # primeiro: valida campos e dá a mensagem amigável
    corpo = montar_corpo(consulta, valores)
    return (f"{consulta.canal} · {consulta.nome}\n\n{consulta.metodo} {url.split('?')[0]}\n"
            f"{corpo.decode('utf-8') if corpo else ''}\n\nEsta operação ALTERA dados no canal. Confirmar o envio?")


PASTA_ARQUIVOS = os.path.join(os.environ.get("TEMP") or os.path.expanduser("~"), "SyncHub")


@dataclass
class Resultado:
    codigo: object          # código HTTP ou None (falha de conexão)
    ok: bool
    segundos: float
    mensagem: str           # explicação curta para o N2
    dados: object = None    # JSON decodificado (ou None)
    texto: str = ""         # corpo bruto (quando não é JSON)
    resumo: list = field(default_factory=list)   # [(rótulo, valor)]
    imagens: list = field(default_factory=list)  # URLs de imagens encontradas
    arquivo: str = ""                            # caminho do arquivo salvo (ex.: etiqueta em PDF)


EXPLICACAO_CODIGO = {
    400: "Requisição recusada pela API (400). Confira os valores informados.",
    401: "Token inválido ou expirado (401). Gere/obtenha um token novo do seller.",
    403: "Acesso negado (403). Verifique o token e as permissões do seller.",
    404: "Não encontrado (404). Confira o ID/SKU informado.",
    429: "Muitas consultas em pouco tempo (429). Aguarde e tente novamente.",
    500: "Erro interno na API do canal (500).",
    502: "API do canal indisponível (502).",
    503: "API do canal temporariamente indisponível (503).",
    504: "A API do canal demorou demais para responder (504).",
}


def executar(consulta, valores, timeout=TIMEOUT_CONSULTA):
    """Faz a chamada e devolve um Resultado já resumido para o N2."""
    url, headers = montar_requisicao(consulta, valores)
    corpo = montar_corpo(consulta, valores)
    if corpo is not None:
        headers["Content-Type"] = "application/json"
    if consulta.arquivo == "pdf":
        headers["Accept"] = "application/pdf, application/json"
    inicio = time.monotonic()
    tipo = ""
    try:
        with urlopen(Request(url, data=corpo, headers=headers, method=consulta.metodo), timeout=timeout) as resposta:
            codigo = resposta.status
            bruto = resposta.read(LIMITE_RESPOSTA)
            charset = resposta.headers.get_content_charset() or "utf-8"
            tipo = resposta.headers.get_content_type() or ""
    except HTTPError as erro:
        codigo = erro.code
        try:
            bruto = erro.read(LIMITE_RESPOSTA)
        except Exception:
            bruto = b""
        charset = "utf-8"
    except (socket.timeout, TimeoutError):
        return Resultado(None, False, time.monotonic() - inicio, f"Sem resposta em {timeout} s.")
    except URLError as erro:
        return Resultado(None, False, time.monotonic() - inicio, f"Falha de conexão: {erro.reason}")
    except (http.client.HTTPException, OSError) as erro:
        # Conexão caída no meio da resposta (ConnectionResetError, RemoteDisconnected, SSL...): antes
        # derrubava a ponte e a tela dizia "motor não encontrado".
        return Resultado(None, False, time.monotonic() - inicio,
                         f"A API do canal fechou a conexão antes de responder ({type(erro).__name__}). Tente de novo.")
    segundos = time.monotonic() - inicio
    if 200 <= codigo < 300 and (tipo == "application/pdf" or bruto[:5] == b"%PDF-"):
        os.makedirs(PASTA_ARQUIVOS, exist_ok=True)
        nome = "_".join(str(valores.get(c.chave, "")).strip() for c in consulta.campos if not c.segredo) or "arquivo"
        caminho = os.path.join(PASTA_ARQUIVOS, f"{consulta.id}_{''.join(ch for ch in nome if ch.isalnum() or ch in '-_')}.pdf")
        with open(caminho, "wb") as f:
            f.write(bruto)
        return Resultado(codigo, True, segundos, f"Arquivo PDF recebido (HTTP {codigo}) e aberto.",
                         resumo=[("Arquivo salvo em", caminho), ("Tamanho", f"{len(bruto) // 1024} KB")],
                         arquivo=caminho)
    texto = bruto.decode(charset, "replace")
    try:
        dados = json.loads(texto) if texto.strip() else None
    except ValueError:
        dados = None
    ok = 200 <= codigo < 300
    if ok:
        mensagem = (f"Alteração aceita pelo canal (HTTP {codigo})." if consulta.altera_dados
                    else f"Consulta concluída (HTTP {codigo}).")
    else:
        mensagem = EXPLICACAO_CODIGO.get(codigo, f"A API respondeu HTTP {codigo}.")
        detalhe = _mensagem_de_erro(dados)
        if detalhe:
            mensagem += f" Detalhe da API: {detalhe}"
        if codigo == 403 and consulta.aviso:
            mensagem += " " + consulta.aviso
    resultado = Resultado(codigo, ok, segundos, mensagem, dados, "" if dados is not None else texto[:20000])
    if ok and dados is not None:
        resultado.resumo = RESUMOS.get(consulta.resumo, resumo_generico)(dados)
        resultado.imagens = encontrar_imagens(dados)
    return resultado


# ---------- Resumos para o N2 ----------

def pegar(dados, caminho, padrao=None):
    """pegar(d, "a.b.0.c"): navega em dicionários/listas sem quebrar se faltar algo."""
    atual = dados
    for parte in caminho.split("."):
        if isinstance(atual, dict):
            atual = atual.get(parte)
        elif isinstance(atual, list) and parte.isdigit() and int(parte) < len(atual):
            atual = atual[int(parte)]
        else:
            return padrao
        if atual is None:
            return padrao
    return atual


def _linhas(pares):
    """Remove os campos vazios e formata valores."""
    saida = []
    for rotulo, valor in pares:
        if valor is None or valor == "" or valor == []:
            continue
        if isinstance(valor, bool):
            valor = "sim" if valor else "não"
        saida.append((rotulo, str(valor)))
    return saida


def _mensagem_de_erro(dados):
    if isinstance(dados, dict):
        for chave in ("message", "userMessage", "msg", "error_description", "error", "details"):
            valor = dados.get(chave)
            if isinstance(valor, str) and valor.strip():
                return valor.strip()[:200]
    return ""


def resumo_generico(dados):
    """Campos simples do primeiro nível e tamanho das listas; serve para qualquer resposta."""
    if isinstance(dados, list):
        pares = [("Registros retornados", len(dados))]
        if dados and isinstance(dados[0], dict):
            pares += [(f"1º registro · {k}", v) for k, v in list(dados[0].items())[:12]
                      if isinstance(v, (str, int, float, bool))]
        return _linhas(pares)
    if not isinstance(dados, dict):
        return _linhas([("Resposta", dados)])
    if len(dados) == 1 and isinstance(next(iter(dados.values())), (dict, list)):
        return resumo_generico(next(iter(dados.values())))  # ex.: {"Order": {...}}, {"data": [...]}
    pares = []
    for chave, valor in dados.items():
        if isinstance(valor, (str, int, float, bool)):
            pares.append((chave, valor))
        elif isinstance(valor, list):
            pares.append((f"{chave} (itens)", len(valor)))
        if len(pares) >= 20:
            break
    return _linhas(pares)


def resumo_plugg_pedido(dados):
    o = dados.get("Order", dados) if isinstance(dados, dict) else {}
    itens = o.get("items") or []
    envios = o.get("shipments") or []
    pares = [
        ("Status", o.get("status")), ("ID Plugg", o.get("id")), ("ID no canal (original_id)", o.get("original_id")),
        ("External (ERP)", o.get("external")), ("Canal", o.get("channel") or o.get("marketplace")),
        ("Criado em", o.get("created")), ("Alterado em", o.get("modified")),
        ("Comprador", " ".join(filter(None, [o.get("receiver_name"), o.get("receiver_lastname")]))),
        ("Total", o.get("total")), ("Frete", o.get("shipping")),
        ("Itens", "; ".join(f"{i.get('sku')} × {i.get('quantity')}" for i in itens if isinstance(i, dict))),
    ]
    for n, envio in enumerate(envios[:3], 1):
        if isinstance(envio, dict):
            pares += [(f"Envio {n} · status", envio.get("status")),
                      (f"Envio {n} · transportadora", " / ".join(filter(None, [envio.get("shipping_company"),
                                                                               envio.get("shipping_method")]))),
                      (f"Envio {n} · rastreio", envio.get("track_code")),
                      (f"Envio {n} · nota fiscal", envio.get("nfe_number") or envio.get("nfe_key"))]
    return _linhas(pares)


def resumo_plugg_produto(dados):
    p = dados.get("Product", dados) if isinstance(dados, dict) else {}
    variacoes = p.get("variations") or []
    return _linhas([
        ("Nome", p.get("name")), ("SKU", p.get("sku")), ("Estoque", p.get("quantity")),
        ("Preço", p.get("price")), ("Preço promocional", p.get("special_price")),
        ("Marca", p.get("brand")), ("EAN", p.get("ean")),
        ("Fotos", len(p.get("photos") or [])),
        ("Variações", "; ".join(f"{v.get('sku')} (estoque {v.get('quantity')})" for v in variacoes[:10]
                                if isinstance(v, dict)) or None),
        ("Categorias", len(p.get("categories") or []) or None),
    ])


def resumo_meli_anuncio(d):
    return _linhas([
        ("Título", d.get("title")), ("Status", d.get("status")),
        ("Subtatus", ", ".join(d.get("sub_status") or [])), ("Preço", d.get("price")),
        ("Estoque disponível", d.get("available_quantity")), ("Vendidos", d.get("sold_quantity")),
        ("Tipo de anúncio", d.get("listing_type_id")), ("Catálogo", d.get("catalog_listing")),
        ("Categoria", d.get("category_id")), ("Fotos", len(d.get("pictures") or [])),
        ("Variações", len(d.get("variations") or []) or None), ("Link", d.get("permalink")),
    ])


def resumo_meli_pedido(d):
    itens = d.get("order_items") or []
    pagamentos = d.get("payments") or []
    return _linhas([
        ("Status", d.get("status")), ("Detalhe do status", pegar(d, "status_detail.description") or d.get("status_detail")),
        ("Criado em", d.get("date_created")), ("Total", d.get("total_amount")), ("Pago", d.get("paid_amount")),
        ("Comprador", pegar(d, "buyer.nickname")), ("Pack", d.get("pack_id")), ("Envio (shipment)", pegar(d, "shipping.id")),
        ("Itens", "; ".join(f"{pegar(i, 'item.id')} × {i.get('quantity')}" for i in itens if isinstance(i, dict))),
        ("Pagamentos", "; ".join(f"{p.get('status')} ({p.get('payment_method_id')})" for p in pagamentos
                                 if isinstance(p, dict))),
        ("Tags", ", ".join(d.get("tags") or [])),
    ])


def resumo_meli_usuario(d):
    return _linhas([
        ("Apelido", d.get("nickname")), ("Situação no site", pegar(d, "status.site_status")),
        ("Pode vender", pegar(d, "status.sell.allow")), ("Reputação", pegar(d, "seller_reputation.level_id")),
        ("MercadoLíder", pegar(d, "seller_reputation.power_seller_status")), ("Link", d.get("permalink")),
    ])


def resumo_meli_campanhas(dados):
    """seller-promotions/items/{id}: lista de promoções do anúncio (vazia = não está em campanha)."""
    promocoes = dados if isinstance(dados, list) else (dados.get("results") or [] if isinstance(dados, dict) else [])
    ativas = [p for p in promocoes if isinstance(p, dict) and p.get("status") in ("started", "active")]
    pares = [("Em campanha", "sim" if ativas else "não"),
             ("Promoções encontradas", f"{len(promocoes)} ({len(ativas)} ativa{'s' if len(ativas) != 1 else ''})")]
    for n, p in enumerate(promocoes[:10], 1):
        if not isinstance(p, dict):
            continue
        nome = p.get("name") or p.get("type")
        preco = p.get("price")
        original = p.get("original_price")
        periodo = " a ".join(filter(None, [str(p.get("start_date") or "")[:10], str(p.get("finish_date") or "")[:10]]))
        pares.append((f"{n}. {nome}", ", ".join(filter(None, [
            f"tipo {p.get('type')}" if p.get("type") and p.get("type") != nome else "",
            f"status {p.get('status')}" if p.get("status") else "",
            f"preço {preco}" + (f" (de {original})" if original else "") if preco else "",
            periodo,
        ]))))
    return _linhas(pares)


RESUMOS = {
    "meli_campanhas": resumo_meli_campanhas,
    "generico": resumo_generico,
    "plugg_pedido": resumo_plugg_pedido,
    "plugg_produto": resumo_plugg_produto,
    "meli_anuncio": resumo_meli_anuncio,
    "meli_pedido": resumo_meli_pedido,
    "meli_usuario": resumo_meli_usuario,
}

CHAVES_IMAGEM = ("image", "imagem", "picture", "photo", "foto", "thumbnail", "secure_url", "link")
EXTENSOES_IMAGEM = (".jpg", ".jpeg", ".png", ".webp", ".gif")


def encontrar_imagens(dados, limite=MAX_IMAGENS):
    """URLs de imagens em qualquer ponto da resposta (campos de imagem ou URLs terminadas em .jpg/.png...)."""
    achadas = []

    def visitar(valor, chave=""):
        if len(achadas) >= limite:
            return
        if isinstance(valor, dict):
            for k, v in valor.items():
                visitar(v, str(k).lower())
        elif isinstance(valor, list):
            for v in valor:
                visitar(v, chave)
        elif isinstance(valor, str) and valor.startswith(("http://", "https://")):
            caminho = valor.split("?")[0].lower()
            if caminho.endswith(EXTENSOES_IMAGEM) or any(c in chave for c in CHAVES_IMAGEM):
                if valor not in achadas and not caminho.endswith((".html", ".pdf", ".json")):
                    achadas.append(valor)

    visitar(dados)
    return achadas
