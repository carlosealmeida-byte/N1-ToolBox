/**
 * Extrator de evidências técnicas: percorre os textos normalizados (chamado, comentários, campos, issues) e
 * devolve evidências classificadas, cada uma com valor, origem (fonte + campo), trecho, componente e confiança.
 *
 * Nível 1 — códigos e erros no texto: HTTP, códigos de aplicação, exceções, timeout, autenticação, validação,
 *           falhas de integração/processamento, stack traces, endpoints, IDs (transação, requisição, pedido, SKU),
 *           sistemas, ambientes, horários e referências a logs.
 * Nível 2 — logs e payloads: linhas de log com nível e horário, JSON encontrados no texto (mensagens, códigos e
 *           campos citados pela API, campos vazios) e a comparação requisição × resposta quando as duas aparecem.
 *
 * O extrator só diz o que está escrito. Não conclui causa: isso é papel das regras (regras.ts), e mesmo lá
 * como hipótese. Trechos passam pela redação de dados sensíveis (sensivel.ts) antes de sair daqui.
 */
import { canaisCitados, identificadoresTecnicos } from "../analise-chamado";
import { decodificarErro } from "../decodificar-erro";
import type { Componente, Evidencia, Fonte, Nivel, Texto, TipoEvidencia } from "./modelo";
import { redigido } from "./sensivel";

export interface OpcoesExtracao {
  /** prefixos de projeto do Jira considerados chaves de issue (ex.: ["PLUGG"]); links /browse/ valem sempre */
  projetosJira?: string[];
}

export type EvidenciaBruta = Omit<Evidencia, "id" | "ocorrencias">;

const NOMES_HTTP: Record<string, number> = {
  "bad request": 400, unauthorized: 401, forbidden: 403, "not found": 404, "method not allowed": 405, "request timeout": 408, conflict: 409,
  "unprocessable entity": 422, "unprocessable content": 422, "too many requests": 429, "internal server error": 500, "bad gateway": 502,
  "service unavailable": 503, "gateway timeout": 504,
};

const SISTEMAS: [string, RegExp][] = [
  ["Plugg.to", /\bplugg\.?to\b/i], ["Bling", /\bbling\b/i], ["Tiny", /\btiny\b/i], ["Omie", /\bomie\b/i], ["VTEX", /\bvtex\b/i],
  ["Shopify", /\bshopify\b/i], ["Tray", /\btray\b/i], ["Nuvemshop", /\bnuvem ?shop\b/i], ["SAP", /\bSAP\b/], ["TOTVS", /\b(totvs|protheus)\b/i],
  ["Linx", /\blinx\b/i], ["SEFAZ", /\bsefaz\b/i], ["Correios", /\bcorreios\b/i], ["Mercado Envios", /\bmercado ?envios\b/i],
];

const PADROES_TEXTO: { tipo: TipoEvidencia; re: RegExp; componente: Componente; confianca: number; valor: (m: RegExpMatchArray) => string }[] = [
  { tipo: "timeout", re: /\b(timed? ?out|time-out|ETIMEDOUT|ESOCKETTIMEDOUT|ECONNRESET|ECONNREFUSED|deadline exceeded|tempo (?:limite|esgotado)|excedeu o tempo|read timeout|connect timeout)\b/gi, componente: "infraestrutura", confianca: 0.9, valor: (m) => m[0] },
  { tipo: "autenticacao", re: /\b(unauthori[sz]ed|forbidden|invalid[_ ]token|invalid_grant|invalid_client|token (?:inv[aá]lido|expirado|revogado|expired|invalid)|access denied|acesso negado|n[aã]o autorizado|sem permiss[aã]o|credenciai?s? inv[aá]lidas?|authentication failed|falha (?:de|na) autentica[cç][aã]o)\b/gi, componente: "autenticacao", confianca: 0.85, valor: (m) => m[0] },
  { tipo: "validacao", re: /\b(campo obrigat[oó]rio|required field|is required|[eé] obrigat[oó]ri[oa]|invalid (?:value|format|field|parameter)|validation (?:error|failed)|erro de valida[cç][aã]o|falha (?:de|na) valida[cç][aã]o|unprocessable|formato inv[aá]lido|valor inv[aá]lido|n[aã]o pode ser vazio|must not be (?:null|empty|blank))/gi, componente: "validacao", confianca: 0.8, valor: (m) => m[0] },
  { tipo: "falha_integracao", re: /\b(falha (?:na|de) integra[cç][aã]o|erro (?:na|de) integra[cç][aã]o|integration (?:error|failed|failure)|n[aã]o (?:integrou|integra|integraram|foi integrado|foram integrados)|sem integrar|sync (?:failed|error)|falha (?:ao|na) (?:enviar|sincroniz\w*)|erro ao (?:enviar|sincronizar)|webhook (?:falhou|failed|n[aã]o chegou))/gi, componente: "integracao", confianca: 0.75, valor: (m) => m[0] },
  { tipo: "falha_processamento", re: /\b(falha (?:no|ao) processa\w*|erro ao processar|processing (?:error|failed)|dead[- ]letter|fila (?:parada|travada)|queue (?:stuck|full)|n[aã]o processad[oa]s?)/gi, componente: "processamento", confianca: 0.75, valor: (m) => m[0] },
  { tipo: "log", re: /\b(kibana|elasticsearch|graylog|datadog|cloudwatch|splunk|new ?relic|sentry|logs? (?:de|do|da|no|na) (?:erro|integra\w*|servidor|aplica\w*|api)|arquivo de log|conforme (?:o )?log)\b/gi, componente: "", confianca: 0.7, valor: (m) => `referência a log: ${m[0]}` },
];

const sem = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

function trechoEm(texto: string, inicio: number, fim: number, raio = 90): string {
  const a = Math.max(0, inicio - raio), b = Math.min(texto.length, fim + raio);
  return redigido(`${a > 0 ? "…" : ""}${texto.slice(a, b).replace(/\s+/g, " ").trim()}${b < texto.length ? "…" : ""}`);
}

/* ---------- JSON dentro do texto ---------- */

/** Blocos JSON válidos (objeto ou lista) que aparecem no meio do texto, com a posição. */
export function jsonsNoTexto(texto: string, max = 6): { valor: unknown; bruto: string; inicio: number }[] {
  const out: { valor: unknown; bruto: string; inicio: number }[] = [];
  for (let i = 0; i < texto.length && out.length < max; i++) {
    const c = texto[i];
    if (c !== "{" && c !== "[") continue;
    let prof = 0, str = false, esc = false;
    for (let j = i; j < Math.min(texto.length, i + 60_000); j++) {
      const d = texto[j];
      if (str) { if (esc) esc = false; else if (d === "\\") esc = true; else if (d === '"') str = false; continue; }
      if (d === '"') str = true;
      else if (d === "{" || d === "[") prof++;
      else if (d === "}" || d === "]") {
        prof--;
        if (prof === 0) {
          const bruto = texto.slice(i, j + 1);
          try {
            const valor = JSON.parse(bruto);
            if (valor && typeof valor === "object" && bruto.length >= 8) { out.push({ valor, bruto, inicio: i }); i = j; }
          } catch { /* não era JSON */ }
          break;
        }
      }
    }
  }
  return out;
}

/** Caminhos com valor vazio/nulo num JSON (ex.: "buyer.document"). */
function camposVazios(v: unknown, base = "", out: string[] = []): string[] {
  if (out.length > 30) return out;
  if (Array.isArray(v)) v.slice(0, 20).forEach((x, i) => camposVazios(x, `${base}[${i}]`, out));
  else if (v && typeof v === "object")
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      const p = base ? `${base}.${k}` : k;
      if (x === null || x === "") out.push(p);
      else camposVazios(x, p, out);
    }
  return out;
}

function situacaoDoCampo(v: unknown, campo: string): "presente" | "vazio" | "ausente" {
  const folha = sem(campo.split(/[.[\]]/).filter(Boolean).pop() ?? campo);
  let achou: "presente" | "vazio" | "ausente" = "ausente";
  const andar = (x: unknown) => {
    if (Array.isArray(x)) x.forEach(andar);
    else if (x && typeof x === "object")
      for (const [k, y] of Object.entries(x as Record<string, unknown>)) {
        if (sem(k) === folha) {
          const vazio = y === null || y === "" || (Array.isArray(y) && !y.length);
          if (!vazio) achou = "presente";
          else if (achou === "ausente") achou = "vazio";
        }
        andar(y);
      }
  };
  andar(v);
  return achou;
}

/* ---------- Extração ---------- */

function extrairDeTexto(t: Texto, op: OpcoesExtracao): EvidenciaBruta[] {
  const out: EvidenciaBruta[] = [];
  // Redige antes de extrair: segredo nunca vira evidência (nem "SKU" nem "ID").
  const texto = redigido(t.texto);
  const semUrls = texto.replace(/https?:\/\/[^\s"'<>]+/g, " ");
  const add = (tipo: TipoEvidencia, valor: string, inicio: number, fim: number, componente: Componente, confianca: number, nivel: Nivel = 1, extra?: EvidenciaBruta["extra"]) => {
    const v = valor.replace(/\s+/g, " ").trim().slice(0, 300);
    if (v) out.push({ tipo, valor: v, fonte: t.fonte as Fonte, registro: t.registro, campo: t.campo, trecho: trechoEm(texto, inicio, fim), componente, confianca, nivel, extra });
  };

  // HTTP: "HTTP 500", "status 404", "HTTP/1.1 502", "500 Internal Server Error", "erro 401"
  for (const m of texto.matchAll(/\b(?:HTTP(?:\/\d(?:\.\d)?)?|status(?:[ _]?code)?|c[oó]digo|code|erro|error|retorn\w*|response)\s*[:#=]?\s*\(?([1-5]\d{2})\b/gi)) {
    const n = Number(m[1]);
    if (n >= 400) add("http_error", `HTTP ${n}`, m.index!, m.index! + m[0].length, "api", /http/i.test(m[0]) ? 0.97 : 0.88, 1, { codigo: n });
  }
  for (const m of texto.matchAll(/\b([45]\d{2})\s*[-–:]?\s*(bad request|unauthorized|forbidden|not found|method not allowed|request timeout|conflict|unprocessable (?:entity|content)|too many requests|internal server error|bad gateway|service unavailable|gateway timeout)\b/gi))
    add("http_error", `HTTP ${m[1]}`, m.index!, m.index! + m[0].length, "api", 0.97, 1, { codigo: Number(m[1]) });
  for (const m of texto.matchAll(/\b(bad request|unauthorized|forbidden|not found|too many requests|internal server error|bad gateway|service unavailable|gateway timeout)\b/gi)) {
    const n = NOMES_HTTP[m[1].toLowerCase()];
    if (n && !out.some((e) => e.tipo === "http_error" && e.extra?.codigo === n)) add("http_error", `HTTP ${n}`, m.index!, m.index! + m[0].length, "api", 0.7, 1, { codigo: n });
  }

  // Exceções (Java, .NET, Python, JS): nome com sufixo Exception/Error e mensagem até o fim da linha.
  for (const m of texto.matchAll(/\b((?:[a-z_]\w*\.)*[A-Z]\w*(?:Exception|Error|Fault))\b(?::[ \t]*([^\n]{1,200}))?/g)) {
    if (/^(Internal|Server|Http|Unknown|Some|An?|Server)?(Error|Exception)$/.test(m[1])) continue;
    add("excecao", m[2] ? `${m[1]}: ${m[2].trim()}` : m[1], m.index!, m.index! + m[0].length, "codigo", 0.95, 1, { classe: m[1] });
  }

  // Stack frames
  const frames: [RegExp, (m: RegExpMatchArray) => Record<string, string | number>][] = [
    [/\bat\s+((?:[\w$]+\.)+)([\w$<>]+)\(([\w$]+\.(?:java|kt|scala|groovy)):(\d+)\)/g, (m) => ({ classe: m[1].slice(0, -1), metodo: m[2], arquivo: m[3], linha: Number(m[4]), linguagem: "jvm" })],
    [/\bat\s+((?:[\w`]+\.)+)([\w`<>]+)\([^)\n]*\)\s+in\s+([^\n]+?\.cs):line\s+(\d+)/g, (m) => ({ classe: m[1].slice(0, -1), metodo: m[2], arquivo: m[3].split(/[\\/]/).pop()!, linha: Number(m[4]), linguagem: "dotnet" })],
    [/File "([^"]+\.py)", line (\d+), in ([\w<>]+)/g, (m) => ({ classe: "", metodo: m[3], arquivo: m[1].split(/[\\/]/).pop()!, linha: Number(m[2]), linguagem: "python" })],
    [/\bat\s+(?:([\w$.<>]+)\s+)?\(?((?:[\w.-]+[\\/])*[\w.-]+\.(?:js|ts|mjs|cjs|jsx|tsx|php|rb)):(\d+)(?::\d+)?\)?/g, (m) => ({ classe: "", metodo: m[1] || "", arquivo: m[2].split(/[\\/]/).pop()!, linha: Number(m[3]), linguagem: "script" })],
  ];
  const framesVistos = new Set<string>();
  for (const [re, campos] of frames)
    for (const m of texto.matchAll(re)) {
      const e = campos(m);
      const chave = `${e.classe}.${e.metodo}:${e.arquivo}:${e.linha}`;
      if (framesVistos.has(chave)) continue;
      framesVistos.add(chave);
      const valor = `${e.classe ? `${e.classe}.` : ""}${e.metodo || "?"} (${e.arquivo}${e.linha ? `:${e.linha}` : ""})`;
      add("stack_frame", valor, m.index!, m.index! + m[0].length, "codigo", 0.95, 1, { ...e, ordem: framesVistos.size });
    }

  // Endpoints: "POST /api/orders", "GET https://api.canal.com/v1/items/123"; URLs de API.
  for (const m of texto.matchAll(/\b(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+(https?:\/\/[^\s"'<>]+|\/[\w\-./{}:%]+)/g))
    add("endpoint", `${m[1]} ${redigido(m[2]).replace(/[),.;]+$/, "")}`, m.index!, m.index! + m[0].length, "api", 0.95, 1, { metodo: m[1] });
  for (const m of texto.matchAll(/https?:\/\/[^\s"'<>)]+/g)) {
    const url = redigido(m[0]).replace(/[),.;]+$/, "");
    if (out.some((e) => e.tipo === "endpoint" && e.valor.endsWith(url))) continue;
    if (/\/browse\/[A-Z][A-Z0-9]+-\d+/.test(url)) continue; // vira jira_key abaixo
    const api = /\/(api|rest|v\d+|graphql|webhooks?|services?|oauth|token)(\/|$|\?)/i.test(url);
    add(api ? "endpoint" : "url", url, m.index!, m.index! + m[0].length, api ? "api" : "", api ? 0.8 : 0.6);
  }

  // IDs de transação / requisição / correlação (rotulados) e UUIDs soltos.
  for (const m of texto.matchAll(/\b(transaction|transa[cç][aã]o|trace|correlation|request|requisi[cç][aã]o|x-request|protocolo|nsu)[ _-]?(?:id)?\s*[:=#]\s*["']?([A-Za-z0-9][A-Za-z0-9\-_.]{5,63})/gi)) {
    const req = /request|requisi/i.test(m[1]);
    add(req ? "id_requisicao" : "id_transacao", m[2], m.index!, m.index! + m[0].length, "integracao", 0.92, 1, { rotulo: m[1] });
  }
  for (const m of texto.matchAll(/\b[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi))
    if (!out.some((e) => (e.tipo === "id_transacao" || e.tipo === "id_requisicao") && e.valor === m[0])) add("id_requisicao", m[0], m.index!, m.index! + m[0].length, "integracao", 0.6);

  // Códigos de aplicação rotulados ("código: ERR_STOCK_01", "error_code=1203"), fora os HTTP.
  for (const m of texto.matchAll(/\b(?:c[oó]digo(?: do erro| de erro)?|error[_ ]?code|errorcode|cod\.)\s*[:=#]\s*["']?([A-Za-z][A-Za-z0-9_.\-]{2,60}|\d{3,6})\b/gi)) {
    if (/^[1-5]\d{2}$/.test(m[1])) continue;
    add("codigo_aplicacao", m[1], m.index!, m.index! + m[0].length, "api", 0.85);
  }
  for (const m of texto.matchAll(/\b((?:ERR|ERRO|ERROR)[_-][A-Z0-9_]{2,40})\b/g))
    if (!out.some((e) => e.valor === m[1])) add("codigo_aplicacao", m[1], m.index!, m.index! + m[0].length, "api", 0.7);

  // Chaves do Jira: links /browse/ sempre; chave solta só com prefixo de projeto conhecido.
  const projetos = new Set((op.projetosJira ?? ["PLUGG"]).map((p) => p.toUpperCase()));
  for (const m of texto.matchAll(/\/browse\/([A-Z][A-Z0-9]+-\d+)/g)) add("jira_key", m[1], m.index!, m.index! + m[0].length, "", 0.98, 1, { explicito: 1 });
  for (const m of texto.matchAll(/\b([A-Z][A-Z0-9]+)-(\d+)\b/g))
    if (projetos.has(m[1])) add("jira_key", `${m[1]}-${m[2]}`, m.index!, m.index! + m[0].length, "", 0.9);

  // Padrões textuais (timeout, autenticação, validação, falhas, logs)
  for (const p of PADROES_TEXTO) for (const m of texto.matchAll(p.re)) add(p.tipo, p.valor(m), m.index!, m.index! + m[0].length, p.componente, p.confianca);

  // Status de processamento rotulado (texto corrido; o do JSON é lido abaixo)
  for (const m of texto.matchAll(/\b(?:status (?:de processamento|do processamento|da integra[cç][aã]o|do pedido)|situa[cç][aã]o (?:do pedido|da integra[cç][aã]o))\s*[:=]\s*["']?([A-Za-z_][A-Za-z_ ]{2,30}?)["',.\n]/gi))
    add("status_processamento", m[1].trim(), m.index!, m.index! + m[0].length, "processamento", 0.8);

  // Ambientes (só quando rotulados ou inequívocos)
  for (const m of texto.matchAll(/\b(?:ambiente|environment|env)\s*(?:de\s*)?[:=]?\s*(produ[cç][aã]o|production|prod|homologa[cç][aã]o|homolog|staging|sandbox|qa|dev|desenvolvimento)\b/gi))
    add("ambiente", m[1].toLowerCase(), m.index!, m.index! + m[0].length, "infraestrutura", 0.85);
  for (const m of texto.matchAll(/\bsandbox\b/gi)) add("ambiente", "sandbox", m.index!, m.index! + m[0].length, "infraestrutura", 0.6);

  // Mensagens de erro, pedidos, SKUs e horários (reaproveita a análise de chamados existente)
  const ids = identificadoresTecnicos(texto.replace(/\[[^\]]*oculto\]/g, " "));
  const pos = (v: string) => Math.max(0, texto.indexOf(v));
  const uuids = new Set(out.filter((e) => e.tipo === "id_requisicao" || e.tipo === "id_transacao").map((e) => e.valor));
  for (const msg of ids.mensagensErro) add("mensagem_erro", msg, pos(msg), pos(msg) + msg.length, "", 0.75);
  for (const p of ids.pedidos) if (![...uuids].some((u) => u.includes(p))) add("pedido", p, pos(p), pos(p) + p.length, "dados", 0.85);
  for (const s of ids.skus) if (![...uuids].some((u) => u.includes(s))) add("sku", s, pos(s), pos(s) + s.length, "dados", 0.8);
  for (const d of ids.datas) add("horario", d, pos(d), pos(d) + d.length, "", 0.7);
  for (const m of texto.matchAll(/\b\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?/g))
    add("horario", m[0], m.index!, m.index! + m[0].length, "", 0.9);

  // Sistemas citados (marketplaces e ERPs)
  for (const c of canaisCitados(semUrls)) add("sistema", c, 0, 0, "integracao", 0.8);
  for (const [nome, re] of SISTEMAS) { const m = semUrls.match(re); if (m) add("sistema", nome, 0, 0, "integracao", 0.75); }

  /* ---------- Nível 2: linhas de log e payloads ---------- */
  for (const m of texto.matchAll(/^.*?(\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}\S*).*?\b(FATAL|ERROR|ERRO|WARN|WARNING)\b[:\]\s-]*(.{0,200})$/gm))
    add("log", `${m[2].toUpperCase()} ${m[3].trim()}`, m.index!, m.index! + m[0].length, "", 0.9, 2, { horario: m[1], nivelLog: m[2].toUpperCase() });

  const jsons = jsonsNoTexto(texto);
  const rotulo = (inicio: number) => sem(texto.slice(Math.max(0, inicio - 80), inicio));
  const requisicoes = jsons.filter((j) => /request|requisi|enviad|body|corpo/.test(rotulo(j.inicio)));
  const respostas = jsons.filter((j) => /response|resposta|retorno|retornou|recebid/.test(rotulo(j.inicio)));
  for (const j of jsons) {
    const chaves = !Array.isArray(j.valor) ? Object.keys(j.valor as object).slice(0, 8) : [];
    add("payload", `JSON ${chaves.length ? `com chaves ${chaves.join(", ")}` : "(lista)"}`, j.inicio, j.inicio + Math.min(j.bruto.length, 200), "dados", 0.95, 2);
    const d = decodificarErro(j.bruto);
    for (const h of d.http) if (h.codigo >= 400) add("http_error", `HTTP ${h.codigo}`, j.inicio, j.inicio + 40, "api", 0.95, 2, { codigo: h.codigo, origem: "payload" });
    for (const msg of d.mensagens.slice(0, 5)) add("mensagem_erro", msg, j.inicio, j.inicio + 40, "api", 0.9, 2, { origem: "payload" });
    for (const c of d.codigosApi.slice(0, 5)) add("codigo_aplicacao", c, j.inicio, j.inicio + 40, "api", 0.9, 2, { origem: "payload" });
    for (const c of d.campos.slice(0, 8)) add("validacao", `campo citado pela API: ${c}`, j.inicio, j.inicio + 40, "validacao", 0.85, 2, { campo: c });
    for (const c of camposVazios(j.valor).slice(0, 10)) add("campo_ausente", `${c} vazio/nulo no payload`, j.inicio, j.inicio + 40, "dados", 0.55, 2, { campo: c });
    const obj = (Array.isArray(j.valor) ? {} : j.valor) as Record<string, unknown>;
    const st = obj.status ?? obj.state;
    if (typeof st === "string" && st.length < 40) add("status_processamento", st, j.inicio, j.inicio + 40, "processamento", 0.85, 2, { origem: "payload" });
  }
  // Requisição × resposta: campo que a resposta cita e que está vazio ou não existe na requisição.
  for (const resp of respostas)
    for (const c of decodificarErro(resp.bruto).campos)
      for (const req of requisicoes) {
        if (req === resp) continue;
        const s = situacaoDoCampo(req.valor, c);
        if (s !== "presente")
          add("campo_ausente", `${c} ${s === "vazio" ? "vazio" : "ausente"} na requisição e citado na resposta`, req.inicio, req.inicio + 60, "validacao", 0.85, 2, { campo: c, comparacao: 1 });
      }
  return out;
}

const PRIORIDADE: TipoEvidencia[] = ["http_error", "excecao", "stack_frame", "timeout", "autenticacao", "validacao", "campo_ausente", "codigo_aplicacao", "mensagem_erro",
  "falha_integracao", "falha_processamento", "log", "payload", "endpoint", "id_transacao", "id_requisicao", "status_processamento", "pedido", "sku", "jira_key",
  "sistema", "ambiente", "horario", "url", "arquivo"];

/** Junta evidências iguais (tipo + valor), conta ocorrências, guarda a de maior confiança e numera E1, E2... */
export function consolidar(brutas: EvidenciaBruta[]): Evidencia[] {
  const mapa = new Map<string, Evidencia>();
  for (const b of brutas) {
    const chave = `${b.tipo}|${sem(b.valor)}`;
    const atual = mapa.get(chave);
    if (!atual) mapa.set(chave, { ...b, id: "", ocorrencias: 1 });
    else {
      const n = atual.ocorrencias + 1;
      if (b.confianca > atual.confianca) Object.assign(atual, b);
      atual.ocorrencias = n;
    }
  }
  // Ocorrência repetida aumenta um pouco a confiança (nunca passa de 0,99).
  const lista = [...mapa.values()].map((e) => ({ ...e, confianca: Math.min(0.99, Math.round((e.confianca + (e.ocorrencias > 1 ? 0.03 : 0)) * 100) / 100) }));
  lista.sort((a, b) => PRIORIDADE.indexOf(a.tipo) - PRIORIDADE.indexOf(b.tipo) || b.confianca - a.confianca);
  return lista.slice(0, 200).map((e, i) => ({ ...e, id: `E${i + 1}` }));
}

export function extrairEvidencias(textos: Texto[], op: OpcoesExtracao = {}): Evidencia[] {
  return consolidar(textos.flatMap((t) => extrairDeTexto(t, op)));
}

/** Evidências de um ou mais tipos (atalho para as regras). */
export const doTipo = (ev: Evidencia[], ...tipos: Evidencia["tipo"][]) => ev.filter((e) => tipos.includes(e.tipo));

/** Linha do tempo: horários e linhas de log em ordem, para comparar a sequência dos eventos. */
export function linhaDoTempo(ev: Evidencia[]): { quando: string; oQue: string; evidencia: string }[] {
  const iso = (s: string) => {
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`;
    const b = s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?:\s+(?:[àa]s\s+)?(\d{1,2})[:h](\d{2}))?/);
    if (!b) return "";
    const ano = b[3] ? (b[3].length === 2 ? `20${b[3]}` : b[3]) : "????";
    return `${ano}-${b[2].padStart(2, "0")}-${b[1].padStart(2, "0")}T${(b[4] ?? "00").padStart(2, "0")}:${b[5] ?? "00"}`;
  };
  return ev.flatMap((e) => {
    const quando = e.tipo === "log" ? iso(String(e.extra?.horario ?? "")) : e.tipo === "horario" ? iso(e.valor) : "";
    return quando ? [{ quando, oQue: e.tipo === "log" ? e.valor : `horário citado (${e.fonte} · ${e.campo})`, evidencia: e.id }] : [];
  }).sort((a, b) => a.quando.localeCompare(b.quando));
}
