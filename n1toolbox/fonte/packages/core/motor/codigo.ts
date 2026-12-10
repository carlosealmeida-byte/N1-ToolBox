/**
 * Nível 3 — preparação para análise de código-fonte.
 *
 * Acesso ao Salesforce e ao Jira NÃO dá acesso a repositórios. Hoje o projeto não tem fonte de código
 * autorizada configurada, então o motor só trabalha com trechos que o analista anexar à investigação.
 * A interface FonteCodigo permite plugar depois um repositório Git/GitHub/GitLab autorizado, sempre com
 * busca pontual por arquivo/símbolo (nada de baixar o repositório inteiro).
 *
 * O código nunca é executado: a análise é estática (leitura de texto) e devolve observações, não conclusões.
 * Sem fonte disponível, o resultado diz isso — não simula acesso.
 */
import { doTipo } from "./evidencias";
import type { AlvoCodigo, AnaliseCodigo, Evidencia, ObservacaoCodigo } from "./modelo";

export interface TrechoCodigo { fonte: string; arquivo: string; inicio: number; linhas: string[] }

/** Fonte de código autorizada. Implementações: trechos anexados (abaixo); futuras: Git local, GitHub, GitLab. */
export interface FonteCodigo {
  nome: string;
  disponivel(): Promise<boolean>;
  /** busca pontual: arquivo e/ou símbolo (classe, método); devolve poucos trechos com a vizinhança */
  buscar(alvo: AlvoCodigo, sinal?: AbortSignal): Promise<TrechoCodigo[]>;
}

/** Alvos a partir de stack frames (na ordem da pilha) e de exceções sem frame. */
export function alvosDeCodigo(evidencias: Evidencia[], max = 5): AlvoCodigo[] {
  const frames = [...doTipo(evidencias, "stack_frame")].sort((a, b) => Number(a.extra?.ordem ?? 0) - Number(b.extra?.ordem ?? 0));
  const alvos: AlvoCodigo[] = frames.map((f, i) => ({
    arquivo: String(f.extra?.arquivo ?? ""), classe: String(f.extra?.classe ?? ""), metodo: String(f.extra?.metodo ?? ""),
    linha: Number(f.extra?.linha ?? 0), evidencia: f.id, prioridade: i + 1,
  }));
  // Frames de bibliotecas (java., System., org.springframework, node_modules) vêm depois dos do próprio sistema.
  const externo = (a: AlvoCodigo) => /^(java|javax|jdk|sun|kotlin|scala|System|Microsoft|org\.springframework|org\.apache|com\.fasterxml)\b/.test(a.classe) || /node_modules/.test(a.arquivo);
  alvos.sort((a, b) => Number(externo(a)) - Number(externo(b)) || a.prioridade - b.prioridade);
  if (!alvos.length)
    for (const e of doTipo(evidencias, "excecao").slice(0, 2)) alvos.push({ arquivo: "", classe: String(e.extra?.classe ?? ""), metodo: "", linha: 0, evidencia: e.id, prioridade: 99 });
  return alvos.slice(0, max);
}

const escapar = (s: string) => s.replace(/[^\w$]/g, "");

/** Fonte com os trechos/arquivos que o analista anexou à investigação (texto colado ou arquivo lido no app). */
export function fonteDeAnexos(anexos: { nome: string; conteudo: string }[]): FonteCodigo {
  return {
    nome: "trechos anexados pelo analista",
    disponivel: async () => anexos.some((a) => a.conteudo.trim().length > 0),
    buscar: async (alvo) => {
      const out: TrechoCodigo[] = [];
      const simbolo = escapar(alvo.metodo || alvo.classe.split(".").pop() || "");
      for (const a of anexos) {
        const linhas = a.conteudo.split(/\r?\n/);
        const nomeBate = !!alvo.arquivo && a.nome.split(/[\\/]/).pop()?.toLowerCase() === alvo.arquivo.toLowerCase();
        let centro = -1;
        if (nomeBate && alvo.linha > 0 && alvo.linha <= linhas.length) centro = alvo.linha - 1;
        else if (simbolo) {
          const re = new RegExp(`\\b${simbolo}\\s*\\(`);
          centro = linhas.findIndex((l) => re.test(l) && /\b(public|private|protected|def|function|void|async|static|fun|func)\b|\)\s*\{|=>/.test(l));
        }
        if (centro < 0 && nomeBate) centro = 0;
        if (centro < 0) continue;
        const inicio = Math.max(0, centro - 15);
        out.push({ fonte: a.nome, arquivo: a.nome, inicio: inicio + 1, linhas: linhas.slice(inicio, Math.min(linhas.length, centro + 25)) });
      }
      return out.slice(0, 3);
    },
  };
}

/** Leitura estática do trecho: tratamento de exceção, validações, chamadas externas e acesso a possível nulo. */
export function observarTrecho(t: TrechoCodigo, alvo: AlvoCodigo): ObservacaoCodigo[] {
  const obs: ObservacaoCodigo[] = [];
  const nome = `${alvo.classe ? `${alvo.classe}.` : ""}${alvo.metodo || "?"}`;
  const base = { alvo: nome, fonte: t.fonte, arquivo: t.arquivo };
  const linhaN = (i: number) => String(t.inicio + i);
  if (alvo.linha > 0 && alvo.linha >= t.inicio && alvo.linha < t.inicio + t.linhas.length)
    obs.push({ ...base, linhas: String(alvo.linha), tipo: "ponto_falha", observacao: `Linha apontada pelo stack trace: \`${t.linhas[alvo.linha - t.inicio].trim().slice(0, 160)}\`.` });
  t.linhas.forEach((l, i) => {
    if (/catch\s*\([^)]*\)\s*\{\s*\}|except[^:]*:\s*pass\b|catch\s*\{\s*\}/.test(l)) obs.push({ ...base, linhas: linhaN(i), tipo: "tratamento_excecao", observacao: "Exceção capturada e ignorada (bloco vazio): a falha pode ficar silenciosa." });
    else if (/\bcatch\b|\bexcept\b|\brescue\b/.test(l)) obs.push({ ...base, linhas: linhaN(i), tipo: "tratamento_excecao", observacao: `Tratamento de exceção: \`${l.trim().slice(0, 120)}\`.` });
    if (/\b(if|unless)\b.*(==\s*null|!=\s*null|is None|is not None|isEmpty|isBlank|IsNullOrEmpty|===?\s*undefined|\?\.)|Objects\.requireNonNull|@NotNull|@Valid/.test(l)) obs.push({ ...base, linhas: linhaN(i), tipo: "validacao", observacao: `Validação: \`${l.trim().slice(0, 120)}\`.` });
    if (/\b(HttpClient|RestTemplate|WebClient|axios|urllib|HttpRequest)\b|\bfetch\(|requests\.(get|post|put)|\.send\(|\.execute\(/.test(l)) obs.push({ ...base, linhas: linhaN(i), tipo: "chamada_externa", observacao: `Chamada externa: \`${l.trim().slice(0, 120)}\`.` });
  });
  const p = obs.find((o) => o.tipo === "ponto_falha");
  if (p) {
    const linhaFalha = t.linhas[Number(p.linhas) - t.inicio] ?? "";
    const acessos = [...linhaFalha.matchAll(/(\w+)\s*(?:\.|\[)/g)].map((m) => m[1]).filter((x) => !/^(this|self|System|Math|String|Objects|return)$/.test(x));
    if (acessos.length && !obs.some((o) => o.tipo === "validacao"))
      obs.push({ ...base, linhas: p.linhas, tipo: "nulo", observacao: `Acesso a ${[...new Set(acessos)].slice(0, 3).join(", ")} sem validação visível no trecho: possível valor nulo não tratado (verificar).` });
  }
  if (!obs.length) obs.push({ ...base, linhas: `${t.inicio}-${t.inicio + t.linhas.length - 1}`, tipo: "info", observacao: "Trecho localizado, sem padrão relevante identificado automaticamente." });
  return obs.slice(0, 12);
}

export async function analisarCodigo(evidencias: Evidencia[], fonte: FonteCodigo | undefined, sinal?: AbortSignal): Promise<AnaliseCodigo> {
  const alvos = alvosDeCodigo(evidencias);
  if (!alvos.length) return { situacao: "nao_aplicavel", detalhe: "Sem stack trace ou exceção nos registros: análise de código não se aplica.", alvos, observacoes: [] };
  if (!fonte || !(await fonte.disponivel()))
    return { situacao: "sem_fonte", detalhe: "Há pontos de código para analisar, mas nenhuma fonte de código autorizada está disponível (anexe o trecho/arquivo à investigação).", alvos, observacoes: [] };
  const observacoes: ObservacaoCodigo[] = [];
  for (const a of alvos) {
    if (sinal?.aborted) break;
    for (const t of await fonte.buscar(a, sinal)) observacoes.push(...observarTrecho(t, a));
  }
  return observacoes.length
    ? { situacao: "analisado", detalhe: `Leitura estática de ${fonte.nome} (o código não foi executado).`, alvos, observacoes }
    : { situacao: "nao_encontrado", detalhe: `Os arquivos/símbolos do stack trace não foram encontrados em ${fonte.nome}.`, alvos, observacoes };
}
