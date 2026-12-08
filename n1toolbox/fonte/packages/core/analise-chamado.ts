/**
 * Motor de análise de chamados (sem IA, só regras locais). Recebe o que se sabe do chamado (capturado pela
 * extensão, consultado pelo número no Salesforce ou digitado pelo analista) e devolve:
 * tipo de ocorrência, resumo técnico, fatos observados, procedimentos já relatados, hipóteses a verificar,
 * informações ausentes, inconsistências e próximos passos.
 *
 * Regras de honestidade:
 * - Fato é só o que está escrito no chamado (com a origem: assunto, descrição ou histórico).
 * - Hipótese é sempre "a verificar", com o motivo e como verificar. Nunca aparece como causa confirmada.
 * - O que não dá para saber pelo texto vira "informação ausente", não é preenchido com suposição.
 *
 * Usa a mesma taxonomia de temas e canais do painel de Recorrências (recorrencias.ts), para o tipo do
 * chamado bater com o que aparece no Diagnóstico.
 */
import { CANAIS, OUTROS, TEMAS } from "./recorrencias";
import { identificadoresDoChamado } from "./resposta-seller";

const sem = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

export type OrigemEntrada = "extensao" | "consulta" | "manual";
export type TipoEvidenciaChamado = "print" | "log" | "api" | "link" | "outro";

export interface EvidenciaChamado { id: string; tipo: TipoEvidenciaChamado; descricao: string; link: string }

/** O chamado como o analista vê: tudo opcional menos assunto/descrição (que podem estar vazios). */
export interface EntradaChamado {
  numero: string; assunto: string; descricao: string; status: string; prioridade: string;
  /** conta/cliente como aparece no Salesforce */
  conta: string;
  /** ID do seller na Plugg.to, quando o analista sabe */
  seller: string;
  /** comentários, e-mails e histórico visível (um item por comentário) */
  historico: string[];
  evidencias: EvidenciaChamado[];
  origem: OrigemEntrada;
  url?: string;
}

export const ENTRADA_VAZIA: EntradaChamado = {
  numero: "", assunto: "", descricao: "", status: "", prioridade: "", conta: "", seller: "", historico: [], evidencias: [], origem: "manual",
};

export type Confianca = "alta" | "media" | "baixa";
export interface Trecho { texto: string; origem: string }
export interface Hipotese { texto: string; motivo: string; verificar: string }
export interface Ausente { campo: string; motivo: string; critico: boolean }
export interface Inconsistencia { texto: string; detalhe: string }

export interface Identificadores {
  pedidos: string[]; skus: string[]; codigosHttp: string[]; mensagensErro: string[]; datas: string[]; links: string[];
}

export interface Analise {
  /** há texto suficiente para analisar */
  suficiente: boolean;
  tipo: { id: string; nome: string; confianca: Confianca; sinais: string[] };
  canais: string[];
  identificadores: Identificadores;
  resumo: string;
  fatos: Trecho[];
  perguntas: Trecho[];
  procedimentos: Trecho[];
  hipoteses: Hipotese[];
  ausentes: Ausente[];
  inconsistencias: Inconsistencia[];
  proximosPassos: string[];
}

/* Frases -------------------------------------------------------------------- */

const SAUDACAO = /^(ol[aá]|oi|bom dia|boa tarde|boa noite|prezad[oa]s?|caro|cara|tudo bem)\b[\s,!.]*$/i;
const CORTESIA = /^(atenciosamente|att\.?|abra[cç]os?|obrigad[oa]|agrade[cç]o|grato|grata|fico no aguardo|aguardo (o )?retorno|cordialmente|qualquer d[uú]vida|fico [aà] disposi[cç][aã]o)/i;
const PROCEDIMENTO = /\b(verifiquei|verificamos|j[aá] (fiz|fizemos|tentei|tentamos|reenviei|reenviamos|refiz|atualizei|configurei|reconectei)|tentei|tentamos|reprocess\w*|reenvi\w*|reconect\w*|reautoriz\w*|refiz|refizemos|testei|testamos|limpei|limpamos|atualizei|atualizamos|reinstal\w*|desvincul\w*|revincul\w*|consultei|consultamos|conferi|conferimos|validei|validamos|orientei|orientamos|solicitei|solicitamos|foi feito|foram feitos|realizad[oa]s? (o|a|os|as)? ?(teste|procedimento)|cancelei|refaturei|reemiti|reemitimos|gerei|geramos)\b/i;
const SUPOSICAO = /\b(acho que|acredito que|talvez|parece que|parece ser|provavelmente|pode ser que|suspeito|imagino que|deve ser|creio que)\b/i;
const OBSERVACAO = /\b(erro|falha|n[aã]o (est[aá]|est[aã]o|foi|foram|aparece|aparecem|integra|integram|integrou|chega|chegam|chegou|sobe|sobem|subiu|atualiza|atualizam|atualizou|sincroniza|envia|enviou|consigo|conseguimos|gera|gerou|importa|importou)|aparece|aparecem|retorna|retornou|mostra|exibe|consta|ficou|ficam|travad\w*|parad\w*|pendente|rejeitad\w*|recusad\w*|duplicad\w*|divergen\w*|diferente|zerad\w*|desde|ontem|hoje|todos os|nenhum|continua|continuam|persiste|sem (integrar|atualizar|sincronizar|aparecer))\b/i;

function frases(texto: string): string[] {
  return texto
    .replace(/\r/g, "")
    .split(/\n+|(?<=[.!?])\s+(?=[A-ZÀ-Ú0-9"“])/)
    .map((f) => f.replace(/\s+/g, " ").trim())
    // cabeçalho de comentário ("Fulano · 04/12/2026 10:00") não é frase do chamado
    .filter((f) => f.length >= 3 && !SAUDACAO.test(f) && !CORTESIA.test(f) && !/^[^.]{0,60}·\s*\d{1,2}\/\d{1,2}\/\d{2,4}(?:\s+\d{1,2}:\d{2})?$/.test(f));
}

const corta = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/* Identificadores ----------------------------------------------------------- */

export function identificadoresTecnicos(texto: string): Identificadores {
  const base = identificadoresDoChamado(texto);
  const codigos = new Set<string>();
  for (const m of texto.matchAll(/\b(?:http|status(?: code)?|c[oó]digo|code|erro|error|retorn\w*)\s*[:#=]?\s*\(?([45]\d{2})\b/gi)) codigos.add(m[1]);
  const mensagens = new Set<string>();
  for (const m of texto.matchAll(/["“]([^"”\n]{6,180})["”]/g)) mensagens.add(m[1].trim());
  // "Mensagem: ...", "Erro: ..." até o fim da frase; se a mesma mensagem já veio entre aspas, não repete.
  for (const m of texto.matchAll(/\b(?:mensagem(?: de erro)?|erro|error|message)\s*[:=]\s*["“]?([^\n"”.!?]{6,180})/gi)) {
    const msg = m[1].trim();
    if (msg.length >= 6 && ![...mensagens].some((x) => msg.includes(x) || x.includes(msg))) mensagens.add(msg);
  }
  const datas = new Set<string>();
  for (const m of texto.matchAll(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?(?:\s+(?:[àa]s\s+)?\d{1,2}[:h]\d{2})?\b/g)) datas.add(m[0]);
  const links = [...new Set(texto.match(/https?:\/\/[^\s<>"')]+/g) ?? [])];
  // datas no formato dd/mm não são pedidos nem SKUs
  const pedidos = base.pedidos.filter((p) => !/^\d{1,2}\/\d{1,2}/.test(p));
  return { pedidos, skus: base.skus, codigosHttp: [...codigos], mensagensErro: [...mensagens].slice(0, 5), datas: [...datas], links };
}

/* Tipo de ocorrência -------------------------------------------------------- */

export function tipoDaOcorrencia(assunto: string, descricao: string): Analise["tipo"] {
  const a = sem(assunto);
  const d = sem(descricao).slice(0, 4000);
  let melhor: { id: string; nome: string; pa: number; pd: number; sinais: string[] } | null = null;
  let pontos = 0;
  for (const t of TEMAS) {
    const ma = a.match(t.re) ?? [];
    const md = d.match(t.re) ?? [];
    const p = ma.length * 10 + md.length;
    if (p > pontos) { pontos = p; melhor = { id: t.id, nome: t.nome, pa: ma.length, pd: md.length, sinais: [...new Set([...ma, ...md].map((s) => s.trim()))].slice(0, 5) }; }
  }
  if (!melhor) return { id: OUTROS.id, nome: OUTROS.nome, confianca: "baixa", sinais: [] };
  const confianca: Confianca = melhor.pa > 0 && melhor.pd > 0 ? "alta" : melhor.pa > 0 || melhor.pd >= 2 ? "media" : "baixa";
  return { id: melhor.id, nome: melhor.nome, confianca, sinais: melhor.sinais };
}

export function canaisCitados(texto: string): string[] {
  const t = sem(texto);
  return CANAIS.filter((c) => c.re.test(t)).map((c) => c.nome);
}

/* Hipóteses por tipo (sempre a verificar) ----------------------------------- */

const HIPOTESES: Record<string, Hipotese[]> = {
  "pedido-nao-integrado": [
    { texto: "O pedido pode não ter sido importado do canal (status no canal fora do que a integração busca).", motivo: "Chamado de pedido que não integrou.", verificar: "Consultar o pedido na API do canal (Consultas de API) e comparar o status com o esperado pela integração." },
    { texto: "A conexão do seller com o canal pode estar expirada ou sem permissão.", motivo: "Pedidos param de chegar quando o token do canal expira.", verificar: "Conferir a conexão do canal no painel do seller e a última importação bem-sucedida." },
    { texto: "Algum SKU do pedido pode não estar cadastrado ou vinculado na Plugg.to.", motivo: "Pedido com produto sem vínculo costuma ficar retido.", verificar: "Conferir se os SKUs do pedido existem e estão vinculados ao anúncio." },
  ],
  "nota-fiscal": [
    { texto: "A nota pode não ter sido enviada pelo ERP/faturador à Plugg.to.", motivo: "Chamado de nota fiscal.", verificar: "Conferir se o pedido tem chave de acesso/XML registrados na Plugg.to." },
    { texto: "O canal pode ter rejeitado a nota (XML, chave ou dados divergentes).", motivo: "Rejeições do canal aparecem como erro no envio da NF.", verificar: "Procurar o retorno do canal no log (Kibana) do envio da nota." },
  ],
  "status-pedido": [
    { texto: "A atualização de status pode não ter chegado do ERP/plataforma.", motivo: "Chamado de status de pedido.", verificar: "Comparar o status do pedido na Plugg.to, no ERP e no canal." },
    { texto: "O canal pode ter recusado a mudança de status (ex.: falta de NF ou rastreio).", motivo: "Mudanças de status exigem dados obrigatórios em alguns canais.", verificar: "Consultar o pedido na API do canal e o log da tentativa de atualização." },
  ],
  cancelamento: [
    { texto: "O cancelamento/devolução pode ter sido feito só de um lado (canal ou ERP).", motivo: "Chamado de cancelamento ou devolução.", verificar: "Comparar o status do pedido no canal, na Plugg.to e no ERP." },
  ],
  estoque: [
    { texto: "A atualização de estoque do ERP pode não ter sido sincronizada com o canal.", motivo: "Chamado de estoque.", verificar: "Comparar o estoque do SKU na Plugg.to e no canal (Consultas de API)." },
    { texto: "Pode haver regra de estoque (reserva, mínimo, estoque por depósito) alterando o valor enviado.", motivo: "Divergência de estoque sem erro de integração.", verificar: "Conferir as configurações de estoque do seller na Plugg.to." },
  ],
  preco: [
    { texto: "Promoção ou regra de preço do canal pode estar sobrepondo o preço enviado.", motivo: "Chamado de preço.", verificar: "Consultar o anúncio na API do canal e comparar com o preço na Plugg.to." },
    { texto: "Pode haver tabela de preço específica por canal configurada.", motivo: "Preço diferente entre canais.", verificar: "Conferir a configuração de preço do canal no painel do seller." },
  ],
  anuncio: [
    { texto: "O anúncio pode ter erro de validação no canal (categoria, atributos ou imagens).", motivo: "Chamado de anúncio/produto.", verificar: "Consultar o produto na API do canal e o retorno da última publicação." },
    { texto: "O produto pode não estar vinculado ao anúncio na Plugg.to.", motivo: "Produto sem vínculo não recebe atualizações.", verificar: "Conferir o vínculo do SKU com o anúncio do canal." },
  ],
  envio: [
    { texto: "A etiqueta pode ainda não ter sido liberada pelo canal.", motivo: "Chamado de envio/etiqueta.", verificar: "Consultar o envio do pedido na API do canal." },
    { texto: "O pedido pode estar sem nota fiscal, e alguns canais só liberam etiqueta com NF.", motivo: "Etiqueta depende da NF em vários canais.", verificar: "Conferir se o pedido tem NF registrada." },
  ],
  conexao: [
    { texto: "O token do canal pode ter expirado ou sido revogado.", motivo: "Chamado de conexão/autenticação.", verificar: "Testar a conexão do canal e conferir a data da última autorização." },
    { texto: "O aplicativo pode estar sem permissão no canal.", motivo: "Erros 401/403 costumam indicar permissão.", verificar: "Conferir as permissões concedidas ao aplicativo no canal." },
  ],
  integracao: [
    { texto: "A configuração da integração pode estar incompleta ou com dados errados.", motivo: "Chamado de configuração de integração.", verificar: "Revisar a configuração do canal/ERP no painel do seller." },
  ],
  financeiro: [
    { texto: "O assunto pode ser financeiro/comercial, fora do escopo técnico do N1.", motivo: "Chamado sobre plano, cobrança ou pagamento.", verificar: "Confirmar com o cliente e, se for o caso, direcionar ao time responsável." },
  ],
};

const HIPOTESES_HTTP: [RegExp, Hipotese][] = [
  [/^(401|403)$/, { texto: "Falha de autenticação/permissão na chamada à API.", motivo: "O chamado cita erro HTTP 401/403.", verificar: "Testar o token/credencial usado na chamada e as permissões do aplicativo." }],
  [/^429$/, { texto: "Limite de requisições do canal (rate limit) atingido.", motivo: "O chamado cita erro HTTP 429.", verificar: "Conferir no log se houve rajada de chamadas e se as tentativas seguintes passaram." }],
  [/^(400|422)$/, { texto: "O canal recusou os dados enviados (validação do payload).", motivo: "O chamado cita erro HTTP 400/422.", verificar: "Ler a mensagem de retorno da API e conferir o campo apontado." }],
  [/^5\d\d$/, { texto: "Instabilidade no canal ou na Plugg.to no momento da chamada.", motivo: "O chamado cita erro HTTP 5xx.", verificar: "Conferir o Status da Plugg.to e repetir a consulta para ver se o erro persiste." }],
];

/* Tipos que pedem pedido / SKU de exemplo ----------------------------------- */
const PEDE_PEDIDO = new Set(["pedido-nao-integrado", "nota-fiscal", "status-pedido", "cancelamento", "envio"]);
const PEDE_SKU = new Set(["estoque", "preco", "anuncio"]);
const PEDE_CANAL = new Set([...PEDE_PEDIDO, ...PEDE_SKU, "conexao"]);
const FECHADO = /fechad|resolvid|conclu|encerrad|closed|solved|resolved/;
const CONTINUA = /\b(continua|continuam|ainda (nao|esta|estao|persiste|acontece|ocorre)|persiste|voltou a|de novo|novamente|segue (sem|com))\b/;

/* Análise -------------------------------------------------------------------- */

export function analisarChamado(e: EntradaChamado, agora = new Date()): Analise {
  const textoPrincipal = [e.assunto, e.descricao].filter((x) => x.trim()).join("\n");
  const historico = e.historico.filter((h) => h.trim());
  const textoTodo = [textoPrincipal, ...historico, ...e.evidencias.map((x) => `${x.descricao} ${x.link}`)].join("\n");
  const suficiente = sem(textoPrincipal).replace(/[^a-z0-9]/g, "").length >= 15;
  const tipo = tipoDaOcorrencia(e.assunto, `${e.descricao}\n${historico.join("\n")}`);
  const canais = canaisCitados(textoTodo);
  const ids = identificadoresTecnicos(textoTodo);

  // Fatos, perguntas, procedimentos e suposições do próprio cliente, com a origem de cada frase.
  const fatos: Trecho[] = [];
  const perguntas: Trecho[] = [];
  const procedimentos: Trecho[] = [];
  const suposicoes: Trecho[] = [];
  const fontes: [string, string][] = [["Assunto", e.assunto], ["Descrição", e.descricao], ...historico.map((h, i): [string, string] => [`Histórico ${i + 1}`, h])];
  const vistos = new Set<string>();
  for (const [origem, texto] of fontes) {
    for (const f of frases(texto)) {
      const chave = sem(f);
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      const t: Trecho = { texto: corta(f, 320), origem };
      if (SUPOSICAO.test(f)) suposicoes.push(t);
      else if (PROCEDIMENTO.test(f)) procedimentos.push(t);
      else if (/\?\s*$/.test(f)) perguntas.push(t);
      else if (origem === "Assunto" || OBSERVACAO.test(f) || /\d{4,}/.test(f)) fatos.push(t);
    }
  }
  for (const ev of e.evidencias) {
    if (ev.descricao.trim() || ev.link.trim()) procedimentos.push({ texto: corta(`Evidência registrada (${ev.tipo}): ${[ev.descricao.trim(), ev.link.trim()].filter(Boolean).join(" · ")}`, 320), origem: "Evidências" });
  }

  // Hipóteses: as do tipo, as dos códigos HTTP citados e as suposições do próprio cliente.
  const hipoteses: Hipotese[] = [];
  for (const c of ids.codigosHttp) for (const [re, h] of HIPOTESES_HTTP) if (re.test(c) && !hipoteses.includes(h)) hipoteses.push(h);
  for (const h of HIPOTESES[tipo.id] ?? []) hipoteses.push(h);
  for (const s of suposicoes.slice(0, 3)) hipoteses.push({ texto: s.texto, motivo: `Suposição do cliente (${s.origem.toLowerCase()}), não confirmada.`, verificar: "Confirmar com evidência antes de considerar." });

  // Informações ausentes.
  const ausentes: Ausente[] = [];
  const t = sem(textoTodo);
  if (!suficiente) ausentes.push({ campo: "Descrição do problema", motivo: "O chamado tem pouco texto para entender o que acontece.", critico: true });
  if (PEDE_CANAL.has(tipo.id) && !canais.length) ausentes.push({ campo: "Canal / marketplace afetado", motivo: `Ocorrência de ${tipo.nome.toLowerCase()} depende do canal.`, critico: true });
  if (PEDE_PEDIDO.has(tipo.id) && !ids.pedidos.length) ausentes.push({ campo: "Número de um pedido de exemplo", motivo: "Sem pedido não dá para consultar API, log ou reproduzir.", critico: true });
  if (PEDE_SKU.has(tipo.id) && !ids.skus.length) ausentes.push({ campo: "SKU de um produto de exemplo", motivo: "Sem SKU não dá para comparar Plugg.to e canal.", critico: true });
  if (tipo.id === OUTROS.id && suficiente && !ids.pedidos.length && !ids.skus.length) ausentes.push({ campo: "Pedido ou SKU de exemplo", motivo: "Ajuda a localizar o problema nos sistemas.", critico: false });
  if (!e.seller.trim() && !e.conta.trim() && !/\b(seller|id plugg|conta)\s*:?\s*#?\d{2,}/.test(t)) ausentes.push({ campo: "Identificação do seller (ID Plugg ou conta)", motivo: "Necessária para consultar a conta e encaminhar ao N2.", critico: true });
  if (!ids.mensagensErro.length && !ids.codigosHttp.length && !e.evidencias.some((x) => x.tipo === "print") && !/\b(print|anexo|anexei|anexad|captura|em anexo|imagem do erro)/.test(t))
    ausentes.push({ campo: "Mensagem de erro ou print da tela", motivo: "Mostra exatamente o que o cliente vê.", critico: false });
  if (!ids.datas.length && !/\b(desde|ontem|hoje|anteontem|semana|\d{1,2}h\d{0,2}|\d{1,2}:\d{2}|manha|tarde|noite)\b/.test(t))
    ausentes.push({ campo: "Quando começou (data/horário)", motivo: "Permite cruzar com log, deploy e incidentes.", critico: false });
  if (!/\b(todos|todas|alguns|algumas|apenas|somente|so (um|uma|esse|este)|nenhum|\d+ (pedidos|produtos|skus|anuncios|notas))\b/.test(t))
    ausentes.push({ campo: "Abrangência (todos os pedidos/produtos ou só alguns)", motivo: "Diferencia falha geral de caso isolado.", critico: false });
  if (!e.numero.trim()) ausentes.push({ campo: "Número do chamado", motivo: "Usado no encaminhamento e no histórico.", critico: false });

  // Inconsistências.
  const inconsistencias: Inconsistencia[] = [];
  const st = sem(e.status);
  const ultimoHistorico = sem(historico.at(-1) ?? historico[0] ?? "");
  if (FECHADO.test(st) && (CONTINUA.test(ultimoHistorico) || CONTINUA.test(sem(e.descricao))))
    inconsistencias.push({ texto: `Chamado está "${e.status}", mas o texto indica que o problema continua.`, detalhe: "Confirmar se o caso deve ser reaberto ou se é um novo chamado." });
  const tipoAssunto = e.assunto.trim() ? tipoDaOcorrencia(e.assunto, "") : null;
  const tipoDescricao = e.descricao.trim() ? tipoDaOcorrencia("", e.descricao) : null;
  // Só aponta quando a descrição não fala nada do tema do assunto (falar de token num chamado de pedido é normal).
  const temaAssunto = tipoAssunto ? TEMAS.find((x) => x.id === tipoAssunto.id) : undefined;
  const descricaoCitaAssunto = !!temaAssunto && (sem(e.descricao).match(temaAssunto.re)?.length ?? 0) > 0;
  if (tipoAssunto && tipoDescricao && tipoAssunto.id !== OUTROS.id && tipoDescricao.id !== OUTROS.id && tipoAssunto.id !== tipoDescricao.id && tipoDescricao.confianca !== "baixa" && !descricaoCitaAssunto)
    inconsistencias.push({ texto: `O assunto indica "${tipoAssunto.nome}", mas a descrição trata principalmente de "${tipoDescricao.nome}".`, detalhe: "Confirmar qual é o problema principal antes de investigar." });
  const canaisAssunto = canaisCitados(e.assunto);
  const canaisDescricao = canaisCitados(e.descricao);
  if (canaisAssunto.length && canaisDescricao.length && !canaisAssunto.some((c) => canaisDescricao.includes(c)))
    inconsistencias.push({ texto: `O assunto cita ${canaisAssunto.join(", ")}, mas a descrição cita ${canaisDescricao.join(", ")}.`, detalhe: "Confirmar qual canal está afetado." });
  else if (canais.length > 1)
    inconsistencias.push({ texto: `O chamado cita mais de um canal (${canais.join(", ")}).`, detalhe: "Confirmar se o problema acontece em todos ou em um só." });
  if (/\btodos\b|\btodas\b/.test(t) && /\b(apenas|somente) (um|uma|1)\b/.test(t))
    inconsistencias.push({ texto: "O texto fala em \"todos\" e em \"apenas um\" ao mesmo tempo.", detalhe: "Confirmar a abrangência com o cliente." });
  for (const d of ids.datas) {
    const m = d.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/);
    if (!m) continue;
    const ano = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    const data = new Date(ano, Number(m[2]) - 1, Number(m[1]));
    if (data.getTime() - agora.getTime() > 86400_000) { inconsistencias.push({ texto: `Data no futuro citada no chamado (${d}).`, detalhe: "Pode ser erro de digitação: confirmar a data do ocorrido." }); break; }
  }
  if (/\b(urgente|critica|critico|alta|high|urgent|critical)\b/.test(sem(e.prioridade)) && !/\b(todos|todas|parad\w*|nenhum|\d+ (pedidos|produtos)|vendas?)\b|\b(pedidos|produtos|notas|anuncios)\b[^.]{0,40}\bnao\b/.test(t))
    inconsistencias.push({ texto: `Prioridade "${e.prioridade}" sem impacto descrito no texto.`, detalhe: "Registrar a abrangência (quantos pedidos/produtos, vendas paradas) para justificar a prioridade." });

  // Próximos passos.
  const passos: string[] = [];
  const criticos = ausentes.filter((a) => a.critico);
  if (criticos.length) passos.push(`Pedir ao cliente: ${criticos.map((a) => a.campo.toLowerCase()).join("; ")}.`);
  if (inconsistencias.length) passos.push("Esclarecer as inconsistências apontadas antes de concluir.");
  for (const h of hipoteses.slice(0, 3)) passos.push(h.verificar);
  if (ids.codigosHttp.some((c) => c.startsWith("5"))) passos.push("Conferir o Status da Plugg.to no horário do ocorrido.");
  passos.push("Consultar casos parecidos, Jira e Base de Conhecimento (etapa Investigação) antes de escalar.");
  if (procedimentos.length) passos.push("Não repetir o que já foi feito: revisar os procedimentos já relatados.");
  const proximosPassos = [...new Set(passos)];

  // Resumo técnico: o que é, onde, com quais exemplos, o que foi visto e o que falta.
  const sintoma = fatos.find((f) => f.origem !== "Assunto")?.texto ?? "";
  const partes: string[] = [];
  const onde = canais.length ? ` (${canais.join(", ")})` : "";
  partes.push(`${tipo.id === OUTROS.id ? "Ocorrência sem tipo identificado" : tipo.nome}${onde}${e.assunto.trim() ? `: ${corta(e.assunto.trim(), 140)}` : ""}.`);
  if (sintoma && sem(sintoma) !== sem(e.assunto)) partes.push(`Relato: ${corta(sintoma, 220)}`);
  const exemplos = [ids.pedidos.length ? `pedidos ${ids.pedidos.slice(0, 5).join(", ")}` : "", ids.skus.length ? `SKUs ${ids.skus.slice(0, 5).join(", ")}` : ""].filter(Boolean);
  if (exemplos.length) partes.push(`Exemplos citados: ${exemplos.join("; ")}.`);
  if (ids.codigosHttp.length || ids.mensagensErro.length)
    partes.push(`Erro informado: ${[ids.codigosHttp.length ? `HTTP ${ids.codigosHttp.join(", ")}` : "", ids.mensagensErro[0] ? `"${corta(ids.mensagensErro[0], 120)}"` : ""].filter(Boolean).join(" · ")}.`);
  const sfInfo = [e.status && `status ${e.status}`, e.prioridade && `prioridade ${e.prioridade}`].filter(Boolean);
  if (sfInfo.length) partes.push(`No Salesforce: ${sfInfo.join(", ")}.`);
  if (procedimentos.length) partes.push(`${procedimentos.length} procedimento(s) já relatado(s).`);
  if (criticos.length) partes.push(`Falta: ${criticos.map((a) => a.campo.toLowerCase()).join("; ")}.`);
  const resumo = suficiente ? partes.join(" ") : "";

  return { suficiente, tipo, canais, identificadores: ids, resumo, fatos, perguntas, procedimentos, hipoteses, ausentes, inconsistencias, proximosPassos };
}

/* Checklist ------------------------------------------------------------------ */

/**
 * Estado de cada item. Nenhum item é marcado sozinho: o analista marca o que fez, ou diz que não se aplica /
 * não foi possível (com observação). "Não foi possível" conta como resolvido, mas aparece no resultado.
 */
export type EstadoItem = "pendente" | "feito" | "nao_aplicavel" | "nao_possivel";

export interface ItemChecklist { id: string; titulo: string; ajuda: string; estado: EstadoItem; nota: string; sugestaoNaoAplicavel?: boolean }

export const ESTADOS_ITEM: Record<EstadoItem, string> = {
  pendente: "Pendente", feito: "Feito", nao_aplicavel: "Não se aplica", nao_possivel: "Não foi possível",
};

const SEM_API = new Set(["financeiro", OUTROS.id]);

export function checklistPadrao(tipoId: string): ItemChecklist[] {
  const item = (id: string, titulo: string, ajuda: string, sugestaoNaoAplicavel = false): ItemChecklist => ({ id, titulo, ajuda, estado: "pendente", nota: "", sugestaoNaoAplicavel });
  return [
    item("problema", "Problema identificado", "Consigo dizer em uma frase o que está errado e onde."),
    item("contexto", "Contexto do chamado compreendido", "Li a descrição, o histórico e sei o que o cliente espera."),
    item("reproducao", "Cenário reproduzido", "Reproduzi o problema. Se não der para reproduzir, marque \"Não foi possível\" e explique."),
    item("evidencias", "Evidências verificadas", "Conferi prints, pedidos e SKUs citados."),
    item("logs", "Logs consultados", "Kibana/log da integração, quando disponível."),
    item("api", "Comportamento da API verificado", "Consulta na API do canal ou da Plugg.to (Consultas de API).", SEM_API.has(tipoId)),
    item("anteriores", "Procedimentos anteriores consultados", "Casos parecidos, Jira e Base de Conhecimento (etapa Investigação)."),
    item("causas", "Possíveis causas documentadas", "Registrei o que foi descartado e o que segue como hipótese."),
    item("proxima", "Próxima ação definida", "Responder o cliente, pedir informação, aplicar solução ou escalar ao N2."),
  ];
}

/** Junta um checklist salvo com o padrão (itens novos entram como pendentes; estados salvos são mantidos). */
export function mesclarChecklist(salvo: ItemChecklist[] | undefined, tipoId: string): ItemChecklist[] {
  const padrao = checklistPadrao(tipoId);
  if (!salvo?.length) return padrao;
  return padrao.map((p) => {
    const s = salvo.find((x) => x.id === p.id);
    return s ? { ...p, estado: s.estado, nota: s.nota } : p;
  });
}

export function progressoChecklist(itens: ItemChecklist[]) {
  const resolvidos = itens.filter((i) => i.estado !== "pendente").length;
  const feitos = itens.filter((i) => i.estado === "feito").length;
  const semNota = itens.filter((i) => i.estado === "nao_possivel" && !i.nota.trim()).map((i) => i.titulo);
  return { total: itens.length, resolvidos, feitos, pendentes: itens.length - resolvidos, completo: resolvidos === itens.length, semNota };
}
