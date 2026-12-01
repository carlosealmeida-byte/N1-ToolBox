/**
 * Integração de pedidos — espelha synchub/core/pedidos.py e synchub/core/rotas.py.
 * A execução real acontece no SyncHub (ponte local); aqui ficam leitura, validação e prévia.
 */

export const MAX_PEDIDOS = 500;
export type Modo = "pedido" | "todos";
export type Rotas = Record<string, Partial<Record<Modo, string>>>;

export const NOMES_MODO: Record<Modo, string> = {
  pedido: "Pedidos específicos",
  todos: "Todos os pedidos do seller",
};

export const CAMPOS_ID: Record<string, string> = {
  "{user_id}": "ID Plugg",
  "{store_id}": "ID da loja",
};

/** Cópia do config/rotas.json do SyncHub — usada só quando o motor não está aberto. */
export const ROTAS_PADRAO: Rotas = {
  Shopee: {
    pedido: "https://shopee.plugg.to/jobs/check-shopee-orders/{user_id}/{order_id}",
    todos: "https://shopee.plugg.to/jobs/check-shopee-orders/{user_id}",
  },
  "Magazine Luiza": {
    pedido: "https://magalu.plugg.to/debug/orders/{user_id}/{order_id}",
    todos: "https://magalu.plugg.to/debug/orders/{user_id}",
  },
  "Mercado Livre": { pedido: "https://mercadolivre.plugg.to/mercadolivre/getOneOrder/{store_id}/{order_id}" },
  Amazon: { pedido: "https://amazonv2.plugg.to/admin/orders/import-one-order/{user_id}/{order_id}" },
  "Amazon FBA (shipping ID)": { pedido: "https://amazonv2.plugg.to/admin/orders/fba-import-one-order/{user_id}/{order_id}" },
  Netshoes: { pedido: "https://netshoes.plugg.to/netshoes/getOneOrder/{user_id}/0000000000000000/{order_id}" },
  "TikTok Shop": { pedido: "https://tiktok.plugg.to/tiktok/order/{user_id}/{order_id}" },
  Dafiti: { todos: "https://dafitiv2.plugg.to/dafiti/cron/getorder/{user_id}/0" },
  Mobly: { todos: "https://mobly.plugg.to/mobly/cron/getuserorders/{user_id}" },
};

/**
 * Mesma regra do SyncHub: sequência de letras, números, "-" ou "_" com ao menos um número.
 * Palavras sem número ("Pedido", "Total") são ignoradas; repetidos entram uma vez, na ordem.
 */
export function extrairPedidos(texto: string): string[] {
  const out: string[] = [];
  for (const m of texto.match(/[A-Za-z0-9_-]+/g) ?? []) {
    const p = m.replace(/^[-_]+|[-_]+$/g, "");
    if (p && /\d/.test(p) && !out.includes(p)) out.push(p);
  }
  return out;
}

export function idsDaRota(url: string): string[] {
  return Object.keys(CAMPOS_ID).filter((c) => url.includes(c));
}

export function montarUrl(base: string, ids: Record<string, string>, pedido = ""): string {
  let url = base;
  for (const [campo, valor] of Object.entries(ids)) url = url.split(campo).join(encodeURIComponent(valor));
  return url.split("{order_id}").join(encodeURIComponent(pedido));
}

export function modosDoCanal(rotas: Rotas, canal: string): Modo[] {
  return (["pedido", "todos"] as Modo[]).filter((m) => rotas[canal]?.[m]);
}
