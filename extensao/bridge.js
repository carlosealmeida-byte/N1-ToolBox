// Ponte entre a página do N1 Toolbox (127.0.0.1) e a extensão.
// A página só pode pedir as ações abaixo; nada além disso é exposto.
const PERMITIDAS = new Set(["status", "getCase", "jiraSearch", "jiraIssue"]);

window.addEventListener("message", (e) => {
  if (e.source !== window || !e.data) return;
  if (e.data.type === "N1_TOOLBOX_PING") {
    window.postMessage({ type: "N1_TOOLBOX_PONG", versao: chrome.runtime.getManifest().version }, window.location.origin);
    return;
  }
  if (e.data.type !== "N1_EXT_REQUEST" || !PERMITIDAS.has(e.data.acao)) return;
  const { id, acao, payload } = e.data;
  chrome.runtime.sendMessage({ acao, payload }, (resp) => {
    const r = chrome.runtime.lastError ? { ok: false, erro: "Extensão indisponível. Recarregue a página." } : resp;
    window.postMessage({ type: "N1_EXT_RESPONSE", id, ...r }, window.location.origin);
  });
});
