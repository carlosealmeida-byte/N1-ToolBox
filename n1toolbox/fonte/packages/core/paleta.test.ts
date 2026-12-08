import { describe, expect, test } from "bun:test";
import { lerPrefixo, pontuar, reconhecer } from "./paleta";

describe("paleta", () => {
  test("prefixos de escopo", () => {
    expect(lerPrefixo("#04512877")).toEqual({ modo: "casos", termo: "04512877" });
    expect(lerPrefixo("> tema")).toEqual({ modo: "acoes", termo: "tema" });
    expect(lerPrefixo("?token jira")).toEqual({ modo: "artigos", termo: "token jira" });
    expect(lerPrefixo("/validador")).toEqual({ modo: "telas", termo: "validador" });
    expect(lerPrefixo("pedido")).toEqual({ modo: "tudo", termo: "pedido" });
  });

  test("reconhece número de chamado, chave do Jira, link e identificador", () => {
    expect(reconhecer("04512877")).toEqual({ tipo: "chamado", numero: "04512877" });
    expect(reconhecer("#04512877")).toEqual({ tipo: "chamado", numero: "04512877" });
    expect(reconhecer("PLUG-1234")).toEqual({ tipo: "jira", chave: "PLUG-1234" });
    expect(reconhecer("https://empresa.atlassian.net/browse/PLUG-1")).toMatchObject({ tipo: "url", origem: "jira" });
    expect(reconhecer("https://empresa.lightning.force.com/lightning/r/Case/500/view")).toMatchObject({ tipo: "url", origem: "salesforce" });
    expect(reconhecer("2000123456789")).toEqual({ tipo: "termo", valor: "2000123456789" }); // longo demais para chamado
    expect(reconhecer("ABC-123.")).toEqual({ tipo: "termo", valor: "ABC-123." });
  });

  test("não reconhece texto comum nem entradas curtas", () => {
    expect(reconhecer("pedido")).toBeNull();
    expect(reconhecer("12")).toBeNull();
    expect(reconhecer("pedido não integrou")).toBeNull();
  });

  test("pontuação exige todas as palavras e prefere o começo do título", () => {
    expect(pontuar("Validador de planilhas", "", "planilha xyz")).toBe(0);
    expect(pontuar("Validador de planilhas", "", "valid")).toBeGreaterThan(pontuar("Abrir validador", "", "valid"));
    expect(pontuar("Caso", "sku ABC-123", "abc-123")).toBeGreaterThan(0);
  });
});
