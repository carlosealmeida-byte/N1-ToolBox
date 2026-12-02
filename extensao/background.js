// Processo em segundo plano da extensão N1 Toolbox.
// - Conversa com o aplicativo N1 Toolbox pelo motor local (127.0.0.1:47615): leva o chamado que o analista
//   mandou analisar e atende as buscas no Jira que o aplicativo pede. Não abre abas nem janelas.
// - Pesquisa no Jira Cloud com a SESSÃO do analista: a requisição vai para o próprio Jira, que aplica as
//   permissões do usuário logado. A extensão não lê, copia nem armazena cookies ou senhas.
const JIRA = "https://pluggto.atlassian.net";
const MOTOR = "http://127.0.0.1:47615";
const VERSAO = chrome.runtime.getManifest().version;

function adfToText(node) {
  if (!node) return "";
  if (typeof node === "string") return node;
  if (node.type === "text") return node.text || "";
  if (node.type === "hardBreak") return "\n";
  if (node.type === "mention") return node.attrs?.text || "";
  if (node.type === "inlineCard" || node.type === "blockCard") return node.attrs?.url || "";
  const inner = (node.content || []).map(adfToText).join("");
  return ["paragraph", "heading", "listItem", "codeBlock", "blockquote", "panel"].includes(node.type) ? inner + "\n" : inner;
}

async function jira(path) {
  let r;
  try {
    r = await fetch(JIRA + path, { credentials: "include", headers: { Accept: "application/json" } });
  } catch {
    throw new Error("Sem conexão com o Jira (pluggto.atlassian.net). Verifique a internet/VPN.");
  }
  if (r.status === 401 || r.status === 403 || r.redirected)
    throw new Error("Não foi possível acessar o Jira. Entre no Jira (pluggto.atlassian.net) neste navegador e tente de novo.");
  if (!r.ok) throw new Error(`O Jira respondeu ${r.status}.`);
  return r.json();
}

function jqlText(termos) {
  const limpo = String(termos || "").replace(/["\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 200);
  return `text ~ "${limpo}" ORDER BY updated DESC`;
}

const acoes = {
  async jiraSearch({ termos, max = 15 }) {
    const jql = jqlText(termos);
    const campos = "summary,status,issuetype,priority,updated,fixVersions,resolution";
    const d = await jira(`/rest/api/3/search/jql?jql=${encodeURIComponent(jql)}&maxResults=${max}&fields=${campos}`);
    return {
      jql,
      urlBusca: `${JIRA}/issues/?jql=${encodeURIComponent(jql)}`,
      issues: (d.issues || []).map((i) => ({
        key: i.key,
        titulo: i.fields?.summary || "",
        status: i.fields?.status?.name || "",
        tipo: i.fields?.issuetype?.name || "",
        prioridade: i.fields?.priority?.name || "",
        resolucao: i.fields?.resolution?.name || "",
        versoes: (i.fields?.fixVersions || []).map((v) => v.name),
        atualizado: i.fields?.updated || "",
        url: `${JIRA}/browse/${i.key}`,
      })),
    };
  },
  async jiraIssue({ key }) {
    if (!/^[A-Z][A-Z0-9]+-\d+$/.test(key || "")) throw new Error("Chave do Jira inválida.");
    const d = await jira(`/rest/api/3/issue/${key}?fields=summary,description,comment,status,resolution,fixVersions,issuelinks`);
    const f = d.fields || {};
    return {
      key, titulo: f.summary || "", status: f.status?.name || "", resolucao: f.resolution?.name || "",
      versoes: (f.fixVersions || []).map((v) => v.name),
      descricao: adfToText(f.description).trim(),
      comentarios: (f.comment?.comments || []).slice(-15).map((c) => ({ autor: c.author?.displayName || "", data: c.created, texto: adfToText(c.body).trim() })),
      relacionadas: (f.issuelinks || []).map((l) => (l.outwardIssue || l.inwardIssue)?.key).filter(Boolean),
      url: `${JIRA}/browse/${key}`,
    };
  },
};

/* ---------- Motor do aplicativo ---------- */

async function motor(caminho, corpo, timeoutMs = 8000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(MOTOR + caminho, {
      method: corpo === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json", "X-N1-Extensao": VERSAO },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: ctrl.signal, cache: "no-store",
    });
    const dados = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(dados.erro || `O N1 Toolbox respondeu ${r.status}.`);
    return dados;
  } finally {
    clearTimeout(t);
  }
}

// Atualização da extensão sem mexer no navegador: o app instalado traz a pasta "extensao" nova;
// se a versão que veio com o app for mais nova que esta, a extensão se recarrega e passa a usar a pasta nova.
const numeros = (v) => String(v || "").split(".").map((n) => parseInt(n, 10) || 0);
function maisNova(a, b) {
  const x = numeros(a), y = numeros(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}
async function conferirVersao(status) {
  const doApp = status && status.extensao;
  if (!doApp || !maisNova(doApp, VERSAO)) return;
  // Só uma tentativa por versão: se esta extensão foi carregada de outra pasta, não fica recarregando.
  const { recarregadaPara } = await chrome.storage.local.get("recarregadaPara");
  if (recarregadaPara === doApp) return;
  await chrome.storage.local.set({ recarregadaPara: doApp });
  chrome.runtime.reload();
}

// Fica esperando pedidos do aplicativo (buscas no Jira) enquanto ele estiver aberto.
let ouvindo = false;
async function ouvirAplicativo() {
  if (ouvindo) return;
  ouvindo = true;
  try {
    await conferirVersao(await motor("/api/status", undefined, 3000));
  } catch {
    ouvindo = false;
    return; // app fechado: o alarme tenta de novo em 1 minuto
  }
  // Mantém o service worker vivo enquanto o app está aberto (chamadas de API reiniciam o relógio do Chrome).
  const vivo = setInterval(() => chrome.runtime.getPlatformInfo(() => {}), 20_000);
  try {
    for (;;) {
      let resp;
      try {
        resp = await motor("/api/extensao/proximo", undefined, 35_000);
      } catch {
        break; // app fechado: o alarme tenta de novo em 1 minuto
      }
      const pedido = resp && resp.pedido;
      if (!pedido) continue;
      const acao = acoes[pedido.acao];
      let resposta;
      try {
        if (!acao) throw new Error("Ação não suportada pela extensão.");
        resposta = { id: pedido.id, ok: true, data: await acao(pedido.payload || {}) };
      } catch (e) {
        resposta = { id: pedido.id, ok: false, erro: e.message || String(e) };
      }
      await motor("/api/extensao/resposta", resposta).catch(() => {});
    }
  } finally {
    clearInterval(vivo);
    ouvindo = false;
  }
}

chrome.alarms.create("n1-ouvir", { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === "n1-ouvir") ouvirAplicativo(); });
chrome.runtime.onStartup.addListener(ouvirAplicativo);
chrome.runtime.onInstalled.addListener(ouvirAplicativo);
ouvirAplicativo();

// Pedidos do popup.
const doPopup = {
  async status() {
    try {
      const s = await motor("/api/status", undefined, 1500);
      ouvirAplicativo();
      conferirVersao(s);
      return { aberto: s.app === "synchub" };
    } catch {
      return { aberto: false };
    }
  },
  async enviarCaso({ caso, rota }) {
    await motor("/api/extensao/caso", { caso, rota }, 5000);
    ouvirAplicativo();
    return true;
  },
  async abrir({ rota }) {
    await motor("/api/extensao/abrir", { rota: rota || "" }, 3000);
    return true;
  },
};

chrome.runtime.onMessage.addListener((msg, _sender, responder) => {
  const acao = msg && doPopup[msg.acao];
  if (!acao) return false;
  acao(msg.payload || {})
    .then((data) => responder({ ok: true, data }))
    .catch((e) => responder({ ok: false, erro: e.name === "AbortError" ? "O N1 Toolbox não respondeu." : (e.message || String(e)) }));
  return true; // resposta assíncrona
});
