import { useEffect, useState } from "react";
import { Letters } from "./ui";

const CHAVE = "n1-intro-vista";
const DURACAO = 1500; // até a cortina começar a subir
const SAIDA = 650;

/** Abertura curta: monograma, nome letra a letra, frase e a cortina subindo. Uma vez por abertura do app. */
export function Intro({ onSai }: { onSai?: () => void }) {
  const [fase, setFase] = useState<"on" | "sai" | "fim">(() => {
    try {
      if (sessionStorage.getItem(CHAVE)) return "fim";
    } catch { /* sem storage: mostra mesmo assim */ }
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return "fim";
    return "on";
  });

  useEffect(() => {
    if (fase === "fim") return;
    try { sessionStorage.setItem(CHAVE, "1"); } catch { /* ok */ }
    const t = setTimeout(() => setFase(fase === "on" ? "sai" : "fim"), fase === "on" ? DURACAO : SAIDA);
    return () => clearTimeout(t);
  }, [fase]);

  useEffect(() => {
    if (fase === "sai") onSai?.();
  }, [fase]);

  useEffect(() => {
    if (fase !== "on") return;
    const pular = (e: KeyboardEvent) => e.key === "Escape" && setFase("sai");
    window.addEventListener("keydown", pular);
    return () => window.removeEventListener("keydown", pular);
  }, [fase]);

  if (fase === "fim") return null;

  return (
    <div className={`intro ${fase === "sai" ? "sai" : ""}`} onClick={() => setFase("sai")} aria-hidden="true">
      <div className="intro-centro">
        <svg className="intro-mark" viewBox="0 0 256 256">
          <rect className="im-bg" width="256" height="256" rx="58" />
          <path className="im-n" d="M44 72h32l40 66V72h32v112h-32L76 118v66H44z" />
          <path className="im-1" d="M182 72h30v112h-30V106l-16 6V86z" />
        </svg>
        <div className="intro-nome"><Letters text="N1 Toolbox" start={6} /></div>
        <div className="intro-frase">a ferramenta do <em>N1</em></div>
      </div>
      <div className="intro-linha"><i /></div>
      <div className="intro-pe">Suporte Plugg.to</div>
    </div>
  );
}
