export interface UserAccount {
  id: number;
  full_name: string;
  email: string;
  role: "super_admin" | "admin";
  avatar_url: string | null;
  is_active: boolean;
  created_at: string;
  last_login_at: string | null;
}

export interface AuditLogItem {
  id: number;
  timestamp: string;
  user_id: number | null;
  user_name: string;
  user_role: string;
  action: string;
  entity: string;
  details: string;
}

export interface SecurityAlertItem {
  id: number;
  created_at: string;
  severity: "critical" | "high" | "medium" | "info" | string;
  event_type: string;
  actor_id: number | null;
  actor_name: string;
  actor_email: string;
  actor_role: string;
  title: string;
  details: string;
  ip_address: string;
  user_agent: string;
  is_read: boolean;
}

export interface CalendarDayInfo {
  count: number;
  total_lkr: number;
}

export interface CategoryItem {
  id: number;
  name: string;
  color: string;
  is_default: boolean;
}

export const CATEGORY_COLORS: Record<string, { dot: string; badge: string }> = {
  sky: { dot: "bg-sky-500", badge: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30" },
  amber: { dot: "bg-amber-500", badge: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30" },
  indigo: { dot: "bg-indigo-500", badge: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30" },
  violet: { dot: "bg-violet-500", badge: "bg-violet-500/15 text-violet-700 dark:text-violet-300 border-violet-500/30" },
  blue: { dot: "bg-blue-500", badge: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30" },
  cyan: { dot: "bg-cyan-500", badge: "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30" },
  teal: { dot: "bg-teal-500", badge: "bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30" },
  emerald: { dot: "bg-emerald-500", badge: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30" },
  orange: { dot: "bg-orange-500", badge: "bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30" },
  pink: { dot: "bg-pink-500", badge: "bg-pink-500/15 text-pink-700 dark:text-pink-300 border-pink-500/30" },
  rose: { dot: "bg-rose-500", badge: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30" },
  slate: { dot: "bg-slate-500", badge: "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30" },
};

export interface LineItem {
  description: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

export interface Bill {
  id: number;
  entry_timestamp: string;
  updated_at: string;
  bill_date: string | null;
  due_date: string | null;
  invoice_number: string | null;
  account_number: string | null;
  category: string;
  vendor_name: string;
  item_summary: string;
  quantity: number;
  currency: string;
  subtotal: number;
  tax_amount: number;
  discount_amount: number;
  total_amount: number;
  payment_method: string | null;
  status: string;
  decision: string;
  checker: string;
  notes: string | null;
  file_name: string | null;
  file_mime_type: string | null;
  storage_provider: string;
  drive_file_id: string | null;
  file_url: string | null;
  ai_confidence: number | null;
  source: string;
  line_items: LineItem[];
}

export interface ExtractedBill {
  vendor_name: string;
  category: string;
  invoice_number: string | null;
  account_number: string | null;
  bill_date: string | null;
  due_date: string | null;
  item_summary: string;
  quantity: number;
  currency: string;
  subtotal: number;
  tax_amount: number;
  discount_amount: number;
  total_amount: number;
  payment_method: string | null;
  confidence: number;
  line_items: LineItem[];
}

export interface UploadExtractResponse {
  extracted: ExtractedBill;
  file_name: string;
  file_mime_type: string;
  storage_provider: string;
  drive_file_id: string | null;
  file_url: string;
  ai_used: boolean;
  ai_warning: string | null;
  duplicate_warning: string | null;
}

export interface AnalyticsSummary {
  currency: string;
  kpis: {
    total_bills: number;
    total_subtotal_lkr: number;
    total_spend_lkr: number;
    total_tax_lkr: number;
    avg_bill_lkr: number;
    max_bill_lkr: number;
    min_bill_lkr: number;
    pending_review: number;
    verified: number;
    paid: number;
    approved: number;
    top_vendor: string;
    top_category: string;
  };
  by_category: { category: string; count: number; total_lkr: number }[];
  by_vendor: { vendor_name: string; category: string; count: number; total_lkr: number }[];
  by_month: { month: string; count: number; total_lkr: number }[];
  by_item: {
    item: string;
    category: string;
    vendors: string[];
    total_qty: number;
    total_lkr: number;
    avg_unit_lkr: number;
  }[];
}

export interface HealthStatus {
  status: string;
  database: string;
  storage: string;
  gemini_ai_configured: boolean;
  gemini_model: string;
  currency: string;
  timezone: string;
}

export interface SheetStatus {
  sheet_id: string | null;
  tab_name: string;
  sheet_url: string | null;
  auto_sync_enabled: boolean;
  api_ready: boolean;
}

export interface SheetSyncResult {
  synced: boolean;
  rows_synced?: number;
  tab_name?: string;
  sheet_url?: string | null;
  message?: string;
  error?: string;
}

export interface PortalInfo {
  portal_id: string;
  display_name: string;
  status: string;
}

export interface AutomationRun {
  id: number;
  portal_name: string;
  status: string;
  started_at: string;
  finished_at: string | null;
  bills_fetched: number;
  message: string | null;
}

export const BILL_CATEGORIES = [
  "Water Bill",
  "Electricity Bill",
  "Internet & Telecom",
  "Mobile Phone Purchase",
  "PC & Laptop Purchase",
  "IT Accessories & Hardware",
  "Software & Cloud",
  "Office Rent & Maintenance",
  "Fuel & Transport",
  "Stationery & Office Supplies",
  "Other",
];

export const BILL_STATUSES = ["Pending Review", "Verified", "Paid", "Rejected"];
export const DECISION_OPTIONS = ["Pending", "Approve", "Hold", "Reject"];

export function formatLKR(value: number | string | null | undefined): string {
  const num = Number(value ?? 0);
  return `Rs. ${num.toLocaleString("en-LK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatSLST(iso: string | null | undefined): string {
  if (!iso) return "—";
  try {
    const d = new Date(iso);
    return d.toLocaleString("en-GB", {
      timeZone: "Asia/Colombo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    });
  } catch {
    return iso;
  }
}
