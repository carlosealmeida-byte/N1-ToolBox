// Processo em segundo plano da extensão N1 Toolbox.
// - Conversa com o aplicativo N1 Toolbox pelo motor local (127.0.0.1:47615): leva o chamado que o analista
//   mandou analisar e atende as buscas que o aplicativo pede (recebidas pela página invisível offscreen.js).
// - Pesquisa no Jira da Linx (projeto PLUGG) com a SESSÃO do analista: a requisição vai para o próprio Jira,
//   que aplica as permissões do usuário logado. A extensão não lê, copia nem armazena cookies ou senhas.
const JIRA = "https://jira.linx.com.br";
const PROJETO_JIRA = "PLUGG";
const MOTOR = "http://127.0.0.1:47615";
const VERSAO = chrome.runtime.getManifest().version;

// Diagnóstico: registro curto do que a extensão fez (etapas, tempos e erros; sem conteúdo dos chamados).
// O analista copia pelo app (Análise > Copiar diagnóstico) para entendermos falhas na máquina dele.
const LOG = [];
function registrar(...partes) {
  LOG.push(`${new Date().toLocaleTimeString("pt-BR")} ${partes.join(" ")}`);
  if (LOG.length > 80) LOG.splice(0, LOG.length - 80);
}

// Jira Server/Data Center: descrição e comentários já vêm como texto (wiki markup); limpa o básico.
function textoJira(t) {
  return String(t || "").replace(/\{(?:code|noformat|quote)[^}]*\}/g, "").replace(/\[([^|\]]+)\|[^\]]+\]/g, "$1")
    .replace(/!([^!|\s]+)(\|[^!]*)?!/g, "[imagem $1]").replace(/\r/g, "").trim();
}

async function jira(path) {
  const r = await jiraBruto(path).catch((e) => { registrar("jira erro:", e.message); throw e; });
  return r;
}
async function jiraBruto(path) {
  const inicio = Date.now();
  let r;
  // 429 = o Jira limitou as consultas (muitas seguidas). Espera o que ele pedir (Retry-After) e repete até 2 vezes.
  for (let tentativa = 0; ; tentativa++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 15000);
    try {
      r = await fetch(JIRA + path, { credentials: "include", headers: { Accept: "application/json" }, signal: ctrl.signal });
    } catch (e) {
      throw new Error(e.name === "AbortError"
        ? "O Jira (jira.linx.com.br) não respondeu em 15 s. Confira se o Jira abre no navegador."
        : "Sem conexão com o Jira (jira.linx.com.br). Confira a internet.");
    } finally {
      clearTimeout(t);
    }
    if (r.status !== 429 || tentativa >= 2) break;
    const pedido = Number(r.headers.get("retry-after"));
    const espera = Math.min(Number.isFinite(pedido) && pedido > 0 ? pedido * 1000 : 3000 * (tentativa + 1), 10000);
    registrar("jira 429: esperando", `${espera}ms`);
    await esperar(espera);
  }
  registrar("jira", path.split("?")[0], "->", r.status, r.redirected ? `redirecionado p/ ${new URL(r.url).pathname}` : "",
    (r.headers.get("content-type") || "").split(";")[0], `${Date.now() - inicio}ms`);
  if (r.status === 401 || r.status === 403 || (r.redirected && !/\/rest\//.test(r.url)))
    throw new Error("Não foi possível acessar o Jira. Entre no jira.linx.com.br neste navegador e tente de novo.");
  if (r.status === 429) throw new Error("O Jira respondeu 429: limitou as consultas por excesso de buscas seguidas. Espere um minuto e tente de novo.");
  if (!r.ok) throw new Error(`O Jira respondeu ${r.status}.`);
  const tipo = r.headers.get("content-type") || "";
  if (!tipo.includes("json")) throw new Error("O Jira pediu login. Entre no jira.linx.com.br neste navegador e tente de novo.");
  return r.json();
}

const limparTermo = (t) => String(t || "").replace(/["\\~*?^(){}\[\]:!+&|-]/g, " ").trim();

const CAMPOS_BUSCA = "summary,status,issuetype,priority,updated,fixVersions,resolution";
function resumoIssue(i) {
  return {
    key: i.key,
    titulo: i.fields?.summary || "",
    status: i.fields?.status?.name || "",
    tipo: i.fields?.issuetype?.name || "",
    prioridade: i.fields?.priority?.name || "",
    resolucao: i.fields?.resolution?.name || "",
    versoes: (i.fields?.fixVersions || []).map((v) => v.name),
    atualizado: i.fields?.updated || "",
    url: `${JIRA}/browse/${i.key}`,
  };
}

const CAMPOS_ISSUE = "summary,description,comment,status,resolution,fixVersions,issuelinks,issuetype,priority,assignee,labels,components,created,updated";
/** Issue completa para o Motor de Investigação (mesmo formato de synchub/jira_direto.py). */
function detalheIssue(key, d) {
  const f = d.fields || {};
  const links = (f.issuelinks || []).map((l) => {
    const outra = l.outwardIssue || l.inwardIssue;
    return outra ? { key: outra.key, tipo: (l.outwardIssue ? l.type?.outward : l.type?.inward) || l.type?.name || "", direcao: l.outwardIssue ? "saida" : "entrada", status: outra.fields?.status?.name || "" } : null;
  }).filter(Boolean);
  const historico = (d.changelog?.histories || []).flatMap((h) => (h.items || []).filter((i) => i.field === "status")
    .map((i) => ({ autor: h.author?.displayName || "", data: h.created || "", campo: "status", de: i.fromString || "", para: i.toString || "" }))).slice(-20);
  return {
    key, titulo: f.summary || "", status: f.status?.name || "", categoriaStatus: f.status?.statusCategory?.key || "", resolucao: f.resolution?.name || "",
    versoes: (f.fixVersions || []).map((v) => v.name),
    descricao: textoJira(f.description),
    comentarios: (f.comment?.comments || []).slice(-15).map((c) => ({ autor: c.author?.displayName || "", data: c.created, texto: textoJira(c.body) })),
    relacionadas: links.map((l) => l.key), links, historico,
    tipo: f.issuetype?.name || "", prioridade: f.priority?.name || "", responsavel: f.assignee?.displayName || "",
    labels: f.labels || [], componentes: (f.components || []).map((c) => c.name), criado: f.created || "", atualizado: f.updated || "",
    url: `${JIRA}/browse/${key}`,
  };
}

const acoes = {
  // Duas buscas no projeto PLUGG: uma exigindo os 3 termos principais e outra com qualquer um dos 6 primeiros.
  // As issues são ordenadas por quantos termos aparecem no título (mais parecidas primeiro).
  async jiraSearch({ termos, max = 15 }) {
    max = Math.min(Math.max(Number(max) || 15, 1), 50);
    const lista = [...new Set(String(termos || "").split(/\s+/).map(limparTermo).filter((t) => t.length > 1))];
    if (!lista.length) return { jql: "", urlBusca: `${JIRA}/projects/${PROJETO_JIRA}/issues`, issues: [] };
    const estrita = `project = ${PROJETO_JIRA} AND text ~ "${lista.slice(0, 3).join(" ")}" ORDER BY updated DESC`;
    const ampla = `project = ${PROJETO_JIRA} AND (${lista.slice(0, 6).map((t) => `text ~ "${t}"`).join(" OR ")}) ORDER BY updated DESC`;
    const buscar = (jql, n) => jira(`/rest/api/2/search?jql=${encodeURIComponent(jql)}&maxResults=${n}&fields=${CAMPOS_BUSCA}`);
    // Uma consulta de cada vez (o Jira limita requisições por usuário): a ampla só se a estrita trouxe pouco.
    // Mesma regra do motor (synchub/jira_direto.py). Antes as duas iam juntas e o 429 aparecia mais fácil.
    const a = await buscar(estrita, max);
    const b = (a.issues || []).length < max ? await buscar(ampla, 40) : { issues: [] };
    const vistos = new Map();
    for (const i of [...(a.issues || []), ...(b.issues || [])]) if (!vistos.has(i.key)) vistos.set(i.key, i);
    const estritas = new Set((a.issues || []).map((i) => i.key));
    const norm = (s) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const pontos = (i) => lista.filter((t) => norm(i.fields?.summary || "").includes(norm(t))).length + (estritas.has(i.key) ? 2 : 0);
    const issues = [...vistos.values()].sort((x, y) => pontos(y) - pontos(x)).slice(0, max).map(resumoIssue);
    return { jql: ampla, urlBusca: `${JIRA}/issues/?jql=${encodeURIComponent(ampla)}`, issues };
  },
  async jiraIssue({ key }) {
    if (!/^[A-Z][A-Z0-9]+-\d+$/.test(key || "")) throw new Error("Chave do Jira inválida.");
    // Só campos de API documentados (REST v2). Sem changelog completo: só as mudanças de status (até 20), para a linha do tempo.
    const d = await jira(`/rest/api/2/issue/${key}?fields=${CAMPOS_ISSUE}&expand=changelog`);
    return detalheIssue(key, d);
  },
};

/* ---------- Salesforce: casos parecidos (com a sessão do analista) ---------- */
// Não há API liberada: a extensão abre a busca do próprio Salesforce numa janela MINIMIZADA, lê a lista de
// resultados e abre os primeiros casos (na mesma janela) só para ler o que aparece na tela, inclusive a
// Unidade de Negócio. Só entram casos da PLUGG.TO. Depois fecha a janela. Nada é alterado no Salesforce.
const UNIDADE = "PLUGG.TO";
const normalUn = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "").toUpperCase();
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

function urlBusca(base, termo) {
  const estado = { componentDef: "forceSearch:searchPageDesktop", attributes: { term: termo, scopeMap: { type: "TOP_RESULTS" }, groupId: "DEFAULT" }, state: {} };
  const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(estado))));
  return `${base}/one/one.app#${b64}`;
}

function carregou(tabId, timeoutMs = 30000) {
  return new Promise((ok) => {
    const fim = setTimeout(() => { chrome.tabs.onUpdated.removeListener(ouvir); ok(false); }, timeoutMs);
    function ouvir(id, info) {
      if (id === tabId && info.status === "complete") { clearTimeout(fim); chrome.tabs.onUpdated.removeListener(ouvir); ok(true); }
    }
    chrome.tabs.onUpdated.addListener(ouvir);
    // A aba pode já ter terminado de carregar antes de começarmos a ouvir.
    chrome.tabs.get(tabId).then((t) => { if (t.status === "complete") ouvir(tabId, { status: "complete" }); }).catch(() => {});
  });
}

// Roda dentro da página de resultados: espera aparecerem links para casos (Case) e devolve id + texto da linha.
function lerResultadosNaPagina(maximo) {
  const todos = (root, sel, out = []) => {
    root.querySelectorAll(sel).forEach((el) => out.push(el));
    root.querySelectorAll("*").forEach((el) => { if (el.shadowRoot) todos(el.shadowRoot, sel, out); });
    return out;
  };
  return new Promise((ok) => {
    const inicio = Date.now();
    const tentar = () => {
      const achados = new Map();
      for (const a of todos(document, "a[href*='/lightning/r/Case/'], a[href*='/lightning/r/500'], a[data-recordid^='500']")) {
        const m = (a.getAttribute("href") || "").match(/\/(500[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?)/) || [null, a.getAttribute("data-recordid")];
        if (!m[1] || achados.has(m[1])) continue;
        const linha = a.closest("tr, li, article, [role='row']") || a.parentElement;
        achados.set(m[1], { id: m[1], texto: (linha?.innerText || a.innerText || "").replace(/\s+/g, " ").trim().slice(0, 300) });
      }
      if (achados.size || Date.now() - inicio > 20000) ok([...achados.values()].slice(0, maximo));
      else setTimeout(tentar, 800);
    };
    tentar();
  });
}

async function lerCaso(tabId, prazoMs = 14000) {
  const fim = Date.now() + Math.max(2000, prazoMs);
  while (Date.now() < fim) { // o Lightning desenha os campos aos poucos
    await esperar(700);
    const resp = await new Promise((ok) => chrome.tabs.sendMessage(tabId, { type: "N1_CHAMADO" }, (r) => ok(chrome.runtime.lastError ? null : r)));
    const c = resp && resp.chamado;
    if (c && (c.unidadeNegocio || Object.keys(c.campos || {}).length > 8)) return c;
  }
  return null;
}

const CAMPOS_SOLUCAO = /solu[cç][aã]o|resolu[cç][aã]o|causa|resposta|conclus/i;
// Motor de Investigação: campos do caso sem dados pessoais (telefone, e-mail, endereço, CPF...) e com tamanho limitado.
const CAMPO_PESSOAL = /telefone|phone|celular|mobile|e-?mail|endere[cç]o|address|cpf|\brg\b|nascimento|birth|whatsapp|fax|nome do contato|contact name/i;
function camposDoCaso(campos) {
  const out = {};
  for (const [k, v] of Object.entries(campos || {})) {
    if (CAMPO_PESSOAL.test(k) || !String(v || "").trim()) continue;
    out[k.slice(0, 80)] = String(v).slice(0, 2000);
    if (Object.keys(out).length >= 60) break;
  }
  return out;
}
function principaisDoCaso(campos) {
  const achar = (re) => Object.entries(campos || {}).find(([k]) => re.test(k))?.[1] || "";
  return {
    descricao: achar(/^descri[cç][aã]o$|^description$/i), prioridade: achar(/^prioridade$|^priority$/i),
    conta: achar(/^nome da conta$|^conta$|^account name$/i), unidadeNegocio: achar(/unidade de neg[oó]cio|business unit/i),
    criadoEm: achar(/data\/hora de abertura|data de abertura|date\/time opened|created date/i),
    atualizadoEm: achar(/data da [uú]ltima modifica[cç][aã]o|last modified date/i),
  };
}

const PRAZO_SF = 80000; // a janela do app espera até ~100 s; devolve o que tiver lido até aqui

acoes.sfBuscar = async function ({ termos, base, ignorar, max = 5 }) {
  const inicio = Date.now();
  const resta = () => PRAZO_SF - (Date.now() - inicio);
  let raiz;
  try { raiz = new URL(base); } catch { throw new Error("Endereço do Salesforce inválido (Configurações > Integrações)."); }
  if (!/\.(lightning\.force|my\.salesforce)\.com$/.test(raiz.hostname)) throw new Error("Endereço do Salesforce inválido (Configurações > Integrações).");
  const termo = String(termos || "").replace(/\s+/g, " ").trim().split(" ").slice(0, 4).join(" ").slice(0, 120);
  if (!termo) return { casos: [], lidos: 0, outrasUnidades: 0 };
  registrar("sf: buscando", termo.split(" ").length, "termos");
  const janela = await chrome.windows.create({ url: urlBusca(raiz.origin, termo), state: "minimized", focused: false });
  const tabId = janela.tabs[0].id;
  const resultado = { casos: [], lidos: 0, outrasUnidades: 0, encontrados: 0, incompleto: false };
  try {
    registrar("sf: página de busca carregou:", await carregou(tabId, 25000), `${Date.now() - inicio}ms`);
    let [{ result: resultados }] = await chrome.scripting.executeScript({ target: { tabId }, func: lerResultadosNaPagina, args: [12] });
    const palavras = termo.split(" ");
    if (!(resultados || []).length && palavras.length > 2 && resta() > 30000) { // a busca do Salesforce exige todos os termos: tenta com menos
      registrar("sf: 0 resultados, tentando com 2 termos");
      await chrome.tabs.update(tabId, { url: urlBusca(raiz.origin, palavras.slice(0, 2).join(" ")) });
      await esperar(1500); // só o "#" muda: a página não recarrega, a leitura abaixo espera os resultados
      [{ result: resultados }] = await chrome.scripting.executeScript({ target: { tabId }, func: lerResultadosNaPagina, args: [12] });
    }
    resultado.encontrados = (resultados || []).length;
    registrar("sf: resultados na busca:", resultado.encontrados, `${Date.now() - inicio}ms`);
    const candidatos = (resultados || []).filter((r) => r.id !== ignorar && !String(ignorar || "").startsWith(r.id.slice(0, 15))).slice(0, max + 3);
    // Abre os casos ao mesmo tempo (abas da mesma janela minimizada) para não somar o tempo de cada um.
    const abas = await Promise.all(candidatos.map((r) => chrome.tabs.create({ windowId: janela.id, url: `${raiz.origin}/lightning/r/Case/${r.id}/view`, active: false })));
    const lidos = await Promise.all(abas.map(async (aba, i) => {
      const pronto = await carregou(aba.id, Math.max(5000, resta() - 15000));
      const c = pronto ? await lerCaso(aba.id, resta() - 3000) : null;
      return c && { c, r: candidatos[i] };
    }));
    for (const item of lidos) {
      if (!item) continue;
      const { c, r } = item;
      resultado.lidos++;
      if (normalUn(c.unidadeNegocio) !== normalUn(UNIDADE)) { resultado.outrasUnidades++; continue; }
      if (resultado.casos.length >= max) continue;
      const solucao = Object.entries(c.campos || {}).filter(([k]) => CAMPOS_SOLUCAO.test(k)).map(([k, v]) => `${k}: ${v}`);
      resultado.casos.push({
        id: c.id, numero: c.numero, url: `${raiz.origin}/lightning/r/Case/${c.id}/view`, assunto: c.assunto, status: c.status,
        descricao: (c.descricao || "").slice(0, 1500), solucao, comentarios: (c.comentarios || []).slice(0, 6), resultado: r.texto,
      });
    }
    resultado.incompleto = resultado.lidos < candidatos.length;
    registrar("sf: casos lidos", resultado.lidos, "de", candidatos.length, "· PLUGG.TO:", resultado.casos.length,
      "· outras unidades:", resultado.outrasUnidades, `· ${Date.now() - inicio}ms`);
    return resultado;
  } catch (e) {
    registrar("sf erro:", e.message);
    throw e;
  } finally {
    chrome.windows.remove(janela.id).catch(() => {});
  }
};

// Um caso parecido (já fechado): abre numa janela minimizada só para ler o que está na tela — campos de
// solução e o feed (e-mails e comentários), onde fica registrado como foi resolvido. Nada é alterado.
// Roda na página do caso: mostra o feed (aba Feed/Atividade) e rola para o Lightning carregar os itens.
function mostrarFeed() {
  const todos = (root, sel, out = []) => {
    root.querySelectorAll(sel).forEach((el) => out.push(el));
    root.querySelectorAll("*").forEach((el) => { if (el.shadowRoot) todos(el.shadowRoot, sel, out); });
    return out;
  };
  const aba = todos(document, "a[role='tab'], button[role='tab'], li[role='presentation'] a")
    .find((el) => /^(feed|atividade|activity|e-?mails?)$/i.test((el.textContent || "").trim()) && el.getAttribute("aria-selected") !== "true");
  if (aba && !todos(document, "article.cuf-feedElement, li.slds-feed__item, .forceChatterFeedItem").length) aba.click();
  for (const el of [document.scrollingElement, ...todos(document, ".slds-scrollable_y, .slds-scrollable, .oneContent, .windowViewMode-normal")]) {
    if (el && el.scrollHeight > el.clientHeight) el.scrollTop = el.scrollHeight;
  }
  todos(document, "button, a").filter((b) => /^(mostrar mais|ver mais|carregar mais|show more|view more)$/i.test((b.textContent || "").trim())).slice(0, 3).forEach((b) => b.click());
}

// Acha o ID do caso pela busca do Salesforce (número do caso ou, sem número, o assunto), numa janela minimizada.
async function idPelaBusca(raiz, numero, assunto) {
  const termo = numero || String(assunto || "").replace(/["“”]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  if (termo.length < 2) throw new Error("O caso não tem número nem assunto para pesquisar.");
  const janela = await chrome.windows.create({ url: urlBusca(raiz.origin, termo), state: "minimized", focused: false });
  try {
    await carregou(janela.tabs[0].id, 25000);
    const [{ result }] = await chrome.scripting.executeScript({ target: { tabId: janela.tabs[0].id }, func: lerResultadosNaPagina, args: [10] });
    const lista = result || [];
    const chave = (numero || String(assunto || "").slice(0, 25)).toLowerCase();
    const achado = lista.find((x) => x.texto.toLowerCase().includes(chave)) || (numero ? null : lista[0]);
    if (!achado) throw new Error(`Não achei o caso ${numero || ""} na busca do Salesforce.`);
    return achado.id;
  } finally {
    chrome.windows.remove(janela.id).catch(() => {});
  }
}

acoes.sfIdCaso = async function ({ base, numero, assunto }) {
  let raiz;
  try { raiz = new URL(base); } catch { throw new Error("Endereço do Salesforce inválido (Configurações > Integrações)."); }
  if (!/\.(lightning\.force|my\.salesforce)\.com$/.test(raiz.hostname)) throw new Error("Endereço do Salesforce inválido (Configurações > Integrações).");
  const id = await idPelaBusca(raiz, String(numero || "").replace(/\D/g, ""), assunto);
  return { id, url: `${raiz.origin}/lightning/r/Case/${id}/view` };
};

// Leitura do caso pela página clássica do Salesforce (HTML pronto no servidor): não abre janela e não depende
// do Lightning desenhar o feed, que numa janela minimizada fica vazio. Só leitura, com a sessão do navegador.
// Entidades com nome que o Salesforce às vezes usa (acentos do português); &amp; fica por último.
const ENTIDADES = {};
for (const [sufixo, marca] of [["acute", "\u0301"], ["grave", "\u0300"], ["circ", "\u0302"], ["tilde", "\u0303"], ["uml", "\u0308"]])
  for (const l of "aeiouAEIOUnN") ENTIDADES[l + sufixo] = (l + marca).normalize("NFC");
Object.assign(ENTIDADES, { ccedil: "ç", Ccedil: "Ç", ordm: "º", ordf: "ª", deg: "°", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“" });
// fromCodePoint (e não fromCharCode): emojis e outros caracteres acima de U+FFFF chegavam quebrados.
const codigo = (n, original) => (Number.isInteger(n) && n >= 0 && n <= 0x10ffff ? String.fromCodePoint(n) : original);
const decodificar = (h) => String(h || "")
  .replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div|li|tr)>/gi, "\n").replace(/<[^>]+>/g, "")
  .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (m, n) => codigo(Number(n), m)).replace(/&#x([0-9a-f]+);/gi, (m, n) => codigo(parseInt(n, 16), m))
  .replace(/&([a-zA-Z]+);/g, (m, n) => (n !== "amp" && ENTIDADES[n]) || m)
  .replace(/&amp;/g, "&").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();

/** Pares rótulo → valor das páginas de detalhe clássicas (td.labelCol + td.dataCol). */
function camposClassicos(html) {
  const out = {};
  const re = /<td[^>]*class="[^"]*labelCol[^"]*"[^>]*>([\s\S]*?)<\/td>\s*<td[^>]*class="[^"]*data2?Col[^"]*"[^>]*>([\s\S]*?)<\/td>/gi;
  for (const m of html.matchAll(re)) {
    const k = decodificar(m[1]).replace(/\s+/g, " ").trim();
    if (k && !(k in out)) out[k] = decodificar(m[2]);
  }
  return out;
}

// Ritmo da leitura em lote: começa rápido e se ajusta. Se o Salesforce responder 429/503 ou demorar demais,
// cai pela metade; lote sem nenhum sinal sobe um pouco. Fica entre 2 e 16 casos ao mesmo tempo.
let sinaisDeLimite = 0;
let casosAoMesmoTempo = 10;

async function paginaClassica(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(url, { credentials: "include", signal: ctrl.signal, cache: "no-store" });
    if (r.status === 429 || r.status === 503) sinaisDeLimite++; // o Salesforce pediu para ir mais devagar
    const html = await r.text();
    const verificacao = r.redirected && /identity\/verification|\/login|secur\/frontdoor/i.test(r.url);
    return { ok: r.ok && !verificacao, html, verificacao, status: r.status };
  } catch (e) {
    sinaisDeLimite++; // tempo esgotado ou conexão recusada também contam como sinal de excesso
    throw e;
  } finally {
    clearTimeout(t);
  }
}

const quandoEmail = (d) => { const m = String(d).match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/); return m ? Date.UTC(+m[3], +m[2] - 1, +m[1], +(m[4] || 0), +(m[5] || 0)) : 0; };

/** E-mails do caso (EmailMessage, IDs 02s…) pela página clássica de cada um: remetente, data, se é de entrada e o corpo em texto. */
async function emailsClassicos(classico, ids, max, limiteCorpo, aoMesmoTempo = 1) {
  // Baixa as páginas dos e-mails em paralelo (aoMesmoTempo por vez) e lê na ordem original.
  const lista = ids.slice(0, max);
  const paginas = [];
  for (let i = 0; i < lista.length; i += aoMesmoTempo)
    paginas.push(...await Promise.all(lista.slice(i, i + aoMesmoTempo).map((id) => paginaClassica(`https://${classico}/${id}?isdtp=p1`).catch(() => null))));
  const feed = [];
  for (const p of paginas) {
    if (!p?.ok) continue;
    const f = camposClassicos(p.html);
    const pegar = (re) => Object.entries(f).find(([k]) => re.test(k))?.[1] || "";
    const corpo = pegar(/corpo do texto|corpo de texto|text body/i) || pegar(/corpo.*html|html body/i);
    if (!corpo) continue;
    // A caixa "Entrada" vem como imagem (checkbox_checked / alt="Marcado"): sem ela no texto, olha o HTML da célula.
    const celulaEntrada = p.html.match(/>\s*(?:Entrada|Incoming)\s*<\/td>\s*<td[^>]*>([\s\S]{0,400}?)<\/td>/i)?.[1] || "";
    feed.push({
      autor: pegar(/nome do remetente|from name/i) || pegar(/endere[cç]o do remetente|from address|^de$/i),
      de: pegar(/endere[cç]o do remetente|from address/i),
      data: pegar(/data da mensagem|message date/i),
      assunto: pegar(/^assunto$|^subject$/i),
      corpo: corpo.slice(0, limiteCorpo),
      entrada: /marcad|checked|true|sim/i.test(pegar(/^entrada$|incoming/i)) || /checkbox_checked|alt="(?:Marcado|Checked)"/i.test(celulaEntrada),
    });
  }
  return feed;
}

async function lerCasoClassico(raiz, idCaso) {
  const classico = raiz.hostname.replace(/\.lightning\.force\.com$/, ".my.salesforce.com");
  if (!/\.my\.salesforce\.com$/.test(classico)) return null;
  const caso = await paginaClassica(`https://${classico}/${idCaso}?isdtp=p1`);
  const ids = [...new Set([...caso.html.matchAll(/\/(02s[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?)\b/g)].map((m) => m[1]))];
  registrar("sf caso clássico:", caso.status, caso.verificacao ? "pediu verificação" : "", `${ids.length} e-mails`, `${Math.round(caso.html.length / 1024)}KB`);
  if (!caso.ok || !ids.length) return null;
  const campos = camposClassicos(caso.html);
  const achar = (re) => Object.entries(campos).find(([k]) => re.test(k))?.[1] || "";
  const feed = await emailsClassicos(classico, ids, 10, 20000);
  registrar("sf caso clássico: lidos", feed.length, "e-mails com texto de", Math.min(ids.length, 10));
  if (!feed.length) return null;
  // Mais recentes primeiro, como no feed do Lightning.
  feed.sort((a, b) => quandoEmail(b.data) - quandoEmail(a.data));
  return {
    id: idCaso, numero: achar(/n[uú]mero do caso|case number/i), status: achar(/^status$/i), assunto: achar(/^assunto$|^subject$/i),
    responsavel: achar(/propriet[aá]rio do caso|case owner/i).replace(/\s*\[alterar\]|\s*\[change\]/i, "").trim(),
    solucao: Object.entries(campos).filter(([k]) => CAMPOS_SOLUCAO.test(k)).map(([k, v]) => `${k}: ${v}`),
    feed: feed.map(({ autor, data, corpo }) => ({ autor, data, corpo })), feedBlocos: ids.length,
    ...principaisDoCaso(campos), campos: camposDoCaso(campos),
    comentarios: feed.slice(0, 20).map((x) => [x.autor, x.data].filter(Boolean).join(" · ") + "\n" + x.corpo),
  };
}

acoes.sfCaso = async function ({ base, id, numero, assunto }) {
  let raiz;
  try { raiz = new URL(base); } catch { throw new Error("Endereço do Salesforce inválido (Configurações > Integrações)."); }
  if (!/\.(lightning\.force|my\.salesforce)\.com$/.test(raiz.hostname)) throw new Error("Endereço do Salesforce inválido (Configurações > Integrações).");
  const temId = /^500[a-zA-Z0-9]{12}([a-zA-Z0-9]{3})?$/.test(id || "");
  const num = String(numero || "").replace(/\D/g, "");
  const inicio = Date.now();
  const idCaso = temId ? id : await idPelaBusca(raiz, num, assunto);
  // 1º: página clássica (sem janela). Se não der (verificação, sem e-mails), abre o caso numa janela minimizada.
  const classico = await lerCasoClassico(raiz, idCaso).catch((e) => { registrar("sf caso clássico: falhou", e.message); return null; });
  if (classico) {
    registrar("sf caso: lido pela página clássica", classico.feed.length, "e-mails", `${Date.now() - inicio}ms`);
    return { ...classico, url: `${raiz.origin}/lightning/r/Case/${idCaso}/view`, feed: classico.feed.slice(0, 20), metodo: "pagina-classica" };
  }
  const janela = await chrome.windows.create({ url: `${raiz.origin}/lightning/r/Case/${idCaso}/view`, state: "minimized", focused: false });
  const tabId = janela.tabs[0].id;
  try {
    await carregou(tabId, 25000);
    const c = await lerCaso(tabId, 20000);
    if (!c) throw new Error("O caso não carregou a tempo no Salesforce.");
    // O feed desenha depois dos campos (e às vezes só quando aparece na tela): abre a aba Feed/Atividade se
    // existir, rola a página para o Lightning carregar e espera os itens pararem de mudar.
    let atual = c, estavel = 0, anterior = -1;
    for (let i = 0; i < 12 && estavel < 2; i++) {
      await chrome.scripting.executeScript({ target: { tabId }, func: mostrarFeed }).catch(() => {});
      await esperar(1200);
      const r = await new Promise((ok) => chrome.tabs.sendMessage(tabId, { type: "N1_CHAMADO" }, (x) => ok(chrome.runtime.lastError ? null : x)));
      if (r?.chamado) atual = r.chamado;
      const n = (atual.feed || []).length;
      estavel = n > 0 && n === anterior ? estavel + 1 : 0;
      anterior = n;
    }
    const solucao = Object.entries(atual.campos || {}).filter(([k]) => CAMPOS_SOLUCAO.test(k)).map(([k, v]) => `${k}: ${v}`);
    registrar("sf caso: lido", (atual.feed || []).length, "itens do feed de", atual.feedBlocos, "blocos", `${Date.now() - inicio}ms`);
    return {
      id: atual.id, numero: atual.numero, url: `${raiz.origin}/lightning/r/Case/${atual.id}/view`, assunto: atual.assunto, status: atual.status,
      responsavel: atual.responsavel || "", solucao, feed: (atual.feed || []).slice(0, 20), feedBlocos: atual.feedBlocos || 0,
      comentarios: (atual.comentarios || []).slice(0, 20),
      ...principaisDoCaso(atual.campos), descricao: atual.descricao || principaisDoCaso(atual.campos).descricao, prioridade: atual.prioridade || "",
      conta: atual.conta || "", unidadeNegocio: atual.unidadeNegocio || "", campos: camposDoCaso(atual.campos), metodo: "lightning",
    };
  } finally {
    chrome.windows.remove(janela.id).catch(() => {});
  }
};

// Base de casos: lê a troca de e-mails de vários casos da base de uma vez, para o app aprender com as respostas
// já dadas (sugestão sem IA). Usa só a página clássica de cada caso e de cada e-mail (requisições de fundo com a
// sessão do navegador): não abre aba nem janela e não altera nada. Caso de outra Unidade de Negócio fica de fora.
/** ID do caso pela busca clássica (HTML pronto no servidor), sem abrir janela: o link do caso que aparece perto do número. */
async function idClassicoPeloNumero(classico, numero) {
  if (!/^\d{4,12}$/.test(numero || "")) return "";
  const p = await paginaClassica(`https://${classico}/_ui/search/ui/UnifiedSearchResults?searchType=2&sen=500&str=${numero}&isdtp=p1`);
  if (!p.ok) return "";
  for (const m of p.html.matchAll(/\/(500[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?)\b/g)) {
    const perto = p.html.slice(Math.max(0, m.index - 400), m.index + 400);
    if (perto.includes(numero)) return m[1];
  }
  return "";
}

const PRAZO_LOTE = 85000; // o app espera até ~100 s por lote; devolve o que tiver lido até aqui

acoes.sfEmailsCasos = async function ({ base, casos, unidade = UNIDADE }) {
  let raiz;
  try { raiz = new URL(base); } catch { throw new Error("Endereço do Salesforce inválido (Configurações > Integrações)."); }
  const classico = raiz.hostname.replace(/\.lightning\.force\.com$/, ".my.salesforce.com");
  if (!/\.my\.salesforce\.com$/.test(classico)) throw new Error("Endereço do Salesforce inválido (Configurações > Integrações).");
  const lista = (Array.isArray(casos) ? casos : []).slice(0, 150)
    .map((c) => ({ id: /^500[a-zA-Z0-9]{12}([a-zA-Z0-9]{3})?$/.test(c?.id || "") ? c.id : "", numero: String(c?.numero || "").replace(/\D/g, "") }))
    .filter((c) => c.id || c.numero);
  const inicio = Date.now();
  const resultado = [];
  let verificacao = false;
  const tentados = [];
  const lerUm = async (c) => {
    if (verificacao || Date.now() - inicio > PRAZO_LOTE) return;
    tentados.push(c.numero || c.id);
    try {
      const id = c.id || await idClassicoPeloNumero(classico, c.numero);
      if (!id) { resultado.push({ ...c, semId: true }); return; }
      const caso = await paginaClassica(`https://${classico}/${id}?isdtp=p1`);
      if (caso.verificacao) { verificacao = true; return; }
      if (!caso.ok) return;
      const campos = camposClassicos(caso.html);
      const achar = (re) => Object.entries(campos).find(([k]) => re.test(k))?.[1] || "";
      const un = achar(/unidade de neg|business unit/i);
      const numero = achar(/n[uú]mero do caso|case number/i) || c.numero;
      if (un && normalUn(un) !== normalUn(unidade)) { resultado.push({ id, numero, outraUnidade: true }); return; }
      const ids = [...new Set([...caso.html.matchAll(/\/(02s[a-zA-Z0-9]{12}(?:[a-zA-Z0-9]{3})?)\b/g)].map((m) => m[1]))];
      const emails = await emailsClassicos(classico, ids, 12, 8000, 6);
      resultado.push({ id, numero, responsavel: achar(/propriet[aá]rio do caso|case owner/i).replace(/\s*\[(alterar|change)\]/i, "").trim(), emails });
    } catch (e) {
      registrar("sf e-mails: caso", c.numero || c.id, "falhou", e.message);
    }
  };
  // Vários casos ao mesmo tempo (ritmo ajustável acima), cada um baixando 6 e-mails por vez.
  const fila = [...lista];
  const sinaisAntes = sinaisDeLimite;
  const paralelo = casosAoMesmoTempo;
  await Promise.all(Array.from({ length: paralelo }, async () => { while (fila.length) await lerUm(fila.shift()); }));
  const sinais = sinaisDeLimite - sinaisAntes;
  casosAoMesmoTempo = sinais ? Math.max(2, Math.floor(paralelo / 2)) : Math.min(16, paralelo + 2);
  registrar("sf e-mails:", resultado.length, "de", lista.length, "casos lidos,", resultado.reduce((n, r) => n + (r.emails?.length || 0), 0), "e-mails",
    verificacao ? "· pediu verificação" : "", `· ${paralelo} ao mesmo tempo, ${sinais} sinais de limite`, `${Date.now() - inicio}ms`);
  if (verificacao && !resultado.length)
    throw new Error("O Salesforce pediu para verificar sua identidade. Abra o Salesforce neste navegador, entre de novo e tente outra vez.");
  return { casos: resultado, pedidos: lista.length, tentados, ms: Date.now() - inicio, paralelo, sinais };
};

// Coloca um texto no corpo do e-mail do chamado aberto (Feed → Email). Só preenche: NUNCA clica em Enviar.
// O analista revisa, ajusta e envia ele mesmo.
function abrirAbaEmail() {
  const todos = (root, sel, out = []) => {
    root.querySelectorAll(sel).forEach((el) => out.push(el));
    root.querySelectorAll("*").forEach((el) => { if (el.shadowRoot) todos(el.shadowRoot, sel, out); });
    return out;
  };
  const aba = todos(document, "a[role='tab'], button[role='tab'], a.tabHeader, li.slds-tabs_default__item a, button")
    .find((el) => /^e-?mail$/i.test((el.textContent || "").trim()) && el.offsetParent !== null);
  if (aba && aba.getAttribute("aria-selected") !== "true") aba.click();
  return Boolean(aba);
}

function colocarNoEditor(texto, soEsteQuadro) {
  const html = texto.split("\n").map((l) => l.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")).join("<br>");
  const inserir = (alvo) => {
    alvo.focus();
    const doc = alvo.ownerDocument;
    const sel = doc.getSelection();
    const r = doc.createRange();
    r.setStart(alvo, 0); r.collapse(true);
    sel.removeAllRanges(); sel.addRange(r);
    // Insere no começo (a assinatura, se houver, continua embaixo).
    const ok = doc.execCommand && doc.execCommand("insertHTML", false, `${html}<br><br>`);
    if (!ok) alvo.insertAdjacentHTML("afterbegin", `${html}<br><br>`);
    alvo.dispatchEvent(new InputEvent("input", { bubbles: true }));
    return true;
  };
  if (soEsteQuadro) {
    // Dentro do quadro do editor (CKEditor): o corpo editável é o próprio body.
    const b = document.body;
    return b && b.isContentEditable && /cke_editable|editable/.test(b.className) ? inserir(b) : false;
  }
  const todos = (root, sel, out = []) => {
    root.querySelectorAll(sel).forEach((el) => out.push(el));
    root.querySelectorAll("*").forEach((el) => { if (el.shadowRoot) todos(el.shadowRoot, sel, out); });
    return out;
  };
  for (const f of todos(document, "iframe.cke_wysiwyg_frame, iframe[title*='editor' i], iframe[title*='Email' i]")) {
    try { const b = f.contentDocument && f.contentDocument.body; if (b && b.isContentEditable && f.offsetParent !== null) return inserir(b); } catch { /* outro domínio */ }
  }
  const ed = todos(document, ".ql-editor[contenteditable='true'], .slds-rich-text-area__content [contenteditable='true'], div[contenteditable='true'][role='textbox']")
    .find((el) => el.offsetParent !== null);
  return ed ? inserir(ed) : false;
}

acoes.sfInserirEmail = async function ({ caso, texto }) {
  if (!/^500[a-zA-Z0-9]{12}([a-zA-Z0-9]{3})?$/.test(caso || "")) throw new Error("Chamado sem ID: abra o chamado pelo N1 (ícone na barra) e tente de novo.");
  if (!String(texto || "").trim()) throw new Error("Nada para inserir.");
  const id15 = caso.slice(0, 15);
  const abas = (await chrome.tabs.query({ url: ["https://*.lightning.force.com/*", "https://*.my.salesforce.com/*"] }))
    .filter((t) => (t.url || "").includes(id15));
  if (!abas.length) throw new Error("Abra o chamado no Salesforce (na aba do navegador) e tente de novo.");
  const aba = abas.find((t) => t.active) || abas[0];
  await chrome.scripting.executeScript({ target: { tabId: aba.id }, func: abrirAbaEmail });
  for (let i = 0; i < 8; i++) {
    await esperar(800);
    const [{ result: noTopo }] = await chrome.scripting.executeScript({ target: { tabId: aba.id }, func: colocarNoEditor, args: [String(texto), false] });
    if (noTopo) { registrar("sf e-mail: texto inserido"); return { ok: true }; }
    const quadros = await chrome.scripting.executeScript({ target: { tabId: aba.id, allFrames: true }, func: colocarNoEditor, args: [String(texto), true] }).catch(() => []);
    if (quadros.some((q) => q.result)) { registrar("sf e-mail: texto inserido (quadro)"); return { ok: true }; }
  }
  throw new Error("Não achei o campo do e-mail. No chamado, abra Feed → Email e tente de novo.");
};

// Base de casos: baixa a exportação (CSV) de um relatório que o próprio analista criou no Salesforce.
// Requisição de fundo com a sessão do navegador: não abre aba nem janela e não altera nada no Salesforce.
/** Tabela de um relatório clássico (table.reportTable): 1ª linha = colunas; linhas de total e agrupamento ficam de fora. */
function tabelaDoRelatorio(html) {
  const m = html.match(/<table[^>]*class="[^"]*reportTable[^"]*"[^>]*>([\s\S]*?)<\/table>/i);
  if (!m) return null;
  let colunas = null;
  const linhas = [];
  for (const tr of m[1].matchAll(/<tr([^>]*)>([\s\S]*?)<\/tr>/gi)) {
    if (/grandTotal|breakRow|summary/i.test(tr[1])) continue;
    const celulas = [...tr[2].matchAll(/<t([hd])\b[^>]*>([\s\S]*?)<\/t\1>/gi)];
    if (!celulas.length) continue;
    const textos = celulas.map((c) => decodificar(c[2]));
    if (!colunas) { if (celulas.every((c) => c[1].toLowerCase() === "h")) colunas = textos.map((t) => t.replace(/\s+/g, " ").trim()); continue; }
    if (textos.length === colunas.length) linhas.push(textos);
  }
  return colunas ? [colunas, ...linhas] : null;
}

/** Visualização do relatório (página clássica, como ao abrir o relatório): não é exportação, então o Salesforce não pede o código.
 *  Mostra no máximo 2.000 linhas; o app junta com a base que já tem. */
async function visualizacaoDoRelatorio(classico, relatorio) {
  const inicio = Date.now();
  const pag = await paginaClassica(`https://${classico}/${relatorio}?isdtp=p1`);
  const tabela = pag.ok ? tabelaDoRelatorio(pag.html) : null;
  const titulo = (pag.html.match(/<title[^>]*>([^<]{0,80})/i)?.[1] || "").trim();
  const resumo = `visualização: ${pag.status}${pag.verificacao ? " pediu verificação" : ""}${titulo ? ` "${titulo}"` : ""}${tabela ? ` ${tabela.length - 1} linhas` : " sem tabela"}`;
  registrar("sf relatório:", resumo, `${Math.round(pag.html.length / 1024)}KB`, `${Date.now() - inicio}ms`);
  if (!tabela || tabela.length < 2) return { resumo };
  return { linhas: tabela, parcial: true, bytes: pag.html.length };
}

acoes.sfRelatorio = async function ({ base, relatorio }) {
  let raiz;
  try { raiz = new URL(base); } catch { throw new Error("Endereço do Salesforce inválido (Configurações > Integrações)."); }
  const classico = raiz.hostname.replace(/\.lightning\.force\.com$/, ".my.salesforce.com");
  if (!/\.my\.salesforce\.com$/.test(classico)) throw new Error("Endereço do Salesforce inválido (Configurações > Integrações).");
  if (!/^00O[a-zA-Z0-9]{12}([a-zA-Z0-9]{3})?$/.test(relatorio || "")) throw new Error("Link do relatório inválido (Configurações > Base de casos).");
  const urls = [`https://${classico}/${relatorio}?export=1&enc=UTF-8&xf=csv`, `https://${classico}/${relatorio}?isdtp=p1&export=1&enc=UTF-8&xf=csv`,
    `https://${raiz.hostname}/${relatorio}?export=1&enc=UTF-8&xf=csv`];
  const tentativas = [];
  let falhaDeRede = "";
  for (const url of urls) {
    const inicio = Date.now();
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 60000);
    let r;
    try {
      r = await fetch(url, { credentials: "include", signal: ctrl.signal, cache: "no-store" });
    } catch (e) {
      // Falha de rede num endereço: tenta os outros antes de desistir.
      registrar("sf relatório: falha de rede", e.name);
      falhaDeRede = e.name === "AbortError" ? "O Salesforce demorou mais de 60 s para exportar o relatório." : "Sem conexão com o Salesforce.";
      tentativas.push(`falha de rede (${e.name})`);
      continue;
    } finally {
      clearTimeout(t);
    }
    const tipo = (r.headers.get("content-type") || "").split(";")[0];
    const texto = await r.text();
    // O que voltou, sem conteúdo do relatório: status, tipo, para onde redirecionou e o título da página (se HTML).
    const titulo = /html/.test(tipo) || /^\s*</.test(texto) ? (texto.match(/<title[^>]*>([^<]{0,80})/i)?.[1] || "").trim() : "";
    const destino = r.redirected ? new URL(r.url).host.split(".")[1] + new URL(r.url).pathname.slice(0, 40) : "";
    const resumo = `${new URL(url).host.includes("lightning") ? "lightning" : "my"}${url.includes("isdtp") ? "+isdtp" : ""}: ${r.status} ${tipo || "?"}` +
      `${destino ? ` → ${destino}` : ""}${titulo ? ` "${titulo}"` : ""}`;
    tentativas.push(resumo);
    registrar("sf relatório:", resumo, `${Math.round(texto.length / 1024)}KB`, `${Date.now() - inicio}ms`);
    if (r.ok && !/html/.test(tipo) && !/^\s*</.test(texto)) return { csv: texto, bytes: texto.length };
  }
  if (falhaDeRede && tentativas.every((x) => x.startsWith("falha de rede"))) throw new Error(falhaDeRede);
  // A exportação pediu o código do autenticador (ou não veio CSV): lê a visualização do relatório, que não é exportação.
  try {
    const vis = await visualizacaoDoRelatorio(classico, relatorio);
    if (vis.linhas) return vis;
    tentativas.push(vis.resumo);
  } catch (e) {
    tentativas.push(`visualização: ${e.message}`);
  }
  if (tentativas.some((x) => /identity\/verification|verifi(que|car) sua identidade/i.test(x)))
    throw new Error("O Salesforce pediu para verificar sua identidade (código do autenticador) antes de exportar o relatório. É uma regra de segurança do Salesforce para a exportação, a mesma que aparece ao clicar em Exportar no navegador. " +
      `Abra o relatório no navegador, clique em Exportar, confirme o código e depois clique em Atualizar base aqui. Enquanto isso, a Análise usa a base baixada antes.`);
  throw new Error(`O Salesforce não entregou o CSV do relatório (${tentativas.join(" | ")}). Abra o Salesforce neste navegador (logado) e confira se você pode exportar esse relatório.`);
};

acoes.diagnostico = async function () {
  const perm = await chrome.permissions.getAll().catch(() => ({}));
  return { versao: VERSAO, navegador: navigator.userAgent, hosts: perm.origins || [], log: [...LOG] };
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

async function executar(pedido) {
  const acao = acoes[pedido.acao];
  registrar("pedido:", pedido.acao);
  try {
    if (!acao) throw new Error("Ação não suportada pela extensão. Atualize a extensão (Configurações > Extensão).");
    return { id: pedido.id, ok: true, data: await acao(pedido.payload || {}) };
  } catch (e) {
    registrar("pedido", pedido.acao, "erro:", e.message || String(e));
    return { id: pedido.id, ok: false, erro: e.message || String(e) };
  }
}

// Quem espera os pedidos do app é a página invisível (offscreen.js): o service worker é desligado pelo
// Chrome quando fica parado e a espera caía junto. Aqui só garantimos que ela exista e conferimos a versão.
async function garantirConexao() {
  try {
    if (!(await chrome.offscreen.hasDocument())) {
      await chrome.offscreen.createDocument({ url: `offscreen.html?v=${encodeURIComponent(VERSAO)}`, reasons: ["WORKERS"],
        justification: "Manter a conexão com o aplicativo N1 Toolbox (127.0.0.1) para atender as buscas que ele pede." });
      registrar("conexão com o app: página invisível criada");
    }
  } catch (e) {
    if (!/single offscreen|only a single/i.test(e.message || "")) registrar("conexão com o app: erro", e.message);
  }
  try { await conferirVersao(await motor("/api/status", undefined, 3000)); } catch { /* app fechado */ }
}
const ouvirAplicativo = garantirConexao; // nome antigo, usado pelo popup

chrome.alarms.create("n1-ouvir", { periodInMinutes: 1 });
chrome.alarms.onAlarm.addListener((a) => { if (a.name === "n1-ouvir") garantirConexao(); });
chrome.runtime.onStartup.addListener(garantirConexao);
chrome.runtime.onInstalled.addListener(garantirConexao);
garantirConexao();

// Pedido do app trazido pela página invisível: o service worker acorda, atende e devolve a resposta.
// Só a própria página invisível pede ações em nome do app: um script de conteúdo (rodando dentro de uma
// página do Salesforce) não pode disparar buscas no Jira ou relatórios por aqui.
const daPaginaInvisivel = (sender) =>
  sender && sender.id === chrome.runtime.id && !sender.tab && String(sender.url || "").endsWith("/offscreen.html");

chrome.runtime.onMessage.addListener((msg, sender, responder) => {
  if (!daPaginaInvisivel(sender)) return false;
  if (msg && msg.tipo === "n1-log") { registrar(String(msg.texto || "").slice(0, 300)); return false; }
  if (!msg || msg.tipo !== "n1-pedido" || !msg.pedido) return false;
  executar(msg.pedido).then(responder);
  return true;
});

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

chrome.runtime.onMessage.addListener((msg, sender, responder) => {
  const acao = msg && doPopup[msg.acao];
  if (!acao || !sender || sender.id !== chrome.runtime.id || sender.tab) return false; // só o popup da extensão
  acao(msg.payload || {})
    .then((data) => responder({ ok: true, data }))
    .catch((e) => responder({ ok: false, erro: e.name === "AbortError" ? "O N1 Toolbox não respondeu." : (e.message || String(e)) }));
  return true; // resposta assíncrona
});
