/**
 * Launcher: a porta de entrada do N1 Toolbox. Aparece ao abrir o app (uma vez por janela, desligável) e
 * pelo logo/Command Palette. Não é vitrine: escolhe a experiência, começa um caso ou retoma o último.
 *
 * Padrões vindos da pesquisa (Mobbin, dez/2026): seletor de modo com a ação principal logo abaixo,
 * entrada por teclado (Enter entra, setas trocam o modo) e a linha de estado no rodapé, como nas
 * ferramentas desktop (Postman), em vez de cards de indicador.
 */
import { useEffect, useRef, useState } from "react";
import { LuArrowRight, LuCheck, LuCornerDownLeft, LuHistory, LuMoon, LuSettings, LuSun, LuRepeat2 } from "react-icons/lu";
import { DIFERENCAS, MODOS, type Modo } from "../../../../packages/core/experiencia";
import { definirModo, marcarLauncherVisto, useExperiencia } from "../data/experiencia";
import { conexoesDe, ROTULO_ESTADO, useSaude } from "../data/saude";
import { criarSessaoRapida, lerSessoes, pedirSessao } from "../data/sessoes-analise";
import { statusSyncHub } from "../data/synchub";
import { uid, useSetting } from "../data/storage";
import type { RouteId } from "../app/routes";
import { Kbd } from "./ui";
import { useDemo, useProblemas } from "../data/problemas";
import { MarcaN1 } from "./Marca";

function saudacao() {
  const h = new Date().getHours();
  return h < 5 ? "Boa noite" : h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

/** Esquema do layout de cada modo: o que muda na tela, desenhado (não é foto). */
export function EsquemaModo({ modo }: { modo: Modo }) {
  const avancado = modo === "avancado";
  const linhas = avancado ? [10, 16, 22, 32, 38, 44, 50, 60, 66] : [12, 20, 28, 36, 44];
  const x = avancado ? 36 : 32;
  return (
    <svg className="esquema" viewBox="0 0 120 76" aria-hidden="true">
      <rect x="0.5" y="0.5" width="119" height="75" rx="5" className="es-moldura" />
      <path d={`M0.5 5.5a5 5 0 0 1 5-5H${avancado ? 30 : 26}v75H5.5a5 5 0 0 1-5-5z`} className="es-menu" />
      {linhas.map((y, i) => <rect key={y} x="6" y={y} width={i === 1 ? 16 : avancado ? 18 : 14} height="2.5" rx="1.2" className={i === 1 ? "es-ativo" : "es-linha"} />)}
      {avancado && [28, 56].map((y) => <rect key={y} x="6" y={y} width="8" height="1.6" rx="0.8" className="es-grupo" />)}
      <rect x={x} y="8" width={avancado ? 40 : 56} height="5" rx="2" className="es-titulo" />
      <rect x={x} y="19" width={avancado ? 52 : 82} height="9" rx="2" className="es-acao" />
      {[34, 41, 48, 55].map((y) => <rect key={y} x={x} y={y} width={avancado ? 52 : 82} height="3" rx="1.5" className="es-linha" />)}
      {avancado && <>
        <rect x="93" y="8" width="21" height="52" rx="2" className="es-lado" />
        <path d="M30 68h89.5v2.5a5 5 0 0 1-5 5H30z" className="es-status" />
        {[36, 41, 46, 51, 56].map((cx) => <circle key={cx} cx={cx} cy="71.8" r="1.3" className="es-pt" />)}
      </>}
    </svg>
  );
}

/** As duas experiências lado a lado (Launcher e Configurações). */
export function EscolhaModo({ modo, onEscolher, compacta }: { modo: Modo; onEscolher: (m: Modo) => void; compacta?: boolean }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const mover = (e: React.KeyboardEvent, i: number) => {
    if (!["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    const j = (i + 1) % MODOS.length;
    onEscolher(MODOS[j].id); refs.current[j]?.focus();
  };
  return (
    <div className={`modos ${compacta ? "compacta" : ""}`} role="radiogroup" aria-label="Experiência">
      {MODOS.map((m, i) => {
        const on = modo === m.id;
        return (
          <button key={m.id} ref={(el) => { refs.current[i] = el; }} role="radio" aria-checked={on} tabIndex={on ? 0 : -1}
            className={`modo ${m.id} ${on ? "on" : ""}`} onClick={() => onEscolher(m.id)} onKeyDown={(e) => mover(e, i)}>
            <EsquemaModo modo={m.id} />
            <span className="modo-txt">
              <span className="modo-nome">{m.nome}<span className="modo-marca" aria-hidden="true">{on && <LuCheck />}</span></span>
              <span className="modo-resumo">{m.resumo}</span>
              {!compacta && <ul>{m.itens.map((x) => <li key={x}>{x}</li>)}</ul>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function Launcher({ go, onEntrar, tema, alternarTema }: {
  go: (r: RouteId) => void; onEntrar: () => void; tema: "light" | "dark"; alternarTema: () => void;
}) {
  const { modo, aoAbrir, definirLauncherAoAbrir } = useExperiencia();
  const [name] = useSetting("profile.name", "");
  const conexoes = conexoesDe(useSaude());
  const [versao, setVersao] = useState("");
  const [numero, setNumero] = useState("");
  const [abertas] = useState(() => lerSessoes().filter((s) => !s.concluida).slice(0, 3));
  const campo = useRef<HTMLInputElement>(null);
  const demo = useDemo();
  const ativos = useProblemas().filter((p) => p.situacao !== "resolvido").length;
  useEffect(() => { statusSyncHub().then((s) => setVersao(s?.versaoApp ?? "")); }, []);
  useEffect(() => { campo.current?.focus(); }, []);

  const sair = (depois?: () => void) => { marcarLauncherVisto(); onEntrar(); depois?.(); };
  // Entra na última tela usada (o app reabre nela); o Início fica a um clique no menu.
  const entrar = () => sair();
  const iniciar = () => sair(() => pedirSessao(numero.trim() ? criarSessaoRapida(numero, "", uid) : "nova", go));

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); entrar(); }
      else if (e.key === "Enter" && (e.target as HTMLElement)?.getAttribute?.("role") === "radio") { e.preventDefault(); entrar(); }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  const primeiro = name.trim().split(/\s+/)[0];
  const ok = conexoes.filter((c) => c.estado === "ok").length;

  return (
    <div className="launcher" role="dialog" aria-modal="true" aria-labelledby="la-tit">
      <header className="la-topo">
        <span className="la-marca"><MarcaN1 /><b>N1 Toolbox</b>{versao && <small className="mono">{versao === "dev" ? "dev" : `v${versao}`}</small>}</span>
        <div className="spacer" />
        <button className="la-icone" onClick={alternarTema} title={tema === "dark" ? "Usar tema claro" : "Usar tema escuro"}>{tema === "dark" ? <LuSun /> : <LuMoon />}</button>
        <button className="la-icone" onClick={() => sair(() => go("settings"))} title="Configurações"><LuSettings /></button>
      </header>

      <main className="la-centro">
        <p className="la-eyebrow mono"><i aria-hidden="true" />Suporte N1 · Plugg.to</p>
        <h1 id="la-tit">{saudacao()}{primeiro ? `, ${primeiro}` : ""}.<span>Como você quer trabalhar hoje?</span></h1>

        <div className="la-modo">
          <EscolhaModo modo={modo} onEscolher={definirModo} compacta />
          <table className="la-dif" aria-label="O que muda entre os modos">
            <thead><tr><th scope="col"><span className="sr">Aspecto</span></th>{MODOS.map((m) => <th key={m.id} scope="col" className={modo === m.id ? "on" : ""}>{m.nome}</th>)}</tr></thead>
            <tbody>{DIFERENCAS.map((d) => (
              <tr key={d.aspecto}><th scope="row">{d.aspecto}</th>
                <td className={modo === "simplificado" ? "on" : ""}>{d.simplificado}</td><td className={modo === "avancado" ? "on" : ""}>{d.avancado}</td></tr>
            ))}</tbody>
          </table>
          <p className="la-nota">Os dois modos têm todas as funções; muda só a organização. Dá para trocar depois em Configurações ou pela barra de status.</p>
        </div>

        <div className="la-comecar">
          <label className="la-campo" htmlFor="la-num">
            <span className="mono" aria-hidden="true">#</span>
            <input id="la-num" ref={campo} className="mono" value={numero} inputMode="numeric" autoComplete="off"
              placeholder="número do chamado (opcional)" onChange={(e) => setNumero(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (numero.trim()) iniciar(); else entrar(); } }} />
          </label>
          {numero.trim()
            ? <button className="btn primary big" onClick={iniciar}>Analisar chamado <LuCornerDownLeft /></button>
            : <button className="btn primary big" onClick={entrar}>Entrar <LuCornerDownLeft /></button>}
        </div>
        <div className="la-atalhos">
          {abertas.map((ultima, i) => (
            <button key={ultima.id} className="la-link" onClick={() => sair(() => pedirSessao(ultima.id, go))}>
              <LuHistory /> <span>{i === 0 ? "Continuar" : "Retomar"} {ultima.entrada.numero ? <b className="mono">#{ultima.entrada.numero}</b> : "análise sem número"}</span>
              <small>{ultima.entrada.assunto || ultima.entrada.descricao.split("\n")[0].slice(0, 60)}</small><LuArrowRight className="la-seta" />
            </button>
          ))}
          <button className="la-link" onClick={() => sair(() => pedirSessao("nova", go))}><LuArrowRight /> <span>Nova análise em branco</span></button>
          {!demo && ativos > 0 && (
            <button className="la-link" onClick={() => sair(() => go("diagnostics"))}><LuRepeat2 /> <span>Recorrências</span>
              <small>{ativos} {ativos === 1 ? "problema ativo" : "problemas ativos"}</small><LuArrowRight className="la-seta" /></button>
          )}
        </div>
      </main>

      <footer className="la-pe">
        <button className="la-cx" onClick={() => sair(() => go("connections"))} title={conexoes.map((c) => `${c.nome}: ${ROTULO_ESTADO[c.estado]}`).join(" · ")}>
          {conexoes.map((c) => <span key={c.chave} className="la-cx-item"><i className={`pt ${c.estado}`} />{c.nome}</span>)}
          <small className="mono">{ok}/{conexoes.length}</small>
        </button>
        <div className="spacer" />
        <label className="check la-ao-abrir"><input type="checkbox" checked={aoAbrir} onChange={(e) => definirLauncherAoAbrir(e.target.checked)} /> Mostrar ao abrir</label>
        <span className="la-dica"><Kbd>Enter</Kbd> entra <Kbd>Esc</Kbd> fecha</span>
      </footer>
    </div>
  );
}
