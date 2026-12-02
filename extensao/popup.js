// Popup da extensão. Não abre abas nem janelas: manda o pedido para o aplicativo N1 Toolbox,
// que vem para a frente já na tela certa.
const $ = (id) => document.getElementById(id);
const UNIDADE_ESPERADA = "PLUGG.TO";
const FECHADO = "O N1 Toolbox está fechado. Abra pelo atalho “N1 Toolbox” (menu Iniciar ou Área de Trabalho) e tente de novo.";

const pedir = (acao, payload) =>
  new Promise((resolve) => chrome.runtime.sendMessage({ acao, payload }, (r) => resolve(chrome.runtime.lastError ? { ok: false, erro: "Extensão indisponível." } : r)));

function avisar(texto) { $("aviso").textContent = texto || ""; }

async function copiar(texto, botao) {
  await navigator.clipboard.writeText(texto);
  const antes = botao.textContent;
  botao.textContent = "Copiado!";
  setTimeout(() => (botao.textContent = antes), 1200);
}

async function abrir(rota) {
  const r = await pedir("abrir", { rota });
  if (r && r.ok) window.close();
  else avisar(FECHADO);
}

// Status real do aplicativo, nunca presumido.
pedir("status").then((r) => {
  const aberto = r && r.ok && r.data.aberto;
  $("motor").textContent = aberto ? "aberto" : "fechado";
  $("motor").className = `pill ${aberto ? "on" : "off"}`;
  if (!aberto) avisar(FECHADO);
});

$("abrir").onclick = () => abrir("");
document.querySelectorAll("[data-rota]").forEach((b) => (b.onclick = () => abrir(b.dataset.rota)));

const normal = (s) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, "").toUpperCase();

function mostrarCaso(c) {
  const box = $("chamado");
  box.className = "caso";
  box.textContent = "";
  const titulo = document.createElement("b");
  titulo.textContent = c.numero ? `Chamado ${c.numero}` : `Registro ${c.id}`;
  box.appendChild(titulo);
  const info = document.createElement("span");
  info.textContent = [c.assunto, c.status].filter(Boolean).join(" · ") || "Campos não visíveis na tela — abra a aba Detalhes do caso.";
  box.appendChild(info);

  const un = document.createElement("span");
  const daPlugg = normal(c.unidadeNegocio) === normal(UNIDADE_ESPERADA);
  if (!c.unidadeNegocio) { un.className = "unidade warn"; un.textContent = "Unidade de Negócio não visível na tela"; }
  else if (daPlugg) { un.className = "unidade ok"; un.textContent = `Unidade de Negócio: ${c.unidadeNegocio}`; }
  else { un.className = "unidade bad"; un.textContent = `Unidade de Negócio: ${c.unidadeNegocio} (não é ${UNIDADE_ESPERADA})`; }
  box.appendChild(document.createElement("br"));
  box.appendChild(un);

  $("chamado-acoes").hidden = false;
  const enviar = async (rota) => {
    avisar("Enviando para o N1 Toolbox…");
    const r = await pedir("enviarCaso", { caso: c, rota });
    if (r && r.ok) window.close();
    else avisar(r && r.erro && !/fetch|Failed/i.test(r.erro) ? r.erro : FECHADO);
  };
  $("enviar-analise").disabled = Boolean(c.unidadeNegocio) && !daPlugg;
  $("enviar-analise").title = $("enviar-analise").disabled ? `Só chamados da Unidade de Negócio ${UNIDADE_ESPERADA} são analisados.` : "";
  $("enviar-analise").onclick = () => enviar("analysis");
  $("enviar-n2").onclick = () => enviar("n2");
  $("copiar-num").onclick = () => copiar(c.numero || c.id, $("copiar-num"));
}

function semCaso(aba) {
  const sf = aba && /\.(lightning\.force|my\.salesforce)\.com\//.test(aba.url || "");
  $("chamado").textContent = sf
    ? "Não encontrei um chamado (Case) nesta página. Abra o chamado e, se ele já estiver aberto, recarregue a página (F5)."
    : "Abra um chamado (Case) no Salesforce para reconhecê-lo aqui.";
}

// Chamado aberto na aba atual (Salesforce). Só é enviado ao N1 Toolbox quando o analista clica.
chrome.tabs.query({ active: true, currentWindow: true }, async ([aba]) => {
  if (!aba) return semCaso(aba);
  const perguntar = () => new Promise((resolve) =>
    chrome.tabs.sendMessage(aba.id, { type: "N1_CHAMADO" }, (resp) => resolve(chrome.runtime.lastError ? undefined : resp)));
  let resp = await perguntar();
  if (resp === undefined && /\.(lightning\.force|my\.salesforce)\.com\//.test(aba.url || "")) {
    // Aba aberta antes de instalar/atualizar a extensão: injeta o leitor e pergunta de novo.
    try {
      await chrome.scripting.executeScript({ target: { tabId: aba.id }, files: ["salesforce.js"] });
      resp = await perguntar();
    } catch { /* sem permissão nesta página */ }
  }
  if (resp && resp.chamado) mostrarCaso(resp.chamado);
  else semCaso(aba);
});

// Formatador de pedidos — mesma regra do N1 Toolbox (packages/core/order-formatter.ts).
function formatar() {
  const ids = $("pedidos").value.split(/[\s,;|]+/).map((s) => s.trim()).filter(Boolean);
  const lista = $("dedupe").checked ? [...new Set(ids)] : ids;
  const saida = lista.join("|");
  $("saida").textContent = saida;
  $("copiar").disabled = !saida;
  $("copiar").textContent = saida ? `Copiar ${lista.length} pedido(s)` : "Copiar";
}
$("pedidos").addEventListener("input", formatar);
$("dedupe").addEventListener("change", formatar);
$("copiar").onclick = () => copiar($("saida").textContent, $("copiar"));
