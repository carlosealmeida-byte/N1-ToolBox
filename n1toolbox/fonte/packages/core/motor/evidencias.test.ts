import { describe, expect, test } from "bun:test";
import { extrairEvidencias, jsonsNoTexto, linhaDoTempo } from "./evidencias";
import type { Texto } from "./modelo";
import { normalizarJira, normalizarSalesforce, situacaoIssue, textosDoRegistro } from "./normalizador";
import { redigir, redigirProfundo } from "./sensivel";

const t = (texto: string, campo = "descricao"): Texto => ({ fonte: "salesforce", registro: "00012345", campo, texto });
const valores = (texto: string, tipo: string) => extrairEvidencias([t(texto)]).filter((e) => e.tipo === tipo).map((e) => e.valor);

describe("sensivel", () => {
  test("oculta tokens, cabeçalhos, JWT, segredos em URL e JSON", () => {
    const r = redigir([
      "Authorization: Bearer abcdefghijklmnop1234",
      "token=abc123secret",
      "https://api.canal.com/v1/items?access_token=XYZ987654&id=5",
      '{"client_secret": "s3cr3tvalue", "order": "123"}',
      "jwt eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U",
    ].join("\n"));
    expect(r.texto).not.toContain("abcdefghijklmnop1234");
    expect(r.texto).not.toContain("XYZ987654");
    expect(r.texto).not.toContain("s3cr3tvalue");
    expect(r.texto).not.toContain("dozjgNry");
    expect(r.texto).toContain('"order": "123"');
    expect(r.texto).toContain("&id=5");
    expect(r.ocultados).toBeGreaterThanOrEqual(4);
  });
  test("mascara e-mail, telefone, CPF válido e cartão; preserva pedido e CNPJ", () => {
    const r = redigir("Contato joao.silva@loja.com.br, (11) 98765-4321, CPF 529.982.247-25, cartão 4111 1111 1111 1111, pedido 2000004567891234, CNPJ 12.345.678/0001-95");
    expect(r.texto).toContain("j***@loja.com.br");
    expect(r.texto).not.toContain("98765-4321");
    expect(r.texto).not.toContain("529.982.247-25");
    expect(r.texto).not.toContain("4111 1111 1111 1111");
    expect(r.texto).toContain("2000004567891234");
    expect(r.texto).toContain("12.345.678/0001-95");
  });
  test("é idempotente e redige objetos em profundidade", () => {
    const uma = redigir("senha: minhasenha123").texto;
    expect(redigir(uma).texto).toBe(uma);
    const p = redigirProfundo({ a: { password: "x1y2z3", texto: "Bearer abcdefghijklmnopqrst" } });
    expect(p.valor.a.password).toBe("[oculto]");
    expect(p.valor.a.texto).not.toContain("abcdefghijklmnopqrst");
  });
});

describe("normalizador", () => {
  test("Salesforce: campos principais, relevantes e cobertura; dados pessoais ficam de fora", () => {
    const { registro, cobertura } = normalizarSalesforce({
      id: "500000000000001AAA", numero: "00012345", assunto: "Pedido não integra", descricao: "Erro 500 ao integrar",
      status: "Em atendimento", campos: { "Telefone do contato": "11 99999-0000", "Código do erro": "ERR_ORDER_01", "Cor favorita": "azul", Prioridade: "Alta" },
      comentarios: ["Ana · 09/12/2026 10:00\nReprocessei e continua"],
    });
    expect(registro.chave).toBe("00012345");
    expect(registro.prioridade).toBe("Alta");
    expect(registro.campos["Código do erro"]).toBe("ERR_ORDER_01");
    expect(registro.campos["Telefone do contato"]).toBeUndefined();
    expect(registro.campos["Cor favorita"]).toBeUndefined();
    expect(registro.interacoes[0]).toMatchObject({ autor: "Ana", data: "09/12/2026 10:00", texto: "Reprocessei e continua" });
    expect(registro.categoriaStatus).toBe("andamento");
    expect(cobertura.obtidos).toContain("descrição");
    expect(cobertura.ausentes.some((a) => a.campo === "responsável")).toBe(true);
    expect(cobertura.ausentes.some((a) => /pessoais/.test(a.campo))).toBe(true);
  });
  test("Salesforce com descrição incompleta marca a coleta como incompleta", () => {
    const { cobertura } = normalizarSalesforce({ numero: "1", assunto: "Ajuda" });
    expect(cobertura.incompleta).toBe(true);
    expect(cobertura.ausentes.map((a) => a.campo)).toContain("descrição");
  });
  test("Jira: usa a categoria real do status e não presume nomes", () => {
    const base = { key: "PLUGG-10", titulo: "Bug", categoriaStatus: "indeterminate", criado: "2026-12-01" };
    expect(situacaoIssue(normalizarJira({ ...base, status: "Em Desenvolvimento" }).registro)).toBe("em_desenvolvimento");
    expect(situacaoIssue(normalizarJira({ ...base, status: "Fila do Time X" }).registro)).toBe("em_analise");
    expect(situacaoIssue(normalizarJira({ ...base, status: "Pronto", categoriaStatus: "done" }).registro)).toBe("resolvida");
    expect(situacaoIssue(normalizarJira({ ...base, status: "Reopened", categoriaStatus: "new" }).registro)).toBe("reaberta");
    expect(situacaoIssue(normalizarJira({ ...base, status: "Aguardando Validação" }).registro)).toBe("aguardando_validacao");
  });
  test("Jira com campos básicos (extensão antiga) fica como coleta parcial", () => {
    const { cobertura } = normalizarJira({ key: "PLUGG-1", titulo: "x", status: "Open" });
    expect(cobertura.incompleta).toBe(true);
  });
  test("textos do registro guardam o campo de origem", () => {
    const { registro } = normalizarSalesforce({ numero: "9", assunto: "A", descricao: "B", comentarios: ["C"] });
    expect(textosDoRegistro(registro).map((x) => x.campo)).toEqual(["titulo", "descricao", "comentario[1]"]);
  });
});

describe("extrator de evidências — nível 1", () => {
  test("códigos HTTP com origem e confiança", () => {
    const ev = extrairEvidencias([t("A API retornou HTTP 500 e depois status 503 Service Unavailable")]);
    const http = ev.filter((e) => e.tipo === "http_error");
    expect(http.map((e) => e.valor).sort()).toEqual(["HTTP 500", "HTTP 503"]);
    expect(http[0]).toMatchObject({ fonte: "salesforce", campo: "descricao", componente: "api" });
    expect(http[0].confianca).toBeGreaterThan(0.9);
    expect(http[0].id).toMatch(/^E\d+$/);
  });
  test("stack trace Java: exceção e frames com classe, método, arquivo e linha", () => {
    const st = `java.lang.NullPointerException: Cannot invoke "String.length()"
\tat com.plugg.orders.OrderService.process(OrderService.java:142)
\tat com.plugg.orders.OrderController.create(OrderController.java:55)`;
    const ev = extrairEvidencias([t(st)]);
    expect(ev.find((e) => e.tipo === "excecao")?.valor).toContain("java.lang.NullPointerException");
    const frames = ev.filter((e) => e.tipo === "stack_frame");
    expect(frames).toHaveLength(2);
    expect(frames[0].extra).toMatchObject({ classe: "com.plugg.orders.OrderService", metodo: "process", arquivo: "OrderService.java", linha: 142 });
  });
  test("stack trace .NET e Python", () => {
    const ev = extrairEvidencias([t(`System.TimeoutException: The operation has timed out
   at Plugg.Sync.Client.Send(Request r) in C:\\src\\Sync\\Client.cs:line 88
Traceback (most recent call last):
  File "/app/sync/worker.py", line 31, in run`)]);
    const frames = ev.filter((e) => e.tipo === "stack_frame").map((e) => e.extra?.arquivo);
    expect(frames).toContain("Client.cs");
    expect(frames).toContain("worker.py");
    expect(ev.some((e) => e.tipo === "timeout")).toBe(true);
  });
  test("endpoints, IDs de transação/requisição e códigos de aplicação", () => {
    const ev = extrairEvidencias([t("POST /api/v2/orders falhou. transaction_id: TX-99887766, x-request-id=0f8fad5b-d9cb-469f-a165-70867728950e, código: ERR_STOCK_01")]);
    expect(ev.find((e) => e.tipo === "endpoint")?.valor).toBe("POST /api/v2/orders");
    expect(ev.find((e) => e.tipo === "id_transacao")?.valor).toBe("TX-99887766");
    expect(ev.find((e) => e.tipo === "id_requisicao")?.valor).toBe("0f8fad5b-d9cb-469f-a165-70867728950e");
    expect(ev.find((e) => e.tipo === "codigo_aplicacao")?.valor).toBe("ERR_STOCK_01");
  });
  test("autenticação, validação, timeout e falha de integração", () => {
    expect(valores("O canal respondeu token expirado", "autenticacao").length).toBe(1);
    expect(valores("Erro: campo obrigatório não informado", "validacao").length).toBe(1);
    expect(valores("Read timeout ao chamar o canal", "timeout").length).toBe(1);
    expect(valores("Os pedidos não integraram desde ontem", "falha_integracao").length).toBe(1);
  });
  test("chaves do Jira: link explícito sempre, chave solta só do projeto configurado", () => {
    const ev = extrairEvidencias([t("Ver https://jira.linx.com.br/browse/ABC-12 e PLUGG-345; ERR-1023 não é issue")], { projetosJira: ["PLUGG"] });
    const keys = ev.filter((e) => e.tipo === "jira_key").map((e) => e.valor).sort();
    expect(keys).toEqual(["ABC-12", "PLUGG-345"]);
  });
  test("segredos nos trechos e URLs saem ocultos", () => {
    const ev = extrairEvidencias([t("GET https://api.canal.com/v1/orders?access_token=SEGREDO123456 retornou HTTP 401")]);
    expect(JSON.stringify(ev)).not.toContain("SEGREDO123456");
  });
  test("mesma evidência em campos diferentes vira uma só, com ocorrências", () => {
    const ev = extrairEvidencias([t("HTTP 500"), t("de novo HTTP 500", "comentario[1]")]);
    const http = ev.filter((e) => e.tipo === "http_error");
    expect(http).toHaveLength(1);
    expect(http[0].ocorrencias).toBe(2);
  });
  test("texto sem nada técnico não inventa evidência de erro", () => {
    const ev = extrairEvidencias([t("Bom dia, gostaria de ajuda com a minha conta.")]);
    expect(ev.filter((e) => ["http_error", "excecao", "timeout", "autenticacao", "validacao"].includes(e.tipo))).toHaveLength(0);
  });
});

describe("extrator de evidências — nível 2", () => {
  test("acha JSON no meio do texto", () => {
    expect(jsonsNoTexto('Retorno: {"status": 400, "message": "price invalid"} fim')).toHaveLength(1);
  });
  test("payload de erro: HTTP, mensagem, código e campo citados pela API", () => {
    const ev = extrairEvidencias([t('Resposta do canal: {"status": 422, "error": "validation_error", "message": "Invalid price", "cause": [{"field": "price", "code": "item.price.invalid"}]}')]);
    expect(ev.some((e) => e.tipo === "http_error" && e.valor === "HTTP 422" && e.nivel === 2)).toBe(true);
    expect(ev.some((e) => e.tipo === "mensagem_erro" && e.valor === "Invalid price")).toBe(true);
    expect(ev.some((e) => e.tipo === "validacao" && e.valor.includes("price"))).toBe(true);
  });
  test("compara requisição e resposta: campo citado na resposta e vazio na requisição", () => {
    const texto = 'Requisição enviada: {"order": {"id": "1", "buyer": {"document": ""}}}\nResposta: {"status": 400, "message": "document required", "field": "document"}';
    const ev = extrairEvidencias([t(texto)]);
    const c = ev.find((e) => e.tipo === "campo_ausente" && e.extra?.comparacao === 1);
    expect(c?.valor).toContain("document vazio na requisição");
  });
  test("linhas de log com nível e horário entram na linha do tempo em ordem", () => {
    const ev = extrairEvidencias([t("2026-12-09 10:15:02 ERROR OrderSync falhou ao enviar\n2026-12-09 10:14:59 WARN retry 1")]);
    const linha = linhaDoTempo(ev).filter((l) => ev.find((e) => e.id === l.evidencia)?.tipo === "log");
    expect(linha.length).toBe(2);
    expect(linha[0].quando <= linha[1].quando).toBe(true);
  });
});
