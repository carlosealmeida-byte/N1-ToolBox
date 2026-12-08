import { describe, expect, test } from "bun:test";
import { CAMPOS_PADRAO, PRESET_PLUGG, comoEvidencia, interpretar, interpretacaoVazia, montarConsulta, montarKql, resumoDocumento, urlDiscover } from "./elastic-busca";

// Segunda-feira, 07/12/2026 às 15h30 (hora local). Dados FICTÍCIOS.
const AGORA = new Date(2026, 11, 7, 15, 30);
const hora = (d: Date) => `${d.getDate()}/${d.getMonth() + 1} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;

describe("interpretar o pedido do analista", () => {
  test("pedido, seller, erro, palavra com sinônimo e período", () => {
    const i = interpretar("pedido 2000012345 do seller loja-x com erro de estoque ontem à tarde", AGORA);
    expect(i.pedidos).toEqual(["2000012345"]);
    expect(i.sellers).toEqual(["loja-x"]);
    expect(i.nivel).toBe("erro");
    expect(i.termos).toEqual([{ palavra: "estoque", variantes: ["stock", "inventory"] }]);
    expect(i.ids).toEqual([]);
    expect(i.periodo.rotulo).toBe("Ontem à tarde");
    expect(hora(i.periodo.de)).toBe("6/12 12:00");
    expect(hora(i.periodo.ate)).toBe("6/12 18:00");
  });

  test("sem período, busca as últimas 24 horas", () => {
    const i = interpretar("timeout shopee", AGORA);
    expect(i.periodo.rotulo).toBe("Últimas 24 horas");
    expect(i.periodo.ate.getTime()).toBe(AGORA.getTime());
    expect(i.canais).toEqual([{ nome: "shopee" }]);
    expect(i.termos.map((t) => t.palavra)).toEqual(["timeout"]);
  });

  test("períodos relativos, datas e horários", () => {
    expect(interpretar("últimas 2 horas", AGORA).periodo.rotulo).toBe("Últimas 2 horas");
    expect(interpretar("nos ultimos 3 dias", AGORA).periodo.rotulo).toBe("Últimos 3 dias");
    expect(interpretar("última hora", AGORA).periodo.rotulo).toBe("Última hora");
    const d = interpretar("dia 05/12 entre 10h e 11h30", AGORA).periodo;
    expect([hora(d.de), hora(d.ate)]).toEqual(["5/12 10:00", "5/12 11:30"]);
    const s = interpretar("hoje desde 14h", AGORA).periodo;
    expect([hora(s.de), hora(s.ate)]).toEqual(["7/12 14:00", "7/12 15:30"]);
    const v = interpretar("ontem às 9h", AGORA).periodo;
    expect([hora(v.de), hora(v.ate)]).toEqual(["6/12 8:00", "6/12 10:00"]);
    // 28/12 digitado em dezembro ainda não chegou: é do ano passado
    expect(interpretar("28/12", AGORA).periodo.de.getFullYear()).toBe(2025);
  });

  test("período longo é limitado e avisado", () => {
    const i = interpretar("últimos 3 meses", AGORA);
    expect(i.periodo.rotulo).toBe("Últimos 31 dias");
    expect(i.avisos.length).toBe(1);
  });

  test("listas, SKUs, aspas, ids soltos e exclusões", () => {
    const i = interpretar('pedidos 111, 222 e 333 sku ABC-1 "Item not found" MLB1234567 exceto webhook', AGORA);
    expect(i.pedidos).toEqual(["111", "222", "333"]);
    expect(i.skus).toEqual(["ABC-1"]);
    expect(i.frases).toEqual(["Item not found"]);
    expect(i.ids).toEqual(["MLB1234567"]);
    expect(i.excluir).toEqual(["webhook"]);
    expect(i.termos).toEqual([]);
  });

  test("'pedido não integrou' e 'seller reclamou' não viram identificadores; 'sem estoque' é assunto", () => {
    const i = interpretar("seller reclamou que o pedido não integrou sem estoque", AGORA);
    expect(i.pedidos).toEqual([]);
    expect(i.sellers).toEqual([]);
    expect(i.excluir).toEqual([]);
    expect(i.termos.map((t) => t.palavra)).toContain("estoque");
    expect(i.termos.map((t) => t.palavra)).toContain("integrou");
  });

  test("texto vazio", () => {
    expect(interpretacaoVazia(interpretar("hoje", AGORA))).toBe(true);
    expect(interpretacaoVazia(interpretar("erros hoje", AGORA))).toBe(false);
  });
});

describe("consultas montadas", () => {
  const i = interpretar('pedido 123456 seller loja-x erro "out of stock" exceto webhook', AGORA);

  test("KQL sem campos configurados procura em todos os campos", () => {
    expect(montarKql(i)).toBe('"123456" and "loja-x" and "out of stock" and ("error" or "erro" or "exception" or "falha") and not "webhook"');
  });

  test("KQL com campos configurados", () => {
    const campos = { ...CAMPOS_PADRAO, pedido: ["order_id", "pedido"], seller: ["seller"], nivel: "log.level" };
    expect(montarKql(i, campos)).toBe('(order_id:"123456" or pedido:"123456") and seller:"loja-x" and "out of stock" and log.level:("error" or "ERROR" or "err" or "fatal" or "critical") and not "webhook"');
  });

  test("KQL escapa aspas e barras", () => {
    expect(montarKql(interpretar('"a \\\\ b"', AGORA))).toBe('"a \\\\\\\\ b"');
  });

  test("consulta do Elasticsearch: período, filtros, ordenação e limite", () => {
    const q = montarConsulta(i, { ...CAMPOS_PADRAO, seller: ["seller"] }, 9999) as any;
    expect(q.size).toBe(200);
    expect(q.sort).toEqual([{ "@timestamp": { order: "desc", unmapped_type: "date" } }]);
    expect(q.query.bool.filter[0].range["@timestamp"].gte).toBe(i.periodo.de.toISOString());
    expect(q.query.bool.must[0]).toEqual({ multi_match: { query: "123456", type: "phrase", fields: ["*"], lenient: true } });
    expect(q.query.bool.must[1]).toEqual({ multi_match: { query: "loja-x", type: "phrase", fields: ["seller"], lenient: true } });
    expect(q.query.bool.must_not).toEqual([{ multi_match: { query: "webhook", type: "phrase", fields: ["*"], lenient: true } }]);
    expect(JSON.stringify(q)).not.toContain("script");
  });

  test("campo com caractere estranho é limpo", () => {
    const q = montarConsulta(i, { ...CAMPOS_PADRAO, tempo: "ts\"}x" }) as any;
    expect(Object.keys(q.query.bool.filter[0].range)).toEqual(["tsx"]);
  });
});

describe("Kibana e resultado", () => {
  const i = interpretar("pedido 123456 ontem", AGORA);

  test("link do Discover com consulta e período", () => {
    const url = urlDiscover("https://kibana.exemplo/app/discover#/view/x", "\"it's\" and x!", i.periodo);
    expect(url.startsWith("https://kibana.exemplo/app/discover#/?_g=")).toBe(true);
    const a = decodeURIComponent(url.split("&_a=")[1]);
    expect(a).toBe("(query:(language:kuery,query:'\"it!'s\" and x!!'))");
  });

  test("resumo lê campos aninhados ou achatados", () => {
    const r = resumoDocumento({ id: "1", indice: "logs-1", fonte: { "@timestamp": "2026-12-06T10:00:00Z", log: { level: "error" }, message: "Falhou\n  ao  integrar" } });
    expect(r).toEqual({ tempo: "2026-12-06T10:00:00Z", nivel: "error", texto: "Falhou ao integrar" });
  });

  test("evidência diz de onde veio", () => {
    const t = comoEvidencia({ id: "abc", indice: "logs-1", fonte: { a: 1 } }, 'x:"1"', i.periodo, AGORA);
    expect(t).toContain("Origem: Elastic, índice logs-1, documento abc");
    expect(t).toContain('Consulta (KQL): x:"1"');
    expect(t).toContain("buscado em 07/12 15:30");
  });
});

describe("Kibana da Plugg.to", () => {
  const c = PRESET_PLUGG.campos;

  test("consulta colada do Kibana vira user_id e url", () => {
    const i = interpretar('user_id : "9997" and url : "https://www.bling.com.br/Api/v3/produtos/4228"', AGORA);
    expect(i.sellers).toEqual(["9997"]);
    expect(i.urls).toEqual(["https://www.bling.com.br/Api/v3/produtos/4228"]);
    expect(i.termos).toEqual([]);
    expect(i.frases).toEqual([]);
    expect(montarKql(i, c)).toBe('user_id:"9997" and url:"https://www.bling.com.br/Api/v3/produtos/4228"');
  });

  test("do jeito falado: seller, método, erro e URL", () => {
    const i = interpretar("seller 9997 PUT com erro https://www.bling.com.br/Api/v3/produtos/4228 últimos 7 dias", AGORA);
    expect(i.sellers).toEqual(["9997"]);
    expect(i.metodos).toEqual(["PUT"]);
    expect(i.nivel).toBe("erro");
    expect(i.periodo.rotulo).toBe("Últimos 7 dias");
    expect(montarKql(i, c)).toBe('user_id:"9997" and url:"https://www.bling.com.br/Api/v3/produtos/4228" and method:"PUT" and success:false');
    const q = montarConsulta(i, c) as any;
    expect(q.query.bool.must[0]).toEqual({ multi_match: { query: "9997", type: "phrase", fields: ["user_id"], lenient: true } });
    expect(q.query.bool.must.at(-1)).toEqual({ terms: { success: ["false", "False"] } });
  });

  test("linha do resultado mostra método, URL e resposta", () => {
    const r = resumoDocumento({ id: "1", indice: "x", fonte: { "@timestamp": "2026-12-06T10:00:00Z", method: "PUT", url: "https://api/x", success: false, returned: '{"error":"x"}' } }, c);
    expect(r).toEqual({ tempo: "2026-12-06T10:00:00Z", nivel: "falhou", texto: 'PUT https://api/x · {"error":"x"}' });
  });
});

describe("canal pelo app", () => {
  const c = PRESET_PLUGG.campos;
  test("mercado livre vira app mercadolivre-v2; atualização não é exigida", () => {
    const i = interpretar("seller 7926 atualização de estoque mercado livre", AGORA);
    expect(i.canais).toEqual([{ nome: "mercadolivre", valor: "mercadolivre-v2" }]);
    expect(i.ignoradas).toEqual(["atualizacao"]);
    expect(montarKql(i, c)).toBe('user_id:"7926" and app:"mercadolivre-v2" and ("estoque" or "stock" or "inventory")');
  });
  test("valor de app escrito como está e por 'app X'", () => {
    expect(interpretar("seller 7926 mercadolivre-v2", AGORA).canais).toEqual([{ nome: "mercadolivre-v2", valor: "mercadolivre-v2" }]);
    expect(interpretar('user_id : "9997" and app:"mercadolivre-v2"', AGORA).canais).toEqual([{ nome: "mercadolivre-v2", valor: "mercadolivre-v2" }]);
    expect(montarKql(interpretar("app bling-v3", AGORA), c)).toBe('app:"bling-v3"');
  });
  test("canal sem valor conhecido procura o app que contém o nome", () => {
    const i = interpretar("shopee com erro", AGORA);
    expect(montarKql(i, c)).toBe("app:*shopee* and success:false");
    const q = montarConsulta(i, c) as any;
    expect(q.query.bool.must[0]).toEqual({ wildcard: { app: { value: "*shopee*", case_insensitive: true } } });
  });
});

describe("app escolhido na lista", () => {
  test("entra como filtro de app e substitui o canal deduzido", () => {
    const { comApp: junta } = require("./elastic-busca");
    const i = junta(interpretar("seller 7926 estoque shopee", AGORA), "shopee");
    expect(i.canais).toEqual([{ nome: "shopee", valor: "shopee" }]);
    expect(montarKql(i, PRESET_PLUGG.campos)).toBe('user_id:"7926" and app:"shopee" and ("estoque" or "stock" or "inventory")');
  });
});
