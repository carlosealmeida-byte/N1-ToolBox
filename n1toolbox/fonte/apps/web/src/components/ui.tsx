import { Fragment, createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { LuArrowLeft, LuCheck, LuCircleAlert, LuCopy, LuInfo, LuTriangleAlert } from "react-icons/lu";

/**
 * Título das telas no padrão do Dashboard e da Integração de Pedidos: a última palavra em itálico serifado,
 * na cor de destaque. Títulos que terminam em número (ex.: "Chamado 00482117") ficam sem destaque.
 */
export function TituloDestaque({ texto }: { texto: string }) {
  const i = texto.trimEnd().lastIndexOf(" ");
  const ultima = texto.slice(i + 1);
  if (!/\p{L}/u.test(ultima) || /^\d/.test(ultima)) return <>{texto}</>;
  return <>{i >= 0 ? texto.slice(0, i + 1) : ""}<b>{ultima}</b></>;
}

export function PageHeader({ title, subtitle, onBack, actions }: { title: string; subtitle?: string; onBack?: () => void; actions?: ReactNode }) {
  return (
    <div className="page-head">
      {onBack && (
        <button className="back" onClick={onBack}>
          <LuArrowLeft /> Voltar
        </button>
      )}
      <div className="row" style={{ alignItems: "flex-end" }}>
        <div>
          <h1><TituloDestaque texto={title} /></h1>
          {subtitle && <p>{subtitle}</p>}
        </div>
        <div className="spacer" />
        {actions}
      </div>
    </div>
  );
}

export function Notice({ children, tone }: { children: ReactNode; tone?: "amber" }) {
  return (
    <div className={`notice ${tone ?? ""}`}>
      {tone === "amber" ? <LuTriangleAlert /> : <LuInfo />}
      <div>{children}</div>
    </div>
  );
}

/* Toast + cópia ------------------------------------------------------------ */
/** Avisos de falha ganham ícone e cor de erro (mesma chamada toast(), sem mudar as telas). */
const ERRO_TOAST = /^(não consegui|não foi possível|erro|falha)/i;
const ToastCtx = createContext<(msg: string) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const show = useCallback((m: string) => {
    setMsg(m);
    window.clearTimeout((show as any)._t);
    (show as any)._t = window.setTimeout(() => setMsg(null), ERRO_TOAST.test(m) ? 4200 : 2000);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && (
        <div className={`toast ${ERRO_TOAST.test(msg) ? "erro" : ""}`} role="status" aria-live="polite">
          {ERRO_TOAST.test(msg) ? <LuCircleAlert /> : <LuCheck />} {msg}
        </div>
      )}
    </ToastCtx.Provider>
  );
}

export const useToast = () => useContext(ToastCtx);

export function useCopy() {
  const toast = useToast();
  return async (text: string, label = "Copiado") => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    toast(label);
  };
}

/* Relógio (topo e Dashboard) ------------------------------------------------ */
export function useNow(intervalMs = 15000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function Clock() {
  const now = useNow();
  const hora = now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  // cada dígito que muda entra rolando de baixo (a key muda junto com o dígito)
  return <span className="top-clock" title="Horário local"><i /><span className="clk">{[...hora].map((c, i) => <b key={`${i}-${c}`}>{c}</b>)}</span></span>;
}

/** Texto que aparece letra por letra, saindo do desfoque. */
export function Letters({ text, start = 0 }: { text: string; start?: number }) {
  return <>{[...text].map((c, i) => <span key={i} className="ltr" style={{ ["--i" as string]: start + i }}>{c === " " ? "\u00a0" : c}</span>)}</>;
}

/** Título que sobe palavra por palavra. */
export function Kinetic({ text, start = 0 }: { text: string; start?: number }) {
  return <>{text.split(" ").map((w, i) => <Fragment key={i}>{i > 0 && " "}<span><span style={{ ["--i" as string]: start + i }}>{w}</span></span></Fragment>)}</>;
}

/* Peças do visual 3 ---------------------------------------------------------- */

/** Tecla de atalho (ex.: <Kbd>Ctrl</Kbd><Kbd>K</Kbd>). */
export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}

/** Bloco cinza animado enquanto o dado real carrega (nunca um número inventado). */
export function Skeleton({ w = "100%", h = 12, r }: { w?: number | string; h?: number; r?: number }) {
  return <span className="skel" aria-hidden="true" style={{ width: w, height: h, borderRadius: r }} />;
}

/** Estado vazio: ícone, título, explicação e uma ação opcional. */
export function Vazio({ icon, titulo, children, acao }: { icon?: ReactNode; titulo: string; children?: ReactNode; acao?: ReactNode }) {
  return (
    <div className="vazio">
      {icon && <span className="vazio-ic">{icon}</span>}
      <strong>{titulo}</strong>
      {children && <div className="vazio-txt">{children}</div>}
      {acao}
    </div>
  );
}

/** Botão de copiar com retorno no próprio botão (o ícone vira um visto por 1,5 s) além do aviso. */
export function BotaoCopiar({ texto, rotulo = "Copiar", aviso = "Copiado", className = "btn sm" }: { texto: string | (() => string); rotulo?: string; aviso?: string; className?: string }) {
  const copy = useCopy();
  const [ok, setOk] = useState(false);
  useEffect(() => { if (!ok) return; const t = window.setTimeout(() => setOk(false), 1500); return () => window.clearTimeout(t); }, [ok]);
  return (
    <button type="button" className={`${className} ${ok ? "copiado" : ""}`} data-tip={aviso}
      onClick={() => { void copy(typeof texto === "function" ? texto() : texto, aviso); setOk(true); }}>
      {ok ? <LuCheck /> : <LuCopy />} {rotulo}
    </button>
  );
}
