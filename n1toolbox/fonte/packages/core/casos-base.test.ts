import { describe, expect, test } from "bun:test";
import { juntarCasos } from "./casos-base";

describe("juntarCasos", () => {
  const caso = (numero: string, assunto: string, descricao = "", solucao: string[] = []) =>
    ({ id: "", numero, assunto, descricao, status: "", unidade: "", conta: "", abertura: "", fechamento: "", responsavel: "", solucao });
  test("novos entram, antigos de mesmo número são trocados e os outros ficam", () => {
    const j = juntarCasos([caso("1", "a"), caso("2", "b")], [caso("3", "c"), caso("2", "b2")]);
    expect(j.casos.map((c) => c.numero)).toEqual(["3", "2", "1"]);
    expect(j.casos[1].assunto).toBe("b2");
    expect(j.novos).toBe(1);
    expect(j.atualizados).toBe(1);
  });
  test("texto cortado pela visualização não apaga o texto completo que já existia", () => {
    const j = juntarCasos([caso("1", "a", "descrição completa e longa", ["Solução: passo a passo completo"])], [caso("1", "a", "descrição", ["Solução: passo"])]);
    expect(j.casos[0].descricao).toBe("descrição completa e longa");
    expect(j.casos[0].solucao).toEqual(["Solução: passo a passo completo"]);
  });
});
