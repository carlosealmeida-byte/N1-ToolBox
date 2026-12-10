/**
 * Problemas recorrentes registrados pela equipe (localStorage "n1toolbox:recorrencias.problemas") e a fonte
 * de casos do painel (base PLUGG.TO + chamados analisados neste computador).
 *
 * Modo de demonstração: dados FICTÍCIOS só na memória desta janela, com outro store. Nada da demonstração
 * é gravado nem se mistura com os dados reais; ao sair, tudo some.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { classificar, juntarCasos, type CasoClassificado, type CasoPainel } from "../../../../packages/core/recorrencias";
import { normalizarProblema, type Nota, type Problema, type SituacaoProblema, type TipoNota } from "../../../../packages/core/problemas";
import { carregarBaseCasos, EVENTO_CASO, type BaseCasos } from "./extension";
import { lerAnalisados } from "./historico-analises";
import { registrarAtividade } from "./atividade";
import { casosDemo, problemasDemo } from "./demo";
import { uid } from "./storage";

const CHAVE = "n1toolbox:recorrencias.problemas";
const CHAVE_DEMO = "n1toolbox:demo";
/** Pedido para a tela de Recorrências abrir um problema (id) ao montar. */
export const ABRIR_PROBLEMA = "n1toolbox:recorrencias.abrir";
/** O mesmo pedido quando a tela de Recorrências já está aberta. */
export const EVENTO_ABRIR_PROBLEMA = "n1:abrir-problema";

const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());

/* Demonstração ------------------------------------------------------------------------------------ */
let demo = (() => { try { return window.sessionStorage.getItem(CHAVE_DEMO) === "1"; } catch { return false; } })();
let problemasDaDemo: Problema[] | null = null;

export function definirDemo(ligar: boolean) {
  demo = ligar;
  problemasDaDemo = null;
  try { if (ligar) window.sessionStorage.setItem(CHAVE_DEMO, "1"); else window.sessionStorage.removeItem(CHAVE_DEMO); } catch { /* só nesta tela */ }
  avisar();
}
export const emDemo = () => demo;
export function useDemo(): boolean {
  return useSyncExternalStore((f) => { ouvintes.add(f); return () => ouvintes.delete(f); }, () => demo);
}

/* Problemas --------------------------------------------------------------------------------------- */
function lerReais(): Problema[] {
  try {
    const l = JSON.parse(window.localStorage.getItem(CHAVE) || "[]");
    return Array.isArray(l) ? l.map(normalizarProblema).filter((p): p is Problema => p !== null) : [];
  } catch { return []; }
}
let reais = lerReais();

export function lerProblemas(): Problema[] {
  if (demo) return (problemasDaDemo ??= problemasDemo());
  return reais;
}

function gravar(lista: Problema[]) {
  if (demo) { problemasDaDemo = lista; avisar(); return; }
  reais = lista;
  try { window.localStorage.setItem(CHAVE, JSON.stringify(lista)); } catch { /* sem espaço: vale nesta janela */ }
  avisar();
}

export function useProblemas(): Problema[] {
  return useSyncExternalStore((f) => { ouvintes.add(f); return () => ouvintes.delete(f); }, lerProblemas);
}

export function salvarProblema(p: Problema, atividade?: string) {
  const agora = new Date().toISOString();
  const atual = { ...p, atualizadoEm: agora };
  const lista = lerProblemas();
  gravar(lista.some((x) => x.id === p.id) ? lista.map((x) => (x.id === p.id ? atual : x)) : [atual, ...lista]);
  if (atividade && !demo) registrarAtividade({ tipo: "recorrencia", texto: atividade, ref: p.id });
}

export function apagarProblema(id: string) {
  gravar(lerProblemas().filter((p) => p.id !== id));
}

export function comNota(p: Problema, tipo: TipoNota, texto: string): Problema {
  const nota: Nota = { id: uid(), em: new Date().toISOString(), tipo, texto: texto.trim() };
  return { ...p, notas: [...p.notas, nota] };
}

export function comSituacao(p: Problema, situacao: SituacaoProblema, rotulo: string): Problema {
  const agora = new Date().toISOString();
  const r = comNota(p, "status", `Situação: ${rotulo}`);
  return { ...r, situacao, resolvidoEm: situacao === "resolvido" ? agora : situacao === "monitorando" ? p.resolvidoEm : undefined };
}

export function pedirProblema(id: string, go: (r: "diagnostics") => void) {
  try { window.sessionStorage.setItem(ABRIR_PROBLEMA, id); } catch { /* sem sessionStorage */ }
  go("diagnostics");
  window.dispatchEvent(new CustomEvent(EVENTO_ABRIR_PROBLEMA, { detail: id }));
}

/* Casos do painel --------------------------------------------------------------------------------- */
/** Base PLUGG.TO (motor) + chamados analisados no app, classificados por tema/canal/dia. Na demonstração, só os fictícios. */
export function useCasosPainel() {
  const emDemonstracao = useDemo();
  const [base, setBase] = useState<BaseCasos | null>(null);
  const [analisados, setAnalisados] = useState(lerAnalisados);
  useEffect(() => {
    void carregarBaseCasos().then(setBase);
    const novo = () => setAnalisados(lerAnalisados());
    window.addEventListener(EVENTO_CASO, novo);
    return () => window.removeEventListener(EVENTO_CASO, novo);
  }, []);
  const casos = useMemo<CasoClassificado[]>(() => {
    if (emDemonstracao) return classificar(casosDemo());
    const daBase: CasoPainel[] = (base?.casos ?? []).map((c) => ({
      numero: c.numero, id: c.id, assunto: c.assunto, descricao: c.descricao, status: c.status, conta: c.conta, abertura: c.abertura, origem: "base",
    }));
    return classificar(juntarCasos(daBase, analisados));
  }, [base, analisados, emDemonstracao]);
  return { casos, carregando: !emDemonstracao && base === null, base, setBase, demo: emDemonstracao };
}
