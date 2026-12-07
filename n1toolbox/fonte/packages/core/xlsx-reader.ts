/**
 * Leitor XLSX mínimo, sem dependências: usa DecompressionStream (nativo do navegador)
 * e DOMParser. Lê a primeira aba (ou a aba informada) como texto.
 */
import type { SheetData } from "./sheet-validator";

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate-raw");
  const stream = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(ds);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Lê as entradas do ZIP pelo diretório central. */
export async function unzip(buf: ArrayBuffer): Promise<Map<string, () => Promise<string>>> {
  const bin = await unzipBytes(buf);
  const dec = new TextDecoder();
  return new Map([...bin].map(([k, f]) => [k, async () => dec.decode(await f())]));
}

/** Mesmo que unzip, mas devolve os bytes (imagens de um .docx, por exemplo). */
export async function unzipBytes(buf: ArrayBuffer): Promise<Map<string, () => Promise<Uint8Array>>> {
  const v = new DataView(buf);
  const u8 = new Uint8Array(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) {
    if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Arquivo XLSX inválido ou corrompido.");
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const files = new Map<string, () => Promise<Uint8Array>>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    const method = v.getUint16(p + 10, true);
    const csize = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true);
    const extraLen = v.getUint16(p + 30, true);
    const commentLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nameLen));
    files.set(name, async () => {
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const raw = u8.subarray(start, start + csize);
      if (method === 0) return raw;
      if (method === 8) return inflateRaw(raw);
      throw new Error("Compressão do XLSX não suportada.");
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

const xml = (s: string) => new DOMParser().parseFromString(s, "application/xml");
const byTag = (d: Document | Element, tag: string) => Array.from(d.getElementsByTagNameNS("*", tag));

function colIndex(ref: string): number {
  const letters = ref.replace(/\d+/g, "");
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export async function listXlsxSheets(buf: ArrayBuffer): Promise<string[]> {
  const files = await unzip(buf);
  const wb = files.get("xl/workbook.xml");
  if (!wb) throw new Error("Não encontrei as abas da planilha.");
  return byTag(xml(await wb()), "sheet").map((s) => s.getAttribute("name") ?? "");
}

export async function readXlsx(buf: ArrayBuffer, fileName: string, sheetName?: string): Promise<SheetData & { sheet: string; sheets: string[] }> {
  const files = await unzip(buf);
  const wbFile = files.get("xl/workbook.xml");
  const relsFile = files.get("xl/_rels/workbook.xml.rels");
  if (!wbFile || !relsFile) throw new Error("Arquivo não parece ser uma planilha XLSX.");

  const sheets = byTag(xml(await wbFile()), "sheet");
  const names = sheets.map((s) => s.getAttribute("name") ?? "");
  const chosen = sheets.find((s) => s.getAttribute("name") === sheetName) ?? sheets[0];
  if (!chosen) throw new Error("A planilha não tem abas.");
  const rid = chosen.getAttribute("r:id") ?? chosen.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
  const rel = byTag(xml(await relsFile()), "Relationship").find((r) => r.getAttribute("Id") === rid);
  let target = rel?.getAttribute("Target") ?? "worksheets/sheet1.xml";
  target = target.startsWith("/") ? target.slice(1) : "xl/" + target.replace(/^\.\//, "");

  const shared: string[] = [];
  const ss = files.get("xl/sharedStrings.xml");
  if (ss) for (const si of byTag(xml(await ss()), "si")) shared.push(byTag(si, "t").map((t) => t.textContent ?? "").join(""));

  const sheetFile = files.get(target);
  if (!sheetFile) throw new Error("Não consegui abrir a aba da planilha.");
  const grid: string[][] = [];
  // "r" (linha e célula) é opcional no XLSX: sem ele, vale a próxima posição, como no Excel.
  // Antes, linha sem "r" ia para grid[-1] (fora do array) e a planilha inteira chegava vazia.
  let proximaLinha = 0;
  for (const row of byTag(xml(await sheetFile()), "row")) {
    const numero = Number(row.getAttribute("r"));
    const r = Number.isInteger(numero) && numero > 0 ? numero - 1 : proximaLinha;
    proximaLinha = r + 1;
    const cells: string[] = [];
    let proximaColuna = 0;
    for (const c of byTag(row, "c")) {
      const t = c.getAttribute("t");
      const vEl = byTag(c, "v")[0];
      let val = "";
      if (t === "s") val = shared[Number(vEl?.textContent)] ?? "";
      else if (t === "inlineStr") val = byTag(c, "t").map((x) => x.textContent ?? "").join("");
      else if (t === "b") val = vEl?.textContent === "1" ? "true" : "false";
      else val = vEl?.textContent ?? "";
      const ref = c.getAttribute("r");
      const coluna = ref && /^[A-Za-z]+\d*$/.test(ref) ? colIndex(ref.toUpperCase()) : proximaColuna;
      cells[coluna] = val;
      proximaColuna = coluna + 1;
    }
    grid[r] = Array.from(cells, (x) => x ?? "");
  }
  const rows = Array.from(grid, (x) => x ?? []);
  const [headers = [], ...rest] = rows;
  return { fileName, headers, rows: rest, sheet: chosen.getAttribute("name") ?? "", sheets: names };
}
