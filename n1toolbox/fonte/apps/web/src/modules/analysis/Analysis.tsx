import { useEffect, useMemo, useRef, useState } from "react";
import { LuIdCard, LuBookOpen, LuCircleAlert, LuClipboardCheck, LuFileCheck, LuLibrary, LuPlus, LuScanSearch, LuTrash2, LuClipboardList, LuCopy, LuExternalLink, LuFolderSearch, LuLightbulb, LuLoader, LuMessageSquareText, LuRefreshCw, LuSearch, LuSend, LuShieldCheck } from "react-icons/lu";
import { searchKb, type KbArticle } from "../../../../../packages/core/knowledge";
import { Notice, PageHeader, useCopy, useToast } from "../../components/ui";
import { uid, useCollection, useSetting } from "../../data/storage";
import { HELP_CENTER } from "../../data/help-center";
import { buscarCasosBase, idDoRelatorio } from "../../../../../packages/core/casos-base";
import { solucaoDoFeed } from "../../../../../packages/core/solucao-feed";
import { respostaFinal, type ConversaCaso } from "../../../../../packages/core/conversa-casos";
import { afinidadeTema, temaDoChamado } from "../../../../../packages/core/tema-chamado";
import { listaCurta, respostaAoSeller, type Tom } from "../../../../../packages/core/resposta-seller";
import { investigacaoDaAnalise } from "../../../../../packages/core/investigacao-da-analise";
import { listarInvestigacoes, salvarInvestigacao } from "../../data/investigacoes";
import { ABRIR, Investigacoes } from "../investigations/Investigacoes";
import {
  atualizarBaseCasos, buscarCasosSalesforce, carregarConversas, coletarEmailsCasos, estadoColeta, type CasoSalesforce as CasoSf, idCasoSalesforce, inserirEmailSalesforce, lerCasoSalesforce, buscarJira, carregarBaseCasos, casoCapturado, chavesJiraDoCaso, corStatus, detalheJira, diagnosticoExtensao, EVENTO_CASO, urlBuscaSalesforce, statusExtensao, statusTokenJira, extensaoDisponivel, termosDoChamado,
  type BaseCasos, type BuscaCasos, type CasoParecido, type CasoSalesforce, type JiraIssueDetalhe, type JiraIssueResumo,
} from "../../data/extension";
import type { RouteId } from "../../app/routes";
import { registrarAnalise } from "../../data/historico-analises";
import { analisarChamado, checklistPadrao, mesclarChecklist, progressoChecklist, type EntradaChamado, type EvidenciaChamado, type ItemChecklist, type OrigemEntrada } from "../../../../../packages/core/analise-chamado";
import { aplicarEdicoes, camposN2DaAnalise, montarResultado, recomendarEscalonamento, type Referencias, type SecaoId } from "../../../../../packages/core/resultado-analise";
import { ABRIR_SESSAO, CAPTURA_VISTA, CONSULTAR_AO_ABRIR, EVENTO_ABA_INVESTIGACOES, EVENTO_ABRIR_SESSAO, SESSAO_ATIVA, lerSessoes, salvarSessao, sessaoDoChamado, type SessaoAnalise } from "../../data/sessoes-analise";
import { RecorrenciaRelacionada } from "./RecorrenciaRelacionada";
import { Diagnostico, SemTexto } from "./Diagnostico";
import { Identificacao, ProximasAcoes } from "./Etapas";
import { MotorInvestigacao } from "./MotorInvestigacao";

const ETAPAS = ["identificacao", "diagnostico", "investigacao", "acoes", "encaminhamento", "motor"] as const;
type Etapa = typeof ETAPAS[number];
import { useExperiencia } from "../../data/experiencia";
import { ChecklistTecnico } from "./ChecklistTecnico";
import { Resultado } from "./Resultado";
import { Trilha } from "../../components/Trilha";
import { evidenciasDaInvestigacao, opcoesDaSituacao, trilhaDoCaso } from "../../../../../packages/core/trilha";
import { SITUACOES, type Investigacao } from "../../../../../packages/core/investigacao";

const HELP: KbArticle[] = HELP_CENTER.map((h, i) => ({ id: `help-${i}`, title: h.title, body: h.category, category: h.category, source: "central-ajuda", sourceName: "Central de Ajuda Plugg.to", url: h.url, status: "aprovado", updatedAt: "" }));

// A troca de e-mails dos casos da base é lida aos poucos: ao abrir a Análise com a extensão, um lote por sessão do app.
let coletaAutomaticaFeita = false;

const normal = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const FECHADO = /fechad|resolvid|conclu|encerrad|closed|solved/i;

/** Quantos termos da busca aparecem no assunto/descrição do caso (casos fechados ganham um pouco). */
function pontosCaso(c: CasoParecido, termos: string[]): number {
  const alvo = normal(`${c.assunto} ${c.assunto} ${c.descricao} ${c.resultado}`);
  return termos.filter((t) => alvo.includes(t)).length + (FECHADO.test(c.status) ? 0.5 : 0);
}

/** Texto da sugestão: campo de solução do caso parecido ou, se não houver, os últimos comentários dele. */
function solucaoDoCaso(c: CasoParecido): string {
  if (c.solucao.length) return c.solucao.join("\n");
  return c.comentarios.slice(0, 2).join("\n\n");
}

/** Separador dos itens do histórico no campo de texto (um comentário por bloco). */
const SEP = "\n---\n";

const LARGURA_MIN = 300, LARGURA_MAX = 640, LARGURA_PADRAO = 344;
const limitarLargura = (l: number) => Math.round(Math.min(LARGURA_MAX, Math.max(LARGURA_MIN, l)));

export const SF_PADRAO = "https://suportelinx.lightning.force.com";

/** Pedido de outra tela para abrir a Análise já na aba Investigações (ex.: endereço antigo #/investigations). */
export const ABA_ANALISE = "n1toolbox:analise.aba";

export function Analysis({ go }: { go: (r: RouteId) => void }) {
  // Investigações é uma aba desta tela. A aba "Analisar chamado" fica montada (só escondida) para não
  // perder o chamado, as buscas e a leitura do feed ao trocar de aba.
  const [aba, setAba] = useState<"analisar" | "investigacoes">(() => {
    try {
      const pedida = window.sessionStorage.getItem(ABA_ANALISE);
      window.sessionStorage.removeItem(ABA_ANALISE);
      return pedida === "investigacoes" || window.sessionStorage.getItem(ABRIR) ? "investigacoes" : "analisar";
    } catch { return "analisar"; }
  });
  const kb = useCollection<KbArticle>("kb.articles", () => []);
  const [, setN2] = useSetting<Record<string, unknown>>("n2.rascunho", {});
  const [sfBase] = useSetting("sf.base", SF_PADRAO);
  const [ext, setExt] = useState<boolean | null>(null);
  const [caso, setCaso] = useState<CasoSalesforce | null>(null);
  const [assunto, setAssunto] = useState("");
  const [descricao, setDescricao] = useState("");
  // Demais dados do chamado (entrada manual, consulta pelo número ou extensão) e a sessão da análise.
  const [numero, setNumero] = useState("");
  const [statusCaso, setStatusCaso] = useState("");
  const [prioridade, setPrioridade] = useState("");
  const [conta, setConta] = useState("");
  const [seller, setSeller] = useState("");
  const [historicoTxt, setHistoricoTxt] = useState("");
  const [evidencias, setEvidencias] = useState<EvidenciaChamado[]>([]);
  const [origem, setOrigem] = useState<OrigemEntrada>("manual");
  const [urlCaso, setUrlCaso] = useState("");
  const [sessaoId, setSessaoId] = useState(() => uid());
  const [criadaEm, setCriadaEm] = useState(() => new Date().toISOString());
  const [checklist, setChecklist] = useState<ItemChecklist[]>(() => checklistPadrao("outros"));
  const [edicoes, setEdicoes] = useState<Partial<Record<SecaoId, string>>>({});
  const [concluida, setConcluida] = useState(false);
  const [sub, setSub] = useState<Etapa>("identificacao");
  const [consulta, setConsulta] = useState<{ carregando: boolean; erro?: string; aviso?: string }>({ carregando: false });
  const texto = [assunto, descricao].filter((x) => x.trim()).join("\n\n");
  const [termos, setTermos] = useState("");
  const [busca, setBusca] = useState("");
  // Cada chamado novo (ou "Pesquisar") é uma rodada: refaz as buscas mesmo com os mesmos termos.
  const [rodada, setRodada] = useState(0);
  const ultimaJira = useRef(0);
  const [jira, setJira] = useState<{ carregando: boolean; erro?: string; issues?: JiraIssueResumo[]; urlBusca?: string; tema?: string[] }>({ carregando: false });
  const [aberta, setAberta] = useState<JiraIssueDetalhe | null>(null);
  const [carregandoIssue, setCarregandoIssue] = useState<string | null>(null);
  const [tokenJira, setTokenJira] = useState(false);
  const jiraOk = !!ext || tokenJira; // com o token pessoal o Jira não depende da extensão
  const [vinculadas, setVinculadas] = useState<{ carregando: boolean; issues: JiraIssueDetalhe[]; erro?: string }>({ carregando: false, issues: [] });
  const [sf, setSf] = useState<{ carregando: boolean; erro?: string; r?: BuscaCasos; termos?: string }>({ carregando: false });
  const copy = useCopy();
  const toast = useToast();
  const { avancado } = useExperiencia();

  // Abrir uma análise: a sessão salva (Dashboard), uma nova, ou o chamado enviado pela extensão
  // ("Analisar no N1 Toolbox"). O filtro PLUGG.TO vale para os chamados do Salesforce usados como base de
  // comparação, não para o chamado que está sendo analisado.
  const iniciarBusca = (as: string, ds: string) => {
    setJira({ carregando: false }); setAberta(null); setSf({ carregando: false });
    if (!`${as}${ds}`.trim()) { setTermos(""); setBusca(""); return; }
    const tt = termosDoChamado(`${as}\n${as}\n${ds}`);
    setTermos(tt); setBusca(tt); setRodada((n) => n + 1);
  };
  const abrirSessao = (s: SessaoAnalise, buscar = true) => {
    const e = s.entrada;
    setSessaoId(s.id); setCriadaEm(s.criadaEm); setCaso(s.caso ?? null);
    setNumero(e.numero); setAssunto(e.assunto); setDescricao(e.descricao); setStatusCaso(e.status); setPrioridade(e.prioridade);
    setConta(e.conta); setSeller(e.seller); setHistoricoTxt(e.historico.join(SEP)); setEvidencias(e.evidencias); setOrigem(e.origem); setUrlCaso(e.url ?? "");
    setChecklist(mesclarChecklist(s.checklist, "outros")); setEdicoes(s.edicoes ?? {}); setConcluida(s.concluida);
    setConsulta({ carregando: false }); setSub("identificacao");
    try { window.sessionStorage.setItem(SESSAO_ATIVA, s.id); } catch { /* sem sessionStorage */ }
    if (buscar) iniciarBusca(e.assunto, e.descricao); else { setTermos(""); setBusca(""); }
  };
  const novaAnalise = () => {
    const agora = new Date().toISOString();
    abrirSessao({ id: uid(), entrada: { numero: "", assunto: "", descricao: "", status: "", prioridade: "", conta: "", seller: "", historico: [], evidencias: [], origem: "manual" },
      checklist: [], edicoes: {}, criadaEm: agora, atualizadaEm: agora, tipo: "", progresso: { resolvidos: 0, total: 0 }, concluida: false, caso: null }, false);
  };
  const receberCaso = (c: CasoSf) => {
    const s = sessaoDoChamado(c.numero);
    const agora = new Date().toISOString();
    abrirSessao({
      id: s?.id ?? uid(), criadaEm: s?.criadaEm ?? agora, atualizadaEm: agora, checklist: s?.checklist ?? [], edicoes: s?.edicoes ?? {},
      tipo: s?.tipo ?? "", progresso: s?.progresso ?? { resolvidos: 0, total: 0 }, concluida: false, caso: c,
      entrada: { numero: c.numero, assunto: c.assunto ?? "", descricao: c.descricao ?? "", status: c.status ?? "", prioridade: c.prioridade ?? "", conta: c.conta ?? "",
        seller: s?.entrada.seller ?? "", historico: c.comentarios ?? [], evidencias: s?.entrada.evidencias ?? [], origem: "extensao", url: c.url },
    });
  };
  useEffect(() => {
    const lerPedido = () => {
      try { const v = window.sessionStorage.getItem(ABRIR_SESSAO); window.sessionStorage.removeItem(ABRIR_SESSAO); return v; } catch { return null; }
    };
    const pedidoInicial = lerPedido();
    const ler = (k: string) => { try { return window.sessionStorage.getItem(k); } catch { return null; } };
    const carregar = async (doEvento: boolean, pedido: string | null) => {
      setExt(await extensaoDisponivel()); setTokenJira(await statusTokenJira());
      if (!doEvento && pedido) {
        const s = pedido === "nova" ? null : lerSessoes().find((x) => x.id === pedido);
        if (s) abrirSessao(s); else novaAnalise();
        let consultar = false;
        try { consultar = window.sessionStorage.getItem(CONSULTAR_AO_ABRIR) === "1"; window.sessionStorage.removeItem(CONSULTAR_AO_ABRIR); } catch { /* sem sessionStorage */ }
        if (s && consultar && s.entrada.numero.trim()) consultarNumero(s.entrada.numero, s.entrada.assunto, s.entrada.descricao);
        return;
      }
      const c = await casoCapturado();
      // Voltando à tela sem chamado novo da extensão: continua a análise que estava aberta.
      if (!doEvento && (!c || (c.capturadoEm ?? "") === ler(CAPTURA_VISTA))) {
        const ativa = ler(SESSAO_ATIVA);
        const s = ativa ? lerSessoes().find((x) => x.id === ativa) : undefined;
        if (s) abrirSessao(s);
        return;
      }
      if (!c) return;
      try { window.sessionStorage.setItem(CAPTURA_VISTA, c.capturadoEm ?? ""); } catch { /* sem sessionStorage */ }
      registrarAnalise(c);
      receberCaso(c);
    };
    void carregar(false, pedidoInicial);
    const onEvento = () => void carregar(true, null);
    // Command Palette ou Dashboard pedindo outra sessão com a tela já aberta
    const onPedido = () => {
      const pedido = lerPedido();
      if (!pedido) return;
      setAba("analisar");
      void carregar(false, pedido);
    };
    const onInvestigacoes = () => { try { window.sessionStorage.removeItem(ABA_ANALISE); } catch { /* */ } setAba("investigacoes"); };
    window.addEventListener(EVENTO_CASO, onEvento);
    window.addEventListener(EVENTO_ABRIR_SESSAO, onPedido);
    window.addEventListener(EVENTO_ABA_INVESTIGACOES, onInvestigacoes);
    return () => {
      window.removeEventListener(EVENTO_CASO, onEvento); window.removeEventListener(EVENTO_ABRIR_SESSAO, onPedido);
      window.removeEventListener(EVENTO_ABA_INVESTIGACOES, onInvestigacoes);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const historico = useMemo(() => historicoTxt.split(/\n-{3,}\n/).map((h) => h.trim()).filter(Boolean), [historicoTxt]);
  const entrada: EntradaChamado = useMemo(() => ({
    numero: numero.trim(), assunto, descricao, status: statusCaso, prioridade, conta, seller: seller.trim(), historico, evidencias, origem, url: urlCaso || caso?.url || "",
  }), [numero, assunto, descricao, statusCaso, prioridade, conta, seller, historico, evidencias, origem, urlCaso, caso?.url]);
  const analise = useMemo(() => analisarChamado(entrada), [entrada]);
  useEffect(() => { setChecklist((c) => mesclarChecklist(c, analise.tipo.id)); }, [analise.tipo.id]);

  // "Consultar no Salesforce": a extensão lê o caso pelo número, com a sessão do analista (só leitura).
  const consultarNumero = (n = numero, assuntoAtual = assunto, descricaoAtual = descricao) => {
    if (!n.trim()) return;
    setConsulta({ carregando: true });
    lerCasoSalesforce(sfBase, "", n.trim(), assuntoAtual)
      .then((c) => {
        if (c.assunto) setAssunto((a) => a.trim() ? a : c.assunto);
        if (c.status) setStatusCaso(c.status);
        if (c.comentarios?.length) setHistoricoTxt(c.comentarios.join(SEP));
        if (c.url) setUrlCaso(c.url);
        if (c.numero) setNumero(c.numero);
        setOrigem("consulta");
        setConsulta({ carregando: false, aviso: `Lido do Salesforce: ${[c.assunto && "assunto", c.status && "status", c.comentarios?.length && `${c.comentarios.length} itens do histórico`].filter(Boolean).join(", ") || "nenhum campo"}. A descrição não vem nessa leitura: ${descricaoAtual.trim() ? "a que está na tela foi mantida" : "cole-a abaixo ou use “Analisar no N1 Toolbox” na extensão"}.` });
      })
      .catch((e) => setConsulta({ carregando: false, erro: (e as Error).message }));
  };

  const hitsKb = useMemo(() => (busca ? searchKb([...kb.items, ...HELP], busca, 12) : []), [kb.items, busca]);
  const maxScore = hitsKb[0]?.score ?? 1;

  useEffect(() => {
    if (!busca || !jiraOk) return;
    setJira({ carregando: true }); setAberta(null);
    const minha = ++ultimaJira.current; // resposta de uma busca anterior que chegar atrasada é descartada
    buscarJira(busca, texto, assunto)
      .then((r) => { if (minha === ultimaJira.current) setJira({ carregando: false, issues: r.issues, urlBusca: r.urlBusca, tema: r.tema }); })
      .catch((e) => { if (minha === ultimaJira.current) setJira({ carregando: false, erro: (e as Error).message }); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busca, jiraOk, rodada]);

  // Casos parecidos no Salesforce: automático. A extensão abre a busca numa janela minimizada, lê os
  // primeiros casos e fica só com os da Unidade de Negócio PLUGG.TO.
  // Base de casos (relatório do Salesforce): pesquisa local, na hora. Atualiza sozinha 1x por dia.
  const [relatorio] = useSetting("sf.relatorio", "");
  const [baseCasos, setBaseCasos] = useState<BaseCasos | null>(null);
  const [atualizandoBase, setAtualizandoBase] = useState(false);
  useEffect(() => { void carregarBaseCasos().then(setBaseCasos); }, []);
  // Troca de e-mails já lida dos casos da base (Configurações > Base de casos): pergunta do seller e resposta do time.
  const [conversas, setConversas] = useState<Record<string, ConversaCaso>>({});
  useEffect(() => { void carregarConversas().then(setConversas); }, []);
  useEffect(() => {
    if (!ext || !baseCasos?.casos.length || coletaAutomaticaFeita || estadoColeta().rodando) return;
    coletaAutomaticaFeita = true;
    // Em segundo plano, sem abrir abas: lê mais alguns casos para a base ir crescendo sozinha.
    void carregarConversas().then((atuais) => coletarEmailsCasos(sfBase, baseCasos.casos, atuais, 30))
      .then((r) => { if (r.lidos) setConversas(r.conversas); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ext, baseCasos]);
  useEffect(() => {
    const id = idDoRelatorio(relatorio);
    if (!ext || !id || !baseCasos || atualizandoBase) return;
    const idade = baseCasos.atualizadoEm ? Date.now() - new Date(baseCasos.atualizadoEm).getTime() : Infinity;
    if (idade < 24 * 3600_000) return;
    setAtualizandoBase(true);
    atualizarBaseCasos(sfBase, id).then(() => carregarBaseCasos().then(setBaseCasos)).catch(() => {}).finally(() => setAtualizandoBase(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ext, relatorio, baseCasos?.atualizadoEm]);
  const temBase = (baseCasos?.casos.length ?? 0) > 0;

  const buscarSf = (termosSf: string) => {
    setSf({ carregando: true, termos: termosSf });
    buscarCasosSalesforce(termosSf, sfBase, caso?.id)
      .then((r) => setSf((v) => (v.termos === termosSf ? { carregando: false, r, termos: termosSf } : v)))
      .catch((e) => setSf((v) => (v.termos === termosSf ? { carregando: false, erro: (e as Error).message, termos: termosSf } : v)));
  };
  useEffect(() => {
    // Com a base de casos, não precisa abrir a busca do Salesforce: a janela minimizada fica só como recurso manual.
    if (busca && ext && baseCasos && !temBase) buscarSf(busca);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [busca, ext, temBase, baseCasos === null, rodada]);

  const tema = useMemo(() => temaDoChamado(descricao, assunto), [descricao, assunto]);
  const termosLista = useMemo(() => [...new Set(normal(busca).split(/\s+/).filter((t) => t.length > 2))], [busca]);
  const casosSf = useMemo(() => {
    // Sem campo de solução no relatório, a resposta enviada por e-mail (já lida) vira a solução do caso parecido:
    // a sugestão sai na hora, sem a extensão abrir o caso.
    const comEmail = (c: { solucao: string[] }, conv?: ConversaCaso) => {
      const r = respostaFinal(conv);
      return c.solucao.length || !r ? c.solucao : [r.texto];
    };
    const daBase: CasoParecido[] = temBase && busca ? buscarCasosBase(baseCasos!.casos, busca, numero.trim(), 8, conversas).map(({ caso: c, conversa }) => ({
      id: c.id || conversa?.id || c.numero, numero: c.numero, assunto: c.assunto, status: c.status, descricao: c.descricao || conversa?.pergunta || "",
      solucao: comEmail(c, conversa), responsavel: c.responsavel,
      comentarios: [], resultado: conversa?.pergunta.slice(0, 300) ?? "",
      url: (c.id || conversa?.id) ? `${sfBase.replace(/\/$/, "")}/lightning/r/Case/${c.id || conversa?.id}/view` : urlBuscaSalesforce(sfBase, c.numero || c.assunto.slice(0, 80)),
    })) : [];
    const vistos = new Set(daBase.map((c) => c.numero));
    const todos = [...daBase, ...(sf.r?.casos ?? []).filter((c) => !vistos.has(c.numero))];
    // Termos em comum + tema: mesmo assunto/canal sobe; caso só de outro canal desce e não vira sugestão.
    return todos.map((c) => { const af = afinidadeTema(tema, c.assunto); return { c, p: pontosCaso(c, termosLista) + af.pontos, outroCanal: af.outroCanal }; })
      .sort((a, b) => b.p - a.p);
  }, [sf.r, termosLista, temBase, baseCasos, busca, numero, sfBase, tema, conversas]);

  // Sugestão (sem IA): o caso PLUGG.TO mais parecido + bug do Jira já corrigido + artigo da base mais relevante.
  const sugestao = useMemo(() => {
    // Caso parecido de referência: o mais parecido já fechado (é onde a solução está registrada).
    const candidatos = casosSf.filter((x) => x.p >= 2 && !x.outroCanal);
    const melhor = candidatos.find((x) => FECHADO.test(x.c.status) && solucaoDoCaso(x.c).trim())
      ?? candidatos.find((x) => FECHADO.test(x.c.status)) ?? candidatos.find((x) => solucaoDoCaso(x.c).trim())
      ?? candidatos[0]; // relatório sem coluna de status: o mais parecido (a extensão lê o caso)
    const vinc = vinculadas.issues[0];
    // Bug do Jira só entra se o título tiver pelo menos 2 termos do chamado (evita sugerir bug de outro assunto).
    const bug = jira.issues?.find((i) => (i.versoes.length || /resolv|fechad|conclu|done|closed/i.test(`${i.status} ${i.resolucao}`))
      && termosLista.filter((t) => normal(i.titulo).includes(t)).length >= 2);
    // Documentação só entra se cobrir boa parte dos termos do chamado (evita trazer o artigo errado).
    const artigo = hitsKb.find((h) => h.cobertura >= 0.6);
    if (!vinc && !melhor && !bug && !artigo) return null;
    return { vinc, melhor: melhor?.c, bug: vinc ? undefined : bug, artigo };
  }, [casosSf, jira.issues, hitsKb, vinculadas.issues, termosLista]);

  // A solução do caso parecido costuma estar no feed (e-mail de resposta), não no relatório: a extensão abre
  // o caso numa janela minimizada e lê o que está registrado nele.
  const [lida, setLida] = useState<{ chave: string; carregando: boolean; texto?: string; erro?: string; aviso?: string; autor?: string; historico?: string[]; responsavel?: string }>({ chave: "", carregando: false });
  const [tentativa, setTentativa] = useState(0);
  const ref = sugestao?.melhor;
  const chaveRef = ref ? ref.id || ref.numero : "";
  useEffect(() => {
    if (!ref || !ext || solucaoDoCaso(ref).trim() || (lida.chave === chaveRef && !tentativa)) return;
    setLida({ chave: chaveRef, carregando: true });
    lerCasoSalesforce(sfBase, /^500/.test(ref.id) ? ref.id : "", ref.numero, ref.assunto)
      .then((c) => {
        const achada = solucaoDoFeed(c.feed ?? [], c.responsavel || ref.responsavel || "");
        const campos = c.solucao.join("\n\n");
        const texto = [campos, achada?.texto ?? ""].filter(Boolean).join("\n\n");
        setLida({
          chave: chaveRef, carregando: false, texto, autor: achada ? [achada.item.autor, achada.item.data].filter(Boolean).join(" · ") : "",
          historico: c.comentarios, responsavel: c.responsavel,
          aviso: texto ? "" : `Abri o caso, mas não achei uma resposta com texto no feed (${(c.feed ?? []).length} comentários/e-mails lidos de ${c.feedBlocos ?? 0} itens na tela). Abra o caso para conferir; se o feed estiver em outra aba, me avise.`,
        });
      })
      .catch((e) => setLida({ chave: chaveRef, carregando: false, erro: (e as Error).message }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chaveRef, ext, tentativa]);
  const [inserindo, setInserindo] = useState(false);
  const inserirNoEmail = (texto: string) => {
    if (!caso?.id) return;
    setInserindo(true);
    inserirEmailSalesforce(caso.id, texto)
      .then(() => toast("Texto colocado no e-mail do chamado. Revise e envie pelo Salesforce."))
      .catch((e) => toast(`Não consegui colocar no e-mail: ${(e as Error).message}`))
      .finally(() => setInserindo(false));
  };
  const copiarSolucao = (texto: string) => {
    const ta = document.getElementById("solucao-txt") as HTMLTextAreaElement | null;
    if (ta) { ta.focus(); ta.select(); }
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { /* segue para a API */ }
    if (!ok) void navigator.clipboard?.writeText(texto).catch(() => {});
    toast("Solução copiada");
  };
  const solucaoRef = ref ? solucaoDoCaso(ref).trim() || (lida.chave === chaveRef ? lida.texto ?? "" : "") : "";

  // Sugestão de resposta ao seller (regras, sem IA): depois da análise acima, com as fontes e o que falta pedir.
  const [tom, setTom] = useState<Tom>("formal");
  const [geracao, setGeracao] = useState(0);
  const [versoes, setVersoes] = useState<string[]>([]);
  const contato = caso ? Object.entries(caso.campos ?? {}).find(([k]) => /contato|solicitante/i.test(k))?.[1] ?? "" : "";
  // As regras leem a descrição e os comentários do chamado (o seller costuma mandar os exemplos num deles).
  const textoComComentarios = [texto, ...historico].join("\n\n");
  const resposta = useMemo(() => texto.trim() ? respostaAoSeller({
    texto: textoComComentarios, contato, assunto: tema.assuntos[0]?.nome, canal: tema.canais[0]?.nome,
    solucao: solucaoRef, casoReferencia: sugestao?.melhor?.numero,
    bug: sugestao?.vinc ? { ...sugestao.vinc, vinculado: true } : sugestao?.bug ? { ...sugestao.bug, vinculado: false } : undefined,
    artigo: sugestao?.artigo?.article.title, tom,
  }) : null, [texto, textoComComentarios, contato, tema, solucaoRef, sugestao, tom]);
  const textoResposta = () => (document.getElementById("resposta-txt") as HTMLTextAreaElement | null)?.value ?? resposta?.texto ?? "";
  // Guarda a versão editada antes de gerar de novo ou trocar o tom.
  const guardarVersao = () => {
    const atual = textoResposta().trim();
    if (atual && atual !== resposta?.texto.trim()) setVersoes((v) => [atual, ...v.filter((x) => x !== atual)].slice(0, 5));
  };
  const copiarResposta = () => {
    const ta = document.getElementById("resposta-txt") as HTMLTextAreaElement | null;
    if (ta) { ta.focus(); ta.select(); }
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { /* segue para a API */ }
    if (!ok) void navigator.clipboard?.writeText(textoResposta()).catch(() => {});
    toast("Resposta copiada. Revise antes de enviar.");
  };

  // "Abrir investigação": leva o chamado e as pistas da análise (com a origem de cada uma) para Investigações.
  // Se já existe uma investigação do mesmo chamado, completa essa em vez de criar outra.
  const [abrindoInv, setAbrindoInv] = useState(false);
  const abrirInvestigacao = async () => {
    setAbrindoInv(true);
    try {
      const existente = numero.trim() ? (await listarInvestigacoes()).find((i) => i.chamado === numero.trim()) ?? null : null;
      const inv = await salvarInvestigacao(investigacaoDaAnalise({
        numero: numero.trim(), url: entrada.url ?? "", conta: seller.trim() || conta, assunto, descricao,
        tema: tema.assuntos[0]?.nome, canal: tema.canais[0]?.nome, vinculadas: vinculadas.issues, bug: sugestao?.bug,
        casoParecido: sugestao?.melhor ? { numero: sugestao.melhor.numero, assunto: sugestao.melhor.assunto, url: sugestao.melhor.url, solucao: solucaoRef, responsavel: lida.responsavel || sugestao.melhor.responsavel } : undefined,
        artigo: sugestao?.artigo ? { titulo: sugestao.artigo.article.title, url: sugestao.artigo.article.url } : undefined,
        resposta: resposta ? textoResposta() : "", pendencias: resposta?.pendencias ?? [],
      }, uid, existente));
      try { window.sessionStorage.setItem(ABRIR, inv.id); } catch { /* sem sessionStorage */ }
      toast(existente ? "Pistas adicionadas à investigação do chamado" : "Investigação criada com as pistas da análise");
      setVinculada(inv); setVersaoInv((v) => v + 1);
      setAba("investigacoes");
      window.scrollTo(0, 0);
    } catch (e) { toast(`Não consegui abrir a investigação: ${(e as Error).message}`); } finally { setAbrindoInv(false); }
  };

  // Casos da base sem ID: "Abrir no Salesforce" pede à extensão o ID (pela busca) e vira link para o caso.
  const [links, setLinks] = useState<Record<string, { carregando?: boolean; url?: string; erro?: string }>>({});
  const localizar = (c: CasoParecido) => {
    setLinks((m) => ({ ...m, [c.id]: { carregando: true } }));
    idCasoSalesforce(sfBase, c.numero, c.assunto)
      .then((r) => setLinks((m) => ({ ...m, [c.id]: { url: r.url } })))
      .catch((e) => setLinks((m) => ({ ...m, [c.id]: { erro: (e as Error).message } })));
  };
  const semId = temBase && casosSf.some(({ c }) => !/^500/.test(c.id) && !c.url.includes("/r/Case/"));

  // Issue do Jira já vinculada ao chamado no Salesforce: é a pista mais forte, vem primeiro.
  useEffect(() => {
    const chaves = caso ? chavesJiraDoCaso(caso) : [];
    if (!jiraOk || !chaves.length) { setVinculadas({ carregando: false, issues: [] }); return; }
    setVinculadas({ carregando: true, issues: [] });
    Promise.allSettled(chaves.map((k) => detalheJira(k))).then((rs) => {
      const issues = rs.flatMap((x) => (x.status === "fulfilled" ? [x.value] : []));
      const falha = rs.find((x): x is PromiseRejectedResult => x.status === "rejected");
      setVinculadas({ carregando: false, issues, erro: falha ? `${chaves.join(", ")}: ${(falha.reason as Error).message}` : undefined });
    });
  }, [caso, jiraOk]);

  // Diagnóstico: aparece num quadro com o texto (a cópia automática pode falhar na janela do app depois de esperar).
  const [diag, setDiag] = useState<string | null>(null);
  const copiarTexto = (texto: string) => {
    const ta = document.getElementById("diag-txt") as HTMLTextAreaElement | null;
    if (ta) { ta.focus(); ta.select(); }
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { /* segue para a API */ }
    if (!ok) void navigator.clipboard?.writeText(texto).catch(() => {});
    toast("Diagnóstico copiado. Cole na conversa.");
  };
  const copiarDiagnostico = async () => {
    setDiag("Coletando o diagnóstico… (até 10 s)");
    const linhas = [`N1 Toolbox · diagnóstico · ${new Date().toLocaleString("pt-BR")}`, `Salesforce configurado: ${sfBase}`,
      `Extensão detectada: ${ext ? "sim" : "não"}`, `Termos: ${busca.split(" ").length}`,
      `Jira: ${jira.erro ?? (jira.issues ? `${jira.issues.length} issues` : jira.carregando ? "carregando" : "-")}`,
      `Jira vinculadas: ${caso ? chavesJiraDoCaso(caso).join(", ") || "nenhuma no chamado" : "-"} ${vinculadas.erro ?? ""}`,
      `Salesforce: ${sf.erro ?? (sf.r ? `${sf.r.encontrados ?? "?"} na busca, ${sf.r.lidos} lidos, ${sf.r.casos.length} PLUGG.TO` : sf.carregando ? "carregando" : "-")}`];
    const st = await statusExtensao();
    linhas.push(`Token do Jira: ${(await statusTokenJira()) ? "configurado" : "não"}`,
      `Extensão no motor: ${st ? `conectada=${st.conectada} versão=${st.versao || "?"} esperada=${st.esperada || "?"} última espera há ${st.ultimaEsperaHa ?? "?"}s` : "motor não respondeu"}`,
      "Histórico do motor:", ...(st?.historico ?? []));
    try {
      const d = await diagnosticoExtensao();
      linhas.push(`Extensão ${d.versao} · ${d.navegador}`, `Permissões: ${d.hosts.join(", ")}`, "Registro da extensão:", ...d.log);
    } catch (e) { linhas.push(`Extensão não respondeu ao diagnóstico: ${(e as Error).message}`); }
    setDiag(linhas.join("\n"));
  };

  const pesquisar = () => {
    const t = termos.trim() || termosDoChamado(texto);
    setTermos(t); setBusca(t); setRodada((n) => n + 1);
  };

  const abrirIssue = async (key: string) => {
    if (aberta?.key === key) { setAberta(null); return; }
    setCarregandoIssue(key);
    try { setAberta(await detalheJira(key)); } catch (e) { toast((e as Error).message); }
    setCarregandoIssue(null);
  };

  // Analisar: registra no histórico (Dashboard/Recorrências), busca as referências e mostra o diagnóstico.
  const analisar = () => {
    if (!texto.trim()) return;
    registrarAnalise({ id: caso?.id ?? "", numero: numero.trim(), url: entrada.url ?? "", assunto, descricao, status: statusCaso, prioridade, conta, campos: caso?.campos ?? {}, comentarios: [] });
    pesquisar();
    setSub("identificacao");
  };

  // Referências que as buscas devolveram de verdade (e as fontes que não puderam ser consultadas).
  const refs: Referencias = useMemo(() => {
    const relevante = (t: string) => termosLista.filter((x) => normal(t).includes(x)).length >= 2;
    const indisponiveis: string[] = [];
    if (!busca) indisponiveis.push("Casos parecidos, Jira e Base de Conhecimento: pesquisa ainda não executada (botão Analisar).");
    else {
      if (!jiraOk) indisponiveis.push("Jira: requer a extensão conectada ou o token pessoal (Configurações).");
      else if (jira.erro) indisponiveis.push(`Jira: a consulta falhou (${jira.erro}).`);
      if (!ext && !temBase) indisponiveis.push("Salesforce (casos parecidos): requer a extensão conectada ou a base de casos.");
      else if (sf.erro) indisponiveis.push(`Salesforce: a consulta falhou (${sf.erro}).`);
      if (!kb.items.length) indisponiveis.push("Base de Conhecimento: nenhum documento importado (só a Central de Ajuda foi consultada).");
    }
    return {
      casos: casosSf.filter((x) => x.p >= 2 && !x.outroCanal).slice(0, 5).map(({ c }) => ({
        numero: c.numero || c.id, assunto: c.assunto, status: c.status, url: c.url,
        solucao: c === sugestao?.melhor ? solucaoRef || solucaoDoCaso(c) : solucaoDoCaso(c) })),
      jira: [
        ...vinculadas.issues.map((v) => ({ key: v.key, titulo: v.titulo, status: v.status, versoes: v.versoes, url: v.url, vinculada: true })),
        ...(jira.issues ?? []).filter((i) => !vinculadas.issues.some((v) => v.key === i.key) && relevante(i.titulo)).slice(0, 5)
          .map((i) => ({ key: i.key, titulo: i.titulo, status: i.status, versoes: i.versoes, url: i.url })),
      ],
      artigos: hitsKb.filter((h) => h.cobertura >= 0.4).slice(0, 5).map((h) => ({ titulo: h.article.title, origem: h.article.sourceName, url: h.article.url, relevancia: Math.round((h.score / maxScore) * 100) })),
      indisponiveis,
    };
  }, [busca, jiraOk, jira.erro, jira.issues, ext, temBase, sf.erro, kb.items.length, casosSf, sugestao, solucaoRef, vinculadas.issues, hitsKb, maxScore, termosLista]);

  const secoesGeradas = useMemo(() => montarResultado(entrada, analise, checklist, refs), [entrada, analise, checklist, refs]);
  const secoes = useMemo(() => aplicarEdicoes(secoesGeradas, edicoes), [secoesGeradas, edicoes]);
  const escalonamento = useMemo(() => recomendarEscalonamento(analise, checklist, refs), [analise, checklist, refs]);
  const camposN2 = useMemo(() => camposN2DaAnalise(entrada, analise, checklist, refs, secoes), [entrada, analise, checklist, refs, secoes]);
  const progresso = progressoChecklist(checklist);

  // Investigação do motor com o mesmo número: o caso é um só. Ela soma as evidências e a situação à trilha.
  const [vinculada, setVinculada] = useState<Investigacao | null>(null);
  const [versaoInv, setVersaoInv] = useState(0);
  useEffect(() => {
    const n = numero.trim();
    if (!n) { setVinculada(null); return; }
    let vivo = true;
    const t = window.setTimeout(() => {
      listarInvestigacoes().then((l) => { if (vivo) setVinculada((Array.isArray(l) ? l : []).find((i) => i.chamado.trim() === n) ?? null); })
        .catch(() => { if (vivo) setVinculada(null); }); // motor fora: a trilha usa só a análise
    }, 500);
    return () => { vivo = false; window.clearTimeout(t); };
  }, [numero, versaoInv, aba]);
  const trilha = useMemo(() => {
    const sit = vinculada ? opcoesDaSituacao(vinculada.situacao) : { concluida: false, decisao: undefined };
    const e = vinculada ? { ...entrada, evidencias: [...entrada.evidencias, ...evidenciasDaInvestigacao(vinculada)] } : entrada;
    return trilhaDoCaso(e, { analise, checklist, decisao: sit.decisao ?? (analise.suficiente ? escalonamento.decisao : undefined), concluida: concluida || sit.concluida });
  }, [entrada, analise, checklist, escalonamento.decisao, concluida, vinculada]);
  const abrirVinculada = () => {
    if (!vinculada) return;
    try { window.sessionStorage.setItem(ABRIR, vinculada.id); } catch { /* sem sessionStorage */ }
    setAba("investigacoes"); window.scrollTo(0, 0);
  };

  // Painel de contexto redimensionável (largura salva neste computador).
  const [largura, setLargura] = useSetting("analise.larguraContexto", LARGURA_PADRAO);
  const arrastarDivisor = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const x0 = e.clientX, l0 = largura;
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    document.body.classList.add("arrastando");
    const mover = (ev: PointerEvent) => setLargura(limitarLargura(l0 + ev.clientX - x0));
    const soltar = () => { el.removeEventListener("pointermove", mover); el.removeEventListener("pointerup", soltar); el.removeEventListener("pointercancel", soltar); document.body.classList.remove("arrastando"); };
    el.addEventListener("pointermove", mover); el.addEventListener("pointerup", soltar); el.addEventListener("pointercancel", soltar);
  };

  // O contexto e o divisor ficam fixos logo abaixo do cabeçalho do chamado, que muda de altura.
  const wsRef = useRef<HTMLDivElement>(null);
  const wsHeadRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const cab = wsHeadRef.current, ws = wsRef.current;
    if (!cab || !ws || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => ws.style.setProperty("--ws-head-h", `${cab.offsetHeight}px`));
    ro.observe(cab);
    return () => ro.disconnect();
  }, []);

  // Atalhos do workspace: Alt+1..6 troca de etapa; Ctrl+Enter analisa.
  useEffect(() => {
    if (aba !== "analisar") return;
    const on = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && /^Digit[1-6]$/.test(e.code)) {
        e.preventDefault();
        setSub(ETAPAS[Number(e.code.slice(5)) - 1]);
      } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && texto.trim()) {
        e.preventDefault();
        analisar();
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  });

  // A sessão é salva sozinha (só neste computador) assim que o chamado tem número ou texto.
  useEffect(() => {
    if (!texto.trim() && !numero.trim()) return;
    const t = window.setTimeout(() => {
      salvarSessao({ id: sessaoId, entrada, checklist, edicoes, criadaEm, atualizadaEm: new Date().toISOString(), tipo: analise.tipo.nome,
        progresso: { resolvidos: progresso.resolvidos, total: progresso.total }, decisao: escalonamento.decisao, concluida, caso });
      try { window.sessionStorage.setItem(SESSAO_ATIVA, sessaoId); } catch { /* sem sessionStorage */ }
    }, 600);
    return () => window.clearTimeout(t);
  }, [entrada, checklist, edicoes, concluida]); // eslint-disable-line react-hooks/exhaustive-deps

  // Validação para N2: preenchida com a análise. Evidências (prints inclusive) já anexadas ao mesmo chamado ficam.
  const levarN2 = () => {
    setN2((r) => {
      const mesmo = !!camposN2.chamado && (r as { chamado?: string }).chamado === camposN2.chamado;
      const anteriores = mesmo && Array.isArray(r.evidencias) ? (r.evidencias as { valor: string }[]) : [];
      const novas = camposN2.evidencias.filter((e) => !anteriores.some((x) => x.valor === e.valor)).map((e) => ({ id: uid(), ...e }));
      return { ...camposN2, evidencias: [...anteriores, ...novas], origemAnalise: camposN2.chamado ? `Análise do chamado ${camposN2.chamado}` : "Análise de Chamados" };
    });
    toast("Validação para N2 preenchida com a análise. Revise antes de copiar.");
    go("n2");
  };

  const registrarNaBase = () => {
    const linhas = [
      `Sintomas:\n${texto.trim()}`,
      jira.issues?.length ? `Bugs/issues relacionados (verificar antes de confirmar):\n${jira.issues.slice(0, 5).map((i) => `- ${i.key} ${i.titulo} [${i.status}] ${i.url}`).join("\n")}` : "",
      "Causa identificada:\n(preencher após a confirmação)", "Solução:\n(preencher após a confirmação)",
      numero.trim() || caso ? `Chamado de origem: ${numero.trim() || caso?.id} ${entrada.url ?? ""}` : "",
    ].filter(Boolean);
    kb.upsert({ id: uid(), title: assunto.trim() || termos || "Análise de chamado", body: linhas.join("\n\n"), category: "Análises", source: "analise",
      sourceName: "Análises do N1", status: "revisao", updatedAt: new Date().toISOString() });
    toast("Rascunho criado na Base de Conhecimento (aguardando revisão)");
  };

  const DECISAO_TOM: Record<string, string> = { escalar: "accent", nao_escalar: "green", aguardar: "amber", concluir_checklist: "amber" };
  const tomPrioridade = /cr[ií]tic|urgent|alta|high/i.test(prioridade) ? "red" : /m[ée]dia|normal/i.test(prioridade) ? "amber" : "neutral";
  // As cinco etapas da análise. "feita" acende o número da etapa quando ela já tem o que precisa.
  const criticos = analise.ausentes.filter((x) => x.critico).length;
  const nRefs = refs.casos.length + refs.jira.length + refs.artigos.length;
  const abas = [
    { id: "identificacao" as const, nome: "Identificação", icon: LuIdCard, cont: criticos ? String(criticos) : "", dica: "Dados essenciais faltando", feita: analise.suficiente && !criticos },
    { id: "diagnostico" as const, nome: "Diagnóstico", icon: LuScanSearch, cont: analise.suficiente ? `${analise.fatos.length}·${analise.hipoteses.length}` : "", dica: "Fatos · hipóteses", feita: analise.suficiente },
    { id: "investigacao" as const, nome: "Investigação", icon: LuLibrary, cont: busca ? String(nRefs) : "–", dica: "Casos parecidos, Jira e Base de Conhecimento encontrados", feita: !!busca },
    { id: "acoes" as const, nome: "Próximas ações", icon: LuClipboardCheck, cont: `${progresso.resolvidos}/${progresso.total}`, dica: "Itens do checklist resolvidos", feita: progresso.total > 0 && progresso.resolvidos === progresso.total },
    { id: "encaminhamento" as const, nome: "Encaminhamento", icon: LuFileCheck, cont: "", dica: "", feita: concluida },
    { id: "motor" as const, nome: "Investigação automática", icon: LuLightbulb, cont: "", dica: "", feita: false },
  ];

  return (
    <>
      {aba === "investigacoes" && (
        <>
          <div className="ws-faixa">
            <div className="seg ws-seg" role="tablist" aria-label="Área">
              <button role="tab" aria-selected={false} onClick={() => setAba("analisar")}><LuScanSearch /> Análise</button>
              <button role="tab" aria-selected className="on"><LuFolderSearch /> Investigações</button>
            </div>
            <span className="ws-eyebrow">Evidências com a origem de cada uma, status da Plugg.to e relatório técnico para o N2</span>
          </div>
          <Investigacoes embutido />
        </>
      )}
      <div className="ws" ref={wsRef} style={{ display: aba === "analisar" ? undefined : "none" }}>
        <header className="ws-head" ref={wsHeadRef}>
          <div className="ws-faixa">
            <div className="seg ws-seg" role="tablist" aria-label="Área">
              <button role="tab" aria-selected className="on"><LuScanSearch /> Análise</button>
              <button role="tab" aria-selected={false} onClick={() => setAba("investigacoes")}><LuFolderSearch /> Investigações</button>
            </div>
            <div className="ws-id">
              <span className="ws-num mono">{numero.trim() ? `#${numero.trim()}` : "sem nº"}</span>
              <h1 className="ws-assunto" title={assunto}>{assunto.trim() || (descricao.trim() ? descricao.trim().split("\n")[0].slice(0, 140) : <span className="muted">Novo chamado: preencha o contexto ao lado</span>)}</h1>
            </div>
            <span className={`ws-origem ${origem}`}>{origem === "extensao" ? "Recebido da extensão" : origem === "consulta" ? "Consultado no Salesforce" : "Entrada manual"}
              {avancado && caso?.capturadoEm && <small className="mono" title="Hora em que a extensão leu o chamado"> · {new Date(caso.capturadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</small>}</span>
            {entrada.url && <a className="btn ghost sm" href={entrada.url} target="_blank" rel="noreferrer" title="Abrir o chamado no Salesforce"><LuExternalLink /> Salesforce</a>}
            <button className="btn ghost sm" onClick={novaAnalise} title="Começa uma análise em branco (a atual fica salva). Atalho: Alt+N"><LuPlus /> Nova</button>
            <div className="ws-acoes">
              {texto.trim() && <button className="btn sm" disabled={abrindoInv} onClick={() => void abrirInvestigacao()}
                title="Cria uma investigação com o chamado e as pistas encontradas (caso parecido, Jira, artigo), cada uma com a origem.">
                {abrindoInv ? <LuLoader className="spin" /> : <LuFolderSearch />} {vinculada ? "Atualizar investigação" : "Abrir investigação"}</button>}
              <button className="btn sm" disabled={!texto.trim()} onClick={levarN2} title="Preenche a Validação para N2 com a análise"><LuSend /> Preparar para N2</button>
              <button className="btn primary sm" disabled={!texto.trim()} onClick={analisar} title={texto.trim() ? "Busca referências e atualiza o diagnóstico (Ctrl+Enter)" : "Preencha assunto ou descrição para analisar"}>
                <LuScanSearch /> Analisar</button>
            </div>
          </div>
          <div className="ws-barra">
            <nav className="tabs ws-tabs" role="tablist" aria-label="Etapas da análise">
              {abas.map((t, i) => (
                <button key={t.id} role="tab" id={`tab-${t.id}`} aria-selected={sub === t.id} aria-controls="ws-painel" className={sub === t.id ? "on" : ""} onClick={() => setSub(t.id)} title={`${t.nome} (Alt+${i + 1})`}>
                  <span className={`ws-tab-n mono ${t.feita ? "feita" : ""}`} aria-label={t.feita ? "etapa com dados" : undefined}>{i + 1}</span>{t.nome}{t.cont && <span className="cont" title={t.dica}>{t.cont}</span>}
                </button>
              ))}
            </nav>
          </div>
        </header>
        <div className="ws-corpo" style={{ ["--ctx-w" as string]: `${largura}px` }}>
        <aside className="ws-contexto" aria-label="Contexto do chamado">
          <div className="stack ws-ctx" style={{ gap: 14 }}>
            <div className="ws-ctx-tit"><span>Contexto</span>{caso && <small className="mono">{Object.keys(caso.campos).length} campos · {caso.comentarios.length} comentários lidos</small>}</div>
            {ext === false && (
              <Notice tone="amber">Extensão não detectada: receber o chamado e consultar pelo número ficam indisponíveis. Preencha os dados abaixo (a análise funciona igual). Para instalar: Configurações → Extensão.</Notice>
            )}
            {ext && !caso && !texto.trim() && <Notice>Três formas de começar: no Salesforce, clique no ícone N1 e escolha <strong>Analisar no N1 Toolbox</strong>; ou informe o número e clique em <strong>Consultar</strong>; ou preencha os campos abaixo.</Notice>}
            {caso && (
              <div className="small" style={{ display: "grid", gap: 4 }}>
                {caso.unidadeNegocio && <div><span className="muted">Unidade de Negócio:</span> <span className={`badge ${/plugg/i.test(caso.unidadeNegocio) ? "green" : "amber"}`}>{caso.unidadeNegocio}</span></div>}
                <div className="muted">{Object.keys(caso.campos).length} campos e {caso.comentarios.length} comentários lidos da tela · {caso.capturadoEm ? new Date(caso.capturadoEm).toLocaleTimeString("pt-BR") : ""}</div>
              </div>
            )}
            <div className="grid-2" style={{ gap: 10 }}>
              <div style={{ gridColumn: "1 / -1" }}>
                <label className="label" htmlFor="an-num">Número do caso</label>
                <div className="input-wrap">
                  <input id="an-num" className="input mono" value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="Ex.: 00123456" />
                  <button className="btn" disabled={!ext || !numero.trim() || consulta.carregando} onClick={() => consultarNumero()}
                    title={ext ? "Lê assunto, status e histórico do caso no Salesforce com a sua sessão (só leitura)" : "Requer a extensão conectada"}>
                    {consulta.carregando ? <LuLoader className="spin" /> : <LuSearch />} Consultar</button>
                </div>
                {consulta.carregando && <p className="muted small" style={{ marginTop: 4 }}>Lendo o caso no Salesforce pela extensão (pode abrir uma janela minimizada)…</p>}
                {consulta.erro && <p className="small bad" style={{ marginTop: 4 }}>Consulta indisponível: {consulta.erro}</p>}
                {consulta.aviso && <p className="muted small" style={{ marginTop: 4 }}>{consulta.aviso}</p>}
              </div>
              <div><label className="label" htmlFor="an-st">Status</label>
                <input id="an-st" className="input" list="an-st-l" value={statusCaso} onChange={(e) => setStatusCaso(e.target.value)} placeholder="Ex.: Em atendimento" />
                <datalist id="an-st-l"><option>Novo</option><option>Em atendimento</option><option>Aguardando cliente</option><option>Escalado N2</option><option>Fechado</option></datalist></div>
              <div><label className="label" htmlFor="an-pr">Prioridade</label>
                <input id="an-pr" className="input" list="an-pr-l" value={prioridade} onChange={(e) => setPrioridade(e.target.value)} placeholder="Como está no chamado" />
                <datalist id="an-pr-l"><option>Baixa</option><option>Média</option><option>Alta</option><option>Crítica</option></datalist></div>
              <div><label className="label" htmlFor="an-ct">Cliente / conta</label><input id="an-ct" className="input" value={conta} onChange={(e) => setConta(e.target.value)} /></div>
              <div><label className="label" htmlFor="an-sl">ID do seller</label><input id="an-sl" className="input mono" value={seller} onChange={(e) => setSeller(e.target.value)} placeholder="ID Plugg" /></div>
            </div>
            <div>
              <label className="label" htmlFor="an-assunto">Assunto</label>
              <input id="an-assunto" className="input" value={assunto} onChange={(e) => setAssunto(e.target.value)} placeholder="Assunto do chamado" />
              <label className="label" htmlFor="an-txt" style={{ marginTop: 10 }}>Descrição</label>
              <textarea id="an-txt" className="textarea" style={{ minHeight: 130 }} value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Cole aqui a descrição do chamado…" />
            </div>
            <details open={historico.length > 0 && historico.length <= 3}>
              <summary className="label" style={{ cursor: "pointer", marginBottom: 6 }}>Histórico e comentários ({historico.length})</summary>
              <textarea className="textarea" style={{ minHeight: 90, fontSize: 12.5 }} value={historicoTxt} onChange={(e) => setHistoricoTxt(e.target.value)}
                placeholder={"Cole os comentários e e-mails do chamado. Separe cada um com uma linha contendo ---"} />
            </details>
            <div>
              <div className="row" style={{ marginBottom: 6 }}><span className="label" style={{ margin: 0 }}>Evidências ({evidencias.length})</span><div className="spacer" />
                <button className="btn ghost sm" onClick={() => setEvidencias((l) => [...l, { id: uid(), tipo: "link", descricao: "", link: "" }])}><LuPlus /> Adicionar</button></div>
              {evidencias.length === 0 && <p className="muted small">Prints, links do Kibana, retornos de API. Prints com imagem: anexe na Validação para N2.</p>}
              <div className="stack" style={{ gap: 6 }}>
                {evidencias.map((ev) => (
                  <div key={ev.id} className="evid-linha">
                    <select className="select" value={ev.tipo} onChange={(e) => setEvidencias((l) => l.map((x) => x.id === ev.id ? { ...x, tipo: e.target.value as EvidenciaChamado["tipo"] } : x))}>
                      <option value="print">Print</option><option value="log">Log / Kibana</option><option value="api">Retorno de API</option><option value="link">Link</option><option value="outro">Outra</option>
                    </select>
                    <input className="input" value={ev.descricao} placeholder="O que mostra" onChange={(e) => setEvidencias((l) => l.map((x) => x.id === ev.id ? { ...x, descricao: e.target.value } : x))} />
                    <input className="input" value={ev.link} placeholder="https://… (opcional)" onChange={(e) => setEvidencias((l) => l.map((x) => x.id === ev.id ? { ...x, link: e.target.value } : x))} />
                    <button className="btn ghost sm" title="Remover" onClick={() => setEvidencias((l) => l.filter((x) => x.id !== ev.id))}><LuTrash2 /></button>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <label className="label" htmlFor="an-q">Termos de busca</label>
              <div className="input-wrap">
                <input id="an-q" className="input" value={termos} onChange={(e) => setTermos(e.target.value)} onKeyDown={(e) => e.key === "Enter" && pesquisar()} placeholder="Gerados do chamado" />
                <button className="btn" disabled={!texto.trim() && !termos.trim()} onClick={pesquisar} title="Refaz só a busca de referências"><LuRefreshCw /></button>
              </div>
            </div>
            <div className="ws-ctx-pe">
              <button className="btn ghost sm" disabled={!busca} onClick={registrarNaBase} title={busca ? "Cria um rascunho na Base de Conhecimento (aguardando revisão)" : "Disponível depois de Analisar"}><LuBookOpen /> Registrar na base</button>
              <p className="muted small"><LuShieldCheck /> Tudo fica neste computador. Nenhum dado do chamado é enviado a serviço externo.</p>
            </div>
          </div>
        </aside>
        <div className="ws-divisor" role="separator" aria-orientation="vertical" aria-label="Redimensionar o painel de contexto" tabIndex={0}
          aria-valuenow={largura} aria-valuemin={LARGURA_MIN} aria-valuemax={LARGURA_MAX} title="Arraste para redimensionar (setas do teclado também)"
          onPointerDown={arrastarDivisor} onKeyDown={(e) => {
            if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); setLargura((l) => limitarLargura(l + (e.key === "ArrowRight" ? 24 : -24))); }
            if (e.key === "Home") setLargura(LARGURA_MIN); if (e.key === "End") setLargura(LARGURA_MAX);
          }} onDoubleClick={() => setLargura(LARGURA_PADRAO)} />

        <section className="ws-painel" id="ws-painel" role="tabpanel" aria-labelledby={`tab-${sub}`}>
          {sub === "identificacao" && <Identificacao a={analise} vazio={<SemTexto a={analise} />}
            d={{ numero, assunto, status: statusCaso, prioridade, conta, seller, unidadeNegocio: caso?.unidadeNegocio, origem,
              lidoEm: caso?.capturadoEm ? `${Object.keys(caso.campos).length} campos e ${caso.comentarios.length} comentários às ${new Date(caso.capturadoEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : undefined }} />}
          {sub === "diagnostico" && <><RecorrenciaRelacionada numero={entrada.numero} assunto={entrada.assunto} descricao={entrada.descricao} go={go} /><Diagnostico a={analise} onAcoes={() => setSub("acoes")} /></>}
          {sub === "acoes" && <ProximasAcoes a={analise} proximaAcao={trilha.proximaAcao}><ChecklistTecnico itens={checklist}
            onChange={(id, p) => setChecklist((l) => l.map((i) => (i.id === id ? { ...i, ...p } : i)))}
            onReiniciar={() => setChecklist(checklistPadrao(analise.tipo.id))} /></ProximasAcoes>}
          {sub === "encaminhamento" && (analise.suficiente
            ? <Resultado secoes={secoes} editadas={new Set(Object.keys(edicoes) as SecaoId[])} esc={escalonamento} n2={camposN2} concluida={concluida}
                onEditar={(id, t) => setEdicoes((e) => ({ ...e, [id]: t }))} onRestaurar={(id) => setEdicoes((e) => { const n = { ...e }; delete n[id]; return n; })}
                onN2={levarN2} onConcluir={setConcluida} />
            : <div className="bloco"><div className="vazio"><LuFileCheck /><strong>Resultado indisponível</strong>Preencha o chamado (assunto e descrição) para gerar o resultado.</div></div>)}
          <div style={{ display: sub === "motor" ? undefined : "none" }}><MotorInvestigacao numeroInicial={numero.trim()} sfBase={sfBase} /></div>
          <div className="stack" style={{ display: sub === "investigacao" ? undefined : "none" }}>
          <div className="bloco">
            <div className="bloco-head"><LuFolderSearch /> Evidências e histórico da investigação <span className="badge">{evidencias.length}</span><div className="spacer" />
              {vinculada
                ? <button className="btn ghost sm" onClick={abrirVinculada}>Abrir investigação ({SITUACOES[vinculada.situacao]})</button>
                : texto.trim() && <button className="btn ghost sm" disabled={abrindoInv} onClick={() => void abrirInvestigacao()}>Abrir investigação</button>}</div>
            <div className="bloco-body">
              {evidencias.length === 0
                ? <p className="muted small">Nenhuma evidência registrada. Adicione prints, logs do Kibana ou retornos de API no painel de contexto (à esquerda); elas entram no diagnóstico e no encaminhamento.</p>
                : <ul>{evidencias.map((ev) => <li key={ev.id}>{ev.descricao || <span className="muted">sem descrição</span>}{ev.link && <> · <a href={ev.link} target="_blank" rel="noreferrer">link</a></>}<span className="origem">{ev.tipo}</span></li>)}</ul>}
              {vinculada && <p className="muted small" style={{ marginTop: 6 }}>Investigação vinculada: {vinculada.evidencias.length} {vinculada.evidencias.length === 1 ? "evidência" : "evidências"} com origem, relatório técnico na aba Investigações.</p>}
            </div>
          </div>
          <details className="card stack ws-fontes" style={{ gap: 8 }} open={avancado}>
            <summary><h2>Fontes consultadas</h2><span className="muted small">{avancado ? "Base, Jira, Salesforce e diagnóstico técnico" : "Onde a análise procurou e diagnóstico para suporte"}</span></summary>
            <Fonte ok label="Base de Conhecimento e Central de Ajuda" detalhe="Pesquisa local." />
            <Fonte ok={jiraOk && !jira.erro} label="Jira (jira.linx.com.br · PLUGG)" detalhe={jira.erro ? jira.erro : tokenJira ? "Direto pelo app, com o seu token pessoal." : ext ? "Pela sua sessão no navegador, via extensão." : "Requer a extensão ou o token do Jira (Configurações)."} />
            <Fonte ok={!!ext && !sf.erro} label="Salesforce · casos PLUGG.TO" detalhe={ext ? (sf.erro ? sf.erro : "Automático, pela sua sessão no navegador (janela minimizada).") : "Requer a extensão."} />
            <Fonte ok={false} label="Sugestão de solução por IA" detalhe="Desativada até autorização da empresa." />
            <div className="row"><button className="btn ghost sm" onClick={copiarDiagnostico}><LuClipboardList /> Gerar diagnóstico</button>
              <span className="muted small">Se Salesforce ou Jira falharem, gere e mande na conversa.</span></div>
            {diag !== null && (
              <div className="stack" style={{ gap: 6 }}>
                <textarea id="diag-txt" className="textarea mono" readOnly style={{ minHeight: 160, fontSize: 11.5 }} value={diag} onFocus={(e) => e.currentTarget.select()} />
                <div className="row">
                  <button className="btn primary sm" disabled={diag.startsWith("Coletando")} onClick={() => copiarTexto(diag)}><LuCopy /> Copiar</button>
                  <button className="btn ghost sm" onClick={() => setDiag(null)}>Fechar</button>
                  <span className="muted small">Se o Copiar não funcionar: clique no texto, Ctrl+A e Ctrl+C.</span>
                </div>
              </div>
            )}
          </details>
        <div className="stack">
          {!busca ? (
            <div className="card"><p className="muted">Os resultados aparecem aqui, com origem, link e relevância. Nada é enviado ao cliente automaticamente.</p></div>
          ) : (
            <>
              {sugestao && (
                <div className="card stack" style={{ gap: 8, borderColor: "var(--accent)" }}>
                  <div className="row"><h2><LuLightbulb /> Sugestão</h2><span className="badge amber">Confirmar antes de usar</span></div>
                  <p className="muted small">Montada a partir dos casos e bugs parecidos, sem IA. Confira se é o mesmo problema antes de responder o cliente.</p>
                  {sugestao.vinc && (
                    <div className="small stack" style={{ gap: 4 }}>
                      <strong>Issue vinculada no chamado: <a href={sugestao.vinc.url} target="_blank" rel="noreferrer" style={{ color: "var(--accent)" }}>{sugestao.vinc.key}</a> {sugestao.vinc.titulo}</strong>
                      <div className="row"><span className={`badge ${corStatus(sugestao.vinc.status)}`}>{sugestao.vinc.status}</span>
                        {sugestao.vinc.versoes.length > 0 && <span className="badge green">Corrigido em {sugestao.vinc.versoes.join(", ")}</span>}
                        {sugestao.vinc.resolucao && <span className="muted">{sugestao.vinc.resolucao}</span>}</div>
                      {sugestao.vinc.comentarios.length > 0 && <div className="output" style={{ whiteSpace: "pre-wrap", wordBreak: "normal" }}><span className="muted">Último comentário · {sugestao.vinc.comentarios.at(-1)!.autor}</span>{"\n"}{sugestao.vinc.comentarios.at(-1)!.texto.slice(0, 1200)}</div>}
                    </div>
                  )}
                  {sugestao.melhor && (
                    <div className="small stack" style={{ gap: 4 }}>
                      <strong>Solução registrada no caso parecido {sugestao.melhor.numero || ""} {sugestao.melhor.status && `(${sugestao.melhor.status})`}</strong>
                      <span className="muted">{sugestao.melhor.assunto}</span>
                      {lida.carregando && lida.chave === chaveRef && <p className="muted"><LuLoader className="spin" /> Abrindo o caso no Salesforce (janela minimizada) para ler a solução registrada…</p>}
                      {lida.erro && lida.chave === chaveRef && <Notice tone="amber">Não consegui ler o caso: {lida.erro}</Notice>}
                      {lida.aviso && lida.chave === chaveRef && <Notice tone="amber">{lida.aviso}</Notice>}
                      {lida.autor && lida.chave === chaveRef && <span className="muted">Resposta de {lida.autor}{lida.responsavel ? ` · responsável: ${lida.responsavel}` : ""}</span>}
                      {solucaoRef && <textarea id="solucao-txt" key={solucaoRef} className="input" defaultValue={solucaoRef} style={{ minHeight: 180, maxHeight: 480, resize: "vertical", whiteSpace: "pre-wrap", fontFamily: "inherit" }} />}
                      {!solucaoRef && !lida.carregando && !ext && <p className="muted">A solução não está no relatório. Conecte a extensão para o app ler o caso, ou abra o caso.</p>}
                      <div className="row">
                        {solucaoRef && <button className="btn primary sm" onClick={() => copiarSolucao(solucaoRef)}><LuCopy /> Copiar solução</button>}
                        {solucaoRef && ext && caso?.id && <button className="btn sm" disabled={inserindo} onClick={() => inserirNoEmail((document.getElementById("solucao-txt") as HTMLTextAreaElement | null)?.value ?? solucaoRef)}
                          title="Preenche o corpo do e-mail (Feed → Email) do chamado aberto no Salesforce. Não envia.">{inserindo ? <LuLoader className="spin" /> : <LuSend />} Inserir no e-mail do Salesforce</button>}
                        {ext && !lida.carregando && lida.chave === chaveRef && <button className="btn ghost sm" onClick={() => setTentativa((n) => n + 1)}><LuRefreshCw /> Ler o caso de novo</button>}
                        <a className="btn ghost sm" href={sugestao.melhor.url} target="_blank" rel="noreferrer"><LuExternalLink /> Abrir caso</a>
                      </div>
                      {lida.chave === chaveRef && (lida.historico?.length ?? 0) > 0 && (
                        <details><summary className="muted" style={{ cursor: "pointer" }}>Comentários e e-mails do caso ({lida.historico!.length})</summary>
                          {lida.historico!.map((t, k) => <div key={k} className="output" style={{ marginTop: 6, wordBreak: "normal", whiteSpace: "pre-wrap" }}>{t}</div>)}
                        </details>)}
                    </div>
                  )}
                  {sugestao.bug && (
                    <div className="small"><strong>Bug relacionado no Jira:</strong> <a href={sugestao.bug.url} target="_blank" rel="noreferrer" style={{ color: "var(--accent)" }}>{sugestao.bug.key}</a> {sugestao.bug.titulo} [{sugestao.bug.status}]
                      {sugestao.bug.versoes.length > 0 && ` · corrigido em ${sugestao.bug.versoes.join(", ")}`}</div>
                  )}
                  {sugestao.artigo && (
                    <div className="small"><strong>Documentação:</strong> {sugestao.artigo.article.url
                      ? <a href={sugestao.artigo.article.url} target="_blank" rel="noreferrer" style={{ color: "var(--accent)" }}>{sugestao.artigo.article.title}</a>
                      : sugestao.artigo.article.title}</div>
                  )}
                </div>
              )}

              {resposta && (
                <div className="card stack" style={{ gap: 8 }}>
                  <div className="row"><h2><LuMessageSquareText /> Sugestão de resposta ao seller</h2><span className="badge amber">Revisar antes de enviar</span></div>
                  <p className="muted small">Montada por regras a partir da análise acima, sem IA. Não afirma correção sem confirmação do Jira e não promete prazo.</p>
                  {(resposta.identificadores.skus.length > 0 || resposta.identificadores.pedidos.length > 0) && (
                    <div className="small"><strong>Encontrado no chamado:</strong>{" "}
                      {[resposta.identificadores.skus.length ? `SKUs ${listaCurta(resposta.identificadores.skus, 6)}` : "",
                        resposta.identificadores.pedidos.length ? `pedidos ${listaCurta(resposta.identificadores.pedidos, 6)}` : ""].filter(Boolean).join("; ")}.</div>
                  )}
                  {resposta.pendencias.length > 0 && (
                    <div className="small"><strong>Informações pendentes no chamado:</strong> {resposta.pendencias.join("; ")}. A resposta já pede isso ao seller.</div>
                  )}
                  <textarea id="resposta-txt" key={`${geracao}|${resposta.texto}`} className="input" defaultValue={resposta.texto}
                    style={{ minHeight: 280, maxHeight: 560, resize: "vertical", whiteSpace: "pre-wrap", fontFamily: "inherit" }} />
                  <div className="small"><span className="muted">Fontes:</span> {resposta.fontes.join(" · ")}</div>
                  <div className="row">
                    <button className="btn primary sm" onClick={copiarResposta}><LuCopy /> Copiar</button>
                    {ext && caso?.id && <button className="btn sm" disabled={inserindo} onClick={() => inserirNoEmail(textoResposta())}
                      title="Preenche o corpo do e-mail (Feed → Email) do chamado aberto no Salesforce. Não envia.">{inserindo ? <LuLoader className="spin" /> : <LuSend />} Inserir no e-mail do Salesforce</button>}
                    <button className="btn ghost sm" onClick={() => { guardarVersao(); setTom((t) => (t === "formal" ? "proximo" : "formal")); }}>
                      Tom: {tom === "formal" ? "formal" : "próximo"} → {tom === "formal" ? "próximo" : "formal"}</button>
                    <button className="btn ghost sm" onClick={() => { guardarVersao(); setGeracao((n) => n + 1); }}><LuRefreshCw /> Gerar novamente</button>
                  </div>
                  {versoes.length > 0 && (
                    <details><summary className="muted small" style={{ cursor: "pointer" }}>Versões editadas anteriores ({versoes.length})</summary>
                      {versoes.map((v, k) => <div key={k} className="output" style={{ marginTop: 6, wordBreak: "normal", whiteSpace: "pre-wrap" }}>{v}</div>)}
                    </details>)}
                </div>
              )}

              <div className="card stack" style={{ gap: 8 }}>
                <div className="row"><h2>Salesforce · casos PLUGG.TO parecidos</h2>{(sf.r || temBase) && <span className="badge">{casosSf.length}</span>}<div className="spacer" />
                  {ext && <button className="btn ghost sm" disabled={sf.carregando} onClick={() => buscarSf(busca)} title="Abre a busca do Salesforce numa janela minimizada">
                    <LuRefreshCw /> {temBase ? "Buscar também no Salesforce" : "Buscar de novo"}</button>}
                </div>
                <p className="muted small">{temBase
                  ? `Base de casos: ${baseCasos!.casos.length} casos PLUGG.TO do relatório${baseCasos!.atualizadoEm ? `, atualizada em ${new Date(baseCasos!.atualizadoEm).toLocaleString("pt-BR")}` : ""}${atualizandoBase ? " (atualizando…)" : ""}.`
                  : "Dica: configure a Base de casos (Configurações) para comparar na hora, sem abrir a busca do Salesforce."}</p>
                {semId && <Notice tone="amber">O relatório não tem a coluna <strong>ID do caso</strong>, então o link não abre o caso direto. Inclua <strong>ID do caso</strong> e <strong>Número do caso</strong> no relatório e clique em Atualizar base. Até lá, use "Localizar caso no Salesforce".</Notice>}
                {!ext && <p className="muted small">Instale a extensão para buscar casos parecidos com a sua sessão do Salesforce.</p>}
                {sf.carregando && <p className="muted small"><LuLoader className="spin" /> Buscando no Salesforce… uma janela minimizada do navegador abre e fecha sozinha (até cerca de 1 minuto e meio).</p>}
                {sf.erro && <Notice tone="amber">{sf.erro}</Notice>}
                {temBase && !sf.r && casosSf.length === 0 && <p className="muted small">Nenhum caso parecido na base. Ajuste os termos ou busque também no Salesforce.</p>}
                {sf.r && casosSf.length === 0 && (
                  <p className="muted small">Nenhum caso PLUGG.TO parecido{sf.r.lidos ? ` (${sf.r.lidos} lidos, ${sf.r.outrasUnidades} de outras unidades ignorados)` : sf.r.encontrados === 0 ? " — a busca do Salesforce não retornou casos" : ""}. Ajuste os termos e pesquise de novo.</p>
                )}
                {casosSf.map(({ c }) => (
                  <details key={c.id} style={{ borderBottom: "1px solid var(--border)", paddingBottom: 8 }}>
                    <summary className="list-item" style={{ padding: 8, cursor: "pointer" }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <h4><span className="mono" style={{ color: "var(--accent)" }}>{c.numero || c.id}</span> {c.assunto}</h4>
                        <div className="row small" style={{ marginTop: 4 }}>{c.status && <span className={`badge ${corStatus(c.status)}`}>{c.status}</span>}
                          {c.responsavel && <span className="muted">Responsável: {c.responsavel}</span>}</div>
                      </div>
                    </summary>
                    <div className="stack small" style={{ gap: 8, padding: "4px 8px 0" }}>
                      {c.url.includes("/r/Case/") || links[c.id]?.url
                        ? <a href={links[c.id]?.url ?? c.url} target="_blank" rel="noreferrer" style={{ color: "var(--accent)" }}>Abrir no Salesforce ↗</a>
                        : ext
                          ? <div className="row"><button className="btn ghost sm" disabled={links[c.id]?.carregando} onClick={() => localizar(c)}>
                              {links[c.id]?.carregando ? <><LuLoader className="spin" /> Localizando o caso…</> : "Localizar caso no Salesforce"}</button>
                              {links[c.id]?.erro && <span className="muted">{links[c.id]!.erro} <a href={c.url} target="_blank" rel="noreferrer" style={{ color: "var(--accent)" }}>Abrir a busca</a></span>}</div>
                          : <a href={c.url} target="_blank" rel="noreferrer" style={{ color: "var(--accent)" }}>Pesquisar no Salesforce ↗</a>}
                      {c.descricao && <div style={{ whiteSpace: "pre-wrap" }}><strong>Descrição</strong>{"\n"}{c.descricao.slice(0, 1000)}</div>}
                      {c.solucao.length > 0 && <div style={{ whiteSpace: "pre-wrap" }}><strong>Solução</strong>{"\n"}{c.solucao.join("\n")}</div>}
                      {c.comentarios.length > 0 && <div><strong>Comentários</strong>
                        {c.comentarios.map((t, k) => <div key={k} className="output" style={{ marginTop: 6, wordBreak: "normal", whiteSpace: "pre-wrap" }}>{t.slice(0, 1000)}</div>)}
                      </div>}
                    </div>
                  </details>
                ))}
              </div>

              <div className="card stack" style={{ gap: 8 }}>
                <div className="row"><h2>Jira</h2>{jira.issues && <span className="badge">{jira.issues.length}</span>}<div className="spacer" />
                  {jira.urlBusca && <a className="btn ghost sm" href={jira.urlBusca} target="_blank" rel="noreferrer"><LuExternalLink /> Ver no Jira</a>}
                </div>
                {!jiraOk && <p className="muted small">Instale a extensão para pesquisar no Jira com a sua sessão.</p>}
                {vinculadas.carregando && <p className="muted small"><LuLoader className="spin" /> Abrindo a issue vinculada no chamado…</p>}
                {vinculadas.erro && <Notice tone="amber">Issue vinculada {vinculadas.erro}</Notice>}
                {vinculadas.issues.map((v) => (
                  <a key={v.key} className="list-item" href={v.url} target="_blank" rel="noreferrer" style={{ textDecoration: "none", color: "inherit", padding: 8, borderColor: "var(--accent)" }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <h4><span className="mono" style={{ color: "var(--accent)" }}>{v.key}</span> {v.titulo}</h4>
                      <div className="row small" style={{ marginTop: 4 }}><span className="tag">Vinculada no chamado</span><span className={`badge ${corStatus(v.status)}`}>{v.status}</span>
                        {v.versoes.length > 0 && <span className="badge green">Corrigido em {v.versoes.join(", ")}</span>}</div>
                    </div>
                  </a>
                ))}
                {jira.tema && jira.tema.length > 0 && !jira.carregando && <p className="muted small">Tema do chamado: {jira.tema.join(" · ")}. Só aparecem issues desse tema.</p>}
                {jira.carregando && <p className="muted small"><LuLoader className="spin" /> Pesquisando no Jira…</p>}
                {jira.erro && <Notice tone="amber">{jira.erro}</Notice>}
                {jira.issues?.length === 0 && <p className="muted small">Nenhuma issue encontrada com esses termos.</p>}
                {jira.issues?.map((i) => (
                  <div key={i.key} style={{ borderBottom: "1px solid var(--border)", paddingBottom: 8 }}>
                    <button className="list-item" style={{ padding: 8 }} onClick={() => abrirIssue(i.key)}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <h4><span className="mono" style={{ color: "var(--accent)" }}>{i.key}</span> {i.titulo}</h4>
                        <div className="row small" style={{ marginTop: 4 }}>
                          <span className={`badge ${corStatus(i.status)}`}>{i.status}</span><span className="muted">{i.tipo}{i.prioridade && ` · ${i.prioridade}`}</span>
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
        </section>

        <aside className="ws-resumo" aria-label="Resumo do caso">
          <div className="wr-bloco wr-proxima">
            <small>Próxima ação</small>
            <b>{trilha.proximaAcao}</b>
          </div>
          <dl className="wr-dados">
            <dt>Status</dt><dd><span className="estado neutral">{statusCaso || "não informado"}</span></dd>
            <dt>Prioridade</dt><dd><span className={`estado ${prioridade ? tomPrioridade : "neutral"}`}>{prioridade || "não informada"}</span></dd>
            <dt>Tipo</dt><dd title={analise.tipo.nome}>{texto.trim() ? analise.tipo.nome : <span className="muted">a definir</span>}</dd>
            <dt>{seller.trim() ? "Seller" : "Conta"}</dt><dd className={seller.trim() ? "mono" : ""}>{seller.trim() || conta || <span className="muted">não informado</span>}</dd>
            {avancado && caso && <><dt>Lido da tela</dt><dd className="mono">{Object.keys(caso.campos).length} campos · {caso.comentarios.length} coment.</dd></>}
          </dl>
          <button className="wr-bloco wr-prog" onClick={() => setSub("acoes")} title="Abrir próximas ações e checklist">
            <small>Checklist</small>
            <span className="wr-prog-num mono">{progresso.resolvidos}<i>/{progresso.total}</i></span>
            <span className="regua" aria-hidden="true">{Array.from({ length: Math.max(1, progresso.total) }, (_, k) => <i key={k} className={k < progresso.resolvidos ? "on" : ""} />)}</span>
          </button>
          {analise.suficiente && (
            <button className="wr-bloco wr-decisao" onClick={() => setSub("encaminhamento")} title="Ver a recomendação no Encaminhamento">
              <small>Recomendação</small><span className={`estado ${DECISAO_TOM[escalonamento.decisao] ?? "neutral"}`}>{escalonamento.titulo}</span>
            </button>
          )}
          <div className="wr-bloco wr-trilha">
            <small>Trilha do caso · {trilha.concluidos}/{trilha.passos.length}</small>
            <Trilha trilha={trilha} />
          </div>
          {vinculada && (
            <button className="ws-vinculada" onClick={abrirVinculada} title="Abrir a investigação deste chamado (evidências, relatório para o N2)">
              <LuFolderSearch /> Investigação: {SITUACOES[vinculada.situacao]} · {vinculada.evidencias.length} {vinculada.evidencias.length === 1 ? "evidência" : "evidências"}
            </button>
          )}
        </aside>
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
