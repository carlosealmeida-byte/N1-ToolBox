/**
 * Estado das conexões (motor, extensão, Jira, Salesforce, status da Plugg.to) vindo do motor (/api/saude),
 * compartilhado entre o rodapé do menu e o Dashboard: uma consulta só, repetida a cada minuto.
 * Motor fora do ar aparece como erro de verdade; nada é presumido como conectado.
 */
import { useEffect, useState } from "react";
import { BASE_MOTOR } from "./synchub";

export type EstadoConexao = "ok" | "atencao" | "erro" | "inativo";
export interface ItemSaude { chave: string; nome: string; estado: EstadoConexao; resumo: string; ultimaComunicacao: string | null; erroRecente: string; orientacao: string }
export interface Saude { carregando: boolean; motor: "verificando" | "ok" | "erro"; itens: ItemSaude[]; verificadoEm: string | null; erro: string }

let atual: Saude = { carregando: true, motor: "verificando", itens: [], verificadoEm: null, erro: "" };
const ouvintes = new Set<(s: Saude) => void>();
let emCurso: Promise<void> | null = null;
let ultimaConsulta = 0;

function publicar(s: Saude) { atual = s; ouvintes.forEach((f) => f(s)); }

export function verificarSaude(forcar = false): Promise<void> {
  if (emCurso) return emCurso;
  if (!forcar && Date.now() - ultimaConsulta < 20_000 && !atual.carregando) return Promise.resolve();
  publicar({ ...atual, carregando: true });
  emCurso = (async () => {
    try {
      const ctrl = new AbortController();
      const t = window.setTimeout(() => ctrl.abort(), 20_000);
      const r = await fetch(`${BASE_MOTOR}/api/saude${forcar ? "?forcar=1" : ""}`, { cache: "no-store", signal: ctrl.signal }).finally(() => window.clearTimeout(t));
      if (!r.ok) throw new Error(`O motor respondeu ${r.status}.`);
      const d = (await r.json()) as { verificadoEm: string; itens: ItemSaude[] };
      publicar({ carregando: false, motor: "ok", itens: d.itens, verificadoEm: d.verificadoEm, erro: "" });
    } catch (e) {
      const msg = (e as Error).name === "AbortError" ? "O motor não respondeu em 20 s." : "Motor local não encontrado. Abra o N1 Toolbox pelo atalho.";
      publicar({ carregando: false, motor: "erro", itens: [], verificadoEm: new Date().toISOString(), erro: msg });
    } finally {
      ultimaConsulta = Date.now();
      emCurso = null;
    }
  })();
  return emCurso;
}

export function useSaude(): Saude & { verificar: (forcar?: boolean) => Promise<void> } {
  const [s, setS] = useState(atual);
  useEffect(() => {
    ouvintes.add(setS);
    void verificarSaude();
    const t = window.setInterval(() => void verificarSaude(), 60_000);
    return () => { ouvintes.delete(setS); window.clearInterval(t); };
  }, []);
  return { ...s, verificar: verificarSaude };
}

export const item = (s: Saude, chave: string) => s.itens.find((i) => i.chave === chave);
