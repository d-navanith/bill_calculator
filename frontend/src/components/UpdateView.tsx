import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, FileUp, Loader2 } from "lucide-react";
import { api } from "../api/client";
import {
  BILL_STATUSES,
  DECISION_OPTIONS,
  type CategoryItem,
  type UploadExtractResponse,
  type UserAccount,
} from "../types/bill";

interface UpdateViewProps {
  user: UserAccount;
  categories: CategoryItem[];
  onBillSaved: () => Promise<void>;
  onCategoryCreated: () => Promise<void>;
}

export function UpdateView({
  user,
  categories,
  onBillSaved,
  onCategoryCreated,
}: UpdateViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Google Sheet URL bar (exact match to mockup top bar)
  const [sheetUrl, setSheetUrl] = useState("");
  const [savingUrl, setSavingUrl] = useState(false);
  const [urlSavedMsg, setUrlSavedMsg] = useState<string | null>(null);

  // Upload & AI extract state
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [extractResult, setExtractResult] = useState<UploadExtractResponse | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Quick "+ Add new" category inline
  const [addingCat, setAddingCat] = useState(false);
  const [newCatName, setNewCatName] = useState("");

  // Form fields matching mockup
  const [vendorName, setVendorName] = useState("");
  const [category, setCategory] = useState("Electricity Bill");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [billDate, setBillDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [itemSummary, setItemSummary] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [subtotal, setSubtotal] = useState("0");
  const [taxAmount, setTaxAmount] = useState("0");
  const [totalAmount, setTotalAmount] = useState("0");
  const [checker, setChecker] = useState(user.full_name);
  const [status, setStatus] = useState("Pending Review");
  const [decision, setDecision] = useState("Pending");

  useEffect(() => {
    api
      .getSavedSheetUrl()
      .then((res) => setSheetUrl(res.google_sheet_url || ""))
      .catch(() => {});
  }, []);

  const handleSaveSheetUrl = async () => {
    setSavingUrl(true);
    setUrlSavedMsg(null);
    try {
      await api.saveSheetUrl(sheetUrl);
      setUrlSavedMsg("Google Sheet URL saved!");
      setTimeout(() => setUrlSavedMsg(null), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save URL");
    } finally {
      setSavingUrl(false);
    }
  };

  const handleOpenSheet = () => {
    if (sheetUrl.trim()) {
      window.open(sheetUrl.trim(), "_blank", "noopener,noreferrer");
    }
  };

  const resetForm = () => {
    setError(null);
    setExtractResult(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setVendorName("");
    setCategory(categories[0]?.name || "Electricity Bill");
    setInvoiceNumber("");
    setBillDate(new Date().toISOString().slice(0, 10));
    setItemSummary("");
    setQuantity(1);
    setSubtotal("0");
    setTaxAmount("0");
    setTotalAmount("0");
    setChecker(user.full_name);
    setStatus("Pending Review");
    setDecision("Pending");
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleQuickAddCategory = async () => {
    if (!newCatName.trim()) return;
    try {
      const created = await api.createCategory(newCatName.trim(), "emerald");
      await onCategoryCreated();
      setCategory(created.name);
      setNewCatName("");
      setAddingCat(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add category");
    }
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setError(null);
    setSuccessMsg(null);
    setUploading(true);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));

    try {
      const res = await api.uploadAndExtract(file);
      setExtractResult(res);
      const ex = res.extracted;
      setVendorName(ex.vendor_name || "");
      const known = categories.map((c) => c.name);
      setCategory(known.includes(ex.category) ? ex.category : "Other");
      setInvoiceNumber(ex.invoice_number || "");
      setBillDate(ex.bill_date || new Date().toISOString().slice(0, 10));
      setItemSummary(ex.item_summary || file.name);
      setQuantity(ex.quantity || 1);
      setSubtotal(String(ex.subtotal ?? 0));
      setTaxAmount(String(ex.tax_amount ?? 0));
      setTotalAmount(String(ex.total_amount ?? 0));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorName.trim()) {
      setError("Vendor / Company name is required.");
      return;
    }
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      await api.createBill({
        bill_date: billDate || null,
        invoice_number: invoiceNumber.trim() || null,
        category,
        vendor_name: vendorName.trim(),
        item_summary: itemSummary.trim() || `${category} - ${vendorName.trim()}`,
        quantity: Number(quantity) || 1,
        currency: "LKR",
        subtotal: Number(subtotal) || 0,
        tax_amount: Number(taxAmount) || 0,
        discount_amount: 0,
        total_amount: Number(totalAmount) || 0,
        status,
        decision,
        checker: checker.trim() || user.full_name,
        file_name: extractResult?.file_name ?? null,
        file_mime_type: extractResult?.file_mime_type ?? null,
        storage_provider: extractResult?.storage_provider ?? "local",
        drive_file_id: extractResult?.drive_file_id ?? null,
        file_url: extractResult?.file_url ?? null,
        ai_confidence: extractResult?.ai_used ? extractResult.extracted.confidence : null,
        source: extractResult ? "ai_upload" : "manual_entry",
        line_items: extractResult?.extracted.line_items ?? [],
      });
      await onBillSaved();
      resetForm();
      setSuccessMsg("Bill saved to WebSheet successfully!");
      setTimeout(() => setSuccessMsg(null), 4000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save bill");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Row 1: Google Sheet URL Bar (exact mockup layout) */}
      <div className="space-y-2">
        <label className="block text-sm font-bold text-primary-theme">Google Sheet URL</label>
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="url"
            value={sheetUrl}
            onChange={(e) => setSheetUrl(e.target.value)}
            placeholder="Paste google sheet URL here"
            className="flex-1 min-w-[260px] max-w-2xl px-4 py-3 rounded-xl soft-input text-sm"
          />
          <button
            type="button"
            disabled={savingUrl}
            onClick={handleSaveSheetUrl}
            className="px-6 py-3 rounded-xl btn-lime text-sm uppercase tracking-wide cursor-pointer disabled:opacity-60"
          >
            {savingUrl ? "..." : "SAVE"}
          </button>
          <button
            type="button"
            onClick={handleOpenSheet}
            disabled={!sheetUrl.trim()}
            className="px-6 py-3 rounded-xl btn-sky text-sm uppercase tracking-wide cursor-pointer disabled:opacity-50"
          >
            OPEN
          </button>
        </div>
        {urlSavedMsg && (
          <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
            {urlSavedMsg}
          </p>
        )}
      </div>

      {/* Row 2: Upload Bill Lime Button */}
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,application/pdf"
          className="sr-only"
          onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="inline-flex items-center gap-2 px-6 py-3 rounded-xl btn-lime text-sm cursor-pointer disabled:opacity-60"
        >
          {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />}
          {uploading ? "Extracting Bill..." : "Upload Bill"}
        </button>

        {successMsg && (
          <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
            <CheckCircle2 className="w-4 h-4" />
            {successMsg}
          </div>
        )}
      </div>

      {/* Row 3: Split-Screen Bill Preview & Form Container (exact mockup structure) */}
      <div className="surface-card rounded-2xl p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Bill Preview Panel */}
        <div className="lg:col-span-5 surface-panel rounded-2xl p-5 flex flex-col items-center justify-between min-h-[420px]">
          <h2 className="text-sm font-bold text-primary-theme mb-3">Bill Preview</h2>

          <div className="flex-1 w-full flex items-center justify-center overflow-hidden rounded-xl">
            {uploading ? (
              <div className="flex flex-col items-center gap-2 text-muted-theme text-xs">
                <Loader2 className="w-8 h-8 animate-spin text-emerald-500" />
                <span>Scanning bill &amp; extracting details...</span>
              </div>
            ) : previewUrl ? (
              extractResult?.file_mime_type === "application/pdf" ? (
                <iframe src={previewUrl} title="Bill PDF preview" className="w-full h-[360px] rounded-lg" />
              ) : (
                <img
                  src={previewUrl}
                  alt="Uploaded bill preview"
                  className="max-h-[360px] object-contain rounded-lg"
                />
              )
            ) : (
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex flex-col items-center gap-2 text-muted-theme hover:text-primary-theme transition cursor-pointer p-8"
              >
                <FileUp className="w-9 h-9 opacity-60" />
                <span className="text-xs font-medium">
                  Click <strong>Upload Bill</strong> or click here to choose PDF / JPG / PNG
                </span>
              </button>
            )}
          </div>

          {extractResult && (
            <div className="w-full mt-3 space-y-1.5 text-xs">
              {extractResult.ai_used ? (
                <div className="flex items-center gap-1.5 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-3 py-2 rounded-lg">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    AI extracted ({Math.round((extractResult.extracted.confidence || 0) * 100)}%)
                  </span>
                </div>
              ) : (
                <div className="flex items-start gap-1.5 bg-amber-500/15 text-amber-800 dark:text-amber-300 px-3 py-2 rounded-lg">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{extractResult.ai_warning || "Fill details manually on the right."}</span>
                </div>
              )}
              {extractResult.duplicate_warning && (
                <div className="flex items-start gap-1.5 bg-rose-500/15 text-rose-700 dark:text-rose-300 px-3 py-2 rounded-lg">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{extractResult.duplicate_warning}</span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Structured Bill Details Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 surface-panel rounded-2xl p-5 flex flex-col justify-between gap-4 text-xs"
        >
          <div className="space-y-3.5">
            {error && (
              <div className="bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300 px-3 py-2 rounded-lg font-medium">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">
                  Vendor / Company *
                </label>
                <input
                  type="text"
                  required
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="e.g. CEB, NWSDB, Nanotek"
                  className="w-full px-3 py-2.5 rounded-lg soft-input"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-secondary-theme">Bill Category</label>
                  <button
                    type="button"
                    onClick={() => setAddingCat((v) => !v)}
                    className="text-[11px] font-semibold text-sky-600 hover:underline cursor-pointer"
                  >
                    + Add new
                  </button>
                </div>
                {addingCat ? (
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      placeholder="New category..."
                      className="flex-1 px-3 py-2 rounded-lg soft-input"
                    />
                    <button
                      type="button"
                      onClick={handleQuickAddCategory}
                      className="px-3 py-2 rounded-lg btn-lime text-xs cursor-pointer"
                    >
                      Add
                    </button>
                  </div>
                ) : (
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg soft-input"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">
                  Invoice / Bill No
                </label>
                <input
                  type="text"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  placeholder="INV-2026-001"
                  className="w-full px-3 py-2.5 rounded-lg soft-input"
                />
              </div>
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">Bill Date</label>
                <input
                  type="date"
                  value={billDate}
                  onChange={(e) => setBillDate(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg soft-input"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3.5">
              <div className="sm:col-span-3">
                <label className="block font-semibold text-secondary-theme mb-1">
                  Item / Description
                </label>
                <input
                  type="text"
                  value={itemSummary}
                  onChange={(e) => setItemSummary(e.target.value)}
                  placeholder="e.g. Monthly Water Bill or Dell Laptop"
                  className="w-full px-3 py-2.5 rounded-lg soft-input"
                />
              </div>
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">Qty</label>
                <input
                  type="number"
                  min={1}
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  className="w-full px-3 py-2.5 rounded-lg soft-input font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">
                  Subtotal (LKR)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={subtotal}
                  onChange={(e) => {
                    setSubtotal(e.target.value);
                    const sub = Number(e.target.value) || 0;
                    const tx = Number(taxAmount) || 0;
                    setTotalAmount((sub + tx).toFixed(2));
                  }}
                  className="w-full px-3 py-2.5 rounded-lg soft-input font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">
                  Tax / VAT (LKR)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={taxAmount}
                  onChange={(e) => {
                    setTaxAmount(e.target.value);
                    const sub = Number(subtotal) || 0;
                    const tx = Number(e.target.value) || 0;
                    setTotalAmount((sub + tx).toFixed(2));
                  }}
                  className="w-full px-3 py-2.5 rounded-lg soft-input font-mono"
                />
              </div>
              <div>
                <label className="block font-bold text-primary-theme mb-1">
                  Total Cost (LKR) *
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={totalAmount}
                  onChange={(e) => setTotalAmount(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg soft-input font-mono font-bold"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">Checker</label>
                <input
                  type="text"
                  value={checker}
                  onChange={(e) => setChecker(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg soft-input"
                />
              </div>
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg soft-input"
                >
                  {BILL_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">Decision</label>
                <select
                  value={decision}
                  onChange={(e) => setDecision(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg soft-input"
                >
                  {DECISION_OPTIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Bottom Buttons: Peach CANCEL + Lime SAVE TO WEBSHEET */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={resetForm}
              className="px-6 py-2.5 rounded-xl btn-peach text-xs uppercase tracking-wide cursor-pointer"
            >
              CANCEL
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-xl btn-lime text-xs uppercase tracking-wide cursor-pointer disabled:opacity-60"
            >
              {saving ? "SAVING..." : "SAVE TO WEBSHEET"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
