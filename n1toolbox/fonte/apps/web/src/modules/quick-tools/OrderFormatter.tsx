import { useMemo, useState } from "react";
import { LuCopy, LuRotateCcw } from "react-icons/lu";
import { formatOrders } from "../../../../../packages/core/order-formatter";
import { PageHeader, useCopy } from "../../components/ui";
import { useSetting } from "../../data/storage";

export function OrderFormatter({ onBack }: { onBack?: () => void }) {
  const [input, setInput] = useState("");
  const [dedupe, setDedupe] = useSetting("orders.dedupe", true);
  const copy = useCopy();
  const result = useMemo(() => formatOrders(input, { removeDuplicates: dedupe }), [input, dedupe]);

  return (
    <>
      <PageHeader title="Formatador de pedidos" subtitle="Cole os pedidos separados por linha, espaço, vírgula ou ponto e vírgula." onBack={onBack} />
      <div className="grid-2">
        <div className="card stack">
          <div>
            <label className="label" htmlFor="orders-in">Pedidos</label>
            <textarea
              id="orders-in"
              autoFocus
              className="textarea mono"
              style={{ minHeight: 260 }}
              placeholder={"290312093\n34021040\nML00289524-F1"}
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
          </div>
          <div className="row">
            <label className="check">
              <input type="checkbox" checked={dedupe} onChange={(e) => setDedupe(e.target.checked)} /> Remover duplicados
            </label>
            <div className="spacer" />
            <button className="btn ghost sm" onClick={() => setInput("")} disabled={!input}><LuRotateCcw /> Limpar</button>
          </div>
        </div>

        <div className="card stack">
          <div>
            <span className="label">Resultado</span>
            <div className="output mono">{result.output || <span className="muted">O resultado aparece aqui.</span>}</div>
          </div>
          <div className="row">
            <span className="badge">{result.ids.length} {result.ids.length === 1 ? "pedido" : "pedidos"}</span>
            {result.duplicatesRemoved > 0 && <span className="badge amber">{result.duplicatesRemoved} duplicado(s) removido(s)</span>}
            <div className="spacer" />
            <button className="btn primary" disabled={!result.output} onClick={() => copy(result.output, `${result.ids.length} pedidos copiados`)}>
              <LuCopy /> Copiar
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
