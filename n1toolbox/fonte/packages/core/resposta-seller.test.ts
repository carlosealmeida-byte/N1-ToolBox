import { describe, expect, test } from "bun:test";
import { erroDoAssunto, identificadoresDoChamado, primeiroNome, listaCurta, miolo, pendenciasDoChamado, respostaAoSeller } from "./resposta-seller";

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
    expect(r.texto).toContain("sobre o erro ao publicar no TikTok Shop");
    expect(r.texto).toContain("Se depois disso a situação continuar");
  });
  test("sem solução, pede para seguir a análise", () => {
    const r = respostaAoSeller({ texto: "pedidos parados", assunto: "Pedidos", canal: "Shopee" });
    expect(r.texto).toContain("Para seguirmos com a análise");
    expect(r.texto).toContain("na Shopee");
  });
});

describe("resposta ao seller · identificadores do chamado", () => {
  const chamado = "Erro de duplicidade TikTok\n\nOs produtos dão erro de duplicidade, podem verificar novamente?\nSeguem alguns exemplos:\nAGRU021016\nAGRU021004\nAGRU021003\nAGRU1003";
  test("acha SKUs listados sem a palavra SKU", () => {
    expect(identificadoresDoChamado(chamado).skus).toEqual(["AGRU021016", "AGRU021004", "AGRU021003", "AGRU1003"]);
  });
  test("ignora horário, medida, link e ID de caso", () => {
    const ids = identificadoresDoChamado("Às 10h30 o 500AA00000AbCdEFGH falhou, 2kg, https://exemplo.com/a1b2c3 e 4x");
    expect(ids.skus).toEqual([]);
  });
  test("separa pedido de SKU", () => {
    const ids = identificadoresDoChamado("Pedido 2501019876543 com o SKU: CAM-001");
    expect(ids.pedidos).toEqual(["2501019876543"]);
    expect(ids.skus).toEqual(["CAM-001"]);
  });
  test("não pede SKU que já veio e cita os exemplos", () => {
    const r = respostaAoSeller({ texto: chamado, assunto: "Anúncios e produtos", canal: "TikTok Shop" });
    expect(r.pendencias).not.toContain("o SKU de um produto afetado");
    expect(r.texto).not.toContain("O SKU de um produto afetado");
    expect(r.texto).toContain("Já estamos analisando os SKUs que você enviou (AGRU021016, AGRU021004, AGRU021003 e AGRU1003).");
  });
  test("lista curta", () => {
    expect(listaCurta(["a", "b", "c", "d", "e", "f"])).toBe("a, b, c, d e mais 2");
    expect(listaCurta(["a"])).toBe("a");
  });
});

describe("resposta ao seller · assunto", () => {
  test("usa o erro do assunto, sem o canal", () => {
    expect(erroDoAssunto("Erro de duplicidade TikTok", "TikTok Shop")).toBe("o erro de duplicidade");
    expect(erroDoAssunto("Erro ao enviar produtos para tiktokshop", "TikTok Shop")).toBe("o erro ao enviar produtos");
    expect(erroDoAssunto("Pedidos parados", "Shopee")).toBe("");
  });
});

describe("resposta ao seller · nome do contato", () => {
  test("setor não vira nome", () => {
    expect(primeiroNome("SAC")).toBe("");
    expect(primeiroNome("Suporte Loja")).toBe("");
    expect(primeiroNome("VINICIUS SOUZA")).toBe("Vinicius");
    expect(respostaAoSeller({ texto: "x", contato: "Sac" }).texto.startsWith("Olá, tudo bem?")).toBe(true);
  });
  test("chamado com lista de SKUs do tipo DEMI064237 não pede SKU", () => {
    const t = "Vendas excedentes – Divergência de estoque | TikTok Shop x ERP\nForam realizadas 278 vendas acima do estoque.\nExemplos de SKUs afetados: DEMI064237, DEMI064905 e DEMI061100.";
    const r = respostaAoSeller({ texto: t, assunto: "Estoque", canal: "TikTok Shop" });
    expect(r.identificadores.skus).toEqual(["DEMI064237", "DEMI064905", "DEMI061100"]);
    expect(r.pendencias).not.toContain("o SKU de um produto afetado");
  });
});
