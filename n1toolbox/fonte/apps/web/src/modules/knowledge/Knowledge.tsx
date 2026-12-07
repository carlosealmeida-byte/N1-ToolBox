import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { LuBookOpen, LuCopy, LuExternalLink, LuFileText, LuPencil, LuPlus, LuSearch, LuShieldCheck, LuTrash2, LuUpload } from "react-icons/lu";
import { imagensDoDocx, readDocx, type DocParagraph } from "../../../../../packages/core/docx-reader";
import { extractChannelTemplates, redactSecrets, searchKb, splitDocument, textoPlano, type KbArticle, type KbStatus } from "../../../../../packages/core/knowledge";
import { BASE_MOTOR } from "../../data/synchub";
import type { MessageTemplate } from "../../../../../packages/core/templates";
import { Notice, PageHeader, useCopy, useToast } from "../../components/ui";
import { uid, useCollection } from "../../data/storage";
import { useBaseConhecimento } from "../../data/base-conhecimento";
import { HELP_CENTER } from "../../data/help-center";
import { seedTemplates } from "../../data/seed-templates";

/** Pedido da Command Palette para abrir um artigo da base (id em sessionStorage). */
export const ABRIR_ARTIGO = "n1toolbox:kb.abrir";

export const HELP_ARTICLES: KbArticle[] = HELP_CENTER.map((h, i) => ({
  id: `help-${i}`, title: h.title, body: `${h.category} · Central de Ajuda Plugg.to`, category: h.category,
  source: "central-ajuda", sourceName: "Central de Ajuda Plugg.to", url: h.url, status: "aprovado", updatedAt: "2026-12-01",
}));

const STATUS_LABEL: Record<KbStatus, string> = { aprovado: "Aprovado", revisao: "Aguardando revisão", rejeitado: "Rejeitado", inativo: "Desativado" };

/** Deixa links clicáveis no texto do artigo (texto puro, sem HTML do documento). */
function Linkify({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s)]+)/g);
  return <>{parts.map((p, i) => (/^https?:\/\//.test(p) ? <a key={i} href={p} target="_blank" rel="noreferrer" style={{ color: "var(--accent)", wordBreak: "break-all" }}>{p}</a> : p))}</>;
}

/** Trecho com **negrito**, ==destaque== e [links](url) → elementos (sem HTML do documento). */
function Inline({ text }: { text: string }) {
  const partes = text.split(/(\*\*[^*]+\*\*|==[^=]+==|\[[^\]]+\]\(https?:[^)\s]+\))/g);
  return <>{partes.map((p, i) => {
    if (/^\*\*[^*]+\*\*$/.test(p)) return <strong key={i}><Inline text={p.slice(2, -2)} /></strong>;
    if (/^==[^=]+==$/.test(p)) return <span key={i} style={{ color: "var(--danger)", fontWeight: 600 }}><Inline text={p.slice(2, -2)} /></span>;
    const link = p.match(/^\[([^\]]+)\]\((https?:[^)\s]+)\)$/);
    if (link) return <a key={i} href={link[2]} target="_blank" rel="noreferrer" style={{ color: "var(--accent)", wordBreak: "break-all" }}>{link[1]}</a>;
    return <Linkify key={i} text={p} />;
  })}</>;
}

/** Imagem guardada pelo motor (kb-img:nome) ou embutida (data:image). Nada de endereço externo. */
function srcImagem(ref: string): string | null {
  const m = ref.match(/^kb-img:([0-9a-f]{24}\.(?:png|jpg|gif|webp))$/);
  if (m) return `${BASE_MOTOR}/kb-img/${m[1]}`;
  return /^data:image\/(png|jpeg|gif|webp);base64,/.test(ref) ? ref : null;
}

/** Corpo do artigo com a formatação do documento: subtítulos, listas, negrito, avisos em destaque e imagens. */
function CorpoArtigo({ texto }: { texto: string }) {
  const blocos = texto.split("\n");
  return (
    <div style={{ lineHeight: 1.65, maxHeight: 620, overflow: "auto", display: "grid", gap: 2 }}>
      {blocos.map((l, i) => {
        const img = l.trim().match(/^!\[[^\]]*\]\(([^)]+)\)$/);
        if (img) {
          const src = srcImagem(img[1]);
          return src ? <img key={i} src={src} alt="" loading="lazy" style={{ maxWidth: "100%", borderRadius: 8, border: "1px solid var(--border)", margin: "6px 0" }} /> : <span key={i} className="muted small">[imagem]</span>;
        }
        if (/^###\s+/.test(l)) return <h4 key={i} style={{ margin: "12px 0 2px" }}><Inline text={l.replace(/^###\s+/, "")} /></h4>;
        if (!l.trim()) return <div key={i} style={{ height: 6 }} />;
        if (/^\s*•\s/.test(l)) return <div key={i} style={{ paddingLeft: 16, textIndent: -10 }}><Inline text={l.trim()} /></div>;
        return <div key={i} style={{ whiteSpace: "pre-wrap" }}><Inline text={l} /></div>;
      })}
    </div>
  );
}

const paraBase64 = (dados: Uint8Array) => {
  let s = "";
  for (let i = 0; i < dados.length; i += 0x8000) s += String.fromCharCode(...dados.subarray(i, i + 0x8000));
  return btoa(s);
};

/** Imagens do .docx: o motor guarda no computador (kb-img:nome). Sem motor, imagem pequena vai embutida. */
async function resolverImagens(buf: ArrayBuffer, articles: KbArticle[]): Promise<{ articles: KbArticle[]; falhas: number }> {
  const usadas = new Set(articles.flatMap((a) => [...a.body.matchAll(/!\[\]\(docx:([^)]+)\)/g)].map((m) => m[1])));
  if (!usadas.size) return { articles, falhas: 0 };
  const imgs = await imagensDoDocx(buf);
  const mapa = new Map<string, string>();
  let falhas = 0;
  for (const id of usadas) {
    const img = imgs.get(id);
    if (!img) { falhas++; continue; }
    const b64 = paraBase64(img.dados);
    try {
      const r = await fetch(`${BASE_MOTOR}/api/kb/imagem`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tipo: img.tipo, dados: b64 }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d?.erro);
      mapa.set(id, `kb-img:${d.nome}`);
    } catch {
      if (b64.length < 400_000) mapa.set(id, `data:${img.tipo};base64,${b64}`);
      else falhas++;
    }
  }
  return {
    falhas,
    articles: articles.map((a) => ({ ...a, body: a.body.replace(/!\[\]\(docx:([^)]+)\)/g, (_m, id: string) => (mapa.has(id) ? `![](${mapa.get(id)})` : "")) })),
  };
}

interface Pending { fileName: string; sourceName: string; articles: KbArticle[]; templates: { title: string; body: string }[]; redacted: number; falhasImagem?: number }

export function Knowledge() {
  const { items: docs, upsert, remove, onde, aviso } = useBaseConhecimento();
  const templates = useCollection<MessageTemplate>("templates", seedTemplates);
  const [q, setQ] = useState("");
  const [fonte, setFonte] = useState<string>("todas");
  const [selId, setSelId] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [addTemplates, setAddTemplates] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [editing, setEditing] = useState<KbArticle | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [selecionando, setSelecionando] = useState(false);
  const [marcados, setMarcados] = useState<Set<string>>(new Set());
  const [confirmMarcados, setConfirmMarcados] = useState(false);
  const [confirmArtigo, setConfirmArtigo] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const copy = useCopy();
  const toast = useToast();

  const all = useMemo(() => [...docs, ...HELP_ARTICLES], [docs]);
  const fontes = useMemo(() => [...new Set(all.map((a) => a.sourceName))], [all]);
  const scoped = fonte === "todas" ? all : all.filter((a) => a.sourceName === fonte);
  const hits = useMemo(() => searchKb(scoped, q, 60), [scoped, q]);
  const lista: { article: KbArticle; snippet?: string }[] = q.trim()
    ? hits
    : scoped.filter((a) => a.status !== "inativo").slice(0, 80).map((article) => ({ article }));
  // a Command Palette pede para abrir um artigo: seleciona ao chegar
  useEffect(() => {
    try { const id = window.sessionStorage.getItem(ABRIR_ARTIGO); if (id) { window.sessionStorage.removeItem(ABRIR_ARTIGO); setSelId(id); } } catch { /* sem sessionStorage */ }
  }, []);
  const sel = all.find((a) => a.id === selId) ?? null;

  const importar = async (f: File) => {
    setErro(null);
    try {
      const ext = f.name.split(".").pop()?.toLowerCase();
      let paras: DocParagraph[];
      const buf = ext === "docx" ? await f.arrayBuffer() : null;
      if (buf) paras = await readDocx(buf);
      else if (ext === "md" || ext === "txt") {
        paras = (await f.text()).split(/\r?\n/).filter((l) => l.trim()).map((l) => {
          const h = l.match(/^(#{1,3})\s+(.*)/);
          return h ? { text: h[2], heading: h[1].length, bold: true } : { text: l, heading: 0, bold: false };
        });
      } else throw new Error("Envie um arquivo .docx (Word), .md ou .txt. Para PDF, salve o documento como .docx.");
      const sourceName = f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
      let articles = splitDocument(paras, sourceName, uid);
      let falhasImagem = 0;
      if (buf) ({ articles, falhas: falhasImagem } = await resolverImagens(buf, articles));
      const tpls = extractChannelTemplates(paras.filter((p) => p.text)).map((t) => ({ ...t, body: redactSecrets(t.body).text }));
      setPending({ fileName: f.name, sourceName, articles, templates: tpls, redacted: articles.reduce((n, a) => n + (a.redacted ?? 0), 0), falhasImagem });
    } catch (e) { setErro((e as Error).message); }
  };

  const confirmar = () => {
    if (!pending) return;
    docs.filter((a) => a.sourceName === pending.sourceName).forEach((a) => remove(a.id)); // reimportar substitui
    pending.articles.forEach(upsert);
    if (addTemplates) {
      const existentes = new Set(templates.items.map((t) => t.title));
      pending.templates.filter((t) => !existentes.has(t.title)).forEach((t) =>
        templates.upsert({ id: uid(), title: t.title, body: t.body, category: "Integrações e marketplaces", active: true, updatedAt: new Date().toISOString() }));
    }
    toast(`${pending.articles.length} artigos importados`);
    setFonte(pending.sourceName);
    setPending(null);
  };

  const salvar = (a: KbArticle) => {
    const { text, count } = redactSecrets(a.body);
    upsert({ ...a, body: text, redacted: (a.redacted ?? 0) + count || undefined, updatedAt: new Date().toISOString() });
    setEditing(null); setSelId(a.id); toast("Artigo salvo");
  };

  const removerFonte = (nome: string) => { docs.filter((a) => a.sourceName === nome).forEach((a) => remove(a.id)); setFonte("todas"); setConfirmDel(null); toast("Documento removido da base"); };
  const removerArtigo = (id: string) => { remove(id); setSelId(null); setConfirmArtigo(null); toast("Artigo excluído"); };
  const removerMarcados = () => {
    marcados.forEach((id) => remove(id));
    toast(`${marcados.size} artigo(s) excluído(s)`);
    setMarcados(new Set()); setConfirmMarcados(false); setSelecionando(false); setSelId(null);
  };
  const marcar = (id: string) => setMarcados((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const doTime = (a: KbArticle) => a.source !== "central-ajuda"; // artigos da Central de Ajuda vêm do app e não são excluídos
  const qtdFonte = fonte === "todas" ? 0 : docs.filter((a) => a.sourceName === fonte).length;

  return (
    <>
      <PageHeader title="Base de Conhecimento" subtitle="Procedimentos, soluções e artigos do suporte. Pesquise por problema, canal, erro, pedido ou SKU."
        actions={<div className="row">
          <button className="btn" onClick={() => setEditing({ id: uid(), title: "", body: "", category: "Procedimentos", source: "manual", sourceName: "Cadastrados pelo time", status: "revisao", updatedAt: "" })}><LuPlus /> Novo artigo</button>
          <button className="btn primary" onClick={() => fileRef.current?.click()}><LuUpload /> Importar documento</button>
          <input ref={fileRef} type="file" accept=".docx,.md,.txt" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importar(f); e.target.value = ""; }} />
        </div>} />

      {erro && <div style={{ marginBottom: 16 }}><Notice tone="amber">{erro}</Notice></div>}
      {onde === "local" && aviso && <div style={{ marginBottom: 16 }}><Notice tone="amber">{aviso}</Notice></div>}

      {pending && (
        <div className="card stack" style={{ marginBottom: 18, borderColor: "var(--accent-border)" }}>
          <div className="row"><LuFileText /><h2>Importar “{pending.fileName}”</h2></div>
          <div className="row">
            <span className="badge">{pending.articles.length} artigos</span>
            {pending.templates.length > 0 && <span className="badge">{pending.templates.length} mensagens de integração por canal</span>}
            {pending.redacted > 0 && <span className="badge amber"><LuShieldCheck /> {pending.redacted} senha(s)/token(s) ocultado(s)</span>}
          </div>
          {(pending.falhasImagem ?? 0) > 0 && <Notice tone="amber">{pending.falhasImagem} imagem(ns) do documento não puderam ser guardadas (o app precisa estar aberto pelo N1 Toolbox). O texto foi importado normalmente.</Notice>}
          {pending.redacted > 0 && <Notice tone="amber">O documento tem credenciais em texto aberto. Elas foram ocultadas e não ficam salvas no N1 Toolbox. Recomendo tirar essas senhas do documento original e guardá-las num cofre de senhas.</Notice>}
          <div style={{ maxHeight: 220, overflow: "auto" }} className="qlist">
            {pending.articles.map((a) => <div key={a.id} className="small" style={{ padding: "5px 10px" }}><strong>{a.title}</strong> <span className="muted">· {a.category}</span></div>)}
          </div>
          {pending.templates.length > 0 && (
            <label className="check"><input type="checkbox" checked={addTemplates} onChange={(e) => setAddTemplates(e.target.checked)} /> Criar {pending.templates.length} templates de mensagem (“Dados para integração — canal”)</label>
          )}
          <p className="muted small">Fica salvo só neste computador. Importar de novo um arquivo com o mesmo nome substitui a versão anterior. Imagens do documento não são importadas.</p>
          <div className="row"><div className="spacer" /><button className="btn" onClick={() => setPending(null)}>Cancelar</button><button className="btn primary" onClick={confirmar}>Importar</button></div>
        </div>
      )}

      <div className="stack" style={{ marginBottom: 16 }}>
        <div className="search" style={{ maxWidth: "none" }}>
          <LuSearch />
          <input autoFocus placeholder="Ex.: pedido não integra Mercado Livre, rejeição NCM, reset de senha, troca de logística…" value={q} onChange={(e) => setQ(e.target.value)} style={{ height: 46, fontSize: 15 }} />
        </div>
        <div className="chips">
          {["todas", ...fontes].map((f) => (
            <button key={f} className={`chip ${fonte === f ? "active" : ""}`} onClick={() => setFonte(f)}>
              {f === "todas" ? `Todas (${all.length})` : `${f} (${all.filter((a) => a.sourceName === f).length})`}
            </button>
          ))}
        </div>
        <div className="row">
          <button className={`btn sm ${selecionando ? "primary" : "ghost"}`} onClick={() => { setSelecionando(!selecionando); setMarcados(new Set()); setConfirmMarcados(false); }}>
            <LuTrash2 /> {selecionando ? "Cancelar seleção" : "Selecionar para excluir"}</button>
          {selecionando && <>
            <button className="btn ghost sm" onClick={() => setMarcados(new Set(lista.map((x) => x.article).filter(doTime).map((a) => a.id)))}>Marcar os {lista.filter((x) => doTime(x.article)).length} da lista</button>
            {confirmMarcados
              ? <button className="btn sm" style={{ color: "var(--danger)" }} onClick={removerMarcados}>Confirmar: excluir {marcados.size} artigo(s)</button>
              : <button className="btn sm" disabled={!marcados.size} onClick={() => setConfirmMarcados(true)}>Excluir {marcados.size} selecionado(s)</button>}
          </>}
          <div className="spacer" />
          {qtdFonte > 0 && (confirmDel === fonte
            ? <button className="btn sm" style={{ color: "var(--danger)" }} onClick={() => removerFonte(fonte)}><LuTrash2 /> Confirmar: excluir os {qtdFonte} artigos de “{fonte}”</button>
            : <button className="btn ghost sm" onClick={() => setConfirmDel(fonte)}><LuTrash2 /> Excluir esta fonte inteira</button>)}
        </div>
      </div>

      {editing ? (
        <Editor article={editing} onCancel={() => setEditing(null)} onSave={salvar} />
      ) : (
        <div className="split" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.3fr)" }}>
          <div className="card" style={{ padding: 8, maxHeight: 640, overflow: "auto" }}>
            {lista.length === 0 && (
              <div style={{ padding: 16 }} className="muted">
                {q ? "Nada encontrado. Tente outras palavras ou importe mais documentos." : "Importe a documentação do time para começar."}
              </div>
            )}
            {lista.map(({ article: a, snippet }) => (
              <div key={a.id} className="row" style={{ flexWrap: "nowrap", gap: 6, alignItems: "flex-start" }}>
              {selecionando && (doTime(a)
                ? <input type="checkbox" aria-label={`Marcar ${a.title}`} style={{ marginTop: 16, flex: "none" }} checked={marcados.has(a.id)} onChange={() => marcar(a.id)} />
                : <span style={{ width: 13, flex: "none" }} />)}
              <button className={`list-item ${a.id === selId ? "active" : ""}`} style={{ flex: 1, minWidth: 0 }} onClick={() => (selecionando && doTime(a) ? marcar(a.id) : setSelId(a.id))}>
                <div style={{ minWidth: 0 }}>
                  <h4>{a.title}</h4>
                  <p>{snippet ?? `${a.category} · ${a.sourceName}`}</p>
                  <div className="row" style={{ marginTop: 6 }}>
                    <span className="tag" style={{ fontSize: 11, padding: "1px 8px" }}>{a.source === "central-ajuda" ? "Central de Ajuda" : a.category}</span>
                    {a.status !== "aprovado" && <span className="badge amber" style={{ fontSize: 11 }}>{STATUS_LABEL[a.status]}</span>}
                  </div>
                </div>
              </button>
              </div>
            ))}
          </div>

          <div className="card stack">
            {!sel ? (
              <EmptyKb docs={docs.length} />
            ) : (
              <>
                <div className="row" style={{ alignItems: "flex-start" }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <h2 style={{ fontSize: 19 }}>{sel.title}</h2>
                    <p className="card-sub">{sel.category} · {sel.sourceName}{sel.status !== "aprovado" && ` · ${STATUS_LABEL[sel.status]}`}</p>
                  </div>
                  {sel.source !== "central-ajuda" && <button className="btn ghost sm" onClick={() => setEditing(sel)}><LuPencil /> Editar</button>}
                </div>
                {sel.redacted ? <Notice>{sel.redacted} credencial(is) deste trecho foram ocultadas na importação.</Notice> : null}
                {sel.url ? (
                  <a className="btn primary" href={sel.url} target="_blank" rel="noreferrer" style={{ alignSelf: "flex-start", textDecoration: "none" }}><LuExternalLink /> Abrir artigo na Central de Ajuda</a>
                ) : (
                  <CorpoArtigo texto={sel.body} />
                )}
                {sel.source !== "central-ajuda" && (
                  <div className="row">
                    <button className="btn sm" onClick={() => copy(textoPlano(sel.body), "Conteúdo copiado")}><LuCopy /> Copiar</button>
                    {sel.status === "revisao" && <button className="btn sm" onClick={() => { upsert({ ...sel, status: "aprovado" }); toast("Artigo aprovado"); }}>Aprovar</button>}
                    {sel.status === "revisao" && <button className="btn sm" onClick={() => upsert({ ...sel, status: "rejeitado" })}>Rejeitar</button>}
                    <button className="btn ghost sm" onClick={() => upsert({ ...sel, status: sel.status === "inativo" ? "aprovado" : "inativo" })}>{sel.status === "inativo" ? "Reativar" : "Desativar"}</button>
                    <div className="spacer" />
                    {confirmArtigo === sel.id
                      ? <button className="btn sm" style={{ color: "var(--danger)" }} onClick={() => removerArtigo(sel.id)}><LuTrash2 /> Confirmar exclusão</button>
                      : <button className="btn ghost sm" onClick={() => setConfirmArtigo(sel.id)}><LuTrash2 /> Excluir artigo</button>}
                    {sel.source === "documento" && (confirmDel === sel.sourceName
                      ? <button className="btn sm" style={{ color: "var(--danger)" }} onClick={() => removerFonte(sel.sourceName)}><LuTrash2 /> Remover “{sel.sourceName}” inteiro?</button>
                      : <button className="btn ghost sm" onClick={() => setConfirmDel(sel.sourceName)}><LuTrash2 /> Remover documento</button>)}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}

function EmptyKb({ docs }: { docs: number }): ReactNode {
  return (
    <div className="stack" style={{ alignItems: "flex-start" }}>
      <div className="icon-tile tone-purple"><LuBookOpen /></div>
      <h2>{docs ? "Selecione um artigo" : "Comece importando a documentação"}</h2>
      <p className="muted">
        {docs ? "Use a busca acima: ela procura no título e no texto, e entende frases como “pedido não integra”."
          : "Clique em Importar documento e escolha o .docx do time. Ele é dividido em artigos pesquisáveis; senhas e tokens são ocultados automaticamente. A Central de Ajuda pública já está indexada."}
      </p>
    </div>
  );
}

function Editor({ article, onCancel, onSave }: { article: KbArticle; onCancel: () => void; onSave: (a: KbArticle) => void }) {
  const [a, setA] = useState(article);
  return (
    <div className="card stack">
      <h2>{article.title ? "Editar artigo" : "Novo artigo"}</h2>
      <div className="grid-2">
        <div><label className="label" htmlFor="kb-t">Título</label><input id="kb-t" className="input" value={a.title} onChange={(e) => setA({ ...a, title: e.target.value })} /></div>
        <div><label className="label" htmlFor="kb-c">Categoria</label><input id="kb-c" className="input" value={a.category} onChange={(e) => setA({ ...a, category: e.target.value })} /></div>
      </div>
      <div>
        <label className="label" htmlFor="kb-b">Conteúdo</label>
        <textarea id="kb-b" className="textarea" style={{ minHeight: 280 }} value={a.body} onChange={(e) => setA({ ...a, body: e.target.value })}
          placeholder={"Sintomas:\n\nCausa identificada:\n\nComo investigar:\n\nSolução:\n\nChamados / bugs relacionados:"} />
        <p className="muted small" style={{ marginTop: 6 }}>Senhas e tokens digitados aqui são ocultados ao salvar. Artigos novos entram como “Aguardando revisão”.</p>
      </div>
      <div className="row"><div className="spacer" /><button className="btn" onClick={onCancel}>Cancelar</button><button className="btn primary" disabled={!a.title.trim() || !a.body.trim()} onClick={() => onSave(a)}>Salvar</button></div>
    </div>
  );
}
