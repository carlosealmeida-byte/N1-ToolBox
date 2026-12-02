import { describe, expect, test } from "bun:test";
import { miolo, pendenciasDoChamado, respostaAoSeller } from "./resposta-seller";

describe("resposta ao seller", () => {
  test("pede pedido e print quando faltam", () => {
    const p = pendenciasDoChamado("Os pedidos não estão integrando", "Pedidos", "Shopee");
    expect(p).toEqual(["o número de um pedido afetado na Shopee", "um print da tela com a mensagem de erro, se houver"]);
  });
  test("não pede o que já veio", () => {
    expect(pendenciasDoChamado("Pedido 250101ABC 2501019876543 não integrou, segue print", "Pedidos")).toEqual([]);
    expect(pendenciasDoChamado("Estoque do SKU: CAM-001 não atualiza, em anexo", "Estoque")).toEqual([]);
  });
  test("tira saudação e despedida da solução", () => {
    expect(miolo("Olá, Maria!\n\nFaça o passo 1.\nDepois o passo 2.\n\nFico à disposição.\nAtenciosamente,\nFulano")).toBe("Faça o passo 1.\nDepois o passo 2.");
  });
  test("usa a solução do caso parecido e cita a fonte", () => {
    const r = respostaAoSeller({ texto: "Erro de tabela de medidas, SKU: ABC-1, print em anexo", assunto: "Anúncios e produtos", canal: "TikTok Shop",
      solucao: "Oi!\n\nCadastre a tabela de medidas no painel.\n\nAtt", casoReferencia: "00001234", contato: "Ana Souza" });
    expect(r.texto).toContain("Olá, Ana, tudo bem?");
    expect(r.texto).toContain("Cadastre a tabela de medidas no painel.");
    expect(r.texto).not.toContain("Att");
    expect(r.fontes[0]).toContain("00001234");
    expect(r.pendencias).toEqual([]);
  });
  test("não diz que o time está atuando sem issue vinculada", () => {
    const r = respostaAoSeller({ texto: "pedido 12345678 com erro, print", assunto: "Pedidos", bug: { key: "X-1", status: "Em andamento", versoes: [], vinculado: false } });
    expect(r.texto).not.toContain("time responsável");
    expect(r.texto).toContain("Já estamos analisando");
  });
  test("issue vinculada em andamento: encaminhado, sem prazo", () => {
    const r = respostaAoSeller({ texto: "pedido 12345678, print", assunto: "Pedidos", bug: { key: "X-2", status: "Em andamento", versoes: [], vinculado: true } });
    expect(r.texto).toContain("time responsável");
    expect(r.texto).not.toMatch(/\d+ (dias|horas)|prazo/);
  });
  test("bug corrigido parecido pede para verificar, não afirma que resolveu", () => {
    const r = respostaAoSeller({ texto: "pedido 12345678, print", assunto: "Pedidos", bug: { key: "X-3", status: "Done", versoes: ["1.2"], vinculado: false } });
    expect(r.texto).toContain("comportamento parecido");
    expect(r.texto).toContain("Pode verificar");
  });
  test("tom próximo muda saudação e fechamento", () => {
    const r = respostaAoSeller({ texto: "x", tom: "proximo" });
    expect(r.texto.startsWith("Oi!")).toBe(true);
    expect(r.texto).toContain("é só chamar");
  });
});

describe("resposta ao seller · pendências", () => {
  test("com solução, pede o que falta só se continuar", () => {
    const r = respostaAoSeller({ texto: "erro ao publicar", assunto: "Anúncios e produtos", canal: "TikTok Shop", solucao: "Faça X." });
    expect(r.texto).toContain("sobre os anúncios no TikTok Shop");
    expect(r.texto).toContain("Se depois disso a situação continuar");
  });
  test("sem solução, pede para seguir a análise", () => {
    const r = respostaAoSeller({ texto: "pedidos parados", assunto: "Pedidos", canal: "Shopee" });
    expect(r.texto).toContain("Para seguirmos com a análise");
    expect(r.texto).toContain("na Shopee");
  });
});
