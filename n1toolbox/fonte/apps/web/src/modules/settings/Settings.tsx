import { useEffect, useState } from "react";
import { LuCheck, LuCircleCheck, LuCircleX, LuMonitor, LuMoon, LuPalette, LuPlug, LuPuzzle, LuRotateCcw, LuSparkles, LuSun } from "react-icons/lu";
import { ACCENT_PRESETS, DEFAULT_ACCENT, isValidHex, type ThemeMode, type useTheme } from "../../data/theme";
import { Notice, PageHeader, useToast } from "../../components/ui";
import { useSetting } from "../../data/storage";
import { statusSyncHub } from "../../data/synchub";
import { SF_PADRAO } from "../analysis/Analysis";

type ExtState = "checking" | "found" | "absent";

/** Handshake real com a extensão (Fase 6). Sem resposta = não instalada. Nunca presumido. */
function useExtensionHandshake(): ExtState {
  const [state, setState] = useState<ExtState>("checking");
  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source === window && e.data?.type === "N1_TOOLBOX_PONG") setState("found");
    };
    window.addEventListener("message", onMsg);
    window.postMessage({ type: "N1_TOOLBOX_PING" }, window.location.origin === "null" ? "*" : window.location.origin);
    const t = window.setTimeout(() => setState((s) => (s === "checking" ? "absent" : s)), 1200);
    return () => { window.removeEventListener("message", onMsg); window.clearTimeout(t); };
  }, []);
  return state;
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
      <PageHeader title="Configurações" subtitle="Aparência, perfil, integrações e extensão de navegador." />
      <div className="stack">
        <Aparencia theme={theme} />
        <div className="card">
          <h2>Perfil</h2>
          <p className="card-sub">Usado na saudação do Dashboard.</p>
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
            <Status ok={syncHub} offLabel="Não encontrado" label="SyncHub — motor de integração de pedidos" detail={syncHub ? "Ponte local ativa em 127.0.0.1:47615." : "Abra o N1 Toolbox pelo atalho “N1 Toolbox” (Abrir N1 Toolbox.bat, na pasta do SyncHub)."} />
            <Status ok={ext === "checking" ? null : ext === "found"} offLabel="Requer extensão" label="Jira — pela sua sessão no navegador" detail="Pesquisa de issues e comentários em pluggto.atlassian.net com o seu login, via extensão." />
            <Status ok={ext === "checking" ? null : ext === "found"} offLabel="Requer extensão" label="Salesforce — chamado aberto" detail="A extensão lê o caso que está na tela (campos e comentários visíveis) quando você pede." />
            <Status ok={false} label="Salesforce e Jira — APIs oficiais" detail="Para buscas em volume (casos semelhantes direto no programa). Requer liberação do administrador." />
          </div>
        </div>

        <div className="card">
          <div className="row"><LuPuzzle /><h2>Extensão de navegador</h2></div>
          <p className="card-sub">Atalhos no navegador: abrir as ferramentas, formatar pedidos e reconhecer o chamado aberto no Salesforce (só o que está visível na página).</p>
          <div className="status-list" style={{ marginTop: 8 }}>
            <Status ok={ext === "checking" ? null : ext === "found"} offLabel="Não detectada" label="Extensão instalada e conectada" detail={ext === "found" ? "Handshake recebido." : "Nenhuma resposta da extensão neste navegador."} />
            <Status ok={ext === "checking" ? null : ext === "found"} offLabel="Indisponível" label="Reconhecimento de chamados no Salesforce" detail="Pelo ícone N1 na barra do navegador, com um chamado (Case) aberto." />
          </div>
          {ext !== "found" && (
            <div style={{ marginTop: 14 }}>
              <span className="label">Como instalar (Chrome ou Edge)</span>
              <ol className="roadmap" style={{ marginTop: 0 }}>
                <li>Abra <span className="mono">chrome://extensions</span> (no Edge, <span className="mono">edge://extensions</span>).</li>
                <li>Ative o <strong>Modo do desenvolvedor</strong>.</li>
                <li>Clique em <strong>Carregar sem compactação</strong> e escolha a pasta <span className="mono">extensao</span> dentro da pasta do N1 Toolbox.</li>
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
          <p className="card-sub">Desativados. Dependem de autorização da empresa para envio de dados a serviço externo (Claude API), com anonimização de dados pessoais.</p>
        </div>

        <div className="card">
          <h2>Versão e atualização</h2>
          <p className="card-sub">{versao ? `Versão instalada: ${versao}. ` : ""}O N1 Toolbox se atualiza sozinho pelo GitHub sempre que é aberto pelo atalho (com internet). Basta fechar e abrir de novo.</p>
        </div>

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
