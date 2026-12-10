/**
 * Motor de correlação.
 *
 * 1. Salesforce × Jira: relaciona o chamado às issues e diz a ORIGEM de cada relação, em ordem de força:
 *    link explícito (campo/URL /browse/), ID citado no chamado, referência em comentário/e-mail e, por último,
 *    correspondência sugerida pela busca (título parecido). Sugerida nunca é confirmada.
 * 2. Chamado × investigações anteriores do N1 Toolbox: compara a "assinatura técnica" (códigos, IDs, endpoints,
 *    exceções, issues) e, só como complemento, o texto. Níveis: exata, forte, provável, fraca.
 *    Semelhança não é prova de causa comum: o analista confirma ou descarta cada associação.
 */
import { doTipo } from "./evidencias";
import type { Correspondencia, Evidencia, NivelCorrespondencia, Registro, Relacao } from "./modelo";

const sem = (s: string) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

const STOP = new Set(("para com que uma um dos das nao pois esta seller cliente favor pelo pela mais quando onde como sobre apos entre ainda tambem "
  + "estamos estao enfrentando problema problemas hoje ontem desde gostaria preciso verificar ajuda urgente segue abaixo todos todas alguns "
  + "isso essa esse nossa nosso voces empresa loja ficou fica estava tenho temos acontece nenhum agora caso chamado erro the and for with from this that").split(" "));

export function palavras(texto: string): Set<string> {
  return new Set(sem(texto).split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !STOP.has(w) && !/^\d+$/.test(w)));
}

/** Similaridade de Jaccard entre dois textos (0 a 1). */
export function similaridade(a: string, b: string): number {
  const x = palavras(a), y = palavras(b);
  if (!x.size || !y.size) return 0;
  let comum = 0;
  for (const w of x) if (y.has(w)) comum++;
  return comum / (x.size + y.size - comum);
}

/* ---------- Salesforce × Jira ---------- */

export interface SugestaoJira { key: string; titulo: string; status: string; url?: string }

export function relacoesJira(chamado: Registro | null, evidencias: Evidencia[], issues: Registro[], sugestoes: SugestaoJira[] = []): Relacao[] {
  const de = chamado?.chave || chamado?.id || "";
  const porChave = new Map(issues.map((i) => [i.chave, i]));
  const rel = new Map<string, Relacao>();
  const add = (r: Relacao) => { if (!rel.has(r.para)) rel.set(r.para, r); };
  const dados = (k: string) => {
    const i = porChave.get(k);
    return i ? { titulo: i.titulo, status: i.status, categoriaStatus: i.categoriaStatus, url: i.url } : {};
  };
  for (const l of chamado?.links ?? [])
    add({ de, para: l.chave, fonte: "jira", origem: "link_explicito", confirmada: true, motivo: `Link no chamado (${l.tipo}).`, ...dados(l.chave) });
  for (const e of doTipo(evidencias, "jira_key").filter((x) => x.fonte === "salesforce" || x.fonte === "manual")) {
    const comentario = /^(comentario|email)\[/.test(e.campo);
    add({
      de, para: e.valor, fonte: "jira", origem: e.extra?.explicito ? "link_explicito" : comentario ? "referencia_comentario" : "id_encontrado", confirmada: true,
      motivo: `${e.extra?.explicito ? "Link" : "Chave"} citado em ${e.campo} (${e.id}).`, ...dados(e.valor),
    });
  }
  // Issues ligadas às issues já relacionadas (links do próprio Jira) entram como relação de segundo grau.
  for (const i of issues) if (rel.has(i.chave))
    for (const l of i.links) if (!rel.has(l.chave))
      add({ de, para: l.chave, fonte: "jira", origem: "link_explicito", confirmada: true, motivo: `Vinculada a ${i.chave} no Jira (${l.tipo || "link"}).`, status: l.status, ...dados(l.chave) });
  // Sugestões da busca por assunto: nunca confirmadas; só as que têm alguma semelhança de texto.
  const base = `${chamado?.titulo ?? ""} ${chamado?.descricao ?? ""}`;
  for (const s of sugestoes) {
    if (rel.has(s.key)) continue;
    const sim = similaridade(base, s.titulo);
    if (sim < 0.08) continue;
    const i = porChave.get(s.key);
    add({ de, para: s.key, fonte: "jira", origem: "sugerida", confirmada: false, motivo: `Sugerida pela busca: título ${Math.round(sim * 100)}% parecido. Não confirmada.`,
      titulo: s.titulo, status: s.status, url: s.url, categoriaStatus: i?.categoriaStatus });
  }
  const ordem = { link_explicito: 0, id_encontrado: 1, referencia_comentario: 2, sugerida: 3 };
  return [...rel.values()].sort((a, b) => ordem[a.origem] - ordem[b.origem]);
}

/* ---------- Assinatura técnica e histórico ---------- */

export interface Assinatura {
  http: string[]; codigos: string[]; excecoes: string[]; endpoints: string[]; transacoes: string[]; jira: string[]; sistemas: string[]; frames: string[];
  texto: string;
}

const norm = (l: string[]) => [...new Set(l.map((x) => sem(x).trim()).filter(Boolean))];
const rota = (endpoint: string) => sem(endpoint).replace(/https?:\/\/[^/]+/, "").replace(/\?.*$/, "").replace(/\/\d+(?=\/|$)/g, "/:id");

export function assinatura(evidencias: Evidencia[], titulo = "", descricao = ""): Assinatura {
  const v = (...t: Evidencia["tipo"][]) => doTipo(evidencias, ...t).map((e) => e.valor);
  return {
    http: norm(v("http_error")),
    codigos: norm(v("codigo_aplicacao")),
    excecoes: norm(doTipo(evidencias, "excecao").map((e) => String(e.extra?.classe ?? e.valor.split(":")[0]))),
    endpoints: norm(v("endpoint").map(rota)),
    transacoes: norm(v("id_transacao", "id_requisicao", "pedido")),
    jira: norm(v("jira_key")),
    sistemas: norm(v("sistema")),
    frames: norm(doTipo(evidencias, "stack_frame").map((e) => `${e.extra?.classe ?? ""}.${e.extra?.metodo ?? ""}`)),
    texto: `${titulo}\n${descricao}`.slice(0, 4000),
  };
}

/** Investigação anterior como o motor de correlação precisa (vem da base de conhecimento). */
export interface CasoAnterior {
  id: string; chamado: string; data: string; problema: string; diagnostico: string; solucao: string; resultado: string;
  assinatura: Assinatura; decisoes?: Record<string, "confirmada" | "descartada">;
}

const comum = (a: string[], b: string[]) => a.filter((x) => b.includes(x));

/** Compara a assinatura atual com cada investigação anterior. Correspondência exata primeiro; texto só complementa. */
export function correlacionarHistorico(atual: Assinatura, anteriores: CasoAnterior[], ignorarChamado = "", limite = 8): Correspondencia[] {
  const out: Correspondencia[] = [];
  for (const c of anteriores) {
    if (ignorarChamado && c.chamado === ignorarChamado) continue;
    const a = c.assinatura;
    const motivos: string[] = [];
    let pontos = 0;
    const tx = comum(atual.transacoes, a.transacoes);
    if (tx.length) { pontos += 60; motivos.push(`mesmo ID (${tx.slice(0, 2).join(", ")})`); }
    const jira = comum(atual.jira, a.jira);
    if (jira.length) { pontos += 40; motivos.push(`mesma issue (${jira.join(", ").toUpperCase()})`); }
    const ex = comum(atual.excecoes, a.excecoes);
    if (ex.length) { pontos += 25; motivos.push(`mesma exceção (${ex[0]})`); }
    const fr = comum(atual.frames, a.frames);
    if (fr.length) { pontos += 20; motivos.push(`mesmo ponto do código (${fr[0]})`); }
    const cod = comum(atual.codigos, a.codigos);
    if (cod.length) { pontos += 25; motivos.push(`mesmo código de erro (${cod.join(", ")})`); }
    const ep = comum(atual.endpoints, a.endpoints);
    if (ep.length) { pontos += 20; motivos.push(`mesmo endpoint (${ep[0]})`); }
    const http = comum(atual.http, a.http);
    if (http.length) { pontos += 10; motivos.push(`mesmo status (${http.join(", ").toUpperCase()})`); }
    const sis = comum(atual.sistemas, a.sistemas);
    if (sis.length) { pontos += 5; motivos.push(`mesmo sistema (${sis.join(", ")})`); }
    const sim = similaridade(atual.texto, a.texto);
    if (sim >= 0.15) { pontos += Math.round(sim * 30); motivos.push(`texto ${Math.round(sim * 100)}% parecido`); }
    const tecnico = pontos - (sim >= 0.15 ? Math.round(sim * 30) : 0);
    let nivel: NivelCorrespondencia | null = null;
    if (tx.length || (jira.length && (ex.length || cod.length || ep.length))) nivel = "exata";
    else if (tecnico >= 40) nivel = "forte";
    else if (tecnico >= 15 && sim >= 0.15) nivel = "provavel";
    else if (sim >= 0.25 || tecnico >= 15) nivel = "fraca";
    if (!nivel) continue;
    out.push({
      id: c.id, chamado: c.chamado, nivel, pontuacao: pontos, motivos, problema: c.problema, diagnostico: c.diagnostico, solucao: c.solucao,
      resultado: c.resultado, data: c.data, jira: a.jira.map((j) => j.toUpperCase()), decisao: c.decisoes?.[c.id] ?? "pendente",
    });
  }
  const ordem: Record<NivelCorrespondencia, number> = { exata: 0, forte: 1, provavel: 2, fraca: 3 };
  return out.sort((x, y) => ordem[x.nivel] - ordem[y.nivel] || y.pontuacao - x.pontuacao).slice(0, limite);
}

export const NIVEIS: Record<NivelCorrespondencia, string> = {
  exata: "Correspondência exata (mesmo ID ou mesma issue com o mesmo erro)",
  forte: "Correspondência forte (mesmos códigos/exceção/endpoint)",
  provavel: "Correspondência provável (sinais técnicos parecidos + texto)",
  fraca: "Correspondência fraca (só texto ou um sinal técnico genérico)",
};
