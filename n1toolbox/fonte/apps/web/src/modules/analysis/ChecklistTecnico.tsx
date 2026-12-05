import { LuCircle, LuCircleCheck, LuCircleMinus, LuCircleSlash, LuRotateCcw } from "react-icons/lu";
import { ESTADOS_ITEM, progressoChecklist, type EstadoItem, type ItemChecklist } from "../../../../../packages/core/analise-chamado";

const ICONE: Record<EstadoItem, typeof LuCircle> = { pendente: LuCircle, feito: LuCircleCheck, nao_aplicavel: LuCircleMinus, nao_possivel: LuCircleSlash };
const COR: Record<EstadoItem, string> = { pendente: "muted", feito: "ok", nao_aplicavel: "muted", nao_possivel: "warn" };
const ORDEM: EstadoItem[] = ["pendente", "feito", "nao_possivel", "nao_aplicavel"];

/**
 * Checklist da investigação. Nada vem marcado: o analista marca o que fez, ou diz que não se aplica / não
 * foi possível (com observação). Tudo é salvo na sessão do chamado e entra no resultado e no texto do N2.
 */
export function ChecklistTecnico({ itens, onChange, onReiniciar }: { itens: ItemChecklist[]; onChange: (id: string, p: Partial<ItemChecklist>) => void; onReiniciar: () => void }) {
  const p = progressoChecklist(itens);
  return (
    <div className="bloco">
      <div className="bloco-head">
        Checklist técnico <span className="badge">{p.resolvidos}/{p.total}</span>
        <span className="progresso" style={{ width: 120 }}><i style={{ width: `${(p.resolvidos / p.total) * 100}%` }} /></span>
        <div className="spacer" />
        <button className="btn ghost sm" onClick={onReiniciar} title="Volta todos os itens para pendente e apaga as observações"><LuRotateCcw /> Reiniciar</button>
      </div>
      <p className="muted small" style={{ padding: "10px 14px 0" }}>Marque só o que foi feito. Se algo não pôde ser feito (ex.: não foi possível reproduzir), use “Não foi possível” e explique na observação.</p>
      {itens.map((i) => {
        const Icone = ICONE[i.estado];
        return (
          <div key={i.id} className="ck-item">
            <div>
              <h4><Icone className={COR[i.estado]} /> {i.titulo}</h4>
              <p>{i.ajuda}{i.sugestaoNaoAplicavel && i.estado === "pendente" && <span className="warn"> Pelo tipo do chamado, talvez não se aplique.</span>}</p>
            </div>
            <div className="ck-estados" role="radiogroup" aria-label={i.titulo}>
              {ORDEM.map((e) => (
                <button key={e} role="radio" aria-checked={i.estado === e} className={`${e} ${i.estado === e ? "on" : ""}`} onClick={() => onChange(i.id, { estado: e })}>{ESTADOS_ITEM[e]}</button>
              ))}
            </div>
            <input className="input" value={i.nota} placeholder={i.estado === "nao_possivel" ? "Por que não foi possível? (obrigatório para o resultado ficar claro)" : "Observação (o que foi visto, link, resultado)"}
              onChange={(ev) => onChange(i.id, { nota: ev.target.value })} style={i.estado === "nao_possivel" && !i.nota.trim() ? { borderColor: "var(--warn)" } : undefined} />
          </div>
        );
      })}
    </div>
  );
}
