import { describe, expect, test } from "bun:test";
import { categoriaDoTema, investigacaoDaAnalise, type DadosAnalise } from "./investigacao-da-analise";

let n = 0;
const id = () => `id${++n}`;
const base: DadosAnalise = {
  numero: "00001234", url: "https://exemplo/caso", conta: "Loja Exemplo", assunto: "Pedido não integrado", descricao: "O pedido não foi integrado na Shopee",
  tema: "Pedidos", canal: "Shopee", vinculadas: [{ key: "PLG-1", titulo: "Falha na integração", status: "Em andamento", versoes: [], url: "https://jira/PLG-1" }],
  casoParecido: { numero: "00000999", assunto: "Pedido não integrado", url: "https://exemplo/999", solucao: "Reprocessar o pedido.", responsavel: "Analista" },
  resposta: "Olá, tudo bem?", pendencias: ["o número de um pedido afetado na Shopee"],
};

describe("investigação a partir da análise", () => {
  test("preenche os dados e as evidências com origem", () => {
    const inv = investigacaoDaAnalise(base, id);
    expect(inv.chamado).toBe("00001234");
    expect(inv.marketplace).toBe("Shopee");
    expect(inv.categoria).toBe("Pedido não integrado");
    expect(inv.pendencias).toBe("- O número de um pedido afetado na Shopee");
    expect(inv.evidencias.map((e) => [e.tipo, e.classe])).toEqual([["salesforce", "direta"], ["jira", "relacionada"], ["salesforce", "relacionada"]]);
    expect(inv.evidencias.every((e) => e.origem)).toBe(true);
    expect(inv.resposta).toBe("Olá, tudo bem?");
  });
  test("completa a existente sem repetir e guarda a resposta anterior", () => {
    const primeira = investigacaoDaAnalise(base, id);
    primeira.problema = "Editado pelo analista";
    const segunda = investigacaoDaAnalise({ ...base, resposta: "Nova resposta" }, id, primeira);
    expect(segunda.id).toBe(primeira.id);
    expect(segunda.problema).toBe("Editado pelo analista");
    expect(segunda.evidencias.length).toBe(primeira.evidencias.length);
    expect(segunda.resposta).toBe("Nova resposta");
    expect(segunda.versoesResposta.map((v) => v.texto)).toEqual(["Olá, tudo bem?"]);
  });
  test("categoria pelo tema", () => {
    expect(categoriaDoTema("Pedidos", "status do pedido não atualiza")).toBe("Status do pedido");
    expect(categoriaDoTema("Imagens", "")).toBe("Anúncios e produtos");
    expect(categoriaDoTema(undefined, "")).toBe("");
  });
});
