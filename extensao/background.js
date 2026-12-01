// Processo em segundo plano da extensão N1 Toolbox.
// - Guarda o último chamado enviado pelo analista (somente nesta sessão do navegador).
// - Pesquisa no Jira Cloud com a SESSÃO do analista: a requisição vai para o próprio Jira, que aplica as
//   permissões do usuário logado. A extensão não lê, copia nem armazena cookies ou senhas.
const JIRA = "https://pluggto.atlassian.net";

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
  async getCase() {
    const { caso } = await chrome.storage.session.get("caso");
    return caso || null;
  },
  async setCase(caso) {
    await chrome.storage.session.set({ caso: { ...caso, capturadoEm: new Date().toISOString() } });
    return true;
  },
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
  async status() {
    return { versao: chrome.runtime.getManifest().version, jira: JIRA };
  },
};

chrome.runtime.onMessage.addListener((msg, _sender, responder) => {
  const acao = msg && acoes[msg.acao];
  if (!acao) return false;
  acao(msg.payload || {})
    .then((data) => responder({ ok: true, data }))
    .catch((e) => responder({ ok: false, erro: e.message || String(e) }));
  return true; // resposta assíncrona
});
