/**
 * Conversa com a extensão do N1 Toolbox pelo motor local (synchub/canal_extensao.py).
 * O app roda numa janela própria, fora do navegador: a extensão entrega o chamado ao motor e atende,
 * pelo motor, as buscas no Jira que o app pede.
 */
import { BASE_MOTOR } from "./synchub";
import { juntarCasos, lerRelatorioCsv, lerRelatorioLinhas, type CasoBase } from "../../../../packages/core/casos-base";
import { casosParaColetar, chaveConversa, resumirConversa, type ConversaCaso, type EmailCaso } from "../../../../packages/core/conversa-casos";
import { parseCsv } from "../../../../packages/core/sheet-validator";
import { readXlsx } from "../../../../packages/core/xlsx-reader";
import { ranquearPorTema, temaDoChamado, termosJira } from "../../../../packages/core/tema-chamado";

export interface CasoSalesforce {
  id: string; numero: string; url: string; assunto: string; descricao: string; status: string;
  prioridade: string; conta: string; unidadeNegocio?: string; campos: Record<string, string>; comentarios: string[]; capturadoEm?: string;
}
export interface JiraIssueResumo {
  key: string; titulo: string; status: string; tipo: string; prioridade: string; resolucao: string; versoes: string[]; atualizado: string; url: string;
}
export interface JiraIssueDetalhe {
  key: string; titulo: string; status: string; resolucao: string; versoes: string[]; descricao: string;
  comentarios: { autor: string; data: string; texto: string }[]; relacionadas: string[]; url: string;
}

export const UNIDADE_ESPERADA = "PLUGG.TO";

/** Situação do chamado quanto à Unidade de Negócio (campo do Salesforce). */
export function unidadeDoCaso(c: CasoSalesforce): "ok" | "outra" | "desconhecida" {
  const un = (c.unidadeNegocio || c.campos?.["Unidade de Negócio"] || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "").toUpperCase();
  if (!un) return "desconhecida";
  return un === UNIDADE_ESPERADA ? "ok" : "outra";
}

async function motorJson<T>(caminho: string, corpo?: unknown, timeoutMs = 30_000): Promise<T> {
  const ctrl = new AbortController();
  const t = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const r = await fetch(BASE_MOTOR + caminho, {
      method: corpo === undefined ? "GET" : "POST",
      headers: corpo === undefined ? undefined : { "Content-Type": "application/json" },
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
      signal: ctrl.signal, cache: "no-store",
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d?.erro ?? `Erro ${r.status} no motor`);
    return d as T;
  } catch (e) {
    if ((e as Error).name === "AbortError") throw new Error("O motor do N1 Toolbox não respondeu a tempo.");
    if (e instanceof TypeError) throw new Error("Motor do N1 Toolbox não encontrado. Abra o N1 Toolbox pelo atalho.");
    throw e;
  } finally {
    window.clearTimeout(t);
  }
}

export async function pedir<T>(acao: string, payload?: unknown, timeoutMs = 30_000): Promise<T> {
  const r = await motorJson<{ ok: boolean; data?: T; erro?: string }>("/api/extensao/pedir", { acao, payload: payload ?? {} }, timeoutMs);
  if (!r.ok) throw new Error(r.erro || "Falha na extensão.");
  return r.data as T;
}

export interface StatusExtensao {
  conectada: boolean; versao: string; esperada?: string; desatualizada?: boolean; ultimaEsperaHa?: number | null; historico?: string[];
}
/** Token pessoal do Jira guardado no computador (o motor nunca devolve o token, só se existe). */
export async function statusTokenJira(): Promise<boolean> {
  try { return (await motorJson<{ token: boolean }>("/api/jira/status", undefined, 2500)).token; } catch { return false; }
}
export const configurarTokenJira = (dados: { acao?: "testar" | "apagar"; token?: string }) =>
  motorJson<{ token: boolean; usuario?: string }>("/api/jira/token", dados, 25_000);

export async function statusExtensao(): Promise<StatusExtensao | null> {
  try { return await motorJson("/api/extensao/status", undefined, 2500); } catch { return null; }
}
/** Botão "Instalar extensão": o motor abre a página de extensões do navegador e a pasta da extensão. */
export function prepararInstalacaoExtensao() {
  return motorJson<{ pasta: string; pagina: string; abriuNavegador: boolean; abriuPasta: boolean; versao: string }>(
    "/api/extensao/instalar", {}, 8000);
}

export async function extensaoDisponivel(): Promise<boolean> {
  return Boolean((await statusExtensao())?.conectada);
}
export async function casoCapturado(): Promise<CasoSalesforce | null> {
  try { return (await motorJson<{ caso: CasoSalesforce | null }>("/api/caso", undefined, 3000)).caso; } catch { return null; }
}
/** Busca no Jira pelo tema do chamado: pede mais resultados e só fica com os do mesmo assunto/canal. */
export async function buscarJira(termos: string, texto = "", titulo = "") {
  const tema = temaDoChamado(texto || termos, titulo);
  const consulta = termosJira(tema, termos);
  const r = await pedir<{ jql: string; urlBusca: string; issues: JiraIssueResumo[] }>("jiraSearch", { termos: consulta, max: 40 }, 45_000);
  return { ...r, issues: ranquearPorTema(r.issues, tema, `${consulta} ${termos}`), tema: [...tema.assuntos.slice(0, 1).map((a) => a.nome), ...tema.canais.map((c) => c.nome)] };
}
export const detalheJira = (key: string) => pedir<JiraIssueDetalhe>("jiraIssue", { key });

export interface CasoParecido {
  id: string; numero: string; url: string; assunto: string; status: string; descricao: string;
  solucao: string[]; comentarios: string[]; resultado: string; responsavel?: string;
}
export interface BuscaCasos { casos: CasoParecido[]; lidos: number; outrasUnidades: number; encontrados?: number }
/** Casos parecidos no Salesforce (só Unidade de Negócio PLUGG.TO), lidos pela extensão com a sessão do analista. */
export const buscarCasosSalesforce = (termos: string, base: string, ignorar?: string) =>
  pedir<BuscaCasos>("sfBuscar", { termos, base, ignorar, max: 5 }, 110_000);

/** Abre um caso parecido (minimizado) e lê campos de solução e o feed (e-mails/comentários). Só leitura. */
export const lerCasoSalesforce = (base: string, id: string, numero: string, assunto = "") =>
  pedir<{ id: string; numero: string; url: string; assunto: string; status: string; solucao: string[]; comentarios: string[]; responsavel?: string; feed?: { autor: string; data: string; corpo: string }[]; feedBlocos?: number }>("sfCaso", { base, id, numero, assunto }, 100_000);

/** Coloca o texto no corpo do e-mail (Feed → Email) do chamado aberto no navegador. Não envia nada. */
export const inserirEmailSalesforce = (caso: string, texto: string) => pedir<{ ok: boolean }>("sfInserirEmail", { caso, texto }, 25_000);

/** Relatório sem a coluna ID do caso: a extensão acha o ID pela busca (número ou assunto) para abrir o caso certo. */
export const idCasoSalesforce = (base: string, numero: string, assunto: string) =>
  pedir<{ id: string; url: string }>("sfIdCaso", { base, numero, assunto }, 60_000);

/** Registro da extensão (etapas, tempos e erros, sem conteúdo de chamados) para o analista copiar. */
export const diagnosticoExtensao = () =>
  pedir<{ versao: string; navegador: string; hosts: string[]; log: string[] }>("diagnostico", {}, 10_000);

/** Issues do Jira já vinculadas ao chamado no Salesforce (chave PLUGG-123 ou link /browse/ em qualquer campo). */
export function chavesJiraDoCaso(c: CasoSalesforce): string[] {
  const texto = [...Object.values(c.campos ?? {}), c.descricao, ...(c.comentarios ?? [])].join("\n");
  const chaves = [...texto.matchAll(/\/browse\/([A-Z][A-Z0-9]+-\d+)/g)].map((m) => m[1]);
  chaves.push(...(texto.match(/\bPLUGG-\d+\b/g) ?? []));
  return [...new Set(chaves)].slice(0, 3);
}

/** Cor do status (Salesforce e Jira): aberto azul, em andamento amarelo, resolvido verde, aguardando desenvolvimento vermelho. */
export function corStatus(status: string): "blue" | "amber" | "green" | "red" | "" {
  const s = status.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (/desenvolv|development|backlog dev/.test(s)) return "red";
  if (/resolvid|fechad|conclu|encerrad|finaliz|closed|done|solved|resolved/.test(s)) return "green";
  if (/andamento|progress|analise|atendimento|aguardando|pendente|teste|review/.test(s)) return "amber";
  if (/abert|novo|new|open|to do|a fazer/.test(s)) return "blue";
  return "";
}

/** Evento disparado na janela quando a extensão manda um chamado novo. */
export const EVENTO_CASO = "n1:caso";

/**
 * Escuta o motor: quando a extensão pede para abrir uma tela (ex.: "Analisar no N1 Toolbox"),
 * navega para ela e avisa as telas que há um chamado novo.
 */
export function ouvirMotor(): () => void {
  let ativo = true;
  let desde = -1;
  (async () => {
    while (ativo) {
      try {
        const r = await motorJson<{ eventos: { seq: number; rota: string; caso: number | null }[]; ultimo: number }>(
          `/api/eventos?desde=${desde}`, undefined, 35_000);
        if (desde < 0 || r.ultimo < desde) { desde = r.ultimo; continue; } // primeira leitura ou motor reiniciado
        for (const e of r.eventos) {
          window.location.hash = `/${e.rota}`;
          if (e.caso) window.setTimeout(() => window.dispatchEvent(new Event(EVENTO_CASO)), 50);
        }
        desde = r.ultimo;
      } catch {
        await new Promise((ok) => window.setTimeout(ok, 5000));
      }
    }
  })();
  return () => { ativo = false; };
}

const DOMINIO = /^(amazon|shopee|mercado|livre|magalu|magazine|netshoes|dafiti|tiktok|shein|carrefour|americanas|bling|tiny|omie|notas?|nfe|fiscal|faturamento|fatura|pedidos?|estoque|precos?|anuncios?|produtos?|sku|etiquetas?|frete|envio|rastreio|integra\w*|token|erro|sincroniza\w*|cancelamento|devolucao|catalogo|variacao|imagens?|webhook)$/;

/** Termos de busca a partir do texto do chamado: identificadores primeiro, depois as palavras mais úteis. */
export function termosDoChamado(texto: string, max = 8): string {
  const ids = texto.match(/\b(?:[A-Z]{2,}-\d+|MLB\d{6,}|\d{8,}|[A-Z0-9]{2,}\d[A-Z0-9-]{4,})\b/g) ?? [];
  const stop = new Set(("para com que uma um dos das nao não pois esta está estou seller cliente favor por pelo pela mais quando onde como sobre após apos entre ainda também tambem olá ola bom dia tarde noite obrigado att atenciosamente "
    + "estamos estao estou enfrentando dificuldade dificuldades problema problemas dias hoje ontem antes depois manha momento metade desde sendo foram gostaria preciso precisamos "
    + "verificar ajuda urgente plugg pluggto segue abaixo acima todos todas alguns algumas muito pouco conseguimos consigo aparece apenas porem entao isso essa esse nossa nosso nossos "
    + "voces empresa loja fazer feito ficou fica estava estavam tenho temos possui houve havia acontece acontecendo nenhum nenhuma algum alguma agora vez vezes caso chamado").split(" "));
  const palavras = texto.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !stop.has(w) && !/^\d+$/.test(w));
  const freq = new Map<string, number>();
  palavras.forEach((w) => freq.set(w, (freq.get(w) ?? 0) + 1));
  // Palavras do negócio (marketplaces, nota, pedido, estoque...) vêm antes das palavras comuns.
  const peso = (w: string) => (DOMINIO.test(w) ? 10 : 0) + (freq.get(w) ?? 0);
  const top = [...freq.keys()].sort((a, b) => peso(b) - peso(a));
  return [...new Set([...ids, ...top])].slice(0, max).join(" ");
}

/** Busca global do Salesforce Lightning aberta numa aba: usa a sua sessão, nada é lido pelo N1 Toolbox. */
export function urlBuscaSalesforce(base: string, termo: string): string {
  const estado = { componentDef: "forceSearch:searchPageDesktop", attributes: { term: termo, scopeMap: { type: "TOP_RESULTS" }, groupId: "DEFAULT" }, state: {} };
  const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(estado))));
  return `${base.replace(/\/$/, "")}/one/one.app#${b64}`;
}

/* ---------- Base de casos do Salesforce (relatório) ---------- */

export interface BaseCasos { casos: CasoBase[]; atualizadoEm: string | null; relatorio?: string; colunas?: string[] }

export async function carregarBaseCasos(): Promise<BaseCasos> {
  try { return await motorJson<BaseCasos>("/api/sf/base", undefined, 10_000); } catch { return { casos: [], atualizadoEm: null }; }
}

/** A extensão baixa o CSV do relatório (com a sessão do navegador); a janela lê, filtra PLUGG.TO e o motor guarda no computador. */
export type Etapa = (texto: string) => void;
export interface ResultadoBase { total: number; outrasUnidades: number; colunas: string[]; parcial?: { lidos: number; novos: number; atualizados: number } }
export async function atualizarBaseCasos(base: string, relatorio: string, etapa: Etapa = () => {}): Promise<ResultadoBase> {
  etapa("Pedindo à extensão para baixar o relatório do Salesforce (costuma levar de 5 a 40 s; limite de 100 s)");
  const d = await pedir<{ csv?: string; linhas?: string[][]; parcial?: boolean; bytes: number }>("sfRelatorio", { base, relatorio }, 100_000);
  etapa(`Relatório recebido (${Math.max(1, Math.round((d.bytes || d.csv?.length || 0) / 1024))} KB). Lendo os casos…`);
  const r = d.linhas ? lerRelatorioLinhas(d.linhas, UNIDADE_ESPERADA) : lerRelatorioCsv(d.csv ?? "", UNIDADE_ESPERADA);
  if (!r.casos.length) throw new Error(`O relatório veio sem casos PLUGG.TO (colunas: ${r.colunas.join(", ") || "nenhuma"}).`);
  if (d.parcial) {
    // Veio da visualização (sem exportar): só as primeiras linhas. Junta com a base que já existe.
    const atual = await carregarBaseCasos();
    const j = juntarCasos(atual.casos, r.casos);
    etapa(`Juntando ${r.casos.length} casos com a base (${j.novos} novos)…`);
    await motorJson("/api/sf/base", { casos: j.casos, atualizadoEm: new Date().toISOString(), relatorio, colunas: r.colunas }, 30_000);
    return { total: j.casos.length, outrasUnidades: r.outrasUnidades, colunas: r.colunas, parcial: { lidos: r.casos.length, novos: j.novos, atualizados: j.atualizados } };
  }
  etapa(`Salvando ${r.casos.length} casos neste computador…`);
  await motorJson("/api/sf/base", { casos: r.casos, atualizadoEm: new Date().toISOString(), relatorio, colunas: r.colunas }, 30_000);
  return { total: r.casos.length, outrasUnidades: r.outrasUnidades, colunas: r.colunas };
}

/** Alternativa ao download automático: o analista exporta o relatório (.csv ou .xlsx) e importa o arquivo. */
export async function importarArquivoBaseCasos(arquivo: File, etapa: Etapa = () => {}): Promise<{ total: number; outrasUnidades: number; colunas: string[] }> {
  etapa(`Lendo ${arquivo.name} (${Math.max(1, Math.round(arquivo.size / 1024))} KB)…`);
  let linhas: string[][];
  if (/\.xlsx$/i.test(arquivo.name)) {
    const p = await readXlsx(await arquivo.arrayBuffer(), arquivo.name);
    linhas = [p.headers, ...p.rows];
  } else if (/\.(csv|txt)$/i.test(arquivo.name)) {
    const p = parseCsv(await arquivo.text(), arquivo.name);
    linhas = [p.headers, ...p.rows];
  } else {
    throw new Error("Use o arquivo exportado do Salesforce em .csv ou .xlsx (o .xls antigo não é lido).");
  }
  const r = lerRelatorioLinhas(linhas, UNIDADE_ESPERADA);
  if (!r.casos.length) throw new Error(`O arquivo veio sem casos PLUGG.TO (colunas: ${r.colunas.join(", ") || "nenhuma"}).`);
  etapa(`Salvando ${r.casos.length} casos neste computador…`);
  await motorJson("/api/sf/base", { casos: r.casos, atualizadoEm: new Date().toISOString(), relatorio: "arquivo", colunas: r.colunas }, 30_000);
  return { total: r.casos.length, outrasUnidades: r.outrasUnidades, colunas: r.colunas };
}

/* ---------- Troca de e-mails dos casos da base ---------- */

export async function carregarConversas(): Promise<Record<string, ConversaCaso>> {
  try { return (await motorJson<{ conversas: Record<string, ConversaCaso> }>("/api/sf/emails", undefined, 15_000)).conversas ?? {}; } catch { return {}; }
}

export const apagarConversas = () => motorJson("/api/sf/emails", { acao: "limpar" }, 15_000);

interface LidoDaExtensao { id: string; numero: string; responsavel?: string; emails?: EmailCaso[]; semId?: boolean; outraUnidade?: boolean }

/**
 * Um lote: a extensão lê os e-mails de até `tamanho` casos que precisam de leitura (novos, ou que mudaram de
 * status desde a última leitura), a janela resume cada troca e o motor junta ao que já está guardado.
 * `tentados`: casos que a extensão já tentou nesta rodada (um que falhou não volta para o começo da fila).
 */
export async function coletarEmailsCasos(base: string, casos: CasoBase[], conversas: Record<string, ConversaCaso>, tamanho = 120,
  tentados = new Set<string>()) {
  const lote = casosParaColetar(casos.filter((c) => !tentados.has(chaveConversa(c))), conversas, tamanho);
  if (!lote.length) return { lidos: 0, comResposta: 0, pedidos: 0, tentados: 0, conversas };
  const r = await pedir<{ casos: LidoDaExtensao[]; pedidos: number; tentados?: string[] }>("sfEmailsCasos",
    { base, casos: lote.map((c) => ({ id: c.id, numero: c.numero })), unidade: UNIDADE_ESPERADA }, 110_000);
  // Extensão antiga não manda "tentados": conta o lote inteiro como tentado.
  const tentadosAgora = r.tentados ? lote.filter((c) => r.tentados!.includes(c.numero || c.id)) : lote;
  tentadosAgora.forEach((c) => tentados.add(chaveConversa(c)));
  const novas: Record<string, ConversaCaso> = {};
  for (const x of r.casos ?? []) {
    const original = lote.find((c) => (x.numero && c.numero === x.numero) || (x.id && c.id && c.id.slice(0, 15) === x.id.slice(0, 15)));
    const chave = chaveConversa(original ?? x);
    if (!chave) continue;
    const conv = resumirConversa(x.emails ?? [], { id: x.id, numero: original?.numero || x.numero, responsavel: x.responsavel || original?.responsavel });
    novas[chave] = { ...conv, statusColeta: original?.status ?? "", ...(x.semId ? { semId: true } : {}), ...(x.outraUnidade ? { outraUnidade: true } : {}) };
  }
  if (Object.keys(novas).length) await motorJson("/api/sf/emails", { conversas: novas }, 30_000);
  return {
    lidos: Object.keys(novas).length, pedidos: lote.length, tentados: tentadosAgora.length,
    comResposta: Object.values(novas).filter((c) => c.respostas.length).length,
    conversas: { ...conversas, ...novas },
  };
}

/* Leitura contínua: continua rodando se o analista sair de Configurações (só para com o app fechado ou em Parar). */
export interface EstadoColeta {
  rodando: boolean; lidosRodada: number; comRespostaRodada: number; inicio: number; msPorCaso: number;
  conversas: Record<string, ConversaCaso> | null; erro?: string; parado?: boolean; concluido?: boolean;
}
const RITMO = "n1.coleta.msPorCaso";
const ritmoSalvo = () => { try { return Number(window.localStorage.getItem(RITMO)) || 0; } catch { return 0; } };
let coleta: EstadoColeta = { rodando: false, lidosRodada: 0, comRespostaRodada: 0, inicio: 0, msPorCaso: ritmoSalvo(), conversas: null };
let pararPedido = false;
const ouvintes = new Set<(e: EstadoColeta) => void>();
const avisar = (mudou: Partial<EstadoColeta>) => { coleta = { ...coleta, ...mudou }; ouvintes.forEach((f) => f(coleta)); };
export const estadoColeta = () => coleta;
export function ouvirColeta(f: (e: EstadoColeta) => void) { ouvintes.add(f); return () => { ouvintes.delete(f); }; }
export function pararColeta() { pararPedido = true; }

/** Tempo médio por caso: medido nesta rodada; antes disso, o da última rodada; sem nenhum, ~2 s. */
export const msPorCasoEstimado = () => coleta.msPorCaso || 2000;

export async function iniciarColeta(base: string, casos: CasoBase[], conversas: Record<string, ConversaCaso>) {
  if (coleta.rodando) return;
  pararPedido = false;
  const inicio = Date.now();
  avisar({ rodando: true, lidosRodada: 0, comRespostaRodada: 0, inicio, conversas, erro: undefined, parado: false, concluido: false });
  let atuais = conversas, lidos = 0, comResposta = 0;
  const tentados = new Set<string>();
  try {
    while (!pararPedido) {
      const r = await coletarEmailsCasos(base, casos, atuais, 120, tentados);
      if (!r.pedidos) { avisar({ concluido: true }); break; }
      atuais = r.conversas; lidos += r.lidos; comResposta += r.comResposta;
      const ms = lidos ? (Date.now() - inicio) / lidos : coleta.msPorCaso;
      if (lidos >= 20) try { window.localStorage.setItem(RITMO, String(Math.round(ms))); } catch { /* sem localStorage */ }
      avisar({ lidosRodada: lidos, comRespostaRodada: comResposta, conversas: atuais, msPorCaso: ms });
      if (!r.lidos && !lidos) throw new Error("A extensão não conseguiu ler nenhum caso. Abra o Salesforce neste navegador (logado) e tente de novo; o registro da extensão (Análise > Copiar diagnóstico) mostra o que aconteceu.");
    }
    avisar({ rodando: false, parado: pararPedido });
  } catch (e) {
    avisar({ rodando: false, erro: `${(e as Error).message}${lidos ? ` Antes disso, li ${lidos} casos (já guardados).` : ""}` });
  }
}
