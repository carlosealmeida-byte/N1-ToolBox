/**
 * Conferência do conteúdo da planilha (Bancada, dez/2026), além da estrutura que o validateSheet confere.
 * Lógica pura (testada em conferencia-planilha.test.ts). Não muda o resultado do modelo oficial: são avisos.
 *
 * Só aponta o que está visível na própria planilha:
 *   - SKU repetido em mais de uma linha;
 *   - número que o Excel converteu para notação científica (ex.: 7,89E+12): o valor original pode ter se perdido;
 *   - espaço no começo/fim ou caractere invisível em códigos (SKU, EAN, código);
 *   - texto em coluna de preço, quantidade ou medida, e quantidade negativa;
 *   - sku_parent que não aparece como SKU nesta planilha (pode ser de produto já cadastrado: só informa).
 */
import { columnLetter, headerKey, type SheetData } from "./sheet-validator";

export type TipoAviso = "sku_repetido" | "notacao_cientifica" | "espaco_invisivel" | "nao_numerico" | "negativo" | "pai_ausente";
export interface AvisoConteudo {
  tipo: TipoAviso; nivel: "atencao" | "info";
  /** linhas na planilha (1 = cabeçalho) */
  linhas: number[]; coluna: string; colunaLetra: string; valor: string; mensagem: string;
}

export const NOME_AVISO: Record<TipoAviso, string> = {
  sku_repetido: "SKU repetido", notacao_cientifica: "Notação científica", espaco_invisivel: "Espaço ou caractere invisível",
  nao_numerico: "Não é número", negativo: "Quantidade negativa", pai_ausente: "SKU pai fora da planilha",
};

const ehSku = (k: string) => k === "sku";
const ehCodigo = (k: string) => /^sku\b|^sku_|_sku$|(^|_)(ean|gtin|code|codigo)$/.test(k);
const ehNumero = (k: string) => /(^|_)(price|special_price|quantity|weight|width|height|length|stock|qty|preco|quantidade|peso)$/.test(k) && !/(_type|_code|_action)$/.test(k);
const ehQuantidade = (k: string) => /(^|_)(quantity|stock|qty|quantidade)$/.test(k);
const CIENTIFICA = /^-?\d+([.,]\d+)?e[+-]?\d+$/i;
const INVISIVEL = /[ ​-‍⁠﻿]/;
// aceita 10 · 10.5 · 10,5 · 1.234,56 · 1,234.56 (formatos que aparecem em planilha); recusa letras e símbolo de moeda
const NUMERO = /^-?(\d+|\d{1,3}([.,]\d{3})+)([.,]\d+)?$/;

export function conferirConteudo(data: SheetData, limite = 300): AvisoConteudo[] {
  const avisos: AvisoConteudo[] = [];
  const chaves = data.headers.map(headerKey);
  const idxSku = chaves.findIndex(ehSku);
  const idxPai = chaves.findIndex((k) => k === "sku_parent");
  const linhas = data.rows.map((r, i) => ({ r, n: i + 2 })).filter(({ r }) => r.some((c) => c?.trim()));

  // SKU repetido
  if (idxSku >= 0) {
    const vistos = new Map<string, number[]>();
    for (const { r, n } of linhas) { const v = (r[idxSku] ?? "").trim(); if (v) vistos.set(v, [...(vistos.get(v) ?? []), n]); }
    for (const [v, ns] of vistos) if (ns.length > 1)
      avisos.push({ tipo: "sku_repetido", nivel: "atencao", linhas: ns, coluna: data.headers[idxSku], colunaLetra: columnLetter(idxSku), valor: v,
        mensagem: `O mesmo SKU aparece em ${ns.length} linhas. Na importação, uma linha pode sobrescrever a outra.` });
  }

  for (const { r, n } of linhas) {
    chaves.forEach((k, c) => {
      const bruto = r[c] ?? "";
      const v = bruto.trim();
      if (!v) return;
      const base = { linhas: [n], coluna: data.headers[c], colunaLetra: columnLetter(c), valor: bruto };
      if (CIENTIFICA.test(v) && (ehCodigo(k) || !ehNumero(k)))
        avisos.push({ ...base, tipo: "notacao_cientifica", nivel: "atencao", mensagem: "O Excel mostrou o número em notação científica; os dígitos finais podem ter se perdido. Formate a coluna como texto e digite de novo." });
      if (ehCodigo(k) && (bruto !== bruto.trim() || INVISIVEL.test(bruto)))
        avisos.push({ ...base, tipo: "espaco_invisivel", nivel: "atencao", mensagem: "O código tem espaço no começo/fim ou caractere invisível; pode não casar com o cadastro." });
      if (ehNumero(k) && !CIENTIFICA.test(v) && !NUMERO.test(v))
        avisos.push({ ...base, tipo: "nao_numerico", nivel: "atencao", mensagem: "A coluna é numérica, mas o valor tem letras, símbolos ou espaços." });
      else if (ehQuantidade(k) && NUMERO.test(v) && v.startsWith("-"))
        avisos.push({ ...base, tipo: "negativo", nivel: "atencao", mensagem: "Quantidade negativa." });
    });
  }

  // sku_parent fora da planilha
  if (idxSku >= 0 && idxPai >= 0) {
    const skus = new Set(linhas.map(({ r }) => (r[idxSku] ?? "").trim()).filter(Boolean));
    const faltam = new Map<string, number[]>();
    for (const { r, n } of linhas) { const p = (r[idxPai] ?? "").trim(); if (p && !skus.has(p)) faltam.set(p, [...(faltam.get(p) ?? []), n]); }
    for (const [p, ns] of faltam)
      avisos.push({ tipo: "pai_ausente", nivel: "info", linhas: ns, coluna: data.headers[idxPai], colunaLetra: columnLetter(idxPai), valor: p,
        mensagem: "Este SKU pai não está na planilha. Se o produto pai já está cadastrado na Plugg.to, está tudo bem; senão, as variações ficam sem pai." });
  }

  return avisos.slice(0, limite);
}
