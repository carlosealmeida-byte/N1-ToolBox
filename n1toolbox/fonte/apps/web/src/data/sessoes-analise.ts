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
    return Array.isArray(l) ? l.filter((s) => s && s.id && s.entrada).sort((a, b) => String(b.atualizadaEm ?? "").localeCompare(String(a.atualizadaEm ?? ""))) : [];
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

/** Evento para a Análise já aberta trocar de sessão (Command Palette, Dashboard). */
export const EVENTO_ABRIR_SESSAO = "n1:abrir-sessao";
/** Pedido para a Análise consultar o número no Salesforce assim que abrir a sessão (lançador do Dashboard). */
export const CONSULTAR_AO_ABRIR = "n1toolbox:analise.consultarAoAbrir";

/**
 * Abre uma sessão (ou "nova") na Análise de Chamados, esteja ela aberta ou não: grava o pedido para quando a
 * tela montar e avisa a tela já montada pelo evento.
 */
export function pedirSessao(id: string | "nova", go: (r: "analysis") => void, opcoes: { consultar?: boolean } = {}) {
  try {
    window.sessionStorage.setItem(ABRIR_SESSAO, id);
    if (opcoes.consultar) window.sessionStorage.setItem(CONSULTAR_AO_ABRIR, "1"); else window.sessionStorage.removeItem(CONSULTAR_AO_ABRIR);
  } catch { /* sem sessionStorage */ }
  go("analysis");
  window.setTimeout(() => window.dispatchEvent(new Event(EVENTO_ABRIR_SESSAO)), 0);
}

/** Cria (ou completa) a sessão de um chamado a partir do lançador do Dashboard e devolve o id. */
export function criarSessaoRapida(numero: string, descricao: string, novoId: () => string): string {
  const n = numero.trim();
  const existente = n ? sessaoDoChamado(n) : undefined;
  const agora = new Date().toISOString();
  if (existente) {
    if (descricao.trim() && !existente.entrada.descricao.trim()) salvarSessao({ ...existente, entrada: { ...existente.entrada, descricao: descricao.trim() }, atualizadaEm: agora });
    return existente.id;
  }
  const s: SessaoAnalise = {
    id: novoId(), criadaEm: agora, atualizadaEm: agora, checklist: [], edicoes: {}, tipo: "", progresso: { resolvidos: 0, total: 0 }, concluida: false, caso: null,
    entrada: { numero: n, assunto: "", descricao: descricao.trim(), status: "", prioridade: "", conta: "", seller: "", historico: [], evidencias: [], origem: "manual" },
  };
  salvarSessao(s);
  return s.id;
}

/** Evento para a Análise já aberta ir para a aba Investigações. */
export const EVENTO_ABA_INVESTIGACOES = "n1:analise-investigacoes";
/** Abre a Análise de Chamados na aba Investigações (mesma chave que a tela lê ao montar). */
export function pedirInvestigacoes(go: (r: "analysis") => void) {
  try { window.sessionStorage.setItem("n1toolbox:analise.aba", "investigacoes"); } catch { /* sem sessionStorage */ }
  go("analysis");
  window.setTimeout(() => window.dispatchEvent(new Event(EVENTO_ABA_INVESTIGACOES)), 0);
}
