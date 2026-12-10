/**
 * Problemas recorrentes (aba de Recorrências): transforma chamados repetidos em problemas acompanháveis.
 * Inspiração: Grafana OnCall (situação, histórico, frequência) e o layout analítico do Scrolltide (régua de
 * números, gráfico de frequência, tabela com estado). Cada gráfico responde a uma pergunta:
 *   - Régua: "quantos problemas pedem atenção e por quê?"
 *   - Frequência (detalhe): "está piorando, melhorando ou voltou?"
 * O agrupamento é sempre por sinal concreto e mostra a prova de cada chamado.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  LuArrowDownRight, LuArrowLeft, LuArrowRight, LuArrowUpRight, LuCheck, LuExternalLink, LuEyeOff, LuFolderSearch,
  LuLink, LuMinus, LuPlus, LuRotateCcw, LuSearch, LuTrash2, LuX,
} from "react-icons/lu";
import { BotaoCopiar, useToast } from "../../components/ui";
import { TEMAS, type CasoClassificado } from "../../../../../packages/core/recorrencias";
import {
  metricas, normalizarEndpoint, normalizarMensagem, novoProblema, ocorrenciasDoProblema, PRIORIDADES, relatorioProblema, relevancia, ROTULO_CRITERIO, ROTULO_NOTA, SITUACOES_PROBLEMA,
  sugerirAgrupamentos, type Criterio, type Metricas, type Ocorrencia, type Prioridade, type Problema, type SituacaoProblema, type Sugestao,
  type TipoCriterio, type TipoNota,
} from "../../../../../packages/core/problemas";
import { ABRIR_PROBLEMA, EVENTO_ABRIR_PROBLEMA, apagarProblema, comNota, comSituacao, salvarProblema, useProblemas } from "../../data/problemas";
import { registrarAtividade } from "../../data/atividade";
import { criarSessaoRapida, pedirSessao } from "../../data/sessoes-analise";
import { urlBuscaSalesforce } from "../../data/extension";
import { uid } from "../../data/storage";
import type { RouteId } from "../../app/routes";

const fmt = (n: number, casas = 0) => n.toLocaleString("pt-BR", { maximumFractionDigits: casas, minimumFractionDigits: 0 });
const br = (d: string) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "—");
export const nomeTema = (id: string) => TEMAS.find((t) => t.id === id)?.nome ?? (id === "outros" ? "Outros" : id);
const valorCrit = (k: Criterio) => (k.tipo === "tema" ? nomeTema(k.valor) : k.valor);
const IGNORADAS = "n1toolbox:recorrencias.ignoradas";

export const TOM_SITUACAO: Record<SituacaoProblema, string> = { aberto: "amber", investigando: "accent", causa: "blue", monitorando: "neutral", resolvido: "green" };

function lerIgnoradas(): string[] { try { return JSON.parse(window.localStorage.getItem(IGNORADAS) || "[]"); } catch { return []; } }

function dataLimite(hoje: string, dias: number) {
  const [y, m, d] = hoje.split("-").map(Number);
  const x = new Date(y, m - 1, d - dias + 1);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}

/**
 * Agrupamentos que ainda valem conferir: no período, fora de problemas registrados com os mesmos critérios
 * e sem repetir um conjunto de chamados que já está inteiro num problema (achado por outro sinal).
 */
export function sugestoesAbertas(casos: CasoClassificado[], problemas: Problema[], calc: ProblemaCalculado[], hoje: string, periodo = 30) {
  const desde = dataLimite(hoje, periodo);
  const conjuntos = calc.map(({ oc }) => new Set(oc.map((o) => o.caso.numero)));
  const coberta = (s: Sugestao<CasoClassificado>) => conjuntos.some((c) => s.ocorrencias.every((o) => c.has(o.caso.numero)));
  const ignoradas = lerIgnoradas();
  return sugerirAgrupamentos(casos.filter((c) => c.dia >= desde && c.dia <= hoje), problemas, 20).filter((s) => !coberta(s) && !ignoradas.includes(s.chave));
}

export interface ProblemaCalculado { p: Problema; oc: Ocorrencia<CasoClassificado>[]; m: Metricas; rel: number }

/** Problemas com ocorrências e métricas calculadas (o Início usa o mesmo cálculo). */
export function calcularProblemas(problemas: Problema[], casos: CasoClassificado[], hoje: string, janela = 30): ProblemaCalculado[] {
  return problemas.map((p) => {
    const oc = ocorrenciasDoProblema(p, casos);
    const m = metricas(oc.map((o) => o.caso.dia), hoje, p.resolvidoEm, janela);
    return { p, oc, m, rel: relevancia(p, m) };
  }).sort((a, b) => b.rel - a.rel || b.m.total - a.m.total);
}

export function Tendencia({ m }: { m: Metricas }) {
  if (m.tendencia === "subindo") return <span className="pr-tend up" title="Pelo menos 3 casos na semana e 50% acima da semana anterior"><LuArrowUpRight />{m.variacao === null ? "nova" : `+${fmt(m.variacao)}%`}</span>;
  if (m.tendencia === "caindo") return <span className="pr-tend down"><LuArrowDownRight />{fmt(m.variacao ?? 0)}%</span>;
  if (m.tendencia === "estavel") return <span className="pr-tend"><LuMinus />estável</span>;
  return <span className="pr-tend muted">sem casos</span>;
}

/** Mini histograma diário (sem eixo) para tabelas. */

/** Módulo afetado: o tema do critério, ou o tema que mais aparece nos chamados do problema. */
export function moduloDoProblema(p: Problema, oc: Ocorrencia<CasoClassificado>[]): string {
  const k = p.criterios.find((x) => x.tipo === "tema");
  if (k) return nomeTema(k.valor);
  const conta = new Map<string, number>();
  oc.forEach((o) => conta.set(o.caso.tema, (conta.get(o.caso.tema) ?? 0) + 1));
  const top = [...conta.entries()].sort((a, b) => b[1] - a[1])[0];
  return top ? nomeTema(top[0]) : "—";
}

type Visao = "ativos" | "alta" | "voltaram" | "resolvidos" | "todos";

export function Problemas({ casos, hoje, go, sfBase, demo }: { casos: CasoClassificado[]; hoje: string; go: (r: RouteId) => void; sfBase: string; demo: boolean }) {
  const toast = useToast();
  const problemas = useProblemas();
  const [sel, setSel] = useState<string | null>(() => { try { return window.sessionStorage.getItem(ABRIR_PROBLEMA); } catch { return null; } });
  useEffect(() => {
    try { window.sessionStorage.removeItem(ABRIR_PROBLEMA); } catch { /* ok */ }
    // pedido vindo da Command Palette ou do Início com a tela já aberta
    const abrir = (e: Event) => { const id = (e as CustomEvent<string>).detail; if (id) setSel(id); try { window.sessionStorage.removeItem(ABRIR_PROBLEMA); } catch { /* ok */ } };
    window.addEventListener(EVENTO_ABRIR_PROBLEMA, abrir);
    return () => window.removeEventListener(EVENTO_ABRIR_PROBLEMA, abrir);
  }, []);
  const [busca, setBusca] = useState("");
  const [visao, setVisao] = useState<Visao>("ativos");
  const [periodo, setPeriodo] = useState(30);
  const [tema, setTema] = useState("");
  const [ignoradas, setIgnoradas] = useState<string[]>(lerIgnoradas);
  const [novo, setNovo] = useState<{ titulo: string; tipo: TipoCriterio; valor: string; chamados: string } | null>(null);

  const calc = useMemo(() => calcularProblemas(problemas, casos, hoje, periodo), [problemas, casos, hoje, periodo]);
  const sugestoes = useMemo(() => sugestoesAbertas(casos, problemas, calc, hoje, periodo).filter((s) => !ignoradas.includes(s.chave)).slice(0, 6),
    [casos, problemas, calc, hoje, periodo, ignoradas]);
  const temasUsados = useMemo(() => [...new Set(casos.map((c) => c.tema))].map((id) => ({ id, nome: nomeTema(id) })).sort((a, b) => a.nome.localeCompare(b.nome)), [casos]);

  const naVisao = (v: Visao) => calc.filter(({ p, m }) => v === "todos" ? true : v === "resolvidos" ? p.situacao === "resolvido"
    : v === "alta" ? p.situacao !== "resolvido" && m.tendencia === "subindo" : v === "voltaram" ? m.voltou > 0 : p.situacao !== "resolvido" || m.voltou > 0);
  const q = busca.trim().toLowerCase().replace(/^#/, "");
  const visiveis = naVisao(visao).filter(({ p, oc }) => {
    if (tema && !p.criterios.some((k) => k.tipo === "tema" && k.valor === tema) && !oc.some((o) => o.caso.tema === tema)) return false;
    if (q && !`${p.titulo} ${p.descricao} ${p.criterios.map(valorCrit).join(" ")}`.toLowerCase().includes(q) && !oc.some((o) => o.caso.numero.toLowerCase().includes(q))) return false;
    return true;
  });
  const VISOES: { id: Visao; rotulo: string }[] = [
    { id: "ativos", rotulo: "Ativos" }, { id: "alta", rotulo: "Em alta" }, { id: "voltaram", rotulo: "Voltaram" }, { id: "resolvidos", rotulo: "Resolvidos" }, { id: "todos", rotulo: "Todos" },
  ];

  const registrar = (s: Sugestao<CasoClassificado>) => {
    const p = novoProblema({ titulo: s.titulo.replace(/^“|”$/g, ""), descricao: s.motivo, criterios: s.criterios }, uid());
    salvarProblema(comNota(p, "observacao", `No registro: ${s.motivo}`), `Problema registrado: ${p.titulo}`);
    setSel(p.id);
    toast("Problema registrado. Confira os chamados e a prova de cada vínculo.");
  };
  const ignorar = (s: Sugestao<CasoClassificado>) => {
    const l = [...ignoradas, s.chave];
    setIgnoradas(l);
    try { window.localStorage.setItem(IGNORADAS, JSON.stringify(l)); } catch { /* ok */ }
  };
  const criarManual = () => {
    if (!novo) return;
    const v = novo.valor.trim();
    const criterios: Criterio[] = v ? [{ tipo: novo.tipo, valor: novo.tipo === "codigo" && /^\d{3}$/.test(v) ? `HTTP ${v}` : novo.tipo === "endpoint" ? normalizarEndpoint(v) : novo.tipo === "mensagem" ? normalizarMensagem(v) : v }] : [];
    const incluidos = novo.chamados.split(/[\s,;]+/).map((x) => x.replace(/^#/, "")).filter(Boolean);
    if (!criterios.length && !incluidos.length) { toast("Informe um critério ou pelo menos um chamado."); return; }
    const p = novoProblema({ titulo: novo.titulo || (criterios[0] ? valorCrit(criterios[0]) : `Chamados ${incluidos.join(", ")}`), criterios, incluidos }, uid());
    salvarProblema(p, `Problema registrado: ${p.titulo}`);
    setNovo(null); setSel(p.id);
  };

  const atual = calc.find((x) => x.p.id === sel);
  if (atual) return <Detalhe key={atual.p.id} c={atual} fechar={() => setSel(null)} go={go} sfBase={sfBase} demo={demo} hoje={hoje} />;

  return (
    <div className="pr">
      <div className="pr-filtros" role="search">
        <div className="filtro" role="tablist" aria-label="Situação dos problemas">
          {VISOES.map((v) => (
            <button key={v.id} role="tab" aria-selected={visao === v.id} className={visao === v.id ? "on" : ""} onClick={() => setVisao(v.id)}>
              {v.rotulo}<span>{naVisao(v.id).length}</span></button>
          ))}
        </div>
        <label className="pr-busca"><LuSearch /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Problema, código ou nº do chamado" aria-label="Buscar problemas" /></label>
        <select className="select sm" value={tema} onChange={(e) => setTema(e.target.value)} aria-label="Módulo">
          <option value="">Todos os módulos</option>{temasUsados.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
        </select>
        <select className="select sm" value={periodo} onChange={(e) => setPeriodo(Number(e.target.value))} aria-label="Período">
          <option value={7}>7 dias</option><option value={30}>30 dias</option><option value={90}>90 dias</option>
        </select>
        <span className="spacer" />
        <button className="btn sm" onClick={() => setNovo({ titulo: "", tipo: "codigo", valor: "", chamados: "" })}><LuPlus />Registrar problema</button>
      </div>

      {novo && (
        <section className="pr-novo" aria-label="Registrar problema">
          <input className="input" autoFocus placeholder="Título (ex.: Token da Shopee recusado)" value={novo.titulo} onChange={(e) => setNovo({ ...novo, titulo: e.target.value })} />
          <div className="pr-novo-linha">
            <select className="select" value={novo.tipo} onChange={(e) => setNovo({ ...novo, tipo: e.target.value as TipoCriterio, valor: "" })} aria-label="Agrupar por">
              {(["codigo", "endpoint", "mensagem", "tema", "canal"] as TipoCriterio[]).map((t) => <option key={t} value={t}>{ROTULO_CRITERIO[t]}</option>)}
            </select>
            {novo.tipo === "tema"
              ? <select className="select" value={novo.valor} onChange={(e) => setNovo({ ...novo, valor: e.target.value })} aria-label="Tema">
                  <option value="">Escolha o módulo</option>{TEMAS.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}</select>
              : <input className="input mono" value={novo.valor} onChange={(e) => setNovo({ ...novo, valor: e.target.value })} aria-label="Valor do critério"
                  placeholder={novo.tipo === "codigo" ? "401, 429 ou INVALID_TOKEN" : novo.tipo === "endpoint" ? "/api/v2/orders/:id" : novo.tipo === "canal" ? "Shopee" : "texto da mensagem"} />}
            <input className="input mono" value={novo.chamados} onChange={(e) => setNovo({ ...novo, chamados: e.target.value })} placeholder="chamados (opcional): 1234, 5678" aria-label="Chamados" />
          </div>
          <p className="muted small">Entra todo chamado com esse sinal no assunto ou na descrição, mais os números informados. Você confere e tira o que não for.</p>
          <div className="row"><span className="spacer" /><button className="btn sm ghost" onClick={() => setNovo(null)}>Cancelar</button><button className="btn sm primary" onClick={criarManual}>Registrar</button></div>
        </section>
      )}

      <div className="tabela pr-tabela" role="table" aria-label="Problemas recorrentes">
        <div className="tabela-cab pr-grade" role="row">
          <span role="columnheader">Problema</span><span role="columnheader">Módulo</span><span role="columnheader">Status</span>
          <span role="columnheader" className="dir">Ocorrências</span><span role="columnheader">Tendência</span><span role="columnheader" className="dir">Última</span>
        </div>
        {visiveis.length === 0 && (
          <p className="tabela-vazia">
            {problemas.length ? "Nenhum problema nesta visão." : "Nenhum problema registrado ainda. Confira os agrupamentos abaixo e registre os que forem o mesmo problema, ou registre à mão."}
          </p>
        )}
        {visiveis.map(({ p, oc, m }) => (
          <div key={p.id} role="row" tabIndex={0} className="tabela-linha pr-grade clicavel" onClick={() => setSel(p.id)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSel(p.id); } }}>
            <span role="cell" className="pr-tit">
              <b>{p.titulo}</b>
              <small>{p.criterios.length ? p.criterios.map((k) => `${ROTULO_CRITERIO[k.tipo]}: ${valorCrit(k)}`).join(" + ") : "chamados vinculados à mão"}</small>
            </span>
            <span role="cell" className="small">{moduloDoProblema(p, oc)}</span>
            <span role="cell"><span className={`estado ${TOM_SITUACAO[p.situacao]}`}>{SITUACOES_PROBLEMA[p.situacao]}</span></span>
            <span role="cell" className="dir mono">{fmt(m.porDia.reduce((s, n) => s + n, 0))}</span>
            <span role="cell">{m.voltou > 0 ? <span className="pr-tend voltou"><LuRotateCcw />voltou</span> : <Tendencia m={m} />}</span>
            <span role="cell" className="dir muted small">{m.ultima ? (m.diasDesdeUltima === 0 ? "hoje" : m.diasDesdeUltima === 1 ? "ontem" : `há ${m.diasDesdeUltima} d`) : "—"}</span>
          </div>
        ))}
      </div>

      <section className="pr-sug" aria-labelledby="sug-tit">
        <header className="db-sec-head"><h2 id="sug-tit">Para conferir</h2>
          <span className="muted small">Chamados com o mesmo código, endpoint ou mensagem de erro (2+), ou mesmo tema e canal (3+). Nunca por palavras parecidas.</span></header>
        {sugestoes.length === 0
          ? <p className="tabela-vazia">Nenhum sinal repetido nos últimos {periodo} dias fora dos problemas já registrados.</p>
          : <ul className="pr-sug-lista">{sugestoes.map((s) => <SugestaoItem key={s.chave} s={s} registrar={() => registrar(s)} ignorar={() => ignorar(s)} />)}</ul>}
        {ignoradas.length > 0 && <button className="link-btn small" onClick={() => { setIgnoradas([]); try { window.localStorage.removeItem(IGNORADAS); } catch { /* ok */ } }}>Mostrar {ignoradas.length} ignorado{ignoradas.length > 1 ? "s" : ""}</button>}
      </section>
    </div>
  );
}

function SugestaoItem({ s, registrar, ignorar }: { s: Sugestao<CasoClassificado>; registrar: () => void; ignorar: () => void }) {
  const [aberto, setAberto] = useState(false);
  return (
    <li className="pr-sug-item">
      <div className="pr-sug-cab">
        <span className="pr-sug-ic"><LuLink /></span>
        <span className="pr-sug-txt"><b>{s.titulo}</b><small>{s.motivo}</small></span>
        <button className="link-btn small" onClick={() => setAberto((v) => !v)} aria-expanded={aberto}>{aberto ? "Ocultar provas" : `Conferir ${s.ocorrencias.length} chamados`}</button>
        <button className="btn sm" onClick={registrar}><LuPlus />Registrar</button>
        <button className="icon-btn sm" onClick={ignorar} title="Ignorar este agrupamento" aria-label="Ignorar"><LuEyeOff /></button>
      </div>
      {aberto && (
        <ul className="pr-provas">
          {s.ocorrencias.map((o) => (
            <li key={o.caso.numero || o.caso.assunto}><span className="mono">#{o.caso.numero || "—"}</span><span className="muted small">{br(o.caso.dia)}</span>
              <span className="pr-prova">{o.provas.map((x) => x.trecho).join(" · ")}</span></li>
          ))}
        </ul>
      )}
    </li>
  );
}

/* Detalhe ------------------------------------------------------------------------------------------- */
function Detalhe({ c, fechar, go, sfBase, demo, hoje }: { c: ProblemaCalculado; fechar: () => void; go: (r: RouteId) => void; sfBase: string; demo: boolean; hoje: string }) {
  const toast = useToast();
  const { p, oc, m } = c;
  const [notaTipo, setNotaTipo] = useState<TipoNota>("observacao");
  const [nota, setNota] = useState("");
  const [causa, setCausa] = useState(p.causaConfirmada);
  const [acoes, setAcoes] = useState(p.proximasAcoes);
  const [vincular, setVincular] = useState("");
  const [confirmarExcluir, setConfirmarExcluir] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  // Ao abrir o detalhe, o foco vai para o título (leitor de tela e teclado); Esc volta para a lista.
  useEffect(() => { titulo.current?.focus({ preventScroll: true }); window.scrollTo?.({ top: 0 }); }, [p.id]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const alvo = e.target as HTMLElement | null;
      if (e.key === "Escape" && !e.defaultPrevented && !(alvo && /^(INPUT|TEXTAREA|SELECT)$/.test(alvo.tagName))) fechar();
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [fechar]);
  const linkCaso = (x: CasoClassificado) => (x.id ? `${sfBase.replace(/\/$/, "")}/lightning/r/Case/${x.id}/view` : urlBuscaSalesforce(sfBase, x.numero));

  const mudarSituacao = (s: SituacaoProblema) => { if (s !== p.situacao) salvarProblema(comSituacao(p, s, SITUACOES_PROBLEMA[s]), `${p.titulo}: ${SITUACOES_PROBLEMA[s]}`); };
  const addNota = () => {
    if (!nota.trim()) return;
    salvarProblema(comNota(p, notaTipo, nota), `${ROTULO_NOTA[notaTipo]} registrada em ${p.titulo}`);
    setNota("");
  };
  const salvarCausa = () => {
    if (!causa.trim()) return;
    let n = comNota({ ...p, causaConfirmada: causa.trim() }, "causa", causa);
    if (p.situacao === "aberto" || p.situacao === "investigando") n = comSituacao(n, "causa", SITUACOES_PROBLEMA.causa);
    salvarProblema(n, `Causa confirmada em ${p.titulo}`);
    toast("Causa registrada como confirmada.");
  };
  const abrirInvestigacao = () => {
    if (demo) { toast("Na demonstração a investigação não é criada: os chamados são fictícios."); return; }
    const recente = oc.find((o) => o.caso.numero)?.caso;
    const numero = recente?.numero ?? "";
    const texto = [`Problema recorrente: ${p.titulo}`, `${m.total} chamados relacionados: ${oc.slice(0, 8).map((o) => `#${o.caso.numero}`).join(", ")}`,
      p.criterios.length ? `Agrupado por: ${p.criterios.map((k) => `${ROTULO_CRITERIO[k.tipo]} ${valorCrit(k)}`).join(" + ")}` : "",
      p.causaConfirmada ? `Causa confirmada: ${p.causaConfirmada}` : "Causa ainda não confirmada."].filter(Boolean).join("\n");
    const id = criarSessaoRapida(numero, texto, uid);
    let n = comNota({ ...p, investigacoes: [...new Set([...p.investigacoes, numero || id])] }, "observacao", `Investigação aberta${numero ? ` a partir do #${numero}` : ""}.`);
    if (p.situacao === "aberto") n = comSituacao(n, "investigando", SITUACOES_PROBLEMA.investigando);
    salvarProblema(n, `Investigação aberta a partir de ${p.titulo}`);
    pedirSessao(id, go);
  };
  const tirar = (numero: string) => salvarProblema({ ...p, excluidos: [...new Set([...p.excluidos, numero])], incluidos: p.incluidos.filter((x) => x !== numero) }, `Chamado #${numero} retirado de ${p.titulo}`);
  const addChamado = () => {
    const ns = vincular.split(/[\s,;]+/).map((x) => x.replace(/^#/, "")).filter(Boolean);
    if (!ns.length) return;
    salvarProblema({ ...p, incluidos: [...new Set([...p.incluidos, ...ns])], excluidos: p.excluidos.filter((x) => !ns.includes(x)) }, `Chamado vinculado a ${p.titulo}`);
    setVincular("");
  };
  const notas = (t: TipoNota) => p.notas.filter((n) => n.tipo === t);
  const max = Math.max(1, ...m.porDia);
  const resolvidoDia = p.resolvidoEm?.slice(0, 10) ?? "";
  const posResolvido = resolvidoDia ? m.janela.indexOf(resolvidoDia) : -1;
  const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

  const resumo = [
    `${fmt(m.total)} ${m.total === 1 ? "chamado" : "chamados"}`,
    `${fmt(m.ultimos7)} nos últimos 7 dias`,
    m.ultima ? `última ${m.diasDesdeUltima === 0 ? "hoje" : m.diasDesdeUltima === 1 ? "ontem" : `em ${br(m.ultima)}`}` : "",
    m.intervaloMedio !== null ? `a cada ${fmt(m.intervaloMedio, 1)} ${m.intervaloMedio === 1 ? "dia" : "dias"} em média` : "",
  ].filter(Boolean).join(" · ");
  const lista = (t: TipoNota, vazio: string) => notas(t).length ? <ul>{notas(t).map((n) => <li key={n.id}>{n.texto}</li>)}</ul> : <p className="muted small">{vazio}</p>;

  return (
    <section className="pr-det" aria-label={`Problema: ${p.titulo}`}>
      <button className="link-btn small pr-voltar" onClick={fechar}><LuArrowLeft />Todos os problemas <kbd className="muted small">Esc</kbd></button>
      <header className="pr-det-cab">
        <div>
          <h2 ref={titulo} tabIndex={-1}>{p.titulo}</h2>
          <p className="muted small">{p.criterios.length ? `Agrupado por ${p.criterios.map((k) => `${ROTULO_CRITERIO[k.tipo].toLowerCase()} “${valorCrit(k)}”`).join(" e ")}` : "Chamados vinculados à mão"} · {moduloDoProblema(p, oc)}</p>
        </div>
        <div className="pr-det-acoes">
          <select className="select sm" value={p.situacao} onChange={(e) => mudarSituacao(e.target.value as SituacaoProblema)} aria-label="Situação">
            {(Object.keys(SITUACOES_PROBLEMA) as SituacaoProblema[]).map((x) => <option key={x} value={x}>{SITUACOES_PROBLEMA[x]}</option>)}
          </select>
          <select className="select sm" value={p.prioridade} onChange={(e) => salvarProblema({ ...p, prioridade: e.target.value as Prioridade })} aria-label="Prioridade">
            {(Object.keys(PRIORIDADES) as Prioridade[]).map((x) => <option key={x} value={x}>Prioridade {PRIORIDADES[x].toLowerCase()}</option>)}
          </select>
          <button className="btn sm" onClick={abrirInvestigacao} title="Abre uma análise com o resumo do problema e o chamado mais recente"><LuFolderSearch />Abrir investigação</button>
          <BotaoCopiar texto={() => { if (!demo) registrarAtividade({ tipo: "relatorio", texto: `Relatório do problema ${p.titulo}`, ref: p.id, rota: "diagnostics" }); return relatorioProblema(p, oc, m, nomeTema); }}
            rotulo="Copiar relatório" aviso="Relatório copiado" className="btn sm primary" />
        </div>
      </header>

      <p className="pr-resumo">{resumo} {m.voltou > 0 ? <span className="pr-tend voltou"><LuRotateCcw />voltou: {m.voltou} depois de resolvido em {br(resolvidoDia)}</span> : <Tendencia m={m} />}</p>

      <div className="pr-det-grade">
        <div className="pr-det-col">
          <section className="pr-bloco">
            <h3>Ocorrências por dia <span className="muted small">últimos {m.janela.length} dias</span></h3>
            <div className="pr-freq" role="img" aria-label={`${m.ultimos7} casos nos últimos 7 dias, ${m.anteriores7} nos 7 anteriores`}>
              {m.porDia.map((v, i) => (
                <span key={m.janela[i]} className={`${v ? "" : "zero"}${resolvidoDia && m.janela[i] > resolvidoDia && v ? " pos" : ""}`}
                  style={{ height: `${v ? Math.max(10, (v / max) * 100) : 3}%` }} title={`${br(m.janela[i])}: ${v} ${v === 1 ? "caso" : "casos"}`} />
              ))}
              {posResolvido >= 0 && <i className="pr-freq-marca" style={{ left: `${((posResolvido + 0.5) / m.janela.length) * 100}%` }} title="Marcado como resolvido" />}
            </div>
            <div className="pr-freq-eixo"><span>{br(m.janela[0])}</span>{posResolvido >= 0 && <span className="pr-freq-leg">┆ resolvido · <i /> depois disso</span>}<span>{m.janela[m.janela.length - 1] === hoje ? "hoje" : br(m.janela[m.janela.length - 1])}</span></div>
          </section>

          <section className="pr-bloco">
            <h3>Chamados relacionados <span className="muted small mono">{oc.length}</span></h3>
            <ul className="pr-chamados">
              {oc.slice(0, 40).map((o) => (
                <li key={o.caso.numero || o.caso.assunto}>
                  <span className="mono">#{o.caso.numero || "—"}</span>
                  <span className="pr-ch-txt"><b>{o.caso.assunto || "(sem assunto)"}</b>
                    <small>{[br(o.caso.dia), o.caso.conta, o.caso.canal].filter(Boolean).join(" · ")}</small>
                    <small className="pr-prova">{o.manual ? "Vinculado à mão" : `Prova: ${o.provas.map((x) => x.trecho).join(" · ")}`}</small></span>
                  {!demo && o.caso.numero && <a className="icon-btn sm" href={linkCaso(o.caso)} target="_blank" rel="noreferrer" title="Abrir no Salesforce" aria-label={`Abrir #${o.caso.numero} no Salesforce`}><LuExternalLink /></a>}
                  {o.caso.numero && <button className="icon-btn sm" onClick={() => tirar(o.caso.numero)} title="Não é o mesmo problema: tirar" aria-label={`Tirar #${o.caso.numero}`}><LuX /></button>}
                </li>
              ))}
              {!oc.length && <li className="muted small">Nenhum chamado com esse sinal na base atual.</li>}
            </ul>
            <div className="pr-inline">
              <input className="input sm mono" value={vincular} onChange={(e) => setVincular(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addChamado(); }} placeholder="Vincular chamado: 1234, 5678" aria-label="Vincular chamado" />
              <button className="btn sm" disabled={!vincular.trim()} onClick={addChamado}><LuLink />Vincular</button>
            </div>
            {p.excluidos.length > 0 && <p className="muted small">{p.excluidos.length} {p.excluidos.length === 1 ? "chamado retirado" : "chamados retirados"} na conferência. <button className="link-btn small" onClick={() => salvarProblema({ ...p, excluidos: [] })}>Devolver</button></p>}
          </section>
        </div>

        <div className="pr-det-col">
          <section className="pr-bloco pr-saber">
            <h3>O que se sabe</h3>
            <div className="pr-sab fato"><span className="pr-tag">Fatos</span>
              <ul><li>{fmt(m.total)} chamados com {p.criterios.length ? p.criterios.map((k) => `${ROTULO_CRITERIO[k.tipo].toLowerCase()} “${valorCrit(k)}”`).join(" e ") : "vínculo manual"}.</li>
                {notas("fato").map((n) => <li key={n.id}>{n.texto}</li>)}</ul></div>
            <div className="pr-sab evid"><span className="pr-tag">Evidências</span>{lista("evidencia", "Nenhuma evidência registrada.")}</div>
            <div className="pr-sab hip"><span className="pr-tag">Hipóteses (não confirmadas)</span>{lista("hipotese", "Nenhuma hipótese registrada.")}</div>
            <div className="pr-sab causa"><span className="pr-tag">Causa confirmada</span>
              {p.causaConfirmada ? <p>{p.causaConfirmada}</p> : <p className="muted small">Não confirmada. Sem evidência suficiente para afirmar uma causa comum.</p>}
              <div className="pr-inline">
                <input className="input sm" value={causa} onChange={(e) => setCausa(e.target.value)} placeholder="Causa confirmada, com a evidência" aria-label="Causa confirmada" />
                <button className="btn sm" disabled={!causa.trim() || causa.trim() === p.causaConfirmada} onClick={salvarCausa}><LuCheck />Confirmar</button>
              </div></div>
          </section>

          <section className="pr-bloco">
            <h3>Registrar</h3>
            <div className="pr-inline">
              <select className="select sm" value={notaTipo} onChange={(e) => setNotaTipo(e.target.value as TipoNota)} aria-label="Tipo do registro">
                {(["observacao", "fato", "evidencia", "hipotese"] as TipoNota[]).map((t) => <option key={t} value={t}>{ROTULO_NOTA[t]}</option>)}
              </select>
              <input className="input sm" value={nota} onChange={(e) => setNota(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addNota(); }} placeholder="O que foi visto ou decidido" aria-label="Texto do registro" />
              <button className="btn sm" disabled={!nota.trim()} onClick={addNota}><LuPlus />Adicionar</button>
            </div>
            <label className="label pr-rot" htmlFor="pr-acoes">Próximas ações</label>
            <textarea id="pr-acoes" className="textarea" rows={3} value={acoes} onChange={(e) => setAcoes(e.target.value)} placeholder="Uma ação por linha (salva ao sair do campo)"
              onBlur={() => { if (acoes !== p.proximasAcoes) salvarProblema({ ...p, proximasAcoes: acoes }, `Próximas ações atualizadas em ${p.titulo}`); }} />
            {p.investigacoes.length > 0 && (
              <p className="small row pr-invs">Investigações: {p.investigacoes.map((n) => <span key={n} className="mono pr-chip">#{n}</span>)}
                <button className="link-btn small" onClick={() => go("analysis")}>Abrir Análise <LuArrowRight /></button></p>
            )}
          </section>

          <section className="pr-bloco">
            <h3>Histórico</h3>
            <ol className="pr-hist">
              {[...p.notas].reverse().map((n) => (
                <li key={n.id} className={n.tipo}><span className="pr-tag">{ROTULO_NOTA[n.tipo]}</span><span>{n.texto}</span><time dateTime={n.em}>{quando(n.em)}</time></li>
              ))}
              <li className="status"><span className="pr-tag">Registro</span><span>Problema registrado</span><time dateTime={p.criadoEm}>{quando(p.criadoEm)}</time></li>
            </ol>
          </section>

          <footer className="pr-det-pe">
            <span className="spacer" />
            {confirmarExcluir
              ? <><button className="btn sm ghost" onClick={() => setConfirmarExcluir(false)}>Cancelar</button>
                  <button className="btn sm danger" onClick={() => { apagarProblema(p.id); fechar(); }}><LuTrash2 />Excluir mesmo</button></>
              : <button className="btn sm ghost" onClick={() => setConfirmarExcluir(true)}><LuTrash2 />Excluir problema</button>}
          </footer>
        </div>
      </div>
    </section>
  );
}
