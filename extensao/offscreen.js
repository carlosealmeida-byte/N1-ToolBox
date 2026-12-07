// Página invisível da extensão (chrome.offscreen) que fica ligada ao aplicativo N1 Toolbox.
// O processo em segundo plano (service worker) do Chrome é desligado depois de alguns segundos parado,
// e com ele caía a espera pelos pedidos do app ("A extensão não pegou o pedido"). Esta página não é
// desligada: ela espera os pedidos do motor e passa cada um ao processo em segundo plano, que acorda para
// atender (Jira, relatório do Salesforce...). Não abre abas nem janelas.
const MOTOR = "http://127.0.0.1:47615";
// Páginas offscreen só têm a parte de mensagens do chrome.runtime: a versão vem no endereço da página.
const VERSAO = new URLSearchParams(location.search).get("v") || "";
const log = (...partes) => chrome.runtime.sendMessage({ tipo: "n1-log", texto: `página invisível: ${partes.join(" ")}` }, () => void chrome.runtime.lastError);
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));

async function motor(caminho, corpo, timeoutMs) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(MOTOR + caminho, {
      method: corpo === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json", "X-N1-Extensao": VERSAO },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: ctrl.signal, cache: "no-store",
    });
    return await r.json().catch(() => ({}));
  } finally {
    clearTimeout(t);
  }
}

function atender(pedido) {
  chrome.runtime.sendMessage({ tipo: "n1-pedido", pedido }, (resposta) => {
    const r = chrome.runtime.lastError || !resposta
      ? { id: pedido.id, ok: false, erro: `Extensão: ${chrome.runtime.lastError?.message || "sem resposta do processo em segundo plano"}` }
      : resposta;
    motor("/api/extensao/resposta", r, 60_000).catch(() => {});
  });
}

(async function ouvir() {
  log("ligada, versão", VERSAO);
  // Contadores separados: com um só, cada recusa zerava o outro e o diagnóstico registrava
  // "app conectado" + "app recusou" a cada 5 s, enchendo o registro de 80 linhas.
  let semResposta = 0, recusas = 0;
  for (;;) {
    let resp;
    try {
      resp = await motor("/api/extensao/proximo", undefined, 35_000);
    } catch (e) {
      if (semResposta++ % 12 === 0) log("app não respondeu:", e.name, e.message); // 1 registro por minuto
      await pausa(5000); // app fechado: tenta de novo em 5 s
      continue;
    }
    if (semResposta) { log("app conectado"); semResposta = 0; }
    if (resp && resp.erro) { // o app recusou (ex.: versão antiga do app): não fica martelando
      if (recusas++ % 12 === 0) log("app recusou:", resp.erro);
      await pausa(5000);
      continue;
    }
    recusas = 0;
    if (resp && resp.pedido) atender(resp.pedido); // sem esperar: um pedido demorado não segura os outros
  }
})();
