import { describe, expect, test } from "bun:test";
import { radarDoPainel } from "./radar";
import { classificar, painelRecorrencias, ultimosDias, type CasoPainel } from "./recorrencias";

// Casos FICTÍCIOS, só para testar as regras.
const HOJE = "2026-12-07";
const caso = (dia: string, assunto: string, conta = "", descricao = ""): CasoPainel =>
  ({ numero: `${dia}-${assunto}-${Math.random()}`, id: "", assunto, descricao, status: "Novo", conta, abertura: `${dia}T10:00:00`, origem: "base" } as CasoPainel);

describe("radar de problemas", () => {
  test("pouco dado: diz que não há base e não mostra sinais", () => {
    const r = radarDoPainel(painelRecorrencias(classificar([caso(HOJE, "Pedido não integrou"), caso(HOJE, "Pedido não integrou")]), HOJE));
    expect(r.suficiente).toBe(false);
    expect(r.motivo).toMatch(/Dados insuficientes/);
    expect(r.sinais).toEqual([]);
  });

  test("com base suficiente: pico do tema, canal concentrado e conta repetida", () => {
    const dias = ultimosDias(HOJE, 30);
    const casos: CasoPainel[] = [];
    dias.slice(0, -1).forEach((d, i) => { if (i % 2 === 0) casos.push(caso(d, "Dúvida sobre plano")); });
    for (let i = 0; i < 6; i++) casos.push(caso(HOJE, "Pedido não integrou", "Loja Teste", "pedido do Mercado Livre não chegou"));
    const r = radarDoPainel(painelRecorrencias(classificar(casos), HOJE));
    expect(r.suficiente).toBe(true);
    const tipos = r.sinais.map((s) => s.tipo);
    expect(tipos).toContain("pico");
    expect(tipos).toContain("conta");
    expect(r.sinais.find((s) => s.tipo === "pico")?.detalhe).toMatch(/Média de/);
  });
});
