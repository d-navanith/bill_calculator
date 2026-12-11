import { useState } from "react";
import {
  Building2,
  Calculator,
  CheckCircle2,
  Layers,
  Package,
  Plus,
  RotateCcw,
  TrendingUp,
} from "lucide-react";
import { api } from "../api/client";
import {
  CATEGORY_COLORS,
  formatLKR,
  type AnalyticsSummary,
  type CategoryItem,
} from "../types/bill";

const MONTHS = [
  { num: null, label: "All Months" },
  { num: 1, label: "January" },
  { num: 2, label: "February" },
  { num: 3, label: "March" },
  { num: 4, label: "April" },
  { num: 5, label: "May" },
  { num: 6, label: "June" },
  { num: 7, label: "July" },
  { num: 8, label: "August" },
  { num: 9, label: "September" },
  { num: 10, label: "October" },
  { num: 11, label: "November" },
  { num: 12, label: "December" },
];

const TAX_PRESETS = [
  { label: "0% (No Tax)", rate: 0 },
  { label: "2.5% SSCL", rate: 2.5 },
  { label: "18% VAT (SL)", rate: 18 },
  { label: "20.5% VAT+SSCL", rate: 20.5 },
];

interface AnalyticsViewProps {
  analytics: AnalyticsSummary | null;
  categories: CategoryItem[];
  selectedYear: number;
  selectedMonth: number | null;
  categoryFilter: string;
  onYearChange: (year: number) => void;
  onMonthChange: (month: number | null) => void;
  onCategoryChange: (cat: string) => void;
  onBillAdded: () => Promise<void>;
}

export function AnalyticsView({
  analytics,
  categories,
  selectedYear,
  selectedMonth,
  categoryFilter,
  onYearChange,
  onMonthChange,
  onCategoryChange,
  onBillAdded,
}: AnalyticsViewProps) {
  // Interactive LKR Bill & Tax Calculator state
  const [calcVendor, setCalcVendor] = useState("");
  const [calcCategory, setCalcCategory] = useState("Electricity Bill");
  const [calcItem, setCalcItem] = useState("");
  const [unitPrice, setUnitPrice] = useState("15000");
  const [qty, setQty] = useState("1");
  const [discountPct, setDiscountPct] = useState("0");
  const [taxPct, setTaxPct] = useState("18");
  const [splitCount, setSplitCount] = useState("1");
  const [savingCalc, setSavingCalc] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const numUnit = Math.max(0, Number(unitPrice) || 0);
  const numQty = Math.max(1, Math.floor(Number(qty) || 1));
  const numDiscPct = Math.min(100, Math.max(0, Number(discountPct) || 0));
  const numTaxPct = Math.max(0, Number(taxPct) || 0);
  const numSplit = Math.max(1, Math.floor(Number(splitCount) || 1));

  const rawSubtotal = numUnit * numQty;
  const discountVal = (rawSubtotal * numDiscPct) / 100;
  const taxableBase = rawSubtotal - discountVal;
  const taxVal = (taxableBase * numTaxPct) / 100;
  const grandTotal = taxableBase + taxVal;
  const perSplit = grandTotal / numSplit;

  const handleSaveCalculatedBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!calcVendor.trim() || grandTotal <= 0) return;
    setSavingCalc(true);
    setSavedMsg(null);
    try {
      await api.createBill({
        bill_date: new Date().toISOString().slice(0, 10),
        category: calcCategory,
        vendor_name: calcVendor.trim(),
        item_summary: calcItem.trim() || `${calcCategory} (${numQty}x)`,
        quantity: numQty,
        currency: "LKR",
        subtotal: Number(taxableBase.toFixed(2)),
        tax_amount: Number(taxVal.toFixed(2)),
        discount_amount: Number(discountVal.toFixed(2)),
        total_amount: Number(grandTotal.toFixed(2)),
        status: "Pending Review",
        decision: "Pending",
        checker: "Calculator Entry",
        source: "bill_calculator",
      });
      setCalcVendor("");
      setCalcItem("");
      setSavedMsg("Bill calculated & saved directly to your Web Sheet!");
      await onBillAdded();
      setTimeout(() => setSavedMsg(null), 4000);
    } finally {
      setSavingCalc(false);
    }
  };

  if (!analytics) {
    return (
      <div className="surface-card rounded-lg p-10 text-center text-sm text-muted-theme">
        Loading Bill Calculator analytics...
      </div>
    );
  }

  const { kpis, by_category, by_vendor, by_month, by_item } = analytics;
  const totalSpendSafe = Math.max(kpis.total_spend_lkr, 1);
  const maxCat = Math.max(...by_category.map((c) => c.total_lkr), 1);
  const maxVendor = Math.max(...by_vendor.map((v) => v.total_lkr), 1);

  return (
    <div className="space-y-4">
      {/* Live Period & Category Calculator Filter Bar */}
      <div className="surface-card rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <Calculator className="w-4 h-4 text-sky-500" />
          <span className="font-bold text-primary-theme uppercase tracking-wide">
            Bill Calculator Scope
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Calculator year"
            value={selectedYear}
            onChange={(e) => onYearChange(Number(e.target.value))}
            className="px-2.5 py-1.5 theme-input rounded outline-none focus:ring-2 focus:ring-sky-500"
          >
            {[2024, 2025, 2026, 2027].map((y) => (
              <option key={y} value={y}>
                Year: {y}
              </option>
            ))}
          </select>

          <select
            aria-label="Calculator month"
            value={selectedMonth ?? ""}
            onChange={(e) => onMonthChange(e.target.value ? Number(e.target.value) : null)}
            className="px-2.5 py-1.5 theme-input rounded outline-none focus:ring-2 focus:ring-sky-500"
          >
            {MONTHS.map((m) => (
              <option key={m.label} value={m.num ?? ""}>
                {m.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Calculator category"
            value={categoryFilter}
            onChange={(e) => onCategoryChange(e.target.value)}
            className="px-2.5 py-1.5 theme-input rounded outline-none focus:ring-2 focus:ring-sky-500"
          >
            <option value="All">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.name}>
                {c.name}
              </option>
            ))}
          </select>

          {(categoryFilter !== "All" || selectedMonth !== null) && (
            <button
              type="button"
              onClick={() => {
                onCategoryChange("All");
                onMonthChange(null);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border theme-border surface-subtle text-secondary-theme hover:opacity-80 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          )}
        </div>
      </div>

      {/* Top Calculator Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface-card rounded-lg p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-theme mb-1">
            <span>TOTAL COMPANY SPEND</span>
            <Calculator className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-primary-theme font-mono">
            {formatLKR(kpis.total_spend_lkr)}
          </div>
          <div className="text-xs text-muted-theme mt-1">
            Subtotal {formatLKR(kpis.total_subtotal_lkr)} · {kpis.total_bills} bill(s)
          </div>
        </div>

        <div className="surface-card rounded-lg p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-theme mb-1">
            <span>TOTAL TAX / VAT PAID</span>
            <TrendingUp className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-2xl font-bold text-primary-theme font-mono">
            {formatLKR(kpis.total_tax_lkr)}
          </div>
          <div className="text-xs text-muted-theme mt-1">
            Avg bill: {formatLKR(kpis.avg_bill_lkr)} (Max: {formatLKR(kpis.max_bill_lkr)})
          </div>
        </div>

        <div className="surface-card rounded-lg p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-theme mb-1">
            <span>TOP EXPENSE CATEGORY</span>
            <Layers className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-lg font-bold text-primary-theme truncate">{kpis.top_category}</div>
          <div className="text-xs text-muted-theme mt-1">
            {by_category.length} active categories in scope
          </div>
        </div>

        <div className="surface-card rounded-lg p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-theme mb-1">
            <span>TOP VENDOR / SUPPLIER</span>
            <Building2 className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-lg font-bold text-primary-theme truncate">{kpis.top_vendor}</div>
          <div className="text-xs text-muted-theme mt-1">{by_vendor.length} unique companies</div>
        </div>
      </div>

      {/* Interactive LKR Bill Cost, Tax (VAT/SSCL) & Split Calculator */}
      <div className="surface-card rounded-lg overflow-hidden">
        <div className="bg-[#0f2544] text-white px-4 py-2.5 flex items-center justify-between text-xs">
          <span className="font-bold uppercase tracking-wider flex items-center gap-2">
            <Calculator className="w-4 h-4 text-emerald-400" />
            Interactive LKR Bill, VAT/SSCL Tax &amp; Split Calculator
          </span>
          <span className="text-white/75 hidden sm:inline">
            Calculate any bill &amp; save directly to your Web Sheet
          </span>
        </div>

        <form
          onSubmit={handleSaveCalculatedBill}
          className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs"
        >
          {/* Left Inputs */}
          <div className="lg:col-span-8 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">
                  Vendor / Company *
                </label>
                <input
                  type="text"
                  required
                  value={calcVendor}
                  onChange={(e) => setCalcVendor(e.target.value)}
                  placeholder="e.g. CEB, Nanotek, Dialog"
                  className="w-full px-2.5 py-1.5 theme-input rounded outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">Category</label>
                <select
                  value={calcCategory}
                  onChange={(e) => setCalcCategory(e.target.value)}
                  className="w-full px-2.5 py-1.5 theme-input rounded outline-none focus:ring-2 focus:ring-sky-500"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">
                  Item / Bill Description
                </label>
                <input
                  type="text"
                  value={calcItem}
                  onChange={(e) => setCalcItem(e.target.value)}
                  placeholder="e.g. Dell Monitor 27-inch"
                  className="w-full px-2.5 py-1.5 theme-input rounded outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">
                  Unit Price (LKR)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                  className="w-full px-2.5 py-1.5 theme-input rounded font-mono outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">Quantity</label>
                <input
                  type="number"
                  min={1}
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="w-full px-2.5 py-1.5 theme-input rounded font-mono outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">Discount (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step="0.1"
                  value={discountPct}
                  onChange={(e) => setDiscountPct(e.target.value)}
                  className="w-full px-2.5 py-1.5 theme-input rounded font-mono outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">Tax / VAT (%)</label>
                <input
                  type="number"
                  min={0}
                  step="0.1"
                  value={taxPct}
                  onChange={(e) => setTaxPct(e.target.value)}
                  className="w-full px-2.5 py-1.5 theme-input rounded font-mono outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">
                  Split (Branches)
                </label>
                <input
                  type="number"
                  min={1}
                  value={splitCount}
                  onChange={(e) => setSplitCount(e.target.value)}
                  className="w-full px-2.5 py-1.5 theme-input rounded font-mono outline-none"
                />
              </div>
            </div>

            {/* Sri Lanka Tax Presets */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[11px] text-muted-theme font-semibold mr-1">
                Sri Lanka Tax Presets:
              </span>
              {TAX_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setTaxPct(String(p.rate))}
                  className={`px-2 py-1 rounded text-[11px] font-semibold border transition cursor-pointer ${
                    Number(taxPct) === p.rate
                      ? "bg-[#0f2544] text-white border-[#0f2544]"
                      : "theme-input hover:opacity-80"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {/* Right Live Calculation Output */}
          <div className="lg:col-span-4 kpi-strip border theme-border rounded-lg p-3.5 flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <div className="flex justify-between text-secondary-theme">
                <span>Raw Subtotal ({numQty}x)</span>
                <span className="font-mono">{formatLKR(rawSubtotal)}</span>
              </div>
              {discountVal > 0 && (
                <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                  <span>Discount ({numDiscPct}%)</span>
                  <span className="font-mono">- {formatLKR(discountVal)}</span>
                </div>
              )}
              <div className="flex justify-between text-secondary-theme">
                <span>Tax / VAT ({numTaxPct}%)</span>
                <span className="font-mono">+ {formatLKR(taxVal)}</span>
              </div>
              <div className="border-t theme-border pt-2 mt-1 flex justify-between items-baseline">
                <span className="font-bold text-primary-theme">GRAND TOTAL</span>
                <span className="text-lg font-bold font-mono text-primary-theme">
                  {formatLKR(grandTotal)}
                </span>
              </div>
              {numSplit > 1 && (
                <div className="flex justify-between text-[11px] text-sky-600 dark:text-sky-400 font-semibold">
                  <span>Per Branch / Unit (÷ {numSplit})</span>
                  <span className="font-mono">{formatLKR(perSplit)}</span>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <button
                type="submit"
                disabled={savingCalc || !calcVendor.trim() || grandTotal <= 0}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded font-semibold disabled:opacity-50 cursor-pointer transition"
              >
                <Plus className="w-3.5 h-3.5" />
                {savingCalc ? "Saving..." : "Save Calculated Bill to Web Sheet"}
              </button>
              {savedMsg && (
                <div className="flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{savedMsg}</span>
                </div>
              )}
            </div>
          </div>
        </form>
      </div>

      {/* Category & Vendor Breakdowns (Clickable Drill-Down) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="surface-card rounded-lg overflow-hidden">
          <div className="bg-[#0f2544] text-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider">
            Spend by Bill Category (Click to Filter)
          </div>
          <div className="p-4 space-y-3">
            {by_category.length === 0 ? (
              <p className="text-xs text-muted-theme">No bills recorded in this scope.</p>
            ) : (
              by_category.map((c) => {
                const barPct = Math.round((c.total_lkr / maxCat) * 100);
                const sharePct = ((c.total_lkr / totalSpendSafe) * 100).toFixed(1);
                const catColor = categories.find((cat) => cat.name === c.category)?.color ?? "sky";
                const dot = CATEGORY_COLORS[catColor]?.dot ?? "bg-sky-500";
                return (
                  <button
                    key={c.category}
                    type="button"
                    onClick={() =>
                      onCategoryChange(categoryFilter === c.category ? "All" : c.category)
                    }
                    className="w-full text-left space-y-1 group cursor-pointer"
                  >
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-primary-theme group-hover:underline inline-flex items-center gap-1.5">
                        <span className={`w-2 h-2 rounded-full ${dot}`} />
                        {c.category}{" "}
                        <span className="text-muted-theme font-normal">
                          ({c.count} · {sharePct}%)
                        </span>
                      </span>
                      <span className="font-mono font-bold text-primary-theme">
                        {formatLKR(c.total_lkr)}
                      </span>
                    </div>
                    <div className="h-2 surface-subtle rounded-full overflow-hidden">
                      <div
                        className="h-full bg-sky-500 rounded-full transition-all"
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="surface-card rounded-lg overflow-hidden">
          <div className="bg-[#0f2544] text-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider">
            Companies We Buy From — Vendor Leaderboard (LKR)
          </div>
          <div className="p-4 space-y-3">
            {by_vendor.length === 0 ? (
              <p className="text-xs text-muted-theme">No vendors recorded in this scope.</p>
            ) : (
              by_vendor.map((v) => {
                const barPct = Math.round((v.total_lkr / maxVendor) * 100);
                const sharePct = ((v.total_lkr / totalSpendSafe) * 100).toFixed(1);
                return (
                  <div key={v.vendor_name} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-primary-theme">
                        {v.vendor_name}{" "}
                        <span className="text-muted-theme font-normal">
                          · {v.category} ({v.count} · {sharePct}%)
                        </span>
                      </span>
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {formatLKR(v.total_lkr)}
                      </span>
                    </div>
                    <div className="h-2 surface-subtle rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full"
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Items & Assets Purchased Breakdown */}
      <div className="surface-card rounded-lg overflow-hidden">
        <div className="bg-[#0f2544] text-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider flex items-center gap-2">
          <Package className="w-4 h-4 text-sky-400" />
          Items &amp; Assets Purchased — Spend &amp; Average Unit Cost (LKR)
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="surface-subtle border-b theme-border text-left text-secondary-theme">
                <th className="px-4 py-2 font-semibold">Item / Bill Description</th>
                <th className="px-4 py-2 font-semibold">Category</th>
                <th className="px-4 py-2 font-semibold">Suppliers / Companies</th>
                <th className="px-4 py-2 font-semibold text-center">Total Qty</th>
                <th className="px-4 py-2 font-semibold text-right">Avg Unit Cost (LKR)</th>
                <th className="px-4 py-2 font-semibold text-right">Total Spend (LKR)</th>
              </tr>
            </thead>
            <tbody className="divide-y theme-divider">
              {by_item.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-muted-theme">
                    No purchased items recorded yet.
                  </td>
                </tr>
              ) : (
                by_item.map((it) => (
                  <tr key={`${it.item}-${it.category}`}>
                    <td className="px-4 py-2 font-semibold text-primary-theme">{it.item}</td>
                    <td className="px-4 py-2 text-secondary-theme">{it.category}</td>
                    <td className="px-4 py-2 text-muted-theme">{it.vendors.join(", ")}</td>
                    <td className="px-4 py-2 text-center font-mono text-primary-theme">
                      {it.total_qty}
                    </td>
                    <td className="px-4 py-2 text-right font-mono text-secondary-theme">
                      {formatLKR(it.avg_unit_lkr)}
                    </td>
                    <td className="px-4 py-2 text-right font-mono font-bold text-primary-theme">
                      {formatLKR(it.total_lkr)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Monthly Trend Table */}
      <div className="surface-card rounded-lg overflow-hidden">
        <div className="bg-[#0f2544] text-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider">
          Monthly Total Cost Summary (LKR)
        </div>
        <div className="p-4">
          {by_month.length === 0 ? (
            <p className="text-xs text-muted-theme">No monthly data yet.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
              {by_month.map((m) => (
                <div key={m.month} className="border theme-border rounded-lg p-3 surface-subtle">
                  <div className="text-xs font-semibold text-muted-theme">{m.month}</div>
                  <div className="text-sm font-bold text-primary-theme mt-1 font-mono">
                    {formatLKR(m.total_lkr)}
                  </div>
                  <div className="text-[11px] text-muted-theme">{m.count} bill(s)</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
