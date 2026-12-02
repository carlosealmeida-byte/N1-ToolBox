import { describe, expect, test } from "bun:test";
import { buscar, faltando, nomeArquivo, novaEvidencia, novaInvestigacao, recorrencia, relatorioTecnico, type Investigacao } from "./investigacao";

const agora = new Date("2026-12-02T13:00:00Z");
function exemplo(): Investigacao {
  const i = novaInvestigacao("abc123", agora);
  Object.assign(i, { chamado: "06980828", seller: "1234", marketplace: "Shopee", problema: "Estoque não atualiza", categoria: "Estoque",
    esperado: "Estoque 5 na Shopee", obtido: "Estoque 0 na Shopee", hipoteses: "Talvez o SKU pai esteja inativo" });
  i.evidencias = [
    { ...novaEvidencia("e1", agora), tipo: "log", classe: "direta", titulo: "Retorno da Shopee", origem: "Kibana", conteudo: '{"stock":0}' },
    { ...novaEvidencia("e2", agora), tipo: "jira", classe: "relacionada", titulo: "PLUGG-123", origem: "Jira", link: "https://jira/PLUGG-123" },
    { ...novaEvidencia("e3", agora), tipo: "outro", classe: "hipotese", titulo: "", conteudo: "" },
  ];
  return i;
}

describe("relatório técnico", () => {
  test("separa evidências por classe e usa só o que foi registrado", () => {
    const md = relatorioTecnico(exemplo(), agora);
    expect(md).toContain("# Relatório técnico · Chamado 06980828");
    expect(md).toContain("### Evidência direta");
    expect(md).toContain("### Informação relacionada");
    expect(md).not.toContain("### Hipótese\n"); // evidência vazia não entra
    expect(md).toContain("```");
    expect(md).toContain("Origem: Kibana");
    expect(md).toContain("- Issue do Jira: PLUGG-123 (https://jira/PLUGG-123)");
    expect(md).toContain("## Hipóteses (não confirmadas)");
    expect(md).toContain("## Passos para reproduzir\n\n_Não informado._");
  });

  test("aponta o que falta", () => {
    const vazia = novaInvestigacao("zzzzzz", agora);
    expect(faltando(vazia)).toContain("Ao menos uma evidência direta");
    expect(faltando(exemplo())).toEqual([]);
    const semOrigem = exemplo();
    semOrigem.evidencias[0].origem = "";
    expect(faltando(semOrigem)).toContain("Origem de 1 evidência");
    expect(relatorioTecnico(vazia, agora)).toContain("**Ainda falta:**");
  });

  test("nome do arquivo", () => {
    expect(nomeArquivo(exemplo(), agora)).toBe("relatorio-tecnico-06980828-2026-12-02");
  });
});

describe("histórico", () => {
  const outra = { ...novaInvestigacao("def456", agora), marketplace: "Mercado Livre", categoria: "Estoque", problema: "Pedido não integra", situacao: "concluida" as const };
  test("busca sem acento e em evidências", () => {
    expect(buscar([exemplo(), outra], "estoque nao atualiza").map((i) => i.id)).toEqual(["abc123"]);
    expect(buscar([exemplo(), outra], "kibana").map((i) => i.id)).toEqual(["abc123"]);
    expect(buscar([exemplo(), outra], "", { situacao: "concluida" }).map((i) => i.id)).toEqual(["def456"]);
  });
  test("recorrência conta só o que foi registrado", () => {
    const r = recorrencia([exemplo(), outra, novaInvestigacao("ghi789", agora)]);
    expect(r.categorias).toEqual([["Estoque", 2]]);
    expect(r.marketplaces).toEqual([["Mercado Livre", 1], ["Shopee", 1]]);
  });
});
