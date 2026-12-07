import { useCallback, useEffect, useState } from "react";
import { BarChart3, Bot, Database, HardDrive, Sparkles, Table2 } from "lucide-react";
import { api } from "./api/client";
import { AnalyticsView } from "./components/AnalyticsView";
import { AutomationView } from "./components/AutomationView";
import { UploadModal } from "./components/UploadModal";
import { WebSheet } from "./components/WebSheet";
import type { AnalyticsSummary, Bill, HealthStatus } from "./types/bill";

type TabKey = "sheet" | "analytics" | "automation";

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>("sheet");
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [bills, setBills] = useState<Bill[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);

  const refreshData = useCallback(async () => {
    setLoading(true);
    try {
      const [billRows, summary] = await Promise.all([
        api.listBills({
          year: selectedYear,
          month: selectedMonth,
          category: categoryFilter,
          status: statusFilter,
          search: searchQuery,
        }),
        api.getAnalytics(selectedYear, selectedMonth),
      ]);
      setBills(billRows);
      setAnalytics(summary);
    } finally {
      setLoading(false);
    }
  }, [selectedYear, selectedMonth, categoryFilter, statusFilter, searchQuery]);

  useEffect(() => {
    api.getHealth().then(setHealth).catch(() => {});
  }, []);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  const handleInlineUpdate = async (id: number, patch: Record<string, unknown>) => {
    await api.updateBill(id, patch);
    await refreshData();
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm("Delete this bill record permanently?")) return;
    await api.deleteBill(id);
    await refreshData();
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-100">
      {/* Top Application Bar */}
      <header className="bg-white border-b border-slate-300 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#0f2544] text-white flex items-center justify-center font-bold text-sm">
            BC
          </div>
          <div>
            <h1 className="text-sm font-bold text-slate-900 leading-tight">
              Bill Calculator &amp; Bill Store System
            </h1>
            <p className="text-[11px] text-slate-500">
              Sri Lanka (LKR) · AI Recognition + Web Sheet + Playwright Automation
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
          <button
            type="button"
            onClick={() => setActiveTab("sheet")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
              activeTab === "sheet"
                ? "bg-[#0f2544] text-white shadow-xs"
                : "text-slate-700 hover:bg-white"
            }`}
          >
            <Table2 className="w-3.5 h-3.5" />
            Web Sheet
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("analytics")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
              activeTab === "analytics"
                ? "bg-[#0f2544] text-white shadow-xs"
                : "text-slate-700 hover:bg-white"
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Bill Calculator &amp; Analytics
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("automation")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
              activeTab === "automation"
                ? "bg-[#0f2544] text-white shadow-xs"
                : "text-slate-700 hover:bg-white"
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            Playwright Automation
          </button>
        </nav>

        {/* Live System Status Badges */}
        {health && (
          <div className="flex items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 border border-slate-200 text-slate-700">
              <Database className="w-3 h-3 text-sky-700" />
              {health.database === "postgresql" ? "PostgreSQL" : "SQLite (Dev)"}
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 border border-slate-200 text-slate-700">
              <HardDrive className="w-3 h-3 text-emerald-700" />
              {health.storage === "google_drive" ? "Google Drive" : "Local Vault"}
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 border border-slate-200 text-slate-700">
              <Sparkles className="w-3 h-3 text-amber-600" />
              {health.gemini_ai_configured ? "Gemini AI Ready" : "AI Key Needed"}
            </span>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 p-4 max-w-[1600px] w-full mx-auto">
        {activeTab === "sheet" && (
          <WebSheet
            bills={bills}
            analytics={analytics}
            loading={loading}
            selectedYear={selectedYear}
            selectedMonth={selectedMonth}
            categoryFilter={categoryFilter}
            statusFilter={statusFilter}
            searchQuery={searchQuery}
            onYearChange={setSelectedYear}
            onMonthChange={setSelectedMonth}
            onCategoryChange={setCategoryFilter}
            onStatusChange={setStatusFilter}
            onSearchChange={setSearchQuery}
            onInlineUpdate={handleInlineUpdate}
            onDelete={handleDelete}
            onOpenUpload={() => setUploadOpen(true)}
          />
        )}

        {activeTab === "analytics" && <AnalyticsView analytics={analytics} />}

        {activeTab === "automation" && <AutomationView onBillsUpdated={refreshData} />}
      </main>

      <UploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onSaved={refreshData}
      />
    </div>
  );
}
