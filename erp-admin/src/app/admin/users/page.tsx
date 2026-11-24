"use client";

import React, { useEffect, useMemo, useState } from "react";
import { PageHeader, StatusBadge } from "@/components/DashboardLayout";
import { apiCall } from "@/lib/api-hooks";
import { Eye, EyeOff, Plus, ShieldCheck, Pencil, Trash2, KeyRound, Mail, Users, X } from "lucide-react";

type RoleRecord = {
  id: string;
  name: string;
  roleKey: string;
  description?: string;
  permissions: string[];
  isSystemRole: boolean;
  _count?: { assignedUsers: number };
};
type StaffUser = {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  role: string;
  permissionGroupId?: string | null;
  permissionGroup?: { id: string; name: string; roleKey: string } | null;
  isActive: boolean;
  lastLogin?: string | null;
  employeeId?: string | null;
  department?: string | null;
};
const MODULES = [["admissions","Admissions"],["students","Students & Guardians"],["academics","Academics"],["examinations","Examinations"],["finance","Finance"],["attendance","Attendance"],["transport","Transport"],["hostel","Hostel"],["library","Library"],["inventory","Inventory & Assets"],["communications","Communications"],["reports","Reports"],["reception","Reception"],["discipline","Discipline"],["documents","Documents"]] as const;
const ACTIONS = ["read","create","update","delete","approve","export"] as const;

export default function UserManagement() {
  const [tab, setTab] = useState<"staff" | "roles">("staff");
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [staffModal, setStaffModal] = useState(false);
  const [editingUser, setEditingUser] = useState<StaffUser | null>(null);
  const [roleModal, setRoleModal] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleRecord | null>(null);
  const [visibleTempPassword, setVisibleTempPassword] = useState(false);
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [temporaryPasswordUser, setTemporaryPasswordUser] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [staffForm, setStaffForm] = useState({ name: "", email: "", phone: "", employeeId: "", department: "", permissionGroupId: "" });
  const [roleForm, setRoleForm] = useState({ name: "", description: "", permissions: [] as string[] });

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [userResult, roleResult] = await Promise.all([
        apiCall("/api/v1/users", "GET"),
        apiCall("/api/v1/roles", "GET"),
      ]);
      const rawUsers: any = userResult as any;
      setUsers(Array.isArray(rawUsers) ? rawUsers : rawUsers?.data || []);
      setRoles(Array.isArray(roleResult) ? roleResult as RoleRecord[] : (roleResult as any)?.data || []);
    } catch (err) {
      setError((err as Error).message || "Unable to load staff and roles.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!visibleTempPassword) return;
    const timeoutId = window.setTimeout(() => setVisibleTempPassword(false), 5000);
    return () => window.clearTimeout(timeoutId);
  }, [visibleTempPassword]);

  const filteredUsers = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return users;
    return users.filter((user) => [user.name, user.email, user.employeeId || "", user.department || "", user.permissionGroup?.name || ""].join(" ").toLowerCase().includes(term));
  }, [users, search]);

  const openNewStaff = () => {
    setEditingUser(null);
    setStaffForm({ name: "", email: "", phone: "", employeeId: "", department: "", permissionGroupId: roles[0]?.id || "" });
    setStaffModal(true);
  };
  const openEditStaff = (user: StaffUser) => {
    setEditingUser(user);
    setStaffForm({
      name: user.name, email: user.email, phone: user.phone || "",
      employeeId: user.employeeId || "", department: user.department || "",
      permissionGroupId: user.permissionGroupId || "",
    });
    setStaffModal(true);
  };
  const saveStaff = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!staffForm.permissionGroupId) { setError("Select a role before saving the staff account."); return; }
    setBusy(true); setError(null); setNotice(null);
    try {
      if (editingUser) {
        await apiCall("/api/v1/users/" + editingUser.id, "PUT", staffForm);
        setNotice("Staff details and assigned role updated.");
      } else {
        const result: any = await apiCall("/api/v1/users", "POST", staffForm);
        setNotice(result?.message || "Staff account created. A one-time setup link has been emailed.");
      }
      setStaffModal(false);
      await load();
    } catch (err) {
      setError((err as Error).message || "Unable to save the staff account.");
    } finally {
      setBusy(false);
    }
  };
  const toggleStatus = async (user: StaffUser) => {
    if (!confirm((user.isActive ? "Disable" : "Enable") + " " + user.name + "?")) return;
    try {
      await apiCall("/api/v1/users/" + user.id + "/status", "PUT", { isActive: !user.isActive });
      await load();
    } catch (err) { setError((err as Error).message); }
  };
  const sendResetLink = async (user: StaffUser) => {
    if (!confirm("Send a secure password reset link to " + user.email + "?")) return;
    try {
      await apiCall("/api/v1/users/" + user.id + "/reset-password", "PUT");
      setNotice("A one-time password reset link has been sent to " + user.email + ".");
    } catch (err) { setError((err as Error).message); }
  };
  const issueTemporaryPassword = async (user: StaffUser) => {
    if (!confirm("Generate a new temporary password for " + user.name + "? Existing sessions will be revoked, and the staff member must change it at next login.")) return;
    try {
      const result: any = await apiCall("/api/v1/users/" + user.id + "/temporary-password", "POST");
      const secret = result?.temporaryPassword || result?.data?.temporaryPassword;
      if (!secret) throw new Error("The server did not return the one-time password.");
      setTemporaryPasswordUser(user.name);
      setTempPassword(secret);
      setVisibleTempPassword(false);
    } catch (err) { setError((err as Error).message); }
  };

  const openNewRole = () => {
    setEditingRole(null);
    setRoleForm({ name: "", description: "", permissions: [] });
    setRoleModal(true);
  };
  const openEditRole = (role: RoleRecord) => {
    setEditingRole(role);
    setRoleForm({ name: role.name, description: role.description || "", permissions: [...role.permissions] });
    setRoleModal(true);
  };
  const togglePermission = (permission: string) => {
    const [module, action] = permission.split(".");
    setRoleForm((current) => {
      const selected = current.permissions.includes(permission);
      if (action === "read" && selected) {
        return { ...current, permissions: current.permissions.filter((item) => !item.startsWith(module + ".")) };
      }
      if (selected) return { ...current, permissions: current.permissions.filter((item) => item !== permission) };
      return { ...current, permissions: [...new Set([...current.permissions, module + ".read", permission])] };
    });
  };
  const toggleModule = (module: string, enabled: boolean) => {
    const all = ACTIONS.map((action) => module + "." + action);
    setRoleForm((current) => ({
      ...current,
      permissions: enabled
        ? [...new Set([...current.permissions, ...all])]
        : current.permissions.filter((permission) => !all.includes(permission)),
    }));
  };
  const saveRole = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!roleForm.name.trim()) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      if (editingRole) {
        await apiCall("/api/v1/roles/" + editingRole.id, "PUT", roleForm);
        setNotice("Role updated. Its new permissions apply to assigned staff immediately.");
      } else {
        await apiCall("/api/v1/roles", "POST", roleForm);
        setNotice("New custom role created.");
      }
      setRoleModal(false);
      await load();
    } catch (err) {
      setError((err as Error).message || "Unable to save role.");
    } finally { setBusy(false); }
  };
  const deleteRole = async (role: RoleRecord) => {
    if (role.isSystemRole) return;
    if (!confirm("Delete the custom role '" + role.name + "'? It cannot have active staff assigned.")) return;
    try {
      await apiCall("/api/v1/roles/" + role.id, "DELETE");
      setNotice("Role deleted.");
      await load();
    } catch (err) { setError((err as Error).message); }
  };
  const copyTemporaryPassword = async () => {
    if (!tempPassword) return;
    try { await navigator.clipboard.writeText(tempPassword); setNotice("Temporary password copied. Share it securely and ask the staff member to change it."); }
    catch { setError("Clipboard access was blocked. Reveal the password and copy it manually."); }
  };
  const closeTemporaryPassword = () => {
    setTempPassword(null); setTemporaryPasswordUser(""); setVisibleTempPassword(false);
  };

  return (
    <>
      <PageHeader
        title="Staff & Role Management"
        subtitle="Create staff accounts, define dashboard access, and control password recovery."
        action={
          <div className="flex flex-wrap gap-2">
            <button onClick={() => { setTab("roles"); openNewRole(); }} className="inline-flex items-center gap-2 border border-border bg-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-surface">
              <ShieldCheck className="w-4 h-4" /> Create Role
            </button>
            <button onClick={openNewStaff} className="inline-flex items-center gap-2 bg-primary text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-primary/90">
              <Plus className="w-4 h-4" /> Add Staff
            </button>
          </div>
        }
      />

      <div className="flex flex-wrap gap-2 mb-5 border-b border-border">
        <button onClick={() => setTab("staff")} className={"px-4 py-2.5 text-sm font-semibold border-b-2 " + (tab === "staff" ? "border-primary text-primary" : "border-transparent text-text-secondary")}>
          <Users className="inline w-4 h-4 mr-2" />Staff accounts
        </button>
        <button onClick={() => setTab("roles")} className={"px-4 py-2.5 text-sm font-semibold border-b-2 " + (tab === "roles" ? "border-primary text-primary" : "border-transparent text-text-secondary")}>
          <ShieldCheck className="inline w-4 h-4 mr-2" />Roles & permissions
        </button>
      </div>

      {error && <div role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}
      {notice && <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}

      {tab === "staff" ? (
        <section className="bg-white rounded-xl border border-border overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 border-b border-border">
            <div>
              <h2 className="font-bold text-text-primary">School staff</h2>
              <p className="text-xs text-text-secondary mt-1">Every staff account receives exactly one assigned role group.</p>
            </div>
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search staff, email or role…" className="w-full sm:max-w-xs px-3 py-2 border border-border rounded-lg text-sm" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[850px]">
              <thead><tr className="bg-surface text-text-secondary text-xs uppercase tracking-wider border-b border-border">
                <th className="p-4">Staff member</th><th className="p-4">Assigned role</th><th className="p-4">Last login</th><th className="p-4">Status</th><th className="p-4 text-right">Controls</th>
              </tr></thead>
              <tbody className="text-sm divide-y divide-border">
                {loading ? <tr><td colSpan={5} className="p-8 text-center text-text-secondary">Loading staff…</td></tr> :
                  filteredUsers.length === 0 ? <tr><td colSpan={5} className="p-8 text-center text-text-secondary">No staff accounts found.</td></tr> :
                  filteredUsers.map((user) => (
                    <tr key={user.id} className="hover:bg-surface/40">
                      <td className="p-4">
                        <div className="font-semibold text-text-primary">{user.name}</div>
                        <div className="text-xs text-text-secondary">{user.email}</div>
                        {user.employeeId && <div className="text-xs text-text-secondary mt-1">ID: {user.employeeId}</div>}
                      </td>
                      <td className="p-4">
                        <span className="inline-flex rounded-full px-2.5 py-1 bg-blue-50 text-blue-700 text-xs font-semibold">{user.permissionGroup?.name || "Unassigned"}</span>
                        <div className="text-[10px] text-text-secondary mt-1">{user.department || "School staff"}</div>
                      </td>
                      <td className="p-4 text-xs text-text-secondary">{user.lastLogin ? new Date(user.lastLogin).toLocaleString() : "Never"}</td>
                      <td className="p-4"><StatusBadge status={user.isActive ? "Active" : "Disabled"} color={user.isActive ? "#10B981" : "#EF4444"} /></td>
                      <td className="p-4">
                        <div className="flex flex-wrap justify-end gap-3">
                          <button onClick={() => openEditStaff(user)} className="text-primary text-xs font-semibold hover:underline"><Pencil className="inline w-3.5 h-3.5 mr-1" />Edit</button>
                          <button onClick={() => void toggleStatus(user)} className="text-amber-700 text-xs font-semibold hover:underline">{user.isActive ? "Disable" : "Enable"}</button>
                          <button onClick={() => void sendResetLink(user)} className="text-text-secondary text-xs font-semibold hover:underline"><Mail className="inline w-3.5 h-3.5 mr-1" />Email reset</button>
                          <button onClick={() => void issueTemporaryPassword(user)} className="text-danger text-xs font-semibold hover:underline"><KeyRound className="inline w-3.5 h-3.5 mr-1" />Temporary password</button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {roles.map((role) => (
            <article key={role.id} className="bg-white border border-border rounded-xl p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center flex-wrap gap-2">
                    <h3 className="font-bold text-text-primary">{role.name}</h3>
                    {role.isSystemRole && <span className="rounded-full bg-surface px-2 py-1 text-[10px] font-semibold text-text-secondary">Built-in</span>}
                  </div>
                  <p className="text-xs text-text-secondary mt-1">{role.description || "Custom dashboard role."}</p>
                </div>
                <div className="flex gap-2 shrink-0">
                  <button onClick={() => openEditRole(role)} title="Edit role and permissions" className="p-2 rounded-lg border border-border hover:bg-surface"><Pencil className="w-4 h-4" /></button>
                  {!role.isSystemRole && <button onClick={() => void deleteRole(role)} title="Delete custom role" className="p-2 rounded-lg border border-red-200 text-danger hover:bg-red-50"><Trash2 className="w-4 h-4" /></button>}
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between text-xs text-text-secondary">
                <span>{role.permissions.length} permissions</span><span>{role._count?.assignedUsers ?? 0} assigned staff</span>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {role.permissions.slice(0, 9).map((permission) => <span key={permission} className="bg-surface text-text-secondary px-2 py-1 rounded text-[10px]">{permission}</span>)}
                {role.permissions.length > 9 && <span className="text-[10px] text-text-secondary px-2 py-1">+{role.permissions.length - 9} more</span>}
                {role.permissions.length === 0 && <span className="text-[10px] text-amber-700">No module access granted</span>}
              </div>
            </article>
          ))}
          {!loading && roles.length === 0 && <div className="bg-white rounded-xl border border-border p-8 text-center text-sm text-text-secondary">No role definitions are available.</div>}
        </section>
      )}

      {staffModal && (
        <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-5">
              <div><h3 className="text-lg font-bold">{editingUser ? "Update staff account" : "Create staff account"}</h3><p className="text-xs text-text-secondary mt-1">Assign a role created by the ERP Admin.</p></div>
              <button onClick={() => setStaffModal(false)} className="p-2 rounded-lg hover:bg-surface"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={saveStaff} className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-3">
                <label className="text-xs font-semibold">Full name<input required value={staffForm.name} onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })} className="mt-1 w-full rounded-lg border border-border px-3 py-2.5 text-sm font-normal" /></label>
                <label className="text-xs font-semibold">Email address<input required type="email" disabled={!!editingUser} value={staffForm.email} onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })} className="mt-1 w-full rounded-lg border border-border px-3 py-2.5 text-sm font-normal disabled:bg-surface" /></label>
                <label className="text-xs font-semibold">Phone number<input value={staffForm.phone} onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })} className="mt-1 w-full rounded-lg border border-border px-3 py-2.5 text-sm font-normal" /></label>
                <label className="text-xs font-semibold">Employee ID<input value={staffForm.employeeId} onChange={(e) => setStaffForm({ ...staffForm, employeeId: e.target.value })} className="mt-1 w-full rounded-lg border border-border px-3 py-2.5 text-sm font-normal" /></label>
                <label className="text-xs font-semibold">Department<input value={staffForm.department} onChange={(e) => setStaffForm({ ...staffForm, department: e.target.value })} className="mt-1 w-full rounded-lg border border-border px-3 py-2.5 text-sm font-normal" /></label>
                <label className="text-xs font-semibold">Assigned role<select required value={staffForm.permissionGroupId} onChange={(e) => setStaffForm({ ...staffForm, permissionGroupId: e.target.value })} className="mt-1 w-full rounded-lg border border-border px-3 py-2.5 text-sm font-normal">
                  <option value="">Select role</option>{roles.map((role) => <option key={role.id} value={role.id}>{role.name}</option>)}
                </select></label>
              </div>
              {!editingUser && <p className="rounded-lg bg-blue-50 text-blue-800 text-xs p-3">A random one-time password setup link will be emailed. The staff member creates their own password before accessing the dashboard.</p>}
              <div className="flex justify-end gap-2 pt-3"><button type="button" onClick={() => setStaffModal(false)} className="px-4 py-2 rounded-lg text-sm hover:bg-surface">Cancel</button><button disabled={busy} type="submit" className="px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold disabled:opacity-60">{busy ? "Saving…" : editingUser ? "Save changes" : "Create staff"}</button></div>
            </form>
          </div>
        </div>
      )}

      {roleModal && (
        <div className="fixed inset-0 z-[100] bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto p-6">
            <div className="flex items-center justify-between mb-5">
              <div><h3 className="text-lg font-bold">{editingRole ? "Configure role" : "Create dashboard role"}</h3><p className="text-xs text-text-secondary mt-1">Choose exactly which school modules and actions this role may use.</p></div>
              <button onClick={() => setRoleModal(false)} className="p-2 rounded-lg hover:bg-surface"><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={saveRole} className="space-y-5">
              <div className="grid sm:grid-cols-2 gap-3">
                <label className="text-xs font-semibold">Role name<input required maxLength={60} value={roleForm.name} onChange={(e) => setRoleForm({ ...roleForm, name: e.target.value })} className="mt-1 w-full rounded-lg border border-border px-3 py-2.5 text-sm font-normal" /></label>
                <label className="text-xs font-semibold">Description<input maxLength={240} value={roleForm.description} onChange={(e) => setRoleForm({ ...roleForm, description: e.target.value })} className="mt-1 w-full rounded-lg border border-border px-3 py-2.5 text-sm font-normal" /></label>
              </div>
              <div className="rounded-xl border border-border overflow-hidden">
                <div className="grid grid-cols-[minmax(130px,1fr)_repeat(6,minmax(48px,auto))] gap-2 p-3 bg-surface text-[10px] font-bold uppercase text-text-secondary">
                  <span>Dashboard module</span>{ACTIONS.map((action) => <span key={action} className="text-center">{action}</span>)}
                </div>
                {MODULES.map(([module, label]) => {
                  const allChecked = ACTIONS.every((action) => roleForm.permissions.includes(module + "." + action));
                  return <div key={module} className="grid grid-cols-[minmax(130px,1fr)_repeat(6,minmax(48px,auto))] gap-2 items-center p-3 border-t border-border">
                    <button type="button" onClick={() => toggleModule(module, !allChecked)} className="text-left text-xs font-semibold hover:text-primary">{label}<span className="block text-[10px] text-text-secondary">{allChecked ? "All actions selected" : "Select all actions"}</span></button>
                    {ACTIONS.map((action) => <label key={action} className="flex justify-center"><input type="checkbox" checked={roleForm.permissions.includes(module + "." + action)} onChange={() => togglePermission(module + "." + action)} aria-label={label + " " + action} className="h-4 w-4 accent-primary" /></label>)}
                  </div>;
                })}
              </div>
              <p className="text-xs text-text-secondary">ERP Admin-only controls, role management, security settings, school-wide administration and HR are not assignable in this role editor.</p>
              <div className="flex justify-end gap-2"><button type="button" onClick={() => setRoleModal(false)} className="px-4 py-2 rounded-lg text-sm hover:bg-surface">Cancel</button><button disabled={busy} type="submit" className="px-4 py-2 rounded-lg bg-primary text-white text-sm font-semibold disabled:opacity-60">{busy ? "Saving…" : editingRole ? "Update role" : "Create role"}</button></div>
            </form>
          </div>
        </div>
      )}

      {tempPassword && (
        <div className="fixed inset-0 z-[120] bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <div className="flex items-center justify-between"><h3 className="font-bold text-lg">One-time temporary password</h3><button onClick={closeTemporaryPassword} className="p-2 rounded-lg hover:bg-surface"><X className="w-4 h-4" /></button></div>
            <p className="text-sm text-text-secondary mt-2">Generated for <strong>{temporaryPasswordUser}</strong>. Copy it now and share it through a secure channel. It will not be retrievable after this window is closed.</p>
            <div className="flex gap-2 mt-5">
              <div className="flex-1 relative">
                <input readOnly value={visibleTempPassword ? tempPassword : "••••••••••••••••••••••••"} className="w-full rounded-lg border border-border bg-surface px-3 py-3 font-mono text-sm pr-12" />
                <button type="button" onClick={() => setVisibleTempPassword((current) => !current)} aria-label={visibleTempPassword ? "Hide temporary password" : "Reveal temporary password"} className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-md hover:bg-white">{visibleTempPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</button>
              </div>
              <button onClick={() => void copyTemporaryPassword()} className="px-3 rounded-lg border border-border text-xs font-semibold hover:bg-surface">Copy</button>
            </div>
            <div className="mt-4 rounded-lg bg-amber-50 text-amber-800 text-xs p-3">All existing sessions have been revoked. The staff member must change this password immediately after sign-in.</div>
            <button onClick={closeTemporaryPassword} className="mt-5 w-full rounded-lg bg-primary text-white py-2.5 text-sm font-semibold">Close and discard</button>
          </div>
        </div>
      )}
    </>
  );
}
