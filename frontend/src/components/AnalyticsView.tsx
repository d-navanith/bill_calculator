import { Building2, Calculator, Layers, TrendingUp } from "lucide-react";
import { formatLKR, type AnalyticsSummary } from "../types/bill";

interface AnalyticsViewProps {
  analytics: AnalyticsSummary | null;
}

export function AnalyticsView({ analytics }: AnalyticsViewProps) {
  if (!analytics) {
    return (
      <div className="surface-card rounded-lg p-10 text-center text-sm text-muted-theme">
        Loading Bill Calculator analytics...
      </div>
    );
  }

  const { kpis, by_category, by_vendor, by_month } = analytics;
  const maxCat = Math.max(...by_category.map((c) => c.total_lkr), 1);
  const maxVendor = Math.max(...by_vendor.map((v) => v.total_lkr), 1);

  return (
    <div className="space-y-4">
      {/* Top Calculator Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface-card rounded-lg p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-theme mb-1">
            <span>TOTAL COMPANY SPEND</span>
            <Calculator className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-primary-theme">
            {formatLKR(kpis.total_spend_lkr)}
          </div>
          <div className="text-xs text-muted-theme mt-1">
            Across {kpis.total_bills} recorded bills
          </div>
        </div>

        <div className="surface-card rounded-lg p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-theme mb-1">
            <span>TOTAL TAX / VAT PAID</span>
            <TrendingUp className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-2xl font-bold text-primary-theme">
            {formatLKR(kpis.total_tax_lkr)}
          </div>
          <div className="text-xs text-muted-theme mt-1">Extracted VAT / SSCL total</div>
        </div>

        <div className="surface-card rounded-lg p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs font-semibold text-muted-theme mb-1">
            <span>TOP EXPENSE CATEGORY</span>
            <Layers className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-lg font-bold text-primary-theme truncate">{kpis.top_category}</div>
          <div className="text-xs text-muted-theme mt-1">
            {by_category.length} active categories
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

      {/* Category & Vendor Breakdowns */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="surface-card rounded-lg overflow-hidden">
          <div className="bg-[#0f2544] text-white px-4 py-2.5 text-xs font-bold uppercase tracking-wider">
            Spend by Bill Category (LKR)
          </div>
          <div className="p-4 space-y-3">
            {by_category.length === 0 ? (
              <p className="text-xs text-muted-theme">No bills recorded yet.</p>
            ) : (
              by_category.map((c) => {
                const pct = Math.round((c.total_lkr / maxCat) * 100);
                return (
                  <div key={c.category} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-primary-theme">
                        {c.category} <span className="text-muted-theme">({c.count})</span>
                      </span>
                      <span className="font-mono font-bold text-primary-theme">
                        {formatLKR(c.total_lkr)}
                      </span>
                    </div>
                    <div className="h-2 surface-subtle rounded-full overflow-hidden">
                      <div className="h-full bg-sky-500 rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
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
              <p className="text-xs text-muted-theme">No vendors recorded yet.</p>
            ) : (
              by_vendor.map((v) => {
                const pct = Math.round((v.total_lkr / maxVendor) * 100);
                return (
                  <div key={v.vendor_name} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-primary-theme">
                        {v.vendor_name}{" "}
                        <span className="text-muted-theme">
                          · {v.category} ({v.count} bills)
                        </span>
                      </span>
                      <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {formatLKR(v.total_lkr)}
                      </span>
                    </div>
                    <div className="h-2 surface-subtle rounded-full overflow-hidden">
                      <div
                        className="h-full bg-emerald-500 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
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
