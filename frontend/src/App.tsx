import { useCallback, useEffect, useState } from "react";
import { api, getStoredToken, setStoredToken } from "./api/client";
import { CalendarView } from "./components/CalendarView";
import { CategoryManagerModal } from "./components/CategoryManagerModal";
import { DashboardView } from "./components/DashboardView";
import { HistoryView } from "./components/HistoryView";
import { LoginView } from "./components/LoginView";
import { SettingsView } from "./components/SettingsView";
import { UpdateView } from "./components/UpdateView";
import { UserManageView } from "./components/UserManageView";
import type {
  AnalyticsSummary,
  Bill,
  CategoryItem,
  HealthStatus,
  SheetStatus,
  UserAccount,
} from "./types/bill";

type PageKey = "dashboard" | "update" | "calendar" | "users" | "history" | "settings";

const PAGE_TITLES: Record<PageKey, string> = {
  dashboard: "Dashboard",
  update: "Update",
  calendar: "Calendar",
  users: "User Manage",
  history: "History",
  settings: "Settings",
};

export default function App() {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [activePage, setActivePage] = useState<PageKey>("update");
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [sheetStatus, setSheetStatus] = useState<SheetStatus | null>(null);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [loadingBills, setLoadingBills] = useState(false);

  const now = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth() + 1);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [searchQuery, setSearchQuery] = useState("");
  const [categoriesOpen, setCategoriesOpen] = useState(false);

  // Restore session on load
  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setAuthChecked(true);
      return;
    }
    api
      .getMe()
      .then((u) => setUser(u))
      .catch(() => setStoredToken(null))
      .finally(() => setAuthChecked(true));
  }, []);

  const refreshCategories = useCallback(async () => {
    try {
      setCategories(await api.listCategories());
    } catch {
      // ignore
    }
  }, []);

  const refreshData = useCallback(async () => {
    if (!user) return;
    setLoadingBills(true);
    try {
      const [billRows, summary] = await Promise.all([
        api.listBills({
          year: selectedYear,
          month: selectedMonth,
          day: selectedDay,
          category: categoryFilter,
          status: statusFilter,
          search: searchQuery,
        }),
        api.getAnalytics(selectedYear, null, "All"),
      ]);
      setBills(billRows);
      setAnalytics(summary);
    } finally {
      setLoadingBills(false);
    }
  }, [user, selectedYear, selectedMonth, selectedDay, categoryFilter, statusFilter, searchQuery]);

  useEffect(() => {
    if (!user) return;
    api.getHealth().then(setHealth).catch(() => {});
    api.getSheetStatus().then(setSheetStatus).catch(() => {});
    refreshCategories();
  }, [user, refreshCategories]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  const handleLogout = () => {
    setStoredToken(null);
    setUser(null);
    setActivePage("update");
  };

  const handleInlineUpdate = async (id: number, patch: Record<string, unknown>) => {
    await api.updateBill(id, patch);
    await refreshData();
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm("Delete this bill record permanently?")) return;
    await api.deleteBill(id);
    await refreshData();
  };

  if (!authChecked) {
    return (
      <div className="min-h-screen chrome-bar flex items-center justify-center text-sm text-muted-theme">
        Loading Bill Calculator...
      </div>
    );
  }

  if (!user) {
    return <LoginView onLogin={(u) => setUser(u)} />;
  }

  const isSuperAdmin = user.role === "super_admin";

  const navItems: { key: PageKey; label: string }[] = isSuperAdmin
    ? [
        { key: "dashboard", label: "Dashboard" },
        { key: "update", label: "Update" },
        { key: "calendar", label: "Calendar" },
        { key: "users", label: "User Manage" },
        { key: "history", label: "History" },
        { key: "settings", label: "Settings" },
      ]
    : [
        { key: "dashboard", label: "Dashboard" },
        { key: "update", label: "Update" },
        { key: "calendar", label: "Calendar" },
        { key: "settings", label: "Settings" },
      ];

  const initials = user.full_name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Header Bar (exact mockup chrome) */}
      <header className="chrome-bar border-b px-6 py-3 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setActivePage("dashboard")}
          className="text-xl font-extrabold tracking-tight cursor-pointer"
          style={{ color: "var(--brand-emerald)" }}
        >
          Bill Calculator
        </button>

        {/* Top-Right Rounded Profile Pill */}
        <button
          type="button"
          onClick={() => setActivePage("settings")}
          className="inline-flex items-center gap-2.5 pl-1.5 pr-4 py-1 rounded-full surface-panel border theme-border hover:opacity-85 transition cursor-pointer"
        >
          <span
            className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold text-white"
            style={{ backgroundColor: isSuperAdmin ? "#0f2544" : "var(--brand-emerald)" }}
          >
            {initials}
          </span>
          <span className="text-xs font-bold text-primary-theme">{user.full_name}</span>
        </button>
      </header>

      {/* Main Layout: Left Sidebar + Content Area */}
      <div className="flex-1 flex min-h-0">
        {/* Left Sidebar (exact mockup structure) */}
        <aside className="w-52 shrink-0 chrome-bar border-r flex flex-col justify-between">
          <nav className="px-6 pt-8 space-y-5">
            {navItems.map((item) => {
              const active = activePage === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActivePage(item.key)}
                  className={`block w-full text-left text-base font-bold transition cursor-pointer ${
                    active
                      ? "text-[#2bb673]"
                      : "text-primary-theme hover:text-[#2bb673]"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Bottom Logout + Version Footer */}
          <div>
            <div className="px-5 pb-5">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full py-2.5 rounded-xl btn-coral text-xs uppercase tracking-wider cursor-pointer"
              >
                LOGOUT
              </button>
            </div>
            <div
              className="border-t theme-border py-3.5 text-center text-xs font-bold tracking-wider"
              style={{ color: "var(--brand-teal)" }}
            >
              B 1.0.0 - ALPHA
            </div>
          </div>
        </aside>

        {/* Right Main Content */}
        <main className="flex-1 p-6 overflow-y-auto">
          <div className="max-w-6xl mx-auto space-y-4">
            {/* Breadcrumb (exact mockup style) */}
            <div className="text-[11px] text-muted-theme font-medium">
              Bill Calculator / {PAGE_TITLES[activePage]}
            </div>

            {activePage === "dashboard" && (
              <DashboardView
                analytics={analytics}
                categories={categories}
                onSelectCategoryCard={(catName) => {
                  setCategoryFilter(catName);
                  setSelectedDay(null);
                  setActivePage("calendar");
                }}
              />
            )}

            {activePage === "update" && (
              <UpdateView
                user={user}
                categories={categories}
                onBillSaved={refreshData}
                onCategoryCreated={refreshCategories}
              />
            )}

            {activePage === "calendar" && (
              <CalendarView
                bills={bills}
                categories={categories}
                analytics={analytics}
                sheetStatus={sheetStatus}
                loading={loadingBills}
                selectedYear={selectedYear}
                selectedMonth={selectedMonth}
                selectedDay={selectedDay}
                categoryFilter={categoryFilter}
                statusFilter={statusFilter}
                searchQuery={searchQuery}
                onYearMonthChange={(y, m) => {
                  setSelectedYear(y);
                  setSelectedMonth(m);
                }}
                onDaySelect={setSelectedDay}
                onCategoryChange={setCategoryFilter}
                onStatusChange={setStatusFilter}
                onSearchChange={setSearchQuery}
                onInlineUpdate={handleInlineUpdate}
                onDelete={handleDelete}
                onGoToUpdate={() => setActivePage("update")}
                onOpenCategories={() => setCategoriesOpen(true)}
              />
            )}

            {activePage === "users" && isSuperAdmin && (
              <UserManageView currentUser={user} />
            )}

            {activePage === "history" && isSuperAdmin && <HistoryView />}

            {activePage === "settings" && (
              <SettingsView
                user={user}
                health={health}
                categories={categories}
                onProfileUpdated={setUser}
                onOpenCategories={() => setCategoriesOpen(true)}
                onBillsUpdated={refreshData}
              />
            )}
          </div>
        </main>
      </div>

      <CategoryManagerModal
        open={categoriesOpen}
        categories={categories}
        onClose={() => setCategoriesOpen(false)}
        onChanged={refreshCategories}
      />
    </div>
  );
}
