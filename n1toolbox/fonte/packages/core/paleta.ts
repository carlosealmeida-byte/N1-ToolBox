/**
 * Command Palette (Bancada, dez/2026): prefixos de escopo e reconhecimento do que foi colado.
 * Lógica pura, sem React (testada em paleta.test.ts).
 *
 * O reconhecimento só sugere caminhos; não afirma o que o texto é. Um número de 5 a 9 dígitos é tratado como
 * número de chamado do Salesforce (o formato dos casos); qualquer outro identificador vira uma busca nos casos.
 */

export type ModoPaleta = "tudo" | "casos" | "acoes" | "artigos" | "telas";

export const PREFIXOS: { prefixo: string; modo: ModoPaleta; nome: string }[] = [
  { prefixo: "#", modo: "casos", nome: "casos" },
  { prefixo: ">", modo: "acoes", nome: "ações" },
  { prefixo: "?", modo: "artigos", nome: "artigos" },
  { prefixo: "/", modo: "telas", nome: "telas e ferramentas" },
];

/** "#123" → casos com termo "123"; "> tema" → ações com termo "tema"; sem prefixo → tudo. */
export function lerPrefixo(q: string): { modo: ModoPaleta; termo: string } {
  const t = q.trimStart();
  const p = PREFIXOS.find((x) => t.startsWith(x.prefixo));
  return p ? { modo: p.modo, termo: t.slice(p.prefixo.length).trim() } : { modo: "tudo", termo: t.trim() };
}

export type Reconhecido =
  | { tipo: "chamado"; numero: string }
  | { tipo: "jira"; chave: string }
  | { tipo: "url"; url: string; origem: "salesforce" | "jira" | "outra" }
  | { tipo: "termo"; valor: string };

/** Reconhece o que foi colado: número de chamado, chave do Jira, link, ou um identificador para procurar. */
export function reconhecer(termo: string): Reconhecido | null {
  const t = termo.trim();
  if (t.length < 3) return null;
  if (/^https?:\/\/\S+$/i.test(t)) {
    const host = (() => { try { return new URL(t).hostname.toLowerCase(); } catch { return ""; } })();
    if (!host) return null;
    const origem = /salesforce|force\.com/.test(host) ? "salesforce" : /atlassian\.net|jira/.test(host) ? "jira" : "outra";
    return { tipo: "url", url: t, origem };
  }
  const num = /^#?(\d{5,9})$/.exec(t);
  if (num) return { tipo: "chamado", numero: num[1] };
  if (/^[A-Z][A-Z0-9]{1,9}-\d{1,6}$/.test(t)) return { tipo: "jira", chave: t };
  if (/^[\w.\-/]{3,64}$/.test(t) && /\d/.test(t)) return { tipo: "termo", valor: t }; // pedido, SKU, ID do seller…
  return null;
}

const normal = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Pontua um item: todas as palavras precisam aparecer; começo do título e frase exata valem mais. */
export function pontuar(titulo: string, extra: string, termo: string): number {
  const q = normal(termo.trim());
  if (!q) return 1;
  const tit = normal(titulo);
  const tudo = `${tit} ${normal(extra)}`;
  const partes = q.split(/\s+/).filter(Boolean);
  if (!partes.every((p) => tudo.includes(p))) return 0;
  return 1 + (tit.startsWith(partes[0]) ? 4 : 0) + (tit.includes(q) ? 2 : 0) + partes.filter((p) => tit.includes(p)).length;
}
