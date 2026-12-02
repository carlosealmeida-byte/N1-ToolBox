import json
import threading
import time
import unittest
from datetime import datetime, timezone
from urllib.request import urlopen

from synchub import ponte, status_plugg as sp


def devalue(obj):
    """Codifica como o SvelteKit faz no __data.json (cada valor vira um índice numa lista)."""
    dados = []

    def add(v):
        i = len(dados)
        dados.append(None)
        if isinstance(v, dict):
            dados[i] = {k: add(x) for k, x in v.items()}
        elif isinstance(v, list):
            dados[i] = [add(x) for x in v]
        else:
            dados[i] = v
        return i

    add(obj)
    return dados


def pagina(tags, ativos=(), resumo="All Systems Operational"):
    return json.dumps({"type": "data", "nodes": [None, {"type": "data", "data": devalue({"siteName": "Plugg.to"})},
                       {"type": "data", "data": devalue({"pageStatus": {"statusSummary": resumo}, "ongoingIncidents": list(ativos),
                                                         "ongoingMaintenances": [], "upcomingMaintenances": [], "monitorTags": tags})}]}).encode()


def barras(estados):
    return json.dumps({"data": {t: {"name": t.upper(), "description": f"Integração {t}", "currentStatus": e, "uptime": "99.9",
                                    "uptimeData": [{"ts": 1796180400, "countOfUp": 51, "countOfDown": 1, "countOfDegraded": 0, "countOfMaintenance": 0}]}
                                for t, e in estados.items()}}).encode()


RSS = """<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>x</title>
<item><title>[Incident] Shopee - Degradação no faturamento</title><link>https://status.plugg.to/incidents/43</link>
<pubDate>Fri, 13 Nov 2026 14:39:00 GMT</pubDate><description><![CDATA[Status: RESOLVED
Affected: Shopee

Serviço estabilizou.]]></description></item>
<item><title>[Incident] Pedidos com atraso</title><link>https://status.plugg.to/incidents/45</link>
<pubDate>Wed, 02 Dec 2026 10:00:00 GMT</pubDate><description><![CDATA[Status: INVESTIGATING
Affected: API Plugg.to, Mercado Livre

Estamos investigando.]]></description></item>
<item><title>[Maintenance] Janela programada</title><link>https://outro-site.com/x</link>
<pubDate>Tue, 03 Nov 2026 10:00:00 GMT</pubDate><description><![CDATA[Status: COMPLETED
Scheduled: Tue, 03 Nov 2026 10:00:00 GMT → Tue, 03 Nov 2026 19:00:00 GMT]]></description></item>
</channel></rss>""".encode()


def fonte(estados, ativos=(), rss=RSS, falhar=None):
    def get(caminho, timeout=None):
        if falhar and falhar(caminho):
            raise OSError("sem rede")
        if caminho == "/__data.json":
            return pagina(list(estados), ativos)
        if caminho.startswith("/dashboard-apis/monitor-bars"):
            return barras(estados)
        if caminho == "/rss.xml":
            return rss
        raise AssertionError(caminho)
    return get


class TestLeitura(unittest.TestCase):
    def test_todos_operando(self):
        d = sp.consultar(fonte({"api2-pluggto": "UP", "shopee": "UP"}))
        self.assertEqual(d["resumo"], "All Systems Operational")
        self.assertEqual([s["status"] for s in d["servicos"]], ["UP", "UP"])
        self.assertEqual(d["servicos"][1]["nome"], "SHOPEE")
        self.assertEqual(d["servicos"][0]["uptime"], 99.9)

    def test_estado_fora_do_formato_vira_desconhecido(self):
        d = sp.consultar(fonte({"api2-pluggto": "QUEBRADO", "shopee": "DEGRADED"}))
        self.assertEqual([s["status"] for s in d["servicos"]], ["DESCONHECIDO", "DEGRADED"])

    def test_servico_sem_dados_nao_e_inventado(self):
        get = fonte({"api2-pluggto": "UP"})
        original = get
        get = lambda c, timeout=None: pagina(["api2-pluggto", "novo"]) if c == "/__data.json" else original(c)  # noqa: E731
        d = sp.consultar(get)
        self.assertEqual(d["servicos"][1], {"tag": "novo", "nome": "novo", "descricao": "", "status": "DESCONHECIDO", "uptime": None, "dias": []})

    def test_incidente_ativo_e_resolvido_no_rss(self):
        ativo = {"id": 45, "title": "Pedidos com atraso", "state": "INVESTIGATING", "start_date_time": 1796210000, "incident_type": "INCIDENT"}
        d = sp.consultar(fonte({"core-orders": "DEGRADED"}, ativos=[ativo]))
        self.assertEqual(d["incidentesAtivos"][0]["id"], 45)
        self.assertEqual(d["incidentesAtivos"][0]["estado"], "INVESTIGATING")
        resolvido, aberto, manut = d["eventos"]
        self.assertEqual((resolvido["tipo"], resolvido["estado"], resolvido["id"], resolvido["afetados"]), ("incidente", "RESOLVED", 43, ["Shopee"]))
        self.assertEqual(aberto["afetados"], ["API Plugg.to", "Mercado Livre"])
        self.assertEqual(aberto["ultimaAtualizacao"], "Estamos investigando.")
        self.assertEqual(manut["tipo"], "manutencao")
        self.assertEqual(manut["link"], "")  # link fora da página oficial é descartado
        self.assertTrue(manut["programado"].startswith("Tue, 03 Nov"))

    def test_rss_fora_do_ar_nao_derruba_o_status(self):
        d = sp.consultar(fonte({"shopee": "UP"}, falhar=lambda c: c == "/rss.xml"))
        self.assertEqual(d["servicos"][0]["status"], "UP")
        self.assertEqual(d["eventos"], [])
        self.assertTrue(d["erroHistorico"])

    def test_formato_inesperado(self):
        for ruim in (b"{}", b'{"nodes": [{"type": "data", "data": [{"outra": 1}, 2]}]}', b'{"nodes": [{"type": "data", "data": [{"monitorTags": 1}, 5]}]}'):
            with self.assertRaises(sp.FormatoInesperado):
                sp.ler_pagina(json.loads(ruim))
        with self.assertRaises(sp.FormatoInesperado):
            sp.ler_servicos({"erro": 1}, ["a"])
        with self.assertRaises(sp.FormatoInesperado):
            sp.ler_rss(b"<html>nao e rss")

    def test_incidente_detalhe(self):
        obj = {"incident": {"id": 43, "title": "Shopee", "start_date_time": 1794564000, "end_date_time": 1794580740,
                            "updated_at": "2026-11-13T14:42:29.000Z", "state": "RESOLVED", "incident_type": "INCIDENT"},
               "comments": [{"comment": "Investigando", "commented_at": 1794564000, "state": "INVESTIGATING"},
                            {"comment": "Normalizado", "commented_at": 1794580740, "state": "RESOLVED"}],
               "affectedMonitors": [{"monitor_tag": "shopee", "monitor_name": "Shopee", "monitor_impact": "DEGRADED"}]}
        dados = json.dumps({"nodes": [None, {"type": "data", "data": devalue(obj)}]}).encode()
        inc = sp.StatusPlugg().incidente(43, get=lambda c: dados)
        self.assertEqual(inc["link"], "https://status.plugg.to/incidents/43")
        self.assertEqual([a["estado"] for a in inc["atualizacoes"]], ["RESOLVED", "INVESTIGATING"])  # mais recente primeiro
        self.assertEqual(inc["afetados"][0]["impacto"], "DEGRADED")
        with self.assertRaises(ValueError):
            sp.StatusPlugg().incidente(-1)

    def test_fim_do_dia_em_brasilia(self):
        agora = datetime(2026, 12, 2, 3, 47, tzinfo=timezone.utc)  # 00:47 em Brasília
        self.assertEqual(sp.fim_do_dia(agora), 1796266800)  # o mesmo valor que a página usa


class Relogio:
    def __init__(self):
        self.t = 1_000_000.0

    def __call__(self):
        return self.t


class TestCache(unittest.TestCase):
    def setUp(self):
        self.relogio = Relogio()
        self.chamadas = 0
        self.falhar = False

    def consulta(self):
        self.chamadas += 1
        if self.falhar:
            raise OSError("sem rede")
        return {"servicos": [{"status": "UP"}], "n": self.chamadas}

    def test_cache_e_validade(self):
        s = sp.StatusPlugg(self.consulta, self.relogio)
        self.assertTrue(s.obter()["atual"])
        s.obter()
        self.assertEqual(self.chamadas, 1)  # dentro da validade não consulta de novo
        self.relogio.t += sp.VALIDADE + 1
        s.obter()
        self.assertEqual(self.chamadas, 2)

    def test_atualizar_agora_respeita_intervalo_minimo(self):
        s = sp.StatusPlugg(self.consulta, self.relogio)
        s.obter()
        s.obter(forcar=True)
        self.assertEqual(self.chamadas, 1)
        self.relogio.t += sp.INTERVALO_MINIMO
        s.obter(forcar=True)
        self.assertEqual(self.chamadas, 2)

    def test_fonte_indisponivel_nao_mostra_status_antigo_como_atual(self):
        s = sp.StatusPlugg(self.consulta, self.relogio)
        s.obter()
        sucesso = s.estado()["sucessoEm"]
        self.relogio.t += sp.VALIDADE + 1
        self.falhar = True
        e = s.obter()
        self.assertFalse(e["atual"])
        self.assertEqual(e["erro"], "Não foi possível atualizar o status neste momento.")
        self.assertEqual(e["sucessoEm"], sucesso)  # último status conhecido continua identificado como tal
        self.assertEqual(e["dados"]["n"], 1)

    def test_dados_desatualizados_deixam_de_ser_atuais(self):
        s = sp.StatusPlugg(self.consulta, self.relogio)
        s.obter()
        self.relogio.t += sp.VALIDADE * 3 + 1
        self.assertFalse(s.estado()["atual"])

    def test_retentativa_progressiva(self):
        self.falhar = True
        s = sp.StatusPlugg(self.consulta, self.relogio)
        s.obter()
        self.relogio.t += sp.ESPERAS_FALHA[0] - 1
        s.obter(forcar=True)
        self.assertEqual(self.chamadas, 1)  # ainda dentro da espera
        self.relogio.t += 1
        s.obter()
        self.assertEqual(self.chamadas, 2)
        self.assertEqual(s.falhas, 2)
        self.relogio.t += sp.ESPERAS_FALHA[0]
        s.obter()
        self.assertEqual(self.chamadas, 2)  # a segunda espera é maior
        self.relogio.t += sp.ESPERAS_FALHA[1]
        self.falhar = False
        self.assertTrue(s.obter()["atual"])
        self.assertEqual(s.falhas, 0)

    def test_formato_inesperado_tem_mensagem_propria(self):
        def ruim():
            raise sp.FormatoInesperado("monitorTags")
        e = sp.StatusPlugg(ruim, self.relogio).obter()
        self.assertIn("formato diferente", e["erro"])
        self.assertFalse(e["atual"])

    def test_consultas_simultaneas_viram_uma(self):
        inicio = threading.Event()

        def lenta():
            inicio.set()
            time.sleep(0.3)
            self.chamadas += 1
            return {"servicos": []}

        s = sp.StatusPlugg(lenta)
        resultados = []
        ts = [threading.Thread(target=lambda: resultados.append(s.obter())) for _ in range(5)]
        for t in ts:
            t.start()
        for t in ts:
            t.join()
        self.assertEqual(self.chamadas, 1)
        self.assertTrue(all(r["atual"] for r in resultados))


class TestRotaNaPonte(unittest.TestCase):
    def test_rota_devolve_estado_do_cache(self):
        servidor = ponte.criar_servidor(0)
        servidor.status_plugg = sp.StatusPlugg(lambda: {"servicos": [{"tag": "x", "status": "UP"}]})
        threading.Thread(target=servidor.serve_forever, daemon=True).start()
        try:
            base = f"http://127.0.0.1:{servidor.server_port}"
            with urlopen(base + "/api/status-plugg", timeout=5) as r:
                d = json.loads(r.read())
            self.assertTrue(d["atual"])
            self.assertEqual(d["dados"]["servicos"][0]["status"], "UP")
            from urllib.error import HTTPError
            with self.assertRaises(HTTPError) as erro:
                urlopen(base + "/api/status-plugg/incidente?id=abc", timeout=5)
            self.assertEqual(erro.exception.code, 400)
        finally:
            servidor.shutdown()
            servidor.server_close()


if __name__ == "__main__":
    unittest.main()
