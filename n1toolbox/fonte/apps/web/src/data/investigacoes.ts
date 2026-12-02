/**
 * Cliente das investigações guardadas pelo motor (synchub/investigacoes.py): ficam só neste computador,
 * em %LOCALAPPDATA%\N1Toolbox\investigacoes.json. Prints vão para a pasta de imagens da Base de Conhecimento.
 */
import { BASE_MOTOR } from "./synchub";
import type { Investigacao } from "../../../../packages/core/investigacao";
import type { Procedimento } from "../../../../packages/core/procedimentos";

async function chamar<T>(caminho: string, corpo?: unknown, timeoutMs = 10_000): Promise<T> {
  const ctrl = new AbortController();
  const t = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(BASE_MOTOR + caminho, corpo === undefined ? { cache: "no-store", signal: ctrl.signal }
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo), signal: ctrl.signal });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d?.erro ?? `O motor respondeu ${r.status}.`);
    return d as T;
  } catch (e) {
    if ((e as Error).name === "AbortError" || /fetch|NetworkError/i.test((e as Error).message))
      throw new Error("O motor do N1 Toolbox não respondeu. As investigações ficam guardadas por ele; feche e abra o app pelo atalho.");
    throw e;
  } finally {
    window.clearTimeout(t);
  }
}

export const listarInvestigacoes = async () => (await chamar<{ investigacoes: Investigacao[] }>("/api/investigacoes")).investigacoes;
export const salvarInvestigacao = async (investigacao: Investigacao) =>
  (await chamar<{ investigacao: Investigacao }>("/api/investigacoes", { acao: "salvar", investigacao })).investigacao;
export const apagarInvestigacao = (id: string) => chamar<{ ok: boolean }>("/api/investigacoes", { acao: "apagar", id });
export const exportarRelatorio = (nome: string, conteudo: string) =>
  chamar<{ caminho: string; abriuPasta: boolean }>("/api/relatorio/exportar", { nome, conteudo });

const paraBase64 = (dados: Uint8Array) => {
  let s = "";
  for (let i = 0; i < dados.length; i += 0x8000) s += String.fromCharCode(...dados.subarray(i, i + 0x8000));
  return btoa(s);
};

/** Guarda um print no computador pelo motor e devolve a referência kb-img:nome. */
export async function guardarPrint(arquivo: File | Blob): Promise<string> {
  if (arquivo.size > 9_000_000) throw new Error("Imagem grande demais (máximo de 9 MB).");
  const dados = paraBase64(new Uint8Array(await arquivo.arrayBuffer()));
  const r = await chamar<{ nome: string }>("/api/kb/imagem", { tipo: arquivo.type, dados }, 30_000);
  return `kb-img:${r.nome}`;
}

export function urlPrint(ref: string): string {
  const m = ref.match(/^kb-img:([0-9a-f]{24}\.(?:png|jpg|gif|webp))$/);
  return m ? `${BASE_MOTOR}/kb-img/${m[1]}` : "";
}

/* ---------- Procedimentos do diagnóstico guiado ---------- */

export const listarProcedimentos = async () => (await chamar<{ procedimentos: Procedimento[] }>("/api/procedimentos")).procedimentos;
export const salvarProcedimento = async (procedimento: Procedimento) =>
  (await chamar<{ procedimento: Procedimento }>("/api/procedimentos", { acao: "salvar", procedimento })).procedimento;
export const apagarProcedimento = (id: string) => chamar<{ ok: boolean }>("/api/procedimentos", { acao: "apagar", id });
export const importarProcedimentos = (procedimentos: unknown) =>
  chamar<{ importados: number }>("/api/procedimentos", { acao: "importar", procedimentos }, 30_000);
export const exportarArquivo = (nome: string, conteudo: string, extensao: "md" | "json") =>
  chamar<{ caminho: string; abriuPasta: boolean }>("/api/relatorio/exportar", { nome, conteudo, extensao });
