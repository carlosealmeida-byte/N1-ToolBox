import { useEffect, useMemo, useState } from "react";
import { LuBookOpen, LuCircleAlert, LuCopy, LuExternalLink, LuLoader, LuSearch, LuSend, LuShieldCheck } from "react-icons/lu";
import { searchKb, type KbArticle } from "../../../../../packages/core/knowledge";
import { Notice, PageHeader, useCopy, useToast } from "../../components/ui";
import { uid, useCollection, useSetting } from "../../data/storage";
import { HELP_CENTER } from "../../data/help-center";
import {
  buscarJira, casoCapturado, detalheJira, EVENTO_CASO, extensaoDisponivel, termosDoChamado, UNIDADE_ESPERADA, unidadeDoCaso, urlBuscaSalesforce,
  type CasoSalesforce, type JiraIssueDetalhe, type JiraIssueResumo,
} from "../../data/extension";
import type { RouteId } from "../../app/routes";

const HELP: KbArticle[] = HELP_CENTER.map((h, i) => ({ id: `help-${i}`, title: h.title, body: h.category, category: h.category, source: "central-ajuda", sourceName: "Central de Ajuda Plugg.to", url: h.url, status: "aprovado", updatedAt: "" }));

export const SF_PADRAO = "https://suportelinx.lightning.force.com";

export function Analysis({ go }: { go: (r: RouteId) => void }) {
  const kb = useCollection<KbArticle>("kb.articles", () => []);
  const [, setN2] = useSetting<Record<string, unknown>>("n2.rascunho", {});
  const [sfBase] = useSetting("sf.base", SF_PADRAO);
  const [ext, setExt] = useState<boolean | null>(null);
  const [caso, setCaso] = useState<CasoSalesforce | null>(null);
  const [texto, setTexto] = useState("");
  const [termos, setTermos] = useState("");
  const [busca, setBusca] = useState("");
  const [jira, setJira] = useState<{ carregando: boolean; erro?: string; issues?: JiraIssueResumo[]; urlBusca?: string }>({ carregando: false });
  const [aberta, setAberta] = useState<JiraIssueDetalhe | null>(null);
  const [carregandoIssue, setCarregandoIssue] = useState<string | null>(null);
  const copy = useCopy();
  const toast = useToast();

  // Chamado enviado pela extensão ("Analisar no N1 Toolbox"). Só chamados da Unidade de Negócio PLUGG.TO
  // são pesquisados; os de outra unidade aparecem com o aviso e nada é buscado.
  useEffect(() => {
    const carregar = async () => {
      setExt(await extensaoDisponivel());
      const c = await casoCapturado();
      if (!c) return;
      setCaso(c);
      setTexto([c.assunto, c.descricao].filter(Boolean).join("\n\n"));
      setJira({ carregando: false }); setAberta(null);
      if (unidadeDoCaso(c) === "outra") { setTermos(""); setBusca(""); return; }
      const tt = termosDoChamado(`${c.assunto}\n${c.assunto}\n${c.descricao}`);
      setTermos(tt); setBusca(tt);
    };
    void carregar();
    window.addEventListener(EVENTO_CASO, carregar);
    return () => window.removeEventListener(EVENTO_CASO, carregar);
  }, []);
  const unidade = caso ? unidadeDoCaso(caso) : null;
  const bloqueado = unidade === "outra";

  const hitsKb = useMemo(() => (busca ? searchKb([...kb.items, ...HELP], busca, 12) : []), [kb.items, busca]);
  const maxScore = hitsKb[0]?.score ?? 1;

  useEffect(() => {
    if (!busca || !ext) return;
    setJira({ carregando: true }); setAberta(null);
    buscarJira(busca).then((r) => setJira({ carregando: false, issues: r.issues, urlBusca: r.urlBusca }))
      .catch((e) => setJira({ carregando: false, erro: (e as Error).message }));
  }, [busca, ext]);

  const pesquisar = () => {
    if (bloqueado) return;
    const t = termos.trim() || termosDoChamado(texto);
    setTermos(t); setBusca(t);
  };

  const abrirIssue = async (key: string) => {
    if (aberta?.key === key) { setAberta(null); return; }
    setCarregandoIssue(key);
    try { setAberta(await detalheJira(key)); } catch (e) { toast((e as Error).message); }
    setCarregandoIssue(null);
  };

  const levarN2 = () => {
    setN2((r) => ({ ...r, chamado: caso?.numero ?? (r as { chamado?: string }).chamado ?? "", acontecendo: texto }));
    go("n2");
  };

  const registrarNaBase = () => {
    const linhas = [
      `Sintomas:\n${texto.trim()}`,
      jira.issues?.length ? `Bugs/issues relacionados (verificar antes de confirmar):\n${jira.issues.slice(0, 5).map((i) => `- ${i.key} ${i.titulo} [${i.status}] ${i.url}`).join("\n")}` : "",
      "Causa identificada:\n(preencher após a confirmação)", "Solução:\n(preencher após a confirmação)",
      caso ? `Chamado de origem: ${caso.numero || caso.id} ${caso.url}` : "",
    ].filter(Boolean);
    kb.upsert({ id: uid(), title: caso?.assunto || termos || "Análise de chamado", body: linhas.join("\n\n"), category: "Análises", source: "analise",
      sourceName: "Análises do N1", status: "revisao", updatedAt: new Date().toISOString() });
    toast("Rascunho criado na Base de Conhecimento (aguardando revisão)");
  };

  return (
    <>
      <PageHeader title="Análise de Chamados" subtitle="Encontre casos e bugs semelhantes a partir do chamado aberto no Salesforce." />
      <div className="hub-grid" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.25fr)" }}>
        <div className="stack">
          <div className="card stack">
            <div className="row"><h2>Chamado</h2><div className="spacer" />
              {caso && <a className="btn ghost sm" href={caso.url} target="_blank" rel="noreferrer"><LuExternalLink /> Abrir no Salesforce</a>}
            </div>
            {ext === false && (
              <Notice tone="amber">Extensão não detectada. Instale-a (Configurações → Extensão) para receber o chamado do Salesforce e pesquisar no Jira com a sua sessão. Você ainda pode colar o texto do chamado abaixo.</Notice>
            )}
            {ext && !caso && <Notice>No Salesforce, abra o caso, clique no ícone N1 da barra do navegador e escolha <strong>Analisar no N1 Toolbox</strong>. Ou cole o texto abaixo.</Notice>}
            {caso && (
              <div className="small" style={{ display: "grid", gap: 4 }}>
                <div><strong style={{ fontSize: 15 }}>{caso.numero ? `Chamado ${caso.numero}` : caso.id}</strong> {caso.status && <span className="badge" style={{ marginLeft: 6 }}>{caso.status}</span>}</div>
                {caso.conta && <div className="muted">{caso.conta}</div>}
                {unidade === "ok" && <div className="small" style={{ color: "var(--success)" }}>Unidade de Negócio: {caso.unidadeNegocio}</div>}
                {unidade === "desconhecida" && <div className="small" style={{ color: "var(--warn)" }}>Unidade de Negócio não visível na tela do Salesforce. Confira se o chamado é da {UNIDADE_ESPERADA}.</div>}
                {unidade === "outra" && <div className="small" style={{ color: "var(--danger)" }}>Unidade de Negócio: {caso.unidadeNegocio}. Só chamados da {UNIDADE_ESPERADA} são analisados.</div>}
                <div className="muted">{Object.keys(caso.campos).length} campos e {caso.comentarios.length} comentários lidos da tela · {caso.capturadoEm ? new Date(caso.capturadoEm).toLocaleTimeString("pt-BR") : ""}</div>
              </div>
            )}
            <div>
              <label className="label" htmlFor="an-txt">Assunto e descrição</label>
              <textarea id="an-txt" className="textarea" style={{ minHeight: 150 }} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Cole aqui o assunto e a descrição do chamado…" />
            </div>
            {caso && caso.comentarios.length > 0 && (
              <details>
                <summary className="small" style={{ cursor: "pointer" }}>Comentários e histórico visíveis ({caso.comentarios.length})</summary>
                <div className="qlist" style={{ marginTop: 8, maxHeight: 220 }}>
                  {caso.comentarios.map((c, i) => <div key={i} className="small" style={{ padding: "6px 10px", borderBottom: "1px solid var(--border)", whiteSpace: "pre-wrap" }}>{c}</div>)}
                </div>
              </details>
            )}
            <div>
              <label className="label" htmlFor="an-q">Termos de busca</label>
              <div className="input-wrap">
                <input id="an-q" className="input" value={termos} onChange={(e) => setTermos(e.target.value)} onKeyDown={(e) => e.key === "Enter" && pesquisar()} placeholder="Gerados do chamado — ajuste se quiser" />
                <button className="btn primary" disabled={bloqueado || (!texto.trim() && !termos.trim())} onClick={pesquisar}><LuSearch /> Pesquisar</button>
              </div>
            </div>
            <div className="row">
              <button className="btn" disabled={!texto.trim()} onClick={levarN2}><LuSend /> Preparar para N2</button>
              <button className="btn ghost" disabled={!busca} onClick={registrarNaBase}><LuBookOpen /> Registrar na base</button>
            </div>
          </div>

          <div className="card stack" style={{ gap: 8 }}>
            <h2>Fontes</h2>
            <Fonte ok label="Base de Conhecimento e Central de Ajuda" detalhe="Pesquisa local." />
            <Fonte ok={!!ext && !jira.erro} label="Jira (pluggto.atlassian.net)" detalhe={ext ? (jira.erro ? jira.erro : "Pela sua sessão no navegador, via extensão.") : "Requer a extensão."} />
            <Fonte ok={false} label="Salesforce — chamados semelhantes" detalhe="Sem API autorizada: a busca abre no próprio Salesforce, com a sua sessão." />
            <Fonte ok={false} label="Sugestão de solução por IA" detalhe="Desativada até autorização da empresa." />
          </div>
        </div>

        <div className="stack">
          {!busca ? (
            <div className="card"><p className="muted">Os resultados aparecem aqui, com origem, link e relevância. Nada é enviado ao cliente automaticamente.</p></div>
          ) : (
            <>
              <div className="card stack" style={{ gap: 8 }}>
                <div className="row"><h2>Salesforce</h2><div className="spacer" />
                  <button className="btn sm" onClick={() => copy(busca, "Termos copiados")}><LuCopy /> Copiar termos</button>
                  <a className="btn primary sm" href={urlBuscaSalesforce(sfBase, busca)} target="_blank" rel="noreferrer"><LuExternalLink /> Buscar casos semelhantes</a>
                </div>
                <p className="muted small">Abre a busca do Salesforce com os termos, usando o login que você já tem no navegador.</p>
              </div>

              <div className="card stack" style={{ gap: 8 }}>
                <div className="row"><h2>Jira</h2>{jira.issues && <span className="badge">{jira.issues.length}</span>}<div className="spacer" />
                  {jira.urlBusca && <a className="btn ghost sm" href={jira.urlBusca} target="_blank" rel="noreferrer"><LuExternalLink /> Ver no Jira</a>}
                </div>
                {!ext && <p className="muted small">Instale a extensão para pesquisar no Jira com a sua sessão.</p>}
                {jira.carregando && <p className="muted small"><LuLoader className="spin" /> Pesquisando no Jira…</p>}
                {jira.erro && <Notice tone="amber">{jira.erro}</Notice>}
                {jira.issues?.length === 0 && <p className="muted small">Nenhuma issue encontrada com esses termos.</p>}
                {jira.issues?.map((i) => (
                  <div key={i.key} style={{ borderBottom: "1px solid var(--border)", paddingBottom: 8 }}>
                    <button className="list-item" style={{ padding: 8 }} onClick={() => abrirIssue(i.key)}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <h4><span className="mono" style={{ color: "var(--accent)" }}>{i.key}</span> {i.titulo}</h4>
                        <div className="row small" style={{ marginTop: 4 }}>
                          <span className="badge">{i.status}</span><span className="muted">{i.tipo}{i.prioridade && ` · ${i.prioridade}`}</span>
                          {i.versoes.length > 0 && <span className="badge green">Corrigido em {i.versoes.join(", ")}</span>}
                          {i.resolucao && <span className="muted">· {i.resolucao}</span>}
                        </div>
                      </div>
                      {carregandoIssue === i.key && <LuLoader className="spin" />}
                    </button>
                    {aberta?.key === i.key && (
                      <div className="stack small" style={{ gap: 8, padding: "4px 8px 0" }}>
                        <a href={aberta.url} target="_blank" rel="noreferrer" style={{ color: "var(--accent)" }}>Abrir {aberta.key} no Jira ↗</a>
                        {aberta.descricao && <div style={{ whiteSpace: "pre-wrap" }}><strong>Descrição</strong>{"\n"}{aberta.descricao.slice(0, 1500)}</div>}
                        {aberta.comentarios.length > 0 && <div><strong>Comentários / análises</strong>
                          {aberta.comentarios.map((c, k) => <div key={k} className="output" style={{ marginTop: 6, wordBreak: "normal", whiteSpace: "pre-wrap" }}><span className="muted">{c.autor} · {new Date(c.data).toLocaleDateString("pt-BR")}</span>{"\n"}{c.texto.slice(0, 1200)}</div>)}
                        </div>}
                        {aberta.relacionadas.length > 0 && <div className="muted">Relacionadas: {aberta.relacionadas.join(", ")}</div>}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="card stack" style={{ gap: 6 }}>
                <div className="row"><h2>Base de Conhecimento</h2><span className="badge">{hitsKb.length}</span></div>
                {hitsKb.length === 0 && <p className="muted small">Nada encontrado na base. Importe mais documentação em Base de Conhecimento.</p>}
                {hitsKb.map((h) => (
                  <a key={h.article.id} className="list-item" href={h.article.url ?? "#/knowledge"} target={h.article.url ? "_blank" : undefined} rel="noreferrer" style={{ textDecoration: "none", color: "inherit" }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <h4>{h.article.title}</h4>
                      <p>{h.article.url ? h.article.category : h.snippet}</p>
                      <div className="row small" style={{ marginTop: 4 }}>
                        <span className="tag" style={{ fontSize: 11, padding: "1px 8px" }}>{h.article.sourceName}</span>
                        <span className="muted">relevância {Math.round((h.score / maxScore) * 100)}%</span>
                        {h.article.status === "revisao" && <span className="badge amber" style={{ fontSize: 11 }}>Não confirmado</span>}
                      </div>
                    </div>
                  </a>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}

function Fonte({ ok, label, detalhe }: { ok: boolean; label: string; detalhe: string }) {
  return (
    <div className="row small" style={{ flexWrap: "nowrap", alignItems: "flex-start" }}>
      {ok ? <LuShieldCheck className="ok" style={{ flex: "none", marginTop: 2 }} /> : <LuCircleAlert className="muted" style={{ flex: "none", marginTop: 2 }} />}
      <div><strong style={{ fontWeight: 600 }}>{label}</strong><div className="muted">{detalhe}</div></div>
    </div>
  );
}
