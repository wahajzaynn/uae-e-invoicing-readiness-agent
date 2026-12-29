import React, { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { apiRequest, downloadAuthenticatedFile } from "../api";
import { friendlyFieldLabel, friendlyRuleTitle } from "../glossary";
import { FixListItem, ViewMode } from "../types";

interface FixListViewProps {
  mode: ViewMode;
  onOpenInvoice: (id: number) => void;
}

export function FixListView({ mode, onOpenInvoice }: FixListViewProps) {
  const [fixes, setFixes] = useState<FixListItem[]>([]);
  const [severity, setSeverity] = useState<"all" | "error" | "warning">("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const isAccountant = mode === "accountant";

  useEffect(() => {
    let active = true;
    setLoading(true);
    const qs = severity === "all" ? "" : `?severity=${severity}`;
    apiRequest<{ fixes: FixListItem[] }>(`/api/fixes${qs}`)
      .then((res) => {
        if (active) setFixes(res.fixes);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load fix list.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [severity]);

  const filtered = fixes.filter((f) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      f.invoice_number.toLowerCase().includes(q) ||
      f.rule_id.toLowerCase().includes(q) ||
      friendlyRuleTitle(f.rule_id).toLowerCase().includes(q) ||
      f.field.toLowerCase().includes(q) ||
      friendlyFieldLabel(f.field).toLowerCase().includes(q) ||
      f.issue.toLowerCase().includes(q) ||
      f.how_to_fix.toLowerCase().includes(q)
    );
  });

  const handleExport = async () => {
    setExporting(true);
    setError(null);
    try {
      await downloadAuthenticatedFile("/api/fixes/export", "emirates_invoice_fix_list.xlsx");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Excel export failed.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#0F172A] tracking-tight">
            Fix List
          </h1>
          <p className="text-sm text-[#475569] mt-1">
            {isAccountant
              ? "Plain-language correction steps with PINT AE rule codes and raw field paths. No values are silently auto-corrected."
              : "Clear step-by-step fixes for every invoice that needs attention. We never change your data behind your back."}
          </p>
        </div>
        <button
          onClick={handleExport}
          disabled={exporting}
          className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          {exporting ? "Exporting..." : "Export Excel (.xlsx)"}
        </button>
      </div>

      {error && (
        <div className="px-4 py-3 bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-sm rounded-xl">
          {error}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-[#F1F5F9] border border-[#E2E8F0] rounded-lg self-start">
          {(["all", "error", "warning"] as const).map((tab) => {
            const label = isAccountant
              ? tab === "all"
                ? "All items"
                : tab === "error"
                ? "Errors only"
                : "Warnings only"
              : tab === "all"
              ? "All"
              : tab === "error"
              ? "Must fix"
              : "Good to check";
            return (
              <button
                key={tab}
                onClick={() => setSeverity(tab)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  severity === tab
                    ? "bg-white text-[#0F172A] border border-[#E2E8F0]"
                    : "text-[#475569] hover:text-[#0F172A] border border-transparent"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={
            isAccountant
              ? "Search invoice #, rule ID, or field..."
              : "Search invoice # or issue..."
          }
          className="h-9 w-full sm:w-72 px-3 text-sm bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] placeholder:text-[#64748B] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
        />
      </div>

      <div className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 text-sm text-[#64748B]">Loading fix list...</div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-sm text-[#64748B]">
            No matching issues found. Upload invoices, run a quick check, or adjust filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            {isAccountant ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B] text-left">
                    <th className="py-3 px-4">Invoice</th>
                    <th className="py-3 px-3">Rule</th>
                    <th className="py-3 px-3">Field / Value</th>
                    <th className="py-3 px-3">Issue</th>
                    <th className="py-3 px-4">Plain-language fix</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filtered.map((item, idx) => (
                    <tr
                      key={`${item.invoice_id}-${item.rule_id}-${idx}`}
                      className="hover:bg-[#F8FAFC] align-top"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <button
                          onClick={() => onOpenInvoice(item.invoice_id)}
                          className="font-mono text-xs font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
                        >
                          {item.invoice_number}
                        </button>
                        <div className="text-[11px] text-[#64748B] font-mono tabular-nums mt-0.5">
                          Type {item.document_type}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <div
                          className={`font-mono text-xs font-semibold ${
                            item.severity === "error" ? "text-[#B91C1C]" : "text-[#B45309]"
                          }`}
                        >
                          {item.rule_id}
                        </div>
                        <div className="text-[11px] text-[#64748B] capitalize mt-0.5">
                          {item.severity}
                        </div>
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="font-mono text-xs text-[#0F172A]">{item.field}</div>
                        <div className="text-[11px] text-[#64748B] font-mono break-all mt-0.5">
                          {item.current_value}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-[#475569] min-w-[200px] leading-relaxed">
                        {item.issue}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#0F172A] min-w-[220px] leading-relaxed">
                        {item.how_to_fix}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B] text-left">
                    <th className="py-3 px-4">Invoice</th>
                    <th className="py-3 px-3">What needs attention</th>
                    <th className="py-3 px-4">How to fix</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {filtered.map((item, idx) => (
                    <tr
                      key={`${item.invoice_id}-${item.rule_id}-${idx}`}
                      className="hover:bg-[#F8FAFC] align-top"
                    >
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <button
                          onClick={() => onOpenInvoice(item.invoice_id)}
                          className="font-mono text-xs font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
                        >
                          {item.invoice_number}
                        </button>
                        <div
                          className={`text-[11px] font-medium mt-0.5 ${
                            item.severity === "error" ? "text-[#B91C1C]" : "text-[#B45309]"
                          }`}
                        >
                          {item.severity === "error" ? "Must fix" : "Good to check"}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 min-w-[240px]">
                        <div className="text-sm font-medium text-[#0F172A]">
                          {friendlyRuleTitle(item.rule_id)}
                        </div>
                        <div className="text-xs text-[#64748B] mt-0.5">
                          {friendlyFieldLabel(item.field)}
                        </div>
                        <p className="text-xs text-[#475569] mt-1 leading-relaxed">
                          {item.issue}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#0F172A] min-w-[240px] leading-relaxed">
                        {item.how_to_fix}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
