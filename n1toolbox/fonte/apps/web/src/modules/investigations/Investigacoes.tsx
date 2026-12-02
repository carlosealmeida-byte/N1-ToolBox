import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  LuArrowLeft, LuCircleCheck, LuCopy, LuDownload, LuFileText, LuImage, LuInbox, LuLoader, LuPlus, LuSearch, LuTrash2, LuTriangleAlert,
} from "react-icons/lu";
import { Notice, PageHeader, useCopy, useToast } from "../../components/ui";
import { uid } from "../../data/storage";
import { casoCapturado } from "../../data/extension";
import { consultarStatus } from "../../data/status-plugg";
import { ESTADO_SERVICO, rotuloEventoEstado, statusDoCanal, type EstadoConsulta } from "../../../../../packages/core/status-plugg";
import {
  apagarInvestigacao, exportarRelatorio, guardarPrint, listarInvestigacoes, salvarInvestigacao, urlPrint,
} from "../../data/investigacoes";
import {
  buscar, CANAIS, CATEGORIAS, CLASSES, evidenciaDoStatus, faltando, nomeArquivo, novaEvidencia, novaInvestigacao, recorrencia, relatorioTecnico, SITUACOES, TIPOS,
  type ClasseEvidencia, type Evidencia, type Investigacao, type Situacao, type TipoEvidencia,
} from "../../../../../packages/core/investigacao";

/** Chave usada por outras telas para pedir que uma investigação seja aberta. */
export const ABRIR = "n1toolbox:investigacoes.abrir";

/** Cabeçalho: de página (tela própria) ou de seção (dentro da Análise de Chamados). */
function Cabecalho({ embutido, title, subtitle, onBack, actions }: { embutido?: boolean; title: string; subtitle?: string; onBack?: () => void; actions?: ReactNode }) {
  if (!embutido) return <PageHeader title={title} subtitle={subtitle} onBack={onBack} actions={actions} />;
  return (
    <div className="stack" style={{ gap: 4, marginBottom: 16 }}>
      {onBack && <div><button className="btn ghost sm" onClick={onBack}><LuArrowLeft /> Voltar para a lista</button></div>}
      <div className="row" style={{ alignItems: "flex-end" }}>
        <div style={{ minWidth: 0 }}><h2 style={{ fontSize: 20 }}>{title}</h2>{subtitle && <p className="muted small" style={{ marginTop: 2 }}>{subtitle}</p>}</div>
        <div className="spacer" />{actions}
      </div>
    </div>
  );
}

const quando = (iso?: string) => (iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
const TOM: Record<Situacao, string> = { aberta: "amber", encaminhada: "", concluida: "green" };
const TOM_CLASSE: Record<ClasseEvidencia, string> = { direta: "tone-teal", relacionada: "neutral", hipotese: "tone-purple", teste: "tone-blue", resultado: "tone-green" };

/** Central de Evidências e Histórico de investigações (guardado só neste computador, pelo motor). */
export function Investigacoes({ embutido = false }: { embutido?: boolean }) {
  const [lista, setLista] = useState<Investigacao[] | null>(null);
  const [erro, setErro] = useState("");
  const [aberta, setAberta] = useState<Investigacao | null>(null);
  const [q, setQ] = useState("");
  const [situacao, setSituacao] = useState<Situacao | "">("");
  const [marketplace, setMarketplace] = useState("");

  const carregar = useCallback(async () => {
    try { setLista(await listarInvestigacoes()); setErro(""); } catch (e) { setErro((e as Error).message); setLista([]); }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);
  // outra tela (Diagnóstico guiado) pode pedir para abrir uma investigação recém-criada
  useEffect(() => {
    if (!lista) return;
    let id = "";
    try { id = window.sessionStorage.getItem(ABRIR) ?? ""; window.sessionStorage.removeItem(ABRIR); } catch { /* sem sessionStorage */ }
    const alvo = id && lista.find((i) => i.id === id);
    if (alvo) setAberta(alvo);
  }, [lista]);

  const filtradas = useMemo(() => buscar(lista ?? [], q, { situacao, marketplace }), [lista, q, situacao, marketplace]);
  const rec = useMemo(() => recorrencia(lista ?? []), [lista]);
  const mercados = useMemo(() => [...new Set((lista ?? []).map((i) => i.marketplace).filter(Boolean))].sort(), [lista]);

  if (aberta) {
    return <Editor embutido={embutido} inicial={aberta} onVoltar={() => { setAberta(null); void carregar(); }}
      onSalva={(i) => setLista((l) => [i, ...(l ?? []).filter((x) => x.id !== i.id)])} />;
  }

  return (
    <>
      <Cabecalho embutido={embutido} title="Investigações" subtitle="Registre evidências com a origem de cada uma e gere o relatório técnico para o N2. Tudo fica só neste computador."
        actions={<button className="btn primary sm" onClick={() => setAberta(novaInvestigacao(uid()))}><LuPlus /> Nova investigação</button>} />
      <div className="stack">
        {erro && <Notice tone="amber">{erro}</Notice>}
        <div className="hub-grid" style={{ gridTemplateColumns: "minmax(0, 1.6fr) minmax(0, 1fr)" }}>
          <div className="card stack" style={{ gap: 10 }}>
            <div className="row">
              <div style={{ position: "relative", flex: 1, minWidth: 200 }}>
                <LuSearch style={{ position: "absolute", left: 10, top: 11, opacity: 0.5 }} />
                <input className="input" style={{ paddingLeft: 32 }} placeholder="Buscar por chamado, seller, pedido, texto ou evidência" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              <select className="select" style={{ width: 170 }} value={situacao} onChange={(e) => setSituacao(e.target.value as Situacao | "")}>
                <option value="">Todas as situações</option>
                {(Object.keys(SITUACOES) as Situacao[]).map((s) => <option key={s} value={s}>{SITUACOES[s]}</option>)}
              </select>
              {mercados.length > 0 && (
                <select className="select" style={{ width: 170 }} value={marketplace} onChange={(e) => setMarketplace(e.target.value)}>
                  <option value="">Todos os canais</option>
                  {mercados.map((m) => <option key={m}>{m}</option>)}
                </select>
              )}
            </div>
            {!lista && <p className="muted small"><LuLoader className="spin" /> Carregando…</p>}
            {lista && !lista.length && !erro && (
              <div className="muted" style={{ textAlign: "center", padding: "36px 12px" }}>
                <LuInbox style={{ fontSize: 28, opacity: 0.6 }} />
                <p style={{ marginTop: 8 }}>Nenhuma investigação registrada ainda.</p>
                <p className="small">Clique em <strong>Nova investigação</strong> para começar a juntar evidências de um chamado.</p>
              </div>
            )}
            {lista && lista.length > 0 && !filtradas.length && <p className="muted small">Nada encontrado com esses filtros.</p>}
            <div className="status-list">
              {filtradas.map((i) => (
                <button key={i.id} className="status-line inv-item" onClick={() => setAberta(i)}>
                  <LuFileText className="muted" />
                  <div style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                    <div style={{ fontWeight: 500 }}>{i.chamado ? `Chamado ${i.chamado}` : "Sem número de chamado"}{i.problema && ` · ${i.problema}`}</div>
                    <div className="muted small">
                      {[i.marketplace, i.categoria, i.seller && `seller ${i.seller}`, `${i.evidencias.length} ${i.evidencias.length === 1 ? "evidência" : "evidências"}`, `atualizada ${quando(i.atualizadaEm)}`].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  <span className={`badge ${TOM[i.situacao]}`}>{SITUACOES[i.situacao]}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="card stack" style={{ gap: 10 }}>
            <h2 style={{ fontSize: 17 }}>Recorrência registrada</h2>
            <p className="muted small">Contagem das investigações guardadas aqui, sem estimativa. Quanto mais o time registra, mais útil fica.</p>
            {!rec.marketplaces.length && !rec.categorias.length && <p className="muted small">Ainda sem dados: preencha canal e categoria nas investigações.</p>}
            {rec.marketplaces.length > 0 && <Contagem titulo="Por canal" itens={rec.marketplaces} />}
            {rec.categorias.length > 0 && <Contagem titulo="Por categoria" itens={rec.categorias} />}
          </div>
        </div>
      </div>
    </>
  );
}

function Contagem({ titulo, itens }: { titulo: string; itens: [string, number][] }) {
  const max = itens[0]?.[1] ?? 1;
  return (
    <div>
      <div className="label">{titulo}</div>
      {itens.slice(0, 8).map(([k, n]) => (
        <div key={k} className="inv-barra"><span>{k}</span><div><i style={{ width: `${(n / max) * 100}%` }} /></div><strong>{n}</strong></div>
      ))}
    </div>
  );
}


function Editor({ embutido, inicial, onVoltar, onSalva }: { embutido: boolean; inicial: Investigacao; onVoltar: () => void; onSalva: (i: Investigacao) => void }) {
  const [inv, setInv] = useState(inicial);
  const [estado, setEstado] = useState<{ t: "salvo" | "salvando" | "erro" | "novo"; msg?: string; em?: string }>({ t: inicial.atualizadaEm ? "salvo" : "novo", em: inicial.atualizadaEm });
  const [confirmar, setConfirmar] = useState(false);
  const [aviso, setAviso] = useState("");
  const copy = useCopy();
  const toast = useToast();
  const alterado = useRef(false);

  const set = (p: Partial<Investigacao>) => { alterado.current = true; setInv((a) => ({ ...a, ...p })); };
  const setEv = (id: string, p: Partial<Evidencia>) => set({ evidencias: inv.evidencias.map((e) => (e.id === id ? { ...e, ...p } : e)) });

  // salva sozinho, um pouco depois da última digitação
  useEffect(() => {
    if (!alterado.current) return;
    setEstado({ t: "salvando" });
    const t = window.setTimeout(async () => {
      try {
        const s = await salvarInvestigacao(inv);
        onSalva(s);
        setEstado({ t: "salvo", em: s.atualizadaEm });
      } catch (e) { setEstado({ t: "erro", msg: (e as Error).message }); }
    }, 700);
    return () => window.clearTimeout(t);
  }, [inv]); // eslint-disable-line react-hooks/exhaustive-deps

  const puxarChamado = async () => {
    const c = await casoCapturado();
    if (!c) { setAviso("Nenhum chamado recebido da extensão ainda. No Salesforce, abra o caso e use o botão do N1 Toolbox."); return; }
    set({
      chamado: inv.chamado || c.numero, problema: inv.problema || c.assunto, descricao: inv.descricao || c.descricao,
    });
    setAviso(`Chamado ${c.numero || c.id} recebido do Salesforce. Só os campos vazios foram preenchidos.`);
  };

  const adicionarPrint = async (arquivo: File) => {
    try {
      const ref = await guardarPrint(arquivo);
      set({ evidencias: [...inv.evidencias, { ...novaEvidencia(uid()), tipo: "print", titulo: arquivo.name === "image.png" ? "" : arquivo.name, imagem: ref }] });
    } catch (e) { toast((e as Error).message); }
  };

  const colar = (ev: React.ClipboardEvent) => {
    const item = [...ev.clipboardData.items].find((i) => i.type.startsWith("image/"));
    const f = item?.getAsFile();
    if (f) { ev.preventDefault(); void adicionarPrint(f); }
  };

  const relatorio = relatorioTecnico(inv);
  const falta = faltando(inv);

  const exportar = async () => {
    try {
      const r = await exportarRelatorio(nomeArquivo(inv), relatorio);
      toast(r.abriuPasta ? "Relatório salvo em Downloads\\N1 Toolbox" : `Relatório salvo em ${r.caminho}`);
    } catch (e) { toast((e as Error).message); }
  };

  const apagar = async () => {
    if (!confirmar) { setConfirmar(true); return; }
    try { await apagarInvestigacao(inv.id); toast("Investigação apagada"); onVoltar(); } catch (e) { toast((e as Error).message); }
  };

  const campo = (k: keyof Investigacao, rotulo: string, ph = "", linhas = 3) => (
    <div>
      <label className="label" htmlFor={`inv-${k}`}>{rotulo}</label>
      <textarea id={`inv-${k}`} className="textarea" rows={linhas} placeholder={ph} value={inv[k] as string} onChange={(e) => set({ [k]: e.target.value } as Partial<Investigacao>)} />
    </div>
  );

  return (
    <>
      <Cabecalho embutido={embutido} title={inv.chamado ? `Investigação · Chamado ${inv.chamado}` : "Nova investigação"} onBack={onVoltar}
        subtitle={estado.t === "salvando" ? "Salvando…" : estado.t === "erro" ? `Não salvou: ${estado.msg}` : estado.t === "salvo" ? `Salvo neste computador ${quando(estado.em)}` : "Ainda não salva: comece a preencher."}
        actions={
          <div className="row">
            <button className="btn ghost sm" onClick={() => void puxarChamado()}><LuInbox /> Usar chamado aberto</button>
            <button className={`btn sm ${confirmar ? "danger" : "ghost"}`} onClick={() => void apagar()} onBlur={() => setConfirmar(false)}>
              <LuTrash2 /> {confirmar ? "Confirmar: apagar" : "Apagar"}
            </button>
          </div>
        } />
      <div className="stack">
        {aviso && <div className="notice accent"><LuCircleCheck /><div>{aviso}</div></div>}
        {estado.t === "erro" && <Notice tone="amber">{estado.msg}</Notice>}
        <div className="hub-grid" style={{ gridTemplateColumns: "minmax(0, 1.35fr) minmax(0, 1fr)" }}>
          <div className="stack">
            <div className="card stack" style={{ gap: 12 }}>
              <h2 style={{ fontSize: 17 }}>Caso</h2>
              <div className="grid-2">
                <div><label className="label" htmlFor="inv-ch">Número do chamado</label><input id="inv-ch" className="input" value={inv.chamado} onChange={(e) => set({ chamado: e.target.value })} /></div>
                <div><label className="label" htmlFor="inv-sel">ID do seller</label><input id="inv-sel" className="input" value={inv.seller} onChange={(e) => set({ seller: e.target.value })} placeholder="ID Plugg" /></div>
                <div>
                  <label className="label" htmlFor="inv-mk">Marketplace / canal</label>
                  <select id="inv-mk" className="select" value={inv.marketplace} onChange={(e) => set({ marketplace: e.target.value })}>
                    <option value="">Selecione</option>{CANAIS.map((c) => <option key={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="inv-cat">Categoria</label>
                  <select id="inv-cat" className="select" value={inv.categoria} onChange={(e) => set({ categoria: e.target.value })}>
                    <option value="">Selecione</option>{CATEGORIAS.map((c) => <option key={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="inv-sit">Situação</label>
                  <select id="inv-sit" className="select" value={inv.situacao} onChange={(e) => set({ situacao: e.target.value as Situacao })}>
                    {(Object.keys(SITUACOES) as Situacao[]).map((s) => <option key={s} value={s}>{SITUACOES[s]}</option>)}
                  </select>
                </div>
                <div><label className="label" htmlFor="inv-pb">Resumo do problema</label><input id="inv-pb" className="input" value={inv.problema} onChange={(e) => set({ problema: e.target.value })} placeholder="Ex.: estoque não atualiza na Shopee" /></div>
              </div>
              {campo("identificadores", "Pedidos, SKUs e outros identificadores", "Um por linha", 2)}
              {campo("descricao", "Descrição", "O que o seller relatou e o que você viu.")}
              {campo("passos", "Passos para reproduzir", "1. …\n2. …")}
              <div className="grid-2">
                {campo("esperado", "Resultado esperado", "", 2)}
                {campo("obtido", "Resultado obtido", "", 2)}
              </div>
            </div>

            <div className="card stack" style={{ gap: 10 }} onPaste={colar}>
              <div className="row">
                <h2 style={{ fontSize: 17 }}>Evidências</h2>
                <div className="spacer" />
                <label className="btn sm" style={{ cursor: "pointer" }}><LuImage /> Print
                  <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void adicionarPrint(f); e.target.value = ""; }} />
                </label>
                <button className="btn sm" onClick={() => set({ evidencias: [...inv.evidencias, novaEvidencia(uid())] })}><LuPlus /> Evidência</button>
              </div>
              <p className="muted small">Diga de onde veio cada uma (Kibana, Salesforce, banco, retorno da API) e se é fato, informação relacionada ou hipótese. Cole um print aqui com Ctrl+V.</p>
              {!inv.evidencias.length && <p className="muted small" style={{ padding: "8px 0" }}>Nenhuma evidência ainda.</p>}
              {inv.evidencias.map((e) => (
                <div key={e.id} className="inv-ev">
                  <div className="row" style={{ gap: 6 }}>
                    <select className="select" style={{ width: 170 }} value={e.tipo} onChange={(ev) => setEv(e.id, { tipo: ev.target.value as TipoEvidencia })}>
                      {(Object.keys(TIPOS) as TipoEvidencia[]).map((t) => <option key={t} value={t}>{TIPOS[t]}</option>)}
                    </select>
                    <select className="select" style={{ width: 190 }} value={e.classe} title={CLASSES[e.classe].explica} onChange={(ev) => setEv(e.id, { classe: ev.target.value as ClasseEvidencia })}>
                      {(Object.keys(CLASSES) as ClasseEvidencia[]).map((c) => <option key={c} value={c}>{CLASSES[c].nome}</option>)}
                    </select>
                    <span className={`tag ${TOM_CLASSE[e.classe]}`} style={{ fontSize: 11, padding: "1px 8px" }}>{quando(e.em)}</span>
                    <div className="spacer" />
                    <button className="btn ghost sm" title="Remover evidência" onClick={() => set({ evidencias: inv.evidencias.filter((x) => x.id !== e.id) })}><LuTrash2 /></button>
                  </div>
                  <div className="grid-2" style={{ marginTop: 6 }}>
                    <input className="input" placeholder="Título (ex.: retorno do estoque na Shopee)" value={e.titulo} onChange={(ev) => setEv(e.id, { titulo: ev.target.value })} />
                    <input className="input" placeholder="Origem (ex.: Kibana, índice X, 02/12 10h)" value={e.origem} onChange={(ev) => setEv(e.id, { origem: ev.target.value })} />
                  </div>
                  <input className="input" style={{ marginTop: 6 }} placeholder="Link (opcional)" value={e.link} onChange={(ev) => setEv(e.id, { link: ev.target.value })} />
                  {e.imagem
                    ? <img className="inv-print" src={urlPrint(e.imagem)} alt={e.titulo || "Print da evidência"} />
                    : <textarea className="textarea mono" style={{ marginTop: 6 }} rows={e.tipo === "log" || e.tipo === "payload" || e.tipo === "api" ? 4 : 2}
                        placeholder="Conteúdo: trecho do log, retorno, payload ou o que foi observado" value={e.conteudo} onChange={(ev) => setEv(e.id, { conteudo: ev.target.value })} />}
                </div>
              ))}
            </div>

            <div className="card stack" style={{ gap: 12 }}>
              <h2 style={{ fontSize: 17 }}>Conclusão</h2>
              {campo("hipoteses", "Hipóteses (ainda não confirmadas)", "", 2)}
              {campo("conclusao", "Conclusão", "Só o que foi comprovado.", 2)}
              {campo("pendencias", "Pendências", "O que falta verificar ou quem precisa responder.", 2)}
            </div>
          </div>

          <div className="stack" style={{ position: "sticky", top: 96, alignSelf: "start" }}>
            <StatusCanal canal={inv.marketplace} jaAdicionados={inv.evidencias.filter((e) => e.tipo === "status").map((e) => e.titulo)}
              onAdicionar={(item, em) => set({ evidencias: [...inv.evidencias, evidenciaDoStatus(uid(), item, em)] })} />
            <div className="card stack" style={{ gap: 10 }}>
              <div className="row">
                <h2 style={{ fontSize: 17 }}>Relatório técnico</h2><div className="spacer" />
                {falta.length ? <span className="badge amber"><LuTriangleAlert /> {falta.length} pendente(s)</span> : <span className="badge green"><LuCircleCheck /> Completo</span>}
              </div>
              {falta.length > 0 && <p className="small" style={{ color: "var(--warn)" }}>Falta: {falta.join("; ")}.</p>}
              <pre className="codebox" style={{ minHeight: 200, maxHeight: 460 }}>{relatorio}</pre>
              <div className="row">
                <button className="btn primary" onClick={() => void copy(relatorio, "Relatório copiado")}><LuCopy /> Copiar</button>
                <button className="btn" onClick={() => void exportar()}><LuDownload /> Exportar .md</button>
                {estado.t === "salvando" && <LuLoader className="spin muted" />}
              </div>
              <p className="muted small">Prints não vão no texto: anexe-os ao caso. O app não envia nada ao Salesforce nem ao Jira sozinho.</p>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

type ItemStatus = { titulo: string; estado: string; link: string; detalhe: string };

/** O que a página de status da Plugg.to diz agora sobre o canal do chamado (só o que ela publica). */
function StatusCanal({ canal, jaAdicionados, onAdicionar }: { canal: string; jaAdicionados: string[]; onAdicionar: (i: ItemStatus, consultadoEm: string | null) => void }) {
  const [c, setC] = useState<EstadoConsulta | null>(null);
  const [erro, setErro] = useState(false);
  useEffect(() => { consultarStatus().then((r) => { setC(r); setErro(false); }).catch(() => setErro(true)); }, [canal]);
  const st = statusDoCanal(c, canal);
  const itens: ItemStatus[] = [
    ...st.incidentes.map((e) => ({ titulo: e.titulo, estado: `Incidente · ${rotuloEventoEstado(e.estado)}`, link: e.link, detalhe: e.ultimaAtualizacao })),
    ...st.servicos.map((s) => ({ titulo: s.nome, estado: ESTADO_SERVICO[s.status].rotulo, link: c?.dados?.pagina ?? "", detalhe: s.descricao })),
  ];
  return (
    <div className="card stack" style={{ gap: 8 }}>
      <div className="row">
        <h2 style={{ fontSize: 15 }}>Status da Plugg.to{canal ? ` · ${canal}` : ""}</h2><div className="spacer" />
        {c && !erro && <span className={`badge ${!st.atual ? "" : itens.length ? "amber" : "green"}`}>{!st.atual ? "Desatualizado" : itens.length ? `${itens.length} aviso(s)` : "Nada aberto"}</span>}
      </div>
      {erro && <p className="muted small">Não foi possível consultar o status agora (aba Status da Plugg.to).</p>}
      {c && !st.atual && <p className="muted small">A última consulta não é atual; confira na aba Status da Plugg.to antes de usar.</p>}
      {c && st.atual && !itens.length && <p className="muted small">{canal ? "Nenhum incidente aberto nem serviço fora do normal para este canal ou para a Plugg.to." : "Escolha o canal para ver os avisos dele. Nenhum incidente geral aberto."}</p>}
      {itens.map((i) => {
        const ja = jaAdicionados.includes(i.titulo);
        return (
          <div key={i.titulo} className="status-line" style={{ alignItems: "flex-start" }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 500 }}>{i.titulo}</div>
              <div className="muted small">{i.estado}</div>
            </div>
            <button className="btn ghost sm" disabled={ja} title="Entra como informação relacionada: não prova a causa do chamado" onClick={() => onAdicionar(i, st.consultadoEm)}>
              {ja ? <><LuCircleCheck /> Adicionado</> : <><LuPlus /> Evidência</>}
            </button>
          </div>
        );
      })}
    </div>
  );
}
