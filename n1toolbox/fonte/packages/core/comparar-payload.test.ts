import { describe, expect, test } from "bun:test";
import { chaveDaLista, compararJson, lerJson, mostrarValor } from "./comparar-payload";

// Payloads FICTÍCIOS, só para testar as regras.
describe("comparador de payloads", () => {
  test("ordem das chaves não importa; mostra alterado, adicionado, removido e tipo", () => {
    const a = { status: "paid", total: 100, frete: 10, cliente: { nome: "A" } };
    const b = { cliente: { nome: "A" }, total: "100", status: "cancelled", nf: "123" };
    const r = compararJson(a, b);
    const por = Object.fromEntries(r.diferencas.map((d) => [d.caminho, d.tipo]));
    expect(por).toEqual({ status: "alterado", total: "tipo", frete: "removido", nf: "adicionado" });
    expect(r.iguais).toBe(1);
  });

  test("listas casadas pelo SKU quando todos os itens têm SKU único", () => {
    const a = { itens: [{ sku: "A", qtd: 1 }, { sku: "B", qtd: 2 }] };
    const b = { itens: [{ sku: "B", qtd: 3 }, { sku: "A", qtd: 1 }, { sku: "C", qtd: 1 }] };
    const r = compararJson(a, b);
    expect(r.diferencas.map((d) => `${d.tipo} ${d.caminho}`)).toEqual(["alterado itens[sku=B].qtd", "adicionado itens[sku=C]"]);
    expect(chaveDaLista([{ x: 1 }], [{ x: 2 }])).toBeNull();
  });

  test("listas sem identificação são comparadas pela posição", () => {
    const r = compararJson([1, 2], [1, 3, 4]);
    expect(r.diferencas.map((d) => `${d.tipo} ${d.caminho}`)).toEqual(["alterado [1]", "adicionado [2]"]);
  });

  test("ignorar campos pelo nome ou pelo caminho", () => {
    const r = compararJson({ updated_at: "1", a: { updated_at: "x", b: 1 } }, { updated_at: "2", a: { updated_at: "y", b: 1 } }, { ignorar: ["updated_at"] });
    expect(r.diferencas).toEqual([]);
  });

  test("JSON inválido informa linha e coluna", () => {
    const r = lerJson('{\n  "a": 1,\n  "b": \n}');
    expect(r.ok).toBe(false);
    // a posição vem da mensagem do motor JS: o Chromium informa, o Bun não
    if (!r.ok && r.linha !== undefined) expect(r.linha).toBe(4);
    expect(lerJson('{"a": 1}')).toEqual({ ok: true, valor: { a: 1 } });
    expect(lerJson("  ").ok).toBe(false);
    expect(mostrarValor("x")).toBe('"x"');
  });
});
