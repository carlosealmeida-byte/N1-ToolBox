/**
 * Status da Plugg.to: regras puras (sem tela) sobre o que o motor leu de status.plugg.to.
 * Estados vêm da própria fonte (Kener): UP, DEGRADED, DOWN, MAINTENANCE. Nada além disso é inventado:
 * qualquer outro valor é "desconhecido".
 */

export type EstadoServico = "UP" | "DEGRADED" | "DOWN" | "MAINTENANCE" | "DESCONHECIDO";

export interface Servico { tag: string; nome: string; descricao: string; status: EstadoServico; uptime: number | null }
export interface EventoStatus {
  tipo: "incidente" | "manutencao" | string; titulo: string; link: string; id: number | null; estado: string;
  afetados: string[]; programado: string; atualizadoEm: string; ultimaAtualizacao: string;
}
export interface EmAndamento { id: number | null; titulo: string; estado: string; inicio: string; tipo: string }
export interface DadosStatus {
  resumo: string; servicos: Servico[]; incidentesAtivos: EmAndamento[]; manutencoesAtivas: EmAndamento[];
  manutencoesProgramadas: EmAndamento[]; eventos: EventoStatus[]; erroHistorico: string; pagina: string;
}
export interface EstadoConsulta {
  atual: boolean; dados: DadosStatus | null; sucessoEm: string | null; tentativaEm: string | null; erro: string;
  falhasSeguidas: number; proximaTentativaEm: string | null; validade: number;
}

/** Rótulo e cor (tom do app) de cada estado da fonte. */
export const ESTADO_SERVICO: Record<EstadoServico, { rotulo: string; tom: "green" | "amber" | "red" | "blue" | "" }> = {
  UP: { rotulo: "Operacional", tom: "green" },
  DEGRADED: { rotulo: "Degradado", tom: "amber" },
  DOWN: { rotulo: "Indisponível", tom: "red" },
  MAINTENANCE: { rotulo: "Em manutenção", tom: "blue" },
  DESCONHECIDO: { rotulo: "Sem informação", tom: "" },
};

const ENCERRADO = new Set(["RESOLVED", "COMPLETED", "CLOSED"]);
const ESTADO_EVENTO: Record<string, string> = {
  INVESTIGATING: "Investigando", IDENTIFIED: "Causa identificada", MONITORING: "Monitorando", RESOLVED: "Resolvido",
  SCHEDULED: "Programada", ONGOING: "Em andamento", COMPLETED: "Concluída", CLOSED: "Encerrado",
};

export const rotuloEventoEstado = (estado: string) => ESTADO_EVENTO[estado] ?? (estado ? estado.toLowerCase() : "sem estado");
export const eventoEncerrado = (estado: string) => ENCERRADO.has(estado);

export interface VisaoGeral { tom: "green" | "amber" | "red" | "blue" | ""; titulo: string; contagem: Record<EstadoServico, number> }

/** Visão geral a partir dos serviços e incidentes. Sem consulta atual, o estado é desconhecido. */
export function visaoGeral(consulta: EstadoConsulta | null): VisaoGeral {
  const contagem: Record<EstadoServico, number> = { UP: 0, DEGRADED: 0, DOWN: 0, MAINTENANCE: 0, DESCONHECIDO: 0 };
  const d = consulta?.dados;
  for (const s of d?.servicos ?? []) contagem[s.status in contagem ? s.status : "DESCONHECIDO"]++;
  if (!consulta?.atual || !d) return { tom: "", titulo: "Estado atual desconhecido", contagem };
  const ativos = incidentesEmAndamento(d).length;
  if (contagem.DOWN) return { tom: "red", titulo: `${contagem.DOWN} ${contagem.DOWN === 1 ? "serviço indisponível" : "serviços indisponíveis"}`, contagem };
  if (contagem.DEGRADED) return { tom: "amber", titulo: `${contagem.DEGRADED} ${contagem.DEGRADED === 1 ? "serviço com degradação" : "serviços com degradação"}`, contagem };
  if (ativos) return { tom: "amber", titulo: `${ativos} ${ativos === 1 ? "incidente em andamento" : "incidentes em andamento"}`, contagem };
  if (contagem.MAINTENANCE || d.manutencoesAtivas.length) return { tom: "blue", titulo: "Manutenção em andamento", contagem };
  if (!d.servicos.length || contagem.DESCONHECIDO === d.servicos.length) return { tom: "", titulo: "Sem informação dos serviços", contagem };
  if (contagem.DESCONHECIDO) return { tom: "green", titulo: "Serviços operando (alguns sem informação)", contagem };
  return { tom: "green", titulo: "Todos os sistemas operando", contagem };
}

/** Incidentes em andamento: os que a página lista como "ongoing" + os do RSS que não estão encerrados. */
export function incidentesEmAndamento(d: DadosStatus): EventoStatus[] {
  const doRss = d.eventos.filter((e) => e.tipo === "incidente" && !eventoEncerrado(e.estado));
  const vistos = new Set(doRss.map((e) => e.id).filter((x) => x !== null));
  const daPagina: EventoStatus[] = d.incidentesAtivos.filter((i) => i.id === null || !vistos.has(i.id)).map((i) => ({
    tipo: "incidente", titulo: i.titulo, link: i.id ? `${d.pagina}/incidents/${i.id}` : d.pagina, id: i.id, estado: i.estado,
    afetados: [], programado: "", atualizadoEm: i.inicio, ultimaAtualizacao: "",
  }));
  return [...doRss, ...daPagina];
}

/* ---------- alertas ---------- */

export interface Alerta { chave: string; texto: string }

/** Todos os incidentes conhecidos, cada um uma vez (histórico do RSS + os em andamento que só a página lista). */
function todosIncidentes(d: DadosStatus): EventoStatus[] {
  const mapa = new Map<string, EventoStatus>();
  for (const e of [...d.eventos, ...incidentesEmAndamento(d)]) if (e.tipo === "incidente") mapa.set(`i:${e.id ?? e.titulo}`, mapa.get(`i:${e.id ?? e.titulo}`) ?? e);
  return [...mapa.values()];
}

/** Chaves do que já foi visto: estado de cada serviço e de cada incidente. */
export function marcas(d: DadosStatus): Record<string, string> {
  const m: Record<string, string> = {};
  for (const s of d.servicos) m[`s:${s.tag}`] = s.status;
  for (const e of todosIncidentes(d)) m[`i:${e.id ?? e.titulo}`] = e.estado;
  return m;
}

/**
 * O que mudou entre duas leituras ATUAIS. Sem leitura anterior (primeira vez) não avisa nada.
 * Cada mudança gera um alerta só uma vez: a chave inclui o estado novo.
 */
export function alertas(antes: Record<string, string> | null, consulta: EstadoConsulta, jaAvisados: Set<string>): Alerta[] {
  if (!antes || !consulta.atual || !consulta.dados) return [];
  const d = consulta.dados;
  const lista: Alerta[] = [];
  const add = (chave: string, texto: string) => { if (!jaAvisados.has(chave)) lista.push({ chave, texto }); };
  for (const s of d.servicos) {
    const anterior = antes[`s:${s.tag}`];
    if (!anterior || anterior === s.status || s.status === "DESCONHECIDO") continue;
    add(`s:${s.tag}:${s.status}`, s.status === "UP" ? `${s.nome} voltou a operar normalmente` : `${s.nome}: ${ESTADO_SERVICO[s.status].rotulo.toLowerCase()}`);
  }
  for (const e of todosIncidentes(d)) {
    const k = `i:${e.id ?? e.titulo}`;
    const anterior = antes[k];
    if (anterior === e.estado) continue;
    if (anterior === undefined && !eventoEncerrado(e.estado)) add(`${k}:novo`, `Novo incidente: ${e.titulo}`);
    else if (anterior !== undefined && eventoEncerrado(e.estado) && !eventoEncerrado(anterior)) add(`${k}:resolvido`, `Incidente resolvido: ${e.titulo}`);
  }
  return lista;
}

/** Texto curto para o atendimento: fatos da página oficial, sem afirmar que é a causa do problema do seller. */
export function textoParaAtendimento(e: EventoStatus): string {
  const partes = [
    `Na página oficial de status da Plugg.to consta um ${e.tipo === "manutencao" ? "aviso de manutenção" : "incidente"}: "${e.titulo}"`
      + (e.afetados.length ? `, afetando ${e.afetados.join(", ")}` : "") + ` (situação: ${rotuloEventoEstado(e.estado).toLowerCase()}).`,
    e.link ? `Acompanhe por aqui: ${e.link}` : "",
    "Vamos verificar se esse evento tem relação com o que você relatou e retornamos assim que tivermos a confirmação.",
  ];
  return partes.filter(Boolean).join("\n");
}

/* ---------- status para um canal (usado nas Investigações) ---------- */

const semAcento = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\(.*?\)/g, "").trim();

/** O nome do serviço/afetado na página bate com o canal escolhido no app? (ex.: "Americanas (B2W)" ↔ "Americanas") */
export function mesmoCanal(nomeNaPagina: string, canal: string): boolean {
  const a = semAcento(nomeNaPagina), b = semAcento(canal);
  return !!a && !!b && (a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `) || a.includes(b) || b.includes(a));
}

export interface StatusDoCanal {
  atual: boolean; consultadoEm: string | null;
  servicos: Servico[];          // serviços do canal ou da própria Plugg.to que não estão operando
  incidentes: EventoStatus[];   // incidentes em andamento do canal ou gerais (sem serviço afetado)
}

/**
 * O que a página de status diz agora sobre o canal do chamado. Só repete o que a página publica;
 * um incidente aberto não prova que o chamado é causado por ele.
 */
export function statusDoCanal(consulta: EstadoConsulta | null, canal: string): StatusDoCanal {
  const d = consulta?.dados;
  if (!d) return { atual: false, consultadoEm: null, servicos: [], incidentes: [] };
  const daPlugg = (s: Servico) => /plugg/i.test(s.nome);
  const servicos = d.servicos.filter((s) => s.status !== "UP" && (daPlugg(s) || (!!canal && mesmoCanal(s.nome, canal))));
  const incidentes = incidentesEmAndamento(d).filter((e) => !e.afetados.length || (!!canal && e.afetados.some((a) => mesmoCanal(a, canal))));
  return { atual: !!consulta?.atual, consultadoEm: consulta?.sucessoEm ?? null, servicos, incidentes };
}
