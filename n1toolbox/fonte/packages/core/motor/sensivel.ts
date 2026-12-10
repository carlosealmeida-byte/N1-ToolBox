/**
 * Tratamento de dados sensíveis antes de guardar, exportar ou montar o pacote para IA.
 *
 * Oculta: senhas/tokens rotulados ("senha: x", "token=x"), cabeçalhos Authorization,
 * Cookie e Set-Cookie, tokens Bearer/Basic, JWT, chaves de API conhecidas (AWS, GitHub, Slack, Google),
 * blocos de chave privada, segredos em parâmetros de URL, cartões de pagamento (Luhn) e CPF.
 * Mascara (sem apagar de todo): e-mails e telefones, que podem ser necessários para identificar o contato.
 * Preserva identificadores técnicos (pedidos, SKUs, IDs de transação, códigos HTTP, CNPJ da empresa).
 */

export interface Redacao { texto: string; ocultados: number; tipos: string[] }

const OCULTO = "[oculto]";

const luhn = (n: string) => {
  let soma = 0;
  for (let i = 0; i < n.length; i++) {
    let d = Number(n[n.length - 1 - i]);
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    soma += d;
  }
  return soma % 10 === 0;
};

const cpfValido = (c: string) => {
  const d = c.replace(/\D/g, "");
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const dv = (n: number) => { let s = 0; for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  return dv(9) === Number(d[9]) && dv(10) === Number(d[10]);
};

type Regra = { tipo: string; re: RegExp; troca: (m: string, ...g: string[]) => string | null };

const REGRAS: Regra[] = [
  {
    tipo: "senha_token",
    re: /(?<![?&\w])((?:pass(?:word)?|senha|pwd|secret|client[_-]?secret|api[_-]?secret|access[_-]?token|token)\s*[:=]\s*)(?!\[oculto\]|["'{])(\S{4,})/gi,
    troca: (_m, k) => `${k}${OCULTO}`,
  },
  { tipo: "chave_privada", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, troca: () => `[chave privada ${OCULTO}]` },
  { tipo: "cabecalho", re: /\b(authorization|proxy-authorization|cookie|set-cookie|x-api-key|x-auth-token|api-key)(\s*[:=]\s*)([^\n\r]+)/gi, troca: (_m, k, sep) => `${k}${sep}${OCULTO}` },
  { tipo: "bearer", re: /\b(Bearer|Basic|Token)\s+([A-Za-z0-9\-._~+/]{12,}=*)/g, troca: (_m, k) => `${k} ${OCULTO}` },
  { tipo: "jwt", re: /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, troca: () => `[jwt ${OCULTO}]` },
  { tipo: "chave_api", re: /\b(AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|xox[abpr]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{35}|sk-[A-Za-z0-9_-]{20,})\b/g, troca: () => `[chave ${OCULTO}]` },
  {
    tipo: "url_segredo",
    re: /([?&](?:access_token|refresh_token|token|api_key|apikey|key|secret|client_secret|password|senha|sig|signature|code)=)([^&\s#"']+)/gi,
    troca: (_m, k) => `${k}${OCULTO}`,
  },
  { tipo: "json_segredo", re: /("(?:password|senha|secret|client_secret|access_token|refresh_token|api_key|apikey|token|authorization|cookie)"\s*:\s*)"([^"]{3,})"/gi, troca: (_m, k) => `${k}"${OCULTO}"` },
  {
    // Só cartão escrito em grupos (1234 5678 ...) ou rotulado: número de pedido longo não é cartão.
    tipo: "cartao", re: /\b(?:\d{4}[ -]){3}\d{1,7}\b|(?<=\b(?:cart[aã]o|card|cc)\s*[:#]?\s*)\d{13,19}\b/gi,
    troca: (m) => { const d = m.replace(/\D/g, ""); return d.length >= 13 && d.length <= 19 && /^[3-6]/.test(d) && luhn(d) ? `[cartão ${OCULTO}]` : null; },
  },
  // CPF formatado (000.000.000-00) ou rotulado; 11 dígitos soltos podem ser pedido.
  { tipo: "cpf", re: /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b|(?<=\bcpf\s*[:#]?\s*)\d{11}\b/gi, troca: (m) => (cpfValido(m) ? `[cpf ${OCULTO}]` : null) },
  {
    tipo: "email", re: /\b([A-Za-z0-9._%+-]+)@([A-Za-z0-9.-]+\.[A-Za-z]{2,})\b/g,
    troca: (_m, u: string, d: string) => `${u.slice(0, 1)}***@${d}`,
  },
  {
    tipo: "telefone", re: /(?<![\w/.-])(?:\+?55\s?)?\(?\d{2}\)?\s?9?\d{4}[-\s]\d{4}(?![\w/-])/g,
    troca: (m) => `${m.slice(0, 4)}****-${m.slice(-2)}`,
  },
];

/** Oculta segredos e mascara dados pessoais. Idempotente: passar duas vezes não muda o resultado. */
export function redigir(texto: string): Redacao {
  if (!texto) return { texto: "", ocultados: 0, tipos: [] };
  let out = texto;
  let ocultados = 0;
  const tipos = new Set<string>();
  for (const r of REGRAS) {
    out = out.replace(r.re, (m: string, ...g: unknown[]) => {
      const strs = g.filter((x): x is string => typeof x === "string");
      const novo = r.troca(m, ...strs);
      if (novo === null || novo === m) return m;
      ocultados++;
      tipos.add(r.tipo);
      return novo;
    });
  }
  return { texto: out, ocultados, tipos: [...tipos] };
}

export const redigido = (texto: string) => redigir(texto).texto;

/** Copia um objeto (registro, pacote) redigindo todas as strings. Chaves com nome de segredo viram [oculto]. */
export function redigirProfundo<T>(valor: T): { valor: T; ocultados: number } {
  let ocultados = 0;
  const NOME_SEGREDO = /^(password|senha|secret|client_secret|token|access_token|refresh_token|api_key|apikey|authorization|cookie|set-cookie)$/i;
  const visitar = (v: unknown, chave = ""): unknown => {
    if (typeof v === "string") {
      if (NOME_SEGREDO.test(chave) && v.length > 0) { ocultados++; return OCULTO; }
      const r = redigir(v);
      ocultados += r.ocultados;
      return r.texto;
    }
    if (Array.isArray(v)) return v.map((x) => visitar(x));
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, visitar(x, k)]));
    return v;
  };
  return { valor: visitar(valor) as T, ocultados };
}
