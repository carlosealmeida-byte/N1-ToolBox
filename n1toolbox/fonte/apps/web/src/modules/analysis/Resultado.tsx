import { useState } from "react";
import { LuCircleAlert, LuCircleCheck, LuCopy, LuFileText, LuSend, LuShieldCheck, LuUndo2 } from "react-icons/lu";
import type { Escalonamento, Secao, SecaoId } from "../../../../../packages/core/resultado-analise";
import { textoResultado } from "../../../../../packages/core/resultado-analise";
import { textoModeloN2, type RascunhoN2 } from "../../../../../packages/core/n2-texto";
import { useCopy } from "../../components/ui";

const ICONE_DECISAO = { escalar: LuShieldCheck, nao_escalar: LuCircleCheck, aguardar: LuCircleAlert, concluir_checklist: LuCircleAlert };

/**
 * Página final da análise: 9 seções editáveis (o texto gerado é o ponto de partida, a edição do analista
 * prevalece e fica salva), recomendação de escalonamento, cópia e o modelo para o N2.
 */
export function Resultado({ secoes, editadas, esc, n2, concluida, onEditar, onRestaurar, onN2, onConcluir }: {
  secoes: Secao[]; editadas: Set<SecaoId>; esc: Escalonamento; n2: RascunhoN2; concluida: boolean;
  onEditar: (id: SecaoId, texto: string) => void; onRestaurar: (id: SecaoId) => void; onN2: () => void; onConcluir: (v: boolean) => void;
}) {
  const copy = useCopy();
  const [verN2, setVerN2] = useState(false);
  const Icone = ICONE_DECISAO[esc.decisao];
  const resumo = secoes.find((s) => s.id === "resumo")?.texto ?? "";
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className={`decisao ${esc.decisao}`}>
        <Icone />
        <div style={{ flex: 1 }}><strong>{esc.titulo}</strong>
          <ul>{esc.motivos.map((m, i) => <li key={i}>{m}</li>)}</ul></div>
      </div>

      <div className="row">
        <button className="btn primary sm" onClick={() => copy(textoResultado(secoes), "Resultado copiado")}><LuCopy /> Copiar resultado</button>
        <button className="btn sm" onClick={() => copy(resumo, "Resumo copiado")}><LuFileText /> Copiar resumo</button>
        <button className="btn sm" onClick={() => setVerN2((v) => !v)}><LuShieldCheck /> {verN2 ? "Ocultar modelo N2" : "Modelo de escalonamento N2"}</button>
        <button className="btn sm" onClick={onN2} title="Preenche a Validação para N2 com o resumo, as evidências e o que foi analisado"><LuSend /> Enviar para a Validação N2</button>
        <div className="spacer" />
        <label className="check small"><input type="checkbox" checked={concluida} onChange={(e) => onConcluir(e.target.checked)} /> Análise concluída</label>
      </div>

      {verN2 && (
        <div className="bloco">
          <div className="bloco-head"><LuShieldCheck /> Modelo para o N2<div className="spacer" />
            <button className="btn ghost sm" onClick={() => copy(textoModeloN2(n2), "Modelo do N2 copiado")}><LuCopy /> Copiar</button></div>
          <div className="bloco-body stack" style={{ gap: 8 }}>
            <p className="muted small">Gerado a partir do resultado abaixo. O “esperado” é o comportamento padrão do tipo de ocorrência: revise antes de enviar. A Validação para N2 confere os requisitos obrigatórios.</p>
            <pre className="codebox" style={{ minHeight: 0, maxHeight: 360 }}>{textoModeloN2(n2)}</pre>
          </div>
        </div>
      )}

      <p className="muted small">Revise e edite cada seção. O que você editar fica salvo nesta análise e não é sobrescrito quando o chamado ou o checklist mudam (use “Restaurar” para voltar ao texto gerado).</p>
      <div>
        {secoes.map((s) => (
          <section key={s.id} className="res-secao">
            <header>{s.titulo}{editadas.has(s.id) && <span className="badge blue">editado</span>}<div className="spacer" />
              {editadas.has(s.id) && <button className="btn ghost sm" onClick={() => onRestaurar(s.id)}><LuUndo2 /> Restaurar</button>}
              <button className="btn ghost sm" title="Copiar esta seção" onClick={() => copy(s.texto, "Seção copiada")}><LuCopy /></button></header>
            <textarea aria-label={s.titulo} value={s.texto} rows={Math.min(14, Math.max(3, s.texto.split("\n").length + 1))} onChange={(e) => onEditar(s.id, e.target.value)} />
          </section>
        ))}
      </div>
    </div>
  );
}
