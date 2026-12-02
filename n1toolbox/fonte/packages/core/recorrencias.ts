/**
 * Recorrências: agrupa os casos por tema (assunto do problema) e por dia, para o painel de
 * Diagnóstico e Recorrências. Só usa dados reais (base de casos do Salesforce e chamados analisados no app).
 * Lógica pura, sem React: testada em core.test.ts.
 */

const sem = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export interface Tema { id: string; nome: string; re: RegExp; termos: string }

/**
 * Temas na ordem de prioridade (o primeiro que bater no assunto ganha; depois, o que mais aparece na descrição).
 * Regex sobre texto sem acento e em minúsculas. `termos` é o que vai para a busca no Jira.
 */
export const TEMAS: Tema[] = [
  { id: "pedido-nao-integrado", nome: "Pedido não integrado", termos: "pedido integração",
    re: /pedidos?(?: \w+){0,3}? (?:nao|sem)(?: \w+){0,2}? (?:integr|import|entr|sub|cheg|aparec|baix|sincroniz|ca[ií])\w*|(?:nao|sem) (?:integr|import|subi|cheg|baix)\w* (?:o |os |do |dos )?pedidos?|pedidos? (?:faltando|parad\w*|travad\w*|pendentes? de integr\w*)|integra\w* (?:de |do |dos )?pedidos?/g },
  { id: "nota-fiscal", nome: "Nota fiscal", termos: "nota fiscal",
    re: /\b(?:nf-?e?s?|nfs-?e|notas? fisca(?:l|is)|nota|danfe|xml|chave de acesso|faturamento|faturad[oa]s?)\b/g },
  { id: "status-pedido", nome: "Status do pedido", termos: "status pedido",
    re: /\bstatus\b|\b(?:enviado|entregue|rastreio|rastreamento|tracking)\b/g },
  { id: "cancelamento", nome: "Cancelamento e devolução", termos: "cancelamento",
    re: /\b(?:cancela\w*|devoluc\w*|devolvid\w*|reembolso|estorno)\b/g },
  { id: "estoque", nome: "Estoque", termos: "estoque", re: /\b(?:estoques?|saldo)\b/g },
  { id: "preco", nome: "Preço", termos: "preço", re: /\b(?:precos?|promoc\w*)\b/g },
  { id: "anuncio", nome: "Anúncios e produtos", termos: "anúncio produto",
    re: /\b(?:anuncios?|produtos?|skus?|catalogo|variac\w*|publica\w*|imagens?|fotos?|categoria)\b/g },
  { id: "envio", nome: "Envio e etiqueta", termos: "etiqueta envio",
    re: /\b(?:etiquetas?|frete|envios?|coleta|logistica|transportadora|full|flex)\b/g },
  { id: "conexao", nome: "Conexão e token", termos: "token autenticação",
    re: /\b(?:token|autentica\w*|autoriza\w*|desconect\w*|reconect\w*|credenciais?|login|senha|expir\w*|401|403)\b/g },
  { id: "integracao", nome: "Configuração de integração", termos: "integração configuração",
    re: /\b(?:integra\w*|configura\w*|homologa\w*|ativa\w*|conectar|vincul\w*|hub|erp)\b/g },
  { id: "financeiro", nome: "Financeiro e plano", termos: "financeiro",
    re: /\b(?:financ\w*|boletos?|cobranc\w*|planos?|contrat\w*|mensalidade|pagamentos?)\b/g },
];
export const OUTROS = { id: "outros", nome: "Outros" };

export const CANAIS: { nome: string; re: RegExp }[] = [
  { nome: "Mercado Livre", re: /mercado ?livre|\bmeli\b|\bmlb?\d*\b/ },
  { nome: "Shopee", re: /shopee/ },
  { nome: "Amazon", re: /amazon/ },
  { nome: "Magalu", re: /magalu|magazine ?luiza/ },
  { nome: "Netshoes", re: /netshoes/ },
  { nome: "Dafiti", re: /dafiti/ },
  { nome: "TikTok Shop", re: /tik ?tok/ },
  { nome: "Shein", re: /shein/ },
  { nome: "Carrefour", re: /carrefour/ },
  { nome: "Casas Bahia", re: /casas ?bahia|via ?varejo/ },
  { nome: "Americanas", re: /americanas|\bb2w\b/ },
  { nome: "Mobly", re: /mobly/ },
  { nome: "Leroy Merlin", re: /leroy/ },
  { nome: "Madeira Madeira", re: /madeira ?madeira/ },
];

/** Tema do caso: o assunto (título) manda; a descrição só desempata ou decide quando o assunto não diz nada. */
export function temaDoCaso(assunto: string, descricao = ""): { id: string; nome: string } {
  const a = sem(assunto);
  const d = sem(descricao).slice(0, 3000);
  let melhor: Tema | null = null;
  let pontos = 0;
  for (const t of TEMAS) {
    const p = (a.match(t.re)?.length ?? 0) * 10 + (d.match(t.re)?.length ?? 0);
    // TEMAS está em ordem de prioridade: empate fica com o primeiro
    if (p > pontos) { melhor = t; pontos = p; }
  }
  return melhor ? { id: melhor.id, nome: melhor.nome } : OUTROS;
}

export function canalDoCaso(texto: string): string {
  const t = sem(texto);
  return CANAIS.find((c) => c.re.test(t))?.nome ?? "";
}

/**
 * Data de abertura do caso como dia local "AAAA-MM-DD". Aceita o que o Salesforce exporta:
 * "02/12/2026 10:31", "2/12/2026", "2026-12-02T13:31:00.000Z", "2026-12-02".
 */
export function diaDoCaso(texto: string): string {
  const s = (texto || "").trim();
  if (!s) return "";
  const br = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
  if (br) {
    const ano = br[3].length === 2 ? `20${br[3]}` : br[3];
    return `${ano}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}`;
  }
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? s.slice(0, 10) : diaLocal(d);
  }
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return iso ? `${iso[1]}-${iso[2]}-${iso[3]}` : "";
}

export function diaLocal(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Os últimos `n` dias (o último é `hoje`), como "AAAA-MM-DD". */
export function ultimosDias(hoje: string, n: number): string[] {
  const [y, m, d] = hoje.split("-").map(Number);
  return Array.from({ length: n }, (_, i) => diaLocal(new Date(y, m - 1, d - (n - 1 - i))));
}

export interface CasoPainel {
  numero: string; assunto: string; descricao: string; status: string; conta: string; abertura: string;
  origem: "base" | "analise"; id?: string;
}
export interface CasoClassificado extends CasoPainel { dia: string; tema: string; temaNome: string; canal: string }

export function classificar(casos: CasoPainel[]): CasoClassificado[] {
  return casos.map((c) => {
    const t = temaDoCaso(c.assunto, c.descricao);
    return { ...c, dia: diaDoCaso(c.abertura), tema: t.id, temaNome: t.nome, canal: canalDoCaso(`${c.assunto}\n${c.descricao}`) };
  });
}

/** Junta a base do Salesforce e os chamados analisados no app, sem contar o mesmo número duas vezes. */
export function juntarCasos(base: CasoPainel[], analisados: CasoPainel[]): CasoPainel[] {
  const vistos = new Set(base.map((c) => c.numero).filter(Boolean));
  return [...base, ...analisados.filter((c) => !c.numero || !vistos.has(c.numero))];
}

export interface LinhaTema {
  id: string; nome: string; hoje: number; periodo: number; mediaDia: number; porDia: number[];
  /** hoje acima do normal: pelo menos 3 casos e o dobro da média diária dos dias anteriores */
  pico: boolean;
}

/**
 * Painel: volume por dia, temas (hoje e no período) e quantos casos do mesmo tema chegaram hoje.
 * `dias` é a janela (padrão 30); a média diária de cada tema usa os dias anteriores a hoje.
 */
export function painelRecorrencias(casos: CasoClassificado[], hoje: string, dias = 30) {
  const janela = ultimosDias(hoje, dias);
  const pos = new Map(janela.map((d, i) => [d, i]));
  const noPeriodo = casos.filter((c) => pos.has(c.dia));
  const porDia = janela.map(() => 0);
  noPeriodo.forEach((c) => porDia[pos.get(c.dia)!]++);

  const temas = new Map<string, LinhaTema>();
  for (const c of noPeriodo) {
    let l = temas.get(c.tema);
    if (!l) { l = { id: c.tema, nome: c.temaNome, hoje: 0, periodo: 0, mediaDia: 0, porDia: janela.map(() => 0), pico: false }; temas.set(c.tema, l); }
    l.periodo++;
    l.porDia[pos.get(c.dia)!]++;
    if (c.dia === hoje) l.hoje++;
  }
  const anteriores = Math.max(1, dias - 1);
  for (const l of temas.values()) {
    l.mediaDia = (l.periodo - l.hoje) / anteriores;
    l.pico = l.hoje >= 3 && l.hoje >= 2 * Math.max(l.mediaDia, 0.5);
  }
  const linhas = [...temas.values()].sort((a, b) => b.hoje - a.hoje || b.periodo - a.periodo || a.nome.localeCompare(b.nome));

  const contar = (chave: (c: CasoClassificado) => string, lista: CasoClassificado[]) => {
    const m = new Map<string, number>();
    lista.forEach((c) => { const k = chave(c); if (k) m.set(k, (m.get(k) ?? 0) + 1); });
    return [...m.entries()].map(([nome, n]) => ({ nome, n })).sort((a, b) => b.n - a.n || a.nome.localeCompare(b.nome));
  };
  const ult7 = new Set(janela.slice(-7));
  const semana = noPeriodo.filter((c) => ult7.has(c.dia));
  const hojeCasos = noPeriodo.filter((c) => c.dia === hoje);
  const anterioresTotal = porDia.slice(0, -1).reduce((s, n) => s + n, 0);

  return {
    janela, porDia, temas: linhas,
    hoje: hojeCasos.length,
    mediaDia: anterioresTotal / anteriores,
    semana: semana.length,
    semanaAnterior: noPeriodo.filter((c) => new Set(janela.slice(-14, -7)).has(c.dia)).length,
    canaisSemana: contar((c) => c.canal, semana),
    contasSemana: contar((c) => c.conta, semana).filter((x) => x.n >= 2),
    casosHoje: hojeCasos,
    semData: casos.filter((c) => !c.dia).length,
  };
}
export type Painel = ReturnType<typeof painelRecorrencias>;
