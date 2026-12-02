/**
 * Leitor .docx mínimo, sem dependências (DecompressionStream + DOMParser do navegador).
 * Devolve os parágrafos com estilo (título), negrito, cor, links, imagens e quebras de seção,
 * e o texto das tabelas. `md` é o texto com marcação leve (ver knowledge-formato.ts).
 */
import { unzip, unzipBytes } from "./xlsx-reader";

export interface DocParagraph {
  text: string; heading: number; bold: boolean; table?: boolean; list?: boolean;
  /** texto com **negrito**, ==destaque (cor)== e [link](url) */
  md?: string;
  /** imagens do parágrafo (ids do documento; ver imagensDoDocx) */
  images?: string[];
  /** imagens que vêm antes do texto no parágrafo (no Google Docs, a imagem do passo anterior fica presa ao título seguinte) */
  imagensAntes?: string[];
  /** o parágrafo fecha uma seção do documento (no Google Docs, cada aba/página de assunto) */
  fimDeSecao?: boolean;
  /** maior tamanho de fonte do parágrafo, em pontos */
  size?: number;
}

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const A = "http://schemas.openxmlformats.org/drawingml/2006/main";

const attr = (el: Element | undefined, ns: string, nome: string) => el?.getAttributeNS(ns, nome) ?? el?.getAttribute(`${ns === R ? "r" : "w"}:${nome}`) ?? null;
const filho = (el: Element | null | undefined, nome: string) => (el ? Array.from(el.children).find((c) => c.localName === nome) : undefined);

async function relacoes(files: Map<string, () => Promise<string>>): Promise<Map<string, string>> {
  const rels = files.get("word/_rels/document.xml.rels");
  const mapa = new Map<string, string>();
  if (!rels) return mapa;
  const xml = new DOMParser().parseFromString(await rels(), "application/xml");
  for (const r of Array.from(xml.getElementsByTagName("Relationship"))) mapa.set(r.getAttribute("Id") ?? "", r.getAttribute("Target") ?? "");
  return mapa;
}

interface Pedaco { t: string; b: boolean; cor: boolean; href: string }

/** Junta pedaços com a mesma formatação e escreve a marcação (espaços ficam fora dos marcadores). */
function marcar(pedacos: Pedaco[]): string {
  const juntos: Pedaco[] = [];
  for (const p of pedacos) {
    const u = juntos[juntos.length - 1];
    if (u && u.b === p.b && u.cor === p.cor && u.href === p.href) u.t += p.t;
    else juntos.push({ ...p });
  }
  return juntos.map((p) => {
    const m = p.t.match(/^(\s*)([\s\S]*?)(\s*)$/)!;
    let meio = m[2];
    if (!meio) return p.t;
    if (p.href) return `${m[1]}[${meio}](${p.href})${m[3]}`;
    if (p.cor) meio = `==${meio}==`;
    if (p.b) meio = `**${meio}**`;
    return m[1] + meio + m[3];
  }).join("");
}

export async function readDocx(buf: ArrayBuffer): Promise<DocParagraph[]> {
  const files = await unzip(buf);
  const doc = files.get("word/document.xml");
  if (!doc) throw new Error("Arquivo não parece ser um documento Word (.docx).");
  const rels = await relacoes(files);
  const xml = new DOMParser().parseFromString(await doc(), "application/xml");
  const body = xml.getElementsByTagNameNS(W, "body")[0];
  const out: DocParagraph[] = [];

  const paragraph = (p: Element, table = false) => {
    const pPr = filho(p, "pPr");
    const style = attr(filho(pPr, "pStyle"), W, "val") ?? "";
    const m = style.match(/(?:heading|ttulo|titulo)\s*(\d)/i);
    const pedacos: Pedaco[] = [];
    const images: string[] = [];
    const imagensAntes: string[] = [];
    let boldChars = 0, chars = 0, size = 0;
    const run = (r: Element, href: string) => {
      const rPr = filho(r, "rPr");
      const b = filho(rPr, "b");
      const bv = attr(b, W, "val");
      const isBold = !!b && bv !== "0" && bv !== "false";
      const cor = (attr(filho(rPr, "color"), W, "val") ?? "").toLowerCase();
      const colorida = !href && !!cor && !/^(auto|000000|[0-3][0-9a-f]{1}[0-3][0-9a-f]{1}[0-3][0-9a-f]{1}|595959|434343|666666|999999|7f7f7f)$/.test(cor);
      const sz = Number(attr(filho(rPr, "sz"), W, "val") ?? 0) / 2;
      let t = "";
      for (const n of Array.from(r.children)) {
        if (n.localName === "t") t += n.textContent ?? "";
        else if (n.localName === "tab") t += " ";
        else if (n.localName === "br" && attr(n, W, "type") !== "page") t += "\n";
        else if (n.localName === "drawing" || n.localName === "pict") {
          for (const blip of Array.from(n.getElementsByTagNameNS(A, "blip"))) {
            const id = attr(blip, R, "embed");
            if (id) (chars === 0 ? imagensAntes : images).push(id);
          }
        }
      }
      const visible = t.replace(/\s/g, "").length;
      chars += visible;
      if (isBold) boldChars += visible;
      if (visible && sz > size) size = sz;
      if (t) pedacos.push({ t, b: isBold, cor: colorida, href });
    };
    for (const n of Array.from(p.children)) {
      if (n.localName === "r") run(n, "");
      else if (n.localName === "hyperlink") {
        const id = attr(n, R, "id");
        const alvo = id ? rels.get(id) ?? "" : "";
        const href = /^https?:\/\//i.test(alvo) ? alvo : "";
        for (const r of Array.from(n.getElementsByTagNameNS(W, "r"))) run(r, href);
      } else if (n.localName === "ins" || n.localName === "smartTag" || n.localName === "sdt") {
        for (const r of Array.from(n.getElementsByTagNameNS(W, "r"))) run(r, "");
      }
    }
    const text = pedacos.map((x) => x.t).join("").replace(/[ \t]+\n/g, "\n").trim();
    const md = marcar(pedacos).replace(/[ \t]+\n/g, "\n").trim();
    const list = !!filho(pPr, "numPr") || /list/i.test(style);
    const fimDeSecao = !!filho(pPr, "sectPr");
    if (!text) images.unshift(...imagensAntes.splice(0));
    if (!text && !images.length && !fimDeSecao) return;
    out.push({
      text, md, heading: m ? Number(m[1]) : /^title$/i.test(style) ? 1 : 0, bold: chars > 0 && boldChars / chars > 0.85, table,
      list: list || undefined, images: images.length ? images : undefined, imagensAntes: imagensAntes.length ? imagensAntes : undefined, fimDeSecao: fimDeSecao || undefined, size: size || undefined,
    });
  };

  for (const el of Array.from(body.children)) {
    if (el.localName === "p") paragraph(el);
    else if (el.localName === "tbl") {
      for (const tr of Array.from(el.getElementsByTagNameNS(W, "tr"))) {
        const cells = Array.from(tr.getElementsByTagNameNS(W, "tc")).map((tc) =>
          Array.from(tc.getElementsByTagNameNS(W, "t")).map((t) => t.textContent ?? "").join("").trim());
        if (cells.some(Boolean)) out.push({ text: cells.join(" | "), md: cells.join(" | "), heading: 0, bold: false, table: true });
      }
    }
  }
  return out;
}

/** Imagens do documento: id usado nos parágrafos → bytes e tipo. */
export async function imagensDoDocx(buf: ArrayBuffer): Promise<Map<string, { dados: Uint8Array; tipo: string }>> {
  const files = await unzip(buf);
  const bin = await unzipBytes(buf);
  const rels = await relacoes(files);
  const out = new Map<string, { dados: Uint8Array; tipo: string }>();
  for (const [id, alvo] of rels) {
    if (!/^media\//.test(alvo) && !/^\/word\/media\//.test(alvo)) continue;
    const caminho = alvo.startsWith("/") ? alvo.slice(1) : `word/${alvo}`;
    const ler = bin.get(caminho);
    const ext = (alvo.split(".").pop() ?? "").toLowerCase();
    const tipo = ({ png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp" } as Record<string, string>)[ext];
    if (ler && tipo) out.set(id, { dados: await ler(), tipo });
  }
  return out;
}
