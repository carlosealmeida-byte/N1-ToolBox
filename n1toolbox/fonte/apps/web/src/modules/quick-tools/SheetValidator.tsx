import { useMemo, useRef, useState } from "react";
import { LuCircleCheck, LuCircleX, LuPlus, LuTriangleAlert, LuUpload, LuPencil } from "react-icons/lu";
import {
  modelMatchScore, parseCsv, validateSheet, type IssueKind, type SheetData, type SheetModel,
} from "../../../../../packages/core/sheet-validator";
import { OFFICIAL_SHEET_MODELS } from "../../data/official-sheet-models";
import { readXlsx } from "../../../../../packages/core/xlsx-reader";
import { conferirConteudo, NOME_AVISO } from "../../../../../packages/core/conferencia-planilha";
import { Notice, PageHeader, useToast } from "../../components/ui";
import { uid, useCollection } from "../../data/storage";

const KIND_LABEL: Record<IssueKind, string> = {
  missing_column: "Coluna obrigatória ausente",
  unknown_column: "Coluna não reconhecida",
  duplicate_header: "Cabeçalho duplicado",
  empty_cell: "Campo vazio",
  invalid_format: "Formato inválido",
  header_variation: "Cabeçalho diferente do modelo",
};

async function readSheetFile(file: File): Promise<SheetData> {
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext === "csv" || ext === "txt") return parseCsv(await file.text(), file.name);
  if (ext === "xlsx") return readXlsx(await file.arrayBuffer(), file.name);
  if (ext === "xls") throw new Error("Formato .xls (Excel antigo) não é suportado. Abra no Excel e salve como .xlsx.");
  throw new Error(`Formato .${ext} não suportado. Envie XLSX ou CSV.`);
}

function FilePick({ onFile, label }: { onFile: (f: File) => void; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  return (
    <div
      className={`dropzone ${over ? "over" : ""}`}
      onClick={() => ref.current?.click()}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) onFile(f); }}
    >
      <LuUpload />
      <div style={{ fontWeight: 500, color: "var(--text)" }}>{label}</div>
      <div className="small">Arraste aqui ou clique para escolher · XLSX ou CSV</div>
      <input ref={ref} type="file" accept=".xlsx,.csv,.txt,.xls" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
    </div>
  );
}

export function SheetValidator({ onBack }: { onBack?: () => void }) {
  const { items: proprios, upsert, remove } = useCollection<SheetModel>("sheetModels", () => []);
  const models = useMemo(() => [...OFFICIAL_SHEET_MODELS, ...proprios.filter((m) => !m.id.startsWith("demo-"))], [proprios]);
  const [modelId, setModelId] = useState<string | undefined>(models[0]?.id);
  const [detectado, setDetectado] = useState<{ nome: string; score: number } | null>(null);
  const [data, setData] = useState<SheetData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<IssueKind | "all">("all");
  const [editing, setEditing] = useState<SheetModel | null>(null);
  const toast = useToast();

  const model = models.find((m) => m.id === modelId) ?? models[0];
  const result = useMemo(() => (data && model ? validateSheet(data, model) : null), [data, model]);
  const issues = result?.issues.filter((i) => filter === "all" || i.kind === filter) ?? [];
  const avisos = useMemo(() => (data ? conferirConteudo(data) : []), [data]);

  const onFile = async (f: File) => {
    setError(null);
    try {
      const d = await readSheetFile(f);
      setData(d); setFilter("all");
      // Sugere o modelo cujos cabeçalhos mais batem com os da planilha.
      const melhor = models.map((m) => ({ m, score: modelMatchScore(d.headers, m) })).sort((x, y) => y.score - x.score)[0];
      if (melhor && melhor.score > 0) { setModelId(melhor.m.id); setDetectado({ nome: melhor.m.name, score: melhor.score }); }
      else setDetectado(null);
    }
    catch (e) { setError((e as Error).message); setData(null); }
  };

  if (editing) {
    return (
      <ModelEditor
        initial={editing}
        onBack={() => setEditing(null)}
        onSave={(m) => { upsert(m); setModelId(m.id); setEditing(null); toast("Modelo salvo"); }}
        onDelete={proprios.some((m) => m.id === editing.id) ? () => { remove(editing.id); setEditing(null); setModelId(undefined); toast("Modelo removido"); } : undefined}
      />
    );
  }

  return (
    <>
      <PageHeader title="Validador de planilhas" subtitle="Compara a planilha do seller com o modelo oficial de importação em massa." onBack={onBack} />

      <div className="stack">
        <div className="card">
          <div className="row">
            <div>
              <h2>Modelo de referência</h2>
              <p className="card-sub">Modelos oficiais de importação em massa da Plugg.to. Ao enviar a planilha, o modelo é identificado automaticamente.</p>
            </div>
            <div className="spacer" />
            <button className="btn" onClick={() => setEditing({ id: uid(), name: "", version: 1, caseSensitiveHeaders: false, columns: [] })}><LuPlus /> Cadastrar modelo</button>
          </div>

          <div className="row" style={{ marginTop: 14 }}>
            <select className="select" style={{ maxWidth: 360 }} value={model?.id} onChange={(e) => { setModelId(e.target.value); setDetectado(null); }}>
              <optgroup label="Modelos oficiais">
                {models.filter((m) => m.official).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </optgroup>
              {models.some((m) => !m.official) && (
                <optgroup label="Cadastrados por você">
                  {models.filter((m) => !m.official).map((m) => <option key={m.id} value={m.id}>{m.name} · v{m.version}</option>)}
                </optgroup>
              )}
            </select>
            {model?.official
              ? <button className="btn ghost sm" onClick={() => setEditing({ ...model, id: uid(), name: `${model.name} (cópia)`, official: false, version: 0 })}><LuPencil /> Duplicar para ajustar</button>
              : model && <button className="btn ghost sm" onClick={() => setEditing(model)}><LuPencil /> Editar</button>}
            {model?.official && <span className="badge green">Oficial</span>}
            {model && <span className="muted small">{model.columns.length} colunas · {model.columns.filter((c) => c.required).length} obrigatórias</span>}
          </div>
          {model?.description && <p className="muted small" style={{ marginTop: 8 }}>{model.description}</p>}
          {detectado && <p className="small" style={{ marginTop: 6, color: "var(--accent-strong)" }}>Modelo identificado pela planilha: <strong>{detectado.nome}</strong> ({Math.round(detectado.score * 100)}% dos cabeçalhos reconhecidos). Se não for este, escolha outro acima.</p>}
        </div>

        {model && (
          <div className="card stack">
            <h2>Planilha do seller</h2>
            <FilePick onFile={onFile} label={data ? `Arquivo: ${data.fileName} — enviar outro` : "Enviar planilha"} />
            {error && <Notice tone="amber">{error}</Notice>}
          </div>
        )}

        {result && data && (
          <div className="card stack">
            <div className="row">
              <h2>Resultado</h2>
              <span className="muted small">{data.fileName} · {result.totalRows} linhas de dados</span>
              <div className="spacer" />
              {result.issues.length > 0 ? <span className="badge red">{result.issues.length} problema(s)</span>
                : avisos.length > 0 ? <span className="badge amber"><LuTriangleAlert /> Estrutura OK · {avisos.length} aviso(s)</span>
                : <span className="badge green"><LuCircleCheck /> Planilha OK</span>}
            </div>

            <div className="status-list">
              <SummaryLine ok={result.headers} label="Cabeçalhos" value="Duplicados" />
              <SummaryLine ok={result.requiredColumns} label="Colunas obrigatórias" />
              <SummaryLine ok={result.dataFormat} label="Formato dos dados" />
              <SummaryLine ok={result.emptyCells === 0} label="Campos vazios" value={`${result.emptyCells} encontrado(s)`} warn />
              <SummaryLine ok={result.unknownColumns === 0} label="Colunas não reconhecidas" value={`${result.unknownColumns} encontrada(s)`} warn />
              {result.headerVariations > 0 && <SummaryLine ok={false} label="Cabeçalhos com texto diferente do modelo" value={`${result.headerVariations} (reconhecidos)`} warn />}
              <SummaryLine ok={avisos.length === 0} label="Conferência do conteúdo" value={`${avisos.length} aviso(s)`} warn />
            </div>

            {avisos.length > 0 && (
              <section className="db-sec" aria-labelledby="conf-tit">
                <header className="db-sec-head">
                  <h2 id="conf-tit">Conferência do conteúdo</h2>
                  <span className="muted small">avisos sobre os valores; não mudam o resultado do modelo oficial</span>
                </header>
                <div className="tabela" role="table" aria-label="Avisos do conteúdo">
                  <div className="tabela-cab conf-grade" role="row">
                    <span role="columnheader">Linha</span><span role="columnheader">Coluna</span><span role="columnheader">Valor</span><span role="columnheader">Aviso</span>
                  </div>
                  {avisos.slice(0, 200).map((a, n) => (
                    <div key={n} className="tabela-linha conf-grade" role="row">
                      <span role="cell" className="mono small">{a.linhas.length > 4 ? `${a.linhas.slice(0, 4).join(", ")}…` : a.linhas.join(", ")}</span>
                      <span role="cell" className="small"><span className="mono muted">{a.colunaLetra} · </span>{a.coluna}</span>
                      <span role="cell" className="mono small conf-valor" title={JSON.stringify(a.valor)}>{JSON.stringify(a.valor)}</span>
                      <span role="cell" className="small"><span className={`estado ${a.nivel === "info" ? "blue" : "amber"}`}>{NOME_AVISO[a.tipo]}</span> <span className="muted">{a.mensagem}</span></span>
                    </div>
                  ))}
                </div>
                {avisos.length > 200 && <p className="muted small">Mostrando 200 de {avisos.length}.</p>}
              </section>
            )}

            {result.issues.length > 0 && (
              <>
                <div className="chips">
                  <button className={`chip ${filter === "all" ? "active" : ""}`} onClick={() => setFilter("all")}>Todos ({result.issues.length})</button>
                  {(Object.keys(KIND_LABEL) as IssueKind[]).map((k) => {
                    const n = result.issues.filter((i) => i.kind === k).length;
                    return n ? <button key={k} className={`chip ${filter === k ? "active" : ""}`} onClick={() => setFilter(k)}>{KIND_LABEL[k]} ({n})</button> : null;
                  })}
                </div>
                <div style={{ maxHeight: 420, overflow: "auto" }}>
                  <table className="table">
                    <thead><tr><th>Linha</th><th>Coluna</th><th>Valor</th><th>Problema</th></tr></thead>
                    <tbody>
                      {issues.slice(0, 500).map((i, n) => (
                        <tr key={n}>
                          <td className="mono">{i.row ?? "—"}</td>
                          <td>{i.columnLetter && <span className="mono muted">{i.columnLetter} · </span>}{i.column ?? "—"}</td>
                          <td className="mono">{i.value ?? ""}</td>
                          <td><strong style={{ fontWeight: 500 }}>{KIND_LABEL[i.kind]}.</strong> <span className="muted">{i.message}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {issues.length > 500 && <p className="muted small" style={{ padding: 10 }}>Mostrando 500 de {issues.length}.</p>}
                </div>
              </>
            )}
            <p className="muted small">A geração de cópia corrigida virá em uma próxima etapa, preservando o original e com sua confirmação.</p>
          </div>
        )}
      </div>
    </>
  );
}

function SummaryLine({ ok, label, value, warn }: { ok: boolean; label: string; value?: string; warn?: boolean }) {
  return (
    <div className="status-line">
      {ok ? <LuCircleCheck className="ok" /> : warn ? <LuTriangleAlert className="warn" /> : <LuCircleX className="bad" />}
      <span style={{ flex: 1 }}>{label}</span>
      <span className={ok ? "ok" : warn ? "warn" : "bad"} style={{ fontWeight: 500 }}>{value && !ok ? value : ok ? "Correto" : "Inconsistente"}</span>
    </div>
  );
}

/* Cadastro de modelo ------------------------------------------------------ */
function ModelEditor({ initial, onBack, onSave, onDelete }: { initial: SheetModel; onBack: () => void; onSave: (m: SheetModel) => void; onDelete?: () => void }) {
  const [name, setName] = useState(initial.name);
  const [json, setJson] = useState(JSON.stringify({ caseSensitiveHeaders: initial.caseSensitiveHeaders, columns: initial.columns }, null, 2));
  const [err, setErr] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);

  const parsed = useMemo(() => {
    try {
      const o = JSON.parse(json);
      if (!Array.isArray(o.columns)) throw new Error("\"columns\" deve ser uma lista.");
      for (const c of o.columns) if (!c.header || !c.type) throw new Error("Cada coluna precisa de \"header\" e \"type\".");
      return { ok: true as const, value: o };
    } catch (e) {
      return { ok: false as const, error: (e as Error).message };
    }
  }, [json]);

  const fromFile = async (f: File) => {
    try {
      const d = await readSheetFile(f);
      const columns = d.headers.filter((h) => h.trim()).map((h) => ({ header: h.trim(), required: true, allowEmpty: false, type: "text" }));
      setJson(JSON.stringify({ caseSensitiveHeaders: false, columns }, null, 2));
      if (!name) setName(f.name.replace(/\.[^.]+$/, ""));
      setErr(null);
    } catch (e) { setErr((e as Error).message); }
  };

  return (
    <>
      <PageHeader title={initial.name ? `Editar modelo` : "Cadastrar modelo"} subtitle="Defina colunas, obrigatoriedade e tipo de dado." onBack={onBack} />
      <div className="grid-2">
        <div className="card stack">
          <div>
            <label className="label" htmlFor="m-name">Nome do modelo</label>
            <input id="m-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: Atualização de estoque e preço" />
          </div>
          <FilePick onFile={fromFile} label="Importar cabeçalhos do arquivo modelo oficial" />
          {err && <Notice tone="amber">{err}</Notice>}
          <Notice>
            Ao importar, todas as colunas entram como obrigatórias e do tipo texto. Ajuste ao lado conforme as regras oficiais.
            Tipos: <span className="mono">text, integer, decimal, date, boolean, enum</span> (enum usa <span className="mono">enumValues</span>).
          </Notice>
        </div>
        <div className="card stack">
          <label className="label" htmlFor="m-json" style={{ marginBottom: -8 }}>Definição</label>
          <textarea id="m-json" className="textarea mono" style={{ minHeight: 360, fontSize: 12.5 }} value={json} onChange={(e) => setJson(e.target.value)} spellCheck={false} />
          {!parsed.ok && <span className="badge red">{parsed.error}</span>}
          <div className="row">
            {onDelete && (confirmDel
              ? <button className="btn" style={{ color: "var(--danger)" }} onClick={onDelete}>Confirmar remoção</button>
              : <button className="btn ghost" onClick={() => setConfirmDel(true)}>Remover</button>)}
            <div className="spacer" />
            <button className="btn" onClick={onBack}>Cancelar</button>
            <button
              className="btn primary"
              disabled={!parsed.ok || !name.trim()}
              onClick={() => parsed.ok && onSave({ id: initial.id, name: name.trim(), version: initial.version + 1, caseSensitiveHeaders: !!parsed.value.caseSensitiveHeaders, columns: parsed.value.columns })}
            >
              Salvar modelo
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
