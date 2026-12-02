/**
 * Leitor .docx mínimo, sem dependências (DecompressionStream + DOMParser do navegador).
 * Devolve os parágrafos com estilo (título) e negrito, e o texto das tabelas.
 */
import { unzip } from "./xlsx-reader";

export interface DocParagraph { text: string; heading: number; bold: boolean; table?: boolean; list?: boolean }

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

export async function readDocx(buf: ArrayBuffer): Promise<DocParagraph[]> {
  const files = await unzip(buf);
  const doc = files.get("word/document.xml");
  if (!doc) throw new Error("Arquivo não parece ser um documento Word (.docx).");
  const xml = new DOMParser().parseFromString(await doc(), "application/xml");
  const body = xml.getElementsByTagNameNS(W, "body")[0];
  const out: DocParagraph[] = [];

  const paragraph = (p: Element, table = false) => {
    const style = p.getElementsByTagNameNS(W, "pStyle")[0]?.getAttributeNS(W, "val") ?? p.getElementsByTagNameNS(W, "pStyle")[0]?.getAttribute("w:val") ?? "";
    const m = style.match(/(?:heading|ttulo|titulo)\s*(\d)/i);
    let text = "";
    let boldChars = 0;
    let chars = 0;
    for (const r of Array.from(p.getElementsByTagNameNS(W, "r"))) {
      let t = "";
      for (const n of Array.from(r.childNodes) as Element[]) {
        if (n.localName === "t") t += n.textContent ?? "";
        else if (n.localName === "tab") t += " ";
        else if (n.localName === "br") t += "\n";
      }
      const b = r.getElementsByTagNameNS(W, "b")[0];
      const isBold = !!b && (b.getAttributeNS(W, "val") ?? b.getAttribute("w:val")) !== "0" && (b.getAttributeNS(W, "val") ?? b.getAttribute("w:val")) !== "false";
      const visible = t.replace(/\s/g, "").length;
      chars += visible;
      if (isBold) boldChars += visible;
      text += t;
    }
    text = text.replace(/[ \t]+\n/g, "\n").trim();
    const list = p.getElementsByTagNameNS(W, "numPr").length > 0 || /list/i.test(style);
    if (text) out.push({ text, heading: m ? Number(m[1]) : /^title$/i.test(style) ? 1 : 0, bold: chars > 0 && boldChars / chars > 0.85, table, list: list || undefined });
  };

  for (const el of Array.from(body.children)) {
    if (el.localName === "p") paragraph(el);
    else if (el.localName === "tbl") {
      for (const tr of Array.from(el.getElementsByTagNameNS(W, "tr"))) {
        const cells = Array.from(tr.getElementsByTagNameNS(W, "tc")).map((tc) =>
          Array.from(tc.getElementsByTagNameNS(W, "t")).map((t) => t.textContent ?? "").join("").trim());
        if (cells.some(Boolean)) out.push({ text: cells.join(" | "), heading: 0, bold: false, table: true });
      }
    }
  }
  return out;
}
