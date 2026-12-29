import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Circle,
  ExternalLink,
  Sparkles,
  Upload,
} from "lucide-react";
import { apiRequest } from "../api";
import { friendlyRuleTitle } from "../glossary";
import { DashboardPayload, ViewMode } from "../types";

interface DashboardViewProps {
  mode: ViewMode;
  onNavigate: (view: string) => void;
  onSampleLoaded?: () => void;
}

export function DashboardView({ mode, onNavigate, onSampleLoaded }: DashboardViewProps) {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingSample, setLoadingSample] = useState(false);
  const [sampleMsg, setSampleMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchDashboard = async () => {
    setError(null);
    try {
      const res = await apiRequest<DashboardPayload>("/api/dashboard");
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchDashboard();
  }, []);

  const handleLoadSample = async () => {
    setLoadingSample(true);
    setSampleMsg(null);
    setError(null);
    try {
      const res = await apiRequest<{ already_loaded: boolean; message: string }>(
        "/api/intake/load-sample",
        { method: "POST" }
      );
      setSampleMsg(res.message);
      await fetchDashboard();
      onSampleLoaded?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load sample invoices.");
    } finally {
      setLoadingSample(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-36 bg-white border border-[#E2E8F0] rounded-xl animate-pulse" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 bg-white border border-[#E2E8F0] rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] rounded-xl p-4 text-sm">
        {error}
      </div>
    );
  }

  if (!data) return null;

  const { stats, onboarding, top_errors, recent_batches, timeline } = data;
  const completedSteps = [
    onboarding.company_profile_done,
    onboarding.first_check_done,
    onboarding.review_or_export_done,
  ].filter(Boolean).length;

  return (
    <div className="space-y-7">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">
            {mode === "simple" ? "Your Invoice Health" : "Pre-Check Dashboard"}
          </h1>
          <p className="text-sm text-[#475569] mt-1">
            {mode === "simple"
              ? "Check your invoices before the UAE e-invoicing deadline. Nothing is submitted automatically."
              : "Monitor structural pre-checks, VAT recalculation errors, and draft XML readiness (Schematron/XSD verification still pending)."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleLoadSample}
            disabled={loadingSample}
            className="inline-flex items-center gap-1.5 h-10 px-4 text-sm font-medium text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            {loadingSample ? "Loading..." : "Try sample data"}
          </button>
          <button
            type="button"
            onClick={() => onNavigate("upload")}
            className="inline-flex items-center gap-2 h-10 px-4 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            Upload file
          </button>
        </div>
      </div>

      {sampleMsg && (
        <div className="px-4 py-3 bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E3A8A] text-sm rounded-xl flex flex-wrap items-center justify-between gap-3">
          <span>{sampleMsg}</span>
          <button
            type="button"
            onClick={() => onNavigate("fixes")}
            className="text-xs font-semibold text-[#1D4ED8] hover:underline inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            View plain-English fixes
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {error && (
        <div className="px-4 py-3 bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-sm rounded-xl">
          {error}
        </div>
      )}

      {/* Guided 3-step getting started checklist */}
      {completedSteps < 3 && (
        <section className="bg-white border border-[#E2E8F0] rounded-xl p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
            <div>
              <h2 className="text-base font-semibold text-[#0F172A]">
                Get started in 3 easy steps
              </h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                {completedSteps} of 3 completed — pick whichever option is easiest for you.
              </p>
            </div>
            <div className="text-xs font-mono font-medium text-[#1D4ED8] tabular-nums">
              {completedSteps}/3 done
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* Step 1 */}
            <div className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                  {onboarding.company_profile_done ? (
                    <CheckCircle2 className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
                  ) : (
                    <Circle className="w-4 h-4 text-[#94A3B8]" aria-hidden="true" />
                  )}
                  1. Add your company details
                </div>
                <p className="text-xs text-[#475569] mt-1.5 leading-relaxed">
                  Save your 15-digit TRN and emirate code once so Quick Check pre-fills them for you.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("profile")}
                className="text-xs font-semibold text-[#1D4ED8] hover:underline self-start cursor-pointer"
              >
                {onboarding.company_profile_done ? "Edit profile" : "Set up profile →"}
              </button>
            </div>

            {/* Step 2 */}
            <div className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                  {onboarding.first_check_done ? (
                    <CheckCircle2 className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
                  ) : (
                    <Circle className="w-4 h-4 text-[#94A3B8]" aria-hidden="true" />
                  )}
                  2. Check your first invoice
                </div>
                <p className="text-xs text-[#475569] mt-1.5 leading-relaxed">
                  Try our sample batch, check a single invoice without Excel, or upload your accounting export.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => onNavigate("quick-check")}
                  className="text-[#1D4ED8] hover:underline cursor-pointer"
                >
                  Quick Check →
                </button>
                <button
                  type="button"
                  onClick={handleLoadSample}
                  disabled={loadingSample}
                  className="text-[#475569] hover:text-[#0F172A] cursor-pointer"
                >
                  Try sample
                </button>
              </div>
            </div>

            {/* Step 3 */}
            <div className="p-4 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex flex-col justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-[#0F172A]">
                  {onboarding.review_or_export_done ? (
                    <CheckCircle2 className="w-4 h-4 text-[#15803D]" aria-hidden="true" />
                  ) : (
                    <Circle className="w-4 h-4 text-[#94A3B8]" aria-hidden="true" />
                  )}
                  3. Review or share Excel list
                </div>
                <p className="text-xs text-[#475569] mt-1.5 leading-relaxed">
                  Approve clean invoices or export the plain-English fix list to Excel for your bookkeeper.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate("fixes")}
                className="text-xs font-semibold text-[#1D4ED8] hover:underline self-start cursor-pointer"
              >
                Open fix list →
              </button>
            </div>
          </div>
        </section>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <div className="text-xs font-medium text-[#64748B]">Invoices checked</div>
          <div className="text-3xl font-semibold text-[#0F172A] tabular-nums font-mono mt-2">
            {stats.total_invoices}
          </div>
          <div className="text-xs text-[#64748B] mt-1">
            {stats.total_batches} uploaded {stats.total_batches === 1 ? "batch" : "batches"}
          </div>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <div className="text-xs font-medium text-[#64748B]">Needs your attention</div>
          <div className="text-3xl font-semibold text-[#B91C1C] tabular-nums font-mono mt-2">
            {stats.needs_fix}
          </div>
          <div className="text-xs text-[#64748B] mt-1">
            Plain-English fixes ready
          </div>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <div className="text-xs font-medium text-[#64748B]">Passed pre-check</div>
          <div className="text-3xl font-semibold text-[#1D4ED8] tabular-nums font-mono mt-2">
            {stats.pending_review + stats.approved}
          </div>
          <div className="text-xs text-[#64748B] mt-1">
            {stats.pending_review} waiting · {stats.approved} approved
          </div>
        </div>
        <div className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <div className="text-xs font-medium text-[#64748B]">VAT checked (AED)</div>
          <div className="text-3xl font-semibold text-[#0F172A] tabular-nums font-mono mt-2">
            {stats.total_vat_aed}
          </div>
          <div className="text-xs text-[#64748B] mt-1">
            Across AED documents
          </div>
        </div>
      </div>

      {/* Main grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#F1F5F9] flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-[#0F172A]">Recent uploads</h2>
            <button
              onClick={() => onNavigate("invoices")}
              className="text-xs font-semibold text-[#1D4ED8] hover:underline inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              See all invoices
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          {recent_batches.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm text-[#475569] mb-4">
                No spreadsheets uploaded yet. Want to see how it looks first?
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  onClick={handleLoadSample}
                  disabled={loadingSample}
                  className="h-9 px-4 text-sm font-semibold text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] rounded-lg transition-colors cursor-pointer"
                >
                  Try sample data
                </button>
                <button
                  onClick={() => onNavigate("quick-check")}
                  className="h-9 px-4 text-sm font-medium text-[#0F172A] bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-lg transition-colors cursor-pointer"
                >
                  Quick Check 1 invoice
                </button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#F1F5F9] text-xs font-medium text-[#64748B] text-left">
                    <th className="py-2.5 px-6">File</th>
                    <th className="py-2.5 px-3 text-right">Checked</th>
                    <th className="py-2.5 px-3 text-right">Passed</th>
                    <th className="py-2.5 px-3 text-right">Needs fix</th>
                    <th className="py-2.5 px-6 text-right">Conflicts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {recent_batches.map((b) => (
                    <tr key={b.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 px-6">
                        <div className="font-medium text-[#0F172A] truncate max-w-[260px]">
                          {b.filename}
                        </div>
                        <div className="text-xs text-[#64748B]">
                          {b.uploaded_by} · {new Date(b.created_at).toLocaleDateString()}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#0F172A]">
                        {b.total_invoices}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#15803D]">
                        {b.passed_count}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#B91C1C]">
                        {b.failed_count}
                      </td>
                      <td className="py-3 px-6 text-right font-mono tabular-nums text-[#B45309]">
                        {b.conflict_count + b.row_error_count}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-[#F1F5F9] flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-[#0F172A]">Most common issues</h2>
            <button
              onClick={() => onNavigate("fixes")}
              className="text-xs font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer"
            >
              Fix list
            </button>
          </div>
          {top_errors.length === 0 ? (
            <div className="p-6 text-sm text-[#64748B]">
              No blocking issues found yet.
            </div>
          ) : (
            <ul className="divide-y divide-[#F1F5F9]">
              {top_errors.map((e) => (
                <li key={e.rule_id} className="px-6 py-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-semibold text-[#B91C1C]">
                      {mode === "accountant" ? e.rule_id : friendlyRuleTitle(e.rule_id)}
                    </span>
                    <span className="font-mono text-xs tabular-nums text-[#64748B]">
                      {e.count} {e.count === 1 ? "doc" : "docs"}
                    </span>
                  </div>
                  <p className="text-xs text-[#475569] mt-1 leading-relaxed">
                    {mode === "accountant" ? e.message : e.fix}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* UAE Timeline card */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <h2 className="text-base font-semibold text-[#0F172A]">
            UAE e-invoicing key dates (mof.gov.ae)
          </h2>
          <a
            href={timeline.source}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-semibold text-[#1D4ED8] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
          >
            Official MoF page
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {timeline.phases.map((p) => (
            <div key={p.group} className="p-4 bg-[#F8FAFC] border border-[#E2E8F0] rounded-lg">
              <div className="text-sm font-medium text-[#0F172A]">{p.group}</div>
              <div className="text-xs text-[#475569] mt-2">
                Choose ASP by:{" "}
                <strong className="text-[#0F172A] font-mono tabular-nums">{p.aspDeadline}</strong>
              </div>
              <div className="text-xs text-[#475569] mt-1">
                Go-live:{" "}
                <strong className="text-[#0F172A] font-mono tabular-nums">{p.goLive}</strong>
              </div>
            </div>
          ))}
        </div>
        <p className="text-xs text-[#64748B] mt-4 leading-relaxed">{timeline.note}</p>
      </section>
    </div>
  );
}
