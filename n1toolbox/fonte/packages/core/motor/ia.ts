/**
 * Camada de IA (opcional e DESLIGADA por padrão).
 *
 * Situação atual do projeto: a IA externa foi retirada na v2026.12.72 e o motor apaga a chave que tenha ficado
 * salva. Por isso este módulo não traz provedor nem dependência. Ele define o contrato para quando houver uma
 * política aprovada:
 *   - o pacote de evidências estruturado e já redigido (nada de texto bruto do chamado);
 *   - as instruções (cada afirmação técnica cita [E#], hipótese ≠ fato, declarar limitações);
 *   - a validação da resposta: recusa citação de evidência inexistente, códigos/issues que não estão no pacote
 *     e frases de causa confirmada quando o diagnóstico não está confirmado.
 * O motor determinístico (coleta, regras, correlação) continua sendo a base; a IA só reescreve/organiza.
 */
import type { InvestigacaoMotor } from "./modelo";
import { redigirProfundo } from "./sensivel";

export interface PacoteIA {
  chamado: { numero: string; assunto: string; descricao: string; status: string };
  evidencias: { id: string; tipo: string; valor: string; fonte: string; campo: string; trecho: string; confianca: number }[];
  relacoes: { issue: string; origem: string; confirmada: boolean; status: string; titulo: string }[];
  recorrencias: { chamado: string; nivel: string; motivos: string[]; solucao: string }[];
  diagnostico: { situacao: string; problema: string; hipoteses: { texto: string; confianca: number; evidencias: string[] }[]; pendencias: string[]; conflitos: string[] };
  coleta: { fonte: string; incompleta: boolean; ausentes: string[] }[];
}

export type DestinoIA = "cliente" | "n2" | "analista";

export interface ProvedorIA {
  nome: string;
  /** devolve só texto; quem chama valida com validarRespostaIA antes de mostrar */
  gerar(instrucoes: string, pacote: PacoteIA, sinal?: AbortSignal): Promise<string>;
}

/** Política: a IA só roda se o analista/administrador habilitar explicitamente (padrão: desligada). */
export interface PoliticaIA { habilitada: boolean; motivo: string }
export const POLITICA_PADRAO: PoliticaIA = { habilitada: false, motivo: "IA externa desativada no N1 Toolbox desde a v2026.12.72; respostas geradas só por regras." };

export function pacoteIA(inv: InvestigacaoMotor): { pacote: PacoteIA; ocultados: number } {
  const c = inv.registros.find((r) => r.fonte === "salesforce");
  const bruto: PacoteIA = {
    chamado: { numero: inv.chamado, assunto: c?.titulo ?? "", descricao: (c?.descricao ?? "").slice(0, 1500), status: c?.status ?? "" },
    evidencias: inv.evidencias.slice(0, 60).map((e) => ({ id: e.id, tipo: e.tipo, valor: e.valor, fonte: e.fonte, campo: e.campo, trecho: e.trecho.slice(0, 300), confianca: e.confianca })),
    relacoes: inv.relacoes.map((r) => ({ issue: r.para, origem: r.origem, confirmada: r.confirmada, status: r.status ?? "", titulo: r.titulo ?? "" })),
    recorrencias: inv.correspondencias.filter((x) => x.decisao !== "descartada").map((x) => ({ chamado: x.chamado, nivel: x.nivel, motivos: x.motivos, solucao: x.solucao.slice(0, 300) })),
    diagnostico: {
      situacao: inv.diagnostico.situacao, problema: inv.diagnostico.problema,
      hipoteses: inv.diagnostico.hipoteses.map((h) => ({ texto: h.texto, confianca: h.confianca, evidencias: h.evidencias })),
      pendencias: inv.diagnostico.pendencias, conflitos: inv.diagnostico.conflitos,
    },
    coleta: inv.coberturas.map((x) => ({ fonte: `${x.fonte} ${x.registro}`.trim(), incompleta: x.incompleta, ausentes: x.ausentes.map((a) => a.campo) })),
  };
  const r = redigirProfundo(bruto);
  return { pacote: r.valor, ocultados: r.ocultados };
}

const PUBLICO: Record<DestinoIA, string> = {
  cliente: "o cliente (seller), em português claro e cordial, sem jargão técnico, sem citar IDs internos de evidência no texto final",
  n2: "o time técnico N2, em português técnico e objetivo",
  analista: "o analista N1, em português direto",
};

export function instrucoesIA(destino: DestinoIA): string {
  return [
    `Escreva para ${PUBLICO[destino]}.`,
    "Use SOMENTE as informações do pacote JSON. Não invente logs, consultas, resultados, versões, códigos ou causas.",
    "Toda afirmação técnica deve citar a evidência entre colchetes, ex.: [E3]. Relações e recorrências citam a issue/chamado.",
    "Separe fatos (evidências) de hipóteses. Hipótese sempre no condicional, com a confiança do pacote.",
    "Relação com origem \"sugerida\" não é confirmada: diga isso se citar.",
    "Se diagnostico.situacao não for \"confirmada\", não diga que a causa foi identificada nem que o problema foi resolvido.",
    "Se faltar informação (pendências, coleta incompleta), declare a limitação.",
  ].join("\n");
}

export interface ValidacaoIA { valida: boolean; problemas: string[] }

/** Confere a resposta da IA contra o pacote antes de mostrar ao analista. */
export function validarRespostaIA(texto: string, pacote: PacoteIA, destino: DestinoIA): ValidacaoIA {
  const problemas: string[] = [];
  const ids = new Set(pacote.evidencias.map((e) => e.id));
  for (const m of texto.matchAll(/\[(E\d+)\]/g)) if (!ids.has(m[1])) problemas.push(`Cita ${m[1]}, que não existe no pacote.`);
  const permitido = JSON.stringify(pacote);
  for (const m of texto.matchAll(/\b(?:HTTP\s*)?([1-5]\d{2})\b/g)) if (/HTTP/i.test(m[0]) && !permitido.includes(`HTTP ${m[1]}`)) problemas.push(`Cita HTTP ${m[1]}, que não está nas evidências.`);
  for (const m of texto.matchAll(/\b[A-Z][A-Z0-9]+-\d+\b/g)) if (!permitido.includes(m[0])) problemas.push(`Cita ${m[0]}, que não está no pacote.`);
  if (pacote.diagnostico.situacao !== "confirmada" && /\b(identificamos a causa|a causa (é|foi)|foi (corrigido|resolvido)|está resolvido|problema resolvido|confirmamos que)\b/i.test(texto))
    problemas.push("Afirma causa/solução confirmada, mas o diagnóstico não está confirmado.");
  if (destino !== "cliente") {
    const frases = texto.split(/(?<=[.!?])\s+/).filter((f) => /\b(erro|falha|HTTP|exce[cç][aã]o|timeout|token|payload|log)\b/i.test(f));
    const semCitacao = frases.filter((f) => !/\[(E\d+|[A-Z][A-Z0-9]+-\d+)\]/.test(f) && !/hip[oó]tese|n[aã]o h[aá]|sem |falta|pend[eê]ncia/i.test(f));
    if (semCitacao.length > 2) problemas.push(`${semCitacao.length} afirmações técnicas sem citar evidência.`);
  }
  return { valida: problemas.length === 0, problemas };
}

/** Executa a IA só se a política permitir; resposta inválida não é usada (o texto das regras continua valendo). */
export async function gerarComIA(inv: InvestigacaoMotor, destino: DestinoIA, provedor: ProvedorIA | undefined, politica: PoliticaIA = POLITICA_PADRAO, sinal?: AbortSignal):
  Promise<{ usado: boolean; texto: string; motivo: string; problemas: string[] }> {
  const padrao = inv.respostas[destino];
  if (!politica.habilitada || !provedor) return { usado: false, texto: padrao, motivo: politica.habilitada ? "Nenhum provedor de IA configurado." : politica.motivo, problemas: [] };
  const { pacote } = pacoteIA(inv);
  const texto = await provedor.gerar(instrucoesIA(destino), pacote, sinal);
  const v = validarRespostaIA(texto, pacote, destino);
  return v.valida ? { usado: true, texto, motivo: `Gerado por ${provedor.nome} e conferido contra as evidências.`, problemas: [] }
    : { usado: false, texto: padrao, motivo: "A resposta da IA não passou na conferência; mantido o texto das regras.", problemas: v.problemas };
}
