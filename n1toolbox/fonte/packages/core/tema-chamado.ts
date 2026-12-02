/**
 * Tema do chamado: qual assunto (nota fiscal, pedidos, estoque...) e quais canais ele cita.
 * Usado para montar a busca no Jira e, principalmente, para ordenar e cortar o que voltou:
 * o Jira acha qualquer issue que tenha UMA das palavras; aqui só fica o que é do mesmo tema.
 */

const sem = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export interface Assunto { nome: string; re: RegExp; jira: string[] }

// Regex sobre texto sem acento e em minúsculas.
export const ASSUNTOS: Assunto[] = [
  { nome: "Nota fiscal", re: /\b(nf-?e?s?|nfs-?e|notas?|fisca(?:l|is)|danfe|xml|chave de acesso|faturad[oa]s?|faturamento)\b/g, jira: ["fiscal", "nota", "NF"] },
  { nome: "Pedidos", re: /\b(pedidos?|vendas?)\b/g, jira: ["pedido", "pedidos"] },
  { nome: "Estoque", re: /\b(estoques?|saldo)\b/g, jira: ["estoque"] },
  { nome: "Preço", re: /\b(precos?|promoc\w*)\b/g, jira: ["preço", "preco"] },
  { nome: "Anúncios e produtos", re: /\b(anuncios?|produtos?|sku|catalogo|variac\w*|familias?)\b/g, jira: ["anuncio", "produto"] },
  { nome: "Envio e etiqueta", re: /\b(etiquetas?|frete|envios?|rastreio|rastreamento|coleta|logistica|transportadora)\b/g, jira: ["etiqueta", "envio"] },
  { nome: "Cancelamento e devolução", re: /\b(cancela\w*|devoluc\w*|devolvid\w*|reembolso)\b/g, jira: ["cancelamento", "devolução"] },
  { nome: "Conexão e token", re: /\b(token|autentica\w*|autoriza\w*|desconect\w*|reconect\w*|credenciais?|401|403)\b/g, jira: ["token", "autenticação"] },
  { nome: "Imagens", re: /\b(imagens?|imagem|fotos?)\b/g, jira: ["imagem"] },
];

export const CANAIS: { nome: string; re: RegExp; jira: string[] }[] = [
  { nome: "Mercado Livre", re: /mercado ?livre|\bmeli\b|\bml\b/, jira: ["mercado", "livre"] },
  { nome: "Shopee", re: /shopee/, jira: ["shopee"] },
  { nome: "Amazon", re: /amazon/, jira: ["amazon"] },
  { nome: "Magalu", re: /magalu|magazine ?luiza/, jira: ["magalu"] },
  { nome: "Netshoes", re: /netshoes/, jira: ["netshoes"] },
  { nome: "Dafiti", re: /dafiti/, jira: ["dafiti"] },
  { nome: "TikTok Shop", re: /tik ?tok/, jira: ["tiktok"] },
  { nome: "Shein", re: /shein/, jira: ["shein"] },
  { nome: "Carrefour", re: /carrefour/, jira: ["carrefour"] },
  { nome: "Casas Bahia", re: /casas ?bahia|via ?varejo/, jira: ["bahia"] },
  { nome: "Americanas", re: /americanas|\bb2w\b/, jira: ["americanas"] },
  { nome: "Bling", re: /\bbling\b/, jira: ["bling"] },
  { nome: "Tiny", re: /\btiny\b|olist erp/, jira: ["tiny"] },
];

export interface TemaChamado { assuntos: Assunto[]; canais: typeof CANAIS }

/** Assuntos ordenados pelo quanto aparecem (o assunto do título conta em dobro) e canais citados. */
export function temaDoChamado(texto: string, titulo = ""): TemaChamado {
  const t = sem(`${titulo}\n${titulo}\n${texto}`);
  const contagem = ASSUNTOS.map((a) => ({ a, n: t.match(a.re)?.length ?? 0 })).filter((x) => x.n > 0);
  contagem.sort((x, y) => y.n - x.n);
  return { assuntos: contagem.map((x) => x.a), canais: CANAIS.filter((c) => c.re.test(t)) };
}

/** Termos para a busca do Jira: assunto principal e canais primeiro (a busca ampla usa os 6 primeiros). */
export function termosJira(tema: TemaChamado, termos: string, max = 10): string {
  const principal = tema.assuntos[0]?.jira.slice(0, 2) ?? [];
  const canais = tema.canais.slice(0, 3).flatMap((c) => c.jira.slice(0, 1));
  const resto = termos.split(/\s+/).filter(Boolean);
  const vistos = new Set<string>();
  return [...principal, ...canais, ...resto].filter((w) => { const k = sem(w); if (vistos.has(k)) return false; vistos.add(k); return true; }).slice(0, max).join(" ");
}

/**
 * Pontua cada issue pelo título: assunto principal vale 5, outro assunto do chamado 2, canal citado 2,
 * outras palavras do chamado 1. Se 3+ issues batem com o assunto principal, só elas ficam; senão corta as fracas.
 */
export function ranquearPorTema<T extends { titulo: string }>(issues: T[], tema: TemaChamado, termos: string, limite = 15): T[] {
  const palavras = [...new Set(termos.split(/\s+/).map(sem).filter((w) => w.length > 3))];
  const principal = tema.assuntos[0];
  const pontuadas = issues.map((i, ordem) => {
    const t = sem(i.titulo);
    const tSemEspaco = t.replace(/\s+/g, "");
    const bateAssunto = (a: Assunto) => new RegExp(a.re.source).test(t);
    const doPrincipal = principal ? bateAssunto(principal) : false;
    const outros = tema.assuntos.slice(1).filter(bateAssunto).length;
    const canais = tema.canais.filter((c) => c.re.test(t) || tSemEspaco.includes(sem(c.nome).replace(/\s+/g, ""))).length;
    const extras = palavras.filter((w) => t.includes(w)).length;
    return { i, ordem, doPrincipal, pontos: (doPrincipal ? 5 : 0) + 2 * outros + 2 * Math.min(canais, 1) + extras };
  });
  const comPrincipal = pontuadas.filter((p) => p.doPrincipal);
  const ficam = comPrincipal.length >= 3 ? comPrincipal : pontuadas.filter((p) => p.pontos >= 3);
  return ficam.sort((a, b) => b.pontos - a.pontos || a.ordem - b.ordem).slice(0, limite).map((p) => p.i);
}

/**
 * Quanto um texto (ex.: assunto de um caso parecido) combina com o tema do chamado: mesmo assunto principal,
 * mesmo canal, ou só outro canal (sinal de que é outro problema, ex.: chamado de Shopee x caso de Netshoes).
 */
export function afinidadeTema(tema: TemaChamado, texto: string): { assunto: boolean; canal: boolean; outroCanal: boolean; pontos: number } {
  const t = sem(texto);
  const principal = tema.assuntos[0];
  const assunto = principal ? new RegExp(principal.re.source).test(t) : false;
  const canal = tema.canais.some((c) => c.re.test(t));
  const outroCanal = tema.canais.length > 0 && !canal && CANAIS.some((c) => c.re.test(t));
  return { assunto, canal, outroCanal, pontos: (assunto ? 2 : 0) + (canal ? 1 : 0) - (outroCanal ? 2 : 0) };
}
