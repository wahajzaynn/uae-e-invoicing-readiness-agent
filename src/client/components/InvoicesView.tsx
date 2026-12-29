import React, { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, Download } from "lucide-react";
import { apiRequest, downloadAuthenticatedFile } from "../api";
import { friendlyFieldLabel, friendlyRuleTitle } from "../glossary";
import { InvoiceDetail, InvoiceSummary, UserRole, ViewMode } from "../types";

interface InvoicesViewProps {
  mode: ViewMode;
  selectedId: number | null;
  onSelectId: (id: number | null) => void;
  userRole: UserRole;
}

const STATUS_LABEL: Record<string, { label: string; color: string }> = {
  needs_fix: { label: "Needs fix", color: "text-[#B91C1C]" },
  pending_review: { label: "Pending review", color: "text-[#1D4ED8]" },
  approved: { label: "Passed pre-check", color: "text-[#15803D]" },
  rejected: { label: "Rejected", color: "text-[#64748B]" },
};

const DOC_TYPE_FRIENDLY: Record<string, string> = {
  "380": "Tax Invoice",
  "480": "Commercial Invoice",
  "381": "Credit Note",
  "81": "Commercial Credit Note",
};

export function InvoicesView({ mode, selectedId, onSelectId, userRole }: InvoicesViewProps) {
  const [list, setList] = useState<InvoiceSummary[]>([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState<InvoiceDetail | null>(null);
  const [reviewNote, setReviewNote] = useState("");
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canReview = userRole === "admin" || userRole === "reviewer";
  const isAccountant = mode === "accountant";

  const loadList = async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (statusFilter) params.set("status", statusFilter);
    if (search.trim()) params.set("q", search.trim());
    try {
      const res = await apiRequest<{ invoices: InvoiceSummary[] }>(
        `/api/invoices${params.toString() ? `?${params.toString()}` : ""}`
      );
      setList(res.invoices);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load invoices.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadList();
  }, [statusFilter, search]);

  useEffect(() => {
    if (selectedId === null) {
      setDetail(null);
      return;
    }
    let active = true;
    setError(null);
    apiRequest<InvoiceDetail>(`/api/invoices/${selectedId}`)
      .then((res) => {
        if (active) setDetail(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load invoice.");
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  const handleDecision = async (decision: "approve" | "reject") => {
    if (!detail) return;
    setActionBusy(true);
    setError(null);
    try {
      const updated = await apiRequest<InvoiceDetail>(
        `/api/invoices/${detail.id}/${decision}`,
        {
          method: "POST",
          body: JSON.stringify({ note: reviewNote }),
        }
      );
      setDetail(updated);
      setReviewNote("");
      await loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Failed to ${decision} invoice.`);
    } finally {
      setActionBusy(false);
    }
  };

  const handleXmlDownload = async () => {
    if (!detail) return;
    setError(null);
    try {
      await downloadAuthenticatedFile(
        `/api/invoices/${detail.id}/xml`,
        `draft_${detail.invoice_number}.xml`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Draft XML download failed.");
    }
  };

  if (selectedId !== null && detail) {
    const statusInfo = STATUS_LABEL[detail.status] ?? {
      label: detail.status,
      color: "text-[#475569]",
    };
    const friendlyDocType =
      DOC_TYPE_FRIENDLY[detail.document_type_code] ?? `Type ${detail.document_type_code}`;

    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <button
              onClick={() => onSelectId(null)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[#1D4ED8] hover:underline mb-2 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Back to invoice list
            </button>
            <h1 className="text-2xl font-semibold text-[#0F172A] font-mono tracking-tight">
              {detail.invoice_number}
            </h1>
            <p className="text-xs text-[#64748B] mt-1">
              {isAccountant ? `Type ${detail.document_type_code}` : friendlyDocType} · Issued{" "}
              <span className="font-mono tabular-nums">{detail.issue_date}</span> ·{" "}
              <span className="font-mono">{detail.currency}</span> ·{" "}
              <span className={`font-medium ${statusInfo.color}`}>{statusInfo.label}</span>
            </p>
          </div>

          {isAccountant && canReview && detail.xml && (
            <button
              onClick={handleXmlDownload}
              className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              Download draft XML
            </button>
          )}
        </div>

        {error && (
          <div className="px-4 py-3 bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-sm rounded-xl">
            {error}
          </div>
        )}

        <div className="px-4 py-3 bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] text-xs rounded-xl leading-relaxed">
          <strong>Pre-check status:</strong>{" "}
          {isAccountant ? (
            <>
              Draft XML uses PINT AE identifiers (<code className="font-mono">urn:peppol:pint:billing-1@ae-1</code>) but has <strong>not</strong> yet been validated against official OpenPeppol PINT AE Schematron or XSD schemas. Do not label compliant or submit directly to the FTA.
            </>
          ) : (
            <>
              Passing these checks means your invoice data looks ready for review. It is <strong>not</strong> an official FTA or ASP compliance certificate—your accredited provider will perform final validation before sending.
            </>
          )}
        </div>

        {/* Parties & totals recalculation */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-2 text-xs">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              {isAccountant ? "Seller" : "Your company (seller)"}
            </h2>
            <div className="font-medium text-[#0F172A]">{detail.invoice.seller.name || "(empty)"}</div>
            <div className="text-[#475569] font-mono tabular-nums">
              TRN: {detail.invoice.seller.trn || "(missing)"}
            </div>
            <div className="text-[#475569]">
              Emirate: <span className="font-mono">{detail.invoice.seller.emirate || "(missing)"}</span> ({detail.invoice.seller.country_code})
            </div>
            <div className="text-[#475569]">
              Licence: {detail.invoice.seller.trade_licence_number || "(missing)"} ·{" "}
              {detail.invoice.seller.licence_type || "-"} ·{" "}
              {detail.invoice.seller.licence_issuing_authority || "-"}
            </div>
            <div className="text-[#475569]">
              {isAccountant ? "Endpoint: " : "E-invoice address: "}
              <span className="font-mono">{detail.invoice.seller.electronic_address || "(missing)"}</span>
            </div>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-2 text-xs">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              {isAccountant ? "Buyer" : "Customer (buyer)"}
            </h2>
            <div className="font-medium text-[#0F172A]">{detail.invoice.buyer.name || "(empty)"}</div>
            <div className="text-[#475569] font-mono tabular-nums">
              TRN: {detail.invoice.buyer.trn || "(missing)"}
            </div>
            <div className="text-[#475569]">
              Emirate: <span className="font-mono">{detail.invoice.buyer.emirate || "(not set)"}</span> ({detail.invoice.buyer.country_code})
            </div>
            <div className="text-[#475569]">
              {isAccountant ? "Endpoint: " : "E-invoice address: "}
              <span className="font-mono">{detail.invoice.buyer.electronic_address || "(missing)"}</span>
            </div>
            {detail.invoice.preceding_invoice_ref && (
              <div className="text-[#0F172A] pt-1">
                {isAccountant ? "Preceding ref: " : "Original invoice: "}
                <span className="font-mono">{detail.invoice.preceding_invoice_ref}</span>
              </div>
            )}
            {detail.invoice.credit_note_reason_code && (
              <div className="text-[#0F172A]">
                {isAccountant ? "CN reason: " : "Reason code: "}
                <span className="font-mono">{detail.invoice.credit_note_reason_code}</span>
              </div>
            )}
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-2 text-xs">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              {isAccountant ? "VAT recalculation check" : "Totals & VAT check"}
            </h2>
            <div className="grid grid-cols-3 gap-2 pt-1 font-mono tabular-nums">
              <span className="text-[#64748B] font-sans">Amount</span>
              <span className="text-right text-[#64748B] font-sans">On bill</span>
              <span className="text-right text-[#64748B] font-sans">Checked</span>

              <span className="text-[#0F172A] font-sans">Excl. VAT</span>
              <span className="text-right text-[#475569]">{detail.computed.stated_excl_vat}</span>
              <span className="text-right text-[#0F172A]">{detail.computed.lines_excl_vat}</span>

              <span className="text-[#0F172A] font-sans">VAT</span>
              <span className="text-right text-[#475569]">{detail.computed.stated_vat}</span>
              <span className="text-right text-[#0F172A]">{detail.computed.recalculated_vat}</span>

              <span className="font-semibold text-[#0F172A] font-sans">Incl. VAT</span>
              <span className="text-right font-semibold text-[#475569]">
                {detail.computed.stated_incl_vat}
              </span>
              <span className="text-right font-semibold text-[#0F172A]">
                {detail.computed.recalculated_incl_vat}
              </span>
            </div>
            <div className="pt-2.5 border-t border-[#F1F5F9] font-medium">
              {detail.computed.matches ? (
                <span className="text-[#15803D]">Totals add up (within 0.01 rounding)</span>
              ) : (
                <span className="text-[#B91C1C]">Totals do not match — see issues below</span>
              )}
            </div>
          </div>
        </div>

        {/* Lines */}
        <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E2E8F0]">
            <h2 className="text-sm font-semibold text-[#0F172A]">
              {isAccountant ? "Document lines" : "Invoice items"}
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B] text-left">
                  <th className="py-2.5 px-5">Description</th>
                  <th className="py-2.5 px-3 text-right">Qty</th>
                  <th className="py-2.5 px-3">{isAccountant ? "UOM" : "Unit"}</th>
                  <th className="py-2.5 px-3 text-right">Unit price</th>
                  <th className="py-2.5 px-3">{isAccountant ? "Tax cat." : "VAT type"}</th>
                  <th className="py-2.5 px-3 text-right">VAT %</th>
                  {isAccountant && <th className="py-2.5 px-5">RCM code</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {detail.invoice.lines.map((line, i) => (
                  <tr key={i}>
                    <td className="py-2.5 px-5 text-[#0F172A]">{line.description || "(empty)"}</td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#475569]">
                      {line.quantity}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[#475569]">
                      {line.unit_of_measure || "-"}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#475569]">
                      {line.unit_price}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-medium text-[#0F172A]">
                      {line.tax_category || "-"}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#475569]">
                      {line.vat_rate_percent ?? "-"}
                    </td>
                    {isAccountant && (
                      <td className="py-2.5 px-5 font-mono text-[#64748B]">
                        {line.rcm_type_code || "-"}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Issues */}
        <section className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <h2 className="text-sm font-semibold text-[#0F172A] mb-3">
            Pre-check findings ({detail.issues.length})
          </h2>
          {detail.issues.length === 0 ? (
            <p className="text-xs text-[#15803D] font-medium">
              No errors or warnings found in our pre-check.
            </p>
          ) : (
            <div className="space-y-2.5">
              {detail.issues.map((iss, idx) => (
                <div
                  key={`${iss.rule_id}-${idx}`}
                  className={`p-3.5 rounded-lg border text-xs ${
                    iss.severity === "error"
                      ? "bg-[#FEF2F2] border-[#FECACA]"
                      : "bg-[#FFFBEB] border-[#FDE68A]"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span
                      className={`font-semibold ${
                        iss.severity === "error" ? "text-[#B91C1C]" : "text-[#B45309]"
                      } ${isAccountant ? "font-mono" : ""}`}
                    >
                      {isAccountant
                        ? `${iss.rule_id} · ${iss.severity.toUpperCase()}`
                        : `${friendlyRuleTitle(iss.rule_id)} · ${
                            iss.severity === "error" ? "Must fix" : "Good to check"
                          }`}
                    </span>
                    <span className={`text-[#475569] ${isAccountant ? "font-mono" : ""}`}>
                      {isAccountant
                        ? `${iss.field} = ${iss.value}`
                        : friendlyFieldLabel(iss.field)}
                    </span>
                  </div>
                  <p className="text-[#0F172A] mt-1.5 leading-relaxed">{iss.message}</p>
                  <p className="text-[#475569] mt-1 leading-relaxed">
                    <strong className="text-[#0F172A]">How to fix:</strong> {iss.fix}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Review decision panel */}
        {canReview && detail.status === "pending_review" && (
          <section className="bg-white border border-[#E2E8F0] rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-[#0F172A]">Reviewer decision</h2>
            <p className="text-xs text-[#64748B]">
              Approving records your internal sign-off on the pre-check draft. It does not transmit anything to the FTA or an ASP.
            </p>
            <textarea
              value={reviewNote}
              onChange={(e) => setReviewNote(e.target.value)}
              rows={2}
              placeholder="Optional review note (recorded in audit trail)"
              className="w-full px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
            />
            <div className="flex items-center gap-3">
              <button
                disabled={actionBusy}
                onClick={() => handleDecision("approve")}
                className="h-9 px-4 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                Approve pre-check
              </button>
              <button
                disabled={actionBusy}
                onClick={() => handleDecision("reject")}
                className="h-9 px-4 text-sm font-medium text-[#B91C1C] bg-white border border-[#FECACA] hover:bg-[#FEF2F2] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                Reject
              </button>
            </div>
          </section>
        )}

        {detail.reviewed_by && (
          <div className="text-xs text-[#64748B]">
            Reviewed by <strong className="text-[#0F172A]">{detail.reviewed_by}</strong>
            {detail.review_note ? ` — "${detail.review_note}"` : ""}
          </div>
        )}

        {/* XML Preview — Accountant Mode only; calm callout in Simple Mode */}
        {detail.xml && (
          isAccountant ? (
            <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#E2E8F0] flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#0F172A]">
                  Draft UBL 2.1 XML (not Schematron verified)
                </h2>
                <span className="text-xs font-mono text-[#64748B]">
                  {detail.document_type_code === "381" || detail.document_type_code === "81"
                    ? "CreditNote"
                    : "Invoice"}
                </span>
              </div>
              <pre className="p-5 bg-[#0F172A] text-[#E2E8F0] text-xs font-mono overflow-x-auto max-h-[420px] leading-relaxed">
                {detail.xml}
              </pre>
            </section>
          ) : (
            <section className="bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl px-5 py-4 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#1D4ED8] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="text-xs text-[#1E3A8A] leading-relaxed">
                <strong className="font-semibold">Draft XML is ready internally.</strong>{" "}
                This invoice passed our pre-checks. Switch to <strong>Accountant Mode</strong> above to inspect or download the draft XML file.
              </div>
            </section>
          )
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-[#0F172A] tracking-tight">
          Invoices & Review Queue
        </h1>
        <p className="text-sm text-[#475569] mt-1">
          {isAccountant
            ? "Inspect recalculated VAT totals, rule findings, draft UBL XML, and internal review status."
            : "Review every checked invoice, confirm totals, and approve drafts for your accountant."}
        </p>
      </div>

      {error && (
        <div className="px-4 py-3 bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-sm rounded-xl">
          {error}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#F1F5F9] border border-[#E2E8F0] rounded-lg self-start">
          {[
            { id: "", label: "All" },
            { id: "needs_fix", label: "Needs fix" },
            { id: "pending_review", label: "Pending review" },
            { id: "approved", label: "Passed" },
            { id: "rejected", label: "Rejected" },
          ].map((tab) => (
            <button
              key={tab.id || "all"}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                statusFilter === tab.id
                  ? "bg-white text-[#0F172A] border border-[#E2E8F0]"
                  : "text-[#475569] hover:text-[#0F172A] border border-transparent"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search invoice # or customer..."
          className="h-9 w-full sm:w-72 px-3 text-sm bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
        />
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-[#64748B]">Loading invoices...</div>
        ) : list.length === 0 ? (
          <div className="p-8 text-sm text-[#64748B]">
            No invoices match this view. Try loading sample data or checking your first invoice.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-medium text-[#64748B] text-left">
                  <th className="py-3 px-4">Invoice #</th>
                  <th className="py-3 px-3">Type</th>
                  <th className="py-3 px-3">{isAccountant ? "Buyer" : "Customer"}</th>
                  <th className="py-3 px-3">Date</th>
                  <th className="py-3 px-3 text-right">VAT</th>
                  <th className="py-3 px-3 text-right">Total incl.</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-4 text-right">Issues</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {list.map((inv) => {
                  const st = STATUS_LABEL[inv.status] ?? {
                    label: inv.status,
                    color: "text-[#475569]",
                  };
                  return (
                    <tr
                      key={inv.id}
                      onClick={() => onSelectId(inv.id)}
                      className="hover:bg-[#F8FAFC] cursor-pointer"
                    >
                      <td className="py-3 px-4 font-mono text-xs font-semibold text-[#1D4ED8]">
                        {inv.invoice_number}
                      </td>
                      <td className="py-3 px-3 text-xs text-[#475569] whitespace-nowrap">
                        {isAccountant ? (
                          <span className="font-mono">{inv.document_type_code}</span>
                        ) : (
                          DOC_TYPE_FRIENDLY[inv.document_type_code] ?? inv.document_type_code
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs text-[#0F172A] max-w-[200px] truncate">
                        {inv.buyer_name || "(empty)"}
                      </td>
                      <td className="py-3 px-3 font-mono text-xs tabular-nums text-[#64748B]">
                        {inv.issue_date}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs tabular-nums text-[#475569]">
                        {inv.total_vat} {inv.currency}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-xs tabular-nums font-medium text-[#0F172A]">
                        {inv.total_incl_vat} {inv.currency}
                      </td>
                      <td className={`py-3 px-3 text-xs font-medium whitespace-nowrap ${st.color}`}>
                        {st.label}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#64748B] whitespace-nowrap">
                        {inv.error_count === 0 && inv.warning_count === 0
                          ? "None"
                          : `${inv.error_count} fix · ${inv.warning_count} check`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
