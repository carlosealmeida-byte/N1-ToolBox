/**
 * Orquestrador da investigação: executa as etapas na ordem, registra o estado de cada uma e não deixa a falha
 * de uma fonte bloquear as outras (Jira fora do ar → segue com o Salesforce; sem logs → segue com o resto).
 *
 * Etapas: receber identificador → identificar plataforma → consultar extensão → coletar → normalizar →
 * extrair evidências → registros relacionados (Jira) → histórico → recorrências → regras → hipóteses →
 * diagnóstico (+ análise de código, se houver fonte) → respostas → salvar.
 *
 * Os coletores são portas injetadas: na interface, usam a extensão/motor local; nos testes, dados fictícios.
 * Cada etapa tem tempo-limite; o sinal de cancelamento interrompe a investigação e marca o que ficou para trás.
 */
import { analisarChamado, ENTRADA_VAZIA } from "../analise-chamado";
import { analisarCodigo, fonteDeAnexos, type FonteCodigo } from "./codigo";
import { assinatura, correlacionarHistorico, relacoesJira, type CasoAnterior, type SugestaoJira } from "./correlacao";
import { diagnosticar } from "./diagnostico";
import { doTipo, extrairEvidencias } from "./evidencias";
import type { AnaliseCodigo, Cobertura, Correspondencia, Diagnostico, Etapa, EstadoEtapa, Evidencia, InvestigacaoMotor, Registro, Relacao, Texto } from "./modelo";
import { normalizarJira, normalizarSalesforce, textosDoRegistro, type CasoSalesforceBruto, type JiraBruto } from "./normalizador";
import { gerarRespostas } from "./respostas";
import { redigido } from "./sensivel";

export const VERSAO_MOTOR = "1.0.0";

export interface Coletores {
  /** a extensão está conectada? (opcional) */
  extensao?: (sinal: AbortSignal) => Promise<{ conectada: boolean; detalhe?: string }>;
  salesforce?: (alvo: { numero?: string; id?: string }, sinal: AbortSignal) => Promise<CasoSalesforceBruto>;
  jiraIssue?: (key: string, sinal: AbortSignal) => Promise<JiraBruto>;
  jiraBuscar?: (termos: string, sinal: AbortSignal) => Promise<SugestaoJira[]>;
  historico?: (sinal: AbortSignal) => Promise<CasoAnterior[]>;
  codigo?: FonteCodigo;
  salvar?: (inv: InvestigacaoMotor, sinal: AbortSignal) => Promise<void>;
}

export interface OpcoesInvestigacao {
  sinal?: AbortSignal;
  /** tempo-limite por etapa, em ms */
  timeoutMs?: Partial<Record<string, number>>;
  projetosJira?: string[];
  maxIssues?: number;
  /** textos que o analista colou/anexou (log, payload, trecho de código): entram como fonte "manual" */
  anexos?: { nome: string; conteudo: string }[];
  /** chamado já capturado pela extensão (aba aberta): evita nova coleta */
  casoCapturado?: CasoSalesforceBruto | null;
  causaConfirmada?: string;
  aoAtualizar?: (etapas: Etapa[]) => void;
  agora?: () => Date;
  id?: string;
}

const ETAPAS: [string, string][] = [
  ["receber", "Receber identificador"], ["plataforma", "Identificar plataforma"], ["extensao", "Consultar extensão"], ["coletar", "Coletar dados"],
  ["normalizar", "Normalizar registros"], ["evidencias", "Extrair evidências"], ["relacionados", "Registros relacionados (Jira)"], ["historico", "Consultar histórico"],
  ["recorrencias", "Consultar recorrências"], ["regras", "Executar regras"], ["hipoteses", "Gerar hipóteses"], ["diagnostico", "Consolidar diagnóstico"],
  ["respostas", "Gerar respostas"], ["salvar", "Salvar investigação"],
];

export class ErroColeta extends Error {
  constructor(message: string, public tipo: "sessao" | "extensao" | "timeout" | "indisponivel" | "cancelado" | "outro") { super(message); }
}

/** Classifica a mensagem de erro de um coletor (extensão/motor) para decidir o estado da etapa. */
export function classificarErro(e: unknown): ErroColeta {
  if (e instanceof ErroColeta) return e;
  const msg = String((e as Error)?.message ?? e ?? "Erro desconhecido.");
  if ((e as Error)?.name === "AbortError") return new ErroColeta("Cancelado.", "cancelado");
  if (/login|sess[aã]o|session|verifica[cç][aã]o|entre no|expirad/i.test(msg)) return new ErroColeta(msg, "sessao");
  if (/extens[aã]o|motor do n1|n[aã]o encontrado|desconectad/i.test(msg)) return new ErroColeta(msg, "extensao");
  if (/tempo|timeout|n[aã]o respondeu/i.test(msg)) return new ErroColeta(msg, "timeout");
  if (/\b(5\d\d|429)\b|indispon|sem conex/i.test(msg)) return new ErroColeta(msg, "indisponivel");
  return new ErroColeta(msg, "outro");
}

/** Executa com tempo-limite e cancelamento (o sinal repassado ao coletor também é abortado). */
export function comLimite<T>(fn: (sinal: AbortSignal) => Promise<T>, ms: number, pai?: AbortSignal): Promise<T> {
  if (pai?.aborted) return Promise.reject(new ErroColeta("Cancelado.", "cancelado"));
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let aoCancelar: (() => void) | undefined;
  const limite = new Promise<never>((_, rej) => {
    timer = setTimeout(() => { ctrl.abort(); rej(new ErroColeta(`Tempo esgotado (${Math.round(ms / 1000)} s).`, "timeout")); }, ms);
    aoCancelar = () => { ctrl.abort(); rej(new ErroColeta("Cancelado.", "cancelado")); };
    pai?.addEventListener("abort", aoCancelar, { once: true });
  });
  return Promise.race([fn(ctrl.signal), limite]).finally(() => {
    clearTimeout(timer);
    if (aoCancelar) pai?.removeEventListener("abort", aoCancelar);
  });
}

/** O que o analista digitou: número do chamado, ID do Case, URL do Salesforce ou chave do Jira. */
export function identificarPlataforma(identificador: string): { plataforma: "salesforce" | "jira" | "desconhecida"; numero?: string; id?: string; key?: string } {
  const t = identificador.trim();
  const caso = t.match(/\b(500[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?)\b/);
  if (caso) return { plataforma: "salesforce", id: caso[1] };
  const jira = t.match(/\b([A-Z][A-Z0-9]+-\d+)\b/);
  if (jira) return { plataforma: "jira", key: jira[1] };
  if (/^#?\s*\d{3,12}$/.test(t)) return { plataforma: "salesforce", numero: t.replace(/\D/g, "") };
  return { plataforma: "desconhecida" };
}

const MSG_SESSAO = "Sessão do Salesforce/Jira expirada ou pediu verificação: entre no sistema neste navegador e tente de novo.";
const MSG_EXTENSAO = "A extensão do N1 Toolbox não está conectada: abra o navegador com a extensão instalada (Configurações > Extensão).";

export async function investigar(identificador: string, coletores: Coletores, op: OpcoesInvestigacao = {}): Promise<InvestigacaoMotor> {
  const agora = op.agora ?? (() => new Date());
  const iniciadaEm = agora().toISOString();
  const etapas: Etapa[] = ETAPAS.map(([id, nome]) => ({ id, nome, estado: "pendente", detalhe: "" }));
  const avisos: string[] = [];
  const sinal = op.sinal;
  const limite = (id: string, padrao: number) => op.timeoutMs?.[id] ?? padrao;
  const cancelado = () => !!sinal?.aborted;
  const marcar = (id: string, estado: EstadoEtapa, detalhe = "") => {
    const e = etapas.find((x) => x.id === id)!;
    if (estado === "executando") e.inicio = agora().toISOString();
    else e.fim = agora().toISOString();
    e.estado = estado;
    e.detalhe = redigido(detalhe);
    op.aoAtualizar?.(etapas.map((x) => ({ ...x })));
  };

  const registros: Registro[] = [];
  const coberturas: Cobertura[] = [];
  let chamado: Registro | null = null;
  let evidencias: Evidencia[] = [];
  let relacoes: Relacao[] = [];
  let correspondencias: Correspondencia[] = [];
  let anteriores: CasoAnterior[] = [];
  let procedimentos: string[] = [];
  let codigo: AnaliseCodigo = { situacao: "nao_aplicavel", detalhe: "", alvos: [], observacoes: [] };
  let resultadoRegras: ReturnType<typeof diagnosticar> | null = null;
  const anexos = (op.anexos ?? []).filter((a) => a.conteudo.trim());

  // 1–2. Identificador e plataforma
  const id = identificador.trim();
  marcar("receber", "executando");
  marcar("receber", id || op.casoCapturado || anexos.length ? "concluida" : "falhou", id ? `Recebido: ${id.slice(0, 80)}` : op.casoCapturado ? "Chamado capturado pela extensão." : anexos.length ? "Só texto anexado." : "Nenhum identificador informado.");
  marcar("plataforma", "executando");
  const alvo = identificarPlataforma(id);
  if (op.casoCapturado) marcar("plataforma", "concluida", "Salesforce (chamado capturado pela extensão)");
  else if (alvo.plataforma === "desconhecida") marcar("plataforma", anexos.length ? "parcial" : "falhou", "Identificador não reconhecido (use o número do chamado, o ID do Case ou a chave do Jira).");
  else marcar("plataforma", "concluida", alvo.plataforma === "jira" ? `Jira (${alvo.key})` : `Salesforce (${alvo.numero ?? alvo.id})`);

  // 3. Extensão
  let extensaoOk = true;
  if (!cancelado()) {
    if (!coletores.extensao || op.casoCapturado) marcar("extensao", "concluida", op.casoCapturado ? "Chamado já entregue pela extensão." : "Verificação não necessária.");
    else {
      marcar("extensao", "executando");
      try {
        const s = await comLimite((x) => coletores.extensao!(x), limite("extensao", 5_000), sinal);
        extensaoOk = s.conectada;
        marcar("extensao", s.conectada ? "concluida" : "aguardando_usuario", s.conectada ? s.detalhe ?? "Conectada." : MSG_EXTENSAO);
      } catch (e) {
        const erro = classificarErro(e);
        extensaoOk = false;
        marcar("extensao", erro.tipo === "cancelado" ? "cancelada" : "aguardando_usuario", erro.tipo === "cancelado" ? erro.message : MSG_EXTENSAO);
      }
    }
  }

  // 4. Coleta
  const brutosJira: JiraBruto[] = [];
  let brutoSf: CasoSalesforceBruto | null = op.casoCapturado ?? null;
  if (!cancelado()) {
    marcar("coletar", "executando");
    const falhas: string[] = [];
    let aguardando = false;
    if (!brutoSf && alvo.plataforma === "salesforce") {
      if (!coletores.salesforce) falhas.push("Coletor do Salesforce indisponível.");
      else if (!extensaoOk) { falhas.push(MSG_EXTENSAO); aguardando = true; }
      else try {
        brutoSf = await comLimite((x) => coletores.salesforce!({ numero: alvo.numero, id: alvo.id }, x), limite("coletar", 120_000), sinal);
      } catch (e) {
        const erro = classificarErro(e);
        if (erro.tipo === "sessao") { falhas.push(MSG_SESSAO); aguardando = true; }
        else if (erro.tipo === "extensao") { falhas.push(MSG_EXTENSAO); aguardando = true; }
        else if (erro.tipo !== "cancelado") falhas.push(`Salesforce: ${erro.message}`);
      }
    }
    if (alvo.plataforma === "jira" && alvo.key && !op.casoCapturado) {
      if (!coletores.jiraIssue) falhas.push("Coletor do Jira indisponível.");
      else try { brutosJira.push(await comLimite((x) => coletores.jiraIssue!(alvo.key!, x), limite("relacionados", 45_000), sinal)); }
      catch (e) { const erro = classificarErro(e); if (erro.tipo !== "cancelado") falhas.push(`Jira: ${erro.message}`); if (erro.tipo === "sessao") aguardando = true; }
    }
    const obteve = !!brutoSf || brutosJira.length > 0;
    if (cancelado()) marcar("coletar", "cancelada", "Cancelado durante a coleta.");
    else if (obteve && !falhas.length) marcar("coletar", "concluida", brutoSf ? `Chamado ${brutoSf.numero || brutoSf.id || ""} coletado.` : "Issue coletada.");
    else if (obteve || anexos.length) marcar("coletar", "parcial", [...falhas, anexos.length ? "Seguindo com o texto anexado pelo analista." : ""].filter(Boolean).join(" "));
    else marcar("coletar", aguardando ? "aguardando_usuario" : "falhou", falhas.join(" ") || "Nada coletado.");
    avisos.push(...falhas);
  }

  // 5. Normalização
  const textosManuais: Texto[] = anexos.map((a, i) => ({ fonte: "manual", registro: "anexo", campo: `anexo[${i + 1}]:${a.nome.slice(0, 60)}`, texto: a.conteudo.slice(0, 200_000) }));
  if (!cancelado()) {
    marcar("normalizar", "executando");
    try {
      if (brutoSf) { const n = normalizarSalesforce(brutoSf); chamado = n.registro; registros.push(n.registro); coberturas.push(n.cobertura); }
      for (const j of brutosJira) { const n = normalizarJira(j); registros.push(n.registro); coberturas.push(n.cobertura); }
      const incompletas = coberturas.filter((c) => c.incompleta);
      marcar("normalizar", registros.length || textosManuais.length ? (incompletas.length ? "parcial" : "concluida") : "falhou",
        registros.length ? `${registros.length} registro(s); ${incompletas.length ? `coleta incompleta em ${incompletas.map((c) => c.fonte).join(", ")}` : "coleta completa"}.` : textosManuais.length ? "Só texto anexado." : "Nenhum registro para normalizar.");
      // Procedimentos já relatados (testes realizados): reaproveita a análise de chamados existente.
      if (chamado) {
        const a = analisarChamado({ ...ENTRADA_VAZIA, numero: chamado.chave, assunto: chamado.titulo, descricao: chamado.descricao, status: chamado.status, prioridade: chamado.prioridade, historico: chamado.interacoes.map((i) => i.texto), origem: "extensao" });
        procedimentos = a.procedimentos.map((p) => `${redigido(p.texto)} (${p.origem})`);
      }
    } catch (e) { marcar("normalizar", "falhou", (e as Error).message); }
  }

  // 6. Evidências
  if (!cancelado()) {
    marcar("evidencias", "executando");
    try {
      evidencias = extrairEvidencias([...registros.flatMap(textosDoRegistro), ...textosManuais], { projetosJira: op.projetosJira });
      const erros = doTipo(evidencias, "http_error", "excecao", "mensagem_erro", "codigo_aplicacao", "timeout", "log", "payload").length;
      const semLog = !doTipo(evidencias, "log", "payload").length;
      marcar("evidencias", evidencias.length ? "concluida" : "parcial", `${evidencias.length} evidência(s), ${erros} de erro/log/payload${semLog ? "; nenhum log ou payload nos registros" : ""}.`);
    } catch (e) { marcar("evidencias", "falhou", (e as Error).message); }
  }

  // 7. Jira: issues citadas/ligadas + sugestões por assunto. Uma de cada vez (o Jira limita requisições).
  if (!cancelado()) {
    marcar("relacionados", "executando");
    const preliminar = relacoesJira(chamado, evidencias, registros.filter((r) => r.fonte === "jira"));
    const chaves = preliminar.map((r) => r.para).filter((k) => !registros.some((r) => r.chave === k)).slice(0, op.maxIssues ?? 5);
    const falhas: string[] = [];
    let sugestoes: SugestaoJira[] = [];
    let jiraFora = false;
    if (coletores.jiraIssue) for (const k of chaves) {
      if (cancelado() || jiraFora) break;
      try { const n = normalizarJira(await comLimite((x) => coletores.jiraIssue!(k, x), limite("relacionados", 45_000), sinal)); registros.push(n.registro); coberturas.push(n.cobertura); }
      catch (e) {
        const erro = classificarErro(e);
        if (erro.tipo !== "cancelado") falhas.push(`${k}: ${erro.message}`);
        // Jira fora do ar, sessão expirada ou tempo esgotado: não insiste nas outras chaves.
        if (["indisponivel", "sessao", "timeout"].includes(erro.tipo)) jiraFora = true;
      }
    }
    if (coletores.jiraBuscar && chamado && !cancelado() && !jiraFora) {
      try { sugestoes = await comLimite((x) => coletores.jiraBuscar!(`${chamado!.titulo} ${chamado!.descricao}`.slice(0, 300), x), limite("relacionados", 45_000), sinal); }
      catch (e) { const erro = classificarErro(e); if (erro.tipo !== "cancelado") falhas.push(`busca: ${erro.message}`); }
    }
    relacoes = relacoesJira(chamado, evidencias, registros.filter((r) => r.fonte === "jira"), sugestoes);
    if (cancelado()) marcar("relacionados", "cancelada");
    else if (!coletores.jiraIssue && !coletores.jiraBuscar) marcar("relacionados", "parcial", `Jira não consultado.${relacoes.length ? ` ${relacoes.length} referência(s) no chamado, sem detalhes.` : ""}`);
    else if (falhas.length) { marcar("relacionados", relacoes.length || chaves.length < falhas.length ? "parcial" : "falhou", `Jira indisponível ou com erro (${falhas.join("; ")}). A investigação seguiu sem ele.`); avisos.push(`Jira: ${falhas.join("; ")}`); }
    else marcar("relacionados", "concluida", relacoes.length ? `${relacoes.filter((r) => r.confirmada).length} confirmada(s), ${relacoes.filter((r) => !r.confirmada).length} sugerida(s).` : "Nenhuma issue relacionada encontrada.");
  }

  // 8–9. Histórico e recorrências
  if (!cancelado()) {
    marcar("historico", "executando");
    if (!coletores.historico) marcar("historico", "parcial", "Histórico de investigações não disponível.");
    else try { anteriores = await comLimite((x) => coletores.historico!(x), limite("historico", 10_000), sinal); marcar("historico", "concluida", `${anteriores.length} investigação(ões) na base.`); }
    catch (e) { const erro = classificarErro(e); marcar("historico", erro.tipo === "cancelado" ? "cancelada" : "falhou", erro.message); }
  }
  if (!cancelado()) {
    marcar("recorrencias", "executando");
    const atual = assinatura(evidencias, chamado?.titulo ?? "", chamado?.descricao ?? textosManuais.map((t) => t.texto).join("\n").slice(0, 2000));
    correspondencias = correlacionarHistorico(atual, anteriores, chamado?.chave ?? "");
    marcar("recorrencias", anteriores.length ? "concluida" : "parcial",
      correspondencias.length ? correspondencias.map((c) => `${c.chamado || c.id}: ${c.nivel}`).join(", ") : anteriores.length ? "Nenhuma investigação parecida." : "Sem base para comparar.");
  }

  // 10–12. Regras, hipóteses, diagnóstico (+ código)
  if (!cancelado()) {
    marcar("regras", "executando");
    resultadoRegras = diagnosticar({ evidencias, chamado, issues: registros.filter((r) => r.fonte === "jira"), relacoes, correspondencias, coberturas, causaConfirmada: op.causaConfirmada });
    marcar("regras", resultadoRegras.falhas.length ? "parcial" : "concluida", `${resultadoRegras.resultados.length} regra(s) dispararam${resultadoRegras.falhas.length ? `; ${resultadoRegras.falhas.length} com erro` : ""}.`);
    marcar("hipoteses", "executando");
    marcar("hipoteses", "concluida", `${resultadoRegras.diagnostico.hipoteses.length} hipótese(s).`);
    marcar("diagnostico", "executando");
    const fonteCodigo = coletores.codigo ?? (anexos.length ? fonteDeAnexos(anexos) : undefined);
    try { codigo = await comLimite((x) => analisarCodigo(evidencias, fonteCodigo, x), limite("diagnostico", 20_000), sinal); }
    catch (e) { codigo = { situacao: "falhou", detalhe: classificarErro(e).message, alvos: [], observacoes: [] }; }
    const d = resultadoRegras.diagnostico;
    marcar("diagnostico", d.situacao === "sem_dados" ? "parcial" : "concluida", `${d.situacao}: ${d.problema}`);
  }

  const diagnostico: Diagnostico = resultadoRegras?.diagnostico ?? {
    problema: "Investigação interrompida", situacao: "sem_dados", hipoteses: [], causaConfirmada: "", confianca: 0, justificativa: "A investigação foi cancelada antes do diagnóstico.",
    proximaAcao: "Executar a investigação de novo.", pendencias: [], conflitos: [], encaminharN2: { recomendado: false, motivos: [] },
  };

  // 13. Respostas
  let respostas = { cliente: "", n2: "", analista: "" };
  if (!cancelado()) {
    marcar("respostas", "executando");
    respostas = gerarRespostas({ identificador: alvo.numero || alvo.key || alvo.id || "", chamado, issues: registros.filter((r) => r.fonte === "jira"), evidencias, relacoes, correspondencias, diagnostico, etapas, procedimentos });
    marcar("respostas", "concluida", "Cliente, N2 e analista (editáveis; nada é enviado).");
  }

  const inv: InvestigacaoMotor = {
    id: op.id ?? `i${agora().getTime().toString(36)}`, versaoMotor: VERSAO_MOTOR, identificador: id,
    chamado: chamado?.chave || brutoSf?.numero || alvo.numero || alvo.key || "",
    iniciadaEm, concluidaEm: "", estado: "concluida", etapas, coberturas, registros, evidencias, relacoes, correspondencias,
    regras: (resultadoRegras?.resultados ?? []).map(({ regra, nome, resultado, evidencias: ev, confianca, conflito }) => ({ regra, nome, resultado, evidencias: ev, confianca, conflito })),
    diagnostico, respostas, codigo, procedimentos, avisos: [...new Set(avisos)].map(redigido),
  };
  const coleta = etapas.find((e) => e.id === "coletar")!.estado;
  inv.estado = cancelado() ? "cancelada"
    : (coleta === "falhou" || coleta === "aguardando_usuario") && !anexos.length ? "falhou"
    : etapas.some((e) => e.id !== "salvar" && ["parcial", "falhou", "aguardando_usuario"].includes(e.estado)) ? "parcial" : "concluida";

  // 14. Salvar (só se houve algo analisável)
  if (cancelado()) marcar("salvar", "cancelada");
  else if (!coletores.salvar) marcar("salvar", "pendente", "Sem armazenamento configurado.");
  else if (inv.estado === "falhou") marcar("salvar", "pendente", "Nada salvo: a coleta falhou.");
  else {
    marcar("salvar", "executando");
    try { await comLimite((x) => coletores.salvar!(inv, x), limite("salvar", 10_000), sinal); marcar("salvar", "concluida", "Guardada na base de conhecimento (nova versão)."); }
    catch (e) { marcar("salvar", "falhou", classificarErro(e).message); inv.avisos.push("A investigação não foi salva."); }
  }
  for (const e of etapas) if (e.estado === "pendente" && cancelado()) e.estado = "cancelada";
  inv.etapas = etapas.map((x) => ({ ...x }));
  inv.concluidaEm = agora().toISOString();
  return inv;
}
