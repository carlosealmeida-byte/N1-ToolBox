/**
 * Estado da experiência (Simplificado / Avançado) e do Launcher, compartilhado entre App, Launcher,
 * Configurações e Command Palette. Fica em chaves próprias do localStorage: trocar de modo não toca em
 * nenhum outro dado.
 */
import { useEffect, useState } from "react";
import { MODO_PADRAO, modoValido, type Modo } from "../../../../packages/core/experiencia";

const CHAVE_MODO = "n1toolbox:experiencia.modo";
const CHAVE_LAUNCHER = "n1toolbox:launcher.aoAbrir";
/** Launcher já passou nesta abertura do app (some ao fechar a janela). */
const VISTO = "n1-launcher-visto";
const EVENTO = "n1:experiencia";

function ler<T>(k: string, padrao: T): T {
  try { const v = window.localStorage.getItem(k); return v === null ? padrao : (JSON.parse(v) as T); } catch { return padrao; }
}
function gravar(k: string, v: unknown) {
  try { window.localStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento: vale só nesta janela */ }
  window.dispatchEvent(new Event(EVENTO));
}

export const lerModo = (): Modo => modoValido(ler<unknown>(CHAVE_MODO, MODO_PADRAO));
export const definirModo = (m: Modo) => gravar(CHAVE_MODO, m);
export const lerLauncherAoAbrir = () => ler<unknown>(CHAVE_LAUNCHER, true) !== false;
export const definirLauncherAoAbrir = (v: boolean) => gravar(CHAVE_LAUNCHER, v);

/** Mostra o Launcher ao abrir o app: uma vez por janela, se a opção estiver ligada. */
export function launcherPendente(): boolean {
  if (!lerLauncherAoAbrir()) return false;
  try { return !window.sessionStorage.getItem(VISTO); } catch { return true; }
}
export function marcarLauncherVisto() {
  try { window.sessionStorage.setItem(VISTO, "1"); } catch { /* ok */ }
}
/** Pedido de qualquer tela para abrir o Launcher de novo. */
export const EVENTO_ABRIR_LAUNCHER = "n1:abrir-launcher";
export const abrirLauncher = () => window.dispatchEvent(new Event(EVENTO_ABRIR_LAUNCHER));

export function useExperiencia() {
  const [modo, setModo] = useState<Modo>(lerModo);
  const [aoAbrir, setAoAbrir] = useState(lerLauncherAoAbrir);
  useEffect(() => {
    const on = () => { setModo(lerModo()); setAoAbrir(lerLauncherAoAbrir()); };
    window.addEventListener(EVENTO, on);
    window.addEventListener("storage", on);
    return () => { window.removeEventListener(EVENTO, on); window.removeEventListener("storage", on); };
  }, []);
  return { modo, definirModo, avancado: modo === "avancado", aoAbrir, definirLauncherAoAbrir } as const;
}
