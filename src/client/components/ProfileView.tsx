import React, { useEffect, useState } from "react";
import { apiRequest, setAuthToken } from "../api";
import { CompanyProfile, UserRole } from "../types";
import { InfoTip } from "./InfoTip";

interface ProfileViewProps {
  userRole: UserRole;
  onCompanyUpdated: (company: CompanyProfile) => void;
}

export function ProfileView({ userRole, onCompanyUpdated }: ProfileViewProps) {
  const [company, setCompany] = useState<CompanyProfile | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState<string | null>(null);
  const [saveErr, setSaveErr] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);
  const [pwBusy, setPwBusy] = useState(false);

  const isAdmin = userRole === "admin";

  useEffect(() => {
    apiRequest<{ company: CompanyProfile }>("/api/company")
      .then((res) => setCompany(res.company))
      .catch((err) => setSaveErr(err instanceof Error ? err.message : "Failed to load profile."));
  }, []);

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company) return;
    setSaving(true);
    setSaveMsg(null);
    setSaveErr(null);
    try {
      const res = await apiRequest<{ company: CompanyProfile }>("/api/company", {
        method: "PUT",
        body: JSON.stringify({
          name: company.name,
          trn: company.trn,
          trade_licence_number: company.trade_licence_number,
          licence_type: company.licence_type,
          licence_issuing_authority: company.licence_issuing_authority,
          address_line: company.address_line,
          emirate: company.emirate,
          electronic_address: company.electronic_address,
        }),
      });
      setCompany(res.company);
      onCompanyUpdated(res.company);
      setSaveMsg("Company profile saved. Quick Check will now pre-fill these details.");
    } catch (err) {
      setSaveErr(err instanceof Error ? err.message : "Could not save profile.");
    } finally {
      setSaving(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwBusy(true);
    setPwMsg(null);
    setPwErr(null);
    try {
      const res = await apiRequest<{ ok: boolean; token: string }>("/api/auth/change-password", {
        method: "POST",
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      setAuthToken(res.token);
      setCurrentPassword("");
      setNewPassword("");
      setPwMsg("Password updated and previous sessions revoked.");
    } catch (err) {
      setPwErr(err instanceof Error ? err.message : "Could not update password.");
    } finally {
      setPwBusy(false);
    }
  };

  const inputClass =
    "w-full h-10 px-3 text-sm bg-white disabled:bg-[#F8FAFC] disabled:text-[#64748B] border border-[#CBD5E1] rounded-lg text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]";

  return (
    <div className="space-y-8 max-w-3xl">
      <div>
        <h1 className="text-2xl font-semibold text-[#0F172A] tracking-tight">
          Company Profile & Password
        </h1>
        <p className="text-sm text-[#475569] mt-1">
          Save your business details once so single-invoice quick checks pre-fill automatically.
        </p>
      </div>

      {/* Company Details */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl p-6">
        <h2 className="text-base font-semibold text-[#0F172A] mb-1">
          Company details
        </h2>
        <p className="text-xs text-[#64748B] mb-5">
          {isAdmin
            ? "Keep these fields matched to your trade licence and VAT certificate. Hover or click any ? icon for plain-English help."
            : "Read-only for your role. Contact a workspace administrator to update company details."}
        </p>

        {saveErr && (
          <div className="mb-4 px-3.5 py-2.5 bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs rounded-lg">
            {saveErr}
          </div>
        )}
        {saveMsg && (
          <div className="mb-4 px-3.5 py-2.5 bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] text-xs rounded-lg">
            {saveMsg}
          </div>
        )}

        {company && (
          <form onSubmit={handleSaveCompany} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#0F172A] mb-1.5">
                Legal name
              </label>
              <input
                disabled={!isAdmin}
                required
                value={company.name}
                onChange={(e) => setCompany({ ...company, name: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className="flex items-center text-xs font-medium text-[#0F172A] mb-1.5">
                TRN (15 digits)
                <InfoTip helpKey="trn" />
              </label>
              <input
                disabled={!isAdmin}
                value={company.trn}
                onChange={(e) => setCompany({ ...company, trn: e.target.value })}
                placeholder="100123456700003"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className="flex items-center text-xs font-medium text-[#0F172A] mb-1.5">
                E-invoicing address (0235...)
                <InfoTip helpKey="electronic_address" />
              </label>
              <input
                disabled={!isAdmin}
                value={company.electronic_address}
                onChange={(e) => setCompany({ ...company, electronic_address: e.target.value })}
                placeholder="02351001234567"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className="flex items-center text-xs font-medium text-[#0F172A] mb-1.5">
                Trade licence number
                <InfoTip helpKey="trade_licence_number" />
              </label>
              <input
                disabled={!isAdmin}
                value={company.trade_licence_number}
                onChange={(e) => setCompany({ ...company, trade_licence_number: e.target.value })}
                placeholder="CN-100234"
                className={inputClass}
              />
            </div>
            <div>
              <label className="flex items-center text-xs font-medium text-[#0F172A] mb-1.5">
                Licence type
                <InfoTip helpKey="licence_type" />
              </label>
              <input
                disabled={!isAdmin}
                value={company.licence_type}
                onChange={(e) => setCompany({ ...company, licence_type: e.target.value })}
                placeholder="Commercial"
                className={inputClass}
              />
            </div>
            <div>
              <label className="flex items-center text-xs font-medium text-[#0F172A] mb-1.5">
                Issuing authority
                <InfoTip helpKey="licence_issuing_authority" />
              </label>
              <input
                disabled={!isAdmin}
                value={company.licence_issuing_authority}
                onChange={(e) =>
                  setCompany({ ...company, licence_issuing_authority: e.target.value })
                }
                placeholder="Dubai DED"
                className={inputClass}
              />
            </div>
            <div>
              <label className="flex items-center text-xs font-medium text-[#0F172A] mb-1.5">
                Emirate code
                <InfoTip helpKey="emirate" />
              </label>
              <select
                disabled={!isAdmin}
                value={company.emirate}
                onChange={(e) => setCompany({ ...company, emirate: e.target.value })}
                className={inputClass}
              >
                <option value="">Select emirate code</option>
                <option value="AUH">AUH — Abu Dhabi</option>
                <option value="DXB">DXB — Dubai</option>
                <option value="SHJ">SHJ — Sharjah</option>
                <option value="AJM">AJM — Ajman</option>
                <option value="UAQ">UAQ — Umm Al Quwain</option>
                <option value="RAK">RAK — Ras Al Khaimah</option>
                <option value="FUJ">FUJ — Fujairah</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#0F172A] mb-1.5">
                Registered address line
              </label>
              <input
                disabled={!isAdmin}
                value={company.address_line}
                onChange={(e) => setCompany({ ...company, address_line: e.target.value })}
                placeholder="Office 402, Business Bay, Dubai"
                className={inputClass}
              />
            </div>
            {isAdmin && (
              <div className="sm:col-span-2 pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 px-5 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                >
                  {saving ? "Saving..." : "Save company profile"}
                </button>
              </div>
            )}
          </form>
        )}
      </section>

      {/* Change Password */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl p-6">
        <h2 className="text-base font-semibold text-[#0F172A] mb-1">
          Change your password
        </h2>
        <p className="text-xs text-[#64748B] mb-5">
          Changing your password revokes any other active sessions on your account.
        </p>

        {pwErr && (
          <div className="mb-4 px-3.5 py-2.5 bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs rounded-lg">
            {pwErr}
          </div>
        )}
        {pwMsg && (
          <div className="mb-4 px-3.5 py-2.5 bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] text-xs rounded-lg">
            {pwMsg}
          </div>
        )}

        <form onSubmit={handlePasswordChange} className="space-y-4 max-w-sm">
          <div>
            <label className="block text-xs font-medium text-[#0F172A] mb-1.5">
              Current password
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              autoComplete="current-password"
              className={inputClass}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#0F172A] mb-1.5">
              New password (min 8 characters)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              className={inputClass}
            />
          </div>
          <button
            type="submit"
            disabled={pwBusy}
            className="h-10 px-5 text-sm font-medium text-white bg-[#0F172A] hover:bg-[#1E293B] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            {pwBusy ? "Updating..." : "Update password"}
          </button>
        </form>
      </section>
    </div>
  );
}
