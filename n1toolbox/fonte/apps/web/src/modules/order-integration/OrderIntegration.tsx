import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  LuCircleCheck, LuCircleX, LuClock, LuCopy, LuExternalLink, LuInfo, LuLightbulb, LuLoader, LuMinus, LuRefreshCw, LuSquare, LuTrash2,
} from "react-icons/lu";
import {
  CAMPOS_ID, MAX_PEDIDOS, NOMES_MODO, ROTAS_PADRAO, extrairPedidos, idsDaRota, montarUrl,
  type Modo, type Rotas,
} from "../../../../../packages/core/order-integration";
import { Notice, useCopy } from "../../components/ui";
import { useSetting } from "../../data/storage";
import { DICA_CANAL, NOME_CURTO, integrar, rotasSyncHub, statusSyncHub } from "../../data/synchub";
import { CHANNEL_LOGOS } from "../../data/channel-logos";

type Estado = "fila" | "andamento" | "ok" | "erro" | "cancelado";
interface Linha { pedido: string; estado: Estado; mensagem: string; codigo?: number | null; url: string }
type Motor = "verificando" | "online" | "offline";

const SIMULTANEAS = 4; // igual ao SyncHub (CHAMADAS_SIMULTANEAS)

const ICONE: Record<Estado, ReactNode> = {
  fila: <LuClock className="muted" />,
  andamento: <LuLoader className="spin" style={{ color: "var(--accent)" }} />,
  ok: <LuCircleCheck className="ok" />,
  erro: <LuCircleX className="bad" />,
  cancelado: <LuMinus className="muted" />,
};

export function ChannelLogo({ canal, size = 22 }: { canal: string; size?: number }) {
  const src = CHANNEL_LOGOS[canal];
  return src ? <img src={src} alt="" width={size} height={size} style={{ borderRadius: size * 0.24 }} /> : null;
}

export function useMotor() {
  const [motor, setMotor] = useState<Motor>("verificando");
  const verificar = useCallback(async () => {
    setMotor("verificando");
    setMotor((await statusSyncHub()) ? "online" : "offline");
  }, []);
  useEffect(() => { void verificar(); }, [verificar]);
  return [motor, verificar] as const;
}

export function MotorOffline({ onRetry, extra }: { onRetry: () => void; extra?: string }) {
  return (
    <div className="notice amber" style={{ marginBottom: 16 }}>
      <LuRefreshCw />
      <div style={{ flex: 1 }}>
        <strong>Motor do SyncHub não encontrado.</strong> Abra o N1 Toolbox pelo atalho <em>N1 Toolbox</em> da Área de Trabalho
        (ou <span className="mono">Abrir N1 Toolbox.bat</span>). {extra}
      </div>
      <button className="btn sm" onClick={onRetry}>Verificar de novo</button>
    </div>
  );
}

export function OrderIntegration() {
  const [motor, verificar] = useMotor();
  const [rotas, setRotas] = useState<Rotas>(ROTAS_PADRAO);
  const [erroRotas, setErroRotas] = useState<string | null>(null);
  const [canal, setCanal] = useSetting("integracao.canal", "Shopee");
  const [modo, setModo] = useSetting<Modo>("integracao.modo", "pedido");
  const [ids, setIds] = useSetting<Record<string, string>>("integracao.ids", {});
  const [texto, setTexto] = useState("");
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [painel, setPainel] = useState<"dicas" | "resultado">("dicas");
  const [rodando, setRodando] = useState(false);
  const [parando, setParando] = useState(false);
  const cancelar = useRef(false);
  const copy = useCopy();

  useEffect(() => {
    if (motor !== "online") { setRotas(ROTAS_PADRAO); return; }
    rotasSyncHub().then((r) => { setRotas(r); setErroRotas(null); }).catch((e) => setErroRotas((e as Error).message));
  }, [motor]);

  // Como no SyncHub: a faixa mostra os canais que têm rota para o modo escolhido.
  const canaisDoModo = Object.keys(rotas).filter((c) => rotas[c]?.[modo]);
  const modoTemCanais = (m: Modo) => Object.values(rotas).some((r) => r[m]);
  const canalAtual = canaisDoModo.includes(canal) ? canal : canaisDoModo[0];
  const urlBase = (canalAtual && rotas[canalAtual]?.[modo]) || "";
  const campos = idsDaRota(urlBase);
  const pedidos = useMemo(() => extrairPedidos(texto), [texto]);
  const faltaId = campos.find((c) => !ids[c]?.trim());
  const idsAtuais = Object.fromEntries(campos.map((c) => [c, (ids[c] ?? "").trim()]));
  const pronto = !!canalAtual && !faltaId && (modo === "todos" || pedidos.length > 0);

  const executar = async () => {
    const lista = modo === "todos" ? ["Todos os pedidos"] : pedidos.slice(0, MAX_PEDIDOS);
    setLinhas(lista.map((p) => ({
      pedido: p, estado: "fila", mensagem: "Na fila",
      url: modo === "todos" ? montarUrl(urlBase, idsAtuais) : montarUrl(urlBase, idsAtuais, p),
    })));
    setPainel("resultado");
    if (motor !== "online") return; // sem motor: só gera os links
    cancelar.current = false;
    setRodando(true);
    let proximo = 0;
    const atualizar = (i: number, l: Partial<Linha>) => setLinhas((prev) => prev.map((x, j) => (j === i ? { ...x, ...l } : x)));
    const trabalhador = async () => {
      while (proximo < lista.length) {
        const i = proximo++;
        if (cancelar.current) { atualizar(i, { estado: "cancelado", mensagem: "Cancelado" }); continue; }
        atualizar(i, { estado: "andamento", mensagem: "Integrando…" });
        const r = await integrar(canalAtual, modo, idsAtuais, modo === "todos" ? undefined : lista[i]);
        atualizar(i, { estado: r.ok ? "ok" : "erro", mensagem: r.mensagem, codigo: r.codigo });
      }
    };
    await Promise.all(Array.from({ length: Math.min(SIMULTANEAS, lista.length) }, trabalhador));
    setRodando(false);
    setParando(false);
  };

  const limpar = () => { setTexto(""); setLinhas([]); setPainel("dicas"); };
  const contagem = linhas.reduce<Record<Estado, number>>((acc, l) => ({ ...acc, [l.estado]: acc[l.estado] + 1 }), { fila: 0, andamento: 0, ok: 0, erro: 0, cancelado: 0 });
  const erros = linhas.filter((l) => l.estado === "erro").map((l) => l.pedido);
  const semMotor = motor !== "online" && linhas.length > 0;

  return (
    <div className="hub">
      <div className="hub-head">
        <div>
          <h1>Integração de <b>Pedidos</b></h1>
          <p>Pedidos dos marketplaces integrados à Plugg.to, sem abrir o aplicativo de cada canal.</p>
        </div>
        <div className="seg" role="tablist">
          {(["pedido", "todos"] as Modo[]).map((m) => (
            <button key={m} className={m === modo ? "on" : ""} disabled={rodando || !modoTemCanais(m)} onClick={() => setModo(m)}>{NOMES_MODO[m]}</button>
          ))}
        </div>
      </div>

      <div className="hub-body">
        {motor === "offline" && <MotorOffline onRetry={verificar} extra="Sem ele, esta tela só gera os links das rotas." />}
        {erroRotas && <div style={{ marginBottom: 16 }}><Notice tone="amber">{erroRotas}</Notice></div>}

        <div className="chanbar">
          {canaisDoModo.map((c) => (
            <button key={c} className={`chan ${c === canalAtual ? "on" : ""}`} disabled={rodando} onClick={() => setCanal(c)}>
              <ChannelLogo canal={c} /> {NOME_CURTO[c] ?? c}
            </button>
          ))}
        </div>

        <div className="hub-grid">
          <div>
            <div className="step">
              <span className="step-n">1</span>
              <div><h3>Identificação da conta</h3><p>Informe os dados da conta do seller.</p></div>
            </div>
            {campos.map((c) => (
              <div className="field-row" key={c}>
                <label htmlFor={`id-${c}`}>{CAMPOS_ID[c]}</label>
                <input id={`id-${c}`} className="input" placeholder={`Digite o ${CAMPOS_ID[c]} do seller`} value={ids[c] ?? ""} disabled={rodando}
                  onChange={(e) => setIds({ ...ids, [c]: e.target.value })} />
              </div>
            ))}
            <div className="field-row">
              <label>Canal</label>
              <div className="ident"><ChannelLogo canal={canalAtual} size={24} /> {canalAtual}</div>
            </div>
            {urlBase && <p className="route indent" style={{ marginBottom: 18 }}>Rota: {urlBase.replace("https://", "")}</p>}

            {modo === "todos" ? (
              <div className="notice indent" style={{ background: "var(--accent-soft)", borderColor: "var(--accent-border)", marginBottom: 18 }}>
                <LuInfo style={{ color: "var(--accent)" }} />
                <div style={{ color: "var(--accent-strong)" }}>Este modo importa todos os pedidos do seller de uma vez. Não é necessário informar números de pedido.</div>
              </div>
            ) : (
              <>
                <div className="step">
                  <span className="step-n">2</span>
                  <div><h3>Pedidos para sincronização</h3><p>Informe os números dos pedidos que deseja sincronizar.</p></div>
                </div>
                <div className="indent">
                  <textarea id="pedidos" className="textarea mono" style={{ minHeight: 120 }} disabled={rodando}
                    placeholder={"Exemplo: 2000001234567890 2000001234567891\nAceita linhas, espaços, vírgulas ou dados copiados de planilhas."}
                    value={texto} onChange={(e) => setTexto(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter" && e.ctrlKey && pronto && !rodando) void executar(); }} />
                  <div className="row small" style={{ margin: "6px 0 18px", color: "var(--muted)" }}>
                    <LuInfo /> Limite de {MAX_PEDIDOS} pedidos por operação.
                    <div className="spacer" />
                    {pedidos.length > 0 && <strong style={{ color: pedidos.length > MAX_PEDIDOS ? "var(--warn)" : "var(--accent)" }}>
                      {pedidos.length} pedido{pedidos.length > 1 ? "s" : ""}{pedidos.length > MAX_PEDIDOS ? ` (só os ${MAX_PEDIDOS} primeiros)` : ""}
                    </strong>}
                  </div>
                </div>
              </>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.4fr) minmax(0, 1fr)", gap: 12 }}>
              {rodando ? (
                <button className="btn big danger" disabled={parando} onClick={() => { cancelar.current = true; setParando(true); }}>
                  <LuSquare /> {parando ? "Interrompendo…" : "Interromper"}
                </button>
              ) : (
                <button className="btn big primary" disabled={!pronto || motor === "verificando"} onClick={executar}
                  title={faltaId ? `Preencha o ${CAMPOS_ID[faltaId]}` : "Atalho: Ctrl+Enter"}>
                  <LuRefreshCw /> {motor === "offline" ? "Gerar links" : "Sincronizar pedidos"}
                </button>
              )}
              <button className="btn big" disabled={rodando} onClick={limpar}><LuTrash2 /> Limpar campos</button>
            </div>
          </div>

          <div className="panel-green">
            {painel === "dicas" ? (
              <>
                <div className="row" style={{ marginBottom: 8 }}>
                  <LuInfo style={{ color: "var(--accent)", width: 22, height: 22 }} /><h2>Sobre a integração</h2>
                  <div className="spacer" />
                  {linhas.length > 0 && <button className="btn sm" onClick={() => setPainel("resultado")}>Ver último resultado</button>}
                </div>
                <p className="muted" style={{ marginBottom: 18 }}>O motor do SyncHub chama a rota do canal direto, sem precisar abrir o aplicativo de cada canal.</p>
                <div className="row" style={{ marginBottom: 6 }}><LuLightbulb style={{ color: "var(--accent)", width: 22, height: 22 }} /><h2>Dicas</h2></div>
                {[
                  "Informe o identificador correto do seller: o app mostra o campo que cada canal exige.",
                  "Cole os pedidos em qualquer formato: linhas, vírgulas ou planilha.",
                  `Respeite o limite de ${MAX_PEDIDOS} pedidos por operação.`,
                  ...(canalAtual && DICA_CANAL[canalAtual] ? [DICA_CANAL[canalAtual]] : []),
                ].map((d) => <div className="tip" key={d}><LuCircleCheck /> <span>{d}</span></div>)}
              </>
            ) : (
              <>
                <div className="row" style={{ marginBottom: 12 }}>
                  <h2>Resultado</h2>
                  <button className="btn sm" onClick={() => setPainel("dicas")}>Dicas</button>
                  <div className="spacer" />
                  {contagem.ok > 0 && <span className="badge green">{contagem.ok} ok</span>}
                  {contagem.erro > 0 && <span className="badge red">{contagem.erro} com erro</span>}
                  {contagem.cancelado > 0 && <span className="badge">{contagem.cancelado} cancelado(s)</span>}
                </div>
                {semMotor ? (
                  <>
                    <Notice tone="amber">Nada foi integrado: o motor não está aberto. Abra cada link no navegador (com a VPN, se o canal exigir) ou abra o N1 Toolbox pelo atalho.</Notice>
                    <div className="list" style={{ maxHeight: 360, overflow: "auto", marginTop: 8 }}>
                      {linhas.map((l) => (
                        <a key={l.pedido} className="list-item" href={l.url} target="_blank" rel="noreferrer" style={{ textDecoration: "none", color: "inherit" }}>
                          <LuExternalLink className="muted" />
                          <div style={{ minWidth: 0 }}><h4 className="mono">{l.pedido}</h4><p className="mono">{l.url.replace("https://", "")}</p></div>
                        </a>
                      ))}
                    </div>
                  </>
                ) : (
                  <div style={{ maxHeight: 400, overflow: "auto", background: "var(--surface)", borderRadius: 10, border: "1px solid var(--border)" }}>
                    <table className="table">
                      <tbody>
                        {linhas.map((l) => (
                          <tr key={l.pedido}>
                            <td style={{ width: 22 }}>{ICONE[l.estado]}</td>
                            <td className="mono" style={{ whiteSpace: "nowrap" }}>{l.pedido}</td>
                            <td className={l.estado === "erro" ? "bad" : l.estado === "ok" ? "" : "muted"}>
                              {l.mensagem}{l.codigo ? <span className="muted small"> · HTTP {l.codigo}</span> : null}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {erros.length > 0 && !rodando && (
                  <div className="row" style={{ marginTop: 12 }}>
                    <span className="muted small">Cole os pedidos com erro no quadro para uma nova tentativa.</span>
                    <div className="spacer" />
                    <button className="btn sm" onClick={() => copy(erros.join("\n"), `${erros.length} pedido(s) com erro copiado(s)`)}><LuCopy /> Copiar com erro</button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
