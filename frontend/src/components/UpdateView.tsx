import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Calculator, Camera, Check, CheckCircle2, ClipboardCopy, FileUp, Link2, Loader2, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { api } from "../api/client";
import {
  BILL_STATUSES,
  DECISION_OPTIONS,
  formatLKR,
  type Bill,
  type CategoryItem,
  type LineItem,
  type UploadExtractResponse,
  type UserAccount,
} from "../types/bill";
import { BillSavedPopup } from "./BillSavedPopup";
import { useToast } from "./ToastProvider";
import { extractBillWithBrowserOcr, formatLineItemsSummary } from "../utils/billOcr";

interface UpdateViewProps {
  user: UserAccount;
  categories: CategoryItem[];
  onBillSaved: () => Promise<void>;
  onCategoryCreated: () => Promise<void>;
  onGoToCalendar: () => void;
}

const APPS_SCRIPT_CODE = `function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
}
function doPost(e) {
  try {
    var p = JSON.parse((e && e.postData && e.postData.contents) || "{}");
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(p.tab_name || "Bill Log") || ss.getSheets()[0];
    var rows = Array.isArray(p.rows) ? p.rows : [];
    var maxR = Math.max(sheet.getLastRow(), 5);
    if (maxR >= 5) sheet.getRange(5, 1, maxR - 4, 15).clearContent();
    if (rows.length > 0) {
      var norm = rows.map(function (r) { var c = r.slice(0, 15); while (c.length < 15) c.push(""); return c; });
      sheet.getRange(5, 1, norm.length, 15).setValues(norm);
      sheet.setRowHeights(5, norm.length, 42);
      sheet.getRange(5, 9, norm.length, 3).setNumberFormat('"Rs. "#,##0.00');
      sheet.getRange(5, 1, norm.length, 15).setVerticalAlignment("middle");
      sheet.getRange(5, 7, norm.length, 1).setWrap(true);
    }
    SpreadsheetApp.flush();
    return ContentService.createTextOutput(JSON.stringify({ ok: true, rows_synced: rows.length })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: String(err) })).setMimeType(ContentService.MimeType.JSON);
  }
}`;

export function UpdateView({
  user,
  categories,
  onBillSaved,
  onCategoryCreated,
  onGoToCalendar,
}: UpdateViewProps) {
  const toast = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);

  const closeCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const handleOpenCamera = async () => {
    // 1. If browser supports live camera (HTTPS or localhost), open the live viewfinder modal directly
    if (window.isSecureContext && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        streamRef.current = stream;
        setCameraOpen(true);
        setTimeout(() => {
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            videoRef.current.play().catch(() => {});
          }
        }, 60);
        return;
      } catch (err) {
        const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
        if (!isMobile) {
          toast.warning(
            "Camera Permission Blocked",
            "Allow camera access in your browser address bar, or select a bill image."
          );
        }
        cameraInputRef.current?.click();
        return;
      }
    }

    // 2. Non-HTTPS (http://): real mobile phones open the native rear camera via capture="environment".
    // Desktop browsers block live webcam access on plain http://.
    const isRealTouchPhone =
      /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) && navigator.maxTouchPoints > 0;
    if (!isRealTouchPhone) {
      toast.warning(
        "Live Camera Requires HTTPS",
        "Browsers block webcam access on http://. Open https://bill-calc.flyasp.net (or open on a real phone) for live camera."
      );
    }
    cameraInputRef.current?.click();
  };

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        closeCamera();
        if (!blob) return;
        const file = new File([blob], `bill_camera_${Date.now()}.jpg`, { type: "image/jpeg" });
        handleFileChange(file);
      },
      "image/jpeg",
      0.92
    );
  };

  // Google Sheet URL & Auto-Sync Webhook bar
  const [sheetUrl, setSheetUrl] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [showSyncSetup, setShowSyncSetup] = useState(false);
  const [savingWebhook, setSavingWebhook] = useState(false);
  const [copiedScript, setCopiedScript] = useState(false);
  const [savingUrl, setSavingUrl] = useState(false);
  const [urlSavedMsg, setUrlSavedMsg] = useState<string | null>(null);

  // Upload & AI extract state
  const [uploading, setUploading] = useState(false);
  const [scanStage, setScanStage] = useState("Scanning bill & extracting details...");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [savedBillPopup, setSavedBillPopup] = useState<Bill | null>(null);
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
  const [lineItems, setLineItems] = useState<LineItem[]>([]);

  const syncFromLineItems = (nextItems: LineItem[]) => {
    setLineItems(nextItems);
    if (nextItems.length > 0) {
      const totalQ = Math.max(
        1,
        Math.round(nextItems.reduce((sum, it) => sum + (Number(it.quantity) || 0), 0))
      );
      setQuantity(totalQ);
      setItemSummary(formatLineItemsSummary(nextItems, itemSummary));
    }
  };

  const handleUpdateLineItem = (
    idx: number,
    field: keyof LineItem,
    rawVal: string
  ) => {
    const next = lineItems.map((it, i) => {
      if (i !== idx) return it;
      if (field === "description") return { ...it, description: rawVal };
      const num = Number(rawVal) || 0;
      const updated = { ...it, [field]: num };
      if (field === "quantity" || field === "unit_price") {
        updated.line_total = Math.round(updated.quantity * updated.unit_price * 100) / 100;
      }
      return updated;
    });
    syncFromLineItems(next);
  };

  const handleAddLineItem = () => {
    const next: LineItem[] = [
      ...lineItems,
      { description: "", quantity: 1, unit_price: 0, line_total: 0 },
    ];
    setLineItems(next);
  };

  const handleRemoveLineItem = (idx: number) => {
    const next = lineItems.filter((_, i) => i !== idx);
    syncFromLineItems(next);
  };

  const handleRecalculateFromItems = () => {
    if (!lineItems.length) return;
    const baseSum = Math.round(lineItems.reduce((s, it) => s + it.quantity * it.unit_price, 0) * 100) / 100;
    const lineSum = Math.round(lineItems.reduce((s, it) => s + it.line_total, 0) * 100) / 100;
    const impliedTax = Math.max(0, Math.round((lineSum - baseSum) * 100) / 100);
    setSubtotal(baseSum.toFixed(2));
    setTaxAmount(impliedTax.toFixed(2));
    setTotalAmount((lineSum > 0 ? lineSum : baseSum).toFixed(2));
    toast.success("Totals Synced", `Recalculated from ${lineItems.length} line items.`);
  };

  // Live bill analysis metrics
  const itemsBaseSum = Math.round(lineItems.reduce((s, it) => s + (Number(it.quantity) || 0) * (Number(it.unit_price) || 0), 0) * 100) / 100;
  const itemsLineSum = Math.round(lineItems.reduce((s, it) => s + (Number(it.line_total) || 0), 0) * 100) / 100;
  const formSub = Number(subtotal) || 0;
  const formTax = Number(taxAmount) || 0;
  const formTotal = Number(totalAmount) || 0;
  const mathDiff = Math.abs(formSub + formTax - formTotal);
  const itemsTotalDiff = lineItems.length > 0 ? Math.abs(itemsLineSum - formTotal) : 0;
  const analysisOk = mathDiff < 0.5 && (lineItems.length === 0 || itemsTotalDiff < 0.5 || Math.abs(itemsBaseSum - formSub) < 0.5);

  useEffect(() => {
    api
      .getSavedSheetUrl()
      .then((res) => {
        setSheetUrl(res.google_sheet_url || "");
        setWebhookUrl(res.google_sheet_webhook_url || "");
      })
      .catch(() => {});
  }, []);

  const handleCopyAppsScript = async () => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(APPS_SCRIPT_CODE);
      } else {
        const ta = document.createElement("textarea");
        ta.value = APPS_SCRIPT_CODE;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        const ok = document.execCommand("copy");
        document.body.removeChild(ta);
        if (!ok) throw new Error("execCommand failed");
      }
      setCopiedScript(true);
      toast.success("Apps Script Copied!", "Paste it into Extensions → Apps Script in your HTSK Bills Google Sheet.");
      setTimeout(() => setCopiedScript(false), 3000);
    } catch {
      toast.error("Copy Failed", "Could not copy script to clipboard.");
    }
  };

  const handleSaveWebhook = async () => {
    if (!webhookUrl.trim().startsWith("https://script.google.com/")) {
      toast.warning("Invalid Webhook URL", "Paste your Google Apps Script Web App URL starting with https://script.google.com/macros/s/...");
      return;
    }
    setSavingWebhook(true);
    try {
      const res = await api.saveSheetWebhook(webhookUrl.trim());
      if (res.sync_result?.synced) {
        toast.success("Google Sheet Auto-Sync Active!", res.sync_result.message || "All bills synced to HTSK Bills.");
        setShowSyncSetup(false);
      } else {
        toast.warning("Webhook Saved — Check Permissions", res.sync_result?.error || "Make sure Web App access is set to Anyone.");
      }
    } catch (err) {
      toast.error("Save Failed", err instanceof Error ? err.message : "Could not save webhook URL");
    } finally {
      setSavingWebhook(false);
    }
  };

  const handleSaveSheetUrl = async () => {
    if (!sheetUrl.trim()) {
      toast.warning("Missing URL", "Please paste a Google Sheet URL before saving.");
      return;
    }
    setSavingUrl(true);
    setUrlSavedMsg(null);
    try {
      await api.saveSheetUrl(sheetUrl);
      setUrlSavedMsg("Google Sheet URL saved!");
      toast.success("Google Sheet URL Saved", "Your target spreadsheet link has been updated.");
      setTimeout(() => setUrlSavedMsg(null), 3000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save URL";
      setError(msg);
      toast.error("Save URL Failed", msg);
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
    setLineItems([]);
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (cameraInputRef.current) cameraInputRef.current.value = "";
  };

  const handleQuickAddCategory = async () => {
    if (!newCatName.trim()) return;
    try {
      const created = await api.createCategory(newCatName.trim(), "emerald");
      await onCategoryCreated();
      setCategory(created.name);
      setNewCatName("");
      setAddingCat(false);
      toast.success("Category Added", `"${created.name}" is now available for all bills.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not add category";
      setError(msg);
      toast.error("Category Error", msg);
    }
  };

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setError(null);
    setSuccessMsg(null);
    setUploading(true);
    setScanStage("Uploading & scanning bill...");
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));

    try {
      toast.info("Scanning Bill...", "Extracting vendor, invoice number, and LKR totals.");
      let res = await api.uploadAndExtract(file);

      // Automatic built-in Browser OCR fallback when backend has no Gemini API key (e.g. MonsterASP)
      if (!res.ai_used && file.type.startsWith("image/")) {
        setScanStage("Running built-in OCR scan...");
        try {
          const ocrResult = await extractBillWithBrowserOcr(
            file,
            categories.map((c) => c.name),
            (pct) => setScanStage(`Scanning bill text (${pct}%)...`)
          );
          if (ocrResult && (ocrResult.extracted.total_amount > 0 || ocrResult.extracted.vendor_name)) {
            res = {
              ...res,
              extracted: ocrResult.extracted,
              ai_used: true,
              ai_warning: null,
            };
          }
        } catch {
          // Keep server response if browser OCR cannot run
        }
      }

      setExtractResult(res);
      const ex = res.extracted;
      const items = Array.isArray(ex.line_items) ? ex.line_items : [];
      setLineItems(items);
      setVendorName(ex.vendor_name || "");
      const known = categories.map((c) => c.name);
      setCategory(known.includes(ex.category) ? ex.category : "Other");
      setInvoiceNumber(ex.invoice_number || "");
      setBillDate(ex.bill_date || new Date().toISOString().slice(0, 10));
      setItemSummary(
        items.length > 0
          ? formatLineItemsSummary(items, ex.item_summary || file.name)
          : ex.item_summary || file.name
      );
      const computedQty =
        items.length > 0
          ? Math.max(1, Math.round(items.reduce((s, it) => s + (Number(it.quantity) || 0), 0)))
          : ex.quantity || 1;
      setQuantity(computedQty);
      setSubtotal(String(ex.subtotal ?? 0));
      setTaxAmount(String(ex.tax_amount ?? 0));
      setTotalAmount(String(ex.total_amount ?? 0));

      if (res.ai_used) {
        const itemNote = items.length > 0 ? ` (${items.length} items · Qty ${computedQty})` : "";
        toast.success("Bill Details Extracted", `${ex.vendor_name || "Bill"}${itemNote} — Rs. ${Number(ex.total_amount || 0).toLocaleString("en-LK", { minimumFractionDigits: 2 })}`);
      } else {
        toast.warning("Manual Verification Needed", res.ai_warning || "Please verify fields before saving.");
      }
      if (res.duplicate_warning) {
        toast.warning("Possible Duplicate Bill", res.duplicate_warning);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Upload failed";
      setError(msg);
      toast.error("Upload Failed", msg);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorName.trim()) {
      setError("Vendor / Company name is required.");
      toast.warning("Missing Vendor", "Please enter the Vendor / Company name.");
      return;
    }
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const createdBill = await api.createBill({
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
        line_items: lineItems.filter((it) => it.description.trim().length > 0),
      });
      await onBillSaved();
      resetForm();
      setSavedBillPopup(createdBill);
      const syncInfo = (createdBill as Bill & { sheet_sync?: { synced?: boolean; rows_synced?: number; error?: string } }).sheet_sync;
      if (syncInfo?.synced) {
        toast.success("Bill Saved & Synced to Google Sheet!", `${createdBill.vendor_name} (${createdBill.category}) updated in HTSK Bills.`);
        setSuccessMsg("Bill saved & automatically synced to Google Sheet!");
      } else {
        toast.success("Bill Saved to WebSheet!", `${createdBill.vendor_name} (${createdBill.category}) added.`);
        if (!webhookUrl.trim()) {
          toast.info("Connect Google Sheet Auto-Sync", "Click 'Auto-Sync Off' above to connect live Google Sheet updates in 1 minute.");
        }
        setSuccessMsg("Bill saved to WebSheet successfully!");
      }
      setTimeout(() => setSuccessMsg(null), 5000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to save bill";
      setError(msg);
      toast.error("Save Failed", msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Row 1: Google Sheet URL Bar & Auto-Sync Status */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="block text-sm font-bold text-primary-theme">Google Sheet URL</label>
          <button
            type="button"
            onClick={() => setShowSyncSetup((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold cursor-pointer transition ${
              webhookUrl.trim().startsWith("http") ? "badge-emerald" : "badge-amber"
            }`}
          >
            <Link2 className="w-3.5 h-3.5" />
            {webhookUrl.trim().startsWith("http")
              ? "Auto-Sync Active · Settings"
              : "Auto-Sync Off · Connect Sheet (1 min)"}
          </button>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-3">
          <input
            type="url"
            value={sheetUrl}
            onChange={(e) => setSheetUrl(e.target.value)}
            placeholder="Paste google sheet URL here"
            className="w-full sm:flex-1 px-4 py-2.5 rounded-xl soft-input text-sm min-h-[44px]"
          />
          <div className="grid grid-cols-2 sm:flex items-center gap-2.5 sm:gap-3 shrink-0">
            <button
              type="button"
              disabled={savingUrl}
              onClick={handleSaveSheetUrl}
              className="px-6 py-2.5 rounded-xl btn-lime text-sm uppercase tracking-wide cursor-pointer disabled:opacity-60 min-h-[44px]"
            >
              {savingUrl ? "..." : "SAVE"}
            </button>
            <button
              type="button"
              onClick={handleOpenSheet}
              disabled={!sheetUrl.trim()}
              className="px-6 py-2.5 rounded-xl btn-sky text-sm uppercase tracking-wide cursor-pointer disabled:opacity-50 min-h-[44px]"
            >
              OPEN
            </button>
          </div>
        </div>

        {showSyncSetup && (
          <div className="surface-card rounded-xl p-4 space-y-3 border theme-border text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold text-primary-theme">
                Enable Automatic Real-Time Google Sheet Sync (One-Time Setup)
              </p>
              <button
                type="button"
                onClick={handleCopyAppsScript}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg btn-sky text-xs cursor-pointer"
              >
                {copiedScript ? <Check className="w-3.5 h-3.5" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                {copiedScript ? "Copied Script!" : "1. Copy Apps Script Code"}
              </button>
            </div>
            <ol className="list-decimal list-inside space-y-1 text-secondary-theme">
              <li>
                Open your <strong>HTSK Bills</strong> Google Sheet → click <strong>Extensions → Apps Script</strong>.
              </li>
              <li>
                Replace the code in <code>Code.gs</code> with the copied script, then click{" "}
                <strong>Deploy → New deployment → Web app</strong> (Execute as: <strong>Me</strong>, Who has access: <strong>Anyone</strong>).
              </li>
              <li>
                Copy the generated Web App URL (<code>https://script.google.com/macros/s/.../exec</code>) and paste it below:
              </li>
            </ol>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                placeholder="https://script.google.com/macros/s/AKfycb.../exec"
                className="flex-1 px-3 py-2 rounded-lg soft-input text-xs font-mono"
              />
              <button
                type="button"
                disabled={savingWebhook}
                onClick={handleSaveWebhook}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg btn-lime text-xs uppercase cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${savingWebhook ? "animate-spin" : ""}`} />
                {savingWebhook ? "Syncing..." : "Save & Sync Now"}
              </button>
            </div>
          </div>
        )}
        {urlSavedMsg && (
          <p className="text-xs font-semibold text-money">
            {urlSavedMsg}
          </p>
        )}
      </div>

      {/* Row 2: Upload Bill & Camera Capture Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,application/pdf"
          className="sr-only"
          onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
        />
        <div className="grid grid-cols-2 sm:flex items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 sm:px-6 py-3 rounded-xl btn-lime text-sm cursor-pointer disabled:opacity-60 min-h-[44px]"
          >
            {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileUp className="w-4 h-4" />}
            {uploading ? "Scanning..." : "Upload Bill"}
          </button>

          <button
            type="button"
            onClick={handleOpenCamera}
            disabled={uploading}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 sm:px-6 py-3 rounded-xl btn-sky text-sm cursor-pointer disabled:opacity-60 min-h-[44px]"
          >
            <Camera className="w-4 h-4" />
            Take Photo
          </button>
        </div>

        {successMsg && (
          <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg badge-emerald text-xs font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {successMsg}
          </div>
        )}
      </div>

      {/* Row 3: Split-Screen Bill Preview & Form Container */}
      <div className="surface-card rounded-2xl p-3.5 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* Left: Bill Preview Panel */}
        <div className="lg:col-span-5 surface-panel rounded-2xl p-4 sm:p-5 flex flex-col items-center justify-between min-h-[260px] lg:min-h-[420px]">
          <h2 className="text-sm font-bold text-primary-theme mb-3">Bill Preview</h2>

          <div className="flex-1 w-full flex items-center justify-center overflow-hidden rounded-xl">
            {uploading ? (
              <div className="flex flex-col items-center gap-2 text-muted-theme text-xs">
                <Loader2 className="w-8 h-8 animate-spin text-emerald-500" />
                <span>{scanStage}</span>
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
                <div className="flex items-center gap-1.5 badge-emerald px-3 py-2 rounded-lg font-medium">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    Bill scanned automatically ({Math.round((extractResult.extracted.confidence || 0) * 100)}%)
                  </span>
                </div>
              ) : (
                <div className="flex items-start gap-1.5 badge-amber px-3 py-2 rounded-lg font-medium">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{extractResult.ai_warning || "Fill details manually on the right."}</span>
                </div>
              )}
              {extractResult.duplicate_warning && (
                <div className="flex items-start gap-1.5 badge-rose px-3 py-2 rounded-lg font-medium">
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
              <div className="badge-rose border border-rose-500/30 px-3 py-2 rounded-lg font-medium">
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
                  Item / Description Summary
                </label>
                <input
                  type="text"
                  value={itemSummary}
                  onChange={(e) => setItemSummary(e.target.value)}
                  placeholder="e.g. PVC pipe 1 inch (×20), Wall putty 20 kg (×5)"
                  className="w-full px-3 py-2.5 rounded-lg soft-input"
                />
              </div>
              <div>
                <label className="block font-semibold text-secondary-theme mb-1">Total Qty</label>
                <input
                  type="number"
                  min={1}
                  value={quantity}
                  onChange={(e) => setQuantity(Number(e.target.value))}
                  className="w-full px-3 py-2.5 rounded-lg soft-input font-mono font-bold"
                />
              </div>
            </div>

            {/* Itemized Line Items Breakdown & Bill Analysis */}
            <div className="surface-card rounded-xl p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Calculator className="w-4 h-4 text-emerald-500" />
                  <span className="font-bold text-primary-theme">
                    Itemized Breakdown &amp; Analysis
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold badge-sky">
                    {lineItems.length} {lineItems.length === 1 ? "item" : "items"} · Qty {quantity}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {lineItems.length > 0 && (
                    <button
                      type="button"
                      onClick={handleRecalculateFromItems}
                      className="px-2.5 py-1 rounded-lg surface-panel border theme-border text-[11px] font-semibold text-primary-theme hover:opacity-85 cursor-pointer"
                    >
                      Sync Totals
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleAddLineItem}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg btn-lime text-[11px] cursor-pointer"
                  >
                    <Plus className="w-3 h-3" /> Add Item
                  </button>
                </div>
              </div>

              {lineItems.length === 0 ? (
                <p className="text-[11px] text-muted-theme">
                  No separate line items detected yet. Upload an itemized bill or click <strong>+ Add Item</strong> to break down individual items, quantities, and rates.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-[11px] border-collapse">
                    <thead>
                      <tr className="text-left text-muted-theme border-b theme-border">
                        <th className="py-1.5 pr-2 font-semibold">Item / Description</th>
                        <th className="py-1.5 px-1.5 font-semibold w-16 text-right">Qty</th>
                        <th className="py-1.5 px-1.5 font-semibold w-24 text-right">Rate (LKR)</th>
                        <th className="py-1.5 px-1.5 font-semibold w-24 text-right">Amount</th>
                        <th className="py-1.5 pl-1 w-7" />
                      </tr>
                    </thead>
                    <tbody className="divide-y theme-divider">
                      {lineItems.map((item, idx) => (
                        <tr key={idx}>
                          <td className="py-1.5 pr-2">
                            <input
                              type="text"
                              value={item.description}
                              onChange={(e) => handleUpdateLineItem(idx, "description", e.target.value)}
                              placeholder="Item name..."
                              className="w-full px-2 py-1.5 rounded-md soft-input text-[11px]"
                            />
                          </td>
                          <td className="py-1.5 px-1">
                            <input
                              type="number"
                              step="any"
                              min={0}
                              value={item.quantity}
                              onChange={(e) => handleUpdateLineItem(idx, "quantity", e.target.value)}
                              className="w-full px-2 py-1.5 rounded-md soft-input font-mono text-right text-[11px]"
                            />
                          </td>
                          <td className="py-1.5 px-1">
                            <input
                              type="number"
                              step="0.01"
                              min={0}
                              value={item.unit_price}
                              onChange={(e) => handleUpdateLineItem(idx, "unit_price", e.target.value)}
                              className="w-full px-2 py-1.5 rounded-md soft-input font-mono text-right text-[11px]"
                            />
                          </td>
                          <td className="py-1.5 px-1">
                            <input
                              type="number"
                              step="0.01"
                              min={0}
                              value={item.line_total}
                              onChange={(e) => handleUpdateLineItem(idx, "line_total", e.target.value)}
                              className="w-full px-2 py-1.5 rounded-md soft-input font-mono font-bold text-right text-[11px]"
                            />
                          </td>
                          <td className="py-1.5 pl-1 text-center">
                            <button
                              type="button"
                              onClick={() => handleRemoveLineItem(idx)}
                              title="Remove item"
                              className="p-1 text-rose-500 hover:bg-rose-500/10 rounded cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Live Math & Bill Analysis Bar */}
              {(lineItems.length > 0 || formTotal > 0) && (
                <div
                  className={`flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[11px] font-medium ${
                    analysisOk ? "badge-emerald" : "badge-amber"
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    {analysisOk ? (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>
                      {analysisOk
                        ? `Analysis Verified: ${lineItems.length > 0 ? `${lineItems.length} items · ${quantity} units · ` : ""}${formatLKR(formSub)} + Tax ${formatLKR(formTax)} = ${formatLKR(formTotal)}`
                        : `Math Check: Sub (${formatLKR(formSub)}) + Tax (${formatLKR(formTax)}) = ${formatLKR(formSub + formTax)} vs Total ${formatLKR(formTotal)}${lineItems.length > 0 ? ` · Items Sum: ${formatLKR(itemsLineSum)}` : ""}`}
                    </span>
                  </div>
                  {lineItems.length > 0 && (
                    <span className="font-mono text-[10px]">
                      Base {formatLKR(itemsBaseSum)} · Line Sum {formatLKR(itemsLineSum)}
                    </span>
                  )}
                </div>
              )}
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
          <div className="grid grid-cols-2 sm:flex items-center sm:justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={resetForm}
              className="px-6 py-2.5 rounded-xl btn-peach text-xs uppercase tracking-wide cursor-pointer min-h-[42px]"
            >
              CANCEL
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 rounded-xl btn-lime text-xs uppercase tracking-wide cursor-pointer disabled:opacity-60 min-h-[42px]"
            >
              {saving ? "SAVING..." : "SAVE TO WEBSHEET"}
            </button>
          </div>
        </form>
      </div>

      <BillSavedPopup
        bill={savedBillPopup}
        onClose={() => setSavedBillPopup(null)}
        onViewInCalendar={() => {
          setSavedBillPopup(null);
          onGoToCalendar();
        }}
      />

      {/* Desktop Live Camera Capture Modal */}
      {cameraOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="surface-card rounded-2xl max-w-xl w-full overflow-hidden border theme-border shadow-2xl">
            <div className="px-4 py-3 surface-panel border-b theme-border flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-primary-theme">
                <Camera className="w-4 h-4 text-emerald-500" />
                Capture Bill Photo
              </div>
              <button
                type="button"
                onClick={closeCamera}
                aria-label="Close camera"
                className="p-1.5 rounded-lg text-muted-theme hover:text-primary-theme cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-black flex items-center justify-center">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full max-h-[60vh] object-contain"
              />
            </div>
            <div className="p-4 flex items-center justify-end gap-2.5 surface-panel border-t theme-border">
              <button
                type="button"
                onClick={closeCamera}
                className="px-4 py-2 rounded-xl btn-peach text-xs uppercase cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleCaptureFrame}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl btn-lime text-xs uppercase cursor-pointer"
              >
                <Camera className="w-4 h-4" /> Capture &amp; Scan
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
