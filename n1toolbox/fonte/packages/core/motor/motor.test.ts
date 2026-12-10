/**
 * Cenários obrigatórios do Motor de Investigação (dados fictícios). Cada teste roda o orquestrador de ponta a
 * ponta com coletores falsos e confere coleta, evidências, rastreabilidade e honestidade das conclusões —
 * não só se "saiu texto".
 */
import { describe, expect, test } from "bun:test";
import { buscarConhecimento, casosAnteriores, registrarConclusao, registrarInvestigacao } from "./conhecimento";
import { assinatura, type CasoAnterior } from "./correlacao";
import { extrairEvidencias } from "./evidencias";
import { gerarComIA, pacoteIA, validarRespostaIA } from "./ia";
import type { InvestigacaoMotor } from "./modelo";
import type { CasoSalesforceBruto, JiraBruto } from "./normalizador";
import { identificarPlataforma, investigar, type Coletores } from "./orquestrador";
import { catalogoRegras } from "./regras";

const FIXO = () => new Date("2026-12-10T12:00:00Z");

const caso = (extra: Partial<CasoSalesforceBruto> = {}): CasoSalesforceBruto => ({
  id: "500AA00000ABCDEFGH", numero: "00098765", url: "https://exemplo.lightning.force.com/lightning/r/Case/500AA00000ABCDEFGH/view",
  assunto: "Pedidos do Mercado Livre não integram", status: "Em atendimento", prioridade: "Alta", responsavel: "Analista Teste",
  descricao: "Desde 09/12/2026 às 10:15 os pedidos do Mercado Livre não integram. Pedido 2000004567891234. O log mostra HTTP 500 no POST /api/v1/orders.",
  campos: { "Data/Hora de abertura": "09/12/2026 10:20", "Data da última modificação": "10/12/2026 08:00", Tipo: "Integração", "Bug relacionado": "https://jira.linx.com.br/browse/PLUGG-123" },
  comentarios: ["Analista N1 · 09/12/2026 11:00\nReprocessei o pedido e continua com erro."],
  ...extra,
});

const issue = (key: string, extra: Partial<JiraBruto> = {}): JiraBruto => ({
  key, titulo: "Erro 500 ao integrar pedidos do Mercado Livre", status: "Em Desenvolvimento", categoriaStatus: "indeterminate",
  descricao: "OrderSync devolve 500 no POST /api/v1/orders", prioridade: "Alta", responsavel: "Dev", labels: ["mercadolivre"], componentes: ["OrderSync"],
  criado: "2026-12-08T10:00:00Z", atualizado: "2026-12-09T15:00:00Z", comentarios: [{ autor: "Dev", data: "2026-12-09", texto: "Investigando." }],
  links: [], versoes: [], url: `https://jira.linx.com.br/browse/${key}`, ...extra,
});

const anterior = (extra: Partial<CasoAnterior> = {}): CasoAnterior => ({
  id: "mant1", chamado: "00011111", data: "2026-11-20", problema: "Atraso de estoque", diagnostico: "Fila de estoque", solucao: "", resultado: "",
  assinatura: assinatura(extrairEvidencias([{ fonte: "salesforce", registro: "00011111", campo: "descricao", texto: "Integração de estoque da Shopee com atraso" }])),
  ...extra,
});

type Opc = Partial<Coletores> & { sf?: CasoSalesforceBruto; jira?: Record<string, JiraBruto>; hist?: CasoAnterior[] };
function coletores(o: Opc = {}): Coletores & { salvos: InvestigacaoMotor[] } {
  const salvos: InvestigacaoMotor[] = [];
  const { sf, jira, hist, ...resto } = o;
  return {
    extensao: async () => ({ conectada: true }),
    salesforce: async () => sf ?? caso(),
    jiraIssue: async (k) => { const j = (jira ?? { "PLUGG-123": issue("PLUGG-123") })[k]; if (!j) throw new Error("O Jira respondeu 404."); return j; },
    jiraBuscar: async () => [],
    historico: async () => hist ?? [anterior()],
    salvar: async (inv) => { salvos.push(inv); },
    ...resto,
    salvos,
  };
}

const etapa = (inv: InvestigacaoMotor, id: string) => inv.etapas.find((e) => e.id === id)!;

describe("identificação do chamado", () => {
  test("número, ID do Case, URL e chave do Jira", () => {
    expect(identificarPlataforma("00098765")).toEqual({ plataforma: "salesforce", numero: "00098765" });
    expect(identificarPlataforma("https://x.lightning.force.com/lightning/r/Case/500AA00000ABCDEFGH/view").id).toBe("500AA00000ABCDEFGH");
    expect(identificarPlataforma("PLUGG-123")).toEqual({ plataforma: "jira", key: "PLUGG-123" });
    expect(identificarPlataforma("bom dia").plataforma).toBe("desconhecida");
  });
});

describe("cenários obrigatórios", () => {
  test("1. chamado completo: coleta, evidências, relação explícita com o Jira, hipóteses e respostas", async () => {
    const c = coletores();
    const inv = await investigar("00098765", c, { agora: FIXO });
    expect(inv.etapas.filter((e) => e.estado !== "concluida")).toEqual([]);
    expect(inv.estado).toBe("concluida");
    expect(inv.chamado).toBe("00098765");
    const http = inv.evidencias.find((e) => e.valor === "HTTP 500" && e.fonte === "salesforce")!;
    expect(http).toMatchObject({ fonte: "salesforce", campo: "descricao" });
    expect(inv.evidencias.some((e) => e.tipo === "endpoint" && e.valor === "POST /api/v1/orders")).toBe(true);
    expect(inv.evidencias.some((e) => e.tipo === "pedido" && e.valor === "2000004567891234")).toBe(true);
    const rel = inv.relacoes.find((r) => r.para === "PLUGG-123")!;
    expect(rel).toMatchObject({ origem: "link_explicito", confirmada: true, status: "Em Desenvolvimento" });
    const ids = inv.diagnostico.hipoteses.map((h) => h.id);
    expect(ids).toContain("falha_interna");
    expect(ids).toContain("bug_conhecido");
    expect(inv.diagnostico.hipoteses.find((h) => h.id === "falha_interna")!.evidencias).toContain(http.id);
    expect(inv.diagnostico.situacao).not.toBe("confirmada");
    expect(inv.procedimentos.length).toBeGreaterThan(0);
    expect(c.salvos).toHaveLength(1);
    expect(inv.coberturas[0].obtidos).toEqual(expect.arrayContaining(["número", "assunto", "descrição", "status", "prioridade"]));
  });

  test("2. descrição incompleta: diagnóstico sem dados e resposta pede as informações", async () => {
    const inv = await investigar("00000001", coletores({ sf: { numero: "00000001", assunto: "Ajuda", status: "Novo" } }), { agora: FIXO });
    expect(inv.coberturas[0].incompleta).toBe(true);
    expect(inv.diagnostico.situacao).toBe("sem_dados");
    expect(inv.diagnostico.hipoteses).toHaveLength(0);
    expect(inv.respostas.cliente).toMatch(/pedimos que nos envie/i);
    expect(inv.estado).toBe("parcial");
  });

  test("3. chamado com código HTTP 401: hipótese de autenticação, nunca diagnóstico definitivo", async () => {
    const sf = caso({ descricao: "Ao consultar o pedido 2000001111222233 a API do canal retorna HTTP 401 Unauthorized desde ontem.", campos: {} });
    const inv = await investigar("00098765", coletores({ sf }), { agora: FIXO });
    const h = inv.diagnostico.hipoteses[0];
    expect(h.id).toBe("autenticacao");
    expect(h.confianca).toBeLessThanOrEqual(0.85);
    expect(h.texto).toMatch(/^Possível/);
    expect(inv.respostas.cliente).toMatch(/autorizar novamente/);
  });

  test("4. stack trace: exceção, frames, alvos de código e leitura estática do trecho anexado", async () => {
    const sf = caso({ campos: {}, descricao: `Erro ao importar pedido.
java.lang.NullPointerException: Cannot invoke "Buyer.getDocument()" because "buyer" is null
\tat com.plugg.orders.OrderMapper.map(OrderMapper.java:3)
\tat com.plugg.orders.OrderService.process(OrderService.java:142)` });
    const semFonte = await investigar("00098765", coletores({ sf }), { agora: FIXO });
    expect(semFonte.diagnostico.hipoteses.some((h) => h.id === "dado_nulo")).toBe(true);
    expect(semFonte.codigo.situacao).toBe("sem_fonte");
    expect(semFonte.codigo.alvos[0]).toMatchObject({ classe: "com.plugg.orders.OrderMapper", metodo: "map", linha: 3 });
    expect(semFonte.diagnostico.encaminharN2.recomendado).toBe(true);

    const trecho = "public class OrderMapper {\n  public Order map(Pedido p) {\n    String doc = p.buyer.getDocument();\n    return new Order(doc);\n  }\n}";
    const comFonte = await investigar("00098765", coletores({ sf }), { agora: FIXO, anexos: [{ nome: "OrderMapper.java", conteudo: trecho }] });
    expect(comFonte.codigo.situacao).toBe("analisado");
    expect(comFonte.codigo.observacoes.some((o) => o.tipo === "ponto_falha" && o.observacao.includes("getDocument"))).toBe(true);
    expect(comFonte.codigo.observacoes.some((o) => o.tipo === "nulo")).toBe(true);
    expect(comFonte.codigo.detalhe).toMatch(/não foi executado/);
  });

  test("5. referência ao Jira em comentário: relação confirmada com origem 'referência em comentário'", async () => {
    const sf = caso({ campos: {}, comentarios: ["N2 · 09/12/2026 15:00\nIsso é o bug PLUGG-777, já corrigido."] });
    const jira = { "PLUGG-777": issue("PLUGG-777", { status: "Done", categoriaStatus: "done", versoes: ["2026.12.3"] }) };
    const inv = await investigar("00098765", coletores({ sf, jira }), { agora: FIXO });
    const r = inv.relacoes.find((x) => x.para === "PLUGG-777")!;
    expect(r).toMatchObject({ origem: "referencia_comentario", confirmada: true });
    expect(inv.regras.some((x) => x.regra === "JIRA-RESOLVIDO")).toBe(true);
    expect(inv.diagnostico.hipoteses.find((h) => h.id === "reincidencia")!.verificar.join(" ")).toContain("2026.12.3");
  });

  test("6. sem issue relacionada: nada confirmado; sugestões sem semelhança são descartadas", async () => {
    const sf = caso({ campos: {} });
    const c = coletores({ sf, jiraBuscar: async () => [{ key: "PLUGG-9", titulo: "Ajuste de layout do painel financeiro", status: "Open" }, { key: "PLUGG-10", titulo: "Pedidos Mercado Livre não integram com erro 500", status: "Open" }] });
    const inv = await investigar("00098765", c, { agora: FIXO });
    expect(inv.relacoes.filter((r) => r.confirmada)).toHaveLength(0);
    expect(inv.relacoes.map((r) => r.para)).toEqual(["PLUGG-10"]);
    expect(inv.relacoes[0]).toMatchObject({ origem: "sugerida", confirmada: false });
    expect(inv.regras.some((r) => r.regra === "JIRA-ABERTO")).toBe(false);
    expect(inv.respostas.n2).toContain("SUGERIDA pelo sistema (não confirmada)");
  });

  test("7. Jira indisponível: a investigação do Salesforce continua e fica parcial", async () => {
    const c = coletores({ jiraIssue: async () => { throw new Error("O Jira respondeu 503."); }, jiraBuscar: async () => { throw new Error("O Jira respondeu 503."); } });
    const inv = await investigar("00098765", c, { agora: FIXO });
    expect(inv.estado).toBe("parcial");
    expect(["parcial", "falhou"]).toContain(etapa(inv, "relacionados").estado);
    expect(etapa(inv, "relacionados").detalhe).toMatch(/seguiu sem ele/);
    expect(inv.evidencias.some((e) => e.valor === "HTTP 500")).toBe(true);
    expect(inv.diagnostico.hipoteses.length).toBeGreaterThan(0);
    expect(inv.respostas.n2.length).toBeGreaterThan(100);
    expect(inv.avisos.join(" ")).toMatch(/Jira/);
    expect(c.salvos).toHaveLength(1);
  });

  test("8. extensão desconectada: aguarda o analista, não salva; com texto anexado segue parcial", async () => {
    const c = coletores({ extensao: async () => ({ conectada: false }) });
    const inv = await investigar("00098765", c, { agora: FIXO });
    expect(etapa(inv, "extensao").estado).toBe("aguardando_usuario");
    expect(etapa(inv, "coletar").estado).toBe("aguardando_usuario");
    expect(inv.estado).toBe("falhou");
    expect(c.salvos).toHaveLength(0);

    const comTexto = await investigar("00098765", coletores({ extensao: async () => ({ conectada: false }) }), { agora: FIXO, anexos: [{ nome: "log", conteudo: "2026-12-09 10:15:02 ERROR OrderSync HTTP 504 Gateway Timeout" }] });
    expect(comTexto.estado).toBe("parcial");
    expect(comTexto.diagnostico.hipoteses[0].id).toBe("indisponibilidade");
    // o número informado identifica o encaminhamento mesmo sem a coleta do chamado
    expect(comTexto.respostas.n2).toContain("Chamado 00098765");
    expect(comTexto.respostas.n2).toContain("informado; não coletado");
  });

  test("9. sessão expirada: etapa aguarda o analista com instrução de login", async () => {
    const c = coletores({ salesforce: async () => { throw new Error("O Salesforce pediu login. Entre no Salesforce neste navegador."); } });
    const inv = await investigar("00098765", c, { agora: FIXO });
    expect(etapa(inv, "coletar").estado).toBe("aguardando_usuario");
    expect(etapa(inv, "coletar").detalhe).toMatch(/Sessão .* expirada/);
    expect(inv.estado).toBe("falhou");
  });

  test("10. recorrência conhecida: correspondência exata pelo mesmo ID, com a solução anterior", async () => {
    const hist = [anterior({
      id: "mant2", chamado: "00055555", solucao: "Reautorizar a conta e reprocessar a fila de pedidos.", resultado: "Resolvido",
      assinatura: assinatura(extrairEvidencias([{ fonte: "salesforce", registro: "00055555", campo: "descricao", texto: "Pedido 2000004567891234 com HTTP 500 no POST /api/v1/orders" }])),
    })];
    const inv = await investigar("00098765", coletores({ hist }), { agora: FIXO });
    const c = inv.correspondencias[0];
    expect(c).toMatchObject({ chamado: "00055555", nivel: "exata", decisao: "pendente" });
    expect(c.motivos.join(" ")).toMatch(/mesmo ID/);
    expect(inv.regras.some((r) => r.regra === "RECORRENCIA")).toBe(true);
    expect(inv.respostas.n2).toContain("Reautorizar a conta");
    expect(inv.respostas.n2).toContain("semelhança não prova causa comum");
  });

  test("11. problemas semelhantes sem relação causal: correspondência fraca/provável, sem regra de recorrência", async () => {
    const hist = [anterior({ id: "mant3", chamado: "00077777", solucao: "Ajuste de cadastro",
      assinatura: assinatura(extrairEvidencias([{ fonte: "salesforce", registro: "00077777", campo: "descricao", texto: "Pedidos do Mercado Livre não integram por SKU sem estoque" }]), "Pedidos do Mercado Livre não integram", "Pedidos do Mercado Livre não integram por SKU sem estoque") })];
    const inv = await investigar("00098765", coletores({ hist }), { agora: FIXO });
    const c = inv.correspondencias.find((x) => x.chamado === "00077777")!;
    expect(["fraca", "provavel"]).toContain(c.nivel);
    expect(inv.regras.some((r) => r.regra === "RECORRENCIA")).toBe(false);
    expect(inv.diagnostico.hipoteses.some((h) => h.id === "recorrencia")).toBe(false);
  });

  test("12. dados conflitantes: chamado fechado, issue aberta e cliente dizendo que continua", async () => {
    const sf = caso({ status: "Fechado", comentarios: ["Seller · 10/12/2026 08:00\nO problema continua acontecendo."] });
    const inv = await investigar("00098765", coletores({ sf }), { agora: FIXO });
    expect(inv.diagnostico.conflitos.length).toBeGreaterThan(0);
    expect(inv.diagnostico.conflitos.join(" ")).toMatch(/Fechado/);
    expect(inv.diagnostico.situacao).not.toBe("provavel");
    expect(inv.diagnostico.proximaAcao).toMatch(/conflitantes/);
    expect(inv.respostas.cliente).not.toMatch(/Orientação:/);
  });

  test("13. análise sem causa confirmada não afirma causa; com causa registrada pelo analista, confirma", async () => {
    const inv = await investigar("00098765", coletores(), { agora: FIXO });
    expect(inv.diagnostico.situacao).not.toBe("confirmada");
    expect(inv.diagnostico.causaConfirmada).toBe("");
    expect(inv.respostas.cliente).not.toMatch(/identificamos a causa/i);
    const conf = await investigar("00098765", coletores(), { agora: FIXO, causaConfirmada: "Fila do OrderSync parada após deploy" });
    expect(conf.diagnostico.situacao).toBe("confirmada");
    expect(conf.respostas.cliente).toContain("identificamos a causa — Fila do OrderSync parada após deploy");
  });

  test("14. resposta para o cliente: estrutura completa, linguagem simples, sem IDs internos", async () => {
    const inv = await investigar("00098765", coletores(), { agora: FIXO });
    const r = inv.respostas.cliente;
    for (const parte of ["Olá,", "entendemos que", "Verificações realizadas:", "Resultado até aqui:", "Próximos passos:", "Atenciosamente,"]) expect(r).toContain(parte);
    expect(r).not.toMatch(/\[E\d+\]|HTTP \d{3}|stack|PLUGG-\d+/);
    expect(r).toMatch(/equipe técnica/);
  });

  test("15. encaminhamento N2: técnico, com evidências citadas, origem das relações e hipóteses separadas", async () => {
    const inv = await investigar("00098765", coletores(), { agora: FIXO });
    const n2 = inv.respostas.n2;
    for (const s of ["## Identificação", "## Contexto", "## Problema", "## Evidências", "## Códigos de erro", "## Logs", "## Comportamento identificado",
      "## Testes e procedimentos", "## Issues relacionadas", "## Hipóteses (NÃO confirmadas)", "## Pendências", "## Solicitação técnica"]) expect(n2).toContain(s);
    expect(n2).toMatch(/\[E\d+\] HTTP 500 — salesforce 00098765 · descricao/);
    expect(n2).toContain("PLUGG-123");
    expect(n2).toContain("origem: link explícito");
    expect(n2).toContain("Reprocessei o pedido");
  });
});

describe("controle de execução", () => {
  test("cancelamento interrompe e marca as etapas restantes", async () => {
    const ctrl = new AbortController();
    const c = coletores({ salesforce: (_a, s) => new Promise((ok, rej) => { s.addEventListener("abort", () => rej(new Error("abort"))); setTimeout(() => ok(caso()), 2000); }) });
    const p = investigar("00098765", c, { agora: FIXO, sinal: ctrl.signal });
    setTimeout(() => ctrl.abort(), 20);
    const inv = await p;
    expect(inv.estado).toBe("cancelada");
    expect(etapa(inv, "coletar").estado).toBe("cancelada");
    expect(etapa(inv, "respostas").estado).toBe("cancelada");
    expect(c.salvos).toHaveLength(0);
  });
  test("tempo-limite por etapa não trava a investigação", async () => {
    const c = coletores({ jiraIssue: () => new Promise(() => {}) });
    const inv = await investigar("00098765", c, { agora: FIXO, timeoutMs: { relacionados: 30 } });
    expect(etapa(inv, "relacionados").detalhe).toMatch(/Tempo esgotado/);
    expect(inv.estado).toBe("parcial");
    expect(inv.respostas.analista.length).toBeGreaterThan(0);
  });
  test("segredo no chamado não chega às respostas nem aos detalhes das etapas", async () => {
    const sf = caso({ descricao: "Erro HTTP 401 com Authorization: Bearer abcdefghijklmnopqrstuvwxyz123 no pedido 2000004567891234" });
    const inv = await investigar("00098765", coletores({ sf }), { agora: FIXO });
    const tudo = JSON.stringify({ e: inv.evidencias, r: inv.respostas, et: inv.etapas });
    expect(tudo).not.toContain("abcdefghijklmnopqrstuvwxyz123");
  });
  test("catálogo: toda regra tem id, nome, descrição, condições e dados necessários", () => {
    for (const r of catalogoRegras()) { expect(r.id && r.nome && r.descricao && r.condicoes).toBeTruthy(); expect(r.dados.length).toBeGreaterThan(0); }
  });
});

describe("IA (desligada por padrão) e base de conhecimento", () => {
  test("pacote estruturado e redigido; validação recusa invenção e causa não confirmada", async () => {
    const inv = await investigar("00098765", coletores(), { agora: FIXO });
    const { pacote } = pacoteIA(inv);
    expect(pacote.evidencias[0].id).toBe("E1");
    expect(validarRespostaIA("Houve HTTP 500 [E1].", pacote, "n2").valida).toBe(true);
    const ruim = validarRespostaIA("Identificamos a causa: HTTP 503 [E99] na PLUGG-999.", pacote, "n2");
    expect(ruim.valida).toBe(false);
    expect(ruim.problemas.length).toBeGreaterThanOrEqual(3);
    const r = await gerarComIA(inv, "cliente", { nome: "teste", gerar: async () => "qualquer" });
    expect(r.usado).toBe(false);
    expect(r.texto).toBe(inv.respostas.cliente);
  });
  test("versões: nova execução não apaga a anterior nem a conclusão do analista; sem duplicar o chamado", async () => {
    const inv1 = await investigar("00098765", coletores(), { agora: FIXO });
    let e = registrarInvestigacao(inv1, null, FIXO());
    e = registrarConclusao(e, { solucao: "Reprocessar após correção do OrderSync" });
    const inv2 = await investigar("00098765", coletores({ sf: caso({ campos: {}, descricao: "Agora retorna HTTP 401 Unauthorized no pedido 2000004567891234" }) }), { agora: FIXO });
    const e2 = registrarInvestigacao(inv2, e, new Date("2026-12-11T09:00:00Z"));
    expect(e2.id).toBe(e.id);
    expect(e2.versoes).toHaveLength(2);
    expect(e2.versoes[1].mudanca).toMatch(/hipótese principal mudou/);
    expect(e2.solucao).toBe("Reprocessar após correção do OrderSync");
    expect(buscarConhecimento([e2], "401", "codigo")).toHaveLength(1);
    expect(buscarConhecimento([e2], "/api/v1/orders", "endpoint")).toHaveLength(0);
    expect(buscarConhecimento([e], "/api/v1/orders", "endpoint")).toHaveLength(1);
    expect(buscarConhecimento([e], "PLUGG-123", "jira")).toHaveLength(1);
    expect(buscarConhecimento([e2], "OrderSync", "solucao")).toHaveLength(1);
    expect(casosAnteriores([e2])[0].solucao).toContain("Reprocessar");
  });
});
