import { useEffect, useMemo, useState } from "react";
import { LuArchive, LuCopy, LuPencil, LuPlus, LuSearch, LuRotateCcw } from "react-icons/lu";
import {
  extractVariables, humanizeVariable, renderTemplate, searchTemplates, type MessageTemplate,
} from "../../../../../packages/core/templates";
import { PageHeader, useCopy, useToast } from "../../components/ui";
import { uid, useCollection, useSetting } from "../../data/storage";
import { DEFAULT_CATEGORIES, seedTemplates } from "../../data/seed-templates";

type Mode = { kind: "view" } | { kind: "edit"; draft: MessageTemplate; isNew: boolean };

export function TemplateLibrary({ onBack }: { onBack?: () => void }) {
  const { items, upsert } = useCollection<MessageTemplate>("templates", seedTemplates);
  const [categories, setCategories] = useSetting<string[]>("templates.categories", DEFAULT_CATEGORIES);
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<string | undefined>();
  const [showArchived, setShowArchived] = useState(false);
  const [selectedId, setSelectedId] = useState<string | undefined>(items[0]?.id);
  const [mode, setMode] = useState<Mode>({ kind: "view" });
  const [values, setValues] = useState<Record<string, string>>({});
  const [body, setBody] = useState("");
  const [newCat, setNewCat] = useState<string | null>(null);
  const copy = useCopy();
  const toast = useToast();

  const visible = useMemo(
    () => searchTemplates(items.filter((t) => t.active !== showArchived), query, cat),
    [items, query, cat, showArchived],
  );
  const selected = items.find((t) => t.id === selectedId);

  // Ao trocar de template, reinicia o texto editável e as variáveis
  useEffect(() => {
    setBody(selected?.body ?? "");
    setValues({});
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  const vars = extractVariables(body);
  const rendered = renderTemplate(body, values);
  const pending = vars.filter((v) => !values[v]?.trim());

  const startNew = () =>
    setMode({ kind: "edit", isNew: true, draft: { id: uid(), title: "", category: cat ?? categories[0], body: "", active: true, updatedAt: "" } });

  const save = (d: MessageTemplate) => {
    if (!d.title.trim() || !d.body.trim()) return;
    const item = { ...d, updatedAt: new Date().toISOString() };
    upsert(item);
    setSelectedId(item.id);
    setBody(item.body);
    setValues({});
    setMode({ kind: "view" });
    toast("Template salvo");
  };

  const toggleArchive = (t: MessageTemplate) => {
    upsert({ ...t, active: !t.active, updatedAt: new Date().toISOString() });
    toast(t.active ? "Template desativado" : "Template reativado");
  };

  return (
    <>
      <PageHeader
        title="Templates de mensagens"
        subtitle="Busque, ajuste e copie. Variáveis no formato {{nome_cliente}}."
        onBack={onBack}
        actions={<button className="btn primary" onClick={startNew}><LuPlus /> Novo template</button>}
      />

      <div className="stack" style={{ marginBottom: 16 }}>
        <div className="search" style={{ maxWidth: "none" }}>
          <LuSearch />
          <input placeholder="Pesquisar mensagens…" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div className="chips">
          <button className={`chip ${!cat ? "active" : ""}`} onClick={() => setCat(undefined)}>Todas</button>
          {categories.map((c) => (
            <button key={c} className={`chip ${cat === c ? "active" : ""}`} onClick={() => setCat(c)}>{c}</button>
          ))}
          {newCat === null ? (
            <button className="chip" onClick={() => setNewCat("")}>+ Categoria</button>
          ) : (
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                const n = newCat.trim();
                if (n && !categories.includes(n)) setCategories([...categories, n]);
                setNewCat(null);
              }}
            >
              <input autoFocus className="input" style={{ width: 220, padding: "5px 10px" }} placeholder="Nome da categoria" value={newCat} onChange={(e) => setNewCat(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setNewCat(null)} />
              <button className="btn sm primary" type="submit">Adicionar</button>
              <button className="btn sm ghost" type="button" onClick={() => setNewCat(null)}>Cancelar</button>
            </form>
          )}
        </div>
      </div>

      <div className="split">
        <div className="card" style={{ padding: 8 }}>
          <div className="list">
            {visible.length === 0 && <p className="muted small" style={{ padding: 12 }}>Nenhum template encontrado.</p>}
            {visible.map((t) => (
              <button key={t.id} className={`list-item ${t.id === selectedId ? "active" : ""}`} onClick={() => { setSelectedId(t.id); setMode({ kind: "view" }); }}>
                <div style={{ minWidth: 0 }}>
                  <h4>{t.title}</h4>
                  <p>{t.category}</p>
                </div>
              </button>
            ))}
          </div>
          <div style={{ padding: "8px 12px", borderTop: "1px solid var(--border)" }}>
            <label className="check small"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> Mostrar desativados</label>
          </div>
        </div>

        {mode.kind === "edit" ? (
          <Editor mode={mode} categories={categories} onCancel={() => setMode({ kind: "view" })} onSave={save} />
        ) : selected ? (
          <div className="card stack">
            <div className="row">
              <div>
                <h2>{selected.title}</h2>
                <p className="card-sub">{selected.category}{!selected.active && " · desativado"}</p>
              </div>
              <div className="spacer" />
              <button className="btn ghost sm" onClick={() => setMode({ kind: "edit", isNew: false, draft: selected })}><LuPencil /> Editar</button>
              <button className="btn ghost sm" onClick={() => toggleArchive(selected)}><LuArchive /> {selected.active ? "Desativar" : "Reativar"}</button>
            </div>

            {vars.length > 0 && (
              <div className="var-grid">
                {vars.map((v) => (
                  <div key={v}>
                    <label className="label" htmlFor={`v-${v}`}>{humanizeVariable(v)}</label>
                    <input id={`v-${v}`} className="input" value={values[v] ?? ""} onChange={(e) => setValues({ ...values, [v]: e.target.value })} />
                  </div>
                ))}
              </div>
            )}

            <div>
              <div className="row" style={{ marginBottom: 6 }}>
                <span className="label" style={{ margin: 0 }}>Mensagem (ajuste antes de copiar)</span>
                <div className="spacer" />
                {body !== selected.body && <button className="btn ghost sm" onClick={() => setBody(selected.body)}><LuRotateCcw /> Restaurar original</button>}
              </div>
              <textarea className="textarea" style={{ minHeight: 220 }} value={body} onChange={(e) => setBody(e.target.value)} />
            </div>

            <div>
              <span className="label">Prévia</span>
              <div className="output" style={{ whiteSpace: "pre-wrap", wordBreak: "normal" }}>{rendered}</div>
            </div>

            <div className="row">
              {pending.length > 0 ? <span className="badge amber">{pending.length} variável(is) sem preencher</span> : vars.length > 0 && <span className="badge green">Variáveis preenchidas</span>}
              <div className="spacer" />
              <button className="btn primary" onClick={() => copy(rendered, "Mensagem copiada")}><LuCopy /> Copiar mensagem</button>
            </div>
          </div>
        ) : (
          <div className="card muted">Selecione um template.</div>
        )}
      </div>
    </>
  );
}

function Editor({ mode, categories, onCancel, onSave }: { mode: Extract<Mode, { kind: "edit" }>; categories: string[]; onCancel: () => void; onSave: (t: MessageTemplate) => void }) {
  const [d, setD] = useState(mode.draft);
  const valid = d.title.trim() && d.body.trim();
  return (
    <div className="card stack">
      <h2>{mode.isNew ? "Novo template" : "Editar template"}</h2>
      <div className="grid-2">
        <div>
          <label className="label" htmlFor="t-title">Título</label>
          <input id="t-title" className="input" value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} />
        </div>
        <div>
          <label className="label" htmlFor="t-cat">Categoria</label>
          <select id="t-cat" className="select" value={d.category} onChange={(e) => setD({ ...d, category: e.target.value })}>
            {categories.map((c) => <option key={c}>{c}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label className="label" htmlFor="t-body">Mensagem</label>
        <textarea id="t-body" className="textarea" style={{ minHeight: 240 }} value={d.body} onChange={(e) => setD({ ...d, body: e.target.value })} placeholder={"Olá, {{nome_cliente}}!\n\n…"} />
        <p className="muted small" style={{ marginTop: 6 }}>
          Variáveis detectadas: {extractVariables(d.body).map((v) => `{{${v}}}`).join(", ") || "nenhuma"}
        </p>
      </div>
      <div className="row">
        <div className="spacer" />
        <button className="btn" onClick={onCancel}>Cancelar</button>
        <button className="btn primary" disabled={!valid} onClick={() => onSave(d)}>Salvar</button>
      </div>
    </div>
  );
}
