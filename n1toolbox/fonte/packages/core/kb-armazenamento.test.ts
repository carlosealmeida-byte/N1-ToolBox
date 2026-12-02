import { expect, test } from "bun:test";
import { decidirCarga } from "./kb-armazenamento";

test("carga da Base de Conhecimento", () => {
  expect(decidirCarga(null, true, false).acao).toBe("usar-local");
  expect(decidirCarga({ existe: false }, true, false).acao).toBe("migrar");
  expect(decidirCarga({ existe: false }, false, false).acao).toBe("usar-motor");
  expect(decidirCarga({ existe: true }, true, false).acao).toBe("usar-motor"); // cópia antiga já migrada não volta
  expect(decidirCarga({ existe: true }, true, true).acao).toBe("enviar-pendente");
  expect(decidirCarga({ existe: true }, false, true).acao).toBe("usar-motor");
});
