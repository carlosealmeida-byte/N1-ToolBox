/**
 * Barra de status no rodapé da janela, como em aplicativo desktop: as conexões, a versão e a experiência
 * atual, sempre no mesmo lugar e sem ocupar a área de trabalho. Substitui o sinal de conexões da barra
 * superior. No Simplificado mostra só o resumo; no Avançado, cada conexão e as versões.
 */
import { useEffect, useState } from "react";
import { LuArrowLeftRight, LuCommand } from "react-icons/lu";
import { conexoesDe, ROTULO_ESTADO, useSaude } from "../data/saude";
import { statusSyncHub } from "../data/synchub";
import { definirModo, useExperiencia } from "../data/experiencia";
import type { RouteId } from "../app/routes";
import { useToast } from "./ui";

export function BarraStatus({ go, abrirPaleta }: { go: (r: RouteId) => void; abrirPaleta: () => void }) {
  const { modo, avancado } = useExperiencia();
  const conexoes = conexoesDe(useSaude());
  const toast = useToast();
  const [v, setV] = useState<{ app?: string; ext?: string; motor?: string } | null>(null);
  useEffect(() => { statusSyncHub().then((s) => setV(s ? { app: s.versaoApp, ext: s.extensao, motor: s.versao } : null)); }, []);

  const verificando = conexoes.some((c) => c.estado === "verificando");
  const ok = conexoes.filter((c) => c.estado === "ok").length;
  const pior = conexoes.some((c) => c.estado === "erro") ? "erro" : conexoes.some((c) => c.estado === "atencao") ? "atencao" : ok === conexoes.length ? "ok" : "inativo";
  const lista = conexoes.map((c) => `${c.nome}: ${ROTULO_ESTADO[c.estado]}`).join(" · ");
  const trocar = () => {
    const novo = avancado ? "simplificado" : "avancado";
    definirModo(novo);
    toast(`Experiência ${novo === "avancado" ? "Avançada" : "Simplificada"}. Seus dados e configurações continuam iguais.`);
  };

  return (
    <footer className="barra-status" aria-label="Estado do aplicativo">
      <button className="bs-item" onClick={() => go("connections")} title={lista} aria-label={`Conexões: ${lista}`}>
        {avancado
          ? conexoes.map((c) => <span key={c.chave} className="bs-cx"><i className={`pt ${c.estado}`} />{c.nome}</span>)
          : <><i className={`pt ${verificando ? "verificando" : pior}`} />{verificando ? "Verificando conexões…" : ok === conexoes.length ? "Tudo conectado" : `${ok} de ${conexoes.length} conexões`}</>}
      </button>
      {avancado && v?.app && (
        <span className="bs-item bs-info mono" title="Versão do aplicativo, do motor local e da extensão que veio com ele">
          app {v.app} · motor {v.motor ?? "?"}{v.ext ? ` · extensão ${v.ext}` : ""}
        </span>
      )}
      <div className="spacer" />
      <button className="bs-item" onClick={abrirPaleta} title="Buscar ou executar (Ctrl+K)"><LuCommand /> <span>Ctrl K</span></button>
      <button className={`bs-item bs-modo ${modo}`} onClick={trocar} title={`Trocar para o modo ${avancado ? "Simplificado" : "Avançado"} (não apaga nada)`}>
        <LuArrowLeftRight /> <span>{avancado ? "Avançado" : "Simplificado"}</span>
      </button>
    </footer>
  );
}
