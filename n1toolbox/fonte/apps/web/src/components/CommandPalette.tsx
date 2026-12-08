import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { IconType } from "react-icons";
import {
  LuCornerDownLeft, LuFileClock, LuFolderSearch, LuMoon, LuPanelLeft, LuPlus, LuRefreshCw, LuSearch, LuSettings, LuSun,
} from "react-icons/lu";
import { MODULES, TOOLS, type RouteId } from "../app/routes";
import { lerSessoes, pedirInvestigacoes, pedirSessao } from "../data/sessoes-analise";
import { haQuanto } from "../modules/dashboard/Dashboard";
import { Kbd } from "./ui";

interface Comando {
  id: string;
  grupo: "Ações" | "Análises recentes" | "Módulos" | "Ferramentas" | "Configurações";
  titulo: string;
  detalhe?: string;
  icon: IconType;
  atalho?: string[];
  /** texto extra que também entra na busca (descrição, número do chamado…) */
  chaves?: string;
  executar: () => void;
}

const normal = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Pontua o comando: começo do título vale mais; todas as palavras digitadas precisam aparecer. */
function pontos(c: Comando, q: string): number {
  if (!q) return 1;
  const titulo = normal(c.titulo);
  const tudo = `${titulo} ${normal(c.detalhe ?? "")} ${normal(c.chaves ?? "")} ${normal(c.grupo)}`;
  const partes = q.split(/\s+/).filter(Boolean);
  if (!partes.every((p) => tudo.includes(p))) return 0;
  return 1 + (titulo.startsWith(partes[0]) ? 4 : 0) + (titulo.includes(q) ? 2 : 0) + partes.filter((p) => titulo.includes(p)).length;
}

const ORDEM: Comando["grupo"][] = ["Ações", "Análises recentes", "Módulos", "Ferramentas", "Configurações"];

export function CommandPalette({ aberta, fechar, go, rota, tema, alternarTema, alternarMenu, verificarConexoes }: {
  aberta: boolean; fechar: () => void; go: (r: RouteId) => void; rota: RouteId;
  tema: "light" | "dark"; alternarTema: () => void; alternarMenu: () => void; verificarConexoes: () => void;
}) {
  const [q, setQ] = useState("");
  const [ativo, setAtivo] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const voltarFoco = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!aberta) return;
    voltarFoco.current = document.activeElement as HTMLElement | null;
    setQ(""); setAtivo(0);
    return () => { voltarFoco.current?.focus?.(); };
  }, [aberta]);

  const comandos = useMemo<Comando[]>(() => {
    if (!aberta) return [];
    const ir = (r: RouteId) => () => go(r);
    const sessoes = lerSessoes().slice(0, 8);
    return [
      { id: "nova", grupo: "Ações", titulo: "Nova investigação", detalhe: "Abre a Análise de Chamados em branco", icon: LuPlus, atalho: ["Alt", "N"], chaves: "nova analise chamado novo",
        executar: () => pedirSessao("nova", go) },
      { id: "invs", grupo: "Ações", titulo: "Ver investigações", detalhe: "Evidências e relatórios técnicos", icon: LuFolderSearch, chaves: "investigacoes evidencias relatorio",
        executar: () => pedirInvestigacoes(go) },
      { id: "conexoes", grupo: "Ações", titulo: "Verificar conexões agora", detalhe: "Motor, extensão, Salesforce, Jira e Status da Plugg.to", icon: LuRefreshCw, chaves: "saude integracoes status",
        executar: verificarConexoes },
      { id: "tema", grupo: "Ações", titulo: tema === "dark" ? "Usar tema claro" : "Usar tema escuro", icon: tema === "dark" ? LuSun : LuMoon, chaves: "tema aparencia escuro claro", executar: alternarTema },
      { id: "menu", grupo: "Ações", titulo: "Recolher ou expandir o menu", icon: LuPanelLeft, atalho: ["Ctrl", "B"], chaves: "sidebar menu lateral", executar: alternarMenu },
      ...sessoes.map<Comando>((s) => ({
        id: `s-${s.id}`, grupo: "Análises recentes", titulo: s.entrada.assunto || s.entrada.descricao.split("\n")[0].slice(0, 80) || "(sem assunto)",
        detalhe: [s.entrada.numero || "sem nº", s.concluida ? "concluída" : `checklist ${s.progresso.resolvidos}/${s.progresso.total}`, haQuanto(s.atualizadaEm)].join(" · "),
        icon: LuFileClock, chaves: `${s.entrada.numero} ${s.tipo} ${s.entrada.conta}`, executar: () => pedirSessao(s.id, go),
      })),
      ...MODULES.filter((m) => m.id !== "settings").map<Comando>((m) => ({ id: m.id, grupo: "Módulos", titulo: m.label, detalhe: m.description || "Ponto de partida do trabalho", icon: m.icon, executar: ir(m.id) })),
      ...TOOLS.map<Comando>((m) => ({ id: m.id, grupo: "Ferramentas", titulo: m.label, detalhe: m.description, icon: m.icon, executar: ir(m.id) })),
      { id: "settings", grupo: "Configurações", titulo: "Configurações", detalhe: "Integrações, extensão, token do Jira, aparência e saúde", icon: LuSettings, chaves: "preferencias token jira extensao saude perfil", executar: ir("settings") },
    ];
  }, [aberta, go, rota, tema, alternarTema, alternarMenu, verificarConexoes]);

  const filtrados = useMemo(() => {
    const nq = normal(q.trim());
    const r = comandos.map((c) => ({ c, p: pontos(c, nq) })).filter((x) => x.p > 0);
    if (nq) r.sort((a, b) => b.p - a.p || ORDEM.indexOf(a.c.grupo) - ORDEM.indexOf(b.c.grupo));
    return r.map((x) => x.c);
  }, [comandos, q]);

  useEffect(() => { setAtivo(0); }, [q]);
  useEffect(() => {
    lista.current?.querySelector<HTMLElement>(`[data-i="${ativo}"]`)?.scrollIntoView({ block: "nearest" });
  }, [ativo]);

  if (!aberta) return null;

  const executar = (c?: Comando) => { if (!c) return; fechar(); c.executar(); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setAtivo((i) => Math.min(i + 1, filtrados.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setAtivo((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Home") { e.preventDefault(); setAtivo(0); }
    else if (e.key === "End") { e.preventDefault(); setAtivo(filtrados.length - 1); }
    else if (e.key === "Enter") { e.preventDefault(); executar(filtrados[ativo]); }
    else if (e.key === "Escape") { e.preventDefault(); fechar(); }
    else if (e.key === "Tab") e.preventDefault(); // o foco fica no campo; a lista anda pelas setas
  };

  // agrupa mantendo a ordem do resultado (com busca, a ordem é por relevância e os grupos seguem o 1º item de cada)
  const grupos: { g: string; itens: { c: Comando; i: number }[] }[] = [];
  filtrados.forEach((c, i) => {
    const g = grupos.find((x) => x.g === c.grupo);
    if (g) g.itens.push({ c, i }); else grupos.push({ g: c.grupo, itens: [{ c, i }] });
  });
  const ativoId = filtrados[ativo] ? `cmd-${filtrados[ativo].id}` : undefined;

  return (
    <div className="cmdk-back" onMouseDown={(e) => { if (e.target === e.currentTarget) fechar(); }}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Buscar ou executar">
        <div className="cmdk-campo">
          <LuSearch />
          <input ref={input} autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder="Buscar módulo, ferramenta, chamado ou ação…"
            role="combobox" aria-expanded="true" aria-controls="cmdk-lista" aria-activedescendant={ativoId} aria-autocomplete="list" spellCheck={false} />
          <Kbd>Esc</Kbd>
        </div>
        <div className="cmdk-lista" id="cmdk-lista" role="listbox" ref={lista}>
          {filtrados.length === 0 && (
            <div className="cmdk-vazio">Nada encontrado para “{q}”. Tente o número do chamado, o nome de um módulo ou “nova”.</div>
          )}
          {grupos.map(({ g, itens }) => (
            <div key={g} role="group" aria-label={g}>
              <div className="cmdk-grupo">{g}</div>
              {itens.map(({ c, i }) => (
                <div key={c.id} id={`cmd-${c.id}`} data-i={i} role="option" aria-selected={i === ativo}
                  className={`cmdk-item ${i === ativo ? "on" : ""}`} onMouseMove={() => i !== ativo && setAtivo(i)} onClick={() => executar(c)}>
                  <span className="cmdk-ic"><c.icon /></span>
                  <span className="cmdk-txt"><b>{c.titulo}</b>{c.detalhe && <small>{c.detalhe}</small>}</span>
                  {c.atalho ? <span className="cmdk-kbd">{c.atalho.map((k) => <Kbd key={k}>{k}</Kbd>)}</span>
                    : i === ativo ? <LuCornerDownLeft className="cmdk-enter" /> : null}
                </div>
              ))}
            </div>
          ))}
        </div>
        <div className="cmdk-pe">
          <span><Kbd>↑</Kbd><Kbd>↓</Kbd> navegar</span>
          <span><Kbd>Enter</Kbd> abrir</span>
          <span><Kbd>Esc</Kbd> fechar</span>
          <Dica>{filtrados.length} {filtrados.length === 1 ? "resultado" : "resultados"}</Dica>
        </div>
      </div>
    </div>
  );
}

function Dica({ children }: { children: ReactNode }) { return <span style={{ marginLeft: "auto" }}>{children}</span>; }
