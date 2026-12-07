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
    total_spend_lkr: number;
    total_tax_lkr: number;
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
