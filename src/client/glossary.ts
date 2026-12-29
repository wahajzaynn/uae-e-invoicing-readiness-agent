/**
 * Plain-English glossary & helper tooltips for UAE small entrepreneurs.
 * Turns technical PINT AE / VAT terms into clear everyday language.
 */

export interface FieldHelp {
  title: string;
  body: string;
  example?: string;
}

export const FIELD_HELP: Record<string, FieldHelp> = {
  document_type_code: {
    title: "Document Type",
    body: "Choose whether you are sending a regular bill for goods/services or adjusting a past bill with a credit note.",
    example: "Use Tax Invoice (380) for standard UAE B2B sales.",
  },
  invoice_number: {
    title: "Invoice Number",
    body: "The unique reference printed on your invoice. Each document in your company must have its own number so you don't send duplicates.",
    example: "INV-2026-001",
  },
  issue_date: {
    title: "Issue Date",
    body: "The real calendar date the invoice was created. Must follow Year-Month-Day format.",
    example: "2026-12-22",
  },
  due_date: {
    title: "Due Date (optional)",
    body: "When your customer should pay you. Cannot be earlier than the issue date.",
    example: "2027-01-21",
  },
  currency: {
    title: "Currency",
    body: "The 3-letter currency used on the bill. If it's not AED, UAE rules require an AED exchange rate for VAT reporting.",
    example: "AED, USD, EUR, GBP",
  },
  exchange_rate_to_aed: {
    title: "Exchange Rate to AED",
    body: "How many UAE Dirhams equal 1 unit of your invoice currency. Required whenever the currency is not AED.",
    example: "3.6725 for USD to AED",
  },
  preceding_invoice_ref: {
    title: "Original Invoice Number",
    body: "Credit notes adjust a past invoice, so enter the original invoice number here (not required only for Volume Discounts).",
    example: "INV-2026-001",
  },
  credit_note_reason_code: {
    title: "Reason for Credit Note",
    body: "Pick the reason that best explains why you are crediting or reducing the original invoice.",
    example: "Goods returned / refund, price change, or tax error",
  },
  trn: {
    title: "Tax Registration Number (TRN)",
    body: "The 15-digit number on a UAE company's VAT certificate. Numbers only—remove any spaces or dashes.",
    example: "100123456700003",
  },
  trade_licence_number: {
    title: "Trade Licence Number",
    body: "Your official business licence number issued by your mainland DED or free zone authority.",
    example: "CN-100234",
  },
  licence_type: {
    title: "Licence Type",
    body: "The category printed on your trade licence.",
    example: "Commercial, Professional, or Industrial",
  },
  licence_issuing_authority: {
    title: "Issuing Authority",
    body: "The department or free zone that issued your trade licence.",
    example: "Dubai DED, ADDED, DMCC, Sharjah Publishing City",
  },
  emirate: {
    title: "Emirate Code (3 letters)",
    body: "UAE e-invoicing requires a 3-letter uppercase code instead of the full emirate name.",
    example: "DXB (Dubai), AUH (Abu Dhabi), SHJ (Sharjah), AJM, UAQ, RAK, FUJ",
  },
  electronic_address: {
    title: "E-Invoicing Address (Endpoint)",
    body: "Think of this like your company's e-invoice routing ID. For UAE VAT-registered businesses it is '0235' plus the first 10 digits of the TRN.",
    example: "If TRN is 100123456700003 → 02351001234567",
  },
  unit_of_measure: {
    title: "Unit of Measure",
    body: "Short standard code describing how you bill the line item.",
    example: "EA (each item), HUR (hours), DAY (days), KGM (kilograms)",
  },
  tax_category: {
    title: "VAT Type",
    body: "Standard (5%) covers most UAE sales. Use Zero-rated (0%) for qualifying exports, Exempt for exempt supplies, or Reverse Charge when your buyer accounts for VAT instead of you.",
    example: "S (5%), Z (0%), E (Exempt), AE (Reverse Charge)",
  },
  vat_rate_percent: {
    title: "VAT Rate (%)",
    body: "The percentage of VAT for this line. Standard UAE VAT is 5. Even on Reverse Charge lines, enter the applicable rate (e.g. 5) while invoice VAT stays 0.00.",
    example: "5 or 0",
  },
  rcm_type_code: {
    title: "Reverse Charge Type (optional)",
    body: "When billing under Reverse Charge (AE), note the type of goods/service (such as scrap metal, gold, or electronic devices for resale) so your accountant can verify the exact code.",
    example: "MS (metal scrap), G (gold), ED (electronic devices)",
  },
  line_vat_aed: {
    title: "Line VAT in AED",
    body: "Only needed for foreign-currency invoices. Enter this line's VAT converted to UAE Dirhams.",
    example: "183.63",
  },
  line_total_aed: {
    title: "Line Total in AED",
    body: "Only needed for foreign-currency invoices. Enter this line's total (including VAT) converted to UAE Dirhams.",
    example: "3856.13",
  },
};

export const RULE_FRIENDLY_TITLES: Record<string, string> = {
  "AE-DOC-001": "Unknown document type",
  "AE-DOC-002": "Double-check document type",
  "AE-DOC-003": "VAT charged on out-of-scope document",
  "AE-ID-001": "Missing invoice number",
  "AE-ID-002": "Duplicate invoice number",
  "AE-DATE-001": "Invalid invoice date",
  "AE-DATE-002": "Invalid due date",
  "AE-DATE-003": "Due date is before invoice date",
  "AE-CUR-001": "Invalid currency code",
  "AE-CUR-002": "Missing AED exchange rate",
  "AE-CUR-003": "Invalid AED exchange rate",
  "AE-CUR-004": "Missing AED line amounts",
  "AE-CN-001": "Missing credit note reason",
  "AE-CN-002": "Unrecognized credit note reason",
  "AE-CN-003": "Missing original invoice reference",
  "AE-SEL-001": "Missing seller legal name",
  "AE-SEL-002": "Missing seller TRN",
  "AE-SEL-003": "Seller TRN format is wrong",
  "AE-SEL-004": "Missing seller trade licence detail",
  "AE-SEL-005": "Seller e-invoice address missing",
  "AE-SEL-006": "Seller e-invoice address mismatch",
  "AE-LOC-001": "Missing emirate code",
  "AE-LOC-002": "Use 3-letter emirate code",
  "AE-BUY-001": "Missing customer legal name",
  "AE-BUY-002": "Missing customer TRN",
  "AE-BUY-003": "Customer TRN format is wrong",
  "AE-BUY-004": "Missing customer e-invoice address",
  "AE-BUY-005": "Customer e-invoice address mismatch",
  "AE-LINE-001": "Missing item description",
  "AE-LINE-002": "Quantity must be positive",
  "AE-LINE-003": "Unit price cannot be negative",
  "AE-LINE-004": "Missing unit of measure",
  "AE-TAX-001": "Missing VAT type on line",
  "AE-TAX-002": "Unknown VAT type on line",
  "AE-TAX-003": "Missing 5% VAT rate",
  "AE-TAX-004": "Non-zero VAT rate on 0% category",
  "AE-RCM-001": "Missing Reverse Charge rate",
  "AE-RCM-002": "Confirm Reverse Charge category code",
  "AE-TOT-001": "Subtotal does not match line items",
  "AE-TOT-002": "VAT total does not match lines",
  "AE-TOT-003": "Grand total does not add up",
};

export function friendlyRuleTitle(ruleId: string): string {
  return RULE_FRIENDLY_TITLES[ruleId] ?? "Check this field";
}

export function friendlyFieldLabel(field: string): string {
  const cleaned = field
    .replace(/lines\[(\d+)\]\./g, (_, idx) => `Line ${Number(idx) + 1} · `)
    .replace(/^seller\./, "Your company · ")
    .replace(/^buyer\./, "Customer · ")
    .replace(/_/g, " ");
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}
