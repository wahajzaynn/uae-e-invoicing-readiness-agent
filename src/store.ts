/**
 * Per-company in-memory store for companies, users, sessions, upload batches,
 * invoices, fix issues, and an append-only audit trail.
 *
 * NOTE: Data resets on server restart. For persistent storage, connect a
 * database via AI Studio Cloud SQL.
 */
import { generateSessionToken, PublicUser, StoredUser, toPublicUser, UserRole } from "./auth.js";
import { ColumnMatch, IntakeRowError } from "./intake.js";
import { Invoice } from "./models.js";
import { ComputedTotals, ValidationIssue } from "./rules.js";

export type InvoiceStatus = "needs_fix" | "pending_review" | "approved" | "rejected";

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

export interface BatchRecord {
  id: number;
  company_id: number;
  uploaded_by: string;
  filename: string;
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

export interface InvoiceRecord {
  id: number;
  company_id: number;
  batch_id: number | null;
  invoice_number: string;
  document_type_code: string;
  issue_date: string;
  currency: string;
  status: InvoiceStatus;
  invoice: Invoice;
  computed: ComputedTotals;
  issues: ValidationIssue[];
  xml: string | null;
  xml_validation_status: "pre_check_only_not_schematron_verified";
  uploaded_by: string;
  reviewed_by: string | null;
  review_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface AuditEvent {
  id: number;
  company_id: number;
  actor_email: string;
  action: string;
  entity_type: string;
  entity_id: string;
  detail: Record<string, unknown>;
  created_at: string;
}

interface SessionRecord {
  token: string;
  user_id: number;
  expires_at: number;
}

const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

function nowIso(): string {
  return new Date().toISOString();
}

function clone<T>(val: T): T {
  return structuredClone(val);
}

export class Store {
  private nextCompanyId = 1;
  private nextUserId = 1;
  private nextBatchId = 1;
  private nextInvoiceId = 1;
  private nextAuditId = 1;

  private readonly companies = new Map<number, CompanyProfile>();
  private readonly users = new Map<number, StoredUser>();
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly batches = new Map<number, BatchRecord>();
  private readonly invoices = new Map<number, InvoiceRecord>();
  private readonly auditLog: AuditEvent[] = [];

  hasAnyUsers(): boolean {
    return this.users.size > 0;
  }

  createCompany(name: string): CompanyProfile {
    const id = this.nextCompanyId++;
    const profile: CompanyProfile = {
      id,
      name,
      trn: "",
      trade_licence_number: "",
      licence_type: "",
      licence_issuing_authority: "",
      address_line: "",
      emirate: "",
      electronic_address: "",
      updated_at: nowIso(),
    };
    this.companies.set(id, profile);
    return clone(profile);
  }

  getCompany(companyId: number): CompanyProfile | null {
    const c = this.companies.get(companyId);
    return c ? clone(c) : null;
  }

  updateCompany(
    companyId: number,
    patch: Partial<Omit<CompanyProfile, "id" | "updated_at">>
  ): CompanyProfile | null {
    const c = this.companies.get(companyId);
    if (!c) return null;
    Object.assign(c, patch, { updated_at: nowIso() });
    return clone(c);
  }

  createUser(input: {
    company_id: number;
    email: string;
    full_name: string;
    role: UserRole;
    password_hash: string;
  }): PublicUser {
    const normalizedEmail = input.email.trim().toLowerCase();
    for (const u of this.users.values()) {
      if (u.email === normalizedEmail) {
        throw new Error("email_already_exists");
      }
    }
    const id = this.nextUserId++;
    const user: StoredUser = {
      id,
      company_id: input.company_id,
      email: normalizedEmail,
      full_name: input.full_name.trim(),
      role: input.role,
      active: true,
      password_hash: input.password_hash,
      created_at: nowIso(),
    };
    this.users.set(id, user);
    return toPublicUser(user);
  }

  findUserByEmail(email: string): StoredUser | null {
    const normalized = email.trim().toLowerCase();
    for (const u of this.users.values()) {
      if (u.email === normalized) return clone(u);
    }
    return null;
  }

  getUserById(userId: number): StoredUser | null {
    const u = this.users.get(userId);
    return u ? clone(u) : null;
  }

  listCompanyUsers(companyId: number): PublicUser[] {
    return Array.from(this.users.values())
      .filter((u) => u.company_id === companyId)
      .map(toPublicUser);
  }

  updateUserPassword(userId: number, passwordHash: string): boolean {
    const u = this.users.get(userId);
    if (!u) return false;
    u.password_hash = passwordHash;
    // Revoke existing sessions for this user on password change/reset
    for (const [tok, sess] of this.sessions.entries()) {
      if (sess.user_id === userId) this.sessions.delete(tok);
    }
    return true;
  }

  updateUser(
    companyId: number,
    userId: number,
    patch: Partial<Pick<StoredUser, "full_name" | "role" | "active">>
  ): PublicUser | null {
    const u = this.users.get(userId);
    if (!u || u.company_id !== companyId) return null;
    Object.assign(u, patch);
    if (patch.active === false) {
      for (const [tok, sess] of this.sessions.entries()) {
        if (sess.user_id === userId) this.sessions.delete(tok);
      }
    }
    return toPublicUser(u);
  }

  createSession(userId: number): string {
    const token = generateSessionToken();
    this.sessions.set(token, {
      token,
      user_id: userId,
      expires_at: Date.now() + SESSION_TTL_MS,
    });
    return token;
  }

  resolveSession(token: string): PublicUser | null {
    const sess = this.sessions.get(token);
    if (!sess) return null;
    if (Date.now() > sess.expires_at) {
      this.sessions.delete(token);
      return null;
    }
    const u = this.users.get(sess.user_id);
    if (!u || !u.active) {
      this.sessions.delete(token);
      return null;
    }
    return toPublicUser(u);
  }

  deleteSession(token: string): void {
    this.sessions.delete(token);
  }

  saveBatch(batch: Omit<BatchRecord, "id" | "created_at">): BatchRecord {
    const id = this.nextBatchId++;
    const record: BatchRecord = { ...clone(batch), id, created_at: nowIso() };
    this.batches.set(id, record);
    return clone(record);
  }

  updateBatchCounts(
    batchId: number,
    passedCount: number,
    failedCount: number
  ): BatchRecord | null {
    const b = this.batches.get(batchId);
    if (!b) return null;
    b.passed_count = passedCount;
    b.failed_count = failedCount;
    return clone(b);
  }

  listBatches(companyId: number): BatchRecord[] {
    return Array.from(this.batches.values())
      .filter((b) => b.company_id === companyId)
      .sort((a, b) => b.id - a.id)
      .map(clone);
  }

  getCompanyInvoiceNumbers(companyId: number): Set<string> {
    const set = new Set<string>();
    for (const inv of this.invoices.values()) {
      if (inv.company_id === companyId) set.add(inv.invoice_number);
    }
    return set;
  }

  saveInvoice(
    input: Omit<
      InvoiceRecord,
      "id" | "created_at" | "updated_at" | "xml_validation_status"
    >
  ): InvoiceRecord {
    const id = this.nextInvoiceId++;
    const now = nowIso();
    const record: InvoiceRecord = {
      ...clone(input),
      id,
      xml_validation_status: "pre_check_only_not_schematron_verified",
      created_at: now,
      updated_at: now,
    };
    this.invoices.set(id, record);
    return clone(record);
  }

  listInvoices(companyId: number): InvoiceRecord[] {
    return Array.from(this.invoices.values())
      .filter((i) => i.company_id === companyId)
      .sort((a, b) => b.id - a.id)
      .map(clone);
  }

  getInvoice(companyId: number, invoiceId: number): InvoiceRecord | null {
    const rec = this.invoices.get(invoiceId);
    if (!rec || rec.company_id !== companyId) return null;
    return clone(rec);
  }

  updateInvoiceReview(
    companyId: number,
    invoiceId: number,
    status: "approved" | "rejected",
    reviewerEmail: string,
    note: string
  ): InvoiceRecord | null {
    const rec = this.invoices.get(invoiceId);
    if (!rec || rec.company_id !== companyId) return null;
    rec.status = status;
    rec.reviewed_by = reviewerEmail;
    rec.review_note = note;
    rec.updated_at = nowIso();
    return clone(rec);
  }

  recordAudit(
    companyId: number,
    actorEmail: string,
    action: string,
    entityType: string,
    entityId: string | number,
    detail: Record<string, unknown> = {}
  ): void {
    this.auditLog.push({
      id: this.nextAuditId++,
      company_id: companyId,
      actor_email: actorEmail,
      action,
      entity_type: entityType,
      entity_id: String(entityId),
      detail: clone(detail),
      created_at: nowIso(),
    });
  }

  listAudit(companyId: number): AuditEvent[] {
    return this.auditLog
      .filter((e) => e.company_id === companyId)
      .sort((a, b) => b.id - a.id)
      .map(clone);
  }
}
