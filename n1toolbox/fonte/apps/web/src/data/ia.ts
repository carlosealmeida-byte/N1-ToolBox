/**
 * IA externa opcional (Claude, API da Anthropic), pelo motor (synchub/ia_claude.py).
 * Desligada por padrão; a chave fica só neste computador e nunca volta para a tela.
 */
import { BASE_MOTOR } from "./synchub";

export interface StatusIa { ligada: boolean; temChave: boolean; modelo: string; modelos: { id: string; nome: string }[] }
export interface AnaliseIa {
  problema: string; informado: string; encontrado: string[]; testes: string[]; hipoteses: string[]; pendente: string[];
  proximos_passos: string[]; resposta: string; confianca: "alta" | "media" | "baixa"; modelo: string; uso: { entrada: number; saida: number };
}
export interface EnvioIa {
  assunto: string; descricao: string; comentarios: string[]; canal?: string; tema?: string;
  identificadores?: { skus: string[]; pedidos: string[] };
  casoParecido?: { numero: string; assunto: string; solucao: string };
  jira?: { key: string; titulo: string; status: string; versoes: string[]; vinculada: boolean }[];
  artigo?: { titulo: string; trecho: string };
  rascunho?: string;
}

async function chamar<T>(caminho: string, corpo?: unknown, timeoutMs = 15_000): Promise<T> {
  const ctrl = new AbortController();
  const t = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(BASE_MOTOR + caminho, corpo === undefined ? { cache: "no-store", signal: ctrl.signal }
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo), signal: ctrl.signal });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d?.erro ?? `O motor respondeu ${r.status}.`);
    return d as T;
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new Error("O Claude demorou demais para responder. Tente de novo.");
    if (/fetch|NetworkError/i.test((e as Error).message)) throw new Error("O motor do N1 Toolbox não respondeu. Feche e abra o app pelo atalho.");
    throw e;
  } finally {
    window.clearTimeout(t);
  }
}

export const statusIa = () => chamar<StatusIa>("/api/ia/status").catch(() => null);
export const configurarIa = (dados: { chave?: string; modelo?: string; ligada?: boolean; acao?: "testar" | "apagar" }) =>
  chamar<StatusIa & { nome?: string }>("/api/ia/config", dados, 30_000);
/** Texto exato que será enviado (o motor monta e mascara; nada sai do computador nesta chamada). */
export const previaEnvioIa = async (dados: EnvioIa) => (await chamar<{ envio: string }>("/api/ia/analisar", { ...dados, previa: true })).envio;
export const analisarComIa = (dados: EnvioIa) => chamar<AnaliseIa>("/api/ia/analisar", dados, 180_000);
