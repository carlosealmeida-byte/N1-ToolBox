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
  return limpar(copia.textContent);
}

function campos() {
  const mapa = {};
  for (const item of deepAll(document, "records-record-layout-item, .slds-form-element")) {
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

// Feed do caso (e-mails, posts, comentários): cada item inteiro, sem botões e sem as linhas de
// "campo alterado" (ex.: "Status Resolvido para Fechado"), que não dizem como o caso foi resolvido.
const BOTOES = /^(curtir|comentar|compartilhar|responder|responder a todos|encaminhar|mais a[cç][oõ]es|mostrar mais|ver mais|escrever um coment[aá]rio.*|like|comment|share|reply|reply all|forward|show more)$/i;
const ALTERACAO = /^(.{0,60}\b(alterou|changed|mudou)\b.{0,120}|.{0,40}(status|propriet[aá]rio|owner|prioridade|fila).{0,60}\bpara\b.{0,60})$/i;
function comentarios() {
  const itens = deepAll(document, "article.cuf-feedElement, .cuf-feedItem, li.slds-feed__item, .forceChatterFeedItem, .forceChatterEmailMessage, .cuf-feedBodyText, .feeditemtext, .forceChatterFeedItemBody, .slds-rich-text-editor__output, .emailMessageBody")
    .map((el) => limpar((el.innerText || el.textContent || "").split("\n").map((l) => l.trim()).filter((l) => l && !BOTOES.test(l)).join("\n")))
    .filter((t) => t.length > 2 && !(t.length < 200 && ALTERACAO.test(t.replace(/\n/g, " "))));
  // Itens aninhados aparecem mais de uma vez: fica só o texto mais completo.
  const unicos = [];
  for (const t of [...itens].sort((a, b) => b.length - a.length)) if (!unicos.some((u) => u.includes(t))) unicos.push(t);
  const ordem = (t) => itens.indexOf(t);
  return unicos.sort((a, b) => ordem(a) - ordem(b)).slice(0, 30).map((t) => t.slice(0, 4000));
}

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
    campos: mapa,
    comentarios: comentarios(),
  };
}

chrome.runtime.onMessage.addListener((msg, _sender, responder) => {
  if (msg && msg.type === "N1_CHAMADO") responder({ chamado: chamadoAtual() });
});
})();
