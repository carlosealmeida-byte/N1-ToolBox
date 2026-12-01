import { useEffect } from "react";
import { useSetting } from "./storage";

export type ThemeMode = "light" | "dark" | "system";

export const DEFAULT_ACCENT = "#1a73e8";

export const ACCENT_PRESETS: { name: string; color: string }[] = [
  { name: "Azul (padrão)", color: DEFAULT_ACCENT },
  { name: "Azul-marinho", color: "#1d4ed8" },
  { name: "Turquesa", color: "#0d9488" },
  { name: "Verde Plugg.to", color: "#22a447" },
  { name: "Roxo", color: "#6d5ce8" },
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
}

/** Tema e cor de destaque, salvos neste navegador e aplicados em todo o app. */
export function useTheme() {
  const [mode, setMode] = useSetting<ThemeMode>("theme.mode", "light");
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
export const PREPAINT_SCRIPT = `try{var m=JSON.parse(localStorage.getItem("n1toolbox:theme.mode")||'"light"'),a=JSON.parse(localStorage.getItem("n1toolbox:theme.accent")||'"${DEFAULT_ACCENT}"');if(m==="system")m=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=m;if(/^#[0-9a-f]{6}$/i.test(a))document.documentElement.style.setProperty("--accent",a)}catch(e){}`;
