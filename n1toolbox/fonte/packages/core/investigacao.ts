/**
 * Central de Evidências e Histórico de investigações: tipos, relatório técnico para o N2, busca e
 * contagens de recorrência. Lógica pura, sem React (testada em investigacao.test.ts).
 *
 * Nada aqui inventa informação: o relatório só usa o que o analista registrou, separa o que é fato
 * (evidência direta) do que é hipótese, e marca como "não informado" o que ficou em branco.
 */

export type Situacao = "aberta" | "encaminhada" | "concluida";
export type ClasseEvidencia = "direta" | "relacionada" | "hipotese" | "teste" | "resultado";
export type TipoEvidencia = "log" | "api" | "payload" | "salesforce" | "jira" | "print" | "pedido" | "sku" | "horario" | "teste" | "status" | "outro";

export interface Evidencia {
  id: string; tipo: TipoEvidencia; classe: ClasseEvidencia; titulo: string; origem: string; link: string;
  conteudo: string; em: string; imagem: string;
}

export interface Investigacao {
  id: string; criadaEm: string; atualizadaEm?: string; situacao: Situacao;
  chamado: string; seller: string; marketplace: string; problema: string; categoria: string; descricao: string;
  passos: string; esperado: string; obtido: string; hipoteses: string; conclusao: string; pendencias: string;
  resposta: string; identificadores: string; evidencias: Evidencia[]; versoesResposta: { texto: string; em: string }[];
}

export const CATEGORIAS = ["Pedido não integrado", "Status do pedido", "Nota fiscal", "Estoque", "Preço", "Anúncios e produtos", "Envio e etiqueta", "Cancelamento e devolução", "Conexão e token", "Outro"];
export const CANAIS = ["Mercado Livre", "Shopee", "Amazon", "Magazine Luiza", "Netshoes", "Dafiti", "TikTok Shop", "Shein", "Carrefour", "Casas Bahia", "Americanas (B2W)", "ERP / Plataforma", "Painel Plugg.to", "Outro"];

export const SITUACOES: Record<Situacao, string> = { aberta: "Em análise", encaminhada: "Encaminhada ao N2", concluida: "Concluída" };

export const CLASSES: Record<ClasseEvidencia, { nome: string; explica: string }> = {
  direta: { nome: "Evidência direta", explica: "Mostra o problema acontecendo neste caso (log, retorno da API, print do erro)." },
  relacionada: { nome: "Informação relacionada", explica: "Ajuda a entender, mas não prova o problema sozinha (caso parecido, bug do Jira)." },
  hipotese: { nome: "Hipótese", explica: "Suspeita ainda não confirmada." },
  teste: { nome: "Teste executado", explica: "O que foi feito para reproduzir ou validar." },
  resultado: { nome: "Resultado confirmado", explica: "Conclusão comprovada por teste ou evidência." },
};

export const TIPOS: Record<TipoEvidencia, string> = {
  log: "Log", api: "Retorno de API", payload: "Payload", salesforce: "Chamado do Salesforce", jira: "Issue do Jira", print: "Print",
  pedido: "Pedido", sku: "SKU / anúncio", horario: "Horário do ocorrido", teste: "Teste realizado", status: "Status da Plugg.to", outro: "Outra",
};

/** Tipos cujo conteúdo é técnico (vai em bloco de código no relatório). */
const TECNICOS = new Set<TipoEvidencia>(["log", "api", "payload"]);

export function novaInvestigacao(id: string, agora = new Date()): Investigacao {
  return {
    id, criadaEm: agora.toISOString(), situacao: "aberta", chamado: "", seller: "", marketplace: "", problema: "", categoria: "",
    descricao: "", passos: "", esperado: "", obtido: "", hipoteses: "", conclusao: "", pendencias: "", resposta: "", identificadores: "",
    evidencias: [], versoesResposta: [],
  };
}

export function novaEvidencia(id: string, agora = new Date()): Evidencia {
  return { id, tipo: "log", classe: "direta", titulo: "", origem: "", link: "", conteudo: "", em: agora.toISOString(), imagem: "" };
}

/**
 * Incidente ou serviço da página de status como evidência: sempre "Informação relacionada" (um incidente
 * aberto ajuda a entender, mas não prova sozinho a causa do chamado), com a origem e o horário da consulta.
 */
export function evidenciaDoStatus(id: string, item: { titulo: string; estado: string; link: string; detalhe: string }, consultadoEm: string | null, agora = new Date()): Evidencia {
  const quando = consultadoEm ? new Date(consultadoEm).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
  return { ...novaEvidencia(id, agora), tipo: "status", classe: "relacionada", titulo: item.titulo, link: item.link,
    origem: `status.plugg.to${quando ? ` (consultado em ${quando})` : ""}`, conteudo: [item.estado, item.detalhe].filter(Boolean).join(": ") };
}

const temConteudo = (e: Evidencia) => !!(e.titulo.trim() || e.conteudo.trim() || e.link.trim() || e.imagem);

/** O que falta para o relatório ir ao N2 (mesmo espírito da Validação para N2: só aponta, não bloqueia). */
export function faltando(inv: Investigacao): string[] {
  const f: string[] = [];
  if (!inv.chamado.trim()) f.push("Número do chamado");
  if (!inv.problema.trim()) f.push("Resumo do problema");
  if (!inv.marketplace.trim()) f.push("Marketplace / canal");
  if (!inv.esperado.trim()) f.push("Resultado esperado");
  if (!inv.obtido.trim()) f.push("Resultado obtido");
  if (!inv.evidencias.some((e) => e.classe === "direta" && temConteudo(e))) f.push("Ao menos uma evidência direta");
  const semOrigem = inv.evidencias.filter((e) => temConteudo(e) && !e.origem.trim()).length;
  if (semOrigem) f.push(`Origem de ${semOrigem} ${semOrigem === 1 ? "evidência" : "evidências"}`);
  return f;
}

const NI = "_Não informado._";
const bloco = (t: string) => (t.trim() ? t.trim() : NI);
const dataBR = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

function evidenciaMd(e: Evidencia, n: number): string {
  const cab = `${n}. **${TIPOS[e.tipo]}${e.titulo.trim() ? `: ${e.titulo.trim()}` : ""}**`;
  const meta = [`Origem: ${e.origem.trim() || "não informada"}`, e.em && `Registrada em: ${dataBR(e.em)}`, e.link.trim() && `Link: ${e.link.trim()}`]
    .filter(Boolean).map((l) => `   - ${l}`);
  if (e.imagem) meta.push("   - Print anexado na investigação (arquivo no computador do analista).");
  const c = e.conteudo.trim();
  const corpo = !c ? [] : TECNICOS.has(e.tipo) ? ["", "   ```", ...c.split("\n").map((l) => `   ${l}`), "   ```"] : ["", ...c.split("\n").map((l) => `   ${l}`)];
  return [cab, ...meta, ...corpo].join("\n");
}

/** Relatório técnico em Markdown, na estrutura que o N2 lê. */
export function relatorioTecnico(inv: Investigacao, agora = new Date()): string {
  const titulo = `Relatório técnico${inv.chamado.trim() ? ` · Chamado ${inv.chamado.trim()}` : ""}`;
  const ident = [
    ["Chamado", inv.chamado], ["Seller", inv.seller], ["Marketplace / canal", inv.marketplace], ["Categoria", inv.categoria],
    ["Situação", SITUACOES[inv.situacao]],
  ].map(([k, v]) => `- **${k}:** ${v.trim() || "não informado"}`);
  const ev = inv.evidencias.filter(temConteudo);
  const porClasse = (Object.keys(CLASSES) as ClasseEvidencia[]).map((c) => {
    const lista = ev.filter((e) => e.classe === c);
    return lista.length ? [`### ${CLASSES[c].nome}`, "", ...lista.map((e, i) => evidenciaMd(e, i + 1)), ""].join("\n") : "";
  }).filter(Boolean);
  const relacionados = ev.filter((e) => e.tipo === "salesforce" || e.tipo === "jira")
    .map((e) => `- ${TIPOS[e.tipo]}: ${e.titulo.trim() || e.link.trim() || e.conteudo.trim().slice(0, 80)}${e.link.trim() && e.titulo.trim() ? ` (${e.link.trim()})` : ""}`);
  const falta = faltando(inv);
  return [
    `# ${titulo}`, "",
    `_Gerado pelo N1 Toolbox em ${dataBR(agora.toISOString())}. Só contém o que foi registrado na investigação._`, "",
    "## Resumo", "", bloco(inv.problema), "",
    "## Identificação", "", ...ident, ...(inv.identificadores.trim() ? ["", "**Pedidos, SKUs e outros identificadores:**", "", inv.identificadores.trim()] : []), "",
    "## Descrição", "", bloco(inv.descricao), "",
    "## Passos para reproduzir", "", bloco(inv.passos), "",
    "## Resultado esperado", "", bloco(inv.esperado), "",
    "## Resultado obtido", "", bloco(inv.obtido), "",
    "## Evidências", "", ...(porClasse.length ? porClasse : [NI, ""]),
    "## Chamados e bugs relacionados", "", ...(relacionados.length ? relacionados : [NI]), "",
    "## Hipóteses (não confirmadas)", "", bloco(inv.hipoteses), "",
    "## Conclusão", "", bloco(inv.conclusao), "",
    "## Pendências", "", bloco(inv.pendencias),
    ...(falta.length ? ["", "---", "", `**Ainda falta:** ${falta.join("; ")}.`] : []),
    "",
  ].join("\n");
}

/** Nome de arquivo para exportar (o motor limpa de novo). */
export function nomeArquivo(inv: Investigacao, agora = new Date()): string {
  const d = agora.toISOString().slice(0, 10);
  const ch = inv.chamado.replace(/[^A-Za-z0-9-]/g, "");
  return `relatorio-tecnico${ch ? `-${ch}` : ""}-${d}`;
}

const sem = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Busca por chamado, seller, marketplace, texto e conteúdo das evidências (todas as palavras precisam aparecer). */
export function buscar(lista: Investigacao[], termo: string, filtros: { situacao?: Situacao | ""; marketplace?: string } = {}): Investigacao[] {
  const palavras = sem(termo).split(/\s+/).filter(Boolean);
  return lista.filter((i) => {
    if (filtros.situacao && i.situacao !== filtros.situacao) return false;
    if (filtros.marketplace && i.marketplace !== filtros.marketplace) return false;
    if (!palavras.length) return true;
    const texto = sem([i.chamado, i.seller, i.marketplace, i.problema, i.categoria, i.descricao, i.identificadores, i.conclusao,
      ...i.evidencias.flatMap((e) => [e.titulo, e.origem, e.conteudo, e.link])].join(" "));
    return palavras.every((p) => texto.includes(p));
  });
}

/** Recorrência a partir do que foi registrado: quantas investigações por marketplace e por categoria. */
export function recorrencia(lista: Investigacao[]): { marketplaces: [string, number][]; categorias: [string, number][] } {
  const contar = (f: (i: Investigacao) => string) => {
    const m = new Map<string, number>();
    for (const i of lista) { const k = f(i).trim(); if (k) m.set(k, (m.get(k) ?? 0) + 1); }
    return [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  };
  return { marketplaces: contar((i) => i.marketplace), categorias: contar((i) => i.categoria) };
}
