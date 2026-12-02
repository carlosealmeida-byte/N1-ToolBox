/**
 * Conversa com a extensão do N1 Toolbox pelo motor local (synchub/canal_extensao.py).
 * O app roda numa janela própria, fora do navegador: a extensão entrega o chamado ao motor e atende,
 * pelo motor, as buscas no Jira que o app pede.
 */
import { BASE_MOTOR } from "./synchub";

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

async function pedir<T>(acao: string, payload?: unknown, timeoutMs = 30_000): Promise<T> {
  const r = await motorJson<{ ok: boolean; data?: T; erro?: string }>("/api/extensao/pedir", { acao, payload: payload ?? {} }, timeoutMs);
  if (!r.ok) throw new Error(r.erro || "Falha na extensão.");
  return r.data as T;
}

export async function statusExtensao(): Promise<{ conectada: boolean; versao: string } | null> {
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
export const buscarJira = (termos: string) => pedir<{ jql: string; urlBusca: string; issues: JiraIssueResumo[] }>("jiraSearch", { termos });
export const detalheJira = (key: string) => pedir<JiraIssueDetalhe>("jiraIssue", { key });

export interface CasoParecido {
  id: string; numero: string; url: string; assunto: string; status: string; descricao: string;
  solucao: string[]; comentarios: string[]; resultado: string;
}
export interface BuscaCasos { casos: CasoParecido[]; lidos: number; outrasUnidades: number; encontrados?: number }
/** Casos parecidos no Salesforce (só Unidade de Negócio PLUGG.TO), lidos pela extensão com a sessão do analista. */
export const buscarCasosSalesforce = (termos: string, base: string, ignorar?: string) =>
  pedir<BuscaCasos>("sfBuscar", { termos, base, ignorar, max: 5 }, 160_000);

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

/** Termos de busca a partir do texto do chamado: identificadores primeiro, depois as palavras mais úteis. */
export function termosDoChamado(texto: string, max = 8): string {
  const ids = texto.match(/\b(?:[A-Z]{2,}-\d+|MLB\d{6,}|\d{8,}|[A-Z0-9]{2,}\d[A-Z0-9-]{4,})\b/g) ?? [];
  const stop = new Set("para com que uma um dos das nao não pois esta está estou seller cliente favor por pelo pela mais quando onde como sobre após apos entre ainda também tambem olá ola bom dia tarde noite obrigado att atenciosamente".split(" "));
  const palavras = texto.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !stop.has(w) && !/^\d+$/.test(w));
  const freq = new Map<string, number>();
  palavras.forEach((w) => freq.set(w, (freq.get(w) ?? 0) + 1));
  const top = [...freq.entries()].sort((a, b) => b[1] - a[1]).map(([w]) => w);
  return [...new Set([...ids, ...top])].slice(0, max).join(" ");
}

/** Busca global do Salesforce Lightning aberta numa aba: usa a sua sessão, nada é lido pelo N1 Toolbox. */
export function urlBuscaSalesforce(base: string, termo: string): string {
  const estado = { componentDef: "forceSearch:searchPageDesktop", attributes: { term: termo, scopeMap: { type: "TOP_RESULTS" }, groupId: "DEFAULT" }, state: {} };
  const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(estado))));
  return `${base.replace(/\/$/, "")}/one/one.app#${b64}`;
}
