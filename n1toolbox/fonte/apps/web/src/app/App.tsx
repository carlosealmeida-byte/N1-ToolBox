import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { LuDownload, LuLoader, LuMoon, LuSearch, LuSun } from "react-icons/lu";
import { ALL_ROUTES, MODULES, type RouteId } from "./routes";
import { Clock, ToastProvider, useToast } from "../components/ui";
import { Intro } from "../components/Intro";
import { useSetting } from "../data/storage";
import { Dashboard } from "../modules/dashboard/Dashboard";
import { QuickTools } from "../modules/quick-tools/QuickTools";
import { OrderFormatter } from "../modules/quick-tools/OrderFormatter";
import { TemplateLibrary } from "../modules/quick-tools/TemplateLibrary";
import { SheetValidator } from "../modules/quick-tools/SheetValidator";
import { Settings } from "../modules/settings/Settings";
import { ComingSoon } from "../modules/ComingSoon";
import { OrderIntegration } from "../modules/order-integration/OrderIntegration";
import { ApiQueries } from "../modules/api-queries/ApiQueries";
import { N2Validation } from "../modules/n2/N2Validation";
import { Knowledge } from "../modules/knowledge/Knowledge";
import { ABA_ANALISE, Analysis } from "../modules/analysis/Analysis";
import { Diagnostics } from "../modules/diagnostics/Diagnostics";
import { StatusPlugg } from "../modules/status/StatusPlugg";
import { useAlertasStatus } from "../data/status-plugg";
import { BASE_MOTOR, instalarAtualizacao, manterMotorAtivo, statusSyncHub, verificarAtualizacao, type Atualizacao } from "../data/synchub";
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
    <div className="mono" style={{ marginTop: 8, fontSize: 11, opacity: 0.65 }} title={v.ext ? `Extensão ${v.ext}` : undefined}>
      Versão {v.app === "dev" ? "de desenvolvimento" : v.app}
    </div>
  );
}

/** Rodapé do menu: o estado real das conexões (o mesmo da Saúde, em Configurações), em vez de um texto fixo. */
type EstadoSaude = "ok" | "atencao" | "erro" | "inativo";
const ROTULO_SAUDE: Record<EstadoSaude, string> = { ok: "ok", atencao: "atenção", erro: "com erro", inativo: "não configurado" };
function RodapeConexoes({ go }: { go: (r: RouteId) => void }) {
  const [itens, setItens] = useState<{ chave: string; estado: EstadoSaude }[] | null | "sem-motor">(null);
  useEffect(() => {
    let vivo = true;
    const ler = () => {
      fetch(`${BASE_MOTOR}/api/saude`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d: { itens: { chave: string; estado: EstadoSaude }[] }) => { if (vivo) setItens(d.itens); })
        .catch(() => { if (vivo) setItens("sem-motor"); });
    };
    ler();
    const t = window.setInterval(ler, 5 * 60_000); // o motor guarda o teste do Jira por 60 s: não pesa
    return () => { vivo = false; window.clearInterval(t); };
  }, []);
  if (itens === null) return null;
  if (itens === "sem-motor")
    return <><strong><span className="dot" /> Motor desligado</strong>Os dados ficam só nesta janela até o motor voltar.</>;
  const estado = (chave: string) => itens.find((i) => i.chave === chave)?.estado ?? "inativo";
  const linhas = [["Jira", estado("jira")], ["Salesforce", estado("salesforce")], ["Extensão", estado("extensao")]] as const;
  const tudoOk = linhas.every(([, e]) => e === "ok");
  return (
    <>
      <strong><span className={`dot ${tudoOk ? "green" : "amber"}`} /> Conexões</strong>
      {linhas.map(([nome, e]) => <div key={nome}>{nome}: {ROTULO_SAUDE[e]}</div>)}
      {!tudoOk && <button className="link-btn" onClick={() => go("settings")}>Ver em Configurações</button>}
    </>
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

export function App() {
  const [route, go] = useHashRoute();
  const [name] = useSetting("profile.name", "");
  const [recent, setRecent] = useSetting<RouteId[]>("nav.recent", []);
  const [entrada, setEntrada] = useState(0); // remonta o conteúdo quando a abertura sai, para ele entrar junto
  useEffect(() => {
    // últimas telas abertas (atalhos do Dashboard); o Dashboard em si não conta
    if (route === "dashboard") return;
    setRecent((prev) => [route, ...prev.filter((r) => r !== route)].slice(0, 3));
  }, [route]);
  const [q, setQ] = useState("");
  const theme = useTheme();
  useEffect(() => manterMotorAtivo(), []);
  useEffect(() => {
    // brilho que segue o cursor nos elementos .spot (só visual)
    const on = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.(".spot") as HTMLElement | null;
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`);
      el.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    document.addEventListener("pointermove", on, { passive: true });
    return () => document.removeEventListener("pointermove", on);
  }, []);
  useEffect(() => ouvirMotor(), []);

  // tema: troca com um círculo que se abre a partir do botão (View Transitions, quando o navegador tem)
  const trocarTema = (x: number, y: number) => {
    const novo = theme.resolved === "dark" ? "light" : "dark";
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (!doc.startViewTransition || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return theme.setMode(novo);
    document.documentElement.style.setProperty("--vx", `${x}px`);
    document.documentElement.style.setProperty("--vy", `${y}px`);
    doc.startViewTransition(() => flushSync(() => theme.setMode(novo)));
  };

  // menu: um único destaque que desliza até o item ativo
  const navRef = useRef<HTMLElement>(null);
  const [ind, setInd] = useState<{ top: number; height: number } | null>(null);
  useLayoutEffect(() => {
    const el = navRef.current?.querySelector<HTMLElement>(".nav-item.active");
    setInd(el ? { top: el.offsetTop, height: el.offsetHeight } : null);
  }, [route]);

  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return ALL_ROUTES.filter((m) => m.id !== "dashboard" && `${m.label} ${m.description}`.toLowerCase().includes(s)).slice(0, 6);
  }, [q]);

  const initials = name.trim() ? name.trim().split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase() : "N1";
  const section = route.split("/")[0] as RouteId;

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
      case "tools/orders": return <OrderFormatter onBack={() => go("tools")} />;
      case "tools/templates": return <TemplateLibrary onBack={() => go("tools")} />;
      case "tools/sheets": return <SheetValidator onBack={() => go("tools")} />;
      case "settings": return <Settings theme={theme} />;
      default: return <ComingSoon id={route} />;
    }
  })();

  return (
    <ToastProvider>
      <Intro onSai={() => setEntrada(1)} />
      <div className="app">
        <header className="topbar">
          <button className="brand" onClick={() => go("dashboard")}>
            <img className="brand-mark" src={N1_LOGO} alt="" />
            <div>
              <div className="brand-name">N1 Toolbox</div>
              <div className="brand-sub">Suporte Plugg.to</div>
            </div>
          </button>
          <div className="top-search">
            <LuSearch />
            <input
              aria-label="Buscar ferramenta"
              placeholder="Buscar ferramenta (pedidos, planilha, template…)"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && results[0]) { go(results[0].id); setQ(""); }
                if (e.key === "Escape") setQ("");
              }}
            />
            {results.length > 0 && (
              <div className="search-results">
                {results.map((r) => (
                  <button key={r.id} onClick={() => { go(r.id); setQ(""); }}>
                    <span>{r.label}</span>
                    <small>{r.id.startsWith("tools/") ? "Ferramenta rápida" : "Módulo"}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="top-actions">
            <Clock />
            <button className="icon-btn" title={theme.resolved === "dark" ? "Usar tema claro" : "Usar tema escuro"}
              onClick={(e) => trocarTema(e.clientX, e.clientY)}>
              {theme.resolved === "dark" ? <LuSun /> : <LuMoon />}
            </button>
            <span className="top-sep" />
            <button className="avatar" title="Perfil e configurações" onClick={() => go("settings")}>{initials}</button>
          </div>
        </header>

        <div className="shell">
          <aside className="sidebar">
            <nav className="nav" ref={navRef}>
              <span className="nav-ind" style={ind ?? { opacity: 0 }} aria-hidden="true" />
              {MODULES.map((m) => (
                <button key={m.id} className={`nav-item ${section === m.id ? "active" : ""}`} onClick={() => go(m.id)}>
                  <m.icon /> {m.label}
                  {m.id === "status" && <AlertaStatus rota={route} />}
                </button>
              ))}
            </nav>
            <div className="sidebar-foot">
              <RodapeConexoes go={go} />
              <VersaoApp />
            </div>
          </aside>
          <div className="main">
            <AvisoAtualizacao />
            <main className="content" key={`${route}-${entrada}`}>
              {route !== "dashboard" && (
                <div className="crumb">
                  <span>N1 Toolbox</span><i />
                  {route.includes("/") ? <><span>{ALL_ROUTES.find((r) => r.id === section)?.label}</span><i /></> : null}
                  <b>{ALL_ROUTES.find((r) => r.id === route)?.label ?? ""}</b>
                </div>
              )}
              {page}
            </main>
          </div>
        </div>
      </div>
    </ToastProvider>
  );
}
