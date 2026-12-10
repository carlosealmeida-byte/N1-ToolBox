/**
 * Coletores do Motor de Investigação (packages/core/motor) ligados ao que já existe:
 * extensão (sfCaso, jiraIssue, jiraSearch pela sessão do analista, só leitura) e base versionada do
 * motor local (synchub/motor_conhecimento.py, GET/POST /api/motor/conhecimento).
 * Nada aqui envia mensagem, atualiza chamado ou guarda cookie/credencial.
 */
import { BASE_MOTOR } from "./synchub";
import { buscarJira, casoCapturado, lerCasoSalesforce, pedir, statusExtensao } from "./extension";
import {
  casosAnteriores, decidirCorrespondencia, registrarConclusao, registrarInvestigacao,
  type Coletores, type EntradaConhecimento, type InvestigacaoMotor, type JiraBruto, type CasoSalesforceBruto,
} from "../../../../packages/core/motor";

async function chamar<T>(corpo?: unknown, timeoutMs = 10_000): Promise<T> {
  const ctrl = new AbortController();
  const t = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(BASE_MOTOR + "/api/motor/conhecimento", corpo === undefined ? { cache: "no-store", signal: ctrl.signal }
      : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo), signal: ctrl.signal });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d?.erro ?? `O motor respondeu ${r.status}.`);
    return d as T;
  } catch (e) {
    if ((e as Error).name === "AbortError" || e instanceof TypeError) throw new Error("O motor do N1 Toolbox não respondeu (base de investigações indisponível).");
    throw e;
  } finally {
    window.clearTimeout(t);
  }
}

export const listarConhecimento = async () => (await chamar<{ entradas: EntradaConhecimento[] }>()).entradas ?? [];
/** Grava a entrada; o motor recusa (409) sobrescrever versões ou apagar a conclusão do analista. */
export const gravarConhecimento = async (entrada: EntradaConhecimento) =>
  (await chamar<{ entrada: EntradaConhecimento }>({ acao: "salvar", entrada })).entrada;

const doChamado = (lista: EntradaConhecimento[], chamado: string) => (chamado ? lista.find((e) => e.chamado === chamado) ?? null : null);

/** Registra o que o analista confirmou (causa, solução, resultado) numa nova gravação da mesma entrada. */
export async function concluirNoConhecimento(chamado: string, dados: { causaConfirmada?: string; solucao?: string; resultado?: string }) {
  const atual = doChamado(await listarConhecimento(), chamado);
  if (!atual) throw new Error("Salve a investigação antes de registrar a conclusão.");
  return gravarConhecimento(registrarConclusao(atual, dados));
}

/** Confirma ou descarta uma correspondência sugerida (similaridade não é prova de causa comum). */
export async function decidirNoConhecimento(chamado: string, outro: string, decisao: "confirmada" | "descartada" | "pendente") {
  const atual = doChamado(await listarConhecimento(), chamado);
  if (!atual) throw new Error("Salve a investigação antes de decidir sobre as correspondências.");
  return gravarConhecimento(decidirCorrespondencia(atual, outro, decisao));
}

/** O chamado aberto no navegador (capturado pela extensão), quando é o mesmo número: evita nova leitura. */
export async function capturaDoChamado(numero: string): Promise<CasoSalesforceBruto | null> {
  const c = await casoCapturado();
  if (!c || !numero || (c.numero || "").replace(/\D/g, "") !== numero.replace(/\D/g, "")) return null;
  return { ...c, metodo: "captura" };
}

export function coletoresDoApp(sfBase: string): Coletores {
  let lista: EntradaConhecimento[] | null = null;
  return {
    extensao: async () => {
      const st = await statusExtensao();
      if (!st) throw new Error("O motor do N1 Toolbox não respondeu.");
      return { conectada: st.conectada, detalhe: st.conectada ? `versão ${st.versao || "?"}${st.desatualizada ? " (desatualizada)" : ""}` : "" };
    },
    salesforce: (alvo) => lerCasoSalesforce(sfBase, alvo.id ?? "", alvo.numero ?? "") as Promise<CasoSalesforceBruto>,
    jiraIssue: (key) => pedir<JiraBruto>("jiraIssue", { key }, 45_000),
    jiraBuscar: async (termos) => (await buscarJira(termos)).issues.slice(0, 8).map((i) => ({ key: i.key, titulo: i.titulo, status: i.status, url: i.url })),
    historico: async () => { lista = await listarConhecimento(); return casosAnteriores(lista); },
    salvar: async (inv: InvestigacaoMotor) => {
      const atual = doChamado(lista ?? await listarConhecimento(), inv.chamado);
      await gravarConhecimento(registrarInvestigacao(inv, atual));
    },
  };
}
