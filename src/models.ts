import { z } from "zod";
import { isValidDecimalString } from "./decimal.js";

export enum DocumentTypeCode {
  TaxInvoice = "380",
  CommercialInvoice = "480",
  TaxCreditNote = "381",
  OutOfScopeCreditNote = "81",
}

export const DOCUMENT_TYPE_LABELS: Record<DocumentTypeCode, string> = {
  [DocumentTypeCode.TaxInvoice]: "Tax Invoice (380)",
  [DocumentTypeCode.CommercialInvoice]: "Out-of-Scope / Commercial Invoice (480)",
  [DocumentTypeCode.TaxCreditNote]: "Tax Credit Note (381)",
  [DocumentTypeCode.OutOfScopeCreditNote]: "Out-of-Scope Credit Note (81)",
};

export const EMIRATE_CODES = {
  AUH: "Abu Dhabi",
  DXB: "Dubai",
  SHJ: "Sharjah",
  AJM: "Ajman",
  UAQ: "Umm Al Quwain",
  RAK: "Ras Al Khaimah",
  FUJ: "Fujairah",
} as const;

export type EmirateCode = keyof typeof EMIRATE_CODES;

export const EMIRATE_NAME_TO_CODE: Record<string, EmirateCode> = {
  "abu dhabi": "AUH",
  abudhabi: "AUH",
  auh: "AUH",
  dubai: "DXB",
  dxb: "DXB",
  sharjah: "SHJ",
  shj: "SHJ",
  ajman: "AJM",
  ajm: "AJM",
  "umm al quwain": "UAQ",
  "umm al-quwain": "UAQ",
  uaq: "UAQ",
  "ras al khaimah": "RAK",
  "ras al-khaimah": "RAK",
  rak: "RAK",
  fujairah: "FUJ",
  fuj: "FUJ",
};

export const CREDIT_NOTE_REASON_CODES = {
  "DL8.61.1.A": "Supply cancelled",
  "DL8.61.1.B": "Tax treatment changed because the nature of the supply changed",
  "DL8.61.1.C": "Agreed consideration altered (including bad debts and retention adjustments)",
  "DL8.61.1.D": "Goods or services returned and consideration refunded in full or in part",
  "DL8.61.1.E": "Tax charged or tax treatment applied in error",
  VD: "Volume discount (preceding invoice reference optional)",
} as const;

export type CreditNoteReasonCode = keyof typeof CREDIT_NOTE_REASON_CODES;

export const TAX_CATEGORIES = {
  S: "Standard rate (5%)",
  Z: "Zero-rated (0%)",
  E: "Exempt from VAT (0%)",
  AE: "Reverse charge mechanism (buyer accounts for VAT; invoice tax amount = 0)",
  O: "Out of scope of UAE VAT",
  N: "Not subject to VAT",
} as const;

export type TaxCategory = keyof typeof TAX_CATEGORIES;

export const RCM_GOODS_EXAMPLES: Record<string, string> = {
  G: "Gold / precious metals (verify latest MoF RCM list)",
  ED: "Electronic devices for resale (verify latest MoF RCM list)",
  O: "Crude / refined oil & hydrocarbons (verify latest MoF RCM list)",
  MS: "Metal scrap (verify latest MoF RCM list)",
};

const optionalNullableString = z
  .string()
  .nullable()
  .optional()
  .transform((v) => {
    if (v === null || v === undefined) return null;
    const t = v.trim();
    return t.length > 0 ? t : null;
  });

const decimalField = z
  .union([z.string(), z.number()])
  .refine(
    (v) => {
      if (typeof v === "number") return Number.isFinite(v);
      return isValidDecimalString(v);
    },
    { message: "must be a valid decimal number" }
  )
  .transform((v) => String(v).trim());

const optionalNullableDecimal = z
  .union([z.string(), z.number()])
  .nullable()
  .optional()
  .refine(
    (v) => {
      if (v === null || v === undefined || v === "") return true;
      if (typeof v === "number") return Number.isFinite(v);
      return isValidDecimalString(v);
    },
    { message: "must be a valid decimal number" }
  )
  .transform((v) => {
    if (v === null || v === undefined) return null;
    const s = String(v).trim();
    return s.length > 0 ? s : null;
  });

export const SellerSchema = z.object({
  name: z.string().transform((v) => v.trim()),
  trn: optionalNullableString,
  trade_licence_number: optionalNullableString,
  licence_type: optionalNullableString,
  licence_issuing_authority: optionalNullableString,
  address_line: optionalNullableString,
  emirate: optionalNullableString,
  country_code: z
    .string()
    .optional()
    .default("AE")
    .transform((v) => v.trim().toUpperCase() || "AE"),
  electronic_address: optionalNullableString,
});

export const BuyerSchema = z.object({
  name: z.string().transform((v) => v.trim()),
  trn: optionalNullableString,
  address_line: optionalNullableString,
  emirate: optionalNullableString,
  country_code: z
    .string()
    .optional()
    .default("AE")
    .transform((v) => v.trim().toUpperCase() || "AE"),
  electronic_address: optionalNullableString,
});

export const InvoiceLineSchema = z.object({
  description: z.string().transform((v) => v.trim()),
  quantity: decimalField,
  unit_price: decimalField,
  unit_of_measure: optionalNullableString,
  tax_category: optionalNullableString,
  vat_rate_percent: optionalNullableDecimal,
  rcm_type_code: optionalNullableString,
  line_vat_aed: optionalNullableDecimal,
  line_total_aed: optionalNullableDecimal,
});

export const InvoiceSchema = z.object({
  document_type_code: z
    .string()
    .optional()
    .default("380")
    .transform((v) => v.trim() || "380"),
  invoice_number: z.string().transform((v) => v.trim()),
  issue_date: z.string().transform((v) => v.trim()),
  due_date: optionalNullableString,
  currency: z
    .string()
    .optional()
    .default("AED")
    .transform((v) => v.trim().toUpperCase() || "AED"),
  exchange_rate_to_aed: optionalNullableDecimal,
  preceding_invoice_ref: optionalNullableString,
  credit_note_reason_code: optionalNullableString,
  credit_note_reason_text: optionalNullableString,
  seller: SellerSchema,
  buyer: BuyerSchema,
  lines: z.array(InvoiceLineSchema).min(1),
  total_excl_vat: decimalField,
  total_vat: decimalField,
  total_incl_vat: decimalField,
  transaction_flags: z.record(z.string(), z.number().int()).default({}),
});

export type Seller = z.infer<typeof SellerSchema>;
export type Buyer = z.infer<typeof BuyerSchema>;
export type InvoiceLine = z.infer<typeof InvoiceLineSchema>;
export type Invoice = z.infer<typeof InvoiceSchema>;

export function isCreditNoteCode(code: string): boolean {
  return (
    code === DocumentTypeCode.TaxCreditNote ||
    code === DocumentTypeCode.OutOfScopeCreditNote
  );
}

export function isTaxDocumentCode(code: string): boolean {
  return (
    code === DocumentTypeCode.TaxInvoice ||
    code === DocumentTypeCode.TaxCreditNote
  );
}
