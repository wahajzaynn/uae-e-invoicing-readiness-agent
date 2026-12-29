/**
 * Evaluate the PINT AE pre-check rules and XML generator against fixture cases.
 * Usage: npm run evaluate
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EMIRATE_NAME_TO_CODE, InvoiceSchema } from "./models.js";
import { checkInvoice } from "./rules.js";
import { BlockedXmlError, generatePintAeXml } from "./xmlgen.js";

interface LegacyCase {
  name: string;
  expected_valid: boolean;
  invoice: {
    invoice_type?: string;
    seller?: { emirate?: string | null; [k: string]: unknown };
    buyer?: { emirate?: string | null; [k: string]: unknown };
    [k: string]: unknown;
  };
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const fixturePath = path.resolve(__dirname, "..", "fixtures", "sample_invoices.json");
const cases = JSON.parse(fs.readFileSync(fixturePath, "utf-8")) as LegacyCase[];

let matched = 0;
let passed = 0;
let failed = 0;
let xmlCount = 0;

for (const c of cases) {
  // Normalize fixture input explicitly for this harness only (NOT inside app rules!)
  const raw = structuredClone(c.invoice);
  raw.document_type_code = raw.invoice_type === "commercial" ? "480" : "380";
  if (raw.seller?.emirate && EMIRATE_NAME_TO_CODE[raw.seller.emirate.toLowerCase()]) {
    raw.seller.emirate = EMIRATE_NAME_TO_CODE[raw.seller.emirate.toLowerCase()];
  }
  if (raw.buyer?.emirate && EMIRATE_NAME_TO_CODE[raw.buyer.emirate.toLowerCase()]) {
    raw.buyer.emirate = EMIRATE_NAME_TO_CODE[raw.buyer.emirate.toLowerCase()];
  }

  const inv = InvoiceSchema.parse(raw);
  const res = checkInvoice(inv);
  if (res.passed) {
    passed++;
    generatePintAeXml(inv);
    xmlCount++;
  } else {
    failed++;
    let blocked = false;
    try {
      generatePintAeXml(inv);
    } catch (err) {
      if (err instanceof BlockedXmlError) blocked = true;
      else throw err;
    }
    if (!blocked) {
      console.error(`MISMATCH ${c.name}: XML generated despite rule errors`);
      continue;
    }
  }

  const ok = res.passed === c.expected_valid;
  if (ok) matched++;
  console.log(
    `${ok ? "OK  " : "FAIL"} ${c.name}: passed=${res.passed} expected=${c.expected_valid} errors=${res.errors.map((e) => e.rule_id).join(",")}`
  );
}

console.log(
  `\nTotal: ${cases.length} | passed: ${passed} | failed: ${failed} | draft XML: ${xmlCount} | matched: ${matched}/${cases.length}`
);
process.exit(matched === cases.length ? 0 : 1);
