/**
 * Troca de e-mails dos casos da base: os casos PLUGG.TO são atendidos por e-mail (Feed → Email), então a
 * resposta que resolveu o caso costuma estar no e-mail do analista, não num campo do relatório.
 * A extensão lê os e-mails (página clássica do Salesforce, com a sessão do analista) e aqui eles viram uma
 * conversa curta: a pergunta do seller e as respostas do time, sem cabeçalhos, citações nem respostas automáticas.
 * Tudo local, sem IA: a Análise usa a conversa para achar casos parecidos e sugerir a resposta já dada.
 */
import { limparEmail } from "./solucao-feed";
import type { CasoBase } from "./casos-base";

export interface EmailCaso { autor: string; de?: string; data: string; assunto?: string; corpo: string; entrada?: boolean }
export interface RespostaCaso { autor: string; data: string; texto: string }
export interface ConversaCaso {
  id: string; numero: string; coletadoEm: string; emails: number;
  pergunta: string; respostas: RespostaCaso[];
  semEmails?: boolean; semId?: boolean; outraUnidade?: boolean;
  /** Status do caso quando os e-mails foram lidos: se mudar (ex.: estava aberto e fechou), lê de novo. */
  statusColeta?: string;
}

const MAX_PERGUNTA = 2000;
const MAX_RESPOSTA = 2500;
const MAX_RESPOSTAS = 3;

// Respostas automáticas e avisos do sistema não ensinam nada sobre como o caso foi resolvido.
const AUTOMATICA = /(recebemos (a |sua |seu )?(solicita|mensagem|e-?mail|chamado)|n[aã]o responda (a )?este|resposta autom[aá]tica|mensagem autom[aá]tica|e-?mail autom[aá]tico|pesquisa de satisfa|avalie (o |nosso )?atendimento|seu (chamado|caso|protocolo) (n[uú]mero |n[º°] ?)?\d* ?(foi )?(aberto|registrado|encerrado|fechado)|out of office|fora do escrit[oó]rio|automatic reply)/i;
// Quem é do time (Linx / Plugg.to): o resto é o seller.
const DO_TIME = /@(linx\.com\.br|plugg\.to|pluggto\.com\.br|totvs\.com\.br)\b|atendimento plugg|suporte plugg|plugg\.?to rc/i;

const sem = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

/** "07/12/2026 09:28" (ou ISO) → número para ordenar; sem data fica no começo. */
export function quandoFoi(data: string): number {
  const br = String(data).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:[ ,]+(\d{1,2}):(\d{2}))?/);
  if (br) return Date.UTC(+br[3], +br[2] - 1, +br[1], +(br[4] ?? 0), +(br[5] ?? 0));
  const iso = Date.parse(data);
  return Number.isFinite(iso) ? iso : 0;
}

/** O e-mail é do seller (entrada) ou do time? Usa a caixa "Entrada" do Salesforce e, sem ela, o remetente. */
export function ehDoSeller(e: EmailCaso, responsavel = ""): boolean {
  if (e.entrada) return true;
  const quem = `${e.autor} ${e.de ?? ""}`;
  const resp = sem(responsavel);
  if (resp && sem(e.autor) && (sem(e.autor).includes(resp) || resp.includes(sem(e.autor)))) return false;
  return !DO_TIME.test(quem);
}

/** Pergunta do seller + até 3 respostas do time (as últimas, que costumam ser a solução). */
export function resumirConversa(emails: EmailCaso[], caso: { id?: string; numero?: string; responsavel?: string }, agora = new Date()): ConversaCaso {
  const ordem = [...emails].sort((a, b) => quandoFoi(a.data) - quandoFoi(b.data));
  const algumMarcado = ordem.some((e) => e.entrada);
  const util = ordem.map((e) => ({ e, texto: limparEmail(e.corpo) })).filter((x) => x.texto.length >= 40 && !AUTOMATICA.test(x.texto.slice(0, 400)));
  // Sem a caixa "Entrada" em nenhum e-mail: decide pelo remetente.
  const doSeller = (e: EmailCaso) => (algumMarcado ? Boolean(e.entrada) : ehDoSeller(e, caso.responsavel));
  const pergunta = util.find((x) => doSeller(x.e))?.texto ?? "";
  const respostas = util.filter((x) => !doSeller(x.e)).slice(-MAX_RESPOSTAS)
    .map((x) => ({ autor: x.e.autor, data: x.e.data, texto: x.texto.slice(0, MAX_RESPOSTA) }));
  return {
    id: caso.id ?? "", numero: caso.numero ?? "", coletadoEm: agora.toISOString(), emails: emails.length,
    pergunta: pergunta.slice(0, MAX_PERGUNTA), respostas, ...(emails.length ? {} : { semEmails: true }),
  };
}

/** Chave da conversa (a mesma da base de casos): número do caso ou, sem ele, o ID. */
export const chaveConversa = (c: { numero?: string; id?: string }) => (c.numero || c.id || "").trim();

/** Texto da conversa que entra na busca por casos parecidos. */
export function textoDaConversa(c?: ConversaCaso): string {
  if (!c) return "";
  return [c.pergunta, ...c.respostas.map((r) => r.texto)].filter(Boolean).join("\n");
}

/** A resposta do time que resolveu (a última), pronta para a sugestão. */
export function respostaFinal(c?: ConversaCaso): RespostaCaso | null {
  return c?.respostas.length ? c.respostas[c.respostas.length - 1] : null;
}

/**
 * Casos da base que ainda não tiveram os e-mails lidos: primeiro os fechados (onde está a resposta que
 * resolveu) e os mais recentes. Caso sem número e sem ID não dá para abrir.
 */
export function precisaLer(c: CasoBase, conv?: ConversaCaso): boolean {
  if (!chaveConversa(c)) return false;
  if (!conv) return true;
  // Já lido: só de novo se o caso mudou de status depois (chegaram e-mails novos). Conversa antiga sem o status fica.
  return conv.statusColeta !== undefined && !conv.outraUnidade && conv.statusColeta !== c.status;
}

export function casosParaColetar(casos: CasoBase[], conversas: Record<string, ConversaCaso>, limite = 10): CasoBase[] {
  const fechado = (c: CasoBase) => /fechad|resolvid|conclu|encerrad|closed|solved/i.test(c.status);
  const data = (c: CasoBase) => quandoFoi(c.fechamento || c.abertura);
  return casos.filter((c) => precisaLer(c, conversas[chaveConversa(c)]))
    .sort((a, b) => Number(fechado(b)) - Number(fechado(a)) || data(b) - data(a))
    .slice(0, limite);
}

/** Quantos casos da base já têm a conversa lida e quantos têm resposta do time. */
export function progressoConversas(casos: CasoBase[], conversas: Record<string, ConversaCaso>) {
  let lidos = 0, comResposta = 0, faltam = 0;
  for (const c of casos) {
    const conv = conversas[chaveConversa(c)];
    if (precisaLer(c, conv)) faltam++;
    if (!conv) continue;
    lidos++;
    if (conv.respostas.length) comResposta++;
  }
  return { total: casos.length, lidos, comResposta, faltam };
}

/** "1 h 20 min", "12 min", "menos de 1 min". */
export function formatarDuracao(ms: number): string {
  const min = Math.round(ms / 60_000);
  if (ms < 60_000) return "menos de 1 min";
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), r = min % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}
