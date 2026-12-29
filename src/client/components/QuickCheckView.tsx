import React, { useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, Plus, Trash2, AlertCircle } from "lucide-react";
import { apiRequest } from "../api";
import { friendlyFieldLabel, friendlyRuleTitle } from "../glossary";
import { CompanyProfile, QuickCheckResponse, ViewMode } from "../types";
import { InfoTip } from "./InfoTip";

interface QuickCheckViewProps {
  company: CompanyProfile;
  mode: ViewMode;
  onOpenInvoice: (id: number) => void;
}

interface LineDraft {
  description: string;
  quantity: string;
  unit_price: string;
  unit_of_measure: string;
  tax_category: string;
  vat_rate_percent: string;
  rcm_type_code: string;
  line_vat_aed: string;
  line_total_aed: string;
}

function emptyLine(): LineDraft {
  return {
    description: "",
    quantity: "1",
    unit_price: "0",
    unit_of_measure: "EA",
    tax_category: "S",
    vat_rate_percent: "5",
    rcm_type_code: "",
    line_vat_aed: "",
    line_total_aed: "",
  };
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function QuickCheckView({ company, mode, onOpenInvoice }: QuickCheckViewProps) {
  const [docType, setDocType] = useState("380");
  const [invoiceNumber, setInvoiceNumber] = useState(`INV-${new Date().getFullYear()}-001`);
  const [issueDate, setIssueDate] = useState(todayIso());
  const [dueDate, setDueDate] = useState("");
  const [currency, setCurrency] = useState("AED");
  const [exchangeRate, setExchangeRate] = useState("");
  const [precedingRef, setPrecedingRef] = useState("");
  const [cnReasonCode, setCnReasonCode] = useState("DL8.61.1.D");
  const [cnReasonText, setCnReasonText] = useState("");

  const [sellerName, setSellerName] = useState(company.name || "");
  const [sellerTrn, setSellerTrn] = useState(company.trn || "");
  const [sellerLicenceNo, setSellerLicenceNo] = useState(company.trade_licence_number || "");
  const [sellerLicenceType, setSellerLicenceType] = useState(company.licence_type || "Commercial");
  const [sellerAuthority, setSellerAuthority] = useState(company.licence_issuing_authority || "");
  const [sellerEmirate, setSellerEmirate] = useState(company.emirate || "DXB");
  const [sellerEndpoint, setSellerEndpoint] = useState(company.electronic_address || "");

  const [buyerName, setBuyerName] = useState("");
  const [buyerTrn, setBuyerTrn] = useState("");
  const [buyerEmirate, setBuyerEmirate] = useState("DXB");
  const [buyerEndpoint, setBuyerEndpoint] = useState("");

  const [lines, setLines] = useState<LineDraft[]>([
    {
      description: "Consulting services",
      quantity: "1",
      unit_price: "1000",
      unit_of_measure: "HUR",
      tax_category: "S",
      vat_rate_percent: "5",
      rcm_type_code: "",
      line_vat_aed: "",
      line_total_aed: "",
    },
  ]);

  const [totalExclVat, setTotalExclVat] = useState("1000.00");
  const [totalVat, setTotalVat] = useState("50.00");
  const [totalInclVat, setTotalInclVat] = useState("1050.00");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<QuickCheckResponse | null>(null);

  const isCN = docType === "381" || docType === "81";
  const isForeign = currency.trim().toUpperCase() !== "AED";

  const previewTotals = useMemo(() => {
    let excl = 0;
    let vat = 0;
    for (const l of lines) {
      const q = Number(l.quantity);
      const p = Number(l.unit_price);
      const r = Number(l.vat_rate_percent);
      if (!Number.isFinite(q) || !Number.isFinite(p)) continue;
      const ext = q * p;
      excl += ext;
      if (l.tax_category === "S" && Number.isFinite(r)) {
        vat += (ext * r) / 100;
      }
    }
    return {
      excl: excl.toFixed(2),
      vat: vat.toFixed(2),
      incl: (excl + vat).toFixed(2),
    };
  }, [lines]);

  const applyCalculatedTotals = () => {
    setTotalExclVat(previewTotals.excl);
    setTotalVat(previewTotals.vat);
    setTotalInclVat(previewTotals.incl);
  };

  const updateLine = (idx: number, patch: Partial<LineDraft>) => {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const payload = {
        document_type_code: docType,
        invoice_number: invoiceNumber,
        issue_date: issueDate,
        due_date: dueDate || null,
        currency: currency.toUpperCase(),
        exchange_rate_to_aed: isForeign ? exchangeRate || null : null,
        preceding_invoice_ref: isCN ? precedingRef || null : null,
        credit_note_reason_code: isCN ? cnReasonCode || null : null,
        credit_note_reason_text: isCN ? cnReasonText || null : null,
        seller: {
          name: sellerName,
          trn: sellerTrn || null,
          trade_licence_number: sellerLicenceNo || null,
          licence_type: sellerLicenceType || null,
          licence_issuing_authority: sellerAuthority || null,
          emirate: sellerEmirate || null,
          country_code: "AE",
          electronic_address: sellerEndpoint || null,
        },
        buyer: {
          name: buyerName,
          trn: buyerTrn || null,
          emirate: buyerEmirate || null,
          country_code: "AE",
          electronic_address: buyerEndpoint || null,
        },
        lines: lines.map((l) => ({
          description: l.description,
          quantity: l.quantity,
          unit_price: l.unit_price,
          unit_of_measure: l.unit_of_measure || null,
          tax_category: l.tax_category || null,
          vat_rate_percent: l.vat_rate_percent === "" ? null : l.vat_rate_percent,
          rcm_type_code: l.rcm_type_code || null,
          line_vat_aed: isForeign ? l.line_vat_aed || null : null,
          line_total_aed: isForeign ? l.line_total_aed || null : null,
        })),
        total_excl_vat: totalExclVat,
        total_vat: totalVat,
        total_incl_vat: totalInclVat,
      };
      const res = await apiRequest<QuickCheckResponse>("/api/invoices/check-single", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not check invoice.");
    } finally {
      setSubmitting(false);
    }
  };

  if (result) {
    return (
      <div className="space-y-6 max-w-4xl">
        <div
          className={`rounded-xl border p-6 ${
            result.passed
              ? "bg-[#F0FDF4] border-[#BBF7D0]"
              : "bg-[#FEF2F2] border-[#FECACA]"
          }`}
        >
          <div className="flex items-start gap-3">
            {result.passed ? (
              <CheckCircle2 className="w-6 h-6 text-[#15803D] shrink-0 mt-0.5" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-6 h-6 text-[#B91C1C] shrink-0 mt-0.5" aria-hidden="true" />
            )}
            <div className="flex-1 min-w-0">
              <h1 className="text-xl font-bold text-[#0F172A]">
                {result.passed
                  ? `${result.invoice.invoice_number} passed our pre-check`
                  : `${result.invoice.invoice_number} needs ${result.errors.length} ${result.errors.length === 1 ? "fix" : "fixes"}`}
              </h1>
              <p className="text-sm text-[#334155] mt-1">
                {result.passed
                  ? "No rule mistakes found. This document is saved to your workspace for review. Remember: official PINT AE Schematron/XSD validation is still pending before production use."
                  : "We saved this result without silently changing any of your entries. Follow the plain-English steps below, then re-check."}
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onOpenInvoice(result.invoice.id)}
                  className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg cursor-pointer transition-colors"
                >
                  Open full review
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setResult(null)}
                  className="h-9 px-4 text-xs font-medium text-[#0F172A] bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-lg cursor-pointer transition-colors"
                >
                  Edit & re-check
                </button>
              </div>
            </div>
          </div>
        </div>

        {(result.errors.length > 0 || result.warnings.length > 0) && (
          <section className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-3">
            <h2 className="text-base font-semibold text-[#0F172A]">What to fix</h2>
            {[...result.errors, ...result.warnings].map((iss, idx) => (
              <div
                key={`${iss.rule_id}-${idx}`}
                className={`p-4 rounded-lg border text-sm ${
                  iss.severity === "error"
                    ? "bg-[#FEF2F2] border-[#FECACA]"
                    : "bg-[#FFFBEB] border-[#FDE68A]"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`font-semibold ${
                      iss.severity === "error" ? "text-[#B91C1C]" : "text-[#B45309]"
                    }`}
                  >
                    {mode === "simple" ? friendlyRuleTitle(iss.rule_id) : `${iss.rule_id} · ${friendlyRuleTitle(iss.rule_id)}`}
                  </span>
                  <span className="text-xs text-[#64748B] font-mono">
                    {mode === "simple" ? friendlyFieldLabel(iss.field) : `${iss.field} = ${iss.value}`}
                  </span>
                </div>
                <p className="text-[#334155] mt-1">{iss.message}</p>
                <p className="text-[#0F172A] mt-1.5 text-xs">
                  <strong>How to fix:</strong> {iss.fix}
                </p>
              </div>
            ))}
          </section>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">
          Quick Check — 1 Invoice
        </h1>
        <p className="text-sm text-[#475569] mt-1">
          No spreadsheet needed. Enter one invoice or credit note below and hover or click any{" "}
          <span className="font-medium text-[#0F172A]">?</span> icon for a plain-English explanation.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="px-4 py-3 bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-sm rounded-lg"
        >
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* 1. Document & Dates */}
        <section className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-[#0F172A]">
            1. Document details
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#334155] mb-1.5">
                Document type
                <InfoTip helpKey="document_type_code" />
              </label>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
                className="w-full h-10 px-3 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              >
                <option value="380">Tax Invoice (standard UAE B2B sale)</option>
                <option value="480">Out-of-Scope / Commercial Invoice (no VAT)</option>
                <option value="381">Tax Credit Note (adjust a tax invoice)</option>
                <option value="81">Out-of-Scope Credit Note</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1.5">
                Invoice number
                <InfoTip helpKey="invoice_number" />
              </label>
              <input
                required
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1.5">
                Currency
                <InfoTip helpKey="currency" />
              </label>
              <input
                required
                value={currency}
                onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                maxLength={3}
                className="w-full h-10 px-3 text-sm font-mono uppercase bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1.5">
                Issue date
                <InfoTip helpKey="issue_date" />
              </label>
              <input
                required
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                placeholder="YYYY-MM-DD"
                className="w-full h-10 px-3 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1.5">
                Due date (optional)
                <InfoTip helpKey="due_date" />
              </label>
              <input
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                placeholder="YYYY-MM-DD"
                className="w-full h-10 px-3 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            {isForeign && (
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1.5">
                  Exchange rate to AED
                  <InfoTip helpKey="exchange_rate_to_aed" />
                </label>
                <input
                  value={exchangeRate}
                  onChange={(e) => setExchangeRate(e.target.value)}
                  placeholder="e.g. 3.6725"
                  className="w-full h-10 px-3 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                />
              </div>
            )}
          </div>

          {isCN && (
            <div className="pt-4 border-t border-[#E2E8F0] grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1.5">
                  Original invoice #
                  <InfoTip helpKey="preceding_invoice_ref" />
                </label>
                <input
                  value={precedingRef}
                  onChange={(e) => setPrecedingRef(e.target.value)}
                  placeholder="INV-2026-001"
                  className="w-full h-10 px-3 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1.5">
                  Reason for credit note
                  <InfoTip helpKey="credit_note_reason_code" />
                </label>
                <select
                  value={cnReasonCode}
                  onChange={(e) => setCnReasonCode(e.target.value)}
                  className="w-full h-10 px-3 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                >
                  <option value="DL8.61.1.A">Supply cancelled</option>
                  <option value="DL8.61.1.B">Tax treatment changed</option>
                  <option value="DL8.61.1.C">Agreed price altered</option>
                  <option value="DL8.61.1.D">Goods/services returned or refunded</option>
                  <option value="DL8.61.1.E">Tax charged in error</option>
                  <option value="VD">Volume discount</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1.5">
                  Short note (optional)
                </label>
                <input
                  value={cnReasonText}
                  onChange={(e) => setCnReasonText(e.target.value)}
                  placeholder="e.g. Partial refund"
                  className="w-full h-10 px-3 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                />
              </div>
            </div>
          )}
        </section>

        {/* 2. Seller & Buyer */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#0F172A]">
              2. Your company (Seller)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#334155] mb-1">
                  Legal name
                </label>
                <input
                  required
                  value={sellerName}
                  onChange={(e) => setSellerName(e.target.value)}
                  placeholder="Al Noor Trading LLC"
                  className="w-full h-9 px-3 text-sm bg-white border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">
                  TRN (15 digits)
                  <InfoTip helpKey="trn" />
                </label>
                <input
                  value={sellerTrn}
                  onChange={(e) => setSellerTrn(e.target.value)}
                  placeholder="100123456700003"
                  className="w-full h-9 px-3 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">
                  Emirate code
                  <InfoTip helpKey="emirate" />
                </label>
                <input
                  value={sellerEmirate}
                  onChange={(e) => setSellerEmirate(e.target.value)}
                  placeholder="DXB"
                  className="w-full h-9 px-3 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">
                  Trade licence #
                  <InfoTip helpKey="trade_licence_number" />
                </label>
                <input
                  value={sellerLicenceNo}
                  onChange={(e) => setSellerLicenceNo(e.target.value)}
                  placeholder="CN-100234"
                  className="w-full h-9 px-3 text-sm bg-white border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">
                  Licence type
                  <InfoTip helpKey="licence_type" />
                </label>
                <input
                  value={sellerLicenceType}
                  onChange={(e) => setSellerLicenceType(e.target.value)}
                  placeholder="Commercial"
                  className="w-full h-9 px-3 text-sm bg-white border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">
                  Issuing authority
                  <InfoTip helpKey="licence_issuing_authority" />
                </label>
                <input
                  value={sellerAuthority}
                  onChange={(e) => setSellerAuthority(e.target.value)}
                  placeholder="Dubai DED"
                  className="w-full h-9 px-3 text-sm bg-white border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">
                  E-invoice address
                  <InfoTip helpKey="electronic_address" />
                </label>
                <input
                  value={sellerEndpoint}
                  onChange={(e) => setSellerEndpoint(e.target.value)}
                  placeholder="02351001234567"
                  className="w-full h-9 px-3 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg"
                />
              </div>
            </div>
          </section>

          <section className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4">
            <h2 className="text-base font-semibold text-[#0F172A]">
              3. Your customer (Buyer)
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#334155] mb-1">
                  Legal name
                </label>
                <input
                  required
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  placeholder="Gulf Star Contracting LLC"
                  className="w-full h-9 px-3 text-sm bg-white border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">
                  Customer TRN
                  <InfoTip helpKey="trn" />
                </label>
                <input
                  value={buyerTrn}
                  onChange={(e) => setBuyerTrn(e.target.value)}
                  placeholder="100987654300003"
                  className="w-full h-9 px-3 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#334155] mb-1">
                  Emirate code
                  <InfoTip helpKey="emirate" />
                </label>
                <input
                  value={buyerEmirate}
                  onChange={(e) => setBuyerEmirate(e.target.value)}
                  placeholder="DXB"
                  className="w-full h-9 px-3 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-[#334155] mb-1">
                  Customer e-invoice address
                  <InfoTip helpKey="electronic_address" />
                </label>
                <input
                  value={buyerEndpoint}
                  onChange={(e) => setBuyerEndpoint(e.target.value)}
                  placeholder="02351009876543"
                  className="w-full h-9 px-3 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg"
                />
              </div>
            </div>
          </section>
        </div>

        {/* 4. Line items */}
        <section className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-[#0F172A]">
              4. Items / services
            </h2>
            <button
              type="button"
              onClick={() => setLines((prev) => [...prev, emptyLine()])}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-lg cursor-pointer transition-colors"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              Add line
            </button>
          </div>

          <div className="space-y-4">
            {lines.map((line, idx) => (
              <div
                key={idx}
                className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#475569]">
                    Line {idx + 1}
                  </span>
                  {lines.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-xs text-[#B91C1C] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Remove
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-medium text-[#475569] mb-1">
                      Description
                    </label>
                    <input
                      required
                      value={line.description}
                      onChange={(e) => updateLine(idx, { description: e.target.value })}
                      placeholder="Product or service"
                      className="w-full h-9 px-2.5 text-sm bg-white border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#475569] mb-1">
                      Qty
                    </label>
                    <input
                      required
                      value={line.quantity}
                      onChange={(e) => updateLine(idx, { quantity: e.target.value })}
                      className="w-full h-9 px-2.5 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#475569] mb-1">
                      Unit price
                    </label>
                    <input
                      required
                      value={line.unit_price}
                      onChange={(e) => updateLine(idx, { unit_price: e.target.value })}
                      className="w-full h-9 px-2.5 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#475569] mb-1">
                      Unit
                      <InfoTip helpKey="unit_of_measure" />
                    </label>
                    <input
                      value={line.unit_of_measure}
                      onChange={(e) => updateLine(idx, { unit_of_measure: e.target.value })}
                      placeholder="EA"
                      className="w-full h-9 px-2.5 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#475569] mb-1">
                      VAT type
                      <InfoTip helpKey="tax_category" />
                    </label>
                    <select
                      value={line.tax_category}
                      onChange={(e) => {
                        const cat = e.target.value;
                        updateLine(idx, {
                          tax_category: cat,
                          vat_rate_percent: cat === "S" || cat === "AE" ? "5" : "0",
                        });
                      }}
                      className="w-full h-9 px-2 text-xs bg-white border border-[#CBD5E1] rounded-lg"
                    >
                      <option value="S">S — Standard (5%)</option>
                      <option value="Z">Z — Zero-rated (0%)</option>
                      <option value="E">E — Exempt (0%)</option>
                      <option value="AE">AE — Reverse charge</option>
                      <option value="O">O — Out of scope</option>
                      <option value="N">N — Not subject</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-[#475569] mb-1">
                      VAT %
                      <InfoTip helpKey="vat_rate_percent" />
                    </label>
                    <input
                      value={line.vat_rate_percent}
                      onChange={(e) => updateLine(idx, { vat_rate_percent: e.target.value })}
                      className="w-full h-9 px-2.5 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg"
                    />
                  </div>
                  {line.tax_category === "AE" && (
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-medium text-[#475569] mb-1">
                        RCM type code
                        <InfoTip helpKey="rcm_type_code" />
                      </label>
                      <input
                        value={line.rcm_type_code}
                        onChange={(e) => updateLine(idx, { rcm_type_code: e.target.value })}
                        placeholder="e.g. MS, G, ED"
                        className="w-full h-9 px-2.5 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg"
                      />
                    </div>
                  )}
                  {isForeign && (
                    <>
                      <div>
                        <label className="block text-[11px] font-medium text-[#475569] mb-1">
                          Line VAT (AED)
                          <InfoTip helpKey="line_vat_aed" />
                        </label>
                        <input
                          value={line.line_vat_aed}
                          onChange={(e) => updateLine(idx, { line_vat_aed: e.target.value })}
                          className="w-full h-9 px-2.5 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-[#475569] mb-1">
                          Line total (AED)
                          <InfoTip helpKey="line_total_aed" />
                        </label>
                        <input
                          value={line.line_total_aed}
                          onChange={(e) => updateLine(idx, { line_total_aed: e.target.value })}
                          className="w-full h-9 px-2.5 text-sm font-mono bg-white border border-[#CBD5E1] rounded-lg"
                        />
                      </div>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 5. Totals printed on invoice */}
        <section className="bg-white border border-[#E2E8F0] rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                5. Totals printed on your invoice
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5 font-mono tabular-nums">
                Live estimate from lines: Subtotal {previewTotals.excl} · VAT {previewTotals.vat} · Total {previewTotals.incl} {currency}
              </p>
            </div>
            <button
              type="button"
              onClick={applyCalculatedTotals}
              className="h-8 px-3 text-xs font-medium text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-lg whitespace-nowrap self-start cursor-pointer transition-colors"
            >
              Use line estimate
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">
                Subtotal (excl. VAT)
              </label>
              <input
                required
                value={totalExclVat}
                onChange={(e) => setTotalExclVat(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">
                VAT amount
              </label>
              <input
                required
                value={totalVat}
                onChange={(e) => setTotalVat(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-[#CBD5E1] rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#334155] mb-1">
                Total incl. VAT
              </label>
              <input
                required
                value={totalInclVat}
                onChange={(e) => setTotalInclVat(e.target.value)}
                className="w-full h-10 px-3 text-sm font-mono tabular-nums bg-white border border-[#CBD5E1] rounded-lg"
              />
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
            <span className="text-xs text-[#64748B]">
              We check your entries honestly — nothing is silently modified.
            </span>
            <button
              type="submit"
              disabled={submitting}
              className="h-10 px-6 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
            >
              {submitting ? "Checking invoice..." : "Run pre-check"}
            </button>
          </div>
        </section>
      </form>
    </div>
  );
}
