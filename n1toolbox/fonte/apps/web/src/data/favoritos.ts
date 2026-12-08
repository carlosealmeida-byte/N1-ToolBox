/**
 * Telas fixadas (localStorage "n1toolbox:nav.favoritos", lista de ids de rota). Um store só, para o menu,
 * o hub e o Início mudarem juntos quando a pessoa fixa ou desafixa.
 */
import { useSyncExternalStore } from "react";
import { alternarFavorito, normalizarFavoritos } from "../../../../packages/core/favoritos";
import { ALL_ROUTES, type RouteId } from "../app/routes";

const CHAVE = "n1toolbox:nav.favoritos";
const ids = ALL_ROUTES.map((r) => r.id as string);
const ouvintes = new Set<() => void>();

function ler(): RouteId[] {
  try { return normalizarFavoritos(JSON.parse(window.localStorage.getItem(CHAVE) ?? "[]"), ids) as RouteId[]; } catch { return []; }
}
let atual = ler();

export function alternarFixado(id: RouteId) {
  atual = alternarFavorito(atual, id) as RouteId[];
  try { window.localStorage.setItem(CHAVE, JSON.stringify(atual)); } catch { /* vale só nesta janela */ }
  ouvintes.forEach((f) => f());
}

export function useFixados(): RouteId[] {
  return useSyncExternalStore((f) => { ouvintes.add(f); return () => ouvintes.delete(f); }, () => atual);
}
