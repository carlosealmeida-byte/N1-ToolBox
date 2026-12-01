// Lê o chamado (Case) aberto no Salesforce Lightning — SOMENTE o que está visível na página.
// Não lê cookies, senhas nem faz chamadas em segundo plano. Só envia quando o analista clica.

// O Lightning usa Shadow DOM: a busca precisa entrar nos componentes.
function deepAll(root, selector, out = []) {
  root.querySelectorAll(selector).forEach((el) => out.push(el));
  root.querySelectorAll("*").forEach((el) => { if (el.shadowRoot) deepAll(el.shadowRoot, selector, out); });
  return out;
}
const limpar = (t) => (t || "").replace(/\s+\n/g, "\n").replace(/[ \t]+/g, " ").trim();

function campos() {
  const mapa = {};
  for (const item of deepAll(document, "records-record-layout-item, .slds-form-element")) {
    const label = item.querySelector(".test-id__field-label, .slds-form-element__label") ||
      (item.shadowRoot && item.shadowRoot.querySelector(".test-id__field-label, .slds-form-element__label"));
    const valor = item.querySelector(".test-id__field-value, .slds-form-element__static") ||
      (item.shadowRoot && item.shadowRoot.querySelector(".test-id__field-value, .slds-form-element__static"));
    const k = limpar(label && label.textContent).replace(/^\*/, "");
    const v = limpar(valor && valor.textContent);
    if (k && v && !mapa[k] && k.length < 60) mapa[k] = v.slice(0, 4000);
    if (Object.keys(mapa).length >= 80) break;
  }
  return mapa;
}

function comentarios() {
  const textos = deepAll(document, ".cuf-feedBodyText, .feeditemtext, .forceChatterFeedItemBody, .cuf-feedItem .cuf-body, article.cuf-feedElement .slds-rich-text-editor__output")
    .map((el) => limpar(el.innerText || el.textContent)).filter((t) => t.length > 2);
  return [...new Set(textos)].slice(0, 40).map((t) => t.slice(0, 3000));
}

function pegar(mapa, nomes) {
  for (const n of nomes) { const k = Object.keys(mapa).find((x) => x.toLowerCase() === n.toLowerCase()); if (k) return mapa[k]; }
  return "";
}

function chamadoAtual() {
  const m = location.pathname.match(/\/lightning\/r\/Case\/([a-zA-Z0-9]{15,18})\//);
  if (!m) return null;
  const mapa = campos();
  const titulo = document.title || "";
  const numero = pegar(mapa, ["Número do caso", "Número do Caso", "Case Number"]) || (titulo.match(/\b\d{5,10}\b/) || [])[0] || "";
  return {
    id: m[1], numero, url: location.href,
    assunto: pegar(mapa, ["Assunto", "Subject"]),
    descricao: pegar(mapa, ["Descrição", "Description"]),
    status: pegar(mapa, ["Status"]),
    prioridade: pegar(mapa, ["Prioridade", "Priority"]),
    conta: pegar(mapa, ["Nome da conta", "Conta", "Account Name"]),
    campos: mapa,
    comentarios: comentarios(),
  };
}

chrome.runtime.onMessage.addListener((msg, _sender, responder) => {
  if (msg && msg.type === "N1_CHAMADO") responder({ chamado: chamadoAtual() });
});
