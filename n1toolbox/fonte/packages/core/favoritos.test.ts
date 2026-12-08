import { expect, test } from "bun:test";
import { alternarFavorito, MAX_FAVORITOS, normalizarFavoritos } from "./favoritos";

const validos = ["a", "b", "c", "d", "e", "f", "g", "h"];

test("alternar fixa e desafixa", () => {
  expect(alternarFavorito([], "a")).toEqual(["a"]);
  expect(alternarFavorito(["a", "b"], "a")).toEqual(["b"]);
});

test("passando do limite sai o fixado há mais tempo", () => {
  let l: string[] = [];
  for (const id of validos.slice(0, MAX_FAVORITOS + 1)) l = alternarFavorito(l, id);
  expect(l.length).toBe(MAX_FAVORITOS);
  expect(l[0]).toBe("b");
});

test("normalizar descarta lixo, desconhecidos e repetidos", () => {
  expect(normalizarFavoritos(null, validos)).toEqual([]);
  expect(normalizarFavoritos(["a", "x", 3, "a", "b"], validos)).toEqual(["a", "b"]);
});
