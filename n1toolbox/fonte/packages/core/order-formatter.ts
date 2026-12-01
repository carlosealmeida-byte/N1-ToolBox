export interface FormatOptions {
  removeDuplicates: boolean;
  separator?: string;
}

export interface FormatResult {
  output: string;
  ids: string[];
  total: number;
  duplicatesRemoved: number;
}

/** Separa por quebra de linha, espaço, tab, vírgula ou ponto e vírgula. Preserva os identificadores. */
export function parseOrderIds(input: string): string[] {
  return input
    .split(/[\s,;|]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function formatOrders(input: string, opts: FormatOptions): FormatResult {
  const parsed = parseOrderIds(input);
  let ids = parsed;
  if (opts.removeDuplicates) {
    const seen = new Set<string>();
    ids = parsed.filter((id) => (seen.has(id) ? false : (seen.add(id), true)));
  }
  return {
    output: ids.join(opts.separator ?? "|"),
    ids,
    total: parsed.length,
    duplicatesRemoved: parsed.length - ids.length,
  };
}
