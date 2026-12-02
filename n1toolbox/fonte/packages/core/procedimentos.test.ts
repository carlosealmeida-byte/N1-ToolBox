import { describe, expect, test } from "bun:test";
import { novoProcedimento, paraInvestigacao, passosDoTexto, progresso, sugeridos, type Procedimento } from "./procedimentos";

const p = (id: string, marketplace: string, categoria: string): Procedimento => ({ ...novoProcedimento(id), titulo: id, marketplace, categoria,
  passos: [{ id: "a", texto: "Conferir SKU", orientacao: "", link: "" }, { id: "b", texto: "Ver log", orientacao: "", link: "" }] });

describe("diagnóstico guiado", () => {
  test("sugere o mais específico primeiro e tira o de outro canal", () => {
    const lista = [p("geral", "", ""), p("shopee-estoque", "Shopee", "Estoque"), p("ml-estoque", "Mercado Livre", "Estoque"), p("estoque", "", "Estoque")];
    expect(sugeridos(lista, "Shopee", "Estoque").map((x) => x.id)).toEqual(["shopee-estoque", "estoque", "geral"]);
    expect(sugeridos(lista, "", "").map((x) => x.id)).toEqual(["geral", "estoque", "ml-estoque", "shopee-estoque"]);
  });

  test("tira passos de lista do artigo e não inventa quando não há lista", () => {
    expect(passosDoTexto("Intro\n1. Abrir o painel\n2) Conferir o **SKU**\nfim")).toEqual(["Abrir o painel", "Conferir o SKU"]);
    expect(passosDoTexto("- Ver log\n- Reenviar")).toEqual(["Ver log", "Reenviar"]);
    expect(passosDoTexto("Texto corrido sem lista nenhuma.")).toEqual([]);
  });

  test("leva só o que foi executado para a investigação", () => {
    let n = 0;
    const proc = p("shopee-estoque", "Shopee", "Estoque");
    const ex = { a: { resultado: "problema" as const, nota: "SKU inativo" } };
    expect(progresso(proc, ex)).toEqual({ feitos: 1, total: 2, problemas: 1 });
    const inv = paraInvestigacao(proc, ex, null, () => `id${++n}xxxx`);
    expect(inv.marketplace).toBe("Shopee");
    expect(inv.evidencias).toHaveLength(1);
    expect(inv.evidencias[0]).toMatchObject({ tipo: "teste", classe: "teste", titulo: "Conferir SKU", conteudo: "Achei problema: SKU inativo" });
    expect(inv.pendencias).toContain("- Ver log");
  });
});
