const BASE = "http://127.0.0.1:47615/";
const $ = (id) => document.getElementById(id);

function abrir(rota) {
  chrome.tabs.create({ url: BASE + (rota ? "#/" + rota : "") });
  window.close();
}

async function copiar(texto, botao) {
  await navigator.clipboard.writeText(texto);
  const antes = botao.textContent;
  botao.textContent = "Copiado!";
  setTimeout(() => (botao.textContent = antes), 1200);
}

// Motor do N1 Toolbox (aberto pelo atalho) — status real, nunca presumido.
fetch(BASE + "api/status", { cache: "no-store" })
  .then((r) => r.json())
  .then((s) => { $("motor").textContent = "conectado"; $("motor").className = "pill on"; })
  .catch(() => {
    $("motor").textContent = "fechado";
    $("motor").className = "pill off";
    $("aviso").textContent = "O N1 Toolbox não está aberto. Abra pelo atalho “N1 Toolbox” da Área de Trabalho para usar Pedidos e Consultas.";
  });

$("abrir").onclick = () => abrir("");
document.querySelectorAll("[data-rota]").forEach((b) => (b.onclick = () => abrir(b.dataset.rota)));

// Chamado aberto na aba atual (Salesforce). Só é enviado ao N1 Toolbox quando o analista clica.
chrome.tabs.query({ active: true, currentWindow: true }, ([aba]) => {
  if (!aba) return;
  chrome.tabs.sendMessage(aba.id, { type: "N1_CHAMADO" }, (resp) => {
    if (chrome.runtime.lastError || !resp || !resp.chamado) return; // não é página de chamado
    const c = resp.chamado;
    const box = $("chamado");
    box.className = "caso";
    box.textContent = "";
    const titulo = document.createElement("b");
    titulo.textContent = c.numero ? `Chamado ${c.numero}` : `Registro ${c.id}`;
    box.appendChild(titulo);
    const info = document.createElement("span");
    info.textContent = [c.assunto, c.status].filter(Boolean).join(" · ") || "Campos não visíveis na tela — abra a aba Detalhes do caso.";
    box.appendChild(info);
    const extra = document.createElement("small");
    extra.className = "muted";
    extra.textContent = ` ${Object.keys(c.campos || {}).length} campos e ${(c.comentarios || []).length} comentários visíveis.`;
    box.appendChild(extra);
    $("chamado-acoes").hidden = false;
    const enviar = (rota) => chrome.runtime.sendMessage({ acao: "setCase", payload: c }, () => abrir(rota));
    $("enviar-analise").onclick = () => enviar("analysis");
    $("enviar-n2").onclick = () => enviar("n2");
    $("copiar-num").onclick = () => copiar(c.numero || c.id, $("copiar-num"));
  });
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
