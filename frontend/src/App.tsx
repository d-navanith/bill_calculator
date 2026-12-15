import { useCallback, useEffect, useState } from "react";
import { BarChart3, Bot, Database, HardDrive, Sparkles, Table2 } from "lucide-react";
import { api } from "./api/client";
import { AnalyticsView } from "./components/AnalyticsView";
import { AutomationView } from "./components/AutomationView";
import { CategoryManagerModal } from "./components/CategoryManagerModal";
import { ThemeToggle } from "./components/ThemeToggle";
import { UploadModal } from "./components/UploadModal";
import { WebSheet } from "./components/WebSheet";
import type { AnalyticsSummary, Bill, CategoryItem, HealthStatus, SheetStatus } from "./types/bill";

type TabKey = "sheet" | "analytics" | "automation";

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>("sheet");
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [sheetStatus, setSheetStatus] = useState<SheetStatus | null>(null);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const [selectedYear, setSelectedYear] = useState<number>(new Date().getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number | null>(null);
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [categoriesOpen, setCategoriesOpen] = useState(false);

  const refreshCategories = useCallback(async () => {
    try {
      const cats = await api.listCategories();
      setCategories(cats);
    } catch {
      // ignore initial error if backend is still starting
    }
  }, []);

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
        api.getAnalytics(selectedYear, selectedMonth, categoryFilter),
      ]);
      setBills(billRows);
      setAnalytics(summary);
    } finally {
      setLoading(false);
    }
  }, [selectedYear, selectedMonth, categoryFilter, statusFilter, searchQuery]);

  useEffect(() => {
    api.getHealth().then(setHealth).catch(() => {});
    api.getSheetStatus().then(setSheetStatus).catch(() => {});
    refreshCategories();
  }, [refreshCategories]);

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
    <div className="min-h-screen flex flex-col">
      {/* Top Application Bar */}
      <header className="surface-card border-x-0 border-t-0 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#0f2544] text-white flex items-center justify-center font-bold text-sm">
            BC
          </div>
          <div>
            <h1 className="text-sm font-bold text-primary-theme leading-tight">
              Bill Calculator &amp; Bill Store System
            </h1>
            <p className="text-[11px] text-muted-theme">
              Sri Lanka (LKR) · AI Recognition + Web Sheet + Playwright Automation
            </p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="flex items-center gap-1 surface-subtle p-1 rounded-lg border theme-border">
          <button
            type="button"
            onClick={() => setActiveTab("sheet")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition cursor-pointer ${
              activeTab === "sheet"
                ? "bg-[#0f2544] text-white shadow-xs"
                : "text-secondary-theme hover:opacity-80"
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
                : "text-secondary-theme hover:opacity-80"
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
                : "text-secondary-theme hover:opacity-80"
            }`}
          >
            <Bot className="w-3.5 h-3.5" />
            Playwright Automation
          </button>
        </nav>

        {/* System Status Badges + System Theme Toggle */}
        <div className="flex items-center gap-2 flex-wrap">
          {health && (
            <div className="hidden xl:flex items-center gap-1.5 text-[11px]">
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded surface-subtle border theme-border text-secondary-theme">
                <Database className="w-3 h-3 text-sky-500" />
                {health.database === "postgresql" ? "PostgreSQL" : "SQLite (Dev)"}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded surface-subtle border theme-border text-secondary-theme">
                <HardDrive className="w-3 h-3 text-emerald-500" />
                {health.storage === "google_drive" ? "Google Drive" : "Local Vault"}
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded surface-subtle border theme-border text-secondary-theme">
                <Sparkles className="w-3 h-3 text-amber-500" />
                {health.gemini_ai_configured ? "Gemini AI Ready" : "AI Key Needed"}
              </span>
            </div>
          )}
          <ThemeToggle />
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 p-4 max-w-[1600px] w-full mx-auto">
        {activeTab === "sheet" && (
          <WebSheet
            bills={bills}
            categories={categories}
            analytics={analytics}
            sheetStatus={sheetStatus}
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
            onOpenCategories={() => setCategoriesOpen(true)}
          />
        )}

        {activeTab === "analytics" && (
          <AnalyticsView
            analytics={analytics}
            categories={categories}
            selectedYear={selectedYear}
            selectedMonth={selectedMonth}
            categoryFilter={categoryFilter}
            onYearChange={setSelectedYear}
            onMonthChange={setSelectedMonth}
            onCategoryChange={setCategoryFilter}
            onBillAdded={refreshData}
          />
        )}

        {activeTab === "automation" && <AutomationView onBillsUpdated={refreshData} />}
      </main>

      <UploadModal
        open={uploadOpen}
        categories={categories}
        onClose={() => setUploadOpen(false)}
        onSaved={refreshData}
        onCategoryCreated={refreshCategories}
      />

      <CategoryManagerModal
        open={categoriesOpen}
        categories={categories}
        onClose={() => setCategoriesOpen(false)}
        onChanged={refreshCategories}
      />
    </div>
  );
}
