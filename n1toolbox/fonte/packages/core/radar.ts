/**
 * Radar de problemas (Bancada, dez/2026): transforma os números do painel de recorrências em sinais.
 * Lógica pura (testada em radar.test.ts). Sem IA e sem inferência de causa: cada sinal mostra a conta que o gerou,
 * e com pouco dado o radar diz que não há base suficiente em vez de apontar tendência.
 */
import type { Painel } from "./recorrencias";

export type TipoSinal = "pico" | "alta_semana" | "canal" | "conta";
export interface Sinal { tipo: TipoSinal; titulo: string; detalhe: string; tom: "red" | "amber" }
export interface Radar {
  suficiente: boolean;
  /** por que não há base suficiente (vazio quando há) */
  motivo: string;
  base: { casos: number; diasComCasos: number; dias: number };
  sinais: Sinal[];
}

/** Mínimos para apontar tendência: casos na janela e dias com pelo menos um caso. */
export const MINIMO = { casos: 20, dias: 7 };

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toLocaleString("pt-BR", { maximumFractionDigits: 1 }));

export function radarDoPainel(p: Painel): Radar {
  const casos = p.porDia.reduce((s, n) => s + n, 0);
  const diasComCasos = p.porDia.filter((n) => n > 0).length;
  const base = { casos, diasComCasos, dias: p.janela.length };
  const falta: string[] = [];
  if (casos < MINIMO.casos) falta.push(`${casos} ${casos === 1 ? "caso" : "casos"} nos últimos ${p.janela.length} dias (mínimo ${MINIMO.casos})`);
  if (diasComCasos < MINIMO.dias) falta.push(`casos em ${diasComCasos} ${diasComCasos === 1 ? "dia" : "dias"} (mínimo ${MINIMO.dias})`);
  if (falta.length) return { suficiente: false, motivo: `Dados insuficientes para apontar tendência: ${falta.join(" e ")}.`, base, sinais: [] };

  const sinais: Sinal[] = [];
  for (const t of p.temas.filter((x) => x.pico))
    sinais.push({ tipo: "pico", tom: "red", titulo: `${t.nome}: ${t.hoje} casos hoje`, detalhe: `Média de ${fmt(t.mediaDia)} por dia nos ${p.janela.length - 1} dias anteriores.` });

  if (p.semanaAnterior > 0 && p.semana >= 10 && p.semana >= 1.5 * p.semanaAnterior)
    sinais.push({ tipo: "alta_semana", tom: "amber", titulo: `Semana com ${p.semana} casos`, detalhe: `Na semana anterior foram ${p.semanaAnterior} (${Math.round((p.semana / p.semanaAnterior - 1) * 100)}% a mais).` });

  const canal = p.canaisSemana[0];
  if (canal && canal.n >= 5 && canal.n / Math.max(1, p.semana) >= 0.5)
    sinais.push({ tipo: "canal", tom: "amber", titulo: `${canal.nome} em ${canal.n} de ${p.semana} casos da semana`, detalhe: `${Math.round((canal.n / p.semana) * 100)}% dos casos dos últimos 7 dias citam este canal.` });

  for (const c of p.contasSemana.filter((x) => x.n >= 3).slice(0, 3))
    sinais.push({ tipo: "conta", tom: "amber", titulo: `${c.nome} abriu ${c.n} casos na semana`, detalhe: "Mesma conta em vários chamados dos últimos 7 dias." });

  return { suficiente: true, motivo: "", base, sinais };
}
