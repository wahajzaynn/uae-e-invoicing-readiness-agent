import React, { useRef, useState } from "react";
import { ArrowRight, Download, FileSpreadsheet, Sparkles, Upload } from "lucide-react";
import { apiRequest, downloadAuthenticatedFile } from "../api";
import { BatchRecord, InvoiceDetail, ViewMode } from "../types";

interface UploadOutcome {
  batch: BatchRecord | null;
  invoices: InvoiceDetail[];
  already_loaded?: boolean;
  message?: string;
}

interface UploadViewProps {
  mode: ViewMode;
  onOpenInvoice: (id: number) => void;
  onNavigate: (view: string) => void;
}

export function UploadView({ mode, onOpenInvoice, onNavigate }: UploadViewProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showMapping, setShowMapping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<UploadOutcome | null>(null);

  const handleFile = async (file: File) => {
    setError(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiRequest<UploadOutcome>("/api/intake/upload", {
        method: "POST",
        body: fd,
      });
      setOutcome(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const handleLoadSample = async () => {
    setError(null);
    setUploading(true);
    try {
      const res = await apiRequest<UploadOutcome>("/api/intake/load-sample", {
        method: "POST",
      });
      setOutcome(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load sample data.");
    } finally {
      setUploading(false);
    }
  };

  const handleSampleDownload = async () => {
    setError(null);
    try {
      await downloadAuthenticatedFile("/api/intake/sample-csv", "uae_pint_ae_sample.csv");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not download sample file.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0F172A] tracking-tight">
            Upload Spreadsheet
          </h1>
          <p className="text-sm text-[#475569] mt-1">
            Drop a CSV or Excel (<code className="font-mono text-xs">.xlsx</code>) export from Zoho, Tally, or QuickBooks. Common column names are recognized automatically without changing your numbers.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleLoadSample}
            disabled={uploading}
            className="inline-flex items-center gap-1.5 h-10 px-4 text-sm font-medium text-[#1D4ED8] bg-[#EFF6FF] hover:bg-[#DBEAFE] disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Sparkles className="w-4 h-4" aria-hidden="true" />
            Try sample data
          </button>
          <button
            type="button"
            onClick={handleSampleDownload}
            className="inline-flex items-center gap-2 h-10 px-4 text-sm font-medium text-[#0F172A] bg-white border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            Sample CSV
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="px-4 py-3 bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-sm rounded-xl"
        >
          {error}
        </div>
      )}

      {/* Drop zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const f = e.dataTransfer.files?.[0];
          if (f) void handleFile(f);
        }}
        className={`bg-white border-2 border-dashed rounded-xl p-10 text-center transition-colors ${
          dragging ? "border-[#1D4ED8] bg-[#EFF6FF]" : "border-[#CBD5E1]"
        }`}
      >
        <div className="w-12 h-12 rounded-xl bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center mx-auto mb-3">
          <FileSpreadsheet className="w-6 h-6" aria-hidden="true" />
        </div>
        <p className="text-sm font-semibold text-[#0F172A] mb-1">
          {uploading ? "Checking invoices and recalculating VAT..." : "Drag & drop your CSV or Excel file here"}
        </p>
        <p className="text-xs text-[#64748B] mb-5">
          One row per item line. Repeated rows for the same invoice are checked for conflicts automatically. Max 10 MB.
        </p>
        <input
          ref={inputRef}
          type="file"
          accept=".csv,.xlsx,.txt"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void handleFile(f);
            e.target.value = "";
          }}
        />
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-2 h-10 px-5 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            Choose file
          </button>
          <button
            type="button"
            onClick={() => onNavigate("quick-check")}
            className="h-10 px-4 text-sm font-medium text-[#334155] hover:text-[#0F172A] cursor-pointer"
          >
            Prefer not to use Excel? Check 1 invoice →
          </button>
        </div>
      </div>

      {/* Results */}
      {outcome && outcome.already_loaded && (
        <div className="px-4 py-3 bg-[#EFF6FF] border border-[#BFDBFE] text-[#1E3A8A] text-sm rounded-xl flex items-center justify-between gap-3">
          <span>{outcome.message}</span>
          <button
            onClick={() => onNavigate("fixes")}
            className="text-xs font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer"
          >
            Open fix list →
          </button>
        </div>
      )}

      {outcome && outcome.batch && (
        <div className="space-y-6">
          <section className="bg-white border border-[#E2E8F0] rounded-xl p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#F1F5F9]">
              <div>
                <h2 className="text-base font-semibold text-[#0F172A]">
                  Checked: {outcome.batch.filename}
                </h2>
                <p className="text-xs text-[#64748B] mt-0.5 tabular-nums font-mono">
                  {outcome.batch.total_invoices} checked · {outcome.batch.passed_count} passed · {outcome.batch.failed_count} need fixes · {outcome.batch.conflict_count} conflicts
                </p>
              </div>
              <button
                onClick={() => onNavigate("fixes")}
                className="text-xs font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer"
              >
                Open plain-English fix list →
              </button>
            </div>

            {(outcome.batch.conflicts.length > 0 || outcome.batch.row_errors.length > 0) && (
              <div className="mt-4 space-y-2">
                <h3 className="text-sm font-semibold text-[#B91C1C]">
                  Conflicting or unreadable rows (not imported)
                </h3>
                {[...outcome.batch.conflicts, ...outcome.batch.row_errors].map((item, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 bg-[#FEF2F2] border border-[#FECACA] rounded-lg text-xs"
                  >
                    <div className="font-semibold text-[#B91C1C]">
                      Invoice {item.invoice_number} · rows {item.row_numbers.join(", ")}
                    </div>
                    <div className="text-[#475569] mt-0.5">{item.message}</div>
                    <div className="text-[#0F172A] mt-1">
                      <strong>Fix:</strong> {item.fix}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {outcome.invoices.length > 0 && (
              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#F1F5F9] text-xs font-medium text-[#64748B] text-left">
                      <th className="py-2 pr-3">Invoice #</th>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3 text-right">Stated VAT</th>
                      <th className="py-2 px-3 text-right">Recalc. VAT</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 pl-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {outcome.invoices.map((inv) => {
                      const errCount = inv.issues.filter((i) => i.severity === "error").length;
                      return (
                        <tr key={inv.id} className="hover:bg-[#F8FAFC]">
                          <td className="py-2.5 pr-3 font-mono font-medium text-[#0F172A]">
                            {inv.invoice_number}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-xs tabular-nums text-[#475569]">
                            {inv.issue_date}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {inv.computed.stated_vat}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                            {inv.computed.recalculated_vat}
                          </td>
                          <td className="py-2.5 px-3 text-xs font-semibold">
                            {errCount === 0 ? (
                              <span className="text-[#15803D]">Passed pre-check</span>
                            ) : (
                              <span className="text-[#B91C1C]">
                                Needs {errCount} {errCount === 1 ? "fix" : "fixes"}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pl-3 text-right">
                            <button
                              onClick={() => onOpenInvoice(inv.id)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap cursor-pointer"
                            >
                              Open
                              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Column alias report: auto-expanded in Accountant Mode, collapsible in Simple Mode */}
          <section className="bg-white border border-[#E2E8F0] rounded-xl p-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-[#0F172A]">
                  Column matching report
                </h2>
                <p className="text-xs text-[#64748B]">
                  {outcome.batch.column_matches.filter((c) => c.mappedTo).length} of{" "}
                  {outcome.batch.column_matches.length} spreadsheet columns matched.
                </p>
              </div>
              {mode === "simple" && (
                <button
                  type="button"
                  onClick={() => setShowMapping((v) => !v)}
                  className="text-xs font-semibold text-[#1D4ED8] hover:underline cursor-pointer"
                >
                  {showMapping ? "Hide details" : "Show details"}
                </button>
              )}
            </div>
            {(mode === "accountant" || showMapping) && (
              <div className="mt-4 pt-3 border-t border-[#F1F5F9] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1.5 text-xs">
                {outcome.batch.column_matches.map((cm, idx) => (
                  <div
                    key={`${cm.sourceHeader}-${idx}`}
                    className="flex items-center justify-between gap-2 py-1 border-b border-[#F8FAFC]"
                  >
                    <span className="font-mono text-[#0F172A] truncate">{cm.sourceHeader}</span>
                    <span className="font-mono shrink-0 text-[#64748B]">
                      {cm.mappedTo ? `→ ${cm.mappedTo}` : "ignored"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
