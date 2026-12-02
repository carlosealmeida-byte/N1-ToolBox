import { Fragment, createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { LuArrowLeft, LuCheck, LuInfo, LuTriangleAlert } from "react-icons/lu";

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
          <h1>{title}</h1>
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
const ToastCtx = createContext<(msg: string) => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const show = useCallback((m: string) => {
    setMsg(m);
    window.clearTimeout((show as any)._t);
    (show as any)._t = window.setTimeout(() => setMsg(null), 1800);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && (
        <div className="toast" role="status">
          <LuCheck /> {msg}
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
