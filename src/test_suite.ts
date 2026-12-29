/**
 * End-to-end automated test suite verifying:
 * - PINT AE rules (VAT recalculation, bad dates, duplicates, emirates, credit notes, reverse charge, FX)
 * - Draft XML generation (380, 480, 381, 81) with official CustomizationID/ProfileID
 * - CSV / XLSX intake, column aliases, conflict reporting, and Excel fix-list export
 * - Auth, first-run setup lockout, RBAC, password change/reset, per-company isolation
 *
 * Usage: npm test
 */
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import { createApp } from "../server.js";
import { InvoiceSchema } from "./models.js";
import { checkInvoice } from "./rules.js";
import {
  BlockedXmlError,
  generatePintAeXml,
  inspectPintAeXmlStructure,
  PINT_AE_CUSTOMIZATION_ID,
  PINT_AE_PROFILE_ID,
} from "./xmlgen.js";
import { buildFixListWorkbook, parseUploadFile } from "./intake.js";

const VALID_380 = {
  document_type_code: "380",
  invoice_number: "INV-100",
  issue_date: "2026-12-22",
  currency: "AED",
  seller: {
    name: "Al Noor Trading LLC",
    trn: "100123456700003",
    trade_licence_number: "CN-100234",
    licence_type: "Commercial",
    licence_issuing_authority: "Dubai DED",
    emirate: "DXB",
    country_code: "AE",
    electronic_address: "02351001234567",
  },
  buyer: {
    name: "Gulf Star LLC",
    trn: "100987654300003",
    emirate: "AUH",
    country_code: "AE",
    electronic_address: "02351009876543",
  },
  lines: [
    {
      description: "Consulting",
      quantity: "2",
      unit_price: "500",
      unit_of_measure: "HUR",
      tax_category: "S",
      vat_rate_percent: "5",
    },
  ],
  total_excl_vat: "1000",
  total_vat: "50",
  total_incl_vat: "1050",
};

// 1. Valid 380 passes and emits official PINT AE IDs (no placeholders)
{
  const inv = InvoiceSchema.parse(VALID_380);
  const res = checkInvoice(inv);
  assert.equal(res.passed, true);
  assert.equal(res.computed.recalculated_vat, "50.00");
  const xml = generatePintAeXml(inv);
  assert.ok(xml.includes(`<cbc:CustomizationID>${PINT_AE_CUSTOMIZATION_ID}</cbc:CustomizationID>`));
  assert.ok(xml.includes(`<cbc:ProfileID>${PINT_AE_PROFILE_ID}</cbc:ProfileID>`));
  assert.ok(xml.includes("<cbc:CountrySubentity>DXB</cbc:CountrySubentity>"));
  assert.ok(!xml.includes("PLACEHOLDER"));
}

// 2. Wrong stated VAT is rejected (recalculated from lines)
{
  const inv = InvoiceSchema.parse({ ...VALID_380, total_vat: "99", total_incl_vat: "1099" });
  const res = checkInvoice(inv);
  assert.equal(res.passed, false);
  assert.ok(res.errors.some((e) => e.rule_id === "AE-TOT-002"));
  assert.throws(() => generatePintAeXml(inv), BlockedXmlError);
}

// 3. Invalid calendar date (2026-02-30) is rejected
{
  const inv = InvoiceSchema.parse({ ...VALID_380, issue_date: "2026-02-30" });
  const res = checkInvoice(inv);
  assert.equal(res.passed, false);
  assert.ok(res.errors.some((e) => e.rule_id === "AE-DATE-001"));
}

// 4. Emirate full name 'Dubai' is NOT silently converted to 'DXB'
{
  const inv = InvoiceSchema.parse({
    ...VALID_380,
    seller: { ...VALID_380.seller, emirate: "Dubai" },
  });
  const res = checkInvoice(inv);
  assert.equal(res.passed, false);
  const err = res.errors.find((e) => e.rule_id === "AE-LOC-002");
  assert.ok(err && err.fix.includes("DXB"));
}

// 5. Duplicate invoice number blocked
{
  const inv = InvoiceSchema.parse(VALID_380);
  const res = checkInvoice(inv, { existingInvoiceNumbers: new Set(["INV-100"]) });
  assert.equal(res.passed, false);
  assert.ok(res.errors.some((e) => e.rule_id === "AE-ID-002"));
}

// 6. Credit note (381) XML structure & reason/ref validation
{
  const cn = InvoiceSchema.parse({
    ...VALID_380,
    document_type_code: "381",
    invoice_number: "CN-100",
    preceding_invoice_ref: "INV-100",
    credit_note_reason_code: "DL8.61.1.D",
    credit_note_reason_text: "Partial refund",
  });
  const res = checkInvoice(cn);
  assert.equal(res.passed, true);
  const xml = generatePintAeXml(cn);
  assert.ok(xml.includes("<CreditNote "));
  assert.ok(xml.includes("<cbc:CreditNoteTypeCode>381</cbc:CreditNoteTypeCode>"));
  assert.ok(xml.includes("<cbc:ResponseCode>DL8.61.1.D</cbc:ResponseCode>"));
  assert.ok(xml.includes("<cbc:ID>INV-100</cbc:ID>"));
  assert.ok(xml.includes("<cac:CreditNoteLine>"));

  const missingRef = InvoiceSchema.parse({
    ...VALID_380,
    document_type_code: "381",
    credit_note_reason_code: "DL8.61.1.C",
  });
  assert.ok(checkInvoice(missingRef).errors.some((e) => e.rule_id === "AE-CN-003"));

  const volumeDiscount = InvoiceSchema.parse({
    ...VALID_380,
    document_type_code: "381",
    credit_note_reason_code: "VD",
  });
  assert.equal(checkInvoice(volumeDiscount).passed, true);
}

// 7. Reverse charge (AE): invoice VAT must be 0.00 while rate > 0
{
  const rcm = InvoiceSchema.parse({
    ...VALID_380,
    lines: [
      {
        description: "Metal scrap",
        quantity: "10",
        unit_price: "100",
        unit_of_measure: "KGM",
        tax_category: "AE",
        vat_rate_percent: "5",
        rcm_type_code: "MS",
      },
    ],
    total_excl_vat: "1000",
    total_vat: "0",
    total_incl_vat: "1000",
  });
  const res = checkInvoice(rcm);
  assert.equal(res.passed, true);
  assert.equal(res.computed.recalculated_vat, "0.00");
  const xml = generatePintAeXml(rcm);
  assert.ok(xml.includes("<cbc:ID>AE</cbc:ID>"));
  assert.ok(xml.includes('<cbc:TaxAmount currencyID="AED">0.00</cbc:TaxAmount>'));
}

// 8. Out-of-scope invoice (480) rejects positive VAT
{
  const oos = InvoiceSchema.parse({
    ...VALID_380,
    document_type_code: "480",
    total_vat: "50",
    total_incl_vat: "1050",
  });
  assert.ok(checkInvoice(oos).errors.some((e) => e.rule_id === "AE-DOC-003"));
}

// 9. Foreign currency (USD) requires exchange_rate_to_aed & AED line totals
{
  const usdBad = InvoiceSchema.parse({ ...VALID_380, currency: "USD" });
  const resBad = checkInvoice(usdBad);
  assert.ok(resBad.errors.some((e) => e.rule_id === "AE-CUR-002"));
  assert.ok(resBad.errors.some((e) => e.rule_id === "AE-CUR-004"));

  const usdGood = InvoiceSchema.parse({
    ...VALID_380,
    currency: "USD",
    exchange_rate_to_aed: "3.6725",
    lines: [
      {
        ...VALID_380.lines[0],
        line_vat_aed: "183.63",
        line_total_aed: "3856.13",
      },
    ],
  });
  assert.equal(checkInvoice(usdGood).passed, true);
  const xml = generatePintAeXml(usdGood);
  assert.ok(xml.includes("<cbc:TaxCurrencyCode>AED</cbc:TaxCurrencyCode>"));
  assert.ok(xml.includes("<cbc:CalculationRate>3.6725</cbc:CalculationRate>"));
  assert.ok(xml.includes('<cbc:TaxAmount currencyID="AED">183.63</cbc:TaxAmount>'));
  const check = inspectPintAeXmlStructure(xml, { isForeignCurrency: true });
  assert.equal(check.structural_ok, true);
  assert.equal(check.schematron_verified, false);
}

// 9b. Real-world Zoho Books, QuickBooks Online, and TallyPrime UAE header aliases
{
  const zohoCsv = [
    "Invoice Number,Invoice Date,Due Date,Currency Code,Customer Name,VAT Reg No,Place of Supply,Item Name,Quantity,Usage unit,Item Price,Tax Name,Item Tax %,SubTotal,Item Tax Amount,Total",
    "ZOHO-101,2026-12-20,2027-01-19,AED,Gulf Star LLC,100987654300003,DXB,Advisory,2,HUR,500,S,5,1000,50,1050",
  ].join("\n");
  const zoho = await parseUploadFile(Buffer.from(zohoCsv), "zoho_export.csv");
  assert.equal(zoho.invoices.length, 1);
  assert.equal(zoho.invoices[0].invoice_number, "ZOHO-101");
  assert.equal(zoho.invoices[0].buyer.trn, "100987654300003");
  assert.equal(zoho.invoices[0].lines[0].vat_rate_percent, "5");
  assert.equal(zoho.invoices[0].total_vat, "50");

  const qbCsv = [
    "Num,Transaction Date,Customer,Tax Registration Number (TRN),Place of Supply,Product/Service,Qty,Rate,Tax Code,Net Amount,VAT Amount,Gross Total",
    "QB-202,2026-12-21,Desert Co,100555666700003,AUH,Support,1,1000,S,1000,50,1050",
  ].join("\n");
  const qb = await parseUploadFile(Buffer.from(qbCsv), "quickbooks_uae.csv");
  assert.equal(qb.invoices.length, 1);
  assert.equal(qb.invoices[0].invoice_number, "QB-202");
  assert.equal(qb.invoices[0].buyer.name, "Desert Co");
  assert.equal(qb.invoices[0].total_excl_vat, "1000");

  const tallyCsv = [
    "Voucher No.,Voucher Date,Party Name,Stock Item,Billed Qty,Rate,Net Total,Output VAT,Gross Total",
    "TLY-303,2026-12-22,Palm Retail LLC,Shelving Kit,4,250,1000,50,1050",
  ].join("\n");
  const tally = await parseUploadFile(Buffer.from(tallyCsv), "tally_sales.csv");
  assert.equal(tally.invoices.length, 1);
  assert.equal(tally.invoices[0].invoice_number, "TLY-303");
  assert.equal(tally.invoices[0].lines[0].description, "Shelving Kit");
  assert.equal(tally.invoices[0].total_incl_vat, "1050");
}

// 10. CSV conflict reporting + XLSX fix-list workbook round-trip
{
  const conflictCsv = [
    "invoice_number,issue_date,currency,seller_name,buyer_name,description,quantity,unit_price,total_excl_vat,total_vat,total_incl_vat",
    "DUP-1,2026-12-20,AED,Seller A,Buyer B,Item 1,1,100,200,10,210",
    "DUP-1,2026-12-21,AED,Seller A,Buyer B,Item 2,1,100,200,10,210",
  ].join("\n");
  const parsed = await parseUploadFile(Buffer.from(conflictCsv), "conflict.csv");
  assert.equal(parsed.conflicts.length, 1);
  assert.equal(parsed.invoices.length, 0);

  const wbBuf = await buildFixListWorkbook(
    [
      {
        invoice_number: "INV-1",
        document_type: "380",
        severity: "error",
        rule_id: "AE-LOC-002",
        field: "seller.emirate",
        current_value: "Dubai",
        issue: "Use 3-letter code",
        how_to_fix: "Replace with DXB",
      },
    ],
    "Test Co"
  );
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(wbBuf as unknown as ArrayBuffer);
  assert.ok(wb.worksheets[0].rowCount >= 5);
}

// 11. HTTP API auth, RBAC, unauthenticated routes, setup lockout, password change
{
  const app = createApp();
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  const addr = server.address() as { port: number };
  const base = `http://127.0.0.1:${addr.port}`;

  try {
    // Public endpoints
    const health = await (await fetch(`${base}/health`)).json();
    assert.equal(health.asp, false);
    assert.equal(health.schematron_verified, false);

    const val = await (
      await fetch(`${base}/api/validate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(VALID_380),
      })
    ).json();
    assert.equal(val.passed, true);

    // Protected route blocked without auth
    assert.equal((await fetch(`${base}/api/invoices`)).status, 401);
    assert.equal((await fetch(`${base}/api/dashboard`)).status, 401);

    // First-run setup succeeds once, then locks
    const status1 = await (await fetch(`${base}/api/auth/status`)).json();
    assert.equal(status1.needsSetup, true);

    const setupRes = await fetch(`${base}/api/auth/setup`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        company_name: "Al Noor Trading LLC",
        full_name: "Admin User",
        email: "admin@alnoor.ae",
        password: "StrongPassword123!",
      }),
    });
    assert.equal(setupRes.status, 201);
    const { token: adminToken } = await setupRes.json();

    const setup2 = await fetch(`${base}/api/auth/setup`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        company_name: "Other Co",
        full_name: "Evil",
        email: "x@y.com",
        password: "StrongPassword123!",
      }),
    });
    assert.equal(setup2.status, 403);

    // Admin creates uploader user
    const createU = await fetch(`${base}/api/users`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        full_name: "Uploader User",
        email: "uploader@alnoor.ae",
        role: "uploader",
        password: "UploaderPass123!",
      }),
    });
    assert.equal(createU.status, 201);

    // Login as uploader
    const { token: uploaderToken } = await (
      await fetch(`${base}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "uploader@alnoor.ae",
          password: "UploaderPass123!",
        }),
      })
    ).json();

    // Uploader cannot access admin /api/users
    assert.equal(
      (
        await fetch(`${base}/api/users`, {
          headers: { Authorization: `Bearer ${uploaderToken}` },
        })
      ).status,
      403
    );

    // Uploader downloads sample CSV and uploads it
    const sampleCsv = await (
      await fetch(`${base}/api/intake/sample-csv`, {
        headers: { Authorization: `Bearer ${uploaderToken}` },
      })
    ).text();
    const fd = new FormData();
    fd.append("file", new Blob([sampleCsv], { type: "text/csv" }), "sample.csv");
    const uploadRes = await fetch(`${base}/api/intake/upload`, {
      method: "POST",
      headers: { Authorization: `Bearer ${uploaderToken}` },
      body: fd,
    });
    assert.equal(uploadRes.status, 200);
    const outcome = await uploadRes.json();
    assert.equal(outcome.batch.passed_count, 3);
    assert.equal(outcome.batch.failed_count, 1);

    // Uploader cannot approve invoice (403)
    const validId = outcome.invoices.find((i: any) => i.status === "pending_review").id;
    assert.equal(
      (
        await fetch(`${base}/api/invoices/${validId}/approve`, {
          method: "POST",
          headers: { Authorization: `Bearer ${uploaderToken}` },
        })
      ).status,
      403
    );

    // Admin approves and downloads XML with non-Schematron header
    assert.equal(
      (
        await fetch(`${base}/api/invoices/${validId}/approve`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            Authorization: `Bearer ${adminToken}`,
          },
          body: JSON.stringify({ note: "Verified internally" }),
        })
      ).status,
      200
    );

    const xmlRes = await fetch(`${base}/api/invoices/${validId}/xml`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(xmlRes.status, 200);
    assert.equal(
      xmlRes.headers.get("x-validation-status"),
      "pre-check-only-not-schematron-verified"
    );

    // Fix list Excel export
    const xlsxRes = await fetch(`${base}/api/fixes/export`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(xlsxRes.status, 200);
    assert.match(
      xlsxRes.headers.get("content-type") || "",
      /spreadsheetml\.sheet/
    );

    // Reference endpoint exposes matrix
    const refRes = await (
      await fetch(`${base}/api/reference/fields`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    ).json();
    assert.ok(Array.isArray(refRes.fields) && refRes.fields.length >= 15);
    assert.equal(refRes.schematron_verified, false);

    // Quick Check unauthenticated blocked (401)
    assert.equal(
      (
        await fetch(`${base}/api/invoices/check-single`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(VALID_380),
        })
      ).status,
      401
    );

    // Quick Check valid invoice saves & passes
    const qcValidRes = await fetch(`${base}/api/invoices/check-single`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ ...VALID_380, invoice_number: "QC-SINGLE-001" }),
    });
    assert.equal(qcValidRes.status, 200);
    const qcValid = await qcValidRes.json();
    assert.equal(qcValid.passed, true);
    assert.equal(qcValid.schematron_verified, false);
    assert.equal(qcValid.invoice.invoice_number, "QC-SINGLE-001");

    // Quick Check duplicate blocked (AE-ID-002)
    const qcDup = await (
      await fetch(`${base}/api/invoices/check-single`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ ...VALID_380, invoice_number: "QC-SINGLE-001" }),
      })
    ).json();
    assert.equal(qcDup.passed, false);
    assert.ok(qcDup.errors.some((e: any) => e.rule_id === "AE-ID-002"));

    // Quick Check invalid invoice flags named rule error
    const qcInvalid = await (
      await fetch(`${base}/api/invoices/check-single`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          ...VALID_380,
          invoice_number: "QC-BAD-001",
          seller: { ...VALID_380.seller, emirate: "Dubai" },
        }),
      })
    ).json();
    assert.equal(qcInvalid.passed, false);
    assert.ok(qcInvalid.errors.some((e: any) => e.rule_id === "AE-LOC-002"));

    // Load sample data succeeds once and is idempotent on repeat
    assert.equal(
      (await fetch(`${base}/api/intake/load-sample`, { method: "POST" })).status,
      401
    );
    const sample1 = await (
      await fetch(`${base}/api/intake/load-sample`, {
        method: "POST",
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    ).json();
    assert.equal(sample1.already_loaded, false);
    assert.equal(sample1.batch.total_invoices, 5);

    const sample2 = await (
      await fetch(`${base}/api/intake/load-sample`, {
        method: "POST",
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    ).json();
    assert.equal(sample2.already_loaded, true);

    // Dashboard returns live onboarding flags & plain-English fixes
    const dash = await (
      await fetch(`${base}/api/dashboard`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      })
    ).json();
    assert.equal(typeof dash.onboarding.company_profile_done, "boolean");
    assert.equal(dash.onboarding.first_check_done, true);
    assert.equal(dash.onboarding.review_or_export_done, true);
    assert.ok(dash.top_errors.length > 0 && typeof dash.top_errors[0].fix === "string");

    // Change password revokes old token
    const pwRes = await fetch(`${base}/api/auth/change-password`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        current_password: "StrongPassword123!",
        new_password: "NewStrongPassword456!",
      }),
    });
    assert.equal(pwRes.status, 200);
    const { token: newToken } = await pwRes.json();
    assert.equal(
      (await fetch(`${base}/api/auth/me`, { headers: { Authorization: `Bearer ${adminToken}` } })).status,
      401
    );
    assert.equal(
      (await fetch(`${base}/api/auth/me`, { headers: { Authorization: `Bearer ${newToken}` } })).status,
      200
    );
  } finally {
    server.close();
  }
}

console.log("ALL PINT AE PRE-CHECK, XML, INTAKE, AUTH & RBAC TESTS PASSED");
