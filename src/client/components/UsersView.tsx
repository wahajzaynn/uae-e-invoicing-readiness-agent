import React, { useEffect, useState } from "react";
import { apiRequest } from "../api";
import { AuditEvent, PublicUser, UserRole } from "../types";

interface UsersViewProps {
  currentUser: PublicUser;
}

export function UsersView({ currentUser }: UsersViewProps) {
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [audit, setAudit] = useState<AuditEvent[]>([]);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<UserRole>("reviewer");
  const [password, setPassword] = useState("");
  const [resetTargetId, setResetTargetId] = useState<number | null>(null);
  const [resetPassword, setResetPassword] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isAdmin = currentUser.role === "admin";

  const loadData = async () => {
    setError(null);
    try {
      const auditRes = await apiRequest<{ events: AuditEvent[] }>("/api/audit");
      setAudit(auditRes.events);
      if (isAdmin) {
        const usersRes = await apiRequest<{ users: PublicUser[] }>("/api/users");
        setUsers(usersRes.users);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load users or audit log.");
    }
  };

  useEffect(() => {
    void loadData();
  }, [isAdmin]);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setError(null);
    try {
      await apiRequest<{ user: PublicUser }>("/api/users", {
        method: "POST",
        body: JSON.stringify({ full_name: fullName, email, role, password }),
      });
      setFullName("");
      setEmail("");
      setPassword("");
      setMsg("User added to company workspace.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create user.");
    }
  };

  const handleToggleActive = async (user: PublicUser) => {
    setMsg(null);
    setError(null);
    try {
      await apiRequest(`/api/users/${user.id}`, {
        method: "PATCH",
        body: JSON.stringify({ active: !user.active }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update user.");
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (resetTargetId === null) return;
    setMsg(null);
    setError(null);
    try {
      await apiRequest(`/api/users/${resetTargetId}/reset-password`, {
        method: "POST",
        body: JSON.stringify({ new_password: resetPassword }),
      });
      setResetTargetId(null);
      setResetPassword("");
      setMsg("User password reset and existing sessions revoked.");
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Password reset failed.");
    }
  };

  const inputClass =
    "w-full h-9 px-3 text-sm bg-white border border-[#CBD5E1] rounded-lg text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]";

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-[#0F172A] tracking-tight">
          Users & Audit Trail
        </h1>
        <p className="text-sm text-[#475569] mt-1">
          Manage company-scoped team access and review the append-only activity log.
        </p>
      </div>

      {error && (
        <div className="px-4 py-3 bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-sm rounded-xl">
          {error}
        </div>
      )}
      {msg && (
        <div className="px-4 py-3 bg-[#F0FDF4] border border-[#BBF7D0] text-[#15803D] text-sm rounded-xl">
          {msg}
        </div>
      )}

      {isAdmin && (
        <>
          <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-[#E2E8F0]">
              <h2 className="text-base font-semibold text-[#0F172A]">Team members</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-xs font-medium text-[#64748B] text-left">
                    <th className="py-2.5 px-5">Name</th>
                    <th className="py-2.5 px-3">Email</th>
                    <th className="py-2.5 px-3">Role</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="py-3 px-5 font-medium text-[#0F172A]">{u.full_name}</td>
                      <td className="py-3 px-3 font-mono text-xs text-[#475569]">{u.email}</td>
                      <td className="py-3 px-3 text-xs capitalize text-[#0F172A]">{u.role}</td>
                      <td className="py-3 px-3 text-xs font-medium">
                        {u.active ? (
                          <span className="text-[#15803D]">Active</span>
                        ) : (
                          <span className="text-[#64748B]">Disabled</span>
                        )}
                      </td>
                      <td className="py-3 px-5 text-right whitespace-nowrap space-x-3 text-xs">
                        <button
                          onClick={() => setResetTargetId(u.id)}
                          className="text-[#1D4ED8] hover:underline font-medium cursor-pointer"
                        >
                          Reset password
                        </button>
                        {u.id !== currentUser.id && (
                          <button
                            onClick={() => handleToggleActive(u)}
                            className="text-[#B91C1C] hover:underline font-medium cursor-pointer"
                          >
                            {u.active ? "Disable" : "Enable"}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {resetTargetId !== null && (
            <section className="bg-white border border-[#E2E8F0] rounded-xl p-5 max-w-md">
              <h3 className="text-sm font-semibold text-[#0F172A] mb-3">
                Set temporary password for user #{resetTargetId}
              </h3>
              <form onSubmit={handleResetPassword} className="space-y-3">
                <input
                  type="password"
                  required
                  minLength={8}
                  value={resetPassword}
                  onChange={(e) => setResetPassword(e.target.value)}
                  placeholder="New password (min 8 characters)"
                  className={inputClass}
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="h-9 px-4 text-xs font-medium text-white bg-[#0F172A] hover:bg-[#1E293B] rounded-lg cursor-pointer"
                  >
                    Reset password
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setResetTargetId(null);
                      setResetPassword("");
                    }}
                    className="h-9 px-3 text-xs font-medium text-[#475569] border border-[#CBD5E1] hover:bg-[#F8FAFC] rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            </section>
          )}

          <section className="bg-white border border-[#E2E8F0] rounded-xl p-6">
            <h2 className="text-base font-semibold text-[#0F172A] mb-4">Add user</h2>
            <form
              onSubmit={handleCreateUser}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-medium text-[#0F172A] mb-1">Full name</label>
                <input
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0F172A] mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0F172A] mb-1">Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className={inputClass}
                >
                  <option value="uploader">Uploader (upload & view)</option>
                  <option value="reviewer">Reviewer (approve & XML)</option>
                  <option value="admin">Admin (full access)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#0F172A] mb-1">
                  Initial password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 8 chars"
                  className={inputClass}
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-4 pt-1">
                <button
                  type="submit"
                  className="h-9 px-4 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors cursor-pointer"
                >
                  Create user
                </button>
              </div>
            </form>
          </section>
        </>
      )}

      {/* Audit Trail */}
      <section className="bg-white border border-[#E2E8F0] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E8F0]">
          <h2 className="text-base font-semibold text-[#0F172A]">
            Append-only audit trail
          </h2>
        </div>
        {audit.length === 0 ? (
          <div className="p-6 text-xs text-[#64748B]">No audit events recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E8F0] text-[#64748B] text-left">
                  <th className="py-2.5 px-5">Time</th>
                  <th className="py-2.5 px-3">Actor</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-5">Target</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {audit.slice(0, 60).map((ev) => (
                  <tr key={ev.id}>
                    <td className="py-2.5 px-5 font-mono tabular-nums text-[#64748B] whitespace-nowrap">
                      {new Date(ev.created_at).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[#0F172A]">{ev.actor_email}</td>
                    <td className="py-2.5 px-3 font-mono font-medium text-[#1D4ED8]">
                      {ev.action}
                    </td>
                    <td className="py-2.5 px-5 font-mono text-[#475569]">
                      {ev.entity_type} #{ev.entity_id}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
