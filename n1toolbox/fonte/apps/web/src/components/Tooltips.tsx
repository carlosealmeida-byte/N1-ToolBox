import { useEffect, useRef, useState } from "react";

/**
 * Dicas flutuantes para todo o app: qualquer elemento com `title` ou `data-tip` ganha a mesma dica (no hover,
 * depois de um instante, e no foco por teclado). O `title` vira `data-tip` para o navegador não mostrar a
 * dica nativa por cima; botões só com ícone ganham o texto como `aria-label`, para leitores de tela.
 */
export function Tooltips() {
  const [dica, setDica] = useState<{ texto: string; x: number; y: number; abaixo: boolean } | null>(null);
  const timer = useRef(0);
  const alvo = useRef<Element | null>(null);

  useEffect(() => {
    const preparar = (el: Element) => {
      const t = el.getAttribute("title");
      if (t) {
        el.setAttribute("data-tip", t);
        el.removeAttribute("title");
        if (!el.getAttribute("aria-label") && !(el.textContent ?? "").trim()) el.setAttribute("aria-label", t);
      }
      return el.getAttribute("data-tip") ?? "";
    };
    const mostrar = (el: Element, atraso: number) => {
      const texto = preparar(el);
      window.clearTimeout(timer.current);
      if (!texto) return;
      alvo.current = el;
      timer.current = window.setTimeout(() => {
        if (alvo.current !== el || !el.isConnected) return;
        const r = el.getBoundingClientRect();
        const abaixo = r.top < 56;
        setDica({ texto, x: Math.min(Math.max(r.left + r.width / 2, 12), window.innerWidth - 12), y: abaixo ? r.bottom + 8 : r.top - 8, abaixo });
      }, atraso);
    };
    const esconder = () => { window.clearTimeout(timer.current); alvo.current = null; setDica(null); };
    const over = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.("[title],[data-tip]");
      if (!el) { if (alvo.current) esconder(); return; }
      if (el !== alvo.current) mostrar(el, 380);
    };
    const focus = (e: FocusEvent) => {
      const el = e.target as Element | null;
      if (el?.matches?.(":focus-visible") && el.matches("[title],[data-tip]")) mostrar(el, 120);
    };
    document.addEventListener("pointerover", over, { passive: true });
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", esconder);
    document.addEventListener("pointerdown", esconder, true);
    document.addEventListener("keydown", esconder, true);
    window.addEventListener("scroll", esconder, true);
    return () => {
      document.removeEventListener("pointerover", over);
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", esconder);
      document.removeEventListener("pointerdown", esconder, true);
      document.removeEventListener("keydown", esconder, true);
      window.removeEventListener("scroll", esconder, true);
      window.clearTimeout(timer.current);
    };
  }, []);

  if (!dica) return null;
  return (
    <div className={`dica ${dica.abaixo ? "abaixo" : ""}`} role="tooltip" style={{ left: dica.x, top: dica.y }}>
      {dica.texto}
    </div>
  );
}
