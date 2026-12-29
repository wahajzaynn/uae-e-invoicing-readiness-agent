export type UserRole = "admin" | "reviewer" | "uploader";
export type InvoiceStatus = "needs_fix" | "pending_review" | "approved" | "rejected";

export interface PublicUser {
  id: number;
  company_id: number;
  email: string;
  full_name: string;
  role: UserRole;
  active: boolean;
  created_at: string;
}

export interface CompanyProfile {
  id: number;
  name: string;
  trn: string;
  trade_licence_number: string;
  licence_type: string;
  licence_issuing_authority: string;
  address_line: string;
  emirate: string;
  electronic_address: string;
  updated_at: string;
}

export interface ValidationIssue {
  rule_id: string;
  severity: "error" | "warning";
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

export interface ColumnMatch {
  sourceHeader: string;
  mappedTo: string | null;
}

export interface IntakeRowError {
  invoice_number: string;
  row_numbers: number[];
  message: string;
  fix: string;
}

export interface BatchRecord {
  id: number;
  filename: string;
  uploaded_by: string;
  total_invoices: number;
  passed_count: number;
  failed_count: number;
  conflict_count: number;
  row_error_count: number;
  column_matches: ColumnMatch[];
  conflicts: IntakeRowError[];
  row_errors: IntakeRowError[];
  created_at: string;
}

export interface InvoiceSummary {
  id: number;
  batch_id: number | null;
  invoice_number: string;
  document_type_code: string;
  issue_date: string;
  currency: string;
  buyer_name: string;
  total_excl_vat: string;
  total_vat: string;
  total_incl_vat: string;
  status: InvoiceStatus;
  error_count: number;
  warning_count: number;
  uploaded_by: string;
  reviewed_by: string | null;
  created_at: string;
}

export interface InvoiceLine {
  description: string;
  quantity: string;
  unit_price: string;
  unit_of_measure: string | null;
  tax_category: string | null;
  vat_rate_percent: string | null;
  rcm_type_code: string | null;
  line_vat_aed: string | null;
  line_total_aed: string | null;
}

export interface InvoiceDetail {
  id: number;
  batch_id: number | null;
  invoice_number: string;
  document_type_code: string;
  issue_date: string;
  currency: string;
  status: InvoiceStatus;
  invoice: {
    document_type_code: string;
    invoice_number: string;
    issue_date: string;
    due_date: string | null;
    currency: string;
    exchange_rate_to_aed: string | null;
    preceding_invoice_ref: string | null;
    credit_note_reason_code: string | null;
    credit_note_reason_text: string | null;
    seller: {
      name: string;
      trn: string | null;
      trade_licence_number: string | null;
      licence_type: string | null;
      licence_issuing_authority: string | null;
      address_line: string | null;
      emirate: string | null;
      country_code: string;
      electronic_address: string | null;
    };
    buyer: {
      name: string;
      trn: string | null;
      address_line: string | null;
      emirate: string | null;
      country_code: string;
      electronic_address: string | null;
    };
    lines: InvoiceLine[];
    total_excl_vat: string;
    total_vat: string;
    total_incl_vat: string;
  };
  computed: ComputedTotals;
  issues: ValidationIssue[];
  xml: string | null;
  xml_validation_status: string;
  uploaded_by: string;
  reviewed_by: string | null;
  review_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface FixListItem {
  invoice_id: number;
  invoice_number: string;
  document_type: string;
  severity: "error" | "warning";
  rule_id: string;
  field: string;
  current_value: string;
  issue: string;
  how_to_fix: string;
}

export interface RegulatoryTimeline {
  source: string;
  note: string;
  phases: Array<{
    group: string;
    aspDeadline: string;
    goLive: string;
  }>;
  penalties: string[];
}

export type ViewMode = "simple" | "accountant";

export interface DashboardPayload {
  stats: {
    total_invoices: number;
    needs_fix: number;
    pending_review: number;
    approved: number;
    rejected: number;
    total_vat_aed: string;
    total_batches: number;
  };
  onboarding: {
    company_profile_done: boolean;
    first_check_done: boolean;
    review_or_export_done: boolean;
  };
  top_errors: Array<{ rule_id: string; message: string; fix: string; count: number }>;
  recent_batches: BatchRecord[];
  timeline: RegulatoryTimeline;
}

export interface QuickCheckResponse {
  invoice: InvoiceDetail;
  passed: boolean;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  computed: ComputedTotals;
  schematron_verified: boolean;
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

export interface ReferencePayload {
  fields: MandatoryFieldRow[];
  emirate_codes: Record<string, string>;
  credit_note_reason_codes: Record<string, string>;
  tax_categories: Record<string, string>;
  rcm_examples: Record<string, string>;
  timeline: RegulatoryTimeline;
  schematron_verified: boolean;
}

export interface AuditEvent {
  id: number;
  actor_email: string;
  action: string;
  entity_type: string;
  entity_id: string;
  detail: Record<string, unknown>;
  created_at: string;
}
