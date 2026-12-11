import { ExternalLink, FileDown, Plus, Search, Tag, Trash2 } from "lucide-react";
import {
  BILL_STATUSES,
  CATEGORY_COLORS,
  DECISION_OPTIONS,
  formatLKR,
  formatSLST,
  type AnalyticsSummary,
  type Bill,
  type CategoryItem,
} from "../types/bill";

const MONTHS = [
  { num: null, label: "All Months" },
  { num: 1, label: "Jan" },
  { num: 2, label: "Feb" },
  { num: 3, label: "Mar" },
  { num: 4, label: "Apr" },
  { num: 5, label: "May" },
  { num: 6, label: "Jun" },
  { num: 7, label: "Jul" },
  { num: 8, label: "Aug" },
  { num: 9, label: "Sep" },
  { num: 10, label: "Oct" },
  { num: 11, label: "Nov" },
  { num: 12, label: "Dec" },
];

interface WebSheetProps {
  bills: Bill[];
  categories: CategoryItem[];
  analytics: AnalyticsSummary | null;
  loading: boolean;
  selectedYear: number;
  selectedMonth: number | null;
  categoryFilter: string;
  statusFilter: string;
  searchQuery: string;
  onYearChange: (year: number) => void;
  onMonthChange: (month: number | null) => void;
  onCategoryChange: (cat: string) => void;
  onStatusChange: (status: string) => void;
  onSearchChange: (q: string) => void;
  onInlineUpdate: (id: number, patch: Record<string, unknown>) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
  onOpenUpload: () => void;
  onOpenCategories: () => void;
}

function statusPillClass(status: string): string {
  switch (status) {
    case "Paid":
      return "bg-emerald-700 text-white";
    case "Verified":
      return "bg-sky-700 text-white";
    case "Rejected":
      return "bg-rose-700 text-white";
    default:
      return "bg-amber-600 text-white";
  }
}

function decisionCellClass(decision: string): string {
  switch (decision) {
    case "Approve":
      return "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-semibold";
    case "Reject":
      return "bg-rose-500/20 text-rose-700 dark:text-rose-300 font-semibold";
    case "Hold":
      return "bg-amber-500/20 text-amber-700 dark:text-amber-300 font-semibold";
    default:
      return "text-secondary-theme";
  }
}

export function WebSheet({
  bills,
  categories,
  analytics,
  loading,
  selectedYear,
  selectedMonth,
  categoryFilter,
  statusFilter,
  searchQuery,
  onYearChange,
  onMonthChange,
  onCategoryChange,
  onStatusChange,
  onSearchChange,
  onInlineUpdate,
  onDelete,
  onOpenUpload,
  onOpenCategories,
}: WebSheetProps) {
  const activeMonthLabel =
    selectedMonth === null
      ? `ALL MONTHS ${selectedYear}`
      : `${MONTHS.find((m) => m.num === selectedMonth)?.label.toUpperCase()} ${selectedYear}`;

  const kpis = analytics?.kpis;
  const csvUrl = `/api/bills/export/csv?year=${selectedYear}${selectedMonth ? `&month=${selectedMonth}` : ""}`;

  const categoryColorMap = new Map(categories.map((c) => [c.name, c.color]));

  return (
    <div className="surface-card shadow-sm rounded-lg overflow-hidden flex flex-col">
      {/* Row 1: Top Dark Navy Sheet Banner */}
      <div className="bg-[#0f2544] text-white px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="text-sm font-bold tracking-wider uppercase">
            BILL &amp; EXPENSE LOG — {activeMonthLabel}
          </span>
          <span className="text-xs bg-white/15 px-2 py-0.5 rounded font-medium">
            LKR · Asia/Colombo
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenCategories}
            className="inline-flex items-center gap-1.5 bg-white/15 hover:bg-white/25 text-white text-xs font-medium px-3 py-1.5 rounded transition cursor-pointer"
          >
            <Tag className="w-3.5 h-3.5" />
            Categories
          </button>
          <button
            type="button"
            onClick={onOpenUpload}
            className="inline-flex items-center gap-1.5 bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-semibold px-3 py-1.5 rounded transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Upload / Add Bill
          </button>
          <a
            href={csvUrl}
            className="inline-flex items-center gap-1.5 bg-white/15 hover:bg-white/25 text-white text-xs font-medium px-3 py-1.5 rounded transition"
          >
            <FileDown className="w-3.5 h-3.5" />
            Export CSV
          </a>
        </div>
      </div>

      {/* Row 2: KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 border-b theme-border kpi-strip text-xs">
        <div className="px-3 py-2 border-r theme-border flex items-center justify-between">
          <span className="font-semibold text-secondary-theme">Total Bills</span>
          <span className="text-sm font-bold text-primary-theme">{kpis?.total_bills ?? bills.length}</span>
        </div>
        <div className="px-3 py-2 border-r theme-border flex items-center justify-between">
          <span className="font-semibold text-secondary-theme">Total Spend</span>
          <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
            {formatLKR(kpis?.total_spend_lkr ?? 0)}
          </span>
        </div>
        <div className="px-3 py-2 border-r theme-border flex items-center justify-between">
          <span className="font-semibold text-secondary-theme">Pending Review</span>
          <span className="text-sm font-bold text-amber-600 dark:text-amber-400">
            {kpis?.pending_review ?? 0}
          </span>
        </div>
        <div className="px-3 py-2 border-r theme-border flex items-center justify-between">
          <span className="font-semibold text-secondary-theme">Verified</span>
          <span className="text-sm font-bold text-sky-600 dark:text-sky-400">
            {kpis?.verified ?? 0}
          </span>
        </div>
        <div className="px-3 py-2 border-r theme-border flex items-center justify-between">
          <span className="font-semibold text-secondary-theme">Paid</span>
          <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
            {kpis?.paid ?? 0}
          </span>
        </div>
        <div className="px-3 py-2 flex items-center justify-between gap-2">
          <span className="font-semibold text-secondary-theme shrink-0">Top Vendor</span>
          <span className="font-bold text-primary-theme truncate" title={kpis?.top_vendor ?? "—"}>
            {kpis?.top_vendor ?? "—"}
          </span>
        </div>
      </div>

      {/* Quick Category Selector Chips */}
      <div className="px-3 py-2 surface-subtle border-b theme-border flex items-center gap-1.5 overflow-x-auto text-xs">
        <span className="text-[11px] font-semibold text-muted-theme uppercase tracking-wide mr-1 shrink-0">
          Category:
        </span>
        <button
          type="button"
          onClick={() => onCategoryChange("All")}
          className={`px-2.5 py-1 rounded-full font-semibold transition whitespace-nowrap cursor-pointer border ${
            categoryFilter === "All"
              ? "bg-[#0f2544] text-white border-[#0f2544]"
              : "theme-input hover:opacity-80"
          }`}
        >
          All Categories
        </button>
        {categories.map((cat) => {
          const active = categoryFilter === cat.name;
          const dot = CATEGORY_COLORS[cat.color]?.dot ?? "bg-slate-500";
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onCategoryChange(cat.name)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium transition whitespace-nowrap cursor-pointer border ${
                active
                  ? "bg-[#0f2544] text-white border-[#0f2544]"
                  : "theme-input hover:opacity-85"
              }`}
            >
              <span className={`w-2 h-2 rounded-full ${dot}`} />
              {cat.name}
            </button>
          );
        })}
        <button
          type="button"
          onClick={onOpenCategories}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-semibold text-sky-600 dark:text-sky-400 hover:underline whitespace-nowrap cursor-pointer ml-1"
        >
          <Plus className="w-3 h-3" /> New Category
        </button>
      </div>

      {/* Search & Status Filter Toolbar */}
      <div className="px-3 py-2 surface-subtle border-b theme-border flex flex-wrap items-center gap-2 text-xs">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="w-3.5 h-3.5 text-muted-theme absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search vendor, invoice, item, checker..."
            aria-label="Search bills"
            className="w-full pl-8 pr-3 py-1.5 theme-input rounded focus:outline-none focus:ring-2 focus:ring-sky-500"
          />
        </div>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => onStatusChange(e.target.value)}
          className="px-2.5 py-1.5 theme-input rounded focus:outline-none focus:ring-2 focus:ring-sky-500"
        >
          <option value="All">All Statuses</option>
          {BILL_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          aria-label="Select year"
          value={selectedYear}
          onChange={(e) => onYearChange(Number(e.target.value))}
          className="px-2.5 py-1.5 theme-input rounded focus:outline-none focus:ring-2 focus:ring-sky-500"
        >
          {[2024, 2025, 2026, 2027].map((y) => (
            <option key={y} value={y}>
              Year: {y}
            </option>
          ))}
        </select>
      </div>

      {/* Main Scrollable Web Sheet Table */}
      <div
        tabIndex={0}
        role="region"
        aria-label="Company Bill Log Web Sheet"
        className="sheet-wrapper"
      >
        <table className="sheet-table text-xs border-collapse">
          <thead>
            <tr className="bg-[#0f2544] text-white text-left">
              <th className="px-2.5 py-2.5 border-r border-slate-600 font-semibold w-10 text-center">No</th>
              <th className="px-2.5 py-2.5 border-r border-slate-600 font-semibold whitespace-nowrap">
                Entry Date &amp; Time
              </th>
              <th className="px-2.5 py-2.5 border-r border-slate-600 font-semibold whitespace-nowrap">
                Bill Date
              </th>
              <th className="px-2.5 py-2.5 border-r border-slate-600 font-semibold whitespace-nowrap">
                Invoice / Bill No
              </th>
              <th className="px-2.5 py-2.5 border-r border-slate-600 font-semibold whitespace-nowrap">
                Category
              </th>
              <th className="px-2.5 py-2.5 border-r border-slate-600 font-semibold whitespace-nowrap">
                Vendor / Company
              </th>
              <th className="px-2.5 py-2.5 border-r border-slate-600 font-semibold whitespace-nowrap">
                Item / Description
              </th>
              <th className="px-2.5 py-2.5 border-r border-slate-600 font-semibold text-center">Qty</th>
              <th className="px-2.5 py-2.5 border-r border-slate-600 font-semibold text-right whitespace-nowrap">
                Subtotal (LKR)
              </th>
              <th className="px-2.5 py-2.5 border-r border-slate-600 font-semibold text-right whitespace-nowrap">
                Tax (LKR)
              </th>
              <th className="px-2.5 py-2.5 border-r border-slate-600 font-semibold text-right whitespace-nowrap">
                Total Cost (LKR)
              </th>
              <th className="px-2.5 py-2.5 border-r border-slate-600 font-semibold whitespace-nowrap">
                Status
              </th>
              <th className="px-2.5 py-2.5 border-r border-slate-600 font-semibold whitespace-nowrap">
                Bill File Link
              </th>
              <th className="px-2.5 py-2.5 border-r border-slate-600 font-semibold whitespace-nowrap">
                Checker
              </th>
              <th className="px-2.5 py-2.5 border-r border-slate-600 font-semibold whitespace-nowrap">
                Decision
              </th>
              <th className="px-2 py-2.5 font-semibold text-center">Del</th>
            </tr>
          </thead>

          <tbody className="divide-y theme-divider">
            {loading ? (
              <tr>
                <td colSpan={16} className="py-12 text-center text-muted-theme">
                  Loading bill sheet...
                </td>
              </tr>
            ) : bills.length === 0 ? (
              <tr>
                <td colSpan={16} className="py-14 text-center text-muted-theme">
                  <p className="font-medium text-primary-theme mb-1">
                    No bills recorded for this filter yet.
                  </p>
                  <p className="text-xs">
                    Click <strong>Upload / Add Bill</strong> above or run the{" "}
                    <strong>Playwright Automation</strong> tab to add bills automatically.
                  </p>
                </td>
              </tr>
            ) : (
              bills.map((bill, index) => {
                const catColor = categoryColorMap.get(bill.category) ?? "slate";
                const dot = CATEGORY_COLORS[catColor]?.dot ?? "bg-slate-500";
                return (
                  <tr key={bill.id} className="transition-colors">
                    <th
                      scope="row"
                      className="px-2.5 py-2 border-r theme-divider font-semibold text-muted-theme text-center"
                    >
                      {index + 1}
                    </th>
                    <td className="px-2.5 py-2 border-r theme-divider whitespace-nowrap font-mono text-[11px] text-muted-theme">
                      {formatSLST(bill.entry_timestamp)}
                    </td>
                    <td className="px-2.5 py-2 border-r theme-divider whitespace-nowrap text-secondary-theme">
                      {bill.bill_date || "—"}
                    </td>
                    <td className="px-2.5 py-2 border-r theme-divider whitespace-nowrap font-mono text-primary-theme">
                      {bill.invoice_number || "—"}
                    </td>
                    {/* Inline Category Selector per row */}
                    <td className="px-2 py-1.5 border-r theme-divider whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${dot}`} />
                        <select
                          aria-label={`Category for bill ${bill.id}`}
                          value={bill.category}
                          onChange={(e) => onInlineUpdate(bill.id, { category: e.target.value })}
                          className="theme-input px-1.5 py-0.5 rounded text-[11px] font-medium cursor-pointer outline-none"
                        >
                          {categories.map((c) => (
                            <option key={c.id} value={c.name}>
                              {c.name}
                            </option>
                          ))}
                          {!categoryColorMap.has(bill.category) && (
                            <option value={bill.category}>{bill.category}</option>
                          )}
                        </select>
                      </div>
                    </td>
                    <td className="px-2.5 py-2 border-r theme-divider font-semibold text-primary-theme whitespace-nowrap">
                      {bill.vendor_name}
                    </td>
                    <td
                      className="px-2.5 py-2 border-r theme-divider max-w-[240px] truncate text-secondary-theme"
                      title={bill.item_summary}
                    >
                      {bill.item_summary || "—"}
                    </td>
                    <td className="px-2.5 py-2 border-r theme-divider text-center text-secondary-theme">
                      {bill.quantity}
                    </td>
                    <td className="px-2.5 py-2 border-r theme-divider text-right font-mono whitespace-nowrap text-secondary-theme">
                      {Number(bill.subtotal).toLocaleString("en-LK", { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-2.5 py-2 border-r theme-divider text-right font-mono whitespace-nowrap text-muted-theme">
                      {Number(bill.tax_amount).toLocaleString("en-LK", { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-2.5 py-2 border-r theme-divider text-right font-mono font-bold whitespace-nowrap text-primary-theme">
                      {Number(bill.total_amount).toLocaleString("en-LK", { minimumFractionDigits: 2 })}
                    </td>
                    <td className="px-2 py-1.5 border-r theme-divider whitespace-nowrap">
                      <select
                        aria-label={`Status for bill ${bill.id}`}
                        value={bill.status}
                        onChange={(e) => onInlineUpdate(bill.id, { status: e.target.value })}
                        className={`px-2 py-1 rounded text-[11px] font-semibold cursor-pointer ${statusPillClass(bill.status)}`}
                      >
                        {BILL_STATUSES.map((s) => (
                          <option key={s} value={s} className="bg-slate-900 text-white">
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2.5 py-2 border-r theme-divider whitespace-nowrap">
                      {bill.file_url ? (
                        <a
                          href={bill.file_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline font-medium"
                        >
                          <ExternalLink className="w-3 h-3" />
                          {bill.storage_provider === "google_drive" ? "Drive Bill" : "View Bill"}
                        </a>
                      ) : (
                        <span className="text-muted-theme">No file</span>
                      )}
                    </td>
                    <td className="px-2 py-1.5 border-r theme-divider whitespace-nowrap">
                      <input
                        type="text"
                        defaultValue={bill.checker}
                        aria-label={`Checker for bill ${bill.id}`}
                        onBlur={(e) => {
                          const val = e.target.value.trim();
                          if (val && val !== bill.checker) {
                            onInlineUpdate(bill.id, { checker: val });
                          }
                        }}
                        className="w-28 px-1.5 py-0.5 text-xs bg-transparent focus:theme-input border border-transparent focus:border-sky-400 rounded outline-none text-primary-theme"
                      />
                    </td>
                    <td
                      className={`px-2 py-1.5 border-r theme-divider whitespace-nowrap ${decisionCellClass(bill.decision)}`}
                    >
                      <select
                        aria-label={`Decision for bill ${bill.id}`}
                        value={bill.decision}
                        onChange={(e) => onInlineUpdate(bill.id, { decision: e.target.value })}
                        className="bg-transparent text-xs font-semibold cursor-pointer outline-none"
                      >
                        {DECISION_OPTIONS.map((d) => (
                          <option key={d} value={d} className="bg-slate-900 text-white">
                            {d}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <button
                        type="button"
                        title="Delete bill"
                        onClick={() => onDelete(bill.id)}
                        className="text-muted-theme hover:text-rose-500 p-1 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Bottom Sheet Tabs */}
      <div
        className="border-t theme-border px-2 py-1 flex items-center gap-1 overflow-x-auto"
        style={{ backgroundColor: "var(--bg-tab-bar)" }}
      >
        {MONTHS.map((m) => {
          const active = selectedMonth === m.num;
          return (
            <button
              key={m.label}
              type="button"
              onClick={() => onMonthChange(m.num)}
              className={`px-3 py-1 text-xs font-semibold rounded-t border transition whitespace-nowrap cursor-pointer ${
                active
                  ? "surface-card border-b-transparent shadow-xs"
                  : "text-secondary-theme border-transparent hover:opacity-80"
              }`}
            >
              {m.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
