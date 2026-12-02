import { useCallback, useEffect, useMemo, useState } from "react";
import { LuBell, LuBellOff, LuCopy, LuExternalLink, LuLoader, LuRefreshCw } from "react-icons/lu";
import { Notice, PageHeader, useCopy } from "../../components/ui";
import { useSetting } from "../../data/storage";
import { consultarStatus, detalheIncidente, INTERVALO_TELA, type IncidenteDetalhe } from "../../data/status-plugg";
import {
  ESTADO_SERVICO, eventoEncerrado, incidentesEmAndamento, rotuloEventoEstado, textoParaAtendimento, visaoGeral,
  type EstadoConsulta, type EventoStatus,
} from "../../../../../packages/core/status-plugg";

const PAGINA = "https://status.plugg.to";
const dataHora = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

export function StatusPlugg() {
  const [c, setC] = useState<EstadoConsulta | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erroMotor, setErroMotor] = useState("");
  const [alertasLigados, setAlertasLigados] = useSetting("status.alertas", true);

  const atualizar = useCallback(async (forcar = false) => {
    setCarregando(true);
    try { setC(await consultarStatus(forcar)); setErroMotor(""); }
    catch (e) { setErroMotor((e as Error).message); }
    finally { setCarregando(false); }
  }, []);

  useEffect(() => {
    void atualizar();
    const id = window.setInterval(() => void atualizar(), INTERVALO_TELA);
    return () => window.clearInterval(id);
  }, [atualizar]);

  const d = c?.dados ?? null;
  const geral = visaoGeral(c);
  const ativos = useMemo(() => (d ? incidentesEmAndamento(d) : []), [d]);
  const historico = useMemo(() => (d?.eventos ?? []).filter((e) => !ativos.includes(e)), [d, ativos]);
  const maisAntigo = historico.at(-1)?.atualizadoEm;

  return (
    <>
      <PageHeader
        title="Status da Plugg.to"
        subtitle="Estado dos serviços e incidentes publicados na página oficial de status."
        actions={
          <div className="row">
            <button className="btn ghost sm" onClick={() => setAlertasLigados(!alertasLigados)} title="Avisar quando surgir um incidente ou um serviço mudar de estado">
              {alertasLigados ? <><LuBell /> Alertas ligados</> : <><LuBellOff /> Alertas desligados</>}
            </button>
            <a className="btn ghost sm" href={PAGINA} target="_blank" rel="noreferrer"><LuExternalLink /> Página oficial</a>
            <button className="btn primary sm" disabled={carregando} onClick={() => void atualizar(true)}>
              {carregando ? <LuLoader className="spin" /> : <LuRefreshCw />} Atualizar agora
            </button>
          </div>
        }
      />

      <div className="stack">
        {erroMotor && <Notice tone="amber">{erroMotor}</Notice>}
        {c && !c.atual && (
          <Notice tone="amber">
            {c.erro || "Não foi possível atualizar o status neste momento."}
            {c.sucessoEm ? ` Abaixo está o último status conhecido, de ${dataHora(c.sucessoEm)}. Ele pode não refletir o estado atual.` : " Ainda não há nenhuma leitura bem-sucedida."}
            {c.proximaTentativaEm && ` Nova tentativa automática às ${new Date(c.proximaTentativaEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}.`}
          </Notice>
        )}

        <div className={`card st-geral ${geral.tom}`}>
          <div className="row" style={{ alignItems: "flex-start" }}>
            <span className={`st-sinal ${geral.tom}`} aria-hidden="true" />
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2 style={{ fontSize: 19 }}>{!c && carregando ? "Consultando a página de status…" : geral.titulo}</h2>
              <div className="card-sub">
                {c?.sucessoEm ? <>Última consulta bem-sucedida: {dataHora(c.sucessoEm)}</> : "Nenhuma consulta bem-sucedida ainda"}
                {c?.tentativaEm && c.tentativaEm !== c.sucessoEm && <> · última tentativa: {dataHora(c.tentativaEm)}</>}
                {d?.resumo && c?.atual && <> · na página: “{d.resumo}”</>}
              </div>
            </div>
          </div>
          {d && d.servicos.length > 0 && (
            <div className="row small st-contagem">
              {(["UP", "DEGRADED", "DOWN", "MAINTENANCE", "DESCONHECIDO"] as const).filter((k) => geral.contagem[k]).map((k) => (
                <span key={k} className={`badge ${c?.atual ? ESTADO_SERVICO[k].tom : ""}`}>{geral.contagem[k]} {ESTADO_SERVICO[k].rotulo.toLowerCase()}{c?.atual ? "" : " (último conhecido)"}</span>
              ))}
            </div>
          )}
        </div>

        {ativos.length > 0 && (
          <div className="card stack" style={{ gap: 10 }}>
            <h2>Incidentes em andamento</h2>
            {ativos.map((e) => <Evento key={`${e.id}-${e.titulo}`} e={e} aberto />)}
          </div>
        )}

        {d && (
          <div className="hub-grid" style={{ gridTemplateColumns: "minmax(0, 1.15fr) minmax(0, 1fr)" }}>
            <div className="card" style={{ padding: 0 }}>
              <div className="row" style={{ padding: "18px 22px 10px" }}><h2>Serviços monitorados</h2><span className="badge">{d.servicos.length}</span></div>
              <div className="st-lista">
                {d.servicos.map((s) => (
                  <div key={s.tag} className="st-servico">
                    <span className={`st-sinal pq ${c?.atual ? ESTADO_SERVICO[s.status].tom : ""}`} aria-hidden="true" />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div className="st-nome">{s.nome}</div>
                      {s.descricao && <div className="muted small st-desc">{s.descricao}</div>}
                    </div>
                    <div className="st-dir">
                      <span className={`badge ${c?.atual ? ESTADO_SERVICO[s.status].tom : ""}`}>{c?.atual ? ESTADO_SERVICO[s.status].rotulo : `${ESTADO_SERVICO[s.status].rotulo} (último conhecido)`}</span>
                      {s.uptime !== null && <span className="muted small" title="Disponibilidade nos últimos dias, segundo a página oficial">{s.uptime.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="card stack" style={{ gap: 10 }}>
              <div className="row"><h2>Histórico de incidentes</h2><span className="badge">{historico.length}</span></div>
              <p className="muted small">
                A página oficial publica só os eventos mais recentes{maisAntigo ? ` (o mais antigo disponível é de ${new Date(maisAntigo).toLocaleDateString("pt-BR")})` : ""}.
              </p>
              {d.erroHistorico && <Notice tone="amber">Não consegui ler o histórico agora. O estado dos serviços acima continua válido.</Notice>}
              {historico.length === 0 && !d.erroHistorico && <p className="muted small">Nenhum incidente publicado.</p>}
              {historico.map((e) => <Evento key={`${e.id}-${e.titulo}`} e={e} />)}
            </div>
          </div>
        )}
      </div>
    </>
  );
}

function Evento({ e, aberto = false }: { e: EventoStatus; aberto?: boolean }) {
  const copy = useCopy();
  const [det, setDet] = useState<{ carregando: boolean; d?: IncidenteDetalhe; erro?: string } | null>(null);
  const encerrado = eventoEncerrado(e.estado);
  const abrir = () => {
    if (det || !e.id || e.tipo !== "incidente") return;
    setDet({ carregando: true });
    detalheIncidente(e.id).then((d) => setDet({ carregando: false, d })).catch((x) => setDet({ carregando: false, erro: (x as Error).message }));
  };
  useEffect(() => { if (aberto) abrir(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <details className="st-evento" open={aberto} onToggle={(ev) => (ev.currentTarget as HTMLDetailsElement).open && abrir()}>
      <summary>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="st-nome">{e.titulo}</div>
          <div className="row small" style={{ marginTop: 4 }}>
            <span className={`badge ${encerrado ? "green" : e.tipo === "manutencao" ? "blue" : "amber"}`}>{rotuloEventoEstado(e.estado)}</span>
            <span className="muted">{e.tipo === "manutencao" ? "Manutenção" : "Incidente"} · {dataHora(e.atualizadoEm)}</span>
            {e.afetados.length > 0 && <span className="muted">· {e.afetados.join(", ")}</span>}
          </div>
        </div>
      </summary>
      <div className="stack small" style={{ gap: 8, padding: "6px 2px 2px" }}>
        {e.programado && <div><span className="muted">Programada:</span> {e.programado}</div>}
        {det?.carregando && <p className="muted"><LuLoader className="spin" /> Abrindo o histórico do incidente…</p>}
        {det?.erro && <p className="muted">{det.erro}</p>}
        {det?.d ? (
          <>
            <div className="muted">Início: {dataHora(det.d.inicio)}{det.d.fim && ` · Fim: ${dataHora(det.d.fim)}`}{det.d.afetados.length > 0 && ` · Afetados: ${det.d.afetados.map((a) => a.nome).join(", ")}`}</div>
            <ol className="st-linha">
              {det.d.atualizacoes.map((a, i) => (
                <li key={i}><div className="row"><strong>{rotuloEventoEstado(a.estado)}</strong><span className="muted">{dataHora(a.em)}</span></div><div className="st-texto">{a.texto}</div></li>
              ))}
            </ol>
          </>
        ) : (!det?.carregando && e.ultimaAtualizacao && <div className="st-texto">{e.ultimaAtualizacao}</div>)}
        <div className="row">
          {e.link && <a className="btn ghost sm" href={e.link} target="_blank" rel="noreferrer"><LuExternalLink /> Abrir na página oficial</a>}
          {!encerrado && (
            <button className="btn ghost sm" onClick={() => copy(textoParaAtendimento(e), "Texto copiado")} title="Informa o evento ao seller sem afirmar que é a causa do problema dele">
              <LuCopy /> Copiar texto para o atendimento
            </button>
          )}
        </div>
      </div>
    </details>
  );
}
