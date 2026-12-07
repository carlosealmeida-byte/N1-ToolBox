import { describe, expect, test } from "bun:test";
import { ENTRADA_VAZIA, checklistPadrao, analisarChamado, type EntradaChamado } from "./analise-chamado";
import { evidenciasDaInvestigacao, opcoesDaSituacao, trilhaDoCaso } from "./trilha";

// Chamados FICTÍCIOS, só para testar as regras.
const completo: EntradaChamado = {
  ...ENTRADA_VAZIA, numero: "00000002", seller: "1234", conta: "Loja Exemplo",
  assunto: "Pedido da Shopee não integrou",
  descricao: "Desde ontem o pedido 240101234567890 da Shopee não está integrando no painel. Aparece a mensagem \"Order not found\" ao reprocessar.",
};

describe("trilha do caso", () => {
  test("chamado vazio: tudo vazio e a próxima ação é descrever", () => {
    const t = trilhaDoCaso(ENTRADA_VAZIA);
    expect(t.passos.map((p) => p.nivel)).toEqual(["vazio", "vazio", "vazio", "vazio", "vazio"]);
    expect(t.proximaAcao).toBe("Descrever o problema");
    expect(t.concluidos).toBe(0);
  });

  test("relato com identificadores e sem evidência pede evidência", () => {
    const t = trilhaDoCaso(completo);
    expect(t.passos[0].nivel).toBe("feito");
    expect(t.passos[2].nivel).toBe("vazio");
    expect(t.proximaAcao).toMatch(/evidência/);
  });

  test("evidência só de link conta como parcial", () => {
    const t = trilhaDoCaso({ ...completo, evidencias: [{ id: "1", tipo: "link", descricao: "Jira", link: "x" }] });
    expect(t.passos[2].nivel).toBe("parcial");
  });

  test("checklist todo resolvido, evidência direta e decisão escalar", () => {
    const a = analisarChamado(completo);
    const checklist = checklistPadrao(a.tipo.id).map((i) => ({ ...i, estado: "feito" as const }));
    const t = trilhaDoCaso({ ...completo, evidencias: [{ id: "1", tipo: "api", descricao: "retorno", link: "" }] }, { analise: a, checklist, decisao: "escalar" });
    expect(t.passos.map((p) => p.nivel)).toEqual(["feito", "feito", "feito", "feito", "parcial"]);
    expect(t.proximaAcao).toBe("Preparar o encaminhamento ao N2");
  });

  test("dado crítico ausente vem antes de tudo", () => {
    const t = trilhaDoCaso({ ...completo, seller: "", conta: "" });
    expect(t.passos[3].nivel).toBe("vazio");
    expect(t.proximaAcao).toMatch(/^Informar: identificação do seller/);
  });

  test("concluída fecha a próxima ação", () => {
    const t = trilhaDoCaso(completo, { concluida: true });
    expect(t.passos[4].nivel).toBe("feito");
    expect(t.proximaAcao).toBe("Caso concluído");
  });

  test("evidências da investigação: só print, log e API diretos contam como diretos", () => {
    const ev = (id: string, tipo: string, classe: string) => ({ id, tipo, classe, titulo: id, origem: "", link: "", conteudo: "", em: "", imagem: "" });
    const l = evidenciasDaInvestigacao({ evidencias: [ev("a", "payload", "direta"), ev("b", "jira", "relacionada"), ev("c", "salesforce", "direta")] as never });
    expect(l.map((e) => e.tipo)).toEqual(["api", "link", "outro"]);
    expect(trilhaDoCaso({ ...completo, evidencias: l.slice(1, 2) }).passos[2].nivel).toBe("parcial");
    expect(opcoesDaSituacao("encaminhada")).toEqual({ concluida: false, decisao: "escalar" });
  });
});
