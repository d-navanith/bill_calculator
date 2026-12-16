import { Fragment, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  ExternalLink,
  FileDown,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Search,
  Tag,
  Trash2,
} from "lucide-react";
import { api } from "../api/client";
import { useToast } from "./ToastProvider";
import {
  BILL_STATUSES,
  CATEGORY_COLORS,
  DECISION_OPTIONS,
  formatLKR,
  formatSLST,
  type AnalyticsSummary,
  type Bill,
  type CategoryItem,
  type SheetStatus,
} from "../types/bill";

const MONTHS = [
  { num: null, label: "All" },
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
  sheetStatus: SheetStatus | null;
  loading: boolean;
  selectedYear: number;
  selectedMonth: number | null;
  selectedDay?: string | null;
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
      return "badge-emerald";
    case "Verified":
      return "badge-sky";
    case "Rejected":
      return "badge-rose";
    default:
      return "badge-amber";
  }
}

function decisionPillClass(decision: string): string {
  switch (decision) {
    case "Approve":
      return "badge-emerald";
    case "Reject":
      return "badge-rose";
    case "Hold":
      return "badge-amber";
    default:
      return "surface-panel text-secondary-theme border theme-border";
  }
}

export function WebSheet({
  bills,
  categories,
  sheetStatus,
  loading,
  selectedYear,
  selectedMonth,
  selectedDay,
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
  const toast = useToast();
  const [syncing, setSyncing] = useState(false);
  const [copiedFormulas, setCopiedFormulas] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});

  const toggleExpand = (id: number) =>
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));

  const activeMonthLabel = selectedDay
    ? selectedDay
    : selectedMonth === null
    ? `All Months ${selectedYear}`
    : `${MONTHS.find((m) => m.num === selectedMonth)?.label} ${selectedYear}`;

  const csvUrl = `/api/bills/export/csv?year=${selectedYear}${selectedMonth ? `&month=${selectedMonth}` : ""}`;
  const categoryColorMap = new Map(categories.map((c) => [c.name, c.color]));

  const visibleSubtotal = bills.reduce((sum, b) => sum + Number(b.subtotal || 0), 0);
  const visibleTax = bills.reduce((sum, b) => sum + Number(b.tax_amount || 0), 0);
  const visibleTotal = bills.reduce((sum, b) => sum + Number(b.total_amount || 0), 0);

  const handleSyncSheet = async () => {
    setSyncing(true);
    setSyncNotice(null);
    try {
      const res = await api.syncGoogleSheet();
      const msg = res.synced
        ? res.message || "Synced to Google Sheet!"
        : res.error || "Could not sync to Google Sheet.";
      setSyncNotice({ ok: res.synced, text: msg });
      if (res.synced) toast.success("Google Sheet Synced", msg);
      else toast.warning("Google Sheet Sync Notice", msg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sync error";
      setSyncNotice({ ok: false, text: msg });
      toast.error("Sync Failed", msg);
    } finally {
      setSyncing(false);
    }
  };

  const handleCopyFormulas = async () => {
    try {
      const tsv = await api.getFormulasTsv();
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(tsv);
      } else {
        const ta = document.createElement("textarea");
        ta.value = tsv;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      setCopiedFormulas(true);
      toast.success("Formulas Copied!", "Open your Google Sheet, click A1, and press Ctrl+V.");
      setSyncNotice({
        ok: true,
        text: "Copied sheet with live formulas (=SUM, =COUNTIF, =I5+J5). Open your Google Sheet, click A1, and press Ctrl+V.",
      });
      setTimeout(() => setCopiedFormulas(false), 3000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Copy failed";
      setSyncNotice({ ok: false, text: msg });
      toast.error("Copy Failed", msg);
    }
  };

  return (
    <div className="surface-card rounded-2xl overflow-hidden flex flex-col shadow-xs">
      {/* Bar 1: Clean Title + Live Summary + Primary Actions */}
      <div className="px-4 sm:px-5 py-3.5 surface-panel border-b theme-border flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="text-sm sm:text-base font-extrabold text-primary-theme">
            Bill Sheet — {activeMonthLabel}
          </h3>
          <span className="px-2.5 py-0.5 rounded-full text-xs font-bold badge-emerald font-mono">
            {bills.length} {bills.length === 1 ? "bill" : "bills"} · {formatLKR(visibleTotal)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenUpload}
            className="inline-flex items-center gap-1.5 btn-lime text-xs px-3.5 py-2 rounded-xl cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Upload Bill
          </button>

          {sheetStatus?.sheet_url && (
            <>
              <a
                href={sheetStatus.sheet_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 btn-sky text-xs px-3.5 py-2 rounded-xl"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Open Sheet
              </a>
              <button
                type="button"
                disabled={syncing}
                onClick={handleSyncSheet}
                title="Sync PostgreSQL bills to Google Sheet"
                className="inline-flex items-center gap-1.5 surface-card hover:opacity-85 text-xs font-semibold px-3 py-2 rounded-xl cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
                <span className="hidden sm:inline">{syncing ? "Syncing..." : "Sync"}</span>
              </button>
              <button
                type="button"
                onClick={handleCopyFormulas}
                title="Copy with Google Sheets formulas"
                className="inline-flex items-center gap-1.5 surface-card hover:opacity-85 text-xs font-semibold px-3 py-2 rounded-xl cursor-pointer"
              >
                {copiedFormulas ? (
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                ) : (
                  <ClipboardCopy className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">{copiedFormulas ? "Copied!" : "Formulas"}</span>
              </button>
            </>
          )}

          <a
            href={csvUrl}
            title="Download CSV"
            className="inline-flex items-center gap-1.5 surface-card hover:opacity-85 text-xs font-semibold px-3 py-2 rounded-xl"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">CSV</span>
          </a>
        </div>
      </div>

      {/* Sync Notification */}
      {syncNotice && (
        <div
          className={`px-4 py-2 text-xs flex items-center justify-between gap-3 border-b theme-border ${
            syncNotice.ok
              ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300"
              : "bg-amber-500/15 text-amber-900 dark:text-amber-300"
          }`}
        >
          <span>{syncNotice.text}</span>
          <button
            type="button"
            onClick={() => setSyncNotice(null)}
            className="font-bold opacity-75 hover:opacity-100 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Bar 2: Single Unified Search + Category + Status + Year Filter Bar */}
      <div className="px-4 sm:px-5 py-3 border-b theme-border flex flex-wrap items-center gap-2.5 text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-muted-theme absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search vendor, invoice, item, checker..."
            aria-label="Search bills"
            className="w-full pl-9 pr-3 py-2 rounded-xl soft-input"
          />
        </div>

        <select
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => onCategoryChange(e.target.value)}
          className="px-3 py-2 rounded-xl soft-input font-semibold"
        >
          <option value="All">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => onStatusChange(e.target.value)}
          className="px-3 py-2 rounded-xl soft-input font-semibold"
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
          className="px-3 py-2 rounded-xl soft-input font-semibold"
        >
          {[2024, 2025, 2026, 2027].map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>

        {(categoryFilter !== "All" || statusFilter !== "All" || searchQuery.trim() !== "") && (
          <button
            type="button"
            onClick={() => {
              onCategoryChange("All");
              onStatusChange("All");
              onSearchChange("");
            }}
            className="px-3 py-2 rounded-xl btn-peach text-xs cursor-pointer"
          >
            Clear Filters
          </button>
        )}

        <button
          type="button"
          onClick={onOpenCategories}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl surface-panel hover:opacity-85 font-semibold text-primary-theme cursor-pointer"
        >
          <Tag className="w-3.5 h-3.5 text-emerald-500" />
          Manage Categories
        </button>
      </div>

      {/* Mobile Card List (< md) */}
      <div className="md:hidden divide-y theme-divider">
        {loading ? (
          <div className="py-10 text-center text-xs text-muted-theme">Loading bills...</div>
        ) : bills.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-2">
            <p className="text-sm font-bold text-primary-theme">
              No bills found for {activeMonthLabel}
            </p>
            <p className="text-xs text-muted-theme">
              Click <strong>Upload Bill</strong> or pick another month tab below.
            </p>
          </div>
        ) : (
          bills.map((bill) => {
            const dot =
              CATEGORY_COLORS[categoryColorMap.get(bill.category) ?? "slate"]?.dot ??
              "bg-slate-500";
            return (
              <div key={bill.id} className="p-4 space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm text-primary-theme">{bill.vendor_name}</div>
                    <div className="text-muted-theme">
                      {bill.invoice_number || "No Invoice #"} · {bill.bill_date || "—"}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-extrabold text-sm text-emerald-600 dark:text-emerald-400">
                      {formatLKR(bill.total_amount)}
                    </div>
                    <div className="text-[10px] font-mono text-muted-theme">
                      Tax: {formatLKR(bill.tax_amount)}
                    </div>
                  </div>
                </div>

                <div className="text-secondary-theme">{bill.item_summary || "—"}</div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full surface-panel font-semibold">
                    <span className={`w-2 h-2 rounded-full ${dot}`} />
                    {bill.category}
                  </span>
                  <select
                    aria-label={`Status for bill ${bill.id}`}
                    value={bill.status}
                    onChange={(e) => onInlineUpdate(bill.id, { status: e.target.value })}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold cursor-pointer ${statusPillClass(bill.status)}`}
                  >
                    {BILL_STATUSES.map((s) => (
                      <option key={s} value={s} className="bg-white text-slate-900">
                        {s}
                      </option>
                    ))}
                  </select>
                  {bill.file_url && (
                    <a
                      href={bill.file_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full btn-sky text-[11px]"
                    >
                      <ExternalLink className="w-3 h-3" /> View Bill
                    </a>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Clean, Spacious Table (md+) */}
      <div
        tabIndex={0}
        role="region"
        aria-label="Company Bill Table"
        className="hidden md:block overflow-x-auto"
      >
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-[#1f2937] text-white text-left">
              <th className="px-4 py-3 font-semibold w-10 text-center">#</th>
              <th className="px-4 py-3 font-semibold whitespace-nowrap">Date &amp; Entry</th>
              <th className="px-4 py-3 font-semibold whitespace-nowrap">Vendor &amp; Invoice</th>
              <th className="px-4 py-3 font-semibold whitespace-nowrap">Category</th>
              <th className="px-4 py-3 font-semibold">Item / Description</th>
              <th className="px-4 py-3 font-semibold text-right whitespace-nowrap">
                Total Cost (LKR)
              </th>
              <th className="px-4 py-3 font-semibold whitespace-nowrap">Status</th>
              <th className="px-4 py-3 font-semibold whitespace-nowrap">Decision &amp; Checker</th>
              <th className="px-4 py-3 font-semibold text-center whitespace-nowrap">Bill</th>
            </tr>
          </thead>

          <tbody className="divide-y theme-divider">
            {loading ? (
              <tr>
                <td colSpan={9} className="py-12 text-center text-muted-theme">
                  Loading bills...
                </td>
              </tr>
            ) : bills.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-14 text-center">
                  <div className="space-y-1.5">
                    <p className="text-sm font-bold text-primary-theme">
                      No bills found for {activeMonthLabel}
                    </p>
                    <p className="text-xs text-muted-theme">
                      Click <strong>+ Upload Bill</strong> above or switch to <strong>All</strong> in
                      the month tabs below.
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              bills.map((bill, index) => {
                const catColor = categoryColorMap.get(bill.category) ?? "slate";
                const dot = CATEGORY_COLORS[catColor]?.dot ?? "bg-slate-500";
                const hasItems = Array.isArray(bill.line_items) && bill.line_items.length > 0;
                const isExpanded = Boolean(expandedIds[bill.id]);
                return (
                  <Fragment key={bill.id}>
                    <tr className="hover:bg-emerald-500/5 transition-colors">
                    <td className="px-4 py-3.5 text-center font-semibold text-muted-theme">
                      {index + 1}
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <div className="font-bold text-primary-theme">{bill.bill_date || "—"}</div>
                      <div className="text-[10px] font-mono text-muted-theme mt-0.5">
                        {formatSLST(bill.entry_timestamp)}
                      </div>
                    </td>

                    <td className="px-4 py-3.5">
                      <div className="font-bold text-primary-theme whitespace-nowrap">
                        {bill.vendor_name}
                      </div>
                      <div className="text-[11px] font-mono text-muted-theme mt-0.5">
                        {bill.invoice_number ? `#${bill.invoice_number}` : "No Invoice #"}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg surface-panel border theme-border">
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dot}`} />
                        <select
                          aria-label={`Category for bill ${bill.id}`}
                          value={bill.category}
                          onChange={(e) => onInlineUpdate(bill.id, { category: e.target.value })}
                          className="bg-transparent text-xs font-semibold text-primary-theme cursor-pointer outline-none"
                        >
                          {categories.map((c) => (
                            <option key={c.id} value={c.name} className="bg-white text-slate-900">
                              {c.name}
                            </option>
                          ))}
                          {!categoryColorMap.has(bill.category) && (
                            <option value={bill.category} className="bg-white text-slate-900">
                              {bill.category}
                            </option>
                          )}
                        </select>
                      </div>
                    </td>

                    <td className="px-4 py-3.5 max-w-[280px]">
                      <div
                        className="text-secondary-theme leading-snug line-clamp-2"
                        title={bill.item_summary}
                      >
                        {bill.item_summary || "—"}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full surface-panel text-muted-theme">
                          Total Qty: {bill.quantity}
                        </span>
                        {hasItems && (
                          <button
                            type="button"
                            onClick={() => toggleExpand(bill.id)}
                            className="inline-flex items-center gap-0.5 text-[10px] font-bold px-2 py-0.5 rounded-full badge-sky cursor-pointer hover:opacity-85"
                          >
                            {bill.line_items.length} {bill.line_items.length === 1 ? "item" : "items"}
                            {isExpanded ? (
                              <ChevronUp className="w-3 h-3" />
                            ) : (
                              <ChevronDown className="w-3 h-3" />
                            )}
                          </button>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="font-mono font-extrabold text-sm text-primary-theme">
                        {formatLKR(bill.total_amount)}
                      </div>
                      <div className="text-[10px] font-mono text-muted-theme mt-0.5">
                        Sub {Number(bill.subtotal).toLocaleString("en-LK", { minimumFractionDigits: 2 })} ·
                        Tax {Number(bill.tax_amount).toLocaleString("en-LK", { minimumFractionDigits: 2 })}
                      </div>
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <select
                        aria-label={`Status for bill ${bill.id}`}
                        value={bill.status}
                        onChange={(e) => onInlineUpdate(bill.id, { status: e.target.value })}
                        className={`px-2.5 py-1.5 rounded-full text-[11px] font-bold cursor-pointer outline-none ${statusPillClass(bill.status)}`}
                      >
                        {BILL_STATUSES.map((s) => (
                          <option key={s} value={s} className="bg-white text-slate-900">
                            {s}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <div className="flex flex-col gap-1">
                        <select
                          aria-label={`Decision for bill ${bill.id}`}
                          value={bill.decision}
                          onChange={(e) => onInlineUpdate(bill.id, { decision: e.target.value })}
                          className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer outline-none w-fit ${decisionPillClass(bill.decision)}`}
                        >
                          {DECISION_OPTIONS.map((d) => (
                            <option key={d} value={d} className="bg-white text-slate-900">
                              {d}
                            </option>
                          ))}
                        </select>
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
                          className="w-24 text-[11px] text-muted-theme bg-transparent focus:soft-input px-1 rounded outline-none"
                        />
                      </div>
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap text-center">
                      <div className="inline-flex items-center gap-1.5">
                        {bill.file_url ? (
                          <a
                            href={bill.file_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg btn-sky text-[11px]"
                          >
                            <ExternalLink className="w-3 h-3" />
                            View
                          </a>
                        ) : (
                          <span className="text-muted-theme text-[11px]">—</span>
                        )}
                        <button
                          type="button"
                          title="Delete bill"
                          onClick={() => onDelete(bill.id)}
                          className="p-1.5 rounded-lg text-muted-theme hover:text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                  {hasItems && isExpanded && (
                    <tr className="surface-panel">
                      <td colSpan={9} className="px-6 py-3">
                        <div className="surface-card rounded-xl p-3 border theme-border">
                          <div className="flex items-center justify-between mb-2">
                            <span className="text-[11px] font-bold text-primary-theme">
                              Itemized Breakdown — {bill.vendor_name} ({bill.line_items.length} items · Total Qty: {bill.quantity})
                            </span>
                            <span className="text-[11px] font-mono text-muted-theme">
                              Sub {formatLKR(bill.subtotal)} + Tax {formatLKR(bill.tax_amount)} = {formatLKR(bill.total_amount)}
                            </span>
                          </div>
                          <table className="w-full text-[11px] border-collapse">
                            <thead>
                              <tr className="text-left text-muted-theme border-b theme-border">
                                <th className="py-1.5 pr-3 font-semibold">#</th>
                                <th className="py-1.5 pr-3 font-semibold">Item / Description</th>
                                <th className="py-1.5 px-3 font-semibold text-right">Qty</th>
                                <th className="py-1.5 px-3 font-semibold text-right">Rate (LKR)</th>
                                <th className="py-1.5 pl-3 font-semibold text-right">Amount (LKR)</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y theme-divider">
                              {bill.line_items.map((it, i) => (
                                <tr key={i}>
                                  <td className="py-1.5 pr-3 text-muted-theme font-mono">{i + 1}</td>
                                  <td className="py-1.5 pr-3 font-semibold text-primary-theme">{it.description}</td>
                                  <td className="py-1.5 px-3 text-right font-mono text-secondary-theme">{it.quantity}</td>
                                  <td className="py-1.5 px-3 text-right font-mono text-secondary-theme">
                                    {Number(it.unit_price).toLocaleString("en-LK", { minimumFractionDigits: 2 })}
                                  </td>
                                  <td className="py-1.5 pl-3 text-right font-mono font-bold text-primary-theme">
                                    {formatLKR(it.line_total)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </td>
                    </tr>
                  )}
                  </Fragment>
                );
              })
            )}
          </tbody>

          {bills.length > 0 && (
            <tfoot>
              <tr className="badge-emerald border-t-2 border-[#2bb673]">
                <td
                  colSpan={5}
                  className="px-4 py-4 text-right font-extrabold uppercase tracking-wider text-xs"
                >
                  Grand Total ({bills.length} {bills.length === 1 ? "Bill" : "Bills"})
                </td>
                <td className="px-4 py-3.5 text-right whitespace-nowrap">
                  <div className="inline-block px-3.5 py-1.5 rounded-xl btn-lime font-mono font-extrabold text-base shadow-xs">
                    {formatLKR(visibleTotal)}
                  </div>
                  <div className="text-[11px] font-mono font-semibold mt-1 opacity-90">
                    Sub {formatLKR(visibleSubtotal)} · Tax {formatLKR(visibleTax)}
                  </div>
                </td>
                <td colSpan={3} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Bottom Month Switcher Pills */}
      <div className="surface-panel border-t theme-border px-3 py-2 flex items-center gap-1.5 overflow-x-auto">
        {MONTHS.map((m) => {
          const active = selectedMonth === m.num;
          return (
            <button
              key={m.label}
              type="button"
              onClick={() => onMonthChange(m.num)}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition whitespace-nowrap cursor-pointer ${
                active
                  ? "bg-[#2bb673] text-white shadow-xs"
                  : "text-secondary-theme hover:bg-black/5 dark:hover:bg-white/5"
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
