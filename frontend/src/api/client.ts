import type {
  AnalyticsSummary,
  AuditLogItem,
  AutomationRun,
  Bill,
  CalendarDayInfo,
  CategoryItem,
  HealthStatus,
  PortalInfo,
  SheetStatus,
  SheetSyncResult,
  UploadExtractResponse,
  UserAccount,
} from "../types/bill";

const TOKEN_KEY = "htsk_bill_auth_token";

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init?.headers || {});
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  const res = await fetch(url, { ...init, headers });
  if (!res.ok) {
    let msg = await res.text();
    try {
      const parsed = JSON.parse(msg);
      if (parsed?.detail) msg = parsed.detail;
    } catch {
      // keep raw text
    }
    if (res.status === 500 && !msg) {
      throw new Error("Backend server is not running on port 8000.");
    }
    throw new Error(msg || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  // Auth & Profile
  login: (email: string, password: string) =>
    request<{ access_token: string; user: UserAccount }>("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    }),

  getMe: () => request<UserAccount>("/api/auth/me"),

  updateProfile: (payload: {
    full_name?: string;
    email?: string;
    current_password?: string;
    new_password?: string;
  }) =>
    request<UserAccount>("/api/auth/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  // Super Admin: User Management & Audit History
  listUsers: () => request<UserAccount[]>("/api/users"),

  createUser: (payload: { full_name: string; email: string; password: string; role: string }) =>
    request<UserAccount>("/api/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  updateUser: (
    userId: number,
    payload: {
      full_name?: string;
      email?: string;
      role?: string;
      is_active?: boolean;
      new_password?: string;
    }
  ) =>
    request<UserAccount>(`/api/users/${userId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  deleteUser: (userId: number) =>
    request<{ deleted: boolean; id: number }>(`/api/users/${userId}`, {
      method: "DELETE",
    }),

  listAuditLogs: (action?: string) => {
    const qs = action && action !== "All" ? `?action=${encodeURIComponent(action)}` : "";
    return request<AuditLogItem[]>(`/api/audit${qs}`);
  },

  // Google Sheet URL Setting
  getSavedSheetUrl: () => request<{ google_sheet_url: string }>("/api/settings/sheet-url"),

  saveSheetUrl: (google_sheet_url: string) =>
    request<{ google_sheet_url: string; saved: boolean }>("/api/settings/sheet-url", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ google_sheet_url }),
    }),

  // Health & Categories
  getHealth: () => request<HealthStatus>("/api/health"),

  listCategories: () => request<CategoryItem[]>("/api/categories"),

  createCategory: (name: string, color: string) =>
    request<CategoryItem>("/api/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, color }),
    }),

  deleteCategory: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/api/categories/${id}`, {
      method: "DELETE",
    }),

  // Bills & Calendar
  listBills: (params: {
    year?: number | null;
    month?: number | null;
    day?: string | null;
    category?: string;
    status?: string;
    search?: string;
  }) => {
    const sp = new URLSearchParams();
    if (params.day) {
      sp.set("day", params.day);
    } else {
      if (params.year) sp.set("year", String(params.year));
      if (params.month) sp.set("month", String(params.month));
    }
    if (params.category && params.category !== "All") sp.set("category", params.category);
    if (params.status && params.status !== "All") sp.set("status", params.status);
    if (params.search && params.search.trim()) sp.set("search", params.search.trim());
    const qs = sp.toString();
    return request<Bill[]>(`/api/bills${qs ? `?${qs}` : ""}`);
  },

  getCalendarMonth: (year: number, month: number) =>
    request<{ year: number; month: number; days: Record<string, CalendarDayInfo> }>(
      `/api/bills/calendar?year=${year}&month=${month}`
    ),

  uploadAndExtract: async (file: File): Promise<UploadExtractResponse> => {
    const fd = new FormData();
    fd.append("file", file);
    return request<UploadExtractResponse>("/api/bills/upload-extract", {
      method: "POST",
      body: fd,
    });
  },

  createBill: (payload: Record<string, unknown>) =>
    request<Bill>("/api/bills", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  updateBill: (id: number, payload: Record<string, unknown>) =>
    request<Bill>(`/api/bills/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }),

  deleteBill: (id: number) =>
    request<{ deleted: boolean; id: number }>(`/api/bills/${id}`, {
      method: "DELETE",
    }),

  getAnalytics: (
    year?: number | null,
    month?: number | null,
    category?: string,
    vendor?: string
  ) => {
    const sp = new URLSearchParams();
    if (year) sp.set("year", String(year));
    if (month) sp.set("month", String(month));
    if (category && category !== "All") sp.set("category", category);
    if (vendor && vendor !== "All") sp.set("vendor", vendor);
    const qs = sp.toString();
    return request<AnalyticsSummary>(`/api/analytics/summary${qs ? `?${qs}` : ""}`);
  },

  getPortals: () => request<{ portals: PortalInfo[] }>("/api/automation/portals"),

  getAutomationRuns: () => request<AutomationRun[]>("/api/automation/runs"),

  runPortal: (portalId: string) =>
    request<AutomationRun>(`/api/automation/run/${portalId}`, {
      method: "POST",
    }),

  getSheetStatus: () => request<SheetStatus>("/api/sheets/status"),

  syncGoogleSheet: () => request<SheetSyncResult>("/api/sheets/sync", { method: "POST" }),

  getFormulasTsv: async (): Promise<string> => {
    const res = await fetch("/api/sheets/export/formulas-tsv");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  },
};
