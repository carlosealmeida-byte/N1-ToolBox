import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { LuDownload, LuLoader, LuMenu, LuMoon, LuPanelLeftClose, LuPanelLeftOpen, LuPlus, LuSearch, LuSun } from "react-icons/lu";
import { ALL_ROUTES, GRUPOS, MENU, type RouteId } from "./routes";
import { conexoesDe, ROTULO_ESTADO, useSaude } from "../data/saude";
import { Kbd, PageHeader, ToastProvider, useToast } from "../components/ui";
import { CommandPalette } from "../components/CommandPalette";
import { Tooltips } from "../components/Tooltips";
import { pedirSessao } from "../data/sessoes-analise";
import { Intro } from "../components/Intro";
import { useSetting } from "../data/storage";
import { Dashboard, EVENTO_ABRIR_PALETA } from "../modules/dashboard/Dashboard";
import { QuickTools } from "../modules/quick-tools/QuickTools";
import { OrderFormatter } from "../modules/quick-tools/OrderFormatter";
import { TemplateLibrary } from "../modules/quick-tools/TemplateLibrary";
import { SheetValidator } from "../modules/quick-tools/SheetValidator";
import { ElasticSearch } from "../modules/quick-tools/ElasticSearch";
import { ErrosEPayloads, pedirAbaErros } from "../modules/quick-tools/ErrosEPayloads";
import { Settings } from "../modules/settings/Settings";
import { SaudeIntegracoes } from "../modules/settings/Saude";
import { ComingSoon } from "../modules/ComingSoon";
import { OrderIntegration } from "../modules/order-integration/OrderIntegration";
import { ApiQueries } from "../modules/api-queries/ApiQueries";
import { N2Validation } from "../modules/n2/N2Validation";
import { Knowledge } from "../modules/knowledge/Knowledge";
import { ABA_ANALISE, Analysis } from "../modules/analysis/Analysis";
import { Diagnostics } from "../modules/diagnostics/Diagnostics";
import { StatusPlugg } from "../modules/status/StatusPlugg";
import { useAlertasStatus } from "../data/status-plugg";
import { instalarAtualizacao, manterMotorAtivo, statusSyncHub, verificarAtualizacao, type Atualizacao } from "../data/synchub";
import { ouvirMotor } from "../data/extension";
import { useTheme } from "../data/theme";
import { N1_LOGO } from "../data/brand";

/** O app só se atualiza ao abrir; quem deixa o app aberto o dia todo vê este aviso quando sai versão nova. */
function AvisoAtualizacao() {
  const [info, setInfo] = useState<Atualizacao | null>(null);
  const [instalando, setInstalando] = useState(false);
  const [erro, setErro] = useState("");
  useEffect(() => {
    const conferir = () => { void verificarAtualizacao().then(setInfo).catch(() => {}); };
    const t0 = window.setTimeout(conferir, 8_000);
    const t = window.setInterval(conferir, 30 * 60_000);
    return () => { window.clearTimeout(t0); window.clearInterval(t); };
  }, []);
  if (!info?.haNova || !info.instalada) return null;
  return (
    <div className="aviso-versao" role="status">
      <LuDownload />
      <span>Saiu a versão <strong>{info.publicada}</strong> (você está na {info.instalada}). As correções só valem depois de atualizar.</span>
      {info.podeInstalar
        ? <button className="btn sm primary" disabled={instalando} onClick={() => { setInstalando(true); setErro(""); instalarAtualizacao().catch((e) => { setErro((e as Error).message); setInstalando(false); }); }}>
            {instalando ? <><LuLoader className="spin" /> Baixando… o app fecha e abre de novo</> : "Atualizar agora"}</button>
        : <a className="btn sm" href={info.pagina} target="_blank" rel="noreferrer">Baixar no GitHub</a>}
      {erro && <span className="small" style={{ color: "var(--danger)" }}>{erro}</span>}
    </div>
  );
}

function useHashRoute(): [RouteId, (r: RouteId) => void] {
  const get = () => {
    const r = window.location.hash.replace(/^#\/?/, "") || "dashboard";
    // Investigações virou uma aba da Análise de Chamados: o endereço antigo abre a Análise nessa aba.
    if (r === "investigations") {
      try { window.sessionStorage.setItem(ABA_ANALISE, "investigacoes"); } catch { /* sem sessionStorage */ }
      window.history.replaceState(null, "", "#/analysis");
      return "analysis" as RouteId;
    }
    // O comparador de payloads virou uma aba de "Erros e payloads": o endereço antigo abre essa aba.
    if (r === "tools/compare") {
      pedirAbaErros("comparar");
      window.history.replaceState(null, "", "#/tools/errors");
      return "tools/errors" as RouteId;
    }
    return r as RouteId;
  };
  const [route, setRoute] = useState<RouteId>(get);
  useEffect(() => {
    const on = () => setRoute(get());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const go = (r: RouteId) => {
    window.location.hash = `/${r}`;
    window.scrollTo(0, 0);
  };
  return [ALL_ROUTES.some((m) => m.id === route) ? route : "dashboard", go];
}

/** Versão do app (e da extensão que veio com ele), discreta no rodapé do menu. */
function VersaoApp() {
  const [v, setV] = useState<{ app?: string; ext?: string } | null>(null);
  useEffect(() => { statusSyncHub().then((s) => setV(s ? { app: s.versaoApp, ext: s.extensao } : null)); }, []);
  if (!v?.app) return null;
  return (
    <div className="sb-versao mono" title={v.ext ? `Extensão ${v.ext}` : undefined}>
      {v.app === "dev" ? "dev" : `v${v.app}`}
    </div>
  );
}

/** Alertas do Status da Plugg.to (configuráveis na própria aba): aviso rápido + ponto no menu até abrir a aba. */
function AlertaStatus({ rota }: { rota: RouteId }) {
  const toast = useToast();
  // relido a cada troca de tela: o botão "Alertas ligados/desligados" fica na própria aba de Status
  const ligados = useMemo(() => {
    try { return JSON.parse(window.localStorage.getItem("n1toolbox:status.alertas") ?? "true") !== false; } catch { return true; }
  }, [rota]);
  const { pendentes, limpar } = useAlertasStatus(ligados, toast);
  useEffect(() => { if (rota === "status" && pendentes) limpar(); }, [rota, pendentes, limpar]);
  return pendentes && rota !== "status" ? <span className="nav-alerta" title={`${pendentes} ${pendentes === 1 ? "mudança" : "mudanças"} no status`} /> : null;
}

/** Rodapé do menu: os sinais reais das cinco conexões (o mesmo estado do Dashboard e da Central de Saúde). */
/** Conexões em um lugar só: um sinal na barra superior que abre a página Conexões. */
function SinalConexoes({ go, ativo }: { go: (r: RouteId) => void; ativo: boolean }) {
  const conexoes = conexoesDe(useSaude());
  const ok = conexoes.filter((c) => c.estado === "ok").length;
  const verificando = conexoes.some((c) => c.estado === "verificando");
  const pior = conexoes.some((c) => c.estado === "erro") ? "erro" : conexoes.some((c) => c.estado === "atencao") ? "atencao" : ok === conexoes.length ? "ok" : "inativo";
  const lista = conexoes.map((c) => `${c.nome}: ${ROTULO_ESTADO[c.estado]}`).join(" · ");
  return (
    <button className={`top-conexoes ${ativo ? "on" : ""}`} onClick={() => go("connections")} title={lista} aria-label={`Conexões: ${lista}`}>
      <span className={`pt ${verificando ? "verificando" : pior}`} />
      <span>{verificando ? "Verificando…" : `${ok}/${conexoes.length} conexões`}</span>
    </button>
  );
}

/** Contagem ao lado de "Conexões" no menu. */
function ContagemConexoes() {
  const conexoes = conexoesDe(useSaude());
  if (conexoes.some((c) => c.estado === "verificando")) return null;
  const ok = conexoes.filter((c) => c.estado === "ok").length;
  return <span className="nav-conta num">{ok}/{conexoes.length}</span>;
}

const ehCampo = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || /^(input|textarea|select)$/i.test(el.tagName));

export function App() {
  const [route, go] = useHashRoute();
  const [name] = useSetting("profile.name", "");
  const [recent, setRecent] = useSetting<RouteId[]>("nav.recent", []);
  const [recolhido, setRecolhido] = useSetting("nav.recolhido", false);
  const [gaveta, setGaveta] = useState(false); // menu em telas estreitas
  const [paleta, setPaleta] = useState(false);
  const [entrada, setEntrada] = useState(0); // remonta o conteúdo quando a abertura sai, para ele entrar junto
  useEffect(() => {
    // últimas telas abertas (atalhos do Dashboard); o Dashboard em si não conta
    if (route === "dashboard") return;
    setRecent((prev) => [route, ...prev.filter((r) => r !== route)].slice(0, 3));
  }, [route]);
  useEffect(() => setGaveta(false), [route]);
  const theme = useTheme();
  const saude = useSaude();
  useEffect(() => manterMotorAtivo(), []);
  useEffect(() => ouvirMotor(), []);

  // tema: troca com um círculo que se abre a partir do botão (View Transitions, quando o navegador tem)
  const trocarTema = (x = window.innerWidth - 80, y = 28) => {
    const novo = theme.resolved === "dark" ? "light" : "dark";
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (!doc.startViewTransition || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return theme.setMode(novo);
    document.documentElement.style.setProperty("--vx", `${x}px`);
    document.documentElement.style.setProperty("--vy", `${y}px`);
    doc.startViewTransition(() => flushSync(() => theme.setMode(novo)));
  };
  const alternarMenu = () => {
    if (window.matchMedia?.("(max-width: 860px)").matches) setGaveta((v) => !v); else setRecolhido((v) => !v);
  };

  // atalhos globais: Ctrl+K (buscar/executar), Ctrl+B (menu), Alt+N (nova investigação)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") { e.preventDefault(); setPaleta((v) => !v); return; }
      if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "b" && !ehCampo(e.target)) { e.preventDefault(); alternarMenu(); return; }
      if (e.altKey && !mod && e.code === "KeyN") { e.preventDefault(); setPaleta(false); pedirSessao("nova", go); return; }
      if (e.key === "Escape") setGaveta(false);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  // a busca do Dashboard abre a mesma paleta
  useEffect(() => {
    const abrir = () => setPaleta(true);
    window.addEventListener(EVENTO_ABRIR_PALETA, abrir);
    return () => window.removeEventListener(EVENTO_ABRIR_PALETA, abrir);
  }, []);

  // menu: um único destaque que desliza até o item ativo
  const navRef = useRef<HTMLElement>(null);
  const [ind, setInd] = useState<{ top: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const el = navRef.current?.querySelector<HTMLElement>(".nav-item.active");
    setInd(el ? { top: el.offsetTop, height: el.offsetHeight } : null);
  }, [route, recolhido]);

  const initials = name.trim() ? name.trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase() : "N1";
  const atual = ALL_ROUTES.find((r) => r.id === route);
  const workspace = route === "analysis";
  const mac = /Mac|iPhone|iPad/.test(navigator.platform);

  const page = (() => {
    switch (route) {
      case "dashboard": return <Dashboard go={go} name={name} recent={recent} />;
      case "orders": return <OrderIntegration />;
      case "queries": return <ApiQueries />;
      case "analysis": return <Analysis go={go} />;
      case "diagnostics": return <Diagnostics go={go} />;
      case "status": return <StatusPlugg />;
      case "n2": return <N2Validation />;
      case "knowledge": return <Knowledge />;
      case "tools": return <QuickTools go={go} />;
      case "tools/orders": return <OrderFormatter />;
      case "tools/templates": return <TemplateLibrary />;
      case "tools/errors": return <ErrosEPayloads go={go} />;
      case "tools/elastic": return <ElasticSearch />;
      case "tools/sheets": return <SheetValidator />;
      case "settings": return <Settings theme={theme} />;
      case "connections": return <><PageHeader title="Conexões" subtitle="Estado real de cada integração, verificado agora ou no último uso, e o que fazer quando uma delas para." /><SaudeIntegracoes /></>;
      default: return <ComingSoon id={route} />;
    }
  })();

  return (
    <ToastProvider>
      <Intro onSai={() => setEntrada(1)} />
      <Tooltips />
      <a className="pular" href="#conteudo" onClick={(e) => { e.preventDefault(); document.getElementById("conteudo")?.focus(); }}>Pular para o conteúdo</a>
      <div className={`app ${recolhido ? "recolhido" : ""} ${gaveta ? "gaveta" : ""} ${workspace ? "modo-workspace" : ""}`}>
        <aside className="sidebar" aria-label="Menu principal">
          <div className="sb-topo">
            <button className="brand" onClick={() => go("dashboard")} title={recolhido ? "N1 Toolbox · Dashboard" : undefined}>
              <img className="brand-mark" src={N1_LOGO} alt="" />
              <span className="brand-txt">
                <span className="brand-name">N1 Toolbox</span>
                <span className="brand-sub">Central de operações</span>
              </span>
            </button>
          </div>
          <button className="sb-nova" onClick={() => pedirSessao("nova", go)} title="Nova investigação (Alt+N)">
            <LuPlus /><span>Nova investigação</span><span className="sb-kbd"><Kbd>Alt</Kbd><Kbd>N</Kbd></span>
          </button>
          <nav className="nav" ref={navRef}>
            <span className="nav-ind" style={ind ?? { opacity: 0 }} aria-hidden="true" />
            {GRUPOS.map((g) => [
              <div key={`g-${g}`} className="nav-grupo">{g}</div>,
              ...MENU.filter((m) => m.grupo === g).map((m) => {
                const ativo = route === m.id;
                return (
                  <button key={m.id} className={`nav-item ${ativo ? "active" : ""}`} onClick={() => go(m.id)}
                    aria-current={ativo ? "page" : undefined} title={recolhido ? m.label : undefined}>
                    <m.icon /> <span className="nav-txt">{m.label}</span>
                    {m.id === "status" && <AlertaStatus rota={route} />}
                    {m.id === "connections" && <ContagemConexoes />}
                  </button>
                );
              }),
            ])}
          </nav>
          <div className="sidebar-foot">
            <div className="sb-rodape">
              <VersaoApp />
              <button className="icon-btn sm" onClick={alternarMenu} title={recolhido ? "Expandir menu (Ctrl+B)" : "Recolher menu (Ctrl+B)"}>
                {recolhido ? <LuPanelLeftOpen /> : <LuPanelLeftClose />}
              </button>
            </div>
          </div>
        </aside>
        <div className="sb-veu" onClick={() => setGaveta(false)} aria-hidden="true" />

        <div className="main">
          <header className="topbar">
            <button className="icon-btn so-estreito" onClick={() => setGaveta(true)} title="Abrir menu"><LuMenu /></button>
            <nav className="crumb" aria-label="Você está em">
              {atual?.grupo && atual.id !== "dashboard" ? <><span>{atual.grupo}</span><i /></> : null}
              <b>{atual?.label ?? ""}</b>
            </nav>
            <button className="cmd-gatilho" onClick={() => setPaleta(true)} aria-label="Buscar ou executar (Ctrl+K)">
              <LuSearch /><span>Buscar ou executar…</span><span className="cmd-kbd"><Kbd>{mac ? "⌘" : "Ctrl"}</Kbd><Kbd>K</Kbd></span>
            </button>
            <div className="top-actions">
              <SinalConexoes go={go} ativo={route === "connections"} />
              <button className="icon-btn" title={theme.resolved === "dark" ? "Usar tema claro" : "Usar tema escuro"}
                onClick={(e) => trocarTema(e.clientX, e.clientY)}>
                {theme.resolved === "dark" ? <LuSun /> : <LuMoon />}
              </button>
              <button className="avatar" title="Perfil e configurações" onClick={() => go("settings")}>{initials}</button>
            </div>
          </header>
          <AvisoAtualizacao />
          <main className="content" id="conteudo" tabIndex={-1} key={`${route}-${entrada}`}>
            {page}
          </main>
        </div>
      </div>
      <CommandPalette aberta={paleta} fechar={() => setPaleta(false)} go={go} rota={route} tema={theme.resolved}
        alternarTema={() => trocarTema()} alternarMenu={alternarMenu} verificarConexoes={() => void saude.verificar(true)} />
    </ToastProvider>
  );
}
