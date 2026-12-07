/**
 * Histórico das Consultas de API (Bancada, dez/2026). Lógica pura, sem React (testada em historico-consultas.test.ts).
 *
 * Guarda o que foi consultado, nunca o segredo: campos marcados como segredo (token, chave) não entram no
 * registro, e a resposta também não (pode ser grande e ter dados do cliente); fica só o código e a mensagem.
 * Repetir só é permitido para leitura (GET que não altera dados) e enquanto a consulta existir no catálogo.
 */

export interface CampoHistorico { chave: string; segredo: boolean; obrigatorio: boolean }
export interface ConsultaHistorico { id: string; canal: string; nome: string; metodo: string; alteraDados: boolean; campos: CampoHistorico[] }

export interface RegistroConsulta {
  id: string; em: string;
  consultaId: string; canal: string; nome: string; metodo: string; alteraDados: boolean;
  /** parâmetros usados, sem os campos de segredo */
  valores: Record<string, string>;
  codigo: number | null; ok: boolean; mensagem: string; segundos: number;
}

export const MAX_HISTORICO = 50;

/** Tira os campos de segredo e os vazios. */
export function semSegredos(campos: CampoHistorico[], valores: Record<string, string>): Record<string, string> {
  const segredos = new Set(campos.filter((c) => c.segredo).map((c) => c.chave));
  return Object.fromEntries(Object.entries(valores).filter(([k, v]) => !segredos.has(k) && v.trim()).map(([k, v]) => [k, v.trim()]));
}

/** Novo registro no topo; a mesma consulta com os mesmos parâmetros substitui a anterior. */
export function registrarConsulta(lista: RegistroConsulta[], novo: RegistroConsulta, max = MAX_HISTORICO): RegistroConsulta[] {
  const chave = (r: RegistroConsulta) => `${r.consultaId}|${JSON.stringify(Object.entries(r.valores).sort())}`;
  const k = chave(novo);
  return [novo, ...lista.filter((r) => chave(r) !== k)].slice(0, max);
}

export type Repeticao =
  | { pode: true; faltaSegredo: string[] }
  | { pode: false; motivo: string };

/** Se o registro pode ser repetido agora e quais segredos precisam ser digitados de novo. */
export function podeRepetir(r: RegistroConsulta, catalogo: ConsultaHistorico[]): Repeticao {
  const c = catalogo.find((x) => x.id === r.consultaId);
  if (!c) return { pode: false, motivo: "Esta consulta não está mais no catálogo do motor." };
  if (c.alteraDados || r.alteraDados) return { pode: false, motivo: "Consulta que altera dados: refaça pelo formulário, com confirmação." };
  if (c.metodo.toUpperCase() !== "GET") return { pode: false, motivo: `Só consultas de leitura (GET) são repetidas daqui. Esta usa ${c.metodo.toUpperCase()}.` };
  return { pode: true, faltaSegredo: c.campos.filter((f) => f.segredo && f.obrigatorio).map((f) => f.chave) };
}

/** "pedido=123 · conta=loja" para a lista. */
export function resumoParametros(valores: Record<string, string>): string {
  return Object.entries(valores).map(([k, v]) => `${k}=${v.length > 40 ? `${v.slice(0, 40)}…` : v}`).join(" · ");
}
