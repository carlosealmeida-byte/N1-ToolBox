import { useEffect, useState } from "react";
import { LuCheck, LuDownload, LuLoader, LuRefreshCw, LuCircleCheck, LuCircleX, LuLayoutPanelLeft, LuMonitor, LuMoon, LuPalette, LuPlug, LuPuzzle, LuRotateCcw, LuSparkles, LuSun } from "react-icons/lu";
import { ACCENT_PRESETS, DEFAULT_ACCENT, isValidHex, type ThemeMode, type useTheme } from "../../data/theme";
import { Notice, PageHeader, useToast } from "../../components/ui";
import { EscolhaModo } from "../../components/Launcher";
import { abrirLauncher, definirModo, useExperiencia } from "../../data/experiencia";
import { useSetting } from "../../data/storage";
import { instalarAtualizacao, statusSyncHub, verificarAtualizacao, type Atualizacao } from "../../data/synchub";
import { atualizarBaseCasos, carregarBaseCasos, carregarConversas, estadoColeta, iniciarColeta, msPorCasoEstimado, ouvirColeta, pararColeta, importarArquivoBaseCasos, configurarTokenJira, prepararInstalacaoExtensao, statusExtensao, statusTokenJira } from "../../data/extension";
import { SF_PADRAO } from "../analysis/Analysis";
import { idDoRelatorio, type CasoBase } from "../../../../../packages/core/casos-base";
import { formatarDuracao, progressoConversas, type ConversaCaso } from "../../../../../packages/core/conversa-casos";

type ExtState = "checking" | "found" | "absent";

/** Conexão real com a extensão, informada pelo motor (último contato da extensão). Nunca presumida. */
function useExtensionHandshake(): ExtState {
  const [state, setState] = useState<ExtState>("checking");
  useEffect(() => {
    let ativo = true;
    const ver = () => statusExtensao().then((s) => { if (ativo) setState(s?.conectada ? "found" : "absent"); });
    void ver();
    const id = window.setInterval(ver, 10_000);
    return () => { ativo = false; window.clearInterval(id); };
  }, []);
  return state;
}

/** Token de acesso pessoal do Jira: o motor fala direto com o Jira, sem depender da extensão. */
/** Mensagem da extensão (nova ou antiga) quando o Salesforce exige o código do autenticador para exportar. */
export const pediuVerificacao = (texto: string) => /verificar sua identidade|identity\/verification|TotpVe/i.test(texto);

/** Base de casos do Salesforce: relatório criado pelo analista, baixado pela extensão em segundo plano. */
function BaseCasosSalesforce({ sfBase }: { sfBase: string }) {
  const [link, setLink] = useSetting("sf.relatorio", "");
  const [info, setInfo] = useState<{ total: number; atualizadoEm: string | null } | null>(null);
  const [msg, setMsg] = useState<{ tom: "ok" | "erro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [etapa, setEtapa] = useState("");
  const [inicio, setInicio] = useState(0);
  const [agora, setAgora] = useState(0);
  useEffect(() => {
    if (!ocupado) return;
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [ocupado]);
  const comecar = () => { const t0 = Date.now(); setOcupado(true); setMsg(null); setInicio(t0); setAgora(t0); setEtapa(""); return t0; };
  const segundos = Math.max(0, Math.round((agora - inicio) / 1000));
  const id = idDoRelatorio(link);
  useEffect(() => { void carregarBaseCasos().then((b) => setInfo({ total: b.casos.length, atualizadoEm: b.atualizadoEm })); }, []);
  const importar = async (arquivo: File) => {
    comecar();
    try {
      const r = await importarArquivoBaseCasos(arquivo, setEtapa);
      setInfo({ total: r.total, atualizadoEm: new Date().toISOString() });
      setMsg({ tom: "ok", texto: `${r.total} casos PLUGG.TO importados do arquivo${r.outrasUnidades ? ` (${r.outrasUnidades} de outras unidades ignorados)` : ""}. Colunas lidas: ${r.colunas.join(", ")}.` });
    } catch (e) { setMsg({ tom: "erro", texto: (e as Error).message }); }
    setOcupado(false);
  };
  const atualizar = async () => {
    const t0 = comecar();
    try {
      const r = await atualizarBaseCasos(sfBase, id, setEtapa);
      setInfo({ total: r.total, atualizadoEm: new Date().toISOString() });
      const seg = Math.max(1, Math.round((Date.now() - t0) / 1000));
      setMsg({ tom: "ok", texto: r.parcial
        ? `Base atualizada em ${seg} s sem exportar (o Salesforce pede o código só na exportação): li ${r.parcial.lidos} casos da visualização do relatório, ${r.parcial.novos} ${r.parcial.novos === 1 ? "novo" : "novos"} e ${r.parcial.atualizados} ${r.parcial.atualizados === 1 ? "atualizado" : "atualizados"}. Agora são ${r.total} casos. A visualização mostra até 2.000 linhas: deixe o relatório ordenado pela data de abertura, do mais novo para o mais antigo.`
        : `Base atualizada em ${seg} s: ${r.total} casos PLUGG.TO${r.outrasUnidades ? ` (${r.outrasUnidades} de outras unidades ignorados)` : ""}. Colunas lidas: ${r.colunas.join(", ")}.` });
    } catch (e) { setMsg({ tom: "erro", texto: (e as Error).message }); }
    setOcupado(false);
  };
  return (
    <div className="card">
      <div className="row"><LuPlug /><h2>Base de casos do Salesforce</h2>
        {info && info.total > 0 && <span className="badge green">{info.total} casos</span>}</div>
      <p className="card-sub">A Análise compara o chamado com os casos PLUGG.TO deste relatório, na hora e sem abrir abas.
        A extensão baixa o relatório com a sua sessão do navegador; os casos ficam só neste computador.</p>
      <div style={{ maxWidth: 620, marginTop: 12 }}>
        <label className="label" htmlFor="sf-rel">Link do relatório no Salesforce</label>
        <div className="input-wrap">
          <input id="sf-rel" className="input mono" value={link} onChange={(e) => setLink(e.target.value.trim())} placeholder="https://…/lightning/r/Report/00O…/view" />
          <button className="btn primary" disabled={!id || ocupado} onClick={atualizar}>{ocupado ? <LuLoader className="spin" /> : <LuRefreshCw />} Atualizar base</button>
        </div>
        {link && !id && <p className="small" style={{ color: "var(--danger)", marginTop: 6 }}>Não achei o ID do relatório (começa com 00O) nesse link.</p>}
        <p className="muted small" style={{ marginTop: 6 }}>
          {info?.atualizadoEm ? `Última atualização: ${new Date(info.atualizadoEm).toLocaleString("pt-BR")}. ` : ""}
          A Análise atualiza sozinha uma vez por dia quando a extensão está conectada.
        </p>
        <div className="row" style={{ marginTop: 10 }}>
          <label className="btn sm" style={{ cursor: ocupado ? "default" : "pointer" }}>Importar arquivo (.csv ou .xlsx)
            <input type="file" accept=".csv,.xlsx,.txt" hidden disabled={ocupado} onChange={(e) => { const f = e.target.files?.[0]; if (f) void importar(f); e.target.value = ""; }} />
          </label>
          <span className="muted small">Se o download automático falhar: no relatório, Exportar → Somente detalhes → .csv ou .xlsx, e importe aqui.</span>
        </div>
        <details style={{ marginTop: 8 }}>
          <summary className="small" style={{ cursor: "pointer" }}>Como criar o relatório</summary>
          <ol className="small" style={{ margin: "8px 0 0 18px", display: "grid", gap: 4 }}>
            <li>No Salesforce: <strong>Relatórios → Novo relatório → Casos</strong>.</li>
            <li>Filtros: <strong>Unidade de Negócio = PLUGG.TO</strong> e período (ex.: últimos 12 meses).</li>
            <li>Colunas (formato tabular): <strong>Número do caso, Assunto, Descrição, Status, Unidade de Negócio, Data/hora de abertura, Data/hora de fechamento</strong> e os campos de <strong>solução / causa / resolução</strong> que o time preenche.</li>
            <li>Salve, abra o relatório e cole o link aqui.</li>
          </ol>
        </details>
        {ocupado && <div className="row" style={{ marginTop: 8, gap: 8 }}><LuLoader className="spin" /><span className="small">{etapa || "Começando…"} <span className="muted">· {segundos} s</span></span></div>}
        {msg && (msg.tom === "erro" && pediuVerificacao(msg.texto) ? (
          <div style={{ marginTop: 8 }}><Notice tone="amber">
            <strong>O Salesforce está pedindo o código do autenticador para exportar o relatório.</strong> É uma regra de segurança do Salesforce,
            não do app. A Análise continua usando a base baixada antes ({info?.total ?? 0} casos).
            <ol style={{ margin: "8px 0 0 18px", display: "grid", gap: 4 }}>
              <li>{/^https:\/\//.test(link.trim())
                ? <a href={link.trim()} target="_blank" rel="noreferrer" style={{ color: "var(--accent)", fontWeight: 600 }}>Abra o relatório no navegador ↗</a>
                : "Abra o relatório no navegador"} e clique em <strong>Exportar → Somente detalhes → .csv</strong>. Confirme o código do autenticador.</li>
              <li>Importe aqui o arquivo que baixou:{" "}
                <label className="btn sm" style={{ cursor: "pointer" }}>Importar arquivo
                  <input type="file" accept=".csv,.xlsx,.txt" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importar(f); e.target.value = ""; }} />
                </label></li>
              <li>Ou, depois de confirmar o código, clique em <strong>Atualizar base</strong> de novo: na mesma sessão o Salesforce costuma liberar o download.</li>
            </ol>
          </Notice></div>
        ) : <div style={{ marginTop: 8 }}><Notice tone={msg.tom === "ok" ? undefined : "amber"}>{msg.texto}</Notice></div>)}
        {(info?.total ?? 0) > 0 && <EmailsDosCasos sfBase={sfBase} versaoBase={info?.atualizadoEm ?? ""} />}
      </div>
    </div>
  );
}

/**
 * Os casos PLUGG.TO são atendidos por e-mail: a resposta que resolveu fica na troca de e-mails do caso.
 * A extensão lê os e-mails dos casos da base aos poucos (sem abrir abas) e a Análise passa a sugerir a
 * resposta já dada em casos parecidos, sem IA.
 */
function EmailsDosCasos({ sfBase, versaoBase }: { sfBase: string; versaoBase: string }) {
  const [casos, setCasos] = useState<CasoBase[]>([]);
  const [salvas, setSalvas] = useState<Record<string, ConversaCaso>>({});
  const [c, setC] = useState(estadoColeta());
  const [, setAgora] = useState(0);
  useEffect(() => ouvirColeta(setC), []);
  useEffect(() => {
    void Promise.all([carregarBaseCasos(), carregarConversas()]).then(([b, conv]) => { setCasos(b.casos); setSalvas(conv); });
  }, [versaoBase]);
  useEffect(() => {
    if (!c.rodando) return;
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, [c.rodando]);
  const conversas = c.conversas ?? salvas;
  const p = progressoConversas(casos, conversas);
  const restante = p.faltam * msPorCasoEstimado();
  const porMin = c.lidosRodada && c.rodando ? Math.round(c.lidosRodada / Math.max(1, (Date.now() - c.inicio) / 60_000)) : 0;
  const msg = c.erro ? { tom: "erro" as const, texto: c.erro }
    : !c.rodando && c.lidosRodada ? { tom: "ok" as const, texto: `${c.parado ? "Parado" : "Pronto"}: li a troca de e-mails de ${c.lidosRodada} casos (${c.comRespostaRodada} com resposta do time) em ${formatarDuracao(Date.now() - c.inicio)}. A Análise já usa essas respostas nos casos parecidos.` }
    : !c.rodando && c.concluido ? { tom: "ok" as const, texto: "Nenhum caso novo ou alterado para ler." } : null;
  return (
    <div style={{ marginTop: 16, paddingTop: 12, borderTop: "1px solid var(--border)" }}>
      <div className="row" style={{ gap: 8 }}>
        <strong>Troca de e-mails dos casos</strong>
        {p.lidos > 0 && <span className="badge green">{p.lidos} de {p.total} lidos</span>}
      </div>
      <p className="muted small" style={{ marginTop: 4 }}>
        Os casos PLUGG.TO são resolvidos por e-mail. A extensão lê a troca de e-mails de cada caso da base (sem abrir abas e sem alterar nada)
        e guarda neste computador a pergunta do seller e a resposta do time. Com isso a Análise acha casos parecidos pelo que o seller escreveu
        e sugere a resposta que já foi dada, sem IA. Começa pelos casos fechados mais recentes. Caso já lido não é lido de novo: só os casos
        novos da base e os que mudaram de status (chegou e-mail novo e o caso foi fechado, por exemplo).
      </p>
      {c.rodando && p.total > 0 && (
        <div style={{ marginTop: 8, height: 6, borderRadius: 3, background: "var(--border)", overflow: "hidden", maxWidth: 620 }}>
          <div style={{ width: `${Math.round((p.lidos / p.total) * 100)}%`, height: "100%", background: "var(--accent)" }} />
        </div>
      )}
      <div className="row" style={{ marginTop: 8, gap: 8 }}>
        {c.rodando
          ? <button className="btn sm" onClick={pararColeta}>Parar</button>
          : <button className="btn sm primary" disabled={!p.faltam} onClick={() => void iniciarColeta(sfBase, casos, conversas)}><LuRefreshCw /> {p.lidos ? "Continuar lendo os e-mails" : "Ler e-mails dos casos"}</button>}
        <span className="small muted">
          {c.rodando ? <><LuLoader className="spin" /> {c.lidosRodada} casos nesta rodada{porMin ? ` (${porMin} por minuto)` : ""} · faltam {p.faltam} · {c.lidosRodada >= 10 ? `termina em cerca de ${formatarDuracao(restante)}` : "calculando o tempo…"}. Pode trocar de tela; só não feche o app.</>
            : p.faltam ? `Faltam ${p.faltam} casos (cerca de ${formatarDuracao(restante)}${c.msPorCaso ? "" : ", estimativa até medir"}).` : p.lidos ? `Todos lidos · ${p.comResposta} com resposta do time.` : ""}
        </span>
      </div>
      {msg && <div style={{ marginTop: 8 }}><Notice tone={msg.tom === "ok" ? undefined : "amber"}>{msg.texto}</Notice></div>}
    </div>
  );
}

function TokenJira() {
  const [tem, setTem] = useState<boolean | null>(null);
  const [token, setToken] = useState("");
  const [msg, setMsg] = useState<{ tom: "ok" | "erro"; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => { void statusTokenJira().then(setTem); }, []);
  const rodar = async (dados: Parameters<typeof configurarTokenJira>[0]) => {
    setOcupado(true); setMsg(null);
    try {
      const r = await configurarTokenJira(dados);
      setTem(r.token); setToken("");
      setMsg({ tom: "ok", texto: r.token ? `Jira conectado${r.usuario ? ` como ${r.usuario}` : ""}. As buscas no Jira não dependem mais da extensão.` : "Token apagado deste computador." });
    } catch (e) { setMsg({ tom: "erro", texto: (e as Error).message }); }
    setOcupado(false);
  };
  return (
    <details style={{ marginTop: 14, maxWidth: 560 }} open={Boolean(tem)}>
      <summary className="small" style={{ cursor: "pointer" }}>Token de acesso pessoal do Jira (opcional · hoje bloqueado pela Linx)</summary>
      <div className="stack" style={{ gap: 8, marginTop: 8 }}>
        <p className="muted small" style={{ margin: 0 }}>O Jira da Linx bloqueia token pessoal pela API (erro 429 com limite 0). A extensão já pesquisa com a sua sessão; este campo fica para quando o acesso for liberado.</p>
        {tem ? (
          <div className="row">
            <span className="badge green"><LuCircleCheck /> Token configurado neste computador</span>
            <button className="btn sm" disabled={ocupado} onClick={() => rodar({ acao: "testar" })}>Testar</button>
            <button className="btn ghost sm" disabled={ocupado} onClick={() => rodar({ acao: "apagar" })}>Apagar</button>
          </div>
        ) : (
          <div className="row" style={{ flexWrap: "nowrap" }}>
            <input id="jira-token" className="input mono" style={{ flex: 1, minWidth: 0 }} type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Cole aqui o token gerado no Jira" />
            <button className="btn" style={{ flex: "none" }} disabled={ocupado || token.trim().length < 20} onClick={() => rodar({ token })}>{ocupado ? <LuLoader className="spin" /> : null} Salvar e testar</button>
          </div>
        )}
        <p className="muted small" style={{ margin: 0 }}>
          No Jira: sua foto (canto superior direito) → <strong>Perfil</strong> → <strong>Tokens de acesso pessoal</strong> → <strong>Criar token</strong>.
          O token fica só neste computador, protegido pelo Windows, e é usado só para ler issues do PLUGG.
        </p>
        {msg && <Notice tone={msg.tom === "ok" ? undefined : "amber"}>{msg.texto}</Notice>}
      </div>
    </details>
  );
}

/** Abre a página de extensões e a pasta da extensão; o Chrome não deixa programas instalarem extensões sozinhos. */
function InstalarExtensao({ conectada }: { conectada: boolean }) {
  const toast = useToast();
  const [info, setInfo] = useState<{ pasta: string; pagina: string; abriuNavegador: boolean } | null>(null);
  const [erro, setErro] = useState("");
  const instalar = async () => {
    setErro("");
    try {
      const r = await prepararInstalacaoExtensao();
      setInfo(r);
      try { await navigator.clipboard.writeText(r.pasta); toast("Caminho da pasta copiado"); } catch { /* sem área de transferência */ }
    } catch (e) {
      setErro((e as Error).message);
    }
  };
  return (
    <div style={{ marginTop: 14 }}>
      <div className="row">
        <button className="btn primary" onClick={instalar}><LuPuzzle /> {conectada ? "Reinstalar extensão" : "Instalar extensão"}</button>
        <span className="muted small">Depois de instalada, a extensão se atualiza sozinha junto com o app.</span>
      </div>
      {info && (
        <div className="notice accent" style={{ marginTop: 10 }}>
          <LuPuzzle />
          <div>
            {info.abriuNavegador ? <>Abri <span className="mono">{info.pagina}</span> e a pasta da extensão.</> : <>Abra <span className="mono">{info.pagina}</span> no navegador.</>}{" "}
            Ative o <strong>Modo do desenvolvedor</strong>, clique em <strong>Carregar sem compactação</strong> e escolha a pasta
            (o caminho já está copiado: cole na barra de endereço da janela): <span className="mono">{info.pasta}</span>
          </div>
        </div>
      )}
      {erro && <div style={{ marginTop: 10 }}><Notice tone="amber">{erro}</Notice></div>}
    </div>
  );
}

function Status({ ok, label, detail, offLabel = "Não configurado" }: { ok: boolean | null; label: string; detail: string; offLabel?: string }) {
  return (
    <div className="status-line">
      {ok ? <LuCircleCheck className="ok" /> : <LuCircleX className="muted" />}
      <div style={{ flex: 1 }}>
        <div style={{ fontWeight: 500 }}>{label}</div>
        <div className="muted small">{detail}</div>
      </div>
      <span className={`badge ${ok ? "green" : ""}`}>{ok === null ? "Verificando…" : ok ? "Conectado" : offLabel}</span>
    </div>
  );
}

type Theme = ReturnType<typeof useTheme>;

const MODOS: { id: ThemeMode; nome: string; icon: typeof LuSun; claro: boolean | null }[] = [
  { id: "light", nome: "Claro", icon: LuSun, claro: true },
  { id: "dark", nome: "Escuro", icon: LuMoon, claro: false },
  { id: "system", nome: "Automático (sistema)", icon: LuMonitor, claro: null },
];

function Miniatura({ claro, accent }: { claro: boolean | null; accent: string }) {
  const parte = (c: boolean) => (
    <i style={{ display: "grid", gridTemplateColumns: "26% 1fr", background: c ? "#f3f4f6" : "#0d0e11" }}>
      <i style={{ background: c ? "#fcfcfd" : "#14161a", borderRight: `1px solid ${c ? "#e2e4e9" : "#26292f"}`, padding: 5 }}>
        <i style={{ display: "block", height: 6, borderRadius: 3, background: accent, opacity: 0.9 }} />
      </i>
      <i style={{ padding: 6, display: "grid", gap: 4, alignContent: "start" }}>
        <i style={{ display: "block", height: 7, width: "60%", borderRadius: 3, background: c ? "#111318" : "#eceef2" }} />
        <i style={{ display: "block", height: 16, borderRadius: 4, background: c ? "#fcfcfd" : "#1b1d22", boxShadow: `inset 0 0 0 1px ${c ? "#e2e4e9" : "#26292f"}` }} />
      </i>
    </i>
  );
  return (
    <div className="mini">
      <i />
      {claro === null
        ? <i style={{ display: "grid", gridTemplateColumns: "1fr 1fr" }}>{parte(true)}{parte(false)}</i>
        : parte(claro)}
    </div>
  );
}

/** Simplificado ou Avançado: a mesma escolha do Launcher. Trocar não apaga dado nem configuração. */
function Experiencia() {
  const { modo, aoAbrir, definirLauncherAoAbrir } = useExperiencia();
  const toast = useToast();
  return (
    <div className="card">
      <div className="row"><LuLayoutPanelLeft /><h2>Experiência</h2></div>
      <p className="card-sub">Muda o menu, a tela inicial e a quantidade de detalhe técnico. Nenhuma ferramenta some: no Simplificado, o que não está no menu fica em Ferramentas e na busca (Ctrl+K). Seus casos, rascunhos e configurações continuam iguais.</p>
      <div style={{ marginTop: 16 }}>
        <EscolhaModo modo={modo} compacta onEscolher={(m) => { if (m !== modo) { definirModo(m); toast(`Experiência ${m === "avancado" ? "Avançada" : "Simplificada"} ativada`); } }} />
      </div>
      <div className="row" style={{ marginTop: 14 }}>
        <label className="check"><input type="checkbox" checked={aoAbrir} onChange={(e) => definirLauncherAoAbrir(e.target.checked)} /> Mostrar o Launcher ao abrir o N1 Toolbox</label>
        <div className="spacer" />
        <button className="btn sm" onClick={abrirLauncher}>Abrir o Launcher agora</button>
      </div>
    </div>
  );
}

function Aparencia({ theme }: { theme: Theme }) {
  const [hex, setHex] = useState(theme.accent);
  useEffect(() => setHex(theme.accent), [theme.accent]);
  const preset = ACCENT_PRESETS.some((p) => p.color.toLowerCase() === theme.accent.toLowerCase());
  return (
    <div className="card">
      <div className="row"><LuPalette /><h2>Aparência</h2></div>
      <p className="card-sub">Tema e cor de destaque do aplicativo. Fica salvo neste computador.</p>

      <span className="label" style={{ marginTop: 18 }}>Tema</span>
      <div className="theme-options" role="radiogroup" aria-label="Tema">
        {MODOS.map((m) => (
          <button key={m.id} role="radio" aria-checked={theme.mode === m.id} className={`theme-opt ${theme.mode === m.id ? "on" : ""}`} onClick={() => theme.setMode(m.id)}>
            <Miniatura claro={m.claro} accent={theme.accent} />
            <div className="row"><m.icon style={{ width: 16, height: 16 }} /><strong>{m.nome}</strong></div>
          </button>
        ))}
      </div>

      <span className="label" style={{ marginTop: 22 }}>Cor de destaque</span>
      <div className="swatches">
        {ACCENT_PRESETS.map((p) => {
          const on = p.color.toLowerCase() === theme.accent.toLowerCase();
          return (
            <button key={p.color} className={`swatch ${on ? "on" : ""}`} style={{ background: p.color }} title={p.name} aria-label={p.name} aria-pressed={on} onClick={() => theme.setAccent(p.color)}>
              {on && <LuCheck />}
            </button>
          );
        })}
        <label className={`color-custom ${!preset ? "on" : ""}`} title="Escolher qualquer cor">
          <input type="color" value={isValidHex(theme.accent) ? theme.accent : DEFAULT_ACCENT} onChange={(e) => theme.setAccent(e.target.value)} />
          <span className="small">Personalizada</span>
          <input className="input mono" style={{ width: 96, padding: "6px 8px" }} value={hex} maxLength={7} aria-label="Código da cor"
            onChange={(e) => { const v = e.target.value.trim(); setHex(v); if (isValidHex(v)) theme.setAccent(v); }} />
        </label>
        {theme.accent.toLowerCase() !== DEFAULT_ACCENT && (
          <button className="btn ghost sm" onClick={() => theme.setAccent(DEFAULT_ACCENT)}><LuRotateCcw /> Restaurar padrão</button>
        )}
      </div>
      <div className="row" style={{ marginTop: 16 }}>
        <span className="small muted">Prévia:</span>
        <button className="btn primary sm">Botão principal</button>
        <span className="tag">Destaque</span>
        <span className="badge green">Sucesso</span>
        <span className="badge red">Erro</span>
      </div>
    </div>
  );
}

function VersaoCard({ versaoAntiga }: { versaoAntiga: string }) {
  const [estado, setEstado] = useState<"parado" | "verificando" | "instalando">("parado");
  const [info, setInfo] = useState<Atualizacao | null>(null);
  const [erro, setErro] = useState("");
  const verificar = async () => {
    setEstado("verificando"); setErro("");
    try { setInfo(await verificarAtualizacao()); } catch (e) { setErro((e as Error).message); }
    setEstado("parado");
  };
  const instalar = async () => {
    setEstado("instalando"); setErro("");
    try { await instalarAtualizacao(); } catch (e) { setErro((e as Error).message); setEstado("parado"); }
  };
  const instalada = info?.instalada || versaoAntiga;
  return (
    <div className="card">
      <div className="row"><LuRefreshCw /><h2>Versão e atualização</h2></div>
      <p className="card-sub">
        {instalada && instalada !== "dev" ? `Versão instalada: ${instalada}. ` : ""}
        O app confere sozinho a última versão publicada no GitHub sempre que é aberto. Use o botão para conferir agora.
      </p>
      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn" onClick={verificar} disabled={estado !== "parado"}>
          <LuRefreshCw className={estado === "verificando" ? "spin" : ""} /> {estado === "verificando" ? "Verificando…" : "Verificar atualização"}
        </button>
        {info && info.haNova && info.podeInstalar && (
          <button className="btn primary" onClick={instalar} disabled={estado !== "parado"}>
            {estado === "instalando" ? <><LuLoader className="spin" /> Baixando… o app vai fechar e abrir de novo</> : <><LuDownload /> Atualizar agora para {info.publicada}</>}
          </button>
        )}
        {info && !erro && (
          info.haNova
            ? !info.podeInstalar && <a className="btn" href={info.pagina} target="_blank" rel="noreferrer"><LuDownload /> Baixar {info.publicada} no GitHub</a>
            : <span className="badge green"><LuCheck /> {info.instalada ? "Você já está na versão mais nova" : `Última versão publicada: ${info.publicada}`}</span>
        )}
      </div>
      {info && !info.instalada && !erro && (
        <p className="small muted" style={{ marginTop: 10 }}>Abra pelo aplicativo N1 Toolbox para comparar com a versão instalada. <a href={info.pagina} target="_blank" rel="noreferrer">Ver no GitHub</a></p>
      )}
      {erro && <p className="small" style={{ marginTop: 10, color: "var(--danger)" }}>{erro}</p>}
    </div>
  );
}

export function Settings({ theme }: { theme: Theme }) {
  const [name, setName] = useSetting("profile.name", "");
  const ext = useExtensionHandshake();
  const [syncHub, setSyncHub] = useState<boolean | null>(null);
  const [versao, setVersao] = useState("");
  const [sfBase, setSfBase] = useSetting("sf.base", SF_PADRAO);
  useEffect(() => { statusSyncHub().then((s) => { setSyncHub(!!s); setVersao(s?.versaoInstalada ?? ""); }); }, []);
  const toast = useToast();
  const [confirmClear, setConfirmClear] = useState(false);

  const clearLocal = () => {
    Object.keys(localStorage).filter((k) => k.startsWith("n1toolbox:")).forEach((k) => localStorage.removeItem(k));
    toast("Dados locais apagados");
    window.setTimeout(() => window.location.reload(), 600);
  };

  return (
    <>
      <PageHeader title="Configurações" subtitle="Experiência, aparência, perfil, extensão, token do Jira, base de casos e atualizações." />
      <div className="stack">
        <p className="notice">O estado das integrações (motor, extensão, Salesforce, Jira e Status da Plugg.to) fica em <a href="#/connections">Sistema &gt; Conexões</a>.</p>
        <Experiencia />
        <Aparencia theme={theme} />
        <div className="card">
          <h2>Perfil</h2>
          <p className="card-sub">Usado na saudação do Launcher e do Início.</p>
          <div style={{ maxWidth: 360, marginTop: 14 }}>
            <label className="label" htmlFor="pname">Seu nome</label>
            <input id="pname" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Carlos Eduardo" />
          </div>
        </div>

        <div className="card">
          <div className="row"><LuPlug /><h2>Integrações</h2></div>
          <p className="card-sub">Tudo somente leitura. Nada é escrito no Salesforce ou no Jira.</p>
          <div style={{ maxWidth: 460, marginTop: 12 }}>
            <label className="label" htmlFor="sf-base">Endereço do Salesforce</label>
            <input id="sf-base" className="input mono" value={sfBase} onChange={(e) => setSfBase(e.target.value.trim())} />
          </div>
          <div className="status-list" style={{ marginTop: 8 }}>
            <Status ok={syncHub} offLabel="Não encontrado" label="SyncHub — motor de integração de pedidos" detail={syncHub ? "Ponte local ativa em 127.0.0.1:47615." : "Abra o N1 Toolbox pelo atalho “N1 Toolbox” (menu Iniciar ou Área de Trabalho)."} />
            <Status ok={ext === "checking" ? null : ext === "found"} offLabel="Requer extensão" label="Jira — pela sua sessão no navegador" detail="Pesquisa de issues do projeto PLUGG em jira.linx.com.br com o seu login, via extensão." />
            <Status ok={ext === "checking" ? null : ext === "found"} offLabel="Requer extensão" label="Salesforce — chamado aberto" detail="A extensão lê o caso que está na tela (campos e comentários visíveis) quando você pede." />
            <Status ok={false} label="Salesforce — API oficial" detail="Para buscas em volume (casos semelhantes direto no programa). Requer liberação do administrador." />
          </div>
          <TokenJira />
        </div>

        <BaseCasosSalesforce sfBase={sfBase} />

        <div className="card">
          <div className="row"><LuPuzzle /><h2>Extensão de navegador</h2></div>
          <p className="card-sub">Atalhos no navegador: abrir as ferramentas, formatar pedidos e reconhecer o chamado aberto no Salesforce (só o que está visível na página).</p>
          <div className="status-list" style={{ marginTop: 8 }}>
            <Status ok={ext === "checking" ? null : ext === "found"} offLabel="Não detectada" label="Extensão instalada e conectada" detail={ext === "found" ? "A extensão está conversando com o app." : "A extensão não falou com o app no último minuto. Confira se ela está instalada e o navegador aberto."} />
            <Status ok={ext === "checking" ? null : ext === "found"} offLabel="Indisponível" label="Reconhecimento de chamados no Salesforce" detail="Pelo ícone N1 na barra do navegador, com um chamado (Case) aberto." />
          </div>
          <InstalarExtensao conectada={ext === "found"} />
          {ext !== "found" && (
            <div style={{ marginTop: 14 }}>
              <span className="label">Como instalar (Chrome ou Edge)</span>
              <ol className="roadmap" style={{ marginTop: 0 }}>
                <li>Clique em <strong>Instalar extensão</strong> acima: abre a página de extensões e a pasta certa. Ou abra <span className="mono">chrome://extensions</span> (no Edge, <span className="mono">edge://extensions</span>).</li>
                <li>Ative o <strong>Modo do desenvolvedor</strong>.</li>
                <li>Clique em <strong>Carregar sem compactação</strong> e escolha a pasta <span className="mono">extensao</span> do N1 Toolbox (no app instalado: <span className="mono">%LOCALAPPDATA%\Programs\N1 Toolbox\extensao</span>).</li>
                <li>Fixe o ícone N1 na barra (ícone de quebra-cabeça → alfinete) e volte aqui: o status muda para Conectado.</li>
              </ol>
            </div>
          )}
          <div style={{ marginTop: 12 }}>
            <Notice>A extensão nunca lê senhas nem cookies de sessão. Ela não substitui a API para pesquisas em volume — apenas captura o chamado que você está vendo.</Notice>
          </div>
        </div>

        <div className="card">
          <div className="row"><LuSparkles /><h2>Recursos de IA</h2></div>
          <p className="card-sub">Não usados. A análise do chamado e a resposta ao seller são feitas por regras, no seu computador, sem custo e sem enviar dados para fora.</p>
        </div>

        <VersaoCard versaoAntiga={versao} />

        <div className="card">
          <h2>Dados locais</h2>
          <p className="card-sub">Nesta etapa tudo fica salvo apenas neste navegador.</p>
          {confirmClear ? (
            <div className="row" style={{ marginTop: 12 }}>
              <span className="small">Apagar templates, modelos de planilha e perfil deste navegador?</span>
              <button className="btn" style={{ color: "var(--danger)" }} onClick={clearLocal}>Sim, apagar</button>
              <button className="btn ghost" onClick={() => setConfirmClear(false)}>Cancelar</button>
            </div>
          ) : (
            <button className="btn" style={{ marginTop: 12 }} onClick={() => setConfirmClear(true)}>Apagar dados locais</button>
          )}
        </div>
      </div>
    </>
  );
}
