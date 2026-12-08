/**
 * Decodificador de erros: cola o erro (JSON de retorno, linha de log, mensagem de tela) e vê, separados,
 * o que a API disse, o significado padrão do código HTTP, o que conferir e onde o mesmo erro já apareceu.
 * Não afirma causa. Roda no navegador; só lê casos e artigos que já estão no app.
 */
import { useEffect, useMemo, useState } from "react";
import { LuArrowRight, LuBookOpen, LuFileClock, LuFolderSearch, LuPlus, LuRotateCcw } from "react-icons/lu";
import { PageHeader } from "../../components/ui";
import type { RouteId } from "../../app/routes";
import { criarSessaoRapida, lerSessoes, pedirInvestigacoes, pedirSessao } from "../../data/sessoes-analise";
import { listarInvestigacoes } from "../../data/investigacoes";
import { useBaseConhecimento } from "../../data/base-conhecimento";
import { uid } from "../../data/storage";
import { ABRIR } from "../investigations/Investigacoes";
import { ABRIR_ARTIGO, HELP_ARTICLES } from "../knowledge/Knowledge";
import { haQuanto } from "../dashboard/Dashboard";
import { decodificarErro, termosDeBusca } from "../../../../../packages/core/decodificar-erro";
import { searchKb } from "../../../../../packages/core/knowledge";
import type { Investigacao } from "../../../../../packages/core/investigacao";

const normal = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Liga o passo de conferência à tela que ajuda a fazê-lo. */
function telaDoPasso(p: string): { rota: RouteId | "comparar"; nome: string } | null {
  if (/Consultas de API/.test(p)) return { rota: "queries", nome: "Abrir Consultas de API" };
  if (/Comparar payloads/.test(p)) return { rota: "comparar", nome: "Abrir o comparador" };
  if (/Status da Plugg\.to/.test(p)) return { rota: "status", nome: "Abrir o Status" };
  return null;
}

interface Ocorrencia { id: string; titulo: string; detalhe: string; icon: typeof LuFileClock; abrir: () => void }

export function ErrorDecoder({ go, onComparar, embutido }: { go: (r: RouteId) => void; onComparar?: () => void; embutido?: boolean }) {
  const [texto, setTexto] = useState("");
  const [invs, setInvs] = useState<Investigacao[] | null>(null);
  const base = useBaseConhecimento();
  useEffect(() => { listarInvestigacoes().then((l) => setInvs(Array.isArray(l) ? l : [])).catch(() => setInvs(null)); }, []);

  const d = useMemo(() => (texto.trim().length >= 3 ? decodificarErro(texto) : null), [texto]);
  const termos = useMemo(() => (d ? termosDeBusca(d).filter((t) => t.length >= 3) : []), [d]);

  // onde o mesmo erro já apareceu: casos guardados (análises e investigações) e artigos
  const ocorrencias = useMemo<Ocorrencia[]>(() => {
    if (!termos.length) return [];
    // código HTTP só casa como palavra inteira (não dentro de um número de pedido); o resto, como trecho
    const testes = termos.map((t) => /^\d{3}$/.test(t) ? ((n: string) => new RegExp(`(^|[^\\d])${t}([^\\d]|$)`).test(n)) : ((n: string) => n.includes(normal(t))));
    const casa = (s: string) => { const n = normal(s); return testes.some((f) => f(n)); };
    const l: Ocorrencia[] = [];
    for (const s of lerSessoes()) {
      const e = s.entrada;
      if (casa(`${e.assunto}\n${e.descricao}\n${e.historico.join("\n")}`)) l.push({ id: `s-${s.id}`, icon: LuFileClock, titulo: `${e.numero ? `#${e.numero} ` : ""}${e.assunto || e.descricao.split("\n")[0].slice(0, 80) || "(sem assunto)"}`, detalhe: `Análise · ${haQuanto(s.atualizadaEm)}`, abrir: () => pedirSessao(s.id, go) });
    }
    for (const i of invs ?? []) {
      if (casa([i.problema, i.descricao, i.obtido, i.conclusao, ...i.evidencias.map((x) => `${x.titulo}\n${x.conteudo}`)].join("\n")))
        l.push({ id: `i-${i.id}`, icon: LuFolderSearch, titulo: `${i.chamado ? `#${i.chamado} ` : ""}${i.problema || "(sem resumo)"}`, detalhe: `Investigação · ${i.conclusao ? "com conclusão registrada" : "sem conclusão"} · ${haQuanto(i.atualizadaEm || i.criadaEm)}`,
          abrir: () => { try { window.sessionStorage.setItem(ABRIR, i.id); } catch { /* sem sessionStorage */ } pedirInvestigacoes(go); } });
    }
    const artigos = [...base.items, ...HELP_ARTICLES].filter((a) => a.status === "aprovado" || a.status === "revisao");
    const vistos = new Set<string>();
    for (const t of termos) for (const h of searchKb(artigos, t, 3)) {
      if (vistos.has(h.article.id) || h.cobertura < 1) continue;
      vistos.add(h.article.id);
      l.push({ id: `a-${h.article.id}`, icon: LuBookOpen, titulo: h.article.title, detalhe: h.article.sourceName,
        abrir: () => { if (h.article.url && h.article.source === "central-ajuda") { window.open(h.article.url, "_blank", "noopener,noreferrer"); return; } try { window.sessionStorage.setItem(ABRIR_ARTIGO, h.article.id); } catch { /* */ } go("knowledge"); } });
    }
    return l.slice(0, 12);
  }, [termos, invs, base.items, go]);

  const vazio = d && !d.http.length && !d.mensagens.length && !d.codigosApi.length && !d.campos.length;
  const ids = d?.identificadores;

  return (
    <>
      {!embutido && <PageHeader title="Decodificador de erros"
        subtitle="Cole o retorno da API, a linha de log ou a mensagem da tela. O decodificador separa o que o erro diz do que conferir. Ele não aponta a causa." />}
      <div className="dec">
        <div className="stack" style={{ gap: 8 }}>
          <label className="label" htmlFor="dec-txt">Erro</label>
          <textarea id="dec-txt" className="textarea mono" autoFocus spellCheck={false} style={{ minHeight: 200, fontSize: 12.5 }} value={texto} onChange={(e) => setTexto(e.target.value)}
            placeholder={'{"message": "…", "status": 400, "cause": [{"code": "…", "field": "…"}]}\nou: 2026-12-07 10:00 ERROR … HTTP 401 …'} />
          <div className="row">
            <button className="btn sm" disabled={!texto.trim()} onClick={() => pedirSessao(criarSessaoRapida("", texto.trim(), uid), go)} title="Abre uma análise com este erro na descrição">
              <LuPlus /> Iniciar investigação com este erro</button>
            <div className="spacer" />
            <button className="btn ghost sm" disabled={!texto} onClick={() => setTexto("")}><LuRotateCcw /> Limpar</button>
          </div>
        </div>

        <div className="dec-res">
          {!d && <p className="tabela-vazia">O resultado aparece aqui assim que você colar o erro.</p>}
          {vazio && <p className="tabela-vazia">Não encontrei código HTTP, mensagem ou campo reconhecível neste texto. Se for um print, transcreva a mensagem do erro.</p>}

          {d && (d.mensagens.length > 0 || d.codigosApi.length > 0 || d.campos.length > 0) && (
            <section className="db-sec">
              <header className="db-sec-head"><h2>O que o erro diz</h2><span className="muted small">trechos do próprio texto</span></header>
              <dl className="dec-dl">
                {d.mensagens.length > 0 && <><dt>Mensagem</dt><dd>{d.mensagens.map((m) => <code key={m}>{m}</code>)}</dd></>}
                {d.codigosApi.length > 0 && <><dt>Código da API</dt><dd>{d.codigosApi.map((m) => <code key={m}>{m}</code>)}</dd></>}
                {d.campos.length > 0 && <><dt>Campo citado</dt><dd>{d.campos.map((m) => <code key={m}>{m}</code>)}</dd></>}
              </dl>
            </section>
          )}

          {d?.http.map((h) => (
            <section key={h.codigo} className="db-sec">
              <header className="db-sec-head"><h2><span className="mono">HTTP {h.codigo}</span>{h.nome && <span className="muted"> · {h.nome}</span>}</h2></header>
              <p className="dec-sig"><small>Significado padrão do código</small>{h.significado}</p>
              {h.verificar.length > 0 && (
                <div>
                  <p className="dec-sub">Para conferir <span className="muted">(não é a causa confirmada)</span></p>
                  <ul className="dec-passos">
                    {h.verificar.map((p) => { const t = telaDoPasso(p); return (
                      <li key={p}><span>{p}</span>{t && (t.rota !== "comparar" || onComparar) && <button className="link-btn" onClick={() => (t.rota === "comparar" ? onComparar?.() : go(t.rota))}>{t.nome} <LuArrowRight /></button>}</li>
                    ); })}
                  </ul>
                </div>
              )}
            </section>
          ))}

          {ids && (ids.pedidos.length > 0 || ids.skus.length > 0 || d!.canais.length > 0) && (
            <section className="db-sec">
              <header className="db-sec-head"><h2>Identificadores no texto</h2></header>
              <dl className="dec-dl">
                {d!.canais.length > 0 && <><dt>Canal</dt><dd>{d!.canais.map((c) => <span key={c} className="estado neutral">{c}</span>)}</dd></>}
                {ids.pedidos.length > 0 && <><dt>Pedido</dt><dd>{ids.pedidos.map((p) => <code key={p}>{p}</code>)}</dd></>}
                {ids.skus.length > 0 && <><dt>SKU</dt><dd>{ids.skus.map((p) => <code key={p}>{p}</code>)}</dd></>}
              </dl>
            </section>
          )}

          {d && termos.length > 0 && (
            <section className="db-sec">
              <header className="db-sec-head"><h2>Onde já apareceu</h2><span className="muted small">busca por {termos.map((t) => `“${t.length > 30 ? `${t.slice(0, 30)}…` : t}”`).join(", ")}</span></header>
              {invs === null && <p className="muted small" style={{ margin: 0 }}>Investigações do motor indisponíveis: a busca cobre só as análises e os artigos.</p>}
              {ocorrencias.length === 0
                ? <p className="tabela-vazia">Nenhum caso guardado ou artigo com este erro.</p>
                : <ul className="db-atalhos">{ocorrencias.map((o) => (
                    <li key={o.id}><button onClick={o.abrir}><o.icon /><span className="dec-oc"><b>{o.titulo}</b><small>{o.detalhe}</small></span></button></li>
                  ))}</ul>}
            </section>
          )}
        </div>
      </div>
    </>
  );
}
