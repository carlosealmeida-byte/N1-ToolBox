import { describe, expect, test } from "bun:test";
import { conferirConteudo } from "./conferencia-planilha";

// Planilha FICTÍCIA, só para testar as regras.
const planilha = {
  fileName: "produtos.xlsx",
  headers: ["sku (*)", "sku_parent", "name (*)", "quantity (*)", "price (*)", "ean"],
  rows: [
    ["CAM-P", "", "Camiseta", "10", "59,90", "7891234567890"],
    ["CAM-P", "", "Camiseta repetida", "-2", "R$ 59,90", "7,89123E+12"],
    ["CAM-M ", "CAM-PAI", "Camiseta M", "5", "1.234,56", "789​1234"],
    ["", "", "", "", "", ""],
  ],
};

describe("conferência do conteúdo da planilha", () => {
  const avisos = conferirConteudo(planilha);
  const de = (tipo: string) => avisos.filter((a) => a.tipo === tipo);

  test("SKU repetido aponta as duas linhas", () => {
    expect(de("sku_repetido").map((a) => a.linhas)).toEqual([[2, 3]]);
  });

  test("notação científica no EAN e caractere invisível/espaço em código", () => {
    expect(de("notacao_cientifica").map((a) => a.linhas[0])).toEqual([3]);
    expect(de("espaco_invisivel").map((a) => `${a.coluna}@${a.linhas[0]}`).sort()).toEqual(["ean@4", "sku (*)@4"]);
  });

  test("preço com R$ não é número; formatos 59,90 e 1.234,56 passam; quantidade negativa", () => {
    expect(de("nao_numerico").map((a) => a.valor)).toEqual(["R$ 59,90"]);
    expect(de("negativo").map((a) => a.valor)).toEqual(["-2"]);
  });

  test("sku_parent fora da planilha é só informação", () => {
    const p = de("pai_ausente");
    expect(p.map((a) => [a.valor, a.nivel])).toEqual([["CAM-PAI", "info"]]);
  });

  test("planilha sem coluna de SKU não quebra", () => {
    expect(conferirConteudo({ fileName: "x.csv", headers: ["a"], rows: [["1"]] })).toEqual([]);
  });
});
