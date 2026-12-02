import { describe, expect, test } from "bun:test";
import { evidenciaDoStatus } from "./investigacao";
import { alertas, incidentesEmAndamento, marcas, mesmoCanal, statusDoCanal, textoParaAtendimento, visaoGeral, type DadosStatus, type EstadoConsulta, type EventoStatus } from "./status-plugg";

const evento = (p: Partial<EventoStatus>): EventoStatus => ({
  tipo: "incidente", titulo: "Pedidos com atraso", link: "https://status.plugg.to/incidents/45", id: 45, estado: "INVESTIGATING",
  afetados: ["Mercado Livre"], programado: "", atualizadoEm: "2026-12-02T10:00:00+00:00", ultimaAtualizacao: "", ...p,
});
const dados = (p: Partial<DadosStatus> = {}): DadosStatus => ({
  resumo: "All Systems Operational", incidentesAtivos: [], manutencoesAtivas: [], manutencoesProgramadas: [], eventos: [],
  erroHistorico: "", pagina: "https://status.plugg.to",
  servicos: [{ tag: "api", nome: "API Plugg.to", descricao: "", status: "UP", uptime: 99.9 }, { tag: "shopee", nome: "Shopee", descricao: "", status: "UP", uptime: 100 }],
  ...p,
});
const consulta = (d: DadosStatus | null, atual = true): EstadoConsulta => ({
  atual, dados: d, sucessoEm: "2026-12-02T10:00:00+00:00", tentativaEm: null, erro: atual ? "" : "Não foi possível atualizar o status neste momento.",
  falhasSeguidas: atual ? 0 : 1, proximaTentativaEm: null, validade: 120,
});

describe("visão geral", () => {
  test("todos operando", () => expect(visaoGeral(consulta(dados())).titulo).toBe("Todos os sistemas operando"));
  test("indisponibilidade vem antes de degradação", () => {
    const d = dados({ servicos: [{ tag: "a", nome: "A", descricao: "", status: "DOWN", uptime: null }, { tag: "b", nome: "B", descricao: "", status: "DEGRADED", uptime: null }] });
    expect(visaoGeral(consulta(d))).toMatchObject({ tom: "red", titulo: "1 serviço indisponível" });
  });
  test("incidente ativo com serviços UP", () => expect(visaoGeral(consulta(dados({ eventos: [evento({})] }))).tom).toBe("amber"));
  test("incidente resolvido não conta como ativo", () => expect(visaoGeral(consulta(dados({ eventos: [evento({ estado: "RESOLVED" })] }))).tom).toBe("green"));
  test("leitura antiga ou fonte fora: estado desconhecido, nunca verde", () => {
    expect(visaoGeral(consulta(dados(), false))).toMatchObject({ tom: "", titulo: "Estado atual desconhecido" });
    expect(visaoGeral(null).titulo).toBe("Estado atual desconhecido");
  });
  test("serviços sem informação", () => {
    const d = dados({ servicos: [{ tag: "a", nome: "A", descricao: "", status: "DESCONHECIDO", uptime: null }] });
    expect(visaoGeral(consulta(d)).titulo).toBe("Sem informação dos serviços");
  });
});

describe("incidentes em andamento", () => {
  test("junta a página e o RSS sem duplicar", () => {
    const d = dados({ eventos: [evento({})], incidentesAtivos: [{ id: 45, titulo: "x", estado: "INVESTIGATING", inicio: "", tipo: "INCIDENT" }, { id: 46, titulo: "Outro", estado: "IDENTIFIED", inicio: "", tipo: "INCIDENT" }] });
    expect(incidentesEmAndamento(d).map((e) => e.id)).toEqual([45, 46]);
  });
});

describe("alertas", () => {
  const antes = marcas(dados());
  test("primeira leitura não avisa", () => expect(alertas(null, consulta(dados({ eventos: [evento({})] })), new Set())).toEqual([]));
  test("novo incidente e mudança de estado", () => {
    const d = dados({ eventos: [evento({})], servicos: [{ tag: "api", nome: "API Plugg.to", descricao: "", status: "DEGRADED", uptime: null }, { tag: "shopee", nome: "Shopee", descricao: "", status: "UP", uptime: null }] });
    expect(alertas(antes, consulta(d), new Set()).map((a) => a.texto)).toEqual(["API Plugg.to: degradado", "Novo incidente: Pedidos com atraso"]);
  });
  test("resolução avisa; o mesmo aviso não se repete", () => {
    const aberto = marcas(dados({ eventos: [evento({})] }));
    const resolvido = consulta(dados({ eventos: [evento({ estado: "RESOLVED" })] }));
    const a = alertas(aberto, resolvido, new Set());
    expect(a.map((x) => x.texto)).toEqual(["Incidente resolvido: Pedidos com atraso"]);
    expect(alertas(aberto, resolvido, new Set(a.map((x) => x.chave)))).toEqual([]);
  });
  test("leitura desatualizada não gera alerta", () => {
    expect(alertas(antes, consulta(dados({ eventos: [evento({})] }), false), new Set())).toEqual([]);
  });
  test("incidente antigo já resolvido que aparece no histórico não vira alerta", () => {
    expect(alertas(antes, consulta(dados({ eventos: [evento({ estado: "RESOLVED" })] })), new Set())).toEqual([]);
  });
});

test("texto para o atendimento não afirma causa", () => {
  const t = textoParaAtendimento(evento({}));
  expect(t).toContain("Pedidos com atraso");
  expect(t).toContain("Vamos verificar se esse evento tem relação");
  expect(t).not.toMatch(/causa|corrigid|prazo/i);
});

describe("status para o canal da investigação", () => {
  const dados = {
    resumo: "", erroHistorico: "", pagina: "https://status.plugg.to", incidentesAtivos: [], manutencoesAtivas: [], manutencoesProgramadas: [],
    servicos: [
      { tag: "shopee", nome: "Shopee", descricao: "", status: "DEGRADED" as const, uptime: 99 },
      { tag: "meli", nome: "Mercado Livre", descricao: "", status: "UP" as const, uptime: 100 },
      { tag: "api", nome: "API Plugg.to", descricao: "", status: "DOWN" as const, uptime: 90 },
      { tag: "amz", nome: "Amazon", descricao: "", status: "DOWN" as const, uptime: 90 },
    ],
    eventos: [
      { tipo: "incidente", titulo: "Shopee lenta", link: "l1", id: 1, estado: "INVESTIGATING", afetados: ["Shopee"], programado: "", atualizadoEm: "", ultimaAtualizacao: "" },
      { tipo: "incidente", titulo: "Geral", link: "l2", id: 2, estado: "MONITORING", afetados: [], programado: "", atualizadoEm: "", ultimaAtualizacao: "" },
      { tipo: "incidente", titulo: "Amazon fora", link: "l3", id: 3, estado: "INVESTIGATING", afetados: ["Amazon"], programado: "", atualizadoEm: "", ultimaAtualizacao: "" },
      { tipo: "incidente", titulo: "Shopee antiga", link: "l4", id: 4, estado: "RESOLVED", afetados: ["Shopee"], programado: "", atualizadoEm: "", ultimaAtualizacao: "" },
    ],
  };
  const consulta = { atual: true, dados, sucessoEm: "2026-12-02T10:00:00Z", tentativaEm: null, erro: "", falhasSeguidas: 0, proximaTentativaEm: null, validade: 120 };

  test("nomes do canal", () => {
    expect(mesmoCanal("Americanas", "Americanas (B2W)")).toBe(true);
    expect(mesmoCanal("Magazine Luiza", "Magazine Luiza")).toBe(true);
    expect(mesmoCanal("Shopee", "Shein")).toBe(false);
  });

  test("só o canal, a Plugg.to e os incidentes gerais em andamento", () => {
    const r = statusDoCanal(consulta, "Shopee");
    expect(r.servicos.map((s) => s.nome)).toEqual(["Shopee", "API Plugg.to"]);
    expect(r.incidentes.map((e) => e.titulo)).toEqual(["Shopee lenta", "Geral"]);
    expect(statusDoCanal(null, "Shopee")).toMatchObject({ atual: false, servicos: [], incidentes: [] });
  });

  test("vira evidência relacionada com a origem", () => {
    const e = evidenciaDoStatus("x1", { titulo: "Shopee lenta", estado: "Investigando", link: "l1", detalhe: "" }, "2026-12-02T10:00:00Z");
    expect(e).toMatchObject({ tipo: "status", classe: "relacionada", titulo: "Shopee lenta", link: "l1" });
    expect(e.origem).toContain("status.plugg.to");
  });
});
