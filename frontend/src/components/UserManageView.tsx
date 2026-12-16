import { useEffect, useState } from "react";
import { Shield, Trash2, UserCheck, UserPlus, UserX, Users } from "lucide-react";
import { api } from "../api/client";
import { formatSLST, type UserAccount } from "../types/bill";
import { useToast } from "./ToastProvider";

interface UserManageViewProps {
  currentUser: UserAccount;
}

export function UserManageView({ currentUser }: UserManageViewProps) {
  const toast = useToast();
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"admin" | "super_admin">("admin");
  const [creating, setCreating] = useState(false);

  const loadUsers = async () => {
    setLoading(true);
    try {
      setUsers(await api.listUsers());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load users");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setCreating(true);
    try {
      await api.createUser({ full_name: fullName, email, password, role });
      toast.success("User Created", `${fullName} (${role === "super_admin" ? "S. Admin" : "Admin"}) added.`);
      setFullName("");
      setEmail("");
      setPassword("");
      setRole("admin");
      await loadUsers();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not create user";
      setError(msg);
      toast.error("Create User Failed", msg);
    } finally {
      setCreating(false);
    }
  };

  const handleToggleActive = async (u: UserAccount) => {
    setError(null);
    try {
      await api.updateUser(u.id, { is_active: !u.is_active });
      if (u.is_active) toast.warning("Account Disabled", `${u.full_name} can no longer log in.`);
      else toast.success("Account Enabled", `${u.full_name} is now active.`);
      await loadUsers();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Update failed";
      setError(msg);
      toast.error("Update Failed", msg);
    }
  };

  const handleRoleChange = async (u: UserAccount, nextRole: string) => {
    setError(null);
    try {
      await api.updateUser(u.id, { role: nextRole });
      toast.success("Role Updated", `${u.full_name} is now ${nextRole === "super_admin" ? "S. Admin" : "Admin"}.`);
      await loadUsers();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Role update failed";
      setError(msg);
      toast.error("Role Update Failed", msg);
    }
  };

  const handleDelete = async (u: UserAccount) => {
    if (!window.confirm(`Delete user ${u.full_name} (${u.email})?`)) return;
    setError(null);
    try {
      await api.deleteUser(u.id);
      toast.warning("User Deleted", `${u.full_name} was removed from the system.`);
      await loadUsers();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Delete failed";
      setError(msg);
      toast.error("Delete Failed", msg);
    }
  };

  const superAdminCount = users.filter((u) => u.role === "super_admin").length;
  const activeCount = users.filter((u) => u.is_active).length;

  return (
    <div className="space-y-5">
      {/* User Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="surface-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-bold text-muted-theme uppercase">Total Users</div>
            <div className="text-2xl font-extrabold text-primary-theme mt-1">{users.length}</div>
          </div>
          <Users className="w-7 h-7 text-emerald-500" />
        </div>
        <div className="surface-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-bold text-muted-theme uppercase">Super Admins</div>
            <div className="text-2xl font-extrabold text-primary-theme mt-1">{superAdminCount}</div>
          </div>
          <Shield className="w-7 h-7 text-sky-500" />
        </div>
        <div className="surface-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <div className="text-xs font-bold text-muted-theme uppercase">Active Accounts</div>
            <div className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1">
              {activeCount}
            </div>
          </div>
          <UserCheck className="w-7 h-7 text-emerald-500" />
        </div>
      </div>

      {error && (
        <div className="bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300 px-4 py-2.5 rounded-xl text-xs font-semibold">
          {error}
        </div>
      )}

      {/* Create New User Card */}
      <form onSubmit={handleCreate} className="surface-card rounded-2xl p-5 space-y-3 text-xs">
        <div className="flex items-center gap-2 font-bold text-sm text-primary-theme">
          <UserPlus className="w-4 h-4 text-emerald-500" />
          Add New Admin / Super Admin
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <input
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Full Name (e.g. Kasun)"
            className="px-3 py-2.5 rounded-lg soft-input"
          />
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email (e.g. kasun@htsk.lk)"
            className="px-3 py-2.5 rounded-lg soft-input"
          />
          <input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password (min 6 chars)"
            className="px-3 py-2.5 rounded-lg soft-input"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as "admin" | "super_admin")}
            className="px-3 py-2.5 rounded-lg soft-input"
          >
            <option value="admin">Admin</option>
            <option value="super_admin">S. Admin (Super Admin)</option>
          </select>
          <button
            type="submit"
            disabled={creating}
            className="px-4 py-2.5 rounded-xl btn-lime uppercase tracking-wide cursor-pointer disabled:opacity-60"
          >
            {creating ? "Creating..." : "+ Add User"}
          </button>
        </div>
      </form>

      {/* Users Table */}
      <div className="surface-card rounded-2xl overflow-hidden">
        <div className="px-5 py-3 surface-panel border-b theme-border text-xs font-bold text-primary-theme uppercase">
          System Users &amp; Access Control
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-[#1f2937] text-white text-left">
                <th className="px-4 py-2.5 font-semibold">Name</th>
                <th className="px-4 py-2.5 font-semibold">Email</th>
                <th className="px-4 py-2.5 font-semibold">Role</th>
                <th className="px-4 py-2.5 font-semibold">Status</th>
                <th className="px-4 py-2.5 font-semibold">Last Login (SLST)</th>
                <th className="px-4 py-2.5 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y theme-divider">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-muted-theme">
                    Loading users...
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isSelf = u.id === currentUser.id;
                  return (
                    <tr key={u.id}>
                      <td className="px-4 py-3 font-bold text-primary-theme">
                        {u.full_name}{" "}
                        {isSelf && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ml-1">
                            You
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-secondary-theme">{u.email}</td>
                      <td className="px-4 py-3">
                        <select
                          disabled={isSelf}
                          value={u.role}
                          onChange={(e) => handleRoleChange(u, e.target.value)}
                          className="px-2 py-1 rounded-md soft-input font-semibold disabled:opacity-60"
                        >
                          <option value="admin">Admin</option>
                          <option value="super_admin">S. Admin</option>
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            u.is_active ? "badge-emerald" : "badge-rose"
                          }`}
                        >
                          {u.is_active ? "Active" : "Disabled"}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-muted-theme">
                        {formatSLST(u.last_login_at)}
                      </td>
                      <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                        {!isSelf && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleToggleActive(u)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg surface-panel hover:opacity-80 font-semibold cursor-pointer"
                            >
                              {u.is_active ? (
                                <>
                                  <UserX className="w-3.5 h-3.5 text-amber-600" /> Disable
                                </>
                              ) : (
                                <>
                                  <UserCheck className="w-3.5 h-3.5 text-emerald-600" /> Enable
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(u)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg btn-coral text-[11px] cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" /> Delete
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
