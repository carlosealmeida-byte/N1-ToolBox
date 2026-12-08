/**
 * Decodificador de erros (Bancada, dez/2026): lê um erro colado (retorno de API em JSON, linha de log, mensagem
 * de tela) e separa o que é fato do que é sugestão. Lógica pura, sem React (testada em decodificar-erro.test.ts).
 *
 * Nada aqui afirma a causa do erro:
 *   - "O que a API disse": mensagens, códigos e campos extraídos literalmente do texto;
 *   - "Significado do código HTTP": a definição padrão do status (RFC 9110 e RFC 6585), igual para qualquer API;
 *   - "Para verificar": passos de conferência ligados ao código, nunca uma conclusão.
 */
import { canaisCitados, identificadoresTecnicos, type Identificadores } from "./analise-chamado";

export interface CodigoHttp { codigo: number; nome: string; significado: string; verificar: string[] }
export interface ErroDecodificado {
  /** o texto era JSON válido */
  json: boolean;
  http: CodigoHttp[];
  /** mensagens da própria API (message, error, detail…), na ordem em que aparecem */
  mensagens: string[];
  /** códigos próprios da API (ex.: "item.price.invalid"), sem os status HTTP */
  codigosApi: string[];
  /** campos citados pela API (field, param, path…) */
  campos: string[];
  identificadores: Identificadores;
  canais: string[];
}

const HTTP: Record<number, { nome: string; significado: string }> = {
  400: { nome: "Bad Request", significado: "O servidor não aceitou a requisição como foi enviada (formato, parâmetro ou dado inválido)." },
  401: { nome: "Unauthorized", significado: "A requisição não tem credencial válida: token ausente, inválido ou expirado." },
  403: { nome: "Forbidden", significado: "A credencial foi reconhecida, mas não tem permissão para este recurso ou ação." },
  404: { nome: "Not Found", significado: "O recurso não foi encontrado neste endereço, ou não está visível para esta credencial." },
  405: { nome: "Method Not Allowed", significado: "O método usado (GET, POST, PUT…) não é aceito neste endereço." },
  408: { nome: "Request Timeout", significado: "O servidor desistiu de esperar a requisição terminar de chegar." },
  409: { nome: "Conflict", significado: "A requisição conflita com o estado atual do recurso." },
  410: { nome: "Gone", significado: "O recurso existia e foi removido de forma permanente." },
  413: { nome: "Content Too Large", significado: "O conteúdo enviado é maior do que o servidor aceita." },
  415: { nome: "Unsupported Media Type", significado: "O formato do conteúdo enviado (Content-Type) não é aceito." },
  422: { nome: "Unprocessable Content", significado: "O formato está certo, mas o conteúdo não passou na validação do servidor." },
  429: { nome: "Too Many Requests", significado: "Limite de requisições atingido no período (rate limit)." },
  500: { nome: "Internal Server Error", significado: "Erro inesperado no servidor que respondeu." },
  502: { nome: "Bad Gateway", significado: "Um servidor intermediário recebeu uma resposta inválida do servidor seguinte." },
  503: { nome: "Service Unavailable", significado: "O serviço está indisponível no momento (sobrecarga ou manutenção)." },
  504: { nome: "Gateway Timeout", significado: "Um servidor intermediário não recebeu resposta a tempo do servidor seguinte." },
};

/** Conferências ligadas ao código: o que olhar, não o que concluir. */
function verificarPara(codigo: number): string[] {
  if (codigo === 400 || codigo === 422) return [
    "Ler a mensagem da API e conferir no payload enviado o campo que ela cita.",
    "Comparar com um payload que funcionou (Ferramentas > Erros e payloads, aba Comparar payloads).",
  ];
  if (codigo === 401) return ["Testar o token do seller em Consultas de API, no mesmo canal.", "Ver no histórico do chamado se a conta foi reconectada ou o token trocado."];
  if (codigo === 403) return ["Conferir as permissões concedidas ao aplicativo no canal.", "Repetir a mesma consulta com a credencial do seller para comparar."];
  if (codigo === 404) return ["Confirmar o ID na origem: o pedido ou SKU existe no canal, nesta conta?", "Conferir se o ID não foi copiado com espaço, prefixo ou sufixo a mais."];
  if (codigo === 409) return ["Consultar o estado atual do recurso antes de repetir a ação."];
  if (codigo === 429) return ["Ver no log se houve várias chamadas seguidas e se as tentativas seguintes passaram."];
  if (codigo >= 500) return ["Ver o Status da Plugg.to no horário do erro.", "Repetir a consulta para saber se o erro continua."];
  return [];
}

const CHAVES_MSG = new Set(["message", "msg", "error", "error_description", "detail", "details", "title", "reason", "description", "mensagem", "erro"]);
const CHAVES_COD = new Set(["code", "error_code", "errorcode", "codigo", "type", "error_type"]);
const CHAVES_STATUS = new Set(["status", "status_code", "statuscode", "http_status"]);
const CHAVES_CAMPO = new Set(["field", "fields", "param", "parameter", "path", "attribute", "campo", "property"]);

const unico = (l: string[]) => [...new Set(l.map((x) => x.trim()).filter(Boolean))];

export function decodificarErro(texto: string): ErroDecodificado {
  const t = texto.trim();
  const mensagens: string[] = [], codigosApi: string[] = [], campos: string[] = [];
  const status = new Set<number>();
  let json = false;

  // JSON (inteiro ou o primeiro objeto dentro de uma linha de log)
  const candidatos = [t, t.slice(t.indexOf("{"), t.lastIndexOf("}") + 1)].filter((x) => x.startsWith("{") || x.startsWith("["));
  for (const c of candidatos) {
    try {
      const v = JSON.parse(c);
      json = c === t;
      const visitar = (x: unknown, chave = "") => {
        if (Array.isArray(x)) { x.forEach((i) => visitar(i, chave)); return; }
        if (x && typeof x === "object") { for (const [k, val] of Object.entries(x)) visitar(val, k.toLowerCase()); return; }
        if (typeof x === "string" || typeof x === "number") {
          const s = String(x);
          if (CHAVES_STATUS.has(chave) && /^[1-5]\d\d$/.test(s)) status.add(Number(s));
          else if (CHAVES_MSG.has(chave) && typeof x === "string") mensagens.push(s);
          else if (CHAVES_COD.has(chave)) { if (/^[1-5]\d\d$/.test(s) && Number(s) in HTTP) status.add(Number(s)); else codigosApi.push(s); }
          else if (CHAVES_CAMPO.has(chave)) campos.push(s);
        }
      };
      visitar(v);
      break;
    } catch { /* não era JSON: segue pelo texto */ }
  }

  // status HTTP no texto ("HTTP 422", "status: 401", "Error 503", "404 Not Found")
  for (const m of t.matchAll(/\b(?:http(?:\/\d(?:\.\d)?)?|status(?:\s*code)?|c[oó]digo|error|erro)\s*[:=]?\s*([1-5]\d\d)\b/gi)) status.add(Number(m[1]));
  for (const [cod, def] of Object.entries(HTTP)) if (new RegExp(`\\b${cod}\\s+${def.nome}\\b`, "i").test(t)) status.add(Number(cod));

  const ids = identificadoresTecnicos(t);
  if (!json && mensagens.length === 0) mensagens.push(...ids.mensagensErro);
  for (const c of ids.codigosHttp) if (Number(c) in HTTP) status.add(Number(c));

  return {
    json,
    http: [...status].filter((c) => c >= 400).sort().map((codigo) => ({ codigo, ...(HTTP[codigo] ?? { nome: "", significado: codigo >= 500 ? "Erro do lado do servidor." : "Erro do lado de quem fez a requisição." }), verificar: verificarPara(codigo) })),
    mensagens: unico(mensagens).slice(0, 8),
    codigosApi: unico(codigosApi).slice(0, 8),
    campos: unico(campos).slice(0, 12),
    identificadores: ids,
    canais: canaisCitados(t),
  };
}

/** Termos para procurar o mesmo erro em casos e artigos: código da API, primeira mensagem, código HTTP. */
export function termosDeBusca(d: ErroDecodificado): string[] {
  return unico([...d.codigosApi.slice(0, 2), ...(d.mensagens[0] ? [d.mensagens[0].slice(0, 80)] : []), ...d.http.map((h) => String(h.codigo))]);
}
