/**
 * Chamados analisados neste computador (Análise de Chamados). Alimenta o painel de Diagnóstico e
 * Recorrências com o que chegou hoje, mesmo antes de a base do Salesforce ser atualizada.
 * Guarda só o necessário para classificar o tema (sem comentários), por até 60 dias.
 */
import { diaDoCaso, type CasoPainel } from "../../../../packages/core/recorrencias";
import type { CasoSalesforce } from "./extension";

const CHAVE = "n1toolbox:analise.historico";
const DIAS = 60;

export interface Analisado extends CasoPainel { analisadoEm: string }

export function lerAnalisados(): Analisado[] {
  try { return JSON.parse(window.localStorage.getItem(CHAVE) || "[]") as Analisado[]; } catch { return []; }
}

export function registrarAnalise(c: CasoSalesforce) {
  if (!c.numero && !c.assunto) return;
  const agora = new Date();
  const limite = agora.getTime() - DIAS * 86400_000;
  const chave = c.numero || c.assunto;
  const lista = lerAnalisados().filter((a) => (a.numero || a.assunto) !== chave && new Date(a.analisadoEm).getTime() > limite);
  // campo de abertura como aparece na página do chamado ("Data/Hora de abertura", "Criado em"...)
  const abertura = Object.entries(c.campos ?? {}).find(([k, v]) => /abert|cria[cç]|criad|opened|created/i.test(k) && /\d/.test(v))?.[1] ?? "";
  lista.unshift({
    numero: c.numero, id: c.id, assunto: c.assunto, descricao: (c.descricao || "").slice(0, 1500), status: c.status, conta: c.conta,
    abertura: diaDoCaso(abertura) ? abertura : agora.toISOString(), origem: "analise", analisadoEm: agora.toISOString(),
  });
  try { window.localStorage.setItem(CHAVE, JSON.stringify(lista.slice(0, 2000))); } catch { /* sem espaço: ignora */ }
}
