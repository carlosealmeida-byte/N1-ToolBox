/**
 * Sugestão de resposta ao seller, montada por regras (sem IA).
 * Primeiro levanta o que se sabe e o que falta; só depois monta a mensagem.
 * Regras do texto: não afirmar correção sem confirmação do Jira, não dizer que o time está atuando sem issue
 * vinculada ao chamado, não prometer prazo, pedir o que falta (pedido, SKU, print) em vez de supor.
 */

export type Tom = "formal" | "proximo";

export interface BugResposta { key: string; status: string; versoes: string[]; resolucao?: string; vinculado: boolean }

export interface EntradaResposta {
  /** assunto + descrição do chamado (o que o seller informou) */
  texto: string;
  /** nome de quem abriu o chamado, se houver */
  contato?: string;
  /** assunto principal pelo tema (ex.: "Nota fiscal") */
  assunto?: string;
  canal?: string;
  /** solução registrada num caso parecido já fechado (e-mail completo do analista) */
  solucao?: string;
  casoReferencia?: string;
  bug?: BugResposta;
  artigo?: string;
  tom?: Tom;
}

export interface Resposta { texto: string; fontes: string[]; pendencias: string[] }

const sem = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

const FEMININOS = /shopee|amazon|magalu|netshoes|dafiti|shein|americanas|casas bahia/i;
/** "no Mercado Livre", "na Shopee". */
export const noCanal = (canal: string) => `${FEMININOS.test(canal) ? "na" : "no"} ${canal}`;

const ASSUNTO_FRASE: Record<string, string> = {
  "Nota fiscal": "a nota fiscal", Pedidos: "os pedidos", Estoque: "o estoque", "Preço": "o preço", "Anúncios e produtos": "os anúncios",
  "Envio e etiqueta": "o envio", "Cancelamento e devolução": "o cancelamento", "Conexão e token": "a conexão da conta", Imagens: "as imagens",
};

const PEDE_PEDIDO = new Set(["Pedidos", "Nota fiscal", "Envio e etiqueta", "Cancelamento e devolução"]);
const PEDE_SKU = new Set(["Anúncios e produtos", "Estoque", "Preço", "Imagens"]);

/** O que falta no chamado para seguir a análise, pelas regras do assunto. */
export function pendenciasDoChamado(texto: string, assunto?: string, canal?: string): string[] {
  const t = sem(texto);
  const out: string[] = [];
  const temPedido = /\b\d{8,}\b|\b\d{4,}-\d{3,}\b|pedido\s*(n[ºo°.]?\s*)?#?\s*\d{4,}/.test(t);
  const temSku = /\bsku\s*[:#-]?\s*[\w-]{3,}/.test(t);
  const temPrint = /\b(print|anexo|anexei|anexad|captura|imagem do erro|segue (a )?imagem|em anexo)/.test(t);
  const ondeCanal = canal ? ` ${noCanal(canal)}` : "";
  if (assunto && PEDE_PEDIDO.has(assunto) && !temPedido) out.push(`o número de um pedido afetado${ondeCanal}`);
  if (assunto && PEDE_SKU.has(assunto) && !temSku) out.push(`o SKU de um produto afetado`);
  if (!assunto && !temPedido && !temSku) out.push("o número do pedido ou o SKU do produto afetado");
  if (!temPrint) out.push("um print da tela com a mensagem de erro, se houver");
  return out;
}

const SAUDACAO = /^(ol[aá]|oi|bom dia|boa tarde|boa noite|prezad[oa]s?|caro|cara)(?![a-zà-ú])/i;
const DESPEDIDA = /^(atenciosamente|att\.?|abra[cç]os?|fico [aà] disposi[çc][ãa]o|ficamos [aà] disposi[çc][ãa]o|qualquer d[uú]vida|estamos [aà] disposi[çc][ãa]o|obrigad[oa]|um abra[cç]o|cordialmente)(?![a-zà-ú])/i;

/** Tira saudação e despedida do e-mail do caso parecido, para encaixar só a orientação. */
export function miolo(email: string): string {
  const linhas = email.replace(/\r/g, "").split("\n");
  while (linhas.length && (!linhas[0].trim() || SAUDACAO.test(linhas[0].trim()) && linhas[0].trim().length < 80)) linhas.shift();
  const fim = linhas.findIndex((l) => DESPEDIDA.test(l.trim()));
  const corpo = fim >= 0 ? linhas.slice(0, fim) : linhas;
  return corpo.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

const FECHADO = /resolv|fechad|conclu|done|closed|corrigid/i;
const ANDAMENTO = /andamento|progress|desenvolv|analis|review|teste|test|fazer|to do|aberto|open|backlog|triag/i;

export function respostaAoSeller(e: EntradaResposta): Resposta {
  const tom = e.tom ?? "formal";
  const fontes: string[] = [];
  const pendencias = pendenciasDoChamado(e.texto, e.assunto, e.canal);
  const nome = (e.contato ?? "").trim().split(/\s+/)[0] ?? "";
  const partes: string[] = [];

  partes.push(tom === "formal" ? `Olá${nome ? `, ${nome}` : ""}, tudo bem?` : `Oi${nome ? `, ${nome}` : ""}! Tudo bem?`);
  const sobre = e.assunto ? ` sobre ${ASSUNTO_FRASE[e.assunto] ?? e.assunto.toLowerCase()}${e.canal ? ` ${noCanal(e.canal)}` : ""}` : e.canal ? ` sobre a integração ${noCanal(e.canal)}` : "";
  partes.push(tom === "formal" ? `Agradecemos o contato${sobre}.` : `Obrigado por falar com a gente${sobre}.`);

  const bug = e.bug;
  const corrigido = !!bug && (bug.versoes.length > 0 || FECHADO.test(`${bug.status} ${bug.resolucao ?? ""}`));
  const solucao = e.solucao ? miolo(e.solucao) : "";

  const textoCorrecao = () => {
    fontes.push(`Jira ${bug!.key}${bug!.vinculado ? " vinculado ao chamado" : ""} (${bug!.status}${bug!.versoes.length ? `, corrigido em ${bug!.versoes.join(", ")}` : ""})`);
    partes.push(bug!.vinculado
      ? "Foi liberada uma correção para esse comportamento. Pode verificar se a situação ainda acontece? Se continuar, nos avise que seguimos com a análise."
      : "Foi liberada uma correção para um comportamento parecido com o que você relatou. Pode verificar se a situação ainda acontece? Se continuar, nos avise que seguimos com a análise.");
  };
  // Ordem: issue vinculada ao chamado (fato) > solução validada em caso parecido > bug parecido corrigido (hipótese).
  if (bug?.vinculado && corrigido) textoCorrecao();
  else if (bug?.vinculado && ANDAMENTO.test(bug.status)) {
    fontes.push(`Jira ${bug.key} vinculado ao chamado (${bug.status})`);
    partes.push("Encaminhamos o caso para o time responsável, que está analisando o comportamento. Assim que tivermos um retorno, entramos em contato.");
  } else if (solucao) {
    fontes.push(`Solução do caso parecido${e.casoReferencia ? ` ${e.casoReferencia}` : ""}`);
    partes.push(tom === "formal" ? "Pelo que analisamos, a orientação para esse caso é a seguinte:" : "Pelo que vimos, dá para resolver assim:");
    partes.push(solucao);
  } else if (bug && corrigido) textoCorrecao();
  else partes.push(tom === "formal" ? "Já estamos analisando a situação." : "Já estamos olhando o que aconteceu.");
  if (e.artigo) fontes.push(`Documentação: ${e.artigo}`);

  // Com um caminho de solução, o que falta só é pedido se o problema continuar.
  const temCaminho = partes.length > 2 && !/^Já estamos/.test(partes[partes.length - 1]) && !/time responsável/.test(partes[partes.length - 1]);
  if (pendencias.length) {
    const lista = pendencias.map((p) => `- ${p[0].toUpperCase()}${p.slice(1)}`).join("\n");
    const pedido = temCaminho
      ? (tom === "formal" ? "Se depois disso a situação continuar, pode nos enviar" : "Se continuar, manda pra gente")
      : (tom === "formal" ? "Para seguirmos com a análise, pode nos enviar" : "Pra gente seguir, consegue mandar");
    partes.push(`${pedido}:\n${lista}`);
  }
  partes.push(tom === "formal" ? "Ficamos à disposição." : "Qualquer coisa, é só chamar!");
  if (!fontes.length) fontes.push("Só o texto do chamado (nenhum caso, bug ou artigo parecido)");
  return { texto: partes.join("\n\n"), fontes, pendencias };
}
