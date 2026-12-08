import { describe, expect, test } from "bun:test";
import { casosParaColetar, ehDoSeller, formatarDuracao, progressoConversas, resumirConversa, respostaFinal, type ConversaCaso } from "./conversa-casos";
import { buscarCasosBase, type CasoBase } from "./casos-base";

const caso = (numero: string, assunto: string, status = "", fechamento = ""): CasoBase =>
  ({ id: "", numero, assunto, descricao: "", status, unidade: "", conta: "", abertura: "", fechamento, responsavel: "", solucao: [] });

describe("resumirConversa", () => {
  const emails = [
    { autor: "Atendimento Plugg.to RC", de: "rc.pluggto@linx.com.br", data: "07/12/2026 09:28",
      corpo: "Olá, para desativar a integração com o Mercado Livre acesse Canais > Mercado Livre e clique em Desativar. Depois confirme.\n\n-------------- Mensagem original --------------\nDe: Robinson\nPrecisamos desativar" },
    { autor: "Robinson Martins", de: "robinson@loja.com", data: "06/12/2026 15:10", entrada: true,
      corpo: "Bom dia, precisamos desativar a integração com o Mercado Livre da nossa loja, como faço?" },
    { autor: "Atendimento Plugg.to RC", de: "rc.pluggto@linx.com.br", data: "06/12/2026 15:11",
      corpo: "Recebemos sua solicitação e em breve um analista vai responder. Não responda este e-mail." },
  ];
  test("pergunta do seller, resposta do time sem citação e sem resposta automática", () => {
    const c = resumirConversa(emails, { numero: "06846397" }, new Date("2026-12-08T00:00:00Z"));
    expect(c.pergunta).toContain("precisamos desativar a integração");
    expect(c.respostas).toHaveLength(1);
    expect(c.respostas[0].texto).toContain("clique em Desativar");
    expect(c.respostas[0].texto).not.toContain("Mensagem original");
    expect(respostaFinal(c)?.autor).toBe("Atendimento Plugg.to RC");
    expect(c.emails).toBe(3);
  });
  test("sem a caixa Entrada, decide pelo remetente", () => {
    const semMarca = emails.map(({ entrada: _e, ...x }) => x);
    const c = resumirConversa(semMarca, { numero: "1" });
    expect(c.pergunta).toContain("como faço");
    expect(c.respostas[0].texto).toContain("Desativar");
    expect(ehDoSeller({ autor: "Fulano", de: "fulano@linx.com.br", data: "", corpo: "" })).toBe(false);
    expect(ehDoSeller({ autor: "Ana Souza", data: "", corpo: "" }, "Ana Souza")).toBe(false);
  });
  test("caso sem e-mails fica marcado para não ser lido de novo", () => {
    expect(resumirConversa([], { numero: "2" }).semEmails).toBe(true);
  });
});

describe("base com a troca de e-mails", () => {
  const conv = (numero: string, resposta: string): ConversaCaso =>
    ({ id: "", numero, coletadoEm: "", emails: 2, pergunta: "", respostas: [{ autor: "Time", data: "", texto: resposta }] });
  test("a resposta enviada por e-mail conta na busca por casos parecidos", () => {
    const casos = [caso("1", "Dúvida"), caso("2", "Dúvida")];
    const r = buscarCasosBase(casos, "etiqueta reimpressão", "", 5, { "2": conv("2", "Para a reimpressão da etiqueta acesse Pedidos > Etiquetas.") });
    expect(r[0].caso.numero).toBe("2");
    expect(r[0].conversa?.respostas[0].texto).toContain("Etiquetas");
  });
  test("coleta: fechados e mais recentes primeiro, sem repetir os já lidos", () => {
    const casos = [caso("1", "a", "Aberto", "01/12/2026"), caso("2", "b", "Fechado", "01/11/2026"), caso("3", "c", "Fechado", "05/12/2026"), caso("4", "d", "Fechado")];
    const fila = casosParaColetar(casos, { "3": conv("3", "x") }, 10);
    expect(fila.map((c) => c.numero)).toEqual(["2", "4", "1"]);
    expect(progressoConversas(casos, { "3": conv("3", "x") })).toEqual({ total: 4, lidos: 1, comResposta: 1, faltam: 3 });
  });
  test("lido com o caso aberto: lê de novo quando o status muda; sem mudança, não lê", () => {
    const c = caso("5", "e", "Fechado");
    expect(casosParaColetar([c], { "5": { ...conv("5", "x"), statusColeta: "Em andamento" } })).toHaveLength(1);
    expect(casosParaColetar([c], { "5": { ...conv("5", "x"), statusColeta: "Fechado" } })).toHaveLength(0);
    expect(casosParaColetar([c], { "5": conv("5", "x") })).toHaveLength(0);
  });
  test("estimativa de tempo", () => {
    expect(formatarDuracao(30_000)).toBe("menos de 1 min");
    expect(formatarDuracao(12 * 60_000)).toBe("12 min");
    expect(formatarDuracao(80 * 60_000)).toBe("1 h 20 min");
  });
});
