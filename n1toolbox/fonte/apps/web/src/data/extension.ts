/**
 * Conversa com a extensão do N1 Toolbox (extensao/bridge.js) por postMessage.
 * Só funciona na página servida pelo motor (127.0.0.1:47615), onde a extensão injeta a ponte.
 */

export interface CasoSalesforce {
  id: string; numero: string; url: string; assunto: string; descricao: string; status: string;
  prioridade: string; conta: string; campos: Record<string, string>; comentarios: string[]; capturadoEm?: string;
}
export interface JiraIssueResumo {
  key: string; titulo: string; status: string; tipo: string; prioridade: string; resolucao: string; versoes: string[]; atualizado: string; url: string;
}
export interface JiraIssueDetalhe {
  key: string; titulo: string; status: string; resolucao: string; versoes: string[]; descricao: string;
  comentarios: { autor: string; data: string; texto: string }[]; relacionadas: string[]; url: string;
}

let seq = 0;

function pedir<T>(acao: string, payload?: unknown, timeoutMs = 20_000): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = `n1-${Date.now()}-${++seq}`;
    const fim = window.setTimeout(() => { window.removeEventListener("message", ouvir); reject(new Error("A extensão do N1 Toolbox não respondeu. Confira se ela está instalada (Configurações).")); }, timeoutMs);
    function ouvir(e: MessageEvent) {
      if (e.source !== window || e.data?.type !== "N1_EXT_RESPONSE" || e.data.id !== id) return;
      window.clearTimeout(fim);
      window.removeEventListener("message", ouvir);
      if (e.data.ok) resolve(e.data.data as T);
      else reject(new Error(e.data.erro || "Falha na extensão."));
    }
    window.addEventListener("message", ouvir);
    window.postMessage({ type: "N1_EXT_REQUEST", id, acao, payload }, window.location.origin === "null" ? "*" : window.location.origin);
  });
}

export async function extensaoDisponivel(): Promise<boolean> {
  try { await pedir("status", undefined, 1200); return true; } catch { return false; }
}
export const casoCapturado = () => pedir<CasoSalesforce | null>("getCase", undefined, 3000);
export const buscarJira = (termos: string) => pedir<{ jql: string; urlBusca: string; issues: JiraIssueResumo[] }>("jiraSearch", { termos });
export const detalheJira = (key: string) => pedir<JiraIssueDetalhe>("jiraIssue", { key });

/** Termos de busca a partir do texto do chamado: identificadores primeiro, depois as palavras mais úteis. */
export function termosDoChamado(texto: string, max = 8): string {
  const ids = texto.match(/\b(?:[A-Z]{2,}-\d+|MLB\d{6,}|\d{8,}|[A-Z0-9]{2,}\d[A-Z0-9-]{4,})\b/g) ?? [];
  const stop = new Set("para com que uma um dos das nao não pois esta está estou seller cliente favor por pelo pela mais quando onde como sobre após apos entre ainda também tambem olá ola bom dia tarde noite obrigado att atenciosamente".split(" "));
  const palavras = texto.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !stop.has(w) && !/^\d+$/.test(w));
  const freq = new Map<string, number>();
  palavras.forEach((w) => freq.set(w, (freq.get(w) ?? 0) + 1));
  const top = [...freq.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => w);
  return [...new Set([...ids, ...top])].slice(0, max).join(" ");
}

/** Busca global do Salesforce Lightning aberta numa aba: usa a sua sessão, nada é lido pelo N1 Toolbox. */
export function urlBuscaSalesforce(base: string, termo: string): string {
  const estado = { componentDef: "forceSearch:searchPageDesktop", attributes: { term: termo, scopeMap: { type: "TOP_RESULTS" }, groupId: "DEFAULT" }, state: {} };
  const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(estado))));
  return `${base.replace(/\/$/, "")}/one/one.app#${b64}`;
}
