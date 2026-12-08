/**
 * Base de Conhecimento guardada pelo motor (%LOCALAPPDATA%\N1Toolbox\kb.json) em vez do localStorage
 * (~5 MB). Uma loja só, compartilhada pelas telas (Base de Conhecimento e Análise), com a mesma
 * interface do useCollection: { items, upsert, remove, reset }.
 *
 * Na primeira abertura, migra o que estava no localStorage e só apaga a cópia local depois que o motor
 * confirma que gravou tudo. Sem motor, continua no localStorage e envia quando o motor voltar.
 */
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { BASE_MOTOR } from "./synchub";
import { decidirCarga } from "../../../../packages/core/kb-armazenamento";
import type { KbArticle } from "../../../../packages/core/knowledge";

const CHAVE_LOCAL = "n1toolbox:kb.articles";
const CHAVE_PENDENTE = "n1toolbox:kb.pendente";

export interface EstadoBase { artigos: KbArticle[]; onde: "carregando" | "motor" | "local"; aviso: string }

let estado: EstadoBase = { artigos: [], onde: "carregando", aviso: "" };
const ouvintes = new Set<() => void>();
const mudar = (novo: Partial<EstadoBase>) => { estado = { ...estado, ...novo }; ouvintes.forEach((f) => f()); };

function lerLocal(): KbArticle[] | null {
  try { const v = window.localStorage.getItem(CHAVE_LOCAL); return v ? (JSON.parse(v) as KbArticle[]) : null; } catch { return null; }
}
function gravarLocal(artigos: KbArticle[]): boolean {
  try { window.localStorage.setItem(CHAVE_LOCAL, JSON.stringify(artigos)); window.localStorage.setItem(CHAVE_PENDENTE, "1"); return true; } catch { return false; }
}
function limparLocal() {
  try { window.localStorage.removeItem(CHAVE_LOCAL); window.localStorage.removeItem(CHAVE_PENDENTE); } catch { /* sem acesso */ }
}
const pendente = () => { try { return window.localStorage.getItem(CHAVE_PENDENTE) === "1"; } catch { return false; } };

async function motor<T>(init?: RequestInit, timeoutMs = 15_000): Promise<T> {
  const ctrl = new AbortController();
  const t = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(`${BASE_MOTOR}/api/kb/artigos`, { cache: "no-store", ...init, signal: ctrl.signal });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(d?.erro ?? `O motor respondeu ${r.status}.`), { status: r.status });
    return d as T;
  } finally { window.clearTimeout(t); }
}
const enviar = (acao: "migrar" | "substituir", artigos: KbArticle[]) =>
  motor<{ gravados: number }>({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao, artigos }) }, 60_000);

let iniciou = false;
/** Mudanças feitas antes de a base terminar de carregar: aplicadas depois, nunca sobre uma lista parcial. */
const fila: ((a: KbArticle[]) => KbArticle[])[] = [];

async function carregar() {
  await carregarBase();
  if (fila.length) { const f = fila.splice(0); salvar((a) => f.reduce((acc, g) => g(acc), a)); }
}

async function carregarBase() {
  let doMotor: { existe: boolean; artigos: KbArticle[] } | null = null;
  try { doMotor = await motor(); } catch { doMotor = null; }
  const local = lerLocal();
  const c = decidirCarga(doMotor, !!local?.length, pendente());
  if (c.acao === "usar-local") return mudar({ artigos: local ?? [], onde: "local", aviso: c.motivo });
  if (c.acao === "usar-motor") return mudar({ artigos: Array.isArray(doMotor!.artigos) ? doMotor!.artigos : [], onde: "motor", aviso: "" });
  try {
    const r = await enviar(c.acao === "migrar" ? "migrar" : "substituir", local!);
    if (r.gravados !== local!.length) throw new Error("O motor não confirmou todos os artigos.");
    limparLocal(); // só depois de o motor confirmar
    mudar({ artigos: local!, onde: "motor", aviso: "" });
  } catch (e) {
    // migração recusada (o motor já tem base): fica com a do motor e mantém a cópia local intacta
    if ((e as { status?: number }).status === 409 && doMotor) return mudar({ artigos: Array.isArray(doMotor.artigos) ? doMotor.artigos : [], onde: "motor", aviso: "" });
    mudar({ artigos: local!, onde: "local", aviso: `Não foi possível passar a base para o motor: ${(e as Error).message} Ela continua nesta janela.` });
  }
}

let timer = 0;
function salvar(mudanca: (a: KbArticle[]) => KbArticle[]) {
  if (estado.onde === "carregando") { fila.push(mudanca); return; }
  const artigos = mudanca(estado.artigos);
  mudar({ artigos });
  if (estado.onde === "local") { if (!gravarLocal(artigos)) mudar({ aviso: "Sem espaço para salvar na janela. Feche e abra o app para usar o motor." }); return; }
  window.clearTimeout(timer);
  timer = window.setTimeout(() => {
    enviar("substituir", estado.artigos).then(() => { if (estado.aviso) mudar({ aviso: "" }); }).catch((e) => {
      gravarLocal(estado.artigos); // não perde a mudança: envia quando o motor voltar
      mudar({ onde: "local", aviso: `O motor não gravou a base (${(e as Error).message}). A mudança ficou nesta janela e vai para o motor na próxima abertura.` });
    });
  }, 400);
}

export function useBaseConhecimento() {
  const s = useSyncExternalStore((f) => { ouvintes.add(f); return () => ouvintes.delete(f); }, () => estado);
  useEffect(() => { if (!iniciou) { iniciou = true; void carregar(); } }, []);
  const upsert = useCallback((item: KbArticle) => salvar((atual) =>
    atual.some((p) => p.id === item.id) ? atual.map((p) => (p.id === item.id ? item : p)) : [item, ...atual]), []);
  const remove = useCallback((id: string) => salvar((atual) => atual.filter((p) => p.id !== id)), []);
  const reset = useCallback(() => salvar(() => []), []);
  return { items: s.artigos, upsert, remove, reset, onde: s.onde, aviso: s.aviso };
}

/** Para leituras fora de componentes (Diagnóstico guiado, Saúde): artigos atuais e onde estão. */
export const baseAtual = () => estado;
