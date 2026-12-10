/**
 * Regras determinísticas de diagnóstico. Cada regra tem id, nome, descrição, condições, dados necessários e,
 * quando dispara, devolve um resultado com as evidências que a sustentam, a confiança e as próximas verificações.
 *
 * Toda saída é HIPÓTESE inicial, nunca diagnóstico definitivo. A confiança vem da força da evidência
 * (ex.: código HTTP lido de um payload vale mais que um "erro 500" citado pelo cliente) e nunca passa de 0,85.
 * As regras não dependem de IA e rodam igual em qualquer máquina (testes em motor.test.ts).
 */
import { doTipo } from "./evidencias";
import type { Cobertura, Componente, Correspondencia, Evidencia, Registro, Relacao } from "./modelo";

export interface ContextoRegras {
  evidencias: Evidencia[];
  chamado: Registro | null;
  issues: Registro[];
  relacoes: Relacao[];
  correspondencias: Correspondencia[];
  coberturas: Cobertura[];
}

export interface ResultadoRegra {
  regra: string;
  nome: string;
  /** a hipótese, em linguagem técnica e no condicional */
  resultado: string;
  /** chave para juntar regras que apontam para a mesma hipótese */
  hipotese: string;
  evidencias: string[];
  confianca: number;
  proximas: string[];
  componente: Componente;
  contra: string[];
  /** regra que aponta conflito entre registros (não é hipótese de causa) */
  conflito?: boolean;
}

export interface Regra {
  id: string;
  nome: string;
  descricao: string;
  condicoes: string;
  dados: string[];
  avaliar: (c: ContextoRegras) => ResultadoRegra | null;
}

const ids = (ev: Evidencia[]) => ev.map((e) => e.id);
const maior = (ev: Evidencia[]) => ev.reduce((m, e) => Math.max(m, e.confianca), 0);
const codigo = (e: Evidencia) => Number(e.extra?.codigo ?? e.valor.replace(/\D/g, ""));
const http = (c: ContextoRegras, teste: (n: number) => boolean) => doTipo(c.evidencias, "http_error").filter((e) => teste(codigo(e)));
/** Payload/log (nível 2) pesa mais que citação no texto. Hipótese nunca passa de 0,85. */
const conf = (base: number, ev: Evidencia[]) => Math.min(0.85, Math.round((base * (0.6 + 0.4 * maior(ev)) + (ev.some((e) => e.nivel === 2) ? 0.08 : 0)) * 100) / 100);

function regraHttp(id: string, nome: string, faixa: (n: number) => boolean, hipotese: string, resultado: string, componente: Componente, base: number, proximas: string[]): Regra {
  return {
    id, nome, descricao: `Interpretação padrão (RFC 9110/6585) do status ${nome}. Hipótese inicial, não diagnóstico.`,
    condicoes: `Evidência http_error com status ${nome}.`, dados: ["código HTTP (chamado, comentário, log ou payload)"],
    avaliar: (c) => {
      const ev = http(c, faixa);
      if (!ev.length) return null;
      const contra: string[] = [];
      const outros = doTipo(c.evidencias, "http_error").filter((e) => !faixa(codigo(e)));
      if (outros.length) contra.push(`Também aparecem outros códigos (${outros.map((e) => e.valor).join(", ")}): confirmar qual corresponde à falha relatada.`);
      return { regra: id, nome, resultado, hipotese, evidencias: ids(ev), confianca: conf(base, ev), proximas, componente, contra };
    },
  };
}

export const REGRAS: Regra[] = [
  regraHttp("HTTP-400", "HTTP 400/422", (n) => n === 400 || n === 422, "requisicao_invalida",
    "Possível problema na requisição ou na validação dos dados enviados.", "validacao", 0.7,
    ["Ler a mensagem de retorno e identificar o campo citado.", "Comparar o payload enviado com um que funcionou (Ferramentas > Erros e payloads)."]),
  regraHttp("HTTP-401-403", "HTTP 401/403", (n) => n === 401 || n === 403, "autenticacao",
    "Possível problema de autenticação ou autorização (token ausente, expirado, revogado ou sem permissão).", "autenticacao", 0.72,
    ["Testar o token do seller no canal (Consultas de API).", "Conferir a data da última autorização e as permissões do aplicativo no canal."]),
  regraHttp("HTTP-404", "HTTP 404", (n) => n === 404, "recurso_inexistente",
    "Possível recurso inexistente (ID que não existe na conta) ou rota incorreta.", "api", 0.65,
    ["Confirmar se o ID (pedido, SKU, anúncio) existe no canal, nesta conta.", "Conferir se o endereço/rota chamado está correto."]),
  regraHttp("HTTP-409", "HTTP 409", (n) => n === 409, "conflito_estado",
    "Possível conflito de estado ou duplicidade do recurso.", "dados", 0.65,
    ["Consultar o estado atual do recurso antes de repetir a ação.", "Verificar se o registro já existe (duplicidade)."]),
  regraHttp("HTTP-429", "HTTP 429", (n) => n === 429, "limite_requisicoes",
    "Possível limitação de requisições (rate limit) na API chamada.", "api", 0.75,
    ["Ver no log se houve rajada de chamadas no horário.", "Conferir se as tentativas seguintes passaram."]),
  regraHttp("HTTP-500", "HTTP 500", (n) => n === 500, "falha_interna",
    "Possível falha interna no serviço que respondeu.", "processamento", 0.6,
    ["Identificar qual serviço respondeu o 500 (Plugg.to ou canal).", "Repetir a operação para ver se o erro persiste.", "Procurar o horário no log (Busca no Elastic)."]),
  regraHttp("HTTP-502-504", "HTTP 502/503/504", (n) => n >= 502 && n <= 504, "indisponibilidade",
    "Possível problema de comunicação ou indisponibilidade do serviço/intermediário.", "infraestrutura", 0.65,
    ["Conferir o Status da Plugg.to e do canal no horário do ocorrido.", "Repetir a operação para ver se era momentâneo."]),
  {
    id: "TIMEOUT", nome: "Tempo de resposta esgotado", descricao: "Mensagens de timeout/conexão recusada indicam falha de comunicação ou lentidão.",
    condicoes: "Evidência do tipo timeout (timeout, ETIMEDOUT, ECONNRESET...).", dados: ["mensagem de erro ou log"],
    avaliar: (c) => {
      const ev = doTipo(c.evidencias, "timeout");
      return ev.length ? {
        regra: "TIMEOUT", nome: "Tempo de resposta esgotado", hipotese: "indisponibilidade", resultado: "Possível lentidão ou falha de comunicação com o serviço chamado (tempo esgotado).",
        evidencias: ids(ev), confianca: conf(0.7, ev), componente: "infraestrutura", contra: [],
        proximas: ["Verificar se o erro é recorrente ou pontual (outros pedidos no mesmo horário).", "Conferir o Status da Plugg.to e do canal no horário."],
      } : null;
    },
  },
  {
    id: "AUTH-TEXTO", nome: "Mensagem de autenticação", descricao: "Mensagens como 'token expirado' ou 'não autorizado' sem código HTTP.",
    condicoes: "Evidência de autenticação e nenhuma evidência HTTP 401/403.", dados: ["mensagem de erro"],
    avaliar: (c) => {
      const ev = doTipo(c.evidencias, "autenticacao");
      if (!ev.length || http(c, (n) => n === 401 || n === 403).length) return null;
      return { regra: "AUTH-TEXTO", nome: "Mensagem de autenticação", hipotese: "autenticacao", resultado: "Possível problema de autenticação ou autorização (token/permissão).",
        evidencias: ids(ev), confianca: conf(0.65, ev), componente: "autenticacao", contra: [], proximas: ["Testar o token do seller no canal (Consultas de API)."] };
    },
  },
  {
    id: "CAMPO-REQ-RESP", nome: "Campo citado na resposta e vazio/ausente na requisição", descricao: "Comparação de payloads (nível 2).",
    condicoes: "Requisição e resposta no mesmo registro; a resposta cita um campo sem valor na requisição.", dados: ["payload enviado", "payload de resposta"],
    avaliar: (c) => {
      const ev = doTipo(c.evidencias, "campo_ausente").filter((e) => e.extra?.comparacao === 1);
      if (!ev.length) return null;
      const campos = [...new Set(ev.map((e) => String(e.extra?.campo)))];
      return { regra: "CAMPO-REQ-RESP", nome: "Campo citado na resposta e vazio/ausente na requisição", hipotese: "requisicao_invalida",
        resultado: `A resposta cita ${campos.join(", ")}, que está vazio ou ausente na requisição: possível falha de validação por esse dado.`,
        evidencias: ids(ev), confianca: conf(0.8, ev), componente: "validacao", contra: [],
        proximas: [`Confirmar na origem (ERP/painel) se ${campos.join(", ")} está preenchido.`, "Reenviar após corrigir o dado e conferir o novo retorno."] };
    },
  },
  {
    id: "VALIDACAO-TEXTO", nome: "Mensagem de validação", descricao: "Mensagens de campo obrigatório, formato ou valor inválido.",
    condicoes: "Evidência de validação (texto ou campo citado pela API).", dados: ["mensagem de erro"],
    avaliar: (c) => {
      const ev = doTipo(c.evidencias, "validacao");
      return ev.length ? { regra: "VALIDACAO-TEXTO", nome: "Mensagem de validação", hipotese: "requisicao_invalida",
        resultado: "Possível dado inválido ou faltando no cadastro/pedido enviado.", evidencias: ids(ev), confianca: conf(0.6, ev), componente: "validacao", contra: [],
        proximas: ["Identificar o campo citado na mensagem e conferir o valor no cadastro de origem."] } : null;
    },
  },
  {
    id: "EXCECAO-STACK", nome: "Exceção com stack trace", descricao: "Exceção nomeada e pilha de chamadas indicam erro no código do serviço.",
    condicoes: "Evidência de exceção; mais forte se houver stack_frame.", dados: ["exceção", "stack trace"],
    avaliar: (c) => {
      const ex = doTipo(c.evidencias, "excecao");
      if (!ex.length) return null;
      const frames = [...doTipo(c.evidencias, "stack_frame")].sort((a, b) => Number(a.extra?.ordem ?? 0) - Number(b.extra?.ordem ?? 0));
      const nulo = ex.some((e) => /NullPointer|NullReference|undefined is not|Cannot read propert|NoneType/i.test(e.valor));
      const topo = frames[0];
      return { regra: "EXCECAO-STACK", nome: "Exceção com stack trace", hipotese: nulo ? "dado_nulo" : "falha_interna",
        resultado: nulo ? `Possível dado ausente não tratado no código${topo ? ` (${topo.valor})` : ""}.` : `Possível falha no processamento${topo ? ` em ${topo.valor}` : ""}.`,
        evidencias: ids([...ex, ...frames.slice(0, 3)]), confianca: conf(frames.length ? 0.75 : 0.6, ex), componente: "codigo", contra: [],
        proximas: [topo ? `Analisar ${topo.valor} (nível 3: código-fonte, se houver fonte autorizada).` : "Pedir o stack trace completo.", "Identificar qual dado de entrada chegou ao ponto da falha."] };
    },
  },
  {
    id: "DUPLICIDADE", nome: "Duplicidade", descricao: "Mensagens de registro já existente/duplicado.",
    condicoes: "Evidência com 'duplicado', 'já existe' ou 'already exists'.", dados: ["mensagem de erro ou descrição"],
    avaliar: (c) => {
      const ev = c.evidencias.filter((e) => /duplicad|j[aá] existe|already exists|duplicate/i.test(`${e.valor} ${e.trecho}`));
      return ev.length ? { regra: "DUPLICIDADE", nome: "Duplicidade", hipotese: "conflito_estado", resultado: "Possível registro duplicado (pedido/produto já existente no destino).",
        evidencias: ids(ev), confianca: conf(0.6, ev), componente: "dados", contra: [], proximas: ["Procurar o mesmo ID no destino antes de reenviar."] } : null;
    },
  },
  {
    id: "INTEGRACAO-SEM-EVIDENCIA", nome: "Falha de integração sem evidência técnica", descricao: "O relato fala em falha, mas não há código, exceção, log nem payload.",
    condicoes: "Evidência de falha de integração/processamento e nenhuma de http, exceção, log, payload, timeout, autenticação ou validação.", dados: ["descrição"],
    avaliar: (c) => {
      const falha = doTipo(c.evidencias, "falha_integracao", "falha_processamento");
      if (!falha.length || doTipo(c.evidencias, "http_error", "excecao", "log", "payload", "timeout", "autenticacao", "validacao").length) return null;
      return { regra: "INTEGRACAO-SEM-EVIDENCIA", nome: "Falha de integração sem evidência técnica", hipotese: "sem_evidencia_tecnica",
        resultado: "O relato indica falha de integração, mas ainda não há evidência técnica para apontar a origem.", evidencias: ids(falha), confianca: 0.3, componente: "integracao", contra: [],
        proximas: ["Pegar um pedido/SKU de exemplo e consultar o retorno da API (Consultas de API).", "Buscar o ID no log (Busca no Elastic)."] };
    },
  },
  {
    id: "JIRA-ABERTO", nome: "Issue relacionada em aberto", descricao: "Há issue do Jira ligada ao chamado (link, ID ou comentário) que ainda não foi concluída.",
    condicoes: "Relação confirmada com issue cuja categoria de status não é 'concluído'.", dados: ["issues relacionadas"],
    avaliar: (c) => {
      const abertas = c.relacoes.filter((r) => r.confirmada && r.fonte === "jira" && r.categoriaStatus !== "concluido");
      if (!abertas.length) return null;
      const ev = doTipo(c.evidencias, "jira_key").filter((e) => abertas.some((a) => a.para === e.valor));
      return { regra: "JIRA-ABERTO", nome: "Issue relacionada em aberto", hipotese: "bug_conhecido",
        resultado: `Possível relação com problema já registrado e ainda em tratamento (${abertas.map((a) => `${a.para}${a.status ? ` — ${a.status}` : ""}`).join("; ")}).`,
        evidencias: ids(ev), confianca: 0.7, componente: "codigo", contra: [],
        proximas: abertas.map((a) => `Ler os comentários de ${a.para} e confirmar se descrevem o mesmo comportamento deste chamado.`) };
    },
  },
  {
    id: "JIRA-RESOLVIDO", nome: "Issue relacionada já resolvida", descricao: "A issue ligada ao chamado está concluída: pode ser correção ainda não publicada ou reincidência.",
    condicoes: "Relação confirmada com issue concluída.", dados: ["issues relacionadas", "versões de correção"],
    avaliar: (c) => {
      const feitas = c.relacoes.filter((r) => r.confirmada && r.fonte === "jira" && r.categoriaStatus === "concluido");
      if (!feitas.length) return null;
      const versoes = c.issues.filter((i) => feitas.some((f) => f.para === i.chave)).flatMap((i) => i.versoes);
      const ev = doTipo(c.evidencias, "jira_key").filter((e) => feitas.some((a) => a.para === e.valor));
      return { regra: "JIRA-RESOLVIDO", nome: "Issue relacionada já resolvida", hipotese: "reincidencia",
        resultado: `Issue relacionada concluída (${feitas.map((f) => f.para).join(", ")}): possível correção ainda não publicada para o seller ou reincidência.`,
        evidencias: ids(ev), confianca: 0.5, componente: "codigo", contra: [],
        proximas: [versoes.length ? `Confirmar se a versão ${versoes.join(", ")} já está em produção.` : "Confirmar em qual versão a correção foi publicada.", "Verificar se o erro do chamado é posterior à correção."] };
    },
  },
  {
    id: "RECORRENCIA", nome: "Problema já investigado antes", descricao: "Investigação anterior com correspondência exata ou forte nas evidências técnicas.",
    condicoes: "Correspondência 'exata' ou 'forte' não descartada pelo analista.", dados: ["histórico de investigações"],
    avaliar: (c) => {
      const fortes = c.correspondencias.filter((x) => (x.nivel === "exata" || x.nivel === "forte") && x.decisao !== "descartada");
      if (!fortes.length) return null;
      const comSolucao = fortes.filter((x) => x.solucao.trim());
      return { regra: "RECORRENCIA", nome: "Problema já investigado antes", hipotese: "recorrencia",
        resultado: `Comportamento semelhante já investigado (${fortes.map((f) => `chamado ${f.chamado || f.id}, correspondência ${f.nivel}`).join("; ")}). Semelhança não prova causa comum.`,
        evidencias: [], confianca: fortes.some((f) => f.decisao === "confirmada") ? 0.75 : 0.55, componente: "", contra: [],
        proximas: comSolucao.length ? [`Validar se a solução anterior se aplica: "${comSolucao[0].solucao.slice(0, 160)}".`] : ["Ler o diagnóstico anterior e comparar as evidências."] };
    },
  },
  {
    id: "AMBIENTE-TESTE", nome: "Ambiente de teste", descricao: "Chamado cita sandbox/homologação.",
    condicoes: "Evidência de ambiente diferente de produção.", dados: ["ambiente citado"],
    avaliar: (c) => {
      const ev = doTipo(c.evidencias, "ambiente").filter((e) => !/prod/.test(e.valor));
      return ev.length ? { regra: "AMBIENTE-TESTE", nome: "Ambiente de teste", hipotese: "ambiente", resultado: "O problema pode estar restrito a um ambiente de teste (sandbox/homologação).",
        evidencias: ids(ev), confianca: 0.45, componente: "infraestrutura", contra: [], proximas: ["Confirmar com o cliente em qual ambiente o erro acontece."] } : null;
    },
  },
  {
    id: "CONFLITO", nome: "Dados conflitantes entre registros", descricao: "Salesforce, Jira e o próprio histórico indicam situações diferentes.",
    condicoes: "Chamado concluído com issue aberta; chamado concluído com texto dizendo que continua; códigos HTTP diferentes entre fontes.", dados: ["status do chamado", "status das issues", "histórico"],
    avaliar: (c) => {
      if (!c.chamado) return null;
      const motivos: string[] = [];
      const abertas = c.relacoes.filter((r) => r.confirmada && r.categoriaStatus && r.categoriaStatus !== "concluido");
      if (c.chamado.categoriaStatus === "concluido" && abertas.length) motivos.push(`Chamado "${c.chamado.status}", mas ${abertas.map((a) => `${a.para} está "${a.status}"`).join(", ")}.`);
      const recente = (c.chamado.interacoes[0]?.texto ?? "").toLowerCase();
      if (c.chamado.categoriaStatus === "concluido" && /\b(continua|ainda (n[aã]o|est[aá])|persiste|voltou a|de novo)\b/.test(recente)) motivos.push(`Chamado "${c.chamado.status}", mas a interação mais recente diz que o problema continua.`);
      const porFonte = new Map<string, Set<string>>();
      for (const e of doTipo(c.evidencias, "http_error")) { const s = porFonte.get(e.fonte) ?? new Set<string>(); s.add(e.valor); porFonte.set(e.fonte, s); }
      if (porFonte.size > 1) {
        const [a, b] = [...porFonte.entries()];
        if (![...a[1]].some((x) => b[1].has(x))) motivos.push(`Códigos HTTP diferentes entre ${a[0]} (${[...a[1]].join(", ")}) e ${b[0]} (${[...b[1]].join(", ")}).`);
      }
      return motivos.length ? { regra: "CONFLITO", nome: "Dados conflitantes entre registros", hipotese: "conflito", resultado: motivos.join(" "), evidencias: [], confianca: 0.9,
        componente: "", contra: [], conflito: true, proximas: ["Esclarecer a divergência antes de concluir ou responder ao cliente."] } : null;
    },
  },
];

/** Roda todas as regras; uma regra com erro não derruba as outras (fica registrada como falha). */
export function executarRegras(c: ContextoRegras, regras: Regra[] = REGRAS): { resultados: ResultadoRegra[]; falhas: { regra: string; erro: string }[] } {
  const resultados: ResultadoRegra[] = [];
  const falhas: { regra: string; erro: string }[] = [];
  for (const r of regras) {
    try {
      const res = r.avaliar(c);
      if (res) resultados.push(res);
    } catch (e) {
      falhas.push({ regra: r.id, erro: (e as Error).message });
    }
  }
  return { resultados, falhas };
}

/** Catálogo legível das regras (para documentação e para a tela). */
export const catalogoRegras = (regras: Regra[] = REGRAS) => regras.map(({ id, nome, descricao, condicoes, dados }) => ({ id, nome, descricao, condicoes, dados }));
