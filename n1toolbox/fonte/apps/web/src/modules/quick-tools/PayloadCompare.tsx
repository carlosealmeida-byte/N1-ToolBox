/**
 * Comparador de payloads: cola dois JSON (ex.: pedido no marketplace × pedido na Plugg.to, payload enviado ×
 * recebido) e vê a diferença campo a campo. Tudo roda no navegador; nada é enviado nem salvo.
 * A comparação só descreve diferenças: não diz qual lado está certo nem a causa.
 */
import { useMemo, useState } from "react";
import { LuArrowLeftRight, LuCopy, LuRotateCcw } from "react-icons/lu";
import { PageHeader, useCopy } from "../../components/ui";
import { useSetting } from "../../data/storage";
import { compararJson, lerJson, mostrarValor, type Diferenca, type TipoDiferenca } from "../../../../../packages/core/comparar-payload";

const NOME: Record<TipoDiferenca, string> = { alterado: "Alterado", adicionado: "Só em B", removido: "Só em A", tipo: "Tipo diferente" };
const TOM: Record<TipoDiferenca, string> = { alterado: "amber", adicionado: "blue", removido: "red", tipo: "red" };

function Lado({ id, rotulo, valor, setValor, erro }: { id: string; rotulo: string; valor: string; setValor: (v: string) => void; erro?: string }) {
  return (
    <div className="stack" style={{ gap: 6, minWidth: 0 }}>
      <label className="label" htmlFor={id}>{rotulo}</label>
      <textarea id={id} className="textarea mono cmp-txt" spellCheck={false} placeholder={'{\n  "id": "…"\n}'} value={valor} onChange={(e) => setValor(e.target.value)} aria-invalid={!!erro} />
      {erro && <p className="small" style={{ color: "var(--danger)", margin: 0 }} role="alert">{erro}</p>}
    </div>
  );
}

export function PayloadCompare({ onBack, embutido }: { onBack?: () => void; embutido?: boolean }) {
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [ignorar, setIgnorar] = useSetting("compare.ignorar", "updated_at, last_updated, date_last_updated");
  const [filtro, setFiltro] = useState<TipoDiferenca | "todas">("todas");
  const copy = useCopy();

  const la = useMemo(() => (a.trim() ? lerJson(a) : null), [a]);
  const lb = useMemo(() => (b.trim() ? lerJson(b) : null), [b]);
  const erro = (l: ReturnType<typeof lerJson> | null) => (l && !l.ok ? `${l.erro}${l.linha ? ` Linha ${l.linha}, coluna ${l.coluna}.` : ""}` : undefined);
  const resultado = useMemo(() => (la?.ok && lb?.ok ? compararJson(la.valor, lb.valor, { ignorar: ignorar.split(/[,\n]/) }) : null), [la, lb, ignorar]);
  const visiveis = resultado ? resultado.diferencas.filter((d) => filtro === "todas" || d.tipo === filtro) : [];
  const conta = (t: TipoDiferenca) => resultado?.diferencas.filter((d) => d.tipo === t).length ?? 0;

  const comoTexto = (l: Diferenca[]) => l.map((d) => `${NOME[d.tipo]}\t${d.caminho}\t${mostrarValor(d.antes)}\t${mostrarValor(d.depois)}`).join("\n");

  return (
    <>
      {!embutido && <PageHeader title="Comparador de payloads" onBack={onBack}
        subtitle="Cole dois JSON e veja o que muda campo a campo. Roda só no navegador: nada é enviado nem salvo." />}
      <div className="cmp-lados">
        <Lado id="cmp-a" rotulo="A (ex.: pedido no marketplace)" valor={a} setValor={setA} erro={erro(la)} />
        <button className="icon-btn" title="Trocar A e B" onClick={() => { setA(b); setB(a); }} aria-label="Trocar A e B"><LuArrowLeftRight /></button>
        <Lado id="cmp-b" rotulo="B (ex.: pedido na Plugg.to)" valor={b} setValor={setB} erro={erro(lb)} />
      </div>
      <div className="row" style={{ margin: "10px 0 20px", gap: 10 }}>
        <label className="label" htmlFor="cmp-ign" style={{ margin: 0 }}>Ignorar campos</label>
        <input id="cmp-ign" className="input mono" style={{ maxWidth: 420, height: 30, fontSize: 12.5 }} value={ignorar} onChange={(e) => setIgnorar(e.target.value)} title="Nomes ou caminhos separados por vírgula" />
        <div className="spacer" />
        <button className="btn ghost sm" disabled={!a && !b} onClick={() => { setA(""); setB(""); }}><LuRotateCcw /> Limpar</button>
      </div>

      <section className="db-sec" aria-labelledby="cmp-tit">
        <header className="db-sec-head">
          <h2 id="cmp-tit">Diferenças</h2>
          {resultado && (
            <div className="filtro" role="tablist" aria-label="Filtrar diferenças">
              {(["todas", "alterado", "removido", "adicionado", "tipo"] as const).map((f) => (
                <button key={f} role="tab" aria-selected={filtro === f} className={filtro === f ? "on" : ""} onClick={() => setFiltro(f)}>
                  {f === "todas" ? "Todas" : NOME[f]}<span>{f === "todas" ? resultado.diferencas.length : conta(f)}</span>
                </button>
              ))}
            </div>
          )}
          <div className="spacer" />
          {resultado && resultado.diferencas.length > 0 && (
            <button className="btn sm" onClick={() => copy(comoTexto(visiveis), "Diferenças copiadas")}><LuCopy /> Copiar</button>
          )}
        </header>
        {!resultado ? (
          <p className="tabela-vazia">{!a.trim() || !b.trim() ? "Cole um JSON em A e outro em B." : "Corrija o JSON indicado acima para comparar."}</p>
        ) : resultado.diferencas.length === 0 ? (
          <p className="tabela-vazia">Nenhuma diferença em {resultado.total} {resultado.total === 1 ? "campo" : "campos"}{ignorar.trim() ? ", sem contar os ignorados" : ""}.</p>
        ) : (
          <>
            <p className="muted small" style={{ margin: 0 }}>{resultado.diferencas.length} {resultado.diferencas.length === 1 ? "diferença" : "diferenças"} e {resultado.iguais} {resultado.iguais === 1 ? "campo igual" : "campos iguais"}. Listas com id, sku ou code são comparadas por esse campo; as demais, pela posição.</p>
            <div className="tabela" role="table" aria-label="Diferenças">
              <div className="tabela-cab cmp-grade" role="row">
                <span role="columnheader">Campo</span><span role="columnheader">Diferença</span><span role="columnheader">A</span><span role="columnheader">B</span>
              </div>
              {visiveis.slice(0, 300).map((d) => (
                <div key={`${d.tipo}-${d.caminho}`} className="tabela-linha cmp-grade" role="row">
                  <span role="cell" className="mono cmp-caminho" title={d.caminho}>{d.caminho}</span>
                  <span role="cell"><span className={`estado ${TOM[d.tipo]}`}>{NOME[d.tipo]}</span></span>
                  <span role="cell" className="mono cmp-val" title={mostrarValor(d.antes)}>{mostrarValor(d.antes) || <span className="muted">—</span>}</span>
                  <span role="cell" className="mono cmp-val" title={mostrarValor(d.depois)}>{mostrarValor(d.depois) || <span className="muted">—</span>}</span>
                </div>
              ))}
            </div>
            {visiveis.length > 300 && <p className="muted small">Mostrando 300 de {visiveis.length}. Use o filtro ou ignore campos para reduzir.</p>}
          </>
        )}
      </section>
    </>
  );
}
