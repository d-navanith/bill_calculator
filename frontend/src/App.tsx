import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { Clock, Menu, ShieldAlert, X } from "lucide-react";
import { api, getStoredToken, setStoredToken } from "./api/client";
import { CalendarView } from "./components/CalendarView";
import { CategoryManagerModal } from "./components/CategoryManagerModal";
import { LoginView } from "./components/LoginView";
import { useToast } from "./components/ToastProvider";
import { UpdateView } from "./components/UpdateView";

const DashboardView = lazy(() =>
  import("./components/DashboardView").then((m) => ({ default: m.DashboardView }))
);
const HistoryView = lazy(() =>
  import("./components/HistoryView").then((m) => ({ default: m.HistoryView }))
);
const SecurityAlertsView = lazy(() =>
  import("./components/SecurityAlertsView").then((m) => ({ default: m.SecurityAlertsView }))
);
const SettingsView = lazy(() =>
  import("./components/SettingsView").then((m) => ({ default: m.SettingsView }))
);
const UserManageView = lazy(() =>
  import("./components/UserManageView").then((m) => ({ default: m.UserManageView }))
);

const IDLE_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes auto-logout for security
const IDLE_WARNING_MS = 14 * 60 * 1000; // Show 60-second countdown warning at 14 min
import type {
  AnalyticsSummary,
  Bill,
  CategoryItem,
  HealthStatus,
  SheetStatus,
  UserAccount,
} from "./types/bill";

type PageKey = "dashboard" | "update" | "calendar" | "users" | "security" | "history" | "settings";

const PAGE_TITLES: Record<PageKey, string> = {
  dashboard: "Dashboard",
  update: "Update",
  calendar: "Calendar",
  users: "User Manage",
  security: "Security Alerts",
  history: "History",
  settings: "Settings",
};

export default function App() {
  const toast = useToast();
  const [user, setUser] = useState<UserAccount | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  const [activePage, setActivePage] = useState<PageKey>("update");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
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
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [unreadAlerts, setUnreadAlerts] = useState(0);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [idleSecondsLeft, setIdleSecondsLeft] = useState<number | null>(null);
  const lastActivityRef = useRef<number>(Date.now());

  // Debounce search input (280ms) to prevent lag while typing
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchQuery), 280);
    return () => clearTimeout(t);
  }, [searchQuery]);

  // Automatic Inactivity Logout (15 min idle + 60s countdown warning)
  useEffect(() => {
    if (!user) {
      setIdleSecondsLeft(null);
      return;
    }
    lastActivityRef.current = Date.now();
    let lastTouch = 0;

    const markActive = () => {
      const nowMs = Date.now();
      if (nowMs - lastTouch < 2000) return;
      lastTouch = nowMs;
      lastActivityRef.current = nowMs;
      setIdleSecondsLeft((prev) => (prev !== null ? null : prev));
    };

    const triggerAutoLogout = () => {
      const token = getStoredToken();
      if (token) {
        fetch("/api/auth/logout", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ reason: "inactivity" }),
        }).catch(() => {});
      }
      setStoredToken(null);
      setUser(null);
      setMobileMenuOpen(false);
      setIdleSecondsLeft(null);
      setActivePage("update");
      setSessionNotice(
        "You were automatically logged out after 15 minutes of inactivity for security. Please sign in again."
      );
      toast.warning("Session Timed Out", "Signed out automatically due to inactivity.");
    };

    const checkIdle = () => {
      const elapsed = Date.now() - lastActivityRef.current;
      if (elapsed >= IDLE_TIMEOUT_MS) {
        triggerAutoLogout();
      } else if (elapsed >= IDLE_WARNING_MS) {
        const secs = Math.max(1, Math.ceil((IDLE_TIMEOUT_MS - elapsed) / 1000));
        setIdleSecondsLeft(secs);
      } else {
        setIdleSecondsLeft((prev) => (prev !== null ? null : prev));
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") checkIdle();
    };

    const events: (keyof WindowEventMap)[] = [
      "mousemove",
      "mousedown",
      "keydown",
      "scroll",
      "touchstart",
      "click",
    ];
    events.forEach((ev) => window.addEventListener(ev, markActive, { passive: true }));
    document.addEventListener("visibilitychange", onVisibility);
    const interval = setInterval(checkIdle, 1000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, markActive));
      document.removeEventListener("visibilitychange", onVisibility);
      clearInterval(interval);
    };
  }, [user, toast]);

  // Silent background polling for Super Admin Security Alerts ONLY
  useEffect(() => {
    if (!user || user.role !== "super_admin") {
      setUnreadAlerts(0);
      return;
    }
    let cancelled = false;
    const fetchAlerts = () => {
      api
        .listSecurityAlerts()
        .then((res) => {
          if (!cancelled) setUnreadAlerts(res.unread_count || 0);
        })
        .catch(() => {});
    };
    fetchAlerts();
    const timer = setInterval(fetchAlerts, 25000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [user]);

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

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileMenuOpen]);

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
          search: debouncedSearch,
        }),
        api.getAnalytics(selectedYear, null, "All"),
      ]);
      setBills(billRows);
      setAnalytics(summary);
    } finally {
      setLoadingBills(false);
    }
  }, [user, selectedYear, selectedMonth, selectedDay, categoryFilter, statusFilter, debouncedSearch]);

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
    const token = getStoredToken();
    if (token) {
      fetch("/api/auth/logout", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ reason: "manual" }),
      }).catch(() => {});
    }
    setStoredToken(null);
    setUser(null);
    setMobileMenuOpen(false);
    setIdleSecondsLeft(null);
    setSessionNotice(null);
    setActivePage("update");
    toast.info("Logged Out", "You have been signed out safely.");
  };

  const handleNavigate = (page: PageKey) => {
    setActivePage(page);
    setMobileMenuOpen(false);
  };

  const handleInlineUpdate = async (id: number, patch: Record<string, unknown>) => {
    try {
      await api.updateBill(id, patch);
      await refreshData();
      const field = Object.keys(patch)[0];
      toast.success("Bill Updated", `Updated ${field} to "${String(patch[field])}"`);
    } catch (err) {
      toast.error("Update Failed", err instanceof Error ? err.message : "Could not update bill");
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm("Delete this bill record permanently?")) return;
    try {
      await api.deleteBill(id);
      await refreshData();
      toast.warning("Bill Deleted", `Bill #${id} was permanently removed.`);
    } catch (err) {
      toast.error("Delete Failed", err instanceof Error ? err.message : "Could not delete bill");
    }
  };

  if (!authChecked) {
    return (
      <div className="min-h-dvh chrome-bar flex items-center justify-center text-sm text-muted-theme">
        Loading Bill Calculator...
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        sessionNotice={sessionNotice}
        onLogin={(u) => {
          setSessionNotice(null);
          lastActivityRef.current = Date.now();
          setUser(u);
        }}
      />
    );
  }

  const isSuperAdmin = user.role === "super_admin";

  const navItems: { key: PageKey; label: string; badge?: number }[] = isSuperAdmin
    ? [
        { key: "dashboard", label: "Dashboard" },
        { key: "update", label: "Update" },
        { key: "calendar", label: "Calendar" },
        { key: "users", label: "User Manage" },
        { key: "security", label: "Security Alerts", badge: unreadAlerts },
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

  const renderSidebarContent = () => (
    <>
      <nav className="py-6 space-y-1.5">
        {navItems.map((item) => {
          const active = activePage === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleNavigate(item.key)}
              className={`flex items-center justify-between w-full text-left px-6 py-3.5 text-[17px] font-bold transition cursor-pointer border-l-4 ${
                active
                  ? "border-[#2bb673] bg-emerald-500/10 text-[#2bb673]"
                  : "border-transparent text-primary-theme hover:bg-black/5 dark:hover:bg-white/5 hover:text-[#2bb673]"
              }`}
            >
              <span>{item.label}</span>
              {item.badge && item.badge > 0 ? (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-rose-500 text-white">
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
      </nav>

      <div>
        <div className="px-5 pb-5">
          <button
            type="button"
            onClick={handleLogout}
            className="w-full py-3 rounded-xl btn-coral text-sm uppercase tracking-wider cursor-pointer"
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
    </>
  );

  return (
    <div className="min-h-dvh flex flex-col">
      {/* Top Header Bar (Responsive Mobile + Desktop) */}
      <header className="sticky top-0 z-30 chrome-bar border-b px-4 sm:px-6 py-3.5 sm:py-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {/* Mobile Drawer Trigger */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={mobileMenuOpen}
            className="lg:hidden p-2 rounded-lg surface-panel border theme-border text-primary-theme cursor-pointer"
          >
            <Menu className="w-6 h-6" />
          </button>

          <button
            type="button"
            onClick={() => handleNavigate("dashboard")}
            className="flex items-center cursor-pointer"
            aria-label="Bill Calculator Home"
          >
            <img
              src="/logo.png"
              alt="Bill Calculator"
              className="h-10 sm:h-12 md:h-14 w-auto object-contain"
            />
          </button>
        </div>

        {/* Top-Right Security Alert Pill (S. Admin only) + Profile Pill */}
        <div className="flex items-center gap-2.5">
          {isSuperAdmin && unreadAlerts > 0 && (
            <button
              type="button"
              onClick={() => handleNavigate("security")}
              title="View Super Admin Security Alerts"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full badge-rose text-xs font-extrabold cursor-pointer hover:opacity-90 transition"
            >
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">{unreadAlerts} Security {unreadAlerts === 1 ? "Alert" : "Alerts"}</span>
              <span className="sm:hidden">{unreadAlerts}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => handleNavigate("settings")}
            className="inline-flex items-center gap-2.5 pl-2 pr-4 sm:pr-5 py-1.5 rounded-full surface-panel border theme-border hover:opacity-85 transition cursor-pointer max-w-[180px] sm:max-w-none"
          >
          {user.avatar_url ? (
            <img
              src={user.avatar_url}
              alt={user.full_name}
              className="w-8 h-8 rounded-full shrink-0 object-cover border theme-border"
            />
          ) : (
            <span
              className="w-8 h-8 rounded-full shrink-0 flex items-center justify-center text-xs font-bold text-white"
              style={{ backgroundColor: isSuperAdmin ? "#1f2937" : "var(--brand-emerald)" }}
            >
              {initials}
            </span>
          )}
          <span className="text-sm font-bold text-primary-theme truncate">{user.full_name}</span>
          </button>
        </div>
      </header>

      {/* Mobile Slide-Out Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full chrome-bar border-r flex flex-col justify-between shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3.5 border-b theme-border">
              <img
                src="/logo.png"
                alt="Bill Calculator"
                className="h-10 w-auto object-contain"
              />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-1.5 rounded-lg surface-panel text-primary-theme cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 flex flex-col justify-between overflow-y-auto">
              {renderSidebarContent()}
            </div>
          </aside>
        </div>
      )}

      {/* Main Layout: Desktop Left Sidebar + Full-Width Responsive Content Area */}
      <div className="flex-1 flex min-h-0">
        {/* Desktop Persistent Sidebar */}
        <aside className="hidden lg:flex w-60 shrink-0 chrome-bar border-r flex-col justify-between">
          {renderSidebarContent()}
        </aside>

        {/* Main Content */}
        <main className="flex-1 px-3 py-3 sm:px-5 sm:py-4 overflow-y-auto min-w-0">
          <div className="w-full space-y-4">
            <div className="text-[11px] text-muted-theme font-medium">
              Bill Calculator / {PAGE_TITLES[activePage]}
            </div>

            <Suspense
              fallback={
                <div className="py-16 text-center text-xs font-semibold text-muted-theme">
                  Loading view...
                </div>
              }
            >
              {activePage === "dashboard" && (
                <DashboardView
                  analytics={analytics}
                  categories={categories}
                  onSelectCategoryCard={(catName) => {
                    setCategoryFilter(catName);
                    setSelectedDay(null);
                    handleNavigate("calendar");
                  }}
                />
              )}

              {activePage === "update" && (
                <UpdateView
                  user={user}
                  categories={categories}
                  onBillSaved={refreshData}
                  onCategoryCreated={refreshCategories}
                  onGoToCalendar={() => handleNavigate("calendar")}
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
                  onGoToUpdate={() => handleNavigate("update")}
                  onOpenCategories={() => setCategoriesOpen(true)}
                />
              )}

              {activePage === "users" && isSuperAdmin && (
                <UserManageView currentUser={user} />
              )}

              {activePage === "security" && isSuperAdmin && (
                <SecurityAlertsView onAlertsChanged={setUnreadAlerts} />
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
            </Suspense>
          </div>
        </main>
      </div>

      <CategoryManagerModal
        open={categoriesOpen}
        categories={categories}
        onClose={() => setCategoriesOpen(false)}
        onChanged={refreshCategories}
      />

      {/* Inactivity Auto-Logout Countdown Modal */}
      {idleSecondsLeft !== null && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="surface-card rounded-2xl max-w-sm w-full p-6 space-y-4 border theme-border shadow-2xl text-center">
            <div className="w-12 h-12 rounded-full badge-amber mx-auto flex items-center justify-center">
              <Clock className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-extrabold text-primary-theme">Session Expiring Soon</h3>
              <p className="text-xs text-secondary-theme">
                For your security, you will be automatically logged out in{" "}
                <strong className="font-mono text-primary-theme">{idleSecondsLeft}s</strong> due to inactivity.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleLogout}
                className="py-2.5 rounded-xl btn-peach text-xs uppercase cursor-pointer"
              >
                Logout Now
              </button>
              <button
                type="button"
                onClick={() => {
                  lastActivityRef.current = Date.now();
                  setIdleSecondsLeft(null);
                }}
                className="py-2.5 rounded-xl btn-lime text-xs uppercase cursor-pointer"
              >
                Stay Logged In
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
