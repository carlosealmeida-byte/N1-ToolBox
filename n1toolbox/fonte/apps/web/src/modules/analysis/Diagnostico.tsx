import { LuCircleAlert, LuCircleHelp, LuClipboardList, LuCopy, LuFileSearch, LuFlaskConical, LuListChecks, LuListTodo, LuScanSearch, LuTriangleAlert } from "react-icons/lu";
import type { Analise, Trecho } from "../../../../../packages/core/analise-chamado";
import { useCopy } from "../../components/ui";

const CONF: Record<Analise["tipo"]["confianca"], { texto: string; tom: string }> = {
  alta: { texto: "confiança alta", tom: "green" }, media: { texto: "confiança média", tom: "amber" }, baixa: { texto: "confiança baixa", tom: "" },
};

function Lista({ itens, vazio }: { itens: Trecho[]; vazio: string }) {
  if (!itens.length) return <p className="muted">{vazio}</p>;
  return <ul>{itens.map((t, i) => <li key={i}>{t.texto}<span className="origem">{t.origem}</span></li>)}</ul>;
}

/** Diagnóstico por regras: o que o chamado diz (fatos), o que já foi feito, o que falta e o que verificar. */
export function Diagnostico({ a, onChecklist }: { a: Analise; onChecklist: () => void }) {
  const copy = useCopy();
  if (!a.suficiente) {
    return (
      <div className="bloco"><div className="vazio"><LuScanSearch /><strong>Sem texto suficiente para analisar</strong>
        Receba o chamado pela extensão, consulte pelo número ou preencha o assunto e a descrição ao lado.
        {a.ausentes.length > 0 && <span className="small">Falta: {a.ausentes.filter((x) => x.critico).map((x) => x.campo.toLowerCase()).join("; ")}.</span>}
      </div></div>
    );
  }
  const ids = a.identificadores;
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="bloco">
        <div className="bloco-head"><LuFileSearch /> Resumo técnico<div className="spacer" />
          <span className="badge">Gerado por regras, sem IA</span>
          <button className="btn ghost sm" onClick={() => copy(a.resumo, "Resumo copiado")}><LuCopy /> Copiar</button></div>
        <div className="bloco-body stack" style={{ gap: 10 }}>
          <p className="resumo-tec">{a.resumo}</p>
          <div className="row small">
            <span className="muted">Tipo:</span><strong style={{ fontWeight: 600 }}>{a.tipo.nome}</strong>
            <span className={`badge ${CONF[a.tipo.confianca].tom}`} title={a.tipo.sinais.length ? `Sinais no texto: ${a.tipo.sinais.join(", ")}` : "Nenhum termo típico encontrado"}>{CONF[a.tipo.confianca].texto}</span>
            <span className="muted" style={{ marginLeft: 8 }}>Canal:</span>{a.canais.length ? a.canais.map((c) => <span key={c} className="badge blue">{c}</span>) : <span className="muted">não identificado</span>}
          </div>
          {(ids.pedidos.length + ids.skus.length + ids.codigosHttp.length + ids.mensagensErro.length) > 0 && (
            <div className="row small">
              {ids.pedidos.length > 0 && <span><span className="muted">Pedidos:</span> <span className="mono">{ids.pedidos.slice(0, 6).join(", ")}</span></span>}
              {ids.skus.length > 0 && <span><span className="muted">SKUs:</span> <span className="mono">{ids.skus.slice(0, 6).join(", ")}</span></span>}
              {ids.codigosHttp.length > 0 && <span><span className="muted">HTTP:</span> {ids.codigosHttp.map((c) => <span key={c} className={`badge ${c.startsWith("5") ? "red" : "amber"}`}>{c}</span>)}</span>}
              {ids.mensagensErro[0] && <span><span className="muted">Erro:</span> “{ids.mensagensErro[0]}”</span>}
            </div>
          )}
        </div>
      </div>

      <div className="an-duas">
        <div className="bloco">
          <div className="bloco-head"><LuListChecks /> Fatos observados <span className="badge">{a.fatos.length}</span></div>
          <div className="bloco-body"><p className="muted small" style={{ marginBottom: 6 }}>O que está escrito no chamado, com a origem.</p>
            <Lista itens={a.fatos} vazio="Nenhum fato objetivo (erro, número, comportamento) encontrado no texto." /></div>
        </div>
        <div className="bloco">
          <div className="bloco-head"><LuClipboardList /> Procedimentos já realizados <span className="badge">{a.procedimentos.length}</span></div>
          <div className="bloco-body"><p className="muted small" style={{ marginBottom: 6 }}>Relatados pelo cliente ou no histórico. Evite repetir.</p>
            <Lista itens={a.procedimentos} vazio="Nenhum procedimento relatado no chamado." /></div>
        </div>
      </div>

      <div className="bloco">
        <div className="bloco-head"><LuFlaskConical /> Hipóteses a verificar <span className="badge amber">Não confirmadas</span></div>
        <div className="bloco-body">
          {a.hipoteses.length === 0 ? <p className="muted">Nenhuma hipótese para este tipo de ocorrência.</p> : a.hipoteses.map((h, i) => (
            <div key={i} className="hip"><strong style={{ fontWeight: 500 }}>{h.texto}</strong>
              <p><b style={{ fontWeight: 500 }}>Por quê:</b> {h.motivo} <b style={{ fontWeight: 500 }}>Como verificar:</b> {h.verificar}</p></div>
          ))}
        </div>
      </div>

      <div className="an-duas">
        <div className="bloco">
          <div className="bloco-head"><LuCircleAlert /> Informações ausentes <span className="badge">{a.ausentes.length}</span></div>
          <div className="bloco-body">
            {a.ausentes.length === 0 ? <p className="muted">Nada essencial faltando.</p> : <ul>{a.ausentes.map((x) => (
              <li key={x.campo}><strong style={{ fontWeight: 500 }}>{x.campo}</strong> {x.critico && <span className="badge red" style={{ marginLeft: 4 }}>essencial</span>}<div className="muted small">{x.motivo}</div></li>
            ))}</ul>}
          </div>
        </div>
        <div className="bloco">
          <div className="bloco-head"><LuTriangleAlert /> Inconsistências <span className="badge">{a.inconsistencias.length}</span></div>
          <div className="bloco-body">
            {a.inconsistencias.length === 0 ? <p className="muted">Nenhuma inconsistência encontrada pelas regras.</p> : <ul>{a.inconsistencias.map((x, i) => (
              <li key={i}><strong style={{ fontWeight: 500 }}>{x.texto}</strong><div className="muted small">{x.detalhe}</div></li>
            ))}</ul>}
          </div>
        </div>
      </div>

      {a.perguntas.length > 0 && (
        <div className="bloco">
          <div className="bloco-head"><LuCircleHelp /> Perguntas do cliente</div>
          <div className="bloco-body"><Lista itens={a.perguntas} vazio="" /></div>
        </div>
      )}

      <div className="bloco">
        <div className="bloco-head"><LuListTodo /> Próximos passos sugeridos<div className="spacer" />
          <button className="btn sm" onClick={onChecklist}>Ir para o checklist</button></div>
        <div className="bloco-body"><ol style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6 }}>{a.proximosPassos.map((p, i) => <li key={i}>{p}</li>)}</ol></div>
      </div>
    </div>
  );
}
