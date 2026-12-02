import { useCallback, useEffect, useMemo, useState } from "react";
import {
  LuArrowDown, LuArrowUp, LuBookOpen, LuCircleCheck, LuCircleMinus, LuCircleX, LuDownload, LuExternalLink, LuFileInput, LuListChecks,
  LuLoader, LuPencil, LuPlay, LuPlus, LuTrash2, LuUpload,
} from "react-icons/lu";
import { Notice, PageHeader, useToast } from "../../components/ui";
import { uid } from "../../data/storage";
import { baseAtual, useBaseConhecimento } from "../../data/base-conhecimento";
import {
  apagarProcedimento, exportarArquivo, importarProcedimentos, listarInvestigacoes, listarProcedimentos, salvarInvestigacao, salvarProcedimento,
} from "../../data/investigacoes";
import { CANAIS, CATEGORIAS, type Investigacao } from "../../../../../packages/core/investigacao";
import {
  novoProcedimento, paraInvestigacao, passosDoTexto, progresso, RESULTADOS, sugeridos, type Execucao, type Procedimento, type Resultado,
} from "../../../../../packages/core/procedimentos";
import type { KbArticle } from "../../../../../packages/core/knowledge";
import { ABRIR } from "../investigations/Investigacoes";

type Tela = { t: "lista" } | { t: "editar"; p: Procedimento } | { t: "executar"; p: Procedimento };

/** Diagnóstico guiado: procedimentos do próprio time por canal e categoria, executados passo a passo. */
export function DiagnosticoGuiado() {
  const [lista, setLista] = useState<Procedimento[] | null>(null);
  const [erro, setErro] = useState("");
  const [tela, setTela] = useState<Tela>({ t: "lista" });
  const [canal, setCanal] = useState("");
  const [categoria, setCategoria] = useState("");
  const toast = useToast();

  const carregar = useCallback(async () => {
    try { setLista(await listarProcedimentos()); setErro(""); } catch (e) { setErro((e as Error).message); setLista([]); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const visiveis = useMemo(() => sugeridos(lista ?? [], canal, categoria), [lista, canal, categoria]);

  const importar = async (f: File) => {
    try {
      const dados = JSON.parse(await f.text()) as unknown;
      const r = await importarProcedimentos(Array.isArray(dados) ? dados : (dados as { procedimentos?: unknown })?.procedimentos);
      toast(`${r.importados} ${r.importados === 1 ? "procedimento importado" : "procedimentos importados"}`);
      void carregar();
    } catch (e) { toast(e instanceof SyntaxError ? "O arquivo não é um JSON de procedimentos." : (e as Error).message); }
  };

  const exportar = async () => {
    try {
      const r = await exportarArquivo(`procedimentos-${new Date().toISOString().slice(0, 10)}`, JSON.stringify({ procedimentos: lista ?? [] }, null, 2), "json");
      toast(r.abriuPasta ? "Procedimentos salvos em Downloads\\N1 Toolbox" : `Salvo em ${r.caminho}`);
    } catch (e) { toast((e as Error).message); }
  };

  if (tela.t === "editar") return <Editor inicial={tela.p} onVoltar={() => { setTela({ t: "lista" }); void carregar(); }} />;
  if (tela.t === "executar") return <Executar p={tela.p} onVoltar={() => setTela({ t: "lista" })} onEditar={() => setTela({ t: "editar", p: tela.p })} />;

  return (
    <>
      <PageHeader title="Diagnóstico guiado" subtitle="Passo a passo do próprio time para cada canal e tipo de problema. O resultado de cada passo vira evidência na investigação."
        actions={
          <div className="row">
            <label className="btn ghost sm" style={{ cursor: "pointer" }} title="Importar procedimentos exportados por um colega (.json)"><LuUpload /> Importar
              <input type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importar(f); e.target.value = ""; }} />
            </label>
            <button className="btn ghost sm" disabled={!lista?.length} onClick={() => void exportar()} title="Salvar todos em um arquivo para compartilhar com o time"><LuDownload /> Exportar</button>
            <button className="btn primary sm" onClick={() => setTela({ t: "editar", p: novoProcedimento(uid()) })}><LuPlus /> Novo procedimento</button>
          </div>
        } />
      <div className="stack">
        {erro && <Notice tone="amber">{erro}</Notice>}
        <div className="card stack" style={{ gap: 12 }}>
          <div className="grid-2">
            <div>
              <label className="label" htmlFor="dg-canal">Canal do chamado</label>
              <select id="dg-canal" className="select" value={canal} onChange={(e) => setCanal(e.target.value)}>
                <option value="">Todos</option>{CANAIS.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="dg-cat">Tipo de problema</label>
              <select id="dg-cat" className="select" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
                <option value="">Todos</option>{CATEGORIAS.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
          </div>
          {!lista && <p className="muted small"><LuLoader className="spin" /> Carregando…</p>}
          {lista && !lista.length && !erro && (
            <div className="muted" style={{ textAlign: "center", padding: "30px 12px" }}>
              <LuListChecks style={{ fontSize: 28, opacity: 0.6 }} />
              <p style={{ marginTop: 8 }}>Nenhum procedimento cadastrado.</p>
              <p className="small" style={{ maxWidth: 560, margin: "6px auto 0" }}>
                O app não traz procedimentos prontos, para não ensinar nada que o time não validou. Crie um em <strong>Novo procedimento</strong>{" "}
                (dá para puxar os passos de um artigo da Base de Conhecimento) ou importe o arquivo exportado por um colega.
              </p>
            </div>
          )}
          {lista && lista.length > 0 && !visiveis.length && <p className="muted small">Nenhum procedimento para esse canal e tipo. Crie um ou mude o filtro.</p>}
          <div className="status-list">
            {visiveis.map((p) => (
              <div key={p.id} className="status-line" style={{ alignItems: "flex-start" }}>
                <LuListChecks className="muted" style={{ marginTop: 3 }} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 500 }}>{p.titulo}</div>
                  <div className="muted small">{[p.marketplace || "Todos os canais", p.categoria || "Qualquer tipo", `${p.passos.length} passos`, p.fonte && `fonte: ${p.fonte}`].filter(Boolean).join(" · ")}</div>
                  {p.quando && <div className="small" style={{ marginTop: 3 }}>{p.quando}</div>}
                </div>
                <button className="btn ghost sm" onClick={() => setTela({ t: "editar", p })}><LuPencil /> Editar</button>
                <button className="btn primary sm" onClick={() => setTela({ t: "executar", p })}><LuPlay /> Seguir</button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

function artigosDaBase(): KbArticle[] {
  return baseAtual().artigos.filter((a) => a && a.title);
}

function Editor({ inicial, onVoltar }: { inicial: Procedimento; onVoltar: () => void }) {
  const [p, setP] = useState(inicial);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const [busca, setBusca] = useState("");
  const [aviso, setAviso] = useState("");
  const toast = useToast();
  const novo = !inicial.atualizadoEm;
  const { items: artigosBase } = useBaseConhecimento(); // garante a base carregada para puxar passos
  const set = (x: Partial<Procedimento>) => setP((a) => ({ ...a, ...x }));
  const setPasso = (id: string, x: Partial<Procedimento["passos"][number]>) => set({ passos: p.passos.map((s) => (s.id === id ? { ...s, ...x } : s)) });
  const mover = (i: number, d: number) => { const v = [...p.passos]; [v[i], v[i + d]] = [v[i + d], v[i]]; set({ passos: v }); };

  const artigos = useMemo(() => {
    const q = busca.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
    return q ? artigosDaBase().filter((a) => a.title.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").includes(q)).slice(0, 8) : [];
  }, [busca, artigosBase]);

  const usarArtigo = (a: KbArticle) => {
    const passos = passosDoTexto(a.body);
    setBusca("");
    if (!passos.length) { setAviso(`O artigo "${a.title}" não tem lista de passos (numerada ou com marcadores). Escreva os passos abaixo.`); return; }
    set({ titulo: p.titulo || a.title, fonte: `Base de Conhecimento: ${a.title}`, passos: [...p.passos, ...passos.map((texto) => ({ id: uid(), texto, orientacao: "", link: a.url ?? "" }))] });
    setAviso(`${passos.length} passos copiados de "${a.title}". Revise antes de salvar.`);
  };

  const salvar = async () => {
    setSalvando(true);
    try { await salvarProcedimento(p); toast("Procedimento salvo"); onVoltar(); } catch (e) { setErro((e as Error).message); } finally { setSalvando(false); }
  };
  const apagar = async () => {
    if (!confirmar) { setConfirmar(true); return; }
    try { await apagarProcedimento(p.id); toast("Procedimento apagado"); onVoltar(); } catch (e) { setErro((e as Error).message); }
  };

  return (
    <>
      <PageHeader title={novo ? "Novo procedimento" : "Editar procedimento"} subtitle="Escreva só o que o time já valida na prática." onBack={onVoltar}
        actions={
          <div className="row">
            {!novo && <button className={`btn sm ${confirmar ? "danger" : "ghost"}`} onClick={() => void apagar()} onBlur={() => setConfirmar(false)}><LuTrash2 /> {confirmar ? "Confirmar: apagar" : "Apagar"}</button>}
            <button className="btn primary sm" disabled={salvando} onClick={() => void salvar()}>{salvando ? <LuLoader className="spin" /> : <LuCircleCheck />} Salvar</button>
          </div>
        } />
      <div className="stack">
        {erro && <Notice tone="amber">{erro}</Notice>}
        {aviso && <div className="notice accent"><LuBookOpen /><div>{aviso}</div></div>}
        <div className="card stack" style={{ gap: 12 }}>
          <div className="grid-2">
            <div><label className="label" htmlFor="pr-t">Título</label><input id="pr-t" className="input" value={p.titulo} onChange={(e) => set({ titulo: e.target.value })} placeholder="Ex.: Estoque não atualiza na Shopee" /></div>
            <div><label className="label" htmlFor="pr-f">Fonte</label><input id="pr-f" className="input" value={p.fonte} onChange={(e) => set({ fonte: e.target.value })} placeholder="Ex.: procedimento do time, artigo X" /></div>
            <div>
              <label className="label" htmlFor="pr-c">Canal</label>
              <select id="pr-c" className="select" value={p.marketplace} onChange={(e) => set({ marketplace: e.target.value })}>
                <option value="">Todos os canais</option>{CANAIS.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="pr-k">Tipo de problema</label>
              <select id="pr-k" className="select" value={p.categoria} onChange={(e) => set({ categoria: e.target.value })}>
                <option value="">Qualquer tipo</option>{CATEGORIAS.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
          </div>
          <div><label className="label" htmlFor="pr-q">Quando usar</label><textarea id="pr-q" className="textarea" rows={2} value={p.quando} onChange={(e) => set({ quando: e.target.value })} placeholder="Sintomas que indicam este procedimento." /></div>
        </div>

        <div className="card stack" style={{ gap: 10 }}>
          <div className="row">
            <h2 style={{ fontSize: 17 }}>Passos</h2><div className="spacer" />
            <button className="btn sm" onClick={() => set({ passos: [...p.passos, { id: uid(), texto: "", orientacao: "", link: "" }] })}><LuPlus /> Passo</button>
          </div>
          <div style={{ position: "relative" }}>
            <label className="label" htmlFor="pr-kb"><LuFileInput style={{ verticalAlign: -2 }} /> Puxar passos de um artigo da Base de Conhecimento</label>
            <input id="pr-kb" className="input" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Digite parte do título do artigo" />
            {artigos.length > 0 && (
              <div className="pr-sugestoes">
                {artigos.map((a) => <button key={a.id} onClick={() => usarArtigo(a)}>{a.title}<span className="muted small"> · {a.sourceName || a.category}</span></button>)}
              </div>
            )}
            {busca.trim() && !artigos.length && <p className="muted small" style={{ marginTop: 4 }}>Nenhum artigo com esse título na Base de Conhecimento deste computador.</p>}
          </div>
          {!p.passos.length && <p className="muted small">Nenhum passo ainda.</p>}
          {p.passos.map((s, i) => (
            <div key={s.id} className="inv-ev">
              <div className="row" style={{ flexWrap: "nowrap", gap: 6 }}>
                <span className="pr-num">{i + 1}</span>
                <input className="input" value={s.texto} onChange={(e) => setPasso(s.id, { texto: e.target.value })} placeholder="O que conferir ou fazer" />
                <button className="btn ghost sm" disabled={i === 0} title="Subir" onClick={() => mover(i, -1)}><LuArrowUp /></button>
                <button className="btn ghost sm" disabled={i === p.passos.length - 1} title="Descer" onClick={() => mover(i, 1)}><LuArrowDown /></button>
                <button className="btn ghost sm" title="Remover passo" onClick={() => set({ passos: p.passos.filter((x) => x.id !== s.id) })}><LuTrash2 /></button>
              </div>
              <div className="grid-2" style={{ marginTop: 6 }}>
                <input className="input" value={s.orientacao} onChange={(e) => setPasso(s.id, { orientacao: e.target.value })} placeholder="Como fazer / o que é normal (opcional)" />
                <input className="input" value={s.link} onChange={(e) => setPasso(s.id, { link: e.target.value })} placeholder="Link de apoio (opcional)" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

const ICONE_RESULTADO = { ok: LuCircleCheck, problema: LuCircleX, "nao-aplica": LuCircleMinus } as const;

function Executar({ p, onVoltar, onEditar }: { p: Procedimento; onVoltar: () => void; onEditar: () => void }) {
  const [ex, setEx] = useState<Execucao>({});
  const [invs, setInvs] = useState<Investigacao[]>([]);
  const [destino, setDestino] = useState("");
  const [enviando, setEnviando] = useState(false);
  const toast = useToast();
  useEffect(() => { listarInvestigacoes().then((l) => setInvs(l.filter((i) => i.situacao !== "concluida"))).catch(() => {}); }, []);
  const prog = progresso(p, ex);
  const marcar = (id: string, resultado: Resultado) => setEx((a) => ({ ...a, [id]: { nota: a[id]?.nota ?? "", resultado: a[id]?.resultado === resultado ? "" : resultado } }));
  const anotar = (id: string, nota: string) => setEx((a) => ({ ...a, [id]: { resultado: a[id]?.resultado ?? "", nota } }));

  const levar = async () => {
    setEnviando(true);
    try {
      const base = invs.find((i) => i.id === destino) ?? null;
      const inv = await salvarInvestigacao(paraInvestigacao(p, ex, base, uid));
      try { window.sessionStorage.setItem(ABRIR, inv.id); } catch { /* sem sessionStorage */ }
      toast(base ? "Passos adicionados à investigação" : "Investigação criada com os passos");
      window.location.hash = "/investigations";
    } catch (e) { toast((e as Error).message); } finally { setEnviando(false); }
  };

  return (
    <>
      <PageHeader title={p.titulo} onBack={onVoltar}
        subtitle={[p.marketplace || "Todos os canais", p.categoria || "Qualquer tipo", p.fonte && `fonte: ${p.fonte}`].filter(Boolean).join(" · ")}
        actions={<button className="btn ghost sm" onClick={onEditar}><LuPencil /> Editar procedimento</button>} />
      <div className="hub-grid" style={{ gridTemplateColumns: "minmax(0, 1.5fr) minmax(0, 1fr)" }}>
        <div className="card stack" style={{ gap: 10 }}>
          {p.quando && <p className="small"><strong style={{ fontWeight: 600 }}>Quando usar:</strong> {p.quando}</p>}
          {p.passos.map((s, i) => {
            const r = ex[s.id]?.resultado ?? "";
            return (
              <div key={s.id} className={`inv-ev pr-passo ${r}`}>
                <div className="row" style={{ flexWrap: "nowrap", alignItems: "flex-start" }}>
                  <span className="pr-num">{i + 1}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 500 }}>{s.texto}</div>
                    {s.orientacao && <div className="muted small" style={{ marginTop: 2 }}>{s.orientacao}</div>}
                    {s.link && <a className="small" href={s.link} target="_blank" rel="noreferrer"><LuExternalLink style={{ verticalAlign: -2 }} /> Abrir link de apoio</a>}
                  </div>
                </div>
                <div className="row" style={{ marginTop: 8, gap: 6 }}>
                  {(Object.keys(RESULTADOS) as Exclude<Resultado, "">[]).map((k) => {
                    const Icone = ICONE_RESULTADO[k];
                    return <button key={k} className={`btn sm ${r === k ? "primary" : "ghost"}`} aria-pressed={r === k} onClick={() => marcar(s.id, k)}><Icone /> {RESULTADOS[k]}</button>;
                  })}
                </div>
                {r && <input className="input" style={{ marginTop: 6 }} value={ex[s.id]?.nota ?? ""} onChange={(e) => anotar(s.id, e.target.value)} placeholder="O que você viu (vai para a evidência)" />}
              </div>
            );
          })}
        </div>
        <div className="stack" style={{ position: "sticky", top: 96, alignSelf: "start" }}>
          <div className="card stack" style={{ gap: 10 }}>
            <h2 style={{ fontSize: 17 }}>Andamento</h2>
            <div className="inv-barra" style={{ gridTemplateColumns: "minmax(0,1fr) 60px" }}><div><i style={{ width: `${prog.total ? (prog.feitos / prog.total) * 100 : 0}%` }} /></div><strong>{prog.feitos}/{prog.total}</strong></div>
            {prog.problemas > 0 && <p className="small bad">{prog.problemas} {prog.problemas === 1 ? "passo com problema" : "passos com problema"}.</p>}
            <div>
              <label className="label" htmlFor="pr-dest">Levar para</label>
              <select id="pr-dest" className="select" value={destino} onChange={(e) => setDestino(e.target.value)}>
                <option value="">Nova investigação</option>
                {invs.map((i) => <option key={i.id} value={i.id}>{i.chamado ? `Chamado ${i.chamado}` : "Sem número"}{i.problema ? ` · ${i.problema}` : ""}</option>)}
              </select>
            </div>
            <button className="btn primary" disabled={!prog.feitos || enviando} onClick={() => void levar()}>{enviando ? <LuLoader className="spin" /> : <LuFileInput />} Levar para a investigação</button>
            <p className="muted small">Cada passo marcado vira uma evidência "Teste executado". Os que você não marcou entram como pendência, nunca como conferidos.</p>
          </div>
        </div>
      </div>
    </>
  );
}
