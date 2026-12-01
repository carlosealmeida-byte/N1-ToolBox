/**
 * Motor configurável de validação de planilhas.
 * Os modelos oficiais NÃO são definidos aqui: são cadastrados pelo responsável
 * (tabela sheet_models). Este arquivo apenas interpreta a definição.
 */

export type ColumnType = "text" | "integer" | "decimal" | "date" | "boolean" | "enum";

export interface ColumnRule {
  header: string;           // cabeçalho exato esperado
  required: boolean;        // coluna obrigatória na planilha
  allowEmpty: boolean;      // célula pode ficar vazia
  type: ColumnType;
  enumValues?: string[];
  pattern?: string;         // regex opcional
}

export interface SheetModel {
  id: string;
  name: string;
  version: number;
  caseSensitiveHeaders: boolean;
  /**
   * "exact" (padrão): o cabeçalho precisa bater com o texto do modelo.
   * "key": reconhece a coluna pelo nome sem o texto entre parênteses — "sku (*)" casa com "sku" — e
   * avisa (sem reprovar) quando o texto difere do modelo oficial.
   */
  headerMatch?: "exact" | "key";
  official?: boolean;       // modelo oficial embutido no app (somente leitura)
  description?: string;
  columns: ColumnRule[];
}

export interface SheetData {
  fileName: string;
  headers: string[];
  rows: string[][];        // sem o cabeçalho
}

export type IssueKind = "missing_column" | "unknown_column" | "empty_cell" | "invalid_format" | "duplicate_header" | "header_variation";

export interface ValidationIssue {
  kind: IssueKind;
  row?: number;            // linha na planilha (1 = cabeçalho)
  column?: string;
  columnLetter?: string;
  value?: string;
  message: string;
}

export interface ValidationSummary {
  headers: boolean;
  requiredColumns: boolean;
  dataFormat: boolean;
  emptyCells: number;
  unknownColumns: number;
  headerVariations: number;
  totalRows: number;
  issues: ValidationIssue[];
}

export function columnLetter(index: number): string {
  let s = "";
  let n = index + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

const TYPE_LABEL: Record<ColumnType, string> = {
  text: "texto",
  integer: "número inteiro",
  decimal: "número decimal",
  date: "data (DD/MM/AAAA ou AAAA-MM-DD)",
  boolean: "sim/não",
  enum: "valor da lista permitida",
};

function checkValue(v: string, rule: ColumnRule): boolean {
  switch (rule.type) {
    case "integer":
      return /^-?\d+$/.test(v);
    case "decimal":
      return /^-?\d+([.,]\d+)?$/.test(v);
    case "date":
      // inclui número de série do Excel (datas em células formatadas como data no XLSX)
      return /^\d{2}\/\d{2}\/\d{4}$/.test(v) || /^\d{4}-\d{2}-\d{2}/.test(v) || /^\d{4,5}(\.\d+)?$/.test(v);
    case "boolean":
      return /^(sim|não|nao|true|false|1|0|s|n)$/i.test(v);
    case "enum":
      return (rule.enumValues ?? []).includes(v);
    default:
      return rule.pattern ? new RegExp(rule.pattern).test(v) : true;
  }
}

/** "pricetable_0_action ( decrease, increase ou  overwrite)" → "pricetable_0_action" */
export function headerKey(h: string): string {
  return h.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
}

/** Quanto os cabeçalhos da planilha batem com o modelo (0 a 1) — usado para sugerir o modelo. */
export function modelMatchScore(headers: string[], model: SheetModel): number {
  const keys = new Set(model.columns.map((c) => headerKey(c.header)));
  const hs = headers.map(headerKey).filter(Boolean);
  if (!hs.length) return 0;
  const hits = hs.filter((h) => keys.has(h)).length;
  return hits / hs.length;
}

export function validateSheet(data: SheetData, model: SheetModel): ValidationSummary {
  const issues: ValidationIssue[] = [];
  const byKey = model.headerMatch === "key";
  const norm = (h: string) => (byKey ? headerKey(h) : model.caseSensitiveHeaders ? h.trim() : h.trim().toLowerCase());
  const headerIndex = new Map<string, number>();

  data.headers.forEach((h, i) => {
    const k = norm(h);
    if (headerIndex.has(k)) {
      issues.push({ kind: "duplicate_header", row: 1, column: h, columnLetter: columnLetter(i), message: `Cabeçalho "${h}" aparece mais de uma vez.` });
    } else headerIndex.set(k, i);
  });

  const known = new Set(model.columns.map((c) => norm(c.header)));
  data.headers.forEach((h, i) => {
    if (h.trim() && !known.has(norm(h)))
      issues.push({ kind: "unknown_column", row: 1, column: h, columnLetter: columnLetter(i), message: `Coluna "${h}" não faz parte do modelo "${model.name}".` });
  });

  if (byKey) {
    for (const rule of model.columns) {
      const idx = headerIndex.get(norm(rule.header));
      if (idx !== undefined && data.headers[idx].trim() !== rule.header.trim())
        issues.push({ kind: "header_variation", row: 1, column: data.headers[idx], columnLetter: columnLetter(idx), message: `No modelo oficial o cabeçalho é "${rule.header}". Reconhecido, mas o recomendado é usar o texto exato.` });
    }
  }

  for (const rule of model.columns) {
    if (rule.required && !headerIndex.has(norm(rule.header)))
      issues.push({ kind: "missing_column", row: 1, column: rule.header, message: `Coluna obrigatória "${rule.header}" não encontrada.` });
  }

  data.rows.forEach((row, r) => {
    if (row.every((c) => !c?.trim())) return; // linha totalmente vazia é ignorada
    const sheetRow = r + 2;
    for (const rule of model.columns) {
      const idx = headerIndex.get(norm(rule.header));
      if (idx === undefined) continue;
      const v = (row[idx] ?? "").trim();
      if (!v) {
        if (!rule.allowEmpty)
          issues.push({ kind: "empty_cell", row: sheetRow, column: rule.header, columnLetter: columnLetter(idx), message: `Campo "${rule.header}" está vazio.` });
        continue;
      }
      if (!checkValue(v, rule))
        issues.push({ kind: "invalid_format", row: sheetRow, column: rule.header, columnLetter: columnLetter(idx), value: v, message: `Esperado ${TYPE_LABEL[rule.type]}${rule.type === "enum" ? ` (${(rule.enumValues ?? []).join(", ")})` : ""}.` });
    }
  });

  const count = (k: IssueKind) => issues.filter((i) => i.kind === k).length;
  return {
    headers: count("duplicate_header") === 0, // colunas não reconhecidas têm linha própria no resumo
    requiredColumns: count("missing_column") === 0,
    dataFormat: count("invalid_format") === 0,
    emptyCells: count("empty_cell"),
    unknownColumns: count("unknown_column"),
    headerVariations: count("header_variation"),
    totalRows: data.rows.filter((r) => r.some((c) => c?.trim())).length,
    issues,
  };
}

/** Parser CSV (RFC 4180) com detecção de separador ; ou , */
export function parseCsv(text: string, fileName = "planilha.csv"): SheetData {
  const clean = text.replace(/^﻿/, "");
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? "";
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [headers = [], ...rest] = rows;
  return { fileName, headers, rows: rest };
}
