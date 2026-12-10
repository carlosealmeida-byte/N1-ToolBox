import { useEffect } from "react";
import { useSetting } from "./storage";

export type ThemeMode = "light" | "dark" | "system";

/** Verde-água N1 (identidade, dez/2026). */
export const DEFAULT_ACCENT = "#0d9488";
/** Violeta da Bancada (padrão até dez/2026): quem ainda estava nele passa para o verde-água uma vez. */
const ACCENT_BANCADA = "#8b7cf6";
/** Roxo do visual 3 (dez/2026): quem ainda estava nele passa para o violeta da Bancada uma vez. */
const ACCENT_V3 = "#8965ff";
/** Roxo do visual 2 (dez/2026): quem ainda estava nele passa para o roxo do visual 3 uma vez. */
const ACCENT_V2 = "#7c5cff";
/** Padrão anterior (claro + azul). Quem ainda estava nele passa para o novo padrão (escuro + roxo) uma vez. */
const ACCENT_ANTIGO = "#3355ff";

export const ACCENT_PRESETS: { name: string; color: string }[] = [
  { name: "Verde-água N1 (padrão)", color: DEFAULT_ACCENT },
  { name: "Violeta", color: ACCENT_BANCADA },
  { name: "Azul N1", color: "#668bff" },
  { name: "Azul", color: "#3d7bff" },
  { name: "Azul-marinho", color: "#1d4ed8" },
  { name: "Verde Plugg.to", color: "#22a447" },
  { name: "Rosa", color: "#db2777" },
  { name: "Laranja", color: "#ea580c" },
  { name: "Grafite", color: "#475569" },
];

export function isValidHex(c: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(c);
}

function resolve(mode: ThemeMode): "light" | "dark" {
  if (mode !== "system") return mode;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyTheme(mode: ThemeMode, accent: string) {
  const root = document.documentElement;
  root.dataset.theme = resolve(mode);
  root.style.setProperty("--accent", isValidHex(accent) ? accent : DEFAULT_ACCENT);
  pintarBarraTitulo();
}

/** No app desktop (pywebview), a barra de título do Windows acompanha o tema. No navegador não faz nada. */
type ApiJanela = { barra_titulo?: (tema: string) => Promise<boolean> };
function pintarBarraTitulo() {
  const api = (window as unknown as { pywebview?: { api?: ApiJanela } }).pywebview?.api;
  void api?.barra_titulo?.(document.documentElement.dataset.theme === "light" ? "light" : "dark")?.catch?.(() => {});
}
if (typeof window !== "undefined") window.addEventListener("pywebviewready", pintarBarraTitulo);

/**
 * Migração única para o visual novo (tema escuro grafite, destaque roxo): só troca o que ainda estava no
 * padrão antigo; uma cor ou tema escolhidos depois disso são respeitados.
 */
function migrarTemaV2() {
  try {
    const ls = window.localStorage;
    if (ls.getItem("n1toolbox:theme.v2")) return;
    const modo = ls.getItem("n1toolbox:theme.mode");
    const cor = ls.getItem("n1toolbox:theme.accent");
    if (!modo || modo === '"light"') ls.setItem("n1toolbox:theme.mode", '"dark"');
    if (!cor || cor === `"${ACCENT_ANTIGO}"`) ls.setItem("n1toolbox:theme.accent", JSON.stringify(DEFAULT_ACCENT));
    ls.setItem("n1toolbox:theme.v2", "1");
  } catch { /* sem armazenamento: segue com o padrão */ }
}
migrarTemaV2();

/** Visual 3 (console de operações): o roxo padrão antigo vira o novo; uma cor escolhida pelo analista fica. */
function migrarTemaV3() {
  try {
    const ls = window.localStorage;
    if (ls.getItem("n1toolbox:theme.v3")) return;
    if (ls.getItem("n1toolbox:theme.accent") === `"${ACCENT_V2}"`) ls.setItem("n1toolbox:theme.accent", JSON.stringify(DEFAULT_ACCENT));
    ls.setItem("n1toolbox:theme.v3", "1");
  } catch { /* sem armazenamento: segue com o padrão */ }
}
migrarTemaV3();

/** Bancada (design system de dez/2026): o roxo padrão do visual 3 vira o violeta novo; uma cor escolhida fica. */
function migrarTemaBancada() {
  try {
    const ls = window.localStorage;
    if (ls.getItem("n1toolbox:theme.bancada")) return;
    if (ls.getItem("n1toolbox:theme.accent") === `"${ACCENT_V3}"`) ls.setItem("n1toolbox:theme.accent", JSON.stringify(DEFAULT_ACCENT));
    ls.setItem("n1toolbox:theme.bancada", "1");
  } catch { /* sem armazenamento: segue com o padrão */ }
}
migrarTemaBancada();

/** Identidade verde-água: o violeta padrão da Bancada vira o verde-água; uma cor escolhida pelo analista fica. */
function migrarTemaVerde() {
  try {
    const ls = window.localStorage;
    if (ls.getItem("n1toolbox:theme.verde")) return;
    if (ls.getItem("n1toolbox:theme.accent") === `"${ACCENT_BANCADA}"`) ls.setItem("n1toolbox:theme.accent", JSON.stringify(DEFAULT_ACCENT));
    ls.setItem("n1toolbox:theme.verde", "1");
  } catch { /* sem armazenamento: segue com o padrão */ }
}
migrarTemaVerde();

/** Tema e cor de destaque, salvos neste navegador e aplicados em todo o app. */
export function useTheme() {
  const [mode, setMode] = useSetting<ThemeMode>("theme.mode", "dark");
  const [accent, setAccent] = useSetting<string>("theme.accent", DEFAULT_ACCENT);

  useEffect(() => {
    applyTheme(mode, accent);
    if (mode !== "system" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const on = () => applyTheme(mode, accent);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [mode, accent]);

  return { mode, setMode, accent, setAccent, resolved: resolve(mode) } as const;
}

/** Script curto para o <head>: aplica o tema antes de desenhar a tela (evita piscar branco no escuro). */
export const PREPAINT_SCRIPT = `try{var L=localStorage;if(!L.getItem("n1toolbox:theme.v2")){var m0=L.getItem("n1toolbox:theme.mode"),a0=L.getItem("n1toolbox:theme.accent");if(!m0||m0==='"light"')L.setItem("n1toolbox:theme.mode",'"dark"');if(!a0||a0==='"#3355ff"')L.setItem("n1toolbox:theme.accent",'"${DEFAULT_ACCENT}"');L.setItem("n1toolbox:theme.v2","1")}if(!L.getItem("n1toolbox:theme.v3")){if(L.getItem("n1toolbox:theme.accent")==='"#7c5cff"')L.setItem("n1toolbox:theme.accent",'"${DEFAULT_ACCENT}"');L.setItem("n1toolbox:theme.v3","1")}if(!L.getItem("n1toolbox:theme.bancada")){if(L.getItem("n1toolbox:theme.accent")==='"#8965ff"')L.setItem("n1toolbox:theme.accent",'"${DEFAULT_ACCENT}"');L.setItem("n1toolbox:theme.bancada","1")}if(!L.getItem("n1toolbox:theme.verde")){if(L.getItem("n1toolbox:theme.accent")==='"${ACCENT_BANCADA}"')L.setItem("n1toolbox:theme.accent",'"${DEFAULT_ACCENT}"');L.setItem("n1toolbox:theme.verde","1")}var m=JSON.parse(L.getItem("n1toolbox:theme.mode")||'"dark"'),a=JSON.parse(L.getItem("n1toolbox:theme.accent")||'"${DEFAULT_ACCENT}"');if(m==="system")m=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=m;if(/^#[0-9a-f]{6}$/i.test(a))document.documentElement.style.setProperty("--accent",a)}catch(e){}`;
