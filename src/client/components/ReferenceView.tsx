import React, { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { apiRequest } from "../api";
import { ReferencePayload } from "../types";

export function ReferenceView() {
  const [data, setData] = useState<ReferencePayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiRequest<ReferencePayload>("/api/reference/fields")
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load reference data.");
      });
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <div className="px-4 py-3 bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-sm rounded-xl">
        {error}
      </div>
    );
  }

  if (!data) {
    return <div className="text-sm text-[#64748B]">Loading PINT AE field reference...</div>;
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-[#0F172A] tracking-tight">
          PINT AE Field & Code Reference
        </h1>
        <p className="text-sm text-[#475569] mt-1">
          Technical mapping table from uploaded columns to pre-check rules, draft UBL 2.1 XML elements, and automated tests. Cross-check against the official OpenPeppol PINT AE BIS documentation and MoF mandatory fields before production use.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-5 text-xs font-medium">
          <a
            href="https://docs.peppol.eu/poac/ae/pint-ae/bis/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#1D4ED8] hover:underline inline-flex items-center gap-1"
          >
            docs.peppol.eu PINT AE BIS
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
          <a
            href={data.timeline.source}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#1D4ED8] hover:underline inline-flex items-center gap-1"
          >
            mof.gov.ae e-Invoicing
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>

      {/* Field mapping matrix */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E8F0]">
          <h2 className="text-base font-semibold text-[#0F172A]">
            Field mapping matrix (field · input column · rule · XML element · test)
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B] text-left">
                <th className="py-2.5 px-4">Field</th>
                <th className="py-2.5 px-3">Mandatory for</th>
                <th className="py-2.5 px-3">Input column & aliases</th>
                <th className="py-2.5 px-3">Rule ID</th>
                <th className="py-2.5 px-3">XML element</th>
                <th className="py-2.5 px-4">Test case</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9] align-top">
              {data.fields.map((row) => (
                <tr key={row.field} className="hover:bg-[#F8FAFC]">
                  <td className="py-3 px-4 font-medium text-[#0F172A] whitespace-nowrap">
                    {row.field}
                  </td>
                  <td className="py-3 px-3 text-[#475569]">{row.mandatoryFor}</td>
                  <td className="py-3 px-3">
                    <div className="font-mono text-[#0F172A]">{row.inputColumn}</div>
                    <div className="text-[11px] text-[#64748B] mt-0.5">{row.aliases}</div>
                  </td>
                  <td className="py-3 px-3 font-mono font-medium text-[#1D4ED8] whitespace-nowrap">
                    {row.ruleId}
                  </td>
                  <td className="py-3 px-3 font-mono text-[#475569] max-w-[260px] break-words">
                    {row.xmlElement}
                  </td>
                  <td className="py-3 px-4 font-mono text-[#64748B]">{row.testCase}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Code lists */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <h2 className="text-sm font-semibold text-[#0F172A] mb-1">
            Emirate codes (cbc:CountrySubentity)
          </h2>
          <p className="text-xs text-[#64748B] mb-3">
            Required 3-letter uppercase codes per PINT AE (<code className="font-mono">ibr-145-ae</code>). Full names such as &ldquo;Dubai&rdquo; are flagged instead of silently changed.
          </p>
          <dl className="divide-y divide-[#F1F5F9] text-xs">
            {Object.entries(data.emirate_codes).map(([code, name]) => (
              <div key={code} className="py-2 flex items-center justify-between">
                <dt className="font-mono font-semibold text-[#0F172A]">{code}</dt>
                <dd className="text-[#475569]">{name}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="bg-white border border-[#E2E8F0] rounded-xl p-5">
          <h2 className="text-sm font-semibold text-[#0F172A] mb-1">
            Credit note reason codes (BTAE-03)
          </h2>
          <p className="text-xs text-[#64748B] mb-3">
            Required on credit notes (381/81) in <code className="font-mono">cac:DiscrepancyResponse/cbc:ResponseCode</code>.
          </p>
          <dl className="divide-y divide-[#F1F5F9] text-xs">
            {Object.entries(data.credit_note_reason_codes).map(([code, desc]) => (
              <div key={code} className="py-2 flex items-start justify-between gap-4">
                <dt className="font-mono font-semibold text-[#0F172A] shrink-0">{code}</dt>
                <dd className="text-[#475569] text-right">{desc}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      {/* Tax categories & Reverse Charge */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl p-5">
        <h2 className="text-sm font-semibold text-[#0F172A] mb-1">
          VAT categories & Reverse Charge (AE)
        </h2>
        <p className="text-xs text-[#64748B] mb-3">
          For Reverse Charge (<code className="font-mono">AE</code>), declare the applicable VAT rate (&gt; 0%) while keeping the invoice-document VAT amount equal to <code className="font-mono">0.00</code> (per PINT AE <code className="font-mono">aligned-ibrp-ae-06/07</code>).
        </p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-2 text-xs">
          {Object.entries(data.tax_categories).map(([code, desc]) => (
            <div key={code} className="py-2 border-b border-[#F1F5F9] flex items-start gap-3">
              <span className="font-mono font-semibold text-[#1D4ED8] w-8 shrink-0">{code}</span>
              <span className="text-[#475569]">{desc}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Honest Roadmap Status */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl p-5">
        <h2 className="text-sm font-semibold text-[#0F172A] mb-3">
          Remaining verification steps before production use
        </h2>
        <ol className="list-decimal list-inside space-y-1.5 text-xs text-[#475569] leading-relaxed">
          <li><strong className="text-[#0F172A]">Pending:</strong> Validate generated XML against the official OpenPeppol PINT AE Schematron and UBL 2.1 XSD schemas (requires Saxon-HE / phive or ASP sandbox) and fix any reported rule failures.</li>
          <li><strong className="text-[#0F172A]">In progress:</strong> Complete field-by-field audit against the full 51/49 MoF mandatory fields specification (working matrix shown above).</li>
          <li><strong className="text-[#0F172A]">Done for pre-check:</strong> Confirmed emirate codes (AUH–FUJ), credit note reason codes (DL8.61.1.A–E, VD), reverse charge (AE) zero invoice tax rule, and AED tax currency/exchange rate checks.</li>
          <li><strong className="text-[#0F172A]">Next:</strong> Test with real Zoho, Tally, and QuickBooks exports and expand column aliases.</li>
          <li><strong className="text-[#0F172A]">Next:</strong> Provision persistent database (e.g. PostgreSQL / Cloud SQL), automated backups, retention policy, HTTPS deployment, and full security review.</li>
          <li><strong className="text-[#0F172A]">Later:</strong> Customer master upload check, Arabic / RTL layout, margin scheme calculations, and ASP hand-off.</li>
        </ol>
      </section>
    </div>
  );
}
