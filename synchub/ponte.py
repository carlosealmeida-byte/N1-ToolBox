"""N1 Toolbox: aplicativo único do suporte. A interface roda numa janela de app (Edge/Chrome em modo
aplicativo) e o motor é o SyncHub: integração de pedidos e consultas de API.

Uso: python -m synchub.ponte                 (abre o N1 Toolbox)
     python -m synchub.ponte --sem-janela    (só o motor, para desenvolvimento)

Segurança:
- Escuta somente em 127.0.0.1 e recusa páginas de outras origens.
- Não aceita URL pronta: pedidos usam o config/rotas.json; consultas usam o catálogo de core/consultas.py.
- Tokens das consultas chegam só na requisição, não são gravados nem registrados em log.
- Operações que alteram dados exigem confirmação explícita ("confirmado": true).
- Fecha sozinho alguns minutos depois que a janela do N1 Toolbox é fechada.
"""

import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import webbrowser
from dataclasses import asdict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from . import base_conhecimento
from . import __version__
from .caminhos import RAIZ
from . import elastic
from . import jira_direto
from .status_plugg import StatusPlugg
from . import saude
from . import investigacoes
from . import motor_conhecimento
from .canal_extensao import CanalExtensao
from .core import consultas as mod_consultas
from .core.integracao import TIMEOUT_PEDIDO, TIMEOUT_SELLER, chamar_rota
from .core.pedidos import MAX_PEDIDOS
from .core.rotas import CAMPOS_ID, MODO_PEDIDO, MODO_TODOS, carregar_rotas, ids_da_rota, montar_url

HOST = "127.0.0.1"
PORTA = int(os.environ.get("N1_PONTE_PORTA", "47615"))
VERSAO_API = "2"
PAGINA_N1 = os.path.join(RAIZ, "n1toolbox", "index.html")
TAMANHO_MAXIMO_CORPO = 20_000
TAMANHO_MAXIMO_CASO = 400_000  # chamado com comentários, enviado pela extensão
TAMANHO_MAXIMO_KB = 70_000_000  # Base de Conhecimento inteira (artigos importados dos documentos do time)
TAMANHO_MAXIMO_INVESTIGACAO = 3_000_000  # investigação com evidências (logs, payloads) ou relatório exportado
TAMANHO_MAXIMO_RESPOSTA = 30_000_000  # resposta da extensão (issue do Jira com comentários, relatório do Salesforce)
TAMANHO_MAXIMO_IMAGEM = 16_000_000  # imagem de documento importado na Base de Conhecimento (base64)
TAMANHO_MAXIMO_BASE = 30_000_000  # base de casos do Salesforce (relatório já lido pela janela)
TAMANHO_MAXIMO_EMAILS = 5_000_000  # um lote de conversas (e-mails já resumidos pela janela)
MAXIMO_CONVERSAS = 40_000  # conversas guardadas; acima disso saem as coletadas há mais tempo
# ID fixo da extensão do N1 Toolbox (vem da "key" do extensao/manifest.json).
ID_EXTENSAO = os.environ.get("N1_ID_EXTENSAO", "bnofflgpaapkcdklhdbncoaeohalgmld")
ORIGEM_EXTENSAO = f"chrome-extension://{ID_EXTENSAO}"
ROTAS_DA_EXTENSAO = {("GET", "/api/status"), ("GET", "/api/extensao/proximo"), ("POST", "/api/extensao/resposta"),
                     ("POST", "/api/extensao/caso"), ("POST", "/api/extensao/abrir")}
INATIVIDADE_MAXIMA = 300  # segundos sem contato da janela antes de encerrar o motor


# ---------- Regras ----------

def origem_permitida(origem, porta=None):
    """Aceita só a própria ponte (janela do app, 127.0.0.1 ou localhost NA PORTA DA PONTE). Sem Origin:
    programa local ou GET da própria página.

    Antes qualquer porta de localhost passava: a página de outro programa local (servidor de
    desenvolvimento, app com interface web) podia ler o chamado aberto e a base de casos.

    A origem "null" é recusada: qualquer site consegue gerar essa origem (iframe com sandbox, redirecionamento),
    e com ela leria o chamado aberto e a base de casos do Salesforce guardada neste computador.
    """
    if origem is None:
        return True
    partes = urlparse(origem)
    try:
        porta_origem = partes.port or 80
    except ValueError:
        return False
    return partes.scheme == "http" and partes.hostname in ("127.0.0.1", "localhost") \
        and (porta is None or porta_origem == porta)


def host_permitido(host, porta):
    """O cabeçalho Host precisa ser este próprio endereço (127.0.0.1 ou localhost na porta da ponte).

    Barra o ataque de "DNS rebinding": um site que faz o próprio domínio apontar para 127.0.0.1 manda
    Host com o nome dele, e sem esta regra leria as respostas da ponte como se fosse a mesma origem.
    """
    if not host:
        return False
    nome, _, porta_host = host.strip().lower().rpartition(":")
    if not nome or not porta_host.isdigit():
        return False
    return nome in ("127.0.0.1", "localhost") and int(porta_host) == porta


def validar_integracao(dados, rotas):
    """Confere o pedido de integração e devolve (url, timeout) ou lança ValueError com a mensagem ao usuário."""
    if not isinstance(dados, dict):
        raise ValueError("Requisição inválida.")
    canal, modo = dados.get("canal"), dados.get("modo")
    if canal not in rotas:
        raise ValueError(f'Canal "{canal}" não existe no rotas.json.')
    if modo not in (MODO_PEDIDO, MODO_TODOS) or modo not in rotas[canal]:
        raise ValueError(f'O canal "{canal}" não possui rota para esse modo.')
    url_base = rotas[canal][modo]
    ids_recebidos = dados.get("ids") or {}
    ids = {}
    for campo in ids_da_rota(url_base):
        valor = str(ids_recebidos.get(campo, "")).strip()
        if not valor:
            raise ValueError(f"Informe o {CAMPOS_ID[campo]}.")
        ids[campo] = valor
    if modo == MODO_PEDIDO:
        pedido = str(dados.get("pedido", "")).strip()
        if not pedido:
            raise ValueError("Pedido não informado.")
        return montar_url(url_base, ids, pedido), TIMEOUT_PEDIDO
    return montar_url(url_base, ids), TIMEOUT_SELLER


def listar_consultas():
    """Catálogo na ordem de exibição do SyncHub (por canal)."""
    return [c for canal in mod_consultas.CANAIS_CONSULTA for c in mod_consultas.consultas_do_canal(canal)]


def catalogo_consultas():
    config = mod_consultas.ler_config_consultas()
    itens = []
    for c in listar_consultas():
        itens.append({
            "id": c.id, "canal": c.canal, "nome": c.nome, "descricao": c.descricao, "aviso": c.aviso,
            "metodo": c.metodo, "alteraDados": c.altera_dados, "arquivo": c.arquivo,
            "campos": [{
                "chave": f.chave, "rotulo": f.rotulo, "dica": f.dica, "segredo": f.segredo,
                "obrigatorio": f.obrigatorio, "inteiro": f.inteiro,
                "padrao": str(config.get(f.padrao_config, "")) if f.padrao_config else "",
            } for f in c.campos],
        })
    canais = list(dict.fromkeys(i["canal"] for i in itens))
    return {"canais": canais, "consultas": itens}


def abrir_arquivo(caminho):
    """Abre o PDF recebido (ex.: etiqueta) no leitor padrão, como o SyncHub faz."""
    try:
        if sys.platform.startswith("win"):
            os.startfile(caminho)  # noqa: S606 — arquivo gerado pelo próprio app na pasta temporária
            return True
    except OSError:
        pass
    return False


def executar_consulta(dados):
    """Devolve (código HTTP da ponte, resposta)."""
    if not isinstance(dados, dict):
        return 400, {"erro": "Requisição inválida."}
    consulta = next((c for c in listar_consultas() if c.id == dados.get("id")), None)
    if consulta is None:
        return 400, {"erro": "Consulta não encontrada no catálogo."}
    valores = dados.get("valores") or {}
    if not isinstance(valores, dict):
        return 400, {"erro": "Requisição inválida."}
    valores = {str(k): str(v) for k, v in valores.items() if k in {f.chave for f in consulta.campos}}
    try:
        if consulta.altera_dados and dados.get("confirmado") is not True:
            return 409, {"precisaConfirmar": True, "descricao": mod_consultas.descrever_alteracao(consulta, valores)}
        resultado = mod_consultas.executar(consulta, valores)
    except ValueError as erro:
        return 400, {"erro": str(erro)}
    saida = asdict(resultado)
    saida["resumo"] = [list(par) for par in resultado.resumo]
    saida["arquivoAberto"] = bool(resultado.arquivo) and abrir_arquivo(resultado.arquivo)
    return 200, saida


# ---------- Servidor ----------

class Ponte(BaseHTTPRequestHandler):
    server_version = "N1Toolbox/" + VERSAO_API

    def log_message(self, formato, *args):  # silencioso: nada (nem tokens) vai para log
        pass

    def _cors(self):
        origem = self.headers.get("Origin")
        if origem and (origem_permitida(origem, self.server.server_port) or origem == ORIGEM_EXTENSAO):
            self.send_header("Access-Control-Allow-Origin", origem)
            self.send_header("Vary", "Origin")

    def _json(self, codigo, dados):
        corpo = json.dumps(dados, ensure_ascii=False, default=str).encode("utf-8")
        self.send_response(codigo)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(corpo)))
        self.send_header("Cache-Control", "no-store")
        self._cors()
        self.end_headers()
        self.wfile.write(corpo)

    def _bloqueada(self):
        if not host_permitido(self.headers.get("Host"), self.server.server_port):
            self._json(403, {"erro": "Endereço não autorizado."})
            return True
        self.server.ultimo_contato = time.monotonic()
        origem = self.headers.get("Origin") or ""
        caminho = urlparse(self.path).path
        # O Chrome NÃO manda Origin nos GET da extensão (ela tem permissão para 127.0.0.1): sem esta regra, a espera
        # pelos pedidos (/api/extensao/proximo) era recusada e a extensão nunca recebia as buscas do app.
        # Página da web sempre manda Origin e não consegue mandar o cabeçalho X-N1-Extensao sem passar pelo pré-voo.
        if not origem and self.headers.get("X-N1-Extensao") and (self.command, caminho) in ROTAS_DA_EXTENSAO:
            origem = ORIGEM_EXTENSAO
        if origem.startswith("chrome-extension://"):
            # Só a extensão do N1 Toolbox (ID fixo) e só as rotas dela. OPTIONS libera o pré-voo dessas rotas.
            # (a página invisível da extensão passa pelo CORS: o pré-voo vale para GET e POST das rotas dela)
            permitida = any((m, caminho) in ROTAS_DA_EXTENSAO for m in ("GET", "POST")) if self.command == "OPTIONS" \
                else (self.command, caminho) in ROTAS_DA_EXTENSAO
            if origem == ORIGEM_EXTENSAO and permitida:
                if caminho != "/api/status":
                    self.server.canal.contato(self.headers.get("X-N1-Extensao", ""))
                return False
            self._json(403, {"erro": "Origem não autorizada."})
            return True
        if caminho.startswith("/api/extensao/") and (self.command, caminho) in ROTAS_DA_EXTENSAO:
            self._json(403, {"erro": "Rota exclusiva da extensão."})
            return True
        if not origem_permitida(self.headers.get("Origin"), self.server.server_port):
            self._json(403, {"erro": "Origem não autorizada."})
            return True
        return False

    def _ler_json(self, maximo=TAMANHO_MAXIMO_CORPO):
        if "application/json" not in (self.headers.get("Content-Type") or ""):
            raise ValueError("Envie JSON.")
        tamanho = int(self.headers.get("Content-Length") or 0)
        if tamanho <= 0 or tamanho > maximo:
            raise ValueError("Requisição inválida.")
        return json.loads(self.rfile.read(tamanho).decode("utf-8"))

    def do_OPTIONS(self):
        if self._bloqueada():
            return
        self.send_response(204)
        self._cors()
        self.send_header("Access-Control-Allow-Methods", "GET, POST")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, X-N1-Extensao")
        self.send_header("Access-Control-Max-Age", "600")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.end_headers()

    def do_GET(self):
        if self._bloqueada():
            return
        caminho = urlparse(self.path).path
        if caminho == "/api/status":
            instalada = ""
            try:
                with open(os.path.join(RAIZ, ".versao"), encoding="utf-8") as f:
                    instalada = f.read().strip()[:7]
            except OSError:
                pass
            return self._json(200, {"app": "synchub", "versao": __version__, "api": VERSAO_API, "maxPedidos": MAX_PEDIDOS,
                                    "versaoInstalada": instalada, "extensao": versao_extensao(),
                                    "versaoApp": versao_app()})
        if caminho == "/api/rotas":
            try:
                return self._json(200, {"rotas": carregar_rotas(), "campos": CAMPOS_ID})
            except Exception as erro:
                return self._json(500, {"erro": f"Não foi possível ler o rotas.json: {erro}"})
        if caminho == "/api/consultas":
            return self._json(200, catalogo_consultas())
        if caminho == "/api/app/atualizacao":
            from . import atualizar_app
            try:
                return self._json(200, atualizar_app.verificar())
            except Exception as erro:
                return self._json(502, {"erro": f"Não foi possível consultar o GitHub: {atualizar_app.motivo(erro)}"})
        if caminho == "/api/preferencias":
            return self._json(200, {"prefs": ler_preferencias()})
        canal = self.server.canal
        consulta = parse_qs(urlparse(self.path).query)
        if caminho == "/api/extensao/status":
            return self._json(200, canal.status())
        if caminho == "/api/sf/base":
            return self._json(200, ler_base_casos())
        if caminho == "/api/sf/emails":
            return self._json(200, ler_emails_casos())
        if caminho == "/api/investigacoes":
            return self._json(200, {"investigacoes": investigacoes.ler()})
        if caminho == "/api/motor/conhecimento":
            return self._json(200, {"entradas": motor_conhecimento.ler()})
        if caminho == "/api/kb/artigos":
            return self._json(200, {"existe": base_conhecimento.existe(), "artigos": base_conhecimento.ler()})
        if caminho == "/api/saude":
            return self._json(200, saude.verificar(self.server, ler_base_casos, versao_app(), forcar=(consulta.get("forcar") or [""])[0] == "1"))
        if caminho == "/api/status-plugg":
            return self._json(200, self.server.status_plugg.obter(forcar=(consulta.get("forcar") or [""])[0] == "1"))
        if caminho == "/api/status-plugg/incidente":
            try:
                numero = int((consulta.get("id") or [""])[0])
                return self._json(200, self.server.status_plugg.incidente(numero))
            except ValueError:
                return self._json(400, {"erro": "Incidente inválido."})
            except Exception:
                return self._json(502, {"erro": "Não foi possível abrir o incidente na página de status agora."})
        if caminho == "/api/elastic/config":
            return self._json(200, elastic.config_publica())
        if caminho == "/api/jira/status":
            return self._json(200, {"token": jira_direto.tem_token()})
        if caminho == "/api/caso":
            return self._json(200, {"caso": canal.caso, "seq": canal.caso_seq})
        if caminho == "/api/eventos":
            try:
                desde = int((consulta.get("desde") or ["0"])[0])
            except ValueError:
                desde = 0
            return self._json(200, canal.eventos_desde(desde))
        if caminho == "/api/extensao/proximo":
            pedido = canal.proximo_pedido()
            return self._json(200, {"pedido": pedido})
        if caminho.startswith("/kb-img/"):
            return self._imagem_kb(caminho[len("/kb-img/"):])
        if caminho in ("/", "/index.html"):
            if not os.path.exists(PAGINA_N1):
                return self._json(404, {"erro": "Arquivo n1toolbox/index.html não encontrado."})
            with open(PAGINA_N1, "rb") as f:
                corpo = f.read()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(corpo)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.wfile.write(corpo)
            return
        self._json(404, {"erro": "Rota não encontrada."})

    def do_POST(self):
        if self._bloqueada():
            return
        caminho = urlparse(self.path).path
        if caminho not in ("/api/integrar", "/api/consultar", "/api/extensao/pedir", "/api/extensao/instalar", "/api/janela/abrir",
                           "/api/app/atualizar", "/api/jira/token", "/api/sf/base", "/api/sf/emails", "/api/kb/imagem",
                           "/api/investigacoes", "/api/relatorio/exportar", "/api/kb/artigos", "/api/motor/conhecimento",
                           "/api/elastic/config", "/api/elastic/buscar", "/api/preferencias") \
                and ("POST", caminho) not in ROTAS_DA_EXTENSAO:
            return self._json(404, {"erro": "Rota não encontrada."})
        try:
            dados = self._ler_json({"/api/extensao/caso": TAMANHO_MAXIMO_CASO, "/api/extensao/resposta": TAMANHO_MAXIMO_RESPOSTA,
                                    "/api/sf/base": TAMANHO_MAXIMO_BASE, "/api/sf/emails": TAMANHO_MAXIMO_EMAILS, "/api/kb/imagem": TAMANHO_MAXIMO_IMAGEM, "/api/investigacoes": TAMANHO_MAXIMO_INVESTIGACAO, "/api/motor/conhecimento": TAMANHO_MAXIMO_INVESTIGACAO,
                                    "/api/relatorio/exportar": TAMANHO_MAXIMO_INVESTIGACAO,
                                    "/api/kb/artigos": TAMANHO_MAXIMO_KB}.get(caminho, TAMANHO_MAXIMO_CORPO))
        except ValueError as erro:
            return self._json(400, {"erro": str(erro)})
        if not isinstance(dados, dict):  # todas as rotas recebem um objeto; lista ou texto derrubava a conexão
            return self._json(400, {"erro": "Requisição inválida."})
        if caminho == "/api/app/atualizar":
            from . import atualizar_app
            try:
                iniciou = atualizar_app.atualizar_agora()
            except Exception:
                return self._json(502, {"erro": "Não foi possível baixar a nova versão. Confira a internet e tente de novo."})
            if not iniciou:
                return self._json(409, {"erro": "Nenhuma versão nova para instalar."})
            return self._json(200, {"ok": True})
        if caminho == "/api/preferencias":
            return self._json(*salvar_preferencias(dados))
        if caminho == "/api/jira/token":
            return self._json(*jira_token(dados))
        if caminho in ("/api/elastic/config", "/api/elastic/buscar"):
            return self._json(*elastic_post(caminho, dados))
        if caminho == "/api/sf/base":
            return self._json(*salvar_base_casos(dados))
        if caminho == "/api/sf/emails":
            return self._json(*salvar_emails_casos(dados))
        if caminho == "/api/investigacoes":
            return self._json(*salvar_investigacao(dados))
        if caminho == "/api/motor/conhecimento":
            return self._json(*motor_conhecimento.atender(dados))
        if caminho == "/api/relatorio/exportar":
            return self._json(*exportar_relatorio(dados))
        if caminho == "/api/kb/artigos":
            return self._json(*salvar_base_conhecimento(dados))
        if caminho == "/api/kb/imagem":
            return self._json(*salvar_imagem_kb(dados))
        if caminho.startswith("/api/extensao/") or caminho == "/api/janela/abrir":
            return self._json(*self._canal_post(caminho, dados))
        if caminho == "/api/consultar":
            return self._json(*executar_consulta(dados))
        try:
            url, timeout = validar_integracao(dados, carregar_rotas())
        except ValueError as erro:
            return self._json(400, {"erro": str(erro)})
        except Exception as erro:
            return self._json(500, {"erro": f"Falha ao preparar a integração: {erro}"})
        codigo, ok, mensagem = chamar_rota(url, timeout)
        self._json(200, {"codigo": codigo, "ok": ok, "mensagem": mensagem, "url": url})

    def _imagem_kb(self, nome):
        caminho = arquivo_imagem_kb(nome)
        if not caminho or not os.path.exists(caminho):
            return self._json(404, {"erro": "Imagem não encontrada."})
        with open(caminho, "rb") as f:
            corpo = f.read()
        self.send_response(200)
        self.send_header("Content-Type", TIPOS_IMAGEM[nome.rsplit(".", 1)[1]])
        self.send_header("Content-Length", str(len(corpo)))
        self.send_header("Cache-Control", "max-age=31536000, immutable")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(corpo)

    def _canal_post(self, caminho, dados):
        canal = self.server.canal
        if not isinstance(dados, dict):
            return 400, {"erro": "Requisição inválida."}
        try:
            if caminho == "/api/extensao/instalar":
                return 200, preparar_instalacao_extensao()
            if caminho == "/api/extensao/pedir":
                acao, payload = dados.get("acao"), dados.get("payload")
                if acao in ("jiraSearch", "jiraIssue") and jira_direto.tem_token():
                    resposta = jira_direto.atender(acao, payload if isinstance(payload, dict) else {})
                    canal._resultado(acao, resposta.get("ok"), resposta.get("erro", ""))
                    return 200, resposta
                return 200, canal.pedir(acao, payload)
            if caminho == "/api/extensao/resposta":
                canal.responder(dados)
                return 200, {"ok": True}
            if caminho == "/api/extensao/caso":
                canal.receber_caso(dados.get("caso"), str(dados.get("rota", "analysis")))
                return 200, {"ok": True}
            canal.abrir(str(dados.get("rota", "")))  # /api/extensao/abrir e /api/janela/abrir
            return 200, {"ok": True}
        except ValueError as erro:
            return 400, {"erro": str(erro)}


def arquivo_base_casos():
    """Base de casos do Salesforce: fica só neste computador (perfil do usuário), nunca no repositório."""
    base = os.environ.get("LOCALAPPDATA") or os.path.join(os.path.expanduser("~"), ".local", "share")
    pasta = os.path.join(base, "N1Toolbox")
    os.makedirs(pasta, exist_ok=True)
    return os.path.join(pasta, "casos-salesforce.json")


TIPOS_IMAGEM = {"png": "image/png", "jpg": "image/jpeg", "gif": "image/gif", "webp": "image/webp"}


def arquivo_imagem_kb(nome):
    """Imagens dos documentos importados na Base de Conhecimento: só neste computador, nunca no repositório."""
    if not re.fullmatch(r"[0-9a-f]{24}\.(png|jpg|gif|webp)", nome or ""):
        return None
    base = os.environ.get("LOCALAPPDATA") or os.path.join(os.path.expanduser("~"), ".local", "share")
    pasta = os.path.join(base, "N1Toolbox", "kb-imagens")
    os.makedirs(pasta, exist_ok=True)
    return os.path.join(pasta, nome)


def salvar_imagem_kb(dados):
    import base64
    import hashlib
    tipo = str(dados.get("tipo") or "")
    ext = {"image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp"}.get(tipo)
    if not ext:
        return 400, {"erro": "Tipo de imagem não aceito."}
    try:
        conteudo = base64.b64decode(str(dados.get("dados") or ""), validate=True)
    except ValueError:
        return 400, {"erro": "Imagem inválida."}
    assinaturas = {"png": b"\x89PNG", "jpg": b"\xff\xd8", "gif": b"GIF8", "webp": b"RIFF"}
    if not conteudo.startswith(assinaturas[ext]):
        return 400, {"erro": "Imagem inválida."}
    nome = f"{hashlib.sha256(conteudo).hexdigest()[:24]}.{ext}"
    caminho = arquivo_imagem_kb(nome)
    if not os.path.exists(caminho):
        with open(caminho, "wb") as f:
            f.write(conteudo)
    return 200, {"nome": nome}


def salvar_investigacao(dados):
    """Investigações: {"acao": "salvar", "investigacao": {...}} ou {"acao": "apagar", "id": "..."}."""
    try:
        if dados.get("acao") == "apagar":
            return 200, {"ok": investigacoes.apagar(str(dados.get("id") or ""))}
        return 200, {"investigacao": investigacoes.salvar(dados.get("investigacao"))}
    except ValueError as erro:
        return 400, {"erro": str(erro)}
    except OSError:
        return 500, {"erro": "Não foi possível gravar no computador."}


def salvar_base_conhecimento(dados):
    """{"acao": "substituir" | "migrar", "artigos": [...]}. "migrar" só grava se o motor ainda não tem base."""
    try:
        gravados = base_conhecimento.substituir(dados.get("artigos"), so_se_vazio=dados.get("acao") == "migrar")
        return 200, {"gravados": gravados}
    except FileExistsError:
        return 409, {"erro": "A base do motor já existe; a migração não sobrescreve."}
    except ValueError as erro:
        return 400, {"erro": str(erro)}
    except OSError:
        return 500, {"erro": "Não foi possível gravar a Base de Conhecimento no computador."}


def exportar_relatorio(dados):
    try:
        caminho = investigacoes.exportar(dados.get("nome"), dados.get("conteudo"), dados.get("extensao") or "md")
    except ValueError as erro:
        return 400, {"erro": str(erro)}
    except OSError:
        return 500, {"erro": "Não foi possível gravar o arquivo em Downloads."}
    abriu = False
    if sys.platform.startswith("win"):
        try:
            subprocess.Popen(["explorer", "/select,", caminho], close_fds=True)  # mostra o arquivo na pasta
            abriu = True
        except OSError:
            pass
    return 200, {"caminho": caminho, "abriuPasta": abriu}


# Preferências da tela guardadas pelo motor: o localStorage do WebView2 pode se perder quando a janela fecha
# antes de gravar no disco. Só estas chaves, cada uma com o valor cru do localStorage (texto JSON curto).
CHAVES_PREFERENCIAS = ("n1toolbox:experiencia.modo", "n1toolbox:launcher.aoAbrir", "n1toolbox:nav.favoritos",
                       "n1toolbox:theme.mode", "n1toolbox:theme.accent", "n1toolbox:ultima.rota")
TAMANHO_MAXIMO_PREFERENCIA = 2_000


def arquivo_preferencias():
    return os.path.join(os.path.dirname(arquivo_base_casos()), "preferencias.json")


def ler_preferencias():
    try:
        with open(arquivo_preferencias(), encoding="utf-8") as f:
            dados = json.load(f)
    except (OSError, ValueError):
        return {}
    if not isinstance(dados, dict):
        return {}
    return {k: v for k, v in dados.items() if k in CHAVES_PREFERENCIAS and isinstance(v, str) and len(v) <= TAMANHO_MAXIMO_PREFERENCIA}


def salvar_preferencias(dados):
    """{"prefs": {chave: valor}} junta ao que já existe; valor None apaga a chave."""
    novas = dados.get("prefs")
    if not isinstance(novas, dict) or not novas:
        return 400, {"erro": "Preferências inválidas."}
    for k, v in novas.items():
        if k not in CHAVES_PREFERENCIAS or not (v is None or (isinstance(v, str) and len(v) <= TAMANHO_MAXIMO_PREFERENCIA)):
            return 400, {"erro": "Preferência não reconhecida."}
    prefs = ler_preferencias()
    for k, v in novas.items():
        if v is None:
            prefs.pop(k, None)
        else:
            prefs[k] = v
    try:
        caminho = arquivo_preferencias()
        temporario = caminho + ".tmp"
        with open(temporario, "w", encoding="utf-8") as f:
            json.dump(prefs, f, ensure_ascii=False)
        os.replace(temporario, caminho)
    except OSError:
        return 500, {"erro": "Não foi possível gravar as preferências no computador."}
    return 200, {"ok": True}


def arquivo_emails_casos():
    """Troca de e-mails dos casos da base (já resumida pela janela): fica só neste computador."""
    return os.path.join(os.path.dirname(arquivo_base_casos()), "emails-casos.json")


def ler_emails_casos():
    try:
        with open(arquivo_emails_casos(), encoding="utf-8") as f:
            dados = json.load(f)
        if isinstance(dados, dict) and isinstance(dados.get("conversas"), dict):
            return dados
    except (OSError, ValueError):
        pass
    return {"conversas": {}, "atualizadoEm": None}


def salvar_emails_casos(dados):
    """{"conversas": {chave: {...}}} junta ao que já existe (lote a lote); {"acao": "limpar"} apaga tudo."""
    if dados.get("acao") == "limpar":
        conversas = {}
    else:
        novas = dados.get("conversas")
        if not isinstance(novas, dict) or not all(isinstance(k, str) and 0 < len(k) <= 40 and isinstance(v, dict)
                                                  for k, v in novas.items()):
            return 400, {"erro": "Conversas inválidas."}
        conversas = ler_emails_casos()["conversas"]
        conversas.update(novas)
        if len(conversas) > MAXIMO_CONVERSAS:
            ordem = sorted(conversas, key=lambda k: str(conversas[k].get("coletadoEm") or ""))
            for chave in ordem[:len(conversas) - MAXIMO_CONVERSAS]:
                del conversas[chave]
    conteudo = {"conversas": conversas, "atualizadoEm": time.strftime("%Y-%m-%dT%H:%M:%S")}
    try:
        caminho = arquivo_emails_casos()
        temporario = caminho + ".tmp"
        with open(temporario, "w", encoding="utf-8") as f:
            json.dump(conteudo, f, ensure_ascii=False)
        os.replace(temporario, caminho)
    except OSError:
        return 500, {"erro": "Não foi possível gravar os e-mails dos casos no computador."}
    return 200, {"ok": True, "total": len(conversas)}


def ler_base_casos():
    try:
        with open(arquivo_base_casos(), encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {"casos": [], "atualizadoEm": None}


def salvar_base_casos(dados):
    casos = dados.get("casos")
    if not isinstance(casos, list) or not all(isinstance(c, dict) for c in casos):
        return 400, {"erro": "Base de casos inválida."}
    conteudo = {"casos": casos, "atualizadoEm": str(dados.get("atualizadoEm") or "")[:40],
                "relatorio": str(dados.get("relatorio") or "")[:20], "colunas": [str(c)[:80] for c in dados.get("colunas") or []][:60]}
    try:
        caminho = arquivo_base_casos()
        temporario = caminho + ".tmp"
        with open(temporario, "w", encoding="utf-8") as f:
            json.dump(conteudo, f, ensure_ascii=False)
        os.replace(temporario, caminho)
    except OSError:
        return 500, {"erro": "Não foi possível gravar a base de casos no computador."}
    return 200, {"ok": True, "total": len(casos)}


def jira_token(dados):
    """Configurações > Jira: salva (depois de testar no Jira), testa ou apaga o token pessoal. Nunca devolve o token."""
    acao = dados.get("acao")
    try:
        if acao == "apagar":
            jira_direto.apagar_token()
            return 200, {"token": False}
        if acao == "testar":
            return 200, {"token": True, **jira_direto.testar()}
        token = str(dados.get("token") or "").strip()
        usuario = jira_direto.testar(token)  # só guarda se o Jira aceitar
        jira_direto.salvar_token(token)
        return 200, {"token": True, **usuario}
    except (RuntimeError, ValueError, OSError) as erro:
        return 400, {"erro": str(erro)}


def elastic_post(caminho, dados):
    """Busca no Elastic: conexão (salvar/testar/apagar) e busca somente leitura. Nunca devolve a credencial."""
    try:
        if caminho == "/api/elastic/config":
            return 200, elastic.configurar(dados)
        return 200, elastic.buscar(dados)
    except ValueError as erro:
        return 400, {"erro": str(erro)}
    except (RuntimeError, OSError) as erro:
        return 502, {"erro": str(erro)}


def apagar_restos_da_ia():
    """A v2026.12.70 deixava salvar uma chave da API do Claude; a opção saiu, então a chave não fica no disco."""
    pasta = os.path.dirname(jira_direto._arquivo())
    for nome in ("ia-chave.bin", "ia.json"):
        try:
            os.remove(os.path.join(pasta, nome))
        except OSError:
            pass


def criar_servidor(porta=PORTA):
    apagar_restos_da_ia()
    servidor = ThreadingHTTPServer((HOST, porta), Ponte)
    servidor.daemon_threads = True
    servidor.ultimo_contato = time.monotonic()
    servidor.canal = CanalExtensao()
    servidor.status_plugg = StatusPlugg()
    servidor.canal.versao_esperada = versao_extensao()
    return servidor


# ---------- Extensão do navegador ----------

PASTA_EXTENSAO = os.path.join(RAIZ, "extensao")


def versao_app():
    """Número da versão do aplicativo instalado (gerado no build); "dev" fora do .exe."""
    try:
        from ._versao_app import VERSAO_APP
        return VERSAO_APP
    except ImportError:
        return "dev"


def versao_extensao():
    """Versão da extensão que veio com o app (a extensão se recarrega sozinha quando esta for mais nova)."""
    try:
        with open(os.path.join(PASTA_EXTENSAO, "manifest.json"), encoding="utf-8") as f:
            return str(json.load(f).get("version", ""))
    except (OSError, ValueError):
        return ""


def navegador_instalado():
    """Chrome primeiro (onde a equipe usa a extensão), senão Edge. Devolve (exe, página de extensões)."""
    for base in (os.environ.get("ProgramFiles"), os.environ.get("ProgramFiles(x86)"), os.environ.get("LOCALAPPDATA")):
        if base:
            chrome = os.path.join(base, "Google", "Chrome", "Application", "chrome.exe")
            if os.path.exists(chrome):
                return chrome, "chrome://extensions/"
    for base in (os.environ.get("ProgramFiles(x86)"), os.environ.get("ProgramFiles")):
        if base:
            edge = os.path.join(base, "Microsoft", "Edge", "Application", "msedge.exe")
            if os.path.exists(edge):
                return edge, "edge://extensions/"
    return None, ""


def preparar_instalacao_extensao():
    """Botão "Instalar extensão": abre a página de extensões do navegador e a pasta da extensão no Explorer.

    O Chrome não deixa um programa instalar extensão sozinho (só a Chrome Web Store ou política da empresa),
    então o analista ainda clica em "Carregar sem compactação" e escolhe a pasta, que já fica aberta.
    """
    exe, pagina = navegador_instalado()
    abriu_navegador = abriu_pasta = False
    if sys.platform.startswith("win"):
        if exe:
            try:
                subprocess.Popen([exe, pagina], close_fds=True)
                abriu_navegador = True
            except OSError:
                pass
        try:
            os.startfile(PASTA_EXTENSAO)  # noqa: S606 — pasta do próprio app
            abriu_pasta = True
        except OSError:
            pass
    return {"pasta": PASTA_EXTENSAO, "pagina": pagina or "chrome://extensions/", "abriuNavegador": abriu_navegador,
            "abriuPasta": abriu_pasta, "versao": versao_extensao()}


# ---------- Janela de aplicativo ----------

def navegador_modo_app():
    """Edge (sempre presente no Windows 10/11) ou Chrome, para abrir o N1 Toolbox como janela de aplicativo."""
    candidatos = []
    for base in (os.environ.get("ProgramFiles(x86)"), os.environ.get("ProgramFiles"), os.environ.get("LOCALAPPDATA")):
        if base:
            candidatos += [os.path.join(base, "Microsoft", "Edge", "Application", "msedge.exe"),
                           os.path.join(base, "Google", "Chrome", "Application", "chrome.exe")]
    candidatos += [shutil.which(n) for n in ("msedge", "chrome", "google-chrome", "chromium")]
    return next((c for c in candidatos if c and os.path.exists(c)), None)


def abrir_janela(url):
    exe = navegador_modo_app()
    if exe:
        try:
            subprocess.Popen([exe, f"--app={url}", "--window-size=1320,880"], close_fds=True)
            return
        except OSError:
            pass
    webbrowser.open(url)


def vigiar_inatividade(servidor):
    """Encerra o motor quando a janela fica fechada por INATIVIDADE_MAXIMA segundos (a janela avisa a cada 30 s)."""
    while True:
        time.sleep(15)
        if time.monotonic() - servidor.ultimo_contato > INATIVIDADE_MAXIMA:
            servidor.shutdown()
            return


def main():
    com_janela = "--sem-janela" not in sys.argv
    endereco = f"http://{HOST}:{PORTA}/"
    try:
        servidor = criar_servidor()
    except OSError:
        # O motor já está rodando (ex.: segundo clique no atalho): só abre outra janela.
        if com_janela:
            abrir_janela(endereco)
        return
    if com_janela:
        threading.Timer(0.4, lambda: abrir_janela(endereco)).start()
        threading.Thread(target=vigiar_inatividade, args=(servidor,), daemon=True).start()
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        servidor.server_close()


if __name__ == "__main__":
    main()
