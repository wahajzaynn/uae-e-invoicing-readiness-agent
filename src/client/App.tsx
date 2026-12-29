import React, { useEffect, useState } from "react";
import {
  BookOpen,
  Building2,
  ClipboardList,
  FileCheck2,
  FilePlus2,
  LayoutDashboard,
  LogOut,
  Upload,
  Users,
} from "lucide-react";
import { apiRequest, setAuthToken } from "./api";
import { AuthGate } from "./components/AuthGate";
import { DashboardView } from "./components/DashboardView";
import { FixListView } from "./components/FixListView";
import { InvoicesView } from "./components/InvoicesView";
import { ProfileView } from "./components/ProfileView";
import { QuickCheckView } from "./components/QuickCheckView";
import { ReferenceView } from "./components/ReferenceView";
import { UploadView } from "./components/UploadView";
import { UsersView } from "./components/UsersView";
import { CompanyProfile, PublicUser, ViewMode } from "./types";

type ViewId =
  | "dashboard"
  | "quick-check"
  | "upload"
  | "fixes"
  | "invoices"
  | "reference"
  | "profile"
  | "users";

interface NavItem {
  id: ViewId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  accountantOnly?: boolean;
}

const ALL_NAV_ITEMS: NavItem[] = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "quick-check", label: "Quick Check", icon: FilePlus2 },
  { id: "upload", label: "Upload", icon: Upload },
  { id: "fixes", label: "Fix List", icon: ClipboardList },
  { id: "invoices", label: "Invoices", icon: FileCheck2 },
  { id: "reference", label: "Field Reference", icon: BookOpen, accountantOnly: true },
  { id: "profile", label: "Company Profile", icon: Building2 },
  { id: "users", label: "Users & Audit", icon: Users },
];

export function App() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [company, setCompany] = useState<CompanyProfile | null>(null);
  const [view, setView] = useState<ViewId>("dashboard");
  const [mode, setMode] = useState<ViewMode>("simple");
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<number | null>(null);

  useEffect(() => {
    apiRequest<{ needsSetup: boolean }>("/api/auth/status")
      .then((res) => setNeedsSetup(res.needsSetup))
      .catch(() => setNeedsSetup(false))
      .finally(() => setCheckingAuth(false));
  }, []);

  const handleModeChange = (next: ViewMode) => {
    setMode(next);
    if (next === "simple" && view === "reference") {
      setView("dashboard");
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest("/api/auth/logout", { method: "POST" });
    } catch {
      // clear client session regardless
    }
    setAuthToken(null);
    setUser(null);
    setCompany(null);
    setSelectedInvoiceId(null);
    setView("dashboard");
    setMode("simple");
    apiRequest<{ needsSetup: boolean }>("/api/auth/status")
      .then((res) => setNeedsSetup(res.needsSetup))
      .catch(() => {});
  };

  const openInvoice = (id: number) => {
    setSelectedInvoiceId(id);
    setView("invoices");
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center text-sm text-[#64748B]">
        Loading workspace...
      </div>
    );
  }

  if (!user || !company) {
    return (
      <AuthGate
        needsSetup={needsSetup}
        onAuthenticated={(u, c) => {
          setUser(u);
          setCompany(c);
          setNeedsSetup(false);
        }}
      />
    );
  }

  const navItems = ALL_NAV_ITEMS.filter(
    (item) => !item.accountantOnly || mode === "accountant"
  );
  const currentNav = ALL_NAV_ITEMS.find((n) => n.id === view);

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-[#0F172A]">
      {/* Crisp white left sidebar */}
      <aside className="hidden md:flex md:flex-col w-[248px] shrink-0 bg-white border-r border-[#E2E8F0]">
        <div className="h-16 px-5 border-b border-[#E2E8F0] flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#1D4ED8] flex items-center justify-center shrink-0">
            <FileCheck2 className="w-4 h-4 text-white" aria-hidden="true" />
          </div>
          <span className="text-[15px] font-semibold tracking-tight text-[#0F172A] whitespace-nowrap truncate">
            Emirates Invoice Check
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = view === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setView(item.id);
                  if (item.id !== "invoices") setSelectedInvoiceId(null);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? "bg-[#EFF6FF] text-[#1D4ED8] font-medium"
                    : "text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${active ? "text-[#1D4ED8]" : "text-[#64748B]"}`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="px-5 py-4 border-t border-[#E2E8F0] text-xs space-y-2">
          <div className="text-[#0F172A] font-medium truncate">{user.full_name}</div>
          <div className="text-[#64748B] capitalize truncate">
            {user.role} · {company.name}
          </div>
          <button
            onClick={handleLogout}
            className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-[#475569] hover:text-[#0F172A] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Single-row top header */}
        <header className="h-16 bg-white border-b border-[#E2E8F0] px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="md:hidden w-7 h-7 rounded-md bg-[#1D4ED8] flex items-center justify-center shrink-0">
              <FileCheck2 className="w-4 h-4 text-white" aria-hidden="true" />
            </div>
            <div className="text-sm text-[#64748B] truncate whitespace-nowrap">
              <span className="hidden sm:inline">{company.name}</span>
              <span className="hidden sm:inline mx-2" aria-hidden="true">/</span>
              <span className="font-medium text-[#0F172A]">{currentNav?.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {/* Simple | Accountant segmented toggle */}
            <div
              className="inline-flex items-center p-0.5 bg-[#F1F5F9] border border-[#E2E8F0] rounded-lg"
              role="group"
              aria-label="Display mode"
            >
              <button
                type="button"
                onClick={() => handleModeChange("simple")}
                className={`px-2.5 sm:px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === "simple"
                    ? "bg-white text-[#0F172A] border border-[#E2E8F0]"
                    : "text-[#64748B] hover:text-[#0F172A] border border-transparent"
                }`}
              >
                Simple
              </button>
              <button
                type="button"
                onClick={() => handleModeChange("accountant")}
                className={`px-2.5 sm:px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  mode === "accountant"
                    ? "bg-white text-[#1D4ED8] border border-[#E2E8F0]"
                    : "text-[#64748B] hover:text-[#0F172A] border border-transparent"
                }`}
              >
                Accountant
              </button>
            </div>

            <button
              type="button"
              onClick={() => setView("quick-check")}
              className="h-9 px-3.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Quick Check
            </button>
          </div>
        </header>

        {/* Mobile nav strip */}
        <nav className="md:hidden bg-white border-b border-[#E2E8F0] px-3 py-2 flex items-center gap-1 overflow-x-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => {
                setView(item.id);
                if (item.id !== "invoices") setSelectedInvoiceId(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 cursor-pointer ${
                view === item.id
                  ? "bg-[#EFF6FF] text-[#1D4ED8]"
                  : "text-[#475569]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <main className="flex-1 px-4 sm:px-6 py-8 max-w-6xl w-full mx-auto">
          {view === "dashboard" && (
            <DashboardView mode={mode} onNavigate={(v) => setView(v as ViewId)} />
          )}
          {view === "quick-check" && (
            <QuickCheckView
              company={company}
              mode={mode}
              onOpenInvoice={openInvoice}
            />
          )}
          {view === "upload" && (
            <UploadView
              mode={mode}
              onOpenInvoice={openInvoice}
              onNavigate={(v) => setView(v as ViewId)}
            />
          )}
          {view === "fixes" && (
            <FixListView mode={mode} onOpenInvoice={openInvoice} />
          )}
          {view === "invoices" && (
            <InvoicesView
              mode={mode}
              selectedId={selectedInvoiceId}
              onSelectId={setSelectedInvoiceId}
              userRole={user.role}
            />
          )}
          {view === "reference" && mode === "accountant" && <ReferenceView />}
          {view === "profile" && (
            <ProfileView userRole={user.role} onCompanyUpdated={setCompany} />
          )}
          {view === "users" && <UsersView currentUser={user} />}
        </main>

        <footer className="px-4 sm:px-6 py-4 border-t border-[#E2E8F0] bg-white text-xs text-[#64748B]">
          <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span>
              Independent pre-check tool — not affiliated with the FTA or MoF. Not an Accredited Service Provider (ASP).
            </span>
            <span>
              Data stored in memory (resets on restart). Draft XML not yet verified against official PINT AE Schematron/XSD.
            </span>
          </div>
        </footer>
      </div>
    </div>
  );
}
