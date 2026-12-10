import { describe, expect, test } from "bun:test";
import { HUB, MENU_SIMPLIFICADO, MODO_PADRAO, modoValido, noMenu, telasSemAcesso } from "./experiencia";
import { ALL_ROUTES } from "../../apps/web/src/app/routes";

describe("experiência (Simplificado e Avançado)", () => {
  test("instalação nova começa no simplificado; valor salvo inválido volta ao padrão", () => {
    expect(MODO_PADRAO).toBe("simplificado");
    expect(modoValido(undefined)).toBe("simplificado");
    expect(modoValido("qualquer")).toBe("simplificado");
    expect(modoValido("avancado")).toBe("avancado");
  });

  test("nenhuma tela fica sem acesso em nenhum dos modos", () => {
    expect(telasSemAcesso("simplificado", ALL_ROUTES)).toEqual([]);
    expect(telasSemAcesso("avancado", ALL_ROUTES)).toEqual([]);
  });

  test("o menu simplificado e o hub só citam telas que existem", () => {
    const ids = new Set(ALL_ROUTES.map((r) => r.id as string));
    for (const id of [...MENU_SIMPLIFICADO, ...HUB.flatMap((h) => h.ids)]) expect(ids.has(id)).toBe(true);
  });

  test("o simplificado mostra bem menos itens no menu que o avançado", () => {
    const simples = ALL_ROUTES.filter((r) => noMenu("simplificado", r.id, r.grupo)).length;
    const avancado = ALL_ROUTES.filter((r) => noMenu("avancado", r.id, r.grupo)).length;
    expect(simples).toBeLessThanOrEqual(8); // Recorrências entrou no menu (dez/2026): é a segunda prioridade depois da Análise
    expect(avancado).toBeGreaterThan(simples + 5);
  });
});
