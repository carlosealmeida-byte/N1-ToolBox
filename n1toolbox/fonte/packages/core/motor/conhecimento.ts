/**
 * Base de conhecimento do motor: cada chamado investigado vira uma entrada com a assinatura técnica,
 * o diagnóstico, as hipóteses e — quando o analista registra — a causa confirmada, a solução e o resultado.
 *
 * - Um chamado = uma entrada (sem duplicidade). Cada nova execução do motor vira uma nova VERSÃO da análise;
 *   versões antigas ficam guardadas.
 * - O que o analista escreveu (causa, solução, resultado, decisões sobre correspondências) nunca é
 *   sobrescrito pela execução do motor. Se o motor mudar de hipótese principal, a versão registra a mudança.
 * - Busca por código de erro, ID de transação, endpoint, módulo/sistema, assunto, problema, solução e issue.
 * O motor local (synchub/motor_conhecimento.py) guarda o arquivo e recusa gravação que apague versões.
 */
import { assinatura, type Assinatura, type CasoAnterior } from "./correlacao";
import type { InvestigacaoMotor } from "./modelo";
import { redigido } from "./sensivel";

export interface VersaoAnalise {
  versao: number; em: string; estado: InvestigacaoMotor["estado"]; situacao: string; problema: string;
  hipotesePrincipal: string; confianca: number; evidencias: number; mudanca: string;
}

export interface EntradaConhecimento {
  id: string;
  chamado: string;
  criadaEm: string;
  atualizadaEm: string;
  assunto: string;
  problema: string;
  assinatura: Assinatura;
  diagnostico: string;
  hipoteses: string[];
  evidencias: { id: string; tipo: string; valor: string; origem: string }[];
  jira: string[];
  /* preenchidos pelo analista */
  causaConfirmada: string;
  solucao: string;
  resultado: string;
  decisoes: Record<string, "confirmada" | "descartada">;
  versoes: VersaoAnalise[];
}

const agoraIso = (d: Date) => d.toISOString();

/** Cria ou atualiza a entrada do chamado com o resultado de uma execução (nova versão, sem apagar o que o analista escreveu). */
export function registrarInvestigacao(inv: InvestigacaoMotor, existente: EntradaConhecimento | null, agora = new Date()): EntradaConhecimento {
  const c = inv.registros.find((r) => r.fonte === "salesforce");
  const top = inv.diagnostico.hipoteses[0];
  const anterior = existente?.versoes.at(-1);
  const principal = top?.texto ?? "";
  const mudanca = !anterior ? "primeira análise"
    : anterior.hipotesePrincipal !== principal ? `hipótese principal mudou (antes: "${anterior.hipotesePrincipal || "nenhuma"}")`
    : anterior.evidencias !== inv.evidencias.length ? `evidências: ${anterior.evidencias} → ${inv.evidencias.length}` : "sem mudança relevante";
  const versao: VersaoAnalise = {
    versao: (anterior?.versao ?? 0) + 1, em: agoraIso(agora), estado: inv.estado, situacao: inv.diagnostico.situacao, problema: inv.diagnostico.problema,
    hipotesePrincipal: principal, confianca: inv.diagnostico.confianca, evidencias: inv.evidencias.length, mudanca,
  };
  const base: EntradaConhecimento = existente ?? {
    id: `m${(inv.chamado || inv.identificador).replace(/[^a-z0-9]/gi, "").toLowerCase().slice(0, 30)}${agora.getTime().toString(36)}`.slice(0, 40),
    chamado: inv.chamado, criadaEm: agoraIso(agora), atualizadaEm: "", assunto: "", problema: "", assinatura: assinatura([]), diagnostico: "", hipoteses: [],
    evidencias: [], jira: [], causaConfirmada: "", solucao: "", resultado: "", decisoes: {}, versoes: [],
  };
  return {
    ...base,
    atualizadaEm: agoraIso(agora),
    assunto: redigido(c?.titulo ?? base.assunto).slice(0, 300),
    problema: redigido(inv.diagnostico.problema).slice(0, 500),
    assinatura: assinatura(inv.evidencias, redigido(c?.titulo ?? ""), redigido(c?.descricao ?? "")),
    diagnostico: redigido(inv.diagnostico.justificativa).slice(0, 2000),
    hipoteses: inv.diagnostico.hipoteses.slice(0, 5).map((h) => `${h.texto} (${Math.round(h.confianca * 100)}%)`),
    evidencias: inv.evidencias.filter((e) => !["horario", "url"].includes(e.tipo)).slice(0, 40).map((e) => ({ id: e.id, tipo: e.tipo, valor: e.valor, origem: `${e.fonte} · ${e.campo}` })),
    jira: [...new Set(inv.relacoes.filter((r) => r.confirmada).map((r) => r.para))],
    versoes: [...(base.versoes ?? []), versao].slice(-30),
  };
}

/** Registro do analista (causa, solução, resultado). Muda só o que foi informado e registra a data. */
export function registrarConclusao(e: EntradaConhecimento, dados: Partial<Pick<EntradaConhecimento, "causaConfirmada" | "solucao" | "resultado">>, agora = new Date()): EntradaConhecimento {
  return {
    ...e,
    causaConfirmada: dados.causaConfirmada !== undefined ? redigido(dados.causaConfirmada).slice(0, 2000) : e.causaConfirmada,
    solucao: dados.solucao !== undefined ? redigido(dados.solucao).slice(0, 4000) : e.solucao,
    resultado: dados.resultado !== undefined ? redigido(dados.resultado).slice(0, 2000) : e.resultado,
    atualizadaEm: agora.toISOString(),
  };
}

/** Confirma ou descarta a associação com uma investigação anterior (decisão do analista). */
export function decidirCorrespondencia(e: EntradaConhecimento, outra: string, decisao: "confirmada" | "descartada" | "pendente"): EntradaConhecimento {
  const decisoes = { ...e.decisoes };
  if (decisao === "pendente") delete decisoes[outra];
  else decisoes[outra] = decisao;
  return { ...e, decisoes };
}

/** Entradas no formato do motor de correlação. */
export const casosAnteriores = (lista: EntradaConhecimento[], atual?: EntradaConhecimento | null): CasoAnterior[] =>
  lista.map((e) => ({
    id: e.id, chamado: e.chamado, data: e.atualizadaEm, problema: e.problema, diagnostico: e.causaConfirmada || e.hipoteses[0] || e.diagnostico,
    solucao: e.solucao, resultado: e.resultado, assinatura: e.assinatura, decisoes: atual?.decisoes,
  }));

const sem = (s: string) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export type CampoBusca = "tudo" | "codigo" | "transacao" | "endpoint" | "modulo" | "assunto" | "problema" | "solucao" | "jira";

/** Busca na base por campo. "codigo" cobre HTTP, códigos de aplicação e exceções; "modulo" cobre sistemas e pontos de código. */
export function buscarConhecimento(lista: EntradaConhecimento[], termo: string, campo: CampoBusca = "tudo", limite = 50): EntradaConhecimento[] {
  const t = sem(termo).trim();
  if (!t) return lista.slice(0, limite);
  const tem = (v: string | string[]) => (Array.isArray(v) ? v : [v]).some((x) => sem(x).includes(t));
  const filtros: Record<Exclude<CampoBusca, "tudo">, (e: EntradaConhecimento) => boolean> = {
    codigo: (e) => tem([...e.assinatura.http, ...e.assinatura.codigos, ...e.assinatura.excecoes]),
    transacao: (e) => tem(e.assinatura.transacoes),
    endpoint: (e) => tem(e.assinatura.endpoints),
    modulo: (e) => tem([...e.assinatura.sistemas, ...e.assinatura.frames]),
    assunto: (e) => tem(e.assunto),
    problema: (e) => tem([e.problema, e.diagnostico, ...e.hipoteses, e.causaConfirmada]),
    solucao: (e) => tem([e.solucao, e.resultado]),
    jira: (e) => tem(e.jira),
  };
  const ok = campo === "tudo" ? (e: EntradaConhecimento) => tem(e.chamado) || Object.values(filtros).some((f) => f(e)) : filtros[campo];
  return lista.filter(ok).slice(0, limite);
}
