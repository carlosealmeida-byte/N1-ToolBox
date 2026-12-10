/**
 * Problemas recorrentes (aba de Recorrências): transforma chamados repetidos em problemas acompanháveis.
 * Inspiração: Grafana OnCall (situação, histórico, frequência) e o layout analítico do Scrolltide (régua de
 * números, gráfico de frequência, tabela com estado). Cada gráfico responde a uma pergunta:
 *   - Régua: "quantos problemas pedem atenção e por quê?"
 *   - Frequência (detalhe): "está piorando, melhorando ou voltou?"
 * O agrupamento é sempre por sinal concreto e mostra a prova de cada chamado.
 */
import { useEffect, useMemo, useState } from "react";
import {
  LuArrowDownRight, LuArrowRight, LuArrowUpRight, LuCheck, LuClipboardList, LuExternalLink, LuEyeOff, LuFolderSearch,
  LuLink, LuMinus, LuPlus, LuRotateCcw, LuSearch, LuTrash2, LuX,
} from "react-icons/lu";
import { BotaoCopiar, useToast } from "../../components/ui";
import { TEMAS, type CasoClassificado } from "../../../../../packages/core/recorrencias";
import {
  metricas, novoProblema, ocorrenciasDoProblema, PRIORIDADES, relatorioProblema, relevancia, ROTULO_CRITERIO, ROTULO_NOTA, SITUACOES_PROBLEMA,
  sugerirAgrupamentos, type Criterio, type Metricas, type Ocorrencia, type Prioridade, type Problema, type SituacaoProblema, type Sugestao,
  type TipoCriterio, type TipoNota,
} from "../../../../../packages/core/problemas";
import { ABRIR_PROBLEMA, apagarProblema, comNota, comSituacao, salvarProblema, useProblemas } from "../../data/problemas";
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
export function Faixa({ valores, alto = 22 }: { valores: number[]; alto?: number }) {
  const max = Math.max(1, ...valores);
  return (
    <span className="pr-faixa" style={{ height: alto }} aria-hidden="true">
      {valores.map((v, i) => <i key={i} className={v ? "" : "zero"} style={{ height: `${Math.max(v ? 18 : 6, (v / max) * 100)}%` }} />)}
    </span>
  );
}

export function Problemas({ casos, hoje, go, sfBase, demo }: { casos: CasoClassificado[]; hoje: string; go: (r: RouteId) => void; sfBase: string; demo: boolean }) {
  const toast = useToast();
  const problemas = useProblemas();
  const [sel, setSel] = useState<string | null>(() => { try { return window.sessionStorage.getItem(ABRIR_PROBLEMA); } catch { return null; } });
  useEffect(() => { try { window.sessionStorage.removeItem(ABRIR_PROBLEMA); } catch { /* ok */ } }, []);
  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState<"ativos" | "todos" | SituacaoProblema>("ativos");
  const [periodo, setPeriodo] = useState(30);
  const [tema, setTema] = useState("");
  const [canal, setCanal] = useState("");
  const [prioridade, setPrioridade] = useState<"" | Prioridade>("");
  const [freq, setFreq] = useState<"" | "alta" | "semana" | "voltou">("");
  const [ignoradas, setIgnoradas] = useState<string[]>(lerIgnoradas);
  const [novo, setNovo] = useState<{ titulo: string; tipo: TipoCriterio; valor: string; chamados: string } | null>(null);

  const calc = useMemo(() => calcularProblemas(problemas, casos, hoje, periodo), [problemas, casos, hoje, periodo]);
  const sugestoes = useMemo(() => {
    return sugestoesAbertas(casos, problemas, calc, hoje, periodo).filter((s) => !ignoradas.includes(s.chave)).slice(0, 6);
  }, [casos, problemas, ignoradas, periodo, hoje, calc]);
  const temasUsados = useMemo(() => [...new Set(casos.map((c) => c.tema))].map((id) => ({ id, nome: nomeTema(id) })).sort((a, b) => a.nome.localeCompare(b.nome)), [casos]);
  const canaisUsados = useMemo(() => [...new Set(casos.map((c) => c.canal).filter(Boolean))].sort(), [casos]);

  const q = busca.trim().toLowerCase().replace(/^#/, "");
  const visiveis = calc.filter(({ p, oc, m }) => {
    if (situacao === "ativos" ? p.situacao === "resolvido" && !m.voltou : situacao !== "todos" && p.situacao !== situacao) return false;
    if (prioridade && p.prioridade !== prioridade) return false;
    if (tema && !p.criterios.some((k) => k.tipo === "tema" && k.valor === tema) && !oc.some((o) => o.caso.tema === tema)) return false;
    if (canal && !p.criterios.some((k) => k.tipo === "canal" && k.valor === canal) && !oc.some((o) => o.caso.canal === canal)) return false;
    if (freq === "alta" && m.tendencia !== "subindo") return false;
    if (freq === "semana" && !m.ultimos7) return false;
    if (freq === "voltou" && !m.voltou) return false;
    if (q && !`${p.titulo} ${p.descricao} ${p.criterios.map(valorCrit).join(" ")}`.toLowerCase().includes(q) && !oc.some((o) => o.caso.numero.toLowerCase().includes(q))) return false;
    return true;
  });

  const ativos = calc.filter(({ p }) => p.situacao !== "resolvido");
  const kpis = [
    { rotulo: "Ativos", valor: ativos.length, tom: "", fazer: () => { setSituacao("ativos"); setFreq(""); } },
    { rotulo: "Em investigação", valor: calc.filter(({ p }) => p.situacao === "investigando").length, tom: "", fazer: () => { setSituacao("investigando"); setFreq(""); } },
    { rotulo: "Em alta", valor: ativos.filter(({ m }) => m.tendencia === "subindo").length, tom: "amber", fazer: () => { setSituacao("todos"); setFreq("alta"); } },
    { rotulo: "Voltaram", valor: calc.filter(({ m }) => m.voltou > 0).length, tom: "red", fazer: () => { setSituacao("todos"); setFreq("voltou"); } },
    { rotulo: "Resolvidos", valor: calc.filter(({ p }) => p.situacao === "resolvido").length, tom: "green", fazer: () => { setSituacao("resolvido"); setFreq(""); } },
  ];

  const registrar = (s: Sugestao<CasoClassificado>) => {
    const p = novoProblema({ titulo: s.titulo.replace(/^“|”$/g, ""), descricao: s.motivo, criterios: s.criterios }, uid());
    salvarProblema(comNota(p, "fato", s.motivo), `Problema registrado: ${p.titulo}`);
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
    const criterios: Criterio[] = v ? [{ tipo: novo.tipo, valor: novo.tipo === "codigo" && /^\d{3}$/.test(v) ? `HTTP ${v}` : novo.tipo === "endpoint" ? v.toLowerCase() : v }] : [];
    const incluidos = novo.chamados.split(/[\s,;]+/).map((x) => x.replace(/^#/, "")).filter(Boolean);
    if (!criterios.length && !incluidos.length) { toast("Informe um critério ou pelo menos um chamado."); return; }
    const p = novoProblema({ titulo: novo.titulo || (criterios[0] ? valorCrit(criterios[0]) : `Chamados ${incluidos.join(", ")}`), criterios, incluidos }, uid());
    salvarProblema(p, `Problema registrado: ${p.titulo}`);
    setNovo(null); setSel(p.id);
  };

  const atual = calc.find((x) => x.p.id === sel);

  return (
    <div className={`pr ${atual ? "com-detalhe" : ""}`}>
      <div className="pr-main">
        <div className="pr-kpis" role="list" aria-label="Resumo dos problemas">
          {kpis.map((k) => (
            <button key={k.rotulo} role="listitem" className={`pr-kpi ${k.valor ? k.tom : ""}`} onClick={k.fazer}>
              <small>{k.rotulo}</small><b className="mono">{fmt(k.valor)}</b>
            </button>
          ))}
        </div>

        <div className="pr-filtros" role="search">
          <label className="pr-busca"><LuSearch /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar problema, código ou nº do chamado" aria-label="Buscar problemas" /></label>
          <select className="select sm" value={situacao} onChange={(e) => setSituacao(e.target.value as typeof situacao)} aria-label="Situação">
            <option value="ativos">Ativos</option><option value="todos">Todas as situações</option>
            {(Object.keys(SITUACOES_PROBLEMA) as SituacaoProblema[]).map((s) => <option key={s} value={s}>{SITUACOES_PROBLEMA[s]}</option>)}
          </select>
          <select className="select sm" value={periodo} onChange={(e) => setPeriodo(Number(e.target.value))} aria-label="Período">
            <option value={7}>7 dias</option><option value={30}>30 dias</option><option value={90}>90 dias</option>
          </select>
          <select className="select sm" value={tema} onChange={(e) => setTema(e.target.value)} aria-label="Módulo">
            <option value="">Todos os módulos</option>{temasUsados.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
          </select>
          {canaisUsados.length > 0 && <select className="select sm" value={canal} onChange={(e) => setCanal(e.target.value)} aria-label="Integração">
            <option value="">Todas as integrações</option>{canaisUsados.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>}
          <select className="select sm" value={prioridade} onChange={(e) => setPrioridade(e.target.value as typeof prioridade)} aria-label="Prioridade">
            <option value="">Qualquer prioridade</option>{(Object.keys(PRIORIDADES) as Prioridade[]).map((p) => <option key={p} value={p}>{PRIORIDADES[p]}</option>)}
          </select>
          <select className="select sm" value={freq} onChange={(e) => setFreq(e.target.value as typeof freq)} aria-label="Frequência">
            <option value="">Qualquer frequência</option><option value="alta">Em alta</option><option value="semana">Com casos na semana</option><option value="voltou">Voltaram</option>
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
            <p className="muted small">Entra no problema todo chamado com esse sinal no assunto ou na descrição, mais os números informados. Você confere e tira o que não for.</p>
            <div className="row"><span className="spacer" /><button className="btn sm ghost" onClick={() => setNovo(null)}>Cancelar</button><button className="btn sm primary" onClick={criarManual}>Registrar</button></div>
          </section>
        )}

        <div className="tabela pr-tabela" role="table" aria-label="Problemas recorrentes">
          <div className="tabela-cab pr-grade" role="row">
            <span role="columnheader">Problema</span><span role="columnheader">Situação</span><span role="columnheader" className="dir">Ocorrências</span>
            <span role="columnheader">Semana</span><span role="columnheader">{periodo} dias</span><span role="columnheader" className="dir">Última</span>
          </div>
          {visiveis.length === 0 && (
            <p className="tabela-vazia">
              {problemas.length ? "Nenhum problema com esses filtros." : "Nenhum problema registrado ainda. Registre a partir de um agrupamento sugerido abaixo, ou à mão com um código de erro, endpoint, mensagem ou tema."}
            </p>
          )}
          {visiveis.map(({ p, m }) => (
            <div key={p.id} role="row" tabIndex={0} className={`tabela-linha pr-grade clicavel ${sel === p.id ? "sel" : ""}`} onClick={() => setSel(p.id === sel ? null : p.id)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSel(p.id === sel ? null : p.id); } }}>
              <span role="cell" className="pr-tit">
                <b>{m.voltou > 0 && <LuRotateCcw className="pr-voltou" aria-label="Voltou depois de resolvido" />}{p.titulo}</b>
                <small>{p.criterios.length ? p.criterios.map((k) => `${ROTULO_CRITERIO[k.tipo]}: ${valorCrit(k)}`).join(" + ") : "vinculados à mão"}{p.prioridade === "alta" ? " · prioridade alta" : ""}</small>
              </span>
              <span role="cell"><span className={`estado ${TOM_SITUACAO[p.situacao]}`}>{SITUACOES_PROBLEMA[p.situacao]}</span></span>
              <span role="cell" className="dir mono">{fmt(m.porDia.reduce((s, n) => s + n, 0))}</span>
              <span role="cell"><Tendencia m={m} /></span>
              <span role="cell"><Faixa valores={m.porDia} /></span>
              <span role="cell" className="dir muted small">{m.ultima ? (m.diasDesdeUltima === 0 ? "hoje" : m.diasDesdeUltima === 1 ? "ontem" : `há ${m.diasDesdeUltima} d`) : "—"}</span>
            </div>
          ))}
        </div>

        <section className="pr-sug" aria-labelledby="sug-tit">
          <header className="db-sec-head"><h2 id="sug-tit">Possíveis agrupamentos para conferir</h2>
            <span className="muted small">mesmo código, endpoint ou mensagem de erro em 2+ chamados; mesmo tema e canal em 3+. Nada é agrupado por palavras parecidas.</span></header>
          {sugestoes.length === 0
            ? <p className="tabela-vazia">Nenhum sinal repetido nos últimos {periodo} dias que já não esteja num problema registrado.</p>
            : <ul className="pr-sug-lista">{sugestoes.map((s) => <SugestaoItem key={s.chave} s={s} registrar={() => registrar(s)} ignorar={() => ignorar(s)} />)}</ul>}
          {ignoradas.length > 0 && <button className="link-btn small" onClick={() => { setIgnoradas([]); try { window.localStorage.removeItem(IGNORADAS); } catch { /* ok */ } }}>Mostrar {ignoradas.length} ignorado{ignoradas.length > 1 ? "s" : ""}</button>}
        </section>
      </div>

      {atual && <Detalhe key={atual.p.id} c={atual} fechar={() => setSel(null)} go={go} sfBase={sfBase} demo={demo} hoje={hoje} />}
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

  return (
    <aside className="pr-det" aria-label={`Problema: ${p.titulo}`}>
      <header className="pr-det-cab">
        <div>
          <small className="label">Problema recorrente{p.prioridade === "alta" ? " · prioridade alta" : ""}</small>
          <h2>{p.titulo}</h2>
          {p.descricao && <p className="muted small">{p.descricao}</p>}
        </div>
        <button className="icon-btn sm" onClick={fechar} aria-label="Fechar"><LuX /></button>
      </header>

      <div className="pr-det-acoes">
        <select className="select sm" value={p.situacao} onChange={(e) => mudarSituacao(e.target.value as SituacaoProblema)} aria-label="Situação">
          {(Object.keys(SITUACOES_PROBLEMA) as SituacaoProblema[]).map((s) => <option key={s} value={s}>{SITUACOES_PROBLEMA[s]}</option>)}
        </select>
        <select className="select sm" value={p.prioridade} onChange={(e) => salvarProblema({ ...p, prioridade: e.target.value as Prioridade })} aria-label="Prioridade">
          {(Object.keys(PRIORIDADES) as Prioridade[]).map((x) => <option key={x} value={x}>Prioridade {PRIORIDADES[x].toLowerCase()}</option>)}
        </select>
        <span className="spacer" />
        <button className="btn sm" onClick={abrirInvestigacao} title="Abre uma análise com o resumo do problema e o chamado mais recente"><LuFolderSearch />Abrir investigação</button>
        <BotaoCopiar texto={() => { if (!demo) registrarAtividade({ tipo: "relatorio", texto: `Relatório do problema ${p.titulo}`, ref: p.id, rota: "diagnostics" }); return relatorioProblema(p, oc, m, nomeTema); }}
          rotulo="Copiar relatório" aviso="Relatório copiado" className="btn sm primary" />
      </div>

      {m.voltou > 0 && <div className="pr-alerta"><LuRotateCcw /><span><b>Voltou a acontecer.</b> {m.voltou} {m.voltou === 1 ? "chamado" : "chamados"} depois de marcado como resolvido em {br(resolvidoDia)}.</span></div>}

      <dl className="pr-fatos">
        <div><dt>Ocorrências</dt><dd className="mono">{fmt(m.total)}</dd></div>
        <div><dt>Últimos 7 dias</dt><dd><span className="mono">{fmt(m.ultimos7)}</span> <Tendencia m={m} /></dd></div>
        <div><dt>Intervalo médio</dt><dd className="mono">{m.intervaloMedio === null ? "—" : `${fmt(m.intervaloMedio, 1)} d`}</dd></div>
        <div><dt>Primeira → última</dt><dd className="mono">{br(m.primeira)} → {br(m.ultima)}</dd></div>
      </dl>

      <section className="pr-bloco">
        <h3>Frequência <span className="muted small">{m.janela.length} dias · está piorando, melhorando ou voltou?</span></h3>
        <div className="pr-freq" role="img" aria-label={`${m.ultimos7} casos nos últimos 7 dias, ${m.anteriores7} nos 7 anteriores`}>
          {m.porDia.map((v, i) => (
            <span key={m.janela[i]} className={`${v ? "" : "zero"}${resolvidoDia && m.janela[i] > resolvidoDia && v ? " pos" : ""}`}
              style={{ height: `${v ? Math.max(10, (v / max) * 100) : 3}%` }} title={`${br(m.janela[i])}: ${v} ${v === 1 ? "caso" : "casos"}`} />
          ))}
          {posResolvido >= 0 && <i className="pr-freq-marca" style={{ left: `${((posResolvido + 0.5) / m.janela.length) * 100}%` }} title="Marcado como resolvido" />}
        </div>
        <div className="pr-freq-eixo"><span>{br(m.janela[0])}</span>{posResolvido >= 0 && <span className="pr-freq-leg">│ resolvido · <i /> depois disso</span>}<span>{m.janela[m.janela.length - 1] === hoje ? "hoje" : br(m.janela[m.janela.length - 1])}</span></div>
      </section>

      <section className="pr-bloco pr-saber">
        <h3>O que se sabe</h3>
        <div className="pr-col fato"><span className="pr-tag">Fatos</span>
          <ul>
            <li>{fmt(m.total)} chamados com {p.criterios.length ? p.criterios.map((k) => `${ROTULO_CRITERIO[k.tipo].toLowerCase()} “${valorCrit(k)}”`).join(" e ") : "vínculo manual"}.</li>
            {notas("fato").map((n) => <li key={n.id}>{n.texto}</li>)}
          </ul></div>
        <div className="pr-col evid"><span className="pr-tag">Evidências</span>
          {notas("evidencia").length ? <ul>{notas("evidencia").map((n) => <li key={n.id}>{n.texto}</li>)}</ul> : <p className="muted small">Nenhuma evidência registrada.</p>}</div>
        <div className="pr-col hip"><span className="pr-tag">Hipóteses</span>
          {notas("hipotese").length ? <ul>{notas("hipotese").map((n) => <li key={n.id}>{n.texto}</li>)}</ul> : <p className="muted small">Nenhuma hipótese registrada.</p>}</div>
        <div className="pr-col causa"><span className="pr-tag">Causa confirmada</span>
          {p.causaConfirmada ? <p>{p.causaConfirmada}</p> : <p className="muted small">Não confirmada. Sem evidência suficiente para afirmar uma causa comum.</p>}
          <div className="pr-inline">
            <input className="input sm" value={causa} onChange={(e) => setCausa(e.target.value)} placeholder="Registrar a causa confirmada (com a evidência)" aria-label="Causa confirmada" />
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
      </section>

      <section className="pr-bloco">
        <h3>Chamados relacionados <span className="muted small mono">{oc.length}</span></h3>
        <ul className="pr-chamados">
          {oc.slice(0, 30).map((o) => (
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

      {p.investigacoes.length > 0 && (
        <section className="pr-bloco"><h3>Investigações relacionadas</h3>
          <p className="small row">{p.investigacoes.map((n) => <span key={n} className="mono pr-chip">#{n}</span>)}
            <button className="link-btn small" onClick={() => go("analysis")}>Abrir Análise <LuArrowRight /></button></p></section>
      )}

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
        <span className="muted small row"><LuClipboardList />O relatório separa fatos, evidências, hipóteses e causa confirmada.</span>
        <span className="spacer" />
        {confirmarExcluir
          ? <><button className="btn sm ghost" onClick={() => setConfirmarExcluir(false)}>Cancelar</button>
              <button className="btn sm danger" onClick={() => { apagarProblema(p.id); fechar(); }}><LuTrash2 />Excluir mesmo</button></>
          : <button className="btn sm ghost" onClick={() => setConfirmarExcluir(true)}><LuTrash2 />Excluir</button>}
      </footer>
    </aside>
  );
}
