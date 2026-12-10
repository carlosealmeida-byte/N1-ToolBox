/**
 * Dashboard da Bancada (dez/2026): central de trabalho, não vitrine.
 * Ordem do que importa: busca universal, iniciar investigação, casos em andamento (com a trilha do caso e a
 * próxima ação), pendências, atividade, atalhos e conexões. Tudo com dados reais; sem indicadores decorativos.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { LuStar, LuChartColumn, LuFileText, LuWrench, LuSettings2,
  LuArrowRight, LuCheck, LuCornerDownLeft, LuFolderSearch, LuInbox, LuLoader, LuPlugZap, LuRefreshCw,
  LuScanSearch, LuSearch, LuSend, LuUndo2,
} from "react-icons/lu";
import { ALL_ROUTES, TOOLS, type RouteId } from "../../app/routes";
import { conexoesDe, ROTULO_ESTADO, useSaude, type Conexao } from "../../data/saude";
import {
  CAPTURA_VISTA, EVENTO_SESSOES, criarSessaoRapida, lerSessoes, pedirInvestigacoes, pedirSessao, sessaoDoChamado, type SessaoAnalise,
} from "../../data/sessoes-analise";
import { listarInvestigacoes } from "../../data/investigacoes";
import { casoCapturado, EVENTO_CASO, extensaoDisponivel, type CasoSalesforce } from "../../data/extension";
import { uid } from "../../data/storage";
import { alternarFixado, useFixados } from "../../data/favoritos";
import { Kbd, Skeleton, Vazio } from "../../components/ui";
import { Trilha } from "../../components/Trilha";
import { ABRIR } from "../investigations/Investigacoes";
import { SITUACOES, type Investigacao } from "../../../../../packages/core/investigacao";
import { ENTRADA_VAZIA, type EntradaChamado } from "../../../../../packages/core/analise-chamado";
import { evidenciasDaInvestigacao, opcoesDaSituacao, trilhaDoCaso, type Trilha as TrilhaCaso } from "../../../../../packages/core/trilha";
import { diaLocal, painelRecorrencias } from "../../../../../packages/core/recorrencias";
import { SITUACOES_PROBLEMA } from "../../../../../packages/core/problemas";
import { definirDemo, pedirProblema, useCasosPainel, useProblemas } from "../../data/problemas";
import { EVENTO_ATIVIDADE, lerAtividades, type Atividade as RegistroAtividade } from "../../data/atividade";
import { calcularProblemas, Faixa, sugestoesAbertas, nomeTema, Tendencia, TOM_SITUACAO } from "../diagnostics/Problemas";
import type { Modo } from "../../../../../packages/core/experiencia";

/** Pedido para o App abrir a Command Palette (a busca universal do Dashboard). */
export const EVENTO_ABRIR_PALETA = "n1:abrir-paleta";

function saudacao() {
  const h = new Date().getHours();
  return h < 5 ? "Boa noite" : h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

function hoje() {
  const s = new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);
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

type EstadoInv = { carregando: boolean; lista: Investigacao[] | null; erro: string };

/** Investigação do motor vista como chamado, para a mesma trilha. */
function entradaDaInvestigacao(i: Investigacao): EntradaChamado {
  return {
    ...ENTRADA_VAZIA, numero: i.chamado, assunto: i.problema, seller: i.seller,
    descricao: [i.marketplace, i.descricao, i.identificadores].filter(Boolean).join("\n"),
    evidencias: evidenciasDaInvestigacao(i),
  };
}

interface Caso {
  id: string; tipo: "analise" | "investigacao"; numero: string; assunto: string; contexto: string;
  estado: { rotulo: string; tom: "accent" | "green" | "amber" | "neutral" | "blue" };
  trilha: TrilhaCaso; quando: string; abrir: () => void; concluido: boolean;
}

/**
 * Um caso por chamado: a análise local e a investigação do motor com o mesmo número viram uma linha só
 * (a análise dá o relato e o checklist; a investigação soma as evidências e a situação).
 */
function useCasos(sessoes: SessaoAnalise[], inv: EstadoInv, go: (r: RouteId) => void): Caso[] {
  return useMemo(() => {
    const abrirInv = (i: Investigacao) => () => { try { window.sessionStorage.setItem(ABRIR, i.id); } catch { /* sem sessionStorage */ } pedirInvestigacoes(go); };
    const porChamado = new Map<string, Investigacao>();
    for (const i of inv.lista ?? []) if (i.chamado.trim() && !porChamado.has(i.chamado.trim())) porChamado.set(i.chamado.trim(), i);
    const unidas = new Set<string>();

    const ls: Caso[] = sessoes.map((s) => {
      const i = s.entrada.numero.trim() ? porChamado.get(s.entrada.numero.trim()) : undefined;
      if (i) unidas.add(i.id);
      const entrada = i ? { ...s.entrada, evidencias: [...s.entrada.evidencias, ...evidenciasDaInvestigacao(i)] } : s.entrada;
      const sit = i ? opcoesDaSituacao(i.situacao) : { concluida: false, decisao: undefined };
      const concluido = s.concluida || sit.concluida;
      const decisao = sit.decisao ?? s.decisao;
      const quando = i && (i.atualizadaEm || i.criadaEm) > s.atualizadaEm ? (i.atualizadaEm || i.criadaEm) : s.atualizadaEm;
      return {
        id: `s-${s.id}`, tipo: "analise", numero: s.entrada.numero, concluido,
        assunto: s.entrada.assunto || s.entrada.descricao.split("\n")[0].slice(0, 120) || i?.problema || "(sem assunto)",
        contexto: [s.tipo, s.entrada.conta, i ? `investigação com ${i.evidencias.length} ${i.evidencias.length === 1 ? "evidência" : "evidências"}` : ""].filter(Boolean).join(" · "),
        estado: concluido ? { rotulo: "Concluída", tom: "green" }
          : i?.situacao === "encaminhada" ? { rotulo: SITUACOES.encaminhada, tom: "blue" }
          : decisao === "escalar" ? { rotulo: "Escalar ao N2", tom: "blue" }
          : s.progresso.resolvidos > 0 || i ? { rotulo: "Em análise", tom: "accent" } : { rotulo: "Nova", tom: "neutral" },
        trilha: trilhaDoCaso(entrada, { checklist: s.checklist, decisao, concluida: concluido }),
        quando, abrir: () => pedirSessao(s.id, go),
      };
    });
    const li: Caso[] = (inv.lista ?? []).filter((i) => !unidas.has(i.id)).map((i) => ({
      id: `i-${i.id}`, tipo: "investigacao", numero: i.chamado, concluido: i.situacao === "concluida",
      assunto: i.problema || i.descricao.split("\n")[0].slice(0, 120) || "(sem resumo)",
      contexto: [i.categoria, i.marketplace].filter(Boolean).join(" · "),
      estado: { rotulo: SITUACOES[i.situacao], tom: i.situacao === "concluida" ? "green" : i.situacao === "encaminhada" ? "blue" : "accent" },
      trilha: trilhaDoCaso(entradaDaInvestigacao(i), opcoesDaSituacao(i.situacao)),
      quando: i.atualizadaEm || i.criadaEm, abrir: abrirInv(i),
    }));
    return [...ls, ...li].sort((a, b) => b.quando.localeCompare(a.quando));
  }, [sessoes, inv.lista, go]);
}

export function Dashboard({ go, name, recent, modo }: { go: (r: RouteId) => void; name: string; recent: RouteId[]; modo: Modo }) {
  const avancado = modo === "avancado";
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
  const casos = useCasos(sessoes, inv, go);
  const abertos = casos.filter((c) => !c.concluido);
  const devolucoes = lerDevolucoes().filter((d) => new Date(d.data).getTime() >= Date.now() - 7 * 86400_000);

  const resumo = [
    abertos.length ? `${abertos.length} ${abertos.length === 1 ? "caso aberto" : "casos abertos"}` : "Nenhum caso aberto",
    devolucoes.length ? `${devolucoes.length} ${devolucoes.length === 1 ? "devolvido" : "devolvidos"} pelo N2 nesta semana` : "",
  ].filter(Boolean).join(", ");

  return (
    <div className={`db ${avancado ? "" : "db-simples"}`}>
      <div className="db-principal">
        <section className="db-topo" aria-label="Buscar e começar">
          {avancado
            ? <p className="db-saud">{hoje()} · {saudacao()}{primeiro ? `, ${primeiro}` : ""} · {resumo}.</p>
            : <div className="db-ola"><h1>{saudacao()}{primeiro ? `, ${primeiro}` : ""}.</h1><p className="db-saud">{hoje()} · {resumo}.</p></div>}
          {avancado && <button className="db-busca" onClick={() => window.dispatchEvent(new Event(EVENTO_ABRIR_PALETA))} aria-label="Buscar ou executar (Ctrl+K)">
            <LuSearch /><span>Buscar chamado, investigação, ferramenta ou ação</span><span className="cmd-kbd"><Kbd>Ctrl</Kbd><Kbd>K</Kbd></span>
          </button>}
          <Lancador go={go} conexoes={conexoes} />
          {avancado && <Indicadores casos={casos} devolucoes={devolucoes} conexoes={conexoes} go={go} />}
        </section>

        <Casos casos={casos} inv={inv} go={go} recarregar={carregarInv} />

        <Pendencias casos={abertos} devolucoes={devolucoes} conexoes={conexoes} go={go} soSeHouver={!avancado} />

        <ResumoRecorrencias go={go} soSeHouver={!avancado} />

        {!avancado && <Essenciais recent={recent} go={go} />}
      </div>

      {avancado && (
        <aside className="db-lateral" aria-label="Favoritas, atividade e ambiente">
          <Favoritas go={go} compacta />
          <Atividade sessoes={sessoes} inv={inv.lista ?? []} go={go} />
          <Conexoes conexoes={conexoes} carregando={saude.carregando} verificar={() => void saude.verificar(true)} go={go} />
        </aside>
      )}
    </div>
  );
}

/*
 * Indicadores da central (Avançado): uma régua de números que levam a uma ação, nunca métricas de vitrine.
 * Só dados reais deste computador; o que não pôde ser lido aparece como "—", não como zero.
 */
function Indicadores({ casos, devolucoes, conexoes, go }: { casos: Caso[]; devolucoes: Devolucao[]; conexoes: Conexao[]; go: (r: RouteId) => void }) {
  const abertos = casos.filter((c) => !c.concluido);
  const parados = abertos.filter((c) => Date.now() - new Date(c.quando).getTime() > 24 * 3600_000).length;
  const hoje = diaLocal(new Date());
  const concluidosHoje = casos.filter((c) => c.concluido && diaLocal(new Date(c.quando)) === hoje).length;
  const verificando = conexoes.some((c) => c.estado === "verificando");
  const ok = conexoes.filter((c) => c.estado === "ok").length;
  const status = conexoes.find((c) => c.chave === "status");
  const rolar = (id: string) => () => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
  const itens: { rotulo: string; valor: string; tom: string; dica: string; fazer: () => void }[] = [
    { rotulo: "Casos abertos", valor: String(abertos.length), tom: "", dica: "Análises e investigações não concluídas", fazer: rolar("casos-tit") },
    { rotulo: "Parados > 24 h", valor: String(parados), tom: parados ? "amber" : "", dica: "Casos sem movimento há mais de um dia", fazer: rolar("pend-tit") },
    { rotulo: "Devolvidos N2", valor: String(devolucoes.length), tom: devolucoes.length ? "red" : "", dica: "Nos últimos 7 dias", fazer: () => go("n2") },
    { rotulo: "Concluídos hoje", valor: String(concluidosHoje), tom: concluidosHoje ? "green" : "", dica: "Casos marcados como concluídos hoje", fazer: rolar("casos-tit") },
    { rotulo: "Conexões", valor: verificando ? "—" : `${ok}/${conexoes.length}`, tom: verificando ? "" : ok === conexoes.length ? "green" : conexoes.some((c) => c.estado === "erro") ? "red" : "amber",
      dica: conexoes.map((c) => `${c.nome}: ${ROTULO_ESTADO[c.estado]}`).join(" · "), fazer: () => go("connections") },
    { rotulo: "Plugg.to", valor: !status || status.estado === "verificando" ? "—" : status.estado === "ok" ? "Operando" : status.estado === "inativo" ? "Sem dados" : "Atenção",
      tom: status?.estado === "ok" ? "green" : status?.estado === "atencao" || status?.estado === "erro" ? "amber" : "", dica: status?.resumo ?? "", fazer: () => go("status") },
  ];
  return (
    <div className="db-ind" role="list" aria-label="Indicadores">
      {itens.map((x) => (
        <button key={x.rotulo} role="listitem" className={`db-ind-item ${x.tom}`} onClick={x.fazer} title={x.dica}>
          <small>{x.rotulo}</small><b className="mono">{x.valor}</b>
        </button>
      ))}
    </div>
  );
}

/* Iniciar investigação: número do chamado e, com a extensão, consulta direta no Salesforce ------------- */
function Lancador({ go, conexoes }: { go: (r: RouteId) => void; conexoes: Conexao[] }) {
  const [numero, setNumero] = useState("");
  const [ext, setExt] = useState<boolean | null>(null);
  const [recebido, setRecebido] = useState<CasoSalesforce | null>(null);
  const num = useRef<HTMLInputElement>(null);
  const motorOk = conexoes[0].estado === "ok";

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
    if (!numero.trim()) { pedirSessao("nova", go); return; }
    const id = criarSessaoRapida(numero, "", uid);
    pedirSessao(id, go, { consultar: consultar && !!ext });
  };
  const jaVisto = (() => { try { return recebido?.capturadoEm && window.sessionStorage.getItem(CAPTURA_VISTA) === recebido.capturadoEm; } catch { return false; } })();
  const abrirRecebido = () => {
    if (!recebido) return;
    const s = recebido.numero ? sessaoDoChamado(recebido.numero) : undefined;
    if (jaVisto && s) pedirSessao(s.id, go);
    else go("analysis"); // a Análise recebe o chamado da extensão ao abrir (ainda não visto nesta janela)
  };

  return (
    <div className="db-lanc">
      <label className="db-lanc-rot" htmlFor="lanc-num">Nova investigação</label>
      <div className="db-lanc-campo">
        <span aria-hidden="true">#</span>
        <input id="lanc-num" ref={num} className="mono" value={numero} inputMode="numeric" autoComplete="off" placeholder="número do chamado (opcional)"
          onChange={(e) => setNumero(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") iniciar(!!ext); }} />
      </div>
      {ext && (
        <button className="btn" disabled={!numero.trim()} onClick={() => iniciar(true)}
          title="Abre a análise e lê assunto, status e histórico do caso no Salesforce com a sua sessão (só leitura).">
          <LuSearch /> Consultar no Salesforce</button>
      )}
      <button className="btn primary" onClick={() => iniciar(false)} title="Abre a análise com este número, ou em branco (Alt+N)">
        Iniciar investigação <LuCornerDownLeft /></button>
      <span className="db-lanc-ext" title={ext ? "No Salesforce, clique no ícone N1 e em “Analisar no N1 Toolbox”." : "Sem a extensão, o chamado é preenchido à mão. Instalação em Configurações > Extensão."}>
        <span className={`pt ${ext === null ? "verificando" : ext ? "ok" : "inativo"}`} />Extensão {ext === null ? "verificando…" : ext ? "conectada" : "não conectada"}
      </span>
      {recebido && (
        <button className="db-recebido" onClick={abrirRecebido} title={recebido.assunto}>
          <LuInbox /><span>Recebido da extensão: <b className="mono">#{recebido.numero || "sem nº"}</b>
            {recebido.capturadoEm && <small> · {haQuanto(recebido.capturadoEm)}</small>}</span><LuArrowRight />
        </button>
      )}
    </div>
  );
}

/* Casos: análises e investigações numa lista só, com a trilha e a próxima ação --------------------- */
type Filtro = "andamento" | "todas" | "concluidas";

function Casos({ casos, inv, go, recarregar }: { casos: Caso[]; inv: EstadoInv; go: (r: RouteId) => void; recarregar: () => void }) {
  const [filtro, setFiltro] = useState<Filtro>("andamento");
  const visiveis = casos.filter((c) => filtro === "todas" ? true : filtro === "concluidas" ? c.concluido : !c.concluido);
  const conta = { andamento: casos.filter((c) => !c.concluido).length, todas: casos.length, concluidas: casos.filter((c) => c.concluido).length };
  const carregandoTudo = inv.carregando && !inv.lista && casos.length === 0;

  return (
    <section className="db-sec" aria-labelledby="casos-tit">
      <header className="db-sec-head">
        <h2 id="casos-tit">Casos</h2>
        <div className="filtro" role="tablist" aria-label="Filtrar casos">
          {(["andamento", "todas", "concluidas"] as Filtro[]).map((f) => (
            <button key={f} role="tab" aria-selected={filtro === f} className={filtro === f ? "on" : ""} onClick={() => setFiltro(f)}>
              {f === "andamento" ? "Em andamento" : f === "todas" ? "Todos" : "Concluídos"}<span>{conta[f]}</span>
            </button>
          ))}
        </div>
        <div className="spacer" />
        <button className="icon-btn sm" onClick={recarregar} disabled={inv.carregando} title="Atualizar investigações do motor">
          {inv.carregando ? <LuLoader className="spin" /> : <LuRefreshCw />}</button>
      </header>
      {inv.erro && (
        <div className="db-aviso" role="status"><LuPlugZap /><span><b>Investigações do motor indisponíveis.</b> {inv.erro}</span>
          <button className="btn sm ghost" onClick={recarregar}>Tentar de novo</button></div>
      )}
      <div className="tabela" role="table" aria-label="Casos">
        <div className="tabela-cab db-casos-grade" role="row">
          <span role="columnheader">Caso</span><span role="columnheader">Assunto</span><span role="columnheader">Trilha</span>
          <span role="columnheader">Próxima ação</span><span role="columnheader" className="dir">Atualizado</span>
        </div>
        {carregandoTudo && [0, 1, 2].map((i) => (
          <div key={i} className="tabela-linha db-casos-grade" role="row"><Skeleton w={70} /><Skeleton w="70%" /><Skeleton w={90} /><Skeleton w="60%" /><Skeleton w={44} /></div>
        ))}
        {!carregandoTudo && casos.length === 0 && (
          <Vazio icon={<LuScanSearch />} titulo="Nenhum caso ainda"
            acao={<button className="btn primary" onClick={() => pedirSessao("nova", go)}>Iniciar investigação <LuCornerDownLeft /></button>}>
            Cada chamado analisado vira um caso aqui, com a trilha, a próxima ação e a última atualização.
            <ol className="vazio-passos">
              <li><span>digite o número do chamado acima e pressione Enter (ou <Kbd>Alt</Kbd> <Kbd>N</Kbd> de qualquer tela);</span></li>
              <li>com a extensão, clique em “Analisar no N1 Toolbox” no Salesforce;</li>
              <li>investigações do motor também aparecem aqui, unidas ao mesmo chamado.</li>
            </ol>
          </Vazio>
        )}
        {!carregandoTudo && casos.length > 0 && visiveis.length === 0 && (
          <p className="tabela-vazia">
            {filtro === "concluidas" ? "Nenhum caso concluído ainda." : filtro === "andamento" ? "Nenhum caso em andamento." : "Nenhum caso ainda."}
            {filtro !== "concluidas" && <> <button className="link-btn" onClick={() => pedirSessao("nova", go)}>Iniciar investigação</button></>}
          </p>
        )}
        {visiveis.slice(0, 10).map((c) => (
          <div key={c.id} className="tabela-linha db-casos-grade clicavel" role="row" tabIndex={0} onClick={c.abrir}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); c.abrir(); } }}
            aria-label={`${c.numero ? `Caso ${c.numero}` : "Caso sem número"}: ${c.assunto}. ${c.estado.rotulo}. Próxima ação: ${c.trilha.proximaAcao}.`}>
            <span role="cell" className="db-caso-id">
              <span className="mono">{c.numero ? `#${c.numero}` : "sem nº"}</span>
              <span className={`estado ${c.estado.tom}`}>{c.estado.rotulo}</span>
            </span>
            <span role="cell" className="db-caso-assunto"><b>{c.assunto}</b>{c.contexto && <small>{c.contexto}</small>}</span>
            <span role="cell"><Trilha trilha={c.trilha} compacta /></span>
            <span role="cell" className="db-caso-prox">{c.trilha.proximaAcao}</span>
            <span role="cell" className="db-caso-quando dir" title={new Date(c.quando).toLocaleString("pt-BR")}>{haQuanto(c.quando)}</span>
          </div>
        ))}
      </div>
      {visiveis.length > 10 && <p className="muted small">Mostrando 10 de {visiveis.length}. <Kbd>Ctrl</Kbd><Kbd>K</Kbd> encontra qualquer caso pelo número.</p>}
    </section>
  );
}

/* Pendências: o que pede ação agora, com dados reais ------------------------------------------------ */
interface Pendencia { id: string; tom: "red" | "amber"; titulo: string; texto: string; acao: string; fazer: () => void }

function Pendencias({ casos, devolucoes, conexoes, go, soSeHouver }: { casos: Caso[]; devolucoes: Devolucao[]; conexoes: Conexao[]; go: (r: RouteId) => void; soSeHouver?: boolean }) {
  const lista: Pendencia[] = [];
  for (const d of devolucoes.slice(0, 3)) {
    lista.push({ id: `d-${d.id}`, tom: "red", titulo: `N2 devolveu #${d.chamado || "sem nº"}`, texto: d.motivo || "Sem motivo registrado.", acao: "Abrir N2", fazer: () => go("n2") });
  }
  const motor = conexoes.find((c) => c.chave === "motor");
  if (motor?.estado === "erro") lista.push({ id: "motor", tom: "red", titulo: "Motor local sem resposta", texto: "Extensão, Salesforce, Jira e investigações ficam indisponíveis.", acao: "Ver conexões", fazer: () => go("connections") });
  const status = conexoes.find((c) => c.chave === "status");
  if (status && (status.estado === "atencao" || status.estado === "erro")) {
    lista.push({ id: "status", tom: "amber", titulo: status.estado === "erro" ? "Status da Plugg.to não atualizou" : "Status da Plugg.to pede atenção", texto: status.resumo, acao: "Ver status", fazer: () => go("status") });
  }
  const parados = casos.filter((c) => Date.now() - new Date(c.quando).getTime() > 24 * 3600_000).slice(0, 3);
  for (const c of parados) {
    lista.push({ id: `p-${c.id}`, tom: "amber", titulo: `Sem movimento desde ${haQuanto(c.quando)}: ${c.numero ? `#${c.numero}` : c.assunto.slice(0, 40)}`, texto: c.trilha.proximaAcao, acao: "Retomar", fazer: c.abrir });
  }

  if (soSeHouver && lista.length === 0) return null;
  return (
    <section className="db-sec" aria-labelledby="pend-tit">
      <header className="db-sec-head"><h2 id="pend-tit">Pendências</h2>{lista.length > 0 && <span className="muted small">{lista.length}</span>}</header>
      {lista.length === 0
        ? <p className="tabela-vazia">Nenhuma pendência agora: sem devolução do N2, caso parado há mais de 24 h ou problema no Status da Plugg.to.</p>
        : <ul className="db-pend">
            {lista.map((p) => (
              <li key={p.id}>
                <span className={`db-pend-pt ${p.tom}`} aria-hidden="true" />
                <span className="db-pend-txt"><b>{p.titulo}</b><small>{p.texto}</small></span>
                <button className="link-btn" onClick={p.fazer}>{p.acao}</button>
              </li>
            ))}
          </ul>}
    </section>
  );
}

/* Recorrências: o que está se repetindo, com dados reais da base e dos problemas registrados ---------- */
function ResumoRecorrencias({ go, soSeHouver }: { go: (r: RouteId) => void; soSeHouver?: boolean }) {
  const { casos, carregando, demo } = useCasosPainel();
  const problemas = useProblemas();
  const hoje = diaLocal(new Date());
  const calc = useMemo(() => calcularProblemas(problemas, casos, hoje), [problemas, casos, hoje]);
  const painel = useMemo(() => painelRecorrencias(casos, hoje, 30), [casos, hoje]);
  const nSugestoes = useMemo(() => sugestoesAbertas(casos, problemas, calc, hoje).length, [casos, problemas, calc, hoje]);
  const modulos = useMemo(() => painel.temas.map((t) => ({ ...t, semana: t.porDia.slice(-7).reduce((s, n) => s + n, 0) }))
    .filter((t) => t.semana > 0 && t.id !== "outros").sort((a, b) => b.semana - a.semana).slice(0, 4), [painel]);

  const ativos = calc.filter(({ p }) => p.situacao !== "resolvido");
  const destaque = calc.filter((x) => x.rel >= 0).slice(0, 3);
  const semDados = !casos.length;
  if (soSeHouver && (semDados || (!calc.length && !nSugestoes))) return null;
  const abrir = () => go("diagnostics");
  const maxMod = Math.max(1, ...modulos.map((m) => m.semana));
  const numeros = [
    { rotulo: "Ativos", valor: ativos.length, tom: "" },
    { rotulo: "Em investigação", valor: calc.filter(({ p }) => p.situacao === "investigando").length, tom: "" },
    { rotulo: "Em alta", valor: ativos.filter(({ m }) => m.tendencia === "subindo").length, tom: "amber" },
    { rotulo: "Voltaram", valor: calc.filter(({ m }) => m.voltou > 0).length, tom: "red" },
    { rotulo: "Resolvidos", valor: calc.filter(({ p }) => p.situacao === "resolvido").length, tom: "green" },
    { rotulo: "Casos em 7 dias", valor: painel.semana, tom: "" },
  ];

  return (
    <section className="db-sec db-rec" aria-labelledby="rec-res-tit">
      <header className="db-sec-head">
        <h2 id="rec-res-tit">Recorrências</h2>
        {demo && <span className="badge amber" title="Dados fictícios só nesta janela">demonstração</span>}
        <div className="spacer" />
        <button className="link-btn" onClick={abrir}>Abrir painel <LuArrowRight /></button>
      </header>
      {semDados ? (
        <p className="tabela-vazia">
          {carregando ? "Lendo a base de casos…" : <>Sem casos para analisar ainda. Importe o relatório do Salesforce em Recorrências ou analise chamados no app.{" "}
            <button className="link-btn" onClick={abrir}>Importar relatório</button> · <button className="link-btn" onClick={() => definirDemo(true)}>Ver demonstração</button></>}
        </p>
      ) : (
        <>
          <div className="db-rec-num" role="list" aria-label="Situação das recorrências">
            {numeros.map((n) => <span key={n.rotulo} role="listitem" className={n.valor ? n.tom : ""}><b className="mono">{n.valor}</b><small>{n.rotulo}</small></span>)}
          </div>
          <div className="db-rec-grade">
            <div>
              <span className="label">Mais relevantes</span>
              {destaque.length ? (
                <ul className="db-rec-lista">
                  {destaque.map(({ p, m }) => (
                    <li key={p.id}>
                      <button onClick={() => pedirProblema(p.id, go)}>
                        <span className="db-rec-tit"><b>{p.titulo}</b>
                          <small><span className={`estado ${TOM_SITUACAO[p.situacao]}`}>{SITUACOES_PROBLEMA[p.situacao]}</span>
                            {m.voltou > 0 ? <span className="db-rec-voltou">voltou após resolvido</span> : <Tendencia m={m} />}
                            <span className="muted">{m.ultimos7} em 7 dias</span></small></span>
                        <Faixa valores={m.porDia.slice(-14)} alto={20} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : <p className="muted small db-rec-vazio">Nenhum problema registrado ainda.</p>}
              {nSugestoes > 0 && (
                <button className="db-rec-sug" onClick={abrir}><LuChartColumn /><span><b>{nSugestoes}</b> {nSugestoes === 1 ? "possível agrupamento" : "possíveis agrupamentos"} para conferir (mesmo erro, endpoint ou canal)</span><LuArrowRight /></button>
              )}
            </div>
            <div>
              <span className="label">Módulos mais afetados · 7 dias</span>
              {modulos.length ? (
                <ul className="db-rec-mod">
                  {modulos.map((t) => (
                    <li key={t.id}><span>{nomeTema(t.id)}{t.pico && <span className="badge amber">pico hoje</span>}</span><b className="mono">{t.semana}</b>
                      <i style={{ "--w": `${(t.semana / maxMod) * 100}%` } as React.CSSProperties} /></li>
                  ))}
                </ul>
              ) : <p className="muted small db-rec-vazio">Nenhum caso nos últimos 7 dias.</p>}
            </div>
          </div>
        </>
      )}
    </section>
  );
}

/* Atividade: o que aconteceu de fato, do mais recente para o mais antigo ---------------------------- */
interface Evento {
  id: string; em: string; texto: string; numero: string; resultado?: string; abrir?: () => void;
  tipo: "criada" | "concluida" | "atualizada" | "investigacao" | "n2" | "devolucao" | "extensao" | "ferramenta" | "recorrencia" | "relatorio" | "consulta";
}

function useRegistros() {
  const [r, setR] = useState<RegistroAtividade[]>(lerAtividades);
  useEffect(() => {
    const on = () => setR(lerAtividades());
    window.addEventListener(EVENTO_ATIVIDADE, on);
    return () => window.removeEventListener(EVENTO_ATIVIDADE, on);
  }, []);
  return r;
}

function Atividade({ sessoes, inv, go }: { sessoes: SessaoAnalise[]; inv: Investigacao[]; go: (r: RouteId) => void }) {
  const registros = useRegistros();
  const [todos, setTodos] = useState(false);
  const eventos = useMemo<Evento[]>(() => {
    const ev: Evento[] = [];
    for (const s of sessoes) {
      const n = s.entrada.numero;
      const abrir = () => pedirSessao(s.id, go);
      ev.push({ id: `c-${s.id}`, em: s.criadaEm, numero: n, abrir, tipo: s.entrada.origem === "extensao" ? "extensao" : "criada", texto: s.entrada.origem === "extensao" ? "Chamado recebido da extensão" : "Análise iniciada" });
      if (s.concluida) ev.push({ id: `f-${s.id}`, em: s.atualizadaEm, numero: n, abrir, tipo: "concluida", texto: "Análise concluída", resultado: s.decisao === "escalar" ? "escalado ao N2" : undefined });
      else if (s.atualizadaEm > s.criadaEm && new Date(s.atualizadaEm).getTime() - new Date(s.criadaEm).getTime() > 60_000)
        ev.push({ id: `u-${s.id}`, em: s.atualizadaEm, numero: n, abrir, tipo: "atualizada", texto: "Checklist atualizado", resultado: `${s.progresso.resolvidos}/${s.progresso.total}` });
    }
    for (const i of inv) {
      const abrir = () => { try { window.sessionStorage.setItem(ABRIR, i.id); } catch { /* ok */ } pedirInvestigacoes(go); };
      ev.push({ id: `i-${i.id}`, em: i.criadaEm, numero: i.chamado, abrir, tipo: "investigacao", texto: "Investigação aberta", resultado: i.evidencias.length ? `${i.evidencias.length} ${i.evidencias.length === 1 ? "evidência" : "evidências"}` : undefined });
      if (i.situacao === "encaminhada" && i.atualizadaEm) ev.push({ id: `n-${i.id}`, em: i.atualizadaEm, numero: i.chamado, abrir, tipo: "n2", texto: "Encaminhada ao N2" });
    }
    for (const d of lerDevolucoes()) ev.push({ id: `d-${d.id}`, em: d.data, numero: d.chamado, tipo: "devolucao", texto: "Devolvido pelo N2", resultado: d.motivo || undefined, abrir: () => go("n2") });
    for (const r of registros) {
      const abrir = r.tipo === "recorrencia" && r.ref ? () => pedirProblema(r.ref!, go) : r.rota ? () => go(r.rota as RouteId) : undefined;
      ev.push({ id: `r-${r.id}`, em: r.em, numero: "", tipo: r.tipo, texto: r.texto, resultado: r.resultado, abrir });
    }
    return ev.filter((e) => e.em && !Number.isNaN(new Date(e.em).getTime())).sort((a, b) => b.em.localeCompare(a.em));
  }, [sessoes, inv, registros, go]);
  const visiveis = eventos.slice(0, todos ? 25 : 8);

  const icone = (t: Evento["tipo"]) => t === "concluida" ? <LuCheck /> : t === "n2" ? <LuSend /> : t === "devolucao" ? <LuUndo2 /> : t === "investigacao" ? <LuFolderSearch />
    : t === "extensao" ? <LuInbox /> : t === "ferramenta" ? <LuWrench /> : t === "recorrencia" ? <LuChartColumn /> : t === "relatorio" ? <LuFileText /> : <LuScanSearch />;
  return (
    <section className="db-sec" aria-labelledby="at-tit">
      <header className="db-sec-head"><h2 id="at-tit">Atividade</h2><div className="spacer" />
        {eventos.length > 8 && <button className="link-btn small" onClick={() => setTodos((v) => !v)}>{todos ? "Menos" : `Ver ${Math.min(25, eventos.length)}`}</button>}</header>
      {eventos.length === 0
        ? <p className="tabela-vazia">Análises, investigações, ferramentas usadas, relatórios e ações nas recorrências aparecem aqui, com o horário.</p>
        : <ol className="db-ativ">
            {visiveis.map((e) => {
              const corpo = <>
                <span className="db-ativ-ic">{icone(e.tipo)}</span>
                <span className="db-ativ-txt">{e.texto}{e.numero && <> <span className="mono">#{e.numero}</span></>}{e.resultado && <small> · {e.resultado}</small>}</span>
                <time dateTime={e.em} title={new Date(e.em).toLocaleString("pt-BR")}>{haQuanto(e.em)}</time>
              </>;
              return <li key={e.id} className={e.tipo}>{e.abrir ? <button className="db-ativ-btn" onClick={e.abrir}>{corpo}</button> : corpo}</li>;
            })}
          </ol>}
    </section>
  );
}

/* Favoritas: o que a pessoa fixou (ou sugestões até fixar algo), com personalização no lugar ---------- */
function Favoritas({ go, compacta }: { go: (r: RouteId) => void; compacta?: boolean }) {
  const fixados = useFixados();
  const [editar, setEditar] = useState(false);
  const porId = (id: RouteId) => ALL_ROUTES.find((r) => r.id === id);
  const lista = (fixados.length ? fixados : TOOLS.map((t) => t.id).slice(0, 4)).map(porId).filter((t): t is (typeof ALL_ROUTES)[number] => !!t);
  const todas = ALL_ROUTES.filter((r) => r.id !== "dashboard");
  const estrela = (t: (typeof ALL_ROUTES)[number]) => (
    <button className={`fixar ${fixados.includes(t.id) ? "on" : ""}`} aria-pressed={fixados.includes(t.id)} onClick={() => alternarFixado(t.id)}
      title={fixados.includes(t.id) ? `Tirar ${t.label} das favoritas` : `Adicionar ${t.label} às favoritas`} aria-label={fixados.includes(t.id) ? `Tirar ${t.label} das favoritas` : `Adicionar ${t.label} às favoritas`}><LuStar /></button>
  );
  return (
    <section className={`db-sec db-fav ${compacta ? "compacta" : ""}`} aria-labelledby="fav-tit">
      <header className="db-sec-head"><h2 id="fav-tit">Favoritas</h2>
        {!fixados.length && !editar && <span className="muted small">sugestões</span>}
        <div className="spacer" />
        <button className="link-btn small" onClick={() => setEditar((v) => !v)} aria-expanded={editar}>{editar ? "Concluir" : <><LuSettings2 />Personalizar</>}</button>
      </header>
      {editar ? (
        <>
          <p className="muted small">Marque com a estrela o que aparece aqui, no menu e na Command Palette.</p>
          <ul className="db-fav-todas">
            {todas.map((t) => <li key={t.id}><t.icon /><span>{t.label}</span>{estrela(t)}</li>)}
          </ul>
        </>
      ) : (
        <ul className={compacta ? "db-fav-lista" : "db-essenciais"}>
          {lista.map((t) => compacta
            ? <li key={t.id}><button onClick={() => go(t.id)} title={t.description}><t.icon /><span>{t.label}</span></button></li>
            : <li key={t.id} className="hub-item"><button onClick={() => go(t.id)}><t.icon /><span><b>{t.label}</b><small>{t.description}</small></span></button>{estrela(t)}</li>)}
        </ul>
      )}
    </section>
  );
}

/* Simplificado: favoritas e as telas abertas por último -------------------------------------------- */
function Essenciais({ recent, go }: { recent: RouteId[]; go: (r: RouteId) => void }) {
  const fixados = useFixados();
  const porId = (id: RouteId) => ALL_ROUTES.find((r) => r.id === id);
  const recentes = recent.filter((id) => !fixados.includes(id) && id !== "analysis").map(porId).filter((t): t is (typeof ALL_ROUTES)[number] => !!t).slice(0, 4);
  return (
    <>
      <Favoritas go={go} />
      {recentes.length > 0 && (
        <section className="db-sec" aria-labelledby="rec-tit">
          <header className="db-sec-head"><h2 id="rec-tit">Abertos por último</h2><div className="spacer" />
            <button className="link-btn" onClick={() => go("tools")}>Todas as ferramentas e módulos <LuArrowRight /></button></header>
          <ul className="db-atalhos db-atalhos-linha">
            {recentes.map((t) => <li key={t.id}><button onClick={() => go(t.id)}><t.icon /><span>{t.label}</span></button></li>)}
          </ul>
        </section>
      )}
    </>
  );
}

/* Conexões: lista compacta; detalhes na página Conexões --------------------------------------------- */
function Conexoes({ conexoes, carregando, verificar, go }: { conexoes: Conexao[]; carregando: boolean; verificar: () => void; go: (r: RouteId) => void }) {
  return (
    <section className="db-sec" aria-labelledby="cx-tit">
      <header className="db-sec-head">
        <h2 id="cx-tit">Conexões</h2><div className="spacer" />
        <button className="icon-btn sm" disabled={carregando} onClick={verificar} title="Verificar agora">{carregando ? <LuLoader className="spin" /> : <LuRefreshCw />}</button>
      </header>
      <ul className="db-cx">
        {conexoes.map((c) => (
          <li key={c.chave} title={`${c.nomeCompleto}: ${c.resumo}`}>
            <span className={`pt ${c.estado}`} /><span>{c.nome}</span><small>{ROTULO_ESTADO[c.estado]}</small>
          </li>
        ))}
      </ul>
      <button className="link-btn" onClick={() => go("connections")}>Detalhes e como corrigir <LuArrowRight /></button>
    </section>
  );
}
