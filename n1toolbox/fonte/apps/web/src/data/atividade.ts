/**
 * Registro de atividades deste computador (localStorage "n1toolbox:atividade", até 150 itens): ferramentas
 * abertas, relatórios gerados e ações nas recorrências. Só o que aconteceu de fato; nada é inventado.
 * Análises, investigações e devoluções do N2 já têm dados próprios e entram direto no Início.
 */
const CHAVE = "n1toolbox:atividade";
export const EVENTO_ATIVIDADE = "n1:atividade";
const MAX = 150;

export type TipoAtividade = "ferramenta" | "recorrencia" | "relatorio" | "consulta";
export interface Atividade {
  id: string; em: string; tipo: TipoAtividade; texto: string;
  /** rota para reabrir, quando houver */
  rota?: string;
  /** referência (id do problema, número do chamado) */
  ref?: string;
  resultado?: string;
}

export function lerAtividades(): Atividade[] {
  try { const l = JSON.parse(window.localStorage.getItem(CHAVE) || "[]"); return Array.isArray(l) ? l : []; } catch { return []; }
}

export function registrarAtividade(a: Omit<Atividade, "id" | "em">) {
  const agora = new Date();
  const lista = lerAtividades();
  // a mesma ferramenta aberta de novo em menos de 10 min não vira outra linha
  const ultima = lista[0];
  if (ultima && ultima.tipo === a.tipo && ultima.texto === a.texto && agora.getTime() - new Date(ultima.em).getTime() < 10 * 60_000) {
    lista[0] = { ...ultima, em: agora.toISOString(), resultado: a.resultado ?? ultima.resultado };
  } else {
    lista.unshift({ ...a, id: `${agora.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`, em: agora.toISOString() });
  }
  try { window.localStorage.setItem(CHAVE, JSON.stringify(lista.slice(0, MAX))); } catch { /* sem espaço */ }
  window.dispatchEvent(new Event(EVENTO_ATIVIDADE));
}
