/**
 * Motor de Investigação de Chamados — modelo de dados comum a todas as etapas.
 *
 * Fluxo: coletores (Salesforce, Jira, histórico, código) → adaptadores/normalizador → extrator de evidências →
 * correlação → regras de diagnóstico → diagnóstico consolidado → respostas → base de conhecimento.
 * O orquestrador (orquestrador.ts) liga as etapas; cada módulo é lógica pura e testável sem rede.
 *
 * Regras que valem para todo o motor:
 * - Fato é só o que foi lido de uma fonte, com a origem (fonte + campo). Hipótese nunca vira causa confirmada.
 * - Correspondência sugerida (por texto parecido) nunca é apresentada como relação confirmada.
 * - O que não pôde ser lido fica registrado como "não obtido", com o motivo.
 */

/** De onde veio a informação. */
export type Fonte = "salesforce" | "jira" | "historico" | "manual" | "anexo" | "codigo";

/** Um texto lido de uma fonte, com o campo de origem. É a unidade que o extrator de evidências percorre. */
export interface Texto {
  fonte: Fonte;
  /** id do registro na fonte (número do chamado, chave do Jira...) */
  registro: string;
  /** campo de origem: "descricao", "comentario[2]", "campo:Código do erro"... */
  campo: string;
  texto: string;
  autor?: string;
  data?: string;
}

/** Resultado da coleta de uma fonte: o que foi obtido e o que não pôde ser acessado. */
export interface Cobertura {
  fonte: Fonte;
  registro: string;
  obtidos: string[];
  ausentes: { campo: string; motivo: string }[];
  /** método usado (ex.: "pagina-classica", "lightning", "rest-api", "token") */
  metodo: string;
  /** a coleta trouxe menos do que o esperado (ex.: feed não carregou) */
  incompleta: boolean;
}

/** Comentário/interação de um registro. */
export interface Interacao { autor: string; data: string; texto: string; tipo: "comentario" | "email" | "historico" | "alteracao" }

/** Registro de qualquer plataforma no formato comum. */
export interface Registro {
  fonte: Fonte;
  id: string;
  /** identificador legível (número do chamado, chave PROJ-123) */
  chave: string;
  url: string;
  titulo: string;
  descricao: string;
  status: string;
  /** categoria do status, quando a plataforma informa (Jira: new / indeterminate / done) ou deduzida do nome */
  categoriaStatus: "aberto" | "andamento" | "validacao" | "concluido" | "";
  prioridade: string;
  responsavel: string;
  categoria: string;
  criadoEm: string;
  atualizadoEm: string;
  /** campos adicionais escolhidos por relevância (nome → valor) */
  campos: Record<string, string>;
  interacoes: Interacao[];
  /** Jira: labels e componentes */
  rotulos: string[];
  componentes: string[];
  /** links explícitos para outros registros (ex.: issues vinculadas) */
  links: { chave: string; tipo: string; url?: string; status?: string }[];
  /** Jira: versões de correção */
  versoes: string[];
  resolucao: string;
}

export type TipoEvidencia =
  | "http_error" | "codigo_aplicacao" | "excecao" | "timeout" | "autenticacao" | "validacao" | "falha_integracao" | "falha_processamento"
  | "endpoint" | "id_transacao" | "id_requisicao" | "pedido" | "sku" | "sistema" | "status_processamento"
  | "stack_frame" | "arquivo" | "horario" | "url" | "payload" | "log" | "ambiente" | "jira_key" | "mensagem_erro" | "campo_ausente";

/** Nível de análise: 1 = códigos/erros no texto, 2 = logs/payloads, 3 = código-fonte. */
export type Nivel = 1 | 2 | 3;

export type Componente = "integracao" | "autenticacao" | "api" | "processamento" | "validacao" | "infraestrutura" | "codigo" | "dados" | "";

export interface Evidencia {
  /** E1, E2... estável dentro de uma investigação: respostas e hipóteses citam por este id */
  id: string;
  tipo: TipoEvidencia;
  /** valor normalizado (ex.: "HTTP 500", "POST /api/orders") */
  valor: string;
  fonte: Fonte;
  registro: string;
  campo: string;
  /** trecho em volta, já sem dados sensíveis */
  trecho: string;
  componente: Componente;
  confianca: number;
  nivel: Nivel;
  /** quantas vezes o mesmo valor apareceu (em campos diferentes) */
  ocorrencias: number;
  /** campos extras do tipo (ex.: status HTTP numérico, classe/método/linha do stack frame) */
  extra?: Record<string, string | number>;
}

export type OrigemRelacao = "link_explicito" | "id_encontrado" | "referencia_comentario" | "sugerida";

/** Relação entre o chamado e outro registro (issue do Jira). */
export interface Relacao {
  de: string;
  para: string;
  fonte: Fonte;
  origem: OrigemRelacao;
  /** só link explícito, id citado ou referência em comentário são confirmadas; sugerida nunca é */
  confirmada: boolean;
  motivo: string;
  titulo?: string;
  status?: string;
  categoriaStatus?: Registro["categoriaStatus"];
  url?: string;
}

export type NivelCorrespondencia = "exata" | "forte" | "provavel" | "fraca";

/** Investigação anterior parecida (base de conhecimento do próprio N1 Toolbox). */
export interface Correspondencia {
  id: string;
  chamado: string;
  nivel: NivelCorrespondencia;
  pontuacao: number;
  /** o que bateu: ["HTTP 500 (exato)", "endpoint POST /orders (exato)", "texto 42%"] */
  motivos: string[];
  problema: string;
  diagnostico: string;
  solucao: string;
  resultado: string;
  data: string;
  jira: string[];
  /** decisão do analista: ninguém confirma sozinho */
  decisao: "pendente" | "confirmada" | "descartada";
}

export interface Hipotese {
  id: string;
  texto: string;
  /** ids das regras que levaram a ela */
  regras: string[];
  /** ids das evidências que a sustentam (E1, E2...) */
  evidencias: string[];
  confianca: number;
  verificar: string[];
  /** o que pesa contra */
  contra: string[];
}

export interface Diagnostico {
  problema: string;
  /** "confirmada" só quando o analista registrou a causa; o motor sozinho nunca confirma */
  situacao: "sem_dados" | "hipoteses" | "provavel" | "confirmada";
  hipoteses: Hipotese[];
  causaConfirmada: string;
  confianca: number;
  justificativa: string;
  proximaAcao: string;
  pendencias: string[];
  conflitos: string[];
  encaminharN2: { recomendado: boolean; motivos: string[] };
}

export type EstadoEtapa = "pendente" | "executando" | "concluida" | "parcial" | "falhou" | "aguardando_usuario" | "cancelada";

export interface Etapa {
  id: string;
  nome: string;
  estado: EstadoEtapa;
  detalhe: string;
  inicio?: string;
  fim?: string;
}

export interface Respostas {
  cliente: string;
  n2: string;
  analista: string;
}

/** Alvo para a análise de código (nível 3), derivado de stack traces e exceções. */
export interface AlvoCodigo { arquivo: string; classe: string; metodo: string; linha: number; evidencia: string; prioridade: number }

/** Observação estática sobre um trecho de código (o código nunca é executado). */
export interface ObservacaoCodigo { alvo: string; fonte: string; arquivo: string; linhas: string; observacao: string; tipo: "tratamento_excecao" | "validacao" | "chamada_externa" | "nulo" | "ponto_falha" | "info" }

export interface AnaliseCodigo {
  situacao: "nao_aplicavel" | "sem_fonte" | "nao_encontrado" | "analisado" | "falhou";
  detalhe: string;
  alvos: AlvoCodigo[];
  observacoes: ObservacaoCodigo[];
}

/** Resultado completo de uma execução do motor (o que a interface mostra e o que vai para a base). */
export interface InvestigacaoMotor {
  id: string;
  versaoMotor: string;
  identificador: string;
  chamado: string;
  iniciadaEm: string;
  concluidaEm: string;
  estado: "concluida" | "parcial" | "falhou" | "cancelada";
  etapas: Etapa[];
  coberturas: Cobertura[];
  registros: Registro[];
  evidencias: Evidencia[];
  relacoes: Relacao[];
  correspondencias: Correspondencia[];
  regras: { regra: string; nome: string; resultado: string; evidencias: string[]; confianca: number; conflito?: boolean }[];
  diagnostico: Diagnostico;
  respostas: Respostas;
  codigo: AnaliseCodigo;
  /** procedimentos já relatados no chamado (testes realizados) */
  procedimentos: string[];
  avisos: string[];
}
