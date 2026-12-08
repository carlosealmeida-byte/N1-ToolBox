/**
 * Base de casos do Salesforce montada a partir de um relatório (CSV) que o próprio analista cria.
 * Sem API: a extensão baixa a exportação do relatório com a sessão do navegador e o app pesquisa localmente.
 * Só entram casos da Unidade de Negócio PLUGG.TO (quando a coluna existe no relatório).
 */
import { parseCsv } from "./sheet-validator";
import { searchKb, type KbArticle } from "./knowledge";
import { chaveConversa, textoDaConversa, type ConversaCaso } from "./conversa-casos";

export interface CasoBase {
  id: string; numero: string; assunto: string; descricao: string; status: string; unidade: string;
  conta: string; abertura: string; fechamento: string; responsavel: string; solucao: string[];
}

const COLUNAS: Record<Exclude<keyof CasoBase, "solucao">, RegExp> = {
  id: /^(id do caso|case id|id|id do registro|record id)$/,
  numero: /n[uú]mero do caso|case number|^n[uú]mero$|^caso$|^n[º°o]\.? ?(do )?caso/,
  assunto: /^assunto|^subject/,
  descricao: /descri[cç][aã]o|description/,
  status: /^status/,
  unidade: /unidade de neg|business unit/,
  conta: /nome da conta|^conta|account name/,
  abertura: /abert|cria[cç][aã]o|criad|opened|created/,
  fechamento: /fecha|encerr|closed/,
  responsavel: /propriet[aá]rio|owner|respons[aá]vel|^analista/,
};
const SOLUCAO = /solu[cç][aã]o|resolu[cç][aã]o|causa|resposta|coment[aá]rio|parecer|conclus/;

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, "").toUpperCase();

/** Lê o CSV exportado do relatório. A exportação do Salesforce termina com linhas de rodapé (título, copyright): são ignoradas. */
export function lerRelatorioCsv(csv: string, unidadeEsperada = "PLUGG.TO") {
  const { headers, rows } = parseCsv(csv, "relatorio.csv");
  return lerRelatorioLinhas([headers, ...rows], unidadeEsperada);
}

/**
 * Lê as linhas de um relatório (CSV ou planilha .xlsx exportada à mão). Na exportação "formatada" do
 * Salesforce o cabeçalho não é a 1ª linha (vem título e filtros antes): procura a linha com as colunas.
 */
export function lerRelatorioLinhas(linhas: string[][], unidadeEsperada = "PLUGG.TO"): { casos: CasoBase[]; colunas: string[]; outrasUnidades: number } {
  const ehCabecalho = (l: string[]) => l.some((c) => COLUNAS.assunto.test(c.trim().toLowerCase())) || l.some((c) => COLUNAS.numero.test(c.trim().toLowerCase()));
  const inicio = Math.max(0, linhas.slice(0, 30).findIndex(ehCabecalho));
  const headers = (linhas[inicio] ?? []).map((c) => String(c ?? ""));
  const rows = linhas.slice(inicio + 1).map((l) => l.map((c) => String(c ?? "")));
  const h = headers.map((x) => x.trim().toLowerCase());
  const idx = Object.fromEntries(Object.entries(COLUNAS).map(([k, re]) => [k, h.findIndex((c) => re.test(c))])) as Record<string, number>;
  const solucoes = h.map((c, i) => (SOLUCAO.test(c) && i !== idx.descricao && i !== idx.assunto ? i : -1)).filter((i) => i >= 0);
  if (idx.numero < 0 && idx.assunto < 0) throw new Error("O relatório precisa ter pelo menos as colunas Número do caso e Assunto.");
  const pegar = (r: string[], k: string) => (idx[k] >= 0 ? (r[idx[k]] ?? "").trim() : "");
  let outrasUnidades = 0;
  const casos: CasoBase[] = [];
  const vistos = new Set<string>();
  for (const r of rows) {
    if (r.length < 2 || r.every((c) => !c.trim())) continue;
    const numero = pegar(r, "numero");
    const assunto = pegar(r, "assunto");
    if (!numero && !assunto) continue;
    if (idx.numero >= 0 && numero && !/\d/.test(numero)) continue; // rodapé do relatório
    const unidade = pegar(r, "unidade");
    if (unidade && norm(unidade) !== norm(unidadeEsperada)) { outrasUnidades++; continue; }
    const chave = numero || `${assunto}|${pegar(r, "abertura")}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    // Sem a coluna de ID: usa qualquer célula com cara de ID de caso (começa com 500), para o link abrir o caso.
    const id = pegar(r, "id") || (r.find((c) => /^500[a-zA-Z0-9]{12}([a-zA-Z0-9]{3})?$/.test(c.trim())) ?? "").trim();
    casos.push({
      id, numero, assunto, descricao: pegar(r, "descricao").slice(0, 4000), status: pegar(r, "status"), unidade,
      conta: pegar(r, "conta"), abertura: pegar(r, "abertura"), fechamento: pegar(r, "fechamento"), responsavel: pegar(r, "responsavel"),
      solucao: solucoes.map((i) => [headers[i].trim(), (r[i] ?? "").trim()] as const).filter(([, v]) => v).map(([k, v]) => `${k}: ${v.slice(0, 3000)}`),
    });
  }
  return { casos, colunas: headers.map((x) => x.trim()).filter(Boolean), outrasUnidades };
}

/**
 * Junta casos lidos da visualização do relatório (só as 2.000 primeiras linhas) com a base que já existe:
 * o caso que veio agora substitui o antigo de mesmo número; os outros antigos ficam.
 */
export function juntarCasos(antigos: CasoBase[], novos: CasoBase[]): { casos: CasoBase[]; novos: number; atualizados: number } {
  const chave = (c: CasoBase) => c.numero || c.id || `${c.assunto}|${c.abertura}`;
  const antes = new Map(antigos.map((c) => [chave(c), c]));
  let novosN = 0, atualizados = 0;
  const vistos = new Set<string>();
  const casos: CasoBase[] = [];
  for (const c of novos) {
    const k = chave(c);
    if (vistos.has(k)) continue;
    vistos.add(k);
    const velho = antes.get(k);
    if (!velho) novosN++; else if (JSON.stringify(velho) !== JSON.stringify(c)) atualizados++;
    // A visualização corta textos longos; se o antigo tinha mais texto, fica o antigo.
    casos.push(velho ? { ...c, descricao: velho.descricao.length > c.descricao.length ? velho.descricao : c.descricao,
      solucao: velho.solucao.join("").length > c.solucao.join("").length ? velho.solucao : c.solucao, id: c.id || velho.id } : c);
  }
  for (const c of antigos) if (!vistos.has(chave(c))) casos.push(c);
  return { casos, novos: novosN, atualizados };
}

/**
 * Casos da base mais parecidos com os termos (mesma regra de relevância da Base de Conhecimento).
 * Com a troca de e-mails lida, a pergunta do seller e as respostas do time também contam na busca.
 */
export function buscarCasosBase(casos: CasoBase[], termos: string, ignorarNumero = "", limite = 8, conversas: Record<string, ConversaCaso> = {}) {
  const lista = casos.filter((c) => !ignorarNumero || c.numero !== ignorarNumero);
  const artigos: KbArticle[] = lista.map((c, i) => ({
    id: String(i), title: c.assunto, body: `${c.descricao}\n${c.solucao.join("\n")}\n${textoDaConversa(conversas[chaveConversa(c)])}`, category: c.status, source: "analise",
    sourceName: "Salesforce", status: "aprovado", updatedAt: c.fechamento || c.abertura,
  }));
  return searchKb(artigos, termos, limite).map((h) => {
    const caso = lista[Number(h.article.id)];
    return { caso, conversa: conversas[chaveConversa(caso)] as ConversaCaso | undefined, score: h.score, cobertura: h.cobertura };
  });
}

/** ID do relatório a partir do link colado (Lightning ou clássico) ou do próprio ID. */
export function idDoRelatorio(texto: string): string {
  return texto.match(/\b(00O[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?)\b/)?.[1] ?? "";
}
