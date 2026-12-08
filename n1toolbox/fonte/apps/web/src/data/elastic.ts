/**
 * Cliente da Busca no Elastic do motor (synchub/elastic.py). O motor só executa _search, somente leitura,
 * nos índices da Conexão; a senha ou a API key ficam com ele e nunca voltam para a tela.
 */
import { BASE_MOTOR } from "./synchub";
import type { CamposElastic, Documento } from "../../../../packages/core/elastic-busca";

export type ModoElastic = "kibana" | "elasticsearch";
export type AutenticacaoElastic = "apikey" | "basico" | "nenhuma";

export interface ConfigElastic {
  configurado: boolean;
  url?: string;
  modo?: ModoElastic;
  indices?: string;
  autenticacao?: AutenticacaoElastic;
  usuario?: string;
  temCredencial?: boolean;
  campos: CamposElastic;
  dataView?: string;
  teste?: { documentos: number | null; campos: { nome: string; tipo: string }[] };
}

export interface ResultadoElastic {
  total: number;
  maisQue: boolean;
  tempoMs?: number;
  parcial: boolean;
  indice: string;
  documentos: Documento[];
}

async function chamar<T>(caminho: string, corpo?: unknown, timeoutMs = 40_000): Promise<T> {
  const ctrl = new AbortController();
  const t = window.setTimeout(() => ctrl.abort(), timeoutMs);
  let r: Response;
  try {
    r = await fetch(BASE_MOTOR + caminho, corpo === undefined ? { signal: ctrl.signal } : {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo), signal: ctrl.signal,
    });
  } catch (e) {
    throw new Error((e as Error).name === "AbortError" ? `O motor não respondeu em ${Math.round(timeoutMs / 1000)} s.` : "Motor do N1 Toolbox não encontrado. Abra o app pelo atalho.");
  } finally {
    window.clearTimeout(t);
  }
  const dados = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(dados?.erro ?? `Erro ${r.status} no motor.`);
  return dados as T;
}

export const lerConfigElastic = () => chamar<ConfigElastic>("/api/elastic/config", undefined, 4000);

export const salvarConfigElastic = (dados: {
  url: string; modo: ModoElastic; indices: string; autenticacao: AutenticacaoElastic; usuario?: string; senha?: string; apiKey?: string;
  campos: Partial<Record<keyof CamposElastic, string | string[]>>; dataView?: string;
}) => chamar<ConfigElastic>("/api/elastic/config", dados);

export const testarConfigElastic = () => chamar<ConfigElastic>("/api/elastic/config", { acao: "testar" });
export const apagarConfigElastic = () => chamar<ConfigElastic>("/api/elastic/config", { acao: "apagar" });

export const buscarNoElastic = (consulta: Record<string, unknown>, indice = "") =>
  chamar<ResultadoElastic>("/api/elastic/buscar", { consulta, indice });
