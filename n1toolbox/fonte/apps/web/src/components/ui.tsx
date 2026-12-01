import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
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
