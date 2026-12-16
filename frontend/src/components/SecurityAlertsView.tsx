import { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCheck,
  CheckCircle2,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { api } from "../api/client";
import { formatSLST, type SecurityAlertItem } from "../types/bill";
import { useToast } from "./ToastProvider";

interface SecurityAlertsViewProps {
  onAlertsChanged?: (unreadCount: number) => void;
}

function severityBadge(sev: string): string {
  switch (sev) {
    case "critical":
    case "high":
      return "badge-rose";
    case "medium":
      return "badge-amber";
    default:
      return "badge-sky";
  }
}

export function SecurityAlertsView({ onAlertsChanged }: SecurityAlertsViewProps) {
  const toast = useToast();
  const [alerts, setAlerts] = useState<SecurityAlertItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [filter, setFilter] = useState<"all" | "unread" | "password">("all");
  const [loading, setLoading] = useState(true);

  const loadAlerts = async () => {
    setLoading(true);
    try {
      const res = await api.listSecurityAlerts();
      setAlerts(res.alerts || []);
      setUnreadCount(res.unread_count || 0);
      onAlertsChanged?.(res.unread_count || 0);
    } catch (err) {
      toast.error("Failed to load security alerts", err instanceof Error ? err.message : "Error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAlerts();
  }, []);

  const handleMarkRead = async (id: number) => {
    try {
      await api.markSecurityAlertRead(id);
      setAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, is_read: true } : a)));
      const nextUnread = Math.max(0, unreadCount - 1);
      setUnreadCount(nextUnread);
      onAlertsChanged?.(nextUnread);
    } catch {}
  };

  const handleMarkAllRead = async () => {
    try {
      await api.markAllSecurityAlertsRead();
      setAlerts((prev) => prev.map((a) => ({ ...a, is_read: true })));
      setUnreadCount(0);
      onAlertsChanged?.(0);
      toast.success("All Alerts Marked Read", "Your security inbox is clear.");
    } catch {}
  };

  const visible = alerts.filter((a) => {
    if (filter === "unread") return !a.is_read;
    if (filter === "password") return a.event_type.includes("PASSWORD") || a.event_type.includes("LOGIN");
    return true;
  });

  const passwordEvents = alerts.filter((a) => a.event_type === "PASSWORD_CHANGED").length;
  const criticalEvents = alerts.filter((a) => a.severity === "critical" || a.severity === "high").length;

  return (
    <div className="space-y-4">
      {/* Top KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="surface-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-muted-theme">Unread Security Alerts</p>
            <p className="text-2xl font-extrabold font-mono text-primary-theme mt-1">{unreadCount}</p>
          </div>
          <span className={`p-3 rounded-xl ${unreadCount > 0 ? "badge-rose" : "badge-emerald"}`}>
            {unreadCount > 0 ? <ShieldAlert className="w-5 h-5" /> : <ShieldCheck className="w-5 h-5" />}
          </span>
        </div>

        <div className="surface-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-muted-theme">Password Changes Detected</p>
            <p className="text-2xl font-extrabold font-mono text-primary-theme mt-1">{passwordEvents}</p>
          </div>
          <span className="p-3 rounded-xl badge-amber">
            <KeyRound className="w-5 h-5" />
          </span>
        </div>

        <div className="surface-card rounded-2xl p-4 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-muted-theme">High / Critical Events</p>
            <p className="text-2xl font-extrabold font-mono text-primary-theme mt-1">{criticalEvents}</p>
          </div>
          <span className="p-3 rounded-xl badge-sky">
            <AlertTriangle className="w-5 h-5" />
          </span>
        </div>
      </div>

      {/* Silent Security Alerts Feed */}
      <div className="surface-card rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 surface-panel border-b theme-border flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-bold text-primary-theme">
              <ShieldAlert className="w-4 h-4 text-rose-500" />
              Super Admin Silent Security Monitor
            </div>
            <p className="text-[11px] text-muted-theme mt-0.5">
              Private to S. Admin only. Automatically captures admin password changes, failed logins, bill edits/deletions, and sheet changes without notifying admins.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="inline-flex rounded-lg surface-card border theme-border p-0.5">
              {(
                [
                  ["all", "All"],
                  ["unread", `Unread (${unreadCount})`],
                  ["password", "Passwords & Logins"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition ${
                    filter === key ? "btn-lime" : "text-secondary-theme hover:text-primary-theme"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {unreadCount > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg btn-peach text-xs cursor-pointer"
              >
                <CheckCheck className="w-3.5 h-3.5" /> Mark All Read
              </button>
            )}

            <button
              type="button"
              onClick={loadAlerts}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg btn-sky text-xs cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Refresh
            </button>
          </div>
        </div>

        <div className="divide-y theme-divider">
          {loading ? (
            <div className="py-12 text-center text-xs text-muted-theme">Loading security alerts...</div>
          ) : visible.length === 0 ? (
            <div className="py-12 text-center space-y-1">
              <CheckCircle2 className="w-8 h-8 mx-auto text-emerald-500 opacity-80" />
              <p className="text-sm font-bold text-primary-theme">All Clear</p>
              <p className="text-xs text-muted-theme">No security alerts match this filter.</p>
            </div>
          ) : (
            visible.map((alert) => (
              <div
                key={alert.id}
                className={`px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition ${
                  !alert.is_read ? "bg-rose-500/5" : ""
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${severityBadge(alert.severity)}`}>
                      {alert.severity}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold surface-panel text-secondary-theme border theme-border">
                      {alert.event_type}
                    </span>
                    {!alert.is_read && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold badge-rose">NEW</span>
                    )}
                    <span className="text-[11px] font-mono text-muted-theme">
                      {formatSLST(alert.created_at)}
                    </span>
                  </div>

                  <p className="text-sm font-bold text-primary-theme">{alert.title}</p>
                  <p className="text-xs text-secondary-theme">{alert.details}</p>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-theme pt-0.5">
                    <span>
                      Actor: <strong className="text-primary-theme">{alert.actor_name}</strong>{" "}
                      ({alert.actor_email || alert.actor_role})
                    </span>
                    {alert.ip_address && <span className="font-mono">IP: {alert.ip_address}</span>}
                    {alert.user_agent && <span>Device: {alert.user_agent}</span>}
                  </div>
                </div>

                {!alert.is_read && (
                  <button
                    type="button"
                    onClick={() => handleMarkRead(alert.id)}
                    className="shrink-0 px-3 py-1.5 rounded-lg surface-panel border theme-border text-xs font-semibold text-primary-theme hover:opacity-80 cursor-pointer"
                  >
                    Mark Read
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
