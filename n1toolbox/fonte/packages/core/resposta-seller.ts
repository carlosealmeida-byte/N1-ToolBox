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

export interface Resposta { texto: string; fontes: string[]; pendencias: string[]; identificadores: Identificadores }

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

export interface Identificadores { pedidos: string[]; skus: string[] }

/**
 * Pedidos e SKUs citados no chamado (descrição e comentários). SKU: o que vem depois de "SKU" ou um código
 * que mistura letras e números (ex.: AGRU021016, CAM-001), como nas listas de "seguem alguns exemplos".
 */
export function identificadoresDoChamado(texto: string): Identificadores {
  const limpo = texto.replace(/https?:\/\/\S+/g, " ").replace(/\S+@\S+/g, " ");
  const pedidos = new Set<string>();
  const skus = new Set<string>();
  for (const m of limpo.matchAll(/\b\d{4,}-\d{3,}\b|\b\d{8,}\b/g)) pedidos.add(m[0]);
  for (const m of limpo.matchAll(/pedido\s*(?:n[ºo°.]?\s*)?#?\s*(\d{4,})/gi)) pedidos.add(m[1]);
  for (const m of limpo.matchAll(/\bsku\s*[:#-]?\s*([\w.-]{3,})/gi)) if (!/^(s|do|da|de|dos|das|e)$/i.test(m[1])) skus.add(m[1]);
  for (const m of limpo.matchAll(/[A-Za-z0-9][A-Za-z0-9._-]{3,}/g)) {
    const t = m[0].replace(/[._-]+$/, "");
    if (t.length < 4 || !/\d/.test(t) || !/[A-Za-z]/.test(t)) continue;
    if (/^500[A-Za-z0-9]{12,15}$/.test(t)) continue; // ID de caso do Salesforce
    if (/^\d+(h\d*|min|gb|mb|kb|kg|cm|mm|ml|g|un|x|º|o|a)$/i.test(t)) continue; // horário, medida, quantidade
    if (/^(nf-?e|nfs-?e|http|https|www)$/i.test(t)) continue;
    skus.add(t);
  }
  for (const s of skus) if (pedidos.has(s)) skus.delete(s);
  return { pedidos: [...pedidos], skus: [...skus] };
}

/** O que falta no chamado para seguir a análise, pelas regras do assunto. */
export function pendenciasDoChamado(texto: string, assunto?: string, canal?: string): string[] {
  const t = sem(texto);
  const out: string[] = [];
  const ids = identificadoresDoChamado(texto);
  const temPedido = ids.pedidos.length > 0;
  const temSku = ids.skus.length > 0;
  const temPrint = /\b(print|anexo|anexei|anexad|captura|imagem do erro|segue (a )?imagem|em anexo)/.test(t);
  const ondeCanal = canal ? ` ${noCanal(canal)}` : "";
  if (assunto && PEDE_PEDIDO.has(assunto) && !temPedido) out.push(`o número de um pedido afetado${ondeCanal}`);
  if (assunto && PEDE_SKU.has(assunto) && !temSku) out.push(`o SKU de um produto afetado`);
  if (!assunto && !temPedido && !temSku) out.push("o número do pedido ou o SKU do produto afetado");
  if (!temPrint) out.push("um print da tela com a mensagem de erro, se houver");
  return out;
}

/** "AGRU021016, AGRU021004 e AGRU021003" (até 4; acima disso, "e mais N"). */
export function listaCurta(itens: string[], max = 4): string {
  const v = itens.slice(0, max);
  const resto = itens.length - v.length;
  if (resto > 0) return `${v.join(", ")} e mais ${resto}`;
  return v.length > 1 ? `${v.slice(0, -1).join(", ")} e ${v[v.length - 1]}` : v[0] ?? "";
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

/** "Erro de duplicidade TikTok" → "o erro de duplicidade" (sem o nome do canal, que entra depois). */
export function erroDoAssunto(assunto: string, canal?: string): string {
  const m = assunto.match(/\berro\s+(de|ao|na|no|em|do|da)\s+([^,.;:!?()"'\n]{3,50})/i);
  if (!m) return "";
  const canalJunto = sem(canal ?? "").replace(/\s+/g, "");
  const palavras = m[2].trim().split(/\s+/).filter((w) => !(canalJunto && canalJunto.includes(sem(w)) && w.length > 2) && !/^(no|na|do|da)$/i.test(w) || false);
  // corta conectivos soltos no fim ("ao enviar no" → "ao enviar")
  while (palavras.length && /^(no|na|do|da|de|em|ao|o|a|para|pra|pro|com)$/i.test(palavras[palavras.length - 1])) palavras.pop();
  if (!palavras.length) return "";
  return `o erro ${m[1].toLowerCase()} ${palavras.join(" ")}`.replace(/\s+/g, " ").trim();
}

// Contatos que são setores ou caixas de e-mail, não pessoas ("Olá, Sac" soa estranho).
const NAO_PESSOA = /^(sac|suporte|atendimento|financeiro|comercial|contato|loja|equipe|time|marketplaces?|e-?commerce|ti|adm|admin|administrativo|fiscal|log[ií]stica|vendas|compras|estoque|cadastro|operac\w*|faturamento|expedi\w*|n[aã]o|no|noreply|info|geral)$/i;

/** Primeiro nome do contato, em formato de nome ("VINICIUS" → "Vinicius"); vazio se for um setor. */
export function primeiroNome(contato: string): string {
  const p = contato.trim().split(/[\s@._-]+/)[0] ?? "";
  if (p.length < 2 || NAO_PESSOA.test(p) || /\d/.test(p)) return "";
  return p[0].toUpperCase() + p.slice(1).toLowerCase();
}

const FECHADO = /resolv|fechad|conclu|done|closed|corrigid/i;
const ANDAMENTO = /andamento|progress|desenvolv|analis|review|teste|test|fazer|to do|aberto|open|backlog|triag/i;

export function respostaAoSeller(e: EntradaResposta): Resposta {
  const tom = e.tom ?? "formal";
  const fontes: string[] = [];
  const pendencias = pendenciasDoChamado(e.texto, e.assunto, e.canal);
  const ids = identificadoresDoChamado(e.texto);
  const nome = primeiroNome(e.contato ?? "");
  const partes: string[] = [];

  partes.push(tom === "formal" ? `Olá${nome ? `, ${nome}` : ""}, tudo bem?` : `Oi${nome ? `, ${nome}` : ""}! Tudo bem?`);
  const erro = erroDoAssunto(e.texto.split("\n")[0] ?? "", e.canal);
  const doQue = erro || (e.assunto ? ASSUNTO_FRASE[e.assunto] ?? e.assunto.toLowerCase() : "");
  const sobre = doQue ? ` sobre ${doQue}${e.canal ? ` ${noCanal(e.canal)}` : ""}` : e.canal ? ` sobre a integração ${noCanal(e.canal)}` : "";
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
  else {
    // Sem caso, bug ou artigo: mostra que o chamado foi lido, citando os exemplos que o seller mandou.
    const ex = ids.skus.length ? `os SKUs que você enviou (${listaCurta(ids.skus)})` : ids.pedidos.length ? `os pedidos que você enviou (${listaCurta(ids.pedidos)})` : "";
    partes.push(ex
      ? (tom === "formal" ? `Já estamos analisando ${ex}.` : `Já estamos olhando ${ex}.`)
      : (tom === "formal" ? "Já estamos analisando a situação." : "Já estamos olhando o que aconteceu."));
  }
  if (e.artigo) fontes.push(`Documentação: ${e.artigo}`);

  // Com um caminho de solução, o que falta só é pedido se o problema continuar.
  const temCaminho = partes.length > 2 && !/^Já estamos (analisando|olhando)/.test(partes[partes.length - 1]) && !/time responsável/.test(partes[partes.length - 1]);
  if (pendencias.length) {
    const lista = pendencias.map((p) => `- ${p[0].toUpperCase()}${p.slice(1)}`).join("\n");
    const pedido = temCaminho
      ? (tom === "formal" ? "Se depois disso a situação continuar, pode nos enviar" : "Se continuar, manda pra gente")
      : (tom === "formal" ? "Para seguirmos com a análise, pode nos enviar" : "Pra gente seguir, consegue mandar");
    partes.push(`${pedido}:\n${lista}`);
  }
  partes.push(tom === "formal" ? "Ficamos à disposição." : "Qualquer coisa, é só chamar!");
  if (!fontes.length) fontes.push("Só o texto do chamado (nenhum caso, bug ou artigo parecido)");
  return { texto: partes.join("\n\n"), fontes, pendencias, identificadores: ids };
}
