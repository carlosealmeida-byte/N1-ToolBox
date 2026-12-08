"""Canal entre a extensão do navegador e o aplicativo N1 Toolbox, passando pelo motor local.

O aplicativo roda numa janela própria (fora do navegador), então a extensão não consegue mais conversar
com a página. Tudo passa pelo motor em 127.0.0.1:
- A extensão manda o chamado aberto no Salesforce (só quando o analista clica) e pede para abrir uma tela.
- A janela pede buscas no Jira; o motor guarda o pedido, a extensão busca (com a sessão do navegador)
  e devolve o resultado. A extensão não abre abas nem janelas.

Nada é gravado em disco: o chamado fica só na memória enquanto o aplicativo estiver aberto.
"""

import itertools
import threading
import time

ACOES_PARA_EXTENSAO = {"jiraSearch", "jiraIssue", "sfBuscar", "diagnostico", "sfRelatorio", "sfCaso", "sfIdCaso", "sfInserirEmail", "sfEmailsCasos"}
# A busca no Salesforce abre a pesquisa e alguns casos numa janela minimizada: demora mais que o Jira.
# jiraSearch: as duas buscas do Jira vão uma depois da outra (por causa do limite do Jira).
TEMPO_POR_ACAO = {"jiraSearch": 40, "sfBuscar": 100, "diagnostico": 8, "sfRelatorio": 90, "sfCaso": 90, "sfIdCaso": 50, "sfInserirEmail": 20, "sfEmailsCasos": 100}
ROTAS_PERMITIDAS = {"", "analysis", "n2", "orders", "queries", "tools", "tools/orders", "knowledge", "settings"}
EXTENSAO_ATIVA_POR = 75  # segundos desde o último contato para considerar a extensão conectada
ESPERA_EXTENSAO = 25  # segundos de espera longa (pedido da extensão e eventos da janela)
TEMPO_RESPOSTA = 25  # segundos que a janela espera pela resposta da extensão


class CanalExtensao:
    def __init__(self):
        self._trava = threading.Condition()
        self._seq = itertools.count(1)
        self.caso = None
        self.caso_seq = 0
        self._eventos = []  # [(seq, evento)] para a janela
        self._pendentes = []  # pedidos que a extensão ainda não pegou
        self._respostas = {}  # id -> resposta
        self.ultimo_contato = 0.0
        self.versao = ""
        self.ao_abrir = None
        self.versao_esperada = ""  # versão da extensão que veio com o app
        self._entregues = {}  # id -> quando a extensão pegou o pedido
        self.ultimo_proximo = 0.0
        self.historico = []  # últimas ações (sem conteúdo) para o diagnóstico
        self.ultimos = {}  # acao -> {"ok", "em" (epoch), "erro"}: última vez que cada busca deu certo ou falhou (Saúde)

    # ----- estado da extensão -----
    def contato(self, versao=""):
        with self._trava:
            self.ultimo_contato = time.monotonic()
            if versao:
                self.versao = str(versao)[:20]

    def status(self):
        agora = time.monotonic()
        conectada = self.ultimo_contato and agora - self.ultimo_contato < EXTENSAO_ATIVA_POR
        return {"conectada": bool(conectada), "versao": self.versao if conectada else "",
                "esperada": self.versao_esperada, "desatualizada": bool(conectada) and self.desatualizada(),
                "ultimaEsperaHa": round(agora - self.ultimo_proximo) if self.ultimo_proximo else None,
                "historico": list(self.historico)}

    def desatualizada(self):
        def num(v):
            try:
                return tuple(int(p) for p in str(v).split("."))
            except ValueError:
                return ()
        atual, nova = num(self.versao), num(self.versao_esperada)
        return bool(atual) and bool(nova) and atual < nova

    def _resultado(self, acao, ok, erro=""):
        atual = self.ultimos.get(acao, {})
        atual = {**atual, "em": time.time(), "ok": bool(ok)}
        if ok:
            atual["sucessoEm"] = atual["em"]
        else:
            atual["erro"], atual["erroEm"] = str(erro)[:300], atual["em"]
        self.ultimos[acao] = atual

    def _registrar(self, texto):
        self.historico.append(f"{time.strftime('%H:%M:%S')} {texto}")
        self.historico = self.historico[-30:]

    # ----- chamado e telas -----
    def receber_caso(self, caso, rota):
        if not isinstance(caso, dict):
            raise ValueError("Chamado inválido.")
        if rota not in ROTAS_PERMITIDAS:
            raise ValueError("Tela inválida.")
        with self._trava:
            self.caso = caso
            self.caso_seq = next(self._seq)
        self.abrir(rota, caso_seq=self.caso_seq)

    def abrir(self, rota, caso_seq=None):
        if rota not in ROTAS_PERMITIDAS:
            raise ValueError("Tela inválida.")
        with self._trava:
            seq = next(self._seq)
            self._eventos.append((seq, {"seq": seq, "tipo": "abrir", "rota": rota, "caso": caso_seq}))
            self._eventos = self._eventos[-20:]
            self._trava.notify_all()
        if self.ao_abrir:
            # Nunca na thread da requisição: se a janela demorar, a extensão e o app não ficam esperando.
            threading.Thread(target=self._chamar_ao_abrir, daemon=True).start()

    def _chamar_ao_abrir(self):
        try:
            self.ao_abrir()
        except Exception:  # a janela pode estar fechando
            pass

    def eventos_desde(self, desde, espera=ESPERA_EXTENSAO):
        """Espera eventos depois de `desde`. desde < 0: só informa o último número, sem esperar."""
        if desde < 0:
            with self._trava:
                return {"eventos": [], "ultimo": self._eventos[-1][0] if self._eventos else 0}
        fim = time.monotonic() + espera
        with self._trava:
            while True:
                novos = [e for s, e in self._eventos if s > desde]
                restante = fim - time.monotonic()
                if novos or restante <= 0:
                    return {"eventos": novos, "ultimo": self._eventos[-1][0] if self._eventos else 0}
                self._trava.wait(restante)

    # ----- pedidos da janela para a extensão (Jira e casos parecidos no Salesforce) -----
    def pedir(self, acao, payload, espera=None):
        if acao not in ACOES_PARA_EXTENSAO:
            return {"ok": False, "erro": "Ação não permitida."}
        if espera is None:
            espera = TEMPO_POR_ACAO.get(acao, TEMPO_RESPOSTA)
        if not self.status()["conectada"]:
            return {"ok": False, "erro": "A extensão do N1 Toolbox não está conectada. Confira se ela está instalada "
                                         "e se o navegador está aberto (Configurações > Extensão)."}
        if self.desatualizada():
            return {"ok": False, "erro": f"A extensão do navegador está desatualizada ({self.versao}; o app traz a "
                                         f"{self.versao_esperada}). Em Configurações > Extensão clique em Instalar extensão "
                                         "e, na página de extensões, clique em Recarregar (↻) no N1 Toolbox."}
        inicio = time.monotonic()
        fim = inicio + espera
        with self._trava:
            pid = f"p{next(self._seq)}"
            self._pendentes.append({"id": pid, "acao": acao, "payload": payload if isinstance(payload, dict) else {}})
            self._trava.notify_all()
            while pid not in self._respostas:
                restante = fim - time.monotonic()
                if restante <= 0:
                    self._pendentes = [p for p in self._pendentes if p["id"] != pid]
                    pegou = self._entregues.pop(pid, None)
                    if pegou is None:
                        self._registrar(f"{acao}: a extensão não pegou o pedido em {espera}s (versão {self.versao or '?'})")
                        erro = ("A extensão não pegou o pedido. Recarregue a extensão N1 Toolbox na página de extensões "
                                "do navegador (↻) e tente de novo.")
                    else:
                        self._registrar(f"{acao}: a extensão pegou após {round(pegou - inicio)}s e não terminou em {espera}s")
                        erro = ("A extensão começou a busca mas não terminou a tempo. Confira se o Jira/Salesforce "
                                "abrem normalmente neste navegador.")
                    self._resultado(acao, False, erro)
                    return {"ok": False, "erro": erro}
                self._trava.wait(restante)
            self._entregues.pop(pid, None)
            resposta = self._respostas.pop(pid)
            self._resultado(acao, resposta.get("ok"), resposta.get("erro", ""))
            self._registrar(f"{acao}: {'ok' if resposta.get('ok') else 'erro: ' + resposta.get('erro', '')[:120]} "
                            f"em {round(time.monotonic() - inicio)}s")
            return resposta

    def proximo_pedido(self, espera=ESPERA_EXTENSAO):
        fim = time.monotonic() + espera
        with self._trava:
            self.ultimo_proximo = time.monotonic()
            while not self._pendentes:
                restante = fim - time.monotonic()
                if restante <= 0:
                    return None
                self._trava.wait(restante)
            pedido = self._pendentes.pop(0)
            self._entregues[pedido["id"]] = time.monotonic()
            return pedido

    def responder(self, dados):
        if not isinstance(dados, dict) or not isinstance(dados.get("id"), str):
            raise ValueError("Resposta inválida.")
        resposta = {"ok": bool(dados.get("ok"))}
        if resposta["ok"]:
            resposta["data"] = dados.get("data")
        else:
            resposta["erro"] = str(dados.get("erro") or "Falha na extensão.")[:500]
        with self._trava:
            self._respostas[dados["id"]] = resposta
            if len(self._respostas) > 50:  # respostas que ninguém esperou mais
                for chave in list(self._respostas)[:-50]:
                    self._respostas.pop(chave, None)
            self._trava.notify_all()
