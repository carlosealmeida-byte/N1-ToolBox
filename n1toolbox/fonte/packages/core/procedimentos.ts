/**
 * Diagnóstico guiado: procedimentos (passo a passo) escritos pelo time, por marketplace e categoria.
 * O app não traz procedimentos prontos. Aqui ficam a escolha do procedimento certo, a extração de
 * passos de um artigo da Base de Conhecimento e a conversão do que foi executado em investigação.
 * Lógica pura, sem React (testada em procedimentos.test.ts).
 */
import { novaEvidencia, novaInvestigacao, type Investigacao } from "./investigacao";

export interface Passo { id: string; texto: string; orientacao: string; link: string }
export interface Procedimento {
  id: string; titulo: string; marketplace: string; categoria: string; quando: string; fonte: string; autor: string;
  criadoEm: string; atualizadoEm?: string; passos: Passo[];
}
export type Resultado = "" | "ok" | "problema" | "nao-aplica";
export interface Execucao { [passoId: string]: { resultado: Resultado; nota: string } }

export const RESULTADOS: Record<Exclude<Resultado, "">, string> = { ok: "Conferido, normal", problema: "Achei problema", "nao-aplica": "Não se aplica" };

export function novoProcedimento(id: string, agora = new Date()): Procedimento {
  return { id, titulo: "", marketplace: "", categoria: "", quando: "", fonte: "", autor: "", criadoEm: agora.toISOString(), passos: [] };
}

const sem = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

/**
 * Procedimentos que servem para o caso: mesmo canal e categoria primeiro; depois os do canal ou da
 * categoria; procedimento sem canal (ou sem categoria) vale para todos. Os que conflitam ficam de fora.
 */
export function sugeridos(lista: Procedimento[], marketplace: string, categoria: string): Procedimento[] {
  const m = sem(marketplace), c = sem(categoria);
  const nota = (p: Procedimento) => {
    const pm = sem(p.marketplace), pc = sem(p.categoria);
    if ((m && pm && pm !== m) || (c && pc && pc !== c)) return -1;
    return (m && pm === m ? 2 : 0) + (c && pc === c ? 2 : 0) + (!pm ? 0.5 : 0) + (!pc ? 0.5 : 0);
  };
  return lista.map((p) => [p, nota(p)] as const).filter(([, n]) => n >= 0)
    .sort((a, b) => b[1] - a[1] || a[0].titulo.localeCompare(b[0].titulo)).map(([p]) => p);
}

/**
 * Passos de um texto (artigo da Base de Conhecimento): itens de lista numerada ("1.", "1)", "Passo 1:")
 * ou com marcador ("-", "•", "*"). Sem lista no texto, não devolve nada (não inventa passos).
 */
export function passosDoTexto(texto: string): string[] {
  const linhas = texto.split(/\r?\n/).map((l) => l.trim());
  const numerados: string[] = [];
  const marcados: string[] = [];
  for (const l of linhas) {
    const n = l.match(/^(?:passo\s*)?\d{1,2}\s*[.)\-:º°]\s*(.+)$/i);
    if (n && n[1].trim().length >= 3) { numerados.push(n[1].trim()); continue; }
    const b = l.match(/^[-•*–]\s+(.+)$/);
    if (b && b[1].trim().length >= 3) marcados.push(b[1].trim());
  }
  const escolha = numerados.length >= 2 ? numerados : marcados.length >= 2 ? marcados : numerados.length ? numerados : marcados;
  return escolha.map((s) => s.replace(/!\[\]\([^)]*\)/g, "").replace(/\*\*/g, "").trim()).filter((s) => s.length >= 3).slice(0, 60);
}

export function progresso(p: Procedimento, ex: Execucao): { feitos: number; total: number; problemas: number } {
  const feitos = p.passos.filter((s) => ex[s.id]?.resultado).length;
  return { feitos, total: p.passos.length, problemas: p.passos.filter((s) => ex[s.id]?.resultado === "problema").length };
}

/**
 * Leva o que foi executado para uma investigação: cada passo feito vira evidência "Teste executado",
 * com a origem no procedimento. Passos não feitos ficam como pendência (nada é dado como conferido).
 */
export function paraInvestigacao(p: Procedimento, ex: Execucao, base: Investigacao | null, ids: () => string, agora = new Date()): Investigacao {
  const inv: Investigacao = base ? { ...base, evidencias: [...base.evidencias] } : novaInvestigacao(ids(), agora);
  if (!inv.marketplace && p.marketplace) inv.marketplace = p.marketplace;
  if (!inv.categoria && p.categoria) inv.categoria = p.categoria;
  const origem = `Diagnóstico guiado: "${p.titulo}"`;
  for (const s of p.passos) {
    const r = ex[s.id];
    if (!r?.resultado) continue;
    inv.evidencias.push({ ...novaEvidencia(ids(), agora), tipo: "teste", classe: "teste", titulo: s.texto, origem,
      conteudo: [RESULTADOS[r.resultado], r.nota.trim()].filter(Boolean).join(": ") });
  }
  const pendentes = p.passos.filter((s) => !ex[s.id]?.resultado).map((s) => `- ${s.texto}`);
  if (pendentes.length) {
    inv.pendencias = [inv.pendencias.trim(), `Passos de "${p.titulo}" ainda não executados:`, ...pendentes].filter(Boolean).join("\n");
  }
  return inv;
}
