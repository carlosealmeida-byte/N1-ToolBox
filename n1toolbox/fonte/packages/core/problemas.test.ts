import { describe, expect, test } from "bun:test";
import { classificar, type CasoPainel } from "./recorrencias";
import {
  normalizarProblema,
  metricas, normalizarEndpoint, novoProblema, ocorrenciasDoProblema, problemasDoCaso, relatorioProblema, sinaisDoCaso, sugerirAgrupamentos,
} from "./problemas";

// Casos FICTÍCIOS, só para testar as regras.
let n = 0;
const caso = (dia: string, assunto: string, descricao = "") =>
  ({ numero: String(1000 + ++n), id: "", assunto, descricao, status: "Novo", conta: "", abertura: dia, origem: "base" } as CasoPainel);

describe("sinais do caso", () => {
  test("código HTTP só com contexto de erro, constante de erro, endpoint normalizado e mensagem", () => {
    const [c] = classificar([caso("2026-12-01", "Pedido Shopee não integra", "Retorno: erro 401 ao chamar https://api.x.com/api/v2/orders/998877?x=1. Error: Invalid access token for shop 123. INVALID_TOKEN")]);
    const s = sinaisDoCaso(c);
    const val = s.map((x) => `${x.tipo}:${x.valor}`);
    expect(val).toContain("codigo:HTTP 401");
    expect(val).toContain("codigo:INVALID_TOKEN");
    expect(val).toContain("endpoint:/api/v2/orders/:id");
    expect(val).toContain("mensagem:invalid access token for shop #");
    expect(val).toContain("canal:Shopee");
    expect(s.find((x) => x.valor === "HTTP 401")!.trecho).toContain("erro 401");
  });
  test("número solto não vira código de erro", () => {
    const [c] = classificar([caso("2026-12-01", "Pedido 401 com SKU 500 errado")]);
    expect(sinaisDoCaso(c).some((x) => x.tipo === "codigo")).toBe(false);
  });
  test("normalizarEndpoint troca ids", () => {
    expect(normalizarEndpoint("/api/v1/products/MLB123456789/")).toBe("/api/v1/products/:id");
  });
});

describe("agrupamento transparente", () => {
  const casos = classificar([
    caso("2026-12-01", "Erro ao integrar", "status code 429 na /api/orders/1"),
    caso("2026-12-02", "Falha", "status code 429 na /api/orders/2"),
    caso("2026-12-03", "Pedido do Mercado Livre não integrou"),
    caso("2026-12-04", "Pedido do Mercado Livre não integrou ainda"),
    caso("2026-12-05", "Pedidos não integrados Mercado Livre"),
    caso("2026-12-05", "Estoque divergente", "palavras parecidas com integração"),
  ]);
  test("sugere por código/endpoint (2+) e por tema+canal (3+), com prova", () => {
    const s = sugerirAgrupamentos(casos);
    const chaves = s.map((x) => x.chave);
    expect(chaves).toContain("codigo:HTTP 429");
    expect(chaves).toContain("endpoint:/api/orders/:id");
    expect(chaves).toContain("tema:pedido-nao-integrado+canal:Mercado Livre");
    expect(s[0].ocorrencias.every((o) => o.provas.length > 0)).toBe(true);
  });
  test("grupo já registrado não é sugerido de novo", () => {
    const s = sugerirAgrupamentos(casos, [{ criterios: [{ tipo: "codigo", valor: "HTTP 429" }] }]);
    expect(s.map((x) => x.chave)).not.toContain("codigo:HTTP 429");
  });
  test("problema: critérios E, exclusão e vínculo manual", () => {
    const p = novoProblema({ titulo: "Rate limit", criterios: [{ tipo: "codigo", valor: "HTTP 429" }] }, "p1");
    expect(ocorrenciasDoProblema(p, casos)).toHaveLength(2);
    const excl = { ...p, excluidos: [casos[0].numero], incluidos: [casos[5].numero] };
    const oc = ocorrenciasDoProblema(excl, casos);
    expect(oc.map((o) => o.caso.numero)).toEqual([casos[5].numero, casos[1].numero]);
    expect(oc[0].manual).toBe(true);
    expect(problemasDoCaso(casos[1], [p])).toHaveLength(1);
    expect(problemasDoCaso(casos[3], [p])).toHaveLength(0);
  });
});

describe("métricas", () => {
  test("tendência, intervalo e volta depois de resolvido", () => {
    const hoje = "2026-12-10";
    const dias = ["2026-11-28", "2026-12-05", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-10"];
    const m = metricas(dias, hoje, "2026-12-07T12:00:00Z");
    expect(m.total).toBe(6);
    expect(m.ultimos7).toBe(5);
    expect(m.anteriores7).toBe(1);
    expect(m.tendencia).toBe("subindo");
    expect(m.voltou).toBe(4);
    expect(m.diasDesdeUltima).toBe(0);
    expect(m.intervaloMedio).toBeCloseTo(12 / 4);
    expect(metricas([], hoje).tendencia).toBe("sem-casos");
  });
  test("relatório separa fatos, hipóteses e causa não confirmada", () => {
    const p = { ...novoProblema({ titulo: "X", criterios: [] }, "p"), notas: [{ id: "1", em: "2026-12-01T00:00:00Z", tipo: "hipotese" as const, texto: "token expira" }] };
    const r = relatorioProblema(p, [], metricas(["2026-12-01"], "2026-12-10"));
    expect(r).toContain("## Hipóteses (não confirmadas)\n- token expira");
    expect(r).toContain("Ainda não confirmada");
  });
});

describe("normalizarProblema (dado gravado antigo ou corrompido)", () => {
  test("completa campos ausentes e descarta critérios/notas inválidos", () => {
    const p = normalizarProblema({ id: "a1", titulo: "HTTP 429", criterios: [{ tipo: "codigo", valor: "HTTP 429" }, { tipo: "x", valor: "y" }, null], notas: [{ tipo: "hipotese", texto: "limite" }, { tipo: "??", texto: "z" }], situacao: "inventada" });
    expect(p).not.toBeNull();
    expect(p!.criterios).toEqual([{ tipo: "codigo", valor: "HTTP 429" }]);
    expect(p!.notas.map((n) => n.tipo)).toEqual(["hipotese"]);
    expect(p!.incluidos).toEqual([]);
    expect(p!.excluidos).toEqual([]);
    expect(p!.investigacoes).toEqual([]);
    expect(p!.situacao).toBe("aberto");
    expect(p!.prioridade).toBe("media");
  });
  test("sem id ou título não entra", () => {
    expect(normalizarProblema({ titulo: "x" })).toBeNull();
    expect(normalizarProblema({ id: "x" })).toBeNull();
    expect(normalizarProblema("lixo")).toBeNull();
    expect(normalizarProblema(null)).toBeNull();
  });
});

describe("sinaisDoCaso com cache", () => {
  test("reaproveita o cálculo e refaz quando o texto muda", () => {
    const c = { numero: "1", assunto: "Erro", descricao: "status code 429 em /api/orders/1", dia: "2026-12-10", tema: "outros", temaNome: "", canal: "" };
    const a = sinaisDoCaso(c);
    expect(sinaisDoCaso(c)).toBe(a);
    c.descricao = "status code 500 em /api/orders/1";
    expect(sinaisDoCaso(c).some((s) => s.valor === "HTTP 500")).toBe(true);
  });
});
