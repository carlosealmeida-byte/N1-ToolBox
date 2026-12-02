"""Status da Plugg.to (status.plugg.to) consultado pelo motor, para a aba "Status da Plugg.to".

A página oficial usa o Kener (status page de código aberto). A API oficial dele exige chave, então usamos
as mesmas fontes públicas que a própria página carrega, sem login (investigadas em 02/12/2026):

- /__data.json                      resumo geral, incidentes/manutenções em andamento e a lista de serviços (tags)
- /dashboard-apis/monitor-bars      cada serviço: nome, descrição, estado atual (UP/DOWN/DEGRADED/MAINTENANCE), uptime
- /rss.xml                          incidentes e manutenções recentes (formato padrão, o mais estável)
- /incidents/{n}/__data.json        um incidente: linha do tempo de atualizações e serviços afetados

As duas primeiras e a última não são documentadas: todo campo é conferido e o que vier fora do formato
esperado vira "desconhecido", nunca um estado inventado. Nada é guardado em disco: só um cache em memória.
Uma consulta por vez; depois de uma falha, espera cada vez mais antes de tentar de novo.
"""

import json
import re
import threading
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from urllib.parse import quote
from urllib.request import Request, urlopen

BASE = "https://status.plugg.to"
TIMEOUT = 12
VALIDADE = 120  # segundos: dentro disso a tela recebe o cache, sem nova consulta
INTERVALO_MINIMO = 15  # segundos entre consultas, mesmo no "Atualizar agora"
ESPERAS_FALHA = (30, 60, 120, 300, 600)  # retentativa progressiva depois de falhas seguidas
DIAS_HISTORICO = 5
ESTADOS = {"UP", "DOWN", "DEGRADED", "MAINTENANCE"}
FUSO_PAGINA = timezone(timedelta(hours=-3))  # a página calcula o dia em Brasília
MAX_TAGS = 60
MAX_TEXTO = 4000


class FormatoInesperado(ValueError):
    """A fonte respondeu, mas fora do formato conhecido."""


def _get(caminho, timeout=TIMEOUT):
    req = Request(BASE + caminho, headers={"User-Agent": "N1Toolbox-Status", "Accept": "application/json, application/rss+xml"})
    with urlopen(req, timeout=timeout) as r:
        return r.read(3_000_000)


def _texto(v, limite=MAX_TEXTO):
    return str(v)[:limite] if isinstance(v, (str, int, float)) else ""


# ---------- formato SvelteKit (__data.json) ----------

def decodificar_devalue(dados):
    """Os __data.json do SvelteKit vêm "achatados": cada valor é um índice numa lista. Remonta o objeto."""
    if not isinstance(dados, list) or not dados:
        raise FormatoInesperado("dados vazios")

    def valor(i, profundidade=0):
        if profundidade > 40:
            raise FormatoInesperado("estrutura profunda demais")
        if i == -1:
            return None
        if not isinstance(i, int) or not 0 <= i < len(dados):
            raise FormatoInesperado("índice inválido")
        v = dados[i]
        if isinstance(v, list):
            if len(v) == 2 and v[0] == "Date" and isinstance(v[1], str):
                return v[1]
            return [valor(x, profundidade + 1) for x in v]
        if isinstance(v, dict):
            return {k: valor(x, profundidade + 1) for k, x in v.items()}
        return v

    return valor(0)


def _no_com(resposta, chave):
    """Acha, entre os nós do __data.json, o que tem a chave pedida (ex.: monitorTags, incident)."""
    if not isinstance(resposta, dict) or not isinstance(resposta.get("nodes"), list):
        raise FormatoInesperado("sem nodes")
    for no in resposta["nodes"]:
        if isinstance(no, dict) and no.get("type") == "data":
            obj = decodificar_devalue(no.get("data"))
            if isinstance(obj, dict) and chave in obj:
                return obj
    raise FormatoInesperado(f"sem {chave}")


def _data_iso(v):
    """Segundos (epoch) ou texto ISO -> ISO em UTC. Qualquer outra coisa: ""."""
    if isinstance(v, (int, float)) and v > 0:
        return datetime.fromtimestamp(v, timezone.utc).isoformat()
    if isinstance(v, str) and re.match(r"^\d{4}-\d{2}-\d{2}T", v):
        return v
    return ""


def _evento_em_andamento(e):
    if not isinstance(e, dict):
        return None
    return {"id": e.get("id") if isinstance(e.get("id"), int) else None, "titulo": _texto(e.get("title"), 300),
            "estado": _texto(e.get("state"), 40).upper(), "inicio": _data_iso(e.get("start_date_time")),
            "tipo": _texto(e.get("incident_type"), 40).upper()}


def ler_pagina(resposta):
    obj = _no_com(resposta, "monitorTags")
    tags = obj.get("monitorTags")
    if not isinstance(tags, list) or not all(isinstance(t, str) for t in tags):
        raise FormatoInesperado("monitorTags")
    resumo = obj.get("pageStatus") if isinstance(obj.get("pageStatus"), dict) else {}
    em_andamento = lambda k: [x for x in map(_evento_em_andamento, obj.get(k) or []) if x]  # noqa: E731
    return {"tags": [t[:80] for t in tags][:MAX_TAGS], "resumo": _texto(resumo.get("statusSummary"), 200),
            "incidentesAtivos": em_andamento("ongoingIncidents"), "manutencoesAtivas": em_andamento("ongoingMaintenances"),
            "manutencoesProgramadas": em_andamento("upcomingMaintenances")}


# ---------- serviços (monitor-bars) ----------

def fim_do_dia(agora=None):
    """Meia-noite seguinte no horário de Brasília, em epoch (o parâmetro endOfDayTodayAtTz da página)."""
    agora = (agora or datetime.now(timezone.utc)).astimezone(FUSO_PAGINA)
    amanha = (agora + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return int(amanha.timestamp())


def ler_servicos(resposta, ordem):
    dados = resposta.get("data") if isinstance(resposta, dict) else None
    if not isinstance(dados, dict):
        raise FormatoInesperado("monitor-bars sem data")
    servicos = []
    for tag in ordem:
        m = dados.get(tag)
        if not isinstance(m, dict):
            servicos.append({"tag": tag, "nome": tag, "descricao": "", "status": "DESCONHECIDO", "uptime": None, "dias": []})
            continue
        status = m.get("currentStatus") if m.get("currentStatus") in ESTADOS else "DESCONHECIDO"
        try:
            uptime = round(float(m.get("uptime")), 3)
        except (TypeError, ValueError):
            uptime = None
        dias = []
        for d in m.get("uptimeData") or []:
            if isinstance(d, dict) and isinstance(d.get("ts"), (int, float)):
                dias.append({"dia": _data_iso(d["ts"]), **{k: int(d.get(f"countOf{c}") or 0) for k, c in
                             (("up", "Up"), ("down", "Down"), ("degradado", "Degraded"), ("manutencao", "Maintenance"))}})
        servicos.append({"tag": tag, "nome": _texto(m.get("name"), 120) or tag, "descricao": _texto(m.get("description"), 300),
                         "status": status, "uptime": uptime, "dias": dias[-14:]})
    return servicos


# ---------- incidentes (RSS) ----------

def ler_rss(conteudo):
    try:
        raiz = ET.fromstring(conteudo)
    except ET.ParseError as erro:
        raise FormatoInesperado(f"RSS inválido: {erro}") from erro
    canal = raiz.find("channel")
    if canal is None:
        raise FormatoInesperado("RSS sem channel")
    itens = []
    for item in canal.findall("item")[:50]:
        titulo = (item.findtext("title") or "").strip()
        m = re.match(r"^\[(\w+)\]\s*(.*)$", titulo)
        tipo, titulo = (m.group(1).upper(), m.group(2).strip()) if m else ("", titulo)
        link = (item.findtext("link") or "").strip()
        if not link.startswith(BASE + "/"):
            link = ""
        numero = re.search(r"/incidents/(\d+)$", link)
        descricao = (item.findtext("description") or "").strip()
        linhas = descricao.split("\n")
        campo = lambda nome: next((l.split(":", 1)[1].strip() for l in linhas if l.startswith(nome + ":")), "")  # noqa: E731
        texto = "\n".join(l for l in linhas if not re.match(r"^(Status|Affected|Scheduled):", l)).strip()
        try:
            data = parsedate_to_datetime(item.findtext("pubDate") or "").astimezone(timezone.utc).isoformat()
        except (TypeError, ValueError):
            data = ""
        itens.append({"tipo": {"INCIDENT": "incidente", "MAINTENANCE": "manutencao"}.get(tipo, tipo.lower() or "evento"),
                      "titulo": titulo[:300], "link": link, "id": int(numero.group(1)) if numero else None,
                      "estado": campo("Status").upper()[:40], "afetados": [a.strip() for a in campo("Affected").split(",") if a.strip()],
                      "programado": campo("Scheduled")[:120], "atualizadoEm": data, "ultimaAtualizacao": texto[:MAX_TEXTO]})
    return itens


def ler_incidente(resposta):
    obj = _no_com(resposta, "incident")
    inc = obj.get("incident")
    if not isinstance(inc, dict) or not isinstance(inc.get("id"), int):
        raise FormatoInesperado("incident")
    atualizacoes = []
    for c in obj.get("comments") or []:
        if isinstance(c, dict) and isinstance(c.get("comment"), str):
            atualizacoes.append({"texto": c["comment"][:MAX_TEXTO], "estado": _texto(c.get("state"), 40).upper(),
                                 "em": _data_iso(c.get("commented_at")) or _data_iso(c.get("created_at"))})
    atualizacoes.sort(key=lambda a: a["em"], reverse=True)
    afetados = [{"tag": _texto(a.get("monitor_tag"), 80), "nome": _texto(a.get("monitor_name"), 120),
                 "impacto": a.get("monitor_impact") if a.get("monitor_impact") in ESTADOS else "DESCONHECIDO"}
                for a in obj.get("affectedMonitors") or [] if isinstance(a, dict)]
    return {"id": inc["id"], "titulo": _texto(inc.get("title"), 300), "estado": _texto(inc.get("state"), 40).upper(),
            "tipo": _texto(inc.get("incident_type"), 40).upper(), "inicio": _data_iso(inc.get("start_date_time")),
            "fim": _data_iso(inc.get("end_date_time")), "atualizadoEm": _data_iso(inc.get("updated_at")),
            "link": f"{BASE}/incidents/{inc['id']}", "afetados": afetados, "atualizacoes": atualizacoes}


# ---------- consulta completa, com cache ----------

def consultar(get=_get):
    """Uma leitura completa da fonte. Levanta exceção se não conseguir montar o status."""
    pagina = ler_pagina(json.loads(get("/__data.json")))
    tags = ",".join(quote(t, safe="") for t in pagina["tags"])
    barras = json.loads(get(f"/dashboard-apis/monitor-bars?tags={tags}&endOfDayTodayAtTz={fim_do_dia()}&days={DIAS_HISTORICO}"))
    servicos = ler_servicos(barras, pagina["tags"])
    try:
        eventos, erro_rss = ler_rss(get("/rss.xml")), ""
    except Exception as erro:  # o histórico é complemento: sem ele o status atual continua válido
        eventos, erro_rss = [], str(erro)[:200] or "falha"
    return {"resumo": pagina["resumo"], "servicos": servicos, "incidentesAtivos": pagina["incidentesAtivos"],
            "manutencoesAtivas": pagina["manutencoesAtivas"], "manutencoesProgramadas": pagina["manutencoesProgramadas"],
            "eventos": eventos, "erroHistorico": erro_rss, "pagina": BASE}


class StatusPlugg:
    def __init__(self, consulta=consultar, relogio=time.time):
        self._consulta = consulta
        self._relogio = relogio
        self._trava = threading.Lock()  # uma consulta por vez
        self.dados = None
        self.sucesso_em = None  # última consulta bem-sucedida (epoch)
        self.tentativa_em = None  # última tentativa (epoch)
        self.erro = ""
        self.falhas = 0

    def _espera(self):
        return ESPERAS_FALHA[min(self.falhas, len(ESPERAS_FALHA)) - 1] if self.falhas else 0

    def _iso(self, t):
        return datetime.fromtimestamp(t, timezone.utc).isoformat() if t else None

    def estado(self):
        agora = self._relogio()
        atual = bool(self.sucesso_em and not self.erro and agora - self.sucesso_em <= VALIDADE * 3)
        proxima = (self.tentativa_em + self._espera()) if self.falhas and self.tentativa_em else None
        return {"atual": atual, "dados": self.dados, "sucessoEm": self._iso(self.sucesso_em),
                "tentativaEm": self._iso(self.tentativa_em), "erro": self.erro, "falhasSeguidas": self.falhas,
                "proximaTentativaEm": self._iso(proxima), "validade": VALIDADE}

    def obter(self, forcar=False):
        """Devolve o estado. Consulta a fonte se o cache venceu (ou se forcar), respeitando os limites."""
        agora = self._relogio()
        if not self._trava.acquire(blocking=False):
            # já há uma consulta em andamento: espera ela terminar e devolve o resultado dela
            with self._trava:
                return self.estado()
        try:
            ultima = self.tentativa_em or 0
            if self.falhas and agora < ultima + self._espera():
                return self.estado()
            fresco = self.sucesso_em and not self.erro and agora - self.sucesso_em < VALIDADE
            if fresco and not forcar:
                return self.estado()
            if agora - ultima < INTERVALO_MINIMO:
                return self.estado()
            self.tentativa_em = agora
            try:
                self.dados = self._consulta()
                self.sucesso_em, self.erro, self.falhas = self._relogio(), "", 0
            except FormatoInesperado as erro:
                self.falhas += 1
                self.erro = f"A página de status respondeu num formato diferente do esperado ({erro})."
            except Exception:
                self.falhas += 1
                self.erro = "Não foi possível atualizar o status neste momento."
            return self.estado()
        finally:
            self._trava.release()

    def incidente(self, numero, get=_get):
        if not isinstance(numero, int) or numero <= 0 or numero > 10_000_000:
            raise ValueError("Incidente inválido.")
        return ler_incidente(json.loads(get(f"/incidents/{numero}/__data.json")))
