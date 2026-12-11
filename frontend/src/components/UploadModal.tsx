import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, FileUp, Loader2, Plus, Sparkles, X } from "lucide-react";
import { api } from "../api/client";
import {
  BILL_STATUSES,
  DECISION_OPTIONS,
  type CategoryItem,
  type UploadExtractResponse,
} from "../types/bill";

interface UploadModalProps {
  open: boolean;
  categories: CategoryItem[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  onCategoryCreated: () => Promise<void>;
}

export function UploadModal({
  open,
  categories,
  onClose,
  onSaved,
  onCategoryCreated,
}: UploadModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [extractResult, setExtractResult] = useState<UploadExtractResponse | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  // Quick inline new-category state
  const [addingCat, setAddingCat] = useState(false);
  const [newCatName, setNewCatName] = useState("");

  // Form fields
  const [vendorName, setVendorName] = useState("");
  const [category, setCategory] = useState("Electricity Bill");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [billDate, setBillDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [itemSummary, setItemSummary] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [subtotal, setSubtotal] = useState("0");
  const [taxAmount, setTaxAmount] = useState("0");
  const [totalAmount, setTotalAmount] = useState("0");
  const [checker, setChecker] = useState("Admin");
  const [status, setStatus] = useState("Pending Review");
  const [decision, setDecision] = useState("Pending");

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  const resetForm = () => {
    setError(null);
    setExtractResult(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setAddingCat(false);
    setNewCatName("");
    setVendorName("");
    setCategory(categories[0]?.name || "Electricity Bill");
    setInvoiceNumber("");
    setBillDate(new Date().toISOString().slice(0, 10));
    setItemSummary("");
    setQuantity(1);
    setSubtotal("0");
    setTaxAmount("0");
    setTotalAmount("0");
    setStatus("Pending Review");
    setDecision("Pending");
  };

  const handleClose = () => {
    resetForm();
    onClose();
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
    setUploading(true);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));

    try {
      const res = await api.uploadAndExtract(file);
      setExtractResult(res);
      const ex = res.extracted;
      setVendorName(ex.vendor_name || "");
      const knownNames = categories.map((c) => c.name);
      setCategory(knownNames.includes(ex.category) ? ex.category : "Other");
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
        checker: checker.trim() || "Admin",
        file_name: extractResult?.file_name ?? null,
        file_mime_type: extractResult?.file_mime_type ?? null,
        storage_provider: extractResult?.storage_provider ?? "local",
        drive_file_id: extractResult?.drive_file_id ?? null,
        file_url: extractResult?.file_url ?? null,
        ai_confidence: extractResult?.ai_used ? extractResult.extracted.confidence : null,
        source: extractResult ? "ai_upload" : "manual_entry",
        line_items: extractResult?.extracted.line_items ?? [],
      });
      await onSaved();
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save bill");
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="upload-modal-title"
      onCancel={(e) => {
        e.preventDefault();
        handleClose();
      }}
    >
      <div className="surface-card rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Modal Header */}
        <div className="bg-[#0f2544] text-white px-5 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-emerald-400" />
            <h1 id="upload-modal-title" className="text-base font-bold">
              Upload Bill &amp; AI Verification (LKR)
            </h1>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close modal"
            className="text-white/80 hover:text-white p-1 rounded cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Split-Screen Body */}
        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x theme-divider overflow-y-auto">
          {/* Left: File Upload & Preview */}
          <div className="p-5 surface-subtle flex flex-col gap-4">
            <label className="border-2 border-dashed theme-border hover:border-sky-500 surface-card rounded-lg p-5 text-center cursor-pointer transition">
              <input
                type="file"
                accept="image/*,application/pdf"
                className="sr-only"
                onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
              />
              {uploading ? (
                <div className="flex flex-col items-center gap-2 text-sky-600 dark:text-sky-400">
                  <Loader2 className="w-7 h-7 animate-spin" />
                  <span className="text-sm font-semibold">
                    Uploading to Bill Store &amp; extracting with Gemini AI...
                  </span>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-1.5">
                  <FileUp className="w-7 h-7 text-sky-600 dark:text-sky-400" />
                  <span className="text-sm font-semibold text-primary-theme">
                    Click to upload bill (PDF, JPG, PNG, WebP)
                  </span>
                  <span className="text-xs text-muted-theme">
                    Water, Electricity, Mobile Phone, PC Purchase, or any company invoice
                  </span>
                </div>
              )}
            </label>

            {extractResult && (
              <div className="space-y-2 text-xs">
                {extractResult.ai_used ? (
                  <div className="flex items-center gap-2 bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 px-3 py-2 rounded">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>
                      AI extracted details ({Math.round((extractResult.extracted.confidence || 0) * 100)}% confidence) · Stored in{" "}
                      <strong>
                        {extractResult.storage_provider === "google_drive" ? "Google Drive" : "Local Vault"}
                      </strong>
                    </span>
                  </div>
                ) : (
                  <div className="flex items-start gap-2 bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-300 px-3 py-2 rounded">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{extractResult.ai_warning || "Please enter details manually."}</span>
                  </div>
                )}

                {extractResult.duplicate_warning && (
                  <div className="flex items-start gap-2 bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300 px-3 py-2 rounded">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{extractResult.duplicate_warning}</span>
                  </div>
                )}
              </div>
            )}

            {/* Document Preview */}
            <div className="flex-1 min-h-[260px] surface-card rounded-lg overflow-hidden flex items-center justify-center">
              {previewUrl ? (
                extractResult?.file_mime_type === "application/pdf" ? (
                  <iframe src={previewUrl} title="Bill PDF preview" className="w-full h-[340px]" />
                ) : (
                  <img
                    src={previewUrl}
                    alt="Uploaded bill preview"
                    className="max-h-[340px] object-contain"
                  />
                )
              ) : (
                <span className="text-xs text-muted-theme">
                  Bill preview will appear here (or enter manually on the right)
                </span>
              )}
            </div>
          </div>

          {/* Right: Verification Form */}
          <form onSubmit={handleSubmit} className="p-5 space-y-3 text-xs">
            {error && (
              <div className="bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300 px-3 py-2 rounded">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">
                  Vendor / Company *
                </label>
                <input
                  type="text"
                  required
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="e.g. CEB, NWSDB, Nanotek, Abans"
                  className="w-full px-2.5 py-1.5 theme-input rounded focus:ring-2 focus:ring-sky-500 outline-none"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-semibold text-secondary-theme">Bill Category *</label>
                  <button
                    type="button"
                    onClick={() => setAddingCat((v) => !v)}
                    className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Add New
                  </button>
                </div>
                {addingCat ? (
                  <div className="flex gap-1">
                    <input
                      type="text"
                      value={newCatName}
                      onChange={(e) => setNewCatName(e.target.value)}
                      placeholder="New category name"
                      className="flex-1 px-2 py-1.5 theme-input rounded outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleQuickAddCategory}
                      className="px-2.5 py-1.5 bg-emerald-600 text-white rounded font-semibold cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-2.5 py-1.5 theme-input rounded focus:ring-2 focus:ring-sky-500 outline-none"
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

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">
                  Invoice / Bill No
                </label>
                <input
                  type="text"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  placeholder="INV-2026-001"
                  className="w-full px-2.5 py-1.5 theme-input rounded focus:ring-2 focus:ring-sky-500 outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">Bill Date</label>
                <input
                  type="date"
                  value={billDate}
                  onChange={(e) => setBillDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 theme-input rounded focus:ring-2 focus:ring-sky-500 outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-4 gap-3">
              <div className="col-span-3">
                <label className="block font-semibold text-secondary-theme mb-1">
                  Item / Description
                </label>
                <input
                  type="text"
                  value={itemSummary}
                  onChange={(e) => setItemSummary(e.target.value)}
                  placeholder="e.g. Monthly Water Bill or iPhone 16 Pro (256GB)"
                  className="w-full px-2.5 py-1.5 theme-input rounded focus:ring-2 focus:ring-sky-500 outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">Qty</label>
                <input
                  type="number"
                  min={1}
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 theme-input rounded focus:ring-2 focus:ring-sky-500 outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 surface-subtle p-3 rounded-lg border theme-border">
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">Subtotal (LKR)</label>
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
                  className="w-full px-2.5 py-1.5 theme-input rounded font-mono outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">Tax / VAT (LKR)</label>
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
                  className="w-full px-2.5 py-1.5 theme-input rounded font-mono outline-none"
                />
              </div>
              <div>
                <label className="block font-bold text-primary-theme mb-1">Total Cost (LKR) *</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={totalAmount}
                  onChange={(e) => setTotalAmount(e.target.value)}
                  className="w-full px-2.5 py-1.5 theme-input border-2 border-sky-600 rounded font-mono font-bold outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">Checker</label>
                <input
                  type="text"
                  value={checker}
                  onChange={(e) => setChecker(e.target.value)}
                  className="w-full px-2.5 py-1.5 theme-input rounded outline-none"
                />
              </div>
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">Status</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full px-2.5 py-1.5 theme-input rounded outline-none"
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
                  className="w-full px-2.5 py-1.5 theme-input rounded outline-none"
                >
                  {DECISION_OPTIONS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-3 border-t theme-divider flex items-center justify-between gap-3">
              <span className="text-[11px] text-muted-theme">
                Entry Date &amp; Time will be auto-stamped in Sri Lanka Time (UTC+05:30).
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-3.5 py-2 border theme-border rounded font-semibold text-secondary-theme hover:opacity-80 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-[#0f2544] hover:bg-slate-800 text-white rounded font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {saving ? "Saving..." : "Save to Web Sheet"}
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </dialog>
  );
}
