/**
 * CSV and XLSX intake with column alias matching (Zoho, Tally, QuickBooks)
 * and explicit conflict detection across repeated rows of the same invoice.
 * No silent fixes: conflicts and unparseable rows are reported explicitly.
 */
import ExcelJS from "exceljs";
import { Invoice, InvoiceSchema } from "./models.js";

export type CanonicalField =
  | "document_type_code"
  | "invoice_number"
  | "issue_date"
  | "due_date"
  | "currency"
  | "exchange_rate_to_aed"
  | "preceding_invoice_ref"
  | "credit_note_reason_code"
  | "credit_note_reason_text"
  | "seller_name"
  | "seller_trn"
  | "seller_trade_licence_number"
  | "seller_licence_type"
  | "seller_licence_issuing_authority"
  | "seller_address_line"
  | "seller_emirate"
  | "seller_country_code"
  | "seller_electronic_address"
  | "buyer_name"
  | "buyer_trn"
  | "buyer_address_line"
  | "buyer_emirate"
  | "buyer_country_code"
  | "buyer_electronic_address"
  | "description"
  | "quantity"
  | "unit_price"
  | "unit_of_measure"
  | "tax_category"
  | "vat_rate_percent"
  | "rcm_type_code"
  | "line_vat_aed"
  | "line_total_aed"
  | "total_excl_vat"
  | "total_vat"
  | "total_incl_vat";

const FIELD_ALIASES: Record<CanonicalField, string[]> = {
  document_type_code: ["document_type_code", "doc_type", "invoice_type", "type_code", "voucher_type", "document_type", "transaction_type"],
  invoice_number: ["invoice_number", "invoice #", "invoice_no", "inv_no", "bill_number", "voucher_no", "voucher_number", "invoice id", "doc_number", "num", "no"],
  issue_date: ["issue_date", "invoice_date", "date", "voucher_date", "txn_date", "transaction_date"],
  due_date: ["due_date", "payment_due_date", "term_date"],
  currency: ["currency", "currency_code", "ccy", "invoice_currency"],
  exchange_rate_to_aed: ["exchange_rate_to_aed", "exchange_rate", "fx_rate", "rate_to_aed"],
  preceding_invoice_ref: ["preceding_invoice_ref", "original_invoice", "ref_invoice", "billing_reference", "original_invoice_no", "reference_invoice"],
  credit_note_reason_code: ["credit_note_reason_code", "reason_code", "cn_reason_code", "discrepancy_code"],
  credit_note_reason_text: ["credit_note_reason_text", "reason_description", "credit_reason", "discrepancy_description"],
  seller_name: ["seller_name", "supplier_name", "company_name", "vendor_name", "from_name"],
  seller_trn: ["seller_trn", "supplier_trn", "seller_tax_id", "seller_vat_no", "company_trn", "seller_tax_registration_number"],
  seller_trade_licence_number: ["seller_trade_licence_number", "seller_trade_license_number", "trade_licence_no", "trade_license_no", "licence_number", "license_number"],
  seller_licence_type: ["seller_licence_type", "seller_license_type", "licence_type", "license_type"],
  seller_licence_issuing_authority: ["seller_licence_issuing_authority", "seller_license_issuing_authority", "licence_authority", "issuing_authority"],
  seller_address_line: ["seller_address_line", "seller_address", "supplier_address"],
  seller_emirate: ["seller_emirate", "seller_emirate_code", "supplier_emirate", "seller_state"],
  seller_country_code: ["seller_country_code", "seller_country", "supplier_country"],
  seller_electronic_address: ["seller_electronic_address", "seller_peppol_id", "seller_endpoint"],
  buyer_name: ["buyer_name", "customer_name", "customer", "client_name", "bill_to_name", "party_name", "party_ledger"],
  buyer_trn: ["buyer_trn", "customer_trn", "buyer_tax_id", "client_trn", "customer_tax_id", "tax_registration_number", "vat_reg_no", "vat_trn_no", "tax_id", "tax_registration_number_trn", "customer_vat_no"],
  buyer_address_line: ["buyer_address_line", "buyer_address", "customer_address", "billing_address"],
  buyer_emirate: ["buyer_emirate", "buyer_emirate_code", "customer_emirate", "billing_state", "emirate", "place_of_supply"],
  buyer_country_code: ["buyer_country_code", "buyer_country", "customer_country"],
  buyer_electronic_address: ["buyer_electronic_address", "buyer_peppol_id", "customer_endpoint", "endpoint_id"],
  description: ["description", "item_name", "item_desc", "stock_item", "particulars", "line_description", "product_service", "memo_description"],
  quantity: ["quantity", "qty", "billed_qty", "item_qty"],
  unit_price: ["unit_price", "item_price", "rate", "unit_cost", "price"],
  unit_of_measure: ["unit_of_measure", "uom", "unit", "usage_unit", "per"],
  tax_category: ["tax_category", "vat_category", "tax_code", "item_tax_code", "tax_type", "tax_name"],
  vat_rate_percent: ["vat_rate_percent", "vat_rate", "tax_percentage", "item_tax_rate", "item_tax_percent", "item_tax", "tax_rate", "gst_vat_rate"],
  rcm_type_code: ["rcm_type_code", "rcm_code", "reverse_charge_code"],
  line_vat_aed: ["line_vat_aed", "vat_aed", "tax_amount_aed"],
  line_total_aed: ["line_total_aed", "total_aed", "line_amount_aed"],
  total_excl_vat: ["total_excl_vat", "subtotal", "sub_total", "taxable_amount", "net_total", "net_amount"],
  total_vat: ["total_vat", "tax_total", "vat_total", "total_tax", "vat_amount", "item_tax_amount", "tax_amount", "output_vat"],
  total_incl_vat: ["total_incl_vat", "grand_total", "invoice_total", "total", "gross_total"],
};

const ALIAS_LOOKUP = new Map<string, CanonicalField>();
for (const [canonical, aliases] of Object.entries(FIELD_ALIASES) as Array<
  [CanonicalField, string[]]
>) {
  for (const a of aliases) {
    ALIAS_LOOKUP.set(normalizeHeader(a), canonical);
  }
}

function normalizeHeader(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/%/g, "_percent")
    .replace(/[^\w#]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function clean(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  const s = String(value).trim();
  return s.length > 0 ? s : null;
}

export interface ColumnMatch {
  sourceHeader: string;
  mappedTo: CanonicalField | null;
}

export interface IntakeRowError {
  invoice_number: string;
  row_numbers: number[];
  message: string;
  fix: string;
}

export interface ParsedBatch {
  columnMatches: ColumnMatch[];
  invoices: Invoice[];
  rowErrors: IntakeRowError[];
  conflicts: IntakeRowError[];
}

const INVOICE_LEVEL_FIELDS: CanonicalField[] = [
  "document_type_code",
  "issue_date",
  "due_date",
  "currency",
  "exchange_rate_to_aed",
  "preceding_invoice_ref",
  "credit_note_reason_code",
  "seller_trn",
  "buyer_trn",
  "total_excl_vat",
  "total_vat",
  "total_incl_vat",
];

function parseCsvRows(text: string): string[][] {
  const input = text.startsWith("\uFEFF") ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      row.push(field);
      field = "";
      if (ch === "\r" && input[i + 1] === "\n") i++;
      if (row.some((c) => c.trim().length > 0)) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.trim().length > 0)) rows.push(row);
  }
  return rows;
}

function cellValueToString(val: ExcelJS.CellValue): string {
  if (val === null || val === undefined) return "";
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (typeof val === "object") {
    if ("result" in val && val.result !== undefined && val.result !== null) {
      return val.result instanceof Date
        ? val.result.toISOString().slice(0, 10)
        : String(val.result);
    }
    if ("richText" in val && Array.isArray(val.richText)) {
      return val.richText.map((r) => r.text).join("");
    }
    if ("text" in val && val.text !== undefined) {
      return String(val.text);
    }
  }
  return String(val);
}

export async function parseUploadFile(
  buffer: Buffer,
  filename: string
): Promise<ParsedBatch> {
  const lower = filename.toLowerCase();
  let rawRows: string[][];

  if (lower.endsWith(".xlsx")) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    if (!ws) {
      throw new Error("xlsx_no_worksheets");
    }
    rawRows = [];
    ws.eachRow({ includeEmpty: false }, (row) => {
      const cells: string[] = [];
      for (let c = 1; c <= row.cellCount; c++) {
        cells.push(cellValueToString(row.getCell(c).value));
      }
      if (cells.some((x) => x.trim().length > 0)) {
        rawRows.push(cells);
      }
    });
  } else if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    rawRows = parseCsvRows(buffer.toString("utf-8"));
  } else {
    throw new Error("unsupported_file_type:upload .csv or .xlsx");
  }

  return parseTabularRows(rawRows);
}

function parseTabularRows(rawRows: string[][]): ParsedBatch {
  if (rawRows.length === 0) {
    throw new Error("file_missing_header");
  }

  const headers = rawRows[0].map((h) => h.trim());
  const columnMatches: ColumnMatch[] = headers.map((sourceHeader) => ({
    sourceHeader,
    mappedTo: ALIAS_LOOKUP.get(normalizeHeader(sourceHeader)) ?? null,
  }));

  const rowErrors: IntakeRowError[] = [];
  const conflicts: IntakeRowError[] = [];

  interface GroupEntry {
    firstRowNo: number;
    rowNumbers: number[];
    headerValues: Partial<Record<CanonicalField, string | null>>;
    data: Record<string, unknown>;
    conflicted: boolean;
  }

  const grouped = new Map<string, GroupEntry>();

  for (let i = 1; i < rawRows.length; i++) {
    const rowNo = i + 1;
    const cells = rawRows[i];
    const mapped: Partial<Record<CanonicalField, string | null>> = {};

    columnMatches.forEach((cm, colIdx) => {
      if (cm.mappedTo && mapped[cm.mappedTo] === undefined) {
        mapped[cm.mappedTo] = clean(cells[colIdx]);
      }
    });

    const invNo = mapped.invoice_number;
    if (!invNo) {
      rowErrors.push({
        invoice_number: `(row ${rowNo})`,
        row_numbers: [rowNo],
        message: `Row ${rowNo} is missing an invoice number.`,
        fix: "Add a value in the invoice_number column or remove blank stray rows.",
      });
      continue;
    }

    let entry = grouped.get(invNo);
    if (!entry) {
      entry = {
        firstRowNo: rowNo,
        rowNumbers: [rowNo],
        headerValues: { ...mapped },
        data: {
          document_type_code: mapped.document_type_code ?? "380",
          invoice_number: invNo,
          issue_date: mapped.issue_date ?? "",
          due_date: mapped.due_date ?? null,
          currency: mapped.currency ?? "AED",
          exchange_rate_to_aed: mapped.exchange_rate_to_aed ?? null,
          preceding_invoice_ref: mapped.preceding_invoice_ref ?? null,
          credit_note_reason_code: mapped.credit_note_reason_code ?? null,
          credit_note_reason_text: mapped.credit_note_reason_text ?? null,
          seller: {
            name: mapped.seller_name ?? "",
            trn: mapped.seller_trn ?? null,
            trade_licence_number: mapped.seller_trade_licence_number ?? null,
            licence_type: mapped.seller_licence_type ?? null,
            licence_issuing_authority: mapped.seller_licence_issuing_authority ?? null,
            address_line: mapped.seller_address_line ?? null,
            emirate: mapped.seller_emirate ?? null,
            country_code: mapped.seller_country_code ?? "AE",
            electronic_address: mapped.seller_electronic_address ?? null,
          },
          buyer: {
            name: mapped.buyer_name ?? "",
            trn: mapped.buyer_trn ?? null,
            address_line: mapped.buyer_address_line ?? null,
            emirate: mapped.buyer_emirate ?? null,
            country_code: mapped.buyer_country_code ?? "AE",
            electronic_address: mapped.buyer_electronic_address ?? null,
          },
          lines: [],
          total_excl_vat: mapped.total_excl_vat ?? "0",
          total_vat: mapped.total_vat ?? "0",
          total_incl_vat: mapped.total_incl_vat ?? "0",
        },
        conflicted: false,
      };
      grouped.set(invNo, entry);
    } else {
      entry.rowNumbers.push(rowNo);
      // Detect conflicting invoice-level values across repeated rows (NO silent overwrite!)
      for (const f of INVOICE_LEVEL_FIELDS) {
        const prev = entry.headerValues[f] ?? null;
        const curr = mapped[f] ?? null;
        if (prev !== curr && (prev !== null || curr !== null)) {
          entry.conflicted = true;
          conflicts.push({
            invoice_number: invNo,
            row_numbers: [entry.firstRowNo, rowNo],
            message: `Conflicting '${f}' for invoice ${invNo}: row ${entry.firstRowNo} has '${prev ?? "(empty)"}' while row ${rowNo} has '${curr ?? "(empty)"}'.`,
            fix: `Make '${f}' identical on all rows for invoice ${invNo} and re-upload.`,
          });
        }
      }
    }

    (entry.data.lines as unknown[]).push({
      description: mapped.description ?? "",
      quantity: mapped.quantity ?? "",
      unit_price: mapped.unit_price ?? "",
      unit_of_measure: mapped.unit_of_measure ?? null,
      tax_category: mapped.tax_category ?? null,
      vat_rate_percent: mapped.vat_rate_percent ?? null,
      rcm_type_code: mapped.rcm_type_code ?? null,
      line_vat_aed: mapped.line_vat_aed ?? null,
      line_total_aed: mapped.line_total_aed ?? null,
    });
  }

  const invoices: Invoice[] = [];
  for (const [invNo, entry] of grouped.entries()) {
    if (entry.conflicted) {
      continue;
    }
    const parsed = InvoiceSchema.safeParse(entry.data);
    if (!parsed.success) {
      const detail = parsed.error.issues
        .map((iss) => `${iss.path.join(".")}: ${iss.message}`)
        .join("; ");
      rowErrors.push({
        invoice_number: invNo,
        row_numbers: entry.rowNumbers,
        message: `Could not parse invoice ${invNo}: ${detail}`,
        fix: "Check numeric columns (quantity, unit_price, totals) contain valid numbers without currency symbols or text.",
      });
      continue;
    }
    invoices.push(parsed.data);
  }

  return { columnMatches, invoices, rowErrors, conflicts };
}

export interface FixExportRow {
  invoice_number: string;
  document_type: string;
  severity: string;
  rule_id: string;
  field: string;
  current_value: string;
  issue: string;
  how_to_fix: string;
}

export async function buildFixListWorkbook(
  rows: FixExportRow[],
  companyName: string
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "UAE E-Invoicing Pre-Check (Independent Tool)";
  wb.created = new Date();

  const ws = wb.addWorksheet("Fix List");
  ws.addRow([`UAE E-Invoicing Pre-Check — Fix List (${companyName})`]);
  ws.addRow([
    "Notice: Pre-check findings only. Not verified against official PINT AE Schematron/XSD. Not affiliated with FTA/MoF.",
  ]);
  ws.addRow([]);

  const headerRow = ws.addRow([
    "Invoice #",
    "Doc Type",
    "Severity",
    "Rule ID",
    "Field",
    "Current Value",
    "Issue",
    "How to Fix",
  ]);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF122334" },
  };

  for (const r of rows) {
    ws.addRow([
      r.invoice_number,
      r.document_type,
      r.severity.toUpperCase(),
      r.rule_id,
      r.field,
      r.current_value,
      r.issue,
      r.how_to_fix,
    ]);
  }

  ws.columns = [
    { width: 16 },
    { width: 10 },
    { width: 10 },
    { width: 13 },
    { width: 26 },
    { width: 20 },
    { width: 44 },
    { width: 48 },
  ];

  const out = await wb.xlsx.writeBuffer();
  return Buffer.from(out);
}
