/**
 * Command Palette (Ctrl+K): encontra casos (análises e investigações do motor), artigos, telas e ferramentas,
 * reconhece o que foi colado (número de chamado, link do Jira/Salesforce, pedido/SKU) e executa ações reais.
 * Prefixos: # casos · > ações · ? artigos · / telas. A lógica pura fica em packages/core/paleta.ts.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { IconType } from "react-icons";
import {
  LuBookOpen, LuCornerDownLeft, LuExternalLink, LuFileClock, LuFolderSearch, LuMoon, LuPanelLeft, LuPlus, LuRefreshCw, LuSearch, LuSun, LuArrowLeftRight, LuRocket, LuZap, LuStar, LuRepeat2,
} from "react-icons/lu";
import { ALL_ROUTES, MENU, TOOLS, type RouteId } from "../app/routes";
import { alternarFixado, useFixados } from "../data/favoritos";
import { abrirLauncher, definirModo, lerModo } from "../data/experiencia";
import { criarSessaoRapida, lerSessoes, pedirInvestigacoes, pedirSessao, sessaoDoChamado } from "../data/sessoes-analise";
import { listarInvestigacoes } from "../data/investigacoes";
import { extensaoDisponivel } from "../data/extension";
import { pedirProblema, useProblemas } from "../data/problemas";
import { SITUACOES_PROBLEMA } from "../../../../packages/core/problemas";
import { useBaseConhecimento } from "../data/base-conhecimento";
import { uid } from "../data/storage";
import { haQuanto } from "../modules/dashboard/Dashboard";
import { ABRIR } from "../modules/investigations/Investigacoes";
import { ABRIR_ARTIGO, HELP_ARTICLES } from "../modules/knowledge/Knowledge";
import { searchKb } from "../../../../packages/core/knowledge";
import { SITUACOES, type Investigacao } from "../../../../packages/core/investigacao";
import { lerPrefixo, pontuar, PREFIXOS, reconhecer, type ModoPaleta } from "../../../../packages/core/paleta";
import { Kbd } from "./ui";

type Grupo = "Para o que você colou" | "Fixados" | "Ações" | "Casos" | "Recorrências" | "Artigos" | "Telas" | "Ferramentas";

interface Comando {
  id: string; grupo: Grupo; titulo: string; detalhe?: string; icon: IconType; atalho?: string[];
  /** texto extra que também entra na busca (descrição, número do chamado, pedido, SKU…) */
  chaves?: string;
  /** já ordenado por outra regra (colado, artigos): não passa pela pontuação de novo */
  fixo?: number;
  executar: () => void;
}

const ORDEM: Grupo[] = ["Para o que você colou", "Fixados", "Ações", "Casos", "Recorrências", "Artigos", "Telas", "Ferramentas"];
const DO_MODO: Record<ModoPaleta, Grupo[]> = {
  tudo: ORDEM, casos: ["Para o que você colou", "Casos", "Recorrências"], acoes: ["Ações"], artigos: ["Artigos"], telas: ["Fixados", "Telas", "Ferramentas"],
};

export function CommandPalette({ aberta, fechar, go, rota, tema, alternarTema, alternarMenu, verificarConexoes }: {
  aberta: boolean; fechar: () => void; go: (r: RouteId) => void; rota: RouteId;
  tema: "light" | "dark"; alternarTema: () => void; alternarMenu: () => void; verificarConexoes: () => void;
}) {
  const [q, setQ] = useState("");
  const [ativo, setAtivo] = useState(0);
  const [invs, setInvs] = useState<Investigacao[]>([]);
  const [ext, setExt] = useState(false);
  const base = useBaseConhecimento();
  const fixados = useFixados();
  const problemas = useProblemas();
  const lista = useRef<HTMLDivElement>(null);
  const voltarFoco = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!aberta) return;
    voltarFoco.current = document.activeElement as HTMLElement | null;
    setQ(""); setAtivo(0);
    let vivo = true;
    // investigações do motor e a extensão: se não responderem, a paleta segue com o que é local
    listarInvestigacoes().then((l) => { if (vivo && Array.isArray(l)) setInvs(l); }).catch(() => {});
    extensaoDisponivel().then((e) => { if (vivo) setExt(e); }).catch(() => {});
    return () => { vivo = false; voltarFoco.current?.focus?.(); };
  }, [aberta]);

  const { modo, termo } = lerPrefixo(q);
  const rec = useMemo(() => reconhecer(termo), [termo]);

  const comandos = useMemo<Comando[]>(() => {
    if (!aberta) return [];
    const ir = (r: RouteId) => () => go(r);
    const abrirInv = (i: Investigacao) => () => { try { window.sessionStorage.setItem(ABRIR, i.id); } catch { /* sem sessionStorage */ } pedirInvestigacoes(go); };
    const sessoes = lerSessoes();
    const numerosSessoes = new Set(sessoes.map((s) => s.entrada.numero.trim()).filter(Boolean));
    const cmds: Comando[] = [];
    const colado: Grupo = "Para o que você colou";

    // o que foi colado vira ação direta
    if (rec?.tipo === "chamado") {
      const s = sessaoDoChamado(rec.numero);
      const inv = invs.find((i) => i.chamado.trim() === rec.numero);
      if (s) cmds.push({ id: "rec-retomar", grupo: colado, titulo: `Retomar a análise do chamado #${rec.numero}`, detalhe: `Atualizada ${haQuanto(s.atualizadaEm)}`, icon: LuFileClock, fixo: 99, executar: () => pedirSessao(s.id, go) });
      else cmds.push({ id: "rec-iniciar", grupo: colado, titulo: `Iniciar investigação do chamado #${rec.numero}`, detalhe: "Abre a análise com este número", icon: LuPlus, fixo: 99,
        executar: () => pedirSessao(criarSessaoRapida(rec.numero, "", uid), go) });
      if (!s && ext) cmds.push({ id: "rec-consultar", grupo: colado, titulo: `Consultar #${rec.numero} no Salesforce`, detalhe: "Lê assunto, status e histórico com a sua sessão (só leitura)", icon: LuSearch, fixo: 98,
        executar: () => pedirSessao(criarSessaoRapida(rec.numero, "", uid), go, { consultar: true }) });
      if (inv) cmds.push({ id: "rec-inv", grupo: colado, titulo: `Abrir a investigação do chamado #${rec.numero}`, detalhe: `${SITUACOES[inv.situacao]} · ${inv.evidencias.length} ${inv.evidencias.length === 1 ? "evidência" : "evidências"}`, icon: LuFolderSearch, fixo: s ? 97 : 100, executar: abrirInv(inv) });
    } else if (rec?.tipo === "url" && rec.origem !== "outra") {
      const url = rec.url;
      cmds.push({ id: "rec-url", grupo: colado, titulo: `Abrir no ${rec.origem === "jira" ? "Jira" : "Salesforce"}`, detalhe: url, icon: LuExternalLink, fixo: 99,
        executar: () => { window.open(url, "_blank", "noopener,noreferrer"); } });
    }

    cmds.push(
      { id: "nova", grupo: "Ações", titulo: "Nova investigação", detalhe: "Abre a análise em branco", icon: LuPlus, atalho: ["Alt", "N"], chaves: "nova analise chamado novo iniciar", executar: () => pedirSessao("nova", go) },
      { id: "recorrencias", grupo: "Ações", titulo: "Abrir Recorrências", detalhe: "Problemas que se repetem, frequência e agrupamentos para conferir", icon: LuRepeat2, atalho: ["Alt", "R"], chaves: "recorrencias problemas repetidos incidentes frequencia tendencia", executar: () => go("diagnostics") },
      { id: "invs", grupo: "Ações", titulo: "Ver investigações", detalhe: "Evidências e relatórios técnicos", icon: LuFolderSearch, chaves: "investigacoes evidencias relatorio historico", executar: () => pedirInvestigacoes(go) },
      { id: "conexoes", grupo: "Ações", titulo: "Verificar conexões agora", detalhe: "Motor, extensão, Salesforce, Jira e Status da Plugg.to", icon: LuRefreshCw, chaves: "saude integracoes status", executar: verificarConexoes },
      { id: "tema", grupo: "Ações", titulo: tema === "dark" ? "Usar tema claro" : "Usar tema escuro", icon: tema === "dark" ? LuSun : LuMoon, chaves: "tema aparencia escuro claro", executar: alternarTema },
      { id: "menu", grupo: "Ações", titulo: "Recolher ou expandir o menu", icon: LuPanelLeft, atalho: ["Ctrl", "B"], chaves: "sidebar menu lateral", executar: alternarMenu },
      { id: "modo", grupo: "Ações", titulo: lerModo() === "avancado" ? "Usar a experiência Simplificada" : "Usar a experiência Avançada",
        detalhe: "Troca o menu e a tela inicial. Não apaga nada.", icon: LuArrowLeftRight, chaves: "modo experiencia simplificado avancado simples completo menu",
        executar: () => definirModo(lerModo() === "avancado" ? "simplificado" : "avancado") },
      ...(rota !== "dashboard" ? [{ id: "fixar", grupo: "Ações" as const, titulo: fixados.includes(rota) ? "Desafixar esta tela" : "Fixar esta tela",
        detalhe: `${ALL_ROUTES.find((r) => r.id === rota)?.label ?? ""} · aparece em Fixados (menu e Início do Simplificado)`, icon: LuStar, chaves: "fixar favorito estrela atalho",
        executar: () => alternarFixado(rota) }] : []),
      { id: "launcher", grupo: "Ações", titulo: "Abrir o Launcher", detalhe: "Tela de entrada: experiência e início rápido", icon: LuRocket, chaves: "launcher inicio entrada abertura", executar: abrirLauncher },
    );

    // casos: todas as análises guardadas e as investigações do motor (as do mesmo chamado só aparecem quando a busca é por pedido/SKU)
    for (const s of sessoes) {
      const e = s.entrada;
      cmds.push({ id: `s-${s.id}`, grupo: "Casos", titulo: `${e.numero ? `#${e.numero} ` : ""}${e.assunto || e.descricao.split("\n")[0].slice(0, 80) || "(sem assunto)"}`,
        detalhe: [s.concluida ? "concluída" : `checklist ${s.progresso.resolvidos}/${s.progresso.total}`, s.tipo, haQuanto(s.atualizadaEm)].filter(Boolean).join(" · "),
        icon: LuFileClock, chaves: [e.numero, s.tipo, e.conta, e.seller, e.descricao.slice(0, 600), e.historico.join(" ").slice(0, 300)].filter(Boolean).join(" "),
        executar: () => pedirSessao(s.id, go) });
    }
    for (const i of invs) {
      if (i.chamado.trim() && numerosSessoes.has(i.chamado.trim()) && rec?.tipo !== "termo" && rec?.tipo !== "jira") continue;
      cmds.push({ id: `i-${i.id}`, grupo: "Casos", titulo: `${i.chamado ? `#${i.chamado} ` : ""}${i.problema || i.descricao.split("\n")[0].slice(0, 80) || "(sem resumo)"}`,
        detalhe: ["investigação", SITUACOES[i.situacao].toLowerCase(), i.marketplace, haQuanto(i.atualizadaEm || i.criadaEm)].filter(Boolean).join(" · "),
        icon: LuFolderSearch, chaves: [i.chamado, i.seller, i.marketplace, i.categoria, i.identificadores, i.descricao.slice(0, 600), i.evidencias.map((x) => x.titulo).join(" ")].join(" "),
        executar: abrirInv(i) });
    }

    // recorrências: problemas registrados (título, critérios e chamados vinculados entram na busca)
    for (const p of problemas) {
      cmds.push({ id: `p-${p.id}`, grupo: "Recorrências", titulo: p.titulo,
        detalhe: [SITUACOES_PROBLEMA[p.situacao].toLowerCase(), p.criterios.map((k) => k.valor).join(" + "), `${p.notas.length} registros`].filter(Boolean).join(" · "),
        icon: LuRepeat2, chaves: [p.descricao, p.criterios.map((k) => k.valor).join(" "), p.incluidos.join(" "), p.causaConfirmada].join(" "),
        executar: () => pedirProblema(p.id, go) });
    }

    // artigos: a mesma busca da Base de Conhecimento (só com termo)
    if (termo.length >= 3 && (modo === "tudo" || modo === "artigos")) {
      const ativos = [...base.items, ...HELP_ARTICLES].filter((a) => a.status === "aprovado" || a.status === "revisao");
      searchKb(ativos, termo, modo === "artigos" ? 12 : 5).forEach((h, n) => cmds.push({
        id: `a-${h.article.id}`, grupo: "Artigos", titulo: h.article.title,
        detalhe: `${h.article.sourceName}${h.article.source === "central-ajuda" ? " · abre a Central de Ajuda" : ""}`, icon: LuBookOpen, fixo: 50 - n,
        executar: () => {
          if (h.article.url && h.article.source === "central-ajuda") { window.open(h.article.url, "_blank", "noopener,noreferrer"); return; }
          try { window.sessionStorage.setItem(ABRIR_ARTIGO, h.article.id); } catch { /* sem sessionStorage */ }
          go("knowledge");
        },
      }));
    }

    for (const m of MENU.filter((x) => x.grupo !== "Ferramentas")) cmds.push({ id: m.id, grupo: "Telas", titulo: m.label, detalhe: [m.grupo, m.description].filter(Boolean).join(" · "), icon: m.icon, executar: ir(m.id) });
    cmds.push({ id: "tools", grupo: "Telas", titulo: "Ferramentas e módulos", detalhe: "Tudo o que o N1 Toolbox faz, por assunto", icon: LuZap, executar: ir("tools") });
    for (const id of fixados) {
      const r = ALL_ROUTES.find((x) => x.id === id);
      if (r) cmds.push({ id: `fx-${r.id}`, grupo: "Fixados", titulo: r.label, detalhe: r.description, icon: r.icon, executar: ir(r.id) });
    }
    for (const t of TOOLS) cmds.push({ id: t.id, grupo: "Ferramentas", titulo: t.label, detalhe: t.description, icon: t.icon, executar: ir(t.id) });
    return cmds;
  }, [aberta, go, rota, tema, alternarTema, alternarMenu, verificarConexoes, invs, ext, base.items, rec, termo, modo, fixados, problemas]);

  const filtrados = useMemo(() => {
    const grupos = DO_MODO[modo];
    const r = comandos.filter((c) => grupos.includes(c.grupo))
      .map((c) => ({ c, p: c.fixo ?? pontuar(c.titulo, `${c.detalhe ?? ""} ${c.chaves ?? ""}`, termo) }))
      .filter((x) => x.p > 0);
    const porGrupo = (a: { c: Comando }, b: { c: Comando }) => ORDEM.indexOf(a.c.grupo) - ORDEM.indexOf(b.c.grupo);
    if (!termo) {
      // sem termo: ações, os 6 casos mais recentes e as telas
      const casos = r.filter((x) => x.c.grupo === "Casos").slice(0, 6);
      return [...r.filter((x) => x.c.grupo !== "Casos" && x.c.grupo !== "Artigos"), ...casos].sort(porGrupo).map((x) => x.c);
    }
    // com termo: o que foi colado primeiro, depois por relevância (fixados já aparecem como Telas/Ferramentas)
    const semFixados = r.filter((x) => x.c.grupo !== "Fixados");
    r.length = 0; r.push(...semFixados);
    r.sort((a, b) => (a.c.grupo === ORDEM[0] ? 0 : 1) - (b.c.grupo === ORDEM[0] ? 0 : 1) || b.p - a.p || porGrupo(a, b));
    return r.slice(0, 40).map((x) => x.c);
  }, [comandos, termo, modo]);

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

  // agrupa mantendo a ordem do resultado
  const grupos: { g: string; itens: { c: Comando; i: number }[] }[] = [];
  filtrados.forEach((c, i) => {
    const g = grupos.find((x) => x.g === c.grupo);
    if (g) g.itens.push({ c, i }); else grupos.push({ g: c.grupo, itens: [{ c, i }] });
  });
  const ativoId = filtrados[ativo] ? `cmd-${filtrados[ativo].id}` : undefined;
  const escopo = PREFIXOS.find((p) => p.modo === modo);

  return (
    <div className="cmdk-back" onMouseDown={(e) => { if (e.target === e.currentTarget) fechar(); }}>
      <div className="cmdk" role="dialog" aria-modal="true" aria-label="Buscar ou executar">
        <div className="cmdk-campo">
          <LuSearch />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} placeholder="Chamado, pedido, SKU, artigo, tela ou ação…"
            role="combobox" aria-expanded="true" aria-controls="cmdk-lista" aria-activedescendant={ativoId} aria-autocomplete="list" spellCheck={false} />
          {escopo && <span className="cmdk-escopo">só {escopo.nome}</span>}
          <Kbd>Esc</Kbd>
        </div>
        <div className="cmdk-lista" id="cmdk-lista" role="listbox" ref={lista}>
          {filtrados.length === 0 && (
            <div className="cmdk-vazio">
              {modo === "artigos" && termo.length < 3 ? "Digite ao menos 3 letras para buscar nos artigos."
                : `Nada encontrado para “${termo}”${escopo ? ` em ${escopo.nome}` : ""}. Um número de chamado abre ou inicia a análise; pedido e SKU são procurados nos casos guardados.`}
            </div>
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
          {PREFIXOS.map((p) => (
            <button key={p.prefixo} type="button" className={`cmdk-pref ${modo === p.modo ? "on" : ""}`} onMouseDown={(e) => e.preventDefault()}
              onClick={() => setQ(modo === p.modo ? termo : `${p.prefixo}${termo}`)} title={modo === p.modo ? "Voltar a buscar em tudo" : `Buscar só em ${p.nome}`}>
              <Kbd>{p.prefixo}</Kbd> {p.nome}
            </button>
          ))}
          <span className="cmdk-conta">{filtrados.length} {filtrados.length === 1 ? "resultado" : "resultados"}</span>
        </div>
      </div>
    </div>
  );
}
