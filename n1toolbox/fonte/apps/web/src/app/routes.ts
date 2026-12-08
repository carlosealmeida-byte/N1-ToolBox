import type { IconType } from "react-icons";
import {
  LuHouse, LuMessagesSquare, LuShieldCheck, LuBookOpen, LuZap, LuChartColumn, LuSettings,
  LuListOrdered, LuFileSpreadsheet, LuGitCompare, LuBug, LuMessageSquareText, LuRefreshCw, LuDatabase, LuActivity, LuPlug, LuFileSearch,
} from "react-icons/lu";

export type RouteId =
  | "dashboard" | "orders" | "queries" | "analysis" | "n2" | "knowledge" | "tools" | "diagnostics" | "status" | "settings" | "connections"
  | "tools/orders" | "tools/sheets" | "tools/templates" | "tools/compare" | "tools/errors" | "tools/elastic";

export interface ModuleDef {
  id: RouteId;
  label: string;
  description: string;
  icon: IconType;
  tag?: string;
  tone?: "blue" | "teal" | "purple" | "cyan" | "green" | "indigo";
  /** grupo do menu lateral */
  grupo?: Grupo;
}

/** Menu por atividade (Bancada, dez/2026). */
export type Grupo = "Operações" | "Plugg.to" | "Ferramentas" | "Diagnóstico" | "Sistema";
export const GRUPOS: Grupo[] = ["Operações", "Plugg.to", "Ferramentas", "Diagnóstico", "Sistema"];

export const MODULES: ModuleDef[] = [
  { id: "dashboard", grupo: "Operações", label: "Dashboard", description: "", icon: LuHouse },
  { id: "analysis", grupo: "Operações", tone: "blue", label: "Análise de chamados", description: "Analise o chamado (extensão, consulta ou digitado): diagnóstico, checklist, referências e resultado para o N2.", icon: LuMessagesSquare },
  { id: "n2", grupo: "Operações", tone: "teal", label: "Validação para N2", description: "Monte o caso no modelo do N2 e confira os requisitos (com evidência) antes de subir.", icon: LuShieldCheck },
  { id: "orders", grupo: "Plugg.to", tone: "green", label: "Integração de pedidos", description: "Integre pedidos nos canais (Shopee, Magalu, Mercado Livre e outros) pelo motor do SyncHub.", icon: LuRefreshCw },
  { id: "queries", grupo: "Plugg.to", tone: "indigo", label: "Consultas de API", description: "Pedidos, produtos e imagens direto nas APIs dos canais e da Plugg.to, sem Postman.", icon: LuDatabase },
  { id: "status", grupo: "Plugg.to", tone: "green", label: "Status da plataforma", description: "Estado dos serviços e incidentes da página oficial de status da Plugg.to, sem abrir o navegador.", icon: LuActivity },
  { id: "diagnostics", grupo: "Diagnóstico", tone: "blue", label: "Recorrências", description: "Casos do dia e os temas que mais se repetem, com os bugs do Jira de cada tema.", icon: LuChartColumn },
  { id: "knowledge", grupo: "Diagnóstico", tone: "purple", label: "Base de conhecimento", description: "Pesquise soluções, procedimentos e artigos validados pelo time.", icon: LuBookOpen },
  { id: "connections", grupo: "Sistema", label: "Conexões", description: "Estado real do motor, da extensão, do Salesforce, do Jira e do Status da Plugg.to, com o que fazer quando algo para.", icon: LuPlug },
  { id: "settings", grupo: "Sistema", label: "Configurações", description: "Aparência, perfil, extensão, token do Jira, base de casos e atualizações.", icon: LuSettings },
  // Hub antigo das ferramentas: as ferramentas agora ficam direto no menu; a rota continua abrindo.
  { id: "tools", tone: "cyan", label: "Ferramentas", description: "Formatador de pedidos, validador de planilhas e templates de mensagens.", icon: LuZap },
];

export const TOOLS: ModuleDef[] = [
  { id: "tools/elastic", grupo: "Ferramentas", tone: "indigo", label: "Busca no Elastic", description: "Escreva o que procura; o app monta a consulta e busca os logs.", icon: LuFileSearch },
  { id: "tools/sheets", grupo: "Ferramentas", tone: "green", label: "Validador de planilhas", description: "Confira a planilha do seller contra o modelo oficial.", icon: LuFileSpreadsheet },
  { id: "tools/orders", grupo: "Ferramentas", tone: "green", label: "Formatador de pedidos", description: "Organize listas no formato de busca do painel.", icon: LuListOrdered },
  { id: "tools/templates", grupo: "Ferramentas", tone: "teal", label: "Templates de mensagens", description: "Busque, personalize e copie respostas.", icon: LuMessageSquareText },
  { id: "tools/compare", grupo: "Ferramentas", tone: "blue", label: "Comparador de payloads", description: "Diferença campo a campo entre dois JSON.", icon: LuGitCompare },
  { id: "tools/errors", grupo: "Ferramentas", tone: "blue", label: "Decodificador de erros", description: "O que o erro diz, o que conferir e onde já apareceu.", icon: LuBug },
];

export const ALL_ROUTES = [...MODULES, ...TOOLS];

/** Itens do menu lateral, na ordem dos grupos. */
export const MENU: ModuleDef[] = GRUPOS.flatMap((g) => ALL_ROUTES.filter((m) => m.grupo === g));
