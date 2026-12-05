import { describe, expect, test } from "bun:test";
import { analisarChamado, checklistPadrao, ENTRADA_VAZIA, mesclarChecklist, progressoChecklist, type EntradaChamado } from "./analise-chamado";
import { aplicarEdicoes, camposN2DaAnalise, montarResultado, recomendarEscalonamento, REFERENCIAS_VAZIAS, textoResultado } from "./resultado-analise";

// Chamados FICTÍCIOS, só para testar as regras.
const pedido: EntradaChamado = {
  ...ENTRADA_VAZIA, numero: "00000001", conta: "Loja Exemplo", seller: "1234", status: "Novo", prioridade: "Média",
  assunto: "Pedidos da Shopee não integram",
  descricao: "Olá, bom dia.\nDesde ontem os pedidos da Shopee não estão integrando. Exemplo: pedido 2412019ABCDEF e 240101234567890. Já reconectei a conta e o erro continua. Acho que é problema no token. Aparece a mensagem: \"Order not found\". Vocês conseguem verificar?\nAtenciosamente",
};

describe("motor de análise", () => {
  const a = analisarChamado(pedido, new Date(2026, 11, 5));
  test("tipo e canal", () => {
    expect(a.tipo.id).toBe("pedido-nao-integrado");
    expect(a.tipo.confianca).toBe("alta");
    expect(a.canais).toEqual(["Shopee"]);
  });
  test("separa fato, procedimento, suposição e pergunta", () => {
    expect(a.fatos.some((f) => /n[aã]o est[aã]o integrando/.test(f.texto))).toBe(true);
    expect(a.procedimentos.some((p) => /reconectei/.test(p.texto))).toBe(true);
    expect(a.perguntas.some((p) => /conseguem verificar/.test(p.texto))).toBe(true);
    // suposição do cliente vira hipótese, nunca fato
    expect(a.fatos.some((f) => /Acho que/.test(f.texto))).toBe(false);
    expect(a.hipoteses.some((h) => /Acho que/.test(h.texto) && /não confirmada/.test(h.motivo))).toBe(true);
    // saudação e despedida não entram
    expect([...a.fatos, ...a.procedimentos].some((f) => /^(Olá|Atenciosamente)/.test(f.texto))).toBe(false);
  });
  test("identificadores e mensagem de erro", () => {
    expect(a.identificadores.pedidos).toContain("240101234567890");
    expect(a.identificadores.mensagensErro).toContain("Order not found");
  });
  test("não pede o que já foi informado", () => {
    const campos = a.ausentes.map((x) => x.campo);
    expect(campos.some((c) => /pedido de exemplo/.test(c))).toBe(false);
    expect(campos.some((c) => /Canal/.test(c))).toBe(false);
    expect(campos.some((c) => /seller/.test(c))).toBe(false);
    expect(campos.some((c) => /Quando começou/.test(c))).toBe(false);
  });
  test("resumo técnico", () => {
    expect(a.resumo).toContain("Pedido não integrado");
    expect(a.resumo).toContain("Shopee");
    expect(a.resumo).toContain("Order not found");
  });

  test("entrada incompleta: aponta o que falta e não inventa", () => {
    const b = analisarChamado({ ...ENTRADA_VAZIA, assunto: "erro" });
    expect(b.suficiente).toBe(false);
    expect(b.resumo).toBe("");
    expect(b.ausentes.some((x) => x.campo === "Descrição do problema" && x.critico)).toBe(true);
    expect(b.fatos.length).toBeLessThanOrEqual(1);
  });
  test("entrada vazia não quebra", () => {
    const b = analisarChamado(ENTRADA_VAZIA);
    expect(b.suficiente).toBe(false);
    expect(b.tipo.id).toBe("outros");
  });
  test("pede pedido e canal quando faltam", () => {
    const b = analisarChamado({ ...ENTRADA_VAZIA, assunto: "Pedido não integrou", descricao: "O pedido não integrou no ERP, preciso de ajuda com urgência." });
    const campos = b.ausentes.filter((x) => x.critico).map((x) => x.campo);
    expect(campos).toContain("Número de um pedido de exemplo");
    expect(campos).toContain("Canal / marketplace afetado");
    expect(b.proximosPassos[0]).toMatch(/^Pedir ao cliente/);
  });
  test("inconsistências", () => {
    const b = analisarChamado({ ...ENTRADA_VAZIA, status: "Fechado", prioridade: "Alta", assunto: "Estoque errado no Mercado Livre",
      descricao: "O preço do anúncio na Amazon está diferente e a promoção não aparece. O problema continua.", historico: ["Cliente: ainda não resolveu, continua igual"] }, new Date(2026, 11, 5));
    const t = b.inconsistencias.map((x) => x.texto).join("\n");
    expect(t).toMatch(/Fechado/);
    expect(t).toMatch(/assunto indica "Estoque"/);
    expect(t).toMatch(/Mercado Livre/);
    expect(t).toMatch(/Prioridade "Alta"/);
  });
  test("sem falso positivo: chamado de pedido que cita token e prioridade alta com pedidos parados", () => {
    const b = analisarChamado({ ...pedido, prioridade: "Alta" });
    expect(b.inconsistencias.map((x) => x.texto).join("\n")).not.toMatch(/assunto indica|Prioridade/);
  });
  test("mensagem de erro sem repetir nem pegar a frase seguinte", () => {
    const b = analisarChamado({ ...ENTRADA_VAZIA, assunto: "Erro no anúncio", descricao: "Aparece a mensagem: \"Order not found\". Vocês conseguem verificar? Erro: categoria inválida. Obrigado" });
    expect(b.identificadores.mensagensErro).toEqual(["Order not found", "categoria inválida"]);
  });
  test("cabeçalho de comentário não vira fato", () => {
    const b = analisarChamado({ ...pedido, historico: ["Cliente · 04/12/2026 10:00\nContinua sem integrar."] });
    expect(b.fatos.some((f) => /04\/12\/2026 10:00$/.test(f.texto))).toBe(false);
    expect(b.fatos.some((f) => f.origem === "Histórico 1")).toBe(true);
  });
  test("data no futuro", () => {
    const b = analisarChamado({ ...ENTRADA_VAZIA, assunto: "Nota fiscal rejeitada", descricao: "A nota fiscal do pedido 123456789 foi rejeitada em 20/12/2027." }, new Date(2026, 11, 5));
    expect(b.inconsistencias.some((x) => /futuro/.test(x.texto))).toBe(true);
  });
  test("HTTP 5xx sugere conferir o Status da Plugg.to", () => {
    const b = analisarChamado({ ...ENTRADA_VAZIA, assunto: "Erro ao enviar estoque", descricao: "A API retornou erro 503 ao atualizar o estoque do SKU ABC-123." });
    expect(b.identificadores.codigosHttp).toContain("503");
    expect(b.hipoteses.some((h) => /Instabilidade/.test(h.texto))).toBe(true);
    expect(b.proximosPassos.some((p) => /Status da Plugg.to/.test(p))).toBe(true);
  });
});

describe("checklist", () => {
  test("começa todo pendente e nada é marcado sozinho", () => {
    const c = checklistPadrao("pedido-nao-integrado");
    expect(c.length).toBe(9);
    expect(c.every((i) => i.estado === "pendente")).toBe(true);
  });
  test("sugere 'não se aplica' para API em assunto financeiro, sem marcar", () => {
    const api = checklistPadrao("financeiro").find((i) => i.id === "api")!;
    expect(api.sugestaoNaoAplicavel).toBe(true);
    expect(api.estado).toBe("pendente");
  });
  test("mescla o salvo com o padrão e conta progresso", () => {
    const c = mesclarChecklist([{ id: "problema", titulo: "x", ajuda: "", estado: "feito", nota: "ok" }, { id: "reproducao", titulo: "x", ajuda: "", estado: "nao_possivel", nota: "" }], "estoque");
    expect(c.find((i) => i.id === "problema")!.estado).toBe("feito");
    const p = progressoChecklist(c);
    expect(p.resolvidos).toBe(2);
    expect(p.feitos).toBe(1);
    expect(p.semNota).toEqual(["Cenário reproduzido"]);
  });
});

describe("resultado e escalonamento", () => {
  const a = analisarChamado(pedido);
  const tudo = (estado: "feito" | "pendente") => checklistPadrao(a.tipo.id).map((i) => ({ ...i, estado }));

  test("9 seções, sem referência inventada", () => {
    const s = montarResultado(pedido, a, tudo("pendente"), REFERENCIAS_VAZIAS);
    expect(s.map((x) => x.titulo[0])).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9"]);
    expect(s.find((x) => x.id === "referencias")!.texto).toMatch(/Nenhuma referência/);
    expect(s.find((x) => x.id === "causas")!.texto).toMatch(/não confirmadas/);
  });
  test("edição do analista prevalece", () => {
    const s = aplicarEdicoes(montarResultado(pedido, a, tudo("pendente"), REFERENCIAS_VAZIAS), { resumo: "Meu resumo" });
    expect(textoResultado(s)).toContain("1. Resumo do chamado\nMeu resumo");
  });
  test("checklist pendente: concluir antes de decidir", () => {
    expect(recomendarEscalonamento(a, tudo("pendente"), REFERENCIAS_VAZIAS).decisao).toBe("concluir_checklist");
  });
  test("checklist feito e sem solução conhecida: escalar", () => {
    expect(recomendarEscalonamento(a, tudo("feito"), REFERENCIAS_VAZIAS).decisao).toBe("escalar");
  });
  test("bug corrigido no Jira: tentar a solução antes", () => {
    const r = recomendarEscalonamento(a, tudo("feito"), { ...REFERENCIAS_VAZIAS, jira: [{ key: "PLUGG-1", titulo: "t", status: "Resolvido", versoes: ["1.2"], url: "" }] });
    expect(r.decisao).toBe("nao_escalar");
  });
  test("issue vinculada em andamento: não escalar de novo", () => {
    const r = recomendarEscalonamento(a, tudo("feito"), { ...REFERENCIAS_VAZIAS, jira: [{ key: "PLUGG-2", titulo: "t", status: "Em andamento", versoes: [], url: "", vinculada: true }] });
    expect(r.decisao).toBe("nao_escalar");
    expect(r.titulo).toMatch(/vinculada/);
  });
  test("faltando informação essencial: aguardar", () => {
    const b = analisarChamado({ ...ENTRADA_VAZIA, assunto: "Pedido não integrou", descricao: "O pedido não integrou no ERP desde ontem, todos os pedidos." });
    expect(recomendarEscalonamento(b, tudo("feito"), REFERENCIAS_VAZIAS).decisao).toBe("aguardar");
  });
  test("campos do N2 preenchidos a partir da análise", () => {
    const ch = tudo("pendente").map((i) => (i.id === "logs" ? { ...i, estado: "feito" as const, nota: "Kibana sem erro no horário" } : i));
    const n2 = camposN2DaAnalise({ ...pedido, evidencias: [{ id: "1", tipo: "log", descricao: "Log do pedido", link: "https://kibana.exemplo/app/discover#x" }] }, a, ch, REFERENCIAS_VAZIAS);
    expect(n2.chamado).toBe("00000001");
    expect(n2.seller).toBe("1234");
    expect(n2.canal).toBe("Shopee");
    expect(n2.pedidos).toContain("240101234567890");
    expect(n2.acontecendo.length).toBeGreaterThan(40);
    expect(n2.esperado).toMatch(/importado/);
    expect(n2.analisado).toMatch(/reconectei/);
    expect(n2.analisado).toMatch(/Kibana sem erro/);
    expect(n2.analisado).toMatch(/Hipótese \(não confirmada\)/);
    expect(n2.evidencias[0].tipo).toBe("kibana");
    // mensagem citada no texto não conta como evidência
    expect(n2.evidencias.length).toBe(1);
    // não diz que consultou o que não foi consultado
    const sem = camposN2DaAnalise(pedido, a, ch, { ...REFERENCIAS_VAZIAS, indisponiveis: ["Jira: requer a extensão."] });
    expect(sem.analisado).toMatch(/Fontes não consultadas: Jira/);
    expect(sem.analisado).not.toMatch(/consultados: nenhuma/);
  });
  test("canal com nome da lista do N2", () => {
    const b = analisarChamado({ ...pedido, assunto: "Pedidos da Magalu não integram", descricao: "Os pedidos da Magalu não integram, pedido 123456789." });
    expect(camposN2DaAnalise(pedido, b, [], REFERENCIAS_VAZIAS).canal).toBe("Magazine Luiza");
  });
});
