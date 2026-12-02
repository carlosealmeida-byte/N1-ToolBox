import { useEffect, useMemo, useRef, useState } from "react";
import { LuBookOpen, LuCircleAlert, LuClipboardList, LuCopy, LuExternalLink, LuFolderSearch, LuLightbulb, LuLoader, LuMessageSquareText, LuRefreshCw, LuSearch, LuSend, LuShieldCheck, LuSparkles } from "react-icons/lu";
import { searchKb, type KbArticle } from "../../../../../packages/core/knowledge";
import { Notice, PageHeader, useCopy, useToast } from "../../components/ui";
import { uid, useCollection, useSetting } from "../../data/storage";
import { HELP_CENTER } from "../../data/help-center";
import { buscarCasosBase, idDoRelatorio } from "../../../../../packages/core/casos-base";
import { solucaoDoFeed } from "../../../../../packages/core/solucao-feed";
import { afinidadeTema, temaDoChamado } from "../../../../../packages/core/tema-chamado";
import { listaCurta, respostaAoSeller, type Tom } from "../../../../../packages/core/resposta-seller";
import { textoPlano } from "../../../../../packages/core/knowledge";
import { analisarComIa, previaEnvioIa, statusIa, type AnaliseIa, type EnvioIa } from "../../data/ia";
import { investigacaoDaAnalise } from "../../../../../packages/core/investigacao-da-analise";
import { listarInvestigacoes, salvarInvestigacao } from "../../data/investigacoes";
import { ABRIR, Investigacoes } from "../investigations/Investigacoes";
import {
  atualizarBaseCasos, buscarCasosSalesforce, idCasoSalesforce, inserirEmailSalesforce, lerCasoSalesforce, buscarJira, carregarBaseCasos, casoCapturado, chavesJiraDoCaso, corStatus, detalheJira, diagnosticoExtensao, EVENTO_CASO, urlBuscaSalesforce, statusExtensao, statusTokenJira, extensaoDisponivel, termosDoChamado,
  type BaseCasos, type BuscaCasos, type CasoParecido, type CasoSalesforce, type JiraIssueDetalhe, type JiraIssueResumo,
} from "../../data/extension";
import type { RouteId } from "../../app/routes";
import { registrarAnalise } from "../../data/historico-analises";

const HELP: KbArticle[] = HELP_CENTER.map((h, i) => ({ id: `help-${i}`, title: h.title, body: h.category, category: h.category, source: "central-ajuda", sourceName: "Central de Ajuda Plugg.to", url: h.url, status: "aprovado", updatedAt: "" }));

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

  // Chamado enviado pela extensão ("Analisar no N1 Toolbox"). O filtro PLUGG.TO vale para os chamados do
  // Salesforce usados como base de comparação, não para o chamado que está sendo analisado.
  useEffect(() => {
    const carregar = async () => {
      setExt(await extensaoDisponivel()); setTokenJira(await statusTokenJira());
      const c = await casoCapturado();
      if (!c) return;
      registrarAnalise(c);
      setCaso(c);
      setAssunto(c.assunto ?? ""); setDescricao(c.descricao ?? "");
      setJira({ carregando: false }); setAberta(null); setSf({ carregando: false });
      const tt = termosDoChamado(`${c.assunto}\n${c.assunto}\n${c.descricao}`);
      setTermos(tt); setBusca(tt); setRodada((n) => n + 1);
    };
    void carregar();
    window.addEventListener(EVENTO_CASO, carregar);
    return () => window.removeEventListener(EVENTO_CASO, carregar);
  }, []);


  const hitsKb = useMemo(() => (busca ? searchKb([...kb.items, ...HELP], busca, 12) : []), [kb.items, busca]);
  const maxScore = hitsKb[0]?.score ?? 1;

  useEffect(() => {
    if (!busca || !jiraOk) return;
    setJira({ carregando: true }); setAberta(null);
    const minha = ++ultimaJira.current; // resposta de uma busca anterior que chegar atrasada é descartada
    buscarJira(busca, texto, caso?.assunto ?? "")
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
    const daBase: CasoParecido[] = temBase && busca ? buscarCasosBase(baseCasos!.casos, busca, caso?.numero).map(({ caso: c }) => ({
      id: c.id || c.numero, numero: c.numero, assunto: c.assunto, status: c.status, descricao: c.descricao, solucao: c.solucao, responsavel: c.responsavel,
      comentarios: [], resultado: "",
      url: c.id ? `${sfBase.replace(/\/$/, "")}/lightning/r/Case/${c.id}/view` : urlBuscaSalesforce(sfBase, c.numero || c.assunto.slice(0, 80)),
    })) : [];
    const vistos = new Set(daBase.map((c) => c.numero));
    const todos = [...daBase, ...(sf.r?.casos ?? []).filter((c) => !vistos.has(c.numero))];
    // Termos em comum + tema: mesmo assunto/canal sobe; caso só de outro canal desce e não vira sugestão.
    return todos.map((c) => { const af = afinidadeTema(tema, c.assunto); return { c, p: pontosCaso(c, termosLista) + af.pontos, outroCanal: af.outroCanal }; })
      .sort((a, b) => b.p - a.p);
  }, [sf.r, termosLista, temBase, baseCasos, busca, caso?.numero, sfBase, tema]);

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
  const textoComComentarios = [texto, ...(caso?.comentarios ?? [])].join("\n\n");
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
    if (atual && atual !== resposta?.texto.trim() && atual !== ia.r?.resposta.trim()) setVersoes((v) => [atual, ...v.filter((x) => x !== atual)].slice(0, 5));
  };
  const copiarResposta = () => {
    const ta = document.getElementById("resposta-txt") as HTMLTextAreaElement | null;
    if (ta) { ta.focus(); ta.select(); }
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { /* segue para a API */ }
    if (!ok) void navigator.clipboard?.writeText(textoResposta()).catch(() => {});
    toast("Resposta copiada. Revise antes de enviar.");
  };

  // IA externa (opcional, desligada por padrão): o Claude refaz a análise interna e a resposta a partir das
  // mesmas fontes. Só envia quando o analista clica; as regras continuam como reserva.
  const [iaLigada, setIaLigada] = useState(false);
  useEffect(() => { void statusIa().then((s) => setIaLigada(!!s?.ligada && !!s.temChave)); }, []);
  const [ia, setIa] = useState<{ chave: string; carregando: boolean; erro?: string; r?: AnaliseIa }>({ chave: "", carregando: false });
  const [previa, setPrevia] = useState<string | null>(null);
  const chaveIa = `${caso?.numero ?? ""}|${assunto}|${descricao.length}`;
  const iaAtual = ia.chave === chaveIa ? ia : null;
  const envioIa = (): EnvioIa => ({
    assunto, descricao, comentarios: caso?.comentarios ?? [], canal: tema.canais[0]?.nome, tema: tema.assuntos[0]?.nome,
    identificadores: resposta?.identificadores,
    casoParecido: sugestao?.melhor ? { numero: sugestao.melhor.numero, assunto: sugestao.melhor.assunto, solucao: solucaoRef } : undefined,
    jira: [...vinculadas.issues.map((i) => ({ key: i.key, titulo: i.titulo, status: i.status, versoes: i.versoes, vinculada: true })),
      ...(sugestao?.bug ? [{ key: sugestao.bug.key, titulo: sugestao.bug.titulo, status: sugestao.bug.status, versoes: sugestao.bug.versoes, vinculada: false }] : [])],
    artigo: sugestao?.artigo ? { titulo: sugestao.artigo.article.title, trecho: textoPlano(sugestao.artigo.article.body).slice(0, 3000) } : undefined,
    rascunho: resposta?.texto,
  });
  const analisarIa = () => {
    guardarVersao();
    setIa({ chave: chaveIa, carregando: true });
    analisarComIa(envioIa())
      .then((r) => setIa({ chave: chaveIa, carregando: false, r }))
      .catch((e) => setIa({ chave: chaveIa, carregando: false, erro: (e as Error).message }));
  };
  const textoSugerido = iaAtual?.r?.resposta || resposta?.texto || "";

  // "Abrir investigação": leva o chamado e as pistas da análise (com a origem de cada uma) para Investigações.
  // Se já existe uma investigação do mesmo chamado, completa essa em vez de criar outra.
  const [abrindoInv, setAbrindoInv] = useState(false);
  const abrirInvestigacao = async () => {
    setAbrindoInv(true);
    try {
      const existente = caso?.numero ? (await listarInvestigacoes()).find((i) => i.chamado === caso.numero) ?? null : null;
      const inv = await salvarInvestigacao(investigacaoDaAnalise({
        numero: caso?.numero ?? "", url: caso?.url ?? "", conta: caso?.conta ?? "", assunto, descricao,
        tema: tema.assuntos[0]?.nome, canal: tema.canais[0]?.nome, vinculadas: vinculadas.issues, bug: sugestao?.bug,
        casoParecido: sugestao?.melhor ? { numero: sugestao.melhor.numero, assunto: sugestao.melhor.assunto, url: sugestao.melhor.url, solucao: solucaoRef, responsavel: lida.responsavel || sugestao.melhor.responsavel } : undefined,
        artigo: sugestao?.artigo ? { titulo: sugestao.artigo.article.title, url: sugestao.artigo.article.url } : undefined,
        resposta: resposta ? textoResposta() : "", pendencias: resposta?.pendencias ?? [],
      }, uid, existente));
      try { window.sessionStorage.setItem(ABRIR, inv.id); } catch { /* sem sessionStorage */ }
      toast(existente ? "Pistas adicionadas à investigação do chamado" : "Investigação criada com as pistas da análise");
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
      <PageHeader title="Análise de Chamados" subtitle={aba === "analisar" ? "Encontre casos e bugs semelhantes a partir do chamado aberto no Salesforce." : "Evidências com a origem de cada uma, status da Plugg.to e relatório técnico para o N2."}
        actions={
          <div className="row">
            <div className="seg" style={{ marginLeft: 0 }}>
              <button className={aba === "analisar" ? "on" : ""} onClick={() => setAba("analisar")}>Analisar chamado</button>
              <button className={aba === "investigacoes" ? "on" : ""} onClick={() => setAba("investigacoes")}><LuFolderSearch style={{ verticalAlign: -2 }} /> Investigações</button>
            </div>
            {aba === "analisar" && texto.trim() && <button className="btn sm" disabled={abrindoInv} onClick={() => void abrirInvestigacao()}
              title="Cria uma investigação com o chamado e as pistas encontradas (caso parecido, Jira, artigo), cada uma com a origem.">
              {abrindoInv ? <LuLoader className="spin" /> : <LuFolderSearch />} Abrir investigação</button>}
          </div>
        } />
      {aba === "investigacoes" && <Investigacoes embutido />}
      <div className="hub-grid" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.25fr)", display: aba === "analisar" ? undefined : "none" }}>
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
                <div><strong style={{ fontSize: 15 }}>{caso.numero ? `Chamado ${caso.numero}` : caso.id}</strong> {caso.status && <span className={`badge ${corStatus(caso.status)}`} style={{ marginLeft: 6 }}>{caso.status}</span>}</div>
                {caso.conta && <div className="muted">{caso.conta}</div>}
                {caso.unidadeNegocio && <div><span className="muted">Unidade de Negócio:</span> <span className={`badge ${/plugg/i.test(caso.unidadeNegocio) ? "green" : "amber"}`}>{caso.unidadeNegocio}</span></div>}
                <div className="muted">{Object.keys(caso.campos).length} campos e {caso.comentarios.length} comentários lidos da tela · {caso.capturadoEm ? new Date(caso.capturadoEm).toLocaleTimeString("pt-BR") : ""}</div>
              </div>
            )}
            <div>
              <label className="label" htmlFor="an-assunto">Assunto</label>
              <input id="an-assunto" className="input" value={assunto} onChange={(e) => setAssunto(e.target.value)} placeholder="Assunto do chamado" />
              <label className="label" htmlFor="an-txt" style={{ marginTop: 10 }}>Descrição</label>
              <textarea id="an-txt" className="textarea" style={{ minHeight: 150 }} value={descricao} onChange={(e) => setDescricao(e.target.value)} placeholder="Cole aqui a descrição do chamado…" />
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
                <button className="btn primary" disabled={!texto.trim() && !termos.trim()} onClick={pesquisar}><LuSearch /> Pesquisar</button>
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
          </div>
        </div>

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
                  <p className="muted small">{iaAtual?.r ? "Escrita pelo Claude a partir das mesmas fontes. Revise antes de usar." : "Montada por regras a partir da análise acima, sem IA."} Não afirma correção sem confirmação do Jira e não promete prazo.</p>
                  {(resposta.identificadores.skus.length > 0 || resposta.identificadores.pedidos.length > 0) && (
                    <div className="small"><strong>Encontrado no chamado:</strong>{" "}
                      {[resposta.identificadores.skus.length ? `SKUs ${listaCurta(resposta.identificadores.skus, 6)}` : "",
                        resposta.identificadores.pedidos.length ? `pedidos ${listaCurta(resposta.identificadores.pedidos, 6)}` : ""].filter(Boolean).join("; ")}.</div>
                  )}
                  {resposta.pendencias.length > 0 && (
                    <div className="small"><strong>Informações pendentes no chamado:</strong> {resposta.pendencias.join("; ")}. A resposta já pede isso ao seller.</div>
                  )}
                  {iaLigada && (
                    <div className="ia-bloco stack" style={{ gap: 8 }}>
                      <div className="row">
                        <button className="btn sm primary" disabled={iaAtual?.carregando} onClick={analisarIa}>
                          {iaAtual?.carregando ? <LuLoader className="spin" /> : <LuSparkles />} {iaAtual?.r ? "Analisar de novo com o Claude" : "Analisar com o Claude"}</button>
                        {iaAtual?.r && <button className="btn sm ghost" onClick={() => { guardarVersao(); setIa({ chave: "", carregando: false }); }}>Voltar para a resposta por regras</button>}
                        <details onToggle={(e) => { if ((e.currentTarget as HTMLDetailsElement).open) void previaEnvioIa(envioIa()).then(setPrevia).catch((er) => setPrevia(`Não consegui montar a prévia: ${(er as Error).message}`)); }}>
                          <summary className="muted small" style={{ cursor: "pointer" }}>Ver o que será enviado</summary>
                          <textarea className="textarea mono" readOnly value={previa ?? "Montando…"} style={{ marginTop: 6, minHeight: 180, fontSize: 11.5, width: "100%" }} />
                          <p className="muted small" style={{ margin: "4px 0 0" }}>Vai para a API da Anthropic só ao clicar. E-mails, telefones, CPF e CNPJ já aparecem mascarados.</p>
                        </details>
                      </div>
                      {iaAtual?.carregando && <p className="muted small"><LuLoader className="spin" /> O Claude está analisando o chamado e as fontes (costuma levar de 20 a 60 s)…</p>}
                      {iaAtual?.erro && <Notice tone="amber">{iaAtual.erro} A resposta abaixo continua sendo a por regras.</Notice>}
                      {iaAtual?.r && (
                        <div className="ia-analise small stack" style={{ gap: 6 }}>
                          <div className="row"><strong>Análise interna</strong><span className={`badge ${iaAtual.r.confianca === "alta" ? "green" : iaAtual.r.confianca === "media" ? "amber" : ""}`}>confiança {iaAtual.r.confianca === "media" ? "média" : iaAtual.r.confianca}</span></div>
                          <div><span className="muted">Problema:</span> {iaAtual.r.problema}</div>
                          <div><span className="muted">O seller informou:</span> {iaAtual.r.informado}</div>
                          {([["Encontrado nas fontes", iaAtual.r.encontrado], ["Testes já feitos", iaAtual.r.testes], ["Hipóteses a verificar", iaAtual.r.hipoteses],
                            ["Falta saber", iaAtual.r.pendente], ["Próximos passos", iaAtual.r.proximos_passos]] as [string, string[]][]).filter(([, l]) => l.length).map(([t, l]) => (
                            <div key={t}><span className="muted">{t}:</span><ul style={{ margin: "2px 0 0", paddingLeft: 18 }}>{l.map((x, k) => <li key={k}>{x}</li>)}</ul></div>))}
                        </div>
                      )}
                    </div>
                  )}
                  <textarea id="resposta-txt" key={`${geracao}|${textoSugerido}`} className="input" defaultValue={textoSugerido}
                    style={{ minHeight: 280, maxHeight: 560, resize: "vertical", whiteSpace: "pre-wrap", fontFamily: "inherit" }} />
                  <div className="small"><span className="muted">Fontes:</span> {iaAtual?.r ? `Claude (${iaAtual.r.modelo}) a partir de: ` : ""}{resposta.fontes.join(" · ")}</div>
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
