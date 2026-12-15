import type {
  AnalyticsSummary,
  AutomationRun,
  Bill,
  CategoryItem,
  HealthStatus,
  PortalInfo,
  SheetStatus,
  SheetSyncResult,
  UploadExtractResponse,
} from "../types/bill";

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const text = await res.text();
    if (res.status === 500 && !text) {
      throw new Error("Backend server is not running on port 8000. Please start the Python FastAPI backend.");
    }
    throw new Error(text || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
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

  listBills: (params: {
    year?: number | null;
    month?: number | null;
    category?: string;
    status?: string;
    search?: string;
  }) => {
    const sp = new URLSearchParams();
    if (params.year) sp.set("year", String(params.year));
    if (params.month) sp.set("month", String(params.month));
    if (params.category && params.category !== "All") sp.set("category", params.category);
    if (params.status && params.status !== "All") sp.set("status", params.status);
    if (params.search && params.search.trim()) sp.set("search", params.search.trim());
    const qs = sp.toString();
    return request<Bill[]>(`/api/bills${qs ? `?${qs}` : ""}`);
  },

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

  syncGoogleSheet: () =>
    request<SheetSyncResult>("/api/sheets/sync", { method: "POST" }),

  getFormulasTsv: async (): Promise<string> => {
    const res = await fetch("/api/sheets/export/formulas-tsv");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  },
};
