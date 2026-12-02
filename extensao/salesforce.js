// Lê o chamado (Case) aberto no Salesforce Lightning — SOMENTE o que está visível na página.
// Não lê cookies, senhas nem faz chamadas em segundo plano. Só envia quando o analista clica.
// O popup pode injetar este script de novo (aba aberta antes da extensão): só registra uma vez.
(() => {
if (window.__n1ToolboxSalesforce) return;
window.__n1ToolboxSalesforce = true;

// O Lightning usa Shadow DOM: a busca precisa entrar nos componentes.
function deepAll(root, selector, out = []) {
  root.querySelectorAll(selector).forEach((el) => out.push(el));
  root.querySelectorAll("*").forEach((el) => { if (el.shadowRoot) deepAll(el.shadowRoot, selector, out); });
  return out;
}
// No console de serviço, cada aba de caso continua na página (escondida). Só conta o que está na tela,
// para não misturar campos ou comentários de outro chamado aberto em outra aba.
const visivel = (el) => !!el && el.getClientRects().length > 0;
const limpar = (t) => (t || "").replace(/\s+\n/g, "\n").replace(/[ \t]+/g, " ").trim();

// Texto que o analista vê: sem os textos escondidos de acessibilidade e de prévia do Lightning
// (ex.: o campo de lookup "PLUGG.TO" vinha como "PLUGG.TOVisualização").
const ESCONDIDOS = ".slds-assistive-text, .assistiveText, [class*='assistive'], .slds-hide, [hidden], [aria-hidden='true'], .slds-popover, force-hoverable-link-preview, lightning-helptext";
function textoVisivel(el) {
  if (!el) return "";
  const copia = el.cloneNode(true);
  copia.querySelectorAll(ESCONDIDOS).forEach((x) => x.remove());
  const link = copia.querySelector("a");
  // Campos de lookup (link): o valor é o texto do link.
  if (link && limpar(link.textContent) && copia.querySelectorAll("a").length === 1) return limpar(link.textContent);
  // Texto rico (Descrição): mantém as quebras de linha e parágrafos como no Salesforce.
  copia.querySelectorAll("br").forEach((x) => x.replaceWith("\n"));
  copia.querySelectorAll("p, div, li, h1, h2, h3, tr").forEach((x) => x.append("\n"));
  return limpar(copia.textContent).replace(/\n{3,}/g, "\n\n");
}

function campos() {
  const mapa = {};
  for (const item of deepAll(document, "records-record-layout-item, .slds-form-element").filter(visivel)) {
    const label = item.querySelector(".test-id__field-label, .slds-form-element__label") ||
      (item.shadowRoot && item.shadowRoot.querySelector(".test-id__field-label, .slds-form-element__label"));
    const valor = item.querySelector(".test-id__field-value, .slds-form-element__static") ||
      (item.shadowRoot && item.shadowRoot.querySelector(".test-id__field-value, .slds-form-element__static"));
    const k = limpar(label && label.textContent).replace(/^\*/, "");
    const v = textoVisivel(valor);
    if (k && v && !mapa[k] && k.length < 60) mapa[k] = v.slice(0, 4000);
    if (Object.keys(mapa).length >= 80) break;
  }
  return mapa;
}

// Feed do caso: só comentários e e-mails, cada um como "Autor · data" + texto. Fica de fora o que é da
// interface ("Clique para expandir a publicação", "Ações para esse item de feed", botões) e os eventos do
// sistema (status alterado, "Resolução do Caso concluído"...), que não dizem como o caso foi resolvido.
const INTERFACE = /^(clique para (expandir|recolher).*|a[cç][oõ]es para (esse|este) item.*|curtir|comentar|compartilhar|responder|responder a todos|encaminhar|mais a[cç][oõ]es|mostrar (mais|menos)|ver mais|ver menos|escrever um coment[aá]rio.*|coment[aá]rios?|\d+ coment[aá]rios?|\d+ curtidas?|visualiza[cç][aã]o|.*\bon .* at \d{4}-\d{2}-\d{2}t.*|like|comment|share|reply|reply all|forward|show (more|less)|.* - (visualiza[cç][aã]o|preview))$/i;
const DATA = /^(\d{1,2} de [a-zç]+(?: de \d{4})?(?: [àa]s \d{1,2}:\d{2})?|\d{1,2}\/\d{1,2}\/\d{2,4}(?:,? \d{1,2}:\d{2})?|h[aá] \d+ \w+|ontem.*|hoje.*|yesterday.*|today.*|\w+ \d{1,2}, \d{4}.*)$/i;
const SISTEMA = /^(sistema|system|automated process|processo automatizado)$/i;
const EVENTO = /(resolu[cç][aã]o do caso conclu|\balterou\b|\bchanged\b|^.{0,40}(status|propriet[aá]rio|owner|prioridade|fila|unidade).{0,60}\bpara\b.{0,60}$|criou este caso|created this case|marcou como|^caso (fechado|encerrado|criado))/i;
function itemDoFeed(texto) {
  const linhas = String(texto || "").split("\n").map((l) => l.trim()).filter((l) => l && !INTERFACE.test(l));
  const iData = linhas.findIndex((l) => DATA.test(l));
  const autor = iData > 0 ? linhas[iData - 1] : "";
  const data = iData >= 0 ? linhas[iData] : "";
  const corpo = (iData >= 0 ? linhas.slice(iData + 1) : linhas).join("\n").trim();
  if (!corpo || SISTEMA.test(autor) || (corpo.length < 200 && EVENTO.test(corpo.replace(/\n/g, " ")))) return null;
  return { autor, data, corpo };
}
let blocosDoFeed = 0;
function feed() {
  const sel = "article.cuf-feedElement, li.slds-feed__item, .forceChatterFeedItem, .forceChatterEmailMessage";
  let blocos = deepAll(document, sel).filter(visivel);
  if (!blocos.length) blocos = deepAll(document, ".cuf-feedItem, .cuf-feedBodyText, .feeditemtext, .forceChatterFeedItemBody, .emailMessageBody").filter(visivel);
  blocosDoFeed = blocos.length;
  const itens = blocos.map((el) => itemDoFeed(el.innerText || el.textContent)).filter(Boolean)
    .map((x) => ({ ...x, corpo: x.corpo.slice(0, 8000) }));
  // Itens aninhados aparecem mais de uma vez: fica só o mais completo, na ordem do feed.
  const unicos = [];
  for (const x of [...itens].sort((a, b) => b.corpo.length - a.corpo.length)) if (!unicos.some((u) => u.corpo.includes(x.corpo))) unicos.push(x);
  return unicos.sort((a, b) => itens.indexOf(a) - itens.indexOf(b)).slice(0, 30);
}
const comoTexto = (x) => `${[x.autor, x.data].filter(Boolean).join(" · ")}${x.autor || x.data ? "\n" : ""}${x.corpo}`;

function pegar(mapa, nomes) {
  for (const n of nomes) { const k = Object.keys(mapa).find((x) => x.toLowerCase() === n.toLowerCase()); if (k) return mapa[k]; }
  return "";
}

// Endereços de chamado: /lightning/r/Case/<id>/view, /lightning/r/<id>/view (console de serviço)
// ou qualquer endereço com um ID de Case (começa com 500).
function idDoChamado() {
  const caminho = decodeURIComponent(location.pathname + location.hash);
  const m = caminho.match(/\/lightning\/r\/Case\/([a-zA-Z0-9]{15,18})/) ||
    caminho.match(/\/lightning\/r\/(500[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?)\b/) ||
    caminho.match(/\b(500[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?)\b/);
  return m ? m[1] : null;
}

function chamadoAtual() {
  const id = idDoChamado();
  if (!id) return null;
  const mapa = campos();
  const itensFeed = feed();
  const titulo = document.title || "";
  const numero = pegar(mapa, ["Número do caso", "Número do Caso", "Case Number"]) || (titulo.match(/\b\d{5,10}\b/) || [])[0] || "";
  return {
    id, numero, url: location.href,
    assunto: pegar(mapa, ["Assunto", "Subject"]),
    descricao: pegar(mapa, ["Descrição", "Description"]),
    status: pegar(mapa, ["Status"]),
    prioridade: pegar(mapa, ["Prioridade", "Priority"]),
    conta: pegar(mapa, ["Nome da conta", "Conta", "Account Name"]),
    unidadeNegocio: pegar(mapa, ["Unidade de Negócio", "Unidade de negócio", "Unidade de Negocio", "Business Unit"]),
    responsavel: pegar(mapa, ["Proprietário do caso", "Proprietário do Caso", "Proprietário", "Case Owner", "Owner"]),
    campos: mapa,
    feed: itensFeed,
    feedBlocos: blocosDoFeed,
    comentarios: itensFeed.map(comoTexto),
  };
}

chrome.runtime.onMessage.addListener((msg, _sender, responder) => {
  if (msg && msg.type === "N1_CHAMADO") responder({ chamado: chamadoAtual() });
});
})();
