/**
 * Busca no Elastic em linguagem natural (Ferramentas > Busca no Elastic).
 *
 * O analista escreve o que quer ("pedido 123 do seller loja-x com erro de estoque ontem à tarde") e estas regras
 * separam o pedido, o seller, o SKU, o período, o nível e as palavras soltas. Com isso montam:
 * - a consulta KQL, para colar ou abrir no Discover do Kibana;
 * - a consulta do Elasticsearch (_search), que o motor executa só para ler.
 * Tudo por regras, sem IA: nada do texto sai do computador além da própria consulta ao Elastic.
 */

export interface CamposElastic {
  /** campo de data/hora dos documentos */
  tempo: string;
  /** campo com o texto principal do log (mostrado na lista) */
  mensagem: string;
  /** campos onde procurar cada tipo de identificador; vazio = procura em todos os campos */
  pedido: string[];
  seller: string[];
  sku: string[];
  /** campo do nível do log (ex.: log.level); vazio = procura as palavras de erro no texto */
  nivel: string;
  /** campo com a URL chamada (ex.: url); vazio = procura a URL em todos os campos */
  url: string;
  /** campo do método HTTP (ex.: method) */
  metodo: string;
  /** campo que diz se a chamada deu certo (ex.: success): "com erro" vira success:false */
  sucesso: string;
  /** campo do canal/aplicativo (ex.: app, com valores como mercadolivre-v2) */
  canal: string;
}

export const CAMPOS_PADRAO: CamposElastic = { tempo: "@timestamp", mensagem: "message", pedido: [], seller: [], sku: [], nivel: "", url: "", metodo: "", sucesso: "", canal: "" };

/** Kibana da Plugg.to (logs.internal.plugg.to, data view "All logs"): o seller é o user_id e cada log é uma chamada de API. */
export const PRESET_PLUGG = {
  url: "https://logs.internal.plugg.to",
  dataView: "discover-observability-solution-all-logs",
  campos: { ...CAMPOS_PADRAO, mensagem: "returned", seller: ["user_id"], url: "url", metodo: "method", sucesso: "success", canal: "app" } as CamposElastic,
};

export type Nivel = "erro" | "aviso";

export interface Periodo {
  de: Date;
  ate: Date;
  rotulo: string;
}

export interface Interpretacao {
  pedidos: string[];
  sellers: string[];
  skus: string[];
  /** URLs coladas no texto (procuradas exatamente) */
  urls: string[];
  /** canais citados: `valor` é o app exato (ex.: mercadolivre-v2); sem valor, procura o app que contém `nome` */
  canais: { nome: string; valor?: string }[];
  /** palavras que só descrevem o que o analista quer e não são procuradas (ex.: "atualização") */
  ignoradas: string[];
  /** métodos HTTP escritos em maiúsculas (GET, POST, PUT...) */
  metodos: string[];
  /** números soltos (6+ dígitos) que não vieram depois de "pedido", "seller" ou "sku" */
  ids: string[];
  /** palavras soltas, cada uma com os sinônimos procurados junto (ex.: estoque → stock) */
  termos: { palavra: string; variantes: string[] }[];
  frases: string[];
  excluir: string[];
  nivel?: Nivel;
  periodo: Periodo;
  /** avisos para o analista (ex.: período reduzido ao máximo permitido) */
  avisos: string[];
}

export const PERIODO_MAXIMO_DIAS = 31;
const HORA = 3_600_000;
const DIA = 24 * HORA;

export const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Palavras que só ligam a frase. */
const VAZIAS = new Set(
  ("a o as os um uma uns umas de da do das dos d em no na nos nas num numa para pra pro por pelo pela pelos pelas com e ou " +
    "que se me mim eu quero queria preciso procura procurar procure busca buscar busque pesquisa pesquisar pesquise ache achar acha " +
    "encontre encontrar mostra mostrar mostre traga trazer ver veja log logs registro registros evento eventos tudo todos todas " +
    "sobre referente relacionado relacionados aconteceu deu teve houve foi ha tem algum alguma alguns algumas qual quais onde quando " +
    "esse essa este esta isso aquele aquela ai la aqui entre ate desde depois antes hoje ontem anteontem agora manha tarde noite madrugada " +
    "ultima ultimo ultimas ultimos semana mes dia dias hora horas minuto minutos min h hs as mais menos elastic kibana and or not").split(" "),
);

/** Palavras que vêm depois de "seller"/"loja" e não são o nome dele. */
const NAO_SAO_NOMES = new Set(("nao reclamou reclama informou informa diz disse relata relatou pediu pede falou fala esta estava " +
  "ta tava teve tem possui precisa quer integrou integra cancelou vendeu enviou recebeu abriu entrou").split(" "));

/** Palavras que indicam nível; com campo de nível configurado viram filtro, sem ele viram busca no texto. */
const PALAVRAS_ERRO = ["erro", "erros", "error", "errors", "falha", "falhas", "falhou", "exception", "excecao", "excecoes", "exceptions"];
const PALAVRAS_AVISO = ["aviso", "avisos", "warning", "warnings", "warn", "alerta", "alertas"];
export const NIVEIS_ELASTIC: Record<Nivel, string[]> = { erro: ["error", "ERROR", "err", "fatal", "critical"], aviso: ["warn", "warning", "WARN", "WARNING"] };
const TEXTO_NIVEL: Record<Nivel, string[]> = { erro: ["error", "erro", "exception", "falha"], aviso: ["warning", "warn", "aviso"] };

/** Os logs costumam estar em inglês: cada palavra comum do suporte procura também o equivalente. */
const SINONIMOS: Record<string, string[]> = {
  estoque: ["stock", "inventory"], preco: ["price"], precos: ["price"], imagem: ["image"], imagens: ["image"], foto: ["image"],
  frete: ["shipping", "freight"], envio: ["shipping"], entrega: ["delivery"], rastreio: ["tracking"], rastreamento: ["tracking"],
  cancelamento: ["cancel", "cancelled", "canceled"], cancelado: ["cancelled", "canceled"], cancelar: ["cancel"],
  "nota fiscal": ["invoice", "nfe"], nf: ["invoice", "nfe"], nfe: ["invoice"], fatura: ["invoice"],
  produto: ["product"], produtos: ["product"], anuncio: ["listing"], anuncios: ["listing"],
  pagamento: ["payment"], pago: ["paid"], categoria: ["category"],
  atributo: ["attribute"], atributos: ["attribute"], variacao: ["variation"], variacoes: ["variation"],
  "nao autorizado": ["unauthorized", "401"], autenticacao: ["unauthorized", "auth"],
  "limite de requisicoes": ["rate limit", "429"], lentidao: ["timeout"],
  integracao: ["integration", "sync"], sincronizacao: ["sync"], webhook: ["notification"], notificacao: ["notification", "webhook"],
};

/**
 * Canais conhecidos e como aparecem no campo de app dos logs da Plugg.to. Com `app`, procura esse valor exato;
 * sem ele, procura o app que contém o nome (ex.: app:*shopee*).
 */
const CANAIS: { re: string; nome: string; app?: string }[] = [
  { re: "mercado ?livre|meli", nome: "mercadolivre", app: "mercadolivre-v2" },
  { re: "magazine luiza|magalu", nome: "magalu" },
  { re: "via varejo|casas bahia", nome: "viavarejo" },
  { re: "madeira ?madeira", nome: "madeiramadeira" },
  { re: "leroy ?merlin", nome: "leroy" },
  ...["shopee", "amazon", "americanas", "netshoes", "dafiti", "carrefour", "shein", "tiktok", "kabum", "olist", "centauro", "renner",
    "riachuelo", "bling", "tiny", "omie", "vtex", "tray", "nuvemshop", "shopify", "woocommerce", "magento", "anymarket"].map((n) => ({ re: n, nome: n })),
];

/** Valores do campo app vistos no Kibana da Plugg.to (lista parcial; o campo aceita qualquer valor). */
export const APPS_PLUGG = ["mercadolivre-v2", "shopee", "amazon-v2", "amazonv2", "magalu", "tiktok-shop", "tiktokshop", "shein", "shopify",
  "dafiti", "decathlon", "carrefour", "centauroV2", "cnovav2", "belezanaweb", "belezanaweb-pro", "belezanaweb-v2", "bling", "conectala",
  "correiosv2", "drogaraia", "drogariapacheco", "drogariasaopaulo", "drogariavenancio", "adegaonline", "amaro", "antesdemim", "ativostore",
  "babadotop", "baianao", "bancointer", "bradescoshop", "bravium", "brinquedolivre", "cassol", "cea", "colombo", "coopera", "shafa",
  "shop-gb", "shophub", "adminv2", "api", "api-image"];

/** Junta o app escolhido na lista à interpretação do texto (sem repetir). */
export function comApp(i: Interpretacao, app: string): Interpretacao {
  const v = app.trim();
  if (!v || i.canais.some((c) => c.valor === v)) return i;
  return { ...i, canais: [...i.canais.filter((c) => c.valor), { nome: v, valor: v }] };
}

/** Palavras que dizem o que o analista quer, mas não costumam estar escritas no log. */
const SO_INTENCAO = new Set(("atualizacao atualizacoes atualizar atualizou atualizada atualizado consulta consultar chamada chamadas " +
  "requisicao requisicoes envio enviar enviou retorno retornou problema problemas").split(" "));

const ID = String.raw`[A-Za-z0-9][A-Za-z0-9._\-/@]*`;
const LISTA = String.raw`${ID}(?:\s*(?:,|\be\b|\bou\b)\s*${ID})*`;

function inicioDoDia(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}
const comHora = (d: Date, h: number, m = 0) => {
  const x = new Date(d);
  x.setHours(h, m, 0, 0);
  return x;
};
const dd = (n: number) => String(n).padStart(2, "0");
const hm = (d: Date) => `${dd(d.getHours())}:${dd(d.getMinutes())}`;
export const formatarDataHora = (d: Date) => `${dd(d.getDate())}/${dd(d.getMonth() + 1)} ${hm(d)}`;

/** Tira do texto o trecho que casou, para não virar palavra solta depois. */
function tirar(texto: string, re: RegExp, cada: (grupos: string[]) => boolean | void): string {
  return texto.replace(re, (...args) => {
    const grupos = args.slice(0, -2).map((x) => (x == null ? "" : String(x)));
    return cada(grupos) === false ? grupos[0] : " ";
  });
}

function separarLista(s: string): string[] {
  return s.split(/\s*(?:,|\be\b|\bou\b)\s*/i).map((x) => x.trim().replace(/[.,;:]+$/, "")).filter(Boolean);
}

const UNIDADES: Record<string, { ms: number; um: string; varios: string }> = {
  min: { ms: 60_000, um: "Último minuto", varios: "Últimos %n minutos" },
  h: { ms: HORA, um: "Última hora", varios: "Últimas %n horas" },
  dia: { ms: DIA, um: "Último dia", varios: "Últimos %n dias" },
  semana: { ms: 7 * DIA, um: "Última semana", varios: "Últimas %n semanas" },
  mes: { ms: 30 * DIA, um: "Último mês", varios: "Últimos %n meses" },
};
const unidade = (u: string) => UNIDADES[/^min/.test(u) ? "min" : /^h/.test(u) ? "h" : /^dia/.test(u) ? "dia" : /^semana/.test(u) ? "semana" : "mes"];

/** Período: "hoje", "ontem à tarde", "últimas 2 horas", "05/12", "entre 10h e 12h", "desde 14h". Padrão: últimas 24 horas. */
function lerPeriodo(t: string, agora: Date, avisos: string[]): { periodo: Periodo; resto: string } {
  let resto = t;
  let dia: Date | null = null;
  let rotuloDia = "";
  let de: Date | null = null;
  let ate: Date | null = null;
  let rotulo = "";

  const mU = /\b(?:(?:nas?|nos?)\s+)?(?:ultim[oa]s?|passad[oa]s?)\s+(\d+)?\s*(minutos?|min|horas?|h|dias?|semanas?|mes|meses)\b/.exec(resto);
  if (mU) {
    const n = Number(mU[1] || 1);
    const u = unidade(mU[2]);
    de = new Date(agora.getTime() - n * u.ms);
    ate = agora;
    rotulo = n === 1 ? u.um : u.varios.replace("%n", String(n));
    resto = resto.replace(mU[0], " ");
  } else if (/\bagora\b|\bagorinha\b/.test(resto)) {
    de = new Date(agora.getTime() - HORA);
    ate = agora;
    rotulo = "Última hora";
  } else if (/\b(?:esta|essa|nesta|nessa)\s+semana\b/.test(resto)) {
    const d = inicioDoDia(agora);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // segunda-feira
    de = d;
    ate = agora;
    rotulo = "Esta semana";
  }

  if (!de) {
    const mData = /\b(?:dia\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(resto);
    if (/\banteontem\b/.test(resto)) {
      dia = inicioDoDia(new Date(agora.getTime() - 2 * DIA));
      rotuloDia = "Anteontem";
    } else if (/\bontem\b/.test(resto)) {
      dia = inicioDoDia(new Date(agora.getTime() - DIA));
      rotuloDia = "Ontem";
    } else if (/\bhoje\b/.test(resto)) {
      dia = inicioDoDia(agora);
      rotuloDia = "Hoje";
    } else if (mData) {
      const ano = mData[3] ? (mData[3].length === 2 ? 2000 + Number(mData[3]) : Number(mData[3])) : agora.getFullYear();
      const d = new Date(ano, Number(mData[2]) - 1, Number(mData[1]));
      if (!mData[3] && d.getTime() > agora.getTime()) d.setFullYear(ano - 1); // "28/12" digitado em janeiro = ano passado
      if (d.getDate() === Number(mData[1]) && d.getMonth() === Number(mData[2]) - 1) {
        dia = d;
        rotuloDia = `${dd(d.getDate())}/${dd(d.getMonth() + 1)}`;
      }
      resto = resto.replace(mData[0], " ");
    }

    const base = dia ?? inicioDoDia(agora);
    const nomeDia = rotuloDia || "Hoje";
    const hora = String.raw`(\d{1,2})(?:[:h](\d{2}))?\s*(?:hs|h|horas)?`;
    const mEntre = new RegExp(String.raw`\b(?:entre|das?)\s+${hora}\s+(?:e|as?|ate)\s+${hora}`).exec(resto);
    const mDesde = new RegExp(String.raw`\b(?:desde|depois d[ae]s?|a partir d[ae]s?)\s+${hora}`).exec(resto);
    const mAs = new RegExp(String.raw`\b(?:as|perto d[ae]s|por volta d[ae]s)\s+${hora}`).exec(resto);
    const turno = /\b(madrugada|manha|tarde|noite)\b/.exec(resto);
    if (mEntre && Number(mEntre[1]) < 24 && Number(mEntre[3]) <= 24) {
      de = comHora(base, Number(mEntre[1]), Number(mEntre[2] || 0));
      ate = comHora(base, Number(mEntre[3]), Number(mEntre[4] || 0));
      rotulo = `${nomeDia}, ${hm(de)} às ${hm(ate)}`;
      resto = resto.replace(mEntre[0], " ");
    } else if (mDesde && Number(mDesde[1]) < 24) {
      de = comHora(base, Number(mDesde[1]), Number(mDesde[2] || 0));
      ate = dia && rotuloDia !== "Hoje" ? new Date(base.getTime() + DIA) : agora;
      rotulo = `${nomeDia}, desde ${hm(de)}`;
      resto = resto.replace(mDesde[0], " ");
    } else if (mAs && Number(mAs[1]) < 24) {
      const c = comHora(base, Number(mAs[1]), Number(mAs[2] || 0));
      de = new Date(c.getTime() - HORA);
      ate = new Date(c.getTime() + HORA);
      rotulo = `${nomeDia}, por volta das ${hm(c)} (±1 h)`;
      resto = resto.replace(mAs[0], " ");
    } else if (turno) {
      const [h1, h2] = ({ madrugada: [0, 6], manha: [6, 12], tarde: [12, 18], noite: [18, 24] } as Record<string, number[]>)[turno[1]];
      de = comHora(base, h1);
      ate = h2 === 24 ? new Date(base.getTime() + DIA) : comHora(base, h2);
      rotulo = turno[1] === "madrugada" ? `${nomeDia} de madrugada` : `${nomeDia} à ${turno[1] === "manha" ? "manhã" : turno[1]}`;
      resto = resto.replace(turno[0], " ");
    } else if (dia) {
      de = dia;
      ate = new Date(dia.getTime() + DIA);
      rotulo = rotuloDia;
    }
    resto = resto.replace(/\b(?:anteontem|ontem|hoje)\b/g, " ");
  }

  if (!de || !ate) {
    de = new Date(agora.getTime() - DIA);
    ate = agora;
    rotulo = "Últimas 24 horas";
  }
  if (ate.getTime() > agora.getTime()) ate = agora;
  if (de.getTime() >= ate.getTime()) {
    avisos.push("O horário pedido ainda não chegou; usei as últimas 24 horas.");
    de = new Date(agora.getTime() - DIA);
    ate = agora;
    rotulo = "Últimas 24 horas";
  }
  if (ate.getTime() - de.getTime() > PERIODO_MAXIMO_DIAS * DIA) {
    de = new Date(ate.getTime() - PERIODO_MAXIMO_DIAS * DIA);
    avisos.push(`O período foi limitado a ${PERIODO_MAXIMO_DIAS} dias para a busca não pesar no Elastic.`);
    rotulo = `Últimos ${PERIODO_MAXIMO_DIAS} dias`;
  }
  return { periodo: { de, ate, rotulo }, resto };
}

export function interpretar(texto: string, agora: Date = new Date()): Interpretacao {
  const avisos: string[] = [];
  const frases: string[] = [];
  const pedidos: string[] = [];
  const sellers: string[] = [];
  const skus: string[] = [];
  const excluir: string[] = [];

  // Consulta colada do Kibana: campo : "valor" vira "campo valor" (as aspas não podem virar texto exato).
  texto = texto.replace(/\b(user_id|user|seller|seller_id|pedido|order_id|order|sku|url|app|canal)\s*:\s*"([^"]*)"/gi, (_, c: string, v: string) => ` ${c} ${v} `);

  // Trechos entre aspas são procurados exatamente como estão (antes de tudo, para manter maiúsculas).
  let t = tirar(texto, /"([^"]+)"|“([^”]+)”/g, (g) => {
    const f = (g[1] || g[2]).trim();
    if (f) frases.push(f);
  });

  // URLs coladas: procuradas exatamente, sem virar palavras soltas.
  const urls: string[] = [];
  t = tirar(t, /https?:\/\/[^\s"'<>]+/g, (g) => {
    urls.push(g[0].replace(/[.,;:)\]]+$/, ""));
  });
  // "url : X" do Kibana: o rótulo some junto.
  t = t.replace(/(?<![\p{L}\d])url\s*:?\s*(?=\s|$)/giu, " ");
  const metodos: string[] = [];
  t = tirar(t, /\b(GET|POST|PUT|PATCH|DELETE)\b/g, (g) => {
    metodos.push(g[1]);
  });

  // "exceto X" / "tirando X": fora do resultado. ("sem" não entra: "sem estoque" é o assunto, não uma exclusão.)
  t = tirar(t, /(?<![\p{L}\d])(?:exceto|tirando|ignorando|ignorar)\s+(?:o\s+|a\s+|os\s+|as\s+)?([\p{L}\d._\-]+)/giu, (g) => {
    if (VAZIAS.has(sem(g[1])) || /^\d+$/.test(g[1])) return false;
    excluir.push(g[1]);
  });

  // Identificadores: mantêm maiúsculas e minúsculas como o analista digitou.
  t = tirar(t, new RegExp(String.raw`(?<![\p{L}\d])(?:pedidos?|orders?|vendas?)\s*(?:n[ºo°.]?\s*|n[uú]mero\s+|id\s+|#)?:?\s*(${LISTA})`, "giu"), (g) => {
    const achados = separarLista(g[1]).filter((v) => /\d/.test(v));
    if (!achados.length) return false; // "pedido não integrou": não é um número de pedido
    pedidos.push(...achados);
  });
  t = tirar(t, new RegExp(String.raw`(?<![\p{L}\d])(?:sellers?|lojas?|lojista|user[_ ]?id)\s*(?:id\s+|:)?\s*(${LISTA})`, "giu"), (g) => {
    const achados = separarLista(g[1]).filter((v) => !VAZIAS.has(sem(v)) && !NAO_SAO_NOMES.has(sem(v)));
    if (!achados.length) return false; // "seller reclamou": não é um nome de seller
    sellers.push(...achados);
  });
  t = tirar(t, new RegExp(String.raw`(?<![\p{L}\d])skus?\s*:?\s*(${LISTA})`, "giu"), (g) => {
    for (const v of separarLista(g[1])) skus.push(v);
  });

  let baixo = sem(t);
  const { periodo, resto } = lerPeriodo(baixo, agora, avisos);
  baixo = resto;

  // Números soltos com 6+ dígitos (pedido, nota, id de anúncio como MLB123456): procurados em todos os campos.
  const ids: string[] = [];
  baixo = baixo.replace(/\b(?:[a-z]{2,4}-?)?\d{6,}\b/g, (v) => {
    ids.push(v.toUpperCase());
    return " ";
  });

  let nivel: Nivel | undefined;
  const tem = (lista: string[]) => lista.some((p) => new RegExp(`\\b${p}\\b`).test(baixo));
  if (tem(PALAVRAS_ERRO)) nivel = "erro";
  else if (tem(PALAVRAS_AVISO)) nivel = "aviso";
  baixo = baixo.replace(new RegExp(`\\b(?:${[...PALAVRAS_ERRO, ...PALAVRAS_AVISO].join("|")})\\b`, "g"), " ");

  const termos: Interpretacao["termos"] = [];
  const add = (palavra: string, variantes: string[] = []) => {
    if (!termos.some((x) => x.palavra === palavra)) termos.push({ palavra, variantes: [...new Set(variantes.filter((v) => v !== palavra))] });
  };
  // Valor de app escrito como está (ex.: mercadolivre-v2, shopee-v3) ou depois de "app"/"canal".
  const canais: Interpretacao["canais"] = [];
  baixo = baixo.replace(/\b(?:app|canal)\s*:?\s*([a-z0-9][a-z0-9_\-]*)|\b([a-z0-9]+-v\d+)\b/g, (_, depois: string, literal: string) => {
    const v = depois || literal;
    if (!canais.some((c) => c.valor === v)) canais.push({ nome: v, valor: v });
    return " ";
  });
  for (const c of CANAIS) {
    const re = new RegExp(`\\b(?:${c.re})\\b`, "g");
    if (!re.test(baixo)) continue;
    baixo = baixo.replace(re, " ");
    if (!canais.some((x) => x.nome === c.nome || (c.app && x.valor === c.app))) canais.push(c.app ? { nome: c.nome, valor: c.app } : { nome: c.nome });
  }
  const ignoradas: string[] = [];
  for (const composta of Object.keys(SINONIMOS).filter((k) => k.includes(" "))) if (baixo.includes(composta)) {
    add(composta, SINONIMOS[composta]);
    baixo = baixo.split(composta).join(" ");
  }
  for (const palavra of baixo.split(/[^\p{L}\d._\-]+/u)) {
    const p = palavra.replace(/^[.\-_]+|[.\-_]+$/g, "");
    if (!p || p.length < 2 || VAZIAS.has(p) || /^\d{1,5}$/.test(p)) continue;
    if (SO_INTENCAO.has(p)) {
      if (!ignoradas.includes(p)) ignoradas.push(p);
      continue;
    }
    add(p, SINONIMOS[p]);
  }

  const unico = (l: string[]) => [...new Set(l)];
  return { canais, ignoradas, urls: unico(urls), metodos: unico(metodos), pedidos: unico(pedidos), sellers: unico(sellers), skus: unico(skus), ids: unico(ids), termos, frases: unico(frases), excluir: unico(excluir), nivel, periodo, avisos };
}

export const interpretacaoVazia = (i: Interpretacao) =>
  !i.canais.length && !i.urls.length && !i.metodos.length && !i.pedidos.length && !i.sellers.length && !i.skus.length && !i.ids.length && !i.termos.length && !i.frases.length && !i.nivel;

/* ---------------- KQL (Kibana) ---------------- */

/** Valor KQL entre aspas: escapa \ e ". */
export const kqlValor = (v: string) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
/** Nome de campo: só caracteres seguros. */
export const campoSeguro = (c: string) => c.trim().replace(/[^A-Za-z0-9_.@\-]/g, "");

function kqlEm(campos: string[], valores: string[]): string {
  const vals = valores.map(kqlValor);
  const juntos = vals.length === 1 ? vals[0] : `(${vals.join(" or ")})`;
  if (!campos.length) return juntos;
  const porCampo = campos.map((c) => `${campoSeguro(c)}:${juntos}`);
  return porCampo.length === 1 ? porCampo[0] : `(${porCampo.join(" or ")})`;
}

function kqlNivel(nivel: Nivel, campos: CamposElastic): string {
  if (campos.nivel) return kqlEm([campos.nivel], NIVEIS_ELASTIC[nivel]);
  if (campos.sucesso && nivel === "erro") return `${campoSeguro(campos.sucesso)}:false`;
  return kqlEm([], TEXTO_NIVEL[nivel]);
}

export function montarKql(i: Interpretacao, campos: CamposElastic = CAMPOS_PADRAO): string {
  const partes: string[] = [];
  if (i.pedidos.length) partes.push(kqlEm(campos.pedido, i.pedidos));
  if (i.sellers.length) partes.push(kqlEm(campos.seller, i.sellers));
  if (i.skus.length) partes.push(kqlEm(campos.sku, i.skus));
  if (i.canais.length) {
    const cs = i.canais.map((c) => (campos.canal
      ? c.valor ? `${campoSeguro(campos.canal)}:${kqlValor(c.valor)}` : `${campoSeguro(campos.canal)}:*${c.nome.replace(/[^a-z0-9_\-]/g, "")}*`
      : kqlValor(c.valor ?? c.nome)));
    partes.push(cs.length === 1 ? cs[0] : `(${cs.join(" or ")})`);
  }
  if (i.urls.length) partes.push(kqlEm(campos.url ? [campos.url] : [], i.urls));
  if (i.metodos.length) partes.push(kqlEm(campos.metodo ? [campos.metodo] : [], i.metodos));
  for (const id of i.ids) partes.push(kqlValor(id));
  for (const f of i.frases) partes.push(kqlValor(f));
  for (const t of i.termos) partes.push(t.variantes.length ? `(${[t.palavra, ...t.variantes].map(kqlValor).join(" or ")})` : kqlValor(t.palavra));
  if (i.nivel) partes.push(kqlNivel(i.nivel, campos));
  for (const e of i.excluir) partes.push(`not ${kqlValor(e)}`);
  return partes.join(" and ");
}

/* ---------------- Consulta do Elasticsearch ---------------- */

type Q = Record<string, unknown>;

/** Procura o valor exato (como frase) nos campos dados, ou em todos os campos se nenhum foi configurado. */
function frase(valor: string, campos: string[]): Q {
  const cs = campos.map(campoSeguro).filter(Boolean);
  // multi_match com lenient: um texto procurado num campo numérico (ex.: user_id) não derruba a busca.
  return { multi_match: { query: valor, type: "phrase", fields: cs.length ? cs : ["*"], lenient: true } };
}
const algum = (qs: Q[]): Q => (qs.length === 1 ? qs[0] : { bool: { should: qs, minimum_should_match: 1 } });

export const TAMANHO_PADRAO = 50;
export const TAMANHO_MAXIMO = 200;

export function montarConsulta(i: Interpretacao, campos: CamposElastic = CAMPOS_PADRAO, tamanho = TAMANHO_PADRAO): Q {
  const tempo = campoSeguro(campos.tempo) || "@timestamp";
  const must: Q[] = [];
  if (i.pedidos.length) must.push(algum(i.pedidos.map((v) => frase(v, campos.pedido))));
  if (i.sellers.length) must.push(algum(i.sellers.map((v) => frase(v, campos.seller))));
  if (i.skus.length) must.push(algum(i.skus.map((v) => frase(v, campos.sku))));
  if (i.canais.length) {
    const f = campoSeguro(campos.canal);
    must.push(algum(i.canais.map((c) => (f
      ? c.valor ? frase(c.valor, [f]) : { wildcard: { [f]: { value: `*${c.nome.replace(/[^a-z0-9_\-]/g, "")}*`, case_insensitive: true } } }
      : frase(c.valor ?? c.nome, [])))));
  }
  if (i.urls.length) must.push(algum(i.urls.map((v) => frase(v, campos.url ? [campos.url] : []))));
  if (i.metodos.length) must.push(algum(i.metodos.map((v) => frase(v, campos.metodo ? [campos.metodo] : []))));
  for (const id of i.ids) must.push(frase(id, []));
  for (const f of i.frases) must.push(frase(f, []));
  for (const t of i.termos) must.push(algum([t.palavra, ...t.variantes].map((v) => frase(v, []))));
  if (i.nivel) {
    must.push(campos.nivel ? { terms: { [campoSeguro(campos.nivel)]: NIVEIS_ELASTIC[i.nivel] } }
      : campos.sucesso && i.nivel === "erro" ? { terms: { [campoSeguro(campos.sucesso)]: ["false", "False"] } }
      : algum(TEXTO_NIVEL[i.nivel].map((v) => frase(v, []))));
  }
  const filter: Q[] = [{ range: { [tempo]: { gte: i.periodo.de.toISOString(), lte: i.periodo.ate.toISOString(), format: "strict_date_optional_time" } } }];
  const must_not: Q[] = i.excluir.map((e) => frase(e, []));
  return {
    size: Math.max(1, Math.min(TAMANHO_MAXIMO, Math.round(tamanho) || TAMANHO_PADRAO)),
    sort: [{ [tempo]: { order: "desc", unmapped_type: "date" } }],
    track_total_hits: true,
    query: { bool: { filter, ...(must.length ? { must } : {}), ...(must_not.length ? { must_not } : {}) } },
  };
}

/* ---------------- Abrir no Discover do Kibana ---------------- */

/** Rison (formato da URL do Kibana) para um texto. */
export const risonTexto = (s: string) => `'${s.replace(/!/g, "!!").replace(/'/g, "!'")}'`;

/** Endereço do Discover com a consulta e o período já preenchidos. `base` é o endereço do Kibana. */
export function urlDiscover(base: string, kql: string, periodo: Periodo, dataView = ""): string {
  const raiz = base.trim().replace(/[#?].*$/, "").replace(/\/app\/.*$/, "").replace(/\/+$/, "");
  const g = `(time:(from:${risonTexto(periodo.de.toISOString())},to:${risonTexto(periodo.ate.toISOString())}))`;
  const fonte = dataView ? `dataSource:(dataViewId:${risonTexto(dataView)},type:dataView),` : "";
  const a = `(${fonte}query:(language:kuery,query:${risonTexto(kql)}))`;
  return `${raiz}/app/discover#/?_g=${encodeURIComponent(g)}&_a=${encodeURIComponent(a)}`;
}

/* ---------------- Resultado ---------------- */

export interface Documento {
  id: string;
  indice: string;
  fonte: Record<string, unknown>;
}

/** Lê um campo com ponto ("log.level") tanto aninhado quanto achatado. */
export function lerCampo(doc: Record<string, unknown>, caminho: string): unknown {
  if (!caminho) return undefined;
  if (caminho in doc) return doc[caminho];
  let atual: unknown = doc;
  for (const parte of caminho.split(".")) {
    if (atual && typeof atual === "object" && parte in (atual as Record<string, unknown>)) atual = (atual as Record<string, unknown>)[parte];
    else return undefined;
  }
  return atual;
}

const CAMPOS_TEXTO = ["returned", "context.error", "message", "msg", "log.message", "error.message", "mensagem", "descricao", "description", "event.original"];
const CAMPOS_NIVEL = ["log.level", "level", "severity", "nivel", "loglevel"];

/** Linha da lista: horário, nível e o texto principal do documento. */
export function resumoDocumento(doc: Documento, campos: CamposElastic = CAMPOS_PADRAO): { tempo: string; nivel: string; texto: string } {
  const f = doc.fonte;
  const tempo = String(lerCampo(f, campos.tempo) ?? lerCampo(f, "@timestamp") ?? "");
  const nivel = String([campos.nivel, ...CAMPOS_NIVEL].map((c) => lerCampo(f, c)).find((v) => typeof v === "string" && v) ?? "");
  const texto = ([campos.mensagem, ...CAMPOS_TEXTO].map((c) => lerCampo(f, c)).find((v) => typeof v === "string" && v) as string | undefined) ?? JSON.stringify(f);
  // Log de chamada de API: "GET https://... · resposta"
  const metodo = lerCampo(f, campos.metodo || "method");
  const url = lerCampo(f, campos.url || "url");
  const prefixo = typeof url === "string" && url && !texto.startsWith(url) ? `${typeof metodo === "string" && metodo ? `${metodo} ` : ""}${url} · ` : "";
  const ok = campos.sucesso ? lerCampo(f, campos.sucesso) : undefined;
  const nivelFinal = nivel || (ok === false || ok === "false" ? "falhou" : ok === true || ok === "true" ? "ok" : "");
  return { tempo, nivel: nivelFinal, texto: (prefixo + texto).replace(/\s+/g, " ").slice(0, 400) };
}

/** Texto para colar numa investigação: diz de onde veio (índice, consulta e horário da busca). */
export function comoEvidencia(doc: Documento, kql: string, periodo: Periodo, buscadoEm: Date = new Date()): string {
  return [
    `Origem: Elastic, índice ${doc.indice}, documento ${doc.id}`,
    `Consulta (KQL): ${kql || "(só o período)"}`,
    `Período: ${formatarDataHora(periodo.de)} a ${formatarDataHora(periodo.ate)} · buscado em ${formatarDataHora(buscadoEm)}`,
    "",
    JSON.stringify(doc.fonte, null, 2),
  ].join("\n");
}
