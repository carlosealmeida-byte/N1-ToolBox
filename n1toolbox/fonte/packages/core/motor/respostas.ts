/**
 * Gerador de respostas: depois da análise, monta três textos editáveis, cada um para um destinatário.
 *
 *   A. Cliente — linguagem simples, sem jargão; nunca diz que está resolvido sem causa confirmada.
 *   B. Encaminhamento N2 — técnico, com evidências (E1, E2…), origem de cada relação e hipóteses separadas dos fatos.
 *   C. Analista — resumo interno: o que foi achado, o que falta, causas possíveis, próxima ação e confiança.
 *
 * Nada é enviado nem gravado no chamado: o texto vai para a tela, para o analista copiar e editar.
 * Tudo sai pela redação de dados sensíveis.
 */
import { doTipo, linhaDoTempo } from "./evidencias";
import { TITULO_HIPOTESE } from "./diagnostico";
import type { Correspondencia, Diagnostico, Etapa, Evidencia, Registro, Relacao, Respostas } from "./modelo";
import { NIVEIS } from "./correlacao";
import { situacaoIssue, SITUACOES_ISSUE } from "./normalizador";
import { redigido } from "./sensivel";

export interface EntradaRespostas {
  chamado: Registro | null;
  issues: Registro[];
  evidencias: Evidencia[];
  relacoes: Relacao[];
  correspondencias: Correspondencia[];
  diagnostico: Diagnostico;
  etapas: Etapa[];
  procedimentos: string[];
  /** número/chave informado pelo analista, usado quando a coleta do chamado falhou */
  identificador?: string;
}

const corta = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const pct = (n: number) => `${Math.round(n * 100)}%`;
const ORIGENS: Record<Relacao["origem"], string> = {
  link_explicito: "link explícito", id_encontrado: "ID citado no chamado", referencia_comentario: "referência em comentário", sugerida: "SUGERIDA pelo sistema (não confirmada)",
};

/** Explicação simples para o cliente e a orientação que o N1 pode dar (sem prometer solução). */
const PARA_CLIENTE: Record<string, { entendimento: string; orientacao: string }> = {
  requisicao_invalida: { entendimento: "o envio foi recusado por alguma informação que não passou na validação", orientacao: "Pedimos que confira no seu sistema se os dados do pedido/produto informado estão completos e corretos" },
  autenticacao: { entendimento: "a conexão com o canal perdeu a autorização", orientacao: "Recomendamos verificar a conexão do canal no painel e, se necessário, autorizar novamente o acesso" },
  recurso_inexistente: { entendimento: "o registro consultado não foi localizado no destino", orientacao: "Pedimos que confirme o número do pedido/produto e se ele pertence a esta conta" },
  conflito_estado: { entendimento: "o registro pode já existir no destino ou estar em uma situação que impede a ação", orientacao: "Pedimos que não reenvie o mesmo registro até concluirmos a verificação" },
  limite_requisicoes: { entendimento: "o canal limitou temporariamente a quantidade de requisições", orientacao: "Em geral a situação se normaliza sozinha; vamos acompanhar as próximas tentativas" },
  indisponibilidade: { entendimento: "houve indício de instabilidade na comunicação com o serviço", orientacao: "Vamos acompanhar a normalização e verificar se as próximas tentativas foram processadas" },
  ambiente: { entendimento: "o comportamento pode estar ligado ao ambiente de testes", orientacao: "Pedimos que confirme se o problema acontece também no ambiente de produção" },
};

function verificacoesFeitas(e: EntradaRespostas): string[] {
  const feitas: string[] = [];
  const ok = (id: string) => e.etapas.some((x) => x.id === id && (x.estado === "concluida" || x.estado === "parcial"));
  if (ok("coletar")) feitas.push("análise das informações e do histórico do chamado");
  if (ok("evidencias") && e.evidencias.length) feitas.push("leitura das mensagens e registros técnicos informados");
  if (ok("relacionados") && e.relacoes.some((r) => r.confirmada)) feitas.push("consulta aos registros técnicos relacionados ao caso");
  if (ok("historico") && e.correspondencias.length) feitas.push("comparação com atendimentos anteriores semelhantes");
  return feitas;
}

/** A. Resposta para o cliente. */
export function respostaCliente(e: EntradaRespostas): string {
  const d = e.diagnostico;
  const top = d.hipoteses[0];
  const simples = top ? PARA_CLIENTE[top.id] : undefined;
  const linhas: string[] = ["Olá,", ""];
  const assunto = e.chamado?.titulo?.trim();
  linhas.push(`Sobre o seu chamado${e.chamado?.chave ? ` ${e.chamado.chave}` : ""}${assunto ? ` (${corta(assunto, 100)})` : ""}: entendemos que ${assunto ? "você relatou esse problema e" : "você"} precisa de ajuda para normalizar a situação.`);
  const feitas = verificacoesFeitas(e);
  if (feitas.length) linhas.push("", `Verificações realizadas: ${feitas.join("; ")}.`);
  linhas.push("");
  if (d.situacao === "confirmada") linhas.push(`Resultado: identificamos a causa — ${d.causaConfirmada}.`);
  else if (simples && top && top.confianca >= 0.55 && !d.conflitos.length) linhas.push(`Resultado até aqui: há indício de que ${simples.entendimento}. Essa possibilidade ainda está sendo confirmada.`);
  else linhas.push("Resultado até aqui: com as informações disponíveis, ainda não foi possível identificar a causa.");
  if (simples && top && top.confianca >= 0.55 && d.situacao !== "confirmada" && !d.conflitos.length) linhas.push("", `Orientação: ${simples.orientacao}.`);
  const pedir: string[] = [];
  for (const p of d.pendencias) {
    if (/pedido, SKU|exemplo/.test(p)) pedir.push("o número de um pedido ou SKU afetado");
    if (/hor[aá]rio/.test(p)) pedir.push("a data e o horário aproximado em que o problema ocorreu");
    if (/mensagem de erro/.test(p)) pedir.push("a mensagem de erro exibida (pode ser um print da tela)");
  }
  linhas.push("", "Próximos passos:");
  if (pedir.length) linhas.push(`- Para avançarmos, pedimos que nos envie: ${[...new Set(pedir)].join("; ")}.`);
  if (d.encaminharN2.recomendado && d.situacao !== "confirmada") linhas.push("- Vamos levar o caso à equipe técnica para aprofundar a análise e retornaremos com a atualização.");
  else if (!pedir.length) linhas.push("- Seguimos acompanhando e retornaremos assim que concluirmos a verificação.");
  linhas.push("", "Ficamos à disposição.", "Atenciosamente,");
  return redigido(linhas.join("\n"));
}

const ev = (lista: Evidencia[]) => lista.map((x) => `- [${x.id}] ${x.valor} — ${x.fonte}${x.registro ? ` ${x.registro}` : ""} · ${x.campo}${x.ocorrencias > 1 ? ` (${x.ocorrencias}x)` : ""}`);

/** B. Encaminhamento técnico para o N2. */
export function encaminhamentoN2(e: EntradaRespostas): string {
  const d = e.diagnostico, c = e.chamado, E = e.evidencias;
  const s: string[] = [];
  s.push(`ENCAMINHAMENTO N2 — Chamado ${c?.chave || e.identificador || "(sem número)"}`);
  s.push("", "## Identificação");
  s.push(`- Chamado: ${c?.chave || (e.identificador ? `${e.identificador} (informado; não coletado)` : "—")}${c?.url ? ` (${c.url})` : ""}`);
  s.push(`- Status/prioridade no Salesforce: ${c?.status || "não informado"} / ${c?.prioridade || "não informada"}`);
  for (const k of ["Conta", "Unidade de Negócio"]) if (c?.campos[k]) s.push(`- ${k}: ${c.campos[k]}`);
  s.push("", "## Contexto");
  s.push(c ? `${c.titulo || "(sem assunto)"}\n${corta(c.descricao || "(sem descrição)", 800)}` : "Chamado não coletado (ver pendências).");
  s.push("", "## Problema", d.problema);
  const erros = doTipo(E, "http_error", "codigo_aplicacao", "excecao", "mensagem_erro", "timeout", "autenticacao", "validacao", "campo_ausente");
  s.push("", "## Evidências (fatos lidos das fontes)");
  s.push(...(E.length ? ev(E.filter((x) => !["horario", "url", "sistema"].includes(x.tipo)).slice(0, 25)) : ["- Nenhuma evidência técnica encontrada nos registros."]));
  s.push("", "## Códigos de erro");
  s.push(...(erros.length ? ev(erros.slice(0, 12)) : ["- Nenhum código ou mensagem de erro registrado."]));
  const logs = doTipo(E, "log", "payload", "stack_frame");
  s.push("", "## Logs, payloads e stack trace relevantes");
  s.push(...(logs.length ? logs.slice(0, 10).map((x) => `- [${x.id}] ${x.valor}\n  trecho: ${corta(x.trecho, 240)}`) : ["- Nenhum log ou payload anexado ao chamado."]));
  const linha = linhaDoTempo(E);
  s.push("", "## Comportamento identificado");
  s.push(linha.length ? linha.slice(0, 10).map((l) => `- ${l.quando}: ${l.oQue} [${l.evidencia}]`).join("\n") : "- Sem horários suficientes para montar a sequência dos eventos.");
  s.push("", "## Testes e procedimentos já realizados");
  s.push(...(e.procedimentos.length ? e.procedimentos.slice(0, 8).map((p) => `- ${p}`) : ["- Nenhum procedimento relatado no chamado."]));
  s.push("", "## Issues relacionadas");
  s.push(...(e.relacoes.length ? e.relacoes.map((r) => {
    const i = e.issues.find((x) => x.chave === r.para);
    const sit = i ? ` · ${SITUACOES_ISSUE[situacaoIssue(i)]}` : "";
    return `- ${r.para}${r.titulo ? ` — ${corta(r.titulo, 90)}` : ""}${r.status ? ` [${r.status}${sit}]` : ""} · origem: ${ORIGENS[r.origem]}`;
  }) : ["- Nenhuma issue relacionada encontrada."]));
  if (e.correspondencias.length) {
    s.push("", "## Investigações anteriores parecidas (semelhança não prova causa comum)");
    s.push(...e.correspondencias.slice(0, 5).map((x) => `- Chamado ${x.chamado || x.id} (${x.data.slice(0, 10)}): ${NIVEIS[x.nivel]} — ${x.motivos.join(", ")}${x.solucao ? ` · solução aplicada: ${corta(x.solucao, 120)}` : ""}${x.decisao !== "pendente" ? ` · analista: ${x.decisao}` : ""}`));
  }
  s.push("", "## Hipóteses (NÃO confirmadas)");
  s.push(...(d.hipoteses.length ? d.hipoteses.slice(0, 5).map((h, i) => `${i + 1}. ${h.texto} (confiança ${pct(h.confianca)}; evidências: ${h.evidencias.join(", ") || "registros relacionados"}; regras: ${h.regras.join(", ")})${h.contra.length ? `\n   Contra: ${h.contra.join(" ")}` : ""}\n   Verificar: ${h.verificar.join(" ")}`) : ["Nenhuma hipótese técnica com as evidências disponíveis."]));
  if (d.conflitos.length) s.push("", "## Dados conflitantes", ...d.conflitos.map((x) => `- ${x}`));
  s.push("", "## Pendências", ...(d.pendencias.length ? d.pendencias.map((p) => `- ${p}`) : ["- Nenhuma."]));
  s.push("", "## Solicitação técnica");
  const top = d.hipoteses[0];
  const frames = doTipo(E, "stack_frame").slice(0, 2).map((x) => x.valor);
  s.push(top ? `Solicitamos análise para confirmar ou descartar a hipótese principal ("${TITULO_HIPOTESE(top.id)}")${frames.length ? `, a partir de ${frames.join(" e ")}` : ""}${linha.length ? `, nos registros entre ${linha[0].quando} e ${linha[linha.length - 1].quando}` : ""}.`
    : "Solicitamos apoio para identificar a origem do comportamento relatado; não há evidência técnica suficiente no N1.");
  return redigido(s.join("\n"));
}

/** C. Resposta interna para o analista. */
export function respostaAnalista(e: EntradaRespostas): string {
  const d = e.diagnostico;
  const SIT: Record<Diagnostico["situacao"], string> = { sem_dados: "sem dados suficientes", hipoteses: "hipóteses em aberto", provavel: "causa provável (não confirmada)", confirmada: "causa confirmada pelo analista" };
  const s: string[] = [];
  s.push(`Resumo: ${d.problema}. Situação: ${SIT[d.situacao]}. Confiança: ${pct(d.confianca)}.`);
  const erros = doTipo(e.evidencias, "http_error", "excecao", "codigo_aplicacao", "mensagem_erro", "timeout", "autenticacao", "validacao", "campo_ausente");
  s.push("", "Identificado:");
  s.push(...(erros.length ? erros.slice(0, 8).map((x) => `- [${x.id}] ${x.valor} (${x.fonte} · ${x.campo})`) : ["- Nenhum erro técnico nos registros."]));
  const confirmadas = e.relacoes.filter((r) => r.confirmada), sugeridas = e.relacoes.filter((r) => !r.confirmada);
  if (confirmadas.length) s.push(`- Issues relacionadas: ${confirmadas.map((r) => `${r.para} (${ORIGENS[r.origem]})`).join(", ")}`);
  if (sugeridas.length) s.push(`- Sugeridas (confirmar): ${sugeridas.map((r) => r.para).join(", ")}`);
  if (e.correspondencias.length) s.push(`- Casos anteriores: ${e.correspondencias.slice(0, 3).map((x) => `${x.chamado || x.id} (${x.nivel})`).join(", ")} — confirme ou descarte a associação.`);
  s.push("", "Possíveis causas:");
  s.push(...(d.hipoteses.length ? d.hipoteses.slice(0, 4).map((h) => `- ${h.texto} — ${pct(h.confianca)} [${h.evidencias.join(", ") || "contexto"}]`) : ["- Nenhuma hipótese com as evidências atuais."]));
  s.push("", "Falta verificar:", ...(d.pendencias.length ? d.pendencias.map((p) => `- ${p}`) : ["- Nada pendente na coleta."]));
  if (d.conflitos.length) s.push("", "Conflitos:", ...d.conflitos.map((c) => `- ${c}`));
  s.push("", `Próxima ação recomendada: ${d.proximaAcao}`);
  s.push(`Encaminhar ao N2: ${d.encaminharN2.recomendado ? "sim" : "não por enquanto"} — ${d.encaminharN2.motivos.join(" ")}`);
  s.push("", `Justificativa: ${d.justificativa}`);
  return redigido(s.join("\n"));
}

export function gerarRespostas(e: EntradaRespostas): Respostas {
  return { cliente: respostaCliente(e), n2: encaminhamentoN2(e), analista: respostaAnalista(e) };
}
