/**
 * Adaptadores de plataforma + normalizador: transformam o que a extensão (ou o motor, com token do Jira) leu
 * do Salesforce e do Jira no Registro comum (modelo.ts), e dizem o que foi e o que não foi obtido (Cobertura).
 *
 * Coleta por relevância: dos campos personalizados do Salesforce só entram os que costumam ajudar a investigar
 * (erro, pedido, integração, canal, causa, solução...). Dados pessoais (telefone, e-mail, endereço, CPF) e
 * campos de interface ficam de fora. Nada é presumido: campo que não veio fica vazio e entra em "ausentes".
 */
import type { Cobertura, Interacao, Registro, Texto } from "./modelo";

const sem = (s: string) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/* ---------- Formatos de entrada (o que os coletores devolvem) ---------- */

export interface CasoSalesforceBruto {
  id?: string; numero?: string; url?: string; assunto?: string; descricao?: string; status?: string; prioridade?: string;
  conta?: string; responsavel?: string; unidadeNegocio?: string; criadoEm?: string; atualizadoEm?: string;
  campos?: Record<string, string>;
  feed?: { autor?: string; data?: string; corpo?: string }[];
  comentarios?: string[];
  solucao?: string[];
  /** como a extensão leu: "lightning" (aba minimizada), "pagina-classica", "captura" (aba aberta pelo analista) */
  metodo?: string;
  feedBlocos?: number;
}

export interface JiraBruto {
  key: string; titulo?: string; status?: string; resolucao?: string; versoes?: string[]; descricao?: string;
  comentarios?: { autor?: string; data?: string; texto?: string }[];
  relacionadas?: string[]; url?: string;
  /* campos ampliados (extensão 0.8+ / motor com token) */
  tipo?: string; prioridade?: string; responsavel?: string; labels?: string[]; componentes?: string[];
  criado?: string; atualizado?: string;
  /** statusCategory.key do Jira: "new" | "indeterminate" | "done" */
  categoriaStatus?: string;
  links?: { key: string; tipo?: string; direcao?: string; status?: string }[];
  historico?: { autor?: string; data?: string; campo?: string; de?: string; para?: string }[];
}

/* ---------- Relevância dos campos do Salesforce ---------- */

const PRINCIPAIS = {
  numero: ["número do caso", "numero do caso", "case number"],
  assunto: ["assunto", "subject"],
  descricao: ["descrição", "descricao", "description"],
  status: ["status"],
  prioridade: ["prioridade", "priority"],
  responsavel: ["proprietário do caso", "proprietario do caso", "proprietário", "case owner", "owner"],
  categoria: ["tipo", "type", "motivo", "categoria", "category", "reason", "motivo do caso", "sub-motivo", "submotivo"],
  criadoEm: ["data/hora de abertura", "data de abertura", "data de criação", "date/time opened", "created date", "criado por"],
  atualizadoEm: ["data da última modificação", "última modificação por", "last modified date", "last modified by", "data/hora da última modificação"],
};

const RELEVANTE = /erro|error|c[oó]digo|code|pedido|order|integra|canal|marketplace|sku|produto|an[uú]ncio|api|endpoint|url|log|ambiente|environment|causa|solu[cç]|resolu|jira|bug|issue|motivo|tipo|categoria|m[oó]dulo|seller|origem|sistema|vers[aã]o|transa[cç]|protocolo|nota|nf|chave|id\b|plataforma|erp|unidade|conta|account|prioridade|severidade|impacto/i;
const PESSOAL = /telefone|phone|celular|mobile|e-?mail|endere[cç]o|address|cpf|rg\b|nascimento|birth|contato|contact name|nome do contato|whatsapp|fax/i;
const INTERFACE = /^(visualiza[cç][aã]o|editar|edit|alterar|change|mais|more|a[cç][oõ]es|actions)$/i;
const MAX_CAMPOS = 25;

const achar = (mapa: Record<string, string>, nomes: string[]) => {
  for (const n of nomes) {
    const k = Object.keys(mapa).find((x) => sem(x) === sem(n));
    if (k && mapa[k]?.trim()) return mapa[k].trim();
  }
  return "";
};

/** Escolhe os campos personalizados relevantes; devolve também quantos foram deixados de fora (e por quê). */
export function camposRelevantes(mapa: Record<string, string>): { campos: Record<string, string>; pessoais: number; irrelevantes: number } {
  const usados = new Set(Object.values(PRINCIPAIS).flat().map(sem));
  const campos: Record<string, string> = {};
  let pessoais = 0, irrelevantes = 0;
  for (const [k, v] of Object.entries(mapa || {})) {
    const valor = String(v ?? "").trim();
    if (!valor || valor === "-" || INTERFACE.test(k) || usados.has(sem(k))) continue;
    if (PESSOAL.test(k)) { pessoais++; continue; }
    if (!RELEVANTE.test(k) && !/\b(erro|error|exception|http|\d{3}\b)/i.test(valor)) { irrelevantes++; continue; }
    if (Object.keys(campos).length >= MAX_CAMPOS) { irrelevantes++; continue; }
    campos[k.slice(0, 80)] = valor.slice(0, 2000);
  }
  return { campos, pessoais, irrelevantes };
}

/* ---------- Categoria de status (sem presumir nomes fixos) ---------- */

export function categoriaDoStatus(status: string, chaveCategoria = ""): Registro["categoriaStatus"] {
  const s = sem(status);
  if (/valida|homolog|\bqa\b|review|revis|teste|test|aguardando (cliente|retorno|aprova)|ready for/.test(s)) return "validacao";
  const k = sem(chaveCategoria);
  if (k === "done") return "concluido";
  if (k === "new") return "aberto";
  if (k === "indeterminate") return "andamento";
  if (/resolvid|fechad|conclu|encerrad|finaliz|closed|done|solved|resolved|cancelad/.test(s)) return "concluido";
  if (/andamento|progress|analise|analysis|desenvolv|development|atendimento|trabalhando|doing|pendente/.test(s)) return "andamento";
  if (/abert|novo|new|open|to do|a fazer|backlog|reabert|reopen/.test(s)) return "aberto";
  return "";
}

export type SituacaoIssue = "aberta" | "em_analise" | "em_desenvolvimento" | "aguardando_validacao" | "resolvida" | "reaberta" | "desconhecida";
export const SITUACOES_ISSUE: Record<SituacaoIssue, string> = {
  aberta: "Aberta", em_analise: "Em análise", em_desenvolvimento: "Em desenvolvimento", aguardando_validacao: "Aguardando validação",
  resolvida: "Resolvida", reaberta: "Reaberta", desconhecida: "Situação não identificada",
};

/** Situação da issue a partir do status real (nome da instalação) e da categoria que o Jira informa. */
export function situacaoIssue(r: Pick<Registro, "status" | "categoriaStatus">): SituacaoIssue {
  const s = sem(r.status);
  if (/reabert|reopen/.test(s)) return "reaberta";
  if (r.categoriaStatus === "validacao") return "aguardando_validacao";
  if (r.categoriaStatus === "concluido") return "resolvida";
  if (/desenvolv|develop|code review|implement|doing|fazendo/.test(s)) return "em_desenvolvimento";
  if (/analis|analys|triag|investig|refin/.test(s)) return "em_analise";
  if (r.categoriaStatus === "andamento") return "em_analise";
  if (r.categoriaStatus === "aberto") return "aberta";
  return "desconhecida";
}

/* ---------- Salesforce ---------- */

const vazioRegistro = (fonte: Registro["fonte"]): Registro => ({
  fonte, id: "", chave: "", url: "", titulo: "", descricao: "", status: "", categoriaStatus: "", prioridade: "", responsavel: "", categoria: "",
  criadoEm: "", atualizadoEm: "", campos: {}, interacoes: [], rotulos: [], componentes: [], links: [], versoes: [], resolucao: "",
});

/** Comentário no formato "Autor · data\ntexto" (o que a extensão manda em `comentarios`). */
function interacaoDeTexto(t: string): Interacao {
  const [cab, ...resto] = String(t || "").split("\n");
  const m = cab.match(/^(.{1,80}?)\s·\s(.{4,40})$/);
  if (m && resto.length) return { autor: m[1].trim(), data: m[2].trim(), texto: resto.join("\n").trim(), tipo: "comentario" };
  return { autor: "", data: "", texto: String(t || "").trim(), tipo: "comentario" };
}

export function normalizarSalesforce(c: CasoSalesforceBruto): { registro: Registro; cobertura: Cobertura } {
  const mapa = c.campos ?? {};
  const r = vazioRegistro("salesforce");
  r.id = String(c.id || "");
  r.chave = String(c.numero || achar(mapa, PRINCIPAIS.numero) || "").trim();
  r.url = String(c.url || "");
  r.titulo = String(c.assunto || achar(mapa, PRINCIPAIS.assunto) || "").trim();
  r.descricao = String(c.descricao || achar(mapa, PRINCIPAIS.descricao) || "").trim();
  r.status = String(c.status || achar(mapa, PRINCIPAIS.status) || "").trim();
  r.categoriaStatus = categoriaDoStatus(r.status);
  r.prioridade = String(c.prioridade || achar(mapa, PRINCIPAIS.prioridade) || "").trim();
  r.responsavel = String(c.responsavel || achar(mapa, PRINCIPAIS.responsavel) || "").trim();
  r.categoria = achar(mapa, PRINCIPAIS.categoria);
  r.criadoEm = String(c.criadoEm || achar(mapa, PRINCIPAIS.criadoEm) || "").trim();
  r.atualizadoEm = String(c.atualizadoEm || achar(mapa, PRINCIPAIS.atualizadoEm) || "").trim();
  const rel = camposRelevantes(mapa);
  r.campos = rel.campos;
  if (c.conta?.trim()) r.campos["Conta"] = c.conta.trim();
  if (c.unidadeNegocio?.trim()) r.campos["Unidade de Negócio"] = c.unidadeNegocio.trim();
  for (const s of c.solucao ?? []) {
    const [k, ...v] = s.split(":");
    if (k && v.length && !r.campos[k.trim()]) r.campos[k.trim().slice(0, 80)] = v.join(":").trim().slice(0, 2000);
  }
  const feed = (c.feed ?? []).filter((x) => x?.corpo?.trim())
    .map((x): Interacao => ({ autor: String(x.autor || ""), data: String(x.data || ""), texto: String(x.corpo).slice(0, 8000), tipo: "email" }));
  r.interacoes = feed.length ? feed : (c.comentarios ?? []).filter((x) => x?.trim()).map(interacaoDeTexto);
  // Referências explícitas ao Jira em qualquer campo do caso viram links (o adaptador não decide se é bug: só registra).
  const tudo = [r.descricao, ...Object.values(r.campos), ...Object.values(mapa)].join("\n");
  for (const m of tudo.matchAll(/https?:\/\/[^\s"'<>]+\/browse\/([A-Z][A-Z0-9]+-\d+)/g))
    if (!r.links.some((l) => l.chave === m[1])) r.links.push({ chave: m[1], tipo: "link no chamado", url: m[0] });

  const esperado: [string, string][] = [["número", r.chave], ["assunto", r.titulo], ["descrição", r.descricao], ["status", r.status],
    ["prioridade", r.prioridade], ["responsável", r.responsavel], ["categoria", r.categoria], ["data de criação", r.criadoEm],
    ["última atualização", r.atualizadoEm], ["comentários/e-mails", r.interacoes.length ? "ok" : ""]];
  const metodo = c.metodo || (feed.length ? "lightning" : "captura");
  const cobertura: Cobertura = {
    fonte: "salesforce", registro: r.chave || r.id, metodo,
    obtidos: esperado.filter(([, v]) => v).map(([k]) => k).concat(Object.keys(r.campos).length ? [`${Object.keys(r.campos).length} campo(s) adicionais relevantes`] : []),
    ausentes: esperado.filter(([, v]) => !v).map(([campo]) => ({
      campo,
      motivo: campo === "comentários/e-mails" && (c.feedBlocos ?? 0) > 0 ? "O feed apareceu, mas os itens não puderam ser lidos." : "Não estava visível/acessível na página do caso.",
    })),
    incompleta: !r.descricao || (!r.interacoes.length && (c.feedBlocos ?? 0) > 0),
  };
  if (rel.pessoais) cobertura.ausentes.push({ campo: `${rel.pessoais} campo(s) pessoais`, motivo: "Não coletados de propósito (dados pessoais desnecessários)." });
  return { registro: r, cobertura };
}

/* ---------- Jira ---------- */

export function normalizarJira(j: JiraBruto): { registro: Registro; cobertura: Cobertura } {
  const r = vazioRegistro("jira");
  r.id = j.key; r.chave = j.key; r.url = j.url || "";
  r.titulo = j.titulo || ""; r.descricao = j.descricao || ""; r.status = j.status || "";
  r.categoriaStatus = categoriaDoStatus(r.status, j.categoriaStatus || "");
  r.prioridade = j.prioridade || ""; r.responsavel = j.responsavel || ""; r.categoria = j.tipo || "";
  r.criadoEm = j.criado || ""; r.atualizadoEm = j.atualizado || "";
  r.rotulos = j.labels ?? []; r.componentes = j.componentes ?? []; r.versoes = j.versoes ?? []; r.resolucao = j.resolucao || "";
  r.interacoes = (j.comentarios ?? []).filter((c) => c?.texto?.trim())
    .map((c): Interacao => ({ autor: c.autor || "", data: c.data || "", texto: String(c.texto).slice(0, 8000), tipo: "comentario" }));
  for (const h of j.historico ?? []) if (h.campo) r.interacoes.push({ autor: h.autor || "", data: h.data || "", texto: `${h.campo}: ${h.de || "—"} → ${h.para || "—"}`, tipo: "alteracao" });
  r.links = (j.links?.length ? j.links : (j.relacionadas ?? []).map((key) => ({ key, tipo: "relacionada" })))
    .map((l) => ({ chave: l.key, tipo: [l.tipo, "direcao" in l ? l.direcao : ""].filter(Boolean).join(" "), status: "status" in l ? l.status : undefined }));
  const esperado: [string, string | number][] = [["resumo", r.titulo], ["descrição", r.descricao], ["status", r.status], ["prioridade", r.prioridade],
    ["responsável", r.responsavel], ["labels", r.rotulos.length], ["componentes", r.componentes.length], ["comentários", r.interacoes.length],
    ["datas", r.criadoEm || r.atualizadoEm], ["links", r.links.length]];
  // Campos ampliados só vêm na extensão 0.8+ ou no motor atualizado: sem eles, a coleta é parcial (não "vazia").
  const ampliado = j.categoriaStatus !== undefined || j.criado !== undefined;
  return {
    registro: r,
    cobertura: {
      fonte: "jira", registro: r.chave, metodo: ampliado ? "rest-api" : "rest-api (campos básicos)",
      obtidos: esperado.filter(([, v]) => v).map(([k]) => k),
      ausentes: esperado.filter(([, v]) => !v).map(([campo]) => ({ campo, motivo: ampliado ? "Vazio na issue." : "Não informado por esta versão da coleta." })),
      incompleta: !ampliado,
    },
  };
}

/* ---------- Textos para o extrator ---------- */

/** Todos os textos de um registro, cada um com o campo de origem. */
export function textosDoRegistro(r: Registro): Texto[] {
  const t: Texto[] = [];
  const add = (campo: string, texto: string, autor?: string, data?: string) => { if (texto?.trim()) t.push({ fonte: r.fonte, registro: r.chave || r.id, campo, texto, autor, data }); };
  add("titulo", r.titulo);
  add("descricao", r.descricao);
  for (const [k, v] of Object.entries(r.campos)) add(`campo:${k}`, v);
  r.interacoes.forEach((i, n) => add(`${i.tipo}[${n + 1}]`, i.texto, i.autor, i.data));
  return t;
}
