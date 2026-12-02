import type { IconType } from "react-icons";
import {
  LuHouse, LuMessagesSquare, LuShieldCheck, LuBookOpen, LuZap, LuChartColumn, LuSettings,
  LuListOrdered, LuFileSpreadsheet, LuMessageSquareText, LuRefreshCw, LuDatabase, LuActivity, LuFolderSearch, LuListChecks,
} from "react-icons/lu";

export type RouteId =
  | "dashboard" | "orders" | "queries" | "analysis" | "n2" | "knowledge" | "tools" | "diagnostics" | "investigations" | "guide" | "status" | "settings"
  | "tools/orders" | "tools/sheets" | "tools/templates";

export interface ModuleDef {
  id: RouteId;
  label: string;
  description: string;
  icon: IconType;
  tag?: string;
  tone?: "blue" | "teal" | "purple" | "cyan" | "green" | "indigo";
}

export const MODULES: ModuleDef[] = [
  { id: "dashboard", label: "Dashboard", description: "", icon: LuHouse },
  { id: "orders", tone: "green", label: "Integração de Pedidos", description: "Integre pedidos nos canais (Shopee, Magalu, Mercado Livre e outros) pelo motor do SyncHub.", icon: LuRefreshCw },
  { id: "queries", tone: "indigo", label: "Consultas de API", description: "Pedidos, produtos e imagens direto nas APIs dos canais e da Plugg.to, sem Postman.", icon: LuDatabase },
  { id: "analysis", tone: "blue", label: "Análise de Chamados", description: "Receba o chamado do Salesforce e encontre casos, bugs no Jira e artigos semelhantes.", icon: LuMessagesSquare },
  { id: "n2", tone: "teal", label: "Validação para N2", description: "Monte o caso no modelo do N2 e confira os requisitos (com evidência) antes de subir.", icon: LuShieldCheck },
  { id: "knowledge", tone: "purple", label: "Base de Conhecimento", description: "Pesquise soluções, procedimentos e artigos validados pelo time.", icon: LuBookOpen },
  { id: "tools", tone: "cyan", label: "Ferramentas Rápidas", description: "Formatador de pedidos, validador de planilhas e templates de mensagens.", icon: LuZap },
  { id: "diagnostics", tone: "blue", label: "Diagnóstico e Recorrências", description: "Painel com os casos do dia e os temas que mais se repetem, com os bugs do Jira de cada tema.", icon: LuChartColumn },
  { id: "investigations", tone: "teal", label: "Investigações", description: "Junte as evidências de um chamado, com a origem de cada uma, e gere o relatório técnico para o N2.", icon: LuFolderSearch },
  { id: "guide", tone: "purple", label: "Diagnóstico guiado", description: "Siga o passo a passo do time para o canal e o tipo de problema, e leve o resultado para a investigação.", icon: LuListChecks },
  { id: "status", tone: "green", label: "Status da Plugg.to", description: "Estado dos serviços e incidentes da página oficial de status, sem abrir o navegador.", icon: LuActivity },
  { id: "settings", label: "Configurações", description: "Integrações, extensão e preferências.", icon: LuSettings },
];

export const TOOLS: ModuleDef[] = [
  { id: "tools/orders", tone: "green", label: "Formatador de Pedidos", description: "Organize listas no formato de busca do painel.", icon: LuListOrdered },
  { id: "tools/templates", tone: "teal", label: "Templates de Mensagens", description: "Busque, personalize e copie respostas.", icon: LuMessageSquareText },
  { id: "tools/sheets", tone: "green", label: "Validador de Planilhas", description: "Confira a planilha do seller contra o modelo oficial.", icon: LuFileSpreadsheet },
];

export const ALL_ROUTES = [...MODULES, ...TOOLS];
