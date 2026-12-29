/**
 * Domain service orchestrating batch uploads, rule checks, draft XML generation,
 * duplicate detection, approval workflow, fix lists, and audit logging.
 */
import { parseUploadFile } from "./intake.js";
import { checkInvoice } from "./rules.js";
import { BatchRecord, InvoiceRecord, Store } from "./store.js";
import { generatePintAeXml } from "./xmlgen.js";

export interface BatchUploadOutcome {
  batch: BatchRecord;
  invoices: InvoiceRecord[];
}

export async function processUploadedBatch(
  store: Store,
  companyId: number,
  actorEmail: string,
  buffer: Buffer,
  filename: string
): Promise<BatchUploadOutcome> {
  const parsed = await parseUploadFile(buffer, filename);
  const existingNumbers = store.getCompanyInvoiceNumbers(companyId);
  const seenInBatch = new Set<string>();

  const savedInvoices: InvoiceRecord[] = [];
  let passedCount = 0;
  let failedCount = 0;

  const placeholderBatch = store.saveBatch({
    company_id: companyId,
    uploaded_by: actorEmail,
    filename,
    total_invoices: parsed.invoices.length,
    passed_count: 0,
    failed_count: 0,
    conflict_count: parsed.conflicts.length,
    row_error_count: parsed.rowErrors.length,
    column_matches: parsed.columnMatches,
    conflicts: parsed.conflicts,
    row_errors: parsed.rowErrors,
  });

  for (const inv of parsed.invoices) {
    const isDuplicate =
      existingNumbers.has(inv.invoice_number) || seenInBatch.has(inv.invoice_number);
    seenInBatch.add(inv.invoice_number);

    const dupSet = isDuplicate ? new Set([inv.invoice_number]) : new Set<string>();
    const result = checkInvoice(inv, { existingInvoiceNumbers: dupSet });

    const xml = result.passed ? generatePintAeXml(inv) : null;
    if (result.passed) passedCount++;
    else failedCount++;

    const rec = store.saveInvoice({
      company_id: companyId,
      batch_id: placeholderBatch.id,
      invoice_number: inv.invoice_number,
      document_type_code: inv.document_type_code,
      issue_date: inv.issue_date,
      currency: inv.currency,
      status: result.passed ? "pending_review" : "needs_fix",
      invoice: inv,
      computed: result.computed,
      issues: result.issues,
      xml,
      uploaded_by: actorEmail,
      reviewed_by: null,
      review_note: null,
    });
    savedInvoices.push(rec);

    store.recordAudit(
      companyId,
      actorEmail,
      result.passed ? "invoice_precheck_passed" : "invoice_precheck_failed",
      "invoice",
      rec.id,
      {
        invoice_number: rec.invoice_number,
        error_count: result.errors.length,
        warning_count: result.warnings.length,
        batch_id: placeholderBatch.id,
      }
    );
  }

  const finalBatch =
    store.updateBatchCounts(placeholderBatch.id, passedCount, failedCount) ?? {
      ...placeholderBatch,
      passed_count: passedCount,
      failed_count: failedCount,
    };

  store.recordAudit(companyId, actorEmail, "batch_uploaded", "batch", placeholderBatch.id, {
    filename,
    total_invoices: parsed.invoices.length,
    passed_count: passedCount,
    failed_count: failedCount,
    conflict_count: parsed.conflicts.length,
    row_error_count: parsed.rowErrors.length,
  });

  return { batch: finalBatch, invoices: savedInvoices };
}

export function processSingleInvoice(
  store: Store,
  companyId: number,
  actorEmail: string,
  inv: import("./models.js").Invoice,
  source: "quick_check" | "sample" = "quick_check"
): {
  record: InvoiceRecord;
  passed: boolean;
  errors: import("./rules.js").ValidationIssue[];
  warnings: import("./rules.js").ValidationIssue[];
  computed: import("./rules.js").ComputedTotals;
} {
  const existingNumbers = store.getCompanyInvoiceNumbers(companyId);
  const result = checkInvoice(inv, { existingInvoiceNumbers: existingNumbers });
  const xml = result.passed ? generatePintAeXml(inv) : null;

  const record = store.saveInvoice({
    company_id: companyId,
    batch_id: null,
    invoice_number: inv.invoice_number,
    document_type_code: inv.document_type_code,
    issue_date: inv.issue_date,
    currency: inv.currency,
    status: result.passed ? "pending_review" : "needs_fix",
    invoice: inv,
    computed: result.computed,
    issues: result.issues,
    xml,
    uploaded_by: actorEmail,
    reviewed_by: null,
    review_note: null,
  });

  store.recordAudit(
    companyId,
    actorEmail,
    result.passed ? "invoice_precheck_passed" : "invoice_precheck_failed",
    "invoice",
    record.id,
    {
      source,
      invoice_number: record.invoice_number,
      error_count: result.errors.length,
      warning_count: result.warnings.length,
    }
  );

  return {
    record,
    passed: result.passed,
    errors: result.errors,
    warnings: result.warnings,
    computed: result.computed,
  };
}
