import { describe, expect, test } from "bun:test";
import { podeRepetir, registrarConsulta, resumoParametros, semSegredos, type ConsultaHistorico, type RegistroConsulta } from "./historico-consultas";

// Consultas FICTÍCIAS, só para testar as regras.
const pedido: ConsultaHistorico = { id: "ml.pedido", canal: "Mercado Livre", nome: "Pedido", metodo: "GET", alteraDados: false,
  campos: [{ chave: "pedido", segredo: false, obrigatorio: true }, { chave: "token", segredo: true, obrigatorio: true }] };
const estoque: ConsultaHistorico = { id: "ml.estoque", canal: "Mercado Livre", nome: "Atualizar estoque", metodo: "PUT", alteraDados: true, campos: [] };
const post: ConsultaHistorico = { id: "pl.busca", canal: "Plugg.to", nome: "Busca", metodo: "POST", alteraDados: false, campos: [] };

const reg = (consultaId: string, valores: Record<string, string>, em = "2026-12-07T10:00:00Z"): RegistroConsulta => ({
  id: em, em, consultaId, canal: "Mercado Livre", nome: "Pedido", metodo: "GET", alteraDados: false, valores, codigo: 200, ok: true, mensagem: "ok", segundos: 0.4,
});

describe("histórico de consultas", () => {
  test("segredo e campos vazios não entram no registro", () => {
    expect(semSegredos(pedido.campos, { pedido: " 2000123 ", token: "APP_USR-segredo", extra: "" })).toEqual({ pedido: "2000123" });
  });

  test("mesma consulta com os mesmos parâmetros substitui a anterior; limite respeitado", () => {
    let l = registrarConsulta([], reg("ml.pedido", { pedido: "1" }, "a"));
    l = registrarConsulta(l, reg("ml.pedido", { pedido: "2" }, "b"));
    l = registrarConsulta(l, reg("ml.pedido", { pedido: "1" }, "c"));
    expect(l.map((r) => r.id)).toEqual(["c", "b"]);
    expect(registrarConsulta(l, reg("x", {}, "d"), 2).length).toBe(2);
  });

  test("repetir: só leitura GET que ainda existe; pede de novo o segredo", () => {
    expect(podeRepetir(reg("ml.pedido", { pedido: "1" }), [pedido])).toEqual({ pode: true, faltaSegredo: ["token"] });
    expect(podeRepetir(reg("ml.estoque", {}), [estoque]).pode).toBe(false);
    expect(podeRepetir(reg("pl.busca", {}), [post]).pode).toBe(false);
    expect(podeRepetir(reg("sumiu", {}), [pedido]).pode).toBe(false);
  });

  test("resumo dos parâmetros", () => {
    expect(resumoParametros({ pedido: "123", conta: "loja" })).toBe("pedido=123 · conta=loja");
  });
});
