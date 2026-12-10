/**
 * Diagnóstico e Recorrências: painel com o volume de casos e os temas que mais se repetem,
 * principalmente quantos casos do mesmo tema chegaram hoje. Só dados reais: a base de casos
 * PLUGG.TO (relatório do Salesforce), os chamados analisados neste computador e o Jira PLUGG.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LuChartColumn, LuArrowDownRight, LuArrowUpRight, LuChevronLeft, LuChevronRight, LuExternalLink, LuFlame, LuLoader, LuRefreshCw, LuUpload } from "react-icons/lu";
import { Notice, PageHeader, useToast, Vazio } from "../../components/ui";
import { useSetting } from "../../data/storage";
import { idDoRelatorio } from "../../../../../packages/core/casos-base";
import { classificar, diaLocal, juntarCasos, painelRecorrencias, TEMAS, type CasoClassificado, type CasoPainel, type LinhaTema } from "../../../../../packages/core/recorrencias";
import {
  atualizarBaseCasos, buscarJira, carregarBaseCasos, corStatus, EVENTO_CASO, extensaoDisponivel, importarArquivoBaseCasos, statusTokenJira, urlBuscaSalesforce,
  type BaseCasos, type JiraIssueResumo,
} from "../../data/extension";
import { lerAnalisados, type Analisado } from "../../data/historico-analises";
import { radarDoPainel } from "../../../../../packages/core/radar";
import { SF_PADRAO } from "../analysis/Analysis";
import { ABRIR_PROBLEMA, definirDemo, useDemo, useProblemas } from "../../data/problemas";
import { casosDemo } from "../../data/demo";
import { Problemas } from "./Problemas";
import type { RouteId } from "../../app/routes";

const DUAS_HORAS = 2 * 3600_000;

const fmt = (n: number, casas = 0) => n.toLocaleString("pt-BR", { maximumFractionDigits: casas, minimumFractionDigits: 0 });
const diaCurto = (d: string) => { const [, m, dd] = d.split("-"); return `${dd}/${m}`; };
const diaSemana = (d: string) => { const [y, m, dd] = d.split("-").map(Number); return new Date(y, m - 1, dd).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }); };

function quando(iso: string | null): string {
  if (!iso) return "nunca";
  const d = new Date(iso);
  const hoje = diaLocal(new Date()) === diaLocal(d);
  return `${hoje ? "hoje" : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}

/** Dica flutuante dos gráficos (segue o mouse dentro do cartão). */
function useDica() {
  const [dica, setDica] = useState<{ x: number; y: number; conteudo: ReactNode } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const mostrar = (e: React.PointerEvent | React.FocusEvent, conteudo: ReactNode) => {
    const caixa = ref.current?.getBoundingClientRect();
    const alvo = (e.target as Element).getBoundingClientRect();
    if (!caixa) return;
    const x = "clientX" in e ? e.clientX : alvo.left + alvo.width / 2;
    setDica({ x: x - caixa.left, y: alvo.top - caixa.top, conteudo });
  };
  const el = dica && <div className="dg-tip" style={{ left: dica.x, top: dica.y }} role="tooltip">{dica.conteudo}</div>;
  return { ref, mostrar, esconder: () => setDica(null), el };
}

function Variacao({ atual, antes, sufixo }: { atual: number; antes: number; sufixo: string }) {
  if (!antes && !atual) return <span className="muted small">sem casos {sufixo}</span>;
  if (!antes) return <span className="dg-delta up"><LuArrowUpRight />novo {sufixo}</span>;
  const p = Math.round(((atual - antes) / antes) * 100);
  if (p === 0) return <span className="dg-delta">igual {sufixo}</span>;
  return <span className={`dg-delta ${p > 0 ? "up" : "down"}`}>{p > 0 ? <LuArrowUpRight /> : <LuArrowDownRight />}{fmt(Math.abs(p))}% {sufixo}</span>;
}

/** Colunas por dia (volume dos últimos 30 dias). Hoje fica na cor de destaque; clicar num dia abre o painel daquele dia. */
function Colunas({ dias, valores, altura = 168, sel, onSel }: { dias: string[]; valores: number[]; altura?: number; sel?: string; onSel?: (dia: string) => void }) {
  const dica = useDica();
  const max = Math.max(1, ...valores);
  const passo = max <= 4 ? 1 : Math.ceil(max / 4 / 5) * 5 || 1;
  const topo = Math.ceil(max / passo) * passo;
  const linhas = Array.from({ length: Math.floor(topo / passo) + 1 }, (_, i) => i * passo);
  return (
    <div className="dg-cols-wrap" ref={dica.ref} onPointerLeave={dica.esconder}>
      <div className="dg-cols" style={{ height: altura }}>
        {linhas.map((v) => <div key={v} className="dg-grid" style={{ bottom: `${(v / topo) * 100}%` }}><span>{v}</span></div>)}
        {valores.map((v, i) => (
          <button key={dias[i]} className={`dg-col${i === valores.length - 1 ? " hoje" : ""}${sel === dias[i] ? " sel" : ""}`} style={{ "--h": `${(v / topo) * 100}%`, "--i": i } as React.CSSProperties}
            aria-label={`${diaSemana(dias[i])}: ${v} casos. Ver o painel deste dia`} aria-pressed={sel === dias[i]}
            onClick={() => onSel?.(dias[i])}
            onPointerMove={(e) => dica.mostrar(e, <><b>{fmt(v)} casos</b><span>{i === valores.length - 1 ? "hoje" : diaSemana(dias[i])}{sel === dias[i] ? " · aberto" : " · clique para ver"}</span></>)}
            onFocus={(e) => dica.mostrar(e, <><b>{fmt(v)} casos</b><span>{diaSemana(dias[i])}</span></>)} onBlur={dica.esconder}>
            <i />
          </button>
        ))}
      </div>
      <div className="dg-axis">
        <span>{diaCurto(dias[0])}</span><span>{diaCurto(dias[Math.floor(dias.length / 2)])}</span><span>hoje</span>
      </div>
      {dica.el}
    </div>
  );
}

/** Mini gráfico de linha (sem eixo) para os cartões de número. */
function Faisca({ valores }: { valores: number[] }) {
  const max = Math.max(1, ...valores);
  const w = 120, h = 32;
  const pts = valores.map((v, i) => `${(i / Math.max(1, valores.length - 1)) * w},${h - 3 - (v / max) * (h - 6)}`);
  const ultimo = pts[pts.length - 1]?.split(",").map(Number) ?? [0, 0];
  return (
    <svg className="dg-spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <polyline points={pts.join(" ")} fill="none" stroke="currentColor" strokeWidth="1.75" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={ultimo[0]} cy={ultimo[1]} r="2.75" />
    </svg>
  );
}

/** Barras horizontais com rótulo e número (temas, canais, sellers). */
function Barras({ itens, ativo, onClick, vazio }: {
  itens: { id: string; nome: string; n: number; extra?: ReactNode; marca?: ReactNode }[];
  ativo?: string; onClick?: (id: string) => void; vazio: string;
}) {
  if (!itens.length) return <p className="muted small">{vazio}</p>;
  const max = Math.max(1, ...itens.map((x) => x.n));
  return (
    <div className="dg-bars">
      {itens.map((x, i) => {
        const conteudo = (
          <>
            <div className="dg-bar-top"><span className="dg-bar-nome">{x.nome}</span>{x.marca}<span className="spacer" /><b>{fmt(x.n)}</b></div>
            <div className="dg-bar-trilho"><i style={{ "--w": `${(x.n / max) * 100}%`, "--i": i } as React.CSSProperties} /></div>
            {x.extra && <div className="dg-bar-extra">{x.extra}</div>}
          </>
        );
        return onClick
          ? <button key={x.id} className={`dg-bar${ativo === x.id ? " on" : ""}`} onClick={() => onClick(x.id)} aria-pressed={ativo === x.id}>{conteudo}</button>
          : <div key={x.id} className="dg-bar">{conteudo}</div>;
      })}
    </div>
  );
}

/** Mapa de calor: temas × últimos 14 dias. Mais escuro = mais casos. */
function MapaCalor({ temas, dias, ultimo = "hoje" }: { temas: LinhaTema[]; dias: string[]; ultimo?: string }) {
  const dica = useDica();
  const n = dias.length;
  const linhas = temas.filter((t) => t.porDia.slice(-n).some(Boolean)).slice(0, 8);
  const max = Math.max(1, ...linhas.flatMap((t) => t.porDia.slice(-n)));
  if (!linhas.length) return <p className="muted small">Sem casos nos últimos {n} dias.</p>;
  return (
    <div className="dg-heat-wrap" ref={dica.ref} onPointerLeave={dica.esconder}>
      <div className="dg-heat" style={{ gridTemplateColumns: `minmax(120px, 170px) repeat(${n}, minmax(0, 1fr))` }}>
        {linhas.map((t, li) => (
          <div key={t.id} className="dg-heat-row" style={{ display: "contents" }}>
            <span className="dg-heat-nome" title={t.nome}>{t.nome}</span>
            {t.porDia.slice(-n).map((v, i) => (
              <span key={dias[i]} className={`dg-cell${v ? "" : " zero"}`} tabIndex={-1}
                style={{ "--a": v ? 0.14 + 0.86 * (v / max) : 0, "--i": li * 2 + i } as React.CSSProperties}
                onPointerMove={(e) => dica.mostrar(e, <><b>{t.nome}</b><span>{fmt(v)} {v === 1 ? "caso" : "casos"} · {i === n - 1 ? ultimo : diaSemana(dias[i])}</span></>)} />
            ))}
          </div>
        ))}
        <span />
        {dias.map((d, i) => <span key={d} className="dg-heat-dia">{i === n - 1 ? ultimo : i % 2 === (n - 1) % 2 ? diaCurto(d).slice(0, 2) : ""}</span>)}
      </div>
      <div className="dg-heat-legenda"><span>menos</span>{[0.14, 0.35, 0.57, 0.78, 1].map((a) => <i key={a} style={{ "--a": a } as React.CSSProperties} />)}<span>mais</span></div>
      {dica.el}
    </div>
  );
}

export function Diagnostics({ go }: { go: (r: RouteId) => void }) {
  const toast = useToast();
  const [sfBase] = useSetting("sf.base", SF_PADRAO);
  const [relatorio] = useSetting("sf.relatorio", "");
  const [base, setBase] = useState<BaseCasos | null>(null);
  const [analisados, setAnalisados] = useState<Analisado[]>(() => lerAnalisados());
  const [ext, setExt] = useState(false);
  const [jiraOk, setJiraOk] = useState(false);
  const [atualizando, setAtualizando] = useState<string | null>(null);
  const [tema, setTema] = useState<string | null>(null);
  const [hoje, setHoje] = useState(() => diaLocal(new Date()));
  const [diaSel, setDiaSel] = useState<string | null>(null); // dia clicado no gráfico; null = hoje
  const demo = useDemo();
  const problemas = useProblemas();
  const [aba, setAba] = useState<"geral" | "problemas">(() => { try { return window.sessionStorage.getItem(ABRIR_PROBLEMA) ? "problemas" : "geral"; } catch { return "geral"; } });
  const [jira, setJira] = useState<Record<string, { carregando: boolean; erro?: string; issues?: JiraIssueResumo[]; urlBusca?: string }>>({});

  useEffect(() => {
    void carregarBaseCasos().then(setBase);
    void extensaoDisponivel().then(setExt);
    void Promise.all([extensaoDisponivel(), statusTokenJira()]).then(([e, t]) => setJiraOk(e || t));
    const novoCaso = () => setAnalisados(lerAnalisados());
    window.addEventListener(EVENTO_CASO, novoCaso);
    const virada = window.setInterval(() => setHoje(diaLocal(new Date())), 60_000);
    return () => { window.removeEventListener(EVENTO_CASO, novoCaso); window.clearInterval(virada); };
  }, []);

  const atualizar = async (silencioso = false) => {
    const id = idDoRelatorio(relatorio);
    if (!id) { if (!silencioso) go("settings"); return; }
    setAtualizando("Baixando o relatório do Salesforce…");
    try {
      const r = await atualizarBaseCasos(sfBase, id);
      setBase(await carregarBaseCasos());
      if (!silencioso) toast(`Base atualizada: ${fmt(r.total)} casos PLUGG.TO.`);
    } catch (e) {
      if (!silencioso) toast((e as Error).message);
    } finally {
      setAtualizando(null);
    }
  };
  const importar = async (arquivo: File) => {
    setAtualizando(`Lendo ${arquivo.name}…`);
    try {
      const r = await importarArquivoBaseCasos(arquivo);
      setBase(await carregarBaseCasos());
      toast(`Base importada: ${fmt(r.total)} casos PLUGG.TO.`);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setAtualizando(null);
    }
  };

  // "Hoje" só vale com a base recente: com a extensão e o relatório configurado, atualiza sozinha se tiver mais de 2 h.
  useEffect(() => {
    if (!base || !ext || !idDoRelatorio(relatorio) || atualizando) return;
    const idade = base.atualizadoEm ? Date.now() - new Date(base.atualizadoEm).getTime() : Infinity;
    if (idade > DUAS_HORAS) void atualizar(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base?.atualizadoEm, ext, relatorio]);

  const casos = useMemo<CasoClassificado[]>(() => {
    if (demo) return classificar(casosDemo());
    const daBase: CasoPainel[] = (base?.casos ?? []).map((c) => ({
      numero: c.numero, id: c.id, assunto: c.assunto, descricao: c.descricao, status: c.status, conta: c.conta, abertura: c.abertura, origem: "base",
    }));
    return classificar(juntarCasos(daBase, analisados));
  }, [base, analisados, demo]);
  // O gráfico de colunas fica sempre nos 30 dias até hoje; o resto do painel mostra o dia escolhido como se fosse hoje.
  const dia = diaSel && diaSel < hoje ? diaSel : hoje;
  const ehHoje = dia === hoje;
  const noDia = ehHoje ? "hoje" : `em ${diaCurto(dia)}`;
  const pHoje = useMemo(() => painelRecorrencias(casos, hoje, 30), [casos, hoje]);
  const radar = useMemo(() => radarDoPainel(pHoje), [pHoje]);
  const p = useMemo(() => (ehHoje ? pHoje : painelRecorrencias(casos, dia, 30)), [casos, dia, ehHoje, pHoje]);
  const ate7 = ehHoje ? "7 dias" : `até ${diaCurto(dia)}`;
  const mudarDia = (d: string | null) => setDiaSel(d && d < hoje ? d : null);
  const andar = (n: number) => { const i = pHoje.janela.indexOf(dia) + n; if (i >= 0 && i < pHoje.janela.length) mudarDia(pHoje.janela[i]); };

  const temasHoje = p.temas.filter((t) => t.hoje > 0);
  const lider = temasHoje[0];
  const picos = p.temas.filter((t) => t.pico);
  const temaAtivo = p.temas.find((t) => t.id === tema) ?? lider ?? p.temas[0];
  const casosTema = useMemo(() => {
    if (!temaAtivo) return [];
    const doTema = casos.filter((c) => c.tema === temaAtivo.id && p.janela.includes(c.dia));
    return doTema.sort((a, b) => (a.dia === b.dia ? 0 : a.dia < b.dia ? 1 : -1)).slice(0, 8);
  }, [casos, temaAtivo, p.janela]);
  const anteriores7 = p.porDia.slice(-8, -1);
  const media7 = anteriores7.reduce((s, n) => s + n, 0) / 7;

  // Jira PLUGG: issues do tema selecionado (e do canal que mais aparece nele hoje).
  const termosTema = useMemo(() => {
    if (!temaAtivo) return "";
    const def = TEMAS.find((t) => t.id === temaAtivo.id);
    const canais = new Map<string, number>();
    casos.filter((c) => c.tema === temaAtivo.id && c.dia === dia && c.canal).forEach((c) => canais.set(c.canal, (canais.get(c.canal) ?? 0) + 1));
    const canal = [...canais.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
    return [def?.termos ?? temaAtivo.nome, canal].filter(Boolean).join(" ");
  }, [temaAtivo, casos, dia]);
  useEffect(() => {
    if (!jiraOk || !termosTema || jira[termosTema]) return;
    setJira((j) => ({ ...j, [termosTema]: { carregando: true } }));
    buscarJira(termosTema)
      .then((r) => setJira((j) => ({ ...j, [termosTema]: { carregando: false, issues: r.issues.slice(0, 5), urlBusca: r.urlBusca } })))
      .catch((e) => setJira((j) => ({ ...j, [termosTema]: { carregando: false, erro: (e as Error).message } })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jiraOk, termosTema]);
  const jiraTema = jira[termosTema];

  const linkCaso = (c: CasoClassificado) => (c.id ? `${sfBase.replace(/\/$/, "")}/lightning/r/Case/${c.id}/view` : urlBuscaSalesforce(sfBase, c.numero));
  const nBase = base?.casos.length ?? 0;
  const nAnalisadosHoje = analisados.filter((a) => diaLocal(new Date(a.analisadoEm)) === hoje).length;

  const acoes = (
    <div className="row">
      {atualizando && <span className="muted small row"><LuLoader className="spin" />{atualizando}</span>}
      <label className="btn sm ghost" title="Relatório exportado do Salesforce (.csv ou .xlsx)">
        <LuUpload />Importar relatório
        <input type="file" accept=".csv,.xlsx,.txt" hidden disabled={!!atualizando} onChange={(e) => { const f = e.target.files?.[0]; if (f) void importar(f); e.target.value = ""; }} />
      </label>
      {ext && idDoRelatorio(relatorio) && <button className="btn sm" disabled={!!atualizando} onClick={() => void atualizar()}><LuRefreshCw />Atualizar agora</button>}
    </div>
  );

  const faixaDemo = demo && (
    <div className="demo-faixa" role="status"><b>Demonstração</b><span>Dados fictícios só nesta janela: nada é gravado nem se mistura com a base real.</span>
      <span className="spacer" /><button className="btn sm" onClick={() => definirDemo(false)}>Sair da demonstração</button></div>
  );
  const abas = (
    <div className="filtro dg-abas" role="tablist" aria-label="Visões de recorrências">
      <button role="tab" aria-selected={aba === "geral"} className={aba === "geral" ? "on" : ""} onClick={() => setAba("geral")}>Visão geral</button>
      <button role="tab" aria-selected={aba === "problemas"} className={aba === "problemas" ? "on" : ""} onClick={() => setAba("problemas")}>Problemas recorrentes<span>{problemas.length}</span></button>
    </div>
  );

  if (base && !casos.length) {
    return (
      <>
        <PageHeader title="Recorrências" subtitle="Quantos casos chegam por dia, quais temas se repetem e quais problemas voltam." actions={acoes} />
        <Vazio icon={<LuChartColumn />} titulo="Ainda não há casos para montar o painel"
          acao={<div className="row" style={{ justifyContent: "center" }}><button className="btn primary" onClick={() => go("settings")}>Configurar o relatório</button>
            <button className="btn" onClick={() => definirDemo(true)}>Ver demonstração</button></div>}>
          O painel mostra casos por dia, os temas que mais se repetem e os sinais do Radar. Ele se alimenta de três fontes, todas deste computador:
          <ol className="vazio-passos">
            <li>a base de casos PLUGG.TO (relatório do Salesforce, em Configurações);</li>
            <li>um arquivo exportado do Salesforce, em “Importar relatório” acima;</li>
            <li>os chamados que você analisa na Análise de chamados.</li>
          </ol>
        </Vazio>
      </>
    );
  }

  return (
    <div className="dg">
      <PageHeader title="Recorrências" subtitle="Volume por dia, temas que se repetem e problemas acompanhados até a causa, com os bugs do Jira de cada tema." actions={acoes} />
      {faixaDemo}
      {abas}
      {aba === "problemas" ? <Problemas casos={casos} hoje={hoje} go={go} sfBase={sfBase} demo={demo} /> : <>

      <div className="dg-fonte">
        <span className={`dot${base?.atualizadoEm && Date.now() - new Date(base.atualizadoEm).getTime() < DUAS_HORAS ? " green" : ""}`} />
        <span>Base PLUGG.TO · <b>{fmt(nBase)}</b> casos · atualizada {quando(base?.atualizadoEm ?? null)}</span>
        {analisados.length > 0 && <span>· <b>{fmt(nAnalisadosHoje)}</b> analisados hoje no app</span>}
        {base?.atualizadoEm && Date.now() - new Date(base.atualizadoEm).getTime() > DUAS_HORAS && !atualizando && (
          <span className="dg-velha">os números de hoje podem estar incompletos</span>
        )}
      </div>

      <section className="db-sec dg-radar" aria-labelledby="radar-tit">
        <header className="db-sec-head">
          <h2 id="radar-tit">Radar</h2>
          <span className="muted small">sinais calculados com {fmt(radar.base.casos)} casos em {radar.base.diasComCasos} de {radar.base.dias} dias; sem IA e sem apontar causa</span>
        </header>
        {!radar.suficiente
          ? <p className="tabela-vazia">{radar.motivo} Importe o relatório do Salesforce ou analise mais chamados no app para o radar ter base.</p>
          : radar.sinais.length === 0
            ? <p className="tabela-vazia">Nenhum sinal fora do normal: sem pico de tema hoje, sem alta na semana, sem canal ou conta concentrando os casos.</p>
            : <ul className="db-pend">
                {radar.sinais.map((s) => (
                  <li key={`${s.tipo}-${s.titulo}`}>
                    <span className={`db-pend-pt ${s.tom}`} aria-hidden="true" />
                    <span className="db-pend-txt"><b>{s.titulo}</b><small>{s.detalhe}</small></span>
                  </li>
                ))}
              </ul>}
      </section>

      {!ehHoje && (
        <div className="dg-dia" role="status">
          <span>Mostrando <b>{diaSemana(dia)}</b> como se fosse hoje.</span>
          <span className="spacer" />
          <button className="btn sm ghost" onClick={() => andar(-1)} disabled={pHoje.janela.indexOf(dia) <= 0}><LuChevronLeft />Dia anterior</button>
          <button className="btn sm ghost" onClick={() => andar(1)}>Próximo dia<LuChevronRight /></button>
          <button className="btn sm" onClick={() => mudarDia(null)}>Voltar para hoje</button>
        </div>
      )}

      {/* Números do dia */}
      <div className="dg-kpis" key={dia}>
        <div className="dg-kpi">
          <span className="label">Casos {noDia}</span>
          <strong className="dg-num">{fmt(p.hoje)}</strong>
          <Variacao atual={p.hoje} antes={media7} sufixo="vs média 7 dias" />
        </div>
        <div className="dg-kpi">
          <span className="label">Tema que mais chegou {noDia}</span>
          {lider ? (
            <>
              <strong className="dg-num dg-num-txt">{lider.nome}</strong>
              <span className="small"><b>{fmt(lider.hoje)}</b> {lider.hoje === 1 ? "caso" : "casos"} {noDia} · média {fmt(lider.mediaDia, 1)}/dia</span>
            </>
          ) : <><strong className="dg-num dg-num-txt muted">—</strong><span className="muted small">{ehHoje ? "nenhum caso hoje ainda" : "nenhum caso neste dia"}</span></>}
        </div>
        <div className="dg-kpi">
          <span className="label">{ehHoje ? "Últimos 7 dias" : `7 dias até ${diaCurto(dia)}`}</span>
          <div className="row" style={{ alignItems: "flex-end", flexWrap: "nowrap" }}>
            <strong className="dg-num">{fmt(p.semana)}</strong>
            <Faisca valores={p.porDia.slice(-14)} />
          </div>
          <Variacao atual={p.semana} antes={p.semanaAnterior} sufixo="vs 7 dias antes" />
        </div>
        <div className={`dg-kpi${picos.length ? " alerta" : ""}`}>
          <span className="label">Temas em alta {noDia}</span>
          <strong className="dg-num">{fmt(picos.length)}</strong>
          <span className="small">{picos.length ? picos.slice(0, 2).map((t) => t.nome).join(" · ") : <span className="muted">nada fora do normal</span>}</span>
        </div>
      </div>

      <div className="dg-grid-main">
        <section className="card">
          <div className="row"><h2>{ehHoje ? "Hoje" : diaSemana(dia)}, por tema</h2><span className="spacer" /><span className="muted small">clique para ver os casos e o Jira</span></div>
          <p className="card-sub">Casos do mesmo tema que chegaram {noDia}. “Em alta” = pelo menos 3 e o dobro da média diária.</p>
          <div style={{ marginTop: 18 }}>
            <Barras ativo={temaAtivo?.id} onClick={setTema} vazio={ehHoje ? "Nenhum caso aberto hoje até agora." : "Nenhum caso aberto neste dia."}
              itens={temasHoje.map((t) => ({
                id: t.id, nome: t.nome, n: t.hoje,
                marca: t.pico ? <span className="badge amber"><LuFlame />em alta</span> : undefined,
                extra: <>média {fmt(t.mediaDia, 1)}/dia · {fmt(t.periodo)} em 30 dias</>,
              }))} />
          </div>
        </section>
        <section className="card">
          <div className="row"><h2>Casos por dia</h2><span className="spacer" /><span className="muted small mono">30 dias</span></div>
          <p className="card-sub">Média de {fmt(pHoje.mediaDia, 1)} por dia antes de hoje. Clique num dia para ver o painel dele{pHoje.semData ? ` · ${fmt(pHoje.semData)} casos sem data de abertura ficaram de fora` : ""}.</p>
          <div style={{ marginTop: 18 }}><Colunas dias={pHoje.janela} valores={pHoje.porDia} altura={300} sel={ehHoje ? undefined : dia} onSel={(d) => mudarDia(d === dia ? null : d)} /></div>
        </section>
      </div>

      {temaAtivo && (
        <section className="card dg-detalhe" key={temaAtivo.id}>
          <div className="row">
            <div>
              <span className="label" style={{ marginBottom: 4 }}>Tema</span>
              <h2 className="dg-detalhe-titulo">{temaAtivo.nome}</h2>
            </div>
            <span className="spacer" />
            <div className="dg-mini"><b>{fmt(temaAtivo.hoje)}</b><span>{ehHoje ? "hoje" : diaCurto(dia)}</span></div>
            <div className="dg-mini"><b>{fmt(temaAtivo.porDia.slice(-7).reduce((s, n) => s + n, 0))}</b><span>7 dias</span></div>
            <div className="dg-mini"><b>{fmt(temaAtivo.periodo)}</b><span>30 dias</span></div>
          </div>
          <div className="dg-detalhe-grid">
            <div>
              <span className="label">Últimos casos</span>
              <div className="dg-casos">
                {casosTema.map((c) => (
                  <a key={`${c.origem}-${c.numero || c.assunto}`} className="dg-caso" href={linkCaso(c)} target="_blank" rel="noreferrer">
                    <span className="mono dg-caso-num">{c.numero || "—"}</span>
                    <span className="dg-caso-txt"><b>{c.assunto || "(sem assunto)"}</b><small>{[c.conta, c.canal, c.dia === hoje ? "hoje" : diaCurto(c.dia)].filter(Boolean).join(" · ")}</small></span>
                    {c.origem === "analise" && <span className="badge blue">analisado</span>}
                    {c.status && <span className={`badge ${corStatus(c.status)}`}>{c.status}</span>}
                  </a>
                ))}
                {!casosTema.length && <p className="muted small">Sem casos deste tema nos últimos 30 dias.</p>}
              </div>
            </div>
            <div>
              <div className="row"><span className="label">Bugs no Jira PLUGG</span><span className="spacer" />
                {jiraTema?.urlBusca && <a className="small" href={jiraTema.urlBusca} target="_blank" rel="noreferrer">abrir busca <LuExternalLink /></a>}</div>
              {!jiraOk && <p className="muted small">Conecte a extensão ou salve o token do Jira em Configurações para ver as issues deste tema.</p>}
              {jiraTema?.carregando && <p className="muted small row"><LuLoader className="spin" />Pesquisando “{termosTema}” no Jira…</p>}
              {jiraTema?.erro && <Notice tone="amber">{jiraTema.erro}</Notice>}
              {jiraTema?.issues?.length === 0 && <p className="muted small">Nenhuma issue encontrada para “{termosTema}”.</p>}
              <div className="dg-casos">
                {jiraTema?.issues?.map((i) => (
                  <a key={i.key} className="dg-caso" href={i.url} target="_blank" rel="noreferrer">
                    <span className="mono dg-caso-num">{i.key}</span>
                    <span className="dg-caso-txt"><b>{i.titulo}</b><small>{[i.tipo, i.versoes.length ? `corrigido em ${i.versoes.join(", ")}` : ""].filter(Boolean).join(" · ")}</small></span>
                    <span className={`badge ${corStatus(i.status)}`}>{i.status}</span>
                  </a>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {p.casosHoje.length > 0 && (
        <section className="card dg-dia-casos" key={`casos-${dia}`}>
          <div className="row"><h2>Todos os casos {ehHoje ? "de hoje" : `de ${diaSemana(dia)}`}</h2><span className="spacer" /><span className="muted small mono">{fmt(p.casosHoje.length)}</span></div>
          <div className="dg-casos dg-casos-rolagem">
            {[...p.casosHoje].sort((a, b) => a.temaNome.localeCompare(b.temaNome) || a.numero.localeCompare(b.numero)).map((c) => (
              <a key={`${c.origem}-${c.numero || c.assunto}`} className="dg-caso" href={linkCaso(c)} target="_blank" rel="noreferrer">
                <span className="mono dg-caso-num">{c.numero || "—"}</span>
                <span className="dg-caso-txt"><b>{c.assunto || "(sem assunto)"}</b><small>{[c.temaNome, c.conta, c.canal].filter(Boolean).join(" · ")}</small></span>
                {c.origem === "analise" && <span className="badge blue">analisado</span>}
                {c.status && <span className={`badge ${corStatus(c.status)}`}>{c.status}</span>}
              </a>
            ))}
          </div>
        </section>
      )}

      <div className="dg-grid-3">
        <section className="card">
          <div className="row"><h2>Recorrência por tema</h2><span className="spacer" /><span className="muted small mono">{ehHoje ? "14 dias" : `14 dias até ${diaCurto(dia)}`}</span></div>
          <p className="card-sub">Cada quadrado é um dia. Passe o mouse para ver quantos casos.</p>
          <div style={{ marginTop: 18 }}><MapaCalor temas={p.temas} dias={p.janela.slice(-14)} ultimo={ehHoje ? "hoje" : diaCurto(dia)} /></div>
        </section>
        <section className="card">
          <div className="row"><h2>Canais</h2><span className="spacer" /><span className="muted small mono">{ate7}</span></div>
          <p className="card-sub">Marketplace citado no assunto ou na descrição.</p>
          <div style={{ marginTop: 18 }}>
            <Barras vazio="Nenhum canal citado nos casos da semana." itens={p.canaisSemana.slice(0, 6).map((c) => ({ id: c.nome, nome: c.nome, n: c.n }))} />
          </div>
        </section>
        <section className="card">
          <div className="row"><h2>Sellers que voltaram</h2><span className="spacer" /><span className="muted small mono">{ate7}</span></div>
          <p className="card-sub">Contas com 2 ou mais casos na semana.</p>
          <div style={{ marginTop: 18 }}>
            <Barras vazio="Nenhuma conta abriu mais de um caso na semana." itens={p.contasSemana.slice(0, 6).map((c) => ({ id: c.nome, nome: c.nome, n: c.n }))} />
          </div>
        </section>
      </div>
      </>}
    </div>
  );
}
