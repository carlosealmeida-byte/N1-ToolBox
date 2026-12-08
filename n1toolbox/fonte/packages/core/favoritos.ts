/**
 * Telas fixadas pelo analista (estrela no hub "Ferramentas e módulos"). No modo Simplificado elas aparecem no
 * menu, em "Fixados", e no Início: é o jeito de trazer para perto o que a pessoa usa, sem mudar de modo.
 */
export const MAX_FAVORITOS = 6;

/** Só ids conhecidos, sem repetição, no máximo MAX_FAVORITOS (os mais antigos saem primeiro). */
export function normalizarFavoritos(v: unknown, validos: readonly string[]): string[] {
  if (!Array.isArray(v)) return [];
  const vistos = new Set<string>();
  for (const id of v) if (typeof id === "string" && validos.includes(id)) vistos.add(id);
  return [...vistos].slice(-MAX_FAVORITOS);
}

/** Fixa ou desafixa; ao passar do limite, sai o fixado há mais tempo. */
export function alternarFavorito(lista: readonly string[], id: string): string[] {
  if (lista.includes(id)) return lista.filter((x) => x !== id);
  return [...lista, id].slice(-MAX_FAVORITOS);
}
