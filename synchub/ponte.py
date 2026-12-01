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
import shutil
import subprocess
import sys
import threading
import time
import webbrowser
from dataclasses import asdict
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

from . import __version__
from .caminhos import RAIZ
from .core import consultas as mod_consultas
from .core.integracao import TIMEOUT_PEDIDO, TIMEOUT_SELLER, chamar_rota
from .core.pedidos import MAX_PEDIDOS
from .core.rotas import CAMPOS_ID, MODO_PEDIDO, MODO_TODOS, carregar_rotas, ids_da_rota, montar_url

HOST = "127.0.0.1"
PORTA = int(os.environ.get("N1_PONTE_PORTA", "47615"))
VERSAO_API = "2"
PAGINA_N1 = os.path.join(RAIZ, "n1toolbox", "index.html")
TAMANHO_MAXIMO_CORPO = 20_000
INATIVIDADE_MAXIMA = 300  # segundos sem contato da janela antes de encerrar o motor


# ---------- Regras ----------

def origem_permitida(origem):
    """Aceita a própria ponte, localhost e o arquivo HTML aberto direto do disco (origem "null")."""
    if origem is None or origem == "null":
        return True
    partes = urlparse(origem)
    return partes.scheme == "http" and partes.hostname in ("127.0.0.1", "localhost")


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
        if origem and origem_permitida(origem):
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
        self.server.ultimo_contato = time.monotonic()
        origem = self.headers.get("Origin") or ""
        # A extensão do N1 Toolbox só consulta o status do motor; nada além disso é liberado para extensões.
        if origem.startswith("chrome-extension://") and self.command == "GET" and urlparse(self.path).path == "/api/status":
            return False
        if not origem_permitida(self.headers.get("Origin")):
            self._json(403, {"erro": "Origem não autorizada."})
            return True
        return False

    def _ler_json(self):
        if "application/json" not in (self.headers.get("Content-Type") or ""):
            raise ValueError("Envie JSON.")
        tamanho = int(self.headers.get("Content-Length") or 0)
        if tamanho <= 0 or tamanho > TAMANHO_MAXIMO_CORPO:
            raise ValueError("Requisição inválida.")
        return json.loads(self.rfile.read(tamanho).decode("utf-8"))

    def do_OPTIONS(self):
        if self._bloqueada():
            return
        self.send_response(204)
        self._cors()
        self.send_header("Access-Control-Allow-Methods", "GET, POST")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Max-Age", "600")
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
                                    "versaoInstalada": instalada})
        if caminho == "/api/rotas":
            try:
                return self._json(200, {"rotas": carregar_rotas(), "campos": CAMPOS_ID})
            except Exception as erro:
                return self._json(500, {"erro": f"Não foi possível ler o rotas.json: {erro}"})
        if caminho == "/api/consultas":
            return self._json(200, catalogo_consultas())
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
        if caminho not in ("/api/integrar", "/api/consultar"):
            return self._json(404, {"erro": "Rota não encontrada."})
        try:
            dados = self._ler_json()
        except ValueError as erro:
            return self._json(400, {"erro": str(erro)})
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


def criar_servidor(porta=PORTA):
    servidor = ThreadingHTTPServer((HOST, porta), Ponte)
    servidor.daemon_threads = True
    servidor.ultimo_contato = time.monotonic()
    return servidor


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
