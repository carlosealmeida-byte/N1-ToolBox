/**
 * Validação para N2: o analista escreve um texto livre e o app separa nos campos do modelo do time
 * ("O que está acontecendo?", "O que era esperado acontecer?", "O que já foi analisado?"), além de
 * pegar pedidos/SKUs, ID do seller, canal e links (Kibana e outros) quando aparecem.
 *
 * Funciona de dois jeitos:
 * 1. Com rótulos (ex.: "Esperado: ...", "Análise: ...") — cada trecho vai para o campo do rótulo.
 * 2. Sem rótulos — cada frase é classificada pelo jeito que foi escrita ("deveria", "verifiquei"...).
 */

export interface CamposN2 {
  acontecendo: string; esperado: string; analisado: string;
  pedidos: string; seller: string; canal: string; links: { tipo: "kibana" | "link"; valor: string }[];
}

type Secao = "acontecendo" | "esperado" | "analisado";

const ROTULOS: [Secao, RegExp][] = [
  ["acontecendo", /^(?:o que (?:est[aá] )?acontec\w*|acontecendo|problema|relato|cen[aá]rio|situa[cç][aã]o|descri[cç][aã]o)\s*\??\s*[:\-–]\s*/i],
  ["esperado", /^(?:o que (?:era )?esperad\w*(?: acontecer)?|esperado|comportamento esperado|o correto(?: seria)?|deveria)\s*\??\s*[:\-–]\s*/i],
  ["analisado", /^(?:o que (?:j[aá] )?foi analisad\w*|analisado|an[aá]lise|o que foi verificado|verificado|verifica[cç][oõ]es|testes?(?: realizados)?|evid[eê]ncias?)\s*\??\s*[:\-–]\s*/i],
];

const ESPERADO = /\b(deveria|deveriam|esperad[oa]|era para|era pra|o correto|o certo|normalmente|o normal|precisa(?:va)? (?:ser|estar|integrar|aparecer)|tinha que|tem que)\b/i;
const ANALISADO = /\b(verifiquei|verificamos|analisei|analisamos|consultei|consultamos|conferi|conferimos|validei|validamos|testei|testamos|identifiquei|identificamos|chequei|olhei|reprocessei|reenviei|foi verificad[oa]|foi analisad[oa]|foi consultad[oa]|no kibana|nos logs?|no log|no banco|consulta (?:no|ao) banco|retorno da api|a api retorn\w+)\b/i;

const CANAIS: [string, RegExp][] = [
  ["Mercado Livre", /mercado ?livre|\bmeli\b|\bml\b/i], ["Shopee", /shopee/i], ["Amazon", /amazon/i],
  ["Magazine Luiza", /magalu|magazine ?luiza/i], ["Netshoes", /netshoes/i], ["Dafiti", /dafiti/i], ["TikTok Shop", /tik ?tok/i],
  ["Shein", /shein/i], ["Carrefour", /carrefour/i], ["Casas Bahia", /casas ?bahia|via ?varejo/i], ["Americanas (B2W)", /americanas|\bb2w\b/i],
  ["Beleza na Web", /beleza na web/i], ["Mobly", /mobly/i], ["Madeira Madeira", /madeira ?madeira/i], ["Leroy Merlin", /leroy/i],
];

function frases(texto: string): string[] {
  return texto.replace(/\r/g, "").split(/\n+|(?<=[.!?])\s+(?=[A-ZÀ-Ú0-9])/).map((f) => f.trim()).filter(Boolean);
}

export function separarTextoN2(texto: string): CamposN2 {
  const partes: Record<Secao, string[]> = { acontecendo: [], esperado: [], analisado: [] };
  const urls = [...new Set(texto.match(/https?:\/\/[^\s<>"')]+/g) ?? [])];
  const semUrls = texto.replace(/https?:\/\/[^\s<>"')]+/g, " ").replace(/[ \t]+/g, " ");

  const linhas = semUrls.replace(/\r/g, "").split("\n");
  const temRotulo = linhas.some((l) => ROTULOS.some(([, re]) => re.test(l.trim())));
  if (temRotulo) {
    let atual: Secao = "acontecendo";
    for (const linha of linhas) {
      let l = linha.trim();
      const rot = ROTULOS.find(([, re]) => re.test(l));
      if (rot) { atual = rot[0]; l = l.replace(rot[1], "").trim(); }
      if (l) partes[atual].push(l);
    }
  } else {
    for (const f of frases(semUrls)) {
      if (ANALISADO.test(f)) partes.analisado.push(f);
      else if (ESPERADO.test(f)) partes.esperado.push(f);
      else partes.acontecendo.push(f);
    }
  }

  const ids = semUrls.match(/\b(?:\d{8,}|[A-Z]{2,}\d{6,}(?:-[A-Z0-9]+)?|\d{3,}-\d{5,}-\d{3,})\b/g) ?? [];
  const skus = [...semUrls.matchAll(/\b(?:sku|an[uú]ncio)s?\s*:?\s*([A-Za-z0-9][\w-]{2,})/gi)].map((m) => m[1]);
  const seller = semUrls.match(/\b(?:id (?:do )?seller|seller(?: id)?|id plugg|conta)\s*:?\s*#?(\d{2,})/i)?.[1] ?? "";
  const canal = CANAIS.find(([, re]) => re.test(texto))?.[0] ?? "";

  return {
    acontecendo: partes.acontecendo.join(temRotulo ? "\n" : " "),
    esperado: partes.esperado.join(temRotulo ? "\n" : " "),
    analisado: partes.analisado.join(temRotulo ? "\n" : " "),
    pedidos: [...new Set([...ids.filter((i) => i !== seller), ...skus])].join(", "),
    seller, canal,
    links: urls.map((u) => ({ tipo: /kibana|elastic|_dashboards|\/app\/discover/i.test(u) ? "kibana" as const : "link" as const, valor: u })),
  };
}

/* Modelo do N2 (texto para colar no caso) ------------------------------------- */

export type TipoEvidenciaN2 = "print" | "kibana" | "banco" | "seller" | "link" | "outro";
export const TIPOS_EVIDENCIA_N2: Record<TipoEvidenciaN2, string> = {
  print: "Print / imagem", kibana: "Link do Kibana", banco: "Consulta de banco", seller: "Evidência enviada pelo seller", link: "Outro link", outro: "Outra evidência",
};

export interface RascunhoN2 {
  chamado: string; seller: string; canal: string; pedidos: string;
  acontecendo: string; esperado: string; analisado: string;
  evidencias: { tipo: TipoEvidenciaN2; valor: string; imagem?: string; nome?: string }[];
}

/** Texto no modelo do time (o mesmo da Validação para N2 e do resultado da Análise). */
export function textoModeloN2(r: RascunhoN2): string {
  const ev = r.evidencias.filter((e) => e.valor.trim() || e.imagem).map((e) =>
    `- ${TIPOS_EVIDENCIA_N2[e.tipo]}: ${e.imagem ? `${e.nome || "imagem"} (anexada ao caso)` : ""}${e.imagem && e.valor ? " — " : ""}${e.valor.trim()}`);
  const ident = [r.chamado && `Chamado: ${r.chamado}`, r.seller && `ID do seller: ${r.seller}`, r.canal && `Canal: ${r.canal}`, r.pedidos && `Pedido(s)/SKU: ${r.pedidos}`].filter(Boolean);
  return [
    ...(ident.length ? [ident.join(" | "), ""] : []),
    "O que está acontecendo?", r.acontecendo.trim(), "",
    "O que era esperado acontecer?", r.esperado.trim(), "",
    "O que já foi analisado?", r.analisado.trim(), "",
    "Evidências:", ...ev,
  ].join("\n");
}
