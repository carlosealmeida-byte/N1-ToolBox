import { useEffect, useMemo, useState } from "react";
import {
  LuActivity, LuArrowRight, LuClipboardCheck, LuFolderSearch, LuHistory, LuInbox, LuLoader, LuPlugZap, LuPlus, LuRefreshCw, LuSend,
} from "react-icons/lu";
import { ALL_ROUTES, MODULES, TOOLS, type RouteId } from "../../app/routes";
import { useSaude, type EstadoConexao } from "../../data/saude";
import { ABRIR_SESSAO, EVENTO_SESSOES, lerSessoes, type SessaoAnalise } from "../../data/sessoes-analise";
import { lerAnalisados } from "../../data/historico-analises";
import { listarInvestigacoes } from "../../data/investigacoes";
import { SITUACOES, type Investigacao } from "../../../../../packages/core/investigacao";
import { diaLocal } from "../../../../../packages/core/recorrencias";

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

function today() {
  return new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
}

/** "há 5 min", "há 3 h", "ontem", "02/12". */
export function haQuanto(iso: string, agora = Date.now()): string {
  const d = new Date(iso);
  const min = Math.round((agora - d.getTime()) / 60_000);
  if (Number.isNaN(min)) return "";
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  if (min < 24 * 60 && diaLocal(d) === diaLocal(new Date(agora))) return `há ${Math.round(min / 60)} h`;
  if (diaLocal(d) === diaLocal(new Date(agora - 86400_000))) return "ontem";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

const ROTULO: Record<EstadoConexao, string> = { ok: "Funcionando", atencao: "Atenção", erro: "Com erro", inativo: "Inativo" };

function useSessoes() {
  const [s, setS] = useState<SessaoAnalise[]>(lerSessoes);
  useEffect(() => {
    const on = () => setS(lerSessoes());
    window.addEventListener(EVENTO_SESSOES, on);
    window.addEventListener("storage", on);
    return () => { window.removeEventListener(EVENTO_SESSOES, on); window.removeEventListener("storage", on); };
  }, []);
  return s;
}

function lerDevolucoes(): { data: string }[] {
  try { return JSON.parse(window.localStorage.getItem("n1toolbox:n2.devolucoes") || "[]"); } catch { return []; }
}

export function Dashboard({ go, name, recent }: { go: (r: RouteId) => void; name: string; recent: RouteId[] }) {
  const first = name.trim().split(/\s+/)[0];
  const saude = useSaude();
  const sessoes = useSessoes();
  const [inv, setInv] = useState<{ carregando: boolean; lista: Investigacao[] | null; erro: string }>({ carregando: true, lista: null, erro: "" });
  const carregarInv = () => {
    setInv((v) => ({ ...v, carregando: true }));
    listarInvestigacoes().then((l) => setInv({ carregando: false, lista: l, erro: "" }))
      .catch((e) => setInv({ carregando: false, lista: null, erro: (e as Error).message }));
  };
  useEffect(carregarInv, []);

  const hoje = diaLocal(new Date());
  const kpi = useMemo(() => {
    // análises: sessões abertas no app + chamados recebidos da extensão (sem contar o mesmo número duas vezes)
    const eventos = new Map<string, string>();
    for (const a of lerAnalisados()) eventos.set(a.numero || a.assunto, a.analisadoEm);
    for (const s of sessoes) { const k = s.entrada.numero || s.id; const atual = eventos.get(k); if (!atual || s.criadaEm > atual) eventos.set(k, s.criadaEm); }
    const datas = [...eventos.values()];
    const limite7 = Date.now() - 7 * 86400_000;
    const devol = lerDevolucoes();
    return {
      hoje: datas.filter((d) => diaLocal(new Date(d)) === hoje).length,
      semana: datas.filter((d) => new Date(d).getTime() >= limite7).length,
      andamento: sessoes.filter((s) => !s.concluida).length,
      devolucoes30: devol.filter((d) => new Date(d.data).getTime() >= Date.now() - 30 * 86400_000).length,
    };
  }, [sessoes, hoje]);

  const invAbertas = inv.lista?.filter((i) => i.situacao === "aberta") ?? [];
  const invN2 = inv.lista?.filter((i) => i.situacao === "encaminhada") ?? [];
  const conexoes = saude.itens.filter((i) => ["extensao", "jira", "salesforce", "status"].includes(i.chave));
  const ativas = conexoes.filter((i) => i.estado === "ok").length;
  const emAndamento = sessoes.filter((s) => !s.concluida);
  const abrirSessao = (id: string) => {
    try { window.sessionStorage.setItem(ABRIR_SESSAO, id); } catch { /* sem sessionStorage */ }
    go("analysis");
  };
  const novaAnalise = () => {
    try { window.sessionStorage.setItem(ABRIR_SESSAO, "nova"); } catch { /* sem sessionStorage */ }
    go("analysis");
  };
  const vistos = recent.map((id) => ALL_ROUTES.find((r) => r.id === id)).filter((r): r is (typeof ALL_ROUTES)[number] => !!r);
  const atalhos = [...MODULES.filter((m) => !["dashboard", "settings", "analysis"].includes(m.id)), ...TOOLS];

  return (
    <>
      <div className="ops-head">
        <div style={{ flex: 1, minWidth: 260 }}>
          <div className="dash-meta">{today()}</div>
          <h1>{greeting()}{first ? <>, <em>{first}</em></> : ""}.</h1>
          <p>{kpi.andamento ? `${kpi.andamento} ${kpi.andamento === 1 ? "análise em andamento" : "análises em andamento"}.` : "Nenhuma análise em andamento."}
            {vistos.length > 0 && <> Última tela aberta: <button className="btn ghost sm" style={{ padding: "0 4px" }} onClick={() => go(vistos[0].id)}>{vistos[0].label}</button></>}</p>
        </div>
        <button className="btn primary" onClick={novaAnalise}><LuPlus /> Nova análise</button>
      </div>

      <div className="kpis">
        <button className="kpi destaque" onClick={() => go("analysis")}>
          <span className="label">Análises hoje</span><b>{kpi.hoje}</b><span>{kpi.semana} nos últimos 7 dias</span>
        </button>
        <button className="kpi" onClick={() => emAndamento[0] ? abrirSessao(emAndamento[0].id) : go("analysis")}>
          <span className="label">Em andamento</span><b>{kpi.andamento}</b><span>análises não concluídas</span>
        </button>
        <div className="kpi">
          <span className="label">Investigações abertas</span>
          <b>{inv.carregando && !inv.lista ? <LuLoader className="spin" style={{ width: 18 }} /> : inv.lista ? invAbertas.length : "—"}</b>
          <span title={inv.erro}>{inv.lista ? `${inv.lista.length} no total` : inv.erro ? "Indisponível: motor não respondeu" : "Carregando…"}</span>
        </div>
        <div className="kpi">
          <span className="label">Encaminhadas ao N2</span>
          <b>{inv.lista ? invN2.length : "—"}</b>
          <span>{kpi.devolucoes30} {kpi.devolucoes30 === 1 ? "devolução" : "devoluções"} em 30 dias</span>
        </div>
        <button className="kpi" onClick={() => go("settings")}>
          <span className="label">Conexões</span>
          <b>{saude.motor === "verificando" ? <LuLoader className="spin" style={{ width: 18 }} /> : saude.motor === "erro" ? "0" : `${ativas}/${conexoes.length}`}</b>
          <span>{saude.motor === "erro" ? "Motor local fora do ar" : "funcionando agora"}</span>
        </button>
      </div>

      <div className="ops-grid">
        <div className="stack" style={{ gap: 16 }}>
          <section className="painel">
            <div className="painel-head"><h2><LuHistory /> Últimas análises</h2><div className="spacer" />
              {sessoes.length > 0 && <button className="btn ghost sm" onClick={() => go("analysis")}>Abrir Análise <LuArrowRight /></button>}</div>
            <div className="painel-body">
              {sessoes.length === 0 ? (
                <div className="vazio"><LuInbox /><strong>Nenhuma análise ainda</strong>
                  Receba um chamado pela extensão do Salesforce ou digite os dados do chamado para começar.
                  <button className="btn sm" style={{ marginTop: 6 }} onClick={novaAnalise}><LuPlus /> Nova análise</button></div>
              ) : sessoes.slice(0, 7).map((s) => (
                <button key={s.id} className="linha" onClick={() => abrirSessao(s.id)}>
                  <span className="mono">{s.entrada.numero || "sem nº"}</span>
                  <span className="tit">{s.entrada.assunto || "(sem assunto)"}</span>
                  <span className="badge">{s.tipo}</span>
                  {s.concluida ? <span className="badge green">Concluída</span>
                    : <span className="progresso" title={`Checklist: ${s.progresso.resolvidos} de ${s.progresso.total}`}><i style={{ width: `${(s.progresso.resolvidos / Math.max(1, s.progresso.total)) * 100}%` }} /></span>}
                  <span className="quando">{haQuanto(s.atualizadaEm)}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="painel">
            <div className="painel-head"><h2><LuFolderSearch /> Chamados em andamento</h2><div className="spacer" />
              <button className="btn ghost sm" title="Atualizar investigações" onClick={carregarInv}><LuRefreshCw /></button></div>
            <div className="painel-body">
              {emAndamento.length === 0 && invAbertas.length === 0 && (
                inv.erro
                  ? <div className="vazio"><LuPlugZap /><strong>Investigações indisponíveis</strong>{inv.erro}</div>
                  : <div className="vazio"><LuClipboardCheck /><strong>Nada em andamento</strong>Análises não concluídas e investigações abertas aparecem aqui.</div>
              )}
              {emAndamento.slice(0, 5).map((s) => (
                <button key={s.id} className="linha" onClick={() => abrirSessao(s.id)}>
                  <span className="mono">{s.entrada.numero || "sem nº"}</span>
                  <span className="tit">{s.entrada.assunto || "(sem assunto)"}</span>
                  <span className="muted small">Checklist {s.progresso.resolvidos}/{s.progresso.total}</span>
                  <span className="quando">{haQuanto(s.atualizadaEm)}</span>
                </button>
              ))}
              {invAbertas.slice(0, 5).map((i) => (
                <button key={i.id} className="linha" onClick={() => { try { window.sessionStorage.setItem("n1toolbox:analise.aba", "investigacoes"); } catch { /* */ } go("analysis"); }}>
                  <span className="mono">{i.chamado || "sem nº"}</span>
                  <span className="tit">{i.problema || "(sem resumo)"}</span>
                  <span className="badge amber">{SITUACOES[i.situacao]}</span>
                  <span className="quando">{haQuanto(i.atualizadaEm || i.criadaEm)}</span>
                </button>
              ))}
            </div>
          </section>
        </div>

        <div className="stack" style={{ gap: 16 }}>
          <section className="painel">
            <div className="painel-head"><h2><LuActivity /> Conexões</h2><div className="spacer" />
              <button className="btn ghost sm" disabled={saude.carregando} onClick={() => void saude.verificar(true)}>
                {saude.carregando ? <LuLoader className="spin" /> : <LuRefreshCw />} Verificar</button></div>
            <div className="painel-body">
              <div className="conexao"><span className={`pt ${saude.motor === "verificando" ? "verificando" : saude.motor}`} />
                <div><strong style={{ fontWeight: 500 }}>Motor local</strong><small>{saude.motor === "ok" ? "Respondendo em 127.0.0.1." : saude.motor === "erro" ? saude.erro : "Verificando…"}</small></div></div>
              {saude.motor === "ok" && conexoes.map((i) => (
                <div key={i.chave} className="conexao"><span className={`pt ${i.estado}`} />
                  <div><strong style={{ fontWeight: 500 }}>{i.nome}</strong> <span className="muted small">· {ROTULO[i.estado]}</span>
                    <small>{i.resumo}{i.erroRecente ? ` ${i.erroRecente}` : ""}</small></div></div>
              ))}
              {saude.motor === "erro" && <div className="conexao"><span className="pt inativo" /><div><small>Extensão, Jira, Salesforce e Status dependem do motor: o estado deles não pode ser verificado agora.</small></div></div>}
            </div>
          </section>

          <section className="painel">
            <div className="painel-head"><h2><LuSend /> Módulos</h2></div>
            <div className="atalhos">
              {atalhos.map((m) => <button key={m.id} className="atalho" onClick={() => go(m.id)}><m.icon />{m.label}</button>)}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
