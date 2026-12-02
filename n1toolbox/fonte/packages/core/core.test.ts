import { describe, expect, test } from "bun:test";
import { formatOrders } from "./order-formatter";
import { extractVariables, renderTemplate } from "./templates";
import { parseCsv, validateSheet, type SheetModel } from "./sheet-validator";

describe("formatador de pedidos", () => {
  test("exemplo do briefing", () => {
    expect(formatOrders("290312093\n34021040\nML00289524-F1", { removeDuplicates: false }).output)
      .toBe("290312093|34021040|ML00289524-F1");
  });
  test("separadores mistos e espaços", () => {
    expect(formatOrders("  a1 , b2;c3\t d4\r\n\ne5  ", { removeDuplicates: false }).output).toBe("a1|b2|c3|d4|e5");
  });
  test("remove duplicados mantendo ordem", () => {
    const r = formatOrders("1\n2\n1\n3\n2", { removeDuplicates: true });
    expect(r.output).toBe("1|2|3");
    expect(r.duplicatesRemoved).toBe(2);
  });
  test("preserva caixa e hífens", () => {
    expect(formatOrders("ml-01 ML-01", { removeDuplicates: true }).output).toBe("ml-01|ML-01");
  });
});

describe("templates", () => {
  test("variáveis e renderização", () => {
    const body = "Olá {{nome_cliente}}, pedido {{ pedido }}. {{nome_cliente}}";
    expect(extractVariables(body)).toEqual(["nome_cliente", "pedido"]);
    expect(renderTemplate(body, { nome_cliente: "Ana" })).toBe("Olá Ana, pedido {{ pedido }}. Ana");
  });
});

describe("validador de planilhas", () => {
  // Modelo FICTÍCIO apenas para teste do motor
  const model: SheetModel = {
    id: "t", name: "Teste", version: 1, caseSensitiveHeaders: false,
    columns: [
      { header: "sku", required: true, allowEmpty: false, type: "text" },
      { header: "estoque", required: true, allowEmpty: false, type: "integer" },
      { header: "preco", required: false, allowEmpty: true, type: "decimal" },
    ],
  };
  test("detecta problemas com linha e coluna", () => {
    const data = parseCsv('SKU;estoque;extra\nA1;10;x\n;abc;y\n"B;2";5;z\n');
    const r = validateSheet(data, model);
    expect(r.requiredColumns).toBe(true);
    expect(r.unknownColumns).toBe(1);
    expect(r.emptyCells).toBe(1);
    expect(r.dataFormat).toBe(false);
    const fmt = r.issues.find((i) => i.kind === "invalid_format")!;
    expect([fmt.row, fmt.columnLetter, fmt.value]).toEqual([3, "B", "abc"]);
    expect(data.rows[2][0]).toBe("B;2");
  });
  test("coluna obrigatória ausente", () => {
    const r = validateSheet(parseCsv("sku,preco\nA,1.5"), model);
    expect(r.requiredColumns).toBe(false);
  });
});

import { extrairPedidos, montarUrl, ROTAS_PADRAO, idsDaRota } from "./order-integration";
describe("integração de pedidos (paridade com SyncHub)", () => {
  test("extrai pedidos como o SyncHub", () => {
    expect(extrairPedidos("Pedido\tTotal\n2000001234567890\t10\n702-1234567-1234567, -240115ABCDEF12-\n2000001234567890"))
      .toEqual(["2000001234567890", "10", "702-1234567-1234567", "240115ABCDEF12"]);
  });
  test("monta URL com IDs codificados", () => {
    const base = ROTAS_PADRAO["Mercado Livre"].pedido!;
    expect(idsDaRota(base)).toEqual(["{store_id}"]);
    expect(montarUrl(base, { "{store_id}": "55" }, "A B")).toBe("https://mercadolivre.plugg.to/mercadolivre/getOneOrder/55/A%20B");
  });
});

import { headerKey, modelMatchScore } from "./sheet-validator";
import { OFFICIAL_SHEET_MODELS } from "../../apps/web/src/data/official-sheet-models";
describe("modelos oficiais", () => {
  const produtos = OFFICIAL_SHEET_MODELS.find((m) => m.id === "oficial-produtos")!;
  const precos = OFFICIAL_SHEET_MODELS.find((m) => m.id === "oficial-tabela-precos")!;
  test("headerKey ignora texto entre parênteses", () => {
    expect(headerKey("sku (*)")).toBe("sku");
    expect(headerKey("pricetable_0_action ( decrease, increase ou  overwrite)")).toBe("pricetable_0_action");
  });
  test("identifica o modelo pela planilha", () => {
    const headers = ["sku", "price", "special_price", "pricetable_0_code", "pricetable_0_action"];
    const melhor = [...OFFICIAL_SHEET_MODELS].sort((a, b) => modelMatchScore(headers, b) - modelMatchScore(headers, a))[0];
    expect(melhor.id).toBe("oficial-tabela-precos");
  });
  test("produtos: obrigatórias (*) e cabeçalho sem (*) é aceito com aviso", () => {
    const r = validateSheet({ fileName: "x", headers: ["sku", "name (*)", "price (*)", "cor"], rows: [["A1", "", "10", "azul"]] }, produtos);
    expect(r.requiredColumns).toBe(false); // falta quantity
    expect(r.issues.find((i) => i.kind === "missing_column")?.column).toBe("quantity (*)");
    expect(r.headerVariations).toBe(1);   // "sku" sem "(*)"
    expect(r.unknownColumns).toBe(1);     // "cor"
    expect(r.emptyCells).toBe(1);         // name vazio
  });
  test("tabela de preços: action só aceita decrease, increase ou overwrite", () => {
    const h = ["sku", "pricetable_0_code", "pricetable_0_action ( decrease, increase ou  overwrite)", "pricetable_2_action"];
    const r = validateSheet({ fileName: "x", headers: h, rows: [["A1", "T1", "overwrite", "aumentar"]] }, precos);
    expect(r.issues.filter((i) => i.kind === "invalid_format").map((i) => i.value)).toEqual(["aumentar"]);
    expect(r.headerVariations).toBe(0);
  });
});

import { redactSecrets, splitDocument, extractChannelTemplates, searchKb } from "./knowledge";
describe("base de conhecimento", () => {
  test("oculta senhas e tokens", () => {
    const r = redactSecrets("Host: 10.1.0.1\nUser: root\nPass: Abc@2020#X\nPassword: outra#senha\nSenha: 123456\nLink para reset: token do banco");
    expect(r.count).toBe(3);
    expect(r.text).not.toContain("Abc@2020#X");
    expect(r.text).not.toContain("outra#senha");
    expect(r.text).toContain("token do banco");
  });
  const paras = [
    { text: "Direcionamento de Chamados", heading: 0, bold: true },
    { text: "Pedidos e etiquetas vão para a fila N2.", heading: 0, bold: false },
    { text: "Conexões do Banco", heading: 0, bold: true },
    { text: "Host: 10.0.0.1 — User: root\nPassword: segredo123", heading: 0, bold: false },
    { text: "Para continuarmos com a integração de seu canal Carrefour, serão necessárias algumas informações:", heading: 0, bold: false },
    { text: "Chave da API", heading: 0, bold: false },
    { text: "Fico no aguardo das informações citadas acima!", heading: 0, bold: false },
  ];
  test("divide em artigos e oculta segredos", () => {
    const arts = splitDocument(paras, "Doc", () => Math.random().toString(36));
    expect(arts.map((a) => a.title)).toEqual(["Direcionamento de Chamados", "Conexões do Banco", "Dados para integração — Carrefour"]);
    expect(arts[1].body).not.toContain("segredo123");
    expect(arts[1].redacted).toBe(1);
    expect(searchKb(arts, "fila n2")[0].article.title).toBe("Direcionamento de Chamados");
  });
  test("títulos que são frases (um por campo da tela) entram no artigo do tópico", () => {
    const arts = splitDocument([
      { text: "Filtros da tela de Pedidos", heading: 2, bold: false },
      { text: "A tela de pedidos tem vários filtros para localizar pedidos rapidamente.", heading: 0, bold: false },
      { text: "No campo “Data”, permite consultar pedidos dentro de um período específico.", heading: 3, bold: false },
      { text: "Escolha o início e o fim.", heading: 0, bold: false },
      { text: "No campo “Tipos de Pagamento”, Filtra pedidos conforme a forma de pagamento utilizada pelo comprador.", heading: 3, bold: false },
    ], "Doc", () => "x");
    expect(arts.map((a) => a.title)).toEqual(["Filtros da tela de Pedidos"]);
    expect(arts[0].body).toContain("Tipos de Pagamento");
  });
  test("documento com títulos de estilo: negrito no meio não quebra e cada seção fica com o seu conteúdo", () => {
    const arts = splitDocument([
      { text: "Magalu", heading: 1, bold: true },
      { text: "Erro na migração para API V3", heading: 2, bold: true },
      { text: "Quando o seller migrar e der erro, confira o token.", heading: 0, bold: false },
      { text: "Atenção:", heading: 0, bold: true },
      { text: "Reenvie o produto", heading: 0, bold: false, list: true },
      { text: "Tabela de medidas", heading: 2, bold: true },
      { text: "Selecione o tipo de arquivo e envie a tabela.", heading: 0, bold: false },
      { text: "Sellers", heading: 1, bold: true },
      { text: "Loja Exemplo | 1", heading: 0, bold: false, table: true },
    ], "Doc", () => "z");
    expect(arts.map((a) => a.title)).toEqual(["Magalu — Erro na migração para API V3", "Magalu — Tabela de medidas", "Sellers"]);
    expect(arts[0].body).toBe("Quando o seller migrar e der erro, confira o token.\nAtenção:\n• Reenvie o produto");
    expect(arts[1].body).not.toContain("Loja Exemplo");
  });
  test("busca não traz artigo que só bate num termo genérico", () => {
    const arts = splitDocument(paras, "Doc", () => "y");
    expect(searchKb(arts, "estoque mercado livre anuncio pedidos sincronizacao").length).toBe(0);
  });
  test("passos numerados ficam no mesmo artigo", () => {
    const arts = splitDocument([
      { text: "Como trocar os meios logísticos", heading: 1, bold: false },
      { text: "Para realizar a troca, siga os passos:", heading: 0, bold: false },
      { text: "1. Acesse as configurações", heading: 3, bold: false },
      { text: "Clique no seu nome.", heading: 0, bold: false },
      { text: "2. Acesse as opções de frete", heading: 0, bold: true },
      { text: "No menu, acesse Opções de Frete.", heading: 0, bold: false },
    ], "Doc", () => "x");
    expect(arts).toHaveLength(1);
    expect(arts[0].body).toContain("2. Acesse as opções de frete");
  });
  test("extrai templates de integração por canal", () => {
    const t = extractChannelTemplates(paras);
    expect(t[0].title).toBe("Dados para integração — Carrefour");
    expect(t[0].body).toContain("• Chave da API");
  });
});

import { separarTextoN2 } from "./n2-texto";
describe("texto livre da validação N2", () => {
  test("sem rótulos: classifica as frases", () => {
    const r = separarTextoN2("Seller 4521 relata que as notas do Mercado Livre não integram desde ontem. As notas deveriam integrar em até 1 hora. Verifiquei no Kibana o pedido 2000012345678 e a API retornou erro 400. https://kibana.exemplo/app/discover#/x");
    expect(r.acontecendo).toContain("não integram");
    expect(r.esperado).toContain("deveriam integrar");
    expect(r.analisado).toContain("Verifiquei no Kibana");
    expect(r.pedidos).toBe("2000012345678");
    expect(r.seller).toBe("4521");
    expect(r.canal).toBe("Mercado Livre");
    expect(r.links).toEqual([{ tipo: "kibana", valor: "https://kibana.exemplo/app/discover#/x" }]);
  });
  test("com rótulos: cada trecho vai para o seu campo", () => {
    const r = separarTextoN2("Problema: estoque não atualiza na Shopee\nque é o caso do SKU: ABC-123\nEsperado: estoque igual ao do ERP\nAnálise: consultei o banco e o estoque está 10");
    expect(r.acontecendo).toBe("estoque não atualiza na Shopee\nque é o caso do SKU: ABC-123");
    expect(r.esperado).toBe("estoque igual ao do ERP");
    expect(r.analisado).toBe("consultei o banco e o estoque está 10");
    expect(r.pedidos).toBe("ABC-123");
    expect(r.canal).toBe("Shopee");
  });
});

import { buscarCasosBase, idDoRelatorio, lerRelatorioCsv, lerRelatorioLinhas } from "./casos-base";
describe("base de casos por relatório do Salesforce", () => {
  const csv = '"Número do caso","Assunto","Descrição","Status","Unidade de Negócio","Solução"\n'
    + '"00123","Notas da Shopee não integram","Notas fiscais emitidas não sobem para a Shopee","Resolvido","PLUGG.TO","Reprocessar a fila de notas"\n'
    + '"00124","Estoque Magalu divergente","Estoque não atualiza","Em andamento","PLUGG.TO",""\n'
    + '"00125","Notas da Shopee","outro time","Resolvido","LINX",""\n'
    + '\n"Relatório de casos"\n"Copyright (c) 2000-2026 salesforce.com, inc."\n';
  test("lê o CSV, ignora rodapé e outras unidades", () => {
    const r = lerRelatorioCsv(csv);
    expect(r.casos.map((c) => c.numero)).toEqual(["00123", "00124"]);
    expect(r.outrasUnidades).toBe(1);
    expect(r.casos[0].solucao).toEqual(["Solução: Reprocessar a fila de notas"]);
  });
  test("acha o caso parecido e ignora o chamado atual", () => {
    const { casos } = lerRelatorioCsv(csv);
    expect(buscarCasosBase(casos, "notas shopee integram")[0].caso.numero).toBe("00123");
    expect(buscarCasosBase(casos, "notas shopee integram", "00123").length).toBe(0);
  });
  test("planilha com título antes do cabeçalho", () => {
    const r = lerRelatorioLinhas([["Casos PLUGG.TO"], ["Filtrado por: Unidade"], [], ["Número do caso", "Assunto", "Status"], ["777", "Pedido não integra", "Novo"]]);
    expect(r.casos.map((c) => c.numero)).toEqual(["777"]);
  });
  test("ID do relatório a partir do link", () => {
    expect(idDoRelatorio("https://x.lightning.force.com/lightning/r/Report/00O5f000004ABCDEAZ/view")).toBe("00O5f000004ABCDEAZ");
  });
});

import { ranquearPorTema, temaDoChamado, termosJira } from "./tema-chamado";
describe("tema do chamado (Jira)", () => {
  const texto = "A integração dos pedidos está com problema. As notas da Amazon, Shopee e Mercado Livre foram emitidas e várias notas não integraram.";
  test("assunto principal é nota fiscal e os canais são reconhecidos", () => {
    const t = temaDoChamado(texto);
    expect(t.assuntos[0].nome).toBe("Nota fiscal");
    expect(t.canais.map((c) => c.nome).sort()).toEqual(["Amazon", "Mercado Livre", "Shopee"]);
    expect(termosJira(t, "notas integracao pedidos").split(" ").slice(0, 2)).toEqual(["fiscal", "nota"]);
  });
  test("issues fora do tema são cortadas", () => {
    const issues = [
      "[MERCADO LIVRE]- Lentidão na integração de pedidos",
      "[Shopee] - Envio de dados fiscais no momento que voltamos para faturado não está ocorrendo",
      "[Mercado Livre]Pedidos não integrados",
      "[MERCADOLIVRE] - NF não é enviada e etiqueta não é liberada",
      "[Mercado Livre] Editor de Famílias e Associação de Condição de Venda a User Products",
      "[Amazon] Nota fiscal não sobe para o marketplace",
      "[Netshoes] Erro de estoque",
    ].map((titulo) => ({ titulo }));
    const r = ranquearPorTema(issues, temaDoChamado(texto), "notas integracao pedidos").map((i) => i.titulo);
    expect(r.length).toBe(3);
    expect(r.some((x) => /Editor|Lentid|estoque/.test(x))).toBe(false);
  });
});

import { classificar, diaDoCaso, juntarCasos, painelRecorrencias, temaDoCaso, canalDoCaso, ultimosDias } from "./recorrencias";

describe("recorrências", () => {
  test("tema pelo assunto", () => {
    expect(temaDoCaso("Pedido não integrado Shopee").id).toBe("pedido-nao-integrado");
    expect(temaDoCaso("Pedidos não estão chegando no ERP").id).toBe("pedido-nao-integrado");
    expect(temaDoCaso("NF-e rejeitada no Mercado Livre").id).toBe("nota-fiscal");
    expect(temaDoCaso("Estoque divergente").id).toBe("estoque");
    expect(temaDoCaso("Token expirado Amazon").id).toBe("conexao");
    expect(temaDoCaso("Dúvida", "o anúncio não aparece publicado").id).toBe("anuncio");
    expect(temaDoCaso("Olá", "bom dia").id).toBe("outros");
  });
  test("canal", () => {
    expect(canalDoCaso("Pedido Mercado Livre")).toBe("Mercado Livre");
    expect(canalDoCaso("magazine luiza")).toBe("Magalu");
    expect(canalDoCaso("nada")).toBe("");
  });
  test("datas do Salesforce", () => {
    expect(diaDoCaso("02/12/2026 10:31")).toBe("2026-12-02");
    expect(diaDoCaso("2/1/2026")).toBe("2026-01-02");
    expect(diaDoCaso("2026-12-02")).toBe("2026-12-02");
    expect(diaDoCaso("")).toBe("");
    expect(ultimosDias("2026-03-01", 3)).toEqual(["2026-02-27", "2026-02-28", "2026-03-01"]);
  });
  test("painel: casos de hoje por tema e pico", () => {
    const c = (numero: string, assunto: string, abertura: string, conta = "Loja A") =>
      ({ numero, assunto, descricao: "", status: "Novo", conta, abertura, origem: "base" as const });
    const base = [
      c("1", "Pedido não integrado Shopee", "02/12/2026 09:00"),
      c("2", "Pedido não integrado Magalu", "02/12/2026 10:00"),
      c("3", "Pedidos não estão integrando", "02/12/2026 11:00", "Loja B"),
      c("4", "Estoque divergente", "01/12/2026 11:00"),
      c("5", "Nota fiscal rejeitada", "20/11/2026 11:00"),
      c("6", "antigo", "01/01/2020"),
    ];
    const todos = juntarCasos(base, [{ ...c("3", "duplicado", "02/12/2026"), origem: "analise" }, { ...c("9", "Estoque zerado", "02/12/2026 12:00"), origem: "analise" }]);
    expect(todos.length).toBe(7);
    const p = painelRecorrencias(classificar(todos), "2026-12-02");
    expect(p.hoje).toBe(4);
    expect(p.temas[0]).toMatchObject({ id: "pedido-nao-integrado", hoje: 3, pico: true });
    expect(p.temas.find((t) => t.id === "estoque")).toMatchObject({ hoje: 1, periodo: 2, pico: false });
    expect(p.porDia.at(-1)).toBe(4);
    expect(p.semana).toBe(5);
    expect(p.contasSemana[0]).toEqual({ nome: "Loja A", n: 4 });
  });
});

import { lerRelatorioLinhas as lerLinhasRel } from "./casos-base";
test("relatório sem coluna de ID: pega o ID do caso de qualquer célula", () => {
  const r = lerLinhasRel([["Assunto", "Link", "Status"], ["Erro X", "500AB00000Cdefg", "Fechado"]]);
  expect(r.casos[0].id).toBe("500AB00000Cdefg");
});

import { solucaoDoFeed } from "./solucao-feed";
test("solução do feed: resposta mais recente do responsável, sem cabeçalho e sem citação", () => {
  const r = solucaoDoFeed([
    { autor: "Cliente Exemplo", data: "10/11", corpo: "Obrigado, mas ainda não funcionou no nosso painel de produtos." },
    { autor: "Analista Um", data: "09/11", corpo: "Para: cliente@exemplo.com\nOlá! Crie o atributo size_chart no produto com o link da imagem e reenvie.\nEm 08/11/2026 Cliente escreveu:\ntexto antigo" },
    { autor: "Sistema", data: "11/11", corpo: "Resolução do caso concluída com sucesso no sistema." },
  ], "Analista Um");
  expect(r?.item.autor).toBe("Analista Um");
  expect(r?.texto).toBe("Olá! Crie o atributo size_chart no produto com o link da imagem e reenvie.");
});

import { afinidadeTema } from "./tema-chamado";
test("afinidade do caso parecido com o tema do chamado", () => {
  const tema = temaDoChamado("Pedidos entregues na Shopee não atualizam o status", "Atualização de status de pedidos - Shopee");
  expect(afinidadeTema(tema, "Falta de atualização de status de pedidos entregues na Shopee").pontos).toBeGreaterThan(0);
  expect(afinidadeTema(tema, "Pedidos com status travado na Netshoes").outroCanal).toBe(true);
});
