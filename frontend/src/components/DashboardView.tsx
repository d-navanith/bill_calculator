import { Building2, Calculator, Layers, Receipt, TrendingUp } from "lucide-react";
import {
  CATEGORY_COLORS,
  formatLKR,
  type AnalyticsSummary,
  type CategoryItem,
} from "../types/bill";

interface DashboardViewProps {
  analytics: AnalyticsSummary | null;
  categories: CategoryItem[];
  onSelectCategoryCard: (categoryName: string) => void;
}

export function DashboardView({
  analytics,
  categories,
  onSelectCategoryCard,
}: DashboardViewProps) {
  const kpis = analytics?.kpis;
  const byCategoryMap = new Map(
    (analytics?.by_category || []).map((c) => [c.category, c])
  );
  const totalSpendSafe = Math.max(kpis?.total_spend_lkr ?? 0, 1);

  return (
    <div className="space-y-6">
      {/* Top Total Cost & KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="surface-card rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-muted-theme uppercase mb-1.5">
            <span>Total Company Cost</span>
            <Calculator className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-primary-theme">
            {formatLKR(kpis?.total_spend_lkr ?? 0)}
          </div>
          <div className="text-xs text-muted-theme mt-1">
            Subtotal {formatLKR(kpis?.total_subtotal_lkr ?? 0)} · {kpis?.total_bills ?? 0} bills
          </div>
        </div>

        <div className="surface-card rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-muted-theme uppercase mb-1.5">
            <span>Total Tax / VAT</span>
            <TrendingUp className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-2xl font-extrabold font-mono text-primary-theme">
            {formatLKR(kpis?.total_tax_lkr ?? 0)}
          </div>
          <div className="text-xs text-muted-theme mt-1">
            Avg Bill: {formatLKR(kpis?.avg_bill_lkr ?? 0)}
          </div>
        </div>

        <div className="surface-card rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-muted-theme uppercase mb-1.5">
            <span>Bills Status</span>
            <Receipt className="w-4 h-4 text-amber-500" />
          </div>
          <div className="flex items-center gap-3 text-sm font-bold mt-1">
            <span className="text-amber-600 dark:text-amber-400">
              {kpis?.pending_review ?? 0} Pending
            </span>
            <span className="text-sky-600 dark:text-sky-400">{kpis?.verified ?? 0} Verified</span>
            <span className="text-emerald-600 dark:text-emerald-400">{kpis?.paid ?? 0} Paid</span>
          </div>
          <div className="text-xs text-muted-theme mt-1.5">
            {kpis?.approved ?? 0} Approved bills
          </div>
        </div>

        <div className="surface-card rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between text-xs font-bold text-muted-theme uppercase mb-1.5">
            <span>Top Vendor / Supplier</span>
            <Building2 className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-lg font-extrabold text-primary-theme truncate">
            {kpis?.top_vendor ?? "—"}
          </div>
          <div className="text-xs text-muted-theme mt-1">
            Top Category: <strong>{kpis?.top_category ?? "—"}</strong>
          </div>
        </div>
      </div>

      {/* Separate Cards for Every Category showing Total Spend & Bill Count */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-primary-theme flex items-center gap-2">
            <Layers className="w-4 h-4 text-emerald-500" />
            Bills &amp; Total Cost by Category (Click a card to view in Calendar Sheet)
          </h2>
          <span className="text-xs text-muted-theme">{categories.length} Categories</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5">
          {categories.map((cat) => {
            const stat = byCategoryMap.get(cat.name);
            const total = stat?.total_lkr ?? 0;
            const count = stat?.count ?? 0;
            const share = kpis?.total_spend_lkr
              ? ((total / totalSpendSafe) * 100).toFixed(1)
              : "0.0";
            const dot = CATEGORY_COLORS[cat.color]?.dot ?? "bg-slate-500";

            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategoryCard(cat.name)}
                className="surface-card rounded-2xl p-4 text-left hover:shadow-md hover:border-emerald-400 transition cursor-pointer flex flex-col justify-between gap-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-xs font-bold text-primary-theme">
                    <span className={`w-3 h-3 rounded-full shrink-0 ${dot}`} />
                    <span className="truncate">{cat.name}</span>
                  </span>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full surface-panel text-secondary-theme shrink-0">
                    {count} {count === 1 ? "bill" : "bills"}
                  </span>
                </div>

                <div>
                  <div className="text-xl font-extrabold font-mono text-primary-theme">
                    {formatLKR(total)}
                  </div>
                  <div className="mt-2 h-1.5 surface-panel rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${dot}`}
                      style={{ width: `${Math.min(100, Number(share))}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-muted-theme mt-1">{share}% of total spend</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Vendors Leaderboard */}
      {analytics && analytics.by_vendor.length > 0 && (
        <div className="surface-card rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-bold text-primary-theme">
            Companies We Buy From (Vendor Spend)
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {analytics.by_vendor.map((v) => (
              <div
                key={v.vendor_name}
                className="surface-panel rounded-xl px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-primary-theme truncate">
                    {v.vendor_name}
                  </div>
                  <div className="text-[11px] text-muted-theme">
                    {v.category} · {v.count} bill(s)
                  </div>
                </div>
                <div className="text-xs font-extrabold font-mono text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                  {formatLKR(v.total_lkr)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
