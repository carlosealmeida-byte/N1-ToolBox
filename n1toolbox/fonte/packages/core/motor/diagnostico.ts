/**
 * Motor de diagnóstico: junta o resultado das regras determinísticas com o contexto (cobertura da coleta,
 * relações, recorrências, linha do tempo) e produz o diagnóstico consolidado.
 *
 * - Hipóteses vêm das regras, agrupadas pela mesma explicação, com as evidências que as sustentam.
 * - "provável" exige hipótese forte sustentada por evidências de mais de um tipo. "confirmada" só quando o
 *   analista registra a causa: o motor sozinho nunca confirma.
 * - Falta de dado vira pendência explícita; conflito entre registros vira alerta (não hipótese).
 */
import { doTipo, linhaDoTempo } from "./evidencias";
import type { Diagnostico, Hipotese } from "./modelo";
import { executarRegras, type ContextoRegras, type ResultadoRegra } from "./regras";

const TITULOS: Record<string, string> = {
  requisicao_invalida: "Dados da requisição recusados na validação",
  autenticacao: "Falha de autenticação/autorização",
  recurso_inexistente: "Recurso inexistente ou rota incorreta",
  conflito_estado: "Conflito de estado ou duplicidade",
  limite_requisicoes: "Limite de requisições atingido",
  falha_interna: "Falha interna no serviço",
  indisponibilidade: "Comunicação/indisponibilidade",
  dado_nulo: "Dado ausente não tratado no código",
  bug_conhecido: "Problema já registrado no Jira",
  reincidencia: "Reincidência de problema corrigido",
  recorrencia: "Problema já investigado antes",
  ambiente: "Restrito a ambiente de teste",
  sem_evidencia_tecnica: "Falha relatada sem evidência técnica",
};

/** Hipóteses que pedem o N2 (código, infraestrutura, bug); as outras o N1 costuma resolver orientando o cliente. */
const PEDE_N2 = new Set(["falha_interna", "dado_nulo", "bug_conhecido", "reincidencia", "indisponibilidade"]);

export interface EntradaDiagnostico extends ContextoRegras {
  /** causa registrada pelo analista (só assim o diagnóstico fica "confirmado") */
  causaConfirmada?: string;
}

export function agruparHipoteses(resultados: ResultadoRegra[]): Hipotese[] {
  const grupos = new Map<string, ResultadoRegra[]>();
  for (const r of resultados.filter((x) => !x.conflito)) grupos.set(r.hipotese, [...(grupos.get(r.hipotese) ?? []), r]);
  const hipoteses: Hipotese[] = [...grupos.entries()].map(([chave, rs]) => {
    rs.sort((a, b) => b.confianca - a.confianca);
    // Regras diferentes apontando para a mesma explicação reforçam um pouco (sem passar de 0,85).
    const confianca = Math.min(0.85, Math.round((rs[0].confianca + 0.05 * (rs.length - 1)) * 100) / 100);
    return {
      id: chave,
      texto: rs[0].resultado,
      regras: rs.map((r) => r.regra),
      evidencias: [...new Set(rs.flatMap((r) => r.evidencias))],
      confianca,
      verificar: [...new Set(rs.flatMap((r) => r.proximas))].slice(0, 5),
      contra: [...new Set(rs.flatMap((r) => r.contra))],
    };
  });
  return hipoteses.sort((a, b) => b.confianca - a.confianca);
}

export function diagnosticar(e: EntradaDiagnostico): { diagnostico: Diagnostico; resultados: ResultadoRegra[]; falhas: { regra: string; erro: string }[] } {
  const { resultados, falhas } = executarRegras(e);
  const hipoteses = agruparHipoteses(resultados);
  const conflitos = resultados.filter((r) => r.conflito).map((r) => r.resultado);
  const ev = e.evidencias;

  // Pendências: o que falta para avançar (coleta incompleta, dados que ninguém informou).
  const pendencias: string[] = [];
  for (const c of e.coberturas)
    if (c.incompleta) pendencias.push(`Coleta incompleta em ${c.fonte}${c.registro ? ` (${c.registro})` : ""}: ${c.ausentes.slice(0, 3).map((a) => a.campo).join(", ") || "ver detalhes"}.`);
  const erroTecnico = doTipo(ev, "http_error", "excecao", "mensagem_erro", "codigo_aplicacao", "timeout", "log", "payload");
  if (!erroTecnico.length) pendencias.push("Nenhuma mensagem de erro, código ou log no chamado: pedir print/mensagem ou consultar o log.");
  if (!doTipo(ev, "pedido", "sku", "id_transacao", "id_requisicao").length) pendencias.push("Nenhum pedido, SKU ou ID de transação de exemplo para rastrear.");
  if (!doTipo(ev, "horario").length) pendencias.push("Sem horário do ocorrido: necessário para cruzar com log e incidentes.");
  if (conflitos.length) pendencias.push("Esclarecer os dados conflitantes entre registros.");

  const textoChamado = `${e.chamado?.titulo ?? ""} ${e.chamado?.descricao ?? ""}`.replace(/[^a-z0-9]/gi, "");
  const semDados = !e.chamado || (textoChamado.length < 15 && !ev.length);
  const top = hipoteses[0];
  const tiposDeEvidencia = new Set((top?.evidencias ?? []).map((id) => ev.find((x) => x.id === id)?.tipo).filter(Boolean));
  const causa = (e.causaConfirmada ?? "").trim();
  const situacao: Diagnostico["situacao"] = causa ? "confirmada" : semDados ? "sem_dados"
    : top && top.confianca >= 0.7 && tiposDeEvidencia.size >= 2 && !conflitos.length ? "provavel" : "hipoteses";

  const assunto = e.chamado?.titulo?.trim();
  const problema = top ? `${TITULOS[top.id] ?? top.id}${assunto ? ` — ${assunto}` : ""}` : assunto ? `Sem hipótese técnica ainda — ${assunto}` : "Chamado sem informação suficiente";

  const linha = linhaDoTempo(ev);
  const justificativa = [
    top ? `Hipótese principal "${TITULOS[top.id] ?? top.id}" (confiança ${Math.round(top.confianca * 100)}%), apoiada em ${top.evidencias.length ? top.evidencias.join(", ") : "registros relacionados"} pelas regras ${top.regras.join(", ")}.` : "Nenhuma regra disparou com as evidências disponíveis.",
    `${ev.length} evidência(s) extraída(s); ${erroTecnico.length} de erro.`,
    linha.length ? `Linha do tempo: de ${linha[0].quando} a ${linha[linha.length - 1].quando}.` : "",
    situacao === "provavel" ? "Classificada como provável: evidências de tipos diferentes apontam na mesma direção, mas não há confirmação." : "",
    situacao === "hipoteses" && top ? "Ainda são hipóteses: falta evidência independente para considerar provável." : "",
    conflitos.length ? "Há dados conflitantes entre registros: conclusão adiada." : "",
  ].filter(Boolean).join(" ");

  const motivosN2: string[] = [];
  for (const h of hipoteses.filter((x) => PEDE_N2.has(x.id) && x.confianca >= 0.5)) motivosN2.push(`${TITULOS[h.id]} (${Math.round(h.confianca * 100)}%).`);
  if (doTipo(ev, "stack_frame").length) motivosN2.push("Há stack trace: análise de código pelo time técnico.");
  const recomendado = motivosN2.length > 0 && situacao !== "sem_dados";
  const proximaAcao = situacao === "sem_dados" ? "Pedir ao cliente a descrição do problema, um exemplo (pedido/SKU) e a mensagem de erro."
    : conflitos.length ? "Esclarecer os dados conflitantes antes de concluir."
    : top ? top.verificar[0] ?? "Validar a hipótese principal." : pendencias[0] ?? "Coletar mais evidências.";

  return {
    diagnostico: {
      problema, situacao, hipoteses, causaConfirmada: causa,
      confianca: causa ? 1 : top ? top.confianca : 0,
      justificativa, proximaAcao, pendencias, conflitos,
      encaminharN2: {
        recomendado,
        motivos: recomendado ? motivosN2 : situacao === "sem_dados" ? ["Ainda não: faltam dados básicos do chamado."] : ["Hipóteses atuais podem ser tratadas no N1 (orientação/ajuste de dados)."],
      },
    },
    resultados, falhas,
  };
}

export const TITULO_HIPOTESE = (id: string) => TITULOS[id] ?? id;
