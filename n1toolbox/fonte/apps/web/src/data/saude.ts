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

export interface Conexao {
  chave: "motor" | "extensao" | "salesforce" | "jira" | "status";
  nome: string; nomeCompleto: string;
  estado: EstadoConexao | "verificando";
  resumo: string; erroRecente: string; orientacao: string; ultimaComunicacao: string | null;
}

const NOMES: Record<Conexao["chave"], string> = { motor: "Motor local", extensao: "Extensão", salesforce: "Salesforce", jira: "Jira", status: "Plugg.to" };

/**
 * As cinco conexões que a operação usa, no mesmo formato (menu, Dashboard e Command Palette).
 * Sem o motor, nenhuma das outras pode ser verificada: aparecem como inativas, com o motivo.
 */
export function conexoesDe(s: Saude): Conexao[] {
  const motor: Conexao = {
    chave: "motor", nome: NOMES.motor, nomeCompleto: "Motor local (127.0.0.1)",
    estado: s.motor === "verificando" ? "verificando" : s.motor === "ok" ? "ok" : "erro",
    resumo: s.motor === "ok" ? "Respondendo em 127.0.0.1." : s.motor === "erro" ? s.erro : "Verificando…",
    erroRecente: "", orientacao: s.motor === "erro" ? "Feche e abra o N1 Toolbox pelo atalho." : "", ultimaComunicacao: s.motor === "ok" ? s.verificadoEm : null,
  };
  const outras = (["extensao", "salesforce", "jira", "status"] as const).map<Conexao>((k) => {
    const i = item(s, k);
    if (s.motor === "verificando" && !i) return { chave: k, nome: NOMES[k], nomeCompleto: NOMES[k], estado: "verificando", resumo: "Verificando…", erroRecente: "", orientacao: "", ultimaComunicacao: null };
    if (!i) return { chave: k, nome: NOMES[k], nomeCompleto: NOMES[k], estado: "inativo", resumo: "Não verificável: depende do motor local, que não respondeu.", erroRecente: "", orientacao: "", ultimaComunicacao: null };
    return { chave: k, nome: NOMES[k], nomeCompleto: i.nome, estado: i.estado, resumo: i.resumo, erroRecente: i.erroRecente, orientacao: i.orientacao, ultimaComunicacao: i.ultimaComunicacao };
  });
  return [motor, ...outras];
}

export const ROTULO_ESTADO: Record<Conexao["estado"], string> = { ok: "ok", atencao: "atenção", erro: "erro", inativo: "inativo", verificando: "verificando" };
