/**
 * Onde a Base de Conhecimento fica: no motor (arquivo kb.json no computador) e, só como reserva,
 * no localStorage da janela. Decide o que fazer ao abrir o app sem perder nada (testado em core.test).
 *
 * - Motor sem base e localStorage com artigos: migra (o motor recusa se já tiver base).
 * - Motor fora do ar: usa o localStorage e marca "pendente", para enviar ao motor quando ele voltar.
 * - Pendente e motor de volta: o localStorage tem as mudanças mais novas e substitui a base do motor.
 */
export type Carga =
  | { acao: "usar-motor" }
  | { acao: "usar-local"; motivo: string }
  | { acao: "migrar" }
  | { acao: "enviar-pendente" };

export function decidirCarga(motor: { existe: boolean } | null, temLocal: boolean, pendente: boolean): Carga {
  if (!motor) return { acao: "usar-local", motivo: "O motor não respondeu; usando a cópia desta janela." };
  if (!motor.existe) return temLocal ? { acao: "migrar" } : { acao: "usar-motor" };
  if (pendente && temLocal) return { acao: "enviar-pendente" };
  return { acao: "usar-motor" };
}
