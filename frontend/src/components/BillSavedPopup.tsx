import { useEffect, useRef } from "react";
import { Calendar, CheckCircle2, Plus, X } from "lucide-react";
import { formatLKR, formatSLST, type Bill } from "../types/bill";

interface BillSavedPopupProps {
  bill: Bill | null;
  onClose: () => void;
  onViewInCalendar: () => void;
}

export function BillSavedPopup({
  bill,
  onClose,
  onViewInCalendar,
}: BillSavedPopupProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (bill && !dlg.open) {
      dlg.showModal();
    } else if (!bill && dlg.open) {
      dlg.close();
    }
  }, [bill]);

  if (!bill) {
    return <dialog ref={dialogRef} />;
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="bill-saved-title"
      style={{ maxWidth: "min(460px, 92vw)" }}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="surface-card rounded-2xl shadow-2xl overflow-hidden">
        {/* Top Emerald Accent Header */}
        <div className="px-5 py-4 surface-panel border-b theme-border flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-full badge-emerald flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5" />
            </span>
            <div>
              <h1 id="bill-saved-title" className="text-base font-extrabold text-primary-theme">
                Bill Added Successfully!
              </h1>
              <p className="text-[11px] text-muted-theme">
                Saved to PostgreSQL &amp; WebSheet (SLST)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close popup"
            className="p-1 rounded-lg text-muted-theme hover:text-primary-theme cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Bill Summary Details */}
        <div className="p-5 space-y-3 text-xs">
          <div className="surface-panel rounded-xl p-4 space-y-2">
            <div className="flex justify-between gap-2">
              <span className="text-muted-theme font-semibold">Vendor / Company</span>
              <span className="font-bold text-primary-theme text-right">{bill.vendor_name}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-muted-theme font-semibold">Category</span>
              <span className="font-bold text-primary-theme">{bill.category}</span>
            </div>
            {bill.invoice_number && (
              <div className="flex justify-between gap-2">
                <span className="text-muted-theme font-semibold">Invoice / Bill No</span>
                <span className="font-mono font-semibold text-primary-theme">
                  #{bill.invoice_number}
                </span>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <span className="text-muted-theme font-semibold">Entry Time (SLST)</span>
              <span className="font-mono text-secondary-theme">
                {formatSLST(bill.entry_timestamp)}
              </span>
            </div>
            <div className="pt-2 mt-1 border-t theme-border flex justify-between items-baseline">
              <span className="font-bold text-secondary-theme">Total Cost</span>
              <span className="text-lg font-extrabold font-mono text-money">
                {formatLKR(bill.total_amount)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              onClick={onViewInCalendar}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl btn-sky text-xs cursor-pointer"
            >
              <Calendar className="w-3.5 h-3.5" />
              View in Sheet
            </button>
            <button
              type="button"
              autoFocus
              onClick={onClose}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl btn-lime text-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Another
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
