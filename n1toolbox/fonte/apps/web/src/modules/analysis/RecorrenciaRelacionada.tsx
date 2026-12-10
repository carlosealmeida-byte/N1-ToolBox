/**
 * Recorrência relacionada ao chamado em análise: problemas registrados que este chamado atende (com a prova)
 * e quantos chamados dos últimos 30 dias têm o mesmo sinal técnico. Liga a Análise às Recorrências sem
 * afirmar causa: mostra o vínculo e deixa a pessoa conferir.
 */
import { useMemo } from "react";
import { LuArrowRight, LuRepeat2 } from "react-icons/lu";
import { classificar, diaLocal, ultimosDias } from "../../../../../packages/core/recorrencias";
import { problemasDoCaso, ROTULO_CRITERIO, SITUACOES_PROBLEMA, sinaisDoCaso } from "../../../../../packages/core/problemas";
import { pedirProblema, useCasosPainel, useProblemas } from "../../data/problemas";
import type { RouteId } from "../../app/routes";

export function RecorrenciaRelacionada({ numero, assunto, descricao, go }: { numero: string; assunto: string; descricao: string; go: (r: RouteId) => void }) {
  const { casos, demo } = useCasosPainel();
  const problemas = useProblemas();
  const info = useMemo(() => {
    if (demo || (!assunto.trim() && !descricao.trim())) return null;
    const [eu] = classificar([{ numero, assunto, descricao, status: "", conta: "", abertura: diaLocal(new Date()), origem: "analise" }]);
    const ligados = problemasDoCaso(eu, problemas);
    const tecnicos = sinaisDoCaso(eu).filter((s) => s.tipo === "codigo" || s.tipo === "endpoint" || s.tipo === "mensagem");
    const desde = ultimosDias(diaLocal(new Date()), 30)[0];
    const recentes = casos.filter((c) => c.dia >= desde && c.numero !== numero);
    const mesmos = tecnicos.map((s) => ({ s, n: recentes.filter((c) => sinaisDoCaso(c).some((x) => x.tipo === s.tipo && x.valor === s.valor)).length }))
      .filter((x) => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 3);
    return { ligados, mesmos };
  }, [numero, assunto, descricao, problemas, casos, demo]);
  if (!info || (!info.ligados.length && !info.mesmos.length)) return null;
  return (
    <div className="an-rec" role="note" aria-label="Recorrência relacionada">
      <span className="an-rec-ic"><LuRepeat2 /></span>
      <div className="an-rec-txt">
        {info.ligados.map(({ problema, provas }) => (
          <p key={problema.id}>
            <b>Faz parte de um problema recorrente:</b> {problema.titulo} <span className="muted">({SITUACOES_PROBLEMA[problema.situacao].toLowerCase()})</span>
            {provas.length > 0 && <small className="pr-prova"> Prova: {provas.map((p) => p.trecho).join(" · ")}</small>}
            {problema.causaConfirmada && <small> Causa confirmada: {problema.causaConfirmada}</small>}
          </p>
        ))}
        {info.mesmos.map(({ s, n }) => (
          <p key={`${s.tipo}-${s.valor}`}><b>{n} {n === 1 ? "outro chamado" : "outros chamados"}</b> nos últimos 30 dias com o mesmo {ROTULO_CRITERIO[s.tipo].toLowerCase()} <span className="mono">{s.valor}</span>. Pode ser o mesmo problema; confira antes de afirmar.</p>
        ))}
      </div>
      {info.ligados[0]
        ? <button className="btn sm" onClick={() => pedirProblema(info.ligados[0].problema.id, go)}>Ver problema <LuArrowRight /></button>
        : <button className="btn sm ghost" onClick={() => go("diagnostics")}>Ver recorrências <LuArrowRight /></button>}
    </div>
  );
}
