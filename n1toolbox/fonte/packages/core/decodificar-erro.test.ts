import { describe, expect, test } from "bun:test";
import { decodificarErro, termosDeBusca } from "./decodificar-erro";

// Erros FICTÍCIOS, só para testar as regras.
describe("decodificador de erros", () => {
  test("JSON de validação: mensagem, código da API, campo e status vêm do próprio texto", () => {
    const d = decodificarErro(JSON.stringify({ message: "Validation error", error: "validation_error", status: 400,
      cause: [{ code: "item.price.invalid", message: "price must be greater than 0", field: "price" }] }));
    expect(d.json).toBe(true);
    expect(d.http.map((h) => h.codigo)).toEqual([400]);
    expect(d.mensagens).toEqual(["Validation error", "validation_error", "price must be greater than 0"]);
    expect(d.codigosApi).toEqual(["item.price.invalid"]);
    expect(d.campos).toEqual(["price"]);
    expect(d.http[0].verificar.length).toBeGreaterThan(0);
  });

  test("linha de log com status no texto e JSON no meio", () => {
    const d = decodificarErro('2026-12-07 10:00:01 ERROR mercadolivre POST /orders -> HTTP 401 {"message":"invalid access token"}');
    expect(d.json).toBe(false);
    expect(d.http.map((h) => h.codigo)).toEqual([401]);
    expect(d.mensagens).toContain("invalid access token");
    expect(d.http[0].significado).toMatch(/credencial/);
  });

  test("texto sem código conhecido não inventa status", () => {
    const d = decodificarErro("Pedido não integrou, aparece só uma tela branca");
    expect(d.http).toEqual([]);
    expect(d.codigosApi).toEqual([]);
  });

  test("forma '404 Not Found' e termos de busca", () => {
    const d = decodificarErro("GET /api/orders/123 404 Not Found");
    expect(d.http.map((h) => h.codigo)).toEqual([404]);
    expect(termosDeBusca(d)).toContain("404");
  });
});
