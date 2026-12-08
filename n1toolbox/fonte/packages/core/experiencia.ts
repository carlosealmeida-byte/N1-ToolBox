/**
 * Experiência do N1 Toolbox: Simplificado ou Avançado (escolhida no Launcher, trocável em Configurações).
 *
 * O modo muda a navegação e a organização da interface; nenhum módulo deixa de existir. Toda tela continua
 * aberta pelo endereço, pela Command Palette (Ctrl+K) e pelo hub "Ferramentas e módulos". O modo é só uma
 * preferência guardada à parte: trocar não apaga dado nem configuração.
 *
 * Critério da divisão (auditoria de dez/2026): o Simplificado mostra o que o N1 faz em todo chamado
 * (analisar, montar o caso do N2, integrar pedido, responder o seller e consultar a base). O resto é
 * ferramenta de apoio ou visão de gestão: fica a um clique no hub, sem competir no menu.
 */

export type Modo = "simplificado" | "avancado";

export const MODO_PADRAO: Modo = "simplificado";

export function modoValido(v: unknown): Modo {
  return v === "avancado" || v === "simplificado" ? v : MODO_PADRAO;
}

export interface DescricaoModo {
  id: Modo;
  nome: string;
  resumo: string;
  itens: string[];
}

export const MODOS: DescricaoModo[] = [
  {
    id: "simplificado", nome: "Simplificado",
    resumo: "Experiência direta, com as ferramentas essenciais e navegação objetiva.",
    itens: ["Menu curto com o que se usa em todo chamado", "Início focado no próximo caso", "Ferramentas de apoio reunidas num lugar só"],
  },
  {
    id: "avancado", nome: "Avançado",
    resumo: "Experiência completa, com todos os módulos e recursos disponíveis.",
    itens: ["Todos os módulos no menu, por atividade", "Central com casos, pendências, atividade e conexões", "Detalhes técnicos na barra de status e na análise"],
  },
];

/** O que muda entre os modos, aspecto por aspecto (Launcher e Configurações). */
export const DIFERENCAS: { aspecto: string; simplificado: string; avancado: string }[] = [
  { aspecto: "Menu", simplificado: "7 itens do dia a dia + o que você fixar", avancado: "Todos os módulos, por atividade" },
  { aspecto: "Início", simplificado: "Próximo caso, fixados e recentes", avancado: "Casos, pendências, atividade e conexões" },
  { aspecto: "Ferramentas", simplificado: "Num hub, a um clique", avancado: "Direto no menu" },
  { aspecto: "Detalhes técnicos", simplificado: "Só o essencial", avancado: "Na barra de status e na análise" },
];

/**
 * Menu do modo simplificado: lista curta, sem grupos. A ordem segue o dia do N1: começar, analisar,
 * levar ao N2, integrar pedido, responder, consultar; "Ferramentas" abre o resto.
 */
export const MENU_SIMPLIFICADO = ["dashboard", "analysis", "n2", "orders", "tools/templates", "knowledge", "tools"] as const;

/** O hub "Ferramentas e módulos": todas as telas que não estão no menu simplificado, organizadas. */
export const HUB: { titulo: string; descricao: string; ids: string[] }[] = [
  { titulo: "Ferramentas do dia a dia", descricao: "Utilitários para as tarefas repetitivas do atendimento.", ids: ["tools/templates", "tools/orders", "tools/sheets", "tools/errors", "tools/elastic"] },
  { titulo: "Plugg.to", descricao: "Pedidos, APIs e o estado da plataforma.", ids: ["orders", "queries", "status"] },
  { titulo: "Acompanhamento", descricao: "Temas do dia e a base de conhecimento do time.", ids: ["diagnostics", "knowledge"] },
  { titulo: "Sistema", descricao: "Integrações e preferências do aplicativo.", ids: ["connections", "settings"] },
];

/** Se a tela aparece no menu lateral do modo (no avançado: toda tela com grupo). */
export function noMenu(modo: Modo, id: string, grupo?: string): boolean {
  if (modo === "simplificado") return (MENU_SIMPLIFICADO as readonly string[]).includes(id);
  return !!grupo;
}

/**
 * Telas sem caminho de acesso pela navegação do modo (nem no menu, nem no hub do simplificado).
 * Deve ser sempre vazio: é o que garante que o modo não remove funcionalidade.
 */
export function telasSemAcesso(modo: Modo, rotas: { id: string; grupo?: string }[]): string[] {
  const noHub = new Set(HUB.flatMap((h) => h.ids));
  return rotas
    .filter((r) => r.id !== "tools")
    .filter((r) => !noMenu(modo, r.id, r.grupo) && !(modo === "simplificado" && noHub.has(r.id)))
    .map((r) => r.id);
}
