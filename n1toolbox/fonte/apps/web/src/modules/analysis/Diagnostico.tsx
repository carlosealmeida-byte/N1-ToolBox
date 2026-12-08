import { LuCircleAlert, LuClipboardList, LuFlaskConical, LuListChecks, LuScanSearch, LuTriangleAlert } from "react-icons/lu";
import type { Analise, Trecho } from "../../../../../packages/core/analise-chamado";

function Lista({ itens, vazio }: { itens: Trecho[]; vazio: string }) {
  if (!itens.length) return <p className="muted">{vazio}</p>;
  return <ul>{itens.map((t, i) => <li key={i}>{t.texto}<span className="origem">{t.origem}</span></li>)}</ul>;
}

/** Estado de todas as etapas quando ainda não há texto para analisar. */
export function SemTexto({ a }: { a: Analise }) {
  return (
    <div className="bloco"><div className="vazio"><LuScanSearch /><strong>Sem texto suficiente para analisar</strong>
      Receba o chamado pela extensão, consulte pelo número ou preencha o assunto e a descrição ao lado.
      {a.ausentes.length > 0 && <span className="small">Falta: {a.ausentes.filter((x) => x.critico).map((x) => x.campo.toLowerCase()).join("; ")}.</span>}
    </div></div>
  );
}

/**
 * Etapa 2 — Diagnóstico por regras. Fato (escrito no chamado, com a origem) e hipótese (suposição a verificar)
 * ficam visualmente separados: fato com trilho verde e selo "do chamado"; hipótese com trilho tracejado âmbar e
 * selo "não confirmada". Nenhuma hipótese vira causa sem evidência.
 */
export function Diagnostico({ a, onAcoes }: { a: Analise; onAcoes: () => void }) {
  if (!a.suficiente) return <SemTexto a={a} />;
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="legenda-diag" role="note">
        <span className="leg fato"><i /> <b>Fato</b> está escrito no chamado, com a origem</span>
        <span className="leg hipotese"><i /> <b>Hipótese</b> é suposição a verificar; não informe ao cliente como causa</span>
      </div>

      <div className="an-duas">
        <div className="bloco bloco-fato">
          <div className="bloco-head"><LuListChecks /> Fatos observados <span className="badge green">{a.fatos.length} do chamado</span></div>
          <div className="bloco-body"><p className="muted small" style={{ marginBottom: 6 }}>O que está escrito no chamado, com a origem.</p>
            <Lista itens={a.fatos} vazio="Nenhum fato objetivo (erro, número, comportamento) encontrado no texto." /></div>
        </div>
        <div className="bloco bloco-fato">
          <div className="bloco-head"><LuClipboardList /> Procedimentos já realizados <span className="badge">{a.procedimentos.length}</span></div>
          <div className="bloco-body"><p className="muted small" style={{ marginBottom: 6 }}>Relatados pelo cliente ou no histórico. Evite repetir.</p>
            <Lista itens={a.procedimentos} vazio="Nenhum procedimento relatado no chamado." /></div>
        </div>
      </div>

      <div className="bloco bloco-hipotese">
        <div className="bloco-head"><LuFlaskConical /> Hipóteses e possíveis causas <span className="badge amber">{a.hipoteses.length} não confirmadas</span></div>
        <div className="bloco-body">
          {a.hipoteses.length === 0 ? <p className="muted">Nenhuma hipótese para este tipo de ocorrência.</p> : a.hipoteses.map((h, i) => (
            <div key={i} className="hip"><strong style={{ fontWeight: 500 }}>{h.texto}</strong>
              <p><b style={{ fontWeight: 500 }}>Por quê:</b> {h.motivo} <b style={{ fontWeight: 500 }}>Como verificar:</b> {h.verificar}</p></div>
          ))}
        </div>
      </div>

      <div className="an-duas">
        <div className="bloco">
          <div className="bloco-head"><LuCircleAlert /> Informações faltantes <span className="badge">{a.ausentes.length}</span></div>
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

      <div className="row"><div className="spacer" /><button className="btn sm" onClick={onAcoes}>Ver próximas ações e checklist</button></div>
    </div>
  );
}
