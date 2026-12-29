/**
 * PINT AE UBL 2.1 XML generator for Invoices (380/480) and Credit Notes (381/81).
 *
 * Uses official CustomizationID and ProfileID values from docs.peppol.eu/poac/ae/pint-ae/bis/.
 *
 * IMPORTANT: Generated XML has ONLY passed structural/rule pre-checks in this app.
 * It has NOT yet been validated against the official OpenPeppol PINT AE Schematron
 * or UBL 2.1 XSD schemas. Do NOT describe it as compliant or ASP-ready.
 */
import {
  addDec,
  Dec,
  divBy100,
  formatMoney,
  mulDec,
  parseDecimal,
} from "./decimal.js";
import { Invoice, isCreditNoteCode } from "./models.js";
import { checkInvoice, ValidationIssue } from "./rules.js";

export const PINT_AE_CUSTOMIZATION_ID = "urn:peppol:pint:billing-1@ae-1";
export const PINT_AE_PROFILE_ID = "urn:peppol:bis:billing";
export const ELECTRONIC_ADDRESS_SCHEME = "0235";

export const UBL_NS = {
  invoice: "urn:oasis:names:specification:ubl:schema:xsd:Invoice-2",
  creditNote: "urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2",
  cac: "urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2",
  cbc: "urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2",
} as const;

export class BlockedXmlError extends Error {
  public readonly issues: ValidationIssue[];

  constructor(issues: ValidationIssue[]) {
    super(issues.map((i) => `${i.rule_id}: ${i.message}`).join("; "));
    this.name = "BlockedXmlError";
    this.issues = issues;
  }
}

interface XmlNode {
  tag: string;
  attrs: Record<string, string>;
  text?: string;
  children: XmlNode[];
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function sub(
  parent: XmlNode,
  tag: string,
  text?: string | number | null,
  attrs: Record<string, string> = {}
): XmlNode {
  const node: XmlNode = {
    tag,
    attrs,
    text: text !== undefined && text !== null ? String(text) : undefined,
    children: [],
  };
  parent.children.push(node);
  return node;
}

function renderNode(node: XmlNode, depth = 0): string {
  const indent = "  ".repeat(depth);
  const attrStr = Object.entries(node.attrs)
    .map(([k, v]) => ` ${k}="${escapeXml(v)}"`)
    .join("");
  if (node.children.length === 0) {
    if (node.text === undefined) {
      return `${indent}<${node.tag}${attrStr} />`;
    }
    return `${indent}<${node.tag}${attrStr}>${escapeXml(node.text)}</${node.tag}>`;
  }
  const inner = node.children.map((c) => renderNode(c, depth + 1)).join("\n");
  return `${indent}<${node.tag}${attrStr}>\n${inner}\n${indent}</${node.tag}>`;
}

function stripSchemePrefix(addr: string | null | undefined): string {
  const s = addr || "";
  return s.startsWith(ELECTRONIC_ADDRESS_SCHEME) ? s.slice(4) : s;
}

function addParty(
  parent: XmlNode,
  wrapperTag: string,
  partyData: {
    name: string;
    trn: string | null;
    trade_licence_number?: string | null;
    address_line: string | null;
    emirate: string | null;
    country_code: string;
    electronic_address: string | null;
  }
): void {
  const wrap = sub(parent, wrapperTag);
  const party = sub(wrap, "cac:Party");
  if (partyData.electronic_address) {
    sub(
      party,
      "cbc:EndpointID",
      stripSchemePrefix(partyData.electronic_address),
      { schemeID: ELECTRONIC_ADDRESS_SCHEME }
    );
  }
  const pn = sub(party, "cac:PartyName");
  sub(pn, "cbc:Name", partyData.name);

  const addr = sub(party, "cac:PostalAddress");
  if (partyData.address_line) {
    sub(addr, "cbc:StreetName", partyData.address_line);
  }
  if (partyData.emirate) {
    sub(addr, "cbc:CountrySubentity", partyData.emirate);
  }
  const country = sub(addr, "cac:Country");
  sub(country, "cbc:IdentificationCode", partyData.country_code || "AE");

  if (partyData.trn) {
    const pts = sub(party, "cac:PartyTaxScheme");
    sub(pts, "cbc:CompanyID", partyData.trn);
    const ts = sub(pts, "cac:TaxScheme");
    sub(ts, "cbc:ID", "VAT");
  }
  const legal = sub(party, "cac:PartyLegalEntity");
  sub(legal, "cbc:RegistrationName", partyData.name);
  if (partyData.trade_licence_number) {
    sub(legal, "cbc:CompanyID", partyData.trade_licence_number);
  }
}

export function generatePintAeXml(inv: Invoice): string {
  const check = checkInvoice(inv);
  if (!check.passed) {
    throw new BlockedXmlError(check.errors);
  }

  const isCN = isCreditNoteCode(inv.document_type_code);
  const rootTag = isCN ? "CreditNote" : "Invoice";
  const root: XmlNode = {
    tag: rootTag,
    attrs: {
      xmlns: isCN ? UBL_NS.creditNote : UBL_NS.invoice,
      "xmlns:cac": UBL_NS.cac,
      "xmlns:cbc": UBL_NS.cbc,
    },
    children: [],
  };

  sub(root, "cbc:CustomizationID", PINT_AE_CUSTOMIZATION_ID);
  sub(root, "cbc:ProfileID", PINT_AE_PROFILE_ID);
  sub(root, "cbc:ID", inv.invoice_number);
  sub(root, "cbc:IssueDate", inv.issue_date);
  if (inv.due_date && !isCN) {
    sub(root, "cbc:DueDate", inv.due_date);
  }

  if (isCN) {
    sub(root, "cbc:CreditNoteTypeCode", inv.document_type_code);
  } else {
    sub(root, "cbc:InvoiceTypeCode", inv.document_type_code);
  }

  sub(root, "cbc:DocumentCurrencyCode", inv.currency);
  if (inv.currency !== "AED") {
    sub(root, "cbc:TaxCurrencyCode", "AED");
  }

  // Credit note discrepancy reason (BTAE-03) and preceding invoice reference
  if (isCN) {
    if (inv.credit_note_reason_code) {
      const dr = sub(root, "cac:DiscrepancyResponse");
      sub(dr, "cbc:ResponseCode", inv.credit_note_reason_code);
      if (inv.credit_note_reason_text) {
        sub(dr, "cbc:Description", inv.credit_note_reason_text);
      }
    }
    if (inv.preceding_invoice_ref) {
      const br = sub(root, "cac:BillingReference");
      const idr = sub(br, "cac:InvoiceDocumentReference");
      sub(idr, "cbc:ID", inv.preceding_invoice_ref);
    }
  }

  addParty(root, "cac:AccountingSupplierParty", inv.seller);
  addParty(root, "cac:AccountingCustomerParty", inv.buyer);

  // Foreign currency tax exchange rate block
  if (inv.currency !== "AED" && inv.exchange_rate_to_aed) {
    const fx = sub(root, "cac:TaxExchangeRate");
    sub(fx, "cbc:SourceCurrencyCode", inv.currency);
    sub(fx, "cbc:TargetCurrencyCode", "AED");
    sub(fx, "cbc:CalculationRate", inv.exchange_rate_to_aed);
  }

  // TaxTotal grouped by (tax_category, vat_rate_percent).
  // For Reverse Charge ('AE'), PINT AE requires TaxAmount = 0.00 on the invoice document.
  const taxTotal = sub(root, "cac:TaxTotal");
  sub(taxTotal, "cbc:TaxAmount", formatMoney(parseDecimal(inv.total_vat)), {
    currencyID: inv.currency,
  });

  const groups = new Map<
    string,
    { category: string; rate: string; taxable: Dec; tax: Dec }
  >();
  for (const line of inv.lines) {
    const category = (line.tax_category || "O").toUpperCase();
    const rateStr = line.vat_rate_percent ?? "0";
    const key = `${category}\0${rateStr}`;
    let g = groups.get(key);
    if (!g) {
      g = {
        category,
        rate: rateStr,
        taxable: parseDecimal("0"),
        tax: parseDecimal("0"),
      };
      groups.set(key, g);
    }
    const lineExt = mulDec(parseDecimal(line.quantity), parseDecimal(line.unit_price));
    const lineTax =
      category === "AE"
        ? parseDecimal("0")
        : divBy100(mulDec(lineExt, parseDecimal(rateStr)));
    g.taxable = addDec(g.taxable, lineExt);
    g.tax = addDec(g.tax, lineTax);
  }

  for (const g of groups.values()) {
    const subtotal = sub(taxTotal, "cac:TaxSubtotal");
    sub(subtotal, "cbc:TaxableAmount", formatMoney(g.taxable), {
      currencyID: inv.currency,
    });
    sub(subtotal, "cbc:TaxAmount", formatMoney(g.tax), {
      currencyID: inv.currency,
    });
    const cat = sub(subtotal, "cac:TaxCategory");
    sub(cat, "cbc:ID", g.category);
    sub(cat, "cbc:Percent", g.rate);
    const scheme = sub(cat, "cac:TaxScheme");
    sub(scheme, "cbc:ID", "VAT");
  }

  // Secondary TaxTotal in AED when DocumentCurrencyCode differs from TaxCurrencyCode (AED)
  if (inv.currency !== "AED") {
    let totalVatAed: Dec | null = null;
    if (inv.lines.every((l) => l.line_vat_aed !== null && l.line_vat_aed !== undefined)) {
      totalVatAed = inv.lines.reduce(
        (acc, l) => addDec(acc, parseDecimal(l.line_vat_aed!)),
        parseDecimal("0")
      );
    } else if (inv.exchange_rate_to_aed) {
      totalVatAed = mulDec(
        parseDecimal(inv.total_vat),
        parseDecimal(inv.exchange_rate_to_aed)
      );
    }
    if (totalVatAed !== null) {
      const aedTaxTotal = sub(root, "cac:TaxTotal");
      sub(aedTaxTotal, "cbc:TaxAmount", formatMoney(totalVatAed), {
        currencyID: "AED",
      });
    }
  }

  const monetary = sub(root, "cac:LegalMonetaryTotal");
  const totalExcl = formatMoney(parseDecimal(inv.total_excl_vat));
  const totalIncl = formatMoney(parseDecimal(inv.total_incl_vat));
  sub(monetary, "cbc:LineExtensionAmount", totalExcl, { currencyID: inv.currency });
  sub(monetary, "cbc:TaxExclusiveAmount", totalExcl, { currencyID: inv.currency });
  sub(monetary, "cbc:TaxInclusiveAmount", totalIncl, { currencyID: inv.currency });
  sub(monetary, "cbc:PayableAmount", totalIncl, { currencyID: inv.currency });

  inv.lines.forEach((line, idx) => {
    const lineEl = sub(root, isCN ? "cac:CreditNoteLine" : "cac:InvoiceLine");
    sub(lineEl, "cbc:ID", idx + 1);
    sub(lineEl, isCN ? "cbc:CreditedQuantity" : "cbc:InvoicedQuantity", line.quantity, {
      unitCode: line.unit_of_measure || "EA",
    });
    const lineExt = mulDec(parseDecimal(line.quantity), parseDecimal(line.unit_price));
    sub(lineEl, "cbc:LineExtensionAmount", formatMoney(lineExt), {
      currencyID: inv.currency,
    });
    const item = sub(lineEl, "cac:Item");
    sub(item, "cbc:Name", line.description);
    const cat = sub(item, "cac:ClassifiedTaxCategory");
    sub(cat, "cbc:ID", (line.tax_category || "O").toUpperCase());
    if (line.vat_rate_percent !== null && line.vat_rate_percent !== undefined) {
      sub(cat, "cbc:Percent", line.vat_rate_percent);
    }
    const scheme = sub(cat, "cac:TaxScheme");
    sub(scheme, "cbc:ID", "VAT");
    const price = sub(lineEl, "cac:Price");
    sub(price, "cbc:PriceAmount", formatMoney(parseDecimal(line.unit_price)), {
      currencyID: inv.currency,
    });
  });

  const banner =
    "<!-- DRAFT PRE-CHECK XML: NOT YET VALIDATED AGAINST OFFICIAL OPENPEPPOL PINT AE SCHEMATRON/XSD. DO NOT SUBMIT TO FTA. -->";
  return `<?xml version="1.0" encoding="utf-8"?>\n${banner}\n${renderNode(root)}\n`;
}

export interface XmlStructuralCheck {
  structural_ok: boolean;
  schematron_verified: false;
  missing: string[];
  root_element: "Invoice" | "CreditNote" | "unknown";
}

/**
 * Built-in structural self-check for draft PINT AE UBL 2.1 XML.
 * This does NOT replace official OpenPeppol PINT AE Schematron/XSD validation.
 */
export function inspectPintAeXmlStructure(
  xml: string,
  opts?: { isForeignCurrency?: boolean; isCreditNote?: boolean; requiresBillingRef?: boolean }
): XmlStructuralCheck {
  const missing: string[] = [];
  const rootElement = xml.includes("<CreditNote ")
    ? "CreditNote"
    : xml.includes("<Invoice ")
    ? "Invoice"
    : "unknown";

  if (rootElement === "unknown") missing.push("Invoice/CreditNote root element");
  if (!xml.startsWith('<?xml version="1.0"')) missing.push("XML declaration");
  if (!xml.includes(`xmlns:cac="${UBL_NS.cac}"`)) missing.push("xmlns:cac");
  if (!xml.includes(`xmlns:cbc="${UBL_NS.cbc}"`)) missing.push("xmlns:cbc");
  if (!xml.includes(`<cbc:CustomizationID>${PINT_AE_CUSTOMIZATION_ID}</cbc:CustomizationID>`)) {
    missing.push("CustomizationID");
  }
  if (!xml.includes(`<cbc:ProfileID>${PINT_AE_PROFILE_ID}</cbc:ProfileID>`)) {
    missing.push("ProfileID");
  }
  if (!xml.includes('schemeID="0235"')) missing.push("EndpointID schemeID=0235");
  if (!xml.includes("<cac:LegalMonetaryTotal>")) missing.push("LegalMonetaryTotal");
  if (xml.includes("PLACEHOLDER")) missing.push("Unexpected PLACEHOLDER token");

  if (opts?.isCreditNote) {
    if (!xml.includes("<cac:DiscrepancyResponse>")) missing.push("DiscrepancyResponse");
    if (opts.requiresBillingRef && !xml.includes("<cac:BillingReference>")) {
      missing.push("BillingReference");
    }
  }
  if (opts?.isForeignCurrency) {
    if (!xml.includes("<cbc:TaxCurrencyCode>AED</cbc:TaxCurrencyCode>")) {
      missing.push("TaxCurrencyCode AED");
    }
    if (!xml.includes("<cac:TaxExchangeRate>")) missing.push("TaxExchangeRate");
    const taxTotalCount = (xml.match(/<cac:TaxTotal>/g) || []).length;
    if (taxTotalCount < 2) missing.push("Secondary AED TaxTotal");
  }

  return {
    structural_ok: missing.length === 0,
    schematron_verified: false,
    missing,
    root_element: rootElement,
  };
}
