import React, { useState } from "react";
import { Check, FileCheck2 } from "lucide-react";
import { apiRequest, setAuthToken } from "../api";
import { CompanyProfile, PublicUser } from "../types";

interface AuthGateProps {
  needsSetup: boolean;
  onAuthenticated: (user: PublicUser, company: CompanyProfile) => void;
}

export function AuthGate({ needsSetup, onAuthenticated }: AuthGateProps) {
  const [companyName, setCompanyName] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const endpoint = needsSetup ? "/api/auth/setup" : "/api/auth/login";
      const payload = needsSetup
        ? {
            company_name: companyName,
            full_name: fullName,
            email,
            password,
          }
        : { email, password };
      const res = await apiRequest<{
        token: string;
        user: PublicUser;
        company: CompanyProfile;
      }>(endpoint, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user, res.company);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col">
      <header className="bg-white border-b border-[#E2E8F0]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <span className="w-8 h-8 rounded-lg bg-[#1D4ED8] flex items-center justify-center text-white">
              <FileCheck2 className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="text-[15px] font-bold tracking-tight text-[#0F172A]">
              Emirates Invoice Check
            </span>
          </div>
          <span className="text-xs text-[#64748B] whitespace-nowrap shrink-0">
            Independent pre-check tool
          </span>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          {/* Calm value proposition column */}
          <div className="lg:col-span-6 space-y-6">
            <p className="text-xs font-semibold text-[#1D4ED8]">
              Built for UAE small businesses
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold text-[#0F172A] tracking-tight leading-[1.15] text-balance">
              Spot invoice mistakes before your e-invoicing deadline.
            </h1>
            <p className="text-[15px] text-[#475569] leading-relaxed">
              Check a single invoice or upload your Zoho, Tally, or QuickBooks export. Get clear plain-English fixes with zero jargon—and toggle Accountant Mode whenever you want rule codes or draft XML.
            </p>

            <ul className="space-y-3 pt-1">
              {[
                "Recalculates VAT from line items and catches bad dates & duplicates",
                "Explains every issue in plain English—never silently changes your data",
                "Ready to explore immediately with one-click sample UAE invoices",
              ].map((item) => (
                <li key={item} className="flex items-start gap-2.5 text-sm text-[#334155]">
                  <span className="w-5 h-5 rounded-full bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center shrink-0 mt-0.5">
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>

            <p className="text-xs text-[#64748B] pt-2 border-t border-[#E2E8F0] leading-relaxed">
              Independent pre-check tool — not affiliated with or endorsed by the UAE Federal Tax Authority or Ministry of Finance. Not an Accredited Service Provider (ASP).
            </p>
          </div>

          {/* Form column */}
          <div className="lg:col-span-6">
            <div className="bg-white border border-[#E2E8F0] rounded-xl p-8">
              <p className="text-xs font-semibold text-[#1D4ED8] mb-1.5">
                {needsSetup ? "Step 1 · First-run setup" : "Welcome back"}
              </p>
              <h2 className="text-xl font-semibold text-[#0F172A] tracking-tight mb-1.5">
                {needsSetup
                  ? "Create your company workspace"
                  : "Sign in to your workspace"}
              </h2>
              <p className="text-sm text-[#64748B] mb-6">
                {needsSetup
                  ? "Set up your admin login to start checking invoices securely."
                  : "Enter your work email and password to continue."}
              </p>

              {error && (
                <div
                  role="alert"
                  className="mb-4 px-3.5 py-2.5 bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-sm rounded-lg"
                >
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {needsSetup && (
                  <>
                    <div>
                      <label
                        htmlFor="company-name"
                        className="block text-sm font-medium text-[#0F172A] mb-1.5"
                      >
                        Company legal name
                      </label>
                      <input
                        id="company-name"
                        type="text"
                        required
                        minLength={2}
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder="e.g. Al Noor Trading LLC"
                        className="w-full h-10 px-3.5 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8] focus:border-[#1D4ED8]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="full-name"
                        className="block text-sm font-medium text-[#0F172A] mb-1.5"
                      >
                        Your full name
                      </label>
                      <input
                        id="full-name"
                        type="text"
                        required
                        minLength={2}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="e.g. Sara Al Mansoori"
                        className="w-full h-10 px-3.5 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8] focus:border-[#1D4ED8]"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label
                    htmlFor="email"
                    className="block text-sm font-medium text-[#0F172A] mb-1.5"
                  >
                    Work email
                  </label>
                  <input
                    id="email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.ae"
                    autoComplete="email"
                    className="w-full h-10 px-3.5 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8] focus:border-[#1D4ED8]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="password"
                    className="block text-sm font-medium text-[#0F172A] mb-1.5"
                  >
                    Password
                  </label>
                  <input
                    id="password"
                    type="password"
                    required
                    minLength={needsSetup ? 8 : 1}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={needsSetup ? "At least 8 characters" : "Enter password"}
                    autoComplete={needsSetup ? "new-password" : "current-password"}
                    className="w-full h-10 px-3.5 text-sm bg-white border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8] focus:border-[#1D4ED8]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-10 px-4 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {submitting
                    ? needsSetup
                      ? "Creating workspace..."
                      : "Signing in..."
                    : needsSetup
                    ? "Create workspace"
                    : "Sign in"}
                </button>
              </form>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
