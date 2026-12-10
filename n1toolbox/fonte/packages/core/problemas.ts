/**
 * Problemas recorrentes: transforma chamados repetidos em um problema acompanhável (estilo gestão de
 * problemas/on-call), com agrupamento transparente, frequência, tendência e relatório.
 *
 * Regras:
 * - Um chamado só entra num grupo por um sinal concreto e conferível (mesmo código de erro, mesmo endpoint,
 *   mesma mensagem de erro, ou mesmo tema + mesmo canal). Nunca por "palavras parecidas".
 * - Cada chamado agrupado guarda o trecho que provou o vínculo, para a pessoa conferir.
 * - Causa comum só existe quando registrada como confirmada; o resto é hipótese.
 * Lógica pura, sem React: testada em problemas.test.ts.
 */
import { ultimosDias } from "./recorrencias";

const sem = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export type TipoCriterio = "codigo" | "endpoint" | "mensagem" | "tema" | "canal";
export interface Criterio { tipo: TipoCriterio; valor: string }

export const ROTULO_CRITERIO: Record<TipoCriterio, string> = {
  codigo: "Código de erro", endpoint: "Endpoint", mensagem: "Mensagem de erro", tema: "Módulo (tema)", canal: "Integração (canal)",
};

/** O mínimo que um caso precisa ter para ser agrupado. */
export interface CasoBase {
  numero: string; assunto: string; descricao: string; dia: string; tema: string; temaNome: string; canal: string;
  conta?: string; status?: string; id?: string; origem?: string;
}

export interface Sinal extends Criterio { trecho: string }

/** Trecho curto ao redor de onde o sinal apareceu (o texto original, para conferir). */
function trechoEm(texto: string, inicio: number, fim: number): string {
  const a = Math.max(0, inicio - 40);
  const b = Math.min(texto.length, fim + 40);
  return `${a > 0 ? "…" : ""}${texto.slice(a, b).replace(/\s+/g, " ").trim()}${b < texto.length ? "…" : ""}`;
}

const RE_HTTP = /\b(?:erro|error|status(?: code)?|http|codigo|code|retorn\w*|respond\w*)\s*(?:http\s*)?[:#=-]?\s*\(?([45]\d\d)\b/gi;
const RE_CONST = /\b([A-Z][A-Z0-9]*_[A-Z0-9_]{2,})\b/g;
const RE_ENDPOINT = /(?:https?:\/\/[^\s/]+)?(\/(?:api|v\d+|rest|orders?|products?|skus?|webhooks?)\/[\w\-./{}:]*[\w}])/gi;
const RE_MSG = /\b(?:erro|error|mensagem|message|exception)\s*[:=-]\s*["“']?([^\n"”'.;]{12,100})/gi;
// constantes que aparecem em texto mas não são erro
const CONST_IGNORADAS = new Set(["PLUGG_TO", "N1_TOOLBOX", "UTF_8"]);

/** Normaliza o endpoint: ids numéricos e longos viram ":id", sem querystring nem barra final. */
export function normalizarEndpoint(e: string): string {
  return e.split("?")[0].replace(/\/+$/, "").toLowerCase()
    .split("/").map((p) => (/^\d+$/.test(p) || /^[0-9a-f-]{16,}$/i.test(p) || /^[A-Z]{2,4}\d{5,}$/i.test(p) ? ":id" : p)).join("/");
}

/** Normaliza a mensagem: minúsculas, sem acento, números viram "#", espaços colapsados. */
export function normalizarMensagem(m: string): string {
  return sem(m).replace(/\d+/g, "#").replace(/[^\w#\s]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

/* Cada problema confere todos os chamados da base: sem cache, uma base de milhares de casos refazia as
 * mesmas expressões regulares uma vez por problema a cada atualização. A chave é o próprio objeto do caso,
 * conferindo o texto para o caso de alguém alterar o objeto no lugar. */
const cacheSinais = new WeakMap<object, { chave: string; sinais: Sinal[] }>();

/** Sinais concretos do caso: códigos de erro, endpoints, mensagens de erro, tema e canal. */
export function sinaisDoCaso(c: CasoBase): Sinal[] {
  const chave = `${c.assunto}\n${c.descricao}\n${c.tema}\n${c.canal}`;
  const guardado = cacheSinais.get(c);
  if (guardado && guardado.chave === chave) return guardado.sinais;
  const sinais = calcularSinais(c);
  cacheSinais.set(c, { chave, sinais });
  return sinais;
}

function calcularSinais(c: CasoBase): Sinal[] {
  const texto = `${c.assunto}\n${c.descricao}`;
  const out = new Map<string, Sinal>();
  const add = (s: Sinal) => { const k = `${s.tipo}:${s.valor}`; if (!out.has(k)) out.set(k, s); };
  for (const m of texto.matchAll(RE_HTTP)) add({ tipo: "codigo", valor: `HTTP ${m[1]}`, trecho: trechoEm(texto, m.index!, m.index! + m[0].length) });
  for (const m of texto.matchAll(RE_CONST)) {
    if (CONST_IGNORADAS.has(m[1])) continue;
    add({ tipo: "codigo", valor: m[1], trecho: trechoEm(texto, m.index!, m.index! + m[0].length) });
  }
  for (const m of texto.matchAll(RE_ENDPOINT)) {
    const v = normalizarEndpoint(m[1]);
    if (v.split("/").filter(Boolean).length < 2) continue;
    add({ tipo: "endpoint", valor: v, trecho: trechoEm(texto, m.index!, m.index! + m[0].length) });
  }
  for (const m of texto.matchAll(RE_MSG)) {
    const v = normalizarMensagem(m[1]);
    if (v.split(" ").length < 3) continue;
    add({ tipo: "mensagem", valor: v, trecho: trechoEm(texto, m.index!, m.index! + m[0].length) });
  }
  if (c.tema && c.tema !== "outros") add({ tipo: "tema", valor: c.tema, trecho: `Assunto: ${c.assunto || "(sem assunto)"}` });
  if (c.canal) add({ tipo: "canal", valor: c.canal, trecho: `Canal citado: ${c.canal}` });
  return [...out.values()];
}

/** O caso atende a todos os critérios? Devolve o trecho de cada um (prova do vínculo) ou null. */
export function atende(c: CasoBase, criterios: Criterio[], sinais = sinaisDoCaso(c)): Sinal[] | null {
  if (!criterios.length) return null;
  const provas: Sinal[] = [];
  for (const k of criterios) {
    const s = sinais.find((x) => x.tipo === k.tipo && x.valor === k.valor);
    if (!s) return null;
    provas.push(s);
  }
  return provas;
}

/* Problema --------------------------------------------------------------------------------------- */

export type SituacaoProblema = "aberto" | "investigando" | "causa" | "monitorando" | "resolvido";
export const SITUACOES_PROBLEMA: Record<SituacaoProblema, string> = {
  aberto: "Aberto", investigando: "Em investigação", causa: "Causa identificada", monitorando: "Monitorando", resolvido: "Resolvido",
};
export type Prioridade = "alta" | "media" | "baixa";
export const PRIORIDADES: Record<Prioridade, string> = { alta: "Alta", media: "Média", baixa: "Baixa" };

/** Fato = constatado; hipótese = possível causa a confirmar; evidência = o que foi visto (log, print, retorno). */
export type TipoNota = "fato" | "hipotese" | "evidencia" | "observacao" | "status" | "causa";
export const ROTULO_NOTA: Record<TipoNota, string> = {
  fato: "Fato", hipotese: "Hipótese", evidencia: "Evidência", observacao: "Observação", status: "Situação", causa: "Causa confirmada",
};
export interface Nota { id: string; em: string; tipo: TipoNota; texto: string }

export interface Problema {
  id: string; titulo: string; descricao: string;
  /** todos precisam bater (E) */
  criterios: Criterio[];
  /** chamados vinculados à mão, mesmo sem o sinal */
  incluidos: string[];
  /** chamados que bateram mas a pessoa conferiu e tirou */
  excluidos: string[];
  situacao: SituacaoProblema; prioridade: Prioridade;
  causaConfirmada: string; proximasAcoes: string;
  notas: Nota[];
  /** investigações (números de chamado) abertas a partir deste problema */
  investigacoes: string[];
  criadoEm: string; atualizadoEm: string; resolvidoEm?: string;
}

export function novoProblema(dados: { titulo: string; descricao?: string; criterios: Criterio[]; incluidos?: string[] }, id: string, agora = new Date()): Problema {
  const em = agora.toISOString();
  return {
    id, titulo: dados.titulo.trim() || "Problema sem título", descricao: dados.descricao ?? "", criterios: dados.criterios,
    incluidos: dados.incluidos ?? [], excluidos: [], situacao: "aberto", prioridade: "media", causaConfirmada: "", proximasAcoes: "",
    notas: [], investigacoes: [], criadoEm: em, atualizadoEm: em,
  };
}

/** Lê um problema gravado (localStorage pode ter versão antiga ou dado corrompido): completa o que falta e
 *  descarta o que não tem id/título, em vez de derrubar a tela inteira com um campo ausente. */
export function normalizarProblema(x: unknown): Problema | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const txt = (v: unknown) => (typeof v === "string" ? v : "");
  const lista = (v: unknown) => (Array.isArray(v) ? v.filter((i) => typeof i === "string") as string[] : []);
  if (!txt(o.id) || !txt(o.titulo)) return null;
  const criterios = (Array.isArray(o.criterios) ? o.criterios : []).filter((k): k is Criterio =>
    !!k && typeof k === "object" && typeof (k as Criterio).valor === "string" && (k as Criterio).tipo in ROTULO_CRITERIO);
  const notas = (Array.isArray(o.notas) ? o.notas : []).filter((n): n is Nota =>
    !!n && typeof n === "object" && typeof (n as Nota).texto === "string" && (n as Nota).tipo in ROTULO_NOTA)
    .map((n) => ({ id: txt(n.id) || n.em || n.texto.slice(0, 20), em: txt(n.em), tipo: n.tipo, texto: n.texto }));
  const criadoEm = txt(o.criadoEm) || new Date(0).toISOString();
  return {
    id: txt(o.id), titulo: txt(o.titulo), descricao: txt(o.descricao), criterios,
    incluidos: lista(o.incluidos), excluidos: lista(o.excluidos),
    situacao: (txt(o.situacao) in SITUACOES_PROBLEMA ? o.situacao : "aberto") as SituacaoProblema,
    prioridade: (txt(o.prioridade) in PRIORIDADES ? o.prioridade : "media") as Prioridade,
    causaConfirmada: txt(o.causaConfirmada), proximasAcoes: txt(o.proximasAcoes), notas,
    investigacoes: lista(o.investigacoes), criadoEm, atualizadoEm: txt(o.atualizadoEm) || criadoEm,
    ...(txt(o.resolvidoEm) ? { resolvidoEm: txt(o.resolvidoEm) } : {}),
  };
}

export interface Ocorrencia<C extends CasoBase = CasoBase> { caso: C; provas: Sinal[]; manual: boolean }

/** Chamados do problema: os que atendem aos critérios (menos os excluídos) e os vinculados à mão. */
export function ocorrenciasDoProblema<C extends CasoBase>(p: Problema, casos: C[]): Ocorrencia<C>[] {
  const fora = new Set(p.excluidos);
  const dentro = new Set(p.incluidos);
  const out: Ocorrencia<C>[] = [];
  const vistos = new Set<string>();
  for (const c of casos) {
    const chave = c.numero || c.assunto;
    if (vistos.has(chave) || (c.numero && fora.has(c.numero))) continue;
    const provas = atende(c, p.criterios);
    if (provas) { out.push({ caso: c, provas, manual: false }); vistos.add(chave); }
    else if (c.numero && dentro.has(c.numero)) { out.push({ caso: c, provas: [], manual: true }); vistos.add(chave); }
  }
  return out.sort((a, b) => (a.caso.dia < b.caso.dia ? 1 : a.caso.dia > b.caso.dia ? -1 : 0));
}

export type Tendencia = "subindo" | "caindo" | "estavel" | "sem-casos";

export interface Metricas {
  total: number; ultimos7: number; anteriores7: number; tendencia: Tendencia; variacao: number | null;
  primeira: string; ultima: string; diasDesdeUltima: number | null;
  /** média de dias entre ocorrências (dias distintos), null com menos de 2 */
  intervaloMedio: number | null;
  /** casos depois da data em que o problema foi marcado como resolvido */
  voltou: number;
  porDia: number[]; janela: string[];
}

const diasEntre = (a: string, b: string) => {
  const [y1, m1, d1] = a.split("-").map(Number);
  const [y2, m2, d2] = b.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400_000);
};

/** Frequência e tendência a partir dos dias dos chamados (AAAA-MM-DD). */
export function metricas(dias: string[], hoje: string, resolvidoEm?: string, janelaDias = 30): Metricas {
  const validos = dias.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= hoje).sort();
  const janela = ultimosDias(hoje, janelaDias);
  const pos = new Map(janela.map((d, i) => [d, i]));
  const porDia = janela.map(() => 0);
  validos.forEach((d) => { const i = pos.get(d); if (i !== undefined) porDia[i]++; });
  const u7 = new Set(janela.slice(-7));
  const a7 = new Set(janela.slice(-14, -7));
  const ultimos7 = validos.filter((d) => u7.has(d)).length;
  const anteriores7 = validos.filter((d) => a7.has(d)).length;
  const variacao = anteriores7 ? Math.round(((ultimos7 - anteriores7) / anteriores7) * 100) : null;
  // tendência só com base mínima: 3 casos na semana e 50% acima (ou abaixo) da semana anterior
  const tendencia: Tendencia = !ultimos7 && !anteriores7 ? "sem-casos"
    : ultimos7 >= 3 && ultimos7 >= anteriores7 * 1.5 && ultimos7 - anteriores7 >= 2 ? "subindo"
    : anteriores7 >= 3 && ultimos7 <= anteriores7 * 0.5 ? "caindo" : "estavel";
  const distintos = [...new Set(validos)];
  const intervaloMedio = distintos.length >= 2 ? diasEntre(distintos[0], distintos[distintos.length - 1]) / (distintos.length - 1) : null;
  const resolvidoDia = resolvidoEm?.slice(0, 10);
  return {
    total: validos.length, ultimos7, anteriores7, tendencia, variacao,
    primeira: validos[0] ?? "", ultima: validos[validos.length - 1] ?? "",
    diasDesdeUltima: validos.length ? diasEntre(validos[validos.length - 1], hoje) : null,
    intervaloMedio, voltou: resolvidoDia ? validos.filter((d) => d > resolvidoDia).length : 0,
    porDia, janela,
  };
}

/* Sugestões de agrupamento ------------------------------------------------------------------------- */

export interface Sugestao<C extends CasoBase = CasoBase> {
  chave: string; titulo: string; criterios: Criterio[]; motivo: string; ocorrencias: Ocorrencia<C>[];
}

const NOMES_TEMA = (casos: CasoBase[]) => new Map(casos.map((c) => [c.tema, c.temaNome]));

/**
 * Grupos que valem conferir: mesmo código, endpoint ou mensagem de erro em 2+ chamados; mesmo tema no
 * mesmo canal em 3+ chamados. Já cobertos por um problema registrado (mesmos critérios) ficam de fora.
 */
export function sugerirAgrupamentos<C extends CasoBase>(casos: C[], problemas: Pick<Problema, "criterios">[] = [], limite = 8): Sugestao<C>[] {
  const nomes = NOMES_TEMA(casos);
  const grupos = new Map<string, { criterios: Criterio[]; ocorrencias: Ocorrencia<C>[]; numeros: Set<string> }>();
  const add = (criterios: Criterio[], c: C, provas: Sinal[]) => {
    const chave = criterios.map((k) => `${k.tipo}:${k.valor}`).join("+");
    let g = grupos.get(chave);
    if (!g) { g = { criterios, ocorrencias: [], numeros: new Set() }; grupos.set(chave, g); }
    const id = c.numero || c.assunto;
    if (g.numeros.has(id)) return;
    g.numeros.add(id);
    g.ocorrencias.push({ caso: c, provas, manual: false });
  };
  for (const c of casos) {
    const sinais = sinaisDoCaso(c);
    for (const s of sinais) if (s.tipo === "codigo" || s.tipo === "endpoint" || s.tipo === "mensagem") add([{ tipo: s.tipo, valor: s.valor }], c, [s]);
    const t = sinais.find((s) => s.tipo === "tema");
    const k = sinais.find((s) => s.tipo === "canal");
    if (t && k) add([{ tipo: "tema", valor: t.valor }, { tipo: "canal", valor: k.valor }], c, [t, k]);
  }
  const cobertos = new Set(problemas.map((p) => p.criterios.map((k) => `${k.tipo}:${k.valor}`).join("+")));
  const out: Sugestao<C>[] = [];
  for (const [chave, g] of grupos) {
    const combinado = g.criterios.length > 1;
    if (cobertos.has(chave) || g.ocorrencias.length < (combinado ? 3 : 2)) continue;
    const n = g.ocorrencias.length;
    const [a, b] = g.criterios;
    const titulo = combinado ? `${nomes.get(a.valor) ?? a.valor} · ${b.valor}` : a.tipo === "mensagem" ? `“${a.valor}”` : a.valor;
    const motivo = combinado
      ? `${n} chamados do mesmo tema (${nomes.get(a.valor) ?? a.valor}) citando o mesmo canal (${b.valor}).`
      : `${n} chamados com ${a.tipo === "codigo" ? "o mesmo código de erro" : a.tipo === "endpoint" ? "o mesmo endpoint" : "a mesma mensagem de erro"} no texto.`;
    out.push({ chave, titulo, criterios: g.criterios, motivo, ocorrencias: g.ocorrencias.sort((x, y) => (x.caso.dia < y.caso.dia ? 1 : -1)) });
  }
  // sinal técnico (código/endpoint/mensagem) vem antes de tema+canal; depois, mais chamados
  return out.sort((x, y) => (x.criterios.length - y.criterios.length) || (y.ocorrencias.length - x.ocorrencias.length) || x.titulo.localeCompare(y.titulo)).slice(0, limite);
}

/** Problemas registrados que o chamado atende (para avisar na Análise). */
export function problemasDoCaso(c: CasoBase, problemas: Problema[]): { problema: Problema; provas: Sinal[] }[] {
  const sinais = sinaisDoCaso(c);
  return problemas.flatMap((p) => {
    if (c.numero && p.excluidos.includes(c.numero)) return [];
    const provas = atende(c, p.criterios, sinais);
    if (provas) return [{ problema: p, provas }];
    return c.numero && p.incluidos.includes(c.numero) ? [{ problema: p, provas: [] }] : [];
  });
}

/** Relevância para o resumo: voltou depois de resolvido > subindo > em aberto com casos na semana. */
export function relevancia(p: Problema, m: Metricas): number {
  if (p.situacao === "resolvido") return m.voltou ? 1000 + m.voltou : -1;
  const prio = p.prioridade === "alta" ? 30 : p.prioridade === "media" ? 15 : 0;
  return (m.tendencia === "subindo" ? 500 : 0) + m.ultimos7 * 10 + prio + (m.diasDesdeUltima !== null && m.diasDesdeUltima <= 1 ? 20 : 0);
}

/* Relatório ---------------------------------------------------------------------------------------- */

const br = (d: string) => (d ? d.split("-").reverse().join("/") : "—");

export function relatorioProblema(p: Problema, ocorrencias: Ocorrencia[], m: Metricas, nomeTema: (id: string) => string = (x) => x): string {
  const crit = p.criterios.map((k) => `${ROTULO_CRITERIO[k.tipo]}: ${k.tipo === "tema" ? nomeTema(k.valor) : k.valor}`).join(" E ");
  const notas = (t: TipoNota) => p.notas.filter((n) => n.tipo === t).map((n) => `- ${n.texto} (${br(n.em.slice(0, 10))})`);
  const sec = (titulo: string, linhas: string[], vazio: string) => [`## ${titulo}`, ...(linhas.length ? linhas : [vazio]), ""];
  const tend = m.tendencia === "subindo" ? "em alta" : m.tendencia === "caindo" ? "em queda" : m.tendencia === "estavel" ? "estável" : "sem casos recentes";
  return [
    `# Problema recorrente: ${p.titulo}`,
    "",
    `Situação: ${SITUACOES_PROBLEMA[p.situacao]} · Prioridade: ${PRIORIDADES[p.prioridade]}`,
    `Agrupamento: ${crit || "só chamados vinculados à mão"}`,
    p.descricao ? `\n${p.descricao}` : "",
    "",
    ...sec("Fatos (calculados dos chamados)", [
      `- ${m.total} ${m.total === 1 ? "chamado" : "chamados"} entre ${br(m.primeira)} e ${br(m.ultima)}`,
      `- Últimos 7 dias: ${m.ultimos7} · 7 dias anteriores: ${m.anteriores7} (${tend})`,
      m.intervaloMedio !== null ? `- Intervalo médio entre ocorrências: ${m.intervaloMedio.toFixed(1).replace(".", ",")} dias` : "",
      m.voltou ? `- Voltou a acontecer: ${m.voltou} ${m.voltou === 1 ? "chamado" : "chamados"} depois de marcado como resolvido` : "",
      ...notas("fato"),
    ].filter(Boolean), "- Sem fatos registrados."),
    ...sec("Chamados relacionados", ocorrencias.slice(0, 40).map((o) =>
      `- #${o.caso.numero || "sem nº"} (${br(o.caso.dia)}) ${o.caso.assunto}${o.manual ? " [vinculado à mão]" : o.provas.length ? ` — prova: ${o.provas.map((s) => s.trecho).join(" | ")}` : ""}`),
    "- Nenhum chamado."),
    ...sec("Evidências", notas("evidencia"), "- Nenhuma evidência registrada."),
    ...sec("Hipóteses (não confirmadas)", notas("hipotese"), "- Nenhuma hipótese registrada."),
    ...sec("Causa confirmada", p.causaConfirmada ? [p.causaConfirmada] : [], "Ainda não confirmada. Não há evidência suficiente para afirmar uma causa comum."),
    ...sec("Próximas ações", p.proximasAcoes ? p.proximasAcoes.split("\n").filter(Boolean).map((l) => `- ${l.replace(/^[-•]\s*/, "")}`) : [], "- Nenhuma ação registrada."),
    ...sec("Observações", notas("observacao"), "- Nenhuma."),
    p.investigacoes.length ? `Investigações relacionadas: ${p.investigacoes.map((n) => `#${n}`).join(", ")}` : "",
  ].filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n").trim();
}
