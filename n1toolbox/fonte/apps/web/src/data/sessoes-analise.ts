/**
 * Sessões da Análise de Chamados: o chamado (como o analista editou), o checklist com as observações e as
 * edições do resultado, por chamado. Ficam só neste computador (localStorage), até 40 sessões, para o
 * analista retomar uma análise e para o Dashboard mostrar as últimas e as em andamento.
 */
import type { EntradaChamado, ItemChecklist } from "../../../../packages/core/analise-chamado";
import type { Decisao, SecaoId } from "../../../../packages/core/resultado-analise";
import type { CasoSalesforce } from "./extension";

const CHAVE = "n1toolbox:analise.sessoes";
const MAX = 40;
export const EVENTO_SESSOES = "n1:sessoes";

export interface SessaoAnalise {
  id: string;
  entrada: EntradaChamado;
  checklist: ItemChecklist[];
  edicoes: Partial<Record<SecaoId, string>>;
  criadaEm: string; atualizadaEm: string;
  /** resumo para listas (Dashboard) sem precisar rodar a análise de novo */
  tipo: string; progresso: { resolvidos: number; total: number }; decisao?: Decisao;
  concluida: boolean;
  /** chamado como a extensão leu (campos, comentários, ID): usado para issues vinculadas e o e-mail do Salesforce */
  caso?: CasoSalesforce | null;
}

export function lerSessoes(): SessaoAnalise[] {
  try {
    const l = JSON.parse(window.localStorage.getItem(CHAVE) || "[]") as SessaoAnalise[];
    return Array.isArray(l) ? l.filter((s) => s && s.id && s.entrada).sort((a, b) => b.atualizadaEm.localeCompare(a.atualizadaEm)) : [];
  } catch { return []; }
}

export function salvarSessao(s: SessaoAnalise) {
  const lista = [s, ...lerSessoes().filter((x) => x.id !== s.id)].slice(0, MAX);
  try { window.localStorage.setItem(CHAVE, JSON.stringify(lista)); } catch { /* sem espaço: mantém só na tela */ }
  window.dispatchEvent(new Event(EVENTO_SESSOES));
}

export function apagarSessao(id: string) {
  try { window.localStorage.setItem(CHAVE, JSON.stringify(lerSessoes().filter((x) => x.id !== id))); } catch { /* ignora */ }
  window.dispatchEvent(new Event(EVENTO_SESSOES));
}

/** Sessão já existente do mesmo chamado (pelo número), para continuar em vez de recomeçar. */
export function sessaoDoChamado(numero: string): SessaoAnalise | undefined {
  const n = numero.trim();
  return n ? lerSessoes().find((s) => s.entrada.numero.trim() === n) : undefined;
}

/** Sessão aberta por último nesta janela (para voltar a ela ao trocar de tela). */
export const SESSAO_ATIVA = "n1toolbox:analise.sessaoAtiva";
/** Último chamado da extensão já recebido (capturadoEm), para não sobrescrever uma análise manual ao voltar à tela. */
export const CAPTURA_VISTA = "n1toolbox:analise.capturaVista";

/** Pedido de outra tela (Dashboard) para abrir uma sessão na Análise. */
export const ABRIR_SESSAO = "n1toolbox:analise.abrirSessao";
