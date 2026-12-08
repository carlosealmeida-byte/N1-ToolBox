/**
 * Cópia das preferências da tela no motor (arquivo preferencias.json no perfil do usuário).
 *
 * O localStorage do WebView2 pode se perder quando a janela fecha antes de gravar no disco: o modo
 * escolhido (Simplificado/Avançado), os fixados, o tema e a última tela voltavam ao padrão. Ao abrir, o
 * que o motor guardou volta para o localStorage antes da primeira tela; depois, cada mudança nessas
 * chaves é enviada ao motor. Sem motor (página aberta solta), tudo continua só no localStorage.
 */
import { BASE_MOTOR } from "./synchub";

export const CHAVES = [
  "n1toolbox:experiencia.modo",
  "n1toolbox:launcher.aoAbrir",
  "n1toolbox:nav.favoritos",
  "n1toolbox:theme.mode",
  "n1toolbox:theme.accent",
  "n1toolbox:ultima.rota",
] as const;

const MAXIMO = 2_000;
let enviado: Record<string, string | null> = {};

function lerLocal(): Record<string, string | null> {
  const r: Record<string, string | null> = {};
  for (const k of CHAVES) {
    try { r[k] = window.localStorage.getItem(k); } catch { r[k] = null; }
  }
  return r;
}

async function chamar(init?: RequestInit, ms = 1_500): Promise<Response> {
  const ctrl = new AbortController();
  const t = window.setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(BASE_MOTOR + "/api/preferencias", { ...init, signal: ctrl.signal }); } finally { window.clearTimeout(t); }
}

/** Manda ao motor só o que mudou desde o último envio. */
function enviarMudancas() {
  const atual = lerLocal();
  const prefs: Record<string, string> = {};
  for (const k of CHAVES) {
    const v = atual[k];
    // Chave sumida não apaga a cópia do motor: é justamente o caso do armazenamento perdido.
    if (v !== null && v !== enviado[k] && v.length <= MAXIMO) prefs[k] = v;
  }
  if (!Object.keys(prefs).length) return;
  const antes = enviado;
  enviado = { ...enviado, ...prefs };
  void chamar({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prefs }), keepalive: true })
    .then((r) => { if (!r.ok) enviado = antes; })
    .catch(() => { enviado = antes; });
}

/** Traz as preferências do motor para o localStorage (o motor vale mais) e passa a espelhar as mudanças. */
export async function sincronizarPreferencias(): Promise<void> {
  try {
    const r = await chamar();
    if (!r.ok) return; // motor antigo, sem a rota: fica só no localStorage
    const dados = (await r.json()) as { prefs?: Record<string, unknown> };
    const doMotor = dados.prefs ?? {};
    for (const k of CHAVES) {
      const v = doMotor[k];
      if (typeof v === "string") {
        try { window.localStorage.setItem(k, v); } catch { /* sem armazenamento */ }
      }
    }
    enviado = Object.fromEntries(CHAVES.map((k) => [k, typeof doMotor[k] === "string" ? (doMotor[k] as string) : null]));
  } catch {
    return; // sem motor
  }
  enviarMudancas(); // o que só existia neste navegador sobe para o motor
  window.setInterval(enviarMudancas, 2_000);
  window.addEventListener("pagehide", enviarMudancas);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") enviarMudancas(); });
}
