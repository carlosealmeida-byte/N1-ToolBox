/**
 * Cliente da ponte local do SyncHub (synchub/ponte.py).
 * Quando o N1 Toolbox é aberto pela própria ponte (http://127.0.0.1:47615), usa a mesma origem.
 */
import type { Modo, Rotas } from "../../../../packages/core/order-integration";

const PORTA = 47615;
export const BASE_MOTOR =
  window.location.protocol === "http:" && ["127.0.0.1", "localhost"].includes(window.location.hostname)
    ? ""
    : `http://127.0.0.1:${PORTA}`;

export interface ResultadoIntegracao {
  codigo: number | null;
  ok: boolean;
  mensagem: string;
  url?: string;
}

async function json<T>(caminho: string, init?: RequestInit, timeoutMs = 4000): Promise<T> {
  const ctrl = new AbortController();
  const t = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(BASE_MOTOR + caminho, { ...init, signal: ctrl.signal });
    const dados = await r.json();
    if (!r.ok) throw new Error(dados?.erro ?? `Erro ${r.status} na ponte do SyncHub`);
    return dados as T;
  } finally {
    window.clearTimeout(t);
  }
}

export async function statusSyncHub(): Promise<{ versao: string; maxPedidos: number; versaoInstalada?: string; versaoApp?: string; extensao?: string } | null> {
  try {
    const s = await json<{ app: string; versao: string; maxPedidos: number; versaoInstalada?: string; versaoApp?: string; extensao?: string }>("/api/status", undefined, 1500);
    return s.app === "synchub" ? s : null;
  } catch {
    return null;
  }
}

/* ---------- Atualização do aplicativo (Releases do GitHub) ---------- */
export interface Atualizacao {
  instalada: string;
  publicada: string;
  haNova: boolean;
  podeInstalar: boolean;
  pagina: string;
}

const REPO = "carlosealmeida-byte/N1-ToolBox";

/** Pergunta ao motor (que sabe a versão instalada). Sem motor, consulta o GitHub direto só para mostrar a última versão. */
export async function verificarAtualizacao(): Promise<Atualizacao> {
  try {
    return await json<Atualizacao>("/api/app/atualizacao", undefined, 15_000);
  } catch (e) {
    if ((e as Error).message && !/fetch|Failed|NetworkError|abort/i.test((e as Error).message)) throw e;
  }
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: "application/vnd.github+json" } });
  if (!r.ok) throw new Error("Não foi possível consultar o GitHub. Confira a internet e tente de novo.");
  const d = await r.json();
  return { instalada: "", publicada: d.tag_name ?? "", haNova: false, podeInstalar: false, pagina: `https://github.com/${REPO}/releases/latest` };
}

/** Baixa e abre o instalador da nova versão; o app fecha e reabre sozinho. */
export async function instalarAtualizacao(): Promise<void> {
  await json<{ ok: boolean }>("/api/app/atualizar", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }, 180_000);
}

export async function rotasSyncHub(): Promise<Rotas> {
  return (await json<{ rotas: Rotas }>("/api/rotas")).rotas;
}

/** Timeout generoso: o SyncHub espera até 60 s por pedido e 180 s no modo "todos". */
export async function integrar(canal: string, modo: Modo, ids: Record<string, string>, pedido?: string): Promise<ResultadoIntegracao> {
  try {
    return await json<ResultadoIntegracao>(
      "/api/integrar",
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ canal, modo, ids, pedido }) },
      modo === "todos" ? 200_000 : 75_000,
    );
  } catch (e) {
    const msg = (e as Error).name === "AbortError" ? "Sem resposta da ponte do SyncHub dentro do tempo limite. Confirme no painel antes de reenviar." : (e as Error).message;
    return { codigo: null, ok: false, mensagem: msg };
  }
}

/* ---------- Consultas de API ---------- */

export interface CampoConsulta { chave: string; rotulo: string; dica: string; segredo: boolean; obrigatorio: boolean; inteiro: boolean; padrao: string }
export interface Consulta { id: string; canal: string; nome: string; descricao: string; aviso: string; metodo: string; alteraDados: boolean; arquivo: string; campos: CampoConsulta[] }
export interface ResultadoConsulta {
  codigo: number | null; ok: boolean; segundos: number; mensagem: string;
  dados: unknown; texto: string; resumo: [string, string][]; imagens: string[]; arquivo: string; arquivoAberto?: boolean;
}
export type RespostaConsulta =
  | { tipo: "resultado"; resultado: ResultadoConsulta }
  | { tipo: "confirmar"; descricao: string }
  | { tipo: "erro"; mensagem: string };

export async function catalogoConsultas(): Promise<{ canais: string[]; consultas: Consulta[] }> {
  return json("/api/consultas");
}

export async function consultar(id: string, valores: Record<string, string>, confirmado = false): Promise<RespostaConsulta> {
  try {
    const ctrl = new AbortController();
    const t = window.setTimeout(() => ctrl.abort(), 60_000);
    const r = await fetch(BASE_MOTOR + "/api/consultar", {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: ctrl.signal,
      body: JSON.stringify({ id, valores, confirmado }),
    }).finally(() => window.clearTimeout(t));
    const dados = await r.json();
    if (r.status === 409 && dados.precisaConfirmar) return { tipo: "confirmar", descricao: dados.descricao };
    if (!r.ok) return { tipo: "erro", mensagem: dados?.erro ?? `Erro ${r.status}` };
    return { tipo: "resultado", resultado: dados };
  } catch (e) {
    return { tipo: "erro", mensagem: (e as Error).name === "AbortError" ? "Sem resposta do motor em 60 s." : "Motor do SyncHub não encontrado. Abra o N1 Toolbox pelo atalho." };
  }
}

/** Mantém o motor ativo enquanto a janela estiver aberta (o motor fecha sozinho depois que a janela fecha). */
export function manterMotorAtivo() {
  const ping = () => { void statusSyncHub(); };
  const id = window.setInterval(ping, 30_000);
  return () => window.clearInterval(id);
}

/* ---------- Textos por canal (synchub/ui/tema.py) ---------- */
export const NOME_CURTO: Record<string, string> = { "Amazon FBA (shipping ID)": "Amazon FBA", "Magazine Luiza": "Magalu" };
export const DICA_CANAL: Record<string, string> = {
  "Mercado Livre": "O Mercado Livre usa o ID da loja, disponível nas configurações da integração no painel.",
  "TikTok Shop": "O TikTok Shop confirma sucesso mesmo para seller inexistente. Confira o pedido no painel.",
  "Amazon FBA (shipping ID)": "A Amazon FBA usa o shipping ID no lugar do número do pedido.",
  Netshoes: "Se o pedido não for importado, pode ser necessário o external user do seller (ver manual).",
  Shopee: "No modo de todos os pedidos, a Shopee não informa quantos pedidos foram importados.",
  "Magazine Luiza": "No modo de todos os pedidos, a Magalu não informa quantos pedidos foram importados.",
  Dafiti: "A Dafiti informa a quantidade e o status dos pedidos processados.",
  Mobly: "A Mobly tem apresentado falha de acesso à API do marketplace (ver manual).",
};
