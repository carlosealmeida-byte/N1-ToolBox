import type { ReactNode } from "react";
import { LuCircleHelp, LuCopy, LuFileSearch, LuIdCard, LuListTodo, LuScanSearch } from "react-icons/lu";
import type { Analise } from "../../../../../packages/core/analise-chamado";
import { useCopy } from "../../components/ui";

/**
 * Etapa 1 — Identificação: o que se sabe do chamado e de onde veio cada dado.
 * Nada aqui é dedução: ou veio da entrada (extensão, consulta, digitado) ou foi reconhecido no texto por regras.
 */
export interface DadosEntrada {
  numero: string;
  assunto: string;
  status: string;
  prioridade: string;
  conta: string;
  seller: string;
  unidadeNegocio?: string;
  origem: "extensao" | "consulta" | "manual";
  lidoEm?: string;
}

const ORIGEM: Record<DadosEntrada["origem"], string> = {
  extensao: "Extensão (tela do Salesforce)",
  consulta: "Consulta no Salesforce",
  manual: "Digitado",
};
const REGRAS = "Reconhecido no texto";

const CONF: Record<Analise["tipo"]["confianca"], { texto: string; tom: string }> = {
  alta: { texto: "confiança alta", tom: "green" }, media: { texto: "confiança média", tom: "amber" }, baixa: { texto: "confiança baixa", tom: "" },
};

function Linha({ rotulo, origem, children, falta }: { rotulo: string; origem: string; children?: ReactNode; falta?: boolean }) {
  const vazio = children === undefined || children === null || children === "" || children === false || (Array.isArray(children) && children.length === 0);
  return (
    <div className={`ficha-linha ${vazio ? "vazia" : ""}`}>
      <dt>{rotulo}</dt>
      <dd>{vazio ? <span className={falta ? "ficha-falta" : "muted"}>{falta ? "falta no chamado" : "não identificado"}</span> : children}</dd>
      <dd className="ficha-origem">{vazio ? "" : origem}</dd>
    </div>
  );
}

export function Identificacao({ a, d, vazio }: { a: Analise; d: DadosEntrada; vazio: ReactNode }) {
  const copy = useCopy();
  if (!a.suficiente) return <>{vazio}</>;
  const ids = a.identificadores;
  const entrada = ORIGEM[d.origem];
  const faltaCampo = (re: RegExp) => a.ausentes.some((x) => x.critico && re.test(x.campo));
  const chaves = [d.numero, d.assunto, d.status, d.prioridade, d.conta || d.seller, a.canais.length ? "x" : "", ids.pedidos.length || ids.skus.length ? "x" : ""];
  const preenchidos = chaves.filter((v) => String(v).trim()).length;
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="bloco">
        <div className="bloco-head"><LuFileSearch /> Problema relatado<div className="spacer" />
          <span className="badge">Resumo por regras, sem IA</span>
          <button className="btn ghost sm" onClick={() => copy(a.resumo, "Resumo copiado")}><LuCopy /> Copiar</button></div>
        <div className="bloco-body stack" style={{ gap: 10 }}>
          <p className="resumo-tec">{a.resumo}</p>
          <div className="row small">
            <span className="muted">Tipo provável:</span><strong style={{ fontWeight: 600 }}>{a.tipo.nome}</strong>
            <span className={`badge ${CONF[a.tipo.confianca].tom}`} title={a.tipo.sinais.length ? `Sinais no texto: ${a.tipo.sinais.join(", ")}` : "Nenhum termo típico encontrado"}>{CONF[a.tipo.confianca].texto}</span>
            {a.tipo.sinais.length > 0 && <span className="muted">· sinais: {a.tipo.sinais.slice(0, 5).join(", ")}</span>}
          </div>
        </div>
      </div>

      <div className="bloco">
        <div className="bloco-head"><LuIdCard /> Dados do chamado<div className="spacer" /><span className="badge">{preenchidos}/{chaves.length} disponíveis</span></div>
        <dl className="ficha">
          <div className="ficha-linha ficha-cab" aria-hidden="true"><dt>Dado</dt><dd>Valor</dd><dd className="ficha-origem">Origem</dd></div>
          <Linha rotulo="Chamado" origem={entrada}>{d.numero.trim() && <span className="mono">#{d.numero.trim()}</span>}</Linha>
          <Linha rotulo="Assunto" origem={entrada}>{d.assunto.trim()}</Linha>
          {d.unidadeNegocio && <Linha rotulo="Unidade de negócio" origem={entrada}><span className={`badge ${/plugg/i.test(d.unidadeNegocio) ? "green" : "amber"}`}>{d.unidadeNegocio}</span></Linha>}
          <Linha rotulo="Status" origem={entrada}>{d.status.trim()}</Linha>
          <Linha rotulo="Prioridade" origem={entrada}>{d.prioridade.trim()}</Linha>
          <Linha rotulo="Conta" origem={entrada}>{d.conta.trim()}</Linha>
          <Linha rotulo="ID do seller" origem={entrada} falta={faltaCampo(/seller|conta/i)}>{d.seller.trim() && <span className="mono">{d.seller.trim()}</span>}</Linha>
          <Linha rotulo="Canais" origem={REGRAS} falta={faltaCampo(/canal/i)}>{a.canais.length > 0 && a.canais.map((c) => <span key={c} className="badge blue">{c}</span>)}</Linha>
          <Linha rotulo="Pedidos" origem={REGRAS} falta={faltaCampo(/pedido/i)}>{ids.pedidos.length > 0 && <span className="mono">{ids.pedidos.slice(0, 8).join(", ")}{ids.pedidos.length > 8 ? ` +${ids.pedidos.length - 8}` : ""}</span>}</Linha>
          <Linha rotulo="SKUs" origem={REGRAS} falta={faltaCampo(/sku/i)}>{ids.skus.length > 0 && <span className="mono">{ids.skus.slice(0, 8).join(", ")}{ids.skus.length > 8 ? ` +${ids.skus.length - 8}` : ""}</span>}</Linha>
          <Linha rotulo="Códigos HTTP" origem={REGRAS}>{ids.codigosHttp.length > 0 && ids.codigosHttp.map((c) => <span key={c} className={`badge ${c.startsWith("5") ? "red" : "amber"}`}>{c}</span>)}</Linha>
          <Linha rotulo="Mensagem de erro" origem={REGRAS}>{ids.mensagensErro[0] && <span className="mono">“{ids.mensagensErro[0]}”</span>}</Linha>
          {d.lidoEm && <Linha rotulo="Lido da tela" origem="Extensão">{d.lidoEm}</Linha>}
        </dl>
      </div>

      {a.perguntas.length > 0 && (
        <div className="bloco">
          <div className="bloco-head"><LuCircleHelp /> O que o cliente pergunta <span className="badge">{a.perguntas.length}</span></div>
          <div className="bloco-body"><ul>{a.perguntas.map((t, i) => <li key={i}>{t.texto}<span className="origem">{t.origem}</span></li>)}</ul></div>
        </div>
      )}
    </div>
  );
}

/** Etapa 4 — Próximas ações: o que fazer agora, o que ainda falta e o checklist técnico (passado como filho). */
export function ProximasAcoes({ a, proximaAcao, children }: { a: Analise; proximaAcao: string; children: ReactNode }) {
  const pendentes = a.ausentes.filter((x) => x.critico);
  return (
    <div className="stack" style={{ gap: 12 }}>
      <div className="an-duas">
        <div className="bloco bloco-foco">
          <div className="bloco-head"><LuListTodo /> Próximos passos sugeridos <span className="badge">por regras</span></div>
          <div className="bloco-body">
            <p className="small" style={{ marginBottom: 8 }}><span className="muted">Agora:</span> <strong style={{ fontWeight: 600 }}>{proximaAcao}</strong></p>
            {a.proximosPassos.length === 0 ? <p className="muted">Nenhum passo sugerido para este tipo de ocorrência.</p>
              : <ol style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6 }}>{a.proximosPassos.map((p, i) => <li key={i}>{p}</li>)}</ol>}
          </div>
        </div>
        <div className="bloco">
          <div className="bloco-head"><LuScanSearch /> Informações pendentes <span className={`badge ${pendentes.length ? "red" : "green"}`}>{pendentes.length}</span></div>
          <div className="bloco-body">
            {pendentes.length === 0 ? <p className="muted">Nada essencial faltando para seguir.</p>
              : <ul>{pendentes.map((x) => <li key={x.campo}><strong style={{ fontWeight: 500 }}>{x.campo}</strong><div className="muted small">{x.motivo}</div></li>)}</ul>}
            {a.hipoteses.length > 0 && <p className="muted small" style={{ marginTop: 8 }}>Sugestões de investigação: {a.hipoteses.length} {a.hipoteses.length === 1 ? "hipótese" : "hipóteses"} a verificar na etapa Diagnóstico, cada uma com “como verificar”.</p>}
          </div>
        </div>
      </div>
      {children}
    </div>
  );
}
