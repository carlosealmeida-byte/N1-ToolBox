/**
 * Resultado da análise: a página final (9 seções), a recomendação de escalonamento e o modelo para o N2.
 * Só usa o que existe: o chamado, a análise por regras, o checklist marcado pelo analista e as referências
 * que as buscas devolveram de verdade. Seção sem conteúdo diz que não há, em vez de inventar.
 */
import type { TipoEvidenciaN2 } from "./n2-texto";
import { ESTADOS_ITEM, type Analise, type EntradaChamado, type ItemChecklist, progressoChecklist } from "./analise-chamado";

export interface Referencias {
  casos: { numero: string; assunto: string; status: string; url: string; solucao?: string }[];
  jira: { key: string; titulo: string; status: string; versoes: string[]; url: string; vinculada?: boolean }[];
  artigos: { titulo: string; origem: string; url?: string; relevancia?: number }[];
  /** fontes que não puderam ser consultadas (ex.: "Jira: extensão não conectada") */
  indisponiveis: string[];
}

export const REFERENCIAS_VAZIAS: Referencias = { casos: [], jira: [], artigos: [], indisponiveis: [] };

export type SecaoId = "resumo" | "problema" | "evidencias" | "procedimentos" | "pendentes" | "causas" | "referencias" | "passos" | "escalonamento";
export interface Secao { id: SecaoId; titulo: string; texto: string }

export type Decisao = "escalar" | "nao_escalar" | "aguardar" | "concluir_checklist";
export interface Escalonamento { decisao: Decisao; titulo: string; motivos: string[] }

const FECHADO = /resolv|fechad|conclu|done|closed|corrigid|solved/i;
const lista = (itens: string[], vazio: string) => (itens.length ? itens.map((i) => `- ${i}`).join("\n") : vazio);

export function recomendarEscalonamento(a: Analise, checklist: ItemChecklist[], refs: Referencias): Escalonamento {
  const motivos: string[] = [];
  const criticos = a.ausentes.filter((x) => x.critico);
  const corrigido = refs.jira.find((j) => j.versoes.length > 0 || FECHADO.test(j.status));
  const emAndamento = refs.jira.find((j) => j.vinculada && !FECHADO.test(j.status));
  const solucaoConhecida = refs.casos.find((c) => (c.solucao ?? "").trim() && FECHADO.test(c.status));
  const est = (id: string) => checklist.find((i) => i.id === id)?.estado ?? "pendente";
  const p = progressoChecklist(checklist);

  if (emAndamento) {
    return { decisao: "nao_escalar", titulo: "Não escalar: já existe issue vinculada em andamento",
      motivos: [`${emAndamento.key} (${emAndamento.status}) já está vinculada ao chamado. Acompanhar a issue e manter o cliente informado.`] };
  }
  if (criticos.length) {
    motivos.push(`Faltam informações essenciais: ${criticos.map((x) => x.campo.toLowerCase()).join("; ")}.`);
    return { decisao: "aguardar", titulo: "Ainda não escalar: completar as informações com o cliente", motivos };
  }
  if (corrigido) motivos.push(`Há bug parecido já corrigido no Jira (${corrigido.key}${corrigido.versoes.length ? `, versão ${corrigido.versoes.join(", ")}` : ""}): confirmar se é o mesmo problema.`);
  if (solucaoConhecida) motivos.push(`Há solução registrada no caso parecido ${solucaoConhecida.numero}: aplicar e validar antes de escalar.`);
  if (motivos.length) return { decisao: "nao_escalar", titulo: "Tentar a solução conhecida antes de escalar", motivos };

  const essenciais = ["problema", "contexto", "reproducao", "evidencias", "anteriores", "causas"];
  const faltando = essenciais.filter((id) => est(id) === "pendente").map((id) => checklist.find((i) => i.id === id)?.titulo ?? id);
  if (faltando.length) {
    return { decisao: "concluir_checklist", titulo: "Concluir a investigação antes de decidir",
      motivos: [`Itens do checklist pendentes: ${faltando.join(", ")}.`, ...(p.semNota.length ? [`Explique por que não foi possível: ${p.semNota.join(", ")}.`] : [])] };
  }
  motivos.push("Investigação básica concluída, sem solução conhecida na base, nos casos parecidos ou no Jira.");
  if (est("reproducao") === "feito") motivos.push("O cenário foi reproduzido.");
  if (est("reproducao") === "nao_possivel") motivos.push("Não foi possível reproduzir: deixar isso claro no encaminhamento.");
  if (est("evidencias") !== "feito") motivos.push("Atenção: evidências não marcadas como verificadas.");
  return { decisao: "escalar", titulo: "Escalar para o N2", motivos };
}

function linhaChecklist(i: ItemChecklist): string {
  return `${i.titulo}: ${ESTADOS_ITEM[i.estado].toLowerCase()}${i.nota.trim() ? ` (${i.nota.trim()})` : ""}`;
}

export function montarResultado(e: EntradaChamado, a: Analise, checklist: ItemChecklist[], refs: Referencias): Secao[] {
  const ids = a.identificadores;
  const cab = [e.numero && `Chamado ${e.numero}`, e.conta && `Cliente: ${e.conta}`, e.seller && `Seller: ${e.seller}`, e.status && `Status: ${e.status}`, e.prioridade && `Prioridade: ${e.prioridade}`].filter(Boolean).join(" · ");
  const resumo = [cab, a.resumo || "Chamado sem texto suficiente para resumir."].filter(Boolean).join("\n");

  const problema = [
    `Tipo de ocorrência: ${a.tipo.nome} (confiança ${a.tipo.confianca}, pelas palavras do chamado)`,
    a.canais.length ? `Canal: ${a.canais.join(", ")}` : "Canal: não informado",
    "",
    "Fatos observados no chamado:",
    lista(a.fatos.map((f) => `${f.texto} [${f.origem}]`), "- Nenhum fato objetivo identificado no texto."),
    ...(a.perguntas.length ? ["", "Perguntas do cliente:", lista(a.perguntas.map((f) => f.texto), "")] : []),
  ].join("\n");

  const evid: string[] = [];
  if (ids.pedidos.length) evid.push(`Pedidos citados: ${ids.pedidos.join(", ")}`);
  if (ids.skus.length) evid.push(`SKUs citados: ${ids.skus.join(", ")}`);
  if (ids.codigosHttp.length) evid.push(`Códigos HTTP: ${ids.codigosHttp.join(", ")}`);
  for (const m of ids.mensagensErro) evid.push(`Mensagem de erro: "${m}"`);
  for (const ev of e.evidencias) if (ev.descricao.trim() || ev.link.trim()) evid.push(`${ev.tipo === "print" ? "Print" : ev.tipo === "log" ? "Log" : ev.tipo === "api" ? "Retorno de API" : ev.tipo === "link" ? "Link" : "Evidência"}: ${[ev.descricao.trim(), ev.link.trim()].filter(Boolean).join(" · ")}`);
  for (const l of ids.links) if (!e.evidencias.some((x) => x.link.trim() === l)) evid.push(`Link citado: ${l}`);
  if (e.url) evid.push(`Chamado no Salesforce: ${e.url}`);

  const feitos = checklist.filter((i) => i.estado === "feito" || i.estado === "nao_possivel");
  const procedimentos = [
    "Relatados no chamado:",
    lista(a.procedimentos.map((p) => `${p.texto} [${p.origem}]`), "- Nenhum procedimento relatado."),
    "",
    "Investigação do N1:",
    lista(feitos.map(linhaChecklist), "- Nenhum item do checklist marcado ainda."),
  ].join("\n");

  const pendentesChecklist = checklist.filter((i) => i.estado === "pendente").map((i) => `Checklist: ${i.titulo}`);
  const pendentes = lista([...a.ausentes.map((x) => `${x.campo}${x.critico ? " (essencial)" : ""}: ${x.motivo}`), ...a.inconsistencias.map((x) => `Inconsistência: ${x.texto} ${x.detalhe}`), ...pendentesChecklist], "- Nenhuma pendência identificada.");

  const causas = [
    "Hipóteses (não confirmadas):",
    lista(a.hipoteses.map((h) => `${h.texto} Como verificar: ${h.verificar}`), "- Nenhuma hipótese levantada."),
    ...(checklist.find((i) => i.id === "causas")?.nota.trim() ? ["", `Anotação do analista: ${checklist.find((i) => i.id === "causas")!.nota.trim()}`] : []),
  ].join("\n");

  const refsLinhas: string[] = [];
  for (const j of refs.jira) refsLinhas.push(`Jira ${j.key}${j.vinculada ? " (vinculada ao chamado)" : ""}: ${j.titulo} [${j.status}${j.versoes.length ? `, corrigido em ${j.versoes.join(", ")}` : ""}] ${j.url}`);
  for (const c of refs.casos) refsLinhas.push(`Caso parecido ${c.numero}: ${c.assunto}${c.status ? ` [${c.status}]` : ""} ${c.url}`);
  for (const r of refs.artigos) refsLinhas.push(`${r.origem}: ${r.titulo}${r.relevancia != null ? ` (relevância ${r.relevancia}%)` : ""}${r.url ? ` ${r.url}` : ""}`);
  const referencias = [lista(refsLinhas, "- Nenhuma referência encontrada nas fontes consultadas."), ...(refs.indisponiveis.length ? ["", "Não consultado:", lista(refs.indisponiveis, "")] : [])].join("\n");

  const proxima = checklist.find((i) => i.id === "proxima")?.nota.trim();
  const passos = lista([...(proxima ? [`Definido pelo analista: ${proxima}`] : []), ...a.proximosPassos], "- Nenhum.");

  const esc = recomendarEscalonamento(a, checklist, refs);
  const escalonamento = [esc.titulo, lista(esc.motivos, "")].join("\n");

  return [
    { id: "resumo", titulo: "1. Resumo do chamado", texto: resumo },
    { id: "problema", titulo: "2. Problema identificado", texto: problema },
    { id: "evidencias", titulo: "3. Evidências disponíveis", texto: lista(evid, "- Nenhuma evidência registrada.") },
    { id: "procedimentos", titulo: "4. Procedimentos realizados", texto: procedimentos },
    { id: "pendentes", titulo: "5. Informações pendentes", texto: pendentes },
    { id: "causas", titulo: "6. Possíveis causas", texto: causas },
    { id: "referencias", titulo: "7. Referências encontradas", texto: referencias },
    { id: "passos", titulo: "8. Próximos passos", texto: passos },
    { id: "escalonamento", titulo: "9. Recomendação de escalonamento", texto: escalonamento },
  ];
}

/** Aplica as edições do analista (por seção) sobre o resultado gerado. */
export function aplicarEdicoes(secoes: Secao[], edicoes: Partial<Record<SecaoId, string>>): Secao[] {
  return secoes.map((s) => (edicoes[s.id] != null ? { ...s, texto: edicoes[s.id]! } : s));
}

export function textoResultado(secoes: Secao[]): string {
  return secoes.map((s) => `${s.titulo}\n${s.texto.trim()}`).join("\n\n");
}

/* Validação para N2 ---------------------------------------------------------- */

export interface CamposN2Analise {
  chamado: string; seller: string; canal: string; pedidos: string;
  acontecendo: string; esperado: string; analisado: string;
  evidencias: { tipo: TipoEvidenciaN2; valor: string }[];
}

/** Nomes de canal da Validação N2 (lista do formulário). */
const CANAL_N2: Record<string, string> = { Magalu: "Magazine Luiza", Americanas: "Americanas (B2W)" };

const ESPERADO: Record<string, string> = {
  "pedido-nao-integrado": "O pedido deveria ser importado do canal para a Plugg.to e enviado ao ERP/plataforma do seller.",
  "nota-fiscal": "A nota fiscal emitida deveria ser registrada na Plugg.to e enviada ao canal sem rejeição.",
  "status-pedido": "O status do pedido deveria ser o mesmo no ERP, na Plugg.to e no canal.",
  cancelamento: "O cancelamento/devolução deveria refletir igual no canal, na Plugg.to e no ERP.",
  estoque: "O estoque do SKU no canal deveria ser o mesmo enviado pela Plugg.to.",
  preco: "O preço do anúncio no canal deveria ser o mesmo enviado pela Plugg.to.",
  anuncio: "O produto deveria ser publicado/atualizado no canal sem erro.",
  envio: "A etiqueta/informação de envio deveria estar disponível para o pedido.",
  conexao: "A conexão com o canal deveria estar ativa, autenticando sem erro.",
  integracao: "A integração deveria funcionar com a configuração feita pelo seller.",
};

/** Campos da Validação N2 a partir da análise: o analista não precisa digitar de novo. */
export function camposN2DaAnalise(e: EntradaChamado, a: Analise, checklist: ItemChecklist[], refs: Referencias, secoes?: Secao[]): CamposN2Analise {
  const sec = (id: SecaoId) => secoes?.find((s) => s.id === id)?.texto.trim() ?? "";
  const ids = a.identificadores;
  // Resumo (editado pelo analista, se for o caso) sem a linha de identificação, que o modelo do N2 já tem.
  const resumo = (sec("resumo") || a.resumo).split("\n").filter((l) => !/^Chamado \S+ · |^(Cliente|Seller|Status):/.test(l)).join("\n").trim();
  const fatosExtras = a.fatos.filter((f) => f.origem !== "Assunto" && !resumo.includes(f.texto.replace(/…$/, ""))).slice(0, 4).map((f) => `- ${f.texto}`);
  const acontecendo = [resumo, ...fatosExtras].filter(Boolean).join("\n");
  const analisado: string[] = [];
  for (const p of a.procedimentos) analisado.push(`- ${p.texto} [${p.origem}]`);
  for (const i of checklist) if (i.estado === "feito" || i.estado === "nao_possivel") analisado.push(`- ${linhaChecklist(i)}`);
  const consultados = [...refs.jira.map((j) => `${j.key} [${j.status}]`), ...refs.casos.map((c) => `caso ${c.numero}`)];
  if (consultados.length) analisado.push(`- Referências consultadas: ${consultados.slice(0, 6).join(", ")}`);
  else if (refs.indisponiveis.length) analisado.push(`- Nenhuma referência encontrada. Fontes não consultadas: ${refs.indisponiveis.join(" ")}`);
  else analisado.push("- Casos parecidos, Jira e Base de Conhecimento consultados: nenhuma referência equivalente encontrada.");
  const hip = a.hipoteses.slice(0, 3).map((h) => `- Hipótese (não confirmada): ${h.texto}`);

  const evidencias: CamposN2Analise["evidencias"] = [];
  for (const ev of e.evidencias) {
    const valor = [ev.descricao.trim(), ev.link.trim()].filter(Boolean).join(" · ");
    if (!valor) continue;
    const tipo: TipoEvidenciaN2 = ev.tipo === "print" ? "print" : ev.tipo === "log" || /kibana|elastic|_dashboards|\/app\/discover/i.test(ev.link) ? "kibana" : ev.tipo === "link" ? "link" : "outro";
    evidencias.push({ tipo, valor });
  }
  for (const l of ids.links) if (!evidencias.some((x) => x.valor.includes(l))) evidencias.push({ tipo: /kibana|elastic|_dashboards|\/app\/discover/i.test(l) ? "kibana" : "link", valor: l });
  // A mensagem de erro citada no texto não vira "evidência": a Validação N2 exige evidência de verdade (print, log, link).

  const canal = a.canais[0] ? CANAL_N2[a.canais[0]] ?? a.canais[0] : "";
  // Comportamento esperado padrão do tipo: a tela avisa para o analista revisar antes de enviar.
  const esperado = ESPERADO[a.tipo.id] ?? "";
  return {
    chamado: e.numero, seller: e.seller || (e.conta.match(/\d{2,}/)?.[0] ?? ""), canal,
    pedidos: [...ids.pedidos, ...ids.skus].slice(0, 10).join(", "),
    acontecendo, esperado,
    analisado: [...analisado, ...hip].join("\n"), evidencias,
  };
}
