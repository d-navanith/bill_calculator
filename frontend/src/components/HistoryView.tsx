import { useEffect, useMemo, useState } from "react";
import { FileDown, History, RefreshCw, Search } from "lucide-react";
import { api } from "../api/client";
import { formatSLST, type AuditLogItem } from "../types/bill";

const ACTIONS = [
  "All",
  "PASSWORD_CHANGED",
  "PASSWORD_CHANGE_FAILED",
  "LOGIN",
  "LOGIN_FAILED",
  "CREATE_BILL",
  "UPDATE_BILL",
  "DELETE_BILL",
  "CREATE_USER",
  "UPDATE_USER",
  "DELETE_USER",
  "UPDATE_PROFILE",
  "UPDATE_SHEET_URL",
  "UPDATE_SHEET_WEBHOOK",
];

function actionBadge(action: string): string {
  if (
    action.startsWith("DELETE") ||
    action === "PASSWORD_CHANGED" ||
    action === "PASSWORD_CHANGE_FAILED" ||
    action === "LOGIN_FAILED"
  ) {
    return "badge-rose";
  }
  if (action.startsWith("CREATE")) return "badge-emerald";
  if (action.startsWith("UPDATE")) return "badge-sky";
  return "badge-amber";
}

export function HistoryView() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [actionFilter, setActionFilter] = useState("All");
  const [userFilter, setUserFilter] = useState("All");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const loadLogs = async (act = actionFilter) => {
    setLoading(true);
    try {
      setLogs(await api.listAuditLogs(act));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs(actionFilter);
  }, [actionFilter]);

  const uniqueUsers = useMemo(() => {
    const names = Array.from(new Set(logs.map((l) => l.user_name).filter(Boolean)));
    return ["All", ...names];
  }, [logs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (userFilter !== "All" && log.user_name !== userFilter) return false;
      if (!q) return true;
      return (
        log.user_name.toLowerCase().includes(q) ||
        log.action.toLowerCase().includes(q) ||
        log.details.toLowerCase().includes(q) ||
        log.user_role.toLowerCase().includes(q)
      );
    });
  }, [logs, userFilter, search]);

  const handleExportCsv = () => {
    const header = ["Timestamp (SLST)", "User", "Role", "Action", "Entity", "Details"];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = filtered.map((l) =>
      [formatSLST(l.timestamp), l.user_name, l.user_role, l.action, l.entity, l.details].map(esc).join(",")
    );
    const blob = new Blob([[header.join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `htsk_audit_history_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="surface-card rounded-2xl overflow-hidden">
      <div className="px-5 py-3.5 surface-panel border-b theme-border flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-bold text-primary-theme">
            <History className="w-4 h-4 text-emerald-500" />
            Complete System Audit History ({filtered.length} events)
          </div>
          <p className="text-[11px] text-muted-theme mt-0.5">
            Tracks every login, password change, profile update, bill creation, exact edit diff, deletion, and sheet change with IP &amp; device.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-muted-theme absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search user, action, IP..."
              className="pl-8 pr-3 py-1.5 rounded-lg soft-input w-44 sm:w-52"
            />
          </div>

          <select
            aria-label="Filter by user"
            value={userFilter}
            onChange={(e) => setUserFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg soft-input font-semibold"
          >
            {uniqueUsers.map((u) => (
              <option key={u} value={u}>
                {u === "All" ? "All Users" : u}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by action"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg soft-input font-semibold"
          >
            {ACTIONS.map((a) => (
              <option key={a} value={a}>
                {a === "All" ? "All Actions" : a}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg surface-card border theme-border text-primary-theme font-semibold hover:opacity-85 cursor-pointer"
          >
            <FileDown className="w-3.5 h-3.5" /> CSV
          </button>

          <button
            type="button"
            onClick={() => loadLogs(actionFilter)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg btn-sky text-xs cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-[#1f2937] text-white text-left">
              <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Timestamp (SLST)</th>
              <th className="px-4 py-2.5 font-semibold">User</th>
              <th className="px-4 py-2.5 font-semibold">Role</th>
              <th className="px-4 py-2.5 font-semibold">Action</th>
              <th className="px-4 py-2.5 font-semibold">Full Activity Details &amp; IP / Device</th>
            </tr>
          </thead>
          <tbody className="divide-y theme-divider">
            {loading ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-muted-theme">
                  Loading audit logs...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-muted-theme">
                  No audit history matches this filter.
                </td>
              </tr>
            ) : (
              filtered.map((log) => (
                <tr key={log.id} className="hover:bg-emerald-500/5 transition-colors">
                  <td className="px-4 py-2.5 font-mono text-[11px] text-muted-theme whitespace-nowrap">
                    {formatSLST(log.timestamp)}
                  </td>
                  <td className="px-4 py-2.5 font-bold text-primary-theme whitespace-nowrap">
                    {log.user_name}
                  </td>
                  <td className="px-4 py-2.5 text-secondary-theme whitespace-nowrap uppercase text-[10px] font-bold">
                    {log.user_role === "super_admin" ? "S. Admin" : log.user_role}
                  </td>
                  <td className="px-4 py-2.5 whitespace-nowrap">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${actionBadge(log.action)}`}>
                      {log.action}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-secondary-theme leading-relaxed">{log.details}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
