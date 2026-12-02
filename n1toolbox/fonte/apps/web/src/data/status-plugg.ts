/**
 * Status da Plugg.to pelo motor local (synchub/status_plugg.py). O motor consulta status.plugg.to,
 * guarda um cache curto e controla as retentativas; a tela só pergunta ao motor.
 */
import { useEffect, useRef, useState } from "react";
import { BASE_MOTOR } from "./synchub";
import { alertas, marcas, type EstadoConsulta } from "../../../../packages/core/status-plugg";

export const INTERVALO_TELA = 120_000; // a cada 2 min (o motor responde do cache dentro da validade)

async function motor<T>(caminho: string, timeoutMs = 45_000): Promise<T> {
  const ctrl = new AbortController();
  const t = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(BASE_MOTOR + caminho, { signal: ctrl.signal, cache: "no-store" });
    const d = await r.json();
    if (!r.ok) throw new Error(d?.erro ?? `Erro ${r.status} no motor`);
    return d as T;
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new Error("O motor do N1 Toolbox não respondeu a tempo.");
    if (e instanceof TypeError) throw new Error("Motor do N1 Toolbox não encontrado. Abra o N1 Toolbox pelo atalho.");
    throw e;
  } finally {
    window.clearTimeout(t);
  }
}

export const consultarStatus = (forcar = false) => motor<EstadoConsulta>(`/api/status-plugg${forcar ? "?forcar=1" : ""}`);

export interface IncidenteDetalhe {
  id: number; titulo: string; estado: string; tipo: string; inicio: string; fim: string; atualizadoEm: string; link: string;
  afetados: { tag: string; nome: string; impacto: string }[]; atualizacoes: { texto: string; estado: string; em: string }[];
}
export const detalheIncidente = (id: number) => motor<IncidenteDetalhe>(`/api/status-plugg/incidente?id=${id}`);

/* ---------- alertas (valem com o app aberto em qualquer tela) ---------- */

const CHAVE_AVISADOS = "n1toolbox:status.avisados";
export const EVENTO_ALERTA = "n1:status-alerta";

function lerAvisados(): Set<string> {
  try { return new Set(JSON.parse(window.localStorage.getItem(CHAVE_AVISADOS) || "[]") as string[]); } catch { return new Set(); }
}
function salvarAvisados(s: Set<string>) {
  try { window.localStorage.setItem(CHAVE_AVISADOS, JSON.stringify([...s].slice(-300))); } catch { /* sem espaço: ignora */ }
}

/**
 * Confere o status a cada 2 min e avisa mudanças (novo incidente, serviço mudou de estado, incidente resolvido).
 * Só compara leituras atuais: com a fonte fora do ar não gera alerta nenhum. Cada mudança avisa uma vez só.
 */
export function useAlertasStatus(ativo: boolean, avisar: (texto: string) => void) {
  const [pendentes, setPendentes] = useState(0);
  const antes = useRef<Record<string, string> | null>(null);
  useEffect(() => {
    if (!ativo) return;
    let vivo = true;
    const conferir = async () => {
      try {
        const c = await consultarStatus();
        if (!vivo || !c.atual || !c.dados) return;
        const avisados = lerAvisados();
        const novos = alertas(antes.current, c, avisados);
        antes.current = marcas(c.dados);
        if (!novos.length) return;
        novos.forEach((a) => avisados.add(a.chave));
        salvarAvisados(avisados);
        setPendentes((n) => n + novos.length);
        avisar(novos.length === 1 ? `Status da Plugg.to: ${novos[0].texto}` : `Status da Plugg.to: ${novos.length} mudanças`);
        window.dispatchEvent(new CustomEvent(EVENTO_ALERTA, { detail: novos }));
      } catch { /* motor fechado ou sem rede: tenta no próximo ciclo */ }
    };
    void conferir();
    const id = window.setInterval(conferir, INTERVALO_TELA);
    return () => { vivo = false; window.clearInterval(id); };
  }, [ativo, avisar]);
  return { pendentes, limpar: () => setPendentes(0) };
}
