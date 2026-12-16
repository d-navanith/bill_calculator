import { useEffect, useState } from "react";
import { Bot, CheckCircle2, Clock, Loader2, Play, XCircle } from "lucide-react";
import { api } from "../api/client";
import { formatSLST, type AutomationRun, type PortalInfo } from "../types/bill";
import { useToast } from "./ToastProvider";

interface AutomationViewProps {
  onBillsUpdated: () => Promise<void>;
}

export function AutomationView({ onBillsUpdated }: AutomationViewProps) {
  const toast = useToast();
  const [portals, setPortals] = useState<PortalInfo[]>([]);
  const [runs, setRuns] = useState<AutomationRun[]>([]);
  const [runningId, setRunningId] = useState<string | null>(null);

  const loadData = async () => {
    const [pRes, rRes] = await Promise.all([api.getPortals(), api.getAutomationRuns()]);
    setPortals(pRes.portals);
    setRuns(rRes);
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleRun = async (portalId: string) => {
    setRunningId(portalId);
    toast.info("Playwright Started", `Running automation for ${portalId}...`);
    try {
      const res = await api.runPortal(portalId);
      await Promise.all([loadData(), onBillsUpdated()]);
      if (res.status === "completed") {
        toast.success("Automation Completed", res.message || `Fetched ${res.bills_fetched} bill(s).`);
      } else {
        toast.warning("Automation Notice", res.message || "Portal run did not complete.");
      }
    } catch (err) {
      toast.error("Automation Error", err instanceof Error ? err.message : "Playwright run failed");
    } finally {
      setRunningId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="surface-card rounded-2xl overflow-hidden">
        <div className="bg-[#1f2937] text-white px-4 py-2.5 flex items-center gap-2 text-xs font-bold uppercase tracking-wider border-b-2 border-[#2bb673]">
          <Bot className="w-4 h-4 text-emerald-400" />
          Python Playwright Bill Automation Portals
        </div>
        <div className="p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
          {portals.map((p) => (
            <div
              key={p.portal_id}
              className="border theme-border rounded-lg p-4 flex items-center justify-between gap-3 surface-subtle"
            >
              <div>
                <div className="text-sm font-bold text-primary-theme">{p.display_name}</div>
                <div className="text-xs text-muted-theme mt-0.5">
                  ID: <code className="surface-card px-1 rounded">{p.portal_id}</code> ·{" "}
                  {p.status === "ready" ? (
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                      Ready to run
                    </span>
                  ) : (
                    <span className="text-amber-600 dark:text-amber-400 font-semibold">
                      Template (needs portal login)
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                disabled={runningId !== null}
                onClick={() => handleRun(p.portal_id)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl btn-lime text-xs disabled:opacity-50 cursor-pointer shrink-0"
              >
                {runningId === p.portal_id ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> Running...
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" /> Run Playwright
                  </>
                )}
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Automation Run Logs */}
      <div className="surface-card rounded-lg overflow-hidden">
        <div className="surface-subtle border-b theme-border px-4 py-2 text-xs font-bold text-secondary-theme uppercase">
          Recent Playwright Automation Runs
        </div>
        <div className="divide-y theme-divider">
          {runs.length === 0 ? (
            <div className="p-6 text-center text-xs text-muted-theme">
              No automation runs yet. Click <strong>Run Playwright</strong> on the demo CEB portal above to test end-to-end automated bill capture.
            </div>
          ) : (
            runs.map((r) => (
              <div key={r.id} className="px-4 py-3 flex items-center justify-between gap-4 text-xs">
                <div className="flex items-center gap-2.5">
                  {r.status === "completed" ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                  ) : r.status === "failed" ? (
                    <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
                  ) : (
                    <Clock className="w-4 h-4 text-amber-500 shrink-0" />
                  )}
                  <div>
                    <div className="font-semibold text-primary-theme">
                      {r.portal_name} · <span className="uppercase">{r.status}</span> ({r.bills_fetched} bill fetched)
                    </div>
                    <div className="text-secondary-theme">{r.message}</div>
                  </div>
                </div>
                <div className="text-[11px] font-mono text-muted-theme whitespace-nowrap">
                  {formatSLST(r.started_at)}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
