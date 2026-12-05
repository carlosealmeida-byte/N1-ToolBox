import { useEffect, useMemo, useRef, useState } from "react";
import { LuArrowRight, LuInbox, LuLoader, LuRefreshCw, LuTriangleAlert } from "react-icons/lu";
import type { RouteId } from "../../app/routes";
import { statusSyncHub } from "../../data/synchub";
import { conexoesDe, ROTULO_ESTADO, useSaude, type Conexao } from "../../data/saude";
import {
  CAPTURA_VISTA, EVENTO_SESSOES, criarSessaoRapida, lerSessoes, pedirInvestigacoes, pedirSessao, sessaoDoChamado, type SessaoAnalise,
} from "../../data/sessoes-analise";
import { listarInvestigacoes } from "../../data/investigacoes";
import { casoCapturado, EVENTO_CASO, extensaoDisponivel, type CasoSalesforce } from "../../data/extension";
import { uid } from "../../data/storage";
import { Kbd, Skeleton } from "../../components/ui";
import { ABRIR } from "../investigations/Investigacoes";
import { SITUACOES, type Investigacao } from "../../../../../packages/core/investigacao";
import { diaLocal } from "../../../../../packages/core/recorrencias";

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

interface Devolucao { id: string; chamado: string; motivo: string; data: string }
function lerDevolucoes(): Devolucao[] {
  try { const l = JSON.parse(window.localStorage.getItem("n1toolbox:n2.devolucoes") || "[]"); return Array.isArray(l) ? l : []; } catch { return []; }
}

type EstadoInv = { carregando: boolean; lista: Investigacao[] | null; erro: string };

/**
 * Dashboard objetivo: abrir uma análise, o que está em andamento, a atividade recente e o estado do app.
 * Só listas e divisórias; nada de indicadores que não ajudam a operar. Tudo vem de dados reais.
 */
export function Dashboard({ go }: { go: (r: RouteId) => void; name?: string; recent?: RouteId[] }) {
  const saude = useSaude();
  const conexoes = conexoesDe(saude);
  const sessoes = useSessoes();
  const [inv, setInv] = useState<EstadoInv>({ carregando: true, lista: null, erro: "" });
  const carregarInv = () => {
    setInv((v) => ({ ...v, carregando: true }));
    listarInvestigacoes().then((l) => setInv(Array.isArray(l) ? { carregando: false, lista: l, erro: "" } : { carregando: false, lista: null, erro: "O motor respondeu num formato inesperado." }))
      .catch((e) => setInv({ carregando: false, lista: null, erro: (e as Error).message }));
  };
  useEffect(carregarInv, []);

  return (
    <div className="dsk">
      <NovaAnalise go={go} />
      <div className="dsk-cols">
        <div className="dsk-main">
          <EmAndamento sessoes={sessoes} inv={inv} go={go} recarregar={carregarInv} />
          <Atividade sessoes={sessoes} inv={inv.lista ?? []} />
        </div>
        <EstadoApp conexoes={conexoes} verificadoEm={saude.verificadoEm} carregando={saude.carregando} verificar={() => void saude.verificar(true)} go={go} />
      </div>
    </div>
  );
}

/* Nova análise: uma linha. Número + Enter abre a análise (e consulta no Salesforce quando a extensão está ligada). */
function NovaAnalise({ go }: { go: (r: RouteId) => void }) {
  const [numero, setNumero] = useState("");
  const [ext, setExt] = useState<boolean | null>(null);
  const [recebido, setRecebido] = useState<CasoSalesforce | null>(null);
  useEffect(() => {
    let vivo = true;
    const conferir = async () => {
      const [e, c] = await Promise.all([extensaoDisponivel(), casoCapturado()]);
      if (vivo) { setExt(e); setRecebido(c); }
    };
    void conferir();
    const t = window.setInterval(conferir, 30_000);
    window.addEventListener(EVENTO_CASO, conferir);
    return () => { vivo = false; window.clearInterval(t); window.removeEventListener(EVENTO_CASO, conferir); };
  }, []);
  const abrir = () => {
    if (!numero.trim()) { pedirSessao("nova", go); return; }
    pedirSessao(criarSessaoRapida(numero, "", uid), go, { consultar: !!ext });
  };
  const jaVisto = (() => { try { return !!recebido?.capturadoEm && window.sessionStorage.getItem(CAPTURA_VISTA) === recebido.capturadoEm; } catch { return false; } })();
  const abrirRecebido = () => {
    if (!recebido) return;
    const s = recebido.numero ? sessaoDoChamado(recebido.numero) : undefined;
    if (jaVisto && s) pedirSessao(s.id, go); else go("analysis"); // a Análise recebe o chamado da extensão ao abrir
  };
  return (
    <section className="dsk-nova" aria-label="Nova análise">
      <form className="dsk-nova-linha" onSubmit={(e) => { e.preventDefault(); abrir(); }}>
        <label htmlFor="nova-num" className="sr">Número do chamado</label>
        <input id="nova-num" className="input mono" value={numero} onChange={(e) => setNumero(e.target.value)} autoComplete="off" inputMode="numeric"
          placeholder="Número do chamado" />
        <button type="submit" className="btn primary">Nova análise</button>
        <span className="dsk-nova-dica muted small">
          {numero.trim() ? (ext ? "Enter abre a análise e lê o caso no Salesforce." : "Enter abre a análise com este número.")
            : <>Deixe vazio para começar em branco · <Kbd>Alt</Kbd><Kbd>N</Kbd></>}
        </span>
      </form>
      {recebido && (
        <button className="dsk-recebido" onClick={abrirRecebido} title={recebido.assunto}>
          <LuInbox /> Recebido da extensão: <span className="mono">#{recebido.numero || "sem nº"}</span>
          <span className="muted">{recebido.assunto}</span>
          {recebido.capturadoEm && <span className="muted mono">{haQuanto(recebido.capturadoEm)}</span>}
          <LuArrowRight />
        </button>
      )}
    </section>
  );
}

/* Em andamento: análises não concluídas e investigações abertas, numa lista só. */
interface Linha {
  id: string; tipo: "Análise" | "Investigação"; numero: string; assunto: string; estado: string; progresso: string; quando: string; abrir: () => void;
}
function EmAndamento({ sessoes, inv, go, recarregar }: { sessoes: SessaoAnalise[]; inv: EstadoInv; go: (r: RouteId) => void; recarregar: () => void }) {
  const linhas = useMemo<Linha[]>(() => [
    ...sessoes.filter((s) => !s.concluida).map<Linha>((s) => ({
      id: `s-${s.id}`, tipo: "Análise", numero: s.entrada.numero, quando: s.atualizadaEm, abrir: () => pedirSessao(s.id, go),
      assunto: s.entrada.assunto || s.entrada.descricao.split("\n")[0].slice(0, 120) || "(sem assunto)",
      estado: s.decisao === "escalar" ? "Escalar ao N2" : s.progresso.resolvidos > 0 ? "Em análise" : "Nova",
      progresso: s.progresso.total ? `${s.progresso.resolvidos}/${s.progresso.total}` : "",
    })),
    ...(inv.lista ?? []).filter((i) => i.situacao !== "concluida").map<Linha>((i) => ({
      id: `i-${i.id}`, tipo: "Investigação", numero: i.chamado, quando: i.atualizadaEm || i.criadaEm,
      assunto: i.problema || i.descricao.split("\n")[0].slice(0, 120) || "(sem resumo)", estado: SITUACOES[i.situacao],
      progresso: `${i.evidencias.length} ev.`,
      abrir: () => { try { window.sessionStorage.setItem(ABRIR, i.id); } catch { /* sem sessionStorage */ } pedirInvestigacoes(go); },
    })),
  ].sort((a, b) => b.quando.localeCompare(a.quando)), [sessoes, inv.lista, go]);

  return (
    <section className="dsk-sec" aria-labelledby="and-tit">
      <header className="dsk-sec-head">
        <h2 id="and-tit">Em andamento</h2><span className="dsk-cont">{linhas.length}</span>
        <div className="spacer" />
        <button className="icon-btn sm" onClick={recarregar} disabled={inv.carregando} title="Atualizar investigações">{inv.carregando ? <LuLoader className="spin" /> : <LuRefreshCw />}</button>
      </header>
      {inv.erro && <p className="dsk-aviso"><LuTriangleAlert /> Investigações indisponíveis: {inv.erro}</p>}
      {inv.carregando && !inv.lista && sessoes.length === 0
        ? [0, 1, 2].map((i) => <div key={i} className="dsk-linha"><Skeleton w={64} /><Skeleton w="60%" /><Skeleton w={50} /></div>)
        : linhas.length === 0
          ? <p className="dsk-vazio">Nada em andamento. Chamados recebidos pela extensão e análises abertas aparecem aqui.</p>
          : <div role="list">{linhas.slice(0, 10).map((l) => (
              <button key={l.id} role="listitem" className="dsk-linha" onClick={l.abrir} title={`Abrir ${l.tipo.toLowerCase()}`}>
                <span className="mono dsk-num">{l.numero ? `#${l.numero}` : "sem nº"}</span>
                <span className="dsk-assunto">{l.assunto}<small>{l.tipo}</small></span>
                <span className="dsk-estado">{l.estado}</span>
                <span className="mono dsk-prog">{l.progresso}</span>
                <span className="mono dsk-quando">{haQuanto(l.quando)}</span>
              </button>
            ))}</div>}
      {linhas.length > 10 && <button className="link-btn dsk-mais" onClick={() => go("analysis")}>Mais {linhas.length - 10} na Análise de Chamados</button>}
    </section>
  );
}

/* Atividade recente: o que aconteceu, do mais recente para o mais antigo. */
interface Evento { id: string; em: string; texto: string; numero: string }
function Atividade({ sessoes, inv }: { sessoes: SessaoAnalise[]; inv: Investigacao[] }) {
  const eventos = useMemo<Evento[]>(() => {
    const ev: Evento[] = [];
    for (const s of sessoes) {
      const n = s.entrada.numero;
      ev.push({ id: `c-${s.id}`, em: s.criadaEm, numero: n, texto: s.entrada.origem === "extensao" ? "Chamado recebido da extensão" : "Análise iniciada" });
      if (s.concluida) ev.push({ id: `f-${s.id}`, em: s.atualizadaEm, numero: n, texto: "Análise concluída" });
    }
    for (const i of inv) {
      ev.push({ id: `i-${i.id}`, em: i.criadaEm, numero: i.chamado, texto: "Investigação aberta" });
      if (i.situacao === "encaminhada" && i.atualizadaEm) ev.push({ id: `n-${i.id}`, em: i.atualizadaEm, numero: i.chamado, texto: "Encaminhada ao N2" });
    }
    for (const d of lerDevolucoes()) ev.push({ id: `d-${d.id}`, em: d.data, numero: d.chamado, texto: `Devolvido pelo N2${d.motivo ? `: ${d.motivo}` : ""}` });
    return ev.filter((e) => e.em && !Number.isNaN(new Date(e.em).getTime())).sort((a, b) => b.em.localeCompare(a.em)).slice(0, 8);
  }, [sessoes, inv]);
  return (
    <section className="dsk-sec" aria-labelledby="atv-tit">
      <header className="dsk-sec-head"><h2 id="atv-tit">Atividade recente</h2></header>
      {eventos.length === 0
        ? <p className="dsk-vazio">Sem atividade registrada neste computador.</p>
        : <ol className="dsk-atv">{eventos.map((e) => (
            <li key={e.id}><time className="mono" dateTime={e.em} title={new Date(e.em).toLocaleString("pt-BR")}>{haQuanto(e.em)}</time>
              <span>{e.texto}</span>{e.numero && <span className="mono muted">#{e.numero}</span>}</li>
          ))}</ol>}
    </section>
  );
}

/* Estado do aplicativo: versão, motor e conexões; detalhe técnico ao clicar na linha. */
function EstadoApp({ conexoes, verificadoEm, carregando, verificar, go }: {
  conexoes: Conexao[]; verificadoEm: string | null; carregando: boolean; verificar: () => void; go: (r: RouteId) => void;
}) {
  const [aberta, setAberta] = useState<string | null>(null);
  const [versao, setVersao] = useState<string>("");
  useEffect(() => { void statusSyncHub().then((s) => setVersao(s?.versaoApp ?? "")); }, []);
  return (
    <aside className="dsk-sec dsk-estado-app" aria-labelledby="est-tit">
      <header className="dsk-sec-head">
        <h2 id="est-tit">Estado do aplicativo</h2><div className="spacer" />
        <button className="icon-btn sm" onClick={verificar} disabled={carregando} title="Verificar agora">{carregando ? <LuLoader className="spin" /> : <LuRefreshCw />}</button>
      </header>
      <dl className="dsk-kv">
        <div><dt>Versão</dt><dd className="mono">{versao ? (versao === "dev" ? "desenvolvimento" : versao) : "—"}</dd></div>
      </dl>
      <ul className="dsk-cx">
        {conexoes.map((c) => (
          <li key={c.chave}>
            <button className="dsk-cx-linha" onClick={() => setAberta((a) => (a === c.chave ? null : c.chave))} aria-expanded={aberta === c.chave}>
              <span className={`pt ${c.estado}`} /><span>{c.nome}</span><span className={`dsk-cx-est ${c.estado}`}>{ROTULO_ESTADO[c.estado]}</span>
            </button>
            {aberta === c.chave && (
              <div className="dsk-cx-det">
                <p>{c.resumo}</p>
                {c.erroRecente && <p className="cx-erro mono">{c.erroRecente}</p>}
                {c.orientacao && c.estado !== "ok" && <p className="muted">{c.orientacao}</p>}
                {c.ultimaComunicacao && <p className="muted mono">última comunicação {haQuanto(c.ultimaComunicacao)}</p>}
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="dsk-rodape muted small">{verificadoEm ? `Verificado ${haQuanto(verificadoEm)}` : "Verificando…"} · <button className="link-btn" onClick={() => go("settings")}>Central de Saúde</button></p>
    </aside>
  );
}
