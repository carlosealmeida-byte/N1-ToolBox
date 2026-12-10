/**
 * Motor de Investigação de Chamados — ponto de entrada.
 * Arquitetura e responsabilidades: docs/motor-investigacao.md (na raiz do repositório).
 */
export * from "./modelo";
export { redigir, redigido, redigirProfundo } from "./sensivel";
export { normalizarSalesforce, normalizarJira, textosDoRegistro, situacaoIssue, SITUACOES_ISSUE, categoriaDoStatus, camposRelevantes } from "./normalizador";
export type { CasoSalesforceBruto, JiraBruto, SituacaoIssue } from "./normalizador";
export { extrairEvidencias, linhaDoTempo, jsonsNoTexto, doTipo } from "./evidencias";
export { relacoesJira, correlacionarHistorico, assinatura, similaridade, NIVEIS } from "./correlacao";
export type { Assinatura, CasoAnterior, SugestaoJira } from "./correlacao";
export { REGRAS, executarRegras, catalogoRegras } from "./regras";
export type { Regra, ResultadoRegra, ContextoRegras } from "./regras";
export { diagnosticar, agruparHipoteses, TITULO_HIPOTESE } from "./diagnostico";
export { gerarRespostas, respostaCliente, encaminhamentoN2, respostaAnalista } from "./respostas";
export { analisarCodigo, alvosDeCodigo, fonteDeAnexos, observarTrecho } from "./codigo";
export type { FonteCodigo, TrechoCodigo } from "./codigo";
export { pacoteIA, instrucoesIA, validarRespostaIA, gerarComIA, POLITICA_PADRAO } from "./ia";
export type { PacoteIA, ProvedorIA, PoliticaIA, DestinoIA } from "./ia";
export { registrarInvestigacao, registrarConclusao, decidirCorrespondencia, casosAnteriores, buscarConhecimento } from "./conhecimento";
export type { EntradaConhecimento, VersaoAnalise, CampoBusca } from "./conhecimento";
export { investigar, identificarPlataforma, classificarErro, comLimite, ErroColeta, VERSAO_MOTOR } from "./orquestrador";
export type { Coletores, OpcoesInvestigacao } from "./orquestrador";
