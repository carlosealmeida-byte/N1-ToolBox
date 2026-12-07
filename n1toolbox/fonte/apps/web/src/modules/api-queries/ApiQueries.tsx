import { useEffect, useMemo, useRef, useState } from "react";
import { LuCopy, LuEye, LuEyeOff, LuHistory, LuPencilLine, LuRotateCw, LuSearch, LuTrash2, LuTriangleAlert } from "react-icons/lu";
import { useCopy } from "../../components/ui";
import { catalogoConsultas, consultar, NOME_CURTO, type Consulta, type ResultadoConsulta } from "../../data/synchub";
import { CATALOGO_PADRAO } from "../../data/consultas-catalogo";
import { ChannelLogo, MotorOffline, useMotor } from "../order-integration/OrderIntegration";
import { uid } from "../../data/storage";
import { haQuanto } from "../dashboard/Dashboard";
import { podeRepetir, registrarConsulta, resumoParametros, semSegredos, type RegistroConsulta } from "../../../../../packages/core/historico-consultas";

const CHAVE_HISTORICO = "n1toolbox:consultas.historico";
function lerHistorico(): RegistroConsulta[] {
  try { const l = JSON.parse(window.localStorage.getItem(CHAVE_HISTORICO) || "[]"); return Array.isArray(l) ? l : []; } catch { return []; }
}
function gravarHistorico(l: RegistroConsulta[]) {
  try { window.localStorage.setItem(CHAVE_HISTORICO, JSON.stringify(l)); } catch { /* sem espaço: fica só na tela */ }
}

function normal(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function textoResumo(r: ResultadoConsulta) {
  if (!r.resumo.length) return r.ok ? "Sem resumo para esta consulta. Veja a resposta completa em JSON." : r.mensagem;
  return r.resumo.map(([k, v]) => `${k}: ${v}`).join("\n");
}

function textoJson(r: ResultadoConsulta) {
  return r.dados != null ? JSON.stringify(r.dados, null, 2) : r.texto || "(resposta vazia)";
}

export function ApiQueries() {
  const [motor, verificar] = useMotor();
  const [catalogo, setCatalogo] = useState<{ canais: string[]; consultas: Consulta[] }>(CATALOGO_PADRAO);
  const [erroCatalogo, setErroCatalogo] = useState<string | null>(null);
  const [canal, setCanal] = useState<string>(CATALOGO_PADRAO.canais[0] ?? "");
  const [consultaId, setConsultaId] = useState<string>("");
  const [busca, setBusca] = useState("");
  const [valores, setValores] = useState<Record<string, string>>({});
  const [ver, setVer] = useState<Record<string, boolean>>({});
  const [manter, setManter] = useState(false);
  const tokensSessao = useRef<Record<string, string>>({}); // só em memória, nunca em disco
  const [carregando, setCarregando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoConsulta | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [vista, setVista] = useState<"resumo" | "json">("resumo");
  const [confirmar, setConfirmar] = useState<string | null>(null);
  const copy = useCopy();
  const [historico, setHistorico] = useState<RegistroConsulta[]>(lerHistorico);
  const [filtroHist, setFiltroHist] = useState("");
  const repetirAoCarregar = useRef(false);

  useEffect(() => {
    if (motor !== "online") return;
    catalogoConsultas()
      .then((c) => { setCatalogo(c); setCanal((atual) => (c.canais.includes(atual) ? atual : c.canais[0])); setErroCatalogo(null); })
      .catch((e) => setErroCatalogo((e as Error).message));
  }, [motor]);

  const doCanal = useMemo(() => catalogo.consultas.filter((c) => c.canal === canal), [catalogo, canal]);
  const filtradas = useMemo(() => {
    const termos = normal(busca.trim()).split(/\s+/).filter(Boolean);
    return doCanal.filter((c) => termos.every((t) => normal(`${c.nome} ${c.descricao}`).includes(t)));
  }, [doCanal, busca]);
  const consulta = doCanal.find((c) => c.id === consultaId) ?? doCanal[0];

  // Ao trocar de consulta: mantém valores comuns; segredos só se "manter" estiver marcado; aplica padrões do config.
  useEffect(() => {
    if (!consulta) return;
    setValores((ant) => {
      const novo: Record<string, string> = {};
      for (const f of consulta.campos) {
        if (f.segredo) novo[f.chave] = manter ? (tokensSessao.current[`${consulta.canal}:${f.chave}`] ?? ant[f.chave] ?? "") : (ant[f.chave] ?? "");
        else novo[f.chave] = ant[f.chave] || f.padrao || "";
      }
      return novo;
    });
    setResultado(null); setAviso(null);
  }, [consulta?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const guardarTokens = () => {
    if (!consulta || !manter) return;
    for (const f of consulta.campos) if (f.segredo && valores[f.chave]) tokensSessao.current[`${consulta.canal}:${f.chave}`] = valores[f.chave];
  };

  const trocarCanal = (c: string) => {
    guardarTokens();
    setCanal(c); setConsultaId(""); setBusca("");
    if (!manter) setValores({});
  };

  const executar = async (confirmado = false) => {
    if (!consulta || motor !== "online") return;
    guardarTokens();
    setCarregando(true); setAviso(null); setConfirmar(null);
    const r = await consultar(consulta.id, valores, confirmado);
    setCarregando(false);
    if (r.tipo === "confirmar") setConfirmar(r.descricao);
    else if (r.tipo === "erro") { setResultado(null); setAviso(r.mensagem); }
    else {
      setResultado(r.resultado); setVista("resumo");
      const reg: RegistroConsulta = {
        id: uid(), em: new Date().toISOString(), consultaId: consulta.id, canal: consulta.canal, nome: consulta.nome.replace(/\s*\[altera dados\]/i, ""),
        metodo: consulta.metodo, alteraDados: consulta.alteraDados, valores: semSegredos(consulta.campos, valores),
        codigo: r.resultado.codigo, ok: r.resultado.ok, mensagem: r.resultado.mensagem, segundos: r.resultado.segundos,
      };
      setHistorico((h) => { const n = registrarConsulta(h, reg); gravarHistorico(n); return n; });
    }
  };

  // Do histórico: preenche o formulário com os parâmetros; se for leitura e não faltar nada, executa.
  const usarRegistro = (r: RegistroConsulta, repetir: boolean) => {
    guardarTokens();
    if (r.canal !== canal) setCanal(r.canal);
    setBusca("");
    setValores((ant) => ({ ...ant, ...r.valores }));
    setConsultaId(r.consultaId);
    repetirAoCarregar.current = repetir;
    if (consulta?.id === r.consultaId) setResultado(null);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const apagarHistorico = () => { setHistorico([]); gravarHistorico([]); };


  const limpar = () => {
    setValores(Object.fromEntries((consulta?.campos ?? []).map((f) => [f.chave, f.padrao || ""])));
    tokensSessao.current = {};
    setResultado(null); setAviso(null);
  };

  const faltando = consulta?.campos.filter((f) => f.obrigatorio && !valores[f.chave]?.trim()) ?? [];

  useEffect(() => {
    if (!repetirAoCarregar.current || !consulta) return;
    repetirAoCarregar.current = false;
    if (faltando.length === 0 && motor === "online") { void executar(); return; }
    const f = faltando[0];
    if (f) {
      setAviso(`Para repetir, preencha: ${faltando.map((x) => x.rotulo).join(", ")}${f.segredo ? " (tokens não ficam no histórico)" : ""}.`);
      window.setTimeout(() => document.getElementById(`q-${f.chave}`)?.focus(), 50);
    }
  }, [consulta?.id, valores]); // eslint-disable-line react-hooks/exhaustive-deps

  const histVisivel = useMemo(() => {
    const t = normal(filtroHist.trim());
    return t ? historico.filter((r) => normal(`${r.canal} ${r.nome} ${resumoParametros(r.valores)} ${r.codigo ?? ""}`).includes(t)) : historico;
  }, [historico, filtroHist]);
  const corCodigo = resultado ? (resultado.ok ? "ok" : resultado.codigo ? "bad" : "warn") : "";

  return (
    <div className="hub">
      <div className="hub-head">
        <div>
          <h1>Consultas de <b>API</b></h1>
          <p>Consulte pedidos, produtos e imagens direto nas APIs dos canais e da Plugg.to, sem precisar do Postman.</p>
        </div>
      </div>

      <div className="hub-body">
        {motor === "offline" && <MotorOffline onRetry={verificar} extra="Você pode escolher a consulta e preencher os campos, mas ela só é executada pelo motor, no seu computador." />}
        {erroCatalogo && <MotorOffline onRetry={verificar} extra={erroCatalogo} />}
        {motor === "verificando" && <p className="muted">Procurando o motor do SyncHub…</p>}

        <>
            <div className="chanbar">
              {catalogo.canais.map((c) => (
                <button key={c} className={`chan ${c === canal ? "on" : ""}`} disabled={carregando} onClick={() => trocarCanal(c)}>
                  <ChannelLogo canal={c} /> {NOME_CURTO[c] ?? c}
                </button>
              ))}
            </div>

            <div className="hub-grid">
              <div className="stack" style={{ gap: 12 }}>
                <div className="row" style={{ flexWrap: "nowrap" }}>
                  <strong style={{ fontSize: 15 }}>Consulta</strong>
                  <div className="search" style={{ maxWidth: "none" }}>
                    <LuSearch />
                    <input placeholder="Buscar consulta…" value={busca} onChange={(e) => setBusca(e.target.value)} />
                  </div>
                </div>
                <div className="qlist">
                  {filtradas.length === 0 && <p className="muted small" style={{ padding: 8 }}>Nenhuma consulta encontrada.</p>}
                  {filtradas.map((c) => (
                    <button key={c.id} className={c.id === consulta?.id ? "on" : ""} onClick={() => { guardarTokens(); setConsultaId(c.id); }}>
                      {c.nome.replace(/\s*\[altera dados\]/i, "")}
                      {c.alteraDados && <span className="alt">altera dados</span>}
                    </button>
                  ))}
                </div>

                {consulta && (
                  <>
                    <p className="muted small">{consulta.descricao}</p>
                    {consulta.aviso && (
                      <div className="notice amber"><LuTriangleAlert /><div>{consulta.aviso}</div></div>
                    )}
                    <div>
                      {consulta.campos.map((f) => (
                        <div key={f.chave} className="field-row" style={{ marginLeft: 0, gridTemplateColumns: "130px minmax(0,1fr)" }}>
                          <label htmlFor={`q-${f.chave}`}>{f.rotulo}{!f.obrigatorio && <span className="muted small"> (opcional)</span>}</label>
                          <div className="input-wrap">
                            <input id={`q-${f.chave}`} className="input" autoComplete="off" spellCheck={false}
                              type={f.segredo && !ver[f.chave] ? "password" : "text"} inputMode={f.inteiro ? "numeric" : undefined}
                              placeholder={f.dica} value={valores[f.chave] ?? ""}
                              onChange={(e) => setValores({ ...valores, [f.chave]: e.target.value })}
                              onKeyDown={(e) => { if (e.key === "Enter" && !carregando && faltando.length === 0 && motor === "online") void executar(); }} />
                            {f.segredo && (
                              <button className="btn" type="button" title={ver[f.chave] ? "Ocultar" : "Mostrar"} onClick={() => setVer({ ...ver, [f.chave]: !ver[f.chave] })}>
                                {ver[f.chave] ? <LuEyeOff /> : <LuEye />}
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                    {consulta.campos.some((f) => f.segredo) && (
                      <label className="check small">
                        <input type="checkbox" checked={manter} onChange={(e) => { setManter(e.target.checked); if (!e.target.checked) tokensSessao.current = {}; }} />
                        Manter o token até fechar o app (não é salvo em disco)
                      </label>
                    )}
                    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.4fr) minmax(0, 1fr)", gap: 12 }}>
                      <button className="btn big primary" disabled={carregando || faltando.length > 0 || motor !== "online"} onClick={() => executar()}
                        title={motor !== "online" ? "O motor do SyncHub precisa estar aberto para executar a consulta" : faltando.length ? `Preencha: ${faltando.map((f) => f.rotulo).join(", ")}` : undefined}>
                        <LuSearch /> {carregando ? "Consultando…" : consulta.alteraDados ? "Enviar alteração" : "Consultar"}
                      </button>
                      <button className="btn big" disabled={carregando} onClick={limpar}><LuTrash2 /> Limpar</button>
                    </div>
                  </>
                )}
              </div>

              <div className="card stack" style={{ gap: 10 }}>
                <div className="row">
                  <h2 style={{ fontSize: 17, fontWeight: 700 }}>Resultado</h2>
                  {resultado && <span className={`pill-code ${corCodigo}`}>{resultado.codigo ?? "sem resposta"}</span>}
                  <div className="spacer" />
                  <div className="seg" style={{ padding: 3 }}>
                    <button className={vista === "resumo" ? "on" : ""} style={{ padding: "5px 12px" }} onClick={() => setVista("resumo")}>Resumo</button>
                    <button className={vista === "json" ? "on" : ""} style={{ padding: "5px 12px" }} onClick={() => setVista("json")}>JSON</button>
                  </div>
                </div>
                <p className="small" style={{ color: aviso ? "var(--warn)" : resultado ? (resultado.ok ? "var(--success)" : "var(--danger)") : "var(--muted)" }}>
                  {carregando ? `Consultando ${consulta?.canal}: ${consulta?.nome}…`
                    : aviso ?? (resultado ? `${resultado.mensagem}  (${resultado.segundos.toFixed(1)} s)` : "Escolha a consulta, preencha os campos e clique em Consultar.")}
                  {resultado?.arquivo && !resultado.arquivoAberto && " O arquivo foi salvo; abra-o pelo caminho indicado."}
                </p>
                <pre className="codebox">
                  {resultado ? (vista === "resumo" ? textoResumo(resultado) : textoJson(resultado))
                    : "O resumo traz os campos mais úteis para o atendimento. A resposta completa fica na aba JSON."}
                </pre>
                {resultado && resultado.imagens.length > 0 && (
                  <div>
                    <span className="label">Imagens encontradas ({resultado.imagens.length})</span>
                    <div className="gallery">
                      {resultado.imagens.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer" title={u}><img src={u} alt="" loading="lazy" /></a>)}
                    </div>
                  </div>
                )}
                <div className="row">
                  <button className="btn sm" disabled={!resultado} onClick={() => resultado && copy(textoResumo(resultado), "Resumo copiado")}><LuCopy /> Copiar resumo</button>
                  <button className="btn sm" disabled={!resultado} onClick={() => resultado && copy(textoJson(resultado), "JSON copiado")}><LuCopy /> Copiar JSON</button>
                </div>
              </div>
            </div>

            <section className="db-sec hist-consultas" aria-labelledby="hist-tit">
              <header className="db-sec-head">
                <h2 id="hist-tit"><LuHistory aria-hidden="true" /> Histórico</h2>
                {historico.length > 0 && <span className="muted small">{historico.length} de até 50</span>}
                <div className="spacer" />
                {historico.length > 0 && (
                  <>
                    <div className="search" style={{ maxWidth: 260 }}><LuSearch /><input placeholder="Filtrar por pedido, canal, código…" value={filtroHist} onChange={(e) => setFiltroHist(e.target.value)} /></div>
                    <button className="btn sm ghost" onClick={apagarHistorico} title="Apaga o histórico deste computador"><LuTrash2 /> Limpar</button>
                  </>
                )}
              </header>
              <div className="tabela" role="table" aria-label="Consultas feitas">
                <div className="tabela-cab hist-grade" role="row">
                  <span role="columnheader">Quando</span><span role="columnheader">Consulta</span><span role="columnheader">Parâmetros</span>
                  <span role="columnheader">Resposta</span><span role="columnheader" className="dir">Ação</span>
                </div>
                {histVisivel.length === 0 && (
                  <p className="tabela-vazia">{historico.length ? `Nenhuma consulta com “${filtroHist}”.` : "As consultas que você fizer aparecem aqui, sem tokens e sem o corpo da resposta. As de leitura podem ser repetidas com um clique."}</p>
                )}
                {histVisivel.slice(0, 20).map((r) => {
                  const rep = podeRepetir(r, catalogo.consultas);
                  return (
                    <div key={r.id} className="tabela-linha hist-grade" role="row">
                      <span role="cell" className="muted small" title={new Date(r.em).toLocaleString("pt-BR")}>{haQuanto(r.em)}</span>
                      <span role="cell" className="hist-consulta"><b>{r.nome}</b><small>{NOME_CURTO[r.canal] ?? r.canal} · <span className="mono">{r.metodo.toUpperCase()}</span></small></span>
                      <span role="cell" className="mono small hist-param" title={resumoParametros(r.valores)}>{resumoParametros(r.valores) || <span className="muted">sem parâmetros</span>}</span>
                      <span role="cell"><span className={`pill-code ${r.ok ? "ok" : r.codigo ? "bad" : "warn"}`} title={r.mensagem}>{r.codigo ?? "sem resposta"}</span></span>
                      <span role="cell" className="dir">
                        {rep.pode
                          ? <button className="btn sm" onClick={() => usarRegistro(r, true)} disabled={carregando} title={rep.faltaSegredo.length ? "Preenche os parâmetros; o token é pedido de novo" : "Executa de novo com os mesmos parâmetros"}><LuRotateCw /> Repetir</button>
                          : <button className="btn sm ghost" onClick={() => usarRegistro(r, false)} disabled={carregando || !catalogo.consultas.some((c) => c.id === r.consultaId)} title={rep.motivo}><LuPencilLine /> Preencher</button>}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
        </>
      </div>

      {confirmar && (
        <div className="modal-back" role="dialog" aria-modal="true">
          <div className="modal">
            <h2>Confirmar alteração</h2>
            <pre className="codebox" style={{ minHeight: 0 }}>{confirmar}</pre>
            <div className="row" style={{ marginTop: 14 }}>
              <div className="spacer" />
              <button className="btn" onClick={() => { setConfirmar(null); setAviso("Alteração cancelada. Nada foi enviado."); }}>Cancelar</button>
              <button className="btn danger" onClick={() => executar(true)}>Confirmar envio</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
