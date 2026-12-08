/**
 * Trilha do caso (Bancada, dez/2026): cinco perguntas que dizem em que ponto um chamado está.
 * Calculada só com o que a análise por regras já sabe do chamado (nada é estimado):
 *   1. O que aconteceu?        relato suficiente e identificadores (canal, pedido, SKU, seller)
 *   2. O que foi verificado?   itens do checklist resolvidos
 *   3. Qual é a evidência?     evidências anexadas ao chamado (print, log ou retorno de API contam como diretas)
 *   4. O que ainda falta?      dados críticos ausentes e itens pendentes
 *   5. Qual é a próxima ação?  decisão tomada (responder, encaminhar, aguardar) ou caso concluído
 */
import { analisarChamado, mesclarChecklist, progressoChecklist, type Analise, type EntradaChamado, type ItemChecklist } from "./analise-chamado";
import type { Decisao } from "./resultado-analise";
import type { EvidenciaChamado } from "./analise-chamado";
import type { Investigacao } from "./investigacao";

export type NivelTrilha = "feito" | "parcial" | "vazio";
export type PassoId = "aconteceu" | "verificado" | "evidencia" | "falta" | "proxima";
export interface PassoTrilha { id: PassoId; rotulo: string; nivel: NivelTrilha; detalhe: string }
export interface Trilha { passos: PassoTrilha[]; proximaAcao: string; concluidos: number }

export const PERGUNTAS: Record<PassoId, string> = {
  aconteceu: "O que aconteceu",
  verificado: "O que foi verificado",
  evidencia: "Qual é a evidência",
  falta: "O que ainda falta",
  proxima: "Próxima ação",
};

const DIRETAS = new Set(["print", "log", "api"]);
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function trilhaDoCaso(
  entrada: EntradaChamado,
  opcoes: { analise?: Analise; checklist?: ItemChecklist[]; decisao?: Decisao; concluida?: boolean } = {},
): Trilha {
  const a = opcoes.analise ?? analisarChamado(entrada);
  const itens = mesclarChecklist(opcoes.checklist, a.tipo.id);
  const prog = progressoChecklist(itens);
  const criticos = a.ausentes.filter((x) => x.critico);
  const ids = a.identificadores;
  const temIds = a.canais.length > 0 || ids.pedidos.length > 0 || ids.skus.length > 0 || !!entrada.seller.trim();
  const diretas = entrada.evidencias.filter((e) => DIRETAS.has(e.tipo)).length;
  const concluida = !!opcoes.concluida;

  const aconteceu: PassoTrilha = {
    id: "aconteceu", rotulo: PERGUNTAS.aconteceu,
    nivel: a.suficiente && temIds ? "feito" : a.suficiente ? "parcial" : "vazio",
    detalhe: !a.suficiente ? "Pouco texto para entender o problema" : temIds ? (a.tipo.nome || "Relato com identificadores") : "Relato sem canal, pedido, SKU ou seller",
  };
  const verificado: PassoTrilha = {
    id: "verificado", rotulo: PERGUNTAS.verificado,
    nivel: prog.total > 0 && prog.pendentes === 0 ? "feito" : prog.resolvidos > 0 ? "parcial" : "vazio",
    detalhe: `${prog.resolvidos} de ${prog.total} itens do checklist`,
  };
  const evidencia: PassoTrilha = {
    id: "evidencia", rotulo: PERGUNTAS.evidencia,
    nivel: diretas > 0 ? "feito" : entrada.evidencias.length > 0 ? "parcial" : "vazio",
    detalhe: entrada.evidencias.length === 0 ? "Nenhuma evidência anexada"
      : diretas > 0 ? plural(entrada.evidencias.length, "evidência", "evidências") : "Sem print, log ou retorno de API",
  };
  const falta: PassoTrilha = {
    id: "falta", rotulo: PERGUNTAS.falta,
    nivel: criticos.length === 0 && prog.pendentes === 0 ? "feito" : criticos.length === 0 ? "parcial" : "vazio",
    detalhe: criticos.length ? plural(criticos.length, "dado crítico ausente", "dados críticos ausentes")
      : prog.pendentes ? plural(prog.pendentes, "item pendente", "itens pendentes") : "Nada pendente",
  };

  let proximaAcao: string;
  if (concluida) proximaAcao = "Caso concluído";
  else if (!a.suficiente) proximaAcao = "Descrever o problema";
  else if (criticos.length) proximaAcao = `Informar: ${criticos[0].campo.toLowerCase()}`;
  else if (entrada.evidencias.length === 0) proximaAcao = "Anexar uma evidência (print, log ou retorno de API)";
  else if (prog.pendentes) proximaAcao = `Resolver ${plural(prog.pendentes, "item", "itens")} do checklist`;
  else if (opcoes.decisao === "escalar") proximaAcao = "Preparar o encaminhamento ao N2";
  else if (opcoes.decisao === "aguardar") proximaAcao = "Aguardar retorno do seller";
  else if (opcoes.decisao === "nao_escalar") proximaAcao = "Responder o seller e concluir";
  else proximaAcao = "Decidir: responder o seller ou encaminhar ao N2";

  const decidido = concluida || opcoes.decisao === "escalar" || opcoes.decisao === "nao_escalar" || opcoes.decisao === "aguardar";
  const proxima: PassoTrilha = {
    id: "proxima", rotulo: PERGUNTAS.proxima,
    nivel: concluida ? "feito" : decidido ? "parcial" : "vazio",
    detalhe: proximaAcao,
  };
  const passos = [aconteceu, verificado, evidencia, falta, proxima];
  return { passos, proximaAcao, concluidos: passos.filter((p) => p.nivel === "feito").length };
}

/**
 * Evidências de uma investigação do motor no formato do chamado, para a mesma trilha.
 * Só conta como evidência direta o que mostra o problema: print, log ou retorno de API/payload marcados como
 * "direta". O próprio chamado, pedido, SKU ou horário entram como "outro", e informação relacionada, hipótese,
 * teste e resultado como "link": nenhum deles fecha o passo sozinho.
 */
export function evidenciasDaInvestigacao(inv: Pick<Investigacao, "evidencias">): EvidenciaChamado[] {
  return inv.evidencias.map((e) => ({
    id: `inv-${e.id}`,
    tipo: e.classe !== "direta" ? "link" : e.tipo === "print" ? "print" : e.tipo === "api" || e.tipo === "payload" ? "api" : e.tipo === "log" ? "log" : "outro",
    descricao: e.titulo, link: e.link,
  }));
}

/** Situação da investigação traduzida para as opções da trilha. */
export function opcoesDaSituacao(situacao: Investigacao["situacao"]): { concluida: boolean; decisao?: Decisao } {
  return { concluida: situacao === "concluida", decisao: situacao === "encaminhada" ? "escalar" : undefined };
}
