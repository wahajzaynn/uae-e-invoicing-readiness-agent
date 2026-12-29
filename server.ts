/**
 * Express server for the Independent UAE E-Invoicing (PINT AE) Pre-Check App.
 *
 * Unauthenticated API endpoints (intentionally limited):
 *   - GET  /health
 *   - POST /api/validate
 *
 * All workspace endpoints require a server-verified Bearer token and enforce
 * per-company data isolation plus role-based access (admin / reviewer / uploader).
 */
import express, { NextFunction, Request, Response } from "express";
import fs from "node:fs";
import multer from "multer";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

import {
  hashPassword,
  isValidPasswordStrength,
  PublicUser,
  UserRole,
  verifyPassword,
} from "./src/auth.js";
import { buildFixListWorkbook, FixExportRow } from "./src/intake.js";
import {
  CREDIT_NOTE_REASON_CODES,
  EMIRATE_CODES,
  InvoiceSchema,
  RCM_GOODS_EXAMPLES,
  TAX_CATEGORIES,
} from "./src/models.js";
import {
  checkInvoice,
  MANDATORY_FIELD_MATRIX,
  REGULATORY_TIMELINE,
} from "./src/rules.js";
import { processSingleInvoice, processUploadedBatch } from "./src/service.js";
import { Store } from "./src/store.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

interface AuthedRequest extends Request {
  user?: PublicUser;
  token?: string;
}

const SetupSchema = z.object({
  company_name: z.string().min(2).max(160),
  full_name: z.string().min(2).max(120),
  email: z.string().email().max(180),
  password: z.string().min(8).max(200),
});

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const ChangePasswordSchema = z.object({
  current_password: z.string().min(1),
  new_password: z.string().min(8).max(200),
});

const ResetPasswordSchema = z.object({
  new_password: z.string().min(8).max(200),
});

const CreateUserSchema = z.object({
  full_name: z.string().min(2).max(120),
  email: z.string().email().max(180),
  role: z.enum(["admin", "reviewer", "uploader"]),
  password: z.string().min(8).max(200),
});

const UpdateUserSchema = z.object({
  full_name: z.string().min(2).max(120).optional(),
  role: z.enum(["admin", "reviewer", "uploader"]).optional(),
  active: z.boolean().optional(),
});

const CompanyUpdateSchema = z.object({
  name: z.string().min(2).max(160),
  trn: z.string().max(40).default(""),
  trade_licence_number: z.string().max(80).default(""),
  licence_type: z.string().max(80).default(""),
  licence_issuing_authority: z.string().max(120).default(""),
  address_line: z.string().max(240).default(""),
  emirate: z.string().max(40).default(""),
  electronic_address: z.string().max(60).default(""),
});

const ReviewDecisionSchema = z.object({
  note: z.string().max(500).optional().default(""),
});

const SAMPLE_CSV = [
  "document_type_code,invoice_number,issue_date,due_date,currency,exchange_rate_to_aed,preceding_invoice_ref,credit_note_reason_code,credit_note_reason_text,seller_name,seller_trn,seller_trade_licence_number,seller_licence_type,seller_licence_issuing_authority,seller_emirate,seller_electronic_address,buyer_name,buyer_trn,buyer_emirate,buyer_electronic_address,description,quantity,unit_price,unit_of_measure,tax_category,vat_rate_percent,rcm_type_code,line_vat_aed,line_total_aed,total_excl_vat,total_vat,total_incl_vat",
  "380,INV-2026-001,2026-12-20,2027-01-19,AED,,,,,Al Noor Trading LLC,100123456700003,CN-100234,Commercial,Dubai DED,DXB,02351001234567,Gulf Star Contracting LLC,100987654300003,DXB,02351009876543,Site advisory services,2,500,HUR,S,5,,50,1050,1000,50,1050",
  "381,CN-2026-001,2026-12-22,,AED,,INV-2026-001,DL8.61.1.D,Partial service refund,Al Noor Trading LLC,100123456700003,CN-100234,Commercial,Dubai DED,DXB,02351001234567,Gulf Star Contracting LLC,100987654300003,DXB,02351009876543,Site advisory services,1,200,HUR,S,5,,10,210,200,10,210",
  "380,INV-2026-002,2026-12-21,,AED,,,,,Al Noor Trading LLC,100123456700003,CN-100234,Commercial,Dubai DED,DXB,02351001234567,Desert Metals LLC,100555666700003,AUH,02351005556667,Copper scrap lot,10,100,KGM,AE,5,MS,0,1000,1000,0,1000",
  "380,INV-2026-BAD-DATE,2026-02-30,,AED,,,,,Al Noor Trading LLC,100123456700003,CN-100234,Commercial,Dubai DED,Dubai,02351001234567,Horizon Tech LLC,,DXB,02351007778889,Support retainer,1,1000,EA,S,5,,99,1099,1000,99,1099",
].join("\n");

const SAMPLE_DEMO_CSV = [
  "document_type_code,invoice_number,issue_date,due_date,currency,exchange_rate_to_aed,preceding_invoice_ref,credit_note_reason_code,credit_note_reason_text,seller_name,seller_trn,seller_trade_licence_number,seller_licence_type,seller_licence_issuing_authority,seller_emirate,seller_electronic_address,buyer_name,buyer_trn,buyer_emirate,buyer_electronic_address,description,quantity,unit_price,unit_of_measure,tax_category,vat_rate_percent,rcm_type_code,line_vat_aed,line_total_aed,total_excl_vat,total_vat,total_incl_vat",
  "380,SAMPLE-INV-001,2026-12-20,2027-01-19,AED,,,,,Al Noor Trading LLC,100123456700003,CN-100234,Commercial,Dubai DED,DXB,02351001234567,Gulf Star Contracting LLC,100987654300003,DXB,02351009876543,Site advisory services,2,500,HUR,S,5,,50,1050,1000,50,1050",
  "381,SAMPLE-CN-001,2026-12-22,,AED,,SAMPLE-INV-001,DL8.61.1.D,Partial service refund,Al Noor Trading LLC,100123456700003,CN-100234,Commercial,Dubai DED,DXB,02351001234567,Gulf Star Contracting LLC,100987654300003,DXB,02351009876543,Site advisory services,1,200,HUR,S,5,,10,210,200,10,210",
  "380,SAMPLE-RCM-001,2026-12-21,,AED,,,,,Al Noor Trading LLC,100123456700003,CN-100234,Commercial,Dubai DED,DXB,02351001234567,Desert Metals LLC,100555666700003,AUH,02351005556667,Copper scrap lot,10,100,KGM,AE,5,MS,0,1000,1000,0,1000",
  "380,SAMPLE-FIX-001,2026-02-30,,AED,,,,,Al Noor Trading LLC,100123456700003,CN-100234,Commercial,Dubai DED,Dubai,02351001234567,Horizon Tech LLC,,DXB,02351007778889,Monthly support retainer,1,1000,EA,S,5,,50,1050,1000,50,1050",
  "380,SAMPLE-VAT-001,2026-12-23,,AED,,,,,Al Noor Trading LLC,100123456700003,CN-100234,Commercial,Dubai DED,DXB,02351001234567,Palm Retail LLC,100444333200003,SHJ,02351004443332,Store shelving kit,4,250,EA,S,5,,99,1099,1000,99,1099",
].join("\n");

function parseIntId(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) ? n : null;
}

export function createApp(store: Store = new Store()): express.Express {
  const app = express();
  app.locals.store = store;

  app.use(express.json({ limit: "5mb" }));

  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (
      err instanceof SyntaxError &&
      "status" in err &&
      (err as { status?: number }).status === 400
    ) {
      res.status(400).json({ error: "Invalid JSON request body." });
      return;
    }
    next(err);
  });

  const requireAuth = (req: AuthedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization || "";
    const match = /^Bearer\s+(.+)$/i.exec(authHeader);
    if (!match) {
      res.status(401).json({ error: "Sign in required." });
      return;
    }
    const token = match[1].trim();
    const user = store.resolveSession(token);
    if (!user) {
      res.status(401).json({ error: "Session expired or invalid. Please sign in again." });
      return;
    }
    req.user = user;
    req.token = token;
    next();
  };

  const requireRole =
    (...allowed: UserRole[]) =>
    (req: AuthedRequest, res: Response, next: NextFunction) => {
      if (!req.user || !allowed.includes(req.user.role)) {
        res.status(403).json({
          error: `This action requires one of the following roles: ${allowed.join(", ")}.`,
        });
        return;
      }
      next();
    };

  // --- Unauthenticated endpoints (only /health and /api/validate) ---
  app.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      asp: false,
      schematron_verified: false,
      note: "Independent UAE PINT AE pre-check tool. Not affiliated with FTA or MoF. XML is not yet verified against official OpenPeppol Schematron/XSD.",
    });
  });

  app.post("/api/validate", (req, res) => {
    const parsed = InvoiceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({
        passed: false,
        schematron_verified: false,
        error: "Invalid invoice payload schema.",
        details: parsed.error.issues.map((i) => ({
          field: i.path.join("."),
          message: i.message,
        })),
      });
      return;
    }
    const result = checkInvoice(parsed.data);
    res.json({
      ...result,
      schematron_verified: false,
      notice:
        "Pre-check rules only. Passing does not guarantee PINT AE Schematron/XSD or ASP acceptance.",
    });
  });

  // --- Auth lifecycle ---
  app.get("/api/auth/status", (_req, res) => {
    res.json({ needsSetup: !store.hasAnyUsers() });
  });

  app.post("/api/auth/setup", (req, res) => {
    if (store.hasAnyUsers()) {
      res.status(403).json({ error: "Initial workspace setup is already complete." });
      return;
    }
    const parsed = SetupSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: parsed.error.issues[0]?.message ?? "Invalid setup input." });
      return;
    }
    const pwErr = isValidPasswordStrength(parsed.data.password);
    if (pwErr) {
      res.status(422).json({ error: pwErr });
      return;
    }
    const company = store.createCompany(parsed.data.company_name);
    const user = store.createUser({
      company_id: company.id,
      email: parsed.data.email,
      full_name: parsed.data.full_name,
      role: "admin",
      password_hash: hashPassword(parsed.data.password),
    });
    const token = store.createSession(user.id);
    store.recordAudit(company.id, user.email, "workspace_initialized", "company", company.id, {
      company_name: company.name,
    });
    res.status(201).json({ token, user, company });
  });

  app.post("/api/auth/login", (req, res) => {
    const parsed = LoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: "Enter a valid email address and password." });
      return;
    }
    const stored = store.findUserByEmail(parsed.data.email);
    if (!stored || !stored.active || !verifyPassword(parsed.data.password, stored.password_hash)) {
      res.status(401).json({ error: "Incorrect email or password." });
      return;
    }
    const token = store.createSession(stored.id);
    const user = store.resolveSession(token);
    const company = store.getCompany(stored.company_id);
    store.recordAudit(stored.company_id, stored.email, "user_signed_in", "user", stored.id);
    res.json({ token, user, company });
  });

  app.post("/api/auth/logout", requireAuth, (req: AuthedRequest, res) => {
    if (req.token) store.deleteSession(req.token);
    res.json({ ok: true });
  });

  app.get("/api/auth/me", requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const company = store.getCompany(user.company_id);
    res.json({ user, company });
  });

  app.post("/api/auth/change-password", requireAuth, (req: AuthedRequest, res) => {
    const parsed = ChangePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: parsed.error.issues[0]?.message ?? "Invalid password input." });
      return;
    }
    const stored = store.getUserById(req.user!.id);
    if (!stored || !verifyPassword(parsed.data.current_password, stored.password_hash)) {
      res.status(401).json({ error: "Current password is incorrect." });
      return;
    }
    store.updateUserPassword(stored.id, hashPassword(parsed.data.new_password));
    const newToken = store.createSession(stored.id);
    store.recordAudit(stored.company_id, stored.email, "password_changed", "user", stored.id);
    res.json({ ok: true, token: newToken });
  });

  // --- Dashboard ---
  app.get("/api/dashboard", requireAuth, (req: AuthedRequest, res) => {
    const companyId = req.user!.company_id;
    const invoices = store.listInvoices(companyId);
    const batches = store.listBatches(companyId);

    const company = store.getCompany(companyId);
    const auditEvents = store.listAudit(companyId);

    let needsFix = 0;
    let pendingReview = 0;
    let approved = 0;
    let rejected = 0;
    let totalVatAedCents = 0;
    const ruleCounts = new Map<string, { rule_id: string; message: string; fix: string; count: number }>();

    for (const inv of invoices) {
      if (inv.status === "needs_fix") needsFix++;
      else if (inv.status === "pending_review") pendingReview++;
      else if (inv.status === "approved") approved++;
      else if (inv.status === "rejected") rejected++;

      if (inv.currency === "AED") {
        const num = Number(inv.computed.stated_vat);
        if (Number.isFinite(num)) totalVatAedCents += Math.round(num * 100);
      }

      for (const iss of inv.issues) {
        if (iss.severity !== "error") continue;
        const entry = ruleCounts.get(iss.rule_id);
        if (entry) entry.count++;
        else {
          ruleCounts.set(iss.rule_id, {
            rule_id: iss.rule_id,
            message: iss.message,
            fix: iss.fix,
            count: 1,
          });
        }
      }
    }

    const topErrors = Array.from(ruleCounts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);

    const companyProfileDone = Boolean(
      company && /^\d{15}$/.test(company.trn.trim()) && company.emirate.trim().length > 0
    );
    const firstCheckDone = invoices.length > 0;
    const reviewOrExportDone =
      approved > 0 ||
      rejected > 0 ||
      auditEvents.some((e) => e.action === "fix_list_exported");

    res.json({
      stats: {
        total_invoices: invoices.length,
        needs_fix: needsFix,
        pending_review: pendingReview,
        approved,
        rejected,
        total_vat_aed: (totalVatAedCents / 100).toFixed(2),
        total_batches: batches.length,
      },
      onboarding: {
        company_profile_done: companyProfileDone,
        first_check_done: firstCheckDone,
        review_or_export_done: reviewOrExportDone,
      },
      top_errors: topErrors,
      recent_batches: batches.slice(0, 5),
      timeline: REGULATORY_TIMELINE,
    });
  });

  // --- Intake (CSV / XLSX) ---
  app.get("/api/intake/sample-csv", requireAuth, (_req, res) => {
    res
      .status(200)
      .setHeader("Content-Type", "text/csv; charset=utf-8")
      .setHeader("Content-Disposition", 'attachment; filename="uae_pint_ae_sample.csv"')
      .send(SAMPLE_CSV);
  });

  app.post("/api/intake/upload", requireAuth, upload.single("file"), async (req: AuthedRequest, res) => {
    if (!req.file) {
      res.status(422).json({ error: "Please attach a .csv or .xlsx file." });
      return;
    }
    try {
      const outcome = await processUploadedBatch(
        store,
        req.user!.company_id,
        req.user!.email,
        req.file.buffer,
        req.file.originalname
      );
      res.status(200).json(outcome);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to parse uploaded file.";
      res.status(422).json({ error: msg });
    }
  });

  app.post("/api/intake/load-sample", requireAuth, async (req: AuthedRequest, res) => {
    const existing = store.getCompanyInvoiceNumbers(req.user!.company_id);
    if (existing.has("SAMPLE-INV-001")) {
      res.status(200).json({
        already_loaded: true,
        message: "Sample invoices are already in your workspace.",
        batch: null,
        invoices: [],
      });
      return;
    }
    const outcome = await processUploadedBatch(
      store,
      req.user!.company_id,
      req.user!.email,
      Buffer.from(SAMPLE_DEMO_CSV, "utf-8"),
      "emirates_sample_demo_batch.csv"
    );
    res.status(200).json({
      already_loaded: false,
      message: `Loaded ${outcome.batch.total_invoices} sample documents (${outcome.batch.passed_count} passed pre-check, ${outcome.batch.failed_count} need fixes).`,
      ...outcome,
    });
  });

  app.post("/api/invoices/check-single", requireAuth, (req: AuthedRequest, res) => {
    const parsed = InvoiceSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({
        error: "Please check the required fields and numbers on your invoice.",
        details: parsed.error.issues.map((i) => ({
          field: i.path.join("."),
          message: i.message,
        })),
      });
      return;
    }
    const outcome = processSingleInvoice(
      store,
      req.user!.company_id,
      req.user!.email,
      parsed.data,
      "quick_check"
    );
    res.status(200).json({
      invoice: outcome.record,
      passed: outcome.passed,
      errors: outcome.errors,
      warnings: outcome.warnings,
      computed: outcome.computed,
      schematron_verified: false,
    });
  });

  app.get("/api/batches", requireAuth, (req: AuthedRequest, res) => {
    res.json({ batches: store.listBatches(req.user!.company_id) });
  });

  // --- Invoices & review ---
  app.get("/api/invoices", requireAuth, (req: AuthedRequest, res) => {
    const statusFilter = typeof req.query.status === "string" ? req.query.status : "";
    const docFilter = typeof req.query.doc_type === "string" ? req.query.doc_type : "";
    const search = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";

    let items = store.listInvoices(req.user!.company_id);
    if (statusFilter) items = items.filter((i) => i.status === statusFilter);
    if (docFilter) items = items.filter((i) => i.document_type_code === docFilter);
    if (search) {
      items = items.filter(
        (i) =>
          i.invoice_number.toLowerCase().includes(search) ||
          i.invoice.buyer.name.toLowerCase().includes(search) ||
          i.invoice.seller.name.toLowerCase().includes(search)
      );
    }

    res.json({
      invoices: items.map((i) => ({
        id: i.id,
        batch_id: i.batch_id,
        invoice_number: i.invoice_number,
        document_type_code: i.document_type_code,
        issue_date: i.issue_date,
        currency: i.currency,
        buyer_name: i.invoice.buyer.name,
        total_excl_vat: i.computed.stated_excl_vat,
        total_vat: i.computed.stated_vat,
        total_incl_vat: i.computed.stated_incl_vat,
        status: i.status,
        error_count: i.issues.filter((x) => x.severity === "error").length,
        warning_count: i.issues.filter((x) => x.severity === "warning").length,
        uploaded_by: i.uploaded_by,
        reviewed_by: i.reviewed_by,
        created_at: i.created_at,
      })),
    });
  });

  app.get("/api/invoices/:id", requireAuth, (req: AuthedRequest, res) => {
    const id = parseIntId(String(req.params.id));
    if (id === null) {
      res.status(422).json({ error: "Invalid invoice ID." });
      return;
    }
    const rec = store.getInvoice(req.user!.company_id, id);
    if (!rec) {
      res.status(404).json({ error: "Invoice not found." });
      return;
    }
    res.json(rec);
  });

  const handleReview = (
    req: AuthedRequest,
    res: Response,
    decision: "approved" | "rejected"
  ) => {
    const id = parseIntId(String(req.params.id));
    if (id === null) {
      res.status(422).json({ error: "Invalid invoice ID." });
      return;
    }
    const parsed = ReviewDecisionSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(422).json({ error: "Invalid review note." });
      return;
    }
    const existing = store.getInvoice(req.user!.company_id, id);
    if (!existing) {
      res.status(404).json({ error: "Invoice not found." });
      return;
    }
    if (existing.status !== "pending_review") {
      res.status(409).json({
        error: `Only invoices in 'pending_review' can be approved or rejected (current status: ${existing.status}).`,
      });
      return;
    }
    const updated = store.updateInvoiceReview(
      req.user!.company_id,
      id,
      decision,
      req.user!.email,
      parsed.data.note
    );
    store.recordAudit(
      req.user!.company_id,
      req.user!.email,
      `invoice_${decision}`,
      "invoice",
      id,
      { invoice_number: existing.invoice_number, note: parsed.data.note }
    );
    res.json(updated);
  };

  app.post(
    "/api/invoices/:id/approve",
    requireAuth,
    requireRole("admin", "reviewer"),
    (req: AuthedRequest, res) => handleReview(req, res, "approved")
  );

  app.post(
    "/api/invoices/:id/reject",
    requireAuth,
    requireRole("admin", "reviewer"),
    (req: AuthedRequest, res) => handleReview(req, res, "rejected")
  );

  app.get(
    "/api/invoices/:id/xml",
    requireAuth,
    requireRole("admin", "reviewer"),
    (req: AuthedRequest, res) => {
      const id = parseIntId(String(req.params.id));
      if (id === null) {
        res.status(422).json({ error: "Invalid invoice ID." });
        return;
      }
      const rec = store.getInvoice(req.user!.company_id, id);
      if (!rec) {
        res.status(404).json({ error: "Invoice not found." });
        return;
      }
      if (!rec.xml) {
        res.status(409).json({
          error: "Draft XML is blocked while this invoice has pre-check errors.",
        });
        return;
      }
      store.recordAudit(
        req.user!.company_id,
        req.user!.email,
        "draft_xml_downloaded",
        "invoice",
        id,
        { invoice_number: rec.invoice_number }
      );
      const safeName = rec.invoice_number.replace(/[^a-zA-Z0-9_-]/g, "_");
      res
        .status(200)
        .setHeader("Content-Type", "application/xml; charset=utf-8")
        .setHeader("X-Validation-Status", "pre-check-only-not-schematron-verified")
        .setHeader("Content-Disposition", `attachment; filename="draft_${safeName}.xml"`)
        .send(rec.xml);
    }
  );

  // --- Fix list & Excel export ---
  const collectFixes = (companyId: number): Array<FixExportRow & { invoice_id: number }> => {
    const out: Array<FixExportRow & { invoice_id: number }> = [];
    for (const inv of store.listInvoices(companyId)) {
      for (const iss of inv.issues) {
        out.push({
          invoice_id: inv.id,
          invoice_number: inv.invoice_number,
          document_type: inv.document_type_code,
          severity: iss.severity,
          rule_id: iss.rule_id,
          field: iss.field,
          current_value: iss.value,
          issue: iss.message,
          how_to_fix: iss.fix,
        });
      }
    }
    return out;
  };

  app.get("/api/fixes", requireAuth, (req: AuthedRequest, res) => {
    const severity = typeof req.query.severity === "string" ? req.query.severity : "";
    let fixes = collectFixes(req.user!.company_id);
    if (severity === "error" || severity === "warning") {
      fixes = fixes.filter((f) => f.severity === severity);
    }
    res.json({ fixes });
  });

  app.get("/api/fixes/export", requireAuth, async (req: AuthedRequest, res) => {
    const company = store.getCompany(req.user!.company_id);
    const fixes = collectFixes(req.user!.company_id);
    const buf = await buildFixListWorkbook(fixes, company?.name || "Workspace");
    store.recordAudit(
      req.user!.company_id,
      req.user!.email,
      "fix_list_exported",
      "export",
      "xlsx",
      { row_count: fixes.length }
    );
    res
      .status(200)
      .setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      )
      .setHeader("Content-Disposition", 'attachment; filename="pint_ae_fix_list.xlsx"')
      .send(buf);
  });

  // --- Reference data (mandatory field matrix, code lists, timeline) ---
  app.get("/api/reference/fields", requireAuth, (_req, res) => {
    res.json({
      fields: MANDATORY_FIELD_MATRIX,
      emirate_codes: EMIRATE_CODES,
      credit_note_reason_codes: CREDIT_NOTE_REASON_CODES,
      tax_categories: TAX_CATEGORIES,
      rcm_examples: RCM_GOODS_EXAMPLES,
      timeline: REGULATORY_TIMELINE,
      schematron_verified: false,
    });
  });

  // --- Audit ---
  app.get("/api/audit", requireAuth, (req: AuthedRequest, res) => {
    res.json({ events: store.listAudit(req.user!.company_id) });
  });

  // --- Company profile ---
  app.get("/api/company", requireAuth, (req: AuthedRequest, res) => {
    const company = store.getCompany(req.user!.company_id);
    if (!company) {
      res.status(404).json({ error: "Company not found." });
      return;
    }
    res.json({ company });
  });

  app.put(
    "/api/company",
    requireAuth,
    requireRole("admin"),
    (req: AuthedRequest, res) => {
      const parsed = CompanyUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(422).json({ error: parsed.error.issues[0]?.message ?? "Invalid company profile." });
        return;
      }
      const updated = store.updateCompany(req.user!.company_id, parsed.data);
      store.recordAudit(
        req.user!.company_id,
        req.user!.email,
        "company_profile_updated",
        "company",
        req.user!.company_id
      );
      res.json({ company: updated });
    }
  );

  // --- Users management (admin only) ---
  app.get("/api/users", requireAuth, requireRole("admin"), (req: AuthedRequest, res) => {
    res.json({ users: store.listCompanyUsers(req.user!.company_id) });
  });

  app.post("/api/users", requireAuth, requireRole("admin"), (req: AuthedRequest, res) => {
    const parsed = CreateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: parsed.error.issues[0]?.message ?? "Invalid user details." });
      return;
    }
    try {
      const user = store.createUser({
        company_id: req.user!.company_id,
        email: parsed.data.email,
        full_name: parsed.data.full_name,
        role: parsed.data.role,
        password_hash: hashPassword(parsed.data.password),
      });
      store.recordAudit(req.user!.company_id, req.user!.email, "user_created", "user", user.id, {
        email: user.email,
        role: user.role,
      });
      res.status(201).json({ user });
    } catch (err) {
      if (err instanceof Error && err.message === "email_already_exists") {
        res.status(409).json({ error: "A user with that email already exists." });
        return;
      }
      throw err;
    }
  });

  app.patch("/api/users/:id", requireAuth, requireRole("admin"), (req: AuthedRequest, res) => {
    const id = parseIntId(String(req.params.id));
    if (id === null) {
      res.status(422).json({ error: "Invalid user ID." });
      return;
    }
    const parsed = UpdateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({ error: "Invalid user update payload." });
      return;
    }
    if (id === req.user!.id && parsed.data.active === false) {
      res.status(400).json({ error: "You cannot deactivate your own account." });
      return;
    }
    const updated = store.updateUser(req.user!.company_id, id, parsed.data);
    if (!updated) {
      res.status(404).json({ error: "User not found." });
      return;
    }
    store.recordAudit(req.user!.company_id, req.user!.email, "user_updated", "user", id, {
      changes: parsed.data,
    });
    res.json({ user: updated });
  });

  app.post(
    "/api/users/:id/reset-password",
    requireAuth,
    requireRole("admin"),
    (req: AuthedRequest, res) => {
      const id = parseIntId(String(req.params.id));
      if (id === null) {
        res.status(422).json({ error: "Invalid user ID." });
        return;
      }
      const parsed = ResetPasswordSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(422).json({ error: "New password must be at least 8 characters." });
        return;
      }
      const target = store.getUserById(id);
      if (!target || target.company_id !== req.user!.company_id) {
        res.status(404).json({ error: "User not found." });
        return;
      }
      store.updateUserPassword(id, hashPassword(parsed.data.new_password));
      store.recordAudit(req.user!.company_id, req.user!.email, "user_password_reset", "user", id, {
        target_email: target.email,
      });
      res.json({ ok: true });
    }
  );

  // Unknown API route guard
  app.all(/^\/api\/.*/, (_req, res) => {
    res.status(404).json({ error: "API endpoint not found." });
  });

  return app;
}

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = "0.0.0.0";
  const isProd = process.env.NODE_ENV === "production";
  const app = createApp();

  if (isProd || fs.existsSync(path.resolve(__dirname, "client", "index.html"))) {
    const clientDir = fs.existsSync(path.resolve(__dirname, "client", "index.html"))
      ? path.resolve(__dirname, "client")
      : path.resolve(__dirname, "dist", "client");
    app.use(express.static(clientDir));
    app.get(/^\/(?!api\/|health$).*/, (_req, res) => {
      res.sendFile(path.join(clientDir, "index.html"));
    });
  } else {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, HOST, () => {
    console.log(
      `UAE E-Invoicing Pre-Check (Independent) listening on http://${HOST}:${PORT}`
    );
  });
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  startServer().catch((err) => {
    console.error("Failed to start server:", err);
    process.exit(1);
  });
}
