/**
 * PINT AE pre-check rules with plain-language fix instructions.
 *
 * IMPORTANT: No silent data fixes. Every invalid or ambiguous value is reported
 * as a named issue with what was received and how the user should fix it.
 *
 * NOTE: These rules perform structural and arithmetic pre-checks only.
 * They have NOT yet been verified against the official OpenPeppol PINT AE
 * Schematron/XSD release. Do not treat passing results as compliant or ASP-ready.
 */
import {
  absDec,
  addDec,
  cmpDec,
  divBy100,
  formatMoney,
  mulDec,
  parseDecimal,
  subDec,
} from "./decimal.js";
import {
  CREDIT_NOTE_REASON_CODES,
  DocumentTypeCode,
  EMIRATE_CODES,
  EMIRATE_NAME_TO_CODE,
  Invoice,
  isCreditNoteCode,
  isTaxDocumentCode,
  TAX_CATEGORIES,
} from "./models.js";

export type IssueSeverity = "error" | "warning";

export interface ValidationIssue {
  rule_id: string;
  severity: IssueSeverity;
  field: string;
  value: string;
  message: string;
  fix: string;
}

export interface ComputedTotals {
  lines_excl_vat: string;
  recalculated_vat: string;
  recalculated_incl_vat: string;
  stated_excl_vat: string;
  stated_vat: string;
  stated_incl_vat: string;
  matches: boolean;
}

export interface RuleCheckResult {
  passed: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  issues: ValidationIssue[];
  computed: ComputedTotals;
}

const TOL = parseDecimal("0.01");
const ZERO = parseDecimal("0");
const VALID_DOC_TYPES = new Set<string>(Object.values(DocumentTypeCode));
const VALID_EMIRATES = new Set<string>(Object.keys(EMIRATE_CODES));
const VALID_TAX_CATEGORIES = new Set<string>(Object.keys(TAX_CATEGORIES));
const VALID_CN_REASONS = new Set<string>(Object.keys(CREDIT_NOTE_REASON_CODES));

function isValidIsoCalendarDate(raw: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function isTrnValid(trn: string): boolean {
  return /^\d{15}$/.test(trn);
}

function isValidCurrencyCode(code: string): boolean {
  return /^[A-Z]{3}$/.test(code);
}

export interface RuleContext {
  existingInvoiceNumbers?: Set<string>;
}

export function checkInvoice(
  inv: Invoice,
  ctx: RuleContext = {}
): RuleCheckResult {
  const issues: ValidationIssue[] = [];
  const add = (
    rule_id: string,
    severity: IssueSeverity,
    field: string,
    value: string | null | undefined,
    message: string,
    fix: string
  ) => {
    issues.push({
      rule_id,
      severity,
      field,
      value: value === null || value === undefined || value === "" ? "(empty)" : String(value),
      message,
      fix,
    });
  };

  // Document type code (380, 480, 381, 81)
  const docType = inv.document_type_code;
  const isTax = isTaxDocumentCode(docType);
  const isCN = isCreditNoteCode(docType);
  if (!VALID_DOC_TYPES.has(docType)) {
    add(
      "AE-DOC-001",
      "error",
      "document_type_code",
      docType,
      "Unsupported document type code for PINT AE.",
      "Use 380 (tax invoice), 480 (out-of-scope / commercial invoice), 381 (tax credit note), or 81 (out-of-scope credit note)."
    );
  }

  // Invoice number & duplicate check
  if (!inv.invoice_number) {
    add(
      "AE-ID-001",
      "error",
      "invoice_number",
      inv.invoice_number,
      "Invoice or credit note number is missing.",
      "Enter a unique document number matching your accounting system."
    );
  } else if (ctx.existingInvoiceNumbers?.has(inv.invoice_number)) {
    add(
      "AE-ID-002",
      "error",
      "invoice_number",
      inv.invoice_number,
      `Duplicate document number '${inv.invoice_number}' already exists for this company.`,
      "Remove the duplicate row or assign a unique document number before re-uploading."
    );
  }

  // Issue date & due date
  if (!isValidIsoCalendarDate(inv.issue_date)) {
    add(
      "AE-DATE-001",
      "error",
      "issue_date",
      inv.issue_date,
      "Issue date is missing or is not a real calendar date in YYYY-MM-DD format.",
      "Change the issue date to a valid calendar date formatted as YYYY-MM-DD (for example, 2026-12-22)."
    );
  }
  if (inv.due_date !== null) {
    if (!isValidIsoCalendarDate(inv.due_date)) {
      add(
        "AE-DATE-002",
        "error",
        "due_date",
        inv.due_date,
        "Due date is not a valid calendar date in YYYY-MM-DD format.",
        "Enter a valid YYYY-MM-DD date or leave due_date empty."
      );
    } else if (isValidIsoCalendarDate(inv.issue_date) && inv.due_date < inv.issue_date) {
      add(
        "AE-DATE-003",
        "error",
        "due_date",
        inv.due_date,
        `Due date (${inv.due_date}) is earlier than issue date (${inv.issue_date}).`,
        "Set the due date on or after the issue date."
      );
    }
  }

  // Currency & FX rules
  if (!isValidCurrencyCode(inv.currency)) {
    add(
      "AE-CUR-001",
      "error",
      "currency",
      inv.currency,
      "Document currency must be a 3-letter uppercase ISO 4217 code.",
      "Use a 3-letter currency code such as AED, USD, EUR, or GBP."
    );
  }
  const isForeign = inv.currency !== "AED";
  if (isForeign) {
    if (inv.exchange_rate_to_aed === null) {
      add(
        "AE-CUR-002",
        "error",
        "exchange_rate_to_aed",
        null,
        `Foreign currency invoice (${inv.currency}) requires an exchange rate to AED.`,
        "Add the Central Bank / applicable AED conversion rate used for VAT reporting (TaxCurrencyCode = AED)."
      );
    } else if (cmpDec(parseDecimal(inv.exchange_rate_to_aed), ZERO) <= 0) {
      add(
        "AE-CUR-003",
        "error",
        "exchange_rate_to_aed",
        inv.exchange_rate_to_aed,
        "Exchange rate to AED must be greater than zero.",
        "Provide a positive decimal exchange rate from document currency to AED."
      );
    }
  }

  // Credit note checks (381 / 81)
  if (isCN) {
    const code = inv.credit_note_reason_code;
    if (!code) {
      add(
        "AE-CN-001",
        "error",
        "credit_note_reason_code",
        null,
        "Credit note reason code (BTAE-03) is required for document types 381 and 81.",
        `Choose one of: ${Array.from(VALID_CN_REASONS).join(", ")}.`
      );
    } else if (!VALID_CN_REASONS.has(code)) {
      add(
        "AE-CN-002",
        "error",
        "credit_note_reason_code",
        code,
        `Unknown credit note reason code '${code}'.`,
        `Replace with an official code: ${Array.from(VALID_CN_REASONS).join(", ")}.`
      );
    }
    if (!inv.preceding_invoice_ref && code !== "VD") {
      add(
        "AE-CN-003",
        "error",
        "preceding_invoice_ref",
        null,
        "Credit note must reference the preceding invoice number (unless reason code is VD for volume discount).",
        "Enter the original invoice number in preceding_invoice_ref, or set credit_note_reason_code to VD if this is a volume discount."
      );
    }
  }

  // Seller checks
  if (!inv.seller.name) {
    add(
      "AE-SEL-001",
      "error",
      "seller.name",
      inv.seller.name,
      "Seller legal name is required.",
      "Enter the seller's registered legal name matching its trade licence."
    );
  }
  if (isTax) {
    if (!inv.seller.trn) {
      add(
        "AE-SEL-002",
        "error",
        "seller.trn",
        null,
        "Seller 15-digit TRN is mandatory for tax invoices (380) and tax credit notes (381).",
        "Add the seller's 15-digit numeric UAE Tax Registration Number (no spaces or dashes)."
      );
    } else if (!isTrnValid(inv.seller.trn)) {
      add(
        "AE-SEL-003",
        "error",
        "seller.trn",
        inv.seller.trn,
        "Seller TRN must be exactly 15 numeric digits.",
        "Remove spaces/letters and enter the full 15-digit TRN."
      );
    }
    const licenceFields = [
      ["trade_licence_number", "seller.trade_licence_number", "trade licence number"],
      ["licence_type", "seller.licence_type", "licence type (e.g., Commercial)"],
      ["licence_issuing_authority", "seller.licence_issuing_authority", "licence issuing authority (e.g., Dubai DED)"],
    ] as const;
    for (const [key, field, label] of licenceFields) {
      if (!inv.seller[key]) {
        add(
          "AE-SEL-004",
          "error",
          field,
          null,
          `Seller ${label} is missing.`,
          `Populate ${field} from the seller's trade licence.`
        );
      }
    }
  }

  // Emirate code check (seller & buyer, NO silent fix from name -> code!)
  const checkEmirate = (
    role: "seller" | "buyer",
    country: string,
    raw: string | null,
    required: boolean
  ) => {
    if (country !== "AE") return;
    if (!raw) {
      if (required) {
        add(
          "AE-LOC-001",
          "error",
          `${role}.emirate`,
          null,
          `${role === "seller" ? "Seller" : "Buyer"} UAE emirate code is required.`,
          `Enter one of the 3-letter PINT AE emirate codes: ${Array.from(VALID_EMIRATES).join(", ")}.`
        );
      }
      return;
    }
    if (!VALID_EMIRATES.has(raw)) {
      const suggestion = EMIRATE_NAME_TO_CODE[raw.toLowerCase()];
      add(
        "AE-LOC-002",
        "error",
        `${role}.emirate`,
        raw,
        `Emirate value '${raw}' is not a 3-letter PINT AE CountrySubentity code (ibr-145-ae).`,
        suggestion
          ? `No automatic change was made. Replace '${raw}' with '${suggestion}' (${EMIRATE_CODES[suggestion]}).`
          : `Replace '${raw}' with one of: AUH, DXB, SHJ, AJM, UAQ, RAK, FUJ.`
      );
    }
  };
  checkEmirate("seller", inv.seller.country_code, inv.seller.emirate, isTax);
  checkEmirate("buyer", inv.buyer.country_code, inv.buyer.emirate, false);

  // Seller electronic address check (recommended/warn if missing when TRN present)
  if (!inv.seller.electronic_address) {
    add(
      "AE-SEL-005",
      "warning",
      "seller.electronic_address",
      null,
      "Seller electronic address (Peppol endpoint 0235) is missing.",
      "Set seller electronic_address to 0235 followed by the first 10 digits of the seller TRN."
    );
  } else if (
    inv.seller.trn &&
    isTrnValid(inv.seller.trn) &&
    inv.seller.electronic_address !== `0235${inv.seller.trn.slice(0, 10)}`
  ) {
    add(
      "AE-SEL-006",
      "error",
      "seller.electronic_address",
      inv.seller.electronic_address,
      "Seller electronic address does not match 0235 + first 10 digits of seller TRN.",
      `Update seller.electronic_address to 0235${inv.seller.trn.slice(0, 10)}.`
    );
  }

  // Buyer checks
  if (!inv.buyer.name) {
    add(
      "AE-BUY-001",
      "error",
      "buyer.name",
      inv.buyer.name,
      "Buyer legal name is required.",
      "Enter the buyer's registered legal name."
    );
  }
  if (isTax) {
    if (!inv.buyer.trn) {
      add(
        "AE-BUY-002",
        "error",
        "buyer.trn",
        null,
        "Buyer 15-digit TRN is mandatory for B2B tax invoices (380) and tax credit notes (381).",
        "Obtain and enter the buyer's 15-digit numeric TRN from their VAT certificate."
      );
    } else if (!isTrnValid(inv.buyer.trn)) {
      add(
        "AE-BUY-003",
        "error",
        "buyer.trn",
        inv.buyer.trn,
        "Buyer TRN must be exactly 15 numeric digits.",
        "Remove spaces/letters and enter the full 15-digit TRN."
      );
    }
  }
  if (!inv.buyer.electronic_address) {
    add(
      "AE-BUY-004",
      "error",
      "buyer.electronic_address",
      null,
      "Buyer electronic address (Peppol scheme 0235) is missing.",
      inv.buyer.trn && isTrnValid(inv.buyer.trn)
        ? `Confirm the buyer's Peppol endpoint and enter 0235${inv.buyer.trn.slice(0, 10)}.`
        : "Confirm and enter the buyer's 0235-prefixed electronic address."
    );
  } else if (
    inv.buyer.trn &&
    isTrnValid(inv.buyer.trn) &&
    inv.buyer.electronic_address !== `0235${inv.buyer.trn.slice(0, 10)}`
  ) {
    add(
      "AE-BUY-005",
      "error",
      "buyer.electronic_address",
      inv.buyer.electronic_address,
      "Buyer electronic address does not match 0235 + first 10 digits of buyer TRN.",
      `Verify the buyer's TRN and update buyer.electronic_address to 0235${inv.buyer.trn.slice(0, 10)}.`
    );
  }

  // Line checks & VAT recalculation from lines
  let linesExclVat = ZERO;
  let recalculatedVat = ZERO;

  inv.lines.forEach((line, i) => {
    const qty = parseDecimal(line.quantity);
    const price = parseDecimal(line.unit_price);
    const lineExt = mulDec(qty, price);
    linesExclVat = addDec(linesExclVat, lineExt);

    if (!line.description) {
      add(
        "AE-LINE-001",
        "error",
        `lines[${i}].description`,
        line.description,
        `Line ${i + 1} description is empty.`,
        "Add a clear description of the goods or service supplied."
      );
    }
    if (cmpDec(qty, ZERO) <= 0) {
      add(
        "AE-LINE-002",
        "error",
        `lines[${i}].quantity`,
        line.quantity,
        `Line ${i + 1} quantity must be greater than zero.`,
        "Enter a positive quantity (for credit notes, use document type 381 or 81 with positive quantities)."
      );
    }
    if (cmpDec(price, ZERO) < 0) {
      add(
        "AE-LINE-003",
        "error",
        `lines[${i}].unit_price`,
        line.unit_price,
        `Line ${i + 1} unit price cannot be negative.`,
        "Enter a non-negative unit price."
      );
    }
    if (!line.unit_of_measure) {
      add(
        "AE-LINE-004",
        "error",
        `lines[${i}].unit_of_measure`,
        null,
        `Line ${i + 1} is missing a UN/ECE unit of measure code.`,
        "Add a valid unit code such as EA (each), HUR (hours), KGM (kilograms), or DAY (days)."
      );
    }

    const cat = line.tax_category ? line.tax_category.toUpperCase() : null;
    const rate = line.vat_rate_percent !== null ? parseDecimal(line.vat_rate_percent) : null;

    if (!cat) {
      if (isTax) {
        add(
          "AE-TAX-001",
          "error",
          `lines[${i}].tax_category`,
          null,
          `Line ${i + 1} is missing a tax category code.`,
          "Specify one of: S (standard 5%), Z (zero-rated), E (exempt), AE (reverse charge), O (out of scope), N (not subject)."
        );
      }
    } else if (!VALID_TAX_CATEGORIES.has(cat)) {
      add(
        "AE-TAX-002",
        "error",
        `lines[${i}].tax_category`,
        line.tax_category,
        `Line ${i + 1} uses unknown tax category '${line.tax_category}'.`,
        "Replace with a valid PINT AE code: S, Z, E, AE, O, or N."
      );
    } else if (cat === "S") {
      if (rate === null || cmpDec(rate, ZERO) <= 0) {
        add(
          "AE-TAX-003",
          "error",
          `lines[${i}].vat_rate_percent`,
          line.vat_rate_percent,
          `Line ${i + 1} has standard category 'S' but VAT rate is missing or zero.`,
          "Set vat_rate_percent to 5 for standard UAE VAT supplies."
        );
      } else {
        recalculatedVat = addDec(recalculatedVat, divBy100(mulDec(lineExt, rate)));
      }
    } else if (cat === "AE") {
      // PINT AE reverse charge: rate declared (> 0), invoice tax amount MUST be 0.
      if (rate === null || cmpDec(rate, ZERO) <= 0) {
        add(
          "AE-RCM-001",
          "error",
          `lines[${i}].vat_rate_percent`,
          line.vat_rate_percent,
          `Line ${i + 1} uses Reverse Charge ('AE') but VAT rate is missing or zero.`,
          "Declare the applicable VAT rate (for example, 5) while keeping the invoice-level VAT amount at 0.00."
        );
      }
      if (!line.rcm_type_code) {
        add(
          "AE-RCM-002",
          "warning",
          `lines[${i}].rcm_type_code`,
          null,
          `Line ${i + 1} uses Reverse Charge ('AE') without an RCM goods/service classification code.`,
          "Verify whether your supply requires an RCM type code under the current PINT AE code list before submitting through an ASP."
        );
      }
      // Note: recalculatedVat adds 0 for AE reverse charge!
    } else if (cat === "Z" || cat === "E" || cat === "O" || cat === "N") {
      if (rate !== null && cmpDec(rate, ZERO) !== 0) {
        add(
          "AE-TAX-004",
          "error",
          `lines[${i}].vat_rate_percent`,
          line.vat_rate_percent,
          `Line ${i + 1} uses category '${cat}' which must have a 0% VAT rate.`,
          "Change vat_rate_percent to 0, or change tax_category to 'S' if VAT applies."
        );
      }
      // Out-of-scope document type warning if taxable category is mixed in
      if (!isTax && cat === "Z") {
        add(
          "AE-DOC-002",
          "warning",
          `lines[${i}].tax_category`,
          cat,
          `Out-of-scope document type (${docType}) contains zero-rated line '${cat}'.`,
          "Confirm with your tax advisor whether this document should use type 380 (tax invoice) or 381 (tax credit note)."
        );
      }
    }

    if (isForeign && (line.line_vat_aed === null || line.line_total_aed === null)) {
      add(
        "AE-CUR-004",
        "error",
        `lines[${i}].line_vat_aed`,
        null,
        `Foreign currency (${inv.currency}) line ${i + 1} is missing AED VAT and/or AED line total.`,
        "Supply both line_vat_aed and line_total_aed converted at the declared exchange rate."
      );
    }
  });

  // Document-level totals & recalculated VAT check
  const statedExcl = parseDecimal(inv.total_excl_vat);
  const statedVat = parseDecimal(inv.total_vat);
  const statedIncl = parseDecimal(inv.total_incl_vat);
  const recalculatedIncl = addDec(linesExclVat, recalculatedVat);

  const exclMatch = cmpDec(absDec(subDec(linesExclVat, statedExcl)), TOL) <= 0;
  const vatMatch = cmpDec(absDec(subDec(recalculatedVat, statedVat)), TOL) <= 0;
  const inclMatch = cmpDec(absDec(subDec(addDec(statedExcl, statedVat), statedIncl)), TOL) <= 0;

  if (!exclMatch) {
    add(
      "AE-TOT-001",
      "error",
      "total_excl_vat",
      formatMoney(statedExcl),
      `Stated subtotal (${formatMoney(statedExcl)}) does not match sum of lines (${formatMoney(linesExclVat)}).`,
      `Update total_excl_vat to ${formatMoney(linesExclVat)} or fix line quantities/unit prices.`
    );
  }
  if (!vatMatch) {
    add(
      "AE-TOT-002",
      "error",
      "total_vat",
      formatMoney(statedVat),
      `Stated VAT (${formatMoney(statedVat)}) does not match VAT recalculated from lines (${formatMoney(recalculatedVat)}). Note: Reverse Charge (AE) contributes 0.00 to invoice VAT.`,
      `Verify line tax categories and rates, then set total_vat to ${formatMoney(recalculatedVat)}.`
    );
  }
  if (!inclMatch) {
    add(
      "AE-TOT-003",
      "error",
      "total_incl_vat",
      formatMoney(statedIncl),
      `Stated total incl. VAT (${formatMoney(statedIncl)}) does not match subtotal + VAT (${formatMoney(addDec(statedExcl, statedVat))}).`,
      `Update total_incl_vat to ${formatMoney(addDec(statedExcl, statedVat))}.`
    );
  }

  if (!isTax && cmpDec(statedVat, ZERO) > 0) {
    add(
      "AE-DOC-003",
      "error",
      "total_vat",
      formatMoney(statedVat),
      `Out-of-scope document type (${docType}) cannot charge VAT (${formatMoney(statedVat)}).`,
      "Use document type 380/381 if VAT applies, or set VAT to 0.00 if genuinely out of scope."
    );
  }

  const errors = issues.filter((i) => i.severity === "error");
  const warnings = issues.filter((i) => i.severity === "warning");

  return {
    passed: errors.length === 0,
    errors,
    warnings,
    issues,
    computed: {
      lines_excl_vat: formatMoney(linesExclVat),
      recalculated_vat: formatMoney(recalculatedVat),
      recalculated_incl_vat: formatMoney(recalculatedIncl),
      stated_excl_vat: formatMoney(statedExcl),
      stated_vat: formatMoney(statedVat),
      stated_incl_vat: formatMoney(statedIncl),
      matches: exclMatch && vatMatch && inclMatch,
    },
  };
}

export interface MandatoryFieldRow {
  field: string;
  mandatoryFor: string;
  inputColumn: string;
  aliases: string;
  ruleId: string;
  xmlElement: string;
  testCase: string;
}

export const MANDATORY_FIELD_MATRIX: MandatoryFieldRow[] = [
  {
    field: "Document type code",
    mandatoryFor: "All (380, 480, 381, 81)",
    inputColumn: "document_type_code",
    aliases: "doc_type, invoice_type, type_code, voucher_type",
    ruleId: "AE-DOC-001",
    xmlElement: "cbc:InvoiceTypeCode / cbc:CreditNoteTypeCode",
    testCase: "invalid_doc_type_code, valid_credit_note_381",
  },
  {
    field: "Invoice / CN number",
    mandatoryFor: "All",
    inputColumn: "invoice_number",
    aliases: "invoice #, inv_no, bill number, voucher no",
    ruleId: "AE-ID-001, AE-ID-002",
    xmlElement: "cbc:ID",
    testCase: "duplicate_invoice_number_blocked",
  },
  {
    field: "Issue date",
    mandatoryFor: "All",
    inputColumn: "issue_date",
    aliases: "invoice_date, date, voucher_date, txn_date",
    ruleId: "AE-DATE-001",
    xmlElement: "cbc:IssueDate",
    testCase: "invalid_calendar_date_feb30",
  },
  {
    field: "Due date",
    mandatoryFor: "Optional",
    inputColumn: "due_date",
    aliases: "payment_due_date, term_date",
    ruleId: "AE-DATE-002, AE-DATE-003",
    xmlElement: "cbc:DueDate",
    testCase: "due_date_before_issue_date",
  },
  {
    field: "Document currency",
    mandatoryFor: "All",
    inputColumn: "currency",
    aliases: "currency_code, ccy, invoice_currency",
    ruleId: "AE-CUR-001",
    xmlElement: "cbc:DocumentCurrencyCode",
    testCase: "valid_usd_with_fx_and_aed",
  },
  {
    field: "Exchange rate to AED",
    mandatoryFor: "Foreign currency (!= AED)",
    inputColumn: "exchange_rate_to_aed",
    aliases: "exchange_rate, fx_rate, rate_to_aed",
    ruleId: "AE-CUR-002, AE-CUR-003",
    xmlElement: "cbc:TaxCurrencyCode + cac:TaxExchangeRate/cbc:CalculationRate",
    testCase: "foreign_currency_missing_fx_rate",
  },
  {
    field: "Preceding invoice ref",
    mandatoryFor: "Credit notes (381/81, except VD)",
    inputColumn: "preceding_invoice_ref",
    aliases: "original_invoice, ref_invoice, billing_reference",
    ruleId: "AE-CN-003",
    xmlElement: "cac:BillingReference/cac:InvoiceDocumentReference/cbc:ID",
    testCase: "credit_note_missing_preceding_ref",
  },
  {
    field: "Credit note reason code",
    mandatoryFor: "Credit notes (381/81)",
    inputColumn: "credit_note_reason_code",
    aliases: "reason_code, cn_reason_code, discrepancy_code",
    ruleId: "AE-CN-001, AE-CN-002",
    xmlElement: "cac:DiscrepancyResponse/cbc:ResponseCode",
    testCase: "valid_credit_note_381, invalid_cn_reason",
  },
  {
    field: "Seller legal name",
    mandatoryFor: "All",
    inputColumn: "seller_name",
    aliases: "supplier_name, company_name, vendor_name",
    ruleId: "AE-SEL-001",
    xmlElement: "cac:AccountingSupplierParty/.../cbc:RegistrationName",
    testCase: "valid_standard_380",
  },
  {
    field: "Seller TRN (15 digits)",
    mandatoryFor: "Tax docs (380, 381)",
    inputColumn: "seller_trn",
    aliases: "supplier_trn, seller_tax_id, seller_vat_no",
    ruleId: "AE-SEL-002, AE-SEL-003",
    xmlElement: "cac:AccountingSupplierParty/.../cac:PartyTaxScheme/cbc:CompanyID",
    testCase: "bad_seller_trn_format",
  },
  {
    field: "Seller trade licence fields",
    mandatoryFor: "Tax docs (380, 381)",
    inputColumn: "seller_trade_licence_number, seller_licence_type, seller_licence_issuing_authority",
    aliases: "trade_license_no, licence_authority, license_type",
    ruleId: "AE-SEL-004",
    xmlElement: "cac:PartyLegalEntity / AdditionalDocumentReference (verify Schematron)",
    testCase: "missing_seller_licence",
  },
  {
    field: "Seller emirate code",
    mandatoryFor: "Tax docs (AE country)",
    inputColumn: "seller_emirate",
    aliases: "seller_emirate_code, supplier_emirate, seller_state",
    ruleId: "AE-LOC-001, AE-LOC-002",
    xmlElement: "cac:AccountingSupplierParty/.../cbc:CountrySubentity",
    testCase: "emirate_name_not_silently_fixed",
  },
  {
    field: "Buyer TRN (15 digits)",
    mandatoryFor: "Tax docs (380, 381)",
    inputColumn: "buyer_trn",
    aliases: "customer_trn, buyer_tax_id, client_trn, tax_registration_number",
    ruleId: "AE-BUY-002, AE-BUY-003",
    xmlElement: "cac:AccountingCustomerParty/.../cac:PartyTaxScheme/cbc:CompanyID",
    testCase: "missing_buyer_trn",
  },
  {
    field: "Buyer electronic address",
    mandatoryFor: "All",
    inputColumn: "buyer_electronic_address",
    aliases: "buyer_peppol_id, customer_endpoint, endpoint_id",
    ruleId: "AE-BUY-004, AE-BUY-005",
    xmlElement: "cac:AccountingCustomerParty/.../cbc:EndpointID[@schemeID='0235']",
    testCase: "buyer_endpoint_mismatch",
  },
  {
    field: "Line description / qty / price",
    mandatoryFor: "All lines",
    inputColumn: "description, quantity, unit_price",
    aliases: "item_name, qty, rate, unit_cost, amount",
    ruleId: "AE-LINE-001..003",
    xmlElement: "cac:Item/cbc:Name, cbc:InvoicedQuantity, cac:Price/cbc:PriceAmount",
    testCase: "valid_two_lines_recalc",
  },
  {
    field: "Unit of measure",
    mandatoryFor: "All lines",
    inputColumn: "unit_of_measure",
    aliases: "uom, unit, usage_unit",
    ruleId: "AE-LINE-004",
    xmlElement: "cbc:InvoicedQuantity[@unitCode]",
    testCase: "valid_goods_ea",
  },
  {
    field: "Tax category & VAT rate",
    mandatoryFor: "Tax docs (S/Z/E/AE/O/N)",
    inputColumn: "tax_category, vat_rate_percent",
    aliases: "vat_category, tax_code, tax_percentage, item_tax_rate",
    ruleId: "AE-TAX-001..004, AE-RCM-001",
    xmlElement: "cac:ClassifiedTaxCategory/cbc:ID, cbc:Percent",
    testCase: "valid_reverse_charge_ae, wrong_vat_recalculated",
  },
  {
    field: "Line VAT & Total in AED",
    mandatoryFor: "Foreign currency (!= AED)",
    inputColumn: "line_vat_aed, line_total_aed",
    aliases: "vat_aed, total_aed",
    ruleId: "AE-CUR-004",
    xmlElement: "TaxCurrencyCode=AED + TaxSubtotal (verify Schematron mapping)",
    testCase: "foreign_currency_missing_aed_lines",
  },
  {
    field: "Recalculated totals",
    mandatoryFor: "All",
    inputColumn: "total_excl_vat, total_vat, total_incl_vat",
    aliases: "subtotal, sub_total, tax_total, grand_total, total",
    ruleId: "AE-TOT-001..003",
    xmlElement: "cac:LegalMonetaryTotal, cac:TaxTotal/cbc:TaxAmount",
    testCase: "wrong_stated_vat_rejected",
  },
];

export const REGULATORY_TIMELINE = {
  source: "https://mof.gov.ae/en/about-us/initiatives/einvoicing/",
  note: "Summarized from MoF UAE e-invoicing announcements and Cabinet Decision No. 173 of 2026. Verify directly on mof.gov.ae before relying on dates or penalties for compliance planning.",
  phases: [
    {
      group: "Phase 1 — Large businesses (revenue ≥ AED 50M)",
      aspDeadline: "30 October 2026 (extended from July 2026)",
      goLive: "1 January 2027",
    },
    {
      group: "Phase 2 — SMEs & other businesses (revenue < AED 50M)",
      aspDeadline: "31 March 2027",
      goLive: "1 July 2027",
    },
    {
      group: "Government entities",
      aspDeadline: "31 March 2027",
      goLive: "1 October 2027",
    },
  ],
  penalties: [
    "Failure to implement / appoint an ASP on time: AED 5,000 initial fine + AED 5,000 per month (or part), capped at AED 50,000 in 12 consecutive months.",
    "Failure to issue/transmit an e-invoice or e-credit note via the system: AED 100 per document, capped at AED 5,000 per calendar month.",
    "Late update of FTA-registered data with the ASP: AED 250 per day, capped at AED 5,000 per month.",
  ],
};
