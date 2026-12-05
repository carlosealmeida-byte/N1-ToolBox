import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  LuArrowRight, LuArrowUpRight, LuCheck, LuChevronDown, LuCircleCheck, LuCornerDownLeft, LuFilePlus, LuFolderSearch, LuInbox,
  LuLoader, LuPlugZap, LuRefreshCw, LuScanSearch, LuSearch, LuSend, LuUndo2,
} from "react-icons/lu";
import { ALL_ROUTES, MODULES, TOOLS, type RouteId } from "../../app/routes";
import { conexoesDe, ROTULO_ESTADO, useSaude, type Conexao } from "../../data/saude";
import {
  CAPTURA_VISTA, EVENTO_SESSOES, criarSessaoRapida, lerSessoes, pedirInvestigacoes, pedirSessao, sessaoDoChamado, type SessaoAnalise,
} from "../../data/sessoes-analise";
import { lerAnalisados } from "../../data/historico-analises";
import { listarInvestigacoes } from "../../data/investigacoes";
import { casoCapturado, EVENTO_CASO, extensaoDisponivel, type CasoSalesforce } from "../../data/extension";
import { uid } from "../../data/storage";
import { Kbd, Skeleton, Vazio } from "../../components/ui";
import { ABRIR } from "../investigations/Investigacoes";
import { SITUACOES, type Investigacao } from "../../../../../packages/core/investigacao";
import { diaLocal } from "../../../../../packages/core/recorrencias";

function saudacao() {
  const h = new Date().getHours();
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

function hoje() {
  return new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long" });
}

/** "há 5 min", "há 3 h", "ontem", "02/12". */
export function haQuanto(iso: string, agora = Date.now()): string {
  const d = new Date(iso);
  const min = Math.round((agora - d.getTime()) / 60_000);
  if (Number.isNaN(min)) return "";
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  if (min < 24 * 60 && diaLocal(d) === diaLocal(new Date(agora))) return `há ${Math.round(min / 60)} h`;
  if (diaLocal(d) === diaLocal(new Date(agora - 86400_000))) return "ontem";
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

function useSessoes() {
  const [s, setS] = useState<SessaoAnalise[]>(lerSessoes);
  useEffect(() => {
    const on = () => setS(lerSessoes());
    window.addEventListener(EVENTO_SESSOES, on);
    window.addEventListener("storage", on);
    return () => { window.removeEventListener(EVENTO_SESSOES, on); window.removeEventListener("storage", on); };
  }, []);
  return s;
}

interface Devolucao { id: string; chamado: string; motivo: string; data: string }
function lerDevolucoes(): Devolucao[] {
  try { const l = JSON.parse(window.localStorage.getItem("n1toolbox:n2.devolucoes") || "[]"); return Array.isArray(l) ? l : []; } catch { return []; }
}

/** "A, B e C" */
const juntar = (l: string[]) => (l.length > 1 ? `${l.slice(0, -1).join(", ")} e ${l[l.length - 1]}` : l[0] ?? "");

type EstadoInv = { carregando: boolean; lista: Investigacao[] | null; erro: string };

export function Dashboard({ go, name, recent }: { go: (r: RouteId) => void; name: string; recent: RouteId[] }) {
  const primeiro = name.trim().split(/\s+/)[0];
  const saude = useSaude();
  const conexoes = conexoesDe(saude);
  const sessoes = useSessoes();
  const [inv, setInv] = useState<EstadoInv>({ carregando: true, lista: null, erro: "" });
  const carregarInv = () => {
    setInv((v) => ({ ...v, carregando: true }));
    listarInvestigacoes().then((l) => setInv(Array.isArray(l) ? { carregando: false, lista: l, erro: "" } : { carregando: false, lista: null, erro: "O motor respondeu num formato inesperado." }))
      .catch((e) => setInv({ carregando: false, lista: null, erro: (e as Error).message }));
  };
  useEffect(carregarInv, []);

  const diaHoje = diaLocal(new Date());
  const tel = useMemo(() => {
    // análises: sessões abertas no app + chamados recebidos da extensão (sem contar o mesmo número duas vezes)
    const eventos = new Map<string, string>();
    for (const a of lerAnalisados()) eventos.set(a.numero || a.assunto, a.analisadoEm);
    for (const s of sessoes) { const k = s.entrada.numero || s.id; const atual = eventos.get(k); if (!atual || s.criadaEm > atual) eventos.set(k, s.criadaEm); }
    const datas = [...eventos.values()];
    const limite7 = Date.now() - 7 * 86400_000;
    // análises por dia nos últimos 10 dias (o último é hoje), para a prévia do Diagnóstico
    const porDia = Array.from({ length: 10 }, (_, i) => diaLocal(new Date(Date.now() - (9 - i) * 86400_000)))
      .map((dia) => datas.filter((d) => diaLocal(new Date(d)) === dia).length);
    return {
      porDia,
      hoje: datas.filter((d) => diaLocal(new Date(d)) === diaHoje).length,
      semana: datas.filter((d) => new Date(d).getTime() >= limite7).length,
      andamento: sessoes.filter((s) => !s.concluida).length,
      escalar: sessoes.filter((s) => !s.concluida && s.decisao === "escalar").length,
      devolucoes30: lerDevolucoes().filter((d) => new Date(d.data).getTime() >= Date.now() - 30 * 86400_000).length,
    };
  }, [sessoes, diaHoje]);

  const invAbertas = inv.lista?.filter((i) => i.situacao === "aberta") ?? [];
  const invN2 = inv.lista?.filter((i) => i.situacao === "encaminhada") ?? [];
  const motorFora = saude.motor === "erro";
  const comProblema = conexoes.filter((c) => c.estado === "erro" || c.estado === "atencao");
  const inativas = conexoes.filter((c) => c.estado === "inativo");

  // Subtítulo contextual: o que pede atenção primeiro, com o estado real do ambiente.
  const contexto = (() => {
    const partes: string[] = [];
    if (tel.andamento) partes.push(`${tel.andamento} ${tel.andamento === 1 ? "análise em andamento" : "análises em andamento"}`);
    else partes.push("Nenhuma análise em andamento");
    if (saude.motor === "verificando") partes.push("verificando as conexões…");
    else if (motorFora) partes.push("o motor local não respondeu, então extensão, Salesforce e Jira ficam indisponíveis");
    else if (comProblema.length) partes.push(`${juntar(comProblema.map((c) => c.nome))} ${comProblema.length === 1 ? "pede" : "pedem"} atenção`);
    else if (inativas.length) partes.push(`${juntar(inativas.map((c) => c.nome))} ${inativas.length === 1 ? "ainda não se conectou" : "ainda não se conectaram"}`);
    else if (conexoes.every((c) => c.estado === "ok")) partes.push("todas as conexões respondendo");
    return partes.join(" · ") + ".";
  })();

  // atalhos do topo: as 3 últimas telas abertas; sem histórico ainda, as ferramentas rápidas
  const vistos = recent.map((id) => ALL_ROUTES.find((r) => r.id === id)).filter((r): r is (typeof ALL_ROUTES)[number] => !!r && r.id !== "dashboard").slice(0, 3);
  const atalhos = vistos.length ? vistos : TOOLS;

  return (
    <div className="dash">
      <div className="dash-principal">
        <section className="hero" aria-labelledby="hero-tit">
          <div className="hero-meta"><span className="hero-dia">{hoje()}</span><span className="hero-sep" />{saudacao()}{primeiro ? `, ${primeiro}` : ""}</div>
          <h1 id="hero-tit">Vamos <em>investigar</em>?</h1>
          <p className="hero-sub">{contexto}</p>
          <div className="recentes" aria-label={vistos.length ? "Abertos por último" : "Atalhos"}>
            <span className="recentes-rot">{vistos.length ? "Abertos por último" : "Atalhos"}</span>
            {atalhos.map((t) => <button key={t.id} className="recente" onClick={() => go(t.id)}><t.icon />{t.label}</button>)}
            <span className="recentes-dica"><Kbd>Ctrl</Kbd><Kbd>K</Kbd> para o resto</span>
          </div>
          <dl className="telemetria">
            <Metrica rotulo="Hoje" valor={tel.hoje} detalhe="análises" onClick={() => go("analysis")} />
            <Metrica rotulo="7 dias" valor={tel.semana} detalhe="análises" />
            <Metrica rotulo="Em andamento" valor={tel.andamento} detalhe="não concluídas" />
            <Metrica rotulo="Investigações" valor={inv.lista ? invAbertas.length : null} carregando={inv.carregando && !inv.lista}
              detalhe={inv.lista ? "abertas" : inv.erro ? "motor indisponível" : ""} onClick={() => pedirInvestigacoes(go)} />
            <Metrica rotulo="No N2" valor={inv.lista ? invN2.length : null} carregando={inv.carregando && !inv.lista}
              detalhe={`${tel.devolucoes30} ${tel.devolucoes30 === 1 ? "devolução" : "devoluções"} em 30 d`} onClick={() => go("n2")} />
          </dl>
        </section>

        <Lancador go={go} conexoes={conexoes} />

        <FilaTrabalho sessoes={sessoes} inv={inv} go={go} recarregar={carregarInv} />
      </div>

      <aside className="dash-lateral" aria-label="Ambiente">
        <Conexoes conexoes={conexoes} verificadoEm={saude.verificadoEm} carregando={saude.carregando} verificar={() => void saude.verificar(true)} go={go} />
        <Timeline sessoes={sessoes} inv={inv.lista ?? []} />
      </aside>

      <Modulos go={go} sessoes={sessoes} porDia={tel.porDia} n2={{ encaminhadas: inv.lista ? invN2.length : null, escalar: tel.escalar, devolucoes: tel.devolucoes30 }}
        status={conexoes.find((c) => c.chave === "status")} />
    </div>
  );
}

function Metrica({ rotulo, valor, detalhe, carregando, onClick }: { rotulo: string; valor: number | null; detalhe: string; carregando?: boolean; onClick?: () => void }) {
  const corpo = (
    <>
      <dt>{rotulo}</dt>
      <dd><b>{carregando ? <Skeleton w={22} h={20} /> : valor ?? "—"}</b><span>{detalhe}</span></dd>
    </>
  );
  return onClick ? <button className="metrica" onClick={onClick}>{corpo}</button> : <div className="metrica">{corpo}</div>;
}

/* Lançador: o ponto de partida de uma investigação ---------------------------------------------- */
function Lancador({ go, conexoes }: { go: (r: RouteId) => void; conexoes: Conexao[] }) {
  const [numero, setNumero] = useState("");
  const [descricao, setDescricao] = useState("");
  const [ext, setExt] = useState<boolean | null>(null);
  const [recebido, setRecebido] = useState<CasoSalesforce | null>(null);
  const num = useRef<HTMLInputElement>(null);
  const motorOk = conexoes[0].estado === "ok";
  const sf = conexoes.find((c) => c.chave === "salesforce");

  useEffect(() => {
    let vivo = true;
    const conferir = async () => {
      const [e, c] = await Promise.all([extensaoDisponivel(), casoCapturado()]);
      if (vivo) { setExt(e); setRecebido(c); }
    };
    void conferir();
    const t = window.setInterval(conferir, 30_000);
    window.addEventListener(EVENTO_CASO, conferir);
    return () => { vivo = false; window.clearInterval(t); window.removeEventListener(EVENTO_CASO, conferir); };
  }, [motorOk]);

  const iniciar = (consultar = false) => {
    if (!numero.trim() && !descricao.trim()) { pedirSessao("nova", go); return; }
    const id = criarSessaoRapida(numero, descricao, uid);
    pedirSessao(id, go, { consultar: consultar && !!ext && !!numero.trim() });
  };
  const jaVisto = (() => { try { return recebido?.capturadoEm && window.sessionStorage.getItem(CAPTURA_VISTA) === recebido.capturadoEm; } catch { return false; } })();
  const abrirRecebido = () => {
    if (!recebido) return;
    const s = recebido.numero ? sessaoDoChamado(recebido.numero) : undefined;
    if (jaVisto && s) pedirSessao(s.id, go);
    else go("analysis"); // a Análise recebe o chamado da extensão ao abrir (ainda não visto nesta janela)
  };

  return (
    <section className="lancador" aria-labelledby="lanc-tit">
      <header className="lanc-head">
        <h2 id="lanc-tit"><LuScanSearch /> Nova investigação</h2>
        <span className="lanc-kbd"><Kbd>Alt</Kbd><Kbd>N</Kbd></span>
      </header>
      <div className="lanc-corpo">
        <div className="lanc-num">
          <label className="label" htmlFor="lanc-num">Número do chamado</label>
          <div className="lanc-num-campo">
            <span className="lanc-hash" aria-hidden="true">#</span>
            <input id="lanc-num" ref={num} className="input mono" value={numero} inputMode="numeric" autoComplete="off" placeholder="00482117"
              onChange={(e) => setNumero(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") iniciar(!!ext); }} />
          </div>
        </div>
        <div className="lanc-desc">
          <label className="label" htmlFor="lanc-desc">Descrição ou relato do seller <span className="opcional">opcional</span></label>
          <textarea id="lanc-desc" className="textarea" rows={2} value={descricao} placeholder="Cole a descrição do chamado ou descreva o problema…"
            onChange={(e) => setDescricao(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); iniciar(); } }} />
        </div>
      </div>
      <footer className="lanc-pe">
        <div className="lanc-fontes">
          <FonteLanc estado={ext === null ? "verificando" : ext ? "ok" : "inativo"} nome="Extensão"
            texto={ext === null ? "verificando…" : ext ? "conectada" : "não conectada"}
            dica={ext ? "No Salesforce, clique no ícone N1 e em “Analisar no N1 Toolbox”: o chamado chega aqui." : "Sem a extensão, preencha o chamado à mão. Instalação em Configurações → Extensão."} />
          <FonteLanc estado={sf?.estado ?? "inativo"} nome="Salesforce" texto={ROTULO_ESTADO[sf?.estado ?? "inativo"]} dica={sf?.resumo ?? ""} />
          {recebido && (
            <button className="lanc-recebido" onClick={abrirRecebido} title={recebido.assunto}>
              <LuInbox /><span>Recebido da extensão: <b className="mono">#{recebido.numero || "sem nº"}</b>
                {recebido.capturadoEm && <small> · {haQuanto(recebido.capturadoEm)}</small>}</span><LuArrowRight />
            </button>
          )}
        </div>
        <div className="lanc-acoes">
          {ext && (
            <button className="btn" disabled={!numero.trim()} onClick={() => iniciar(true)}
              title="Abre a análise e lê assunto, status e histórico do caso no Salesforce com a sua sessão (só leitura).">
              <LuSearch /> Consultar no Salesforce</button>
          )}
          <button className="btn primary lanc-go" onClick={() => iniciar(false)}
            title={numero.trim() || descricao.trim() ? "Abre a análise com estes dados (Ctrl+Enter na descrição)" : "Abre a análise em branco"}>
            Iniciar investigação <LuCornerDownLeft /></button>
        </div>
      </footer>
    </section>
  );
}

function FonteLanc({ estado, nome, texto, dica }: { estado: Conexao["estado"]; nome: string; texto: string; dica: string }) {
  return <span className="lanc-fonte" title={dica}><span className={`pt ${estado}`} />{nome}<small>{texto}</small></span>;
}

/* Fila de trabalho: análises e investigações numa lista só ------------------------------------- */
type Filtro = "andamento" | "todas" | "concluidas";
interface LinhaFila {
  id: string; tipo: "analise" | "investigacao"; numero: string; assunto: string; categoria: string;
  estado: { rotulo: string; tom: "accent" | "green" | "amber" | "neutral" };
  progresso?: { feitos: number; total: number }; evidencias?: number; quando: string; abrir: () => void; concluida: boolean;
}

function FilaTrabalho({ sessoes, inv, go, recarregar }: { sessoes: SessaoAnalise[]; inv: EstadoInv; go: (r: RouteId) => void; recarregar: () => void }) {
  const [filtro, setFiltro] = useState<Filtro>("andamento");
  const linhas = useMemo<LinhaFila[]>(() => {
    const ls: LinhaFila[] = sessoes.map((s) => ({
      id: `s-${s.id}`, tipo: "analise", numero: s.entrada.numero, concluida: s.concluida,
      assunto: s.entrada.assunto || s.entrada.descricao.split("\n")[0].slice(0, 120) || "(sem assunto)", categoria: s.tipo,
      estado: s.concluida ? { rotulo: "Concluída", tom: "green" }
        : s.decisao === "escalar" ? { rotulo: "Escalar ao N2", tom: "accent" }
        : s.progresso.resolvidos > 0 ? { rotulo: "Em análise", tom: "accent" } : { rotulo: "Nova", tom: "neutral" },
      progresso: { feitos: s.progresso.resolvidos, total: s.progresso.total }, quando: s.atualizadaEm, abrir: () => pedirSessao(s.id, go),
    }));
    const li: LinhaFila[] = (inv.lista ?? []).map((i) => ({
      id: `i-${i.id}`, tipo: "investigacao", numero: i.chamado, concluida: i.situacao === "concluida",
      assunto: i.problema || i.descricao.split("\n")[0].slice(0, 120) || "(sem resumo)", categoria: [i.categoria, i.marketplace].filter(Boolean).join(" · "),
      estado: { rotulo: SITUACOES[i.situacao], tom: i.situacao === "concluida" ? "green" : i.situacao === "encaminhada" ? "amber" : "accent" },
      evidencias: i.evidencias.length, quando: i.atualizadaEm || i.criadaEm,
      abrir: () => { try { window.sessionStorage.setItem(ABRIR, i.id); } catch { /* sem sessionStorage */ } pedirInvestigacoes(go); },
    }));
    return [...ls, ...li].sort((a, b) => b.quando.localeCompare(a.quando));
  }, [sessoes, inv.lista, go]);

  const visiveis = linhas.filter((l) => filtro === "todas" ? true : filtro === "concluidas" ? l.concluida : !l.concluida);
  const conta = { andamento: linhas.filter((l) => !l.concluida).length, todas: linhas.length, concluidas: linhas.filter((l) => l.concluida).length };

  return (
    <section className="fila" aria-labelledby="fila-tit">
      <header className="sec-head">
        <h2 id="fila-tit">Fila de trabalho</h2>
        <div className="filtro" role="tablist" aria-label="Filtrar">
          {(["andamento", "todas", "concluidas"] as Filtro[]).map((f) => (
            <button key={f} role="tab" aria-selected={filtro === f} className={filtro === f ? "on" : ""} onClick={() => setFiltro(f)}>
              {f === "andamento" ? "Em andamento" : f === "todas" ? "Todas" : "Concluídas"}<span>{conta[f]}</span>
            </button>
          ))}
        </div>
        <div className="spacer" />
        <button className="icon-btn sm" onClick={recarregar} disabled={inv.carregando} title="Atualizar investigações do motor">
          {inv.carregando ? <LuLoader className="spin" /> : <LuRefreshCw />}</button>
      </header>
      {inv.erro && (
        <div className="fila-aviso" role="status"><LuPlugZap /><span><b>Investigações indisponíveis.</b> {inv.erro}</span>
          <button className="btn sm ghost" onClick={recarregar}>Tentar de novo</button></div>
      )}
      <div className="fila-tabela" role="table" aria-label="Análises e investigações">
        <div className="fila-cab" role="row">
          <span role="columnheader">Chamado</span><span role="columnheader">Assunto</span><span role="columnheader">Estado</span>
          <span role="columnheader">Progresso</span><span role="columnheader">Atividade</span><span role="columnheader"><span className="sr">Abrir</span></span>
        </div>
        {inv.carregando && !inv.lista && sessoes.length === 0 && [0, 1, 2].map((i) => (
          <div key={i} className="fila-linha esqueleto" role="row"><Skeleton w={70} /><Skeleton w="70%" /><Skeleton w={64} /><Skeleton w={80} /><Skeleton w={44} /><span /></div>
        ))}
        {!(inv.carregando && !inv.lista && sessoes.length === 0) && visiveis.length === 0 && (
          <Vazio icon={filtro === "concluidas" ? <LuCircleCheck /> : <LuInbox />}
            titulo={filtro === "andamento" ? "Nada em andamento" : filtro === "concluidas" ? "Nenhuma concluída ainda" : "Nenhuma análise ainda"}
            acao={filtro !== "concluidas" ? <button className="btn sm" onClick={() => pedirSessao("nova", go)}><LuFilePlus /> Nova investigação</button> : undefined}>
            {filtro === "concluidas" ? "Análises marcadas como concluídas e investigações encerradas aparecem aqui."
              : "Receba um chamado pela extensão do Salesforce ou use o painel acima para começar."}
          </Vazio>
        )}
        {visiveis.slice(0, 12).map((l) => (
          <div key={l.id} className="fila-linha" role="row" tabIndex={0} onClick={l.abrir} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); l.abrir(); } }}
            aria-label={`${l.tipo === "analise" ? "Análise" : "Investigação"} ${l.numero || "sem número"}: ${l.assunto}. ${l.estado.rotulo}.`}>
            <span role="cell" className="fila-id">
              <span className={`fila-tipo ${l.tipo}`} title={l.tipo === "analise" ? "Análise de chamado" : "Investigação"}>{l.tipo === "analise" ? <LuScanSearch /> : <LuFolderSearch />}</span>
              <span className="mono">{l.numero ? `#${l.numero}` : "sem nº"}</span>
            </span>
            <span role="cell" className="fila-assunto"><b>{l.assunto}</b>{l.categoria && <small>{l.categoria}</small>}</span>
            <span role="cell"><span className={`estado ${l.estado.tom}`}>{l.estado.rotulo}</span></span>
            <span role="cell" className="fila-prog">
              {l.progresso && l.progresso.total > 0 ? <>
                <span className="barra" title={`Checklist: ${l.progresso.feitos} de ${l.progresso.total}`}><i style={{ width: `${(l.progresso.feitos / l.progresso.total) * 100}%` }} /></span>
                <small className="mono">{l.progresso.feitos}/{l.progresso.total}</small></>
                : l.evidencias !== undefined ? <small className="muted">{l.evidencias} {l.evidencias === 1 ? "evidência" : "evidências"}</small>
                : <small className="muted">checklist não iniciado</small>}
            </span>
            <span role="cell" className="fila-quando mono" title={new Date(l.quando).toLocaleString("pt-BR")}>{haQuanto(l.quando)}</span>
            <span role="cell" className="fila-abrir"><LuArrowUpRight /></span>
          </div>
        ))}
      </div>
      {visiveis.length > 12 && <p className="fila-mais muted small">Mostrando 12 de {visiveis.length}. As demais estão na Análise de Chamados (<Kbd>Ctrl</Kbd><Kbd>K</Kbd> encontra pelo número).</p>}
    </section>
  );
}

/* Conexões: faixa compacta, expande para os detalhes técnicos ----------------------------------- */
function Conexoes({ conexoes, verificadoEm, carregando, verificar, go }: {
  conexoes: Conexao[]; verificadoEm: string | null; carregando: boolean; verificar: () => void; go: (r: RouteId) => void;
}) {
  const [aberto, setAberto] = useState(false);
  const ok = conexoes.filter((c) => c.estado === "ok").length;
  const verificando = conexoes.some((c) => c.estado === "verificando");
  return (
    <section className={`conexoes ${aberto ? "aberto" : ""}`} aria-labelledby="cx-tit">
      <header className="sec-head">
        <h2 id="cx-tit">Conexões</h2>
        <span className="mono muted small">{verificando ? "verificando…" : `${ok}/${conexoes.length} ok`}</span>
        <div className="spacer" />
        <button className="icon-btn sm" disabled={carregando} onClick={verificar} title="Verificar agora">{carregando ? <LuLoader className="spin" /> : <LuRefreshCw />}</button>
        <button className="icon-btn sm" onClick={() => setAberto((v) => !v)} aria-expanded={aberto} aria-controls="cx-detalhes"
          title={aberto ? "Esconder detalhes técnicos" : "Ver detalhes técnicos"}><LuChevronDown className="girar" /></button>
      </header>
      <ul className="cx-sinais">
        {conexoes.map((c) => (
          <li key={c.chave} className={`cx-sinal ${c.estado}`} title={`${c.nomeCompleto}: ${c.resumo}`}>
            <span className={`pt ${c.estado}`} /><span>{c.nome}</span>
          </li>
        ))}
      </ul>
      <div className="cx-detalhes" id="cx-detalhes" hidden={!aberto}>
        {conexoes.map((c) => (
          <div key={c.chave} className="cx-det">
            <div className="cx-det-tit"><span className={`pt ${c.estado}`} /><b>{c.nomeCompleto}</b><span className={`estado ${tomEstado(c.estado)}`}>{ROTULO_ESTADO[c.estado]}</span></div>
            <p>{c.resumo}</p>
            {c.erroRecente && <p className="cx-erro mono">{c.erroRecente}</p>}
            {c.orientacao && <p className="cx-orient">{c.orientacao}</p>}
            {c.ultimaComunicacao && <p className="mono muted">última comunicação {haQuanto(c.ultimaComunicacao)}</p>}
          </div>
        ))}
        <div className="cx-rodape">
          <span className="mono muted">{verificadoEm ? `verificado ${haQuanto(verificadoEm)}` : ""}</span>
          <button className="link-btn" onClick={() => go("settings")}>Central de Saúde <LuArrowRight /></button>
        </div>
      </div>
    </section>
  );
}
const tomEstado = (e: Conexao["estado"]) => e === "ok" ? "green" : e === "atencao" ? "amber" : e === "erro" ? "red" : "neutral";

/* Timeline: o que aconteceu, do mais recente para o mais antigo --------------------------------- */
interface Evento { id: string; em: string; texto: string; numero: string; tipo: "criada" | "concluida" | "atualizada" | "investigacao" | "n2" | "devolucao" | "extensao" }

function Timeline({ sessoes, inv }: { sessoes: SessaoAnalise[]; inv: Investigacao[] }) {
  const eventos = useMemo<Evento[]>(() => {
    const ev: Evento[] = [];
    for (const s of sessoes) {
      const n = s.entrada.numero;
      ev.push({ id: `c-${s.id}`, em: s.criadaEm, numero: n, tipo: s.entrada.origem === "extensao" ? "extensao" : "criada", texto: s.entrada.origem === "extensao" ? "Chamado recebido da extensão" : "Análise iniciada" });
      if (s.concluida) ev.push({ id: `f-${s.id}`, em: s.atualizadaEm, numero: n, tipo: "concluida", texto: "Análise concluída" });
      else if (s.atualizadaEm > s.criadaEm && new Date(s.atualizadaEm).getTime() - new Date(s.criadaEm).getTime() > 60_000)
        ev.push({ id: `u-${s.id}`, em: s.atualizadaEm, numero: n, tipo: "atualizada", texto: `Checklist em ${s.progresso.resolvidos}/${s.progresso.total}` });
    }
    for (const i of inv) {
      ev.push({ id: `i-${i.id}`, em: i.criadaEm, numero: i.chamado, tipo: "investigacao", texto: "Investigação aberta" });
      if (i.situacao === "encaminhada" && i.atualizadaEm) ev.push({ id: `n-${i.id}`, em: i.atualizadaEm, numero: i.chamado, tipo: "n2", texto: "Encaminhada ao N2" });
    }
    for (const d of lerDevolucoes()) ev.push({ id: `d-${d.id}`, em: d.data, numero: d.chamado, tipo: "devolucao", texto: `Devolvido pelo N2${d.motivo ? `: ${d.motivo}` : ""}` });
    return ev.filter((e) => e.em && !Number.isNaN(new Date(e.em).getTime())).sort((a, b) => b.em.localeCompare(a.em)).slice(0, 8);
  }, [sessoes, inv]);

  const icone = (t: Evento["tipo"]) => t === "concluida" ? <LuCheck /> : t === "n2" ? <LuSend /> : t === "devolucao" ? <LuUndo2 /> : t === "investigacao" ? <LuFolderSearch /> : t === "extensao" ? <LuInbox /> : <LuScanSearch />;
  return (
    <section className="timeline" aria-labelledby="tl-tit">
      <header className="sec-head"><h2 id="tl-tit">Atividade</h2></header>
      {eventos.length === 0
        ? <Vazio titulo="Sem atividade registrada">Análises, investigações e devoluções do N2 aparecem aqui, em ordem.</Vazio>
        : <ol className="tl-lista">
            {eventos.map((e) => (
              <li key={e.id} className={`tl-item ${e.tipo}`}>
                <span className="tl-ic">{icone(e.tipo)}</span>
                <span className="tl-txt">{e.texto}{e.numero && <> · <span className="mono">#{e.numero}</span></>}</span>
                <time className="mono" dateTime={e.em} title={new Date(e.em).toLocaleString("pt-BR")}>{haQuanto(e.em)}</time>
              </li>
            ))}
          </ol>}
    </section>
  );
}

/* Módulos: cartões com prévia. Ao vivo quando há dado real; "exemplo" quando é só ilustração. --- */
function Modulos({ go, sessoes, porDia, n2, status }: {
  go: (r: RouteId) => void; sessoes: SessaoAnalise[]; porDia: number[];
  n2: { encaminhadas: number | null; escalar: number; devolucoes: number }; status?: Conexao;
}) {
  const ultima = sessoes[0];
  const maxDia = Math.max(1, ...porDia);
  const totalDias = porDia.reduce((a, b) => a + b, 0);
  const prev: Partial<Record<RouteId, { vivo: boolean; corpo: ReactNode }>> = {
    analysis: {
      vivo: true,
      corpo: ultima ? (
        <div className="pv-case">
          <span className="mono">#{ultima.entrada.numero || "sem nº"} · {ultima.tipo}</span>
          <strong>{ultima.entrada.assunto || ultima.entrada.descricao.split("\n")[0] || "(sem assunto)"}</strong>
          <div className="pv-bar"><i style={{ width: `${(ultima.progresso.resolvidos / Math.max(1, ultima.progresso.total)) * 100}%` }} /></div>
          <span className="mono">checklist {ultima.progresso.resolvidos}/{ultima.progresso.total} · {haQuanto(ultima.atualizadaEm)}</span>
        </div>
      ) : <div className="pv-vazio">Nenhuma análise ainda. Comece pelo painel acima.</div>,
    },
    n2: {
      vivo: true,
      corpo: <>
        <div className="pv-line"><span>Encaminhadas ao N2</span><b>{n2.encaminhadas ?? "—"}</b></div>
        <div className="pv-line"><span>Análises para escalar</span><b>{n2.escalar}</b></div>
        <div className="pv-line"><span>Devoluções em 30 dias</span><b className={n2.devolucoes ? "pv-warn" : ""}>{n2.devolucoes}</b></div>
      </>,
    },
    diagnostics: {
      vivo: true,
      corpo: <>
        <div className="pv-bars" title={`${totalDias} análises em 10 dias`}>
          {porDia.map((n, i) => <i key={i} style={{ height: `${Math.max(4, (n / maxDia) * 100)}%` }} data-n={n} />)}
        </div>
        <span className="pv-legenda mono">{totalDias} {totalDias === 1 ? "análise" : "análises"} em 10 dias · hoje {porDia[porDia.length - 1]}</span>
      </>,
    },
    status: {
      vivo: true,
      corpo: status ? <>
        <div className="pv-status"><span className={`pt ${status.estado}`} />Plugg.to<span className="pv-st">{status.estado === "verificando" ? "verificando…" : ROTULO_ESTADO[status.estado]}</span></div>
        <p className="pv-resumo">{status.resumo || "Sem detalhes do status agora."}</p>
      </> : <div className="pv-vazio">Status indisponível.</div>,
    },
    orders: {
      vivo: false,
      corpo: <>
        <div className="pv-line"><b className="mono">2000001234567890</b><span className="pv-ok">integrado</span></div>
        <div className="pv-line"><b className="mono">2000001234567891</b><span className="pv-ok">integrado</span></div>
        <div className="pv-line"><b className="mono">2000001234567892</b><span className="pv-wait">na fila…</span></div>
      </>,
    },
    queries: {
      vivo: false,
      corpo: <div className="pv-code">{"{\n  "}<span className="k">"status"</span>{": "}<span className="s">"paid"</span>{",\n  "}<span className="k">"channel"</span>{": "}<span className="s">"Shopee"</span>{",\n  "}<span className="k">"total"</span>{": "}<span className="n">189.90</span>{"\n}"}</div>,
    },
    knowledge: {
      vivo: false,
      corpo: <>
        <div className="pv-search"><LuSearch />nota fiscal rejeitada</div>
        <div className="pv-hit">Como reenviar a <mark>nota fiscal</mark> ao canal</div>
        <div className="pv-hit">Rejeição de <mark>nota fiscal</mark> na Shopee</div>
      </>,
    },
    tools: {
      vivo: false,
      corpo: <>
        <div className="pv-row"><span className="pv-chip on">Pedidos</span><span className="pv-chip">Templates</span><span className="pv-chip">Planilhas</span></div>
        <div className="pv-line"><b className="mono">123, 456, 789</b><span className="pv-ok">copiado</span></div>
      </>,
    },
  };
  const mods = MODULES.filter((m) => m.id !== "dashboard" && m.id !== "settings");
  return (
    <section className="modulos" aria-labelledby="mod-tit">
      <header className="sec-head"><h2 id="mod-tit">Módulos</h2><div className="spacer" />
        <span className="muted small"><span className="pv-tipo vivo"><i />ao vivo</span> usa os seus dados · <span className="pv-tipo">exemplo</span> é só ilustração</span></header>
      <nav className="mods" aria-label="Módulos">
        {mods.map((m) => {
          const p = prev[m.id];
          return (
            <button key={m.id} className="mod" onClick={() => go(m.id)}>
              {p && <div className="pv" aria-hidden="true">
                <span className={`pv-tipo ${p.vivo ? "vivo" : ""}`}>{p.vivo ? <><i />ao vivo</> : "exemplo"}</span>
                {p.corpo}
              </div>}
              <div className="mod-body">
                <span className="icon-tile"><m.icon /></span>
                <span className="mod-txt"><h3>{m.label}</h3><p>{m.description}</p></span>
                <LuArrowUpRight className="chev" />
              </div>
            </button>
          );
        })}
      </nav>
    </section>
  );
}
