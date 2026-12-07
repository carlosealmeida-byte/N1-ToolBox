/**
 * Comparador de payloads (Bancada, dez/2026): diferença campo a campo entre dois JSON, por exemplo o pedido
 * no marketplace e o pedido na Plugg.to, ou o payload enviado e o recebido. Lógica pura (comparar-payload.test.ts).
 *
 * Só descreve diferenças; não diz qual lado está certo nem a causa.
 * A ordem das chaves não importa. Listas são comparadas pela posição, ou por um campo de identificação
 * (id, sku, code…) quando todos os itens dos dois lados têm esse campo.
 */

export type TipoDiferenca = "adicionado" | "removido" | "alterado" | "tipo";
export interface Diferenca { caminho: string; tipo: TipoDiferenca; antes?: unknown; depois?: unknown }
export interface ResultadoComparacao { diferencas: Diferenca[]; iguais: number; total: number }

export interface LeituraJson { ok: true; valor: unknown } export interface ErroJson { ok: false; erro: string; linha?: number; coluna?: number }

/** Lê o JSON colado e, se falhar, diz a linha e a coluna do problema. */
export function lerJson(texto: string): LeituraJson | ErroJson {
  const t = texto.trim();
  if (!t) return { ok: false, erro: "Vazio." };
  try { return { ok: true, valor: JSON.parse(t) }; } catch (e) {
    const msg = (e as Error).message;
    const pos = /position (\d+)/i.exec(msg)?.[1];
    if (pos != null) {
      const antes = t.slice(0, Number(pos)).split("\n");
      return { ok: false, erro: "JSON inválido.", linha: antes.length, coluna: antes[antes.length - 1].length + 1 };
    }
    const lc = /line (\d+) column (\d+)/i.exec(msg);
    return lc ? { ok: false, erro: "JSON inválido.", linha: Number(lc[1]), coluna: Number(lc[2]) } : { ok: false, erro: "JSON inválido." };
  }
}

const CHAVES_ID = ["id", "sku", "code", "codigo", "external_id", "item_id", "seller_sku", "product_id"];
const tipoDe = (v: unknown) => (v === null ? "null" : Array.isArray(v) ? "array" : typeof v);
const ehObjeto = (v: unknown): v is Record<string, unknown> => tipoDe(v) === "object";
const juntar = (base: string, parte: string) => (base ? (parte.startsWith("[") ? `${base}${parte}` : `${base}.${parte}`) : parte);

/** Campo que identifica os itens das duas listas (presente e único em todos), se houver. */
export function chaveDaLista(a: unknown[], b: unknown[]): string | null {
  const todos = [...a, ...b];
  if (todos.length === 0 || !todos.every(ehObjeto)) return null;
  for (const k of CHAVES_ID) {
    const ok = [a, b].every((l) => {
      const vals = l.map((x) => (x as Record<string, unknown>)[k]);
      return vals.every((v) => typeof v === "string" || typeof v === "number") && new Set(vals.map(String)).size === vals.length;
    });
    if (ok) return k;
  }
  return null;
}

export function compararJson(a: unknown, b: unknown, opcoes: { ignorar?: string[] } = {}): ResultadoComparacao {
  const ignorar = new Set((opcoes.ignorar ?? []).map((x) => x.trim()).filter(Boolean));
  const diferencas: Diferenca[] = [];
  let iguais = 0;

  const visitar = (x: unknown, y: unknown, caminho: string) => {
    const nome = caminho.replace(/\[[^\]]*\]/g, "").split(".").pop() ?? "";
    if (ignorar.has(caminho) || (nome && ignorar.has(nome))) return;
    const tx = tipoDe(x), ty = tipoDe(y);
    if (tx !== ty) { diferencas.push({ caminho: caminho || "(raiz)", tipo: "tipo", antes: x, depois: y }); return; }
    if (tx === "array") {
      const la = x as unknown[], lb = y as unknown[];
      const k = chaveDaLista(la, lb);
      if (k) {
        const mapa = (l: unknown[]) => new Map(l.map((it) => [String((it as Record<string, unknown>)[k]), it]));
        const ma = mapa(la), mb = mapa(lb);
        for (const [id, it] of ma) {
          const p = juntar(caminho, `[${k}=${id}]`);
          if (mb.has(id)) visitar(it, mb.get(id), p); else diferencas.push({ caminho: p, tipo: "removido", antes: it });
        }
        for (const [id, it] of mb) if (!ma.has(id)) diferencas.push({ caminho: juntar(caminho, `[${k}=${id}]`), tipo: "adicionado", depois: it });
      } else {
        for (let i = 0; i < Math.max(la.length, lb.length); i++) {
          const p = juntar(caminho, `[${i}]`);
          if (i >= lb.length) diferencas.push({ caminho: p, tipo: "removido", antes: la[i] });
          else if (i >= la.length) diferencas.push({ caminho: p, tipo: "adicionado", depois: lb[i] });
          else visitar(la[i], lb[i], p);
        }
      }
      return;
    }
    if (tx === "object") {
      const oa = x as Record<string, unknown>, ob = y as Record<string, unknown>;
      for (const chave of Object.keys(oa)) {
        const p = juntar(caminho, chave);
        if (!(chave in ob)) { if (!ignorar.has(p) && !ignorar.has(chave)) diferencas.push({ caminho: p, tipo: "removido", antes: oa[chave] }); }
        else visitar(oa[chave], ob[chave], p);
      }
      for (const chave of Object.keys(ob)) {
        const p = juntar(caminho, chave);
        if (!(chave in oa) && !ignorar.has(p) && !ignorar.has(chave)) diferencas.push({ caminho: p, tipo: "adicionado", depois: ob[chave] });
      }
      return;
    }
    if (Object.is(x, y)) iguais++; else diferencas.push({ caminho: caminho || "(raiz)", tipo: "alterado", antes: x, depois: y });
  };

  visitar(a, b, "");
  return { diferencas, iguais, total: iguais + diferencas.length };
}

/** Valor curto para a tabela. */
export function mostrarValor(v: unknown): string {
  if (v === undefined) return "";
  const s = typeof v === "string" ? JSON.stringify(v) : JSON.stringify(v) ?? String(v);
  return s.length > 140 ? `${s.slice(0, 140)}…` : s;
}
