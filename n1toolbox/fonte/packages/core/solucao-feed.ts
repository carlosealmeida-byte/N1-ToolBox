/**
 * Solução registrada num caso: a resposta do analista no feed (e-mail ou comentário). Escolhe o item mais
 * recente do analista responsável (ou, sem ele, o mais recente com texto de verdade) e limpa cabeçalhos de
 * e-mail e a mensagem anterior citada, deixando um texto pronto para copiar.
 */
export interface ItemFeed { autor: string; data: string; corpo: string }

const sem = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
const CABECALHO = /^(de|para|cc|cco|assunto|enviado|enviada|data|from|to|subject|sent|date)\s*:/i;
const CITACAO = /^(em .{4,120} escreveu:?|on .{4,120} wrote:?|-{2,}\s*(mensagem original|original message)\s*-{2,}|_{5,}|de: .+ enviad[ao] em: .+)$/i;
const SISTEMA = /^(sistema|system|automated process|processo automatizado)$/i;

export function limparEmail(corpo: string): string {
  const linhas = corpo.replace(/\r/g, "").split("\n");
  const fim = linhas.findIndex((l) => CITACAO.test(l.trim()));
  return (fim >= 0 ? linhas.slice(0, fim) : linhas)
    .filter((l) => !CABECALHO.test(l.trim()))
    .join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function solucaoDoFeed(feed: ItemFeed[], responsavel = ""): { item: ItemFeed; texto: string } | null {
  const resp = sem(responsavel);
  const util = feed.filter((x) => !SISTEMA.test(x.autor.trim()) && limparEmail(x.corpo).length >= 40);
  const doResponsavel = resp ? util.filter((x) => sem(x.autor).includes(resp) || (sem(x.autor) && resp.includes(sem(x.autor)))) : [];
  const item = doResponsavel[0] ?? util[0];
  return item ? { item, texto: limparEmail(item.corpo) } : null;
}
