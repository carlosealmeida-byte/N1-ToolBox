/**
 * Dados de DEMONSTRAÇÃO (fictícios): chamados, problemas recorrentes e uma investigação completa, para
 * apresentar o N1 Toolbox sem tocar em dados reais. Gerados em relação a hoje, só em memória, com números
 * "DEMO-…" e contas "Loja Exemplo …". Nunca são gravados (ver data/problemas.ts).
 */
import type { CasoPainel } from "../../../../packages/core/recorrencias";
import { diaLocal } from "../../../../packages/core/recorrencias";
import { normalizarMensagem, novoProblema, type Problema } from "../../../../packages/core/problemas";

const diasAtras = (n: number, h = 10) => { const d = new Date(); d.setDate(d.getDate() - n); d.setHours(h, 0, 0, 0); return d; };
const dia = (n: number) => diaLocal(diasAtras(n));

const MSG_NFE = "Rejeicao 539 duplicidade de NF-e";

/** [dias atrás, assunto, descrição, conta] */
const BRUTOS: [number, string, string, string][] = [
  // Shopee: token recusado, subindo nesta semana
  [0, "Pedidos da Shopee não integram", "Log: erro 401 em /api/v2/orders/882731. Error: Invalid access token for shop 4410. INVALID_TOKEN", "Loja Exemplo Alfa"],
  [0, "Shopee parou de baixar pedidos", "Retorno INVALID_TOKEN na consulta /api/v2/orders/882990", "Loja Exemplo Beta"],
  [1, "Pedido Shopee não entrou no ERP", "status code 401 INVALID_TOKEN desde ontem", "Loja Exemplo Gama"],
  [2, "Integração Shopee com falha", "INVALID_TOKEN ao sincronizar /api/v2/orders/880001", "Loja Exemplo Alfa"],
  [3, "Pedidos Shopee pendentes", "Mensagem do canal: INVALID_TOKEN", "Loja Exemplo Delta"],
  [5, "Shopee sem pedidos novos", "INVALID_TOKEN no log de integração", "Loja Exemplo Épsilon"],
  [12, "Shopee: token", "INVALID_TOKEN depois de renovar a autorização", "Loja Exemplo Zeta"],
  // Mercado Livre: mesmo tema + canal (sugestão de agrupamento)
  [1, "Pedido do Mercado Livre não integrado", "Pedido 2000012345 pago e não aparece no painel", "Loja Exemplo Eta"],
  [4, "Pedido do Mercado Livre não integrou", "Venda de ontem não chegou", "Loja Exemplo Theta"],
  [6, "Pedidos Mercado Livre não sincronizam", "Dois pedidos faltando", "Loja Exemplo Iota"],
  [9, "Pedido Mercado Livre não importado", "Pedido não entrou", "Loja Exemplo Kappa"],
  // NF-e: resolvido há 8 dias e voltou
  [20, "Nota fiscal rejeitada", `Error: ${MSG_NFE}. Seller reemitiu a nota.`, "Loja Exemplo Lambda"],
  [16, "NF-e não sobe para o canal", `Error: ${MSG_NFE}. Mesmo pedido enviado duas vezes.`, "Loja Exemplo Mu"],
  [13, "Erro na nota fiscal", `Error: ${MSG_NFE}.`, "Loja Exemplo Nu"],
  [2, "Nota fiscal voltou a rejeitar", `Error: ${MSG_NFE}. Aconteceu de novo hoje.`, "Loja Exemplo Lambda"],
  // Magalu: limite de requisições
  [3, "Erro ao enviar estoque Magalu", "HTTP 429 Too Many Requests em /api/orders/77812", "Loja Exemplo Xi"],
  [7, "Magalu recusando atualização", "status 429 em /api/orders/77100", "Loja Exemplo Omicron"],
  [10, "Magalu lento", "codigo 429 ao consultar /api/orders/76001", "Loja Exemplo Pi"],
  // ruído do dia a dia
  [0, "Dúvida sobre etiqueta de envio", "Como gerar etiqueta Flex", "Loja Exemplo Rho"],
  [0, "Estoque divergente no Amazon", "Saldo não bate", "Loja Exemplo Sigma"],
  [1, "Preço promocional não aplicado", "Promoção não refletiu", "Loja Exemplo Tau"],
  [2, "Cancelamento não refletiu", "Pedido cancelado no canal", "Loja Exemplo Upsilon"],
  [4, "Anúncio sem imagem", "Fotos não sobem", "Loja Exemplo Phi"],
  [5, "Status do pedido não atualiza", "Rastreio não aparece", "Loja Exemplo Chi"],
  [8, "Financeiro: boleto", "Segunda via do boleto", "Loja Exemplo Psi"],
  [11, "Configurar integração ERP", "Ativar hub", "Loja Exemplo Ômega"],
  [15, "Estoque zerado", "Saldo zerou", "Loja Exemplo Alfa"],
  [18, "Etiqueta não gera", "Frete não calculado", "Loja Exemplo Beta"],
  [22, "Produto sem variação", "SKU sem variação", "Loja Exemplo Gama"],
  [25, "Preço errado", "Preço divergente", "Loja Exemplo Delta"],
];

export function casosDemo(): CasoPainel[] {
  return BRUTOS.map(([n, assunto, descricao, conta], i) => ({
    numero: `DEMO-${String(101 + i).padStart(4, "0")}`, id: "", assunto, descricao, status: n <= 2 ? "Novo" : "Em andamento",
    conta, abertura: dia(n), origem: "base" as const,
  }));
}

export function problemasDemo(): Problema[] {
  const p1 = novoProblema({ titulo: "Token da Shopee recusado (INVALID_TOKEN)", descricao: "Pedidos da Shopee deixam de integrar com retorno INVALID_TOKEN.", criterios: [{ tipo: "codigo", valor: "INVALID_TOKEN" }] }, "demo-p1", diasAtras(6));
  p1.situacao = "investigando"; p1.prioridade = "alta";
  p1.proximasAcoes = "Comparar a data de renovação do token com a do primeiro erro\nPedir ao N2 o log do refresh token da Shopee";
  p1.investigacoes = ["DEMO-0101"];
  p1.notas = [
    { id: "n1", em: diasAtras(5).toISOString(), tipo: "fato", texto: "Todos os chamados citam INVALID_TOKEN e são da Shopee." },
    { id: "n2", em: diasAtras(4).toISOString(), tipo: "evidencia", texto: "Log da conta Loja Exemplo Alfa: 401 em /api/v2/orders logo após a renovação da autorização." },
    { id: "n3", em: diasAtras(3).toISOString(), tipo: "hipotese", texto: "O refresh token pode estar sendo descartado na renovação. Não confirmado." },
    { id: "n4", em: diasAtras(3).toISOString(), tipo: "status", texto: "Situação: Em investigação" },
  ];
  const p2 = novoProblema({ titulo: "Rejeição 539: duplicidade de NF-e", descricao: "Nota rejeitada por duplicidade ao reenviar o pedido.", criterios: [{ tipo: "mensagem", valor: normalizarMensagem(MSG_NFE) }] }, "demo-p2", diasAtras(19));
  p2.situacao = "resolvido"; p2.prioridade = "media"; p2.resolvidoEm = diasAtras(8).toISOString();
  p2.causaConfirmada = "Reenvio automático do pedido gerava uma segunda emissão. Corrigido pelo N2 (fictício).";
  p2.notas = [
    { id: "m1", em: diasAtras(15).toISOString(), tipo: "evidencia", texto: "Mesmo pedido com dois XML emitidos com 40 s de diferença." },
    { id: "m2", em: diasAtras(8).toISOString(), tipo: "causa", texto: "Causa confirmada pelo N2." },
    { id: "m3", em: diasAtras(8).toISOString(), tipo: "status", texto: "Situação: Resolvido" },
  ];
  const p3 = novoProblema({ titulo: "Limite de requisições no Magalu (HTTP 429)", criterios: [{ tipo: "codigo", valor: "HTTP 429" }] }, "demo-p3", diasAtras(7));
  p3.prioridade = "baixa";
  return [p1, p2, p3];
}
