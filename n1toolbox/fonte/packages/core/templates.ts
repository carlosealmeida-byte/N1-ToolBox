export interface MessageTemplate {
  id: string;
  title: string;
  category: string;
  body: string; // variáveis no formato {{nome_variavel}}
  active: boolean;
  updatedAt: string;
}

const VAR_RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

/** Lista as variáveis únicas do template, na ordem em que aparecem. */
export function extractVariables(body: string): string[] {
  const out: string[] = [];
  for (const m of body.matchAll(VAR_RE)) if (!out.includes(m[1])) out.push(m[1]);
  return out;
}

/** Substitui as variáveis preenchidas; as vazias permanecem visíveis como {{variavel}}. */
export function renderTemplate(body: string, values: Record<string, string>): string {
  return body.replace(VAR_RE, (full, name: string) => {
    const v = values[name];
    return v && v.trim() ? v : full;
  });
}

export function humanizeVariable(name: string): string {
  const s = name.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function normalize(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export function searchTemplates(list: MessageTemplate[], query: string, category?: string): MessageTemplate[] {
  const q = normalize(query.trim());
  return list.filter(
    (t) =>
      (!category || t.category === category) &&
      (!q || normalize(`${t.title} ${t.body} ${t.category}`).includes(q)),
  );
}
