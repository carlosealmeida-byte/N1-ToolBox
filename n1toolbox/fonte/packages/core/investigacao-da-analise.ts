/**
 * Leva o que a Análise de Chamados encontrou para uma investigação: dados do chamado e as pistas como
 * evidências, cada uma com a origem. O chamado é "Evidência direta"; caso parecido, bug e artigo são
 * "Informação relacionada" (ajudam a entender, não provam o problema sozinhos).
 */
import { novaEvidencia, novaInvestigacao, type Evidencia, type Investigacao } from "./investigacao";

export interface DadosAnalise {
  numero: string; url: string; conta: string; assunto: string; descricao: string;
  /** assunto principal pelo tema (ver tema-chamado) e o primeiro canal citado */
  tema?: string; canal?: string;
  vinculadas: { key: string; titulo: string; status: string; versoes: string[]; url: string }[];
  bug?: { key: string; titulo: string; status: string; versoes: string[]; url: string };
  casoParecido?: { numero: string; assunto: string; url: string; solucao: string; responsavel?: string };
  artigo?: { titulo: string; url?: string };
  resposta?: string;
  pendencias: string[];
}

const CANAL_INV: Record<string, string> = { Magalu: "Magazine Luiza", Americanas: "Americanas (B2W)", Bling: "ERP / Plataforma", Tiny: "ERP / Plataforma" };

export function categoriaDoTema(tema: string | undefined, texto: string): string {
  if (!tema) return "";
  if (tema === "Pedidos") return /n[aã]o (est[aá] |foi |foram )?(integr|import|cheg|subi|ca[ií])/i.test(texto) ? "Pedido não integrado" : "Status do pedido";
  if (tema === "Imagens") return "Anúncios e produtos";
  return tema;
}

function jiraConteudo(i: { status: string; versoes: string[] }): string {
  return [`Status: ${i.status}`, i.versoes.length ? `Corrigido em: ${i.versoes.join(", ")}` : ""].filter(Boolean).join("\n");
}

/** Monta a investigação nova, ou completa a existente do mesmo chamado sem repetir evidências. */
export function investigacaoDaAnalise(d: DadosAnalise, id: () => string, existente: Investigacao | null = null, agora = new Date()): Investigacao {
  const inv: Investigacao = existente ? { ...existente, evidencias: [...existente.evidencias], versoesResposta: [...existente.versoesResposta] } : novaInvestigacao(id(), agora);
  const preencher = <K extends keyof Investigacao>(k: K, v: Investigacao[K]) => { if (!inv[k] && v) inv[k] = v; };
  preencher("chamado", d.numero);
  preencher("seller", d.conta);
  preencher("marketplace", d.canal ? CANAL_INV[d.canal] ?? d.canal : "");
  preencher("problema", d.assunto);
  preencher("categoria", categoriaDoTema(d.tema, `${d.assunto}\n${d.descricao}`));
  preencher("descricao", d.descricao);
  preencher("pendencias", d.pendencias.map((p) => `- ${p[0].toUpperCase()}${p.slice(1)}`).join("\n"));

  const ev = (e: Partial<Evidencia>) => {
    if (inv.evidencias.some((x) => x.titulo === e.titulo && x.origem === e.origem)) return;
    inv.evidencias.push({ ...novaEvidencia(id(), agora), ...e });
  };
  if (d.numero || d.descricao) ev({ tipo: "salesforce", classe: "direta", titulo: `Chamado ${d.numero}: ${d.assunto}`.trim(), origem: "Salesforce (chamado analisado)", link: d.url, conteudo: d.descricao });
  for (const i of d.vinculadas) ev({ tipo: "jira", classe: "relacionada", titulo: `${i.key} ${i.titulo}`, origem: "Jira (issue vinculada ao chamado)", link: i.url, conteudo: jiraConteudo(i) });
  if (d.bug && !d.vinculadas.some((i) => i.key === d.bug!.key)) ev({ tipo: "jira", classe: "relacionada", titulo: `${d.bug.key} ${d.bug.titulo}`, origem: "Jira (bug parecido pela busca do tema)", link: d.bug.url, conteudo: jiraConteudo(d.bug) });
  if (d.casoParecido) {
    const c = d.casoParecido;
    ev({ tipo: "salesforce", classe: "relacionada", titulo: `Caso parecido ${c.numero}: ${c.assunto}`.trim(), origem: `Salesforce (caso parecido${c.responsavel ? `, responsável ${c.responsavel}` : ""})`, link: c.url, conteudo: c.solucao });
  }
  if (d.artigo) ev({ tipo: "outro", classe: "relacionada", titulo: d.artigo.titulo, origem: "Base de Conhecimento", link: d.artigo.url ?? "", conteudo: "" });

  const resp = d.resposta?.trim();
  if (resp && inv.resposta !== resp) {
    if (inv.resposta) inv.versoesResposta.push({ texto: inv.resposta, em: inv.atualizadaEm ?? inv.criadaEm });
    inv.resposta = resp;
  }
  return inv;
}
