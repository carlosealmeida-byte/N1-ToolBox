/**
 * Entrada funcional do Motor de Investigação (packages/core/motor): número do chamado → coleta pela extensão,
 * evidências, hipóteses e três respostas editáveis. Só leitura nas plataformas: nada é enviado nem atualizado.
 */
import { useEffect, useRef, useState } from "react";
import { LuLoader, LuScanSearch, LuSquare } from "react-icons/lu";
import { BotaoCopiar, Notice, useToast } from "../../components/ui";
import { investigar, type EstadoEtapa, type Etapa, type InvestigacaoMotor, type Respostas } from "../../../../../packages/core/motor";
import { capturaDoChamado, coletoresDoApp, concluirNoConhecimento, decidirNoConhecimento, listarConhecimento } from "../../data/motor-investigacao";

const ESTADO: Record<EstadoEtapa, { rotulo: string; tom: string }> = {
  pendente: { rotulo: "pendente", tom: "" }, executando: { rotulo: "em execução", tom: "blue" }, concluida: { rotulo: "concluída", tom: "green" },
  parcial: { rotulo: "parcial", tom: "amber" }, falhou: { rotulo: "falhou", tom: "red" }, aguardando_usuario: { rotulo: "aguardando você", tom: "amber" },
  cancelada: { rotulo: "cancelada", tom: "" },
};
const SITUACAO: Record<string, string> = { sem_dados: "Dados insuficientes", hipoteses: "Hipóteses (não confirmadas)", provavel: "Causa provável (não confirmada)", confirmada: "Causa confirmada pelo analista" };
const NIVEL: Record<string, string> = { exata: "exata", forte: "forte", provavel: "provável", fraca: "fraca" };
const pct = (n: number) => `${Math.round(n * 100)}%`;

export function MotorInvestigacao({ numeroInicial, sfBase }: { numeroInicial: string; sfBase: string }) {
  const toast = useToast();
  const [numero, setNumero] = useState(numeroInicial);
  const [anexo, setAnexo] = useState("");
  const [etapas, setEtapas] = useState<Etapa[]>([]);
  const [inv, setInv] = useState<InvestigacaoMotor | null>(null);
  const [rodando, setRodando] = useState(false);
  const [erro, setErro] = useState("");
  const [respostas, setRespostas] = useState<Respostas>({ cliente: "", n2: "", analista: "" });
  const [decisoes, setDecisoes] = useState<Record<string, string>>({});
  const [conclusao, setConclusao] = useState({ causaConfirmada: "", solucao: "", resultado: "" });
  const ctrl = useRef<AbortController | null>(null);

  useEffect(() => { if (!rodando && numeroInicial) setNumero(numeroInicial); }, [numeroInicial]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => ctrl.current?.abort(), []);

  const executar = async () => {
    const id = numero.trim();
    if (!id || rodando) return;
    const c = new AbortController();
    ctrl.current = c;
    setRodando(true); setErro(""); setInv(null); setEtapas([]); setDecisoes({});
    try {
      const capturado = await capturaDoChamado(id).catch(() => null);
      const r = await investigar(id, coletoresDoApp(sfBase), {
        sinal: c.signal, casoCapturado: capturado, aoAtualizar: setEtapas,
        anexos: anexo.trim() ? [{ nome: "colado pelo analista", conteudo: anexo }] : [],
      });
      setInv(r); setEtapas(r.etapas); setRespostas(r.respostas);
      const entrada = (await listarConhecimento().catch(() => [])).find((e) => e.chamado === r.chamado);
      if (entrada) {
        setDecisoes(entrada.decisoes ?? {});
        setConclusao({ causaConfirmada: entrada.causaConfirmada, solucao: entrada.solucao, resultado: entrada.resultado });
      }
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setRodando(false); ctrl.current = null;
    }
  };

  const decidir = async (outro: string, decisao: "confirmada" | "descartada") => {
    if (!inv) return;
    try { const e = await decidirNoConhecimento(inv.chamado, outro, decisao); setDecisoes(e.decisoes ?? {}); }
    catch (e) { toast((e as Error).message); }
  };
  const concluir = async () => {
    if (!inv) return;
    try { await concluirNoConhecimento(inv.chamado, conclusao); toast("Conclusão registrada (versões anteriores preservadas)"); }
    catch (e) { toast((e as Error).message); }
  };

  const chamado = inv?.registros.find((r) => r.fonte === "salesforce");
  const d = inv?.diagnostico;

  return (
    <div className="stack" style={{ gap: 14 }}>
      <div className="card stack">
        <h3 style={{ margin: 0 }}>Investigação automática</h3>
        <p className="muted small" style={{ margin: 0 }}>Informe o número do chamado (ou a chave do Jira). O N1 lê o Salesforce e o Jira pela extensão, com a sua sessão e só leitura, e monta evidências, hipóteses e respostas. Nada é enviado nem alterado nos chamados.</p>
        <div className="input-wrap">
          <input className="input mono" aria-label="Número do chamado" value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="Ex.: 00123456 ou PLUGG-1234"
            onKeyDown={(e) => { if (e.key === "Enter") void executar(); }} />
          {rodando
            ? <button className="btn" onClick={() => ctrl.current?.abort()}><LuSquare /> Cancelar</button>
            : <button className="btn primary" disabled={!numero.trim()} onClick={() => void executar()}><LuScanSearch /> Investigar</button>}
        </div>
        <details>
          <summary className="small">Colar log, payload ou trecho de código (opcional)</summary>
          <textarea className="textarea mono" rows={5} value={anexo} onChange={(e) => setAnexo(e.target.value)}
            placeholder="O texto é analisado só neste computador; tokens e senhas são ocultados antes de qualquer gravação. Código nunca é executado." />
        </details>
        {erro && <p className="small bad" style={{ margin: 0 }}>{erro}</p>}
      </div>

      {etapas.length > 0 && (
        <div className="card stack">
          <h4 style={{ margin: 0 }}>Etapas {rodando && <LuLoader className="spin" />}{inv && <span className="muted small"> · investigação {inv.estado}</span>}</h4>
          <ol className="small" style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 2 }}>
            {etapas.map((e) => (
              <li key={e.id}><span className={`badge ${ESTADO[e.estado].tom}`}>{ESTADO[e.estado].rotulo}</span> {e.nome}{e.detalhe && <span className="muted"> · {e.detalhe}</span>}</li>
            ))}
          </ol>
          {inv?.avisos.length ? <Notice tone="amber">{inv.avisos.map((a, i) => <div key={i}>{a}</div>)}</Notice> : null}
        </div>
      )}

      {inv && d && (
        <>
          <div className="card stack">
            <h4 style={{ margin: 0 }}>Diagnóstico: {SITUACAO[d.situacao] ?? d.situacao} <span className="muted small">· confiança {pct(d.confianca)}</span></h4>
            {chamado && <div className="small"><strong>{chamado.chave || chamado.id}</strong> {chamado.titulo} <span className="muted">[{chamado.status}]</span></div>}
            {d.problema && <div className="small"><span className="muted">Problema:</span> {d.problema}</div>}
            <div className="small">{d.justificativa}</div>
            {d.proximaAcao && <div className="small"><span className="muted">Próxima ação:</span> {d.proximaAcao}</div>}
            {d.pendencias.length > 0 && <div className="small"><span className="muted">Pendências:</span><ul style={{ margin: 0 }}>{d.pendencias.map((p, i) => <li key={i}>{p}</li>)}</ul></div>}
            {d.conflitos.length > 0 && <Notice tone="amber">{d.conflitos.map((c, i) => <div key={i}>{c}</div>)}</Notice>}
            <div className="small"><span className="muted">Encaminhar ao N2:</span> {d.encaminharN2.recomendado ? "recomendado" : "não recomendado por ora"}{d.encaminharN2.motivos.length ? ` (${d.encaminharN2.motivos.join("; ")})` : ""}</div>
          </div>

          <div className="card stack">
            <h4 style={{ margin: 0 }}>Hipóteses ({d.hipoteses.length})</h4>
            {d.hipoteses.length === 0 && <p className="muted small" style={{ margin: 0 }}>Nenhuma regra encontrou evidência suficiente para uma hipótese.</p>}
            {d.hipoteses.map((h) => (
              <div key={h.id} className="small">
                <strong>{h.texto}</strong> <span className="muted">· {pct(h.confianca)} · regras {h.regras.join(", ")} · evidências {h.evidencias.join(", ") || "nenhuma"}</span>
                {h.verificar.length > 0 && <ul style={{ margin: "2px 0" }}>{h.verificar.map((v, i) => <li key={i}>Verificar: {v}</li>)}</ul>}
                {h.contra.length > 0 && <ul style={{ margin: "2px 0" }}>{h.contra.map((v, i) => <li key={i} className="muted">Contra: {v}</li>)}</ul>}
              </div>
            ))}
          </div>

          <div className="card stack">
            <h4 style={{ margin: 0 }}>Evidências ({inv.evidencias.length})</h4>
            {inv.evidencias.length > 0 && (
              <table className="table small">
                <thead><tr><th>ID</th><th>Tipo</th><th>Valor</th><th>Origem</th><th>Confiança</th></tr></thead>
                <tbody>{inv.evidencias.slice(0, 80).map((e) => (
                  <tr key={e.id}><td className="mono">{e.id}</td><td>{e.tipo}</td><td className="mono" title={e.trecho}>{e.valor}</td>
                    <td>{e.fonte} · {e.campo}{e.ocorrencias > 1 ? ` (${e.ocorrencias}×)` : ""}</td><td>{pct(e.confianca)}</td></tr>
                ))}</tbody>
              </table>
            )}
            <details>
              <summary className="small">O que foi e o que não foi obtido</summary>
              {inv.coberturas.map((c, i) => (
                <div key={i} className="small" style={{ marginTop: 4 }}>
                  <strong>{c.fonte} {c.registro}</strong> <span className="muted">({c.metodo}{c.incompleta ? ", incompleta" : ""})</span>
                  <div>Obtidos: {c.obtidos.join(", ") || "nada"}</div>
                  {c.ausentes.length > 0 && <div className="muted">Ausentes: {c.ausentes.map((a) => `${a.campo} (${a.motivo})`).join("; ")}</div>}
                </div>
              ))}
            </details>
          </div>

          {(inv.relacoes.length > 0 || inv.correspondencias.length > 0) && (
            <div className="card stack">
              <h4 style={{ margin: 0 }}>Jira e casos parecidos</h4>
              {inv.relacoes.map((r) => (
                <div key={r.para} className="small">
                  <span className={`badge ${r.confirmada ? "green" : "amber"}`}>{r.confirmada ? "vinculada" : "sugestão"}</span>{" "}
                  {r.url && /^https:\/\//i.test(r.url) ? <a href={r.url} target="_blank" rel="noreferrer">{r.para}</a> : r.para} {r.titulo} {r.status && <span className="muted">[{r.status}]</span>} <span className="muted">· {r.motivo}</span>
                </div>
              ))}
              {inv.correspondencias.map((c) => {
                const dec = decisoes[c.chamado] ?? "pendente";
                return (
                  <div key={c.id} className="small">
                    <span className="badge">{NIVEL[c.nivel] ?? c.nivel}</span> Chamado <strong>{c.chamado}</strong>: {c.problema} <span className="muted">· {c.motivos.join(", ")}</span>
                    {c.solucao && <div className="muted">Solução registrada: {c.solucao}</div>}
                    <div style={{ display: "flex", gap: 6, marginTop: 2 }}>
                      <span className="muted">Similaridade não é prova de causa comum. Decisão: {dec}</span>
                      <button className="btn ghost sm" onClick={() => void decidir(c.chamado, "confirmada")}>Confirmar</button>
                      <button className="btn ghost sm" onClick={() => void decidir(c.chamado, "descartada")}>Descartar</button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="card stack">
            <h4 style={{ margin: 0 }}>Respostas (edite antes de usar; nada é enviado automaticamente)</h4>
            {([["cliente", "Para o cliente"], ["n2", "Encaminhamento ao N2"], ["analista", "Resumo do analista"]] as const).map(([k, rotulo]) => (
              <div key={k} className="stack" style={{ gap: 4 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <label className="label" htmlFor={`motor-${k}`}>{rotulo}</label>
                  <BotaoCopiar texto={() => respostas[k]} />
                </div>
                <textarea id={`motor-${k}`} className="textarea" rows={k === "cliente" ? 8 : 12} value={respostas[k]}
                  onChange={(e) => setRespostas((r) => ({ ...r, [k]: e.target.value }))} />
              </div>
            ))}
          </div>

          <div className="card stack">
            <h4 style={{ margin: 0 }}>Conclusão do analista</h4>
            <p className="muted small" style={{ margin: 0 }}>Só você confirma a causa. Cada gravação cria uma nova versão; as anteriores ficam guardadas.</p>
            {([["causaConfirmada", "Causa confirmada"], ["solucao", "Solução aplicada"], ["resultado", "Resultado"]] as const).map(([k, rotulo]) => (
              <div key={k}><label className="label" htmlFor={`motor-c-${k}`}>{rotulo}</label>
                <textarea id={`motor-c-${k}`} className="textarea" rows={2} value={conclusao[k]} onChange={(e) => setConclusao((c) => ({ ...c, [k]: e.target.value }))} /></div>
            ))}
            <div><button className="btn sm" onClick={() => void concluir()} disabled={!Object.values(conclusao).some((v) => v.trim())}>Registrar conclusão</button></div>
          </div>
        </>
      )}
    </div>
  );
}
