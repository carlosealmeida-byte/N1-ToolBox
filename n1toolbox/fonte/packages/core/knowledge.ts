/**
 * Base de conhecimento: divisão de documentos em artigos, proteção de credenciais e busca.
 * Tudo roda localmente; nada é enviado a serviços externos.
 */
import type { DocParagraph } from "./docx-reader";

export type KbSource = "documento" | "central-ajuda" | "manual" | "analise";
export type KbStatus = "aprovado" | "revisao" | "rejeitado" | "inativo";

export interface KbArticle {
  id: string;
  title: string;
  body: string;
  category: string;
  source: KbSource;
  sourceName: string;      // ex.: "Documentação Cadu 2.0"
  url?: string;
  status: KbStatus;
  redacted?: number;       // quantos segredos foram ocultados
  updatedAt: string;
}

/* ---------- Proteção de dados sensíveis ---------- */

const SECRET_PATTERNS: RegExp[] = [
  /((?:pass(?:word)?|senha|pwd|secret|client[_\s-]?secret|api[_\s-]?secret|access[_\s-]?token|token)\s*[:=]\s*)(\S[^\n]*)/gi,
];

/** Oculta senhas/tokens em texto ("Password: abc" → "Password: ••••••"). Devolve o texto e quantos foram ocultados. */
export function redactSecrets(text: string): { text: string; count: number } {
  let count = 0;
  let out = text;
  for (const re of SECRET_PATTERNS) {
    out = out.replace(re, (_m, label: string, value: string) => {
      // "token do banco", "token = ''" e afins não são segredos
      if (/^(do|da|de|no|na|mais|=|''|""|\(|\{)/i.test(value.trim()) || value.trim().length < 4) return label + value;
      count++;
      return label + "•••••• (oculto)";
    });
  }
  return { text: out, count };
}

/* ---------- Documento → artigos ---------- */

const PASSO = /^\s*\d{1,2}\s*[.)\-–]\s+\S/;       // "1. Acesse…", "2) Clique…" são passos, não novos artigos
const MSG_CANAL = /^Para continuarmos (?:com (?:a |sua )?integra[cç][aã]o)(?: de seu canal)?\s*([^,:]+?)\s*[,:]/i;

function isTitle(p: DocParagraph): boolean {
  if (p.table) return false;
  if (PASSO.test(p.text)) return false;
  if (p.heading > 0) return p.text.length <= 160;
  return p.bold && p.text.length <= 110 && !/[.;]$/.test(p.text) && !p.text.includes("\n");
}

function guessCategory(title: string, body: string): string {
  const t = `${title}\n${body}`.toLowerCase();
  if (/select |update |from [a-z_]+\./.test(t)) return "Consultas de banco";
  if (/para continuarmos com a integra/.test(t)) return "Dados para integração";
  if (/financ|fatura|cobran|serasa|contrat/.test(t)) return "Financeiro e contratos";
  if (/n2|n1|fila|direcionamento/.test(t)) return "Direcionamento de chamados";
  if (/pedido/.test(t)) return "Pedidos";
  if (/log[ií]stic|frete/.test(t)) return "Logística";
  if (/integra/.test(t)) return "Integrações";
  return "Procedimentos";
}

const MIN_ARTIGO = 200; // caracteres de conteúdo para uma seção virar artigo próprio

// Título de verdade (estilo Título/Heading do documento) que não é uma frase de conteúdo.
const tituloDeEstilo = (p: DocParagraph) => p.heading > 0 && !p.table && !PASSO.test(p.text) && p.text.length <= 160 && !/[.;]$/.test(p.text.trim());
// Subtítulo dentro do artigo: estilo de título ou linha curta em negrito com fonte maior (ex.: "1. Acesse as configurações").
const ehSubtitulo = (p: DocParagraph) => !!p.text && !p.table && p.text.length <= 120 && !/[.;]$/.test(p.text.trim())
  && (p.heading > 0 || (p.bold && (p.size ?? 0) >= 12));
/** Uma linha do artigo com a formatação do documento (ver textoPlano para a versão sem marcação). */
const linha = (p: DocParagraph) => {
  const t = p.md ?? p.text;
  let l = t;
  if (t && ehSubtitulo(p)) l = `### ${p.text}`;
  else if (t && p.list && !/^\s*([•\-–*]|\d{1,2}[.)])\s/.test(p.text)) l = `• ${t}`;
  const img = (ids?: string[]) => (ids ?? []).map((id) => `![](docx:${id})`);
  return [...img(p.imagensAntes), l, ...img(p.images)].filter(Boolean).join("\n");
};

/** Texto sem a marcação (para busca e para copiar). */
export function textoPlano(md: string): string {
  return md.split("\n").filter((l) => !/^!\[[^\]]*\]\([^)]*\)\s*$/.test(l.trim()))
    .map((l) => l.replace(/^###\s+/, "").replace(/\*\*([^*]+)\*\*/g, "$1").replace(/==([^=]+)==/g, "$1").replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, (_m, t, u) => (t === u ? u : `${t} (${u})`)))
    .join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const juntarLinhas = (ps: DocParagraph[]) => {
  let out = "";
  ps.forEach((p, i) => {
    const l = linha(p);
    if (!l) return;
    const ant = ps[i - 1];
    out += out ? (p.list && ant?.list ? "\n" : "\n\n") : "";
    out += l;
  });
  return out;
};

/**
 * Documento dividido em seções (Google Docs exporta cada página/aba de assunto como uma seção): cada seção é
 * um assunto. Dentro dela, Título 1/2 começa outro artigo; o resto (passos, avisos, imagens) fica junto.
 */
function dividirPorSecoes(paragraphs: DocParagraph[], sourceName: string) {
  const grupos: DocParagraph[][] = [[]];
  for (const p of paragraphs) {
    grupos[grupos.length - 1].push(p);
    if (p.fimDeSecao) grupos.push([]);
  }
  const partes: DocParagraph[][] = [];
  for (const g of grupos) {
    let atual: DocParagraph[] = [];
    for (const p of g) {
      const quebra = p.heading > 0 && p.heading <= 2 && tituloDeEstilo(p) && atual.some((x) => x.text || x.images);
      if (quebra) { partes.push(atual); atual = []; }
      atual.push(p);
    }
    partes.push(atual);
  }
  const sections: { title: string; lines: string[] }[] = [];
  const vistos = new Set<string>();
  for (const parte of partes) {
    const ps = parte.filter((p) => p.text || p.images || p.imagensAntes);
    if (!ps.length) continue;
    const primeira = ps.find((p) => p.text)!;
    if (!primeira) continue;
    const canal = primeira.text.match(MSG_CANAL);
    const linha1 = primeira.text.split("\n")[0].trim();
    let titulo: string;
    let corpo = ps;
    const estilo = ps.find((p) => p.heading > 0 && p.heading <= 2 && tituloDeEstilo(p));
    if (canal) titulo = `Dados para integração — ${canal[1].replace(/^(seu canal|canal)\s+/i, "").trim()}`;
    else if (estilo) { titulo = estilo.text; corpo = ps.filter((p) => p !== estilo); }
    else if (primeira.text.length <= 120 && !primeira.text.includes("\n") && !/[.;]$/.test(primeira.text.trim()) && !primeira.list && !primeira.table) { titulo = primeira.text.replace(/:$/, ""); corpo = ps.filter((p) => p !== primeira); }
    else titulo = linha1.length <= 90 ? linha1.replace(/[:.]$/, "") : linha1.slice(0, 90).replace(/\s+\S*$/, "") + "…";
    const texto = juntarLinhas(corpo);
    // O Google Docs repete o mesmo texto em abas diferentes: fica um artigo só.
    const chave = `${titulo}\n${texto}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    if (texto.trim()) sections.push({ title: titulo || sourceName, lines: [texto] });
  }
  return sections;
}

/**
 * Documento com títulos de verdade (ex.: Google Docs com "Título 1/2/3", exportado como .docx):
 * cada título vira um artigo com exatamente o conteúdo até o próximo título. Negrito no meio do texto
 * NÃO quebra o artigo (era isso que misturava pedaços de seções diferentes).
 */
function dividirPorTitulos(paragraphs: DocParagraph[], sourceName: string) {
  const sections: { title: string; lines: string[] }[] = [];
  const pilha: { nivel: number; titulo: string; secao: { lines: string[] } }[] = [];
  let atual: { title: string; lines: string[] } | null = null;
  const fechar = () => { if (atual && atual.lines.join("").trim()) sections.push(atual); };
  for (const p of paragraphs) {
    if (tituloDeEstilo(p)) {
      fechar();
      while (pilha.length && pilha[pilha.length - 1].nivel >= p.heading) pilha.pop();
      // Título sem conteúdo próprio logo acima (ex.: "Magalu" > "Erro na migração") vira prefixo do título.
      const topo = pilha[pilha.length - 1];
      const pai = topo && !topo.secao.lines.join("").trim() ? topo.titulo : "";
      const titulo = p.text.replace(/:$/, "").trim();
      atual = { title: pai && titulo.length < 70 && !titulo.toLowerCase().includes(pai.toLowerCase()) ? `${pai} — ${titulo}` : titulo, lines: [] };
      pilha.push({ nivel: p.heading, titulo, secao: atual });
      continue;
    }
    if (!atual) atual = { title: sourceName, lines: [] };
    atual.lines.push(linha(p));
  }
  fechar();
  return sections;
}

export function splitDocument(paragraphs: DocParagraph[], sourceName: string, makeId: () => string): KbArticle[] {
  // Documento com várias seções (uma por assunto): a seção manda. Depois, 3+ títulos de estilo. Sem nada
  // disso, cai na regra antiga (negrito + heurísticas).
  const secoes = paragraphs.filter((p) => p.fimDeSecao).length;
  if (secoes >= 5) return montarArtigos(dividirPorSecoes(paragraphs, sourceName), sourceName, makeId);
  paragraphs = paragraphs.filter((p) => p.text || p.images);
  if (paragraphs.filter(tituloDeEstilo).length >= 3) return montarArtigos(dividirPorTitulos(paragraphs, sourceName), sourceName, makeId);
  const sections: { title: string; lines: string[] }[] = [];
  let current = { title: sourceName, lines: [] as string[] };
  for (const p of paragraphs) {
    const canal = p.text.match(MSG_CANAL);
    if (canal) {
      // Cada mensagem de dados para integração vira um artigo próprio do canal.
      if (current.lines.length || current.title !== sourceName) sections.push(current);
      current = { title: `Dados para integração — ${canal[1].replace(/^(seu canal|canal)\s+/i, "").trim()}`, lines: [p.text] };
      continue;
    }
    if (isTitle(p)) {
      if (current.lines.length || current.title !== sourceName) sections.push(current);
      current = { title: p.text.replace(/:$/, ""), lines: [] };
    } else current.lines.push(linha(p));
  }
  sections.push(current);

  // Títulos seguidos sem conteúdo viram um só ("Integração de Canal" + "Verificar plano" ...).
  const merged: { title: string; lines: string[] }[] = [];
  for (const s of sections) {
    const prev = merged[merged.length - 1];
    if (prev && prev.lines.length === 0) { prev.lines.push(s.title, ...s.lines); continue; }
    // Seções curtas (ex.: um título por campo da tela, "No campo Data, permite…") entram no artigo anterior:
    // sozinhas viram trechos soltos que poluem a busca.
    const tituloDeFrase = /[.;]$/.test(s.title.trim()) || s.title.length > 70; // "No campo X, permite…": é texto, não tópico
    const ehCanal = s.title.startsWith("Dados para integração");
    if (prev && !ehCanal && (s.lines.join("").length < 25 || (tituloDeFrase && s.lines.join("").length < MIN_ARTIGO))) {
      prev.lines.push(s.title, ...s.lines);
      continue;
    }
    merged.push({ ...s });
  }

  return montarArtigos(merged, sourceName, makeId);
}

function montarArtigos(merged: { title: string; lines: string[] }[], sourceName: string, makeId: () => string): KbArticle[] {
  const now = new Date().toISOString();
  return merged
    .filter((s) => s.lines.join("").trim().length > 0)
    .map((s) => {
      const raw = s.lines.join("\n");
      const { text, count } = redactSecrets(raw);
      return {
        id: makeId(), title: s.title.slice(0, 140), body: text, category: guessCategory(s.title, text),
        source: "documento" as const, sourceName, status: "aprovado" as const, redacted: count || undefined, updatedAt: now,
      };
    });
}

/** Mensagens "Para continuarmos com a integração de seu canal X..." viram templates prontos. */
export function extractChannelTemplates(paragraphs: DocParagraph[]): { title: string; body: string }[] {
  const out: { title: string; body: string }[] = [];
  for (let i = 0; i < paragraphs.length; i++) {
    const m = paragraphs[i].text.match(/^Para continuarmos (?:com (?:a )?(?:sua )?integração|com a integração de seu canal)\s*(?:de seu canal)?\s*([^,:]+?)\s*[,:]/i);
    if (!m) continue;
    const lines = [paragraphs[i].text];
    for (let j = i + 1; j < paragraphs.length && j <= i + 12; j++) {
      const t = paragraphs[j].text;
      if (/^Para continuarmos/i.test(t) || isTitle(paragraphs[j])) break;
      lines.push(/^(fico no aguardo|qualquer d[uú]vida)/i.test(t) ? t : `• ${t.replace(/^•\s*/, "")}`);
      if (/^fico no aguardo/i.test(t)) break;
    }
    const canal = m[1].replace(/^(seu canal|canal)\s+/i, "").trim();
    out.push({ title: `Dados para integração — ${canal}`, body: `Olá, {{nome_cliente}}!\n\n${lines.join("\n")}` });
  }
  return out;
}

/* ---------- Busca ---------- */

export function normalize(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

const STOP = new Set("a o e de da do das dos em no na nos nas um uma para por com que se ao ou os as como mais nao sim sem seu sua".split(" "));

export function tokens(s: string): string[] {
  return normalize(s).split(/[^a-z0-9_.-]+/).filter((t) => t.length > 1 && !STOP.has(t));
}

export interface KbHit { article: KbArticle; score: number; snippet: string; /** fração dos termos encontrados (0 a 1) */ cobertura: number }

/** Busca textual com peso no título, frase exata e identificadores (pedido, SKU, chave Jira, código de erro). */
export function searchKb(articles: KbArticle[], query: string, limit = 30): KbHit[] {
  const q = query.trim();
  if (!q) return [];
  const qn = normalize(q);
  const qt = [...new Set(tokens(q))];
  const hits: KbHit[] = [];
  for (const a of articles) {
    if (a.status === "inativo" || a.status === "rejeitado") continue;
    const title = normalize(a.title);
    const plano = textoPlano(a.body);
    const body = normalize(plano);
    let score = 0;
    if (title.includes(qn)) score += 12;
    else if (body.includes(qn)) score += 6;
    let matched = 0;
    for (const t of qt) {
      const inTitle = title.includes(t);
      const inBody = body.includes(t);
      if (inTitle) score += 3;
      if (inBody) score += 1 + Math.min(3, body.split(t).length - 2) * 0.3;
      if (inTitle || inBody) matched++;
    }
    // Precisa bater em pelo menos 2 termos (ou no único termo) e em boa parte deles: um termo genérico
    // sozinho ("pedido") não basta para dizer que o artigo trata do mesmo problema.
    if (!title.includes(qn) && !body.includes(qn)) {
      if (matched < Math.min(2, qt.length)) continue;
      if (qt.length >= 4 && matched / qt.length < 0.35) continue;
    }
    if (qt.length) score *= 0.4 + 0.6 * (matched / qt.length);
    if (score <= 0.5) continue;
    const idx = Math.max(0, body.indexOf(qt.find((t) => body.includes(t)) ?? qn));
    const start = Math.max(0, idx - 60);
    const snippet = (start > 0 ? "…" : "") + plano.slice(start, start + 220).replace(/\s+/g, " ") + (plano.length > start + 220 ? "…" : "");
    hits.push({ article: a, score, snippet, cobertura: qt.length ? matched / qt.length : 1 });
  }
  hits.sort((x, y) => y.score - x.score);
  const melhor = hits[0]?.score ?? 0;
  return hits.filter((h) => h.score >= melhor * 0.35).slice(0, limit); // corta a cauda pouco relevante
}
