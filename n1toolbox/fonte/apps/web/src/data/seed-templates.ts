import type { MessageTemplate } from "../../../../packages/core/templates";

/** Categorias iniciais do briefing (7.3). */
export const DEFAULT_CATEGORIES = [
  "Solicitação de evidências",
  "Pedido ou SKU de exemplo",
  "Orientações de procedimentos",
  "Atualizações de chamados",
  "Limitações de atendimento",
  "Encaminhamento para outras equipes",
  "Solicitação de prioridade",
  "Encerramento de atendimento",
  "Integrações e marketplaces",
];

const now = new Date().toISOString();
const t = (id: string, category: string, title: string, body: string): MessageTemplate => ({ id, category, title, body, active: true, updatedAt: now });

/** Textos-exemplo para começar. Devem ser revisados e ajustados ao padrão oficial do time. */
export const seedTemplates = (): MessageTemplate[] => [
  t("tpl-evid", DEFAULT_CATEGORIES[0], "Solicitar prints do erro",
    "Olá, {{nome_cliente}}! Tudo bem?\n\nPara avançarmos com a análise, você poderia nos enviar prints da tela onde o erro aparece, mostrando a mensagem completa e, se possível, a data e o horário da ocorrência?\n\nCom essas informações conseguimos investigar com mais precisão.\n\nFico no aguardo!"),
  t("tpl-sku", DEFAULT_CATEGORIES[1], "Solicitar pedido de exemplo",
    "Olá, {{nome_cliente}}!\n\nPara entendermos melhor o cenário, poderia nos informar o número de um pedido em que o problema aconteceu no {{marketplace}}? Se houver mais de um, pode enviar a lista completa.\n\nAssim conseguimos rastrear o comportamento desde a origem.\n\nObrigado!"),
  t("tpl-sku2", DEFAULT_CATEGORIES[1], "Solicitar SKU de exemplo",
    "Olá, {{nome_cliente}}!\n\nVocê poderia nos enviar o SKU de um produto afetado? Com ele conseguimos verificar o histórico de envio para o {{marketplace}} e identificar em que etapa a informação não foi atualizada.\n\nFico no aguardo."),
  t("tpl-update", DEFAULT_CATEGORIES[3], "Atualização: em análise",
    "Olá, {{nome_cliente}}!\n\nPassando para atualizar: seu chamado {{numero_chamado}} segue em análise com o nosso time. Assim que tivermos novidades, voltamos a falar com você por aqui.\n\nObrigado pela paciência!"),
  t("tpl-n2", DEFAULT_CATEGORIES[5], "Encaminhado ao time técnico",
    "Olá, {{nome_cliente}}!\n\nRealizamos as verificações iniciais e encaminhamos o seu caso para o time técnico, que fará uma investigação mais aprofundada. Você será atualizado por aqui assim que houver retorno.\n\nQualquer informação adicional que surgir, é só nos enviar neste mesmo chamado."),
  t("tpl-close", DEFAULT_CATEGORIES[7], "Encerramento com confirmação",
    "Olá, {{nome_cliente}}!\n\nConforme conversamos, {{resumo_solucao}}.\n\nVamos encerrar este chamado, mas se o comportamento voltar a acontecer, é só responder esta mensagem que retomamos o atendimento.\n\nObrigado pelo contato!"),
];
