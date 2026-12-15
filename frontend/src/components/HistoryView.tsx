import { useEffect, useState } from "react";
import { History, RefreshCw } from "lucide-react";
import { api } from "../api/client";
import { formatSLST, type AuditLogItem } from "../types/bill";

const ACTIONS = [
  "All",
  "LOGIN",
  "CREATE_BILL",
  "UPDATE_BILL",
  "DELETE_BILL",
  "CREATE_USER",
  "UPDATE_USER",
  "DELETE_USER",
  "UPDATE_PROFILE",
  "UPDATE_SHEET_URL",
];

function actionBadge(action: string): string {
  if (action.startsWith("DELETE")) return "bg-rose-500/20 text-rose-700 dark:text-rose-300";
  if (action.startsWith("CREATE")) return "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300";
  if (action.startsWith("UPDATE")) return "bg-sky-500/20 text-sky-700 dark:text-sky-300";
  return "bg-amber-500/20 text-amber-700 dark:text-amber-300";
}

export function HistoryView() {
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [actionFilter, setActionFilter] = useState("All");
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

  return (
    <div className="surface-card rounded-2xl overflow-hidden">
      <div className="px-5 py-3.5 surface-panel border-b theme-border flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-bold text-primary-theme">
          <History className="w-4 h-4 text-emerald-500" />
          System Audit History (All Activities)
        </div>
        <div className="flex items-center gap-2 text-xs">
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
            <tr className="bg-[#0f2544] text-white text-left">
              <th className="px-4 py-2.5 font-semibold whitespace-nowrap">Timestamp (SLST)</th>
              <th className="px-4 py-2.5 font-semibold">User</th>
              <th className="px-4 py-2.5 font-semibold">Role</th>
              <th className="px-4 py-2.5 font-semibold">Action</th>
              <th className="px-4 py-2.5 font-semibold">Details</th>
            </tr>
          </thead>
          <tbody className="divide-y theme-divider">
            {loading ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-muted-theme">
                  Loading audit logs...
                </td>
              </tr>
            ) : logs.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-10 text-center text-muted-theme">
                  No audit history recorded yet.
                </td>
              </tr>
            ) : (
              logs.map((log) => (
                <tr key={log.id}>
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
                  <td className="px-4 py-2.5 text-secondary-theme">{log.details}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
